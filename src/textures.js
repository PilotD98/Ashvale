// Procedural, tileable textures generated at load time (no image files needed), each with a tangent-space
// normal map derived from its height channel, plus the materials that use them: triplanar world-space
// mapping (whiteout-blended normals) for static scenery, UV-mapped cloth/leather/fur/metal for characters,
// and the scene-wide atmosphere (height fog and sun in-scatter) that every material shares.
import * as THREE from 'three';
import { LOWQ, HIGHQ } from './quality.js';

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
const ANISO = LOWQ ? 4 : HIGHQ ? 16 : 8;
function dataTex(data, w, h, srgb, aniso = ANISO) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
// fn(u, v, o) writes o[0..2] = sRGB colour, o[3] = height and (for cut-out textures) o[4] = alpha.
// Returns { map, nrm }: map = colour with height (or alpha, with opt.alpha) in A; nrm = tangent-space
// normal map built from the height field (opt.relief scales its strength) with height in A.
// A little cavity shading is baked into the colour so crevices stay dark where the light model has no AO.
function make(name, size, fn, opt = {}) {
  if (cache[name]) return cache[name];
  const w = Array.isArray(size) ? size[0] : size, h = Array.isArray(size) ? size[1] : size;
  const data = new Uint8Array(w * h * 4), nd = new Uint8Array(w * h * 4), hgt = new Float32Array(w * h), out = [0, 0, 0, 0, 1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    out[4] = 1; fn(x / w, y / h, out);
    const i = y * w + x, k = i * 4;
    data[k] = cl(out[0]) * 255; data[k + 1] = cl(out[1]) * 255; data[k + 2] = cl(out[2]) * 255;
    hgt[i] = cl(out[3]); data[k + 3] = (opt.alpha ? cl(out[4]) : hgt[i]) * 255;
  }
  const ks = (opt.relief ?? 1) * w / 85, ao = opt.ao ?? 0.9;
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, y3m = ((y - 3 + h) % h) * w, y3p = ((y + 3) % h) * w, y0 = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w, i = y0 + x, k = i * 4;
      // Sobel gradient of the height field
      const gx = (hgt[ym + xp] + 2 * hgt[y0 + xp] + hgt[yp + xp] - hgt[ym + xm] - 2 * hgt[y0 + xm] - hgt[yp + xm]) * 0.25;
      const gy = (hgt[yp + xm] + 2 * hgt[yp + x] + hgt[yp + xp] - hgt[ym + xm] - 2 * hgt[ym + x] - hgt[ym + xp]) * 0.25;
      const nx = -gx * ks, ny = -gy * ks, l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nd[k] = (nx * l * 0.5 + 0.5) * 255; nd[k + 1] = (ny * l * 0.5 + 0.5) * 255; nd[k + 2] = (l * 0.5 + 0.5) * 255; nd[k + 3] = hgt[i] * 255;
      if (ao) {
        const cav = hgt[i] - 0.25 * (hgt[y0 + (x + 3) % w] + hgt[y0 + (x - 3 + w) % w] + hgt[y3m + x] + hgt[y3p + x]);
        const f = Math.max(0.7, Math.min(1.1, 1 + cav * ao));
        data[k] = Math.min(255, data[k] * f); data[k + 1] = Math.min(255, data[k + 1] * f); data[k + 2] = Math.min(255, data[k + 2] * f);
      }
    }
  }
  return (cache[name] = { map: dataTex(data, w, h, true), nrm: dataTex(nd, w, h, false) });
}

// two textures side by side in one atlas (left half | right half), so a tree is a single draw call
const atlas = (left, right) => (u, v, o) => (u < 0.5 ? left(u * 2, v, o) : right(u * 2 - 1, v, o));
// bark: tone 0 = rough brown conifer/oak bark, tone 1 = chalk-white birch with dark scars
const barkFn = (tone) => (u, v, o) => {
  const ridges = fbm2(u, v, 20, 3, 4, 51), fine = fbm(u, v, 32, 3, 52), plate = fbm2(u, v, 8, 6, 3, 53);
  if (tone === 1) {
    const band = sstep(0.6, 0.68, fbm2(u, v, 3, 36, 3, 54)), scar = sstep(0.68, 0.78, fbm(u, v, 5, 3, 55));
    const g = 0.8 + fine * 0.12 - band * 0.5 - scar * 0.58;
    o[0] = g; o[1] = g * 0.98; o[2] = g * 0.93; o[3] = cl(0.6 - band * 0.3 - scar * 0.4 + fine * 0.15);
  } else {
    const r = sstep(0.34, 0.62, ridges), fis = sstep(0.42, 0.3, ridges);
    const g = 0.15 + r * 0.17 + fine * 0.07 + plate * 0.06 - fis * 0.06;
    const moss = sstep(0.66, 0.8, fbm(u, v, 4, 4, 56)) * 0.5;
    o[0] = mix(g * 1.2, 0.17, moss); o[1] = mix(g * 0.95, 0.24, moss); o[2] = mix(g * 0.75, 0.1, moss); o[3] = cl(r * 0.8 + fine * 0.2);
  }
  o[4] = 1;
};
// a spruce bough seen from outside: needle sprays hanging down (v = 1 at the branch, 0 at the tips) with a ragged cut-out fringe
const boughFn = (u, v, o) => {
  const spr = fbm2(u, v, 40, 3, 3, 71), d = fbm(u, v, 8, 4, 72), twig = fbm2(u, v, 12, 2, 3, 73);
  const t = sstep(0.35, 0.7, spr) * 0.65 + d * 0.35, tip = sstep(0.5, 0.0, v), inner = 1 - sstep(0.6, 1.0, v) * 0.4;
  o[0] = (0.1 + t * 0.17 + tip * 0.07) * inner; o[1] = (0.2 + t * 0.3 + tip * 0.12) * inner; o[2] = (0.11 + t * 0.13 + tip * 0.03) * inner;
  const len = 0.06 + twig * 0.8 * (0.55 + 0.45 * fbm(u, 0.3, 6, 2, 74));
  const gap = sstep(0.36, 0.5, fbm2(u, v, 28, 2, 2, 75));
  o[3] = t; o[4] = sstep(len - 0.05, len + 0.03, v) * mix(gap, 1, sstep(0.3, 0.65, v));
};
// a mass of small leaves with gaps between them
const leavesFn = (r, g, b) => (u, v, o) => {
  const [f1, f2, id] = cell(u, v, 14, 61), n = fbm(u, v, 6, 4, 62), [g1] = cell(u, v, 31, 63);
  const leaf = sstep(0.46, 0.26, f1), edge = sstep(0.0, 0.1, f2 - f1), small = sstep(0.38, 0.2, g1);
  const m = Math.max(leaf * edge, small * 0.75), c = (0.36 + id * 0.34 + n * 0.14) * (0.6 + 0.4 * m);
  o[0] = c * 0.6 * r; o[1] = c * 0.92 * g; o[2] = c * 0.36 * b;
  o[3] = cl(m * 0.8 + n * 0.2); o[4] = sstep(0.3, 0.45, m + (n - 0.5) * 0.3);
};

// RGB in 0..1 (sRGB), o[3] = height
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
    const n = fbm(u, v, 6, 5, 4), [f1, , id] = cell(u, v, 40, 5), peb = sstep(0.4, 0.2, f1) * (id > 0.9 ? 1 : 0) * sstep(0.45, 0.6, n);
    const fine = fbm(u, v, 48, 3, 6), rut = sstep(0.55, 0.8, fbm2(u, v, 3, 24, 3, 7));
    o[0] = 0.31 + n * 0.17 + fine * 0.05; o[1] = 0.235 + n * 0.125 + fine * 0.04; o[2] = 0.155 + n * 0.085 + fine * 0.03;
    o[0] *= 1 - rut * 0.16; o[1] *= 1 - rut * 0.16; o[2] *= 1 - rut * 0.14;                      // cart ruts and puddled low spots
    o[0] = mix(o[0], 0.4 + id * 0.1, peb * 0.5); o[1] = mix(o[1], 0.36 + id * 0.09, peb * 0.5); o[2] = mix(o[2], 0.31 + id * 0.07, peb * 0.5);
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
  bark: () => make('bark', 256, barkFn(0)),
  plaster: () => make('plaster', 512, (u, v, o) => {
    const n = fbm(u, v, 4, 5, 201), trowel = fbm2(u, v, 6, 20, 4, 202), fine = fbm(u, v, 48, 3, 203);
    const [f1, f2] = cell(u, v, 7, 204), crack = sstep(0.03, 0.0, f2 - f1) * sstep(0.45, 0.7, fbm(u, v, 5, 3, 205));
    const patch = sstep(0.7, 0.78, fbm(u, v, 4, 4, 206));             // daub fallen away: the woven wattle shows through
    const stain = sstep(0.45, 0.85, fbm2(u, v, 14, 2, 3, 207)) * 0.5;   // rain streaks run down the wall
    const g = 0.74 + n * 0.14 + (trowel - 0.5) * 0.08 + fine * 0.04 - crack * 0.3 - stain * 0.14;
    const wat = fbm2(u, v, 4, 48, 3, 208);
    o[0] = mix(g, 0.36 + wat * 0.16, patch); o[1] = mix(g * 0.95, 0.27 + wat * 0.12, patch); o[2] = mix(g * 0.84, 0.17 + wat * 0.08, patch);
    o[3] = cl(mix(0.6 + n * 0.2 + (trowel - 0.5) * 0.25 + fine * 0.08 - crack * 0.5, 0.2 + sstep(0.4, 0.6, wat) * 0.25, patch));
  }),
  // reed thatch laid in overlapping courses; v runs down the roof slope
  thatch: () => make('thatch', 512, (u, v, o) => {
    const t = v * 3 + (fbm(u, v, 24, 3, 211) - 0.5) * 0.3, fv = t - Math.floor(t);
    const reed = fbm2(u, v, 160, 3, 3, 212), reed2 = fbm2(u, v, 48, 2, 3, 213), n = fbm(u, v, 5, 4, 214);
    const butt = sstep(0.8, 1.0, fv), sh = sstep(0.0, 0.14, fv);
    const g = (0.42 + reed * 0.2 + reed2 * 0.1 + n * 0.1) * (0.55 + 0.45 * sh) * (1 + butt * 0.14);
    const old = sstep(0.5, 0.8, fbm(u, v, 4, 4, 215)), moss = sstep(0.7, 0.84, fbm(u, v, 6, 4, 216)) * 0.5;
    o[0] = mix(g * mix(1.14, 0.8, old), 0.2, moss); o[1] = mix(g * mix(0.93, 0.74, old), 0.29, moss); o[2] = mix(g * mix(0.5, 0.6, old), 0.12, moss);
    o[3] = cl(0.2 + fv * 0.6 + (reed - 0.5) * 0.3 + reed2 * 0.1);
  }, { relief: 1.3 }),
  conifer: () => make('conifer', [512, 256], atlas(barkFn(0), boughFn), { alpha: true, ao: 0 }),
  broadleaf: () => make('broadleaf', [512, 256], atlas(barkFn(0), leavesFn(1, 1, 1)), { alpha: true, ao: 0 }),
  birch: () => make('birch', [512, 256], atlas(barkFn(1), leavesFn(1.25, 1.08, 0.7)), { alpha: true, ao: 0 }),
  // one arching fern frond: stem up the middle (v), leaflets either side
  fern: () => make('fern', 128, (u, v, o) => {
    const x = Math.abs(u - 0.5), wd = 0.46 * Math.pow(Math.sin(Math.PI * cl(v * 0.96 + 0.03)), 0.7) * (1 - v * 0.35);
    const pin = (v * 13 + x * 2.6) % 1, leaflet = sstep(0.0, 0.18, pin) * sstep(0.85, 0.6, pin);
    const a = Math.max(sstep(0.035, 0.02, x), (x < wd * (0.5 + 0.5 * leaflet) ? 1 : 0) * (leaflet > 0.15 ? 1 : 0));
    const n = fbm(u, v, 8, 3, 221), c = 0.3 + n * 0.25 + (1 - x / 0.5) * 0.12;
    o[0] = c * 0.5; o[1] = c * 0.9; o[2] = c * 0.3; o[3] = leaflet * 0.6 + n * 0.3; o[4] = a * (v > 0.03 ? 1 : 0);
  }, { alpha: true, ao: 0 }),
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

function normalFromHeight(hgt, size, k, extra) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = hgt[y * size + (x + 1) % size] - hgt[y * size + (x - 1 + size) % size];
    const hy = hgt[((y + 1) % size) * size + x] - hgt[((y - 1 + size) % size) * size + x];
    const nx = -hx * k, ny = -hy * k, l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    if (extra) extra(d, i, x / size, y / size);
  }
  return d;
}
// wind ripples: rolling swell plus sharper wavelets (ridged noise), as a normal map
export function waterNormal() {
  if (cache.waterN) return cache.waterN;
  const size = 256, hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, r = 1 - Math.abs(fbm(u, v, 6, 4, 132) * 2 - 1);
    hgt[y * size + x] = fbm(u, v, 5, 5, 131) * 0.6 + r * r * 0.4;
  }
  return (cache.waterN = dataTex(normalFromHeight(hgt, size, 7), size, size, false, 4));
}
// cloud noise: R = large soft shapes, G = billowy detail, B = fine wisps
export function cloudTexture() {
  if (cache.clouds) return cache.clouds;
  const size = 512, d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, k = (y * size + x) * 4;
    d[k] = fbm(u, v, 4, 6, 141) * 255; d[k + 1] = (1 - Math.abs(fbm(u, v, 9, 5, 142) * 2 - 1)) * 255; d[k + 2] = fbm(u, v, 22, 4, 143) * 255; d[k + 3] = 255;
  }
  return (cache.clouds = dataTex(d, size, size, false, 1));
}
// shared detail texture: RG = fine grain normal for close-up relief, B and A = two soft noises for large-scale tone variation
export function detailTexture() {
  if (cache.detail) return cache.detail;
  const size = 256, hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, [f1] = cell(u, v, 26, 151);
    hgt[y * size + x] = fbm(u, v, 20, 4, 152) * 0.7 + cl(f1) * 0.3;
  }
  const d = normalFromHeight(hgt, size, 5, (d, i, u, v) => {
    d[i + 2] = sstep(0.28, 0.72, fbm(u, v, 3, 4, 153)) * 255; d[i + 3] = sstep(0.3, 0.7, fbm(u, v, 7, 4, 154)) * 255;
  });
  return (cache.detail = dataTex(d, size, size, false, 4));
}

// ------------------------------------------------------------------ shared uniforms and atmosphere
// One object per value, referenced by every material that needs it (world.js and weather.js write them).
export const GFX = {
  time: { value: 0 },
  wet: { value: 0 },                                      // 0..1: how rain-soaked outdoor surfaces are
  snow: { value: 52 },                                    // height of the snow line on scenery
  wind: { value: new THREE.Vector4(0.8, 0.6, 1, 0) },     // xy = wind direction over the ground (x, z), z = strength
  sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) },    // toward the sun or moon, world space
  sunCol: { value: new THREE.Color(1, 1, 1) },            // its colour times strength (leaf and grass translucency)
  shaft: { value: 0 },                                    // strength of sun shafts (0 at night and under cloud)
  fogP: { value: new Float32Array([0.05, 2, 0, 0]) },     // ground-fog falloff per metre, base height, ground-fog density, sun in-scatter
  fogSun: { value: new Float32Array([0, 1, 0]) },         // direction the in-scatter glow comes from
  fogSunCol: { value: new Float32Array([0, 0, 0]) },
};
// Fog for every material in the scene: the stock distance fog, plus a ground-fog layer that thins with
// height (so it pools in valleys and over water) and a warm glow in the haze toward the sun.
// The extra uniforms are typed arrays, which three shares by reference when it clones a material's
// uniforms, so one write per frame reaches every program. With all of them zero this is plain FogExp2.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogW = cameraPosition + mvPosition.xyz * mat3( viewMatrix );\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW;
  uniform vec4 gFogP; uniform vec3 gFogSun; uniform vec3 gFogSunCol;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    vec3 fRay = vFogW - cameraPosition; float fDist = length( fRay ); fRay /= max( fDist, 1e-4 );
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fDist * fDist );
    float fT = clamp( gFogP.x * fRay.y * fDist, -6.0, 30.0 );
    float fK = abs( fT ) > 0.001 ? ( 1.0 - exp( - fT ) ) / fT : 1.0;
    float fOd = gFogP.z * fDist * exp( clamp( - gFogP.x * ( cameraPosition.y - gFogP.y ), -20.0, 3.0 ) ) * fK;
    fogFactor = 1.0 - ( 1.0 - fogFactor ) * exp( - fOd );
    vec3 fCol = fogColor + gFogSunCol * ( pow( max( dot( fRay, gFogSun ), 0.0 ), 8.0 ) * gFogP.w );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fCol, fogFactor );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif
#endif`;
for (const k in THREE.ShaderLib) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.fogColor) { u.gFogP = { value: GFX.fogP.value }; u.gFogSun = { value: GFX.fogSun.value }; u.gFogSunCol = { value: GFX.fogSunCol.value }; }
}
// fog uniforms for a ShaderMaterial with fog: true
export const fogUniforms = () => ({ fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2 },
  gFogP: GFX.fogP, gFogSun: GFX.fogSun, gFogSunCol: GFX.fogSunCol });

// ------------------------------------------------------------------ shader snippets
const TRI_VERT_DECL = 'varying vec3 vWPos; varying vec3 vWNorm;';
const TRI_VERT = `
  vec4 twp = vec4(transformed, 1.0); vec3 twn = objectNormal;
  #ifdef USE_INSTANCING
    twp = instanceMatrix * twp; twn = mat3(instanceMatrix) * twn;
  #endif
  twp = modelMatrix * twp; vWPos = twp.xyz; vWNorm = normalize(mat3(modelMatrix) * twn);`;
// kept for other modules that still bump from a height value
export const BUMP_FN = `
vec3 dBump(vec3 n, float h, float k) {
  vec2 dH = vec2(dFdx(h), dFdy(h)) * k;
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}`;
// snow settling on up-facing surfaces above the snow line (inside the valley only) and rain wetness;
// expects wn (world normal), hgt (0..1 surface height), and writes diffuseColor / roughnessFactor
export const WEATHER_SURFACE = `
  float wsIn = step(abs(vWPos.x), 470.0) * step(abs(vWPos.z), 470.0);
  float wsSnow = smoothstep(gSnow, gSnow + 8.0, vWPos.y + hgt * 5.0) * smoothstep(0.3, 0.7, wn.y + hgt * 0.25) * wsIn;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), wsSnow * 0.92);
  roughnessFactor = mix(roughnessFactor, 0.6, wsSnow);
  float wsWet = gWet * (0.45 + 0.55 * smoothstep(0.0, 0.6, wn.y)) * (1.0 - wsSnow);
  diffuseColor.rgb *= 1.0 - 0.32 * wsWet;
  roughnessFactor = mix(roughnessFactor, 0.28, wsWet * 0.75);`;

// Triplanar world-space textured standard material (for scenery: no UV stretching), with
// whiteout-blended tangent-space normals from the texture's normal map and a fine detail normal up close.
const triCache = new Map();
export function triMat(kind, color = 0xffffff, o = {}) {
  const key = kind + color + JSON.stringify(o);
  if (triCache.has(key)) return triCache.get(key);
  const T = TEX[kind](), det = detailTexture();
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.roughness ?? 0.92, metalness: o.metalness ?? 0, emissive: o.emissive ?? 0, side: o.side ?? THREE.FrontSide });
  const scale = o.scale ?? 0.35, bump = o.bump ?? 1.2;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { triMap: { value: T.map }, triNrm: { value: T.nrm }, triScale: { value: scale }, triBump: { value: bump * 0.8 },
      gDetail: { value: det }, gWet: GFX.wet, gSnow: GFX.snow });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + TRI_VERT_DECL)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + TRI_VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      ${TRI_VERT_DECL} uniform sampler2D triMap, triNrm, gDetail; uniform float triScale, triBump, gWet, gSnow;`)
      .replace('#include <map_fragment>', `
        vec3 triN = normalize(vWNorm);
        vec3 triB = pow(abs(triN), vec3(4.0)); triB /= (triB.x + triB.y + triB.z);
        vec2 tuX = vWPos.zy * triScale, tuY = vWPos.xz * triScale, tuZ = vWPos.xy * triScale;
        vec4 triC = texture2D(triMap, tuX) * triB.x + texture2D(triMap, tuY) * triB.y + texture2D(triMap, tuZ) * triB.z;
        ${LOWQ ? 'diffuseColor.rgb *= triC.rgb * 1.6;' : `
        // one soft, much larger noise breaks up the repeat on big walls and cliffs
        float triMacro = texture2D(gDetail, (vWPos.xz + vWPos.y * 0.7) * 0.023 + 0.37).b;
        diffuseColor.rgb *= triC.rgb * 1.6 * mix(0.78, 1.2, triMacro);`}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 nX = texture2D(triNrm, tuX).xyz * 2.0 - 1.0, nY = texture2D(triNrm, tuY).xyz * 2.0 - 1.0, nZ = texture2D(triNrm, tuZ).xyz * 2.0 - 1.0;
          ${LOWQ ? '' : `
          vec2 dn = (texture2D(gDetail, (tuX * triB.x + tuY * triB.y + tuZ * triB.z) * 6.1).rg * 2.0 - 1.0) * 0.45 * (1.0 - smoothstep(2.5, 12.0, length(vViewPosition)));
          nX.xy += dn; nY.xy += dn; nZ.xy += dn;`}
          nX = vec3(nX.xy * triBump + triN.zy, abs(nX.z) * triN.x);
          nY = vec3(nY.xy * triBump + triN.xz, abs(nY.z) * triN.y);
          nZ = vec3(nZ.xy * triBump + triN.xy, abs(nZ.z) * triN.z);
          vec3 wn = normalize(nX.zyx * triB.x + nY.xzy * triB.y + nZ.xyz * triB.z);
          float hgt = triC.a;
          roughnessFactor *= mix(1.08, 0.82, hgt);
          ${WEATHER_SURFACE}
          #ifdef DOUBLE_SIDED
            wn *= faceDirection;
          #endif
          normal = normalize(mat3(viewMatrix) * wn);
        }`);
  };
  m.customProgramCacheKey = () => 'tri2';
  triCache.set(key, m);
  return m;
}

// UV-mapped textured materials (characters, foliage, props) with the texture's normal map
const uvCache = new Map();
export function uvMat(kind, color = 0xffffff, o = {}) {
  const key = kind + color + JSON.stringify(o);
  if (uvCache.has(key)) return uvCache.get(key);
  const t = TEX[kind]();
  const map = o.repeat ? t.map.clone() : t.map, nrm = o.repeat ? t.nrm.clone() : t.nrm;
  if (o.repeat) { map.repeat.set(o.repeat, o.repeat); nrm.repeat.set(o.repeat, o.repeat); map.needsUpdate = nrm.needsUpdate = true; }
  const b = (o.bump ?? 1.5) * 0.6;
  const m = new THREE.MeshStandardMaterial({ color, map, normalMap: nrm, normalScale: new THREE.Vector2(b, b), roughness: o.roughness ?? 0.9, metalness: o.metalness ?? 0,
    emissive: o.emissive ?? 0, emissiveIntensity: o.ei ?? 1, side: o.side ?? THREE.FrontSide, vertexColors: !!o.vertexColors, alphaTest: o.alphaTest ?? 0 });
  uvCache.set(key, m);
  return m;
}

export function swordMaterial() {
  const t = TEX.metal();
  return new THREE.MeshStandardMaterial({ color: 0xc8ccd2, map: t.map, normalMap: t.nrm, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.28, metalness: 0.9 });
}
