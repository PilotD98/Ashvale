import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from './state.js';
import { fbm, noise2, smoothstep, lerp, clamp, rng, distToSeg } from './util.js';
import { LOCATIONS, ROADS, CHESTS, HERBS, STONES, NODES, WORLD_HALF, WORLD_RIM } from './data.js';
import { buildPlaces } from './places.js';
import { envMods, places as extPlaces } from './ext.js';
import { mat, box } from './models.js';
import { TEX, triMat, uvMat, waterNormal, cloudTexture, detailTexture, GFX, fogUniforms } from './textures.js';

export const HALF = WORLD_HALF, SEG = WORLD_HALF, STEP = (HALF * 2) / SEG, N = SEG + 1;
export const WATER = 0;
const H = new Float32Array(N * N);

// ------------------------------------------------------------------ height field
const gauss = (x, z, cx, cz, s) => { const dx = x - cx, dz = z - cz; return Math.exp(-(dx * dx + dz * dz) / (2 * s * s)); };
function baseHeight(x, z) {
  let h = fbm(x * 0.0075 + 10, z * 0.0075 + 10, 5) * 34 - 9;
  h += (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 3;
  h += 92 * gauss(x, z, 170, -170, 50);      // Frostspire
  h += 30 * gauss(x, z, 215, -95, 30);
  h += 34 * gauss(x, z, -60, -195, 28);      // Windward hill
  h += 22 * gauss(x, z, -215, -185, 40);
  h += 24 * gauss(x, z, 235, 205, 45);
  h -= 19 * gauss(x, z, -110, 70, 30);       // lake basin
  // ---- the wider valley
  h += 66 * gauss(x, z, 318, -318, 58);      // the northeast massif above Frostmaw's Den
  h += 26 * gauss(x, z, 352, -92, 30);       // Stormcrag
  h += 40 * gauss(x, z, -312, -296, 34);     // Stormcall hill
  h += 15 * gauss(x, z, 30, 322, 42);        // Greywatch rise
  h += 20 * gauss(x, z, -60, 330, 46);
  h += 18 * gauss(x, z, 150, -300, 50);
  { // Mirefen: squash the land down to the waterline so it becomes shallow pools and mud flats
    const md = Math.hypot(x + 290, z - 195);
    if (md < 95) h = lerp(h, 0.25 + (h - 2) * 0.1 + (fbm(x * 0.06, z * 0.06, 2) - 0.5) * 1.5, smoothstep(95, 45, md));
  }
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > WORLD_RIM) h += (e - WORLD_RIM) * (1.0 + fbm(x * 0.02, z * 0.02, 3) * 1.2);
  return h;
}
const FLATS = [
  { x: 0, z: 0, r: 52, min: 3 }, { x: 130, z: 120, r: 30, min: 2 }, { x: -150, z: -120, r: 32, min: 2 },
  { x: -40, z: 150, r: 16, min: 2 }, { x: 200, z: 40, r: 15, min: 2 }, { x: 70, z: -55, r: 15, min: 2 },
  { x: 170, z: -170, r: 28, off: -4 }, { x: -60, z: -195, r: 15, off: -1 },
  { x: 305, z: 70, r: 36, min: 3 }, { x: 320, z: -70, r: 24, min: 3 }, { x: 295, z: -290, r: 22, off: -2 },
  { x: 30, z: 315, r: 34, min: 4 }, { x: -290, z: 190, r: 12, min: 1.3 }, { x: -330, z: 275, r: 22, min: 2.4 },
  { x: -310, z: -290, r: 16, off: -1 }, { x: 250, z: 58, r: 12, min: 2 },
];
for (const f of FLATS) f.t = Math.max(baseHeight(f.x, f.z) + (f.off ?? 0), f.min ?? -99);

function heightFn(x, z) {
  let h = baseHeight(x, z);
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r) h = lerp(h, f.t, smoothstep(f.r, f.r * 0.55, d));
  }
  // roads become raised causeways where they cross low ground or water
  if (h < 1.5) { const rd = roadDist(x, z); if (rd < 7) h = lerp(h, 1.4, smoothstep(7, 3.5, rd)); }
  return h;
}

export function ground(x, z) {
  if (G.groundFn) { const y = G.groundFn(x, z); if (y !== null && y !== undefined) return y; }
  return terrainY(x, z);
}
function terrainY(x, z) {
  const gx = clamp((x + HALF) / STEP, 0, SEG - 0.0001), gz = clamp((z + HALF) / STEP, 0, SEG - 0.0001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const h00 = H[j * N + i], h10 = H[j * N + i + 1], h01 = H[(j + 1) * N + i], h11 = H[(j + 1) * N + i + 1];
  if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
  return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

export function roadDist(x, z) {
  let d = 1e9;
  for (const r of ROADS) for (let k = 0; k < r.length - 1; k++) d = Math.min(d, distToSeg(x, z, r[k][0], r[k][1], r[k + 1][0], r[k + 1][1]));
  return d;
}

// ------------------------------------------------------------------ colliders
const CELL = 16, cells = new Map();
const ckey = (cx, cz) => cx * 10007 + cz;
function insert(c, minx, maxx, minz, maxz) {
  for (let cx = Math.floor((minx - 2) / CELL); cx <= Math.floor((maxx + 2) / CELL); cx++)
    for (let cz = Math.floor((minz - 2) / CELL); cz <= Math.floor((maxz + 2) / CELL); cz++) {
      const k = ckey(cx, cz); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c);
    }
}
// colliders also carry a top height so projectiles and line-of-sight checks can be blocked by them
export function addCircle(x, z, r, h = 9) { const c = { t: 0, x, z, r, top: ground(x, z) + h }; insert(c, x - r, x + r, z - r, z + r); return c; }
export function addBox(x, z, hw, hd, h = 7) { const c = { t: 1, x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top: ground(x, z) + h }; insert(c, c.x0, c.x1, c.z0, c.z1); return c; }

// move a circle collider (walking villagers): it is re-filed in the grid only when it changes cell
export function moveCircle(c, x, z) {
  const same = Math.floor((c.x - c.r - 2) / CELL) === Math.floor((x - c.r - 2) / CELL) && Math.floor((c.x + c.r + 2) / CELL) === Math.floor((x + c.r + 2) / CELL) &&
    Math.floor((c.z - c.r - 2) / CELL) === Math.floor((z - c.r - 2) / CELL) && Math.floor((c.z + c.r + 2) / CELL) === Math.floor((z + c.r + 2) / CELL);
  if (!same) { for (const list of cells.values()) { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); } }
  c.top += ground(x, z) - ground(c.x, c.z); c.x = x; c.z = z;
  if (!same) insert(c, x - c.r, x + c.r, z - c.r, z + c.r);
}
// is a point inside solid scenery (building, tree trunk, rock, wall)?
export function pointBlocked(x, y, z) {
  const list = cells.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return false;
  for (const c of list) {
    if (c.dead || y > c.top) continue;
    if (c.t === 0 ? (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r : x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true;
  }
  return false;
}
// would a body of radius r standing at (x, z) touch any collider? (height is ignored: this is for feet)
export function circleBlocked(x, z, r) {
  const list = cells.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.dead) continue;
    if (c.t === 0) { const dx = x - c.x, dz = z - c.z, m = c.r + r; if (dx * dx + dz * dz < m * m) return true; }
    else {
      const dx = x - (x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x), dz = z - (z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z);
      if (dx * dx + dz * dz < r * r) return true;
    }
  }
  return false;
}
// clear line of sight between two points (terrain and scenery both block)
export function lineOfSight(a, b, step = 0.7) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
  const n = Math.floor(d / step);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
    if (y < ground(x, z) + 0.1 || pointBlocked(x, y, z)) return false;
  }
  return true;
}

export function resolveCollision(pos, r) {
  const list = cells.get(ckey(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL)));
  let hit = false;
  if (list) for (const c of list) {
    if (c.dead) continue;
    if (c.t === 0) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-5) { pos.x = c.x + dx / d * m; pos.z = c.z + dz / d * m; hit = true; }
    } else {
      const cx = clamp(pos.x, c.x0, c.x1), cz = clamp(pos.z, c.z0, c.z1);
      const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
      if (d < r) {
        hit = true;
        if (d > 1e-5) { pos.x = cx + dx / d * r; pos.z = cz + dz / d * r; }
        else { // inside the box: push out along the shallowest axis
          const pens = [pos.x - c.x0, c.x1 - pos.x, pos.z - c.z0, c.z1 - pos.z];
          const m = Math.min(...pens), i = pens.indexOf(m);
          if (i === 0) pos.x = c.x0 - r; else if (i === 1) pos.x = c.x1 + r; else if (i === 2) pos.z = c.z0 - r; else pos.z = c.z1 + r;
        }
      }
    }
  }
  const lim = HALF - 6;   // the valley's edge; instanced interiors are built far outside it
  if (!G.instance) { pos.x = clamp(pos.x, -lim, lim); pos.z = clamp(pos.z, -lim, lim); }
  return hit;
}

// ------------------------------------------------------------------ terrain surface weights
// [grass, dirt, rock, sand, snow] for a point — shared by the terrain shader, grass placement and the map.
const GW = new Float32Array(N * N); // grass weight per terrain vertex (for grass placement)
export function surfaceWeights(x, z, h, ny, out) {
  const n = noise2(x * 0.12, z * 0.12), f = fbm(x * 0.01, z * 0.01, 3);
  let sand = smoothstep(1.5, 0.7, h);
  let dirt = 0;
  const rd = roadDist(x, z);
  dirt = Math.max(dirt, smoothstep(3.4 + n, 1.8 + n, rd));
  dirt = Math.max(dirt, smoothstep(10 + n * 3, 6, Math.hypot(x, z)) * 0.9);
  dirt = Math.max(dirt, smoothstep(22, 14, Math.hypot(x - 130, z - 120)) * 0.85);
  dirt = Math.max(dirt, smoothstep(22 + n * 3, 12, Math.hypot(x - 305, z - 70)) * 0.9);        // Brindleford
  dirt = Math.max(dirt, smoothstep(24, 14, Math.hypot(x - 320, z + 70)) * 0.8);                // Stormcrag Mine
  dirt = Math.max(dirt, smoothstep(30, 18, Math.hypot(x - 30, z - 315)) * 0.7);                // Greywatch
  dirt = Math.max(dirt, smoothstep(92, 50, Math.hypot(x + 290, z - 195)) * (0.55 + n * 0.4));  // Mirefen mud
  dirt = Math.max(dirt, smoothstep(22, 12, Math.hypot(x + 330, z - 275)) * 0.95);              // Blackroot
  dirt = Math.max(dirt, smoothstep(0.62, 0.72, f) * 0.6);
  if (h < -0.8) { dirt = 1; sand = 0; }
  let rock = smoothstep(0.86, 0.7, ny);
  rock = Math.max(rock, smoothstep(24, 18, Math.hypot(x + 150, z + 120)) * 0.55 * (n > 0.4 ? 1 : 0.6));
  rock = Math.max(rock, smoothstep(30, 16, Math.hypot(x - 345, z + 85)) * 0.7);                // Stormcrag face
  rock = Math.max(rock, smoothstep(16, 9, Math.hypot(x + 310, z + 290)) * 0.6);                // Stormcall
  rock = Math.max(rock, smoothstep(45, 70, h) * 0.5 * n);
  const sl = 50 + n * 12;
  const snow = smoothstep(sl, sl + 6, h) * (ny < 0.72 ? 0.35 : 1);
  const grass = Math.max(0, 1 - sand - dirt);
  out[0] = grass * (1 - rock) * (1 - snow); out[1] = dirt * (1 - rock) * (1 - snow); out[2] = rock * (1 - snow * 0.7);
  out[3] = sand * (1 - rock) * (1 - snow); out[4] = snow;
  const s = out[0] + out[1] + out[2] + out[3] + out[4] || 1;
  for (let i = 0; i < 5; i++) out[i] /= s;
  return out;
}

// World-space control map shared by the terrain and water shaders (1024 px over the 880 m valley):
//   R = distance to the nearest road (0..8 m)   G = forest cover   B = ground height around the waterline (-6..+6 m)
//   A = a slow noise unique to each place, for colour variation that never repeats
const CTL = 1024;
let ctlTex = null, ctlData = null;
function buildControl() {
  const d = new Uint8Array(CTL * CTL * 4), sc = (HALF * 2) / CTL;
  for (let j = 0; j < CTL; j += 2) for (let i = 0; i < CTL; i += 2) {
    const x = -HALF + (i + 1) * sc, z = -HALF + (j + 1) * sc;
    const forest = smoothstep(0.43, 0.56, fbm(x * 0.012 + 3, z * 0.012 + 7, 3)) * 255, mac = fbm(x * 0.006 + 40, z * 0.006 - 17, 3) * 255;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const k = ((j + b) * CTL + i + a) * 4; d[k] = 255; d[k + 1] = forest; d[k + 3] = mac; }
  }
  for (let j = 0; j < CTL; j++) for (let i = 0; i < CTL; i++)
    d[(j * CTL + i) * 4 + 2] = clamp((terrainY(-HALF + (i + 0.5) * sc, -HALF + (j + 0.5) * sc) + 6) / 12, 0, 1) * 255;
  // road distance: only the texels near each segment are touched
  for (const r of ROADS) for (let s = 0; s < r.length - 1; s++) {
    const [ax, az] = r[s], [bx, bz] = r[s + 1];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - 9 + HALF) / sc)), i1 = Math.min(CTL - 1, Math.ceil((Math.max(ax, bx) + 9 + HALF) / sc));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - 9 + HALF) / sc)), j1 = Math.min(CTL - 1, Math.ceil((Math.max(az, bz) + 9 + HALF) / sc));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const v = distToSeg(-HALF + (i + 0.5) * sc, -HALF + (j + 0.5) * sc, ax, az, bx, bz) * (255 / 8), k = (j * CTL + i) * 4;
      if (v < d[k]) d[k] = v;
    }
  }
  ctlData = d;
  const t = new THREE.DataTexture(d, CTL, CTL, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

function buildTerrain(scene) {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = heightFn(-HALF + i * STEP, -HALF + j * STEP);
  // cavity: how far each vertex sits above or below the ground around it (box blur, 10 m), so gullies shade darker than ridges
  const blur = new Float32Array(N * N), tmp = new Float32Array(N * N), BR = 5;
  for (let j = 0; j < N; j++) { let s = 0; for (let i = -BR; i <= BR; i++) s += H[j * N + clamp(i, 0, SEG)];
    for (let i = 0; i < N; i++) { tmp[j * N + i] = s; s += H[j * N + Math.min(i + BR + 1, SEG)] - H[j * N + Math.max(i - BR, 0)]; } }
  for (let i = 0; i < N; i++) { let s = 0; for (let j = -BR; j <= BR; j++) s += tmp[clamp(j, 0, SEG) * N + i];
    for (let j = 0; j < N; j++) { blur[j * N + i] = s / ((BR * 2 + 1) ** 2); s += tmp[Math.min(j + BR + 1, SEG) * N + i] - tmp[Math.max(j - BR, 0) * N + i]; } }
  const pos = new Float32Array(N * N * 3), splatA = new Float32Array(N * N * 4), splatB = new Float32Array(N * N * 2);
  const w = [0, 0, 0, 0, 0];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = -HALF + i * STEP, z = -HALF + j * STEP, h = H[k];
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    const hx = H[j * N + Math.min(i + 1, SEG)] - H[j * N + Math.max(i - 1, 0)], hz = H[Math.min(j + 1, SEG) * N + i] - H[Math.max(j - 1, 0) * N + i];
    const ny = 1 / Math.sqrt(1 + (hx / (2 * STEP)) ** 2 + (hz / (2 * STEP)) ** 2);
    surfaceWeights(x, z, h, ny, w);
    splatA[k * 4] = w[0]; splatA[k * 4 + 1] = w[1]; splatA[k * 4 + 2] = w[2]; splatA[k * 4 + 3] = w[3]; splatB[k * 2] = w[4];
    splatB[k * 2 + 1] = clamp(0.5 + (h - blur[k]) * 0.14, 0, 1);
    GW[k] = h > 0.6 ? w[0] : 0;
  }
  const idx = new Uint32Array(SEG * SEG * 6); let p = 0;
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
    const a = j * N + i, b = (j + 1) * N + i, c = j * N + i + 1, d = (j + 1) * N + i + 1;
    idx[p++] = a; idx[p++] = b; idx[p++] = c; idx[p++] = c; idx[p++] = b; idx[p++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('splatA', new THREE.BufferAttribute(splatA, 4));
  geo.setAttribute('splatB', new THREE.BufferAttribute(splatB, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  ctlTex = buildControl();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const L = { Grass: TEX.grass(), Dirt: TEX.dirt(), Rock: TEX.rock(), Sand: TEX.sand(), Snow: TEX.snow() };
  const fine = !G.low;      // Low skips the sand/snow normal maps and the close-up detail normal
  m.onBeforeCompile = (sh) => {
    for (const k in L) { sh.uniforms['t' + k] = { value: L[k].map }; if (fine || k === 'Grass' || k === 'Dirt' || k === 'Rock') sh.uniforms['n' + k] = { value: L[k].nrm }; }
    Object.assign(sh.uniforms, { tCtl: { value: ctlTex }, gDetail: { value: detailTexture() }, gWet: GFX.wet });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splatA; attribute vec2 splatB; varying vec4 vSA; varying vec2 vSB; varying vec3 vWPos; varying vec3 vWNorm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vSA = splatA; vSB = splatB; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNorm = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tGrass, tDirt, tRock, tSand, tSnow, nGrass, nDirt, nRock, tCtl, gDetail; uniform float gWet;
        ${fine ? 'uniform sampler2D nSand, nSnow;' : ''}
        varying vec4 vSA; varying vec2 vSB; varying vec3 vWPos; varying vec3 vWNorm;`)
      .replace('#include <map_fragment>', `
        vec3 gN = normalize(vWNorm);
        vec2 tp = vWPos.xz;
        float tDist = length(vViewPosition);
        vec4 ctl = texture2D(tCtl, tp * ${(1 / (HALF * 2)).toFixed(8)} + 0.5);
        float macro = texture2D(gDetail, tp * 0.0043).b, macro2 = texture2D(gDetail, tp * 0.019 + 0.31).a;
        // every layer mixes a close sample with a far larger one; the large one takes over with distance so the tiling never shows
        float farMix = mix(0.3, 0.72, smoothstep(12.0, 110.0, tDist));
        vec4 cg = mix(texture2D(tGrass, tp * 0.31), texture2D(tGrass, tp * 0.057 + 0.37), farMix);
        vec4 cd = mix(texture2D(tDirt, tp * 0.27), texture2D(tDirt, tp * 0.061 + 0.37), farMix);
        vec4 csa = texture2D(tSand, tp * 0.24), csn = texture2D(tSnow, tp * 0.16);
        vec3 rb = pow(abs(gN), vec3(4.0)); rb /= (rb.x + rb.y + rb.z);
        vec2 rX = vWPos.zy * 0.11, rY = vWPos.xz * 0.11, rZ = vWPos.xy * 0.11;
        vec4 cr = texture2D(tRock, rX) * rb.x + texture2D(tRock, rY) * rb.y + texture2D(tRock, rZ) * rb.z;
        cr.rgb = mix(cr.rgb, texture2D(tRock, (vWPos.xz + vWPos.y * 0.6) * 0.0143 + 0.41, 2.0).rgb * 1.05, smoothstep(25.0, 150.0, tDist) * 0.6);
        // cliffs: broad stains from the slow noise and tilted strata bands, so a mountainside is not one flat grey
        float strata = smoothstep(0.35, 0.65, texture2D(gDetail, vec2(vWPos.x * 0.003 + macro * 0.15, vWPos.y * 0.031 + macro2 * 0.12)).a);
        cr.rgb *= mix(0.68, 1.28, macro) * mix(0.9, 1.07, strata);
        // grass: sun-bleached rises, lush hollows, and a darker needle-strewn floor under the trees
        cg.rgb *= mix(vec3(1.18, 1.05, 0.72), vec3(0.8, 1.0, 0.86), smoothstep(0.3, 0.7, ctl.a)) * mix(0.86, 1.14, macro2);
        cg.rgb = mix(cg.rgb, cg.rgb * vec3(0.66, 0.68, 0.52) + vec3(0.028, 0.02, 0.008), ctl.g * 0.6);
        float wG = vSA.x, wD = vSA.y, wR = vSA.z, wS = vSA.w, wN = vSB.x;
        // roads: a crisp edge from the control map, two wheel ruts and a grassy crown between them
        float rd = ctl.r * 8.0;
        float road = (1.0 - smoothstep(1.9, 3.1, rd + (cd.a - 0.5) * 1.3)) * (1.0 - wR) * (1.0 - wN);
        wG *= 1.0 - road; wS *= 1.0 - road; wD = max(wD, road);
        float rut = exp(-pow((rd - 0.8) / 0.26, 2.0)) * road;
        wG += (1.0 - smoothstep(0.1, 0.45, rd)) * road * 0.3;
        cd.rgb *= 1.0 - rut * 0.3; cd.a *= 1.0 - rut * 0.6;
        // snow settles on ground that faces up, and slides off the steep rock
        wN *= mix(0.2, 1.0, smoothstep(0.45, 0.8, gN.y + (cr.a - 0.5) * 0.25));
        // height-aware blending: the layer whose surface stands highest wins, so borders follow tufts, stones and cracks
        float w0 = (wG + cg.a * 0.5) * step(0.004, wG), w1 = (wD + cd.a * 0.5) * step(0.004, wD), w2 = (wR + cr.a * 0.5) * step(0.004, wR),
          w3 = (wS + csa.a * 0.5) * step(0.004, wS), w4 = (wN + csn.a * 0.5) * step(0.004, wN);
        float mx = max(max(max(w0, w1), max(w2, w3)), w4) - 0.15;
        w0 = max(w0 - mx, 0.0); w1 = max(w1 - mx, 0.0); w2 = max(w2 - mx, 0.0); w3 = max(w3 - mx, 0.0); w4 = max(w4 - mx, 0.0);
        float ws = 1.0 / (w0 + w1 + w2 + w3 + w4 + 1e-4);
        w0 *= ws; w1 *= ws; w2 *= ws; w3 *= ws; w4 *= ws;
        vec4 tc = cg * w0 + cd * w1 + cr * w2 + csa * w3 + csn * w4;
        // wet ground: the shoreline is always damp, rain soaks everything and pools in ruts and hollows
        float shore = (1.0 - smoothstep(0.03, 0.5, vWPos.y - (tc.a - 0.5) * 0.12)) * (1.0 - w4);
        float pud = gWet * smoothstep(0.5, 0.74, macro2 * 0.7 + rut * 0.6 + 0.3 - tc.a * 0.4) * smoothstep(0.94, 0.99, gN.y) * (1.0 - w2) * (1.0 - w4);
        float wet = max(shore, gWet * 0.75 * (1.0 - w4));
        tc.rgb *= (1.0 - 0.4 * wet) * (1.0 - 0.35 * pud);
        // gullies and steep ground sit in their own shade; ridges catch the sky
        tc.rgb *= mix(0.64, 1.1, smoothstep(0.25, 0.75, vSB.y)) * mix(0.8, 1.0, smoothstep(0.55, 0.95, gN.y));
        diffuseColor.rgb = tc.rgb * 1.25;
        // normals: flat layers perturb the ground normal directly (their texture runs along x/z), rock is blended triplanar (whiteout)
        vec2 fn = (texture2D(nGrass, tp * 0.31).xy * 2.0 - 1.0) * w0 + (texture2D(nDirt, tp * 0.27).xy * 2.0 - 1.0) * w1 * 1.2;
        ${fine ? `fn += (texture2D(nSand, tp * 0.24).xy * 2.0 - 1.0) * w3 * 0.8 + (texture2D(nSnow, tp * 0.16).xy * 2.0 - 1.0) * w4 * 0.5;
        fn += (texture2D(gDetail, tp * 1.7).rg * 2.0 - 1.0) * 0.4 * (1.0 - smoothstep(2.0, 11.0, tDist)) * (1.0 - w4 * 0.6);` : ''}
        fn *= 1.0 - pud;
        vec3 tWN = normalize(gN + vec3(fn.x, 0.0, fn.y) * 0.85);
        {
          vec3 nX = texture2D(nRock, rX).xyz * 2.0 - 1.0, nY = texture2D(nRock, rY).xyz * 2.0 - 1.0, nZ = texture2D(nRock, rZ).xyz * 2.0 - 1.0;
          nX = vec3(nX.xy * 1.3 + gN.zy, abs(nX.z) * gN.x); nY = vec3(nY.xy * 1.3 + gN.xz, abs(nY.z) * gN.y); nZ = vec3(nZ.xy * 1.3 + gN.xy, abs(nZ.z) * gN.z);
          tWN = normalize(mix(tWN, normalize(nX.zyx * rb.x + nY.xzy * rb.y + nZ.xyz * rb.z), w2));
        }
        float tRough = mix(mix(0.96, 0.62, w4) * mix(1.05, 0.85, tc.a), 0.34, wet * 0.8);
        tRough = mix(tRough, 0.05, pud);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mat3(viewMatrix) * tWN); roughnessFactor = tRough;');
  };
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true;
  scene.add(mesh);
  buildWater(scene);
}

// Water: colour and transparency from the depth of the bed (read from the control map, so no depth pre-pass),
// ripples at three scales, sky reflection and sun glint from the standard lighting model with a low roughness,
// foam lapping where it meets the land, and a slow swell in the vertex shader.
let waterMat;
function buildWater(scene) {
  const seg = G.low ? 1 : 128;
  const wgeo = new THREE.PlaneGeometry(HALF * 2.4, HALF * 2.4, seg, seg); wgeo.rotateX(-Math.PI / 2);
  waterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 1.25 });
  const U = { tCtl: { value: ctlTex }, tWater: { value: waterNormal() }, gDetail: { value: detailTexture() }, gTime: GFX.time, wChop: { value: 1 } };
  waterMat.userData.uniforms = U;      // wChop: weather roughens the surface in wind and rain
  waterMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float gTime; varying vec3 vWPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 w0 = (modelMatrix * vec4(position, 1.0)).xyz;
        transformed.y += (sin(w0.x * 0.11 + gTime * 0.9) + sin(w0.z * 0.14 - gTime * 0.7) + sin((w0.x + w0.z) * 0.06 + gTime * 0.5)) * 0.03;`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tCtl, tWater, gDetail; uniform float gTime, wChop; varying vec3 vWPos;')
      .replace('#include <map_fragment>', `
        vec2 wp = vWPos.xz; float wDist = length(vViewPosition);
        float depth = 6.0 - texture2D(tCtl, wp * ${(1 / (HALF * 2)).toFixed(8)} + 0.5).b * 12.0;
        vec2 n1 = texture2D(tWater, wp * 0.085 + gTime * vec2(0.012, 0.007)).xy * 2.0 - 1.0;
        vec2 n2 = texture2D(tWater, wp * 0.31 + gTime * vec2(-0.021, 0.016)).xy * 2.0 - 1.0;
        vec2 n3 = texture2D(tWater, wp * 0.021 - gTime * vec2(0.004, 0.006)).xy * 2.0 - 1.0;
        float calm = 0.35 + 0.65 * smoothstep(0.0, 1.2, depth);            // ripples die away in the shallows
        vec2 wv = (n1 * 0.5 + n2 * 0.32 * (1.0 - smoothstep(25.0, 110.0, wDist)) + n3 * 0.4) * calm * wChop;
        vec3 wN = normalize(vec3(wv.x * 0.42, 1.0, wv.y * 0.42));
        float fres = pow(1.0 - max(dot(normalize(cameraPosition - vWPos), wN), 0.0), 4.0);
        float dk = 1.0 - exp(-max(depth, 0.0) * 0.55);
        diffuseColor.rgb = mix(vec3(0.085, 0.3, 0.27), vec3(0.01, 0.06, 0.09), dk);
        float fo = texture2D(gDetail, wp * 0.13 + gTime * vec2(0.012, 0.007)).a;
        float lap = sin(depth * 9.0 - gTime * 1.3 + fo * 6.0) * 0.5 + 0.5;
        float foam = (1.0 - smoothstep(0.0, 0.2 + 0.16 * lap, depth)) * smoothstep(0.15, 0.6, fo + lap * 0.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.88), foam * 0.75);
        diffuseColor.a = clamp(max(mix(0.1, 0.97, dk), fres) + foam * 0.5, 0.0, 1.0) * smoothstep(-0.12, 0.02, depth);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mat3(viewMatrix) * wN); roughnessFactor = mix(0.07 + 0.1 * smoothstep(60.0, 300.0, wDist), 0.6, foam);');
  };
  const water = new THREE.Mesh(wgeo, waterMat); water.position.y = WATER; water.receiveShadow = true; water.renderOrder = 1; scene.add(water);
}

// ------------------------------------------------------------------ helpers for scenery
export function footprintBase(x, z, hw, hd) {
  return Math.min(ground(x - hw, z - hd), ground(x + hw, z - hd), ground(x - hw, z + hd), ground(x + hw, z + hd), ground(x, z));
}
export function roofGeo(span, length, rh) {
  const s = new THREE.Shape(); s.moveTo(-span / 2, 0); s.lineTo(span / 2, 0); s.lineTo(0, rh); s.lineTo(-span / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false }); g.translate(0, 0, -length / 2); return g;
}
export function addMesh(parent, mesh, x, y, z) { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; }
export const M = {
  planks: (c = 0xe0d0c0) => triMat('planks', c, { scale: 0.32 }),
  logs: (c = 0xd8c8b8) => triMat('bark', c, { scale: 0.6, bump: 1.6 }),
  stone: (c = 0xe8e4dc) => triMat('stone', c, { scale: 0.3, bump: 1.6 }),
  rock: (c = 0xd8d4cc) => triMat('rock', c, { scale: 0.18, bump: 1.6 }),
  roof: (c = 0xd0b8a8) => triMat('shingles', c, { scale: 0.42, bump: 1.8 }),
  bone: (c = 0xf0e8d8) => triMat('bone', c, { scale: 0.6 }),
  iron: (c = 0x555555) => uvMat('metal', c, { roughness: 0.45, metalness: 0.8, bump: 0.5 }),
  cloth: (c) => uvMat('cloth', c, { side: THREE.DoubleSide, repeat: 3 }),
  plaster: (c = 0xf2eadc) => triMat('plaster', c, { scale: 0.3, bump: 1.1 }),
};
const roofTint = { 0x4a3326: 0xb09080, 0x6b3b2a: 0xd09a80, 0x3d4a3a: 0x98a890, 0x4a4a4a: 0xa8a8a8, 0x5b3b2a: 0xc8a898, 0x3a4a2a: 0xa0b088 };
// lit windows: one shared material, dim by day and glowing at night (see updateWorld)
const windowMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, emissive: 0xffa040, emissiveIntensity: 0, roughness: 0.2, metalness: 0 });
const smokeSpots = [];
const hash01 = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
// a roof slab with real thickness; UVs in metres (u along the ridge, v down the slope) so courses of shingle or thatch run true
function roofSlab(len, thick, slope, uvScale, flip) {
  const g = new THREE.BoxGeometry(slope, thick, len).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), down = (flip ? slope / 2 - x : x + slope / 2);
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, z * uvScale, down * uvScale);
    else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z * uvScale, (y + thick) * uvScale);
    else uv.setXY(i, y * uvScale, down * uvScale);
  }
  return g;
}

// A timber house on a stone footing. Two looks, picked per site unless o.style says otherwise:
// plank walls under a shingle roof, or daubed plaster in a timber frame under thatch. All parts that
// share a material are merged, so a house is a handful of draw calls however much trim it carries.
export function house(scene, x, z, w, d, h, o = {}) {
  const g = new THREE.Group(); scene.add(g);
  const base = footprintBase(x, z, w / 2, d / 2) - 0.2;
  const plaster = o.style ? o.style === 'plaster' : (o.wall === undefined && hash01(x, z, 1) < 0.55);
  const P = { stone: [], wall: [], timber: [], wood: [], iron: [], glass: [], roof: [] };
  const T = new THREE.Matrix4(), T2 = new THREE.Matrix4(), E = new THREE.Euler(), Qq = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), Vp = new THREE.Vector3();
  const put = (list, geo, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    const gg = geo.index ? geo.toNonIndexed() : geo; gg.applyMatrix4(T.compose(Vp.set(px, py, pz), Qq.setFromEuler(E.set(rx, ry, rz)), ONE)); list.push(gg);
  };
  const bx = (list, sx, sy, sz, px, py, pz, rx, ry, rz) => put(list, new THREE.BoxGeometry(sx, sy, sz), px, py, pz, rx, ry, rz);
  const y0 = base + 0.7, top = y0 + h;
  bx(P.stone, w + 0.5, 2.2, d + 0.5, x, base - 0.4, z);                 // stone footing
  bx(P.wall, w, h, d, x, y0 + h / 2, z);                                 // walls
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {         // corner posts
    if (plaster) bx(P.timber, 0.34, h + 0.3, 0.34, x + sx * w / 2, y0 + h / 2, z + sz * d / 2);
    else put(P.timber, new THREE.CylinderGeometry(0.28, 0.32, h + 0.4, 8), x + sx * w / 2, y0 + h / 2, z + sz * d / 2);
  }
  for (const s of [-1, 1]) {                                              // sill and top plate all round
    for (const yy of [y0 + 0.14, top - 0.1]) { bx(P.timber, w + 0.3, yy > y0 + 1 ? 0.35 : 0.26, 0.35, x, yy, z + s * d / 2); bx(P.timber, 0.35, yy > y0 + 1 ? 0.35 : 0.26, d + 0.3, x + s * w / 2, yy, z); }
    if (!plaster) continue;
    // timber frame over the daub: a mid rail, studs, and a brace in each end bay
    const nx = Math.max(2, Math.round(w / 2.2)), nz = Math.max(2, Math.round(d / 2.2)), zf = z + s * (d / 2 + 0.03), xf = x + s * (w / 2 + 0.03);
    bx(P.timber, w, 0.2, 0.12, x, y0 + h * 0.36, zf); bx(P.timber, 0.12, 0.2, d, xf, y0 + h * 0.36, z);
    for (let i = 1; i < nx; i++) bx(P.timber, 0.2, h, 0.12, x - w / 2 + i * w / nx, y0 + h / 2, zf);
    for (let i = 1; i < nz; i++) bx(P.timber, 0.12, h, 0.2, xf, y0 + h / 2, z - d / 2 + i * d / nz);
    const bw = w / nx, bd = d / nz, hh = h * 0.36;
    for (const e of [-1, 1]) {
      bx(P.timber, Math.hypot(bw, hh), 0.17, 0.11, x + e * (w / 2 - bw / 2), y0 + hh / 2, zf, 0, 0, e * Math.atan2(hh, bw));
      bx(P.timber, 0.11, 0.17, Math.hypot(bd, hh), xf, y0 + hh / 2, z + e * (d / 2 - bd / 2), -e * Math.atan2(hh, bd), 0, 0);
    }
  }
  // roof: gable ends in the wall material, two slabs with thickness at the eaves, a ridge pole
  const ridgeX = w >= d, span = (ridgeX ? d : w) + 1.6, len = (ridgeX ? w : d) + 1.4, rh = h * 0.75, ry = ridgeX ? Math.PI / 2 : 0;
  put(P.wall, roofGeo(span - 0.3, ridgeX ? w : d, rh * (span - 0.3) / span), x, top, z, 0, ry, 0);
  const th = plaster ? 0.36 : 0.15, ang = Math.atan2(rh, span / 2), sl = Math.hypot(span / 2, rh) + 0.35, uvs = plaster ? 0.55 : 0.42;
  for (const s of [-1, 1]) {
    const gg = roofSlab(len, th, sl, uvs, s < 0);
    const cx = s * (Math.cos(ang) * sl / 2 + Math.sin(ang) * (th / 2 - 0.03)), cy = rh - Math.sin(ang) * sl / 2 + Math.cos(ang) * (th / 2 - 0.03);
    T.makeRotationZ(-s * ang).setPosition(cx, cy, 0); T2.makeRotationY(ry).setPosition(x, top, z); gg.applyMatrix4(T2.multiply(T)); P.roof.push(gg);
  }
  const rb = new THREE.CylinderGeometry(plaster ? 0.2 : 0.16, plaster ? 0.2 : 0.16, len + 0.2, 6);
  put(P.timber, rb, x, top + rh + th * 0.7, z, ridgeX ? 0 : Math.PI / 2, 0, ridgeX ? Math.PI / 2 : 0);
  if (plaster) for (const e of [-1, 1]) for (const s of [-1, 1]) {          // crossed ridge poles pin the thatch at each gable
    const ex = ridgeX ? x + e * (len / 2 - 0.15) : x, ez = ridgeX ? z : z + e * (len / 2 - 0.15);
    bx(P.timber, 0.09, 1.5, 0.09, ex, top + rh + th + 0.1, ez, ridgeX ? s * 0.75 : 0, 0, ridgeX ? 0 : s * 0.75);
  }
  // door + windows face the village centre
  const dx = -x, dz = -z, alongX = Math.abs(dx) > Math.abs(dz);
  const sgn = alongX ? Math.sign(dx) : Math.sign(dz);
  // a box on the front wall: `a` = offset along the wall, `out` = distance proud of it, (sa, sy, so) = size along / up / outward
  const front = (list, a, yy, out, sa, sy, so, face = sgn, ax = alongX) =>
    bx(list, ax ? so : sa, sy, ax ? sa : so, x + (ax ? face * (w / 2 + out) : a), yy, z + (ax ? a : face * (d / 2 + out)));
  front(P.wood, 0, y0 + 1.15, 0.06, 1.5, 2.3, 0.14);                        // door
  front(P.timber, 0, y0 + 2.42, 0.08, 2.0, 0.26, 0.24);                     // lintel
  for (const e of [-1, 1]) front(P.timber, e * 0.86, y0 + 1.15, 0.08, 0.2, 2.3, 0.22);
  for (const yy of [0.55, 1.75]) front(P.iron, 0.08, y0 + yy, 0.14, 1.25, 0.09, 0.03);      // strap hinges
  front(P.iron, -0.5, y0 + 1.1, 0.16, 0.09, 0.2, 0.06);                                     // latch
  front(P.stone, 0, y0 - 0.02, 0.45, 1.9, 0.24, 0.8);                                       // doorstep
  const windowAt = (a, wy, face, ax) => {
    const f = (list, da, dy, out, sa, sy, so) => front(list, a + da, wy + dy, out, sa, sy, so, face, ax);
    f(P.glass, 0, 0, 0.03, 0.84, 0.74, 0.12);
    f(P.timber, 0, 0.44, 0.07, 1.14, 0.13, 0.14); f(P.timber, 0, -0.46, 0.09, 1.3, 0.11, 0.22);     // head and sill
    for (const e of [-1, 1]) { f(P.timber, e * 0.5, 0, 0.07, 0.13, 0.9, 0.14); f(P.wood, e * 0.83, 0, 0.04, 0.46, 0.92, 0.06); }   // jambs, open shutters
    f(P.timber, 0, 0, 0.06, 0.05, 0.76, 0.14); f(P.timber, 0, 0, 0.06, 0.84, 0.05, 0.14);           // glazing bars
  };
  for (const off of [-1, 1]) windowAt((alongX ? d : w) * 0.3 * off, y0 + h * 0.58, sgn, alongX);
  windowAt(0, y0 + h * 0.58, -sgn, alongX);                                                          // one at the back
  if ((alongX ? w : d) >= 7) for (const s of [-1, 1]) windowAt(0, y0 + h * 0.58, s, !alongX);        // and in each end wall of the bigger houses
  if (o.chimney) {
    bx(P.stone, 0.9, 3.2, 0.9, x + w * 0.25, top + 1.2, z); bx(P.stone, 1.12, 0.16, 1.12, x + w * 0.25, top + 2.86, z);
    smokeSpots.push(x + w * 0.25, top + 2.95, z);
  }
  const mats = { stone: M.stone(), wall: plaster ? M.plaster(o.wall ?? 0xf2eadc) : M.planks(o.wall ?? 0xe0d0c0), timber: M.logs(plaster ? 0xa89888 : 0xc8b8a8),
    wood: M.planks(0x9a7a64), iron: M.iron(0x3a3a3a), glass: windowMat,
    roof: plaster ? uvMat('thatch', 0xffffff, { bump: 2.6, roughness: 1 }) : uvMat('shingles', roofTint[o.roof] ?? 0xc8a898, { bump: 2.6 }) };
  for (const k in P) {
    if (!P[k].length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(P[k]), mats[k]); mesh.castShadow = k !== 'glass'; mesh.receiveShadow = true; g.add(mesh);
  }
  addBox(x, z, w / 2 + 0.3, d / 2 + 0.3);
  return { g, base };
}

export function torch(scene, x, z, h = 2.6) {
  const y = ground(x, z);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 6), M.logs()), x, y + h / 2, z);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.25, 8), M.iron()), x, y + h, z);
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 6), mat(0xffaa44, { basic: true })); f.position.set(x, y + h + 0.3, z); scene.add(f);
  G.flames.push(f);
}

export function campfire(scene, x, z, color = 0xff7a2a, withLight = true) {
  const y = ground(x, z);
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), M.logs(0x8a7060)); l.rotation.set(Math.PI / 2 - 0.35, i * Math.PI * 2 / 5, 0, 'YXZ'); addMesh(scene, l, x, y + 0.3, z); }
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), M.rock()); addMesh(scene, s, x + Math.cos(i / 9 * 6.28) * 0.95, y + 0.1, z + Math.sin(i / 9 * 6.28) * 0.95); }
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 7), mat(color, { basic: true })); f.position.set(x, y + 0.7, z); scene.add(f); G.flames.push(f);
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 6), mat(0xffe08a, { basic: true })); f2.position.set(x, y + 0.55, z); scene.add(f2); G.flames.push(f2);
  if (withLight) { const L = new THREE.PointLight(color, 40, 26, 2); L.position.set(x, y + 2, z); scene.add(L); G.lights.push({ l: L, base: 40 }); }
  addCircle(x, z, 1.0, 0.6);
  (G.campfires || (G.campfires = [])).push({ x, z });   // modules hang cooking and resting on every fire
}

export function chestMesh(scene, x, z, rotY = 0) {
  const g = new THREE.Group(); const y = ground(x, z);
  g.position.set(x, y, z); g.rotation.y = rotY; scene.add(g);
  const wood = M.planks(0xc8a080);
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.8), wood); b.position.y = 0.3; b.castShadow = true; g.add(b);
  const lid = new THREE.Group(); lid.position.set(0, 0.6, -0.4); g.add(lid);
  const lm = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12, 1, false, 0, Math.PI), wood); lm.rotation.z = Math.PI / 2; lm.position.set(0, 0, 0.4); lm.castShadow = true; lid.add(lm);
  for (const sx of [-0.45, 0.45]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.84), M.iron(0x8a7040)); band.position.set(sx, 0.3, 0); g.add(band);
    const lb = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.03, 4, 12, Math.PI), M.iron(0x8a7040)); lb.rotation.y = Math.PI / 2; lb.position.set(sx, 0, 0.4); lid.add(lb);
  }
  addBox(x, z, 0.6, 0.6, 0.9);
  return { g, lid };
}

// ------------------------------------------------------------------ vegetation
export function jitter(geo, amt, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise2(x * 2.1 + seed + z * 1.3, y * 2.3 + z * 0.7) - 0.5;
    p.setXYZ(i, x * (1 + n * amt), y + n * amt * 0.5, z * (1 + n * amt));
  }
  geo.computeVertexNormals();
  return geo;
}
// every vegetation geometry carries position, normal, uv and colour (vertex colour = baked shade: dark inside the crown, light at the tips)
function vegFinish(g, uvFn, colFn) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), col = new Float32Array(n * 3), o = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    uvFn(x, y, z, o, i); uv[i * 2] = o[0]; uv[i * 2 + 1] = o[1];
    const c = colFn ? colFn(x, y, z, i) : 1; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = c;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const tri = (t) => { const f = t - Math.floor(t); return f < 0.5 ? f * 2 : 2 - f * 2; };
// trunk with a root flare; its texture is the left half of the tree atlas, mirrored round the stem
function trunkGeo(h, r0, r1, seed, y0 = -0.3) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 7, 4, true); g.translate(0, h / 2 + y0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const flare = 1 + Math.max(0, 0.7 - (y - y0)) * 1.3 * (0.55 + 0.45 * Math.cos(a * 3 + seed)), bend = Math.sin(y * 0.6 + seed) * 0.05 * y;
    p.setXYZ(i, x * flare + bend, y, z * flare + bend * 0.6);
  }
  g.computeVertexNormals();
  return vegFinish(g, (x, y, z, o) => { o[0] = 0.02 + 0.46 * tri(Math.atan2(z, x) / (Math.PI * 2) * 2 + 0.25); o[1] = y * 0.45; });
}
// one tier of conifer boughs: a drooping skirt with a jagged rim, mapped to the cut-out bough texture (right half of the atlas)
function tierGeo(y, r, drop, seg, seed) {
  const pos = [], uv = [], col = [], idx = [], R = rng(seed * 977 + 13);
  for (let i = 0; i <= seg; i++) {
    const a = (i % seg) / seg * Math.PI * 2 + seed, k = i % seg, out = (k % 2 ? 1.12 : 0.8) * (0.88 + R() * 0.24), dr = (k % 2 ? 1.15 : 0.7) * (0.8 + R() * 0.4);
    const jr = i === seg ? null : [out, dr]; if (jr) tierGeo.j[k] = jr; const [o2, d2] = tierGeo.j[k];
    pos.push(Math.cos(a) * r * 0.1, y + 0.25, Math.sin(a) * r * 0.1, Math.cos(a) * r * o2, y - drop * d2, Math.sin(a) * r * o2);
    const u = 0.52 + 0.46 * tri(i / 4);
    uv.push(u, 1, u, 0); col.push(0.42, 0.42, 0.42, 1, 1, 1);
    if (i < seg) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  // lift the normals so the skirt shades as a soft mass rather than a hard cone
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i), n.getY(i) + 0.55, n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g.toNonIndexed();
}
tierGeo.j = [];
// a clump of leaves: a lumpy ball mapped to the cut-out leaf texture; darker underneath and toward the middle of the crown
function leafBlob(r, cx, cy, cz, seed, crownY, sy = 1) {
  const g = new THREE.IcosahedronGeometry(r, 1); jitter(g, 0.32, seed); g.scale(1, sy, 1);
  const p0 = g.attributes.position, n0 = g.attributes.normal, V = new THREE.Vector3();
  for (let i = 0; i < p0.count; i++) { V.fromBufferAttribute(p0, i).normalize(); n0.setXYZ(i, V.x, V.y, V.z); }     // round, soft shading
  g.translate(cx, cy, cz);
  return vegFinish(g, (x, y, z, o) => { o[0] = 0.52 + 0.46 * tri(Math.atan2(z - cz, x - cx) / (Math.PI * 2) * Math.max(2, Math.round(r * 3.2)) + seed * 0.37); o[1] = y * 0.42 + seed * 0.21; },
    (x, y, z) => clamp(0.5 + (y - crownY) * 0.2 + Math.hypot(x, z) * 0.1, 0.38, 1));
}
// leaf cards standing out of a crown like fins (each lies in a plane through the outward direction), so the outline is ragged, not round
function leafFins(n, cx, cy, cz, rad, seed, sy = 1) {
  const pos = [], nrm = [], uv = [], col = [], R = rng(seed * 131 + 7), O = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = R() * 1.6 - 0.6, th = R() * 6.283, r = Math.sqrt(Math.max(0, 1 - u * u)); O.set(r * Math.cos(th), u, r * Math.sin(th));
    T.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(O).normalize();
    const s = rad * (0.45 + R() * 0.35), bx = cx + O.x * rad * 0.72, by = cy + O.y * rad * 0.72 * sy, bz = cz + O.z * rad * 0.72, u0 = 0.53 + R() * 0.2, v0 = R();
    const q = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
    for (const [a, b] of q) {
      A.copy(O).multiplyScalar(b * s * 1.25).addScaledVector(T, a * s * 0.6);
      pos.push(bx + A.x, by + A.y * sy, bz + A.z); nrm.push(O.x, O.y + 0.3, O.z); uv.push(u0 + (a * 0.5 + 0.5) * 0.24, v0 + b * 0.42);
      const c = 0.62 + b * 0.38; col.push(c, c, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function treeGeos() {
  const merge = (list) => mergeGeometries(list.map(g => g.index ? g.toNonIndexed() : g));
  // spruce: a narrow spire of drooping tiers
  const spruce = [trunkGeo(4.2, 0.32, 0.12, 1)];
  for (let k = 0; k < 8; k++) { const f = k / 7; spruce.push(tierGeo(1.9 + k * 0.98 + f * f * 0.4, 2.35 * (1 - f * 0.86), 1.05 - f * 0.4, 10, k * 2.4 + 0.3)); }
  spruce.push(tierGeo(9.9, 0.3, 1.0, 6, 9.1));
  // pine: a tall bare stem with a few broad, flatter tiers at the top
  const pine = [trunkGeo(7.6, 0.3, 0.11, 2.2)];
  for (let k = 0; k < 4; k++) pine.push(tierGeo(5.2 + k * 1.05, 2.5 - k * 0.52, 0.75 - k * 0.1, 12, k * 1.7 + 4));
  pine.push(tierGeo(9.3, 0.7, 0.8, 7, 2.2), tierGeo(3.9, 1.2, 0.5, 6, 7.7));
  // oak: a short thick bole under a broad, lumpy crown
  const R = rng(7), oak = [trunkGeo(3.6, 0.36, 0.2, 3.1)];
  for (let k = 0; k < 7; k++) {
    const a = k * 1.26 + R() * 0.7, top = k >= 5, d = top ? (k - 5) * 0.9 : 1.35 + R() * 0.7;
    oak.push(leafBlob(top ? 1.5 - (k - 5) * 0.25 : 0.95 + R() * 0.55, Math.cos(a) * d, top ? 5.0 + (k - 5) * 0.5 : 3.5 + R() * 1.3, Math.sin(a) * d, k + 1, 4.2, 0.78));
  }
  oak.push(leafFins(G.low ? 14 : 30, 0, 4.4, 0, 3.0, 3, 0.62));
  // birch: a slim white stem and a tall, airy crown
  const birch = [trunkGeo(6.2, 0.2, 0.07, 5.3)];
  for (let k = 0; k < 4; k++) { const a = k * 1.9; birch.push(leafBlob(0.95 + R() * 0.3, Math.cos(a) * 0.5, 3.6 + k * 1.05, Math.sin(a) * 0.5, k + 11, 5, 1.25)); }
  birch.push(leafFins(G.low ? 10 : 22, 0, 5.2, 0, 1.6, 5, 1.5));
  // snag: a dead, barkless-looking trunk with a few stubs of branch
  const snag = [trunkGeo(5.4, 0.3, 0.05, 6.4)];
  for (let k = 0; k < 4; k++) {
    const b = new THREE.CylinderGeometry(0.02, 0.07, 1.5 + k * 0.2, 4, 1, true); b.translate(0, 0.8, 0); b.rotateZ(0.9 + k * 0.15); b.rotateY(k * 1.9); b.translate(0, 2.0 + k * 0.75, 0);
    snag.push(vegFinish(b, (x, y, z, o) => { o[0] = 0.02 + 0.46 * tri(x + z); o[1] = y * 0.45; }));
  }
  let rock = new THREE.IcosahedronGeometry(1, G.low ? 1 : 2); rock.deleteAttribute('uv'); rock.deleteAttribute('normal'); rock = mergeVertices(rock);
  const rp = rock.attributes.position, V = new THREE.Vector3();
  for (let i = 0; i < rp.count; i++) {
    V.fromBufferAttribute(rp, i);
    const n = fbm(V.x * 1.3 + 5, V.z * 1.3 + V.y * 0.8, 4) - 0.5, ridge = Math.abs(fbm(V.x * 2.1 + V.y, V.z * 2.1 - V.y, 2) - 0.5);
    V.multiplyScalar(1 + n * 0.7 - ridge * 0.25); V.y *= V.y < 0 ? 0.5 : 0.85; rp.setXYZ(i, V.x, V.y, V.z);
  }
  rock.computeVertexNormals();
  const bush = merge([leafBlob(0.8, 0, 0.42, 0, 4, 0.3, 0.8), leafFins(G.low ? 5 : 9, 0, 0.45, 0, 0.9, 8, 0.8)]);
  // fern: five arching fronds
  const fern = [];
  for (let k = 0; k < 5; k++) {
    const f = new THREE.PlaneGeometry(0.34, 1, 1, 3); f.translate(0, 0.5, 0);
    const p = f.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i), y * 0.62 - y * y * 0.3, y * 0.75 + y * y * 0.25); }
    f.rotateY(k * 1.2566 + 0.3); f.computeVertexNormals(); f.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
    fern.push(f);
  }
  return { spruce: merge(spruce), pine: merge(pine), oak: merge(oak), birch: merge(birch), snag: merge(snag), rock, bush, fern: merge(fern) };
}

// Leaves, needles and fronds: cut-out texture with its normal map, wind sway in the vertex shader (trunks stay
// put, crowns lean with the gusts, leaves flutter), and sunlight glowing through when seen against the sun.
// opt.atlas: the left half of the texture is bark (no tint, no flutter).
function foliageMat(kind, opt = {}) {
  const t = TEX[kind]();
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.nrm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.84, metalness: 0,
    alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true });
  const leaf = opt.atlas ? 'step(0.5, uv.x)' : '1.0', fl = (opt.flutter ?? 0.03).toFixed(4), sway = (opt.sway ?? 0.0035).toFixed(5), base = (opt.base ?? 1).toFixed(2);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { gTime: GFX.time, gWind: GFX.wind, gSunDir: GFX.sunDir, gSunCol: GFX.sunCol });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float gTime; uniform vec4 gWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = modelMatrix[3].xyz;
        #endif
        float ph = ip.x * 0.13 + ip.z * 0.17;
        float gust = gWind.z * (0.55 + 0.45 * sin(gTime * 0.4 - (ip.x * gWind.x + ip.z * gWind.y) * 0.06));
        float bend = max(position.y - ${base}, 0.0);
        float sw = sin(gTime * 1.1 + ph) * 0.6 + sin(gTime * 2.3 + ph * 1.7) * 0.4;
        transformed.xz += vec2(0.7, 0.5) * ((sw + gust * 0.6) * gust * bend * bend * ${sway});
        transformed += normal * (sin(gTime * 3.7 + position.x * 2.9 + position.z * 3.3 + position.y * 1.7 + ph) * ${leaf} * gust * ${fl});`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 gSunDir, gSunCol;')
      .replace('#include <color_fragment>', opt.atlas ? 'diffuseColor.rgb *= vMapUv.x < 0.5 ? vec3(1.0) : vColor.rgb;' : '#include <color_fragment>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float back = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(gSunDir, 0.0)).xyz)), 0.0), 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * gSunCol * (back * ${opt.atlas ? 'step(0.5, vMapUv.x) * ' : ''}0.3); }`);
  };
  m.customProgramCacheKey = () => 'fol' + leaf + fl + sway + base;
  return m;
}

function scatterVegetation(scene) {
  const R = rng(1337), R2 = rng(4242);       // R drives positions exactly as before (colliders must not move); R2 picks species and extras
  const geos = treeGeos();
  const AREA = (HALF * HALF) / (300 * 300);                       // the original valley was 600 m across
  const MAXP = Math.round(1700 * AREA * (G.low ? 0.6 : 0.85)), MAXR = Math.round(500 * AREA * (G.low ? 0.6 : 0.85)), MAXK = Math.round(420 * AREA * 0.8), MAXB = Math.round(700 * AREA * (G.low ? 0.5 : 0.8));
  const conifer = foliageMat('conifer', { atlas: true, flutter: 0.035, sway: 0.0028, base: 1.5 }), broad = foliageMat('broadleaf', { atlas: true, flutter: 0.05, sway: 0.004, base: 2 });
  const mats = { spruce: conifer, pine: conifer, snag: conifer, oak: broad, bush: broad, birch: foliageMat('birch', { atlas: true, flutter: 0.06, sway: 0.006, base: 2 }),
    rock: M.rock(0xd0ccc4), fern: foliageMat('fern', { flutter: 0.02, sway: 0.05, base: 0.1 }) };
  // Instances are bucketed into a grid of chunks, one InstancedMesh per chunk and kind, so the
  // renderer can skip whole chunks that are off screen or beyond the fog instead of drawing every tree.
  const CH = 4, buckets = new Map();
  const put = (kind, x, z, mx, color) => {
    const ci = clamp(Math.floor((x + HALF) / (HALF * 2) * CH), 0, CH - 1), cj = clamp(Math.floor((z + HALF) / (HALF * 2) * CH), 0, CH - 1), key = kind + ':' + ci + ':' + cj;
    let b = buckets.get(key); if (!b) { b = { kind, m: [], c: [] }; buckets.set(key, b); }
    b.m.push(mx.clone()); b.c.push(color ? color.clone() : null);
  };

  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler(), col = new THREE.Color();
  let np = 0, nr = 0, nk = 0, nb = 0;
  const blocked = (x, z, pad) => {
    for (const k in LOCATIONS) { if (k === 'lake' || k === 'mire') continue; const L = LOCATIONS[k]; if (Math.hypot(x - L.x, z - L.z) < L.r + pad) return true; }
    return roadDist(x, z) < 3.5 + pad * 0.3;
  };
  const slope = (x, z) => Math.abs(ground(x + 1, z) - ground(x - 1, z)) + Math.abs(ground(x, z + 1) - ground(x, z - 1));
  const inMire = (x, z) => Math.hypot(x + 290, z - 195) < 88;

  for (let t = 0; t < 14000 * AREA && (np < MAXP || nr < MAXR); t++) {
    const x = (R() * 2 - 1) * (HALF - 8), z = (R() * 2 - 1) * (HALF - 8);
    const h = ground(x, z);
    const mire = inMire(x, z);
    if (h < (mire ? 0.35 : 0.8) || h > 66 || slope(x, z) > 2.2 || blocked(x, z, 4)) continue;
    const dens = fbm(x * 0.012 + 3, z * 0.012 + 7, 3);
    if (dens < 0.47 && R() > (mire ? 0.2 : 0.06)) continue;
    const s = 0.75 + R() * 0.75;
    const isRound = h < 18 && R() < (mire ? 0.75 : 0.28);
    if (isRound && nr >= MAXR) continue; if (!isRound && np >= MAXP) continue;
    Q.setFromEuler(E.set((R() - 0.5) * (mire ? 0.3 : 0.08), R() * 6.28, (R() - 0.5) * (mire ? 0.3 : 0.08))); S.set(s, s * (0.9 + R() * 0.35), s); P.set(x, h - 0.25, z); Mx.compose(P, Q, S);
    const pick = R2();
    if (isRound) {
      if (mire) col.setHSL(0.16 + R() * 0.06, 0.28, 0.34 + R() * 0.12); else col.setHSL(0.2 + R() * 0.1, 0.5, 0.55 + R() * 0.2);
      put(mire ? (pick < 0.4 ? 'snag' : 'oak') : (pick < 0.38 ? 'birch' : 'oak'), x, z, Mx, col); nr++;
    } else {
      const snowy = h > 44; col.setHSL(0.3 + R() * 0.06, snowy ? 0.12 : mire ? 0.18 : 0.35, snowy ? 0.85 : mire ? 0.4 : 0.62 + R() * 0.2);
      put(h > 26 || pick < 0.62 ? 'spruce' : 'pine', x, z, Mx, col); np++;
    }
    addCircle(x, z, 0.45 * s);
  }
  for (let t = 0; t < 4000 * AREA && nk < MAXK; t++) {
    const x = (R() * 2 - 1) * (HALF - 5), z = (R() * 2 - 1) * (HALF - 5);
    const h = ground(x, z); if (blocked(x, z, 1)) continue;
    const big = R() < 0.25, s = big ? 1.5 + R() * 2.4 : 0.3 + R() * 0.8;
    if (slope(x, z) < 1.2 && R() < 0.5) continue;
    Q.setFromEuler(E.set(R() * 0.6, R() * 6.28, R() * 0.6)); S.set(s, s * (0.7 + R() * 0.5), s * (0.8 + R() * 0.4)); P.set(x, h + s * 0.15, z); Mx.compose(P, Q, S);
    col.setHSL(0.08, 0.05, 0.8 + R() * 0.2); put('rock', x, z, Mx, col); nk++;
    if (big) addCircle(x, z, s * 0.85, s * 1.1);
  }
  for (let t = 0; t < 6000 * AREA && nb < MAXB; t++) {
    const x = (R() * 2 - 1) * (HALF - 5), z = (R() * 2 - 1) * (HALF - 5);
    const h = ground(x, z); if (h < 0.5 || h > 40 || blocked(x, z, 0)) continue;
    const s = 0.5 + R() * 0.9; Q.setFromEuler(E.set(0, R() * 6, 0)); S.set(s, s * 0.8, s); P.set(x, h - 0.1, z); Mx.compose(P, Q, S);
    if (inMire(x, z)) col.setHSL(0.18 + R() * 0.06, 0.3, 0.36 + R() * 0.12); else col.setHSL(0.22 + R() * 0.1, 0.45, 0.55 + R() * 0.2);
    put('bush', x, z, Mx, col); nb++;
  }
  // ferns carpet the forest floor (scenery only: no colliders)
  const MAXF = G.low ? 500 : 1500;
  for (let t = 0, nf = 0; t < 9000 * AREA && nf < MAXF; t++) {
    const x = (R2() * 2 - 1) * (HALF - 8), z = (R2() * 2 - 1) * (HALF - 8), h = ground(x, z);
    if (h < 0.9 || h > 34 || fbm(x * 0.012 + 3, z * 0.012 + 7, 3) < 0.5 || slope(x, z) > 1.6 || blocked(x, z, 1)) continue;
    const s = 0.7 + R2() * 0.8; Q.setFromEuler(E.set(0, R2() * 6.28, 0)); S.set(s, s, s); P.set(x, h - 0.03, z); Mx.compose(P, Q, S);
    col.setHSL(0.24 + R2() * 0.08, 0.5, 0.5 + R2() * 0.25); put('fern', x, z, Mx, col); nf++;
  }
  for (const b of buckets.values()) {
    const im = new THREE.InstancedMesh(geos[b.kind], mats[b.kind], b.m.length);
    b.m.forEach((m, i) => { im.setMatrixAt(i, m); if (b.c[i]) im.setColorAt(i, b.c[i]); });
    im.castShadow = b.kind !== 'bush' && b.kind !== 'fern'; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}

// ------------------------------------------------------------------ grass field (follows the player)
// Each instance is a tuft of thin blades. Colour runs from a dark root to a lighter tip, every tuft takes
// the tone of the ground it stands on, and gust fronts roll across the field along the wind.
let GRASS_N = 30000, GRASS_R = 30, FLOWER_N = 420;
let grass, flowers, grassCenter = new THREE.Vector2(1e9, 1e9);
function tuftGeo(blades, segs) {
  const pos = [], uv = [], R = rng(31);
  for (let b = 0; b < blades; b++) {
    const a = b * 2.4 + R() * 0.8, ca = Math.cos(a), sa = Math.sin(a), ox = (R() - 0.5) * 0.16, oz = (R() - 0.5) * 0.16;
    const hgt = 0.72 + R() * 0.28, w = 0.017 + R() * 0.008, lean = 0.1 + R() * 0.22;
    const pt = (t, side) => { const ww = w * (1 - t * 0.85) * side, f = t * t * lean; pos.push(ox + ca * ww + sa * f, t * hgt, oz + sa * ww - ca * f); uv.push(side * 0.5 + 0.5, t); };
    for (let s = 0; s < segs; s++) {
      const t0 = s / (segs + 0.5), t1 = (s + 1) / (segs + 0.5);
      pt(t0, -1); pt(t0, 1); pt(t1, 1); pt(t0, -1); pt(t1, 1); pt(t1, -1);
    }
    const tl = segs / (segs + 0.5); pt(tl, -1); pt(tl, 1); pt(1, 0);
  }
  const geo = new THREE.BufferGeometry(), n = pos.length / 3, nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) nrm[i * 3 + 1] = 1;      // blades shade like the ground they grow from
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
function flowerGeo() {
  const pos = [], uv = [];
  const v = (x, y, z, t) => { pos.push(x, y, z); uv.push(0.5, t); };
  v(-0.012, 0, 0, 0); v(0.012, 0, 0, 0); v(0, 0.92, 0, 0.55);                          // stem (dark: low in the gradient)
  for (let k = 0; k < 5; k++) { const a = k * 1.2566, b = a + 0.9; v(0, 0.9, 0, 1); v(Math.cos(a) * 0.11, 0.98, Math.sin(a) * 0.11, 1); v(Math.cos(b) * 0.11, 0.98, Math.sin(b) * 0.11, 1); }
  const geo = new THREE.BufferGeometry(), n = pos.length / 3, nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) nrm[i * 3 + 1] = 1;
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
function buildGrass(scene) {
  if (G.low) { GRASS_N = 12000; GRASS_R = 20; FLOWER_N = 150; } else if (G.quality === 'high') { GRASS_N = 44000; GRASS_R = 34; FLOWER_N = 600; }
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { gTime: GFX.time, gWind: GFX.wind, gSunDir: GFX.sunDir, gSunCol: GFX.sunCol });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float gTime; uniform vec4 gWind; varying float vH; varying float vGust;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = uv.y;
        vec3 iw = instanceMatrix[3].xyz;
        // gust fronts travel along the wind; between them the grass only trembles
        float along = iw.x * gWind.x + iw.z * gWind.y, across = iw.z * gWind.x - iw.x * gWind.y;
        float gust = sin(along * 0.12 - gTime * 1.25 + sin(across * 0.05 + gTime * 0.2) * 1.5) * 0.5 + 0.5; gust *= gust;
        gust *= 0.55 + 0.45 * sin(across * 0.09 + along * 0.021 + gTime * 0.33);
        float tremble = sin(gTime * 3.3 + iw.x * 1.7 + iw.z * 1.3) * 0.12;
        vGust = gust;
        vec3 wl = normalize(vec3(gWind.x, 0.0, gWind.y) * mat3(instanceMatrix));       // wind direction in the tuft's own frame
        float bend = (0.12 + gust * 0.75 + tremble) * gWind.z * vH * vH;
        transformed += wl * bend * 0.42; transformed.y -= bend * bend * 0.3;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying float vGust; uniform vec3 gSunDir, gSunCol;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(0.42, 0.48, 0.34), vec3(0.95, 1.0, 0.8), vH) * (1.0 + vGust * 0.22 * vH);')
      // both faces of a blade use the ground's up-normal, so blades never render black from behind
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float back = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(gSunDir, 0.0)).xyz)), 0.0), 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * gSunCol * (back * vH * 0.22); }`);
  };
  grass = new THREE.InstancedMesh(G.low ? tuftGeo(2, 1) : tuftGeo(3, 2), m, GRASS_N);
  grass.receiveShadow = true; grass.frustumCulled = false; grass.count = 0;
  grass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(grass);
  flowers = new THREE.InstancedMesh(flowerGeo(), m, FLOWER_N);
  flowers.frustumCulled = false; flowers.count = 0; flowers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(flowers);
}
const ghash = (x, z, s) => { let h = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(s, 83492791)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const FLOWER_COLS = [0xf2e05a, 0xf4f4f0, 0xb07ad8, 0xe86a5a, 0x7aa0e8];
function placeGrass(cx, cz) {
  const sp = (GRASS_R * 2) / Math.sqrt(GRASS_N);
  const gx0 = Math.floor((cx - GRASS_R) / sp), gz0 = Math.floor((cz - GRASS_R) / sp), cnt = Math.ceil(GRASS_R * 2 / sp);
  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  let n = 0, nf = 0;
  for (let j = 0; j < cnt && n < GRASS_N; j++) for (let i = 0; i < cnt && n < GRASS_N; i++) {
    const gi = gx0 + i, gj = gz0 + j;
    const x = (gi + ghash(gi, gj, 1)) * sp, z = (gj + ghash(gi, gj, 2)) * sp;
    const d = Math.hypot(x - cx, z - cz); if (d > GRASS_R) continue;
    const vi = Math.round((x + HALF) / STEP), vj = Math.round((z + HALF) / STEP);
    const gw = GW[vj * N + vi] ?? 0;
    if (gw < 0.35 + ghash(gi, gj, 3) * 0.4) continue;
    const ck = (clamp(Math.floor((z + HALF) / (HALF * 2) * CTL), 0, CTL - 1) * CTL + clamp(Math.floor((x + HALF) / (HALF * 2) * CTL), 0, CTL - 1)) * 4;
    if (ctlData[ck] < 76) continue;                       // within 2.4 m of a road's centre line
    const h = ground(x, z);
    const fade = 1 - smoothstep(GRASS_R * 0.7, GRASS_R, d);
    // patches of taller, rougher grass among shorter turf
    const patch = noise2(x * 0.16 + 9, z * 0.16 - 4), tone = ctlData[ck + 3] / 255, forest = ctlData[ck + 1] / 255;
    const s = (0.24 + ghash(gi, gj, 4) * 0.2 + patch * patch * 0.42) * fade * Math.min(1, gw * 1.3);
    Q.setFromAxisAngle(Y, ghash(gi, gj, 6) * 6.28); S.set(0.95 + s * 0.5, s, 0.95 + s * 0.5); P.set(x, h - 0.02, z); Mx.compose(P, Q, S);
    grass.setMatrixAt(n, Mx);
    // the same slow tone map the terrain uses (dry rises, lush hollows, dim forest floor), so tufts sit in their ground
    const lush = smoothstep(0.3, 0.7, tone), v = 0.8 + ghash(gi, gj, 9) * 0.4, sh = 1 - forest * 0.32;
    col.setRGB((0.33 - lush * 0.09) * v * sh, (0.38 - lush * 0.01) * v * sh, (0.13 + lush * 0.03) * v * sh, THREE.SRGBColorSpace);
    grass.setColorAt(n++, col);
    if (nf < FLOWER_N && ghash(gi, gj, 5) < 0.02 && patch > 0.35 && forest < 0.5) {
      const fs = (0.32 + ghash(gi, gj, 11) * 0.3) * fade; S.set(fs, fs, fs); Mx.compose(P, Q, S); flowers.setMatrixAt(nf, Mx);
      col.setHex(FLOWER_COLS[Math.floor(ghash(gi, gj, 7) * 5)]); flowers.setColorAt(nf++, col);
    }
  }
  grass.count = n; flowers.count = nf;
  grass.instanceMatrix.needsUpdate = true; if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  flowers.instanceMatrix.needsUpdate = true; if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
}

// ------------------------------------------------------------------ locations
function buildAshvale(scene) {
  const wy = ground(0, 0);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.55, 1.0, 16, 1, true), triMat('stone', 0xe8e4dc, { scale: 0.6, side: THREE.DoubleSide })); addMesh(scene, ring, 0, wy + 0.5, 0);
  addMesh(scene, new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.15, 6, 20), M.stone()), 0, wy + 1.0, 0).rotation.x = Math.PI / 2;
  addMesh(scene, new THREE.Mesh(new THREE.CircleGeometry(1.35, 16), mat(0x0a1418, { roughness: 0.1 })), 0, wy + 0.3, 0).rotation.x = -Math.PI / 2;
  for (const sx of [-1, 1]) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.6, 6), M.logs()), sx * 1.3, wy + 1.3, 0);
  const wr = new THREE.Mesh(roofGeo(2.4, 3.4, 1.0), M.roof()); wr.rotation.y = Math.PI / 2; addMesh(scene, wr, 0, wy + 2.5, 0);
  addCircle(0, 0, 1.6);

  house(scene, 0, -26, 18, 10, 5.5, { roof: 0x4a3326, chimney: true });
  house(scene, -24, -6, 10, 12, 5, { roof: 0x6b3b2a, chimney: true });
  house(scene, 24, -8, 8, 8, 4, { roof: 0x3d4a3a, wall: 0xd0c8b8 });
  house(scene, 8, 23, 8, 7, 4, { roof: 0x4a4a4a, chimney: true, wall: 0xc8b8a8 });
  house(scene, -28, 26, 8, 8, 4);
  house(scene, 36, -12, 6, 6, 3.6, { wall: 0xd8c0a8 });
  house(scene, -12, -42, 7, 6, 3.6);

  const sy = ground(-18, -1);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3, 6), M.logs()), -18.4, sy + 1.5, 1);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 1.4), M.planks(0xd8b890)), -18.4, sy + 2.6, 1.6);
  // forge
  const fy = ground(14, 20);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 2), M.stone()), 14, fy + 0.6, 20); addBox(14, 20, 1.1, 1.1, 1.3);
  const coal = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 1.2), mat(0xff5a1a, { basic: true })); coal.position.set(14, fy + 1.25, 20); scene.add(coal); G.flames.push(coal);
  const fl = new THREE.PointLight(0xff6a2a, 25, 16, 2); fl.position.set(14, fy + 2.5, 20); scene.add(fl); G.lights.push({ l: fl, base: 25 });
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 0.7, 8), M.logs()), 11, fy + 0.35, 18);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.45), M.iron(0x3a3a3a)), 11, fy + 0.85, 18); addCircle(11, 18, 0.5, 1);
  // market stall
  const my = ground(-16, 16);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(4, 1, 1.2), M.planks(0xd8c0a0)), -16, my + 0.5, 16); addBox(-16, 16, 2.1, 0.7, 1.1);
  for (const sx of [-1.9, 1.9]) for (const sz of [15.5, 18.5]) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.8, 6), M.logs()), -16 + sx, my + 1.4, sz);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.6, 4, 4), M.cloth(0xb04030)); cloth.rotation.x = -Math.PI / 2 + 0.15; addMesh(scene, cloth, -16, my + 2.8, 17);
  for (let i = 0; i < 4; i++) addMesh(scene, new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat([0xc84a2a, 0x8ab84a, 0xe8c84a, 0x7a4ac8][i], { roughness: 0.5 })), -17.5 + i, my + 1.2, 16);
  for (const [x, z] of [[-19, 3], [-19.5, 4.5], [18, -2], [5, 18]]) { addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), M.planks(0xd8b890)), x, ground(x, z) + 0.45, z); addCircle(x, z, 0.6, 1); }
  for (const [x, z] of [[-20, 1.5], [17, -3.5]]) { addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.0, 12), M.planks(0xc8a070)), x, ground(x, z) + 0.5, z); addCircle(x, z, 0.5, 1.1); }
  // palisade
  const gapAngles = ROADS.filter(r => r[0][0] === 0 && r[0][1] === 0).map(r => Math.atan2(r[1][1], r[1][0]));
  const postGeo = new THREE.CylinderGeometry(0.3, 0.36, 4.2, 7); postGeo.translate(0, 1.6, 0);
  const tipGeo = new THREE.ConeGeometry(0.31, 0.8, 7); tipGeo.translate(0, 4.1, 0);
  const wallGeo = mergeGeometries([postGeo, tipGeo]);
  const R = 47, count = Math.floor(2 * Math.PI * R / 0.68);
  const posts = new THREE.InstancedMesh(wallGeo, triMat('bark', 0xd0c0b0, { scale: 0.7 }), count); posts.castShadow = true; posts.receiveShadow = true;
  const Mx = new THREE.Matrix4(); let n = 0;
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    let gate = false;
    for (const ga of gapAngles) { let d = Math.abs(a - ga); d = Math.min(d, Math.PI * 2 - d); if (d < 0.11) gate = true; }
    if (gate) continue;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    Mx.makeRotationY(i * 1.7).setPosition(x, ground(x, z) - 0.6 - (i % 3) * 0.15, z); posts.setMatrixAt(n++, Mx); addCircle(x, z, 0.4, 3.8);
  }
  posts.count = n; scene.add(posts);
  for (const ga of gapAngles) for (const s of [-1, 1]) { const a = ga + s * 0.135; torch(scene, Math.cos(a) * (R - 1.2), Math.sin(a) * (R - 1.2), 3); }
}

function buildRedfang(scene) {
  const cx = 130, cz = 120;
  campfire(scene, cx, cz);
  for (const [x, z] of [[cx - 9, cz - 4], [cx + 8, cz - 6], [cx - 5, cz + 9], [cx + 9, cz + 9]]) {
    const y = ground(x, z);
    const t = new THREE.Mesh(new THREE.ConeGeometry(3, 3.4, 6, 1, true), M.cloth(0xa04a3a)); t.rotation.y = Math.PI / 6; addMesh(scene, t, x, y + 1.6, z);
    addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.8, 5), M.logs()), x, y + 1.9, z);
    addCircle(x, z, 2.2);
  }
  const by = ground(cx + 6, cz + 14);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6, 6), M.logs()), cx + 6, by + 3, cz + 14);
  addMesh(scene, new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2, 2, 3), M.cloth(0xb02020)), cx + 6, by + 4.8, cz + 14.7).rotation.y = Math.PI / 2;
  const open = Math.atan2(40 - cz, 60 - cx);
  const stake = triMat('bark', 0xc8b8a8, { scale: 0.7 });
  for (let i = 0; i < 70; i++) {
    const a = i / 70 * Math.PI * 2; let d = Math.abs(a - (open + Math.PI * 2) % (Math.PI * 2)); d = Math.min(d, Math.PI * 2 - d);
    if (d < 0.22) continue;
    const r = 21, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.2, 3.2, 6), stake); s.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); addMesh(scene, s, x, ground(x, z) + 1.2, z); addCircle(x, z, 0.5, 2.6);
  }
  for (const [x, z] of [[cx - 2, cz + 13], [cx + 2, cz - 12], [cx - 13, cz + 3]]) { addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M.planks(0xc8a880)), x, ground(x, z) + 0.5, z); addCircle(x, z, 0.7, 1); }
}

function buildBarrow(scene) {
  const cx = -150, cz = -120, y0 = ground(cx, cz);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), triMat('grass', 0xd8e0c8, { scale: 0.28 })); mound.scale.y = 0.6; addMesh(scene, mound, cx, y0 - 1, cz - 26);
  addCircle(cx, cz - 26, 13.5);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 16), M.stone(0xd0ccc4)), cx, y0, cz - 8);
  for (const sx of [-1, 1]) { addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.4, 7, 1.4), M.stone(0xc8c4bc)), cx + sx * 3.5, y0 + 3.5, cz - 14); addCircle(cx + sx * 3.5, cz - 14, 1); }
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 1.6), M.stone(0xc0bcb4)), cx, y0 + 7.4, cz - 14);
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(5.6, 6, 0.4), mat(0x07070a)), cx, y0 + 3.0, cz - 14.6);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, r = 17, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const h = (i % 3 === 0) ? 2 : 5 + (i % 2) * 1.5;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, h, 8), M.rock(0xc8c8c0)); p.rotation.y = a; addMesh(scene, p, x, ground(x, z) + h / 2 - 0.3, z); addCircle(x, z, 0.9);
    if (i % 3 === 0) addMesh(scene, new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), M.rock()), x + 1.2, ground(x + 1.2, z) + 0.2, z + 0.6);
  }
  for (const sx of [-1, 1]) {
    addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 3), M.stone(0xd8d4cc)), cx + sx * 5, y0 + 0.8, cz - 6);
    addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 3.2), M.stone(0xc0bcb4)), cx + sx * 5, y0 + 1.4, cz - 6);
    addBox(cx + sx * 5, cz - 6, 0.8, 1.6, 1.5);
  }
  for (const sx of [-1, 1]) {
    const x = cx + sx * 6, z = cz - 12;
    addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.4, 8), M.iron(0x3a3a3a)), x, y0 + 1.0, z);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), mat(0x55aaff, { basic: true })); f.position.set(x, y0 + 2.1, z); scene.add(f); G.flames.push(f);
  }
  const L = new THREE.PointLight(0x5599ff, 40, 32, 2); L.position.set(cx, y0 + 4, cz - 8); scene.add(L); G.lights.push({ l: L, base: 40 });
}

function buildShrine(scene) {
  const cx = -60, cz = -195, y0 = ground(cx, cz);
  const glow = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 1.15 + i * 0.18, r = 7, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 5 - Math.abs(i - 2) * 0.7, 0.8), M.rock(0xb8b8b4)); slab.rotation.y = -a - Math.PI / 2; addMesh(scene, slab, x, y0 + 2.2, z); addCircle(x, z, 1.4);
    for (let k = 0; k < 3; k++) {
      const rune = new THREE.Mesh(new THREE.BoxGeometry(1.6 - k * 0.3, 0.1, 0.05), mat(0x6ad8ff, { basic: true })); rune.rotation.y = -a - Math.PI / 2;
      rune.position.set(x - Math.cos(a) * 0.43, y0 + 1.6 + k * 0.7, z - Math.sin(a) * 0.43); scene.add(rune); glow.push(rune);
    }
  }
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9, 0.4, 24), M.stone(0xc8c4bc)), cx, y0 - 0.05, cz);
  const wallPos = new THREE.Vector3(cx + Math.cos(Math.PI * 1.51) * 5.5, y0, cz + Math.sin(Math.PI * 1.51) * 5.5);
  G.interactables.push({ kind: 'wordwall', pos: wallPos, glow });
  const L = new THREE.PointLight(0x66ccff, 20, 18, 2); L.position.set(wallPos.x, y0 + 3, wallPos.z); scene.add(L); G.lights.push({ l: L, base: 20 });
  campfire(scene, cx + 4, cz + 3, 0x66ccff, false);
}

function buildSummit(scene) {
  const cx = 170, cz = -170, y0 = ground(cx, cz);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, r = 22, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.5, 6, 1.0), M.rock(0xc8c8c4)); st.rotation.y = a; st.rotation.z = (i % 2 - 0.5) * 0.12; addMesh(scene, st, x, ground(x, z) + 2.5, z); addCircle(x, z, 1);
  }
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 10), M.bone()); skull.scale.set(1, 0.75, 1.4); addMesh(scene, skull, cx - 8, y0 + 0.9, cz + 6);
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.14, 6, 12, Math.PI * 0.6), M.bone()); rib.rotation.set(0, Math.PI / 2, sx > 0 ? 0.3 : Math.PI - 0.3);
    addMesh(scene, rib, cx - 8, y0 + 0.2, cz + 9 + i * 1.3);
  }
  for (let i = 0; i < 6; i++) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.25 - i * 0.03, 0.28 - i * 0.03, 1.2, 6), M.bone()), cx - 8, y0 + 0.3, cz + 15.5 + i * 1.1).rotation.x = Math.PI / 2;
}

function buildStones(scene) {
  const cx = 70, cz = -55;
  let i = 0;
  for (const id in STONES) {
    const a = i / 3 * Math.PI * 2 + 0.4, x = cx + Math.cos(a) * 6, z = cz + Math.sin(a) * 6, y = ground(x, z);
    const geo = new THREE.CylinderGeometry(0.7, 1.3, 6, 7, 4); jitter(geo, 0.12, i * 5);
    addMesh(scene, new THREE.Mesh(geo, M.rock(0xc0c0b8)), x, y + 2.8, z);
    const sig = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), mat(STONES[id].color, { basic: true }));
    sig.position.set(x, y + 3.4, z); scene.add(sig);
    addCircle(x, z, 1.3);
    G.interactables.push({ kind: 'stone', id, pos: new THREE.Vector3(x, y, z), sig });
    i++;
  }
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(9, 9.5, 0.3, 24), M.stone(0xc0bcb4)), cx, ground(cx, cz) - 0.05, cz);
}

function buildTower(scene) {
  const cx = -40, cz = 150, y0 = ground(cx, cz);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 13, 16), M.stone(0xd8d4cc)), cx, y0 + 6, cz - 6);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const c = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 1), M.stone()); c.rotation.y = -a; addMesh(scene, c, cx + Math.cos(a) * 3, y0 + 13, cz - 6 + Math.sin(a) * 3); }
  addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.3), M.planks(0x9a7a64)), cx, y0 + 1.3, cz - 2.55);
  addCircle(cx, cz - 6, 3.6);
  for (const [x, z, w] of [[cx - 7, cz + 2, 5], [cx + 7, cz - 1, 4]]) { addMesh(scene, new THREE.Mesh(new THREE.BoxGeometry(w, 2, 1), M.stone(0xc8c4bc)), x, ground(x, z) + 0.8, z); addBox(x, z, w / 2, 0.5, 1.8); }
  campfire(scene, cx - 2, cz + 5, 0xff7a2a, false);
}

function buildCabin(scene) {
  house(scene, 200, 34, 7, 6, 3.6, { roof: 0x3a4a2a, chimney: true });
  const y = ground(206, 42);
  for (const sx of [-1, 1]) addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2, 6), M.logs()), 206 + sx, y + 1, 42);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), M.logs()), 206, y + 1.9, 42).rotation.z = Math.PI / 2;
  addMesh(scene, new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), uvMat('fur', 0xb09878, { side: THREE.DoubleSide })), 206, y + 1.3, 42);
  addMesh(scene, new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.6, 10), M.logs()), 197, y + 0.3, 41);
}

// ------------------------------------------------------------------ chests & herbs
function dryLand(x, z) {
  for (let i = 0; i < 80 && ground(x, z) < 0.8; i++) {
    let bx = 0, bz = 0, bh = -1e9;
    for (let a = 0; a < 8; a++) { const nx = x + Math.cos(a * Math.PI / 4) * 2, nz = z + Math.sin(a * Math.PI / 4) * 2, h = ground(nx, nz); if (h > bh) { bh = h; bx = nx; bz = nz; } }
    x = bx; z = bz;
  }
  return [x, z];
}

function buildPickups(scene) {
  for (const c of CHESTS) [c.x, c.z] = dryLand(c.x, c.z);
  for (const h of HERBS) [h[0], h[1]] = dryLand(h[0], h[1]);
  for (const c of CHESTS) {
    const { g, lid } = chestMesh(scene, c.x, c.z, Math.random() * 6);
    G.interactables.push({ kind: 'chest', id: c.id, data: c, pos: new THREE.Vector3(c.x, ground(c.x, c.z), c.z), lid, g });
  }
  const petal = mat(0xb8ecff, { emissive: 0x3aa8e8, ei: 0.9, roughness: 0.4 }), stemM = mat(0x3a6a3a);
  HERBS.forEach(([x, z], i) => {
    const g = new THREE.Group(), y = ground(x, z);
    for (let k = 0; k < 4; k++) {
      const ox = Math.cos(k * 1.7) * 0.15, oz = Math.sin(k * 1.7) * 0.15;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.5, 4), stemM); stem.position.set(ox, 0.25, oz); g.add(stem);
      for (let pI = 0; pI < 5; pI++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), petal); p.scale.set(1, 0.3, 0.5);
        p.position.set(ox + Math.cos(pI * 1.256) * 0.06, 0.52, oz + Math.sin(pI * 1.256) * 0.06); p.rotation.y = -pI * 1.256; g.add(p);
      }
    }
    g.position.set(x, y, z); scene.add(g);
    G.interactables.push({ kind: 'herb', id: 'h' + i, pos: new THREE.Vector3(x, y, z), g });
  });
  // ore outcrops and mireshrooms (they grow back; see logic.js)
  const oreRock = M.rock(0xb8a898), oreVein = mat(0xc8703a, { roughness: 0.35, metalness: 0.7, emissive: 0x6a2a0a, ei: 0.5 });
  const capM = mat(0x8a5ac8, { emissive: 0x5a2a9a, ei: 0.8, roughness: 0.5 }), stalkM = mat(0xd8d0c0);
  NODES.forEach(([kind, x0, z0], i) => {
    const [x, z] = dryLand(x0, z0), y = ground(x, z), g = new THREE.Group();
    if (kind === 'ore') {
      const geo = new THREE.DodecahedronGeometry(0.9, 0); jitter(geo, 0.18, i * 7 + 3);
      const r = new THREE.Mesh(geo, oreRock); r.position.y = 0.45; r.scale.set(1.2, 0.9, 1); r.castShadow = true; g.add(r);
      for (let k = 0; k < 5; k++) { const v = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 + (k % 3) * 0.05), oreVein); v.position.set(Math.cos(k * 1.9) * 0.75, 0.45 + Math.sin(k * 2.7) * 0.4, Math.sin(k * 1.9) * 0.7); g.add(v); }
      addCircle(x, z, 0.9, 1.2);
    } else {
      for (let k = 0; k < 4; k++) {
        const ox = Math.cos(k * 1.7) * 0.22, oz = Math.sin(k * 1.7) * 0.22, hgt = 0.16 + (k % 2) * 0.1;
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, hgt, 6), stalkM); st.position.set(ox, hgt / 2, oz); g.add(st);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), capM); cap.position.set(ox, hgt, oz); g.add(cap);
      }
    }
    g.position.set(x, y, z); scene.add(g);
    G.interactables.push({ kind: 'node', what: kind, id: 'n' + i, pos: new THREE.Vector3(x, y, z), g });
  });
}

// ------------------------------------------------------------------ sky / lighting
let hemi, sun, stars, sky, envSky, envScene, pmrem, envRT, clouds, smoke, lastEnvKey = '';
const tmpC = new THREE.Color(), fogDay = new THREE.Color(0xa6c2dc), fogDusk = new THREE.Color(0xe0a27c), fogNight = new THREE.Color(0x18223a);
const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), lightDir = new THREE.Vector3(), LX = new THREE.Vector3(), LY = new THREE.Vector3(), LT = new THREE.Vector3();
const C_SUN_HI = new THREE.Color(0xfff1d8), C_SUN_LO = new THREE.Color(0xff9a58), C_MOON = new THREE.Color(0x8aa6ff), C1 = new THREE.Color(), C2 = new THREE.Color();

// Sky dome: an analytic Rayleigh/Mie-style atmosphere (blue overhead paling to the horizon, light that reddens
// as the sun sinks, a glow around the sun), a sunset band, sun and moon discs and a faint Milky Way.
// Near the horizon it settles into the scene's fog colour, so far hills fade into the sky without a seam.
// Also rendered (without night detail) into a PMREM environment map for image-based lighting and reflections.
const SKY_FRAG = `
  uniform vec3 sunDir, moonDir, fogCol, fogGlow; uniform float night, dusk, overcast, flash; uniform sampler2D tNoise; varying vec3 vDir;
  const vec3 bR = vec3(0.105, 0.33, 1.0);
  void main(){
    vec3 d = normalize(vDir); float hz = max(d.y, 0.0), mu = dot(d, sunDir);
    float am = 1.0 / (hz + 0.14), sunAm = 1.0 / (max(sunDir.y, 0.0) + 0.09);
    float sunUp = smoothstep(-0.16, 0.05, sunDir.y);
    vec3 sunExt = exp(-bR * sunAm * 0.16);                                   // sunlight reddens as it crosses more air
    vec3 ray = (1.0 - exp(-bR * am * 0.6)) * sunExt * (0.5 + 0.3 * mu * mu) * 1.55 + bR * 0.05;
    float g = 0.76, mie = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
    vec3 c = (ray + sunExt * sunExt * mie * 0.035 * (1.0 - exp(-am * 0.3))) * sunUp;
    // sunset and sunrise: orange low in the sky (strongest toward the sun), rose above it, deep blue overhead
    float az = dot(normalize(d.xz + 1e-5), normalize(sunDir.xz + 1e-5)) * 0.5 + 0.5;
    vec3 warm = mix(vec3(1.35, 0.5, 0.14), vec3(0.62, 0.27, 0.34), smoothstep(0.0, 0.3, hz)) * (0.3 + 0.7 * az * az);
    c = mix(c, mix(warm, vec3(0.045, 0.085, 0.24), smoothstep(0.1, 0.62, hz + (1.0 - az) * 0.25)), dusk * 0.82);
    // night: deep blue, the Milky Way, the moon
    float nk = 1.0 - sunUp * 0.95;
    c += vec3(0.008, 0.014, 0.034) * (1.0 + (1.0 - hz) * 0.9) * nk;
    #ifdef SKY_DETAIL
      float clear = 1.0 - overcast;
      const vec3 gax = vec3(0.3418, 0.5371, -0.7712);                         // the galactic pole
      vec3 e1 = normalize(cross(gax, vec3(0.0, 1.0, 0.0))), e2 = cross(gax, e1);
      float lat = dot(d, gax), lon = atan(dot(d, e2), dot(d, e1));
      vec4 gn = textureLod(tNoise, vec2(lon * 0.31831, lat * 1.4), 1.0);
      float mw = exp(-lat * lat * 13.0) * (0.25 + 1.6 * gn.r * gn.g) * smoothstep(0.3, 0.62, gn.b + abs(lat) * 1.6 + gn.r * 0.3);
      c += vec3(0.5, 0.56, 0.78) * mw * 0.032 * night * clear * smoothstep(0.0, 0.22, d.y);
      float mm = dot(d, moonDir), mv = night * clear * smoothstep(-0.02, 0.03, d.y);
      if (mm > 0.997) {
        vec3 mx = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, moonDir);
        vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.042; float r2 = dot(q, q);
        vec3 n = vec3(q, sqrt(max(1.0 - r2, 0.0)));
        float lit = smoothstep(-0.2, 0.3, dot(n, vec3(0.5145, 0.2339, 0.8250)));
        float maria = textureLod(tNoise, q * 0.16 + 0.31, 0.0).r;
        vec3 mc = vec3(0.92, 0.94, 1.0) * (0.5 + 0.7 * smoothstep(0.35, 0.62, maria)) * (0.04 + lit) * (0.7 + 0.3 * n.z);
        c = mix(c, mc * 1.5, (1.0 - smoothstep(0.9, 1.0, r2)) * mv);
      }
      c += vec3(0.25, 0.3, 0.45) * (pow(max(mm, 0.0), 300.0) * 0.5 + pow(max(mm, 0.0), 24.0) * 0.05) * mv;
      // the sun's disc, with a soft limb
      c += sunExt * smoothstep(0.99962, 0.99985, mu) * 45.0 * clear * smoothstep(-0.01, 0.03, d.y);
    #endif
    // haze at the horizon is the fog itself (with its glow toward the sun)
    vec3 hazeC = fogCol + fogGlow * pow(max(mu, 0.0), 8.0);
    c = mix(c, hazeC, exp(-hz * 9.0) * 0.92);
    c = mix(c, hazeC * (0.75 + 0.25 * hz), overcast * 0.9);
    c = mix(c, hazeC * 0.55, smoothstep(0.0, -0.3, d.y));
    c += flash * vec3(0.55, 0.6, 0.8);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function makeSky(radius, detail) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, defines: detail ? { SKY_DETAIL: 1 } : {},
    uniforms: { sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) }, fogCol: { value: new THREE.Color() }, fogGlow: { value: new THREE.Color() },
      night: { value: 0 }, dusk: { value: 0 }, overcast: { value: 0 }, flash: { value: 0 }, tNoise: { value: cloudTexture() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: SKY_FRAG,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), m); mesh.frustumCulled = false;
  return mesh;
}

function buildSky(scene) {
  hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4a5a3a, 0.5); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff1d8, 3);
  // shadow box: tight around the player so texels stay small (about 5 cm), snapped to the texel grid in updateWorld
  const SH = G.quality === 'high' ? 64 : 52;
  sun.castShadow = true; sun.shadow.mapSize.set(G.quality === 'high' ? 3072 : 2048, G.quality === 'high' ? 3072 : 2048);
  const sc = sun.shadow.camera; sc.left = -SH; sc.right = SH; sc.top = SH; sc.bottom = -SH; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.16; sun.shadow.radius = 1.6;
  sun.userData.texel = SH * 2 / sun.shadow.mapSize.x;
  scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2(0xb6cde0, 0.0024);

  sky = makeSky(420, true); scene.add(sky);
  sky.material.uniforms.fogCol.value = scene.fog.color;      // the same object: whatever tints the fog tints the horizon
  envScene = new THREE.Scene(); envSky = makeSky(100, false); envScene.add(envSky);
  pmrem = new THREE.PMREMGenerator(G.renderer);

  // stars: varied in size and colour, thicker along the Milky Way
  const NS = 2600, sp = new Float32Array(NS * 3), sc3 = new Float32Array(NS * 3), ss = new Float32Array(NS), R = rng(99);
  const gax = new THREE.Vector3(0.3418, 0.5371, -0.7712), V = new THREE.Vector3();
  for (let i = 0; i < NS; i++) {
    for (let tries = 0; tries < 8; tries++) {
      const u = R(), th = R() * 6.28, r = Math.sqrt(1 - u * u); V.set(r * Math.cos(th), u, r * Math.sin(th));
      if (i % 2 === 0 || Math.abs(V.dot(gax)) < 0.22) break;
    }
    sp[i * 3] = V.x * 380; sp[i * 3 + 1] = V.y * 380; sp[i * 3 + 2] = V.z * 380;
    const mag = Math.pow(R(), 3.2), b = 0.3 + mag * 0.9, tint = R();
    sc3[i * 3] = b * (tint > 0.75 ? 1 : 0.82); sc3[i * 3 + 1] = b * 0.88; sc3[i * 3 + 2] = b * (tint < 0.3 ? 1 : 0.84); ss[i] = 0.8 + mag * 2.2;
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc3, 3)); sg.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  const sm = new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false, vertexColors: true });
  sm.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSize;').replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;'); };
  stars = new THREE.Points(sg, sm); stars.frustumCulled = false;
  scene.add(stars);

  // clouds: a second dome. Two octaves of drifting noise are flattened onto a layer overhead; the same field sampled
  // a step toward the sun gives self-shadowing, and thin edges light up when the sun is behind them.
  clouds = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    uniforms: { map: { value: cloudTexture() }, off: { value: new THREE.Vector2() }, col: { value: new THREE.Color(1, 1, 1) }, shade: { value: new THREE.Color(0.7, 0.72, 0.78) },
      rim: { value: new THREE.Color(1, 1, 1) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, fogCol: { value: scene.fog.color }, cover: { value: 0.4 }, flash: { value: 0 }, camPos: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D map; uniform vec2 off; uniform vec3 col, shade, rim, sunDir, fogCol; uniform float cover, flash; varying vec3 vDir;
      float field(vec2 p) { vec4 a = texture2D(map, p), b = texture2D(map, p * 3.3 + off * 1.7); return a.r * 0.64 + a.g * 0.1 + b.g * 0.17 + b.b * 0.09; }
      void main(){
        vec3 d = normalize(vDir); if (d.y < 0.004) discard;
        vec2 p = d.xz / (d.y + 0.14) * 0.42 + off;
        float n = field(p), th = mix(0.69, 0.4, cover), dens = smoothstep(th, th + 0.17, n);
        if (dens < 0.004) discard;
        float n2 = field(p + normalize(sunDir.xz + 1e-4) * 0.03);
        float shadow = clamp((n2 - n) * 6.0 + 0.3 + dens * dens * (0.25 + cover * 0.45), 0.0, 1.0);
        float mu = max(dot(d, sunDir), 0.0);
        vec3 c = mix(col, shade, shadow);
        c += rim * (pow(mu, 5.0) * (1.0 - dens) * 0.9 + pow(mu, 40.0) * 0.7 * (1.0 - dens * 0.7));
        c += flash * vec3(0.7, 0.75, 0.95) * (0.3 + n);
        c = mix(fogCol, c, smoothstep(0.0, 0.24, d.y));
        gl_FragColor = vec4(c, dens * smoothstep(0.004, 0.07, d.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false, side: THREE.BackSide,
  }));
  clouds.renderOrder = -1; clouds.frustumCulled = false;
  scene.add(clouds);
}

// chimney smoke: one Points cloud for every chimney, animated entirely in the vertex shader
function buildSmoke(scene) {
  if (G.low || !smokeSpots.length) return;
  const per = 14, n = smokeSpots.length / 3 * per, pos = new Float32Array(n * 3), seed = new Float32Array(n), R = rng(5);
  for (let i = 0; i < n; i++) { const k = Math.floor(i / per) * 3; pos[i * 3] = smokeSpots[k]; pos[i * 3 + 1] = smokeSpots[k + 1]; pos[i * 3 + 2] = smokeSpots[k + 2]; seed[i] = (i % per) / per + R() * 0.05; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  smoke = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), gTime: GFX.time, gWind: GFX.wind, col: { value: new THREE.Color(0.6, 0.6, 0.62) }, scale: { value: 300 } },
    vertexShader: `attribute float seed; uniform float gTime, scale; uniform vec4 gWind; varying float vAge;
      #include <fog_pars_vertex>
      void main(){
        float age = fract(gTime * 0.11 + seed); vAge = age;
        vec3 p = position + vec3(gWind.x, 0.0, gWind.y) * (age * age * 3.2 * gWind.z) + vec3(sin(seed * 40.0 + gTime * 0.7) * 0.25 * age, age * 4.2, cos(seed * 31.0 + gTime * 0.6) * 0.25 * age);
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition; gl_PointSize = scale * (0.35 + age * 1.3) / max(-mvPosition.z, 0.5);
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 col; varying float vAge;
      #include <fog_pars_fragment>
      void main(){
        vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(q)) * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge) * 0.34;
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  }));
  smoke.frustumCulled = false; scene.add(smoke);
}

export function daylight() { const a = (G.time - 6) / 12 * Math.PI; return clamp(Math.sin(a) * 1.6 + 0.15, 0, 1); }

export function updateWorld(dt, ppos) {
  const a = (G.time - 6) / 12 * Math.PI, day = daylight();
  const dusk = clamp(1 - Math.abs(Math.sin(a)) * 3, 0, 1);
  const elev = Math.sin(a);
  // sun and moon directions (sky shader + light)
  sunDir.set(Math.cos(a) * 0.9, elev * 0.62, 0.55).normalize();   // a northern sun: never directly overhead, so faces and walls catch light
  moonDir.set(-sunDir.x, -sunDir.y, sunDir.z);
  const isDay = elev > -0.05, night = smoothstep(0.02, -0.24, elev);      // how far the stars have come out
  const su = sky.material.uniforms, cu = clouds.material.uniforms, prevOver = su.overcast.value;
  su.sunDir.value.copy(sunDir); su.moonDir.value.copy(moonDir); su.night.value = night; su.dusk.value = dusk * clamp(elev * 4 + 1.3, 0, 1);
  su.overcast.value = 0; su.flash.value = 0;
  sky.position.copy(G.camera.position); clouds.position.copy(G.camera.position);
  // fog: the stock distance haze plus a thin ground layer that pools in the low ground; the haze glows toward the sun
  tmpC.copy(fogNight).lerp(fogDay, day).lerp(fogDusk, dusk * 0.6);
  G.scene.fog.color.copy(tmpC);
  G.scene.fog.density = 0.0021 + (1 - day) * 0.0016;
  const sunHi = smoothstep(0.0, 0.32, sunDir.y);
  C1.copy(C_SUN_LO).lerp(C_SUN_HI, sunHi);                         // sunlight warms as the sun gets low
  const fp = GFX.fogP.value, fs = GFX.fogSun.value, fc = GFX.fogSunCol.value, glow = isDay ? (0.25 + dusk * 0.75) * clamp(day * 3, 0, 1) : 0.06;
  fp[0] = 0.05; fp[1] = 2; fp[2] = 0.0012 + dusk * 0.001; fp[3] = 1;
  const gd = isDay ? sunDir : moonDir, gc = isDay ? C1 : C_MOON;
  fs[0] = gd.x; fs[1] = gd.y; fs[2] = gd.z; fc[0] = gc.r * glow; fc[1] = gc.g * glow * 0.9; fc[2] = gc.b * glow * 0.8;
  su.fogGlow.value.setRGB(fc[0], fc[1], fc[2]);
  // environment lighting from the sky, refreshed as the sun moves or the weather closes in
  const envKey = Math.round(a / 0.03) + ':' + Math.round(prevOver * 8);
  if (envKey !== lastEnvKey) {
    lastEnvKey = envKey;
    const eu = envSky.material.uniforms;
    eu.sunDir.value.copy(sunDir); eu.moonDir.value.copy(moonDir); eu.night.value = night; eu.dusk.value = su.dusk.value; eu.overcast.value = prevOver;
    eu.fogCol.value.copy(su.fogCol.value); eu.fogGlow.value.copy(su.fogGlow.value);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0, 0.1, 1000);
    G.scene.environment = envRT.texture;
  }
  G.scene.environmentIntensity = 0.8 + day * 0.22;
  // the light: sun by day, moon by night; its shadow box follows the player in whole-texel steps so shadows do not crawl
  lightDir.copy(isDay ? sunDir : moonDir);
  lightDir.set(lightDir.x * 140, Math.max(lightDir.y, 0.22) * 160, lightDir.z * 140).normalize();
  LX.set(lightDir.z, 0, -lightDir.x).normalize(); LY.crossVectors(lightDir, LX);
  const tx = sun.userData.texel;
  LT.copy(LX).multiplyScalar(Math.round(ppos.dot(LX) / tx) * tx).addScaledVector(LY, Math.round(ppos.dot(LY) / tx) * tx).addScaledVector(lightDir, ppos.dot(lightDir));
  sun.target.position.copy(LT); sun.position.copy(LT).addScaledVector(lightDir, 200);
  sun.intensity = isDay ? 0.4 + day * 2.8 : 1.15;
  sun.color.copy(isDay ? C1 : C_MOON);
  hemi.intensity = 0.5 + day * 0.3;
  hemi.color.set(day > 0.3 ? 0xcfe0ff : 0x5a6a9a);
  stars.material.opacity = night;
  stars.position.copy(ppos);
  // clouds
  const t = performance.now() * 0.001;
  cu.off.value.set(t * 0.0021, t * 0.0009); cu.camPos.value.copy(G.camera.position); cu.sunDir.value.copy(isDay ? sunDir : moonDir);
  cu.cover.value = 0.42; cu.flash.value = 0;
  cu.col.value.setRGB(1.25, 1.22, 1.18).lerp(C2.setRGB(1.5, 0.82, 0.5), dusk * 0.8).multiplyScalar(0.1 + day * 0.9);
  cu.shade.value.setRGB(0.5, 0.56, 0.68).lerp(C2.setRGB(0.4, 0.34, 0.5), dusk * 0.7).multiplyScalar(0.1 + day * 0.85);
  cu.rim.value.copy(isDay ? C1 : C_MOON).multiplyScalar(isDay ? (0.5 + dusk * 1.4) * clamp(day * 3, 0, 1) : 0.22);
  // shared shader inputs: time, wind, light (weather.js adjusts wind, wetness and shafts after this)
  GFX.time.value = t;
  GFX.sunDir.value.copy(lightDir); GFX.sunCol.value.copy(sun.color).multiplyScalar(sun.intensity / 3.2);
  GFX.shaft.value = isDay ? clamp(day * 1.5, 0, 1) * (0.55 + dusk * 0.45) : 0;
  GFX.wind.value.z = 1;
  windowMat.emissiveIntensity = night * 2.4;
  if (smoke) { smoke.visible = !G.instance; smoke.material.uniforms.col.value.setRGB(0.62, 0.62, 0.64).multiplyScalar(0.12 + day * 0.75); smoke.material.uniforms.scale.value = G.renderer.domElement.height * 0.9; }
  if (grass) grass.visible = flowers.visible = !G.instance;
  if (grass && !G.instance && Math.hypot(ppos.x - grassCenter.x, ppos.z - grassCenter.y) > 6) { grassCenter.set(ppos.x, ppos.z); placeGrass(ppos.x, ppos.z); }
  for (const f of G.flames) { f.scale.y = 0.85 + Math.sin(t * 13 + f.position.x) * 0.15; }
  for (const L of G.lights) L.l.intensity = L.base * (0.85 + Math.sin(t * 9 + L.l.position.x) * 0.1 + Math.random() * 0.08) * (L.fixed ? 1 : 0.6 + (1 - day) * 0.6);
  // weather, interiors and anything else that reshapes the light (see ext.js)
  if (envMods.length) { const refs = { scene: G.scene, hemi, sun, sky, stars, clouds, fog: G.scene.fog, water: waterMat }; for (const f of envMods) f(refs, day, dt); }
}

// ------------------------------------------------------------------ public build
export function buildWorld(scene) {
  G.flames = [];
  buildTerrain(scene);
  buildSky(scene);
  buildGrass(scene);
  buildAshvale(scene);
  buildRedfang(scene);
  buildBarrow(scene);
  buildShrine(scene);
  buildSummit(scene);
  buildStones(scene);
  buildTower(scene);
  buildCabin(scene);
  buildPlaces(scene);
  for (const f of extPlaces) f(scene);
  buildSmoke(scene);
  buildPickups(scene);
  scatterVegetation(scene);
}

// Pre-rendered top-down parchment-style map (used by the map screen).
export function renderMapImage(size = 600) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size);
  const cols = [[96, 120, 60], [120, 96, 66], [128, 124, 116], [196, 180, 136], [236, 240, 244]];
  const w = [0, 0, 0, 0, 0];
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = -HALF + (px + 0.5) / size * HALF * 2, z = -HALF + (py + 0.5) / size * HALF * 2;
    const h = ground(x, z);
    const ny = 1 / Math.sqrt(1 + ((ground(x + 1, z) - ground(x - 1, z)) / 2) ** 2 + ((ground(x, z + 1) - ground(x, z - 1)) / 2) ** 2);
    let r, g, b;
    if (h < WATER) { const d = clamp(-h / 10, 0, 1); r = 46 - d * 20; g = 92 - d * 34; b = 118 - d * 36; }
    else {
      surfaceWeights(x, z, h, ny, w); r = g = b = 0;
      for (let i = 0; i < 5; i++) { r += cols[i][0] * w[i]; g += cols[i][1] * w[i]; b += cols[i][2] * w[i]; }
      const forest = fbm(x * 0.012 + 3, z * 0.012 + 7, 3) > 0.5 && h > 0.8 && h < 60 ? 0.78 : 1;
      r *= forest; g *= forest; b *= forest;
    }
    const shade = clamp(0.8 + (ground(x - 1, z - 1) - h) * -0.3, 0.55, 1.2);
    const k = (py * size + px) * 4;
    img.data[k] = r * shade; img.data[k + 1] = g * shade; img.data[k + 2] = b * shade; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
