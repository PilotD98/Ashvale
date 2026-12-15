// Hooks that turn what happens in the game into effects, plus the volume rows on the Settings screen.
//  - footsteps know the ground under the player (grass, road, stone, snow, water; wood where G.stepSurface says so)
//  - enemies have voices: a cry when they notice you, when they strike, when hurt and when they die,
//    each placed where the enemy stands (see sfx.voice in audio.js)
//  - small moments that were silent: chests, delve doors, drinking, searching a body, jumping and landing,
//    spells and arrows striking, a heartbeat at low health
import { A, sfx, setBusVolume, onAudioTick } from './audio.js';
import { G } from './state.js';
import { on } from './ext.js';
import { ground, WATER, surfaceWeights } from './world.js';
import { addSettingsRow, addSetting, sliderRow } from './settings.js';

// ------------------------------------------------------------------ settings
const pct = (v) => Math.round(v * 100) + '%';
for (const [key, bus, label] of [['volMusic', 'music', 'Music volume'], ['volAmb', 'amb', 'Ambience volume'], ['volSfx', 'sfx', 'Effects volume']]) {
  addSetting(key, { def: 1, min: 0, max: 1.5, text: pct, apply: (v) => setBusVolume(bus, v) });
}
// straight after the master volume row
addSettingsRow(() => sliderRow('Music volume', 'volMusic'), 2);
addSettingsRow(() => sliderRow('Ambience volume', 'volAmb'), 3);
addSettingsRow(() => sliderRow('Effects volume', 'volSfx'), 4);

// ------------------------------------------------------------------ footsteps
const SW = [0, 0, 0, 0, 0], KIND = ['grass', 'road', 'stone', 'road', 'snow'];
export function surfaceAt(x, z) {
  if (G.stepSurface) return G.stepSurface;                       // a module may name the floor it has built ('wood', 'stone'...)
  if (G.instance) return G.instance.id === 'arena' ? 'road' : 'stone';
  const h = ground(x, z);
  if (h < WATER + 0.12) return 'water';
  const gx = (ground(x + 1, z) - ground(x - 1, z)) * 0.5, gz = (ground(x, z + 1) - ground(x, z - 1)) * 0.5;
  surfaceWeights(x, z, h, 1 / Math.sqrt(1 + gx * gx + gz * gz), SW);
  let best = 0; for (let i = 1; i < 5; i++) if (SW[i] > SW[best]) best = i;
  return KIND[best];
}
A.step = () => {
  const P = G.player, K = G.keys;
  return { surface: P.swimming ? 'water' : surfaceAt(P.pos.x, P.pos.z), sneak: !!P.crouch, sprint: !!(K.ShiftLeft && K.KeyW && P.sp > 1 && !P.crouch && !P.blocking) };
};

// ------------------------------------------------------------------ enemies and the player's body
let voiceT = 0, idleT = 6, wasGround = true, lastVy = 0, heartT = 0, clock = 0;
on('tick', (dt) => {
  const P = G.player; clock += dt;
  // voices: watch each nearby enemy for the moment it turns on you and the moment it strikes
  let idle = null, n = 0;
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i]; if (e.dead) continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
    if (d2 > 8100 && e.type !== 'dragon') { e._st = e.state; continue; }
    if (e.state === 'chase' && e._st !== 'chase' && clock - voiceT > 0.22 && clock - (e._vt || -9) > 5) { voiceT = clock; e._vt = clock; sfx.voice(e, 'alert'); }
    e._st = e.state;
    const atk = e.atk > 0.5;
    if (atk && !e._atk && Math.random() < 0.75 && clock - voiceT > 0.12) { voiceT = clock; sfx.voice(e, 'attack'); }
    e._atk = atk;
    if (e.state === 'idle' && d2 < 1600 && Math.random() < 1 / ++n) idle = e;
  }
  idleT -= dt;
  if (idleT <= 0) { idleT = 5 + Math.random() * 9; if (idle) sfx.voice(idle, 'idle'); }
  // jumping and landing
  if (!P.dead) {
    if (wasGround && !P.onGround && P.vy > 3) sfx.jump();
    else if (!wasGround && P.onGround && lastVy < -5) { if (P.swimming || ground(P.pos.x, P.pos.z) < WATER + 0.1) sfx.step({ surface: 'water', sprint: true }); else sfx.land(-lastVy / 11); }
    wasGround = P.onGround; lastVy = P.vy;
    // a heartbeat when close to death, quicker the closer
    const k = P.hp / P.maxHp;
    if (k < 0.25 && k > 0) { heartT -= dt; if (heartT <= 0) { heartT = 0.62 + k * 1.6; sfx.heart(1.1 - k * 2); } } else heartT = 0;
  }
});
on('hit', (e, dmg, o) => {
  if (!e || !e.pos) return;
  if (o && o.spell) sfx.thud(e.pos);
  if (!e.dead && Math.random() < 0.6 && clock - (e._ht || -9) > 0.5) { e._ht = clock; sfx.voice(e, 'hurt'); }
});
on('kill', (e) => { if (e && e.pos) sfx.voice(e, 'death'); });
on('hurt', (amount, kind) => { if (kind === 'arrow') sfx.thud(); else if (kind === 'fall') sfx.land(1.6); });
on('chest', (it) => sfx.chest(it && it.pos));
on('instanceLoot', () => sfx.chest());
on('instanceEnter', () => sfx.door());
on('instanceLeave', (id, reason) => { if (reason === 'exit' || reason === 'done') sfx.door(); });
on('potion', () => sfx.drink());
on('loot', () => sfx.loot());
on('travel', () => sfx.whoosh());
const resetBody = () => { wasGround = true; lastVy = 0; heartT = 0; };
on('newGame', resetBody); on('load', resetBody);

// ------------------------------------------------------------------ menus
// A screen opening or closing is seen from the audio tick (ten times a second) rather than hooked into ui.js;
// the pause menu and the title are left to the click of the button that leads to them.
let lastUI = null;
onAudioTick(() => {
  const u = G.running ? G.ui || null : null;
  if (u !== lastUI) { if (u && !lastUI && u !== 'pause' && u !== 'dead') sfx.uiOpen(); else if (!u && lastUI && lastUI !== 'dead') sfx.uiClose(); lastUI = u; }
});
let hoverEl = null;
if (typeof document !== 'undefined') document.addEventListener('pointerover', (ev) => {
  const b = ev.target && ev.target.closest ? ev.target.closest('button[data-act]') : null;
  if (b !== hoverEl) { hoverEl = b; if (b && !b.disabled) sfx.uiHover(); }
}, true);
