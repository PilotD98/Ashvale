// Synthesized sound via WebAudio: no asset files. This file owns the audio context, the mix
// (music / ambience / effects buses -> master volume -> limiter -> output) and the effects (`sfx.*`).
// The score lives in music.js, the ambience beds in ambience.js, the game hooks for effects in foley.js.
// Nothing here throws when WebAudio is missing: every entry point checks for the context first.
import { G } from './state.js';

// Shared handle for the other audio modules. `music`, `amb` and `sfx` are the bus inputs to connect to.
export const A = {
  ctx: null, music: null, amb: null, sfx: null, bus: {}, noise: null, cave: null, out: null,
  key: 62,                               // MIDI root of the music now playing: the chimes below tune themselves to it
  stats: { created: 0, ended: 0 },       // voices started / finished and disconnected (for leak checks)
  step: null,                            // () => ({ surface, sprint, sneak }), set by foley.js
};
let ctx = null, master = null, volMul = 1, mute = false, cur = null, timer = 0;
const vols = { music: 1, amb: 1, sfx: 1 }, BASE = { music: 0.45, amb: 0.6, sfx: 0.8 };
const ready = [], tickers = [];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = (a, b) => a + Math.random() * (b - a);

// Run fn(A) once the context exists (straight away if it already does).
export function onAudio(fn) { if (ctx) fn(A); else ready.push(fn); }
// fn(now) about ten times a second while the context runs and the tab is visible. The score and the
// ambience are driven from here, not from the render loop, so they cost nothing per frame.
export function onAudioTick(fn) { tickers.push(fn); }
// Count a voice and free its nodes when its source ends.
export function reap(src, a, b, c, d) {
  const mine = src.context === ctx;      // offline renders (tests) are not counted: their voices never report back
  if (mine) A.stats.created++;
  src.onended = () => { if (mine) A.stats.ended++; try { src.disconnect(); a && a.disconnect(); b && b.disconnect(); c && c.disconnect(); d && d.disconnect(); } catch { /* already gone */ } };
}
// A reverb impulse made of decaying noise.
export function makeIR(c, seconds, decay = 2.4, damp = 0.5) {
  const n = Math.floor(c.sampleRate * seconds), buf = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) { const e = Math.pow(1 - i / n, decay), k = damp * (i / n); lp += ((Math.random() * 2 - 1) - lp) * (1 - k); d[i] = lp * e; }
  }
  return buf;
}
export function makeNoise(c, seconds = 2) {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {}); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    // buses -> master volume -> limiter (a fast compressor, then a soft clip that cannot pass 0.89, about -1 dBFS) -> output
    master = c.createGain(); master.gain.value = volMul;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.22;
    const pre = c.createGain(); pre.gain.value = 0.5;
    const clip = c.createWaveShaper(), N = 1024, curve = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.19 * Math.tanh((a - 0.7) / 0.19)); }
    clip.curve = curve;
    master.connect(comp); comp.connect(pre); pre.connect(clip); clip.connect(c.destination);
    for (const k of ['music', 'amb', 'sfx']) {
      const b = { in: c.createGain(), duck: c.createGain(), vol: c.createGain(), d: 1 };
      b.vol.gain.value = BASE[k] * vols[k];
      b.in.connect(b.duck); b.duck.connect(b.vol); b.vol.connect(master);
      A.bus[k] = b; A[k] = b.in;
    }
    A.noise = makeNoise(c);
    // a stone room for the effects: silent outdoors, opened by ambience.js inside the delves
    A.cave = c.createGain(); A.cave.gain.value = 0;
    const conv = c.createConvolver(); conv.buffer = makeIR(c, 1.9, 2.2, 0.7);
    A.sfx.connect(A.cave); A.cave.connect(conv); conv.connect(A.bus.sfx.duck);
    A.out = clip; A.ctx = ctx = c; cur = A.sfx;
    if (!timer) timer = setInterval(tick, 100);
    for (const fn of ready.splice(0)) { try { fn(A); } catch (e) { console.warn('audio module failed to start', e); } }
  } catch (e) { ctx = A.ctx = null; }
}
// The context may only start from a user gesture: the first click or key anywhere does it (so the title
// theme can play), and the title buttons call initAudio() as before.
if (typeof window !== 'undefined') {
  const unlock = () => { initAudio(); if (ctx && ctx.state === 'running') { removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); } };
  addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);
  // a hidden tab makes no sound and schedules nothing
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });
}
function duck(name, v, now) { const b = A.bus[name]; if (b.d !== v) { b.d = v; b.duck.gain.setTargetAtTime(v, now, 0.12); } }
function tick() {
  if (!ctx || document.hidden || ctx.state !== 'running') return;
  const now = ctx.currentTime, paused = G.running && G.ui === 'pause', menu = G.running && !!G.ui && !paused;
  // the pause menu pulls everything down; other menus (journal, talk, trade) only hush the world
  duck('music', paused ? 0.4 : 1, now); duck('amb', paused ? 0.12 : menu ? 0.5 : 1, now);
  for (let i = 0; i < tickers.length; i++) { try { tickers[i](now); } catch (e) { if (!tick.warned) { tick.warned = true; console.warn('audio tick failed', e); } } }
}

export function setVolume(v) { setMasterVolume(v / 0.35); }
// Master volume from the Settings screen: 0–1.5 (works before the audio context exists).
export function setMasterVolume(m) { volMul = m; if (master) master.gain.setTargetAtTime(m, ctx.currentTime, 0.03); }
// Music / ambience / effects volumes from the Settings screen: name 'music' | 'amb' | 'sfx', 0–1.5.
export function setBusVolume(name, v) { if (!(name in vols)) return; vols[name] = v; if (A.bus[name]) A.bus[name].vol.gain.setTargetAtTime(BASE[name] * v, ctx.currentTime, 0.03); }
export const busVolume = (name) => vols[name];

// Test helper: measure RMS and peak on a bus ('music' | 'amb' | 'sfx') or after the limiter ('master') for `ms`.
const taps = {};
export function meter(name, ms = 1000) {
  if (!ctx) return Promise.resolve(null);
  let an = taps[name];
  if (!an) { an = taps[name] = ctx.createAnalyser(); an.fftSize = 2048; (name === 'master' ? A.out : A.bus[name].vol).connect(an); }
  const buf = new Float32Array(an.fftSize);
  return new Promise((res) => {
    let sum = 0, n = 0, peak = 0, bad = 0; const t0 = performance.now();
    const iv = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) { const v = buf[i]; if (v !== v) bad++; else { sum += v * v; n++; if (Math.abs(v) > peak) peak = Math.abs(v); } }
      if (performance.now() - t0 >= ms) { clearInterval(iv); res({ rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(5), peak: +peak.toFixed(4), nan: bad }); }
    }, 30);
  });
}

// ------------------------------------------------------------------ building blocks
// An oscillator with a pitch slide and a short attack (no clicks), into the current destination.
function tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0, atk = 0.004) {
  if (mute) return;
  const t = ctx.currentTime + delay + 0.004;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(atk, dur * 0.5)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(cur); o.start(t); o.stop(t + dur + 0.03); reap(o, g);
}
// Filtered noise with a filter sweep.
function noise(dur, vol = 0.3, freq = 1200, q = 1, type = 'bandpass', slide = 1, delay = 0, atk = 0.004) {
  if (mute) return;
  const t = ctx.currentTime + delay + 0.004;
  const s = ctx.createBufferSource(); s.buffer = A.noise; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slide !== 1) f.frequency.exponentialRampToValueAtTime(clamp(freq * slide, 30, 18000), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(atk, dur * 0.5)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(cur); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03); reap(s, f, g);
}
// A voice: a buzzing source whose pitch glides f0 -> f1 (-> f2), roughened by amplitude wobble `am` Hz
// and shaped by one or two resonances. Growls, roars, groans and shouts are all made from this.
function vox(o) {
  if (mute) return;
  const t = ctx.currentTime + (o.delay || 0) + 0.004, dur = o.dur, vol = o.vol ?? 0.3;
  const s = ctx.createOscillator(); s.type = o.type || 'sawtooth';
  s.frequency.setValueAtTime(o.f0, t); s.frequency.exponentialRampToValueAtTime(o.f1 || o.f0, t + dur * (o.f2 ? 0.45 : 1));
  if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = ctx.createGain(), atk = o.atk ?? 0.03;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.setValueAtTime(vol, t + Math.max(atk, dur * 0.55)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const f = ctx.createBiquadFilter(); f.type = o.ftype || 'bandpass'; f.Q.value = o.q ?? 2;
  f.frequency.setValueAtTime(o.fa, t); if (o.fb) f.frequency.exponentialRampToValueAtTime(o.fb, t + dur);
  let l = null, lg = null;
  if (o.am) {   // wobble the loudness for a rasp or a rattle (its own stage, so the envelope still closes to silence)
    lg = ctx.createGain(); lg.gain.value = 1 - (o.amDepth ?? 0.6) * 0.5;
    l = ctx.createOscillator(); l.type = 'sawtooth'; l.frequency.value = o.am;
    const ld = ctx.createGain(); ld.gain.value = (o.amDepth ?? 0.6) * 0.5; l.connect(ld); ld.connect(lg.gain);
    s.connect(f); f.connect(lg); lg.connect(g); l.start(t); l.stop(t + dur + 0.03);
  } else { s.connect(f); f.connect(g); }
  g.connect(cur);
  s.start(t); s.stop(t + dur + 0.03); reap(s, f, g, l, lg);
}
// Place what follows in the world: pan by bearing from the camera, fade and muffle with distance.
// Returns false (and silences the rest of the effect) when it is too far away to hear.
function to(pos, dur = 1.5, ref = 8, boost = 1) {
  if (!pos || pos.x === undefined || !G.camera) return true;
  const c = G.camera, m = c.matrixWorld.elements, dx = pos.x - c.position.x, dy = (pos.y ?? c.position.y) - c.position.y, dz = pos.z - c.position.z, d = Math.hypot(dx, dy, dz);
  if (d > 120) { mute = true; return false; }
  if (d < 1.2 && boost === 1) return true;
  const k = ref / (ref + Math.max(0, d - 2)) * boost;
  const g = ctx.createGain(); g.gain.value = k;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(18000 * Math.pow(k / boost, 0.8), 900, 18000);
  g.connect(lp);
  let p = null;
  if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = d < 0.01 ? 0 : clamp((dx * m[0] + dy * m[1] + dz * m[2]) / d, -1, 1) * 0.85; lp.connect(p); p.connect(A.sfx); } else lp.connect(A.sfx);
  A.stats.created++;
  setTimeout(() => { A.stats.ended++; try { g.disconnect(); lp.disconnect(); p && p.disconnect(); } catch { /* gone */ } }, (dur + 0.5) * 1000);
  cur = g;
  return true;
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// a small bell-like note relative to the key of the music now playing (semitones above its root)
const chime = (semi, dur, vol, delay = 0, type = 'triangle') => { const f = mtof(A.key + 12 + semi); tone(f, dur, type, vol, 1, delay, 0.006); tone(f * 2, dur * 0.6, 'sine', vol * 0.35, 1, delay, 0.004); };

// ------------------------------------------------------------------ footsteps
// One recipe per surface. `k` is loudness (sprint up, sneak down), `p` a little random pitch.
const STEPS = {
  grass: (k, p) => { noise(0.10, 0.10 * k, 650 * p, 0.7, 'bandpass', 0.6, 0, 0.012); tone(72 * p, 0.07, 'sine', 0.10 * k, 0.6); },
  road:  (k, p) => { noise(0.07, 0.11 * k, 1100 * p, 0.9, 'bandpass', 0.7); noise(0.035, 0.05 * k, 2700 * p, 1.5, 'bandpass', 1, 0.03); tone(85 * p, 0.06, 'sine', 0.11 * k, 0.6); },
  stone: (k, p) => { tone(170 * p, 0.045, 'triangle', 0.13 * k, 0.5, 0, 0.002); noise(0.03, 0.10 * k, 2100 * p, 1.2, 'highpass', 1, 0, 0.002); noise(0.09, 0.03 * k, 900 * p, 2, 'bandpass', 1, 0.02); },
  snow:  (k, p) => { noise(0.17, 0.12 * k, 1900 * p, 1.1, 'bandpass', 0.45, 0, 0.02); noise(0.06, 0.06 * k, 3400 * p, 3, 'bandpass', 0.7, 0.05, 0.01); tone(60, 0.08, 'sine', 0.06 * k, 0.7); },
  wood:  (k, p) => { tone(185 * p, 0.09, 'sine', 0.16 * k, 0.62, 0, 0.002); noise(0.05, 0.09 * k, 420 * p, 3, 'bandpass'); noise(0.02, 0.04 * k, 2400, 1, 'highpass'); },
  water: (k, p) => { noise(0.24, 0.13 * k, 1300 * p, 0.7, 'lowpass', 0.4, 0, 0.015); noise(0.10, 0.06 * k, 2600 * p, 2.5, 'bandpass', 1.4, 0.05, 0.01); tone(120 * p, 0.09, 'sine', 0.07 * k, 0.5); },
};
function step(o) {
  o = o && o.surface ? o : (A.step ? A.step() : null) || { surface: 'grass' };
  const k = (o.sprint ? 1.4 : o.sneak ? 0.32 : 1) * R(0.8, 1.1) * 1.5;
  (STEPS[o.surface] || STEPS.grass)(k, R(0.88, 1.14));
}

// ------------------------------------------------------------------ creature voices
// family -> kind ('alert' | 'attack' | 'hurt' | 'death' | 'idle'). `s` scales with the size of the creature
// (bigger is lower and louder), `p` is a little random pitch.
const VOICES = {
  wolf: {
    alert: (s, p) => { vox({ f0: 105 * p / s, f1: 88 * p / s, dur: 0.75, vol: 0.2 * s, am: 31, fa: 480, fb: 380, q: 1.6 }); noise(0.7, 0.07, 700, 1.2, 'bandpass', 0.8, 0, 0.1); },
    attack: (s, p) => { vox({ f0: 250 * p / s, f1: 150 * p / s, dur: 0.14, vol: 0.26 * s, fa: 950, q: 2.2, atk: 0.008 }); noise(0.09, 0.14, 1500, 1.2); vox({ f0: 230 * p / s, f1: 140 * p / s, dur: 0.12, vol: 0.2 * s, fa: 900, q: 2.2, atk: 0.008, delay: 0.17 }); },
    hurt: (s, p) => vox({ f0: 720 * p / s, f1: 380 * p / s, dur: 0.2, vol: 0.14, type: 'triangle', fa: 1500, q: 1, atk: 0.01 }),
    death: (s, p) => vox({ f0: 560 * p / s, f1: 420 * p / s, f2: 190 / s, dur: 0.8, vol: 0.14, type: 'triangle', fa: 1200, fb: 500, q: 1 }),
    idle: (s, p) => { vox({ f0: 290 * p, f1: 430 * p, f2: 300 * p, dur: 2.6, vol: 0.13, type: 'triangle', fa: 900, q: 1.2, atk: 0.35 }); vox({ f0: 292 * p, f1: 434 * p, f2: 296 * p, dur: 2.6, vol: 0.04, fa: 1300, q: 2, atk: 0.4 }); },
  },
  bear: {
    alert: (s, p) => { vox({ f0: 82 * p / s, f1: 60 * p / s, dur: 1.2, vol: 0.3, am: 19, fa: 420, fb: 300, q: 1.2, atk: 0.08 }); noise(1.1, 0.14, 320, 0.7, 'lowpass', 0.6, 0, 0.1); },
    attack: (s, p) => { vox({ f0: 105 * p / s, f1: 62 * p / s, dur: 0.4, vol: 0.3, am: 24, fa: 520, fb: 320, q: 1.2 }); noise(0.3, 0.12, 450, 0.8, 'lowpass', 0.6); },
    hurt: (s, p) => vox({ f0: 140 * p / s, f1: 85 * p / s, dur: 0.3, vol: 0.22, am: 27, fa: 600, q: 1.2 }),
    death: (s, p) => { vox({ f0: 95 * p / s, f1: 70 / s, f2: 42 / s, dur: 1.5, vol: 0.28, am: 15, fa: 420, fb: 200, q: 1.1, atk: 0.06 }); noise(1.3, 0.1, 300, 0.7, 'lowpass', 0.4, 0, 0.1); },
    idle: (s, p) => vox({ f0: 70 * p / s, f1: 58 * p / s, dur: 0.7, vol: 0.14, am: 14, fa: 300, q: 1 }),
  },
  draugr: {
    alert: (s, p) => { vox({ f0: 74 * p / s, f1: 62 * p / s, dur: 1.3, vol: 0.2, am: 11, amDepth: 0.8, fa: 520, fb: 300, q: 4, atk: 0.15 }); noise(1.3, 0.13, 620, 5, 'bandpass', 0.55, 0, 0.2); },
    attack: (s, p) => { vox({ f0: 96 * p / s, f1: 70 * p / s, dur: 0.32, vol: 0.2, am: 17, fa: 700, fb: 420, q: 3 }); noise(0.3, 0.12, 900, 4, 'bandpass', 0.6, 0, 0.03); },
    hurt: (s, p) => { noise(0.25, 0.4, 800 * p, 4, 'bandpass', 0.6, 0, 0.02); vox({ f0: 110 * p / s, f1: 80 / s, dur: 0.22, vol: 0.12, am: 19, fa: 600, q: 3 }); },
    death: (s, p) => { vox({ f0: 88 * p / s, f1: 60 / s, f2: 38 / s, dur: 1.6, vol: 0.2, am: 9, amDepth: 0.9, fa: 560, fb: 200, q: 4, atk: 0.05 }); noise(1.5, 0.12, 700, 5, 'bandpass', 0.3, 0, 0.1); },
    idle: (s, p) => noise(1.4, 0.07, 500 * p, 6, 'bandpass', 0.7, 0, 0.5),
  },
  spider: {
    alert: (s, p) => { for (let i = 0; i < 9; i++) noise(0.018, 0.14, R(3200, 5200) * p / s, 6, 'bandpass', 1, i * R(0.03, 0.045), 0.002); noise(0.5, 0.07, 5000, 1, 'highpass', 1, 0, 0.1); },
    attack: (s, p) => { noise(0.3, 0.16, 4200 * p / s, 1.2, 'highpass', 1.3, 0, 0.03); for (let i = 0; i < 4; i++) noise(0.015, 0.12, 4000 / s, 6, 'bandpass', 1, i * 0.03, 0.002); },
    hurt: (s, p) => vox({ f0: 1900 * p / s, f1: 1300 * p / s, dur: 0.12, vol: 0.07, type: 'square', fa: 2600, q: 2, atk: 0.005 }),
    death: (s, p) => { vox({ f0: 2100 * p / s, f1: 900 / s, dur: 0.4, vol: 0.08, type: 'square', am: 40, fa: 2400, fb: 1200, q: 2 }); for (let i = 0; i < 6; i++) noise(0.02, 0.1, 3600 / s, 6, 'bandpass', 1, 0.1 + i * 0.07, 0.002); },
    idle: (s, p) => { for (let i = 0; i < 5; i++) noise(0.02, 0.22, R(3400, 4800) / s, 6, 'bandpass', 1, i * R(0.05, 0.09), 0.002); },
  },
  dragon: {
    alert: () => roar(1), attack: () => roar(0.7), hurt: (s, p) => vox({ f0: 300 * p, f1: 180, dur: 0.5, vol: 0.2, am: 30, fa: 900, fb: 500, q: 1.5 }),
    death: () => { roar(1.2); vox({ f0: 240, f1: 120, f2: 45, dur: 3.2, vol: 0.3, am: 13, fa: 700, fb: 180, q: 1.4, atk: 0.1, delay: 0.5 }); }, idle: () => roar(0.5),
  },
  human: {
    alert: (s, p) => { vox({ f0: 150 * p / s, f1: 205 * p / s, f2: 140 * p / s, dur: 0.36, vol: 0.17, fa: 720, q: 3, atk: 0.02 }); vox({ f0: 150 * p / s, f1: 205 * p / s, f2: 140 * p / s, dur: 0.36, vol: 0.08, fa: 1250, q: 5, atk: 0.02 }); },
    attack: (s, p) => { vox({ f0: 140 * p / s, f1: 100 * p / s, dur: 0.17, vol: 0.17, fa: 640, q: 3, atk: 0.012 }); noise(0.1, 0.05, 1800, 1, 'bandpass', 1, 0, 0.02); },
    hurt: (s, p) => vox({ f0: 190 * p / s, f1: 130 * p / s, dur: 0.2, vol: 0.15, fa: 800, q: 3, atk: 0.01 }),
    death: (s, p) => { vox({ f0: 185 * p / s, f1: 140 * p / s, f2: 80 / s, dur: 0.7, vol: 0.17, fa: 700, fb: 420, q: 3 }); noise(0.5, 0.05, 1200, 1, 'bandpass', 0.5, 0.1, 0.05); },
    idle: () => {},
  },
  golem: {
    alert: (s, p) => { noise(1.4, 0.3, 180, 0.8, 'lowpass', 0.6, 0, 0.2); vox({ f0: 48 * p, f1: 38, dur: 1.4, vol: 0.3, am: 8, fa: 200, q: 1, ftype: 'lowpass', atk: 0.2 }); for (let i = 0; i < 5; i++) noise(0.05, 0.12, R(500, 1400), 3, 'bandpass', 0.6, R(0, 1.1)); },
    attack: (s, p) => { noise(0.4, 0.3, 220, 0.8, 'lowpass', 0.5); tone(55 * p, 0.35, 'sine', 0.3, 0.6); },
    hurt: (s, p) => { noise(0.1, 0.4, 1300 * p, 2); tone(150 * p, 0.12, 'triangle', 0.2, 0.6); },
    death: () => { noise(2.2, 0.35, 240, 0.7, 'lowpass', 0.3, 0, 0.05); tone(50, 1.6, 'sine', 0.3, 0.5); for (let i = 0; i < 12; i++) noise(0.06, 0.14, R(400, 1600), 3, 'bandpass', 0.6, R(0.1, 2)); },
    idle: () => { noise(0.9, 0.3, 170, 0.8, 'lowpass', 0.7, 0, 0.3); noise(0.06, 0.12, 900, 3, 'bandpass', 0.6, 0.4); },
  },
};
// The big roar: a low rasp, a torn upper voice and a wash of breath.
function roar(k = 1) {
  vox({ f0: 68, f1: 52, f2: 40, dur: 1.9 * k, vol: 0.38, am: 21, fa: 380, fb: 240, q: 1.1, atk: 0.08 });
  vox({ f0: 330, f1: 420, f2: 210, dur: 1.6 * k, vol: 0.13, am: 43, fa: 1100, fb: 600, q: 2, atk: 0.12 });
  noise(1.8 * k, 0.26, 260, 0.6, 'lowpass', 2.2, 0, 0.15); noise(1.2 * k, 0.07, 2600, 0.8, 'bandpass', 0.5, 0.1, 0.2);
}
const LOUD = { wolf: 2.6, bear: 2, draugr: 3.6, spider: 3.2, dragon: 1.6, human: 2.4, golem: 1.6 };   // the filters that shape a voice also thin it: make up the level per family
export function familyOf(e) {
  const d = e.def || e, m = String(d.model || e.type || '');
  if (m === 'dragon') return 'dragon';
  if (/spider|brood/.test(m)) return 'spider';
  if (/wolf|hound/.test(m)) return 'wolf';
  if (/bear|maw|boar|troll/.test(m)) return 'bear';
  if (/warden|golem|stone/.test(m)) return 'golem';
  if (d.undead || /draugr|wight|lord|thrall|barrow|skelet/.test(m)) return 'draugr';
  if (e.parts && e.parts.quad) return 'wolf';
  return 'human';
}

// ------------------------------------------------------------------ the effects
// Names and call shapes are fixed (other modules call them). Every one may be given a world position
// ({x, y, z}) as its first argument: it is then panned and faded by where it is. Without one it plays centred.
const raw = {
  swing: (pos) => { if (!to(pos, 0.5)) return; const p = R(0.85, 1.15); noise(0.24, 0.42, 520 * p, 0.9, 'bandpass', 3.2, 0, 0.07); noise(0.2, 0.2, 240 * p, 0.7, 'lowpass', 1.8, 0.02, 0.06); noise(0.1, 0.09, 3800 * p, 1.5, 'bandpass', 0.6, 0.09, 0.03); },
  hit: (pos) => { if (!to(pos, 0.5)) return; const p = R(0.9, 1.12); tone(150 * p, 0.16, 'sine', 0.34, 0.33, 0, 0.002); noise(0.09, 0.3, 850 * p, 0.9, 'bandpass', 0.5, 0, 0.002); noise(0.05, 0.14, 3200 * p, 1.2, 'highpass', 1, 0, 0.001); tone(2350 * p, 0.07, 'triangle', 0.05, 0.9, 0.004, 0.001); tone(3140 * p, 0.05, 'sine', 0.03, 0.9, 0.004, 0.001); },
  hurt: () => { tone(95, 0.16, 'sine', 0.3, 0.5, 0, 0.002); noise(0.1, 0.2, 500, 0.8, 'lowpass', 0.6, 0, 0.002); vox({ f0: 175 * R(0.92, 1.08), f1: 120, dur: 0.22, vol: 0.12, fa: 760, q: 3, atk: 0.01, delay: 0.03 }); },
  block: (pos) => { if (!to(pos, 0.6)) return; const p = R(0.92, 1.08); tone(210 * p, 0.14, 'triangle', 0.22, 0.6, 0, 0.002); noise(0.07, 0.24, 2400 * p, 1.4, 'bandpass', 0.7, 0, 0.001); tone(960 * p, 0.16, 'triangle', 0.1, 0.85, 0, 0.002); tone(1430 * p, 0.1, 'sine', 0.05, 0.9, 0, 0.002); },
  fire: (pos) => { if (!to(pos, 0.9)) return; noise(0.55, 0.3, 320, 0.6, 'lowpass', 5, 0, 0.05); noise(0.5, 0.12, 1400, 0.8, 'bandpass', 2.2, 0.03, 0.08); tone(120, 0.3, 'sine', 0.12, 0.5, 0, 0.02); for (let i = 0; i < 3; i++) noise(0.025, 0.08, R(2500, 5000), 3, 'bandpass', 1, R(0.05, 0.4), 0.002); },
  boom: (pos) => { if (!to(pos, 1.6, 14)) return; tone(82, 0.7, 'sine', 0.42, 0.36, 0, 0.003); noise(0.9, 0.4, 420, 0.6, 'lowpass', 0.25, 0, 0.004); noise(0.25, 0.2, 2200, 0.7, 'bandpass', 0.3, 0, 0.002); noise(1.3, 0.08, 160, 0.7, 'lowpass', 0.6, 0.15, 0.2); },
  frost: (pos) => { if (!to(pos, 1)) return; noise(0.65, 0.22, 4600, 3, 'bandpass', 0.4, 0, 0.03); noise(0.5, 0.08, 9000, 1, 'highpass', 1, 0, 0.1); for (let i = 0; i < 5; i++) tone(R(1800, 4200), R(0.12, 0.3), 'sine', 0.035, 0.97, i * 0.07 + R(0, 0.04), 0.003); tone(1250, 0.45, 'sine', 0.06, 0.55); },
  heal: () => { [0, 4, 7, 12].forEach((s, i) => chime(s, 0.7, 0.075, i * 0.09, 'sine')); noise(0.9, 0.035, 5200, 2, 'bandpass', 1.5, 0, 0.3); },
  zap: (pos) => { if (!to(pos, 0.8)) return; noise(0.05, 0.4, 3000, 0.5, 'highpass', 1, 0, 0.001); noise(0.3, 0.26, 2100, 0.6, 'bandpass', 0.4, 0.01, 0.004); vox({ f0: 95, f1: 60, dur: 0.28, vol: 0.16, am: 95, fa: 1600, fb: 500, q: 0.8, atk: 0.003 }); noise(0.5, 0.1, 240, 0.7, 'lowpass', 0.6, 0.05, 0.03); },
  shout: () => { vox({ f0: 96, f1: 122, f2: 70, dur: 1.05, vol: 0.34, am: 26, amDepth: 0.35, fa: 620, fb: 420, q: 1.6, atk: 0.04 }); vox({ f0: 192, f1: 244, f2: 140, dur: 0.95, vol: 0.13, fa: 1150, fb: 800, q: 3, atk: 0.04 }); noise(1.0, 0.36, 260, 0.5, 'lowpass', 3, 0, 0.05); tone(52, 0.9, 'sine', 0.3, 0.6, 0.03, 0.02); },
  pickup: () => { const p = R(0.95, 1.06); noise(0.06, 0.1, 1700 * p, 1.2, 'bandpass', 0.6, 0, 0.004); tone(520 * p, 0.09, 'triangle', 0.1, 1.25, 0.01); tone(780 * p, 0.12, 'triangle', 0.09, 1, 0.07); },
  gold: () => { for (let i = 0; i < 3; i++) { const f = R(2600, 4400); tone(f, R(0.07, 0.13), 'sine', 0.05, 1, i * R(0.04, 0.07), 0.001); tone(f * 1.48, 0.06, 'sine', 0.025, 1, i * 0.055, 0.001); } noise(0.03, 0.05, 6000, 2, 'bandpass', 1, 0, 0.001); },
  level: () => { [0, 7, 12, 14, 19].forEach((s, i) => chime(s, 0.55, 0.07, i * 0.085)); },
  quest: () => { chime(0, 0.7, 0.075); chime(7, 0.8, 0.075, 0.13); chime(12, 1.0, 0.06, 0.26, 'sine'); },
  discover: () => { chime(-5, 1.0, 0.06, 0, 'sine'); chime(0, 1.1, 0.06, 0.17, 'sine'); chime(7, 1.3, 0.055, 0.34, 'sine'); },
  roar: (pos) => { if (!to(pos, 2.4, 30)) return; roar(1); },
  arrow: (pos) => { if (!to(pos, 0.6)) return; const p = R(0.92, 1.1); tone(240 * p, 0.09, 'triangle', 0.14, 0.55, 0, 0.001); tone(118 * p, 0.14, 'sine', 0.1, 0.8, 0, 0.002); noise(0.22, 0.14, 2800 * p, 2.2, 'bandpass', 0.45, 0.02, 0.03); },
  death: (pos) => { if (!to(pos, 0.8)) return; tone(88, 0.22, 'sine', 0.26, 0.5, 0.12, 0.004); noise(0.2, 0.14, 380, 0.8, 'lowpass', 0.6, 0.12, 0.006); noise(0.25, 0.05, 1400, 0.8, 'bandpass', 0.6, 0.16, 0.03); },
  step,
  skill: () => { chime(7, 0.3, 0.06); chime(12, 0.45, 0.06, 0.1); },
  ui: () => { tone(1150, 0.04, 'triangle', 0.09, 0.8, 0, 0.001); noise(0.014, 0.05, 3400, 2, 'bandpass', 1, 0, 0.001); },
  parry: (pos) => { if (!to(pos, 0.8)) return; tone(1520, 0.3, 'triangle', 0.2, 0.97, 0, 0.001); tone(2290, 0.24, 'sine', 0.11, 0.98, 0.003, 0.001); tone(3410, 0.16, 'sine', 0.05, 0.98, 0.003, 0.001); noise(0.06, 0.26, 4200, 2.5, 'bandpass', 1, 0, 0.001); tone(180, 0.1, 'sine', 0.16, 0.6, 0, 0.002); },
  heavy: (pos) => { if (!to(pos, 0.9)) return; noise(0.5, 0.16, 300, 0.8, 'bandpass', 3, 0, 0.3); vox({ f0: 120, f1: 150, f2: 85, dur: 0.5, vol: 0.14, am: 23, fa: 560, q: 2, atk: 0.1 }); tone(62, 0.45, 'sine', 0.14, 1.5, 0, 0.2); },
  star: () => { tone(2100, 1.5, 'sine', 0.09, 0.22, 0, 0.1); tone(3150, 1.3, 'sine', 0.04, 0.22, 0, 0.1); noise(1.4, 0.16, 3400, 1, 'bandpass', 0.18, 0, 0.3); },
  event: () => { tone(mtof(A.key - 12), 0.9, 'sawtooth', 0.05, 1, 0, 0.08); tone(mtof(A.key - 5), 1.1, 'sawtooth', 0.05, 1, 0.22, 0.08); tone(mtof(A.key), 1.5, 'sawtooth', 0.045, 1, 0.44, 0.08); tone(70, 0.5, 'sine', 0.3, 0.5, 0, 0.003); noise(0.3, 0.14, 300, 0.7, 'lowpass', 0.5); },
  forge: () => { for (const d of [0, 0.24]) { const p = R(0.96, 1.04); tone(1260 * p, 0.4, 'triangle', 0.11, 0.99, d, 0.001); tone(1905 * p, 0.3, 'sine', 0.07, 0.99, d, 0.001); tone(3020 * p, 0.2, 'sine', 0.035, 0.99, d, 0.001); noise(0.04, 0.3, 2600, 1.5, 'bandpass', 1, d, 0.001); tone(160, 0.08, 'sine', 0.16, 0.6, d, 0.002); } noise(0.7, 0.05, 3000, 1, 'highpass', 1, 0.45, 0.05); },
  deed: () => { [0, 4, 7, 12].forEach((s, i) => chime(s, 0.6, 0.07, i * 0.09)); chime(19, 1.0, 0.045, 0.36, 'sine'); noise(0.6, 0.04, 6500, 2, 'bandpass', 1, 0.36, 0.1); },
  jewel: () => { tone(1175, 0.2, 'sine', 0.1, 1, 0, 0.002); tone(1568, 0.32, 'sine', 0.085, 1, 0.08, 0.002); tone(2349, 0.55, 'sine', 0.055, 1, 0.16, 0.002); tone(4698, 0.3, 'sine', 0.02, 1, 0.16, 0.002); },
  mine: (pos) => { if (!to(pos, 0.5)) return; const p = R(0.9, 1.1); noise(0.05, 0.3, 2100 * p, 2, 'bandpass', 0.7, 0, 0.001); tone(1700 * p, 0.12, 'triangle', 0.07, 0.95, 0, 0.001); tone(240 * p, 0.1, 'sine', 0.16, 0.5, 0, 0.002); for (let i = 0; i < 3; i++) noise(0.03, 0.06, R(900, 2400), 3, 'bandpass', 1, R(0.06, 0.3), 0.002); },
  // ---- new in the sound pass (called from foley.js, ambience.js and free for any module to use)
  voice: (e, kind = 'alert') => {
    if (!e) return;
    const fam = familyOf(e);
    if (!to(e.pos, 2.5, kind === 'idle' ? 22 : e.def && e.def.boss ? 16 : 9, LOUD[fam])) return;
    const d = e.def || {}, size = clamp(Math.sqrt((d.height || 1.8) / (d.model === 'dragon' ? 4 : familyOf(e) === 'wolf' ? 1.1 : familyOf(e) === 'bear' ? 1.8 : familyOf(e) === 'spider' ? 1.0 : 1.9)) * (e.elite ? 1.08 : 1), 0.8, 1.5);
    const v = VOICES[fam]; (v[kind] || v.alert)(size, R(0.92, 1.09));
  },
  chest: (pos) => { if (!to(pos, 1)) return; vox({ f0: 210, f1: 330, f2: 260, dur: 0.42, vol: 0.16, type: 'sawtooth', am: 37, fa: 1300, fb: 1900, q: 4, atk: 0.05 }); tone(140, 0.12, 'sine', 0.2, 0.6, 0.4, 0.002); noise(0.06, 0.14, 500, 2, 'bandpass', 1, 0.4, 0.002); noise(0.04, 0.1, 2600, 2, 'bandpass', 1, 0, 0.001); },
  door: (pos) => { if (!to(pos, 1.6)) return; vox({ f0: 96, f1: 150, f2: 110, dur: 0.8, vol: 0.26, am: 22, fa: 700, fb: 1100, q: 3, atk: 0.1 }); noise(0.8, 0.14, 500, 1, 'bandpass', 1.6, 0, 0.2); tone(74, 0.3, 'sine', 0.34, 0.55, 0.78, 0.003); noise(0.18, 0.2, 320, 0.8, 'lowpass', 0.6, 0.78, 0.003); noise(0.04, 0.1, 1900, 2, 'bandpass', 1, 0.78, 0.001); },
  jump: () => { noise(0.12, 0.07, 500, 0.8, 'bandpass', 1.8, 0, 0.03); },
  land: (k = 1) => { k = typeof k === 'number' ? clamp(k, 0.3, 2) : 1; tone(78, 0.14, 'sine', 0.2 * k, 0.5, 0, 0.002); noise(0.1, 0.14 * k, 600, 0.8, 'lowpass', 0.6, 0, 0.003); },
  drink: () => { for (let i = 0; i < 3; i++) { tone(R(260, 330), 0.09, 'sine', 0.11, 1.9, i * 0.15, 0.01); noise(0.05, 0.03, 900, 2, 'bandpass', 1, i * 0.15, 0.01); } tone(1900, 0.05, 'sine', 0.03, 1, 0, 0.001); },
  loot: () => { noise(0.16, 0.2, 1500, 0.8, 'bandpass', 0.6, 0, 0.04); noise(0.1, 0.13, 2600, 1, 'bandpass', 1.3, 0.12, 0.03); tone(130, 0.07, 'sine', 0.07, 0.7, 0.05); },
  thud: (pos) => { if (!to(pos, 0.5)) return; tone(110, 0.1, 'sine', 0.16, 0.5, 0, 0.002); noise(0.05, 0.14, 1800, 1.5, 'bandpass', 0.6, 0, 0.001); },
  heart: (k = 1) => { k = typeof k === 'number' ? k : 1; tone(58, 0.13, 'sine', 0.3 * k, 0.7, 0, 0.01); tone(50, 0.16, 'sine', 0.22 * k, 0.7, 0.2, 0.01); },
  // menus: a page turned when a screen opens, a softer one when it closes, a faint tick as the pointer crosses a button, a dull knock for "no"
  uiOpen: () => { noise(0.16, 0.09, 2400, 0.8, 'bandpass', 1.8, 0, 0.04); noise(0.07, 0.05, 5200, 1.2, 'bandpass', 0.7, 0.07, 0.01); tone(196, 0.09, 'sine', 0.05, 1.3, 0, 0.01); },
  uiClose: () => { noise(0.13, 0.07, 2800, 0.8, 'bandpass', 0.5, 0, 0.03); tone(165, 0.08, 'sine', 0.045, 0.75, 0, 0.01); },
  uiHover: () => { tone(1700, 0.022, 'sine', 0.045, 0.9, 0, 0.001); },
  uiDeny: () => { tone(140, 0.1, 'triangle', 0.1, 0.8, 0, 0.003); tone(105, 0.14, 'triangle', 0.09, 0.8, 0.09, 0.003); },
  whoosh: () => { noise(1.2, 0.3, 300, 0.7, 'bandpass', 6, 0, 0.5); noise(1.0, 0.12, 1800, 1, 'bandpass', 2.4, 0.1, 0.5); },
};
// Wrap every effect: nothing plays (or throws) without a running context; the same effect cannot stack
// within a few milliseconds; and effects are dropped if too many voices are already sounding.
const last = {};
let warned = false;
export const sfx = {};
for (const k in raw) {
  sfx[k] = (a, b) => {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (last[k] || -1) < (k === 'voice' ? 0.02 : 0.035) || A.stats.created - A.stats.ended > 260) return;
    last[k] = now; mute = false; cur = A.sfx;
    try { raw[k](a, b); } catch (e) { if (!warned) { warned = true; console.warn('sfx failed', k, e); } }
    mute = false; cur = A.sfx;
  };
}
// test and console handle
if (typeof window !== 'undefined') (window.__mods = window.__mods || {}).audio = { A, sfx, meter, familyOf, setBusVolume, setMasterVolume, busVolume, get master() { return volMul; } };
