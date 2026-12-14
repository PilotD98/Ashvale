// The things that live in the delves: cave spiders, the stone Warden, the Hollow's zealots, chanters and
// magi, and the three delve bosses. Stats go into ENEMIES and looks into the model registry; the bosses'
// mechanics are scripted in delves.js.
import * as THREE from 'three';
import { G } from './state.js';
import { ENEMIES, ITEMS } from './data.js';
import { pointBlocked, lineOfSight, ground } from './world.js';
import { humanoid, mat } from './models.js';
import { burst } from './fx.js';
import { sfx } from './audio.js';
import { on, registerModel } from './ext.js';

ITEMS.venomSac = { name: 'Venom Sac', sell: 16, kind: 'misc', desc: 'Cut from a cave spider. Apothecaries pay for these.' };
ITEMS.wardenCore = { name: 'Warden Core', sell: 150, kind: 'misc', desc: 'A warm stone that hums like a struck anvil.' };

const gold = (a, b) => a + Math.floor(Math.random() * (b - a));
Object.assign(ENEMIES, {
  cavespider: { name: 'Cave Spider', lvl: 7, hp: 78, dmg: 14, speed: 7.0, xp: 44, radius: 0.85, height: 1.0, aggro: 26, range: 2.0, cd: 1.2, model: 'cavespider', lunge: true,
    loot: () => ({ items: Math.random() < 0.5 ? { venomSac: 1 } : {} }) },
  broodmother: { name: 'Brood Mother', lvl: 10, hp: 230, dmg: 21, speed: 6.2, xp: 130, radius: 1.3, height: 1.5, aggro: 28, range: 2.6, cd: 1.5, model: 'broodmother', lunge: true,
    loot: () => ({ gold: gold(20, 50), items: { venomSac: 2 } }) },
  zealot: { name: 'Hollow Zealot', lvl: 9, hp: 120, dmg: 17, speed: 5.7, xp: 60, radius: 0.55, height: 1.9, aggro: 28, range: 2.1, cd: 1.3, model: 'zealot',
    loot: () => ({ gold: gold(6, 24), items: Math.random() < 0.3 ? { healthPotion: 1 } : {} }) },
  chanter: { name: 'Hollow Chanter', lvl: 8, hp: 90, dmg: 12, speed: 4.6, xp: 55, radius: 0.55, height: 1.9, aggro: 0, range: 18, cd: 2.6, model: 'chanter', ranged: true, cast: 'efire',
    loot: () => ({ gold: gold(4, 16), items: Math.random() < 0.4 ? { magickaPotion: 1 } : {} }) },
  magus: { name: 'Hollow Magus', lvl: 10, hp: 150, dmg: 19, speed: 4.6, xp: 95, radius: 0.55, height: 1.95, aggro: 32, range: 23, cd: 2.0, model: 'magus', ranged: true, cast: 'frost', blink: 7,
    loot: () => ({ gold: gold(15, 40), items: Math.random() < 0.5 ? { magickaPotion: 2 } : { mireshroom: 2 } }) },
  barrowking: { name: 'Hrothmund the Barrow King', lvl: 10, undead: true, hp: 620, dmg: 26, speed: 4.9, xp: 380, radius: 0.8, height: 2.6, aggro: 44, range: 2.8, cd: 1.6, model: 'barrowking', boss: true,
    loot: () => ({ gold: gold(120, 180), items: { relic: 3 } }) },
  stonewarden: { name: 'The Stormcrag Warden', lvl: 12, hp: 780, dmg: 30, speed: 4.3, xp: 430, radius: 1.15, height: 3.2, aggro: 48, range: 3.3, cd: 1.9, model: 'stonewarden', boss: true,
    loot: () => ({ gold: gold(80, 140), items: { wardenCore: 1, ironOre: 4 } }) },
  sereth: { name: 'Sereth, Voice of the Hollow', lvl: 13, hp: 700, dmg: 24, speed: 4.8, xp: 480, radius: 0.6, height: 2.1, aggro: 48, range: 24, cd: 1.9, model: 'sereth', ranged: true, cast: 'efire', boss: true, blink: 6,
    loot: () => ({ gold: gold(160, 240), items: { gem: 1, magickaPotion: 2 } }) },
});

// ---------------------------------------------------------------- spiders
// Eight jointed legs on a low body. Built facing +z like the other creatures; animSpider drives it.
const sph = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); return o; };
function spiderModel(s = 1, tint = 0x1e1c22) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const hide = mat(tint, { roughness: 0.5 }), legM = mat(0x2c2832, { roughness: 0.45 }), mark = mat(0x7a1a14, { roughness: 0.6 });
  const body = new THREE.Group(); body.position.y = 0.52 * s; rig.add(body);
  body.add(sph(0.44 * s, hide, 0, 0.1 * s, -0.52 * s, 1, 0.85, 1.25));                // abdomen
  body.add(sph(0.2 * s, mark, 0, 0.36 * s, -0.5 * s, 1, 0.5, 1.6));                   // its red blaze
  body.add(sph(0.3 * s, hide, 0, 0, 0.08 * s, 1, 0.72, 1.1));                         // thorax
  const head = new THREE.Group(); head.position.set(0, 0.0, 0.38 * s); body.add(head);
  head.add(sph(0.17 * s, hide, 0, 0, 0, 1, 0.85, 1));
  const eyeM = mat(0xff3020, { basic: true, glow: 2.4 });
  for (const [ex, ey, er] of [[0.05, 0.07, 0.03], [0.11, 0.04, 0.022], [0.035, 0.015, 0.018]]) for (const sx of [-1, 1]) head.add(sph(er * s, eyeM, sx * ex * s, ey * s, 0.14 * s));
  const jaw = new THREE.Group(); jaw.position.set(0, -0.05 * s, 0.12 * s); head.add(jaw);
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.03 * s, 0.2 * s, 5), mat(0x0c0a0a, { roughness: 0.3 })); f.rotation.x = Math.PI; f.position.set(sx * 0.06 * s, -0.08 * s, 0.03 * s); jaw.add(f); }
  const legs = [];
  const upG = new THREE.CylinderGeometry(0.035 * s, 0.05 * s, 0.62 * s, 6), lowG = new THREE.CylinderGeometry(0.012 * s, 0.035 * s, 0.86 * s, 5);
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
    const base = sx * (0.95 - i * 0.62);                                              // fan the legs front to back
    const p = new THREE.Group(); p.position.set(sx * 0.2 * s, 0, (0.28 - i * 0.14) * s); p.rotation.y = -base; body.add(p);
    const up = new THREE.Group(); p.add(up);
    const um = new THREE.Mesh(upG, legM); um.rotation.z = Math.PI / 2 * -sx; um.position.x = sx * 0.31 * s; up.add(um);
    const low = new THREE.Group(); low.position.x = sx * 0.62 * s; up.add(low);
    const lm = new THREE.Mesh(lowG, legM); lm.rotation.z = Math.PI / 2 * -sx; lm.position.x = sx * 0.43 * s; low.add(lm);
    legs.push({ p, up, low, sx, base, alt: (i + (sx > 0 ? 1 : 0)) % 2, front: i === 0 });
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.parts = { rig, body, legs, head, jaw, quad: true, anim: animSpider, y0: 0.52 * s };
  return g;
}
const L = (a, b, t) => a + (b - a) * t, c01 = (x) => Math.max(0, Math.min(1, x));
function animSpider(p, s, dt) {
  s.t = (s.t || 0) + dt;
  s.mb = L(s.mb || 0, s.move || 0, Math.min(1, dt * 8)); s.sb = L(s.sb || 0, s.stance ? 1 : 0, Math.min(1, dt * 5));
  const m = Math.min(1, s.mb * 1.6), ph = s.phase || 0, t = s.t;
  let py = Math.sin(t * 2.2) * 0.012 - 0.05 * s.sb, pz = 0, rx = 0, rz = 0, hx = Math.sin(t * 0.7) * 0.08, jaw = 0, rear = 0.25 * s.sb, curl = 0, flip = 0;
  if (s.atk > 0) {                                           // rear back with the front legs high, then stab forward
    const k = 1 - s.atk, w = k < 0.45 ? k / 0.45 : Math.max(0, 1 - (k - 0.45) / 0.15), st = k < 0.45 ? 0 : k < 0.6 ? (k - 0.45) / 0.15 : 1 - (k - 0.6) / 0.4;
    pz += -0.25 * w + 0.6 * st; rx += -0.3 * w + 0.15 * st; rear = Math.max(rear, w); jaw = 0.5 * Math.max(w, st); hx -= 0.2 * w;
  }
  if (s.hitT > 0) { pz -= 0.16 * s.hitT; rz += Math.sin(t * 34) * 0.07 * s.hitT; curl += 0.25 * s.hitT; }
  if (s.stun) { rz += Math.sin(t * 26) * 0.06; curl += 0.3; py -= 0.1; }
  if (s.deadT >= 0) { flip = c01(s.deadT / 0.5); flip *= flip; curl = flip; py = 0; }
  p.rig.rotation.set(rx, 0, flip * Math.PI); p.rig.position.set(0, py + flip * p.y0 * 1.7, pz);
  p.head.rotation.x = hx; p.jaw.rotation.x = jaw;
  for (const l of p.legs) {
    const a = ph + (l.alt ? Math.PI : 0), sw = Math.sin(a) * 0.34 * m, lift = Math.max(0, Math.cos(a)) * 0.4 * m + (l.front ? rear * 0.9 : 0) + Math.sin(t * 1.3 + l.base * 3) * 0.02;
    l.p.rotation.y = -l.base + sw * l.sx * -1;
    l.up.rotation.z = l.sx * (0.6 + lift + curl * 0.7);
    l.low.rotation.z = -l.sx * (1.75 - lift * 0.4 + curl * 0.5);
  }
}
registerModel('cavespider', () => spiderModel(1));
registerModel('broodmother', () => spiderModel(1.7, 0x261a1c));

// ---------------------------------------------------------------- humanoids
const rockM = () => mat(0x6e6a62, { roughness: 1 });
registerModel('stonewarden', () => {
  // a giant in the shape of a man, cased in mine rock, with a seam of fire in its chest
  const g = humanoid({ scale: 1.72, undead: true, skin: 0x5e5c58, face: { eyeGlow: 0xffa040 }, skirt: null,
    outfit: { type: 'plate', base: 0x57544e, rust: 0.15 }, pants: { base: 0x4a4844, metal: true }, boots: 0x3a3836, helmet: { col: 0x5a5852 }, pauldrons: 'metal', gloves: 0x4a4844 });
  const p = g.userData.parts, R = rockM(), rock = (bone, r, x, y, z, sx = 1, sy = 1, sz = 1, seed = 0) => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), R); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(seed, seed * 2.1, seed * 0.7); m.castShadow = true; bone.add(m); };
  rock(p.spine, 0.24, 0, 0.42, -0.12, 1.3, 1.1, 0.9, 1); rock(p.spine, 0.17, -0.2, 0.56, -0.05, 1, 1, 1, 2); rock(p.spine, 0.17, 0.2, 0.56, -0.05, 1, 1, 1, 3);
  rock(p.spine, 0.2, 0, 0.2, 0.08, 1.2, 0.9, 0.7, 4); rock(p.hips, 0.2, 0, 0.02, 0, 1.25, 0.7, 1, 5);
  for (const [sh, el, sx] of [[p.armL, p.elbowL, -1], [p.armR, p.elbowR, 1]]) { rock(sh, 0.15, sx * 0.02, 0.02, 0, 1.2, 1, 1.2, 6 + sx); rock(sh, 0.11, 0, -0.17, 0, 1, 1.3, 1, 8); rock(el, 0.15, 0, -0.26, 0, 1, 1.25, 1.1, 9 + sx); }
  for (const k of [p.kneeL, p.kneeR]) rock(k, 0.12, 0, -0.2, 0.02, 1, 1.5, 1, 11);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), mat(0xff8a2a, { basic: true })); core.position.set(0, 0.36, 0.2); p.spine.add(core);
  return g;
});
registerModel('barrowking', () => humanoid({
  scale: 1.4, undead: true, skin: 0x5e6a66, face: { eyeGlow: 0x7fe0ff }, hair: 0xb8b8b0, hairStyle: 'long', beard: 0xb8b8b0, beardStyle: 'long',
  outfit: { type: 'plate', base: 0x3a4856, accent: 0x7fe0ff, runes: true, rust: 0.25 }, pants: { base: 0x22262c, metal: true }, boots: 0x16181c,
  helmet: { col: 0x8a7a40, horns: true, band: 0xc8a84a }, pauldrons: 'metal', mantle: 0x2a3038, cape: 0x14283a, capeTrim: 0x7fe0ff, gloves: 0x16181c, weapon: 'sword',
}));
registerModel('zealot', () => humanoid({
  skin: 0xb8a898, face: { paint: 0x5a1a6a, paintStyle: 'claws', eyeCol: 0x9a6ad8, angry: true, scar: Math.random() < 0.5 }, build: Math.random() < 0.4 ? 'female' : undefined,
  outfit: { type: 'leather', base: 0x2a2034, trim: 0x140e1c, bracers: 0x1a1420 }, pants: { base: 0x1e1a26, wraps: 0x3a2a4a }, boots: 0x14100e, hood: 0x1a1428, mantle: 0x2a2230, gloves: 0x14100e,
  weapon: Math.random() < 0.5 ? 'axe' : 'sword', shield: Math.random() < 0.4 ? { paint: 0x2a1a3a, design: 'quarters', accent: 0x9a6ad8 } : undefined,
}));
registerModel('chanter', () => humanoid({
  skin: 0xc0b0a0, face: { paint: 0x6a1a3a, paintStyle: 'band', eyeCol: 0xd86a9a, age: 0.5 }, build: Math.random() < 0.5 ? 'female' : undefined,
  outfit: { type: 'robe', base: 0x3a1828, trim: 0x1a0a14, accent: 0xd86a9a, motif: 'knot' }, skirt: 'robe', hood: 0x2a1020, boots: 0x1a1410, gloves: 0x1a1410,
}));
registerModel('magus', () => humanoid({
  scale: 1.06, skin: 0xa8a8b0, hair: 0xe0e0e8, hairStyle: 'long', face: { eyeGlow: 0x7fd8ff, age: 0.7 },
  outfit: { type: 'robe', base: 0x1e2a3a, trim: 0x0e141e, accent: 0x7fd8ff, motif: 'diamond' }, skirt: 'robe', hood: 0x141c28, mantle: 0x2a3a4a, cape: 0x101824, capeTrim: 0x7fd8ff, boots: 0x0e0e12, gloves: 0x0e0e12,
  weapon: 'hammer',
}));
registerModel('sereth', () => humanoid({
  scale: 1.16, build: 'female', skin: 0xb0a4a8, hair: 0x1a1018, hairStyle: 'long', face: { eyeGlow: 0xc070ff, female: true, paint: 0x3a0a4a, paintStyle: 'band' },
  outfit: { type: 'robe', base: 0x160e1e, trim: 0x08040c, accent: 0xd8a040, motif: 'knot' }, skirt: 'robe', mantle: 0x2a1a34, cape: 0x1e0c2c, capeTrim: 0xd8a040, boots: 0x0a0808, gloves: 0x0a0808,
  pauldrons: 'metal', helmet: { col: 0x3a2a4a, horns: true, band: 0xd8a040 }, weapon: 'hammer',
}));

// ---------------------------------------------------------------- blinking casters
// A magus does not let you close: when you get near, it steps through the dark to somewhere it can still see you.
const B = new THREE.Vector3(), E = new THREE.Vector3();
export function blink(e, minR = 8, maxR = 13) {
  const P = G.player;
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * 6.28, r = minR + Math.random() * (maxR - minR), x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r, y = ground(x, z);
    if (Math.abs(y - e.pos.y) > 2 || pointBlocked(x, y + 1, z)) continue;
    B.set(x, y + 1.6, z); E.set(P.pos.x, P.pos.y + 1.4, P.pos.z);
    if (!lineOfSight(B, E)) continue;
    burst(E.copy(e.pos).setY(e.pos.y + 1), 0x9a6ad8, 22, 5, 0.6, 0.14, -1);
    e.pos.set(x, y, z); e.home.x = x; e.home.z = z; e.kb.set(0, 0, 0);
    burst(B.set(x, y + 1, z), 0x9a6ad8, 22, 5, 0.6, 0.14, -1); sfx.zap();
    return true;
  }
  return false;
}
on('tick', (dt) => {
  const P = G.player; if (P.dead) return;
  for (const e of G.enemies) {
    if (!e.def.blink || e.dead || e.state !== 'chase' || e.noBlink) continue;
    e.blinkCd = (e.blinkCd ?? 2) - dt;
    if (e.blinkCd <= 0 && e.stunT <= 0 && Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z) < 5.5) e.blinkCd = blink(e) ? e.def.blink : 1.5;
  }
});
