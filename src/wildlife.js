// Wildlife. Deer, stags, elk, rabbits and foxes graze the valley in the biomes that suit them, appear
// around the player and melt away at a distance, under a hard cap. They are real entries in G.enemies
// (passive ones: def.wild, driven entirely by e.script) so blades, spells, loot and the bestiary all
// work on them through the normal code paths. Around them, cheap instanced swarms: ground birds that
// burst into the air when disturbed, hawks and ravens circling high up, bats at cave mouths at dusk,
// fish in the shallows, fireflies by the water at night and butterflies in the meadows by day.
// Now and then a pair of wolves runs a deer down.
import * as THREE from 'three';
import { G } from './state.js';
import { ITEMS, ENEMIES, LOCATIONS } from './data.js';
import { ground } from './world.js';
import { spawnEnemy } from './entities.js';
import { detectRange } from './player.js';
import { on } from './ext.js';
import { wrapAngle } from './util.js';
import { burst } from './fx.js';
import { biomeAt, inSettlement } from './life.js';
import { birdGeo } from './lifeModels.js';

// ---------------------------------------------------------------- items and creatures
Object.assign(ITEMS, {
  venison:    { name: 'Raw Venison', sell: 6, kind: 'misc', desc: 'A haunch of deer meat. Roast it over any campfire.' },
  gameMeat:   { name: 'Rabbit Meat', sell: 3, kind: 'misc', desc: 'Lean and stringy. Good in a stew.' },
  deerHide:   { name: 'Deer Hide', sell: 14, kind: 'misc', desc: 'Soft tanned hide. Traders buy it; two make a bedroll.' },
  elkHide:    { name: 'Elk Hide', sell: 32, kind: 'misc', desc: 'A heavy winter hide from the high meadows.' },
  rabbitPelt: { name: 'Rabbit Pelt', sell: 5, kind: 'misc', desc: 'Small and soft. Glove lining.' },
  foxPelt:    { name: 'Fox Pelt', sell: 22, kind: 'misc', desc: 'Red fur with a white tip. Ysolde pays well for these.' },
  antler:     { name: 'Antler', sell: 18, kind: 'misc', desc: 'Shed or taken. Carvers turn them into knife handles.' },
});
const beast = (o) => ({ lvl: 1, dmg: 0, range: 0, cd: 9, wild: true, ...o });
Object.assign(ENEMIES, {
  deer:   beast({ name: 'Deer', hp: 26, speed: 10.6, xp: 6, radius: 0.55, height: 1.25, aggro: 26, model: 'deer', loot: () => ({ items: { venison: 1, deerHide: 1 } }) }),
  stag:   beast({ name: 'Stag', hp: 38, speed: 10.9, xp: 9, radius: 0.6, height: 1.4, aggro: 27, model: 'stag', loot: () => ({ items: Math.random() < 0.6 ? { venison: 2, deerHide: 1, antler: 1 } : { venison: 2, deerHide: 1 } }) }),
  elk:    beast({ name: 'Elk', lvl: 3, hp: 72, speed: 10.2, xp: 16, radius: 0.8, height: 1.75, aggro: 30, model: 'elk', loot: () => ({ items: { venison: 3, elkHide: 1, antler: 1 } }) }),
  rabbit: beast({ name: 'Rabbit', hp: 6, speed: 9.2, xp: 2, radius: 0.3, height: 0.4, aggro: 13, model: 'rabbit', loot: () => ({ items: { gameMeat: 1, rabbitPelt: 1 } }) }),
  fox:    beast({ name: 'Fox', hp: 18, speed: 9.8, xp: 5, radius: 0.4, height: 0.6, aggro: 22, model: 'fox', loot: () => ({ items: { foxPelt: 1 } }) }),
});

// ---------------------------------------------------------------- the animals
export const MAX_WILD = 12;
const SPAWN_MIN = 48, SPAWN_MAX = 86, DESPAWN = 128;
const wild = [];          // living wild animals (also in G.enemies)
const hunters = [];       // wolves this module set loose
const TABLE = {
  meadow: [['deer', 0.5], ['rabbit', 0.33], ['fox', 0.17]],
  forest: [['deer', 0.45], ['fox', 0.22], ['rabbit', 0.2], ['elk', 0.13]],
  high: [['elk', 0.55], ['rabbit', 0.25], ['deer', 0.2]],
};
const HERD = { deer: [2, 4], elk: [1, 2], rabbit: [1, 3], fox: [1, 1] };
function roll(tbl) { let r = Math.random(); for (const [k, w] of tbl) { r -= w; if (r <= 0) return k; } return tbl[0][0]; }

function spawnOne(type, x, z, home) {
  const e = spawnEnemy(type, x, z, { temp: true, state: 'wild' });
  e.wild = { mode: 'graze', t: Math.random() * 4, scanT: Math.random() * 0.3, alertT: 0, fx: 0, fz: 0, tx: x, tz: z, go: false, home };
  e.script = wildScript; e.anim.graze = true; e.anim.t0 = Math.random() * 6;
  wild.push(e);
  return e;
}
// a group of `type` around (x, z); returns how many were placed (the cap is respected)
export function spawnGroup(type, x, z, n) {
  const [a, b] = HERD[type] || [1, 1];
  n = Math.min(n ?? a + Math.floor(Math.random() * (b - a + 1)), MAX_WILD - wild.length);
  const home = { x, z };
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * 6.28, r = i ? 2 + Math.random() * 5 : 0;
    spawnOne(type === 'deer' && i === 0 && Math.random() < 0.5 ? 'stag' : type, x + Math.cos(ang) * r, z + Math.sin(ang) * r, home);
  }
  return Math.max(0, n);
}
function trySpawn() {
  const P = G.player, a = Math.random() * 6.28, r = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN);
  const x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
  if (Math.abs(x) > 400 || Math.abs(z) > 400) return;
  const tbl = TABLE[biomeAt(x, z)]; if (!tbl) return;
  // not on top of things that would eat or shoot them
  for (const e of G.enemies) if (!e.dead && !e.def.wild && Math.hypot(e.pos.x - x, e.pos.z - z) < 30) return;
  spawnGroup(roll(tbl), x, z);
}
function removeWild(e) {
  const i = G.enemies.indexOf(e); if (i >= 0) G.enemies.splice(i, 1);
  G.scene.remove(e.mesh); if (G.target === e) G.target = null;
  for (const m of e.mats) m.dispose();
}
function clearWild(removeMeshes) {
  if (removeMeshes) { for (const e of wild) removeWild(e); for (const e of hunters) if (!e.dead && e.script) removeWild(e); }
  wild.length = 0; hunters.length = 0;
}

function startFlee(e, fromX, fromZ, secs) {
  const W = e.wild; W.hunted = false; W.mode = 'flee'; W.t = secs; W.fx = fromX; W.fz = fromZ; W.steerT = 0; e.anim.graze = false; e.anim.alert = false;
}
const okGround = (x, z) => ground(x, z) > 0.35 && !inSettlement(x, z, 4) && Math.abs(x) < 425 && Math.abs(z) < 425;
function wildScript(e, dt) {
  const P = G.player, W = e.wild, def = e.def;
  if (e.state !== 'wild') { e.state = 'wild'; startFlee(e, P.pos.x, P.pos.z, 9); }     // struck, or alarmed by a neighbour's cry
  const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  W.scanT -= dt;
  if (W.scanT <= 0) {
    W.scanT = 0.25;
    // the player: seen sooner when sprinting or riding, much later when sneaking (detectRange carries the sneak rules)
    const fast = P.vel.x * P.vel.x + P.vel.z * P.vel.z > 64;
    const r = detectRange(e) * (fast ? 1.5 : 1) * (P.ride ? 1.2 : 1);
    if (!P.dead && d < r) {
      if (d < r * (P.crouch ? 0.35 : 0.6) || (W.mode === 'alert' && W.alertT > 4 && !P.crouch)) startFlee(e, P.pos.x, P.pos.z, 7);
      else if (W.mode === 'graze') { W.mode = 'alert'; W.alertT = 0; }
    } else if (W.mode === 'alert' && d > r * 1.15) W.mode = 'graze';
    // wolves, bears and bandits are worth running from too
    for (const o of G.enemies) {
      if (o.dead || o.def.wild || o.type === 'dragon') continue;
      const od = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z);
      if (od < (o.prey ? 17 : 11)) { startFlee(e, o.pos.x, o.pos.z, 5); W.hunted = !!o.prey; break; }
    }
    // a bolting animal sets off the rest of its herd
    if (W.mode === 'flee' && W.t > 6) for (const o of wild) if (o !== e && o.wild.mode !== 'flee' && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 14) startFlee(o, W.fx, W.fz, 6.5);
  }
  const A = e.anim;
  if (W.mode === 'flee') {
    W.t -= dt; W.steerT -= dt;
    if (W.steerT <= 0) {
      // straight away from the threat if the ground allows, else the nearest heading that does
      W.steerT = 0.4;
      const base = Math.atan2(e.pos.x - W.fx, e.pos.z - W.fz);
      W.head = base;
      for (let k = 0; k < 7; k++) {
        const h = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
        if (okGround(e.pos.x + Math.sin(h) * 7, e.pos.z + Math.cos(h) * 7)) { W.head = h; break; }
      }
    }
    e.yaw += wrapAngle(W.head - e.yaw) * Math.min(1, dt * 7);
    const spd = def.speed * (e.slowT > 0 ? 0.5 : 1) * (W.hunted ? 0.86 : 1);   // a pack runs its quarry ragged
    e.pos.x += Math.sin(e.yaw) * spd * dt; e.pos.z += Math.cos(e.yaw) * spd * dt; e.moving = spd;
    if (W.t <= 0) { W.mode = 'graze'; W.t = 2 + Math.random() * 3; W.go = false; W.home = { x: e.pos.x, z: e.pos.z }; }
    A.graze = false; A.alert = false;
  } else if (W.mode === 'alert') {
    W.alertT += dt; A.graze = false; A.alert = true;
    e.yaw += wrapAngle(Math.atan2(dx, dz) - e.yaw) * Math.min(1, dt * 5);
  } else {
    // graze: a few slow steps, then head down for a while
    W.t -= dt; A.alert = false;
    if (W.go) {
      const tx = W.tx - e.pos.x, tz = W.tz - e.pos.z, td = Math.hypot(tx, tz);
      if (td < 0.6 || W.t < -9) { W.go = false; W.t = 3 + Math.random() * 7; }
      else {
        const spd = e.type === 'rabbit' ? 2.6 : 1.3;
        e.yaw += wrapAngle(Math.atan2(tx, tz) - e.yaw) * Math.min(1, dt * 4);
        e.pos.x += tx / td * spd * dt; e.pos.z += tz / td * spd * dt; e.moving = spd;
      }
      A.graze = false;
    } else {
      A.graze = true;
      if (W.t <= 0) {
        const a = Math.random() * 6.28, r = 3 + Math.random() * 8, x = W.home.x + Math.cos(a) * r, z = W.home.z + Math.sin(a) * r;
        if (okGround(x, z)) { W.tx = x; W.tz = z; W.go = true; W.t = 0; } else W.t = 1;
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------- wolves on the hunt
let huntT = 70 + Math.random() * 60;
function wolfScript(e, dt) {
  const H = e.prey, P = G.player, prey = H.target;
  H.t -= dt;
  if (e.state === 'chase') { e.script = null; e.prey = null; return false; }   // struck by the player: it has a new quarrel
  const pd = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z);
  // the hunt ends when the kill has been eaten, the prey got away, or the player comes close enough to be the better meal
  if (H.t <= 0 || (!H.feeding && (prey.dead || !G.enemies.includes(prey))) || pd < 7) { e.script = null; e.prey = null; e.state = pd < 7 ? 'chase' : 'idle'; e.home = { x: e.pos.x, z: e.pos.z }; return false; }
  const dx = prey.pos.x - e.pos.x, dz = prey.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
  e.yaw += wrapAngle(Math.atan2(dx, dz) - e.yaw) * Math.min(1, dt * 8);
  if (H.feeding) { if (d > 1.6) { e.pos.x += dx / d * 2 * dt; e.pos.z += dz / d * 2 * dt; e.moving = 2; } else if (e.atk <= 0 && Math.random() < dt * 0.5) { e.atk = 1; e.atkHit = true; } return true; }
  if (d > 1.7) { const spd = 12.6; e.pos.x += dx / d * spd * dt; e.pos.z += dz / d * spd * dt; e.moving = spd; }
  else {
    // the kill: no credit to the player, but the carcass is there to be searched
    e.atk = 1; e.atkHit = true;
    prey.dead = true; prey.deadT = 0; prey.hp = 0; prey.loot = prey.def.loot();
    burst(prey.pos.clone().setY(prey.pos.y + 0.8), 0xaa2222, 10, 3, 0.5, 0.12);
    for (const w of hunters) if (w.prey && w.prey.target === prey) { w.prey.feeding = true; w.prey.t = 22 + Math.random() * 8; }
  }
  return true;
}
// Send two wolves after a deer or elk that is in view range of the player. Returns true if a hunt began.
export function startHunt() {
  const P = G.player;
  for (let i = hunters.length - 1; i >= 0; i--) if (hunters[i].dead || !G.enemies.includes(hunters[i])) hunters.splice(i, 1);
  if (hunters.length >= 4) return false;
  let prey = null;
  for (const e of wild) { if (e.dead || e.type === 'rabbit' || e.type === 'fox') continue; const d = Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z); if (d > 28 && d < 95) { prey = e; break; } }
  if (!prey) return false;
  // they come in from one flank, so the chase runs across the player's view rather than straight at them
  const a = Math.atan2(prey.pos.z - P.pos.z, prey.pos.x - P.pos.x), side = Math.random() < 0.5 ? 1 : -1;
  for (let k = 0; k < 2; k++) {
    for (let tries = 0; tries < 6; tries++) {
      const b = a + side * (1.05 + k * 0.4 + tries * 0.12), r = 24 - tries * 1.5, x = prey.pos.x + Math.cos(b) * r, z = prey.pos.z + Math.sin(b) * r;
      if (ground(x, z) < 0.3) continue;
      const w = spawnEnemy('wolf', x, z, { temp: true, state: 'hunt' });
      w.prey = { target: prey, t: 45, feeding: false }; w.script = wolfScript; hunters.push(w);
      break;
    }
  }
  return hunters.some(w => w.prey && w.prey.target === prey);
}

// ---------------------------------------------------------------- instanced swarms
const FLOCKS = 3, PER = 8, SOAR = 4, BATS = 12, NB = FLOCKS * PER + SOAR + BATS;
let birdIM = null, fishIM = null, flyIM = null, fireflies = null;
const bird = [];      // per instance: { x, y, z, vx, vy, vz, yaw, ph, s (scale), on }
const flocks = [];    // { on, x, z, state: 0 ground / 1 flying, t, perch }
const Mx = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Ps = new THREE.Vector3(), Sc = new THREE.Vector3(), Eu = new THREE.Euler(0, 0, 0, 'YXZ'), Col = new THREE.Color();
const CAVES = [{ x: LOCATIONS.barrow.x, z: LOCATIONS.barrow.z - 13 }, { x: LOCATIONS.mine.x + 16, z: LOCATIONS.mine.z - 8 }, { x: LOCATIONS.den.x, z: LOCATIONS.den.z }];
const FISH = 14, FLIES = 10, GLOW = 56;
const fish = { on: false, x: 0, z: 0, scare: 0 }, fishPh = new Float32Array(FISH * 3);
const meadow = { on: false, x: 0, z: 0 }, flyPh = new Float32Array(FLIES * 3);
const glow = { on: false, x: 0, z: 0 }, glowPh = new Float32Array(GLOW * 4);
let bats = null, soarC = { x: 0, z: 0 }, anchorT = 0, flockT = 2, ambT = 0;

function buildSwarms() {
  const bm = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  birdIM = new THREE.InstancedMesh(birdGeo(), bm, NB); birdIM.frustumCulled = false; birdIM.castShadow = false;
  const tones = [0x5a4a3a, 0x6a5a48, 0x3e3830, 0x7a6a58];
  for (let i = 0; i < NB; i++) {
    bird.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ph: Math.random() * 6, s: 0, on: false });
    const c = i < FLOCKS * PER ? tones[i % 4] : i < FLOCKS * PER + SOAR ? ((i - FLOCKS * PER) % 2 ? 0x14141a : 0x6a4a2a) : 0x1a1618;
    birdIM.setColorAt(i, Col.setHex(c)); Mx.makeScale(0, 0, 0); birdIM.setMatrixAt(i, Mx);
  }
  for (let f = 0; f < FLOCKS; f++) flocks.push({ on: false, x: 0, z: 0, state: 0, t: 0, perch: 0 });
  G.scene.add(birdIM);
  const fg = new THREE.SphereGeometry(1, 6, 4); fg.scale(0.07, 0.05, 0.22);
  fishIM = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ color: 0x2a3a34 }), FISH); fishIM.frustumCulled = false; fishIM.visible = false; fishIM.renderOrder = 0;
  for (let i = 0; i < FISH * 3; i++) fishPh[i] = Math.random() * 6.28;
  G.scene.add(fishIM);
  const bg = birdGeo(); bg.scale(0.22, 0.5, 0.3);
  flyIM = new THREE.InstancedMesh(bg, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), FLIES); flyIM.frustumCulled = false; flyIM.visible = false;
  const wing = [0xe8a030, 0xf0f0e0, 0x6a9ae8, 0xe8d040, 0xd86a8a];
  for (let i = 0; i < FLIES; i++) flyIM.setColorAt(i, Col.setHex(wing[i % 5]));
  for (let i = 0; i < FLIES * 3; i++) flyPh[i] = Math.random() * 6.28;
  G.scene.add(flyIM);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GLOW * 3), 3));
  pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(GLOW * 3), 3));
  fireflies = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  fireflies.frustumCulled = false; fireflies.visible = false;
  for (let i = 0; i < GLOW * 4; i++) glowPh[i] = Math.random() * 6.28;
  G.scene.add(fireflies);
}
function putBird(i) {
  const b = bird[i];
  if (!b.on) { Mx.makeScale(0, 0, 0); birdIM.setMatrixAt(i, Mx); return; }
  Eu.set(0, b.yaw, b.roll || 0); Qt.setFromEuler(Eu); Ps.set(b.x, b.y, b.z); Sc.set(b.s * (b.fold ? 0.3 : 1), b.s * (b.flapY ?? 1), b.s);
  Mx.compose(Ps, Qt, Sc); birdIM.setMatrixAt(i, Mx);
}
// a point in a ring around the player whose ground height lies in [lo, hi]; writes to `out`, returns success
function findSpot(out, rMin, rMax, lo, hi, tries = 8) {
  const P = G.player;
  for (let k = 0; k < tries; k++) {
    const a = Math.random() * 6.28, r = rMin + Math.random() * (rMax - rMin), x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r, h = ground(x, z);
    if (h >= lo && h <= hi && Math.abs(x) < 420 && Math.abs(z) < 420) { out.x = x; out.z = z; return true; }
  }
  return false;
}
const tmpSpot = { x: 0, z: 0 };
function updateFlocks(dt) {
  const P = G.player;
  flockT -= dt;
  if (flockT <= 0) {
    flockT = 2.5;
    for (let f = 0; f < FLOCKS; f++) {
      const F = flocks[f];
      if (F.on && (Math.hypot(F.x - P.pos.x, F.z - P.pos.z) > 115 || (F.state === 1 && F.t > 10))) { F.on = false; for (let k = 0; k < PER; k++) bird[f * PER + k].on = false; }
      if (!F.on && findSpot(tmpSpot, 28, 62, 0.9, 50)) {
        const bio = biomeAt(tmpSpot.x, tmpSpot.z); if (bio === 'town' || bio === 'snow') continue;
        F.on = true; F.x = tmpSpot.x; F.z = tmpSpot.z; F.state = 0; F.t = 0; F.perch = bio === 'forest' ? 5.5 : 0;
        for (let k = 0; k < PER; k++) {
          const b = bird[f * PER + k], a = Math.random() * 6.28, r = Math.random() * 3;
          b.on = true; b.x = F.x + Math.cos(a) * r; b.z = F.z + Math.sin(a) * r; b.y = ground(b.x, b.z) + 0.06 + (F.perch ? F.perch + Math.random() * 3 : 0);
          b.yaw = Math.random() * 6.28; b.s = 0.55 + Math.random() * 0.2; b.fold = true; b.flapY = 1; b.roll = 0; b.vx = b.vy = b.vz = 0;
        }
        break;
      }
    }
  }
  for (let f = 0; f < FLOCKS; f++) {
    const F = flocks[f]; if (!F.on) continue;
    F.t += dt;
    const pdx = F.x - P.pos.x, pdz = F.z - P.pos.z, pd = Math.hypot(pdx, pdz);
    if (F.state === 0) {
      const fast = P.vel.x * P.vel.x + P.vel.z * P.vel.z > 64;
      let scare = pd < (P.crouch ? 4.5 : fast ? 16 : 10) + (F.perch ? 2 : 0);
      if (!scare && F.t > 0.3) { F.t = 0; for (const e of wild) if (e.wild.mode === 'flee' && Math.hypot(e.pos.x - F.x, e.pos.z - F.z) < 7) { scare = true; break; } }
      if (scare) {
        // up and away from whatever came too close
        F.state = 1; F.t = 0;
        const away = Math.atan2(pdx, pdz);
        for (let k = 0; k < PER; k++) {
          const b = bird[f * PER + k], h = away + (Math.random() - 0.5) * 1.4, sp = 7 + Math.random() * 3;
          b.vx = Math.sin(h) * sp; b.vz = Math.cos(h) * sp; b.vy = 3.5 + Math.random() * 2.5; b.yaw = h; b.fold = false; b.ph = Math.random() * 6;
        }
      } else if (pd < 70) {
        // pecking about: a small hop now and then
        for (let k = 0; k < PER; k++) { const b = bird[f * PER + k]; b.ph += dt * 3; if (!F.perch) b.y = ground(b.x, b.z) + 0.06 + Math.max(0, Math.sin(b.ph + k)) * 0.05; putBird(f * PER + k); }
      }
    } else {
      for (let k = 0; k < PER; k++) {
        const b = bird[f * PER + k]; if (!b.on) continue;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy = Math.max(1.2, b.vy - dt * 0.5);
        b.ph += dt * 22; b.flapY = Math.sin(b.ph); b.roll = Math.sin(b.ph * 0.13) * 0.3;
        putBird(f * PER + k);
      }
    }
  }
}
function updateSoarers(dt) {
  const P = G.player, day = G.time > 6.5 && G.time < 19.5, base = FLOCKS * PER;
  soarC.x += (P.pos.x - soarC.x) * Math.min(1, dt * 0.05); soarC.z += (P.pos.z - soarC.z) * Math.min(1, dt * 0.05);
  if (Math.hypot(P.pos.x - soarC.x, P.pos.z - soarC.z) > 160) { soarC.x = P.pos.x; soarC.z = P.pos.z; }
  for (let k = 0; k < SOAR; k++) {
    const b = bird[base + k];
    b.on = day; if (!day) { putBird(base + k); continue; }
    b.ph += dt * (0.14 + k * 0.02);
    const R = 26 + k * 9, cx = soarC.x + (k % 2 ? 40 : -30), cz = soarC.z + (k > 1 ? 35 : -25);
    b.x = cx + Math.cos(b.ph) * R; b.z = cz + Math.sin(b.ph) * R; b.y = Math.max(ground(cx, cz), 4) + 42 + k * 6 + Math.sin(b.ph * 0.7) * 3;
    b.yaw = -b.ph; b.roll = -0.35; b.s = k % 2 ? 2.0 : 2.6; b.fold = false;
    b.flapY = Math.sin(b.ph * 9) > 0.92 ? Math.sin(b.ph * 60) : 1;   // glide, with a few lazy beats now and then
    putBird(base + k);
  }
}
function updateBats(dt) {
  const base = FLOCKS * PER + SOAR, t = G.time;
  if (bats && (t < 18 || t > 22 || Math.hypot(bats.x - G.player.pos.x, bats.z - G.player.pos.z) > 95)) { bats = null; for (let k = 0; k < BATS; k++) { bird[base + k].on = false; putBird(base + k); } }
  if (!bats) return;
  const gy = ground(bats.x, bats.z);
  for (let k = 0; k < BATS; k++) {
    const b = bird[base + k]; b.on = true; b.ph += dt * (1.3 + (k % 5) * 0.22);
    const a = b.ph + k * 1.7, R = 4 + (k % 4) * 2.6 + Math.sin(b.ph * 2.3 + k) * 2;
    const nx = bats.x + Math.cos(a) * R, nz = bats.z + Math.sin(a * 1.13) * R;
    b.yaw = Math.atan2(nx - b.x, nz - b.z); b.x = nx; b.z = nz; b.y = gy + 3.5 + (k % 3) * 1.6 + Math.sin(b.ph * 3.1 + k) * 1.2;
    b.s = 0.55; b.fold = false; b.flapY = Math.sin(b.ph * 26); b.roll = 0;
    putBird(base + k);
  }
}
function updateFish(dt) {
  if (!fish.on) { fishIM.visible = false; return; }
  const P = G.player, t = performance.now() * 0.001;
  fishIM.visible = true;
  const pd = Math.hypot(P.pos.x - fish.x, P.pos.z - fish.z);
  fish.scare = Math.max(0, Math.min(1, fish.scare + (pd < 4 ? dt * 3 : -dt * 0.4)));
  for (let i = 0; i < FISH; i++) {
    const a = fishPh[i * 3] + t * (0.35 + (i % 4) * 0.08) * (1 + fish.scare * 2), R = 0.8 + (i % 5) * 0.55 + fish.scare * 5;
    const x = fish.x + Math.cos(a) * R + Math.sin(fishPh[i * 3 + 1] + t * 0.2) * 1.5, z = fish.z + Math.sin(a) * R * 0.8 + Math.cos(fishPh[i * 3 + 2] + t * 0.17) * 1.5;
    // stay in water: a fish that would beach itself is tucked under the bed instead
    const gy = ground(x, z);
    Eu.set(0, -a, 0); Qt.setFromEuler(Eu); Ps.set(x, gy > -0.22 ? -3 : Math.max(-0.16, gy + 0.1) - 0.0, z); Sc.setScalar(0.8 + (i % 3) * 0.3);
    Mx.compose(Ps, Qt, Sc); fishIM.setMatrixAt(i, Mx);
  }
  fishIM.instanceMatrix.needsUpdate = true;
}
function updateButterflies(dt) {
  if (!meadow.on) { flyIM.visible = false; return; }
  flyIM.visible = true;
  const t = performance.now() * 0.001;
  for (let i = 0; i < FLIES; i++) {
    const a = flyPh[i * 3] + t * 0.5, x = meadow.x + Math.cos(a) * (2 + i * 0.7) + Math.sin(t * 0.9 + flyPh[i * 3 + 1]) * 1.6, z = meadow.z + Math.sin(a * 1.2) * (2 + i * 0.6) + Math.cos(t * 0.8 + flyPh[i * 3 + 2]) * 1.6;
    Eu.set(0, -a * 1.2 + Math.sin(t * 3 + i) * 0.8, 0); Qt.setFromEuler(Eu);
    Ps.set(x, ground(x, z) + 0.5 + Math.sin(t * 2.1 + flyPh[i * 3 + 1]) * 0.3 + (i % 3) * 0.25, z); Sc.set(1, Math.sin(t * 16 + i * 2), 1);
    Mx.compose(Ps, Qt, Sc); flyIM.setMatrixAt(i, Mx);
  }
  flyIM.instanceMatrix.needsUpdate = true;
}
function updateFireflies() {
  if (!glow.on) { fireflies.visible = false; return; }
  fireflies.visible = true;
  const t = performance.now() * 0.001, pos = fireflies.geometry.attributes.position, col = fireflies.geometry.attributes.color, gy = Math.max(0, ground(glow.x, glow.z));
  for (let i = 0; i < GLOW; i++) {
    const p0 = glowPh[i * 4], p1 = glowPh[i * 4 + 1], p2 = glowPh[i * 4 + 2], R = 2 + (i % 7) * 1.6;
    pos.setXYZ(i, glow.x + Math.cos(p0 + t * 0.11) * R + Math.sin(t * 0.5 + p1) * 0.8, gy + 0.5 + (i % 5) * 0.35 + Math.sin(t * 0.7 + p2) * 0.4, glow.z + Math.sin(p0 * 1.3 + t * 0.09) * R + Math.cos(t * 0.45 + p2) * 0.8);
    const b = Math.max(0, Math.sin(t * (0.8 + (i % 4) * 0.25) + glowPh[i * 4 + 3])) ** 3 * 2.6;
    col.setXYZ(i, 0.75 * b, 1.0 * b, 0.3 * b);
  }
  pos.needsUpdate = true; col.needsUpdate = true;
}
// every couple of seconds: where should the fish, butterflies, fireflies and bats be?
function pickAnchors() {
  const P = G.player, wet = G.weather === 'rain' || G.weather === 'storm', t = G.time;
  if (fish.on && Math.hypot(fish.x - P.pos.x, fish.z - P.pos.z) > 45) fish.on = false;
  if (!fish.on && findSpot(fish, 5, 30, -1.3, -0.4)) { fish.on = true; fish.scare = 0; }
  const day = t > 7 && t < 18.5 && !wet;
  if (meadow.on && (!day || Math.hypot(meadow.x - P.pos.x, meadow.z - P.pos.z) > 45)) meadow.on = false;
  if (!meadow.on && day && findSpot(tmpSpot, 8, 28, 1.2, 26, 4) && biomeAt(tmpSpot.x, tmpSpot.z) === 'meadow') { meadow.on = true; meadow.x = tmpSpot.x; meadow.z = tmpSpot.z; }
  const night = (t > 20.2 || t < 4.6) && !wet;
  if (glow.on && (!night || Math.hypot(glow.x - P.pos.x, glow.z - P.pos.z) > 60)) glow.on = false;
  if (!glow.on && night && findSpot(glow, 6, 40, 0.05, 1.4, 30)) glow.on = true;
  if (!bats && t >= 18 && t <= 22) for (const c of CAVES) if (Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 80) { bats = c; break; }
}
function hideSwarms() {
  if (!birdIM) return;
  birdIM.visible = fishIM.visible = flyIM.visible = fireflies.visible = false;
}

// ---------------------------------------------------------------- wiring
let spawnT = 1, pruneT = 0;
on('tick', (dt) => {
  if (G.instance) return;
  const P = G.player;
  if (!birdIM) buildSwarms();
  // the animals
  spawnT -= dt; pruneT -= dt;
  if (spawnT <= 0) { spawnT = 1.6; if (wild.length < MAX_WILD) trySpawn(); }
  if (pruneT <= 0) {
    pruneT = 0.7;
    for (let i = wild.length - 1; i >= 0; i--) {
      const e = wild[i];
      if (e.dead) { wild.splice(i, 1); continue; }                    // the corpse stays with the core until searched
      if (!G.enemies.includes(e)) { wild.splice(i, 1); continue; }
      if (Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) > DESPAWN) { removeWild(e); wild.splice(i, 1); }
    }
    // wolves that finished a hunt far from anyone are taken off the board
    for (let i = hunters.length - 1; i >= 0; i--) {
      const w = hunters[i];
      if (w.dead || !G.enemies.includes(w)) { hunters.splice(i, 1); continue; }
      if (w.state !== 'chase' && Math.hypot(w.pos.x - P.pos.x, w.pos.z - P.pos.z) > 150) { removeWild(w); hunters.splice(i, 1); }
    }
  }
  huntT -= dt;
  if (huntT <= 0) huntT = startHunt() ? 150 + Math.random() * 120 : 20;
  // the swarms
  birdIM.visible = true;
  anchorT -= dt; if (anchorT <= 0) { anchorT = 2; pickAnchors(); }
  updateFlocks(dt); updateSoarers(dt); updateBats(dt);
  birdIM.instanceMatrix.needsUpdate = true;
  updateFish(dt); updateButterflies(dt); updateFireflies();
});
function resetSwarms() { for (const F of flocks) F.on = false; for (const b of bird) b.on = false; fish.on = meadow.on = glow.on = false; bats = null; for (let i = 0; i < bird.length; i++) putBird(i); }
on('newGame', () => { clearWild(false); resetSwarms(); spawnT = 1; huntT = 70 + Math.random() * 60; });
on('load', () => { clearWild(false); resetSwarms(); spawnT = 1; });
on('instanceEnter', () => { clearWild(true); resetSwarms(); hideSwarms(); });

window.__life = Object.assign(window.__life || {}, {
  wild: { list: wild, hunters, flocks, bird, fish, meadow, glow, spawnGroup, startHunt, trySpawn, MAX: MAX_WILD, biomeAt,
    meshes: () => ({ birds: birdIM, fish: fishIM, flies: flyIM, fireflies }), bats: () => bats },
});
