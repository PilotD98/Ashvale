// A horse. Asta keeps a small stable in Ashvale's west yard, behind the Sleeping Stag, and sells one
// mare. Once bought she stays where you leave her and comes when you whistle (H). Mount with E beside
// her, dismount with X. In the saddle the view is raised, the horse sets the pace (Shift to gallop, on
// her stamina, not yours) and there is no fighting. She does not go into delves.
// The only core hook is G.player.ride = { speed, eye } (see player.js).
import * as THREE from 'three';
import { G } from './state.js';
import { ground, resolveCollision, addBox, addMesh, M } from './world.js';
import { addNPC } from './entities.js';
import { on, registerPlace, registerHud } from './ext.js';
import { wrapAngle } from './util.js';
import { notify, banner } from './ui.js';
import { sfx } from './audio.js';
import { addIt, onKey, solid, pick } from './life.js';
import { horseModel } from './lifeModels.js';

export const HORSE_PRICE = 350;
const STABLE = { x: -37, z: 11 }, PADDOCK = { x: -37, z: 17.5 }, OUT = { x: -30.5, z: 12.5 };
const WALK = 9.4, GALLOP = 15.5, EYE = 0.72;
const NAMES = ['Sleipa', 'Ember', 'Thistle'];
const H = { owned: false, name: 'the mare', state: 'sale', pos: new THREE.Vector3(), yaw: 0, stam: 100, winded: false, mesh: null, parts: null, t: 0, comeT: 0, stuckT: 0, lastD: 0,
  anim: { t: 0, t0: 1, phase: 0, move: 0, graze: true, alert: false, hitT: 0, stun: false, deadT: -1 } };
let hintT = 0, npc = null, bob = 0;

function setPos(x, z) { H.pos.set(x, ground(x, z), z); }
export function mountUp() {
  const P = G.player;
  if (!H.owned || H.state === 'ridden' || G.instance || P.dead) return false;
  if (P.swimming) { notify('Not in deep water', 'warn'); return false; }
  H.state = 'ridden'; P.ride = { speed: WALK, eye: EYE }; P.crouch = false; P.atkHold = -1;
  P.pos.set(H.pos.x, H.pos.y, H.pos.z); P.vel.set(0, 0, 0); P.yaw = H.yaw - Math.PI;
  H.anim.graze = false; sfx.step();
  return true;
}
export function dismount(silent) {
  const P = G.player; if (H.state !== 'ridden') return false;
  H.state = 'idle'; H.t = 3; delete P.ride;
  if (!silent) {
    // step down on the left if there is room, else the right
    for (const s of [-1, 1]) { const x = H.pos.x + Math.cos(P.yaw) * 1.3 * s, z = H.pos.z - Math.sin(P.yaw) * 1.3 * s; if (!solid(x, z)) { P.pos.x = x; P.pos.z = z; break; } }
  }
  H.anim.move = 0;
  return true;
}
export function whistle() {
  const P = G.player;
  if (G.instance) { notify('No horse will hear you down here', 'warn'); return false; }
  if (!H.owned) { notify('You have no horse. Asta sells one at the Ashvale stable.'); return false; }
  if (H.state === 'ridden') return false;
  sfx.arrow(); setTimeout(sfx.arrow, 160);
  const d = Math.hypot(H.pos.x - P.pos.x, H.pos.z - P.pos.z);
  if (d < 4) { notify(`${H.name} is right here.`); return true; }
  notify(`You whistle for ${H.name}.`);
  // too far to run it: she comes into view from behind you
  if (d > 85) farBehind(34);
  H.state = 'come'; H.comeT = 0; H.stuckT = 0; H.lastD = 1e9; H.anim.graze = false;
  return true;
}
function farBehind(r) {
  const P = G.player;
  for (let k = 0; k < 10; k++) {
    const a = P.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45, x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;
    if (!solid(x, z)) { setPos(x, z); return; }
  }
  setPos(P.pos.x + Math.sin(P.yaw) * 3, P.pos.z + Math.cos(P.yaw) * 3);
}

// ---------------------------------------------------------------- per frame
on('tick', (dt) => {
  if (!H.mesh || G.instance) return;
  const P = G.player, A = H.anim;
  hintT -= dt;
  const dx = P.pos.x - H.pos.x, dz = P.pos.z - H.pos.z, d = Math.hypot(dx, dz);
  if (H.state === 'ridden') {
    if (P.dead || !P.ride) { dismount(true); return; }
    const K = G.keys, gy = ground(P.pos.x, P.pos.z), moving = K.KeyW || K.KeyS || K.KeyA || K.KeyD;
    const want = K.ShiftLeft && K.KeyW && !H.winded && gy > -0.5;
    if (want && moving) { H.stam -= 12 * dt; if (H.stam <= 0) { H.stam = 0; H.winded = true; notify(`${H.name} is blown. Let her walk a while.`, 'warn'); } }
    else { H.stam = Math.min(100, H.stam + (moving ? 7 : 12) * dt); if (H.winded && H.stam > 30) H.winded = false; }
    P.ride.speed = gy < -1.3 ? 3.2 : gy < -0.5 ? 4.6 : !K.KeyW ? 4.2 : want ? GALLOP : WALK;
    P.ride.eye = EYE;
    const sp = Math.hypot(P.vel.x, P.vel.z);
    H.yaw += wrapAngle(P.yaw + Math.PI - H.yaw) * Math.min(1, dt * 7);
    // she stands a little behind the eye so her neck and ears are in view ahead
    H.pos.set(P.pos.x, P.pos.y, P.pos.z);
    H.mesh.position.set(P.pos.x - Math.sin(H.yaw) * 0.22, P.pos.y, P.pos.z - Math.cos(H.yaw) * 0.22);
    H.mesh.rotation.y = H.yaw; H.mesh.visible = true;
    A.move = Math.min(1, sp / 15); A.phase += dt * (sp > 0.5 ? 3 + sp * 0.75 : 0); A.graze = false;
    H.parts.anim(H.parts, A, dt);
    // the rider's bob: a walk sways, a gallop pounds
    bob += dt * (sp > 0.5 ? 4 + sp * 0.9 : 0);
    G.camera.position.y += Math.sin(bob) * 0.022 * Math.min(1, sp / 4) + Math.abs(Math.sin(bob * 0.5)) * 0.06 * Math.max(0, (sp - 9) / 6);
    return;
  }
  const vis = d < 170; if (H.mesh.visible !== vis) H.mesh.visible = vis;
  if (H.state === 'come') {
    H.comeT += dt;
    if (d < 3.6) { H.state = 'idle'; H.t = 4; A.move = 0; }
    else {
      const sp = d > 12 ? 13.5 : 6;
      H.pos.x += dx / d * sp * dt; H.pos.z += dz / d * sp * dt; resolveCollision(H.pos, 0.6); H.pos.y = Math.max(ground(H.pos.x, H.pos.z), -1.2);
      H.yaw += wrapAngle(Math.atan2(dx, dz) - H.yaw) * Math.min(1, dt * 7);
      A.move = sp / 15; A.phase += dt * (3 + sp * 0.75);
      // held up by a wall or a river, or simply taking too long: close the gap out of sight
      H.stuckT += dt;
      if (H.stuckT > 1.2) { if (H.lastD - d < 2) farBehind(d > 20 ? 16 : 4); H.stuckT = 0; H.lastD = d; }
      if (H.comeT > 18) { farBehind(4); H.state = 'idle'; A.move = 0; }
    }
  } else {
    // standing: graze, look up when the player comes near
    A.move = 0; H.t -= dt;
    A.alert = d < 6; A.graze = !A.alert && (H.t % 14) < 9;
    if (H.t < -1e4) H.t = 0;
  }
  if (!vis) return;
  H.mesh.position.copy(H.pos); H.mesh.rotation.y = H.yaw;
  if (d < 80) H.parts.anim(H.parts, A, dt);
});
on('rideBlocked', () => { if (hintT <= 0) { hintT = 3; notify('You cannot fight from the saddle. Dismount with X.', 'warn'); } });
on('instanceEnter', () => { if (H.state === 'ridden') { H.state = 'idle'; delete G.player.ride; H.anim.move = 0; H.mesh.position.copy(H.pos); } });
on('death', () => { if (H.state === 'ridden') dismount(true); });
onKey('KeyH', whistle, 'whistle', 'Whistle for your horse');
onKey('KeyX', () => { if (dismount()) sfx.step(); }, 'dismount', 'Dismount');

// ---------------------------------------------------------------- HUD
let hud = null, hudTxt = '';
registerHud(() => {
  if (!hud) {
    const root = document.getElementById('hud'); if (!root) return;
    hud = document.createElement('div');
    hud.style.cssText = 'position:absolute;left:50%;bottom:104px;transform:translateX(-50%);color:#d8caa0;font-size:13px;text-shadow:0 1px 3px #000;letter-spacing:.5px;pointer-events:none;text-align:center';
    hud.innerHTML = '<div class="t"></div><div style="width:180px;height:5px;margin:4px auto 0;background:rgba(0,0,0,.55);border:1px solid #5a4a30"><div class="b" style="height:100%;background:#b89a4a;width:100%"></div></div>';
    root.appendChild(hud);
  }
  const on = H.state === 'ridden';
  if ((hud.style.display !== 'none') !== on) hud.style.display = on ? '' : 'none';
  if (!on) return;
  const txt = `${H.name}${H.winded ? ' (winded)' : ''}  ·  Shift gallop  ·  X dismount`;
  if (txt !== hudTxt) { hudTxt = txt; hud.firstChild.textContent = txt; }
  hud.lastChild.firstChild.style.width = Math.round(H.stam) + '%';
});

// ---------------------------------------------------------------- the stable and its keeper
const ASTA = { build: 'female', skin: 0xd8a888, hair: 0xb8782a, hairStyle: 'ponytail', face: { female: true, eyeCol: 0x5a7a4a, freckles: true, age: 0.3 },
  outfit: { type: 'leather', base: 0x6a4a2e, trim: 0x3a2618, bracers: 0x3a2a1a }, pants: { base: 0x4a3a2a, wraps: 0x6a5a40 }, boots: 0x2a1c12, gloves: 0x3a2618 };
function astaTalk(n, h) {
  const { node, bye } = h, me = n.name, back = { label: 'Back', fn: () => astaTalk(n, h) };
  if (!H.owned) return node(me, 'Mind the trough. I have one for sale and one only: a bay mare, five years old, sound in every leg and not afraid of wolves. She was bred for the Brindleford road.', [
    { label: `I will take her. (${HORSE_PRICE} gold)`, fn: () => {
      if (G.gold < HORSE_PRICE) return node(me, `${HORSE_PRICE} gold, and I am not haggling over a living thing. Come back when you have it.`, [bye()]);
      return node(me, 'Then she needs a name she will answer to. What will you call her?', NAMES.map(nm => ({ label: nm, fn: () => buy(nm, n, h) })).concat([{ label: 'Let me think on it.', fn: () => null }])); } },
    { label: 'Tell me about keeping a horse.', fn: () => node(me, 'She stays where you leave her and she comes to a whistle [H], from anywhere under open sky. Get up beside her [E], get down with [X]. Give her her head with [Shift] and she will run, but not for ever: when she is blown, let her walk. No swinging steel from the saddle, and no taking her underground.', [back, bye()]) },
    bye()]);
  return node(me, `How is ${H.name} treating you? Walk her after a hard gallop and she will carry you to Greywatch and back.`, [
    { label: 'Remind me how to handle her.', fn: () => node(me, 'Whistle [H] and she comes. [E] beside her to mount, [X] to get down, [Shift] to gallop while her wind lasts. She will wait wherever you leave her.', [back, bye()]) },
    { label: `Bring ${H.name} back to the stable.`, fn: () => { if (H.state !== 'ridden') { setPos(OUT.x, OUT.z); H.state = 'idle'; } return node(me, H.state === 'ridden' ? 'You are sitting on her.' : 'I will have the boy fetch her in. She will be by the rail.', [bye()]); } },
    bye()]);
}
function buy(name, n, h) {
  G.gold -= HORSE_PRICE; sfx.gold();
  H.owned = true; H.name = name; H.state = 'idle'; H.stam = 100; setPos(OUT.x, OUT.z); H.yaw = 1.2;
  banner(`${name} is yours`, 'E to mount · X to dismount · H to whistle');
  return h.node(n.name, `${name}. Good. She is at the rail, saddled. Be kind to her mouth and she will be kind to your back.`, [h.bye('Thank you.')]);
}
registerPlace((scene) => {
  // an open-fronted shed: three plank walls, a roof, hay, a trough; a railed paddock to the south
  const x = STABLE.x, z = STABLE.z, y = ground(x, z), wood = M.planks(0xb89870), logs = M.logs();
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.6, 5), wood), x - 3, y + 1.3, z); addBox(x - 3, z, 0.2, 2.5, 2.6);
  for (const s of [-1, 1]) { addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 0.2), wood), x, y + 1.3, z + s * 2.5); addBox(x, z + s * 2.5, 3, 0.2, 2.6); }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.16, 6.2), M.roof(0xa89080)); roof.rotation.z = -0.16; addMesh(scene, roof, x, y + 2.95, z);
  for (const s of [-1, 1]) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 6), logs), x + 3, ground(x + 3, z + s * 2.4) + 1.6, z + s * 2.4);
  const hay = new THREE.MeshStandardMaterial({ color: 0xc8a84a, roughness: 1 });
  for (const [hx, hz, r] of [[x - 2, z - 1.4, 0.2], [x - 2.1, z + 0.3, 1.1], [x - 0.9, z - 1.6, 0.6]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.8), hay); b.rotation.y = r; addMesh(scene, b, hx, ground(hx, hz) + 0.35, hz); }
  const tx = x + 4.6, tz = z + 3.2; addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.6), wood), tx, ground(tx, tz) + 0.3, tz); addBox(tx, tz, 0.9, 0.3, 0.6);
  const water = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.42), new THREE.MeshStandardMaterial({ color: 0x1a2a30, roughness: 0.1 })); water.position.set(tx, ground(tx, tz) + 0.52, tz); scene.add(water);
  // paddock rails (no colliders: a whistled horse must be able to leave)
  const post = new THREE.CylinderGeometry(0.07, 0.08, 1.3, 5), px0 = -41, px1 = -33, pz0 = 14.5, pz1 = 20.5;
  const rail = (ax, az, bx, bz) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 2), A = new THREE.Vector3(), B = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const qx = ax + (bx - ax) * i / n, qz = az + (bz - az) * i / n; addMesh(scene, new THREE.Mesh(post, logs), qx, ground(qx, qz) + 0.65, qz);
      if (i === n) break;
      const ex = ax + (bx - ax) * (i + 1) / n, ez = az + (bz - az) * (i + 1) / n;
      for (const hgt of [0.55, 1.0]) {
        A.set(qx, ground(qx, qz) + hgt, qz); B.set(ex, ground(ex, ez) + hgt, ez);
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, A.distanceTo(B)), logs); r.position.copy(A).add(B).multiplyScalar(0.5); r.lookAt(B); r.castShadow = true; scene.add(r);
      }
    }
  };
  rail(px0, pz0, px1, pz0); rail(px1, pz0, px1, pz1); rail(px1, pz1, px0, pz1); rail(px0, pz1, px0, pz0);
  // the mare
  H.mesh = horseModel({ saddle: true }); H.parts = H.mesh.userData.parts; scene.add(H.mesh);
  setPos(PADDOCK.x, PADDOCK.z); H.mesh.position.copy(H.pos);
  addIt({ pos: H.pos, range: 3.2, get label() { return `Mount ${H.name}`; }, hidden: () => !H.owned || H.state === 'ridden' || !!G.instance, act: () => mountUp() });
  npc = addNPC({ id: 'asta', name: 'Asta, Stablehand', x: -32.5, z: 9, look: ASTA, talk: astaTalk });
  npc.lifeNPC = true;
});

// ---------------------------------------------------------------- lifecycle
function reset() {
  H.owned = false; H.name = 'the mare'; H.state = 'sale'; H.stam = 100; H.winded = false; H.yaw = 0.6; H.anim.move = 0;
  setPos(PADDOCK.x, PADDOCK.z); if (H.mesh) H.mesh.position.copy(H.pos);
  if (G.player) delete G.player.ride;
}
on('newGame', reset);
on('save', (d) => {
  (d.life || (d.life = {})).mount = { owned: H.owned, name: H.name, x: H.pos.x, z: H.pos.z, yaw: H.yaw, stam: H.stam };
  if (d.player) { d.player.ride = undefined; if (H.state === 'ridden') d.player.eye = 1.7; }   // a save made in the saddle loads standing beside her
});
on('load', (d) => {
  reset();
  const s = d.life && d.life.mount; if (!s || !s.owned) return;
  H.owned = true; H.name = s.name || pick(NAMES); H.state = 'idle'; H.stam = s.stam ?? 100; H.yaw = s.yaw || 0;
  if (isFinite(s.x) && isFinite(s.z)) setPos(s.x, s.z); else setPos(OUT.x, OUT.z);
  H.mesh.position.copy(H.pos);
});

window.__life = Object.assign(window.__life || {}, { mount: { H, mountUp, dismount, whistle, HORSE_PRICE, WALK, GALLOP, OUT } });
