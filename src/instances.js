// Instances: self-contained interiors you enter through a door, apart from the open world.
// This file is the framework: the building kit (rooms, corridors, gates, lights), entering and leaving,
// the dark interior lighting, run state (rooms, tiers, modifiers, timer), rewards, records and the HUD.
// The delves themselves are in delves.js and the wave arena in arena.js; both call defineInstance().
//
// Every instance is built once, far east of the valley (x around 3000), so the open world never shows
// through it. While inside, G.instance is the run object and G.groundFn returns the interior floor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from './state.js';
import { RUNES } from './data.js';
import { ground, addBox, addCircle, chestMesh, M } from './world.js';
import { spawnEnemy, damageEnemy } from './entities.js';
import { damagePlayer } from './player.js';
import { burst, flash, projectiles } from './fx.js';
import { sfx } from './audio.js';
import { banner, notify, openDialogue } from './ui.js';
import { addItem, addGold, addXP, node, bye } from './logic.js';
import { mat } from './models.js';
import { on, emit, registerEnv, registerHud, addStatProvider } from './ext.js';

export const WALL = 1.2;                      // wall thickness
export const TIERS = [
  { name: 'Normal', hp: 1, dmg: 1, lvl: 0, elites: 0, gold: 1, xp: 1 },
  { name: 'Heroic', hp: 1.6, dmg: 1.35, lvl: 4, elites: 1, gold: 2.2, xp: 1.8 },
  { name: 'Mythic', hp: 2.3, dmg: 1.7, lvl: 8, elites: 2, gold: 4, xp: 3 },
];
// Mythic runs roll one of these each time.
export const MODS = {
  volatile:  { name: 'Volatile', note: 'the slain burst a moment after they fall' },
  withering: { name: 'Withering', note: 'potions mend only half as much' },
  stalker:   { name: 'Stalked', note: 'a hungry wisp follows you through the walls' },
  bloodmoon: { name: 'Bloodmoon', note: 'every foe strikes a third harder' },
};

export const INSTANCES = {};                  // id -> definition
export function defineInstance(def) { INSTANCES[def.id] = def; return def; }
let run = null;                               // the run in progress (also G.instance)
export const currentRun = () => run;

// ---------------------------------------------------------------- records (saved)
const freshRec = () => ({ best: {}, clears: {}, arenaBest: 0, arenaRuns: 0 });
let rec = freshRec();
export const records = () => rec;
const bestOf = (id) => rec.best[id] || (rec.best[id] = [null, null, null]);
const clearsOf = (id) => rec.clears[id] || (rec.clears[id] = [0, 0, 0]);
export const tierUnlocked = (id, tier) => tier === 0 || clearsOf(id)[tier - 1] > 0;
export const fmtTime = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------- building kit
// Coordinates given to the kit are local to the instance: x/z from its origin, y from its floor level.
// Static pieces are merged into one mesh per material; moving pieces (gates, lids) are added with K.add.
export function makeKit(def) {
  const g = new THREE.Group(); g.visible = false; G.scene.add(g);
  const ox = def.origin.x, oz = def.origin.z, FY = def.floorY;
  const buckets = new Map(), regions = [], anchors = [];
  // waypoint graph for enemy path-finding (steer.js): room centres, both sides of each doorway, corridor ends.
  // Nodes are in world coordinates; nodes of different pieces that end up close together are joined in finish().
  const nav = { nodes: [], edges: [] };
  const navNode = (x, z, grp) => { nav.nodes.push({ x: ox + x, z: oz + z, grp }); nav.edges.push([]); return nav.nodes.length - 1; };
  const navLink = (a, b) => { if (a !== b && !nav.edges[a].includes(b)) { nav.edges[a].push(b); nav.edges[b].push(a); } };
  let navGrp = 0;
  const K = { g, ox, oz, FY, regions, anchors, gates: [], nav };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();

  K.wx = (x) => ox + x; K.wz = (z) => oz + z;
  // floor height (local) at a local point: rooms are flat, corridors may slope along their axis
  K.y = (x, z) => {
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      if (r.y0 === r.y1) return r.y0;
      const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
      return r.y0 + (r.y1 - r.y0) * t;
    }
    return def.outsideY || 0;
  };
  def.groundFn = (wx, wz) => { const x = wx - ox, z = wz - oz; return Math.abs(x) > 300 || Math.abs(z) > 190 ? null : FY + K.y(x, z); };
  K.region = (x0, x1, z0, z1, y0 = 0, y1 = y0, axis = 'z') => regions.push({ x0, x1, z0, z1, y0, y1, axis });
  K.pos = (x, z, up = 0) => new THREE.Vector3(ox + x, FY + K.y(x, z) + up, oz + z);

  // ---- static geometry
  K.put = (material, geo, x, y, z, ry = 0, rx = 0, rz = 0, sc = 1) => {
    const gg = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k in gg.attributes) if (k !== 'position' && k !== 'normal' && k !== 'uv') gg.deleteAttribute(k);
    eu.set(rx, ry, rz, 'YXZ'); q.setFromEuler(eu);
    if (typeof sc === 'number') s.set(sc, sc, sc); else s.set(sc[0], sc[1], sc[2]);
    gg.applyMatrix4(m4.compose(v.set(ox + x, FY + y, oz + z), q, s));
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(gg);
  };
  K.box = (material, w, h, d, x, y, z, ry, rx, rz) => K.put(material, new THREE.BoxGeometry(w, h, d), x, y, z, ry, rx, rz);
  K.cyl = (material, rt, rb, h, x, y, z, seg = 8, rx, rz) => K.put(material, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, 0, rx, rz);
  K.add = (obj, x, y, z) => { obj.position.set(ox + x, FY + y, oz + z); g.add(obj); return obj; };
  K.finish = () => {
    for (const [material, list] of buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; g.add(mesh);
      for (const x of list) x.dispose();
    }
    buckets.clear();
    // join the graph across pieces: a doorway's outer node to the corridor end (or the next room's doorway) beside it
    for (let i = 0; i < nav.nodes.length; i++) for (let j = i + 1; j < nav.nodes.length; j++) {
      const a = nav.nodes[i], b = nav.nodes[j];
      if (a.grp !== b.grp && Math.hypot(a.x - b.x, a.z - b.z) < 5.5) navLink(i, j);
    }
  };
  // ---- colliders (walls block sight and shots as well as feet)
  K.solidBox = (x, z, hw, hd, h = 30) => addBox(ox + x, oz + z, hw, hd, h);
  K.solidCircle = (x, z, r, h = 30) => addCircle(ox + x, oz + z, r, h);

  // ---- a rectangular room: floor, ceiling, and walls with door gaps.
  // o: { x, z, w, d, h, y, wall, floor, ceil, trim, doors: [{ side: 'n'|'s'|'e'|'w', at, w, h }] }   ('n' is the -z side)
  K.room = (o) => {
    const y = o.y || 0, hw = o.w / 2, hd = o.d / 2, H = o.h;
    K.region(o.x - hw, o.x + hw, o.z - hd, o.z + hd, y);
    K.box(o.floor, o.w, 0.6, o.d, o.x, y - 0.3, o.z);
    if (o.ceil) K.box(o.ceil, o.w + WALL * 2, 0.6, o.d + WALL * 2, o.x, y + H + 0.3, o.z);
    { const grp = ++navGrp, c = navNode(o.x, o.z, grp), ins = [];
      for (const d of o.doors || []) {
        const ns = d.side === 'n' || d.side === 's', sgn = d.side === 'n' || d.side === 'w' ? -1 : 1, edge = ns ? hd : hw;
        const at = (k) => ns ? [o.x + d.at, o.z + sgn * (edge + k)] : [o.x + sgn * (edge + k), o.z + d.at];
        const a = navNode(...at(-1.6), grp), b = navNode(...at(WALL + 1.3), grp);
        navLink(c, a); navLink(a, b); for (const i of ins) navLink(i, a); ins.push(a);
      } }
    for (const side of ['n', 's', 'e', 'w']) {
      const ns = side === 'n' || side === 's', half = ns ? hw + WALL : hd, sgn = side === 'n' || side === 'w' ? -1 : 1;
      const doors = (o.doors || []).filter(d => d.side === side).sort((a, b) => a.at - b.at);
      const piece = (a, b, y0, y1) => {
        if (b - a < 0.02) return;
        const mid = (a + b) / 2, len = b - a, off = sgn * ((ns ? hd : hw) + WALL / 2);
        const px = ns ? o.x + mid : o.x + off, pz = ns ? o.z + off : o.z + mid;
        K.box(o.wall, ns ? len : WALL, y1 - y0, ns ? WALL : len, px, (y0 + y1) / 2, pz);
        return [px, pz, ns ? len / 2 : WALL / 2, ns ? WALL / 2 : len / 2];
      };
      let a = -half;
      for (const d of doors) {
        const c = piece(a, d.at - d.w / 2, y - 1, y + H); if (c) K.solidBox(...c);
        piece(d.at - d.w / 2, d.at + d.w / 2, y + d.h, y + H);                      // lintel above the doorway
        if (o.trim) {                                                              // door frame, standing a little proud of the wall
          const off = sgn * ((ns ? hd : hw) + WALL / 2);
          for (const e of [-1, 1]) { const t = d.at + e * d.w / 2; K.box(o.trim, ns ? 0.5 : WALL + 0.4, d.h + 0.3, ns ? WALL + 0.4 : 0.5, ns ? o.x + t : o.x + off, y + d.h / 2 + 0.15, ns ? o.z + off : o.z + t); }
          K.box(o.trim, ns ? d.w + 1 : WALL + 0.5, 0.5, ns ? WALL + 0.5 : d.w + 1, ns ? o.x + d.at : o.x + off, y + d.h + 0.25, ns ? o.z + off : o.z + d.at);
        }
        a = d.at + d.w / 2;
      }
      const c = piece(a, half, y - 1, y + H); if (c) K.solidBox(...c);
    }
  };
  // ---- a straight corridor between two door gaps. It spans from one room's inner edge to the other's, so
  // its side walls are trimmed by a wall thickness at each end (the rooms' own walls stand there).
  // o: { x0, x1, z0, z1, axis: 'x'|'z', y0, y1, h, wall, floor, ceil, steps }   y0 is the floor at the low-coordinate end
  K.corridor = (o) => {
    const ax = o.axis === 'x', y0 = o.y0 || 0, y1 = o.y1 ?? y0;
    const len = ax ? o.x1 - o.x0 : o.z1 - o.z0, wid = ax ? o.z1 - o.z0 : o.x1 - o.x0, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
    K.region(o.x0, o.x1, o.z0, o.z1, y0, y1, o.axis);
    { const grp = ++navGrp, a = ax ? navNode(o.x0 + 1, cz, grp) : navNode(cx, o.z0 + 1, grp), m = navNode(cx, cz, grp), b = ax ? navNode(o.x1 - 1, cz, grp) : navNode(cx, o.z1 - 1, grp); navLink(a, m); navLink(m, b); }
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1), slope = Math.atan2(y1 - y0, len), run = Math.hypot(len, y1 - y0);
    const tilt = (material, yOff) => K.box(material, ax ? run : wid, 0.6, ax ? wid : run, cx, (y0 + y1) / 2 + yOff, cz, 0, ax ? 0 : -slope, ax ? slope : 0);
    if (o.steps && y0 !== y1) {
      const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.25)), sl = len / n;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, top = Math.max(y0 + (y1 - y0) * (i / n), y0 + (y1 - y0) * ((i + 1) / n));
        K.box(o.floor, ax ? sl : wid, 1.2, ax ? wid : sl, ax ? o.x0 + len * t : cx, top - 0.6, ax ? cz : o.z0 + len * t);
      }
    } else tilt(o.floor, -0.3);
    if (o.ceil) tilt(o.ceil, o.h + 0.3);
    for (const e of [-1, 1]) {
      const off = e * (wid / 2 + WALL / 2), L = len - WALL * 2;
      if (L <= 0.05) continue;
      const px = ax ? cx : cx + off, pz = ax ? cz + off : cz;
      K.box(o.wall, ax ? L : WALL, hi + o.h - lo + 1.6, ax ? WALL : L, px, (lo - 1 + hi + o.h + 0.6) / 2, pz);
      K.solidBox(px, pz, ax ? L / 2 : WALL / 2, ax ? WALL / 2 : L / 2);
    }
  };
  // ---- a round room. o: { x, z, r, h, y, wall, floor, ceil, doors: [{ ang, w, h }] }   ang: 0 = +x, PI/2 = +z
  K.round = (o) => {
    const y = o.y || 0, n = o.n || 32, R = o.r;
    K.region(o.x - R, o.x + R, o.z - R, o.z + R, y);
    { const grp = ++navGrp, c = navNode(o.x, o.z, grp), ins = [];
      for (const d of o.doors || []) {
        const a = navNode(o.x + Math.cos(d.ang) * (R - 1.6), o.z + Math.sin(d.ang) * (R - 1.6), grp), b = navNode(o.x + Math.cos(d.ang) * (R + WALL + 1.3), o.z + Math.sin(d.ang) * (R + WALL + 1.3), grp);
        navLink(c, a); navLink(a, b); for (const i of ins) navLink(i, a); ins.push(a);
      } }
    K.put(o.floor, new THREE.CylinderGeometry(R + 0.4, R + 0.4, 0.6, 48), o.x, y - 0.3, o.z);
    if (o.ceil) K.put(o.ceil, new THREE.CylinderGeometry(R + WALL, R + WALL, 0.6, 32), o.x, y + o.h + 0.3, o.z);
    const inDoor = (a, pad = 0) => (o.doors || []).find(d => Math.abs(Math.atan2(Math.sin(a - d.ang), Math.cos(a - d.ang))) < Math.asin(Math.min(1, (d.w / 2 + pad) / R)));
    const segW = 2 * (R + WALL) * Math.tan(Math.PI / n) + 0.05;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2, d = inDoor(a), cx = o.x + Math.cos(a) * (R + WALL / 2), cz = o.z + Math.sin(a) * (R + WALL / 2);
      if (d) K.box(o.wall, segW, o.h - d.h, WALL, cx, y + (d.h + o.h) / 2, cz, Math.PI / 2 - a);
      else K.box(o.wall, segW, o.h + 1, WALL, cx, y + o.h / 2 - 0.5, cz, Math.PI / 2 - a);
    }
    const m = Math.ceil(Math.PI * 2 * (R + 1) / 1.5);
    for (let i = 0; i < m; i++) { const a = i / m * Math.PI * 2; if (!inDoor(a, 0.9)) K.solidCircle(o.x + Math.cos(a) * (R + 1.05), o.z + Math.sin(a) * (R + 1.05), 1.1); }
  };

  // ---- lights. Anchors are places a light may burn; a small fixed pool of real lights follows the player
  // around them (see updateLights), so a big interior costs no more to shade than a small one.
  K.light = (x, y, z, color, power = 40, range = 22) => { anchors.push({ pos: new THREE.Vector3(ox + x, FY + y, oz + z), color: new THREE.Color(color), power, range }); };
  const ironM = M.iron(0x33333a);
  K.flame = (x, y, z, color, s = 1) => { K.put(mat(color, { basic: true }), new THREE.ConeGeometry(0.2 * s, 0.6 * s, 6), x, y + 0.3 * s, z); K.put(mat(0xffffff, { basic: true, glow: 2.2 }), new THREE.ConeGeometry(0.09 * s, 0.3 * s, 5), x, y + 0.2 * s, z); };
  // a standing brazier: iron bowl on three legs, with a fire and a light
  K.brazier = (x, z, color = 0xff8a3a, power = 46, range = 24) => {
    const y = K.y(x, z);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; K.cyl(ironM, 0.04, 0.05, 1.15, x + Math.cos(a) * 0.22, y + 0.55, z + Math.sin(a) * 0.22, 5, Math.sin(a) * 0.25, -Math.cos(a) * 0.25); }
    K.cyl(ironM, 0.48, 0.26, 0.34, x, y + 1.2, z, 10);
    K.flame(x, y + 1.3, z, color, 1.7);
    K.light(x, y + 2.3, z, color, power, range); K.solidCircle(x, z, 0.5, 1.6);
  };
  // a wall torch: (dx, dz) points out from the wall into the room
  K.torch = (x, z, dx, dz, color = 0xff9a4a, power = 34, range = 20, yy = 2.3) => {
    const y = K.y(x + dx, z + dz) + yy;
    K.box(ironM, 0.08, 0.08, 0.5, x + dx * 0.25, y - 0.15, z + dz * 0.25, Math.atan2(dx, dz));
    K.cyl(ironM, 0.11, 0.06, 0.3, x + dx * 0.45, y, z + dz * 0.45, 6);
    K.flame(x + dx * 0.45, y + 0.12, z + dz * 0.45, color, 0.9);
    K.light(x + dx * 0.9, y + 0.5, z + dz * 0.9, color, power, range);
  };
  // a round pillar with a base and capital
  K.pillar = (material, x, z, r, h, solid = true) => {
    const y = K.y(x, z);
    K.cyl(material, r, r * 1.08, h, x, y + h / 2, z, 10);
    K.cyl(material, r * 1.4, r * 1.5, 0.4, x, y + 0.2, z, 10); K.cyl(material, r * 1.5, r * 1.15, 0.5, x, y + h - 0.25, z, 10);
    return solid ? K.solidCircle(x, z, r * 1.25) : null;
  };
  // a hanging cloth banner on a wall: ry turns it to face into the room
  K.banner = (color, x, y, z, ry, w = 1.3, h = 3.2) => {
    K.put(M.cloth(color), new THREE.PlaneGeometry(w, h, 2, 4), x, y, z, ry);
    K.box(ironM, w + 0.3, 0.07, 0.07, x, y + h / 2, z, ry);
  };
  // an iron gate that sinks into the floor when opened. axis: the direction the gate spans.
  K.gate = (x, z, axis, w, h = 3.6) => {
    const y = K.y(x, z), geos = [];
    const n = Math.max(3, Math.round(w / 0.42));
    for (let i = 0; i < n; i++) { const b = new THREE.BoxGeometry(0.09, h, 0.09).toNonIndexed(); b.translate(-w / 2 + (i + 0.5) * w / n, h / 2, 0); geos.push(b); }
    for (const yy of [0.35, h * 0.55, h - 0.2]) { const b = new THREE.BoxGeometry(w, 0.12, 0.13).toNonIndexed(); b.translate(0, yy, 0); geos.push(b); }
    const mesh = new THREE.Mesh(mergeGeometries(geos), M.iron(0x3a3a40));
    if (axis === 'z') mesh.rotation.y = Math.PI / 2;
    K.add(mesh, x, y, z);
    const col = axis === 'x' ? K.solidBox(x, z, w / 2, 0.25) : K.solidBox(x, z, 0.25, w / 2);
    const gate = { mesh, col, y0: FY + y, h, open: false, k: 0 };
    K.gates.push(gate);
    return gate;
  };
  return K;
}
export function openGate(gate, quiet) { if (gate.open) return; gate.open = true; gate.col.dead = true; if (!quiet) { sfx.block(); sfx.heavy(); } }
export function closeGate(gate) { gate.open = false; gate.col.dead = false; gate.k = 0; gate.mesh.position.y = gate.y0; gate.mesh.visible = true; }

function ensureBuilt(def) {
  if (def.K) return;
  const K = def.K = makeKit(def), prev = G.groundFn;
  G.groundFn = def.groundFn;                       // colliders and props read ground() while they are made
  def.build(K);
  if (def.chest) { const c = def.chest; def.chestObj = chestMesh(K.g, K.wx(c.x), K.wz(c.z), c.rot || 0); def.chestPos = K.pos(c.x, c.z); K.light(c.x, K.y(c.x, c.z) + 2.2, c.z, 0xffd070, 0, 12); def.chestGlow = K.anchors[K.anchors.length - 1]; }
  K.finish();
  G.groundFn = prev;
}

// ---------------------------------------------------------------- interior lighting
const POOL = 8;
let pool = [], borrowed = null, envIn = false, lightT = 0;
const near = [];
// The valley's fires are kilometres away and light nothing in here, so while you are inside the instance
// borrows them: up to eight are moved onto the nearest anchors and the rest are put out. The number of
// lights in the scene never changes (no shader is rebuilt on the way in) and the open world pays nothing.
function swapLights(inside) {
  if (inside && !borrowed) {
    borrowed = G.lights.filter(L => L.l.isPointLight && L.l.parent === G.scene).map(L => ({ L, pos: L.l.position.clone(), color: L.l.color.clone(), distance: L.l.distance }));
    pool = borrowed.slice(0, POOL).map(b => ({ l: b.L.l, a: null, k: 0 }));
  }
  if (!inside && borrowed) {
    for (const b of borrowed) { b.L.l.position.copy(b.pos); b.L.l.color.copy(b.color); b.L.l.distance = b.distance; }
    borrowed = null; pool = [];
  }
  near.length = 0;
}
function updateLights(dt) {
  const anchors = run.def.K.anchors, cam = G.camera.position;
  lightT -= dt;
  if (lightT <= 0 || !near.length) {
    lightT = 0.2;
    for (const a of anchors) a.d = a.power > 0 ? a.pos.distanceToSquared(cam) : 1e12;
    near.length = 0;
    for (const a of anchors) near.push(a);
    near.sort((p, q) => p.d - q.d); near.length = Math.min(POOL, near.length);
    while (near.length && near[near.length - 1].d >= 1e12) near.pop();
  }
  const t = performance.now() * 0.001;
  for (let i = POOL; i < borrowed.length; i++) borrowed[i].L.l.intensity = 0;
  for (const p of pool) {
    const keep = p.a && near.includes(p.a);
    p.k = Math.max(0, Math.min(1, p.k + (keep ? 1 : -1) * Math.max(dt, 0.016) * 3));
    if (!keep && p.k <= 0) {
      p.a = near.find(a => !pool.some(o => o.a === a)) || null;
      if (p.a) { p.l.position.copy(p.a.pos); p.l.color.copy(p.a.color); p.l.distance = p.a.range * 1.3; }
    }
    p.l.intensity = p.a ? p.a.power * 1.7 * p.k * (0.88 + Math.sin(t * 9 + p.l.position.x * 1.7) * 0.08 + Math.sin(t * 23 + p.l.position.z) * 0.04) : 0;
  }
}
let hemiGround = null;
registerEnv((refs, day, dt) => {
  if (!run || !G.running) {
    if (envIn) { envIn = false; refs.sky.visible = refs.stars.visible = refs.clouds.visible = true; refs.sun.shadow.autoUpdate = true; if (hemiGround !== null) refs.hemi.groundColor.setHex(hemiGround); }
    return;
  }
  const E = run.def.env;
  if (!envIn) { envIn = true; hemiGround = refs.hemi.groundColor.getHex(); refs.sky.visible = refs.stars.visible = refs.clouds.visible = false; refs.sun.shadow.autoUpdate = false; }
  refs.sun.intensity = 0;                                   // no daylight, and no sun shadows, underground
  refs.hemi.intensity = E.hemiI; refs.hemi.color.setHex(E.hemi); refs.hemi.groundColor.setHex(E.hemiGround ?? E.hemi);
  refs.fog.color.setHex(E.fog); refs.fog.density = E.density;
  refs.scene.environmentIntensity = E.envI ?? 0.05;
  updateLights(dt);
});

// ---------------------------------------------------------------- telegraphs
// A marked patch of floor that fills over `dur` seconds and then goes off: the warning for every big
// attack in an instance. `inner` leaves a safe hole in the middle (a ring rather than a disc).
const teles = [];
export function telegraph(x, z, r, dur, color, fn, inner = 0) {
  const g = new THREE.Group(); g.position.set(x, ground(x, z) + 0.08, z); G.scene.add(g);
  const mk = (a, b, op) => { const geo = new THREE.RingGeometry(Math.max(a, 0.01), b, 44); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide })); g.add(m); return m; };
  const fill = mk(inner, r, 0.1), edge = mk(r - 0.16, r, 0.85), sweep = mk(0.93, 1, 0.7);
  if (inner > 0) mk(inner, inner + 0.16, 0.85);
  const t = { g, fill, edge, sweep, t: 0, dur, fn, x, z, r, inner };
  teles.push(t);
  return t;
}
export const inTelegraph = (t, px, pz) => { const d = Math.hypot(px - t.x, pz - t.z); return d <= t.r && d >= t.inner; };
function endTelegraph(t) { G.scene.remove(t.g); t.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
function tickTelegraphs(dt) {
  for (let i = teles.length - 1; i >= 0; i--) {
    const t = teles[i]; t.t += dt;
    const k = Math.min(1, t.t / t.dur);
    t.fill.material.opacity = 0.08 + 0.34 * k * k;
    t.sweep.scale.setScalar(Math.max(0.05, t.inner + (t.r - t.inner) * k));
    if (k >= 1) { teles.splice(i, 1); endTelegraph(t); if (t.fn) t.fn(t); }
  }
}
// hurt the player if they stand in a patch when it goes off
export function strikeZone(t, dmg, kind = 'frost', src = null) {
  const P = G.player;
  if (!run || P.dead || !inTelegraph(t, P.pos.x, P.pos.z)) return false;
  damagePlayer(dmg * run.T.dmg, src, kind);
  return true;
}

// ---------------------------------------------------------------- entering and leaving
const fadeEl = document.createElement('div');
fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:5;transition:opacity .9s';
const hudEl = document.createElement('div'); hudEl.id = 'delve-hud';
const css = document.createElement('style');
css.textContent = `#delve-hud{position:absolute;top:64px;left:50%;transform:translateX(-50%);text-align:center;text-shadow:0 1px 4px #000;pointer-events:none;display:none;min-width:260px;padding:6px 16px;background:linear-gradient(90deg,transparent,rgba(0,0,0,.45),transparent)}
#delve-hud .dn{letter-spacing:3px;text-transform:uppercase;font-size:13px;color:var(--gold)}#delve-hud .dt{font-size:26px;letter-spacing:2px}#delve-hud .dr{font-size:14px}#delve-hud .dm{font-size:12px;color:#d8a0ff}`;
function mountUI() { if (hudEl.parentNode) return; document.head.appendChild(css); document.body.appendChild(fadeEl); const hud = document.getElementById('hud'); if (hud) hud.appendChild(hudEl); }
function fade() { mountUI(); fadeEl.style.transition = 'none'; fadeEl.style.opacity = 1; void fadeEl.offsetWidth; fadeEl.style.transition = 'opacity .9s'; setTimeout(() => { fadeEl.style.opacity = 0; }, 120); }

const worldY = (x, z) => { const f = G.groundFn; G.groundFn = null; const y = ground(x, z); G.groundFn = f; return y; };
function putPlayer(x, y, z, yaw) { const P = G.player; P.pos.set(x, y, z); P.vel.set(0, 0, 0); P.vy = 0; P.onGround = true; P.yaw = yaw; P.pitch = 0; P.dodgeT = 0; }

export function enterInstance(id, tier = 0) {
  const def = INSTANCES[id], P = G.player;
  if (!def || run || P.dead) return false;
  if (!tierUnlocked(id, tier)) { notify(`Clear ${def.name} on ${TIERS[tier - 1].name} first`, 'warn'); return false; }
  if (G.enemies.some(e => !e.dead && e.state === 'chase' && e.pos.distanceTo(P.pos) < 12)) { notify('You cannot go in with enemies on your heels', 'warn'); return false; }
  fade();
  ensureBuilt(def);
  const K = def.K;
  run = { def, id, tier, T: TIERS[tier], t: 0, room: -1, cur: [], done: false, looted: false, exitT: 0, deadT: 0, mod: null, boons: {}, chillT: 0, its: [], boss: null, hud: '', data: {} };
  G.instance = run; G.groundFn = def.groundFn; K.g.visible = true;
  swapLights(true);
  for (const e of G.enemies) if (!e.dead && e.state === 'chase') e.state = 'return';   // nothing follows you in
  for (const gate of K.gates) closeGate(gate);
  if (def.chestObj) { def.chestObj.lid.rotation.x = 0; def.chestGlow.power = 0; }
  const s = def.start;
  putPlayer(K.wx(s.x), def.floorY + K.y(s.x, s.z), K.wz(s.z), s.yaw || 0);
  G.target = null;
  if (def.exit) addIt(K.pos(def.exit.x, def.exit.z, 1), 3, `Leave ${def.name}`, () => leaveInstance('exit'));
  if (tier === 2 && def.kind === 'delve') { const ids = Object.keys(MODS); run.mod = ids[Math.floor(Math.random() * ids.length)]; }
  emit('instanceEnter', id, tier);
  if (def.begin) def.begin(run);
  if (def.kind === 'delve') {
    banner(def.name, run.mod ? `${run.T.name} · ${MODS[run.mod].name}: ${MODS[run.mod].note}` : run.T.name);
    startRoom(0);
  }
  sfx.discover();
  return true;
}
// an interactable that lives only for this run
export function addIt(pos, range, label, act) { const it = { kind: 'custom', pos, range, label, act, inst: true }; G.interactables.push(it); run.its.push(it); return it; }

// Tear the run down. `stay` leaves the player where the caller has already put them (load, fast travel).
function cleanup(reason, stay) {
  if (!run) return;
  const def = run.def, id = def.id;
  const said = def.end ? def.end(run, reason) : false;
  for (let i = G.enemies.length - 1; i >= 0; i--) { const e = G.enemies[i]; if (e.inst) { G.scene.remove(e.mesh); G.enemies.splice(i, 1); } }
  for (const p of projectiles) p.life = 0;
  for (const t of teles) endTelegraph(t); teles.length = 0;
  for (const it of run.its) { it.gone = true; const i = G.interactables.indexOf(it); if (i >= 0) G.interactables.splice(i, 1); }
  if (stalker) stalker.visible = false;
  def.K.g.visible = false;
  swapLights(false);
  run = null; G.instance = null; G.groundFn = null; G.target = null;
  if (!stay) { const o = def.out; putPlayer(o.x, ground(o.x, o.z), o.z, o.yaw || 0); fade(); }
  emit('instanceLeave', id, reason);
  return said;
}
export function leaveInstance(reason = 'exit') {
  if (!run) return;
  const def = run.def, done = run.done;
  cleanup(reason, false);
  if (reason === 'exit' && !done && def.kind === 'delve') notify(`You leave ${def.name}. It will be as it was when you return.`);
}

// ---------------------------------------------------------------- rooms
// Spawn an enemy of this run at a local point. o.elite / o.boss / o.state as for spawnEnemy; o.loose keeps
// it out of the room-clear count.
export function spawnIn(type, x, z, o = {}) {
  const T = run.T, K = run.def.K;
  const e = spawnEnemy(type, K.wx(x), K.wz(z), { temp: true, inst: true, elite: o.elite, state: o.state, tag: o.tag,
    hpMul: T.hp * (o.hpMul || 1), dmgMul: T.dmg * (o.dmgMul || 1) * (run.mod === 'bloodmoon' ? 1.3 : 1), lvlAdd: T.lvl + (o.lvlAdd || 0) });
  if (o.yaw !== undefined) e.yaw = o.yaw;
  if (!o.loose) run.cur.push(e);
  return e;
}
function startRoom(i) {
  const def = run.def, room = def.rooms[i];
  run.room = i; run.cur = [];
  const list = room.spawns ? room.spawns(run.tier, run) : [];
  // higher tiers promote some of each pack to elites
  const plain = list.map((s, k) => k).filter(k => !(list[k][3] && (list[k][3].boss || list[k][3].elite || list[k][3].plain)));
  for (let n = 0; n < run.T.elites && plain.length; n++) { const k = plain.splice(Math.floor(Math.random() * plain.length), 1)[0]; list[k][3] = { ...(list[k][3] || {}), elite: true }; }
  for (const [type, x, z, o] of list) { const e = spawnIn(type, x, z, o || {}); if (o && o.boss) run.boss = e; }
  if (room.onEnter) room.onEnter(run);
}
function tickRooms(dt) {
  const def = run.def, room = def.rooms[run.room];
  if (run.done || !room) return;
  // a boss's death ends its fight: whatever it called up falls with it
  if (run.boss && run.boss.dead) for (const e of run.cur) if (!e.dead) damageEnemy(e, 1e9, { color: 0xffffff });
  if (run.cur.some(e => !e.dead) || (room.need && !room.need(run))) return;
  if (room.onClear) room.onClear(run);
  if (room.gate) openGate(room.gate);
  if (run.room + 1 < def.rooms.length) { notify(`${room.name} is clear`, 'gold'); startRoom(run.room + 1); }
  else complete();
}
function complete() {
  const def = run.def, id = def.id, tier = run.tier, time = run.t, best = bestOf(id);
  run.done = true;
  const isBest = best[tier] === null || time < best[tier];
  if (isBest) best[tier] = Math.round(time * 10) / 10;
  clearsOf(id)[tier]++;
  emit('instanceClear', { id, tier, time });
  banner(`${def.name} Cleared`, `${run.T.name} · ${fmtTime(time)}${isBest ? ' · best time' : ''}`);
  sfx.quest(); sfx.level();
  if (tier < 2 && clearsOf(id)[tier] === 1) notify(`${TIERS[tier + 1].name} ${def.name} is now open to you`, 'gold');
  def.chestGlow.power = 30;
  addIt(def.chestPos, 3, 'Open the reward chest', () => openReward());
}
function openReward() {
  if (run.looted) return;
  const def = run.def, tier = run.tier, T = run.T, pick = (a) => a[Math.floor(Math.random() * a.length)];
  run.looted = true; run.its.forEach(it => { if (it.label === 'Open the reward chest') it.gone = true; });
  def.chestObj.lid.rotation.x = -1.6; sfx.pickup();
  burst(def.chestPos.clone().setY(def.chestPos.y + 0.8), 0xffd070, 40, 5, 1.1, 0.12, -2);
  addGold(Math.round(def.gold * T.gold)); addXP(Math.round(def.xp * T.xp));
  addItem('greaterHealth', 1 + tier);
  addItem(pick(RUNES), 1);                                              // every clear carries a rune
  if (tier === 0) addItem(Math.random() < 0.5 ? 'gem' : 'relic', 1);
  if (tier >= 1) { addItem('starmetal', tier); addItem(pick(['elixirMight', 'elixirStone']), tier); }
  if (tier === 2) { addItem(pick(RUNES), 1); addItem('gem', 2); }
  for (const id in def.bonus || {}) addItem(id, def.bonus[id] * (1 + tier));
  emit('instanceLoot', { id: def.id, tier, chestPos: def.chestPos.clone() });
  run.exitT = 10; notify('The way back opens. You will be drawn out shortly.', 'gold');
}

// ---------------------------------------------------------------- Mythic modifiers
let stalker = null;
function tickMods(dt) {
  const P = G.player;
  if (run.mod === 'stalker' && !run.done) {
    if (!stalker) { stalker = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), mat(0xb060ff, { basic: true })); G.scene.add(stalker); }
    const S = run.data.stalk || (run.data.stalk = { pos: P.pos.clone().add(new THREE.Vector3(0, 1.2, 14)), rest: 4 });
    stalker.visible = true;
    S.rest -= dt;
    const dx = P.pos.x - S.pos.x, dz = P.pos.z - S.pos.z, d = Math.hypot(dx, dz) || 1;
    if (S.rest <= 0) { const sp = d > 16 ? 5.5 : 2.7; S.pos.x += dx / d * sp * dt; S.pos.z += dz / d * sp * dt; }
    S.pos.y = P.pos.y + 1.2 + Math.sin(run.t * 2.3) * 0.25;
    stalker.position.copy(S.pos); stalker.scale.setScalar(S.rest > 0 ? 0.6 : 1 + Math.sin(run.t * 7) * 0.12);
    if (Math.random() < 0.3) burst(S.pos, 0xb060ff, 1, 0.8, 0.5, 0.1, -1);
    if (d < 1.4 && S.rest <= 0 && !P.dead) { damagePlayer(20 * run.T.dmg, null, 'frost'); flash(S.pos, 0xb060ff, 6, 0.4); sfx.zap(); S.rest = 5; S.pos.x -= dx / d * 9; S.pos.z -= dz / d * 9; }
  }
  if (run.mod === 'withering') {
    // a potion's healing is halved: the `potion` handler below compares against the health seen last frame
    run.data.hp = P.hp;
  }
}
on('potion', () => { if (run && run.mod === 'withering' && run.data.hp !== undefined && G.player.hp > run.data.hp) G.player.hp = run.data.hp + (G.player.hp - run.data.hp) * 0.5; });
on('kill', (e) => {
  if (!run || !e.inst || run.mod !== 'volatile' || run.done) return;
  telegraph(e.pos.x, e.pos.z, 3.4, 1.4, 0xff5a2a, (t) => { burst(new THREE.Vector3(t.x, ground(t.x, t.z) + 0.6, t.z), 0xff7a2a, 26, 8, 0.6, 0.2, 3); sfx.boom(); strikeZone(t, 18, 'fire'); });
});

// ---------------------------------------------------------------- per-frame
on('tick', (dt) => {
  if (!run) return;
  const P = G.player, def = run.def;
  // a death inside: a breath on the floor, then you wake at the entrance and the place resets
  if (P.dead) {
    run.deadT += dt;
    if (run.deadT > 2.4) {
      P.dead = false; P.hp = Math.max(1, Math.round(P.maxHp * 0.5)); P.burnT = 0;
      const name = def.name;
      if (!cleanup('death', false)) banner('You Fell', `You wake outside ${name}`);
    }
    return;
  }
  if (!run.done || def.kind !== 'delve') run.t += dt;
  run.chillT = Math.max(0, run.chillT - dt);
  for (const gate of def.K.gates) if (gate.open && gate.k < 1) { gate.k = Math.min(1, gate.k + dt / 1.1); gate.mesh.position.y = gate.y0 - gate.k * (gate.h + 0.2); if (gate.k >= 1) gate.mesh.visible = false; }
  tickTelegraphs(dt);
  if (def.kind === 'delve') { tickRooms(dt); if (run) tickMods(dt); }
  if (run && def.tick) def.tick(run, dt);
  if (run && run.exitT > 0) { run.exitT -= dt; if (run.exitT <= 0) leaveInstance('done'); }
});
// quitting to the title from inside leaves the instance behind
on('frame', () => { if (run && !G.running) cleanup('reset', true); });

// boons and chills for this run only
addStatProvider(() => {
  if (!run) return null;
  const b = run.boons; b.speedMul = (b.haste || 1) * (run.chillT > 0 ? 0.6 : 1);
  return b;
});

// ---------------------------------------------------------------- HUD
registerHud(() => {
  mountUI();
  let html = '';
  if (run) {
    const def = run.def;
    if (def.hud) html = def.hud(run);
    else {
      const room = def.rooms[run.room], left = run.cur.filter(e => !e.dead).length;
      const line = run.exitT > 0 ? `The way back opens in ${Math.ceil(run.exitT)}` : run.done ? 'The chest is yours' : `${room.name} · ${run.boss && !run.boss.dead ? run.boss.name : left ? `${left} ${left === 1 ? 'foe' : 'foes'} left` : (room.hint || 'find the way on')}`;
      html = `<div class="dn">${def.name} · ${run.T.name}</div><div class="dt">${fmtTime(run.t)}</div><div class="dr">${line}</div>${run.mod ? `<div class="dm">${MODS[run.mod].name}: ${MODS[run.mod].note}</div>` : ''}`;
    }
  }
  if (html !== hudEl._h) { hudEl._h = html; hudEl.innerHTML = html; hudEl.style.display = html ? 'block' : 'none'; }
});

// ---------------------------------------------------------------- the doors in the world
// Each instance has a doorway in the valley. World resets strip custom interactables, so they are
// put back after every new game and load.
function entryNode(def) {
  if (def.entry) return def.entry(def);
  const best = bestOf(def.id), clears = clearsOf(def.id);
  const opts = TIERS.map((T, tier) => {
    const open = tierUnlocked(def.id, tier);
    const tail = !open ? `sealed: clear ${TIERS[tier - 1].name} first` : clears[tier] ? `best ${fmtTime(best[tier])} · cleared ${clears[tier]} ${clears[tier] === 1 ? 'time' : 'times'}` : 'not yet cleared';
    return { label: `${T.name} (${tail})`, fn: () => { if (!open) { notify(`Clear ${def.name} on ${TIERS[tier - 1].name} first`, 'warn'); return undefined; } return enterInstance(def.id, tier) ? null : undefined; } };
  });
  return node(def.name, def.blurb, [...opts, bye('Turn back.')]);
}
function placeDoors() {
  for (let i = G.interactables.length - 1; i >= 0; i--) if (G.interactables[i].delve) G.interactables.splice(i, 1);
  for (const id in INSTANCES) {
    const def = INSTANCES[id], d = def.door;
    G.interactables.push({ kind: 'custom', delve: id, pos: new THREE.Vector3(d.x, worldY(d.x, d.z) + 1, d.z), range: d.range || 3.6, label: `Enter ${def.name}`, act: () => openDialogue(entryNode(def)) });
  }
}

// ---------------------------------------------------------------- save / load
const normRec = (r) => { const o = freshRec(); if (r && typeof r === 'object') { Object.assign(o.best, r.best); Object.assign(o.clears, r.clears); o.arenaBest = r.arenaBest || 0; o.arenaRuns = r.arenaRuns || 0; } return o; };
on('save', (data) => {
  data.delves = rec;
  // a save made inside puts you back at the door: the run itself is not kept
  if (run) { const o = run.def.out; data.player.pos = [o.x, worldY(o.x, o.z), o.z]; }
});
on('load', (data) => { cleanup('reset', true); rec = normRec(data.delves); placeDoors(); });
on('newGame', () => { cleanup('reset', true); rec = freshRec(); placeDoors(); });
// fast travel from the map while inside simply walks you out
on('travel', () => { cleanup('reset', true); });
