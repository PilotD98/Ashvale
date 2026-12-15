// The key table. Every keyboard control in the game is one row here: the Controls screen, the rebinding
// rows in Settings, the key glyphs in prompts and the input handler in main.js are all generated from it.
//
// How input flows: main.js looks a pressed key up with actionFor(code). A `hold` action sets
// G.keys[<its default code>] (so the movement code keeps reading G.keys.KeyW and friends whatever the
// player has bound), and a trigger action runs the handler given to bindAction(id, fn).
// A feature module adds a row of its own with registerKey({ id, label, group, def: ['KeyH'] }) and
// bindAction(id, fn); it then shows on the Controls screen and can be rebound like the rest.
import { G } from './state.js';
import { tabs } from './ext.js';

const STORE = 'ashvale_keys_v1';
// fixed: shown on the Controls screen but not rebindable (mouse buttons, number rows, Escape)
export const KEYS = [
  { id: 'forward', group: 'Movement', label: 'Move forward', def: ['KeyW', 'ArrowUp'], hold: true },
  { id: 'back', group: 'Movement', label: 'Move back', def: ['KeyS', 'ArrowDown'], hold: true },
  { id: 'left', group: 'Movement', label: 'Step left', def: ['KeyA', 'ArrowLeft'], hold: true },
  { id: 'right', group: 'Movement', label: 'Step right', def: ['KeyD', 'ArrowRight'], hold: true },
  { id: 'sprint', group: 'Movement', label: 'Sprint', def: ['ShiftLeft'], hold: true },
  { id: 'jump', group: 'Movement', label: 'Jump', def: ['Space'], hold: true },
  { id: 'sneak', group: 'Movement', label: 'Sneak', def: ['KeyC', 'ControlLeft'] },
  { id: 'look', group: 'Movement', label: 'Look', fixed: 'Mouse' },
  { id: 'attack', group: 'Combat', label: 'Attack (hold: power attack)', fixed: 'Left Click' },
  { id: 'block', group: 'Combat', label: 'Block (tap just before a blow: parry)', fixed: 'Right Click' },
  { id: 'dodge', group: 'Combat', label: 'Sidestep', def: ['KeyV', 'AltLeft'] },
  { id: 'lockon', group: 'Combat', label: 'Lock on to a foe', def: ['KeyF'] },
  { id: 'hotbar', group: 'Combat', label: 'Hotbar spells and powers', fixed: '1 – 8' },
  { id: 'shout', group: 'Combat', label: 'Shout', def: ['KeyZ'] },
  { id: 'heal', group: 'Combat', label: 'Drink a health potion', def: ['KeyQ'] },
  { id: 'mana', group: 'Combat', label: 'Drink a magicka potion', def: ['KeyR'] },
  { id: 'interact', group: 'World', label: 'Talk, loot, use', def: ['KeyE'] },
  { id: 'quicksave', group: 'World', label: 'Quick save', def: ['F5'] },
  { id: 'photo', group: 'World', label: 'Photo mode', def: ['F9'] },
  { id: 'pause', group: 'World', label: 'Pause / close a screen', fixed: 'Esc' },
  { id: 'inventory', group: 'Journal', label: 'Inventory', def: ['KeyI', 'Tab'], tab: 'inventory' },
  { id: 'quests', group: 'Journal', label: 'Quests (pin the ones to follow)', def: ['KeyJ'], tab: 'quests' },
  { id: 'skills', group: 'Journal', label: 'Skills and perk trees', def: ['KeyK'], tab: 'skills' },
  { id: 'magic', group: 'Journal', label: 'Magic and hotbar', def: ['KeyP'], tab: 'magic' },
  { id: 'map', group: 'Journal', label: 'Map (click a known place to travel)', def: ['KeyM'], tab: 'map' },
];
const byId = {};
for (const k of KEYS) byId[k.id] = k;
export function registerKey(k) { if (byId[k.id]) return byId[k.id]; KEYS.push(k); byId[k.id] = k; rebuild(); return k; }

let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { saved = {}; }
let codeMap = {};
export const bound = (id) => { const k = byId[id]; if (!k || k.fixed) return []; return Array.isArray(saved[id]) ? saved[id] : k.def; };
function rebuild() {
  codeMap = {};
  for (const k of KEYS) if (!k.fixed) for (const c of bound(k.id)) if (c && !codeMap[c]) codeMap[c] = k;
}
// journal tabs registered by feature modules with a `key` letter become rows too (Deeds, Codex, ...)
let tabsDone = 0;
export function syncTabs() {
  for (; tabsDone < tabs.length; tabsDone++) {
    const t = tabs[tabsDone];
    if (t.key && !byId[t.id]) { const k = { id: t.id, group: 'Journal', label: t.label, def: ['Key' + t.key.toUpperCase()], tab: t.id }; KEYS.push(k); byId[k.id] = k; }
  }
  rebuild();
}
rebuild();

export const actionFor = (code) => codeMap[code] || null;
export const canon = (k) => k.def[0];                      // the G.keys entry a hold action drives
const handlers = {};
export function bindAction(id, fn) { handlers[id] = fn; }
export function fire(id) { const h = handlers[id]; if (h) { h(); return true; } return false; }
export const hasHandler = (id) => !!handlers[id];

// ---- names for keys
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', CapsLock: 'Caps' };
export function keyName(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
// Gamepad glyphs for the actions a pad can do (see gamepad.js); shown instead of keys while a pad is in use.
export const PAD = { interact: 'Ⓐ', jump: 'Ⓐ', dodge: 'Ⓑ', heal: 'Ⓧ', shout: 'Ⓨ', attack: 'RT', block: 'LT', sprint: 'L3', sneak: 'R3', lockon: 'RB', mana: 'D↓', map: 'Back', pause: 'Start', quests: 'D←', inventory: 'D→', hotbar: 'LB + Ⓐ Ⓑ Ⓧ Ⓨ', look: 'Right stick', forward: 'Left stick' };
// The label to show for an action right now: its first bound key, or the pad button while a pad is in use.
export function glyph(id) {
  if (G.usingPad && PAD[id]) return PAD[id];
  const k = byId[id]; if (!k) return '?';
  if (k.fixed) return k.fixed;
  return keyName(bound(id)[0]);
}
export const keyList = (id) => { const k = byId[id]; return k.fixed ? k.fixed : (bound(id).filter(Boolean).map(keyName).join(' / ') || 'unbound'); };

// ---- rebinding
const RESERVED = ['Escape', 'MetaLeft', 'MetaRight', 'F11', 'F12', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];
// Give `code` to action `id` (slot 0 = main key, 1 = second key). Any other action that held it loses it.
// Returns { ok, took } where `took` is the label of the action that lost the key, if any.
export function rebind(id, slot, code) {
  const k = byId[id];
  if (!k || k.fixed || RESERVED.includes(code)) return { ok: false };
  let took = null;
  for (const o of KEYS) {
    if (o.fixed || o === k) continue;
    const b = bound(o.id), i = b.indexOf(code);
    if (i >= 0) { const nb = b.slice(); nb[i] = null; saved[o.id] = nb.filter((c, j) => c || j === 0); took = o.label; }
  }
  const b = bound(id).slice(); while (b.length <= slot) b.push(null);
  b[slot] = code;
  for (let i = 0; i < b.length; i++) if (i !== slot && b[i] === code) b[i] = null;
  saved[id] = b.filter((c, j) => c || j === 0);
  store(); rebuild();
  return { ok: true, took };
}
export function resetKeys() { saved = {}; store(); rebuild(); }
function store() { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage unavailable */ } }
export const unboundActions = () => KEYS.filter(k => !k.fixed && !bound(k.id).some(Boolean)).map(k => k.label);

// a rebinding row is waiting for a key: main.js hands the next keydown to capture()
let waiting = null;
export const capturing = () => !!waiting;
export function startCapture(id, slot, done) { waiting = { id, slot, done }; }
export function capture(code) {
  const w = waiting; waiting = null;
  if (!w) return;
  w.done(code === 'Escape' ? { ok: false, cancelled: true } : rebind(w.id, w.slot, code));
}
export const groups = () => { const g = []; for (const k of KEYS) if (!g.includes(k.group)) g.push(k.group); return g; };
