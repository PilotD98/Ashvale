// Gamepad support through the Gamepad API. A pad does nothing that the keyboard and mouse cannot: sticks
// and buttons are turned into the same key-table actions (G.input, see main.js and keys.js), so the two
// can be mixed freely. Glyphs in prompts switch to pad buttons while the pad is the device last used.
//   Left stick move · right stick look · RT attack · LT block · A jump / use · B sidestep · X health potion
//   Y shout · RB lock on · L3 sprint · R3 sneak · D-pad: down magicka potion, left quests, right inventory,
//   up skills · LB + A/B/X/Y hotbar 1-4, LB + D-pad hotbar 5-8 · Back map · Start pause.
// In menus: D-pad or left stick moves between buttons, A presses, B goes back, LB / RB change the journal tab.
import { G } from './state.js';
import { on } from './ext.js';
import { O, optRow, toggleRow } from './opts.js';
import { addSettingsRow } from './settings.js';

const prev = [];                                  // last frame's button states
let padKeys = { KeyW: false, KeyS: false, KeyA: false, KeyD: false, ShiftLeft: false }, sprint = false, navT = 0, focus = null, seenPad = false;
const dz = (v, d) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
function getPad() {
  if (!navigator.getGamepads) return null;
  let pads; try { pads = navigator.getGamepads(); } catch { return null; }
  for (let i = 0; i < pads.length; i++) { const p = pads[i]; if (p && p.connected && p.buttons.length >= 16 && p.axes.length >= 4) return p; }
  return null;
}
const setKey = (code, v) => { if (padKeys[code] !== v) { padKeys[code] = v; G.keys[code] = v; } };
function releaseAll() { for (const c in padKeys) if (padKeys[c]) setKey(c, false); if (G.mouse.padL) { G.mouse.padL = false; G.input.attack(false); } if (G.mouse.padR) { G.mouse.padR = false; G.mouse.right = false; } }

function focusables() { return [...document.querySelectorAll('#panel button:not(:disabled), #panel [data-act].node')].filter(b => b.offsetParent !== null); }
function setFocus(el) { if (focus && focus !== el) focus.classList.remove('padfocus'); focus = el; if (el) { el.classList.add('padfocus'); el.scrollIntoView({ block: 'nearest' }); } }
function moveFocus(dx, dy) {
  const list = focusables(); if (!list.length) return;
  if (!focus || !list.includes(focus)) { setFocus(list.find(b => b.classList.contains('on')) || list[0]); return; }
  const r = focus.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bs = 1e9;
  for (const b of list) {
    if (b === focus) continue;
    const q = b.getBoundingClientRect(), x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy;
    const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
    if (along < 4) continue;
    const s = along + across * 2.5;
    if (s < bs) { bs = s; best = b; }
  }
  if (best) setFocus(best);
}

on('frame', (dt) => {
  const p = getPad();
  if (!p) { if (seenPad) { seenPad = false; releaseAll(); } return; }
  seenPad = true;
  const b = (i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
  const hit = (i) => b(i) && !prev[i];
  const lx = dz(p.axes[0], O.padDead), ly = dz(p.axes[1], O.padDead), rx = dz(p.axes[2], O.padDead), ry = dz(p.axes[3], O.padDead);
  let any = lx || ly || rx || ry;
  for (let i = 0; i < 16; i++) if (b(i)) any = true;
  if (any) G.usingPad = true;
  const I = G.input;

  if (G.running && !G.ui) {
    if (focus) setFocus(null);
    // ---- in the world
    setKey('KeyW', ly < -0.3); setKey('KeyS', ly > 0.3); setKey('KeyA', lx < -0.3); setKey('KeyD', lx > 0.3);
    if (hit(10)) sprint = !sprint;
    if (!(lx || ly)) sprint = false;
    setKey('ShiftLeft', sprint);
    const P = G.player;
    if (!P.dead && (rx || ry)) {
      const s = 2.8 * O.padSens * dt;
      P.yaw -= rx * Math.abs(rx) * s;
      P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - ry * Math.abs(ry) * s * 0.75 * (O.padInvert ? -1 : 1)));
    }
    if (b(7) !== !!G.mouse.padL) { G.mouse.padL = b(7); I.attack(b(7)); }
    if (b(6) !== !!G.mouse.padR) { G.mouse.padR = b(6); G.mouse.right = b(6); }
    if (b(4)) {                                   // LB held: the hotbar
      for (const [btn, slot] of [[0, 0], [1, 1], [2, 2], [3, 3], [12, 4], [15, 5], [13, 6], [14, 7]]) if (hit(btn)) I.hotbar(slot);
    } else {
      if (hit(0)) { if (G.interact) I.press('interact'); else { G.keys.Space = true; setTimeout(() => { G.keys.Space = false; }, 80); } }
      if (hit(1)) I.press('dodge');
      if (hit(2)) I.press('heal');
      if (hit(3)) I.press('shout');
      if (hit(5)) I.press('lockon');
      if (hit(11)) I.press('sneak');
      if (hit(13)) I.press('mana');
      if (hit(14)) I.press('quests');
      if (hit(15)) I.press('inventory');
      if (hit(12)) I.press('skills');
    }
    if (hit(8)) I.press('map');
    if (hit(9)) I.pause();
  } else {
    releaseAll();
    // ---- in a menu
    navT -= dt;
    const dx = (b(15) || lx > 0.6 ? 1 : 0) - (b(14) || lx < -0.6 ? 1 : 0), dy = (b(13) || ly > 0.6 ? 1 : 0) - (b(12) || ly < -0.6 ? 1 : 0);
    if (!dx && !dy) navT = 0;
    else if (navT <= 0) { navT = 0.2; moveFocus(dx, dy); }
    if (hit(0)) { const list = focusables(); if (focus && list.includes(focus)) focus.dispatchEvent(new MouseEvent('click', { bubbles: true })); else if (list.length) setFocus(list[0]); }
    if (hit(1) || (hit(9) && G.running)) I.escape();
    if ((hit(4) || hit(5)) && G.ui === 'journal') {
      const tabs = [...document.querySelectorAll('#panel .tabs button[data-act="tab"]')], i = tabs.findIndex(t => t.classList.contains('on'));
      if (tabs.length) tabs[(i + (hit(5) ? 1 : tabs.length - 1)) % tabs.length].click();
    }
    if (hit(8) && G.ui === 'journal') I.escape();
    if (G.ui === 'photo') { setKey('KeyW', ly < -0.3); setKey('KeyS', ly > 0.3); setKey('KeyA', lx < -0.3); setKey('KeyD', lx > 0.3); }
  }
  for (let i = 0; i < 16; i++) prev[i] = b(i);
});
addSettingsRow(optRow('Controls', 'Gamepad look speed', 'padSens', [[0.6, 'Slow'], [1, 'Normal'], [1.5, 'Fast'], [2.1, 'Very fast']], 'A pad is picked up by itself when you press a button on it.'));
addSettingsRow(optRow('Controls', 'Gamepad dead zone', 'padDead', [[0.1, 'Small'], [0.2, 'Normal'], [0.32, 'Large']], 'Raise it if the view drifts with the sticks at rest.'));
addSettingsRow(toggleRow('Controls', 'Gamepad look up and down', 'padInvert', '', 'Inverted', 'Normal'));
