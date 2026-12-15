// Settings: difficulty, master volume, mouse sensitivity, field of view, damage numbers and graphics.
// Reached from the pause menu and the title screen. Stored in localStorage apart from the save, so the
// choices hold on the title screen and across characters. Difficulty is a stat provider (see ext.js).
import { G } from './state.js';
import { on, addStatProvider, refreshStats, registerAction, registerPauseItem } from './ext.js';
import { showPanel } from './ui.js';
import { setMasterVolume } from './audio.js';
import { setQuality, QUALITY_LEVELS } from './quality.js';

const KEY = 'ashvale_settings_v1';
const DEFAULTS = { diff: 1, vol: 1, sens: 1, fov: 75, dmgNums: true };
export const DIFFS = [
  { name: 'Story',      note: 'For the tale. Enemies are frailer and their blows land softer.',            dmgTakenMul: 0.75, enemyHpMul: 0.75, enemyDmgMul: 0.8,  xpMul: 1 },
  { name: 'Adventurer', note: 'The valley as it was made.',                                                dmgTakenMul: 1,    enemyHpMul: 1,    enemyDmgMul: 1,    xpMul: 1 },
  { name: 'Veteran',    note: 'Enemies are tougher and hit harder. You learn a little faster.',            dmgTakenMul: 1.1,  enemyHpMul: 1.3,  enemyDmgMul: 1.25, xpMul: 1.1 },
  { name: 'Legendary',  note: 'Everything out there can kill you, and means to. A quarter more experience.', dmgTakenMul: 1.2,  enemyHpMul: 1.7,  enemyDmgMul: 1.6,  xpMul: 1.25 },
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function read() {
  let o = {}; try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { o = {}; }
  const s = { ...DEFAULTS, ...o };
  s.diff = clamp(Math.round(+s.diff) || 0, 0, DIFFS.length - 1); s.vol = clamp(+s.vol || 0, 0, 1.5); s.sens = clamp(+s.sens || 1, 0.3, 2.5); s.fov = clamp(+s.fov || 75, 60, 100); s.dmgNums = s.dmgNums !== false;
  return s;
}
const S = read();
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage unavailable */ } };

// Slider settings owned by other modules (the music, ambience and effects volumes): stored with the rest.
// addSetting(key, { def, min, max, text: (v) => string, apply: (v) => void }), then addSettingsRow(() => sliderRow(label, key, step)).
const EXTRA = {};
export function addSetting(key, o) {
  EXTRA[key] = o; const v = +S[key];
  S[key] = clamp(Number.isFinite(v) ? v : o.def, o.min, o.max); TEXT[key] = o.text || TEXT.vol;
  if (o.apply) o.apply(S[key]);
}
export const sliderRow = (label, key, step = 0.05, note = '') => row(label, slider(key, EXTRA[key].min, EXTRA[key].max, step, TEXT[key]), note);

let diffStats = DIFFS[S.diff];
addStatProvider(() => diffStats);
function apply() {
  setMasterVolume(S.vol); G.sens = S.sens; G.noDmgNums = !S.dmgNums;
  if (G.camera && G.camera.fov !== S.fov) { G.camera.fov = S.fov; G.camera.updateProjectionMatrix(); }
  for (const k in EXTRA) if (EXTRA[k].apply) EXTRA[k].apply(S[k]);
}
apply();
let camDone = false;
on('frame', () => { if (!camDone && G.camera) { camDone = true; apply(); } });   // the camera does not exist yet when modules load

// Enemy health and damage are fixed when an enemy spawns, so a change mid-game rescales the ones already out there.
function setDifficulty(i) {
  const a = DIFFS[S.diff], b = DIFFS[i]; if (!b || a === b) return;
  const hp = b.enemyHpMul / a.enemyHpMul, dm = b.enemyDmgMul / a.enemyDmgMul;
  for (const e of G.enemies) { if (e.dead) continue; e.maxHp = Math.max(1, Math.round(e.maxHp * hp)); e.hp = Math.max(1, e.hp * hp); e.dmgMul *= dm; }
  S.diff = i; diffStats = b; refreshStats();
}
export function set(key, value) {
  if (key === 'diff') setDifficulty(clamp(Math.round(+value), 0, DIFFS.length - 1));
  else if (key === 'dmgNums') S.dmgNums = !!value;
  else if (EXTRA[key]) S[key] = clamp(+value, EXTRA[key].min, EXTRA[key].max);
  else if (key in DEFAULTS) S[key] = clamp(+value, { vol: 0, sens: 0.3, fov: 60 }[key], { vol: 1.5, sens: 2.5, fov: 100 }[key]);
  store(); apply();
}

// ---------------------------------------------------------------- the screen
// One function per row, each returning a `.set-row`. To add a row (for example the three-level graphics
// quality), push another function with addSettingsRow, or replace the Graphics row below.
const seg = (key, opts, cur) => opts.map(([v, label]) => `<button class="mini ${cur === v ? 'on' : ''}" data-act="setOpt" data-arg="${key}:${v}">${label}</button>`).join('');
const row = (label, control, note = '') => `<div class="set-row"><span class="sk">${label}</span><div class="sc">${control}</div>${note ? `<div class="sn dim small">${note}</div>` : ''}</div>`;
const slider = (key, min, max, step, text) => `<input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${S[key]}"><span class="sv" data-val="${key}">${text(S[key])}</span>`;
const TEXT = { vol: (v) => Math.round(v * 100) + '%', sens: (v) => (+v).toFixed(2) + '×', fov: (v) => Math.round(v) + '°' };
export const rows = [
  () => row('Difficulty', seg('diff', DIFFS.map((d, i) => [i, d.name]), S.diff), DIFFS[S.diff].note),
  () => row('Master volume', slider('vol', 0, 1.5, 0.05, TEXT.vol)),
  () => row('Mouse sensitivity', slider('sens', 0.3, 2.5, 0.05, TEXT.sens)),
  () => row('Field of view', slider('fov', 60, 100, 1, TEXT.fov)),
  () => row('Damage numbers', seg('dmgNums', [[1, 'Shown'], [0, 'Hidden']], S.dmgNums ? 1 : 0)),
  () => row('Graphics', QUALITY_LEVELS.map(q => `<button class="mini ${G.quality === q ? 'on' : ''}" ${G.quality === q ? '' : `data-act="setgfx" data-arg="${q}"`}>${q[0].toUpperCase() + q.slice(1)}</button>`).join(''), 'Changing this reloads the page. Save first.'),
];
export function addSettingsRow(fn, at = rows.length) { rows.splice(at, 0, fn); }

// A row function may carry a `page` name (fn.page = 'Interface'); rows without one are on the first page, 'Game'.
// With more than one page the screen grows a row of page buttons along the top.
let from = 'pause', page = 'Game';
function render(keep) {
  const pages = ['Game']; for (const f of rows) if (f.page && !pages.includes(f.page)) pages.push(f.page);
  if (!pages.includes(page)) page = 'Game';
  const old = document.querySelector('#panel .settings'), top = keep && old ? old.scrollTop : 0;
  const nav = pages.length > 1 ? `<div class="set-tabs">${pages.map(p => `<button class="mini ${p === page ? 'on' : ''}" data-act="setPage" data-arg="${p}">${p}</button>`).join('')}</div>` : '';
  showPanel(`<div class="title small"><div class="logo">Settings</div>${nav}<div class="settings">${rows.filter(f => (f.page || 'Game') === page).map(f => f()).join('')}</div>
    <div class="menu"><button data-act="back" data-arg="${from}">Back</button></div></div>`, 'full dim');
  for (const inp of document.querySelectorAll('#panel input[data-set]')) {
    inp.addEventListener('input', () => { const k = inp.dataset.set; set(k, inp.value); const v = document.querySelector(`#panel [data-val="${k}"]`); if (v) v.textContent = TEXT[k](S[k]); });
  }
  if (top) document.querySelector('#panel .settings').scrollTop = top;
  G.ui = from;
}
// 'keep' as the argument redraws the page that is open (after an option on it changed)
registerAction('settings', (arg) => { if (arg !== 'keep') { from = G.ui === 'title' ? 'title' : 'pause'; page = 'Game'; } render(arg === 'keep'); });
registerAction('setPage', (p) => { page = p; render(); });
registerAction('setgfx', (q) => setQuality(q));
registerAction('setOpt', (arg) => { const [k, v] = arg.split(':'); set(k, +v); render(true); });
registerPauseItem(() => '<button data-act="settings">Settings</button>');

export const settings = { get state() { return S; }, set, DIFFS, rows, addSettingsRow, addSetting, sliderRow };
(G.prog || (G.prog = {})).settings = settings;
