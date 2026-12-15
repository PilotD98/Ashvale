// The minimap in the corner of the HUD and the full map in the journal.
//
// The terrain is painted once into a canvas (a strip of rows per frame, so starting a game does not hitch);
// both maps blit a window of it and draw roads, places, markers and blips on top. Fog of war is a second
// canvas with holes punched where the player has been; the explored cells are saved with the game.
// Inside an instance the minimap shows the floor plan of the rooms instead.
import { G } from './state.js';
import { LOCATIONS, ROADS, WORLD_HALF } from './data.js';
import { ground, surfaceWeights, WATER } from './world.js';
import { fbm, clamp } from './util.js';
import { on, registerHud, markers as extMarkers, registerAction, mapView } from './ext.js';
import { fastTravel } from './logic.js';
import { closeUI, notify, esc } from './ui.js';
import { pinnedTargets } from './track.js';
import { O, onOpt, toggleRow, optRow } from './opts.js';
import { addSettingsRow } from './settings.js';

const SIZE = 640, K = SIZE / (WORLD_HALF * 2);           // map pixels per metre
const tx = (x) => (x + WORLD_HALF) * K;
let base = null, bctx = null, img = null, rowsDone = 0;

// ---------------------------------------------------------------- terrain image (built a strip at a time)
const COLS = [[96, 120, 60], [120, 96, 66], [128, 124, 116], [196, 180, 136], [236, 240, 244]], wts = [0, 0, 0, 0, 0];
function ensureBase() {
  if (base) return;
  base = document.createElement('canvas'); base.width = base.height = SIZE; bctx = base.getContext('2d');
  bctx.fillStyle = '#2a2a22'; bctx.fillRect(0, 0, SIZE, SIZE);
  img = bctx.createImageData(SIZE, 16);
}
function buildRows(n) {
  ensureBase();
  if (rowsDone >= SIZE) return;
  const f = G.groundFn; G.groundFn = null;              // always the valley, even while the player is in an instance
  n = Math.min(n, SIZE - rowsDone, 16);
  for (let r = 0; r < n; r++) {
    const py = rowsDone + r, z = -WORLD_HALF + (py + 0.5) / K;
    for (let px = 0; px < SIZE; px++) {
      const x = -WORLD_HALF + (px + 0.5) / K, h = ground(x, z);
      let cr, cg, cb;
      if (h < WATER) { const d = clamp(-h / 10, 0, 1); cr = 46 - d * 20; cg = 92 - d * 34; cb = 118 - d * 36; }
      else {
        const ny = 1 / Math.sqrt(1 + ((ground(x + 1, z) - ground(x - 1, z)) / 2) ** 2 + ((ground(x, z + 1) - ground(x, z - 1)) / 2) ** 2);
        surfaceWeights(x, z, h, ny, wts); cr = cg = cb = 0;
        for (let i = 0; i < 5; i++) { cr += COLS[i][0] * wts[i]; cg += COLS[i][1] * wts[i]; cb += COLS[i][2] * wts[i]; }
        const forest = fbm(x * 0.012 + 3, z * 0.012 + 7, 3) > 0.5 && h > 0.8 && h < 60 ? 0.78 : 1;
        cr *= forest; cg *= forest; cb *= forest;
        const shade = clamp(0.8 + (ground(x - 1, z - 1) - h) * -0.3, 0.55, 1.2);
        cr *= shade; cg *= shade; cb *= shade;
      }
      const k = (r * SIZE + px) * 4;
      img.data[k] = cr; img.data[k + 1] = cg; img.data[k + 2] = cb; img.data[k + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, rowsDone, 0, 0, SIZE, n);
  rowsDone += n;
  G.groundFn = f;
  if (rowsDone >= SIZE) {                                // roads last, drawn as lines so they stay crisp
    bctx.lineCap = bctx.lineJoin = 'round';
    for (const [w, c] of [[3.4, 'rgba(60,44,26,.55)'], [1.8, '#cdb88a']]) {
      bctx.strokeStyle = c; bctx.lineWidth = w;
      for (const r of ROADS) { bctx.beginPath(); r.forEach((p, i) => (i ? bctx.lineTo(tx(p[0]), tx(p[1])) : bctx.moveTo(tx(p[0]), tx(p[1])))); bctx.stroke(); }
    }
  }
}
const finishBase = () => { while (rowsDone < SIZE) buildRows(16); };

// ---------------------------------------------------------------- fog of war
const FC = 44, CELL = WORLD_HALF * 2 / FC;                // 44 x 44 cells of 20 m
let seen = new Uint8Array(FC * FC), fog = null, fctx = null, fogDirty = true, fogT = 0;
function punch(cx, cz) {
  const x = tx(-WORLD_HALF + (cx + 0.5) * CELL), z = tx(-WORLD_HALF + (cz + 0.5) * CELL), r = CELL * K * 1.9;
  const g = fctx.createRadialGradient(x, z, r * 0.35, x, z, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  fctx.globalCompositeOperation = 'destination-out'; fctx.fillStyle = g; fctx.beginPath(); fctx.arc(x, z, r, 0, 7); fctx.fill();
  fctx.globalCompositeOperation = 'source-over';
}
function redrawFog() {
  if (!fog) { fog = document.createElement('canvas'); fog.width = fog.height = SIZE; fctx = fog.getContext('2d'); }
  fctx.globalCompositeOperation = 'source-over'; fctx.clearRect(0, 0, SIZE, SIZE);
  fctx.fillStyle = 'rgba(16,13,10,0.9)'; fctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < seen.length; i++) if (seen[i]) punch(i % FC, (i / FC) | 0);
  fogDirty = false;
}
function reveal(x, z, r) {
  const c0 = Math.max(0, Math.floor((x - r + WORLD_HALF) / CELL)), c1 = Math.min(FC - 1, Math.floor((x + r + WORLD_HALF) / CELL));
  const r0 = Math.max(0, Math.floor((z - r + WORLD_HALF) / CELL)), r1 = Math.min(FC - 1, Math.floor((z + r + WORLD_HALF) / CELL));
  for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
    const i = cx + cz * FC; if (seen[i]) continue;
    const mx = -WORLD_HALF + (cx + 0.5) * CELL, mz = -WORLD_HALF + (cz + 0.5) * CELL;
    if ((mx - x) ** 2 + (mz - z) ** 2 > (r + CELL * 0.5) ** 2) continue;
    seen[i] = 1; if (fog && !fogDirty) punch(cx, cz);
  }
}
export const explored = (x, z) => { const cx = Math.floor((x + WORLD_HALF) / CELL), cz = Math.floor((z + WORLD_HALF) / CELL); return cx >= 0 && cz >= 0 && cx < FC && cz < FC && !!seen[cx + cz * FC]; };
export const exploredFraction = () => { let n = 0; for (let i = 0; i < seen.length; i++) n += seen[i]; return n / seen.length; };
function resetFog() { seen = new Uint8Array(FC * FC); fogDirty = true; }

// ---------------------------------------------------------------- pins (the player's own marks on the map)
let pins = [];
export const mapPins = () => pins;
on('newGame', () => { resetFog(); pins = []; view.zoom = 1; });
on('save', (d) => { d.map = { seen: Array.from(seen).join(''), pins }; });
on('load', (d) => {
  resetFog(); pins = [];
  const m = d.map;
  if (m && typeof m.seen === 'string' && m.seen.length === FC * FC) for (let i = 0; i < seen.length; i++) seen[i] = m.seen.charCodeAt(i) === 49 ? 1 : 0;
  else for (const k in G.flags.discovered) if (LOCATIONS[k]) reveal(LOCATIONS[k].x, LOCATIONS[k].z, LOCATIONS[k].r + 70);   // an older save: open the map round what it had found
  if (m && Array.isArray(m.pins)) pins = m.pins.filter(p => p && isFinite(p.x) && isFinite(p.z)).slice(0, 12);
  fogDirty = true;
});
on('discover', (k) => { const L = LOCATIONS[k]; if (L) reveal(L.x, L.z, L.r + 30); });

// ---------------------------------------------------------------- shared drawing
const COL = { quest: '#ffcc33', enemy: '#ff4a3a', npc: '#e8dcc0', friend: '#6fe08a', mount: '#7ab8ff', door: '#c9a0ff', place: '#f2e3c0', pin: '#5ad0ff', event: '#ffd0ff' };
const CB = { quest: '#ffd92e', enemy: '#ff7a00', npc: '#ffffff', friend: '#35c8ff', mount: '#35c8ff', door: '#d0b0ff', place: '#f2e3c0', pin: '#35c8ff', event: '#ffffff' };   // colour-blind set: orange / blue / yellow, never red against green
const col = (k) => (O.colourBlind ? CB : COL)[k];
function tri(ctx, x, y, s, c) { ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y + s * 0.6); ctx.lineTo(x - s * 0.7, y - s * 0.7); ctx.lineTo(x + s * 0.7, y - s * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function dot(ctx, x, y, r, c) { ctx.fillStyle = c; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); }
function diamond(ctx, x, y, s, c) { ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function sq(ctx, x, y, s, c) { ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.fillRect(x - s, y - s, s * 2, s * 2); ctx.strokeRect(x - s, y - s, s * 2, s * 2); }
function arrow(ctx, x, y, rot, s) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = '#ff4030'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, s * 0.8); ctx.lineTo(0, s * 0.4); ctx.lineTo(-s * 0.7, s * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
function icon(ctx, text, x, y, bg, fg, r = 8) { ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.fillStyle = fg; ctx.fillText(text, x, y + r * 0.55); }
const friendPos = (o) => (o && (o.pos || (o.mesh && o.mesh.position))) || null;
const visibleMarkers = () => extMarkers.filter(m => !m.show || m.show());

// ---------------------------------------------------------------- minimap
const MM = 148, RANGE = 62;                               // pixels across, metres from the centre to the rim
let mm = null, mctx = null, mmT = 0, mmShown = null, mmFrames = 0;
function ensureMini() {
  if (mm) return;
  const wrap = document.createElement('div'); wrap.id = 'minimap';
  mm = document.createElement('canvas'); mm.width = mm.height = MM * 2; wrap.appendChild(mm);   // drawn at twice the size for a crisp rim
  const lab = document.createElement('div'); lab.id = 'minimap-place'; wrap.appendChild(lab);
  document.getElementById('hud').appendChild(wrap);
  mctx = mm.getContext('2d');
}
let placeT = 0, placeTxt = null;
export function drawMinimap() {
  ensureMini();
  const P = G.player, ctx = mctx, S = MM * 2, c = S / 2, sc = c / RANGE;       // sc: canvas pixels per metre
  ctx.save();
  ctx.clearRect(0, 0, S, S);
  ctx.beginPath(); ctx.arc(c, c, c - 3, 0, 7); ctx.clip();
  ctx.fillStyle = '#14110d'; ctx.fillRect(0, 0, S, S);
  const rot = O.mapRotate ? P.yaw : 0;
  ctx.translate(c, c); ctx.rotate(rot);
  const inst = G.instance;
  if (inst && inst.def.K) {
    // the floor plan: every room and corridor of the kit, lighter for the room you are standing in
    const Kt = inst.def.K, lx = P.pos.x - Kt.ox, lz = P.pos.z - Kt.oz;
    for (const r of Kt.regions) {
      const here = lx >= r.x0 && lx <= r.x1 && lz >= r.z0 && lz <= r.z1;
      ctx.fillStyle = here ? '#6a5f4a' : '#3d372c'; ctx.strokeStyle = '#a89468'; ctx.lineWidth = 1.5;
      ctx.fillRect((r.x0 - lx) * sc, (r.z0 - lz) * sc, (r.x1 - r.x0) * sc, (r.z1 - r.z0) * sc);
      ctx.strokeRect((r.x0 - lx) * sc, (r.z0 - lz) * sc, (r.x1 - r.x0) * sc, (r.z1 - r.z0) * sc);
    }
    for (const g of Kt.gates) if (!g.open) { ctx.fillStyle = '#d8d0c0'; ctx.fillRect((g.mesh.position.x - P.pos.x) * sc - 5, (g.mesh.position.z - P.pos.z) * sc - 5, 10, 10); }
    for (const it of inst.its) if (!it.gone) sq(ctx, (it.pos.x - P.pos.x) * sc, (it.pos.z - P.pos.z) * sc, 5, col('door'));
  } else {
    const w = RANGE * 2 * K * 1.45;                       // source window, wide enough to cover the corners when turned
    if (base) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(base, tx(P.pos.x) - w / 2, tx(P.pos.z) - w / 2, w, w, -w / 2 / K * sc, -w / 2 / K * sc, w / K * sc, w / K * sc);
      if (fog && !fogDirty) ctx.drawImage(fog, tx(P.pos.x) - w / 2, tx(P.pos.z) - w / 2, w, w, -w / 2 / K * sc, -w / 2 / K * sc, w / K * sc, w / K * sc);
    }
  }
  // blips: everything is placed relative to the player; text is turned back upright
  const R2 = (RANGE - 3) * (RANGE - 3);
  const at = (x, z, fn, edge) => {
    let dx = x - P.pos.x, dz = z - P.pos.z; const d2 = dx * dx + dz * dz;
    if (d2 > R2) { if (!edge) return; const k = (RANGE - 6) / Math.sqrt(d2); dx *= k; dz *= k; }
    fn(dx * sc, dz * sc, d2 > R2);
  };
  ctx.font = 'bold 18px Georgia, serif'; ctx.textAlign = 'center';
  const upright = (x, y, draw) => { ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); draw(); ctx.restore(); };
  if (!inst) {
    for (const k in LOCATIONS) { if (!G.flags.discovered[k]) continue; const L = LOCATIONS[k]; at(L.x, L.z, (x, y) => upright(x, y, () => icon(ctx, L.icon, 0, 0, 'rgba(20,16,10,.85)', col('place'), 12))); }
    for (const m of visibleMarkers()) at(m.x, m.z, (x, y) => upright(x, y, () => icon(ctx, m.icon, 0, 0, 'rgba(20,16,10,.85)', col(m.kind) || col('place'), 11)));
    for (const p of pins) at(p.x, p.z, (x, y, far) => diamond(ctx, x, y, far ? 5 : 7, col('pin')), true);
    for (const m of G.markers) at(m.x, m.z, (x, y) => upright(x, y, () => icon(ctx, m.icon, 0, 0, '#2a1030', col('event'), 11)), true);
    for (const q of pinnedTargets()) at(q.x, q.z, (x, y, far) => upright(x, y, () => tri(ctx, 0, 0, far ? 7 : 10, col('quest'))), true);
  }
  for (const n of G.npcs) at(n.pos.x, n.pos.z, (x, y) => dot(ctx, x, y, 3.5, col('npc')));
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const e = es[i]; if (e.dead || e.state !== 'chase') continue;
    at(e.pos.x, e.pos.z, (x, y) => (e.def.boss || e.elite ? diamond(ctx, x, y, e.def.boss ? 9 : 7, col('enemy')) : (O.colourBlind ? diamond(ctx, x, y, 5, col('enemy')) : dot(ctx, x, y, 4.5, col('enemy')))));
  }
  const cp = friendPos(G.companion), mp = friendPos(G.mount);
  if (cp) at(cp.x, cp.z, (x, y) => dot(ctx, x, y, 5, col('friend')), true);
  if (mp) at(mp.x, mp.z, (x, y) => sq(ctx, x, y, 4.5, col('mount')), true);
  ctx.restore();
  // the player (always the centre) and the rim with north marked
  arrow(ctx, c, c, O.mapRotate ? 0 : -P.yaw, 11);
  ctx.strokeStyle = 'rgba(232,196,106,.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c, c, c - 3, 0, 7); ctx.stroke();
  const na = -Math.PI / 2 + rot, nx = c + Math.cos(na) * (c - 16), ny = c + Math.sin(na) * (c - 16);
  ctx.fillStyle = 'rgba(20,16,10,.9)'; ctx.beginPath(); ctx.arc(nx, ny, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#f1e6cc'; ctx.font = 'bold 16px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('N', nx, ny + 5.5);
  mmFrames++;
}
function placeName() {
  if (G.instance) return G.instance.def.name;
  const P = G.player; let best = '', bd = 1e9;
  for (const k in LOCATIONS) { const L = LOCATIONS[k], d = Math.hypot(P.pos.x - L.x, P.pos.z - L.z); if (d < L.r * 1.1 && d < bd && G.flags.discovered[k]) { bd = d; best = L.name; } }
  return best;
}
registerHud((dt) => {
  if (rowsDone < SIZE) buildRows(6);
  // explore: open the fog round the player about twice a second
  fogT -= dt;
  if (fogT <= 0 && !G.instance) { fogT = 0.5; reveal(G.player.pos.x, G.player.pos.z, 55); }
  const show = O.minimap && !G.photo;
  if (mmShown !== show) { ensureMini(); mmShown = show; mm.parentNode.style.display = show ? '' : 'none'; }
  if (!show) return;
  mmT -= dt;
  if (mmT > 0) return;
  mmT = 0.066;
  if (fogDirty && rowsDone >= SIZE) redrawFog();
  drawMinimap();
  placeT -= 0.066;
  if (placeT <= 0) { placeT = 0.5; const t = placeName(); if (t !== placeTxt) { placeTxt = t; document.getElementById('minimap-place').textContent = t; } }
});
onOpt((k) => { if (k === 'minimap') mmShown = null; });
// the size option scales the corner map (and moves the hint card under it) through one CSS variable
const applySize = () => document.documentElement.style.setProperty('--mm', O.mmSize);
applySize(); onOpt(applySize);
addSettingsRow(toggleRow('Interface', 'Minimap', 'minimap', 'A small map in the top left corner. Inside a delve it shows the rooms.', 'Shown', 'Hidden'));
addSettingsRow(optRow('Interface', 'Minimap size', 'mmSize', [[0.8, 'Small'], [1, 'Normal'], [1.25, 'Large']]));
addSettingsRow(toggleRow('Interface', 'Minimap turns with you', 'mapRotate', 'Off: north stays at the top.', 'Turns', 'North up'));

// ---------------------------------------------------------------- the full map (journal tab)
const view = { zoom: 1, cx: 0, cz: 0 };                  // zoom 1 shows the whole valley; (cx, cz) is the world point at the centre
const CV = 620;
export function mapHTML() {
  return `<div class="mapwrap"><div class="mapbox"><canvas id="mapcv" width="${CV}" height="${CV}"></canvas>
    <div class="mapzoom"><button class="mini" data-act="mapZoom" data-arg="1">+</button><button class="mini" data-act="mapZoom" data-arg="-1">−</button><button class="mini" data-act="mapZoom" data-arg="0" title="Centre on yourself">◎</button></div></div>
    <div class="maplegend"><span><i style="color:#ff4030">➤</i> you</span><span><i style="color:${col('quest')}">▼</i> tracked quest</span><span><i style="color:${col('door')}">▣</i> delve or arena door</span><span><i style="color:${col('pin')}">◆</i> your pin</span><span><i style="color:${col('event')}">✦</i> event</span><span><i style="color:${col('friend')}">●</i> companion</span>
    <br><b>Click</b> a place you know to travel there · <b>Right-click</b> to set or lift a pin · <b>Wheel</b> zooms, <b>drag</b> moves · Dark ground is unexplored.</div></div>`;
}
function clampView() {
  view.zoom = clamp(view.zoom, 1, 5);
  const half = WORLD_HALF / view.zoom;
  view.cx = clamp(view.cx, -WORLD_HALF + half, WORLD_HALF - half); view.cz = clamp(view.cz, -WORLD_HALF + half, WORLD_HALF - half);
}
export function drawMap() {
  const cv = document.getElementById('mapcv'); if (!cv) return;
  finishBase(); if (fogDirty) redrawFog();
  clampView();
  const ctx = cv.getContext('2d'), k = CV / (WORLD_HALF * 2) * view.zoom;      // canvas pixels per metre
  const X = (x) => (x - view.cx) * k + CV / 2, Z = (z) => (z - view.cz) * k + CV / 2;
  const sw = SIZE / view.zoom, sx = tx(view.cx) - sw / 2, sz = tx(view.cz) - sw / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base, sx, sz, sw, sw, 0, 0, CV, CV);
  ctx.drawImage(fog, sx, sz, sw, sw, 0, 0, CV, CV);
  ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'center';
  for (const id in LOCATIONS) {
    if (!G.flags.discovered[id]) continue;
    const L = LOCATIONS[id], x = X(L.x), z = Z(L.z);
    icon(ctx, L.icon, x, z, '#1b1610', col('place'));
    ctx.fillStyle = '#f2e3c0'; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 3; ctx.strokeText(L.name, x, z - 12); ctx.fillText(L.name, x, z - 12);
  }
  for (const m of visibleMarkers()) {
    if (!explored(m.x, m.z)) continue;
    const x = X(m.x), z = Z(m.z);
    icon(ctx, m.icon, x, z, '#1b1610', col(m.kind) || col('place'), 7);
    if (view.zoom >= 2 && m.label) { ctx.font = '11px Georgia, serif'; ctx.fillStyle = '#e0d4f4'; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 3; ctx.strokeText(m.label, x, z + 18); ctx.fillText(m.label, x, z + 18); ctx.font = 'bold 12px Georgia, serif'; }
  }
  for (const m of G.markers) icon(ctx, m.icon, X(m.x), Z(m.z), '#2a1030', col('event'));
  for (const p of pins) diamond(ctx, X(p.x), Z(p.z), 6, col('pin'));
  for (const q of pinnedTargets()) tri(ctx, X(q.x), Z(q.z) - 6, 9, col('quest'));
  const cp = friendPos(G.companion), mp = friendPos(G.mount);
  if (cp) dot(ctx, X(cp.x), Z(cp.z), 4, col('friend'));
  if (mp) sq(ctx, X(mp.x), Z(mp.z), 3.5, col('mount'));
  const P = G.player;
  if (!G.instance) arrow(ctx, X(P.pos.x), Z(P.pos.z), -P.yaw, 10);
  else { const o = G.instance.def.out; arrow(ctx, X(o.x), Z(o.z), 0, 10); }
  if (view.zoom === 1) { ctx.fillStyle = '#f2e3c0'; ctx.font = 'bold 18px Georgia'; ctx.fillText('N', CV / 2, 20); }
}
export function mountMap() {
  const cv = document.getElementById('mapcv'); if (!cv) return;
  if (view.zoom === 1) { view.cx = 0; view.cz = 0; }
  drawMap();
  const k = () => CV / (WORLD_HALF * 2) * view.zoom;
  const world = (ev) => { const r = cv.getBoundingClientRect(), mx = (ev.clientX - r.left) * (CV / r.width), mz = (ev.clientY - r.top) * (CV / r.height); return { x: (mx - CV / 2) / k() + view.cx, z: (mz - CV / 2) / k() + view.cz }; };
  const nearLoc = (w) => { let best = null, bd = 16 / k(); for (const id in LOCATIONS) { if (!G.flags.discovered[id]) continue; const d = Math.hypot(LOCATIONS[id].x - w.x, LOCATIONS[id].z - w.z); if (d < bd) { bd = d; best = id; } } return best; };
  let drag = null, moved = false;
  cv.onmousedown = (ev) => { if (ev.button === 0) { drag = { x: ev.clientX, y: ev.clientY, cx: view.cx, cz: view.cz }; moved = false; } };
  cv.onmousemove = (ev) => {
    if (drag && ev.buttons & 1) {
      const r = cv.getBoundingClientRect(), s = CV / r.width / k();
      if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 4) moved = true;
      if (moved && view.zoom > 1) { view.cx = drag.cx - (ev.clientX - drag.x) * s; view.cz = drag.cz - (ev.clientY - drag.y) * s; drawMap(); }
      cv.style.cursor = view.zoom > 1 ? 'grabbing' : 'default';
    } else cv.style.cursor = nearLoc(world(ev)) ? 'pointer' : view.zoom > 1 ? 'grab' : 'default';
  };
  cv.onmouseup = () => { drag = null; };
  cv.onclick = (ev) => { if (moved) { moved = false; return; } const id = nearLoc(world(ev)); if (id && fastTravel(id)) closeUI(); };
  cv.oncontextmenu = (ev) => { ev.preventDefault(); togglePinAt(world(ev), 14 / k()); drawMap(); };
  cv.onwheel = (ev) => { ev.preventDefault(); const w = world(ev), z0 = view.zoom; view.zoom = clamp(view.zoom * (ev.deltaY < 0 ? 1.25 : 0.8), 1, 5); const f = z0 / view.zoom; view.cx = w.x + (view.cx - w.x) * f; view.cz = w.z + (view.cz - w.z) * f; drawMap(); };
}
// set a pin at a world point, or lift the pin already there
export function togglePinAt(w, reach = 10) {
  const i = pins.findIndex(p => Math.hypot(p.x - w.x, p.z - w.z) < reach);
  if (i >= 0) { pins.splice(i, 1); return false; }
  if (pins.length >= 12) { notify('You can keep twelve pins. Lift one first.', 'warn'); return false; }
  pins.push({ x: Math.round(w.x), z: Math.round(w.z) });
  return true;
}
mapView.html = mapHTML; mapView.mount = mountMap;
registerAction('mapZoom', (d) => { if (+d === 0) { view.cx = G.player.pos.x; view.cz = G.player.pos.z; if (view.zoom === 1) view.zoom = 2.5; } else view.zoom = clamp(view.zoom * (+d > 0 ? 1.5 : 1 / 1.5), 1, 5); drawMap(); });

// ---------------------------------------------------------------- markers for the delve doors and the arena
// instances.js puts a `delve` interactable at every door; register each as a marker once the world is up.
function doorMarkers() {
  for (const it of G.interactables) {
    if (!it.delve) continue;
    const arena = /arena|proving/i.test(it.delve) || /Proving/i.test(it.label);
    extMarkers.some(m => m.id === 'door:' + it.delve) || extMarkers.push({ id: 'door:' + it.delve, x: it.pos.x, z: it.pos.z, icon: arena ? '⚔' : '▣', kind: 'door', label: it.label.replace(/^Enter /, ''), range: 140, show: () => explored(it.pos.x, it.pos.z) });
  }
}
on('newGame', doorMarkers); on('load', doorMarkers);
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).map = { drawMinimap, drawMap, view, mapPins, togglePinAt, explored, exploredFraction, reveal, canvas: () => mm, built: () => rowsDone >= SIZE, frames: () => mmFrames };
