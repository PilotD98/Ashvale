// The three delves: Hollowmere Depths (a crypt under the barrow), Stormcrag Deep (the mine below the mine)
// and the Hollow Sanctum (the cult's halls under Blackroot Circle). Each builds its rooms with the kit in
// instances.js, lists what waits in every room, and scripts its traps and its boss on the run's tick.
import * as THREE from 'three';
import { G } from './state.js';
import { LOCATIONS } from './data.js';
import { ground, addMesh, addBox, pointBlocked, M } from './world.js';
import { damageEnemy } from './entities.js';
import { damagePlayer } from './player.js';
import { burst, flash, ring } from './fx.js';
import { sfx } from './audio.js';
import { notify, banner, floatText } from './ui.js';
import { addItem } from './logic.js';
import { mat } from './models.js';
import { triMat } from './textures.js';
import { rng, wrapAngle } from './util.js';
import { registerPlace } from './ext.js';
import { defineInstance, spawnIn, addIt, telegraph, strikeZone, openGate, WALL } from './instances.js';
import { blink } from './delveMobs.js';

const V = new THREE.Vector3();
const glow = (c, g) => mat(c, { basic: true, glow: g });
const dodeca = (r) => new THREE.DodecahedronGeometry(r, 0);
const face = (e, x, z, dt, rate = 6) => { e.yaw += wrapAngle(Math.atan2(x - e.pos.x, z - e.pos.z) - e.yaw) * Math.min(1, dt * rate); };

// ---------------------------------------------------------------- shared props
function rubble(K, material, x, z, n, seed, spread = 1.2) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) { const r = 0.14 + R() * 0.3, px = x + (R() - 0.5) * spread * 2, pz = z + (R() - 0.5) * spread * 2; K.put(material, dodeca(r), px, K.y(px, pz) + r * 0.5, pz, R() * 6, R() * 3, 0, [1, 0.6 + R() * 0.5, 1]); }
}
// a stone sarcophagus lying along z (or along x when turned)
function sarcophagus(K, stone, lidM, x, z, turned) {
  const y = K.y(x, z), w = turned ? 2.5 : 1.15, d = turned ? 1.15 : 2.5;
  K.box(stone, w + 0.3, 0.25, d + 0.3, x, y + 0.12, z); K.box(stone, w, 0.75, d, x, y + 0.6, z);
  K.box(lidM, w + 0.16, 0.2, d + 0.16, x, y + 1.07, z); K.box(lidM, turned ? w * 0.8 : 0.4, 0.14, turned ? 0.4 : d * 0.8, x, y + 1.22, z);
  K.solidBox(x, z, w / 2 + 0.1, d / 2 + 0.1, 1.4);
}
// an upright coffin against a wall, facing (dx, dz). Its lid is a moving piece that falls open.
function coffin(K, stone, x, z, dx, dz) {
  const y = K.y(x, z), ry = Math.atan2(dx, dz);
  K.box(stone, 1.2, 2.5, 0.2, x - dx * 0.3, y + 1.25, z - dz * 0.3, ry);
  for (const s of [-1, 1]) K.box(stone, 0.14, 2.5, 0.7, x + dz * s * 0.53, y + 1.25, z - dx * s * 0.53, ry);
  K.box(stone, 1.2, 0.14, 0.7, x, y + 2.5, z, ry); K.box(mat(0x030304), 0.92, 2.3, 0.1, x - dx * 0.15, y + 1.2, z - dz * 0.15, ry);
  const pivot = new THREE.Group(); pivot.rotation.y = ry; K.add(pivot, x + dx * 0.36, y + 0.04, z + dz * 0.36);
  const hinge = new THREE.Group(); pivot.add(hinge);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.4, 0.1), stone); lid.position.y = 1.2; hinge.add(lid);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.02), glow(0x5aa8ff, 1.6)); mark.position.set(0, 1.4, 0.06); hinge.add(mark);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.02), glow(0x5aa8ff, 1.6)); bar.position.set(0, 1.6, 0.06); hinge.add(bar);
  return { hinge, x: x + dx * 1.3, z: z + dz * 1.3, open: false, k: 0 };
}
function openCoffin(run, c, type = 'draugr', o = {}) {
  if (c.open) return null;
  c.open = true; run.data.falls.push(c);
  const e = spawnIn(type, c.x, c.z, { state: 'chase', ...o });
  burst(V.copy(e.pos).setY(e.pos.y + 1), 0x66ccff, 24, 4, 0.8, 0.15, -1); sfx.heavy();
  return e;
}
function tickFalls(run, dt) {
  const F = run.data.falls;
  for (let i = F.length - 1; i >= 0; i--) { const c = F[i]; c.k = Math.min(1, c.k + dt / 0.5); c.hinge.rotation.x = c.k * c.k * 1.54; if (c.k >= 1) { F.splice(i, 1); sfx.block(); } }
}
function resetCoffins(list) { for (const c of list) { c.open = false; c.k = 0; c.hinge.rotation.x = 0; } }
// rows of skulls on a shelf along x
function skullShelf(K, shelfM, bone, x, y, z, len, seed) {
  const R = rng(seed);
  K.box(shelfM, len, 0.12, 0.5, x, y, z);
  for (let i = 0; i < len / 0.36; i++) if (R() < 0.8) K.put(bone, new THREE.SphereGeometry(0.13, 7, 5), x - len / 2 + 0.2 + i * 0.36, y + 0.17, z + (R() - 0.5) * 0.12, R() * 1.2 - 0.6, 0, 0, [1, 0.95, 1.15]);
}
// a glowing run of sigil strokes on a wall; (nx, nz) is the wall normal pointing into the room
function sigils(K, color, x, y, z, nx, nz, n, seed) {
  const R = rng(seed), m = glow(color, 1.8), ry = Math.atan2(nx, nz);
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.5, h = 0.25 + R() * 0.5; K.box(m, 0.07, h, 0.03, x + nz * o, y + (R() - 0.5) * 0.3, z - nx * o, ry, 0, (R() - 0.5) * 1.2); if (R() < 0.5) K.box(m, 0.3, 0.06, 0.03, x + nz * o, y + (R() - 0.5) * 0.5, z - nx * o, ry); }
}
// ore: a knot of dark stone and bright metal on a wall. A moving piece, so it can vanish when mined.
function oreVein(K, x, z, rich) {
  const g = new THREE.Group(), R = rng(Math.floor(x * 7 + z * 13));
  const rockM2 = mat(0x4a4440, { roughness: 1 }), metal = mat(rich ? 0x9fd8ff : 0xb8703a, { roughness: 0.35, metalness: 0.9, emissive: rich ? 0x2a5a8a : 0x3a1a08, ei: rich ? 1.4 : 0.8 });
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(dodeca(0.22 + R() * 0.26), i % 2 ? metal : rockM2); m.position.set((R() - 0.5) * 1.1, 0.3 + R() * 0.9, (R() - 0.5) * 1.1); m.rotation.set(R() * 6, R() * 6, 0); g.add(m); }
  K.add(g, x, K.y(x, z), z);
  return { g, x, z, rich };
}
function addVeins(run, veins) {
  for (const v of veins) {
    v.g.visible = true;
    const it = addIt(run.def.K.pos(v.x, v.z, 0.8), 2.8, v.rich ? 'Mine the starmetal seam' : 'Mine the ore vein', () => {
      it.gone = true; v.g.visible = false; sfx.mine(); setTimeout(sfx.mine, 180);
      burst(run.def.K.pos(v.x, v.z, 0.8), 0xc8703a, 16, 4, 0.5, 0.1);
      addItem('ironOre', 2 + Math.floor(Math.random() * 2) + run.tier);
      if (v.rich && (run.tier >= 1 || Math.random() < 0.35)) addItem('starmetal', 1);
    });
  }
}
// a ritual circle on the floor: a moving piece, so it can go dark when the rite is broken
function ritualCircle(K, x, z, r, color = 0xc070ff) {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const a = new THREE.RingGeometry(r - 0.14, r, 40); a.rotateX(-Math.PI / 2); g.add(new THREE.Mesh(a, m));
  const b = new THREE.RingGeometry(r * 0.55, r * 0.55 + 0.08, 32); b.rotateX(-Math.PI / 2); g.add(new THREE.Mesh(b, m));
  for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, r * 1.6), m); s.rotation.y = i * Math.PI / 3; g.add(s); }
  K.add(g, x, K.y(x, z) + 0.06, z);
  return { g, m, x, z, r, chanters: [], live: false };
}
// Chanters stand at a circle and feed everything else in the room until they are cut down.
function startRitual(run, c, n, startAng = 0, opts = {}) {
  c.live = true; c.g.visible = true; c.chanters = [];
  for (let i = 0; i < n; i++) {
    const a = startAng + i / n * Math.PI * 2, e = spawnIn('chanter', c.x + Math.cos(a) * c.r, c.z + Math.sin(a) * c.r, { plain: true, ...opts });
    const cx = run.def.K.wx(c.x), cz = run.def.K.wz(c.z);
    e.script = (en, dt) => { face(en, cx, cz, dt); en.anim.atkKind = 'bow'; en.atk = 0.62; en.atkHit = true; return true; };   // arms raised over the circle
    e.chanter = true; c.chanters.push(e);
  }
  (run.data.rituals || (run.data.rituals = [])).push(c);
}
function tickRituals(run, dt) {
  const D = run.data; if (!D.rituals) return;
  D.ritT = (D.ritT || 0) - dt;
  const pulse = D.ritT <= 0; if (pulse) D.ritT = 0.6;
  let any = false;
  for (const c of D.rituals) {
    if (!c.live) continue;
    if (c.chanters.every(e => e.dead)) { c.live = false; c.g.visible = false; notify('The rite breaks', 'gold'); sfx.parry(); burst(run.def.K.pos(c.x, c.z, 0.5), 0xc070ff, 40, 6, 0.9, 0.14, -1); continue; }
    any = true; c.g.rotation.y += dt * 0.5; c.m.opacity = 0.65 + Math.sin(run.t * 5) * 0.25;
    if (pulse) for (const e of c.chanters) if (!e.dead) burst(V.copy(e.pos).setY(e.pos.y + 2.1), 0xc070ff, 2, 1.5, 0.6, 0.1, -2);
  }
  // while any rite holds, the rest of the room hits harder and mends
  for (const e of run.cur) {
    if (e.dead || e.chanter || e.def.boss) continue;
    if (e.base === undefined) e.base = e.dmgMul;
    e.dmgMul = e.base * (any ? 1.5 : 1);
    if (any) { e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.035 * dt); if (pulse) burst(V.copy(e.pos).setY(e.pos.y + e.def.height + 0.2), 0xc070ff, 1, 1, 0.5, 0.12, -1.5); }
  }
  D.rite = any;
}

// stone arch marking a delve's door in the open world
function worldArch(scene, x, z, ry, stone, sigilCol, w = 3.2, h = 3.8) {
  const y = Math.min(ground(x, z), ground(x + Math.cos(ry) * w / 2, z - Math.sin(ry) * w / 2), ground(x - Math.cos(ry) * w / 2, z + Math.sin(ry) * w / 2));
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  for (const s of [-1, 1]) addMesh(g, new THREE.Mesh(new THREE.BoxGeometry(0.9, h + 1, 1.1), stone), s * (w / 2 + 0.45), h / 2 - 0.5, 0);
  addMesh(g, new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, 0.9, 1.3), stone), 0, h + 0.45, 0);
  addMesh(g, new THREE.Mesh(new THREE.BoxGeometry(w, h + 1, 0.5), mat(0x040405)), 0, h / 2 - 0.5, -0.25);
  const sm = glow(sigilCol, 2);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34 + (i % 2) * 0.18, 0.04), sm); m.position.set(-1 + i * 0.5, h + 0.45, 0.67); m.rotation.z = (i % 3 - 1) * 0.5; g.add(m); }
  const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), sm); k.position.set(0, h + 1.3, 0); g.add(k);
  const alongX = Math.abs(Math.cos(ry)) > 0.5; addBox(x, z, alongX ? w / 2 + 0.9 : 0.6, alongX ? 0.6 : w / 2 + 0.9, h);
  return g;
}

// ================================================================ 1. HOLLOWMERE DEPTHS
const BLUE = 0x5aa8ff;
const depths = defineInstance({
  id: 'depths', kind: 'delve', name: 'Hollowmere Depths', gold: 160, xp: 220,
  blurb: 'Cold air breathes from the barrow door. Below lie the halls of the Hollowmere dead, and at the bottom of them a king who never left his throne. The deeper seals open only to those who have walked the way before.',
  origin: { x: 3000, z: -600 }, floorY: 60,
  door: { x: LOCATIONS.barrow.x, z: LOCATIONS.barrow.z - 13 }, out: { x: LOCATIONS.barrow.x, z: LOCATIONS.barrow.z - 9, yaw: Math.PI },
  start: { x: 0, z: 2.4, yaw: 0 }, exit: { x: 0, z: 4.2 }, chest: { x: 6, z: -102.2 },
  env: { fog: 0x05080e, density: 0.024, hemi: 0x8690a8, hemiGround: 0x2a2c34, hemiI: 0.75 },
  build(K) {
    const wall = M.stone(0x8f9098), floor = M.rock(0x7c7e86), ceil = M.rock(0x55565e), trim = M.stone(0xb8bac0), lidM = M.stone(0x6a6c78), bone = M.bone(), base = { wall, floor, ceil, trim };
    K.room({ ...base, x: 0, z: 0, w: 8, d: 10, h: 5, doors: [{ side: 'n', at: 0, w: 4, h: 3.6 }] });
    K.room({ ...base, x: 0, z: -28, w: 18, d: 22, h: 7, y: -2, doors: [{ side: 's', at: 0, w: 4, h: 3.6 }, { side: 'n', at: 0, w: 5, h: 4 }] });
    K.room({ ...base, x: 0, z: -61, w: 24, d: 16, h: 6, y: -2, doors: [{ side: 's', at: 0, w: 5, h: 4 }, { side: 'n', at: 6, w: 4, h: 3.6 }] });
    K.room({ ...base, x: 6, z: -93, w: 28, d: 28, h: 10, y: -4, doors: [{ side: 's', at: 0, w: 4, h: 3.6 }] });
    K.corridor({ ...base, x0: -2, x1: 2, z0: -17, z1: -5, axis: 'z', y0: -2, y1: 0, h: 4, steps: true });
    K.corridor({ ...base, x0: -2.5, x1: 2.5, z0: -53, z1: -39, axis: 'z', y0: -2, h: 4.6 });
    K.corridor({ ...base, x0: 4, x1: 8, z0: -79, z1: -69, axis: 'z', y0: -4, y1: -2, h: 4, steps: true });
    // -- entry: the way back up, two torches
    K.box(mat(0x030304), 2.6, 3.4, 0.2, 0, 1.7, 4.92); for (const s of [-1, 1]) K.box(trim, 0.5, 3.8, 0.5, s * 1.55, 1.9, 4.8); K.box(trim, 3.8, 0.5, 0.6, 0, 3.75, 4.8);
    K.torch(-4, 1, 1, 0, BLUE, 30); K.torch(4, -2, -1, 0, BLUE, 30);
    rubble(K, wall, -2.8, -3.6, 7, 3); rubble(K, wall, 3, 3.6, 5, 4);
    // -- hall of the sleepers: two rows of pillars, the dead along the walls
    for (const z of [-21, -26, -31, -36]) for (const s of [-1, 1]) K.pillar(trim, s * 4.6, z, 0.55, 7);
    for (const z of [-22, -28, -34]) for (const s of [-1, 1]) sarcophagus(K, wall, lidM, s * 7.9, z, false);
    K.brazier(-2.6, -19.5, BLUE, 44); K.brazier(2.6, -19.5, BLUE, 44); K.brazier(-6.5, -37.2, BLUE, 44); K.brazier(6.5, -37.2, BLUE, 44);
    K.torch(-9, -28, 1, 0, 0xffa050, 30, 20, 3); K.torch(9, -28, -1, 0, 0xffa050, 30, 20, 3);
    K.banner(0x1a2a44, -3.6, 2.4, -38.9, 0, 1.2, 3.4); K.banner(0x1a2a44, 3.6, 2.4, -38.9, 0, 1.2, 3.4);
    sigils(K, BLUE, 0, 3.0, -38.95, 0, 1, 7, 11);
    rubble(K, wall, -7, -18.5, 8, 5); rubble(K, wall, 6.5, -24.6, 5, 6, 0.8); rubble(K, bone, 2, -33, 6, 7, 0.6);
    // -- the blade corridor: slots in the ceiling, old blood on the floor
    this.blades = [];
    for (const [i, z] of [-43, -46.5, -50].entries()) {
      K.box(mat(0x020203), 5.2, 0.1, 0.5, 0, 2.56, z);
      const g = new THREE.Group(); K.add(g, 0, 2.6, z);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.1), M.iron(0x2a2a2e)); arm.position.y = -1.6; g.add(arm);
      const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 16, 1, false, Math.PI / 2, Math.PI), M.iron(0x9a9aa2)); bl.rotation.x = Math.PI / 2; bl.position.y = -3.1; g.add(bl);
      this.blades.push({ g, z, ph: i * 1.9, cd: 0 });
      K.box(mat(0x2a0a0a, { roughness: 0.6 }), 1.6, 0.02, 0.5, (i - 1) * 0.6, -1.985, z + 0.1);
    }
    K.torch(-2.5, -41, 1, 0, BLUE, 22, 16); K.torch(2.5, -51.5, -1, 0, BLUE, 22, 16);
    // -- the ossuary: shelves of skulls, two levers in the far corners, coffins beside them
    for (const y of [-1.2, -0.4, 0.4, 1.2]) { skullShelf(K, wall, bone, -7, y, -68.7, 8, 20 + y * 10); skullShelf(K, wall, bone, -7.5, y, -53.3, 7, 30 + y * 10); skullShelf(K, wall, bone, 8, y, -53.3, 6, 40 + y * 10); }
    K.put(bone, new THREE.SphereGeometry(1.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, -2, -61, 0, 0, 0, [1, 0.45, 1]); rubble(K, bone, 0, -61, 22, 9, 1.4);
    K.solidCircle(0, -61, 1.2, 0.8);
    this.levers = [];
    for (const s of [-1, 1]) {
      const x = s * 10.6, z = -61 + s * 5;
      K.box(M.iron(0x2a2a30), 0.5, 0.9, 0.5, x, -1.55, z); K.solidCircle(x, z, 0.4, 1);
      const h = new THREE.Group(); K.add(h, x, -1.15, z);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), M.iron(0x6a6a70)); stick.position.y = 0.45; h.add(stick);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), glow(BLUE, 2)); knob.position.y = 0.9; h.add(knob);
      this.levers.push({ h, x, z, s, coffin: coffin(K, lidM, s * 11.5, -61 - s * 4, -s, 0) });
    }
    K.brazier(-5, -57, BLUE, 40); K.brazier(5, -65, BLUE, 40); K.torch(0, -69, 0, 1, BLUE, 24, 16);
    for (const s of [-1, 1]) K.pillar(trim, s * 6, -61, 0.5, 6);
    // -- the throne hall
    for (const [x, z] of [[-1, -87], [13, -87], [-1, -98], [13, -98]]) K.pillar(trim, x, z, 0.75, 10);
    K.box(trim, 12, 0.4, 5, 6, -3.8, -104.3); K.box(trim, 9, 0.4, 3.4, 6, -3.4, -105);            // dais
    K.box(wall, 2.2, 0.7, 1.6, 6, -2.85, -105.4); K.box(wall, 2.6, 4.6, 0.5, 6, -0.9, -106.2); for (const s of [-1, 1]) K.box(wall, 0.4, 1.3, 1.6, 6 + s * 1.1, -2.2, -105.4);  // throne
    K.put(M.iron(0xc8a84a), new THREE.TorusGeometry(0.5, 0.06, 6, 16), 6, 1.6, -105.9); sigils(K, BLUE, 6, 0.4, -105.92, 0, 1, 5, 13);
    K.solidBox(6, -105.6, 1.5, 1.1, 3);
    this.coffins = [];
    for (const z of [-85, -93, -101]) for (const s of [-1, 1]) this.coffins.push(coffin(K, lidM, 6 + s * 13.5, z, -s, 0));
    K.brazier(-4, -83, BLUE, 50, 28); K.brazier(16, -83, BLUE, 50, 28); K.brazier(-4, -103, BLUE, 50, 28); K.brazier(16, -103, BLUE, 50, 28);
    K.brazier(1.5, -104.5, 0xffa050, 46); K.brazier(10.5, -104.5, 0xffa050, 46);
    for (const x of [-2, 2.5, 9.5, 14]) K.banner(0x16263e, x, 1.6, -106.85, 0, 1.5, 5);
    rubble(K, wall, 17, -90, 9, 15, 1.6); rubble(K, bone, -5, -96, 7, 16);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; K.box(glow(BLUE, 1.2), 1.0, 0.03, 0.12, 6 + Math.cos(a) * 5, -3.98, -93 + Math.sin(a) * 5, -a); }
    this.gateA = K.gate(0, -39.6, 'x', 5, 4); this.gateB = K.gate(6, -69.6, 'x', 4, 3.6);
    this.rooms = [
      { name: 'Hall of the Sleepers', gate: this.gateA, spawns: (t) => [['draugr', -5, -30], ['draugr', 5, -31], ['draugr', -2, -35], ['draugr', 3, -25], ...(t >= 1 ? [['wight', 0, -36.5]] : [])] },
      { name: 'The Ossuary', gate: this.gateB, hint: 'pull both levers', need: (run) => run.data.levers >= 2,
        spawns: (t) => [['draugr', -6, -58], ['draugr', 6, -64], ['draugr', 0, -66.5], ['wight', -8, -66], ['wight', 8, -56], ...(t >= 2 ? [['draugr', 3, -57]] : [])] },
      { name: 'Throne of the Barrow King', spawns: () => [['barrowking', 6, -101, { boss: true, yaw: Math.PI }]], onEnter: (run) => { run.data.king = { novaT: 7, cast: 0, wave: 0, wrath: false, n: 0 }; } },
    ];
  },
  begin(run) {
    const D = run.data, K = this.K;
    D.falls = []; D.levers = 0; resetCoffins(this.coffins); resetCoffins(this.levers.map(l => l.coffin));
    for (const l of this.levers) {
      l.h.rotation.z = -0.7 * l.s;
      const it = addIt(K.pos(l.x, l.z, 1), 2.7, 'Pull the lever', () => {
        it.gone = true; l.h.rotation.z = 0.7 * l.s; D.levers++; sfx.block(); sfx.heavy();
        notify(D.levers >= 2 ? 'Chains run in the walls. The way on is unbarred.' : 'A lock falls somewhere. One lever more.', 'gold');
        if (run.room === 1) openCoffin(run, l.coffin);                           // the lever's keeper wakes
      });
    }
  },
  tick(run, dt) {
    const D = run.data, P = G.player, K = this.K, floorY = this.floorY;
    tickFalls(run, dt);
    // swinging blades: each sweeps across the corridor on its own beat
    for (const b of this.blades) {
      const th = Math.sin(run.t * 2.4 + b.ph) * 0.8; b.g.rotation.z = th; b.cd -= dt;
      const bx = K.wx(Math.sin(th) * 3.1), low = Math.cos(th) > 0.82;
      if (b.cd <= 0 && low && !P.dead && Math.abs(P.pos.z - K.wz(b.z)) < 0.6 && Math.abs(P.pos.x - bx) < 0.85 && P.pos.y - (floorY - 2) < 1.4) {
        b.cd = 0.9; damagePlayer(20 * run.T.dmg, null, 'melee'); P.vel.x += Math.cos(run.t * 2.4 + b.ph) > 0 ? 9 : -9; sfx.hit();
        burst(V.set(bx, P.pos.y + 1.1, P.pos.z), 0xaa2222, 10, 4, 0.4, 0.1);
      }
    }
    // the Barrow King
    const e = run.boss, B = D.king;
    if (!e || e.dead || !B || e.state !== 'chase') return;
    if (!B.said) { B.said = true; banner('Hrothmund the Barrow King', 'He rises from his throne'); sfx.roar(); e.script = (en, dt2) => { if (B.cast <= 0) return false; face(en, P.pos.x, P.pos.z, dt2, 3); return true; }; }
    B.cast = Math.max(0, B.cast - dt);
    if (B.cast > 0 && Math.random() < 0.5) burst(V.copy(e.pos).setY(e.pos.y + 0.3 + Math.random() * 2), 0x9ad8ff, 1, 2, 0.5, 0.12, -3);
    // frost nova: he plants his blade and the floor around him freezes. Leave the ring before it fills.
    // In his wrath every other nova is turned inside out: only the ground at his feet is safe.
    B.novaT -= dt;
    if (B.novaT <= 0 && e.stunT <= 0) {
      const inside = B.wrath && B.n++ % 2 === 1, dur = 2.3 - run.tier * 0.2;
      B.novaT = B.wrath ? 7 : 10.5; B.cast = dur; e.atk = 0; sfx.frost(); floatText(e, inside ? 'Grave Frost' : 'Frost Nova', 'stagger');
      telegraph(e.pos.x, e.pos.z, inside ? 17 : 9.5, dur, 0x7fd8ff, (t) => {
        for (let i = 0; i < 20; i++) { const a = i / 20 * 6.28, r = inside ? 10 : 6; burst(V.set(t.x + Math.cos(a) * r, e.pos.y + 0.4, t.z + Math.sin(a) * r), 0xbfeaff, 3, 6, 0.7, 0.2, 2); }
        ring(V.set(t.x, e.pos.y, t.z), 0x9ad8ff, t.r, 0.6); flash(V.set(t.x, e.pos.y + 2, t.z), 0x7fd8ff, 9, 0.5); sfx.boom(); sfx.frost();
        if (strikeZone(t, 34, 'frost', e)) { run.chillT = 4; notify('The frost bites deep. You are slowed.', 'warn'); }
      }, inside ? 4.2 : 0);
    }
    // the coffins along the walls open as he weakens
    const frac = e.hp / e.maxHp;
    if (B.wave < 2 && frac < (B.wave === 0 ? 0.7 : 0.4)) {
      B.wave++;
      const shut = this.coffins.filter(c => !c.open).sort((a, b2) => Math.hypot(K.wx(a.x) - P.pos.x, K.wz(a.z) - P.pos.z) - Math.hypot(K.wx(b2.x) - P.pos.x, K.wz(b2.z) - P.pos.z));
      for (let i = 0; i < 2 + (run.tier >= 1 ? 1 : 0) && i < shut.length; i++) openCoffin(run, shut[i], i === 2 ? 'wight' : 'draugr');
      notify('The Barrow King calls his house-guard from their coffins!', 'warn');
    }
    if (!B.wrath && frac < 0.35) { B.wrath = true; B.novaT = Math.min(B.novaT, 2.5); banner('Grave Wrath', 'The frost closes in from the walls'); sfx.roar(); }
  },
});

// ================================================================ 2. STORMCRAG DEEP
const deep = defineInstance({
  id: 'deep', kind: 'delve', name: 'Stormcrag Deep', gold: 200, xp: 280, bonus: { ironOre: 3 },
  blurb: 'Past the last timbers the mine goes on, down into workings no map shows. The bandits dig there still. What they have dug into is another matter.',
  origin: { x: 3000, z: -200 }, floorY: 60,
  door: { x: LOCATIONS.mine.x + 16, z: LOCATIONS.mine.z - 8 }, out: { x: LOCATIONS.mine.x + 12.5, z: LOCATIONS.mine.z - 8, yaw: Math.PI / 2 },
  start: { x: 0, z: 1.6, yaw: 0 }, exit: { x: 0, z: 3.2 }, chest: { x: 39, z: -89.8 },
  env: { fog: 0x0a0705, density: 0.022, hemi: 0x8a7a68, hemiGround: 0x2a2218, hemiI: 0.7 },
  build(K) {
    const wall = M.rock(0x8a7c6c), floor = triMat('dirt', 0x9a8a78, { scale: 0.3 }), ceil = M.rock(0x5a5048), logs = M.logs(0xa89078), planks = M.planks(0xb89870), iron = M.iron(0x4a4a4a), rockD = M.rock(0x6a6058);
    const base = { wall, floor, ceil }, AMBER = 0xffa040, FUNGUS = 0x40e0b0;
    K.room({ ...base, x: 0, z: 0, w: 6, d: 8, h: 4, doors: [{ side: 'n', at: 0, w: 4, h: 3.4 }] });
    K.room({ ...base, x: 0, z: -29, w: 22, d: 18, h: 6.5, y: -3.5, doors: [{ side: 's', at: 0, w: 4, h: 3.4 }, { side: 'e', at: -3, w: 4, h: 3.6 }] });
    K.room({ ...base, x: 35, z: -34, w: 24, d: 24, h: 9, y: -3.5, doors: [{ side: 'w', at: 2, w: 4, h: 3.6 }, { side: 'n', at: 4, w: 5, h: 4 }] });
    K.room({ ...base, x: 39, z: -76, w: 32, d: 32, h: 12, y: -6.5, doors: [{ side: 's', at: 0, w: 5, h: 4 }] });
    K.corridor({ ...base, x0: -2, x1: 2, z0: -20, z1: -4, axis: 'z', y0: -3.5, y1: 0, h: 3.8 });
    K.corridor({ ...base, x0: 11, x1: 23, z0: -34, z1: -30, axis: 'x', y0: -3.5, h: 3.9 });
    K.corridor({ ...base, x0: 36.5, x1: 41.5, z0: -60, z1: -46, axis: 'z', y0: -6.5, y1: -3.5, h: 4.3 });
    const frame = (x, z, alongX, w, h) => {                                        // a pit-prop frame across a tunnel
      const y = K.y(x, z);
      for (const s of [-1, 1]) K.cyl(logs, 0.16, 0.19, h, alongX ? x : x + s * (w / 2 - 0.25), y + h / 2, alongX ? z + s * (w / 2 - 0.25) : z, 7);
      K.cyl(logs, 0.17, 0.17, w, x, y + h - 0.1, z, 7, alongX ? Math.PI / 2 : 0, alongX ? 0 : Math.PI / 2);
    };
    const boulders = (x0, x1, z0, z1, n, seed, rMin = 0.7, rMax = 1.8) => {         // rough rock heaped against the walls of a cavern
      const R = rng(seed);
      for (let i = 0; i < n; i++) {
        const side = Math.floor(R() * 4), t = R(), r = rMin + R() * (rMax - rMin);
        const x = side < 2 ? x0 + t * (x1 - x0) : side === 2 ? x0 + r * 0.3 : x1 - r * 0.3, z = side === 0 ? z0 + r * 0.3 : side === 1 ? z1 - r * 0.3 : z0 + t * (z1 - z0);
        if (K.doorClear && K.doorClear.some(d => Math.hypot(d[0] - x, d[1] - z) < d[2] + r)) continue;
        K.put(i % 3 ? wall : rockD, dodeca(r), x, K.y(x, z) + r * 0.35, z, R() * 6, R() * 3, R() * 3, [1, 0.7 + R() * 0.7, 1]);
        if (r > 1.1) K.solidCircle(x, z, r * 0.75, r * 1.2);
      }
    };
    const stalactites = (x0, x1, z0, z1, top, n, seed) => { const R = rng(seed); for (let i = 0; i < n; i++) { const h = 0.8 + R() * 2.2, x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); K.put(i % 2 ? wall : rockD, new THREE.ConeGeometry(0.18 + R() * 0.3, h, 6), x, top - h / 2, z, 0, Math.PI); } };
    const lantern = (x, y, z, power = 34) => { K.cyl(iron, 0.02, 0.02, 0.6, x, y + 0.45, z, 4); K.box(iron, 0.24, 0.3, 0.24, x, y, z); K.box(glow(AMBER, 3), 0.17, 0.2, 0.17, x, y, z); K.light(x, y - 0.2, z, AMBER, power, 20); };
    const crate = (x, z, s = 0.9, ry = 0.3) => { K.box(planks, s, s, s, x, K.y(x, z) + s / 2, z, ry); K.solidCircle(x, z, s * 0.62, s + 0.2); };
    const mushrooms = (x, z, n, seed) => { const R = rng(seed), m = glow(FUNGUS, 1.5); for (let i = 0; i < n; i++) { const px = x + (R() - 0.5) * 1.6, pz = z + (R() - 0.5) * 1.6, h = 0.15 + R() * 0.35, y = K.y(px, pz); K.cyl(mat(0xc8d8c8), 0.03, 0.04, h, px, y + h / 2, pz, 5); K.put(m, new THREE.SphereGeometry(0.1 + R() * 0.1, 7, 4, 0, 6.3, 0, 1.6), px, y + h, pz); } K.light(x, K.y(x, z) + 1.2, z, FUNGUS, 16, 12); };
    K.doorClear = [[0, -20, 3], [11, -32, 3], [23, -32, 3], [39, -46, 3.5], [39, -60, 3.5], [39, -89.8, 2]];
    // -- the adit: daylight behind you, a lantern, rails running down
    K.box(mat(0x9ab0c8, { basic: true, glow: 0.5 }), 2.8, 3.2, 0.1, 0, 1.6, 3.96);
    frame(0, 3.4, false, 4.4, 3.5); lantern(1.6, 3, 0.5, 30); crate(-2.1, -2.6, 0.8); crate(-2.2, -1.5, 0.6, 0.9);
    for (let i = 0; i < 5; i++) frame(0, -5.5 - i * 3.2, false, 4, 3.75);
    for (const s of [-0.55, 0.55]) K.box(iron, 0.09, 0.08, 16.5, s, -1.72, -12, 0, -Math.atan2(3.5, 16));
    for (let i = 0; i < 11; i++) { const z = -4.6 - i * 1.5; K.box(logs, 1.7, 0.09, 0.26, 0, K.y(0, z) + 0.03, z, 0, -Math.atan2(3.5, 16)); }
    lantern(0, 0.9, -12, 26);
    // -- the workings: a bandit dig, with scaffolds, a cart and two veins still in the rock
    for (const [x, z] of [[-6, -24], [6, -24], [-6, -34], [6, -34]]) { K.cyl(logs, 0.2, 0.24, 6.5, x, -0.25, z, 8); K.solidCircle(x, z, 0.35); }
    for (const z of [-24, -34]) K.cyl(logs, 0.18, 0.18, 12.4, 0, 2.7, z, 7, 0, Math.PI / 2);
    for (const x of [-6, 6]) K.cyl(logs, 0.18, 0.18, 10.4, x, 2.85, -29, 7, Math.PI / 2);
    K.box(planks, 5, 0.12, 2.2, -8.4, -1.2, -36.6); for (const x of [-10.6, -6.2]) { K.cyl(logs, 0.1, 0.1, 2.4, x, -2.35, -35.7, 6); }   // a scaffold against the north wall
    K.box(planks, 0.3, 2.6, 0.08, -6.1, -2.3, -35.6, 0, 0, 0.5);
    for (const s of [-0.55, 0.55]) K.box(iron, 0.09, 0.08, 9, s, -3.46, -24.5); for (let i = 0; i < 6; i++) K.box(logs, 1.7, 0.09, 0.26, 0, -3.47, -20.6 - i * 1.5);
    K.box(planks, 1.3, 0.8, 1.9, 0, -2.75, -27.4); for (const [wx, wz] of [[-0.6, 0.6], [0.6, 0.6], [-0.6, -0.6], [0.6, -0.6]]) K.cyl(iron, 0.24, 0.24, 0.1, wx, -3.26, -27.4 + wz, 10, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) K.put(mat(0x8a6a50, { roughness: 0.6, metalness: 0.4 }), dodeca(0.25), -0.3 + (i % 3) * 0.3, -2.25, -27.7 + Math.floor(i / 3) * 0.5, i);
    K.solidBox(0, -27.4, 0.75, 1.05, 1.6);
    crate(8.6, -22, 1); crate(9.6, -23.2, 0.8, 0.8); crate(-9.4, -22.4, 0.9, 1.2); crate(7.4, -36.6, 1, 0.1);
    lantern(-6, -0.3, -24.5, 38); lantern(6, -0.3, -33.5, 38); lantern(0, 0, -29, 30); K.brazier(-8.5, -30, 0xff8a3a, 40);
    boulders(-11, 11, -38, -20, 12, 31, 0.5, 1.2); stalactites(-10, 10, -37, -21, 3, 14, 32);
    // -- tunnel east
    for (const x of [13.5, 17, 20.5]) frame(x, -32, true, 4, 3.8); lantern(17, 0, -32, 24);
    // -- the break: the dig opened into a cavern. Webs, egg sacs, pale fungus.
    boulders(23, 47, -46, -22, 30, 41, 0.8, 2.3); stalactites(24, 46, -45, -23, 5.5, 40, 42);
    for (const [x, z, r] of [[30, -28, 1.1], [41, -38, 1.4], [33, -41, 0.9]]) { K.put(wall, new THREE.CylinderGeometry(r * 0.7, r, 9, 7), x, 1, z, x); K.put(rockD, dodeca(r * 1.3), x, -3.3, z, z); K.solidCircle(x, z, r); }
    const webM = mat(0xdcdce4, { transparent: true, opacity: 0.32, side: THREE.DoubleSide, roughness: 1 });
    for (const [x, y, z, ry, w] of [[24.3, 0, -40, Math.PI / 2, 6], [46.7, 0.5, -28, Math.PI / 2, 7], [35, 1, -22.4, 0, 8], [30.5, 1.5, -34.5, 0.8, 5], [42, 1.5, -42, -0.6, 5]]) K.put(webM, new THREE.CircleGeometry(w / 2, 8), x, y, z, ry, 0, 0, [1, 1.3, 1]);
    for (const [x, z, n] of [[26, -43, 4], [44.5, -25, 5], [45, -43.5, 3]]) { const R = rng(x); for (let i = 0; i < n; i++) K.put(mat(0xd8d4c8, { roughness: 0.7 }), new THREE.SphereGeometry(0.3 + R() * 0.25, 8, 6), x + (R() - 0.5) * 1.6, -3.3 + R() * 0.3, z + (R() - 0.5) * 1.6, 0, 0, 0, [1, 1.25, 1]); }
    mushrooms(27, -25, 9, 51); mushrooms(44, -35, 8, 52); mushrooms(31, -44, 7, 53); mushrooms(40, -24, 6, 54);
    lantern(24.6, -0.6, -30, 30); K.brazier(37, -44, 0xff8a3a, 36);
    // -- the last descent
    for (const z of [-48.5, -52, -55.5, -58.5]) frame(39, z, false, 5, 4.2);
    K.box(planks, 1.2, 0.9, 0.06, 37.2, K.y(39, -49) + 1.6, -49, 0.2); sigils(K, 0xd83a2a, 37.25, K.y(39, -49) + 1.6, -49, 1, 0, 3, 61);   // a warning daubed on a board
    // -- the Warden's vault: six columns of living rock hold the roof up
    boulders(23, 55, -92, -60, 34, 71, 0.9, 2.6); stalactites(24, 54, -91, -61, 5.5, 50, 72);
    this.pillars = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.52, x = 39 + Math.cos(a) * 9.5, z = -76 + Math.sin(a) * 9.5, g = new THREE.Group(), rub = new THREE.Group(), R = rng(80 + i);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.35, 12, 8), wall); col.position.y = 6; g.add(col);
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(dodeca(1.1 + R() * 0.4), rockD); b.position.set((R() - 0.5) * 0.8, 0.5 + k * 4.5, (R() - 0.5) * 0.8); b.rotation.set(R() * 6, R() * 6, 0); g.add(b); }
      for (let k = 0; k < 9; k++) { const b = new THREE.Mesh(dodeca(0.35 + R() * 0.55), k % 2 ? wall : rockD); b.position.set((R() - 0.5) * 3.6, 0.2 + R() * 0.3, (R() - 0.5) * 3.6); b.rotation.set(R() * 6, R() * 6, 0); rub.add(b); }
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.35, 1.1, 8), wall); stump.position.y = 0.5; rub.add(stump);
      K.add(g, x, -6.5, z); K.add(rub, x, -6.5, z);
      this.pillars.push({ g, rub, x: K.wx(x), z: K.wz(z), col: K.solidCircle(x, z, 1.35), broken: false });
    }
    mushrooms(26, -64, 8, 91); mushrooms(52, -88, 8, 92); mushrooms(25.5, -88, 6, 93);
    K.brazier(34, -62, 0xff8a3a, 50, 30); K.brazier(44, -62, 0xff8a3a, 50, 30); K.brazier(27, -76, 0xff8a3a, 46, 30); K.brazier(51, -76, 0xff8a3a, 46, 30); K.brazier(35, -89, 0xff8a3a, 46, 28); K.brazier(43, -89, 0xff8a3a, 46, 28);
    K.put(glow(0xff8a2a, 1.4), new THREE.RingGeometry(2.6, 2.8, 6), 39, -6.46, -76, 0, -Math.PI / 2);
    this.veins = [oreVein(K, -10.2, -26.5), oreVein(K, 4, -37.3), oreVein(K, 46.2, -32), oreVein(K, 29, -45.2), oreVein(K, 53.8, -70, true), oreVein(K, 24.4, -82, true)];
    this.gateA = K.gate(11.6, -32, 'z', 4, 3.6); this.gateB = K.gate(39, -46.6, 'x', 5, 4);
    this.rooms = [
      { name: 'The Workings', gate: this.gateA, spawns: (t) => [['bandit', -5, -29], ['bandit', 4, -33], ['bandit', 7, -26], ['archer', -8, -35], ['marauder', 0, -34.5], ...(t >= 1 ? [['marauder', 8, -31]] : [])] },
      { name: 'The Break', gate: this.gateB, spawns: (t) => [['cavespider', 30, -37], ['cavespider', 37, -27], ['cavespider', 43, -31], ['cavespider', 36, -41], ['broodmother', 41, -41, { plain: true }], ...(t >= 1 ? [['cavespider', 44, -40], ['cavespider', 28, -31]] : [])] },
      { name: "The Warden's Vault", spawns: () => [['stonewarden', 39, -84, { boss: true, yaw: 0 }]], onEnter: (run) => { run.data.w = { mode: 'idle', chargeT: 6, caveT: 4, t: 0, dir: new THREE.Vector3(), exposed: 0, dust: [] }; } },
    ];
  },
  begin(run) {
    for (const p of this.pillars) { p.broken = false; p.col.dead = false; p.g.visible = true; p.rub.visible = false; }
    addVeins(run, this.veins);
  },
  tick(run, dt) {
    const e = run.boss, B = run.data.w, P = G.player, K = this.K;
    if (!e || e.dead || !B || e.state !== 'chase') return;
    if (!B.said) {
      B.said = true; banner('The Stormcrag Warden', 'The rock itself stands up'); sfx.roar(); e.dmgTakenMul = 0.7;
      // the charge is scripted: a wind-up facing along a marked line, then a straight rush until something stops it
      e.script = (en, dt2) => {
        if (B.mode === 'wind') { face(en, en.pos.x + B.dir.x, en.pos.z + B.dir.z, dt2, 10); B.t -= dt2; if (B.t <= 0) { B.mode = 'charge'; B.t = 1.5; sfx.roar(); } return true; }
        if (B.mode !== 'charge') return false;
        en.pos.x += B.dir.x * 23 * dt2; en.pos.z += B.dir.z * 23 * dt2; en.moving = 9; en.yaw = Math.atan2(B.dir.x, B.dir.z); B.t -= dt2;
        if (Math.random() < 0.6) burst(V.copy(en.pos).setY(en.pos.y + 0.2), 0x9a8a78, 2, 3, 0.5, 0.2, 2);
        const stop = (stun) => { B.mode = 'idle'; B.chargeT = 8 - run.tier; if (stun) { en.stunT = stun; en.atk = 0; } };
        for (const p of this.pillars) if (!p.broken && Math.hypot(en.pos.x - p.x, en.pos.z - p.z) < 2.7) {
          // a column brings it up short: the column comes down, and so does its guard
          p.broken = true; p.col.dead = true; p.g.visible = false; p.rub.visible = true;
          burst(V.set(p.x, en.pos.y + 3, p.z), 0x9a8a78, 60, 9, 1.1, 0.35, 8); flash(V.set(p.x, en.pos.y + 3, p.z), 0xffc080, 8, 0.5); sfx.boom(); sfx.heavy();
          P.shake = Math.max(P.shake || 0, 0.8); en.pos.x -= B.dir.x * 1.2; en.pos.z -= B.dir.z * 1.2;
          stop(4.5); B.exposed = 4.5; en.dmgTakenMul = 1.6; floatText(en, 'Stunned', 'stagger'); notify('The Warden staggers. Strike now!', 'gold');
          return true;
        }
        if (!P.dead && Math.hypot(P.pos.x - en.pos.x, P.pos.z - en.pos.z) < 2.2) { damagePlayer(en.def.dmg * 1.7 * en.dmgMul, en, 'heavy'); P.vel.x += B.dir.x * 16; P.vel.z += B.dir.z * 16; stop(0); return true; }
        if (B.t <= 0 || pointBlocked(en.pos.x + B.dir.x * 1.8, en.pos.y + 1, en.pos.z + B.dir.z * 1.8)) { burst(V.copy(en.pos).setY(en.pos.y + 1), 0x9a8a78, 20, 6, 0.6, 0.25, 6); sfx.boom(); stop(1.4); }
        return true;
      };
    }
    if (B.exposed > 0) { B.exposed -= dt; if (B.exposed <= 0) e.dmgTakenMul = 0.7; }
    const frac = e.hp / e.maxHp, d = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z);
    B.chargeT -= dt;
    if (B.mode === 'idle' && B.chargeT <= 0 && e.stunT <= 0 && d > 5 && e.atk <= 0) {
      B.mode = 'wind'; B.t = 1.5 - run.tier * 0.15; B.dir.set((P.pos.x - e.pos.x) / d, 0, (P.pos.z - e.pos.z) / d); sfx.heavy(); floatText(e, 'Charge', 'stagger');
      for (let i = 1; i <= 7; i++) { const x = e.pos.x + B.dir.x * i * 4, z = e.pos.z + B.dir.z * i * 4; if (pointBlocked(x, e.pos.y + 6, z)) break; telegraph(x, z, 2.1, B.t + i * 0.03, 0xff6a2a); }
    } else if (B.mode === 'idle' && B.chargeT <= 0) B.chargeT = 1;
    // cave-ins: dust sifts from the roof where the rock is about to come down
    B.caveT -= dt;
    if (B.caveT <= 0) {
      B.caveT = (frac < 0.5 ? 5.5 : 8) - run.tier * 0.5;
      const n = 2 + run.tier + (frac < 0.5 ? 2 : 0), dur = 2.0;
      for (let i = 0; i < n; i++) {
        const x = i === 0 ? P.pos.x : K.wx(39 + (Math.random() - 0.5) * 26), z = i === 0 ? P.pos.z : K.wz(-76 + (Math.random() - 0.5) * 26);
        B.dust.push({ x, z, t: dur });
        telegraph(x, z, 3.3, dur, 0xffb050, (t) => {
          const y = ground(t.x, t.z);
          burst(V.set(t.x, y + 0.5, t.z), 0x8a7c6c, 34, 8, 0.9, 0.4, 9); burst(V.set(t.x, y + 0.3, t.z), 0xc8b8a0, 14, 4, 0.7, 0.2, 2); sfx.boom();
          if (strikeZone(t, 30, 'heavy')) P.shake = Math.max(P.shake || 0, 0.9);
        });
      }
      sfx.heavy(); if (!B.warned) { B.warned = true; notify('The roof is coming down. Watch for the falling dust.', 'warn'); }
    }
    for (let i = B.dust.length - 1; i >= 0; i--) { const z = B.dust[i]; z.t -= dt; if (z.t <= 0) { B.dust.splice(i, 1); continue; } if (Math.random() < 0.5) burst(V.set(z.x + (Math.random() - 0.5) * 4, e.pos.y + 9 + Math.random() * 2, z.z + (Math.random() - 0.5) * 4), 0xb8a890, 1, 0.6, 1.1, 0.16, 7); }
  },
});

// ================================================================ 3. THE HOLLOW SANCTUM
const VIOLET = 0xb060ff;
const sanctum = defineInstance({
  id: 'sanctum', kind: 'delve', name: 'The Hollow Sanctum', gold: 240, xp: 340,
  blurb: 'Under the black roots a stair goes down to where the Hollow keeps its rites. Chanters feed the faithful from their circles, and below them all a voice is speaking that is not quite a woman\'s.',
  origin: { x: 3000, z: 200 }, floorY: 60,
  door: { x: LOCATIONS.blackroot.x - 1, z: LOCATIONS.blackroot.z - 8.4 }, out: { x: LOCATIONS.blackroot.x - 1, z: LOCATIONS.blackroot.z - 5, yaw: Math.PI },
  start: { x: 0, z: 1.6, yaw: 0 }, exit: { x: 0, z: 3.2 }, chest: { x: 0, z: -116 },
  env: { fog: 0x08040c, density: 0.022, hemi: 0x84749c, hemiGround: 0x241a2c, hemiI: 0.7 },
  build(K) {
    const wall = M.stone(0x6c6078), floor = M.stone(0x4a4254), ceil = M.rock(0x3a3242), trim = M.stone(0x9488a4), rootM = M.logs(0x5a5058), base = { wall, floor, ceil, trim };
    K.room({ ...base, x: 0, z: 0, w: 8, d: 8, h: 5, doors: [{ side: 'n', at: 0, w: 4, h: 3.6 }] });
    K.room({ ...base, x: 0, z: -28, w: 14, d: 28, h: 9, y: -2, doors: [{ side: 's', at: 0, w: 4, h: 3.6 }, { side: 'n', at: 0, w: 4.4, h: 4 }] });
    K.round({ ...base, x: 0, z: -62, r: 12, h: 8, y: -2, doors: [{ ang: Math.PI / 2, w: 4.4, h: 4 }, { ang: -Math.PI / 2, w: 4.4, h: 4 }] });
    K.round({ ...base, x: 0, z: -103, r: 15, h: 12, y: -5, n: 40, doors: [{ ang: Math.PI / 2, w: 4.4, h: 4 }] });
    K.corridor({ ...base, x0: -2, x1: 2, z0: -14, z1: -4, axis: 'z', y0: -2, y1: 0, h: 4, steps: true });
    K.corridor({ ...base, x0: -2.2, x1: 2.2, z0: -50.2, z1: -42, axis: 'z', y0: -2, h: 4.2 });
    K.corridor({ ...base, x0: -2.2, x1: 2.2, z0: -88.2, z1: -73.8, axis: 'z', y0: -5, y1: -2, h: 4.2, steps: true });
    const root = (x, y, z, len, r, rx, rz) => K.cyl(rootM, r * 0.35, r, len, x, y, z, 7, rx, rz);
    const candle = (x, y, z) => { K.cyl(mat(0xd8d0b8), 0.035, 0.04, 0.22, x, y + 0.11, z, 5); K.put(glow(0xffc070, 2.5), new THREE.ConeGeometry(0.03, 0.09, 4), x, y + 0.27, z); };
    const obelisk = (x, z, h, seed) => { const y = K.y(x, z); K.cyl(trim, 0.22, 0.5, h, x, y + h / 2, z, 4); K.cyl(trim, 0.7, 0.8, 0.3, x, y + 0.15, z, 4); sigils(K, VIOLET, x, y + h * 0.55, z + 0.31, 0, 1, 2, seed); K.solidCircle(x, z, 0.6); };
    // -- antechamber: the stair behind you, roots through the roof
    K.box(mat(0x030304), 2.6, 3.4, 0.2, 0, 1.7, 3.92); for (const s of [-1, 1]) K.box(trim, 0.5, 3.8, 0.5, s * 1.55, 1.9, 3.8); K.box(trim, 3.8, 0.5, 0.6, 0, 3.75, 3.8);
    root(-3.2, 2.6, -2.5, 5.6, 0.4, 0.2, 0.25); root(3.3, 2.8, 1.6, 5, 0.34, -0.3, -0.2); root(2.4, 3.6, -3.2, 4, 0.26, 0.9, -0.5);
    K.torch(-4, 0, 1, 0, VIOLET, 30); K.torch(4, -1.5, -1, 0, VIOLET, 30);
    // -- the nave: a long hall of banners, benches down both sides, a circle before the far door
    for (const z of [-18, -24, -30, -36]) for (const s of [-1, 1]) { K.banner(0x3a1048, s * 6.9, 3.2, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1.5, 5); K.pillar(trim, s * 5.4, z + 3, 0.4, 9); }
    for (const z of [-19.5, -22.5, -25.5, -28.5]) for (const s of [-1, 1]) { K.box(M.planks(0x5a4a44), 2.6, 0.12, 0.5, s * 3.1, -1.5, z); for (const e of [-1, 1]) K.box(M.planks(0x4a3a36), 0.12, 0.5, 0.5, s * 3.1 + e * 1.1, -1.75, z); K.solidBox(s * 3.1, z, 1.3, 0.25, 0.7); }
    K.brazier(-5.6, -16.5, VIOLET, 46); K.brazier(5.6, -16.5, VIOLET, 46); K.brazier(-5.6, -40, VIOLET, 46); K.brazier(5.6, -40, VIOLET, 46);
    K.torch(-7, -29, 1, 0, VIOLET, 24, 18, 3.4); K.torch(7, -29, -1, 0, VIOLET, 24, 18, 3.4);
    sigils(K, VIOLET, 0, 3.8, -41.95, 0, 1, 9, 21); root(-6, 1.5, -33, 7.5, 0.4, 0.15, 0.35); root(6.2, 2, -22, 7, 0.36, -0.2, -0.3);
    for (const [x, z] of [[-1.2, -32.2], [1.3, -32.4], [-3.6, -38.2], [3.4, -38.6], [0.2, -40.3]]) candle(x, -2, z);
    // -- the circle of roots: a round chamber, roots down every wall, the great rite in the middle
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28 + 0.3; if (Math.abs(Math.cos(a)) < 0.3) continue; root(Math.cos(a) * 11.4, 2, -62 + Math.sin(a) * 11.4, 8.4, 0.4 + (i % 3) * 0.1, Math.sin(a) * 0.14, -Math.cos(a) * 0.14); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.52; obelisk(Math.cos(a) * 9, -62 + Math.sin(a) * 9, 3 + (i % 2), 30 + i); }
    for (const a of [0.9, 2.25, 4.0, 5.4]) K.brazier(Math.cos(a) * 10.6, -62 + Math.sin(a) * 10.6, VIOLET, 46, 26);
    K.put(trim, new THREE.CylinderGeometry(5.2, 5.4, 0.12, 32), 0, -1.94, -62);
    // -- the hollow heart: the boss's hall, three circles round the rim and a pit in the middle that is not a pit
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28 + 0.2; if (Math.abs(Math.cos(a)) < 0.25 && Math.sin(a) > 0) continue; root(Math.cos(a) * 14.3, 1, -103 + Math.sin(a) * 14.3, 12.5, 0.5 + (i % 3) * 0.12, Math.sin(a) * 0.12, -Math.cos(a) * 0.12); }
    K.put(mat(0x020103), new THREE.CircleGeometry(3.4, 28), 0, -4.97, -103, 0, -Math.PI / 2); K.put(glow(VIOLET, 1.6), new THREE.RingGeometry(3.4, 3.6, 36), 0, -4.96, -103, 0, -Math.PI / 2);
    for (const a of [0.5, 1.2, 1.95, 2.65, 3.7, 4.4, 5.05, 5.75]) K.brazier(Math.cos(a) * 13.4, -103 + Math.sin(a) * 13.4, VIOLET, 50, 28);
    for (const a of [3.4, 4.1, 5.3, 6.0]) K.banner(0x3a1048, Math.cos(a) * 14.8, 1, -103 + Math.sin(a) * 14.8, Math.PI / 2 - a + Math.PI, 1.8, 6);
    K.box(trim, 5, 0.4, 3, 0, -4.8, -116); sigils(K, VIOLET, 0, -1, -117.85, 0, 1, 9, 44);
    this.circles = [ritualCircle(K, 0, -36.5, 2.6), ritualCircle(K, 0, -62, 4.4)];
    this.heart = [-Math.PI / 2 - 2.1, -Math.PI / 2 + 2.1, Math.PI / 2 + 0.75, Math.PI / 2 - 0.75].map(a => ritualCircle(K, Math.cos(a) * 10.5, -103 + Math.sin(a) * 10.5, 2.2));
    this.beams = this.heart.map(() => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xd090ff })); l.frustumCulled = false; l.visible = false; K.g.add(l); return l; });
    this.ward = new THREE.Mesh(new THREE.SphereGeometry(1.7, 18, 12), new THREE.MeshBasicMaterial({ color: 0xa060ff, transparent: true, opacity: 0.22, depthWrite: false })); this.ward.visible = false; K.g.add(this.ward);
    this.gateA = K.gate(0, -42.6, 'x', 4.4, 4); this.gateB = K.gate(0, -74.6, 'x', 4.4, 4);
    this.rooms = [
      { name: 'The Nave', gate: this.gateA, spawns: (t) => [['zealot', -3, -24], ['zealot', 3, -27], ['cultist', -4, -33], ['cultist', 4, -31], ...(t >= 1 ? [['zealot', 0, -30]] : [])], onEnter: (run) => startRitual(run, this.circles[0], 2, 0) },
      { name: 'The Circle of Roots', gate: this.gateB, spawns: (t) => [['magus', 0, -70, { plain: true }], ['zealot', -7, -60], ['zealot', 7, -60], ['zealot', 0, -54.5], ['cultist', -6, -68], ...(t >= 1 ? [['cultist', 6, -68]] : [])], onEnter: (run) => startRitual(run, this.circles[1], 3, 0.5) },
      { name: 'The Hollow Heart', spawns: () => [['sereth', 0, -108, { boss: true, yaw: 0 }]], onEnter: (run) => { run.data.s = { phase: 1, zoneT: 5, adds: false }; } },
    ];
  },
  begin(run) { for (const c of [...this.circles, ...this.heart]) { c.live = false; c.g.visible = false; c.chanters = []; } for (const l of this.beams) l.visible = false; this.ward.visible = false; },
  tick(run, dt) {
    tickRituals(run, dt);
    const e = run.boss, B = run.data.s, P = G.player, K = this.K;
    if (!e || !B) return;
    if (e.dead) { this.ward.visible = false; for (const l of this.beams) l.visible = false; return; }
    if (e.state !== 'chase') return;
    if (!B.said) { B.said = true; banner('Sereth, Voice of the Hollow', 'The pit behind her listens'); sfx.roar(); }
    const frac = e.hp / e.maxHp, cx = K.wx(0), cz = K.wz(-103);
    const voidZone = (x, z, r = 3) => telegraph(x, z, r, 1.5, 0xc060ff, (t) => { const y = ground(t.x, t.z); burst(V.set(t.x, y + 0.4, t.z), 0xb060ff, 26, 7, 0.7, 0.2, -2); flash(V.set(t.x, y + 1.5, t.z), 0xb060ff, 6, 0.35); sfx.zap(); strikeZone(t, 26, 'fire', e); });
    // phase 2: at two thirds she steps to the pit's edge and wards herself. Chanters at the rim circles feed the
    // ward; she cannot be hurt until they are dead, and the floor will not hold still while you reach them.
    if (B.phase === 1 && frac <= 0.66) {
      B.phase = 2; B.zoneT = 2.5; e.dmgTakenMul = 0; e.noBlink = true; e.atk = 0;
      burst(V.copy(e.pos).setY(e.pos.y + 1), 0xb060ff, 30, 6, 0.7, 0.16, -1); e.pos.set(cx, e.pos.y, cz + 4.6); e.home.x = cx; e.home.z = cz + 4.6;
      e.script = (en, dt2) => { face(en, P.pos.x, P.pos.z, dt2, 4); en.anim.atkKind = 'bow'; en.atk = 0.62; en.atkHit = true; return true; };
      const n = 2 + (run.tier >= 1 ? 1 : 0) + (run.tier >= 2 ? 1 : 0);
      for (let i = 0; i < n; i++) startRitual(run, this.heart[i], 1, Math.random() * 6);
      if (run.tier >= 1) { spawnIn('zealot', -4, -100, { state: 'chase' }); spawnIn('zealot', 4, -100, { state: 'chase' }); }
      banner('The Ward of the Hollow', 'Cut down the chanters at the circles'); sfx.frost(); this.ward.visible = true;
    }
    if (B.phase === 2) {
      this.ward.position.set(e.pos.x, e.pos.y + 1.2, e.pos.z); this.ward.scale.setScalar(1 + Math.sin(run.t * 4) * 0.05);
      let live = 0;
      this.heart.forEach((c, i) => {
        const ch = c.chanters.find(x => !x.dead), l = this.beams[i]; l.visible = !!ch;
        if (ch) { live++; const p = l.geometry.attributes.position; p.setXYZ(0, ch.pos.x, ch.pos.y + 2.1, ch.pos.z); p.setXYZ(1, e.pos.x, e.pos.y + 1.4, e.pos.z); p.needsUpdate = true; }
      });
      if (!live) {
        B.phase = 3; B.zoneT = 5; e.dmgTakenMul = 1.5; B.open = 5; e.script = null; e.anim.atkKind = 'swing'; e.noBlink = false; e.stunT = 4; e.atk = 0; this.ward.visible = false;
        burst(V.copy(e.pos).setY(e.pos.y + 1.2), 0xd8a0ff, 50, 8, 0.9, 0.16, 0); sfx.parry(); sfx.boom(); floatText(e, 'Ward broken', 'stagger'); notify('Her ward is broken. She reels!', 'gold');
      }
    }
    if (B.open > 0) { B.open -= dt; if (B.open <= 0) e.dmgTakenMul = 1; }
    // phase 3: under a third the Hollow answers her: zealots climb out of the pit and the void comes in pairs
    if (B.phase === 3 && !B.adds && frac <= 0.33) {
      B.adds = true; banner('The Hollow Answers', 'Something climbs out of the pit'); sfx.roar();
      for (const s of [-1, 1]) { const z = spawnIn('zealot', s * 2.5, -103, { state: 'chase' }); burst(V.copy(z.pos).setY(z.pos.y + 1), 0xb060ff, 26, 5, 0.9, 0.16, -2); }
      if (run.tier >= 2) spawnIn('magus', 0, -110, { state: 'chase' });
    }
    B.zoneT -= dt;
    if (B.zoneT <= 0) {
      B.zoneT = B.phase === 2 ? 2.4 - run.tier * 0.2 : B.phase === 3 ? (B.adds ? 3.2 : 4) : 5.5;
      voidZone(P.pos.x, P.pos.z);
      if (B.phase >= 2) voidZone(P.pos.x + P.vel.x * 1.3 + (Math.random() - 0.5) * 5, P.pos.z + P.vel.z * 1.3 + (Math.random() - 0.5) * 5, 2.6);
      if (B.phase === 3 && B.adds) voidZone(cx + (Math.random() - 0.5) * 20, cz + (Math.random() - 0.5) * 20, 3.4);
    }
  },
});

// ---------------------------------------------------------------- doors in the valley
registerPlace((scene) => {
  // Hollowmere: the barrow already has its dark doorway; a ring of runes wakes on the lintel
  { const L = LOCATIONS.barrow, y = ground(L.x, L.z), m = glow(BLUE, 2);
    for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.4 + (i % 2) * 0.25, 0.05), m); s.position.set(L.x - 2.1 + i * 0.7, y + 7.4, L.z - 13.18); s.rotation.z = (i % 3 - 1) * 0.5; scene.add(s); }
    const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), m); k.position.set(L.x, y + 5.6, L.z - 14.3); scene.add(k); }
  // Stormcrag: a lantern and a warning board at the adit mouth
  { const L = LOCATIONS.mine, x = L.x + 16.4, z = L.z - 8, y = ground(x - 1.4, z);
    addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), M.logs()), x - 0.4, y + 0.75, z + 2.9);
    addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 1.2), M.planks(0xb89870)), x - 0.45, y + 1.5, z + 2.9);
    const m = glow(0xd83a2a, 1.6); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.07), m); s.position.set(x - 0.5, y + 1.5, z + 2.55 + i * 0.35); s.rotation.x = (i - 1) * 0.5; scene.add(s); }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), glow(0xffa040, 3)); lamp.position.set(x - 0.2, y + 3.7, z); scene.add(lamp); }
  // Blackroot: a stair-mouth of grey stone between the roots, north of the altar
  { const L = LOCATIONS.blackroot; worldArch(scene, L.x - 1, L.z - 9.6, 0, M.stone(0x8a8690), VIOLET); }
});

export { depths, deep, sanctum, worldArch, WALL };
