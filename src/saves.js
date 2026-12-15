// Three save slots. Slot 1 is the game's original storage key, so a save made before slots existed simply
// shows up as slot 1. The core saves to and loads from "the active slot" (logic.js setSaveKey); this module
// chooses which slot that is, stamps each save with what the load screen shows (level, place, time played,
// date) and draws the slot screen, with a question before anything is overwritten or thrown away.
import { G } from './state.js';
import { LOCATIONS } from './data.js';
import { on, emit, registerAction, registerEsc, actions } from './ext.js';
import { save, load, newGame, setSaveKey, saveKey } from './logic.js';
import { showPanel, closeUI, renderTitle, renderPause, notify, banner, esc } from './ui.js';
import { initAudio } from './audio.js';

export const SLOTS = 3;
const keyOf = (n) => (n === 1 ? 'ashvale_save_v1' : `ashvale_save_v1_s${n}`);
const ACTIVE = 'ashvale_slot_v1';
let active = 1, played = 0;
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } } };

export const activeSlot = () => active;
export function setActive(n) { active = Math.max(1, Math.min(SLOTS, n | 0)); setSaveKey(keyOf(active)); ls.set(ACTIVE, String(active)); emit('slot', active); }
function placeOf(pos) {
  let best = 'the wilds', bd = 1e9;
  for (const k in LOCATIONS) { const L = LOCATIONS[k], d = Math.hypot(pos[0] - L.x, pos[2] - L.z); if (d < L.r * 1.6 && d < bd) { bd = d; best = L.name; } }
  return best;
}
// what the slot screen shows for slot n, or null if it is empty
export function slotInfo(n) {
  const raw = ls.get(keyOf(n)); if (!raw) return null;
  try {
    const d = JSON.parse(raw), m = d.meta || {};
    return { level: m.level || (d.player && d.player.level) || 1, place: m.place || (d.player && d.player.pos ? placeOf(d.player.pos) : 'Ashvale'), play: m.play ?? null, date: m.date || null, old: !d.meta, bytes: raw.length };
  } catch { return { broken: true }; }
}
const fmtPlay = (s) => (s === null ? 'time unknown' : s < 60 ? 'under a minute' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`);
const fmtDate = (t) => { if (!t) return 'an older save'; const d = new Date(t), p = (v) => String(v).padStart(2, '0'); return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`; };

// the slot to start in: the one used last, or failing that the newest save there is
(function init() {
  const a = +ls.get(ACTIVE);
  if (a >= 1 && a <= SLOTS) active = a;
  if (!ls.get(keyOf(active))) { let bt = -1; for (let n = 1; n <= SLOTS; n++) { const i = slotInfo(n); if (i && !i.broken && (i.date || 0) > bt) { bt = i.date || 0; active = n; } } }
  setSaveKey(keyOf(active));
})();

on('tick', (dt) => { played += dt; });
on('newGame', () => { played = 0; });
on('save', (d) => { const P = G.player; d.meta = { level: P.level, place: G.instance ? G.instance.def.name : placeOf(d.player.pos), play: Math.round(played), date: Date.now(), slot: active }; });
on('load', (d) => { played = (d.meta && d.meta.play) || 0; });
export const playTime = () => played;

// ---------------------------------------------------------------- a yes / no question
let pending = null;
export function confirmBox(title, text, yes, onYes, onNo) {
  pending = { onYes, onNo };
  const ui = G.ui;
  showPanel(`<div class="title small"><div class="logo">${esc(title)}</div><p class="confirm">${esc(text)}</p>
    <div class="menu"><button data-act="cfYes">${esc(yes)}</button><button data-act="cfNo">Go back</button></div></div>`, 'full dim');
  G.ui = ui;
}
registerAction('cfYes', () => { const p = pending; pending = null; if (p && p.onYes) p.onYes(); });
registerAction('cfNo', () => { const p = pending; pending = null; if (p && p.onNo) p.onNo(); });

// ---------------------------------------------------------------- the slot screen
let from = 'title';
function begin() { initAudio(); document.getElementById('hud').classList.remove('hidden'); G.running = true; }
function render() {
  let h = '';
  for (let n = 1; n <= SLOTS; n++) {
    const i = slotInfo(n), cur = n === active;
    const head = `<div class="sh"><b>Slot ${n}</b>${cur ? ' <span class="tag act">IN USE</span>' : ''}</div>`;
    if (!i) h += `<div class="slotcard empty">${head}<div class="si dim">Empty</div><div class="sb">${from === 'pause' ? `<button data-act="slotSave" data-arg="${n}">Save here</button>` : `<button data-act="slotNew" data-arg="${n}">New game here</button>`}</div></div>`;
    else if (i.broken) h += `<div class="slotcard">${head}<div class="si warn">This save cannot be read.</div><div class="sb"><button data-act="slotDel" data-arg="${n}">Delete</button></div></div>`;
    else h += `<div class="slotcard ${cur ? 'cur' : ''}">${head}<div class="si"><span class="lv">Level ${i.level}</span> · ${esc(i.place)}<br><span class="dim small">${fmtPlay(i.play)} played · ${fmtDate(i.date)}</span></div>
      <div class="sb"><button data-act="slotLoad" data-arg="${n}">Load</button>${from === 'pause' ? `<button data-act="slotSave" data-arg="${n}">Save here</button>` : `<button data-act="slotNew" data-arg="${n}">New game here</button>`}<button class="del" data-act="slotDel" data-arg="${n}">Delete</button></div></div>`;
  }
  showPanel(`<div class="title small wide"><div class="logo">${from === 'pause' ? 'Save Slots' : 'Load Game'}</div><div class="slotlist">${h}</div>
    <p class="dim small">The game saves by itself, about once a minute, into the slot in use.</p>
    <div class="menu"><button data-act="back" data-arg="${from}">Back</button></div></div>`, 'full dim');
  G.ui = from;
}
registerAction('slots', (arg) => { from = arg === 'pause' ? 'pause' : 'title'; render(); });
function doLoad(n) {
  const prev = active; setActive(n);
  if (from === 'title') begin();
  if (load()) { closeUI(); notify(`Slot ${n} loaded`); }
  else { setActive(prev); notify('That save could not be loaded', 'warn'); if (from === 'title') { G.running = false; renderTitle(); } else render(); }
}
registerAction('slotLoad', (arg) => {
  const n = +arg;
  if (from === 'pause') confirmBox('Load Slot ' + n, 'Anything since your last save in this game will be lost.', 'Load', () => doLoad(n), render);
  else doLoad(n);
});
function doSave(n) { setActive(n); save(); render(); }
registerAction('slotSave', (arg) => {
  const n = +arg;
  if (n !== active && slotInfo(n)) confirmBox('Overwrite Slot ' + n, 'The save in this slot will be replaced by your game as it stands now.', 'Overwrite', () => doSave(n), render);
  else doSave(n);
});
function startIn(n) { setActive(n); ls.del(keyOf(n)); begin(); newGame(); closeUI(); banner('Ashvale', 'Speak with Elder Maren'); }
registerAction('slotNew', (arg) => {
  const n = +arg;
  if (slotInfo(n)) confirmBox('New Game in Slot ' + n, 'The save in this slot will be lost for good.', 'Start anew', () => startIn(n), render);
  else startIn(n);
});
registerAction('slotDel', (arg) => {
  const n = +arg;
  confirmBox('Delete Slot ' + n, 'This save will be gone for good.', 'Delete', () => { ls.del(keyOf(n)); if (n === active && from === 'title') { for (let k = 1; k <= SLOTS; k++) if (slotInfo(k)) { setActive(k); break; } } render(); }, render);
});

// ---------------------------------------------------------------- guards the core's own buttons call
// New Game: use a free slot if there is one, so an existing save is never written over without asking.
// Returns true when the core should start the game right away.
actions.newGameGuard = (kind) => {
  if (!slotInfo(active)) return true;
  for (let n = 1; n <= SLOTS; n++) if (!slotInfo(n)) { setActive(n); setTimeout(() => notify(`A new game, kept in slot ${n}. Your other save is untouched.`), 600); return true; }
  if (kind === 'title') { from = 'title'; render(); notify('Every slot holds a save. Choose one to start over in.', 'warn'); }
  else confirmBox('New Game', `Every slot holds a save. Starting anew will replace slot ${active}.`, 'Start anew', () => { ls.del(saveKey()); newGame(); closeUI(); banner('Ashvale', 'Speak with Elder Maren'); }, () => actions.deathScreen && actions.deathScreen());
  return false;
};
actions.confirmLoad = (go) => confirmBox('Load Last Save', 'Anything since your last save will be lost.', 'Load', go, renderPause);
actions.confirmQuit = (go) => confirmBox('Quit to Title', 'Your game will be saved first.', 'Save and quit', go, renderPause);
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).saves = { slotInfo, setActive, activeSlot, keyOf, playTime };
