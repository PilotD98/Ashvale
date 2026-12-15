// The sound of the place: wind that rises with height and weather, rain and thunder, water lapping at the
// lake and the mire pools, fire near torches, campfires and the forge, a murmur of talk in the settlements,
// birds by day, crickets, owls and far wolves by night, frogs in the mire, drips and a low rumble underground.
// Each bed is a few nodes that run for the whole session; its level is set about four times a second from
// where the player stands (nothing runs per frame), and a bed that has gone silent is unplugged until needed.
import { A, onAudio, onAudioTick, reap, sfx } from './audio.js';
import { G } from './state.js';
import { on } from './ext.js';
import { ground, WATER, daylight } from './world.js';
import { weatherState } from './weather.js';
import { LOCATIONS } from './data.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
let ctx = null, beds = null, src = null, last = 0;
export const amb = { levels: {}, near: { water: 0, fire: 0, town: 0 }, next: { bird: 0, owl: 0, drip: 0, frog: 0, howl: 0, knock: 0 } };

// A looping buffer of crackles: sparse clicks and pops of different sizes, each a tiny decaying burst.
function crackleBuffer(c) {
  const sr = c.sampleRate, n = sr * 4, b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let k = 0; k < 150; k++) {
    const at = Math.floor(Math.random() * (n - 2500)), len = Math.floor(sr * rnd(0.002, 0.03)), amp = Math.pow(Math.random(), 2.2) * 0.9 + 0.08;
    for (let i = 0; i < len; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.pow(1 - i / len, 3);
  }
  return b;
}
// A looping buffer of crickets: a few insects, each a train of short pulses at its own pitch, with gaps.
function cricketBuffer(c) {
  const sr = c.sampleRate, n = sr * 6, b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let k = 0; k < 4; k++) {
    const f = rnd(3900, 4900), rate = rnd(24, 31), amp = rnd(0.25, 0.5); let t = rnd(0, 0.6);
    while (t < 5.6) {
      const pulses = 3 + Math.floor(Math.random() * 3);
      for (let p = 0; p < pulses; p++) {
        const i0 = Math.floor((t + p / rate) * sr), len = Math.floor(sr * 0.016);
        for (let i = 0; i < len && i0 + i < n; i++) d[i0 + i] += Math.sin(i / sr * f * 6.283) * Math.sin(i / len * Math.PI) * amp;
      }
      t += pulses / rate + rnd(0.18, k === 0 ? 0.3 : 0.9);
    }
  }
  return b;
}

function build() {
  ctx = A.ctx;
  const G_ = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const F = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const bed = (out) => ({ g: out, v: 0, on: false, zeroAt: 0 });
  // one long noise loop feeds every noise bed
  const nb = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  src = loop(nb);
  beds = {};
  { const f = F('lowpass', 420, 0.5), g = G_(0); chain(src, f, g); beds.wind = bed(g); beds.wind.f = f; }
  { const f = F('bandpass', 1100, 5), g = G_(0); chain(src, f, g); beds.whistle = bed(g); beds.whistle.f = f; }
  { const g = G_(0); chain(src, F('highpass', 1100), F('lowpass', 7500), g); const lg = G_(0.5); chain(src, F('bandpass', 380, 0.5), lg, g); beds.rain = bed(g); beds.rain.low = lg; }
  { // water: band-passed noise whose loudness rocks on two slow waves that never quite line up
    const lap = G_(0.55), g = G_(0); chain(src, F('bandpass', 760, 0.7), lap, g); chain(src, F('bandpass', 2300, 1.2), G_(0.25), lap);
    for (const [hz, d] of [[0.23, 0.3], [0.37, 0.18]]) { const o = ctx.createOscillator(); o.frequency.value = hz; const og = G_(d); o.connect(og); og.connect(lap.gain); o.start(); }
    beds.water = bed(g);
  }
  { const g = G_(0); chain(loop(crackleBuffer(ctx)), F('highpass', 900), g); chain(src, F('lowpass', 260), G_(0.5), g); beds.fire = bed(g); }
  { const g = G_(0); chain(loop(cricketBuffer(ctx)), g); beds.crickets = bed(g); }
  { // murmur: three low voices, each a buzz through a wandering vowel, its loudness pulsing like syllables
    const g = G_(0), lp = F('lowpass', 1100); lp.connect(g); beds.murmur = bed(g); beds.murmur.v3 = [];
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 105 + i * 34;
      const f = F('bandpass', 520 + i * 140, 3.5), vg = G_(0.45);
      for (const [hz, d] of [[3.1 + i * 0.63, 0.3], [0.31 + i * 0.11, 0.25]]) { const l = ctx.createOscillator(); l.frequency.value = hz; const lg = G_(d); l.connect(lg); lg.connect(vg.gain); l.start(); }
      chain(o, f, vg, lp); o.start(); beds.murmur.v3.push({ o, f });
    }
    chain(src, F('bandpass', 420, 0.6), G_(0.12), lp);   // the room around them
  }
  { const g = G_(0); chain(src, F('lowpass', 85), G_(6), g); const o = ctx.createOscillator(); o.frequency.value = 41; const o2 = ctx.createOscillator(); o2.frequency.value = 41.6; const og = G_(0.35); o.connect(og); o2.connect(og); og.connect(g); o.start(); o2.start(); beds.rumble = bed(g); }
}
function set(name, v, now, tc = 0.5) {
  const b = beds[name]; amb.levels[name] = +v.toFixed(4);
  if (v > 0.0015) { if (!b.on) { b.g.connect(A.amb); b.on = true; } b.zeroAt = 0; }
  else if (b.on) { if (!b.zeroAt) b.zeroAt = now; else if (now - b.zeroAt > 4) { b.g.disconnect(); b.on = false; } }
  if (b.v !== v) { b.v = v; b.g.gain.setTargetAtTime(v, now, tc); }
}

// ------------------------------------------------------------------ one-shots (into the ambience bus)
function blip(f0, f1, dur, vol, delay = 0, pan = 0, type = 'sine', dest = null) {
  const t = ctx.currentTime + delay + 0.01, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  let p = null; if (pan && ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(A.amb); } else g.connect(A.amb);
  if (dest) g.connect(dest);
  o.start(t); o.stop(t + dur + 0.03); reap(o, g, p);
}
function burst(f, q, dur, vol, delay = 0, type = 'lowpass', slide = 1, atk = 0.01) {
  const t = ctx.currentTime + delay + 0.01, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = A.noise; s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q; if (slide !== 1) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(A.amb); s.start(t, Math.random()); s.stop(t + dur + 0.03); reap(s, fl, g);
}
const BIRDS = [
  (v, p) => { const f = rnd(2600, 3400); for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) blip(f * rnd(0.95, 1.05), f * 1.35, 0.07, v, i * 0.13, p); },               // a rising cheep, repeated
  (v, p) => { const f = rnd(3200, 4200); blip(f, f * 0.72, 0.16, v, 0, p); blip(f * 0.78, f * 1.05, 0.1, v * 0.8, 0.2, p); blip(f, f * 0.7, 0.2, v, 0.34, p); },                 // a falling whistle
  (v, p) => { const f = rnd(4200, 5200), n = 6 + Math.floor(Math.random() * 6); for (let i = 0; i < n; i++) blip(f, f * 0.85, 0.035, v * 0.8, i * 0.055, p); },                    // a trill
  (v, p) => { const f = rnd(1700, 2100); blip(f, f * 1.25, 0.22, v, 0, p); blip(f * 1.25, f, 0.3, v * 0.9, 0.28, p); },                                                           // a two-note call
];
function thunder(dist) {
  if (!ctx || ctx.state !== 'running' || G.instance) return;
  const k = 1 / (1 + dist / 500), near = clamp(1 - dist / 700, 0, 1), len = 2.5 + (1 - near) * 3 + Math.random() * 1.5;
  if (near > 0.3) { burst(2600, 0.5, 0.22, 0.5 * near, 0, 'highpass', 1, 0.002); burst(900, 0.6, 0.5, 0.45 * near, 0.03, 'bandpass', 0.3, 0.004); }
  const cut = 110 + 500 * near;      // far thunder has lost its top
  burst(cut, 0.6, len, 0.75 * k, 0.05, 'lowpass', 0.4, 0.08 + (1 - near) * 0.5);
  for (let i = 0; i < 3 + Math.floor(near * 3); i++) burst(cut * rnd(0.7, 1.6), 0.7, rnd(0.5, 1.3), 0.55 * k * rnd(0.5, 1), 0.1 + Math.random() * len * 0.6, 'lowpass', 0.5, 0.05);
  blip(52, 34, len * 0.8, 0.4 * k, 0.05);
  amb.thunders = (amb.thunders || 0) + 1;
}
on('thunder', thunder);
on('weather', (kind) => { if (kind === 'storm') setTimeout(() => thunder(1800), 1500); });

// ------------------------------------------------------------------ the update
const SETTLE = ['ashvale', 'brindle', 'greywatch'];
function update(now) {
  if (!beds || now - last < 0.24) return;
  const dt = Math.min(1, now - last); last = now;
  const inside = !!G.instance, playing = G.running && G.player, pos = playing ? G.player.pos : G.camera && G.camera.position;
  if (!pos) return;
  const w = inside ? null : weatherState(), day = daylight(), night = 1 - ss(0.15, 0.4, day);
  const rain = w ? (playing ? w.rain : 0) : 0, cold = w ? w.cold : 0, windK = w ? w.wind : 0, mire = w ? w.mire : 0;
  // wind: always a little, more with height and weather; gusts come and go on slow waves
  const gust = 0.65 + 0.2 * Math.sin(now * 0.31) + 0.1 * Math.sin(now * 0.83 + 1.3) + 0.05 * Math.sin(now * 1.9), high = playing ? ss(18, 62, pos.y) : 0.25;
  const wind = inside ? 0 : (0.045 + high * 0.13 + Math.max(0, windK - 1) * 0.09) * gust;
  set('wind', wind, now, 0.7); if (!inside) beds.wind.f.frequency.setTargetAtTime(260 + 500 * gust * (0.6 + high) + windK * 60, now, 0.8);
  const whistle = inside ? 0 : (high * high * 0.03 + ss(1.6, 2.6, windK) * 0.03) * Math.max(0, gust - 0.35) * 1.6;
  set('whistle', whistle, now, 0.6); if (!inside) beds.whistle.f.frequency.setTargetAtTime(750 + 700 * gust + 300 * high, now, 0.9);
  set('rain', rain * 0.2, now, 1.2); beds.rain.low.gain.setTargetAtTime(0.25 + rain * 0.7, now, 1);
  // water: how near is the closest stretch of open water (sampled on rings around the player)
  let wat = 0, fire = 0, town = 0;
  if (!inside) {
    if (ground(pos.x, pos.z) < WATER + 0.15) wat = 1;
    else for (let r = 5; r <= 29 && wat === 0; r += 8) for (let a = 0; a < 8; a++) { const an = a * 0.785 + r; if (ground(pos.x + Math.cos(an) * r, pos.z + Math.sin(an) * r) < WATER - 0.1) { wat = 1 - (r - 5) / 32; break; } }
    for (const f of G.flames || []) { const dx = f.position.x - pos.x, dz = f.position.z - pos.z, d2 = dx * dx + dz * dz; if (d2 < 256) fire = Math.max(fire, 1 - Math.sqrt(d2) / 16); }
    for (const id of SETTLE) { const L = LOCATIONS[id]; if (L) town = Math.max(town, clamp(1.15 - Math.hypot(pos.x - L.x, pos.z - L.z) / L.r, 0, 1)); }
  } else for (const l of G.lights || []) { const q = l.l; if (!q || !q.visible || !q.parent) continue; const dx = q.position.x - pos.x, dz = q.position.z - pos.z, d2 = dx * dx + dz * dz; if (d2 < 144) fire = Math.max(fire, 1 - Math.sqrt(d2) / 12); }
  amb.near.water = wat; amb.near.fire = fire; amb.near.town = town;
  set('water', playing ? wat * (0.11 - mire * 0.05) * (1 - cold * 0.6) : 0, now, 0.8);
  set('fire', playing ? fire * fire * 0.34 : 0, now, 0.4);
  set('murmur', playing ? town * (0.25 + 0.75 * ss(0.2, 0.5, day)) * (1 - rain * 0.7) * 0.075 : 0, now, 1);
  if (beds.murmur.on) for (const v of beds.murmur.v3) { v.o.frequency.setTargetAtTime(rnd(95, 190), now, 0.25); v.f.frequency.setTargetAtTime(rnd(380, 950), now, 0.2); }
  set('crickets', inside || !playing ? 0 : night * (1 - cold) * (1 - rain) * (1 - high * 0.7) * 0.05, now, 2);
  set('rumble', inside && G.instance.id !== 'arena' ? 0.16 : 0, now, 1.5);
  A.cave.gain.setTargetAtTime(inside ? (G.instance.id === 'arena' ? 0.1 : 0.32) : 0, now, 0.3);
  // creatures and drips, each on its own irregular clock
  const N = amb.next, calm = rain < 0.25 && !inside && cold < 0.6;
  if (now > N.bird) { N.bird = now + rnd(1.2, 7) / (0.4 + (town > 0 ? 0.5 : 1)); if (calm && day > 0.4 && high < 0.7 && Math.random() < 0.85) pickBird()(rnd(0.012, 0.035) * (1 - mire * 0.6), rnd(-0.8, 0.8)); }
  if (now > N.owl) { N.owl = now + rnd(18, 50); if (calm && playing && night > 0.8 && town === 0) { const p = rnd(-0.7, 0.7), f = rnd(310, 370); blip(f, f * 0.96, 0.35, 0.05, 0, p); blip(f, f * 0.95, 0.16, 0.04, 0.55, p); blip(f, f * 0.9, 0.5, 0.05, 0.78, p); } }
  if (now > N.frog) { N.frog = now + rnd(2.5, 9); if (playing && !inside && mire > 0.4 && rain < 0.6) { const p = rnd(-0.8, 0.8), f = rnd(180, 260); for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) for (let k = 0; k < 5; k++) blip(f, f * 0.8, 0.03, 0.035, i * 0.34 + k * 0.034, p, 'sawtooth'); } }
  if (now > N.howl) { N.howl = now + rnd(70, 180); if (calm && playing && night > 0.8 && town === 0 && mire < 0.3) { const a = Math.random() * 6.283, r = rnd(55, 85); sfx.voice({ pos: { x: pos.x + Math.cos(a) * r, y: pos.y, z: pos.z + Math.sin(a) * r }, def: { model: 'wolf', height: 1.1 } }, 'idle'); } }
  if (now > N.drip) { N.drip = now + rnd(0.7, 5); if (inside && G.instance.id !== 'arena') { const f = rnd(900, 1900), p = rnd(-0.9, 0.9); blip(f, f * 1.7, 0.06, 0.05, 0, p, 'sine', A.cave); if (Math.random() < 0.3) blip(f * 1.2, f * 2, 0.05, 0.03, rnd(0.12, 0.3), p, 'sine', A.cave); } }
  if (now > N.knock) { N.knock = now + rnd(14, 40); if (inside && G.instance.id === 'deep') burst(rnd(300, 700), 3, 0.25, 0.1, 0, 'bandpass', 0.6, 0.004); }
}
let lastBird = 0;
function pickBird() { if (Math.random() < 0.5) lastBird = Math.floor(Math.random() * BIRDS.length); return BIRDS[lastBird]; }

onAudio(() => { build(); onAudioTick(update); });
(window.__mods = window.__mods || {}).ambience = { amb, thunder, get beds() { return beds; } };
