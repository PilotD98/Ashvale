// Robustness and frame pacing: a render scale that follows the frame time, and a plain message if the
// browser takes the WebGL context away.
import { G } from './state.js';
import { on } from './ext.js';
import { O, onOpt, toggleRow } from './opts.js';
import { addSettingsRow } from './settings.js';

// ---------------------------------------------------------------- adaptive resolution
// Frame time is measured on the real clock. When frames run long for a second the render scale steps down
// (to no less than 60% of the chosen quality's resolution); after a few easy seconds it steps back up.
let basePR = 0, scale = 1, lastT = 0, acc = 0, n = 0, good = 0;
export const renderScale = () => scale;
function setScale(s) {
  s = Math.max(0.6, Math.min(1, Math.round(s * 20) / 20));
  if (s === scale || !G.renderer) return;
  scale = s;
  G.renderer.setPixelRatio(basePR * scale);
  if (G.composer) G.composer.setPixelRatio(basePR * scale);
  if (G.post) G.post.setSize(innerWidth, innerHeight);
}
// one second's worth of frames has been measured: avg is the mean frame time in milliseconds
export function judge(avg) {
  if (avg > 24) { good = 0; setScale(scale - (avg > 40 ? 0.15 : 0.1)); }
  else if (avg < 15) { if (++good >= 3) { good = 0; setScale(scale + 0.1); } }
  else good = 0;
}
on('frame', () => {
  if (!G.renderer) return;
  if (!basePR) basePR = G.renderer.getPixelRatio();
  if (!O.adaptive || window.__pause || !G.running || G.ui) { lastT = 0; return; }
  const t = performance.now();
  if (lastT) { const d = t - lastT; if (d < 250) { acc += d; n++; } }       // a long gap is a hidden tab, not a slow frame
  lastT = t;
  if (acc >= 1000) { judge(acc / n); acc = 0; n = 0; }
});
onOpt((k) => { if (k === 'adaptive' && !O.adaptive) { good = 0; setScale(1); } });
addSettingsRow(toggleRow('Display', 'Adaptive resolution', 'adaptive', 'When frames run long the picture is drawn a little smaller and scaled up, and restored when there is time to spare.'));

// ---------------------------------------------------------------- lost WebGL context
let lostEl = null;
function hook() {
  const c = G.renderer && G.renderer.domElement; if (!c) return false;
  c.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (lostEl) return;
    lostEl = document.createElement('div'); lostEl.id = 'ctxlost';
    lostEl.innerHTML = '<div><div class="logo">The picture was lost</div><p>The browser took the graphics away from the game, which can happen when the computer is short of memory or wakes from sleep. Your last save is safe.</p><button>Reload the game</button></div>';
    lostEl.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(lostEl);
  });
  c.addEventListener('webglcontextrestored', () => { if (lostEl) { lostEl.remove(); lostEl = null; } });
  return true;
}
let hooked = false;
on('frame', () => { if (!hooked) hooked = hook(); });
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).perf = { renderScale, judge, setScale };
