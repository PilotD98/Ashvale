// Shared plumbing for the living-world modules (wildlife, townlife, companion, mount, activities):
// lasting interactables, timed buffs, passing time, a screen fade, extra keys, biome lookups and
// a small grid pathfinder for people walking through the villages.
import * as THREE from 'three';
import { registerKey, bindAction } from './keys.js';
import { G } from './state.js';
import { LOCATIONS } from './data.js';
import { ground, pointBlocked } from './world.js';
import { on, emit, addStatProvider, registerHud, refreshStats } from './ext.js';
import { fbm, wrapAngle } from './util.js';

// ---------------------------------------------------------------- interactables that outlive a reset
// The core clears every 'custom' interactable on new game / load (world events own that kind), so ours are re-filed.
const its = [];
// Ours also stand aside for everything else: while the player is right next to a named NPC or another module's
// interactable (a clue, a chest, a board), life interactables are hidden, so they can never take the E key from a quest.
// it.hidden: optional () => bool for the thing's own reasons to be unavailable.
let crowdX = 1e9, crowdZ = 0, crowdN = -1, crowdV = false, crowdStamp = 0, stamp = 1;
function crowded() {
  const P = G.player; if (!P) return false;
  if (P.pos.x === crowdX && P.pos.z === crowdZ && crowdN === G.interactables.length + G.npcs.length && crowdStamp === stamp) return crowdV;
  crowdX = P.pos.x; crowdZ = P.pos.z; crowdN = G.interactables.length + G.npcs.length; crowdStamp = stamp; crowdV = false;
  for (const n of G.npcs) if (!n.lifeNPC && Math.abs(n.pos.x - crowdX) < 2.6 && Math.hypot(n.pos.x - crowdX, n.pos.z - crowdZ) < 2.6) { crowdV = true; return true; }
  for (const it of G.interactables) {
    if (it.life || Math.abs(it.pos.x - crowdX) > 3 || Math.hypot(it.pos.x - crowdX, it.pos.z - crowdZ) > 3) continue;
    if ((it.kind === 'custom' && it.gone) || (it.kind === 'chest' && G.flags.chests[it.id]) || (it.kind === 'herb' && G.flags.herbs[it.id]) || (it.kind === 'node' && G.flags.nodes[it.id] > 0)) continue;
    crowdV = true; return true;
  }
  return false;
}
on('tick', () => { stamp++; });
export function addIt(it) {
  it.kind = 'custom'; it.life = true;
  const hidden = it.hidden;
  Object.defineProperty(it, 'gone', { get() { return !!(hidden && hidden()) || crowded(); }, set() {}, configurable: true });
  its.push(it); if (!G.interactables.includes(it)) G.interactables.push(it); return it;
}
function pushIts() { for (const it of its) if (!G.interactables.includes(it)) G.interactables.push(it); }
on('newGame', pushIts); on('load', pushIts);

// ---------------------------------------------------------------- time
export const isNight = () => G.time >= 21.5 || G.time < 6;
export const isDay = () => G.time >= 6 && G.time < 18;
export const hoursUntil = (h) => ((h - G.time) % 24 + 24) % 24 || 24;
export function skipTime(hours) { G.time = ((G.time + hours) % 24 + 24) % 24; emit('timeSkip', hours); }
export const clock = () => { const h = Math.floor(G.time), m = Math.floor((G.time - h) * 60); return `${h}:${m < 10 ? '0' : ''}${m}`; };
export const enemiesNear = (r = 40) => { const P = G.player; for (const e of G.enemies) if (!e.dead && e.state === 'chase' && !e.def.wild && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < r) return true; return false; };

// ---------------------------------------------------------------- fade to black and back (sleep, sitting)
let fadeEl = null;
export function fade(text = '') {
  if (!fadeEl) {
    fadeEl = document.createElement('div');
    fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;display:flex;align-items:center;justify-content:center;color:#cfc4a8;font-size:22px;letter-spacing:3px;font-style:italic';
    document.body.appendChild(fadeEl);
  }
  fadeEl.textContent = text;
  fadeEl.style.transition = 'none'; fadeEl.style.opacity = 1; void fadeEl.offsetWidth;
  fadeEl.style.transition = 'opacity 1.4s'; setTimeout(() => { fadeEl.style.opacity = 0; }, 700);
}

// ---------------------------------------------------------------- timed buffs (food, rest)
// One buff per slot ('meal', 'rest'): a new one replaces the old. stats use the keys ext.js documents.
export const buffs = {};
export function setBuff(slot, name, seconds, stats) { buffs[slot] = { name, t: seconds, stats }; refreshStats(); }
export function clearBuffs() { for (const k in buffs) delete buffs[k]; refreshStats(); }
const sum = {};
addStatProvider(() => {
  for (const k in sum) delete sum[k];
  for (const slot in buffs) { const s = buffs[slot].stats; for (const k in s) { if (k.endsWith('Mul')) sum[k] = (sum[k] ?? 1) * s[k]; else sum[k] = (sum[k] || 0) + s[k]; } }
  return sum;
});
on('tick', (dt) => { for (const slot in buffs) { buffs[slot].t -= dt; if (buffs[slot].t <= 0) delete buffs[slot]; } });
on('newGame', clearBuffs);
on('save', (d) => { (d.life || (d.life = {})).buffs = buffs; });
on('load', (d) => { clearBuffs(); const b = d.life && d.life.buffs; if (b) for (const k in b) if (b[k] && b[k].t > 0 && b[k].stats) buffs[k] = b[k]; refreshStats(); });
let buffEl = null, buffTxt = '';
registerHud(() => {
  if (!buffEl) {
    const hud = document.getElementById('hud'); if (!hud) return;
    buffEl = document.createElement('div');
    buffEl.style.cssText = 'position:absolute;left:22px;bottom:118px;color:#d8caa0;font-size:13px;text-shadow:0 1px 3px #000;letter-spacing:.5px;pointer-events:none;white-space:pre-line';
    hud.appendChild(buffEl);
  }
  let s = '';
  for (const slot in buffs) { const b = buffs[slot], t = Math.ceil(b.t); s += `${s ? '\n' : ''}${b.name}  ${Math.floor(t / 60)}:${t % 60 < 10 ? '0' : ''}${t % 60}`; }
  if (s !== buffTxt) { buffTxt = s; buffEl.textContent = s; }
});

// ---------------------------------------------------------------- extra keys
// Extra keys go through the shared key table (keys.js) so they can be rebound and show on the Controls screen.
export function onKey(code, fn, id, label) {
  registerKey({ id, group: 'World', label, def: [code] });
  bindAction(id, () => { if (G.ui || !G.running || !G.player || G.player.dead) return; fn(); });
}

// ---------------------------------------------------------------- where am I
export const forestAt = (x, z) => fbm(x * 0.012 + 3, z * 0.012 + 7, 3);   // the terrain's own forest mask: above 0.5 is woodland
export function inSettlement(x, z, pad = 14) {
  for (const k in LOCATIONS) { if (k === 'lake' || k === 'mire') continue; const L = LOCATIONS[k]; if (Math.hypot(x - L.x, z - L.z) < L.r + pad) return true; }
  return false;
}
// 'water' | 'shore' | 'mire' | 'town' | 'snow' | 'high' | 'forest' | 'meadow'
export function biomeAt(x, z) {
  const h = ground(x, z);
  if (h < -0.2) return 'water';
  if (Math.hypot(x + 290, z - 195) < 90) return 'mire';
  if (h < 0.9) return 'shore';
  if (inSettlement(x, z)) return 'town';
  if (h > 52) return 'snow';
  if (h > 26) return 'high';
  return forestAt(x, z) > 0.5 ? 'forest' : 'meadow';
}

// ---------------------------------------------------------------- pathfinding
// A* on a 1 m grid laid over the two end points (so only for walks inside a settlement, up to ~110 m).
// Cells are tested against the world's colliders when first touched; nothing is cached between calls
// because people and props move. Returns a flat [x0, z0, x1, z1, ...] list of waypoints, or null.
const NAV = 128, NN = NAV * NAV;
const gS = new Float32Array(NN), fS = new Float32Array(NN), from = new Int32Array(NN), st = new Uint8Array(NN), blk = new Int8Array(NN), heap = new Int32Array(NN * 4);
let hn = 0, ox = 0, oz = 0, navAvoid = null, sI = 0, sJ = 0, tI = 0, tJ = 0;
function hpush(n) { let i = hn++; heap[i] = n; while (i > 0) { const p = (i - 1) >> 1; if (fS[heap[p]] <= fS[n]) break; heap[i] = heap[p]; i = p; } heap[i] = n; }
function hpop() {
  const top = heap[0], n = heap[--hn]; let i = 0;
  for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && fS[heap[c + 1]] < fS[heap[c]]) c++; if (fS[heap[c]] >= fS[n]) break; heap[i] = heap[c]; i = c; }
  heap[i] = n; return top;
}
export const solid = (x, z) => { const y = ground(x, z); return y < 0.2 || pointBlocked(x, y + 0.4, z); };
function cellBlocked(i, j) {
  const k = j * NAV + i; if (blk[k] >= 0) return blk[k] === 1;
  const x = ox + i, z = oz + j;
  // near either end only the cell itself has to be free: people start and finish right beside walls and stalls
  const nearEnd = (Math.abs(i - sI) <= 2 && Math.abs(j - sJ) <= 2) || (Math.abs(i - tI) <= 2 && Math.abs(j - tJ) <= 2);
  let b = solid(x, z);
  if (!b && !nearEnd) {
    b = solid(x + 0.6, z) || solid(x - 0.6, z) || solid(x, z + 0.6) || solid(x, z - 0.6);
    if (!b && navAvoid) for (let a = 0; a < navAvoid.length; a++) { const o = navAvoid[a]; if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < o.r * o.r) { b = true; break; } }
  }
  blk[k] = b ? 1 : 0; return b;
}
function segClear(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.5);
  for (let s = 1; s < n; s++) { const t = s / n; if (cellBlocked(Math.round(ax + (bx - ax) * t - ox), Math.round(az + (bz - az) * t - oz))) return false; }
  return true;
}
export function findPath(ax, az, bx, bz, avoid = null) {
  const pad = 14, minx = Math.min(ax, bx) - pad, minz = Math.min(az, bz) - pad;
  if (Math.max(ax, bx) + pad - minx > NAV - 2 || Math.max(az, bz) + pad - minz > NAV - 2) return null;
  ox = Math.floor(minx); oz = Math.floor(minz); navAvoid = avoid;
  const w = Math.min(NAV, Math.ceil(Math.max(ax, bx) + pad - ox) + 1), h = Math.min(NAV, Math.ceil(Math.max(az, bz) + pad - oz) + 1);
  for (let j = 0; j < h; j++) { const r = j * NAV; st.fill(0, r, r + w); blk.fill(-1, r, r + w); }
  sI = Math.round(ax - ox); sJ = Math.round(az - oz); tI = Math.round(bx - ox); tJ = Math.round(bz - oz);
  const s = sJ * NAV + sI; blk[s] = 0; blk[tJ * NAV + tI] = 0;
  hn = 0; gS[s] = 0; fS[s] = Math.hypot(tI - sI, tJ - sJ); from[s] = -1; st[s] = 1; hpush(s);
  let end = -1, guard = 0;
  while (hn > 0 && guard++ < 9000) {
    const c = hpop(); if (st[c] === 2) continue; st[c] = 2;
    const ci = c % NAV, cj = (c - ci) / NAV;
    if (ci === tI && cj === tJ) { end = c; break; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const n = nj * NAV + ni; if (st[n] === 2 || cellBlocked(ni, nj)) continue;
      if (di && dj && (cellBlocked(ci + di, cj) || cellBlocked(ci, cj + dj))) continue;   // no cutting corners
      const g = gS[c] + (di && dj ? 1.414 : 1);
      if (st[n] === 1 && g >= gS[n]) continue;
      gS[n] = g; fS[n] = g + Math.hypot(tI - ni, tJ - nj); from[n] = c; st[n] = 1; hpush(n);
    }
  }
  if (end < 0) { navAvoid = null; return null; }
  // walk back, then pull the string tight so people cut straight across open ground
  const raw = [];
  for (let c = end; c >= 0; c = from[c]) { const ci = c % NAV; raw.push(ox + ci, oz + (c - ci) / NAV); }
  const pts = [];
  for (let k = raw.length - 2; k >= 0; k -= 2) pts.push(raw[k], raw[k + 1]);
  pts[0] = ax; pts[1] = az; pts[pts.length - 2] = bx; pts[pts.length - 1] = bz;
  const out = [pts[0], pts[1]];
  let a = 0;
  while (a < pts.length - 2) {
    let b = pts.length - 2;
    while (b > a + 2 && !segClear(pts[a], pts[a + 1], pts[b], pts[b + 1])) b -= 2;
    out.push(pts[b], pts[b + 1]); a = b;
  }
  navAvoid = null;
  return out;
}

// Step a walker { pos, yaw, path, pi } along its path. Returns true once the last point is reached.
// Works for big steps too (far-off people are advanced a few times a second).
export function walkPath(w, dt, speed) {
  let left = speed * dt; const p = w.path;
  while (left > 0 && w.pi < p.length) {
    const dx = p[w.pi] - w.pos.x, dz = p[w.pi + 1] - w.pos.z, d = Math.hypot(dx, dz);
    if (d <= left) { w.pos.x = p[w.pi]; w.pos.z = p[w.pi + 1]; left -= d; w.pi += 2; }
    else { w.pos.x += dx / d * left; w.pos.z += dz / d * left; const ty = Math.atan2(dx, dz); w.yaw = dt > 0.2 ? ty : w.yaw + wrapAngle(ty - w.yaw) * Math.min(1, dt * 9); left = 0; }
  }
  w.pos.y = ground(w.pos.x, w.pos.z);
  return w.pi >= p.length;
}

// a random element
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const V3 = THREE.Vector3;

window.__life = Object.assign(window.__life || {}, { solid, findPath, biomeAt, forestAt, buffs, setBuff, skipTime, addIt });
