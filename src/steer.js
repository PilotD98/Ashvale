// Steering for enemies on the ground. entities.js asks steer() where to walk this frame instead of
// heading straight for the target, so a chase gets round walls, door frames, trees and each other.
//
//   1. If the straight line is clear of colliders, walk it.
//   2. Otherwise plan a route and follow its waypoints. Inside an instance the route comes from the
//      waypoint graph the building kit records (room centres, both sides of every doorway, corridor
//      ends: instances.js `K.nav`); elsewhere, and for any leg of a graph route that is itself blocked,
//      it is a short A* search on a small grid laid over the colliders.
//   3. Feelers bend the final heading round anything close ahead, and neighbours in the same pack push
//      the heading apart so a pack fans out round the player instead of queueing on one spot.
//   4. An enemy that is trying to walk and getting nowhere is noticed within half a second: it replans
//      on the grid, and if that does not free it, sidesteps for a moment.
//
// Cost: only enemies that are chasing within NEAR metres of the player get any of this, plans are cached
// for about a second, and at most PLANS_PER_FRAME searches run in one frame (the rest keep their old
// plan, or walk straight with feelers, until their turn).
import { G } from './state.js';
import { circleBlocked } from './world.js';

export const NEAR = 55;
const PLANS_PER_FRAME = 2;
let frameId = 0, plansLeft = PLANS_PER_FRAME;
export const stats = { plans: 0, grid: 0, graph: 0, stuck: 0 };
export function steerFrame() { frameId++; plansLeft = PLANS_PER_FRAME; }

const navR = (e) => e.def.radius * 0.8 + 0.08;
// is the straight walk from a to b free for a body of radius r? (`skipEnd` leaves the last stretch unchecked:
// the target itself may be standing against a wall)
export function pathClear(ax, az, bx, bz, r, skipEnd = 0) {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), len = d - skipEnd;
  if (len <= 0.3) return true;
  const n = Math.ceil(len / 0.55);
  for (let i = 1; i <= n; i++) { const t = (i / n) * (len / d); if (circleBlocked(ax + dx * t, az + dz * t, r)) return false; }
  return true;
}

// ---------------------------------------------------------------- grid A*
const W = 64, CS = 0.8, NCELL = W * W;
const gCost = new Float32Array(NCELL), fCost = new Float32Array(NCELL), parent = new Int16Array(NCELL), stamp = new Uint16Array(NCELL), state = new Uint8Array(NCELL);
const heap = new Int16Array(NCELL * 2);
let heapN = 0, gen = 0;
function hpush(i) { let c = heapN++; heap[c] = i; while (c > 0) { const p = (c - 1) >> 1; if (fCost[heap[p]] <= fCost[heap[c]]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; } }
function hpop() {
  const top = heap[0]; heapN--;
  if (heapN > 0) {
    heap[0] = heap[heapN]; let c = 0;
    for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heapN && fCost[heap[l]] < fCost[heap[m]]) m = l; if (r < heapN && fCost[heap[r]] < fCost[heap[m]]) m = r; if (m === c) break; const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m; }
  }
  return top;
}
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
// state per cell this search: 0 unseen, 1 free, 2 blocked, 3 closed
// Returns a flat [x0, z0, x1, z1, ...] list of waypoints from (sx,sz) towards (gx,gz), or null when the two
// are too far apart for the grid. When the goal cannot be reached the route ends at the nearest point found.
export function gridPath(sx, sz, gx, gz, r) {
  if (Math.abs(gx - sx) > (W - 10) * CS || Math.abs(gz - sz) > (W - 10) * CS) return null;
  stats.grid++;
  if (++gen > 65000) { gen = 1; stamp.fill(0); }
  const ox = (sx + gx) / 2 - W * CS / 2, oz = (sz + gz) / 2 - W * CS / 2;
  const cellOf = (x, z) => Math.max(0, Math.min(W - 1, Math.floor((x - ox) / CS))) + Math.max(0, Math.min(W - 1, Math.floor((z - oz) / CS))) * W;
  const free = (i) => {
    if (stamp[i] !== gen) { stamp[i] = gen; gCost[i] = 1e9; state[i] = circleBlocked(ox + ((i % W) + 0.5) * CS, oz + (((i / W) | 0) + 0.5) * CS, r) ? 2 : 1; }
    return state[i] !== 2;
  };
  const s = cellOf(sx, sz), g = cellOf(gx, gz), gcx = g % W, gcz = (g / W) | 0;
  free(s); state[s] = 1; free(g);
  const h = (i) => { const dx = Math.abs((i % W) - gcx), dz = Math.abs(((i / W) | 0) - gcz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  heapN = 0; gCost[s] = 0; fCost[s] = h(s); parent[s] = -1; hpush(s);
  let best = s, bestH = h(s), end = -1, iter = 0;
  while (heapN > 0 && iter++ < 2600) {
    const c = hpop();
    if (state[c] === 3) continue;
    state[c] = 3;
    const hc = h(c);
    if (hc < bestH) { bestH = hc; best = c; }
    if (hc <= 1.01) { end = c; break; }
    const cx = c % W, cz = (c / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + NB[k][0], nz = cz + NB[k][1];
      if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
      const n = nx + nz * W;
      if (!free(n) || state[n] === 3) continue;
      if (k >= 4 && (!free(cx + NB[k][0] + cz * W) || !free(cx + nz * W))) continue;   // no cutting corners
      const ng = gCost[c] + NB[k][2];
      if (ng < gCost[n]) { gCost[n] = ng; fCost[n] = ng + h(n); parent[n] = c; hpush(n); }
    }
  }
  if (end < 0) end = best;
  if (end === s) return null;
  // walk back, then drop every waypoint the body can skip in a straight line
  const cells = [];
  for (let c = end; c !== -1 && cells.length < 400; c = parent[c]) cells.push(c);
  cells.reverse();
  const px = (i) => ox + ((cells[i] % W) + 0.5) * CS, pz = (i) => oz + (((cells[i] / W) | 0) + 0.5) * CS;
  const out = [];
  let ax = sx, az = sz, i = 1;
  while (i < cells.length) {
    let j = Math.min(cells.length - 1, i + 24);
    while (j > i && !pathClear(ax, az, px(j), pz(j), r)) j -= j - i > 4 ? 3 : 1;
    ax = px(j); az = pz(j); out.push(ax, az); i = j + 1;
  }
  if (bestH <= 1.01 || end !== best) out.push(gx, gz);
  return out;
}

// ---------------------------------------------------------------- waypoint graph (instances)
const dist = [], prev = [], done = [];
function nearestNode(nav, x, z, r) {
  // the closest few nodes, nearest first; take the first one the body can walk straight to
  let b = -1, b2 = -1, b3 = -1, d1 = 1e9, d2 = 1e9, d3 = 1e9;
  for (let i = 0; i < nav.nodes.length; i++) {
    const n = nav.nodes[i], d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < d1) { b3 = b2; d3 = d2; b2 = b; d2 = d1; b = i; d1 = d; } else if (d < d2) { b3 = b2; d3 = d2; b2 = i; d2 = d; } else if (d < d3) { b3 = i; d3 = d; }
  }
  for (const i of [b, b2, b3]) if (i >= 0 && pathClear(x, z, nav.nodes[i].x, nav.nodes[i].z, r, 0.4)) return i;
  return b;
}
export function graphPath(nav, sx, sz, gx, gz, r) {
  const N = nav.nodes.length; if (!N) return null;
  stats.graph++;
  const a = nearestNode(nav, sx, sz, r), b = nearestNode(nav, gx, gz, r);
  if (a < 0 || b < 0) return null;
  for (let i = 0; i < N; i++) { dist[i] = 1e9; prev[i] = -1; done[i] = false; }
  dist[a] = 0;
  for (let it = 0; it < N; it++) {
    let u = -1, du = 1e9;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < du) { du = dist[i]; u = i; }
    if (u < 0 || u === b) break;
    done[u] = true;
    const nu = nav.nodes[u];
    for (const v of nav.edges[u]) { const nv = nav.nodes[v], w = Math.hypot(nu.x - nv.x, nu.z - nv.z); if (du + w < dist[v]) { dist[v] = du + w; prev[v] = u; } }
  }
  if (dist[b] >= 1e9) return null;
  const ids = [];
  for (let c = b; c !== -1; c = prev[c]) ids.push(c);
  ids.reverse();
  // start from the furthest node of the route that can be walked to directly
  let first = 0;
  for (let i = Math.min(ids.length - 1, 3); i > 0; i--) if (pathClear(sx, sz, nav.nodes[ids[i]].x, nav.nodes[ids[i]].z, r)) { first = i; break; }
  const out = [];
  for (let i = first; i < ids.length; i++) out.push(nav.nodes[ids[i]].x, nav.nodes[ids[i]].z);
  // drop trailing nodes the goal can be reached without
  while (out.length >= 4 && pathClear(out[out.length - 4], out[out.length - 3], gx, gz, r, 0.5)) out.length -= 2;
  out.push(gx, gz);
  return out;
}

// ---------------------------------------------------------------- per-enemy steering
function plan(e, gx, gz, r, forceGrid) {
  stats.plans++;
  const x = e.pos.x, z = e.pos.z, nav = G.instance && G.instance.def.K && G.instance.def.K.nav;
  let pts = null;
  if (nav && !forceGrid) {
    pts = graphPath(nav, x, z, gx, gz, r);
    if (pts && !pathClear(x, z, pts[0], pts[1], r, 0.3)) { const d = gridPath(x, z, pts[0], pts[1], r); if (d) pts = d.concat(pts.slice(2)); }
  }
  if (!pts) pts = gridPath(x, z, gx, gz, r);
  return pts;
}

// Where should enemy e walk this frame to get to (tx, tz)? Writes out.x / out.z.
// spd is its walking speed (for the stuck check) and dt the frame time.
export function steer(e, tx, tz, spd, dt, out) {
  const P = G.player, x = e.pos.x, z = e.pos.z;
  out.x = tx; out.z = tz;
  if (G.noSteer || (x - P.pos.x) ** 2 + (z - P.pos.z) ** 2 > NEAR * NEAR) { e.nav = null; return out; }   // G.noSteer: straight lines, for comparison in tests
  const r = navR(e);
  let n = e.nav;
  if (!n || frameId - n.f > 2) n = e.nav = { f: frameId, path: null, i: 0, age: 9, checkT: Math.random() * 0.25, gx: tx, gz: tz, sx: x, sz: z, sT: 0, stuck: 0, side: 0, sideT: 0, clear: true };
  n.f = frameId; n.age += dt; n.checkT -= dt; n.sT += dt;

  // stuck check: half a second of trying to walk with almost nothing to show for it
  if (n.sT >= 0.5) {
    const moved = Math.hypot(x - n.sx, z - n.sz), want = spd * n.sT;
    if (moved < want * 0.22 && want > 0.3) {
      n.stuck++; stats.stuck++;
      if (n.stuck === 1) { n.age = 9; n.forceGrid = true; }                      // replan, on the grid this time
      else { n.side = n.stuck % 2 ? 1 : -1; n.sideT = 0.55; n.age = 9; n.forceGrid = true; }   // and shuffle sideways
    } else if (moved > want * 0.5) n.stuck = 0;
    n.sx = x; n.sz = z; n.sT = 0;
  }

  // is the straight line open? (checked a few times a second)
  if (n.checkT <= 0) {
    n.checkT = 0.22 + Math.random() * 0.08;
    n.clear = pathClear(x, z, tx, tz, r, 0.7);
    if (n.clear && n.stuck < 2) { n.path = null; n.forceGrid = false; }
  }
  if (!n.clear || n.forceGrid) {
    const moved = (tx - n.gx) ** 2 + (tz - n.gz) ** 2;
    if ((!n.path || n.age > 3 || (n.age > 0.9 && moved > 6.25)) && n.age > 0.35 && plansLeft > 0) {
      plansLeft--;
      n.path = plan(e, tx, tz, r, n.forceGrid); n.i = 0; n.age = 0; n.gx = tx; n.gz = tz; n.forceGrid = false;
    }
  }
  if (n.path) {
    const p = n.path;
    while (n.i < p.length - 2 && (p[n.i] - x) ** 2 + (p[n.i + 1] - z) ** 2 < 0.5) n.i += 2;
    if (n.i >= p.length - 2) { out.x = tx; out.z = tz; }      // the last waypoint is the target itself, which may have moved
    else { out.x = p[n.i]; out.z = p[n.i + 1]; }
  }

  // heading towards the chosen point, bent by neighbours and by whatever is right ahead
  let hx = out.x - x, hz = out.z - z; const hd = Math.hypot(hx, hz);
  if (hd < 0.05) return out;
  hx /= hd; hz /= hd;
  if (n.sideT > 0) { n.sideT -= dt; const ox = -hz * n.side, oz = hx * n.side; hx = hx * 0.35 + ox; hz = hz * 0.35 + oz; }
  else {
    // spread out: lean away from pack-mates close by (stronger near the target, where they would otherwise stack)
    let rx = 0, rz = 0;
    const es = G.enemies;
    for (let k = 0; k < es.length; k++) {
      const o = es[k];
      if (o === e || o.dead || o.state !== 'chase') continue;
      const dx = x - o.pos.x, dz = z - o.pos.z, d2 = dx * dx + dz * dz, reach = e.def.radius + o.def.radius + 1.3;
      if (d2 > reach * reach || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), w = (reach - d) / reach;
      rx += dx / d * w; rz += dz / d * w;
    }
    if (rx || rz) {
      // keep only the sideways part, so spreading never walks an enemy backwards out of the fight
      const dot = rx * hx + rz * hz; rx -= dot * hx; rz -= dot * hz;
      const k = hd < 7 ? 1.25 : 0.6; hx += rx * k; hz += rz * k;
    }
  }
  const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
  // feelers: if the next stride is blocked, take the nearest open heading to either side
  const look = Math.min(hd, r + 0.9);
  if (circleBlocked(x + hx * look, z + hz * look, r * 0.9)) {
    for (let k = 0; k < FEEL.length; k++) {
      const c = FEEL[k][0], s = FEEL[k][1], fx = hx * c - hz * s, fz = hx * s + hz * c;
      if (!circleBlocked(x + fx * look, z + fz * look, r * 0.9)) { hx = fx; hz = fz; break; }
    }
  }
  const step = Math.max(1.5, Math.min(hd, 3));
  out.x = x + hx * step; out.z = z + hz * step;
  if (hd < step && !n.path && n.sideT <= 0) { out.x = tx; out.z = tz; }   // close and unobstructed: aim at the target exactly
  return out;
}
const FEEL = [35, -35, 65, -65, 95, -95].map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).steer = { steer, gridPath, graphPath, pathClear, stats };
