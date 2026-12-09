// The wider valley: Brindleford, the Broken Wagon, Stormcrag Mine, Frostmaw's Den,
// Greywatch Keep, Mirefen, Blackroot Circle and Stormcall Shrine, plus the bounty boards.
// Built from the same helpers as the original locations in world.js.
import * as THREE from 'three';
import { G } from './state.js';
import { ground, addCircle, addBox, addMesh, house, torch, campfire, roofGeo, jitter, M } from './world.js';
import { mat } from './models.js';
import { triMat } from './textures.js';

const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function tent(scene, x, z, col) {
  const y = ground(x, z);
  const t = new THREE.Mesh(new THREE.ConeGeometry(3, 3.4, 6, 1, true), M.cloth(col)); t.rotation.y = Math.PI / 6; addMesh(scene, t, x, y + 1.6, z);
  addMesh(scene, new THREE.Mesh(cyl(0.06, 0.06, 3.8, 5), M.logs()), x, y + 1.9, z);
  addCircle(x, z, 2.2);
}
function crate(scene, x, z, s = 1) { addMesh(scene, new THREE.Mesh(boxG(s, s, s), M.planks(0xc8a880)), x, ground(x, z) + s / 2, z).rotation.y = x * 1.3; addCircle(x, z, s * 0.7, s); }
function barrel(scene, x, z) { addMesh(scene, new THREE.Mesh(cyl(0.4, 0.4, 1.0, 12), M.planks(0xc8a070)), x, ground(x, z) + 0.5, z); addCircle(x, z, 0.5, 1.1); }
function boulder(scene, x, z, s, seed, col = 0xd0ccc4) {
  const geo = new THREE.DodecahedronGeometry(s, 1); jitter(geo, s * 0.16, seed);
  const m = new THREE.Mesh(geo, M.rock(col)); m.scale.y = 0.8; addMesh(scene, m, x, ground(x, z) + s * 0.35, z); addCircle(x, z, s * 0.85, s * 1.2);
}
function light(scene, x, y, z, color, power, range = 22) { const L = new THREE.PointLight(color, power, range, 2); L.position.set(x, y, z); scene.add(L); G.lights.push({ l: L, base: power }); }

// A notice board with pinned parchments. `id` tells the bounty system which town it belongs to.
function bountyBoard(scene, x, z, rotY, id) {
  const y = ground(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; scene.add(g);
  for (const sx of [-1.1, 1.1]) { const p = new THREE.Mesh(cyl(0.09, 0.11, 2.9, 6), M.logs()); p.position.set(sx, 1.45, 0); p.castShadow = true; g.add(p); }
  const b = new THREE.Mesh(boxG(2.4, 1.5, 0.12), M.planks(0xc8b090)); b.position.y = 1.85; b.castShadow = true; g.add(b);
  const r = new THREE.Mesh(roofGeo(0.9, 2.8, 0.4), M.roof()); r.rotation.y = Math.PI / 2; r.position.y = 2.7; g.add(r);
  const paper = mat(0xe8dcc0, { roughness: 0.9 });
  [[-0.7, 2.05, 0.5, 0.62], [0.05, 2.1, 0.55, 0.5], [0.72, 1.95, 0.48, 0.66], [-0.3, 1.5, 0.5, 0.4], [0.5, 1.45, 0.42, 0.36]].forEach(([px, py, w, h], i) => {
    const n = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paper); n.position.set(px, py, 0.07); n.rotation.z = (i % 2 ? 1 : -1) * 0.06; g.add(n);
  });
  addBox(x, z, 1.3, 0.4, 3);
  G.interactables.push({ kind: 'board', id, pos: new THREE.Vector3(x, y, z) });
}

function buildBrindleford(scene) {
  const cx = 305, cz = 70;
  // houses ring a small green; the east road ends at the well
  house(scene, cx + 14, cz - 16, 9, 8, 4.2, { roof: 0x5b3b2a, chimney: true });
  house(scene, cx + 20, cz + 6, 8, 9, 4, { roof: 0x3d4a3a, wall: 0xd0c8b8 });
  house(scene, cx + 6, cz + 22, 10, 7, 4.2, { roof: 0x4a3326, chimney: true });
  house(scene, cx - 14, cz + 20, 7, 7, 3.8, { roof: 0x4a4a4a, wall: 0xc8b8a8 });
  house(scene, cx - 6, cz - 22, 8, 7, 4, { roof: 0x6b3b2a, chimney: true });
  const wy = ground(cx, cz);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.9, 14, 1, true), triMat('stone', 0xe8e4dc, { scale: 0.6, side: THREE.DoubleSide })), cx, wy + 0.45, cz);
  addMesh(scene, new THREE.Mesh(new THREE.CircleGeometry(1.15, 14), mat(0x0a1418, { roughness: 0.1 })), cx, wy + 0.28, cz).rotation.x = -Math.PI / 2;
  for (const sx of [-1, 1]) addMesh(scene, new THREE.Mesh(cyl(0.1, 0.12, 2.4, 6), M.logs()), cx + sx * 1.15, wy + 1.2, cz);
  addMesh(scene, new THREE.Mesh(cyl(0.07, 0.07, 2.5, 6), M.logs()), cx, wy + 2.3, cz).rotation.z = Math.PI / 2;
  addCircle(cx, cz, 1.4);
  // quartermaster's stall
  const sx0 = cx - 10, sz0 = cz + 8, sy = ground(sx0, sz0);
  addMesh(scene, new THREE.Mesh(boxG(1.2, 1, 3.6), M.planks(0xd8c0a0)), sx0, sy + 0.5, sz0); addBox(sx0, sz0, 0.7, 1.9, 1.1);
  for (const dx of [-0.5, 1.9]) for (const dz of [-1.8, 1.8]) addMesh(scene, new THREE.Mesh(cyl(0.07, 0.08, 2.8, 6), M.logs()), sx0 + dx, sy + 1.4, sz0 + dz);
  const aw = new THREE.Mesh(new THREE.PlaneGeometry(3, 4, 3, 3), M.cloth(0x3a5a7a)); aw.rotation.x = -Math.PI / 2; aw.rotation.y = 0.14; addMesh(scene, aw, sx0 + 0.7, sy + 2.8, sz0);
  // a rack of blades and a shield on the stall
  for (let i = 0; i < 3; i++) addMesh(scene, new THREE.Mesh(boxG(0.05, 0.9, 0.09), M.iron(0xb8bcc4)), sx0 + 0.1, sy + 1.45, sz0 - 1 + i).rotation.x = 0.25;
  // alchemist's drying rack with hanging herbs and a cauldron
  const ax = cx + 12, az = cz + 10, ay = ground(ax, az);
  addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10, 0, Math.PI * 2, Math.PI / 2.4), M.iron(0x2a2a2e)), ax, ay + 0.85, az);
  const brew = new THREE.Mesh(new THREE.CircleGeometry(0.62, 14), mat(0x6ad88a, { basic: true })); brew.rotation.x = -Math.PI / 2; brew.position.set(ax, ay + 0.78, az); scene.add(brew);
  light(scene, ax, ay + 1.6, az, 0x6ad88a, 10, 10); addCircle(ax, az, 0.8, 1);
  for (const dx of [-1, 1]) addMesh(scene, new THREE.Mesh(cyl(0.06, 0.07, 2.2, 6), M.logs()), ax + dx * 1.3, ay + 1.1, az + 2.2);
  addMesh(scene, new THREE.Mesh(cyl(0.04, 0.04, 2.8, 6), M.logs()), ax, ay + 2.1, az + 2.2).rotation.z = Math.PI / 2;
  for (let i = 0; i < 5; i++) addMesh(scene, new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 5), mat([0x6a8a4a, 0x8a5ac8, 0xb8ecff, 0x6a8a4a, 0xc8a04a][i], { roughness: 0.8 })), ax - 1 + i * 0.5, ay + 1.8, az + 2.2).rotation.x = Math.PI;
  for (const [x, z] of [[cx - 4, cz + 6], [cx - 5, cz + 7.2], [cx + 8, cz - 6]]) crate(scene, x, z, 0.9);
  for (const [x, z] of [[cx + 9, cz - 7.5], [cx - 12, cz + 3]]) barrel(scene, x, z);
  for (const [x, z] of [[cx - 26, cz - 4], [cx - 24, cz + 9], [cx + 4, cz - 10], [cx + 2, cz + 12]]) torch(scene, x, z, 2.8);
  // fence posts and rails along the western approach
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = cx - 30 - i * 2.4, z = cz + side * 5.5, y = ground(x, z);
    addMesh(scene, new THREE.Mesh(cyl(0.08, 0.1, 1.3, 5), M.logs()), x, y + 0.6, z);
    if (i < 5) addMesh(scene, new THREE.Mesh(cyl(0.05, 0.05, 2.4, 5), M.logs(0xb8a898)), x - 1.2, y + 0.9, z).rotation.z = Math.PI / 2;
  }
  bountyBoard(scene, cx - 3, cz - 8, 0.5, 'brindle');
}

function buildWreck(scene) {
  const cx = 250, cz = 58, y = ground(cx + 3, cz + 4);
  const g = new THREE.Group(); g.position.set(cx + 3, y + 0.9, cz + 4); g.rotation.set(0.1, 0.7, 0.42); scene.add(g);
  const bed = new THREE.Mesh(boxG(4.2, 0.25, 2), M.planks(0xc0a080)); bed.castShadow = true; g.add(bed);
  for (const sz of [-1, 1]) { const side = new THREE.Mesh(boxG(4.2, 0.9, 0.12), M.planks(0xb89870)); side.position.set(0, 0.5, sz); side.castShadow = true; g.add(side); }
  for (const [wx, wz] of [[-1.4, 1.15], [1.4, 1.15], [-1.4, -1.15]]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.09, 6, 16), M.logs(0x8a7060)); w.position.set(wx, -0.2, wz); w.castShadow = true; g.add(w); }
  const loose = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.09, 6, 16), M.logs(0x8a7060)); loose.rotation.x = Math.PI / 2 - 0.2; addMesh(scene, loose, cx - 3, ground(cx - 3, cz + 6) + 0.15, cz + 6);
  addBox(cx + 3, cz + 4, 2.2, 1.6, 1.8);
  for (const [x, z, s] of [[cx - 1, cz + 2, 0.8], [cx + 0.2, cz + 0.6, 0.6], [cx + 6.5, cz + 1.5, 0.9]]) crate(scene, x, z, s);
  barrel(scene, cx - 2.2, cz + 0.2);
  campfire(scene, cx - 5, cz - 3, 0xff7a2a, false);
}

function buildMine(scene) {
  const cx = 320, cz = -70;
  // the adit is cut into the crag on the east side of the yard
  const px = cx + 17, pz = cz - 8, py = ground(px - 2, pz);
  for (const sz of [-1, 1]) { addMesh(scene, new THREE.Mesh(boxG(0.5, 4.4, 0.5), M.logs(0xa89078)), px, py + 2.2, pz + sz * 2.1); addCircle(px, pz + sz * 2.1, 0.5); }
  addMesh(scene, new THREE.Mesh(boxG(0.6, 0.5, 5.2), M.logs(0xa89078)), px, py + 4.4, pz);
  addMesh(scene, new THREE.Mesh(boxG(0.3, 4.2, 3.8), mat(0x050506)), px + 0.5, py + 2.1, pz);
  for (let i = 0; i < 7; i++) { const a = -1.25 + i * 0.42; boulder(scene, px + 3 + Math.cos(a) * 2, pz + Math.sin(a) * 7.5, 2.6 + (i % 3) * 0.9, 40 + i, 0xbcb4a8); }
  addBox(px + 2.5, pz, 2, 2.4, 6);
  light(scene, px - 1.5, py + 3, pz, 0xffa040, 18, 16);
  // ore cart on rails
  const ry = ground(cx + 8, cz - 8);
  for (const sz of [-0.5, 0.5]) addMesh(scene, new THREE.Mesh(boxG(12, 0.1, 0.12), M.iron(0x4a4a4a)), cx + 10, ry + 0.1, pz + sz);
  for (let i = 0; i < 7; i++) addMesh(scene, new THREE.Mesh(boxG(0.3, 0.1, 1.6), M.logs(0x8a7060)), cx + 4.5 + i * 1.8, ry + 0.05, pz);
  const cart = new THREE.Group(); cart.position.set(cx + 7, ry + 0.75, pz); scene.add(cart);
  const body = new THREE.Mesh(boxG(1.8, 0.9, 1.2), M.planks(0xa88868)); body.castShadow = true; cart.add(body);
  for (const [wx, wz] of [[-0.6, 0.6], [0.6, 0.6], [-0.6, -0.6], [0.6, -0.6]]) { const w = new THREE.Mesh(cyl(0.25, 0.25, 0.1, 10), M.iron(0x3a3a3a)); w.rotation.x = Math.PI / 2; w.position.set(wx, -0.5, wz); cart.add(w); }
  for (let i = 0; i < 6; i++) { const o = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), mat(0x8a6a50, { roughness: 0.6, metalness: 0.4 })); o.position.set(-0.5 + (i % 3) * 0.5, 0.55, -0.25 + Math.floor(i / 3) * 0.5); cart.add(o); }
  addBox(cx + 7, pz, 1, 0.7, 1.6);
  tent(scene, cx - 8, cz + 6, 0x7a6a4a); tent(scene, cx - 2, cz + 12, 0x6a5a40);
  campfire(scene, cx - 3, cz + 2);
  for (const [x, z] of [[cx + 2, cz - 14], [cx + 3.2, cz - 13.2], [cx - 10, cz - 5]]) crate(scene, x, z, 0.9);
  // timber props and a spoil heap
  for (let i = 0; i < 5; i++) addMesh(scene, new THREE.Mesh(cyl(0.16, 0.18, 4, 7), M.logs()), cx + 12 + i * 0.4, ground(cx + 12, cz + 4) + 0.2 + (i % 2) * 0.3, cz + 4 + (i % 2) * 0.3).rotation.z = Math.PI / 2;
  boulder(scene, cx - 12, cz - 12, 1.8, 61, 0xa89888); boulder(scene, cx - 14.5, cz - 10, 1.2, 62, 0xa89888);
}

function buildDen(scene) {
  const cx = 295, cz = -290, y0 = ground(cx, cz);
  // a horseshoe of boulders opening south, with a dark hollow at the back
  for (let i = 0; i < 9; i++) { const a = Math.PI * 1.0 + i / 8 * Math.PI; boulder(scene, cx + Math.cos(a) * 12, cz - 4 + Math.sin(a) * 9, 3 + (i % 3) * 1.1, 80 + i, 0xd8dce0); }
  addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(4.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x060608)), cx, y0 - 0.5, cz - 11).scale.set(1.3, 0.8, 0.6);
  // old kills
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.08, 5, 10, Math.PI * 0.6), M.bone()); rib.rotation.set(0, Math.PI / 2 + 0.6, sx > 0 ? 0.3 : Math.PI - 0.3);
    addMesh(scene, rib, cx + 5 + i * 0.5, y0 + 0.1, cz + 3 + i * 0.6);
  }
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), M.bone()); skull.scale.set(1, 0.8, 1.3); addMesh(scene, skull, cx + 4, y0 + 0.3, cz + 2);
  for (const [x, z] of [[cx - 6, cz + 5], [cx - 3, cz + 8], [cx + 8, cz + 9]]) addMesh(scene, new THREE.Mesh(cyl(0.07, 0.09, 1.4, 5), M.bone()), x, ground(x, z) + 0.1, z).rotation.z = Math.PI / 2;
}

function buildGreywatch(scene) {
  const cx = 30, cz = 315, y0 = ground(cx, cz);
  const wallM = M.stone(0xcfcac0), dark = M.stone(0xb0aca4);
  // curtain wall: a 44 m square with a broken gate on the north side and a breach in the west wall
  const half = 22, hgt = 6.5, th = 1.6;
  const seg = (x0, z0, x1, z1, hh = hgt) => {
    const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const base = Math.min(ground(x0, z0), ground(x1, z1), ground(mx, mz));
    addMesh(scene, new THREE.Mesh(boxG(alongX ? len : th, hh + 2, alongX ? th : len), wallM), mx, base + hh / 2 - 1, mz);
    addBox(mx, mz, alongX ? len / 2 : th / 2, alongX ? th / 2 : len / 2, hh);
    // merlons
    const n = Math.floor(len / 2.2);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; addMesh(scene, new THREE.Mesh(boxG(alongX ? 1 : th, 0.9, alongX ? th : 1), dark), x0 + (x1 - x0) * t, base + hh + 0.4, z0 + (z1 - z0) * t); }
  };
  seg(cx - half, cz - half, cx - 4, cz - half); seg(cx + 4, cz - half, cx + half, cz - half);      // north wall with the gate gap
  seg(cx - half, cz + half, cx + half, cz + half);                                                // south
  seg(cx + half, cz - half, cx + half, cz + half);                                                // east
  seg(cx - half, cz - half, cx - half, cz - 3, 6.5); seg(cx - half, cz + 6, cx - half, cz + half, 4.2); // west, breached and crumbling
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * half, z = cz + sz * half, b = ground(x, z);
    const ruined = sx < 0 && sz > 0, th2 = ruined ? 6 : 10.5;
    addMesh(scene, new THREE.Mesh(cyl(3, 3.4, th2 + 2, 14), wallM), x, b + th2 / 2 - 1, z); addCircle(x, z, 3.4, th2);
    if (!ruined) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const c = new THREE.Mesh(boxG(1, 1.1, 0.9), dark); c.rotation.y = -a; addMesh(scene, c, x + Math.cos(a) * 2.8, b + th2 + 0.5, z + Math.sin(a) * 2.8); }
  }
  // gate posts and a fallen portcullis
  for (const sx of [-1, 1]) { addMesh(scene, new THREE.Mesh(boxG(1.8, 9, 2.4), wallM), cx + sx * 4.6, y0 + 3.5, cz - half); addBox(cx + sx * 4.6, cz - half, 0.9, 1.2, 9); }
  addMesh(scene, new THREE.Mesh(boxG(11, 1.4, 2.6), dark), cx, y0 + 8.6, cz - half);
  const grate = new THREE.Group(); grate.position.set(cx + 1.5, y0 + 0.3, cz - half + 3.5); grate.rotation.set(-1.35, 0.3, 0); scene.add(grate);
  for (let i = 0; i < 7; i++) { const bar = new THREE.Mesh(boxG(0.12, 5, 0.12), M.iron(0x3a3a3a)); bar.position.x = -2.4 + i * 0.8; grate.add(bar); }
  for (let i = 0; i < 4; i++) { const bar = new THREE.Mesh(boxG(5.2, 0.12, 0.12), M.iron(0x3a3a3a)); bar.position.y = -1.8 + i * 1.2; grate.add(bar); }
  // the inner keep: a squat tower with the warlord's hall at its foot
  const kx = cx + 2, kz = cz + 12, kb = ground(kx, kz);
  addMesh(scene, new THREE.Mesh(boxG(11, 15, 9), wallM), kx, kb + 6.5, kz); addBox(kx, kz, 5.6, 4.6, 14);
  for (let i = 0; i < 12; i++) { const along = i < 6, t = (i % 6) / 5 - 0.5; addMesh(scene, new THREE.Mesh(boxG(1.1, 1.1, 1.1), dark), kx + (along ? t * 10 : (i % 2 ? 5 : -5)), kb + 14.5, kz + (along ? (i % 2 ? 4 : -4) : t * 8)); }
  addMesh(scene, new THREE.Mesh(boxG(2.2, 3.4, 0.3), M.planks(0x8a6a54)), kx, kb + 1.6, kz - 4.6);
  for (const sx of [-1, 1]) { const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5, 2, 4), M.cloth(0x5a1a1a)); addMesh(scene, ban, kx + sx * 3.4, kb + 8.5, kz - 4.62); }
  // the yard: tents, fires, a training post, stacked loot
  tent(scene, cx - 12, cz - 8, 0x6a2a2a); tent(scene, cx + 13, cz - 9, 0x5a3a2a); tent(scene, cx - 13, cz + 12, 0x6a4a3a);
  campfire(scene, cx - 2, cz - 4); campfire(scene, cx + 12, cz + 2, 0xff7a2a, false);
  for (const [x, z] of [[cx + 15, cz + 14], [cx + 16.2, cz + 15], [cx + 14.6, cz + 16.4], [cx - 16, cz + 2]]) crate(scene, x, z, 1);
  for (const [x, z] of [[cx + 17, cz + 12], [cx - 8, cz + 16]]) barrel(scene, x, z);
  addMesh(scene, new THREE.Mesh(cyl(0.14, 0.16, 2.4, 7), M.logs()), cx - 6, y0 + 1.2, cz + 4); addCircle(cx - 6, cz + 4, 0.4, 2.4);
  addMesh(scene, new THREE.Mesh(cyl(0.3, 0.3, 0.9, 10), M.cloth(0xb09a70)), cx - 6, y0 + 1.9, cz + 4);
  for (const [x, z] of [[cx - 6.5, cz - half + 2], [cx + 6.5, cz - half + 2], [cx - 4, cz + 6], [cx + 8, cz + 6]]) torch(scene, x, z, 3);
  // rubble from the breach
  for (let i = 0; i < 6; i++) boulder(scene, cx - half - 2 + (i % 3) * 1.8, cz + 0.5 + i * 0.9, 0.7 + (i % 2) * 0.5, 120 + i, 0xc8c4bc);
}

function buildMire(scene) {
  const cx = -290, cz = 190;
  const dead = triMat('bark', 0x8a8478, { scale: 0.7, bump: 2 });
  // drowned trees: bare leaning trunks with a few broken limbs
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, r = 10 + ((i * 37) % 62), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = ground(x, z);
    if (y < -0.9) continue;
    const h = 4 + (i % 5) * 1.3;
    const t = new THREE.Mesh(cyl(0.08, 0.3, h, 6), dead); t.rotation.set(((i % 7) - 3) * 0.06, i, ((i % 5) - 2) * 0.07); addMesh(scene, t, x, y + h / 2 - 0.3, z);
    if (i % 2) { const l = new THREE.Mesh(cyl(0.03, 0.09, 1.8, 5), dead); l.rotation.set(0.9, i * 1.7, 0.6); addMesh(scene, l, x + 0.4, y + h * 0.7, z + 0.2); }
    addCircle(x, z, 0.35);
  }
  // a hermit's stilt hut on the dry hummock, long abandoned
  const hy = ground(cx, cz);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) addMesh(scene, new THREE.Mesh(cyl(0.16, 0.2, 3.4, 6), M.logs(0x8a7a68)), cx + dx, hy + 1.3, cz + dz);
  addMesh(scene, new THREE.Mesh(boxG(5, 0.25, 5), M.planks(0x9a8a74)), cx, hy + 2.8, cz);
  addMesh(scene, new THREE.Mesh(boxG(4.2, 2.4, 4.2), M.planks(0x8a7a66)), cx, hy + 4.1, cz);
  const rf = new THREE.Mesh(roofGeo(5.6, 5.6, 2), M.roof(0x7a8870)); addMesh(scene, rf, cx, hy + 5.3, cz);
  addMesh(scene, new THREE.Mesh(boxG(0.9, 0.12, 3.6), M.planks(0x9a8a74)), cx + 3, hy + 1.5, cz).rotation.z = -0.85;   // ramp
  addBox(cx, cz, 2.2, 2.2, 3);
  // will-o'-wisp lanterns: the "lights in the mire"
  for (const [x, z] of [[cx + 18, cz - 12], [cx - 22, cz + 8], [cx + 6, cz + 30], [cx - 34, cz - 20], [cx + 40, cz + 14]]) {
    const y = Math.max(ground(x, z), 0) + 1.6;
    const w = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), mat(0x8affc8, { basic: true })); w.position.set(x, y, z); scene.add(w); G.flames.push(w);
    light(scene, x, y, z, 0x6affb0, 14, 20);
  }
  // half-sunk standing stones
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.3, x = cx + 26 + Math.cos(a) * 6, z = cz + 34 + Math.sin(a) * 6; const st = new THREE.Mesh(boxG(1.2, 4.5, 0.8), M.rock(0x9aa098)); st.rotation.set(0.15 * (i % 3 - 1), a, 0.2 * (i % 2 - 0.5)); addMesh(scene, st, x, ground(x, z) + 1.4, z); addCircle(x, z, 0.9); }
}

function buildBlackroot(scene) {
  const cx = -330, cz = 275, y0 = ground(cx, cz);
  const rootM = triMat('bark', 0x5a5058, { scale: 0.6, bump: 2.4 });
  // black roots claw up out of the mud in a ring and lean in over the altar
  for (let i = 0; i < 13; i++) {
    const a = i / 13 * Math.PI * 2, r = 12.5, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = 7 + (i % 3) * 2;
    if (i === 3) continue;                                                // the way in, from the Mirefen road
    const root = new THREE.Mesh(cyl(0.12, 0.75, h, 7), rootM);
    root.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); addMesh(scene, root, x - Math.cos(a) * 1.6, ground(x, z) + h / 2 - 0.6, z - Math.sin(a) * 1.6); addCircle(x, z, 0.8);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.16, 2.4, 6), rootM); claw.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15); addMesh(scene, claw, x - Math.cos(a) * 4.4, ground(x, z) + h - 0.4, z - Math.sin(a) * 4.4);
  }
  addMesh(scene, new THREE.Mesh(cyl(6, 6.5, 0.4, 20), M.stone(0x8a8690)), cx, y0, cz);
  addMesh(scene, new THREE.Mesh(boxG(3, 1.1, 1.6), M.stone(0x7a7682)), cx, y0 + 0.7, cz + 4); addBox(cx, cz + 4, 1.5, 0.8, 1.3);
  for (const sx of [-1, 1]) {
    const x = cx + sx * 4.2, z = cz + 4;
    addMesh(scene, new THREE.Mesh(cyl(0.3, 0.45, 1.5, 8), M.iron(0x2a2a30)), x, y0 + 0.9, z);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.1, 6), mat(0xb060ff, { basic: true })); f.position.set(x, y0 + 2.1, z); scene.add(f); G.flames.push(f);
  }
  light(scene, cx, y0 + 3.5, cz + 3, 0xa050ff, 45, 30);
  // carved circle of glowing sigils
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const sig = new THREE.Mesh(boxG(0.9, 0.04, 0.12), mat(0xc080ff, { basic: true })); sig.rotation.y = -a; sig.position.set(cx + Math.cos(a) * 4.6, y0 + 0.23, cz + Math.sin(a) * 4.6); scene.add(sig); }
}

function buildStormcall(scene) {
  const cx = -310, cz = -290, y0 = ground(cx, cz);
  const glow = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 0.15 + i * 0.18, r = 7, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const slab = new THREE.Mesh(boxG(2.8, 5.4 - Math.abs(i - 2) * 0.7, 0.8), M.rock(0xaab0b8)); slab.rotation.y = -a - Math.PI / 2; addMesh(scene, slab, x, y0 + 2.4, z); addCircle(x, z, 1.4);
    for (let k = 0; k < 3; k++) {
      const rune = new THREE.Mesh(boxG(1.6 - k * 0.3, 0.1, 0.05), mat(0xffc04a, { basic: true })); rune.rotation.y = -a - Math.PI / 2;
      rune.position.set(x - Math.cos(a) * 0.43, y0 + 1.7 + k * 0.7, z - Math.sin(a) * 0.43); scene.add(rune); glow.push(rune);
    }
  }
  addMesh(scene, new THREE.Mesh(cyl(8.5, 9, 0.4, 24), M.stone(0xb8bcc4)), cx, y0 - 0.05, cz);
  const wallPos = new THREE.Vector3(cx + Math.cos(Math.PI * 0.51) * 5.5, y0, cz + Math.sin(Math.PI * 0.51) * 5.5);
  G.interactables.push({ kind: 'wordwall2', pos: wallPos, glow });
  light(scene, wallPos.x, y0 + 3, wallPos.z, 0xffb040, 22, 18);
  // lightning-split pillars around the terrace
  for (let i = 0; i < 6; i++) { const a = Math.PI * 0.9 + i * 0.36, x = cx + Math.cos(a) * 11, z = cz + Math.sin(a) * 11, h = 3 + (i % 3) * 2; addMesh(scene, new THREE.Mesh(cyl(0.5, 0.65, h, 8), M.rock(0xa8acb4)), x, ground(x, z) + h / 2 - 0.3, z); addCircle(x, z, 0.8); }
}

export function buildPlaces(scene) {
  buildBrindleford(scene);
  buildWreck(scene);
  buildMine(scene);
  buildDen(scene);
  buildGreywatch(scene);
  buildMire(scene);
  buildBlackroot(scene);
  buildStormcall(scene);
  bountyBoard(scene, -7, 9, 2.4, 'ashvale');
}
