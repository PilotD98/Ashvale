// Scenery for the story: Saint Edda's Chapel, the Hermit's Camp, the Crownstones and Thornwick Hollow,
// plus the small props the side quests need (a covered body, a ducking stone, a cairn on the south hill...).
// Props that come and go with the story are kept in PROPS by id; story-core.js shows and hides them.
import * as THREE from 'three';
import { G } from './state.js';
import { registerPlace } from './ext.js';
import { ground, addCircle, addBox, addMesh, campfire, roofGeo, jitter, M } from './world.js';
import { mat, humanoid, quadruped, animHumanoid } from './models.js';
import { triMat } from './textures.js';
import { PLACE, LOOKS } from './story-data.js';

export const PROPS = {};
const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const glow = (c) => mat(c, { basic: true });
function light(scene, x, y, z, color, power, range = 20) { const L = new THREE.PointLight(color, power, range, 2); L.position.set(x, y, z); scene.add(L); G.lights.push({ l: L, base: power }); return L; }
function group(scene, x, z, rotY = 0) { const g = new THREE.Group(); g.position.set(x, ground(x, z), z); g.rotation.y = rotY; scene.add(g); return g; }
function put(g, geo, material, x, y, z) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
function standing(scene, x, z, h, w, seed, col = 0xb8b8b0, lean = 0) {
  const geo = cyl(w * 0.55, w, h, 7, 4); jitter(geo, w * 0.12, seed);
  const m = addMesh(scene, new THREE.Mesh(geo, M.rock(col)), x, ground(x, z) + h / 2 - 0.5, z); m.rotation.z = lean; m.rotation.y = seed;
  addCircle(x, z, w * 0.9);
  return m;
}
function leanTo(scene, x, z, rotY, col) {
  const g = group(scene, x, z, rotY);
  for (const sx of [-1.5, 1.5]) put(g, cyl(0.07, 0.09, 2.4, 6), M.logs(), sx, 1.2, 1.0);
  put(g, cyl(0.06, 0.06, 3.3, 6), M.logs(), 0, 2.35, 1.0).rotation.z = Math.PI / 2;
  const roof = put(g, new THREE.PlaneGeometry(3.4, 3.2, 3, 3), M.cloth(col), 0, 1.25, -0.3); roof.rotation.x = -Math.PI / 2 + 0.75;
  const bed = put(g, boxG(0.9, 0.16, 2.0), M.cloth(0x6a5a48), 0.4, 0.1, -0.2); bed.rotation.y = 0.2;
  return g;
}
function bedroll(g, x, z, rot, col = 0x6a5a48) {
  const b = put(g, boxG(0.8, 0.14, 1.9), M.cloth(col), x, 0.08, z); b.rotation.y = rot;
  const r = put(g, cyl(0.16, 0.16, 0.8, 8), M.cloth(col), x + Math.sin(rot) * 1.0, 0.16, z + Math.cos(rot) * 1.0); r.rotation.z = Math.PI / 2; r.rotation.y = rot;
}

// ------------------------------------------------------------------ Saint Edda's Chapel
function buildChapel(scene) {
  const { x: cx, z: cz } = PLACE.chapel, y0 = ground(cx, cz);
  const wall = M.stone(0xcfcac0), dark = M.stone(0xa8a49c);
  // a roofless nave, 8 m by 13 m, long axis north-south, the door gap at the south end
  const seg = (x, z, w, d, h) => { addMesh(scene, new THREE.Mesh(boxG(w, h + 1.5, d), wall), x, ground(x, z) + h / 2 - 0.75, z); addBox(x, z, w / 2, d / 2, h); };
  seg(cx - 4, cz - 3.5, 0.9, 6, 4.2); seg(cx - 4, cz + 4.5, 0.9, 3.4, 2.2);              // west wall, broken in the middle
  seg(cx + 4, cz - 4.2, 0.9, 4.6, 3.6); seg(cx + 4, cz + 2.8, 0.9, 6.4, 4.6);            // east wall
  seg(cx - 2.6, cz - 6.5, 2.4, 0.9, 6.2); seg(cx + 2.6, cz - 6.5, 2.4, 0.9, 6.2);        // north gable, either side of the window
  addMesh(scene, new THREE.Mesh(boxG(3.2, 1.2, 0.9), wall), cx, y0 + 0.1, cz - 6.5);
  addMesh(scene, new THREE.Mesh(boxG(3.4, 0.8, 0.95), dark), cx, y0 + 5.2, cz - 6.5);
  addMesh(scene, new THREE.Mesh(roofGeo(7.6, 0.9, 2.6), wall), cx, y0 + 5.6, cz - 6.5);   // the gable's peak
  seg(cx - 2.9, cz + 6.5, 1.6, 0.9, 2.6); seg(cx + 2.9, cz + 6.5, 1.6, 0.9, 3.4);        // what is left of the south front
  addMesh(scene, new THREE.Mesh(cyl(4.6, 4.8, 0.3, 4), M.stone(0xb8b4ac)), cx, y0 - 0.02, cz).rotation.y = Math.PI / 4;
  // the altar, and what the Hollow drew on it
  addMesh(scene, new THREE.Mesh(boxG(2.2, 1.0, 1.0), dark), cx, y0 + 0.5, cz - 4.2); addBox(cx, cz - 4.2, 1.1, 0.5, 1.1);
  const sig = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 5, 18), glow(0xb060ff)); sig.rotation.x = Math.PI / 2; sig.position.set(cx, y0 + 1.03, cz - 4.2); scene.add(sig);
  for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(boxG(0.5, 0.02, 0.04), glow(0xb060ff)); r.rotation.y = i * Math.PI / 3; r.position.set(cx, y0 + 1.03, cz - 4.2); scene.add(r); }
  light(scene, cx, y0 + 1.8, cz - 4.2, 0xb060ff, 9, 12);
  // fallen roof timbers
  for (const [x, z, r, l] of [[cx - 1.2, cz + 1, 0.5, 5.5], [cx + 1.6, cz - 1.5, -0.9, 4.2], [cx + 0.4, cz + 3.6, 1.3, 3.6]]) { const b = addMesh(scene, new THREE.Mesh(cyl(0.16, 0.18, l, 6), M.logs(0x7a6a5a)), x, y0 + 0.25, z); b.rotation.set(Math.PI / 2, 0, r, 'YXZ'); b.rotation.y = r; }
  // the bell frame stands apart, east of the door; the bell is whole
  const bx = cx + 8.5, bz = cz + 5, by = ground(bx, bz);
  for (const sx of [-1.1, 1.1]) { addMesh(scene, new THREE.Mesh(cyl(0.16, 0.2, 4.4, 7), M.logs()), bx + sx, by + 2.2, bz); addCircle(bx + sx, bz, 0.3); }
  addMesh(scene, new THREE.Mesh(cyl(0.13, 0.13, 3.0, 6), M.logs()), bx, by + 4.3, bz).rotation.z = Math.PI / 2;
  const bell = addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.62, 0.95, 16, 1, true), mat(0x9a7a3a, { roughness: 0.35, metalness: 0.85 })), bx, by + 3.45, bz); bell.material.side = THREE.DoubleSide;
  addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), bell.material), bx, by + 3.9, bz);
  PROPS.hcClapper = addMesh(scene, new THREE.Mesh(cyl(0.05, 0.09, 0.8, 6), mat(0x8fa8c8, { roughness: 0.3, metalness: 0.9 })), bx, by + 3.1, bz);
  // graves, and Osric's empty hives
  for (let i = 0; i < 9; i++) {
    const a = 2.2 + i * 0.42, r = 11 + (i % 3) * 2.2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const s = addMesh(scene, new THREE.Mesh(boxG(0.7, 1.1 + (i % 2) * 0.3, 0.16), dark), x, ground(x, z) + 0.4, z); s.rotation.set(((i % 3) - 1) * 0.12, a, ((i % 4) - 1.5) * 0.08);
  }
  for (const [x, z] of [[cx + 7, cz - 5], [cx + 8.2, cz - 4], [cx + 7.4, cz - 2.8]]) { addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xc8a860, { roughness: 0.9 })), x, ground(x, z) + 0.3, z).scale.y = 1.4; addMesh(scene, new THREE.Mesh(cyl(0.55, 0.55, 0.3, 10), M.planks(0xb8a080)), x, ground(x, z) + 0.15, z); addCircle(x, z, 0.5, 1); }
  // the courier lies where he fell, just inside the door
  const body = group(scene, cx + 0.8, cz + 4.6, 0.6);
  put(body, new THREE.SphereGeometry(0.5, 10, 8), M.cloth(0x2a2434), 0, 0.12, 0).scale.set(1.9, 0.36, 0.8);
  put(body, new THREE.SphereGeometry(0.17, 8, 6), M.cloth(0x2a2434), 0.95, 0.16, 0.1);
  const sat = new THREE.Group(); sat.position.set(cx + 1.7, ground(cx + 1.7, cz + 5.3), cz + 5.3); scene.add(sat);
  put(sat, boxG(0.46, 0.3, 0.2), mat(0x6a4a2a, { roughness: 0.9 }), 0, 0.16, 0).rotation.y = 0.4;
  PROPS.hcSatchel = sat;
}

// ------------------------------------------------------------------ the Hermit's Camp
function buildHermit(scene) {
  const { x: cx, z: cz } = PLACE.hermit;
  leanTo(scene, cx - 3.4, cz - 2.6, 0.9, 0x7a7262);
  campfire(scene, cx, cz);
  const y = ground(cx + 2.2, cz + 1.4);
  addMesh(scene, new THREE.Mesh(cyl(0.3, 0.34, 1.9, 8), M.logs()), cx + 2.2, y + 0.3, cz + 1.4).rotation.z = Math.PI / 2; addCircle(cx + 2.2, cz + 1.4, 0.5, 0.7);
  // slates and books under an oilcloth, a drying line of herbs
  const g = group(scene, cx - 1.2, cz + 3.6, -0.4);
  for (let i = 0; i < 4; i++) put(g, boxG(0.7 - i * 0.06, 0.09, 0.5), i % 2 ? mat(0x5a4a3a, { roughness: 0.9 }) : M.stone(0x8a8a90), (i % 2) * 0.06, 0.05 + i * 0.09, 0).rotation.y = i * 0.3;
  for (const sx of [-1.4, 1.4]) put(g, cyl(0.05, 0.06, 1.9, 5), M.logs(), sx + 3.4, 0.95, 0.4);
  put(g, cyl(0.02, 0.02, 2.8, 4), M.logs(), 3.4, 1.8, 0.4).rotation.z = Math.PI / 2;
  for (let i = 0; i < 6; i++) put(g, new THREE.ConeGeometry(0.09, 0.42, 5), mat([0x6a8a4a, 0xb8ecff, 0x8a7a3a][i % 3], { roughness: 0.8 }), 2.3 + i * 0.44, 1.56, 0.4).rotation.x = Math.PI;
  // a small wardstone of his own, to keep the moor quiet at night
  const wx = cx + 5.5, wz = cz - 4.5;
  standing(scene, wx, wz, 2.6, 0.5, 3, 0xa8acb0);
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(boxG(0.5 - k * 0.1, 0.06, 0.04), glow(0xffd070)); r.position.set(wx - 0.36, ground(wx, wz) + 0.7 + k * 0.4, wz + 0.2); r.rotation.y = 1.0; scene.add(r); }
  // the cairn that is all there is of him afterwards
  const cairn = group(scene, cx + 1.2, cz - 5.2);
  for (let i = 0; i < 7; i++) put(cairn, new THREE.DodecahedronGeometry(0.42 - (i > 3 ? 0.1 : 0), 0), M.rock(0xb0aca4), Math.cos(i * 1.6) * (i > 3 ? 0.25 : 0.55), i > 3 ? 0.7 + (i - 4) * 0.3 : 0.25, Math.sin(i * 1.6) * (i > 3 ? 0.25 : 0.55));
  PROPS.osricCairn = cairn;
}

// ------------------------------------------------------------------ the Crownstones
function buildCrown(scene) {
  const { x: cx, z: cz } = PLACE.crown, y0 = ground(cx, cz);
  // nine tall stones in a ring, two pairs still carrying their lintels
  const R = 16, pos = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.2, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, h = 6.4 + (i % 3) * 1.1;
    standing(scene, x, z, h, 1.05, i * 7 + 1, 0xa8a8a4, i === 4 ? 0.16 : 0); pos.push([x, z, h]);
    for (let k = 0; k < 2; k++) { const r = new THREE.Mesh(boxG(0.7 - k * 0.2, 0.07, 0.05), glow(0xc070ff)); r.position.set(x - Math.cos(a) * 0.86, ground(x, z) + 1.6 + k * 0.5, z - Math.sin(a) * 0.86); r.rotation.y = -a + Math.PI / 2; scene.add(r); }
  }
  for (const i of [0, 5]) {
    const [ax, az, ah] = pos[i], [bx, bz, bh] = pos[i + 1], top = Math.min(ground(ax, az) + ah, ground(bx, bz) + bh) - 0.7;
    const l = addMesh(scene, new THREE.Mesh(boxG(Math.hypot(bx - ax, bz - az) + 1.6, 0.9, 1.3), M.rock(0x9c9c98)), (ax + bx) / 2, top, (az + bz) / 2); l.rotation.y = -Math.atan2(bz - az, bx - ax);
  }
  // the low mound in the middle, its capstone cracked across, roots forcing the crack
  const mound = addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(4.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), triMat('rock', 0x6a7058, { scale: 0.2, bump: 1.4 })), cx, y0 - 0.3, cz); mound.scale.y = 0.3;
  for (const [dx, rot] of [[-0.75, 0.05], [0.8, -0.07]]) { const s = addMesh(scene, new THREE.Mesh(boxG(1.5, 0.45, 2.6), M.rock(0x8a8a88)), cx + dx, y0 + 1.05, cz); s.rotation.z = rot; }
  const seam = new THREE.Mesh(boxG(0.14, 0.5, 2.4), glow(0xb060ff)); seam.position.set(cx, y0 + 1.0, cz); scene.add(seam);
  addCircle(cx, cz, 2.4, 1.6);
  const rootM = triMat('bark', 0x3a3440, { scale: 0.6, bump: 2.2 });
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, r = 3.2 + (i % 2) * 1.1, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; const root = addMesh(scene, new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.6 + (i % 3) * 0.6, 6), rootM), x, ground(x, z) + 0.8, z); root.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); }
  light(scene, cx, y0 + 2.4, cz, 0xb060ff, 16, 24);
  addMesh(scene, new THREE.Mesh(cyl(R + 2.5, R + 3, 0.25, 28), M.stone(0x9a9a96)), cx, y0 - 0.16, cz);
}

// ------------------------------------------------------------------ Thornwick Hollow
function buildThornwick(scene) {
  const { x: cx, z: cz } = PLACE.thornwick, y0 = ground(cx, cz);
  const thorn = triMat('bark', 0x3c3640, { scale: 0.7, bump: 2.2 });
  // a ring of thorn stakes with two ways in: the paymaster's track on the east side, a gap on the south-west
  const R = 18, n = 44;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    if (Math.abs(a - 0.08) < 0.3 || a > 6.0 || Math.abs(a - 3.9) < 0.22) continue;
    const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, h = 3.2 + (i % 4) * 0.5;
    const s = addMesh(scene, new THREE.Mesh(new THREE.ConeGeometry(0.34, h, 5), thorn), x, ground(x, z) + h / 2 - 0.3, z); s.rotation.set(Math.cos(a) * 0.22, i, Math.sin(a) * 0.22);
    addCircle(x, z, 0.75);
  }
  const tent = (x, z, col) => { const y = ground(x, z); const t = new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.2, 6, 1, true), M.cloth(col)); t.rotation.y = Math.PI / 6; addMesh(scene, t, x, y + 1.5, z); addMesh(scene, new THREE.Mesh(cyl(0.06, 0.06, 3.6, 5), M.logs()), x, y + 1.8, z); addCircle(x, z, 2.0); };
  tent(cx - 9, cz - 7, 0x2a2038); tent(cx + 7, cz - 10, 0x221a30); tent(cx - 6, cz + 10, 0x2e2440);
  campfire(scene, cx + 6, cz + 6, 0x9a6ad8);
  // the reliquary: an iron-bound casket on a plinth of fen stone, under a frame hung with root charms
  addMesh(scene, new THREE.Mesh(cyl(1.5, 1.8, 0.8, 8), M.stone(0x7a7682)), cx, y0 + 0.3, cz); addCircle(cx, cz, 1.6, 1.2);
  addMesh(scene, new THREE.Mesh(boxG(1.2, 0.6, 0.7), M.iron(0x2e2a34)), cx, y0 + 1.0, cz);
  const seam = new THREE.Mesh(boxG(1.24, 0.05, 0.74), glow(0xb060ff)); seam.position.set(cx, y0 + 1.12, cz); scene.add(seam);
  for (const sx of [-2.2, 2.2]) { addMesh(scene, new THREE.Mesh(cyl(0.09, 0.11, 3.6, 6), thorn), cx + sx, y0 + 1.8, cz - 1.6); addCircle(cx + sx, cz - 1.6, 0.25); }
  addMesh(scene, new THREE.Mesh(cyl(0.06, 0.06, 4.8, 5), thorn), cx, y0 + 3.5, cz - 1.6).rotation.z = Math.PI / 2;
  for (let i = 0; i < 5; i++) addMesh(scene, new THREE.Mesh(new THREE.OctahedronGeometry(0.13), glow(i % 2 ? 0xb060ff : 0x7a5aa8)), cx - 1.6 + i * 0.8, y0 + 3.0 - (i % 2) * 0.3, cz - 1.6);
  light(scene, cx, y0 + 2.4, cz, 0xb060ff, 14, 16);
  for (const [x, z] of [[cx + 10, cz + 1], [cx + 11, cz + 2.2], [cx - 11, cz + 2]]) { addMesh(scene, new THREE.Mesh(boxG(0.9, 0.9, 0.9), M.planks(0x8a7a70)), x, ground(x, z) + 0.45, z).rotation.y = x; addCircle(x, z, 0.65, 1); }
}

// ------------------------------------------------------------------ small props for the side quests
function buildProps(scene) {
  // Bjarni the carter, under a blanket by the Ashvale well; his bedroll under the inn's north eave
  const body = group(scene, 3.2, 3.8, 0.9);
  put(body, new THREE.SphereGeometry(0.5, 10, 8), M.cloth(0x8a8474), 0, 0.14, 0).scale.set(1.9, 0.38, 0.75);
  put(body, new THREE.SphereGeometry(0.16, 8, 6), M.cloth(0x8a8474), 0.98, 0.17, 0.05);
  PROPS.mdBody = body;
  const bed = group(scene, -24, -14.2, 1.5); bedroll(bed, 0, 0, 0, 0x5a6a5a); put(bed, boxG(0.5, 0.34, 0.3), mat(0x6a4a2a, { roughness: 0.9 }), 0.9, 0.17, -0.6);
  // old tally barrels behind the Sleeping Stag
  for (const [x, z] of [[-31.2, -8], [-31.4, -6.6]]) { addMesh(scene, new THREE.Mesh(cyl(0.42, 0.42, 1.05, 12), M.planks(0xa88860)), x, ground(x, z) + 0.52, z); addCircle(x, z, 0.5, 1.1); }
  // Ysolde's second book, half hidden under the counter
  const book = group(scene, -17.6, 15.1, 0.3); put(book, boxG(0.42, 0.1, 0.32), mat(0x5a2a1a, { roughness: 0.8 }), 0, 0.12, 0); PROPS.ldBook = book;
  // Skarn's cold camp
  const sk = group(scene, PLACE.skarn.x, PLACE.skarn.z); bedroll(sk, 1.4, 0.6, 0.7, 0x5a3a2a);
  for (let i = 0; i < 6; i++) put(sk, new THREE.DodecahedronGeometry(0.2, 0), M.rock(), Math.cos(i) * 0.7, 0.1, Math.sin(i) * 0.7);
  put(sk, cyl(0.5, 0.55, 0.06, 10), mat(0x1a1614, { roughness: 1 }), 0, 0.03, 0);
  // Dagny's hollow: a lean-to and a fire kept small
  leanTo(scene, PLACE.dagny.x - 2.4, PLACE.dagny.z - 1.6, 1.1, 0x4a4a48);
  campfire(scene, PLACE.dagny.x + 1.6, PLACE.dagny.z + 2.2, 0xff7a2a, false);
  // Hakon's table by the keep door, where the oath-roll lies
  const tb = group(scene, 37.2, 320.6, 0.2);
  put(tb, boxG(1.5, 0.1, 0.9), M.planks(0xa88860), 0, 0.9, 0); for (const [sx, sz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]]) put(tb, cyl(0.05, 0.05, 0.9, 5), M.logs(), sx, 0.45, sz);
  addBox(37.2, 320.6, 0.8, 0.5, 1);
  const roll = new THREE.Group(); roll.position.copy(tb.position); roll.rotation.y = 0.2; scene.add(roll);
  put(roll, cyl(0.07, 0.07, 0.6, 8), mat(0xe0d4b0, { roughness: 0.9 }), 0, 1.02, 0).rotation.z = Math.PI / 2; PROPS.oathRoll = roll;
  // the cairn on the south hill and the strongbox under it
  const dg = group(scene, PLACE.dig.x, PLACE.dig.z);
  for (let i = 0; i < 5; i++) put(dg, new THREE.DodecahedronGeometry(0.5 - i * 0.05, 0), M.rock(0xb8b4ac), Math.cos(i * 1.4) * 0.9, 0.3, Math.sin(i * 1.4) * 0.9);
  put(dg, new THREE.DodecahedronGeometry(0.4, 0), M.rock(0xb8b4ac), 0, 0.85, 0);
  const sbox = group(scene, PLACE.dig.x + 1.8, PLACE.dig.z + 0.6, 0.5);
  put(sbox, boxG(1.0, 0.5, 0.7), M.planks(0x6a5a48), 0, 0.2, 0); put(sbox, boxG(1.04, 0.08, 0.74), M.iron(0x4a4038), 0, 0.3, 0);
  put(sbox, new THREE.SphereGeometry(0.9, 10, 6), mat(0x3a3024, { roughness: 1 }), -1.0, -0.1, 0.4).scale.y = 0.35;
  PROPS.digBox = sbox;
  // the ducking stone on the west shore of Silverpine Lake
  const dk = PLACE.duck; standing(scene, dk.x, dk.z, 3.2, 0.7, 11, 0x9a9a94, 0.22);
  const ringM = addMesh(scene, new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 14), M.iron(0x4a3a30)), dk.x + 0.3, ground(dk.x, dk.z) + 1.5, dk.z + 0.62); ringM.rotation.y = 0.3;
  // the grey woman at the water's edge: a pale shape, more light than body
  const gh = group(scene, PLACE.ghost.x, PLACE.ghost.z);
  const gm = new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.42, depthWrite: false });
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 10, 1, true), gm); robe.position.y = 0.95; gh.add(robe);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), gm); torso.position.y = 1.62; torso.scale.set(1, 1.3, 0.8); gh.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), gm); head.position.y = 1.98; gh.add(head);
  const gl = new THREE.PointLight(0x9fd0ff, 5, 9, 2); gl.position.y = 1.6; gh.add(gl);
  PROPS.ghostTalk = gh; gh.userData.float = true;
  // the Grey Man: a dead soldier of the old garrison, standing his watch at the fen's edge
  const sn = humanoid(LOOKS.sentinel); sn.position.set(PLACE.tove.x + 2.6, ground(PLACE.tove.x + 2.6, PLACE.tove.z - 1.2), PLACE.tove.z - 1.2); sn.rotation.y = 2.4; scene.add(sn);
  animHumanoid(sn.userData.parts, { t: 0, phase: 0, move: 0, stance: false, atk: 0, hitT: 0, stun: false, deadT: -1 }, 0.016);
  PROPS.sentinel = sn;
  // Ashtooth, once she has yielded: lying up with a forepaw in an old iron trap
  const aw = quadruped('wolf', { coat: 0x7a7a74, belly: 0xa8a8a0, leg: 0x5a5a56, legBelly: 0x8a8a84, eye: 0xffc040 }); aw.scale.setScalar(1.55);
  aw.position.set(PLACE.ash.x, ground(PLACE.ash.x, PLACE.ash.z) - 0.42, PLACE.ash.z); aw.rotation.set(0, 1.1, 0.16); scene.add(aw);
  const trap = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 5, 12), M.iron(0x4a3a30)); trap.rotation.x = Math.PI / 2; trap.position.set(PLACE.ash.x + 1.0, ground(PLACE.ash.x + 1.0, PLACE.ash.z + 0.9) + 0.08, PLACE.ash.z + 0.9); scene.add(trap);
  PROPS.ashYield = aw; PROPS.ashTrap = trap;
}

registerPlace((scene) => {
  buildChapel(scene); buildHermit(scene); buildCrown(scene); buildThornwick(scene); buildProps(scene);
  for (const id in PROPS) PROPS[id].visible = false;   // story-core.js shows each one when its time comes
});
