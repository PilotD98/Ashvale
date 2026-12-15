// Rebinding keys, on the Controls page of Settings. Each rebindable row of the key table (keys.js) gets
// two buttons, its main key and a second key: press one, then the key to use. Bindings are kept in localStorage.
import { G } from './state.js';
import { registerAction, actions } from './ext.js';
import { notify, esc } from './ui.js';
import { KEYS, bound, keyName, startCapture, resetKeys, unboundActions } from './keys.js';
import { plainRow, rowHTML } from './opts.js';
import { addSettingsRow } from './settings.js';

let waiting = null;        // 'id:slot' of the row waiting for a key
const redraw = () => { if (actions.settings) actions.settings('keep'); };
addSettingsRow(plainRow('Controls', () => {
  let h = '';
  const miss = unboundActions();
  for (const k of KEYS) {
    if (k.fixed) continue;
    const b = bound(k.id);
    const btn = (slot) => `<button class="mini keybtn ${waiting === k.id + ':' + slot ? 'on' : ''}" data-act="rebind" data-arg="${k.id}:${slot}">${waiting === k.id + ':' + slot ? 'Press a key…' : esc(keyName(b[slot]))}</button>`;
    h += rowHTML(esc(k.label), btn(0) + btn(1));
  }
  return `<div class="set-note dim small">Press a button, then the key to use. Esc leaves it as it is. A key can do one thing only: giving it to something new takes it from the old.${miss.length ? ` <span class="warn">Without a key: ${esc(miss.join(', '))}.</span>` : ''}</div>${h}
    <div class="set-row"><span class="sk">All keys</span><div class="sc"><button class="mini" data-act="rebindReset">Back to the defaults</button></div></div>`;
}));
registerAction('rebind', (arg) => {
  const [id, slot] = arg.split(':');
  waiting = arg; redraw();
  startCapture(id, +slot, (r) => {
    waiting = null;
    if (r.cancelled) { /* left as it was */ }
    else if (!r.ok) notify('That key cannot be used', 'warn');
    else if (r.took) notify(`That key was taken from: ${r.took}`, 'warn');
    redraw();
  });
});
registerAction('rebindReset', () => { resetKeys(); redraw(); });
