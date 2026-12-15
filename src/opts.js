// Interface, combat-feel and accessibility options. Kept in localStorage apart from the save (like
// settings.js), so they hold on the title screen and across characters. Other modules read `O.key`
// and may listen with onOpt(fn) to apply a change at once.
import { G } from './state.js';
import { registerAction, actions } from './ext.js';

const KEY = 'ashvale_qol_v1';
export const DEFAULTS = {
  minimap: true, mmSize: 1, trackerFold: false, mapRotate: true, bars: true, lootFeed: true, hints: true, captions: false,
  shake: 1, hitStop: true, assist: false, dmgDir: true,
  colourBlind: false, uiScale: 1, reduceMotion: false,
  adaptive: true, padSens: 1, padDead: 0.2, padInvert: false,
};
function read() {
  let o = {}; try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { o = {}; }
  const s = { ...DEFAULTS };
  for (const k in DEFAULTS) if (typeof o[k] === typeof DEFAULTS[k]) s[k] = o[k];
  return s;
}
export const O = read();
const listeners = [];
export function onOpt(fn) { listeners.push(fn); }
export function setOpt(key, value) {
  if (!(key in DEFAULTS)) return;
  O[key] = typeof DEFAULTS[key] === 'boolean' ? !!value : typeof DEFAULTS[key] === 'number' ? +value : value;
  try { localStorage.setItem(KEY, JSON.stringify(O)); } catch { /* storage unavailable */ }
  for (const f of listeners) f(key, O[key]);
}

// ---- row builders for the Settings screen (see settings.js: one function per row, tagged with its page)
const row = (label, control, note = '') => `<div class="set-row"><span class="sk">${label}</span><div class="sc">${control}</div>${note ? `<div class="sn dim small">${note}</div>` : ''}</div>`;
export const optSeg = (key, opts) => opts.map(([v, label]) => `<button class="mini ${O[key] === v ? 'on' : ''}" data-act="qolOpt" data-arg="${key}:${v}">${label}</button>`).join('');
export const optRow = (page, label, key, opts, note) => Object.assign(() => row(label, optSeg(key, opts), typeof note === 'function' ? note() : note), { page });
export const toggleRow = (page, label, key, note, on = 'On', off = 'Off') => optRow(page, label, key, [[true, on], [false, off]], note);
export const plainRow = (page, fn) => Object.assign(fn, { page });
export const rowHTML = row;

registerAction('qolOpt', (arg) => {
  const i = arg.indexOf(':'), k = arg.slice(0, i), raw = arg.slice(i + 1);
  setOpt(k, raw === 'true' ? true : raw === 'false' ? false : isNaN(+raw) ? raw : +raw);
  if (actions.settings && (G.ui === 'pause' || G.ui === 'title')) actions.settings('keep');
});
(G.prog || (G.prog = {})).opts = { O, setOpt, onOpt };
