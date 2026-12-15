// Town life. The people of Ashvale and Brindleford keep a daily round: their work spot by day, the inn
// yard (or the fire on Brindleford's green) in the evening, their own door at night. Around them, a few
// unnamed folk: farmers, a goodwife, two children playing tag, wardens patrolling the east road, travellers
// on the roads by day, chickens, a dog and a cat.
//
// Rules this file keeps: a named NPC is never removed and npc.pos is always where it stands, so quests,
// dialogue and shops work wherever it is. Only the ten core NPCs walk; the story's own people stay put.
// Walking stops while the player is close. Nothing here runs inside an instance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from './state.js';
import { ground, resolveCollision, moveCircle } from './world.js';
import { humanoid, animHumanoid, animQuad } from './models.js';
import { damageEnemy } from './entities.js';
import { on, registerPlace, addDialogueMod } from './ext.js';
import { wrapAngle } from './util.js';
import { notify } from './ui.js';
import { M, addMesh, addBox, campfire } from './world.js';
import { findPath, walkPath, addIt, isNight, pick } from './life.js';
import { chickenModel, dogModel, catModel } from './lifeModels.js';

// ---------------------------------------------------------------- the daily round of the named folk
// work = where the core put them. eve / home are [x, z]; a missing one means "stay at work".
// `st` staggers each person's hours a little so the village does not move as one.
export const SCHED = {
  maren:   { eve: [-6, -9.5], home: [0, -20.2], st: 0.25 },
  torvald: { eve: [-13, -9.5], home: [-22.4, 26], st: 0 },
  brenna:  { eve: [-13.5, -15.5], home: [7.2, 18.4], st: 0.4 },
  hilde:   { eve: [-10, -5.5], st: -0.3 },
  ysolde:  { eve: [-12.5, -1.5], home: [31.4, -12], st: 0.15 },
  rolf:    { eve: [-9.5, -13.5], st: 0.55 },            // the captain keeps the night watch at his post
  eirik:   { eve: [295.5, 70], home: [293.4, 48], st: 0.1 },
  ylva:    { eve: [301.3, 70.5], home: [304.4, 92], st: -0.2 },
  halvard: { eve: [298.5, 64.3], home: [285.9, 90], st: 0.35 },
};
const SHOPKEEPERS = { ysolde: 'My stall is shut for the night. Come back after sunrise and I will lay everything out again.',
  brenna: 'The forge is banked for the night. Bring it to me in the morning.',
  hilde: 'Not by candlelight, dear. My eyes are for the morning now.',
  ylva: 'The remedies are locked away until morning. If you are bleeding, say so. Otherwise, sleep.',
  halvard: 'Armory is closed. I count blades at dawn and sell them after.' };
const TRADE = /(wares|remedies|what you have|\(Smithing\)|\(Enchanting\)|\(Alchemy\))/;
export const shopClosed = () => isNight();
addDialogueMod((n, d) => {
  const line = SHOPKEEPERS[n.id]; if (!line || !shopClosed() || !d.options) return;
  for (const o of d.options) if (TRADE.test(o.label)) o.fn = () => ({ speaker: n.name, text: line, options: [{ label: 'Farewell.', fn: () => null }] });
});

// rain and storms send people indoors: the evening gathering is skipped and the unnamed folk go home
const wet = () => G.weather === 'rain' || G.weather === 'storm';
export function slotOf(id) {
  const s = SCHED[id], t = ((G.time - (s.st || 0)) % 24 + 24) % 24;
  const slot = t >= 6 && t < 18 ? 'work' : t >= 18 && t < 21.5 ? 'eve' : 'home';
  return slot === 'eve' && wet() && s.home ? 'home' : slot;   // nobody sits in the inn yard in the rain
}
function spotOf(n, slot) { const s = SCHED[n.id]; const p = s[slot]; return p ? p : n.life.work; }
const WALK = 1.45;
const avoid = [];
function avoidList(self) {
  avoid.length = 0;
  for (const o of G.npcs) if (o !== self && !(o.life && o.life.path)) avoid.push({ x: o.pos.x, z: o.pos.z, r: 3.3 });
  return avoid;
}
function plan(n) {
  const L = n.life, [tx, tz] = spotOf(n, L.want);
  if (Math.hypot(tx - n.pos.x, tz - n.pos.z) < 0.4) { L.slot = L.want; L.path = null; return; }
  const p = findPath(n.pos.x, n.pos.z, tx, tz, avoidList(n)) || findPath(n.pos.x, n.pos.z, tx, tz, null);
  if (p) { L.path = p; L.pi = 2; L.fails = 0; n.col.dead = true; return; }
  // no way through (something was dropped across the lane): try again shortly, and step there unseen if it keeps failing
  L.fails = (L.fails || 0) + 1; L.retry = 4;
  if (L.fails >= 3 && Math.hypot(G.player.pos.x - n.pos.x, G.player.pos.z - n.pos.z) > 30) place(n, L.want);
}
function settle(n) {
  const L = n.life; L.path = null; L.slot = L.want;
  moveCircle(n.col, n.pos.x, n.pos.z); n.col.dead = false; n.anim.move = 0;
  // face the middle of the village
  const c = n.pos.x > 150 ? 305 : 0, cz = n.pos.x > 150 ? 70 : 0;
  n.yaw = n.id in FACING && L.slot === 'work' ? FACING[n.id] : Math.atan2(c - n.pos.x, cz - n.pos.z);
}
const FACING = {};
function place(n, slot) {
  const L = n.life, [x, z] = spotOf(n, slot);
  L.want = slot; n.pos.set(x, ground(x, z), z); n.mesh.position.copy(n.pos); settle(n);
}
function initSched() {
  for (const n of G.npcs) {
    if (!SCHED[n.id] || n.life) continue;
    n.life = { work: [n.pos.x, n.pos.z], slot: 'work', want: 'work', path: null, pi: 0, acc: 0, retry: 0 };
    FACING[n.id] = n.yaw;
  }
}
function snapAll() { initSched(); for (const n of G.npcs) if (n.life && SCHED[n.id]) place(n, slotOf(n.id)); }
const walker = { pos: null, yaw: 0, path: null, pi: 0 };
function tickNPC(n, dt) {
  const L = n.life, P = G.player;
  const pd = Math.hypot(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
  // far-off people are moved in coarse steps a couple of times a second
  if (pd > 100) { L.acc += dt; if (L.acc < 0.5) return; dt = L.acc; }
  L.acc = 0;
  if (n.id === 'brenna' && (L.slot !== 'work' || L.path)) n.hammerT = 3;   // no hammering away from the anvil
  const want = slotOf(n.id);
  if (!L.path) {
    if (want !== L.slot || want !== L.want) { L.retry -= dt; if (L.retry <= 0) { L.want = want; plan(n); } }
    return;
  }
  if (pd < 4.5) {
    // someone wants a word: stand still and be solid until they move on
    if (n.col.dead) { moveCircle(n.col, n.pos.x, n.pos.z); n.col.dead = false; }
    n.anim.move = 0; return;
  }
  n.col.dead = true;
  walker.pos = n.pos; walker.yaw = n.yaw; walker.path = L.path; walker.pi = L.pi;
  const arrived = walkPath(walker, dt, WALK);
  L.pi = walker.pi; n.yaw = walker.yaw;
  n.mesh.position.copy(n.pos);
  n.anim.move = WALK / 5.5; n.anim.phase += dt * (2.2 + WALK * 0.9);
  if (arrived) { if (L.want !== want) { L.want = want; plan(n); if (!L.path) settle(n); } else settle(n); }
}

// ---------------------------------------------------------------- unnamed folk
const LOOKS = {
  farmer: { skin: 0xd09878, hair: 0x6a4a2a, hairStyle: 'short', beard: 0x6a4a2a, beardStyle: 'full', face: { eyeCol: 0x5a6a4a, age: 0.5, freckles: true },
    outfit: { type: 'tunic', base: 0x6a6a40, trim: 0x3a3a22 }, bareArms: true, pants: { base: 0x4a3b2a, wraps: 0x6a5a40 }, boots: 0x3a2a1c },
  farmerB: { skin: 0xc89070, hair: 0x9a8a6a, hairStyle: 'bald', beard: 0x9a8a7a, beardStyle: 'long', face: { eyeCol: 0x5a7a9a, age: 0.8 },
    outfit: { type: 'tunic', base: 0x5a4a3a, trim: 0x2a221a, apron: 0x6a5a40 }, pants: { base: 0x3a342c }, boots: 0x2a1c12 },
  wife: { build: 'female', skin: 0xe0ae8c, hair: 0x8a5a2a, hairStyle: 'bun', face: { female: true, eyeCol: 0x5a7a4a, age: 0.3 },
    outfit: { type: 'robe', base: 0x5a6a7a, trim: 0x2a3a4a, accent: 0xc8c0a0, apron: 0xd8ccb0 }, skirt: 'robe', boots: 0x3a2a1c },
  wifeB: { build: 'female', skin: 0xd8a888, hair: 0x3a2a1a, hairStyle: 'braid', face: { female: true, eyeCol: 0x4a3a2a, age: 0.5 },
    outfit: { type: 'robe', base: 0x7a4a3a, trim: 0x4a2a1a, accent: 0xd8b080, apron: 0xc8bca0 }, skirt: 'robe', boots: 0x3a2a1c },
  girl: { scale: 0.62, build: 'female', skin: 0xe6c0a2, hair: 0xc89a4a, hairStyle: 'braid', face: { female: true, eyeCol: 0x5a8aa8, freckles: true },
    outfit: { type: 'tunic', base: 0x8a5a6a, trim: 0x4a2a3a }, pants: { base: 0x4a3b2a }, boots: 0x3a2a1c },
  boy: { scale: 0.66, skin: 0xd8a888, hair: 0x4a3020, hairStyle: 'short', face: { eyeCol: 0x4a6a3a, freckles: true },
    outfit: { type: 'tunic', base: 0x4a6a5a, trim: 0x2a3a2a }, pants: { base: 0x3a3022 }, boots: 0x2a1c12 },
  warden: { skin: 0xd8a080, hair: 0x4a3626, beard: 0x5a4430, beardStyle: 'full', face: { eyeCol: 0x5a7a9a, age: 0.4 },
    outfit: { type: 'chain', tabard: 0x2a4a7a, accent: 0xd8b050 }, pants: { base: 0x3a3a3a }, helmet: { col: 0x9a9a9a }, gloves: 0x3a2618, weapon: 'sword', shield: { paint: 0x2a4a7a, design: 'stripe' } },
  wardenB: { build: 'female', skin: 0xd09878, hair: 0x8a5a2a, hairStyle: 'ponytail', face: { female: true, eyeCol: 0x5a6a4a, scar: true },
    outfit: { type: 'chain', tabard: 0x2a4a7a, accent: 0xd8b050 }, pants: { base: 0x3a3a3a }, helmet: { col: 0x9a9a9a }, gloves: 0x3a2618, weapon: 'axe' },
  traveller: { skin: 0xc89070, hair: 0x2a1a10, hairStyle: 'long', beard: 0x2a1a10, beardStyle: 'full', face: { eyeCol: 0x4a3a2a, age: 0.4 },
    outfit: { type: 'leather', base: 0x5a4a38, trim: 0x2a1c10 }, pants: { base: 0x3a3022, wraps: 0x5a4a30 }, hood: 0x4a4a3a, cape: 0x4a4a3a, boots: 0x2a1c12 },
  pilgrim: { build: 'female', skin: 0xe2b89a, hair: 0xa8a8a8, hairStyle: 'long', face: { female: true, eyeCol: 0x6a8aa8, age: 0.8 },
    outfit: { type: 'robe', base: 0x6a6258, trim: 0x3a342c, accent: 0xb8b0a0 }, skirt: 'robe', hood: 0x5a5248, boots: 0x3a2a1c },
};
const LINES = {
  farmer: ['Cabbages are coming on. No thanks to the rabbits.', 'Rain by evening, my knee says.', 'Mind the rows, friend.', 'Wolves took a hen last week. Rolf says he is looking into it.'],
  wife: ['Water does not carry itself.', 'If you see my two, tell them supper is at dusk.', 'Ysolde has new thread in. Dear, but good.', 'A quiet day. I will take it.'],
  child: ['You cannot catch me!', 'Is that a real sword?', 'Brenna says I can pump the bellows when I am bigger.', 'We saw a fox by the wall. A real one!'],
  warden: ['Road is clear as far as the wagon. Past that, keep a hand on your hilt.', 'Captain Rolf has us walking to Brindleford and back. My boots have opinions.', 'Travel by day if you can.', 'Bandits try the east road now and then. Fewer, lately.'],
  traveller: ['Long way to Brindleford. Longer back.', 'Is the Sleeping Stag as good as they say?', 'I keep to the road. You should too.', 'Saw deer on the rise this morning. A good sign.'],
  evening: ['Gunnar pours a fair cup.', 'Good to sit down at last.', 'Another day done.'],
};
export const MAX_FOLK = 12;
const folk = [];
function mkFolk(kind, name, look, x, z, o = {}) {
  if (folk.length >= MAX_FOLK) return null;
  const mesh = humanoid(LOOKS[look]);
  const p = { kind, name, mesh, parts: mesh.userData.parts, pos: new THREE.Vector3(x, ground(x, z), z), yaw: 0, path: null, pi: 0, speed: o.speed || 1.4, hidden: false, t: Math.random() * 3, acc: 0, mode: '', mate: null,
    anim: { t: Math.random() * 10, phase: Math.random() * 6, move: 0, stance: false, atk: 0, hitT: 0, stun: false, deadT: -1 }, ...o };
  mesh.position.copy(p.pos); G.scene.add(mesh);
  p.it = addIt({ pos: p.pos, range: 2.6, label: `Greet the ${name}`, hidden: () => p.hidden, act: () => greet(p) });
  folk.push(p);
  return p;
}
function greet(p) {
  const pool = p.kind !== 'child' && p.mode === 'eve' ? LINES.evening.concat(LINES[p.kind]) : LINES[p.kind];
  notify(`${p.name[0].toUpperCase() + p.name.slice(1)}: "${pick(pool)}"`, 'bark');
  p.yaw = Math.atan2(G.player.pos.x - p.pos.x, G.player.pos.z - p.pos.z);
}
function go(p, x, z, then) {
  const path = findPath(p.pos.x, p.pos.z, x, z, avoidList(null)) || findPath(p.pos.x, p.pos.z, x, z, null);
  if (!path) { p.pos.set(x, ground(x, z), z); p.path = null; if (then) then(p); return; }   // no route: be there (they are scenery, not quest folk)
  p.path = path; p.pi = 2; p.then = then;
}
function road(p, pts, then) { p.path = pts; p.pi = 0; p.then = then; }
const hourOf = (p) => ((G.time - (p.st || 0)) % 24 + 24) % 24;

// villagers with a round: { day: [[x, z], ...], eve: [x, z], door: [x, z] }
function villagerThink(p) {
  const t = hourOf(p), R = p.round;
  const want = wet() ? 'in' : t >= 6.3 && t < 17.6 ? 'day' : t >= 17.6 && t < 21 ? 'eve' : 'in';
  if (want === 'in') {
    if (p.hidden) { p.t = 3; return; }
    p.mode = 'in'; go(p, R.door[0], R.door[1], (q) => { q.hidden = true; }); return;
  }
  if (p.hidden) { p.hidden = false; p.pos.set(R.door[0], ground(R.door[0], R.door[1]), R.door[1]); }
  if (want === 'eve') { if (p.mode !== 'eve') { p.mode = 'eve'; go(p, R.eve[0], R.eve[1]); } else p.t = 3; return; }
  // by day: move between the day spots, working at each for a while
  p.mode = 'day';
  const s = pick(R.day);
  if (Math.hypot(s[0] - p.pos.x, s[1] - p.pos.z) < 0.5) { p.t = 4; return; }
  go(p, s[0], s[1], (q) => { q.t = 14 + Math.random() * 22; });
}
// children: one runs, the other chases; swap on a catch
const PLAY = { x0: 5, x1: 14, z0: 7, z1: 15 };
function childThink(p) {
  const t = hourOf(p);
  if (t < 8 || t >= 18.4 || wet()) {
    if (p.hidden) { p.t = 3; return; }
    p.mode = 'in'; p.speed = 2.2; go(p, p.door[0], p.door[1], (q) => { q.hidden = true; }); return;
  }
  if (p.hidden || p.mode !== 'play') {
    if (p.hidden) { p.hidden = false; p.pos.set(p.door[0], ground(p.door[0], p.door[1]), p.door[1]); }
    p.mode = 'play'; go(p, PLAY.x0 + Math.random() * 9, PLAY.z0 + Math.random() * 8); return;
  }
  const inBox = p.pos.x > PLAY.x0 - 1 && p.pos.x < PLAY.x1 + 1 && p.pos.z > PLAY.z0 - 1 && p.pos.z < PLAY.z1 + 1;
  if (!inBox) { go(p, PLAY.x0 + Math.random() * 9, PLAY.z0 + Math.random() * 8); return; }
  // inside the play square the ground is open, so straight lines will do
  let tx, tz;
  if (p.it8 && p.mate && p.mate.mode === 'play' && !p.mate.hidden) { tx = p.mate.pos.x; tz = p.mate.pos.z; }
  else { tx = PLAY.x0 + Math.random() * 9; tz = PLAY.z0 + Math.random() * 8; }
  tx = Math.max(PLAY.x0, Math.min(PLAY.x1, tx)); tz = Math.max(PLAY.z0, Math.min(PLAY.z1, tz));
  p.path = [tx, tz]; p.pi = 0; p.speed = p.it8 ? 3.6 : 3.3;
  p.then = (q) => {
    q.t = q.it8 ? 0.1 : 0.4 + Math.random() * 1.2;
    if (q.it8 && q.mate && Math.hypot(q.mate.pos.x - q.pos.x, q.mate.pos.z - q.pos.z) < 1.3) { q.it8 = false; q.mate.it8 = true; q.t = 0.3; q.mate.t = 1.6; q.mate.path = null; }
  };
}
// road walkers: wardens go there and back for ever; travellers walk one way by day and are gone
export const EAST_ROAD = [46, 9.2, 100, 20, 200, 40, 250, 53, 280, 65];
const ROUTES = [EAST_ROAD, [-11.5, 46, -20, 80, -28, 110], [37.5, -29.5, 62, -49]];
const rev = (pts) => { const o = []; for (let i = pts.length - 2; i >= 0; i -= 2) o.push(pts[i], pts[i + 1]); return o; };
function wardenThink(p) {
  if (p.lead) { p.t = 1; return; }               // the second warden just keeps station on the first
  p.leg = !p.leg; road(p, p.leg ? EAST_ROAD.slice() : rev(EAST_ROAD), null);
}
function travellerThink(p) {
  const t = G.time;
  if (t < 7 || t > 16.5) { p.hidden = true; p.t = 5; return; }
  // set out from one end of a road
  const r = pick(ROUTES), pts = Math.random() < 0.5 ? r.slice() : rev(r);
  if (Math.hypot(G.player.pos.x - pts[0], G.player.pos.z - pts[1]) < 35) { p.t = 6; return; }   // not out of thin air in front of the player
  p.hidden = false; p.pos.set(pts[0], ground(pts[0], pts[1]), pts[1]);
  road(p, pts, (q) => { q.hidden = true; q.t = 25 + Math.random() * 50; });
}
// a warden fights what it meets on the road, when the player is near enough to see it
function wardenFight(p, dt) {
  const P = G.player;
  p.scanT = (p.scanT || 0) - dt;
  if (p.scanT <= 0) {
    p.scanT = 0.4; p.foe = null;
    if (Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z) < 55) {
      let best = 15;
      for (const e of G.enemies) { if (e.dead || e.def.wild || e.type === 'dragon' || e.prey) continue; const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z); if (d < best) { best = d; p.foe = e; } }
    }
  }
  const e = p.foe; if (!e || e.dead) { p.foe = null; p.anim.stance = false; return false; }
  const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1, reach = 1.5 + e.def.radius;
  p.yaw += wrapAngle(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 8); p.anim.stance = true;
  if (d > reach) { p.pos.x += dx / d * 4.6 * dt; p.pos.z += dz / d * 4.6 * dt; resolveCollision(p.pos, 0.4); p.pos.y = ground(p.pos.x, p.pos.z); p.anim.move = 0.8; p.anim.phase += dt * 6; }
  else {
    p.anim.move = 0; p.cd = (p.cd || 0) - dt;
    if (p.cd <= 0) { p.cd = 1.5; p.anim.atk = 1; p.hitAt = 0.45; }
  }
  if (p.hitAt > 0) { p.hitAt -= dt; if (p.hitAt <= 0 && d < reach + 0.8) damageEnemy(e, 13 + G.player.level * 1.5, { poise: 12 }); }
  return true;
}
function tickFolk(p, dt) {
  const P = G.player, pd = Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z);
  if (pd > 110) { p.acc += dt; if (p.acc < 0.5) return; dt = p.acc; }
  p.acc = 0;
  const near = pd < 150 && !p.hidden;
  if (p.mesh.visible !== near) p.mesh.visible = near;
  if (p.hidden) { p.t -= dt; if (p.t <= 0) { p.t = 2; p.think(p); } return; }
  const A = p.anim;
  A.atk = Math.max(0, A.atk - dt / 0.6);
  if (p.kind === 'warden' && wardenFight(p, dt)) { /* fighting */ }
  else if (p.lead) {
    // keep two paces behind and to the side of the leader
    const L = p.lead, tx = L.pos.x - Math.sin(L.yaw) * 1.8 + Math.cos(L.yaw) * 1.1, tz = L.pos.z - Math.cos(L.yaw) * 1.8 - Math.sin(L.yaw) * 1.1;
    const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 30 || (pd > 110 && d > 1)) { p.pos.set(tx, ground(tx, tz), tz); A.move = 0; }
    else if (d > 0.5 && !(pd < 3.2)) { const sp = Math.min(d > 4 ? 4.5 : p.speed * 1.15, d / dt); p.pos.x += dx / d * sp * dt; p.pos.z += dz / d * sp * dt; p.pos.y = ground(p.pos.x, p.pos.z); p.yaw += wrapAngle(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 8); A.move = sp / 5.5; A.phase += dt * (2.2 + sp * 0.9); }
    else A.move = 0;
  } else if (p.path) {
    if (pd < 3.2) { A.move = 0; p.yaw += wrapAngle(Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z) - p.yaw) * Math.min(1, dt * 4); }
    else if (walkPath(p, dt, p.speed)) { p.path = null; A.move = 0; const th = p.then; p.then = null; p.t = 2; if (th) th(p); }
    else { A.move = p.speed / 5.5; A.phase += dt * (2.2 + p.speed * 0.9); }
  } else {
    A.move = 0; p.t -= dt;
    if (p.t <= 0) { p.t = 2; p.think(p); }
    // working the rows: a swing of the hoe now and then
    else if (p.kind === 'farmer' && p.mode === 'day' && pd > 4) { p.workT = (p.workT || 0) - dt; if (p.workT <= 0) { p.workT = 2.2; A.atk = 1; } }
  }
  if (pd < 110) { p.mesh.position.copy(p.pos); p.mesh.rotation.y = p.yaw; if (pd < 80) animHumanoid(p.parts, A, dt); }
}

// ---------------------------------------------------------------- chickens, a dog, a cat
const critters = [];
export const MAX_CRITTERS = 10;
function mkCritter(kind, mesh, x, z, r, speed, quad) {
  if (critters.length >= MAX_CRITTERS) return null;
  const c = { kind, mesh, parts: mesh.userData.parts, pos: new THREE.Vector3(x, ground(x, z), z), yaw: Math.random() * 6, home: { x, z, r }, t: Math.random() * 4, go: false, tx: x, tz: z, speed, quad, run: 0,
    anim: { t: Math.random() * 10, t0: Math.random() * 6, phase: Math.random() * 6, move: 0, stance: false, atk: 0, hitT: 0, stun: false, deadT: -1, graze: true } };
  mesh.position.copy(c.pos); G.scene.add(mesh); critters.push(c);
  return c;
}
function tickCritter(c, dt) {
  const P = G.player, dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z, pd = Math.hypot(dx, dz);
  const vis = pd < 85; if (c.mesh.visible !== vis) c.mesh.visible = vis;
  if (!vis) return;
  const A = c.anim; let spd = 0;
  c.t -= dt; c.run = Math.max(0, c.run - dt);
  if (c.kind === 'chicken' && pd < 2.6 && P.vel.x * P.vel.x + P.vel.z * P.vel.z > 9) { c.run = 1.2; c.go = true; c.tx = c.pos.x - dx / pd * 5; c.tz = c.pos.z - dz / pd * 5; }
  if (c.kind === 'dog' && !c.go && c.t <= 0 && pd < 14 && pd > 3.2 && Math.random() < 0.6) { c.go = true; c.tx = P.pos.x - dx / pd * 2.4; c.tz = P.pos.z - dz / pd * 2.4; c.run = 2.5; c.t = 6; }
  if (!c.go && c.t <= 0) {
    const a = Math.random() * 6.28, r = Math.random() * c.home.r;
    c.tx = c.home.x + Math.cos(a) * r; c.tz = c.home.z + Math.sin(a) * r; c.go = true; c.t = 8;
  }
  if (c.go) {
    const tx = c.tx - c.pos.x, tz = c.tz - c.pos.z, td = Math.hypot(tx, tz);
    if (td < 0.3 || c.t <= 0) { c.go = false; c.t = (c.kind === 'cat' ? 8 : 2) + Math.random() * (c.kind === 'cat' ? 14 : 5); }
    else {
      spd = c.run > 0 ? c.speed * 2.6 : c.speed;
      const ox = c.pos.x, oz = c.pos.z;
      c.pos.x += tx / td * spd * dt; c.pos.z += tz / td * spd * dt;
      if (resolveCollision(c.pos, 0.2) && Math.hypot(c.pos.x - ox, c.pos.z - oz) < spd * dt * 0.3) c.go = false;   // walked into something: think again
      c.pos.y = ground(c.pos.x, c.pos.z);
      c.yaw += wrapAngle(Math.atan2(tx, tz) - c.yaw) * Math.min(1, dt * 8);
    }
  } else if (c.kind === 'dog' && pd < 4) c.yaw += wrapAngle(Math.atan2(dx, dz) - c.yaw) * Math.min(1, dt * 4);
  A.move = Math.min(1, spd / (c.quad ? 4 : 2.2)); A.phase += dt * (spd ? 3 + spd * 1.6 : 0); A.graze = !spd;
  c.mesh.position.copy(c.pos); c.mesh.rotation.y = c.yaw;
  if (pd < 45) (c.parts.anim || animQuad)(c.parts, A, dt);
}

// ---------------------------------------------------------------- scenery: plots, coops, benches, the green's fire
export const BENCHES = [];
function bench(scene, x, z, alongZ) {
  const y = ground(x, z), g = new THREE.Group(); g.position.set(x, y, z); if (alongZ) g.rotation.y = Math.PI / 2; scene.add(g);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.09, 0.42), M.planks(0xc8a880)); seat.position.y = 0.48; seat.castShadow = true; g.add(seat);
  for (const sx of [-0.8, 0.8]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.38), M.logs()); leg.position.set(sx, 0.24, 0); leg.castShadow = true; g.add(leg); }
  addBox(x, z, alongZ ? 0.25 : 1.0, alongZ ? 1.0 : 0.25, 0.6);
  BENCHES.push({ x, z, y });
}
function plot(scene, cx, cz, w, d) {
  // turned earth in rows, a few cabbages, and a low fence on three sides: three merged meshes in all
  const rows = [], cabs = [], rails = [];
  const put = (list, geo, x, y, z, ry = 0) => { if (ry) geo.rotateY(ry); geo.translate(x, y, z); list.push(geo); };
  for (let r = 0; r < Math.floor(d / 1.1); r++) {
    const z = cz - d / 2 + 0.7 + r * 1.1;
    put(rows, new THREE.BoxGeometry(w - 0.6, 0.18, 0.55), cx, ground(cx, z) + 0.05, z);
    for (let k = 0; k < Math.floor(w / 1.2); k++) { const x = cx - w / 2 + 0.8 + k * 1.2; if ((k + r) % 3) put(cabs, new THREE.SphereGeometry(0.2, 7, 5), x, ground(x, z) + 0.24, z); }
  }
  const side = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 1.6);
    for (let i = 0; i <= n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      put(rails, new THREE.CylinderGeometry(0.06, 0.07, 0.9, 5), x, ground(x, z) + 0.45, z);
      if (i < n) put(rails, new THREE.BoxGeometry(len / n, 0.06, 0.05), x + (bx - ax) / n / 2, ground(x, z) + 0.7, z + (bz - az) / n / 2, -Math.atan2(bz - az, bx - ax));
    }
  };
  side(cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2); side(cx - w / 2, cz - d / 2, cx - w / 2, cz + d / 2); side(cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
  const add = (list, m) => { const o = new THREE.Mesh(mergeGeometries(list.map(g => g.toNonIndexed())), m); o.castShadow = true; o.receiveShadow = true; scene.add(o); };
  add(rows, M.planks(0x6a4a30)); add(cabs, new THREE.MeshStandardMaterial({ color: 0x5a8a3a, roughness: 0.9 })); add(rails, M.logs(0xb8a890));
}
function coop(scene, x, z) {
  const y = ground(x, z);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.1), M.planks(0xb89870)), x, y + 0.65, z);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.4), M.roof()); roof.rotation.z = 0.25; addMesh(scene, roof, x, y + 1.2, z);
  for (const [dx, dz] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 5), M.logs()), x + dx, y + 0.15, z + dz);
  addBox(x, z, 0.8, 0.65, 1.2);
}

registerPlace((scene) => {
  // Ashvale: benches by the inn wall, a fire in the yard, a kitchen plot and coop by the longhouse
  bench(scene, -18.2, -10.3, true); bench(scene, -18.2, -2.2, true);
  campfire(scene, -12.8, -12.2, 0xff7a2a, false);
  plot(scene, 16, -28, 8, 6); coop(scene, 22.5, -29.5);
  // Brindleford: the fire on the green with a bench, and a field on the western slope
  campfire(scene, 298.5, 68, 0xff7a2a, false); bench(scene, 298.5, 71.4, false);
  plot(scene, 282, 56, 8, 6); coop(scene, 288, 53);

  const fa = mkFolk('farmer', 'farmer', 'farmer', 16, -24.2, { think: villagerThink, st: 0.2, round: { day: [[13.5, -24.3], [17, -24.2], [19.5, -24.4], [21, -27]], eve: [-4.5, -4.5], door: [-12, -37.4] } });
  mkFolk('wife', 'goodwife', 'wife', -2.6, 1.8, { think: villagerThink, st: -0.1, round: { day: [[-2.6, 1.8], [-12.5, 20.6], [14, -22.6]], eve: [-8.5, -17.5], door: [-12, -37.4] } });
  const k1 = mkFolk('child', 'girl', 'girl', 7, 9, { think: childThink, door: [8.6, 17.6], st: 0, speed: 3.3, it8: true });
  const k2 = mkFolk('child', 'boy', 'boy', 11, 12, { think: childThink, door: [8.6, 17.6], st: 0.15, speed: 3.3 });
  if (k1 && k2) { k1.mate = k2; k2.mate = k1; }
  mkFolk('farmer', 'farmer', 'farmerB', 282, 52.2, { think: villagerThink, st: 0.3, round: { day: [[279.5, 52.2], [283, 52.3], [285.5, 52.4], [287, 56]], eve: [302, 66.5], door: [312.9, 54] } });
  mkFolk('wife', 'goodwife', 'wifeB', 305, 67.3, { think: villagerThink, st: 0, round: { day: [[305, 67.3], [309, 84], [287.5, 57.5]], eve: [295, 66], door: [312.9, 54] } });
  const w1 = mkFolk('warden', 'road warden', 'warden', 46, 9.2, { think: wardenThink, speed: 1.9 });
  const w2 = mkFolk('warden', 'road warden', 'wardenB', 44, 9, { think: wardenThink, speed: 1.9 }); if (w2) w2.lead = w1;
  mkFolk('traveller', 'traveller', 'traveller', 280, 65, { think: travellerThink, speed: 1.6, hidden: true });
  mkFolk('traveller', 'pilgrim', 'pilgrim', -11.5, 46, { think: travellerThink, speed: 1.35, hidden: true, t: 40 });
  void fa;
  for (const [x, z] of [[20, -26], [22, -27.5], [18.5, -30.5], [23.5, -25]]) mkCritter('chicken', chickenModel([0xe8e0d0, 0xb86a3a, 0x3a3a3a, 0xd8c8a0][critters.length % 4]), x, z, 3.2, 0.7, false);
  for (const [x, z] of [[286, 54.5], [288.5, 56], [285, 57.5]]) mkCritter('chicken', chickenModel([0xb86a3a, 0xe8e0d0, 0xd8c8a0][critters.length % 3]), x, z, 3, 0.7, false);
  mkCritter('dog', dogModel(), -6, 6, 13, 1.5, true);
  mkCritter('cat', catModel(), 300, 80.5, 7, 0.9, true);
});

// ---------------------------------------------------------------- wiring
function resetFolk() {
  for (const p of folk) { p.path = null; p.then = null; p.mode = ''; p.t = Math.random() * 2; p.foe = null; p.leg = false; }
  for (const p of folk) {
    if (p.kind === 'traveller') { p.hidden = true; continue; }
    if (p.kind === 'warden') { p.pos.set(p.lead ? 44 : 46, ground(46, 9.2), p.lead ? 9 : 9.2); continue; }
    // put villagers where the hour says they should be, without the walk
    const t = hourOf(p);
    if (p.kind === 'child') { const out = t >= 8 && t < 18.4; p.hidden = !out; p.mode = out ? 'play' : 'in'; const x = out ? PLAY.x0 + Math.random() * 9 : p.door[0], z = out ? PLAY.z0 + Math.random() * 8 : p.door[1]; p.pos.set(x, ground(x, z), z); continue; }
    const R = p.round, m = t >= 6.3 && t < 17.6 ? 'day' : t >= 17.6 && t < 21 ? 'eve' : 'in', s = m === 'day' ? R.day[0] : m === 'eve' ? R.eve : R.door;
    p.mode = m; p.hidden = m === 'in'; p.pos.set(s[0], ground(s[0], s[1]), s[1]);
  }
  for (const p of folk) { p.mesh.position.copy(p.pos); p.mesh.visible = !p.hidden; }
}
on('newGame', () => { snapAll(); resetFolk(); });
on('load', () => { snapAll(); resetFolk(); });
on('timeSkip', () => { snapAll(); resetFolk(); });
on('tick', (dt) => {
  if (G.instance) return;
  for (const n of G.npcs) if (n.life && SCHED[n.id]) tickNPC(n, dt);
  for (const p of folk) tickFolk(p, dt);
  for (const c of critters) tickCritter(c, dt);
});

window.__life = Object.assign(window.__life || {}, { town: { SCHED, slotOf, folk, critters, BENCHES, snapAll, shopClosed, EAST_ROAD } });
