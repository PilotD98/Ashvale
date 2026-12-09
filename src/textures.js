// Procedural, tileable textures generated at load time (no image files needed),
// plus the materials that use them: triplanar world-space mapping with derivative bump
// for static scenery, and UV-mapped cloth/leather/fur/metal for characters.
import * as THREE from 'three';

// ------------------------------------------------------------------ periodic noise
function h2(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mod = (a, p) => ((a % p) + p) % p;
function vn(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = mod(xi, p), x1 = mod(xi + 1, p), y0 = mod(yi, p), y1 = mod(yi + 1, p);
  const a = h2(x0, y0, s), b = h2(x1, y0, s), c = h2(x0, y1, s), d = h2(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fbm over a [0,1) tile; `f` = base frequency (integer) keeps it tileable
function fbm(u, v, f, oct = 5, s = 0) {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { sum += amp * vn(u * f, v * f, f, s + i * 31); n += amp; amp *= 0.5; f *= 2; }
  return sum / n;
}
// anisotropic fbm (different frequencies on u and v)
function fbm2(u, v, fu, fv, oct = 4, s = 0) {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    const xi = u * fu, yi = v * fv;
    // periodic in both axes with separate periods
    const X = Math.floor(xi), Y = Math.floor(yi), fx = xi - X, fy = yi - Y;
    const uu = fx * fx * (3 - 2 * fx), vv = fy * fy * (3 - 2 * fy);
    const a = h2(mod(X, fu), mod(Y, fv), s + i), b = h2(mod(X + 1, fu), mod(Y, fv), s + i), c = h2(mod(X, fu), mod(Y + 1, fv), s + i), d = h2(mod(X + 1, fu), mod(Y + 1, fv), s + i);
    sum += amp * (a + (b - a) * uu + (c - a) * vv + (a - b - c + d) * uu * vv); n += amp; amp *= 0.5; fu *= 2; fv *= 2;
  }
  return sum / n;
}
// periodic cellular noise → [F1, F2, cell id]
function cell(u, v, f, s = 0) {
  const x = u * f, y = v * f, X = Math.floor(x), Y = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = X + i, cy = Y + j, wx = mod(cx, f), wy = mod(cy, f);
    const px = cx + h2(wx, wy, s), py = cy + h2(wx, wy, s + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = h2(wx, wy, s + 13); } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}
const cl = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ texture factory
const cache = {};
function make(name, size, fn) {
  if (cache[name]) return cache[name];
  const data = new Uint8Array(size * size * 4), out = [0, 0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x / size, y / size, out);
    const k = (y * size + x) * 4;
    data[k] = cl(out[0]) * 255; data[k + 1] = cl(out[1]) * 255; data[k + 2] = cl(out[2]) * 255; data[k + 3] = cl(out[3]) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.needsUpdate = true;
  // separate linear grayscale height texture (for bumpMap on UV-mapped materials)
  const hd = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { const h = data[i * 4 + 3]; hd[i * 4] = hd[i * 4 + 1] = hd[i * 4 + 2] = h; hd[i * 4 + 3] = 255; }
  const b = new THREE.DataTexture(hd, size, size, THREE.RGBAFormat);
  b.wrapS = b.wrapT = THREE.RepeatWrapping; b.magFilter = THREE.LinearFilter; b.minFilter = THREE.LinearMipmapLinearFilter; b.generateMipmaps = true; b.needsUpdate = true;
  return (cache[name] = { map: t, bump: b });
}

// RGB in 0..1 (sRGB), A = height
export const TEX = {
  // Detail is kept below a quarter of the texel rate (planks are 1024 px because walls are seen up close),
  // so they stay sharp up close without shimmering at a distance.
  grass: () => make('grass', 512, (u, v, o) => {
    const low = fbm(u, v, 3, 4, 1), blades = fbm2(u, v, 96, 24, 4, 2), clump = fbm(u, v, 12, 4, 3), tuft = fbm(u, v, 40, 3, 4);
    const t = cl(low * 0.8 + clump * 0.45 - 0.12), bl = sstep(0.3, 0.75, blades);
    o[0] = mix(0.15, 0.33, t) + bl * 0.07; o[1] = mix(0.26, 0.44, t) + bl * 0.11; o[2] = mix(0.07, 0.13, t) + bl * 0.03;
    // sun-dried patches, darker damp hollows and the odd clover-dark tuft
    const dry = sstep(0.58, 0.8, fbm(u, v, 6, 4, 9)); o[0] += dry * 0.13; o[1] += dry * 0.06; o[2] += dry * 0.01;
    const damp = sstep(0.6, 0.82, fbm(u, v, 5, 3, 17)); o[0] *= 1 - damp * 0.22; o[1] *= 1 - damp * 0.14; o[2] *= 1 - damp * 0.1;
    const dk = sstep(0.62, 0.8, tuft); o[0] *= 1 - dk * 0.18; o[1] *= 1 - dk * 0.1;
    o[3] = bl * 0.55 + clump * 0.3 + tuft * 0.15;
  }),
  dirt: () => make('dirt', 512, (u, v, o) => {
    const n = fbm(u, v, 6, 5, 4), [f1, , id] = cell(u, v, 40, 5), peb = sstep(0.4, 0.2, f1) * (id > 0.7 ? 1 : 0) * (0.5 + n);
    const fine = fbm(u, v, 48, 3, 6), rut = sstep(0.55, 0.8, fbm2(u, v, 3, 24, 3, 7));
    o[0] = 0.31 + n * 0.17 + fine * 0.05; o[1] = 0.235 + n * 0.125 + fine * 0.04; o[2] = 0.155 + n * 0.085 + fine * 0.03;
    o[0] *= 1 - rut * 0.16; o[1] *= 1 - rut * 0.16; o[2] *= 1 - rut * 0.14;                      // cart ruts and puddled low spots
    o[0] = mix(o[0], 0.44 + id * 0.12, peb * 0.65); o[1] = mix(o[1], 0.4 + id * 0.1, peb * 0.65); o[2] = mix(o[2], 0.35 + id * 0.08, peb * 0.65);
    o[3] = cl(n * 0.5 + fine * 0.15 + peb * 0.5 - rut * 0.25);
  }),
  rock: () => make('rock', 512, (u, v, o) => {
    const n = fbm(u, v, 4, 6, 7), r = 1 - Math.abs(fbm(u, v, 6, 5, 8) * 2 - 1), r2 = 1 - Math.abs(fbm(u, v, 20, 4, 18) * 2 - 1);
    const [f1, f2] = cell(u, v, 9, 9), crack = sstep(0.035, 0.0, f2 - f1) * (0.5 + n);
    const strata = Math.sin((v + n * 0.3) * Math.PI * 2 * 11) * 0.5 + 0.5, fine = fbm(u, v, 64, 3, 19);
    let g = 0.34 + n * 0.2 + strata * 0.07 + r * 0.09 + r2 * 0.05 + fine * 0.04 - crack * 0.2;
    // mineral tint: warm iron staining in some bands, cool blue-grey elsewhere
    const warm = sstep(0.5, 0.75, fbm(u, v, 5, 4, 20)), lichen = sstep(0.64, 0.78, fbm(u, v, 9, 4, 10)), moss = sstep(0.7, 0.85, fbm(u, v, 7, 4, 21)) * (1 - r);
    o[0] = g * mix(0.98, 1.1, warm); o[1] = g * mix(1.0, 0.98, warm); o[2] = g * mix(1.03, 0.86, warm);
    o[0] = mix(o[0], 0.5, lichen * 0.4); o[1] = mix(o[1], 0.52, lichen * 0.4); o[2] = mix(o[2], 0.36, lichen * 0.4);
    o[0] = mix(o[0], 0.2, moss * 0.55); o[1] = mix(o[1], 0.3, moss * 0.55); o[2] = mix(o[2], 0.14, moss * 0.55);
    o[3] = cl(n * 0.45 + r * 0.3 + r2 * 0.15 + strata * 0.1 - crack * 0.6);
  }),
  snow: () => make('snow', 256, (u, v, o) => {
    const n = fbm(u, v, 4, 5, 11), f = fbm(u, v, 32, 3, 12);
    o[0] = 0.86 + n * 0.1; o[1] = 0.9 + n * 0.08; o[2] = 0.97 + n * 0.03; o[3] = n * 0.6 + f * 0.4;
  }),
  sand: () => make('sand', 256, (u, v, o) => {
    const n = fbm(u, v, 4, 4, 13), rip = Math.sin((v * 12 + fbm(u, v, 4, 3, 14) * 3) * Math.PI * 2) * 0.5 + 0.5, f = fbm(u, v, 64, 2, 15);
    o[0] = 0.72 + n * 0.1 + f * 0.06; o[1] = 0.64 + n * 0.09 + f * 0.05; o[2] = 0.46 + n * 0.06 + f * 0.04; o[3] = rip * 0.5 + f * 0.5;
  }),
  planks: () => make('planks', 1024, (u, v, o) => {
    const boards = 8, bu = u * boards, bi = Math.floor(bu), fu = bu - bi;
    const id = h2(bi, 0, 21), id2 = h2(bi, 3, 27), seam = sstep(0.045, 0.0, Math.min(fu, 1 - fu));
    // long wavy grain that bends around the occasional knot
    const kv = (v + id * 0.7) % 1, kd = Math.hypot((fu - 0.25 - id2 * 0.5) * 0.9, (kv - 0.5) * 5), knot = id > 0.55 ? sstep(0.16, 0.0, kd) : 0, bend = id > 0.55 ? sstep(0.6, 0.1, kd) : 0;
    const grain = fbm2(u + bend * 0.012 * Math.sin(kv * 30), v + id, 96, 4, 4, 22), fine = fbm2(u, v + id2, 192, 12, 2, 24);
    const cross = Math.floor(v * 2 + id * 2) % 2 === 0 ? sstep(0.01, 0, Math.abs(((v * 2 + id * 2) % 1))) : 0;
    const weather = fbm(u, v, 5, 4, 25);
    let w = 0.4 + id * 0.08 + (grain - 0.5) * 0.1 + (fine - 0.5) * 0.03 - knot * 0.16;
    w *= 1 - seam * 0.55 - cross * 0.4;
    // each board has its own tone; weathering greys the wood in patches
    const grey = sstep(0.5, 0.8, weather) * 0.55;
    o[0] = mix(w * (1.04 + id2 * 0.06), w * 0.92, grey); o[1] = mix(w * (0.84 + id2 * 0.03), w * 0.9, grey); o[2] = mix(w * (0.64 - id2 * 0.04), w * 0.86, grey);
    // iron nail heads near the board ends
    const nv = (v * 2 + id * 2) % 1, nail = sstep(0.05, 0.03, Math.hypot((fu - 0.5) * 0.6, (Math.min(nv, 1 - nv) - 0.04) * 4));
    o[0] = mix(o[0], 0.16, nail * 0.8); o[1] = mix(o[1], 0.15, nail * 0.8); o[2] = mix(o[2], 0.15, nail * 0.8);
    o[3] = cl(0.62 + (grain - 0.5) * 0.3 - seam * 0.85 - cross * 0.5 - knot * 0.25 + nail * 0.3);
  }),
  stone: () => make('stone', 512, (u, v, o) => {
    const rows = 6, rv = v * rows, ri = Math.floor(rv), fv = rv - ri;
    const off = h2(ri, 1, 31) * 0.8, cols = 4, cu = u * cols + off, ci = Math.floor(cu), fu = cu - ci;
    const id = h2(mod(ci, cols), ri, 32), id2 = h2(mod(ci, cols), ri, 37);
    const edge = Math.min(fu, 1 - fu) * 0.9, edgev = Math.min(fv, 1 - fv);
    const e = Math.min(edge * (cols / rows) * 1.6, edgev) + (fbm(u, v, 16, 3, 33) - 0.5) * 0.07;
    const mortar = sstep(0.05, 0.02, e);
    const n = fbm(u, v, 14, 4, 34), pit = sstep(0.68, 0.8, fbm(u, v, 40, 3, 35));
    const g = 0.37 + id * 0.17 + n * 0.14 - pit * 0.07;
    // some blocks are warmer sandstone, and moss creeps along the lower joints
    const moss = sstep(0.62, 0.8, fbm(u, v, 6, 4, 36)) * sstep(0.35, 0.0, fv) * 0.7;
    o[0] = mix(g * (1.0 + id2 * 0.08), 0.5, mortar); o[1] = mix(g * 0.98, 0.48, mortar); o[2] = mix(g * (0.95 - id2 * 0.08), 0.43, mortar);
    o[0] = mix(o[0], 0.2, moss); o[1] = mix(o[1], 0.3, moss); o[2] = mix(o[2], 0.14, moss);
    o[3] = cl(mix(0.55 + sstep(0, 0.2, e) * 0.35 + n * 0.1 - pit * 0.15, 0.05, mortar));
  }),
  shingles: () => make('shingles', 512, (u, v, o) => {
    const rows = 12, rv = v * rows, ri = Math.floor(rv), fv = rv - ri;
    const cols = 10, cu = u * cols + (ri % 2) * 0.5, ci = Math.floor(cu), fu = cu - ci;
    const id = h2(mod(ci, cols), mod(ri, rows), 41), id2 = h2(mod(ci, cols), mod(ri, rows), 47);
    const gap = sstep(0.06, 0.0, Math.min(fu, 1 - fu));
    const n = fbm2(u, v, 48, 12, 3, 42);
    const shade = 0.55 + fv * 0.45;
    const g = (0.3 + id * 0.13 + n * 0.1) * shade * (1 - gap * 0.6) * (id2 > 0.92 ? 0.7 : 1);     // the odd dark, damp shingle
    const moss = sstep(0.66, 0.82, fbm(u, v, 5, 4, 43)) * 0.6;
    o[0] = mix(g * 1.1, 0.2, moss); o[1] = mix(g * 0.85, 0.3, moss); o[2] = mix(g * 0.7, 0.14, moss);
    o[3] = cl(fv * 0.8 + n * 0.2 - gap * 0.6);
  }),
  bark: () => make('bark', 256, (u, v, o) => {
    const ridges = fbm2(u, v, 24, 3, 4, 51), fine = fbm(u, v, 32, 3, 52);
    const r = sstep(0.35, 0.65, ridges);
    const g = 0.18 + r * 0.16 + fine * 0.08;
    o[0] = g * 1.2; o[1] = g * 0.95; o[2] = g * 0.75; o[3] = r * 0.8 + fine * 0.2;
  }),
  foliage: () => make('foliage', 256, (u, v, o) => {
    const [f1, f2, id] = cell(u, v, 20, 61), n = fbm(u, v, 8, 4, 62);
    const leaf = sstep(0.55, 0.15, f1), edge = sstep(0.0, 0.1, f2 - f1);
    const g = (0.35 + id * 0.35) * leaf * edge + 0.08;
    o[0] = g * 0.55 + n * 0.05; o[1] = g * 0.85 + n * 0.08; o[2] = g * 0.42; o[3] = leaf * edge * 0.8 + n * 0.2;
  }),
  needles: () => make('needles', 256, (u, v, o) => {
    const s = fbm2(u, v, 64, 8, 3, 71), d = fbm(u, v, 8, 4, 72);
    const t = sstep(0.4, 0.7, s) * 0.7 + d * 0.3;
    o[0] = 0.1 + t * 0.2; o[1] = 0.2 + t * 0.32; o[2] = 0.12 + t * 0.16; o[3] = t;
  }),
  cloth: () => make('cloth', 256, (u, v, o) => {
    const w = (Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64)) * 0.5 + 0.5, n = fbm(u, v, 8, 4, 81), f = fbm(u, v, 64, 2, 82);
    const g = 0.72 + w * 0.12 + n * 0.12 + f * 0.06;
    o[0] = g; o[1] = g; o[2] = g; o[3] = w * 0.5 + n * 0.3 + f * 0.2;
  }),
  leather: () => make('leather', 256, (u, v, o) => {
    const [f1, f2] = cell(u, v, 24, 91), n = fbm(u, v, 8, 4, 92);
    const crease = sstep(0.08, 0, f2 - f1), g = 0.72 + n * 0.22 - crease * 0.18;
    o[0] = g; o[1] = g; o[2] = g; o[3] = 0.7 - crease * 0.6 + n * 0.2;
  }),
  fur: () => make('fur', 256, (u, v, o) => {
    const s = fbm2(u, v, 96, 12, 3, 101), n = fbm(u, v, 8, 3, 102);
    const g = 0.55 + s * 0.4 + n * 0.15; o[0] = g; o[1] = g; o[2] = g; o[3] = s;
  }),
  metal: () => make('metal', 256, (u, v, o) => {
    const s = fbm2(u, v, 4, 128, 3, 111), n = fbm(u, v, 8, 3, 112);
    const g = 0.75 + s * 0.15 + n * 0.1; o[0] = g; o[1] = g; o[2] = g; o[3] = s * 0.5;
  }),
  bone: () => make('bone', 256, (u, v, o) => {
    const n = fbm(u, v, 8, 5, 121), [f1, f2] = cell(u, v, 10, 122), c = sstep(0.05, 0, f2 - f1);
    const g = 0.78 + n * 0.15 - c * 0.2; o[0] = g; o[1] = g * 0.95; o[2] = g * 0.82; o[3] = n * 0.7 - c * 0.4 + 0.3;
  }),
};

export function waterNormal() {
  if (cache.waterN) return cache.waterN;
  const size = 256, hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) hgt[y * size + x] = fbm(x / size, y / size, 8, 5, 131);
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = hgt[y * size + (x + 1) % size] - hgt[y * size + (x - 1 + size) % size];
    const hy = hgt[((y + 1) % size) * size + x] - hgt[((y - 1 + size) % size) * size + x];
    const nx = -hx * 6, ny = -hy * 6, nz = 1, l = Math.hypot(nx, ny, nz), k = (y * size + x) * 4;
    d[k] = (nx / l * 0.5 + 0.5) * 255; d[k + 1] = (ny / l * 0.5 + 0.5) * 255; d[k + 2] = (nz / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return (cache.waterN = t);
}

export function cloudTexture() {
  if (cache.clouds) return cache.clouds;
  const size = 512, d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x / size, y / size, 4, 6, 141), a = sstep(0.48, 0.75, n), k = (y * size + x) * 4;
    const g = 230 + n * 25; d[k] = g; d[k + 1] = g; d[k + 2] = g + 5; d[k + 3] = a * 235;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return (cache.clouds = t);
}

// ------------------------------------------------------------------ shader snippets
const TRI_VERT_DECL = 'varying vec3 vWPos; varying vec3 vWNorm;';
const TRI_VERT = `
  vec4 twp = vec4(transformed, 1.0); vec3 twn = objectNormal;
  #ifdef USE_INSTANCING
    twp = instanceMatrix * twp; twn = mat3(instanceMatrix) * twn;
  #endif
  twp = modelMatrix * twp; vWPos = twp.xyz; vWNorm = normalize(mat3(modelMatrix) * twn);`;
export const BUMP_FN = `
vec3 dBump(vec3 n, float h, float k) {
  vec2 dH = vec2(dFdx(h), dFdy(h)) * k;
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}`;

// Triplanar world-space textured standard material (for scenery: no UV stretching).
const triCache = new Map();
export function triMat(kind, color = 0xffffff, o = {}) {
  const key = kind + color + JSON.stringify(o);
  if (triCache.has(key)) return triCache.get(key);
  const tex = TEX[kind]().map;
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.roughness ?? 0.92, metalness: o.metalness ?? 0, emissive: o.emissive ?? 0, side: o.side ?? THREE.FrontSide });
  const scale = o.scale ?? 0.35, bump = o.bump ?? 1.2;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.triMap = { value: tex }; sh.uniforms.triScale = { value: scale }; sh.uniforms.triBump = { value: bump };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + TRI_VERT_DECL)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + TRI_VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      ${TRI_VERT_DECL} uniform sampler2D triMap; uniform float triScale; uniform float triBump; ${BUMP_FN}
      vec4 triSample(vec3 p, vec3 n) {
        vec3 b = pow(abs(n), vec3(4.0)); b /= (b.x + b.y + b.z);
        return texture2D(triMap, p.zy * triScale) * b.x + texture2D(triMap, p.xz * triScale) * b.y + texture2D(triMap, p.xy * triScale) * b.z;
      }`)
      // a second, much larger sample breaks up the repeat on big walls and cliffs
      .replace('#include <map_fragment>', 'vec3 triN = normalize(vWNorm); vec4 triC = triSample(vWPos, triN); float triMacro = triSample(vWPos * 0.13 + 3.7, triN).g; diffuseColor.rgb *= triC.rgb * 1.6 * mix(0.8, 1.2, smoothstep(0.22, 0.5, triMacro));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = dBump(normal, triC.a, triBump * 0.55 * (1.0 - smoothstep(14.0, 70.0, length(vViewPosition))));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= mix(1.08, 0.82, triC.a);');
  };
  m.customProgramCacheKey = () => 'tri';
  triCache.set(key, m);
  return m;
}

// UV-mapped textured materials (characters, foliage, props)
const uvCache = new Map();
export function uvMat(kind, color = 0xffffff, o = {}) {
  const key = kind + color + JSON.stringify(o);
  if (uvCache.has(key)) return uvCache.get(key);
  const t = TEX[kind]();
  const map = o.repeat ? t.map.clone() : t.map, bump = o.repeat ? t.bump.clone() : t.bump;
  if (o.repeat) { map.repeat.set(o.repeat, o.repeat); bump.repeat.set(o.repeat, o.repeat); map.needsUpdate = bump.needsUpdate = true; }
  const m = new THREE.MeshStandardMaterial({ color, map, bumpMap: bump, bumpScale: o.bump ?? 1.5, roughness: o.roughness ?? 0.9, metalness: o.metalness ?? 0,
    emissive: o.emissive ?? 0, emissiveIntensity: o.ei ?? 1, side: o.side ?? THREE.FrontSide, vertexColors: !!o.vertexColors });
  uvCache.set(key, m);
  return m;
}

export function swordMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xc8ccd2, map: TEX.metal().map, roughness: 0.28, metalness: 0.9 });
}
