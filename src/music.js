// The score. Nothing is recorded or looped: a small engine composes as it goes, from a mode, a handful of
// chord progressions, a few accompaniment patterns and one recurring motif (MOTIF below, the Ashvale theme:
// up a fifth, a turn, and a stepwise walk home). Each musical state (title, a region by day or night, combat,
// each delve, the arena) is a "session" with its own key, tempo and instruments; changing state crossfades
// from one session to the next. Exploration pieces end and leave silence before the next one begins.
//
//   createEngine(ctx, dest)   the engine; works on an OfflineAudioContext too (that is how it is tested)
//   the director at the bottom picks the state from the game ten times a second and feeds combat intensity
import { A, onAudio, onAudioTick, makeIR, makeNoise, reap } from './audio.js';
import { G } from './state.js';
import { on } from './ext.js';
import { daylight } from './world.js';
import { weatherState } from './weather.js';
import { LOCATIONS } from './data.js';
import { enterInstance, leaveInstance } from './instances.js';   // only for the test handle at the bottom

const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10],
};
// The theme, as [beat, scale degree, length in beats] over two bars. Degrees, not pitches: each state plays it in its own mode.
export const MOTIF = [[0, 0, 1], [1, 4, 1.5], [2.5, 3, 0.5], [3, 4, 1], [4, 2, 1.5], [5.5, 1, 0.5], [6, 0, 2]];
const RHYTHMS = [[1, 1, 2, 1, 1, 2], [2, 1, 1, 3], [1.5, 0.5, 2, 1.5, 0.5, 2], [3, 1, 2], [1, 0.5, 0.5, 2, 3], [2, 2, 3], [1, 1, 1, 1, 3]];
const ARPS = [[0, 2, 3, 4, 3, 2, 1, 2], [0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 5], [3, 2, 1, 0, 1, 2, 3, 4]];
// Drum patterns: for each beat of the bar, hits as [offset in beats, drum, loudness, least intensity that plays it].
const DRUMS = {
  combat: [
    [[0, 'lo', 1, 0], [0.5, 'mid', 0.5, 0.35], [0.75, 'rim', 0.3, 0.6]],
    [[0, 'mid', 0.6, 0.2], [0.5, 'lo', 0.6, 0.45], [0.75, 'rim', 0.3, 0.8]],
    [[0, 'lo', 0.9, 0], [0.25, 'rim', 0.25, 0.7], [0.5, 'mid', 0.5, 0.35]],
    [[0, 'mid', 0.7, 0.2], [0.25, 'rim', 0.3, 0.85], [0.5, 'mid', 0.55, 0.5], [0.75, 'mid', 0.6, 0.65]],
  ],
  arena: [
    [[0, 'lo', 1, 0], [0.5, 'rim', 0.3, 0.3]], [[0, 'rim', 0.35, 0], [0.5, 'lo', 0.7, 0], [0.75, 'mid', 0.4, 0.5]],
    [[0, 'lo', 0.9, 0], [0.5, 'rim', 0.3, 0.3]], [[0, 'mid', 0.7, 0], [0.5, 'mid', 0.5, 0.4], [0.75, 'mid', 0.55, 0.6]],
  ],
};

// ------------------------------------------------------------------ the states
// root: MIDI note of the tonic. progs: chord roots (scale degrees) for four bars; one is picked per phrase.
// pad / choir / drone: loudness of those layers (0 = absent). harp: { p: pattern, dens, v, oct }.
// lead: { inst, dens: how often a phrase is played, motif: how often that phrase is the theme, v, oct }.
// len: bars in a piece, rest: seconds of silence after it (exploration only). always: never rests.
export const DEFS = {
  title: { root: 62, mode: 'dorian', bpm: 66, progs: [[0, 5, 3, 4], [0, 3, 6, 0], [0, 5, 6, 4], [0, 0, 3, 4]], pad: 0.05, padCut: 1400, harp: { p: 'arp', dens: 0.8, v: 0.1, oct: 0 },
    lead: { inst: 'flute', dens: 0.8, motif: 0.7, v: 0.13, oct: 1 }, choir: 0.03, choirFrom: 8, drone: 0.05, drum: 'title', rev: 0.5, always: true },
  village: { root: 62, mode: 'mixolydian', bpm: 84, progs: [[0, 3, 0, 6], [0, 6, 3, 0], [0, 4, 3, 0], [0, 3, 4, 0]], pad: 0.036, padCut: 1600, harp: { p: 'arp', dens: 0.7, v: 0.1, oct: 0 },
    lead: { inst: 'flute', dens: 0.6, motif: 0.35, v: 0.11, oct: 1 }, rev: 0.35, len: [12, 20], rest: [35, 80] },
  settlement: { root: 65, mode: 'ionian', bpm: 76, progs: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 3, 0, 4], [0, 5, 3, 0]], pad: 0.04, padCut: 1400, harp: { p: 'arp', dens: 0.6, v: 0.1, oct: 0 },
    lead: { inst: 'flute', dens: 0.45, motif: 0.4, v: 0.1, oct: 1 }, rev: 0.4, len: [12, 16], rest: [40, 90] },
  forest: { root: 57, mode: 'dorian', bpm: 70, progs: [[0, 3, 0, 6], [0, 2, 3, 0], [0, 6, 3, 0], [0, 4, 3, 0]], pad: 0.042, padCut: 1200, harp: { p: 'arp', dens: 0.5, v: 0.1, oct: 0 },
    lead: { inst: 'flute', dens: 0.55, motif: 0.4, v: 0.11, oct: 1 }, rev: 0.5, len: [12, 20], rest: [40, 100] },
  mountain: { root: 64, mode: 'aeolian', bpm: 52, progs: [[0, 5, 0, 6], [0, 6, 5, 0], [0, 3, 0, 4]], pad: 0.042, padCut: 900, padOpen: true, harp: { p: 'sparse', dens: 0.4, v: 0.1, oct: 1 },
    lead: { inst: 'flute', dens: 0.35, motif: 0.5, v: 0.1, oct: 0 }, choir: 0.022, rev: 0.75, len: [8, 12], rest: [50, 120] },
  mire: { root: 60, mode: 'phrygian', bpm: 56, progs: [[0, 1, 0, 6], [0, 0, 1, 0], [0, 6, 1, 0]], pad: 0.036, padCut: 700, drone: 0.07, harp: { p: 'sparse', dens: 0.3, v: 0.09, oct: 0, sour: true },
    lead: { inst: 'flute', dens: 0.4, motif: 0.3, v: 0.1, oct: 0 }, rev: 0.65, len: [8, 14], rest: [40, 90] },
  lake: { root: 65, mode: 'lydian', bpm: 60, progs: [[0, 1, 0, 4], [0, 4, 1, 0], [0, 5, 1, 0]], pad: 0.04, padCut: 1300, harp: { p: 'flow', dens: 0.9, v: 0.085, oct: 0 },
    lead: { inst: 'flute', dens: 0.4, motif: 0.4, v: 0.1, oct: 1 }, rev: 0.6, len: [10, 16], rest: [40, 90] },
  combat: { root: 62, mode: 'aeolian', bossMode: 'phrygian', bpm: 126, progs: [[0, 0, 5, 6], [0, 3, 5, 4], [0, 6, 5, 6], [0, 2, 3, 4]], bossProgs: [[0, 1, 0, 6], [0, 0, 1, 1], [0, 5, 1, 0]],
    pad: 0.03, padCut: 1100, drone: 0.05, drum: 'combat', ost: 0.075, lead: { inst: 'horn', dens: 0.55, motif: 0.7, v: 0.1, oct: 0, minI: 0.4 }, choir: 0.04, choirI: 0.6, rev: 0.25, always: true, battle: true },
  // the delves: each its own darkness. Fighting inside adds drums and a low ostinato over the bed.
  depths: { root: 57, mode: 'aeolian', bpm: 54, progs: [[0, 0, 5, 0], [0, 6, 0, 0], [0, 0, 3, 0]], drone: 0.09, choir: 0.045, vowel: 'oo', padOpen: true, lead: { inst: 'flute', dens: 0.25, motif: 0.6, v: 0.08, oct: 0 },
    drum: 'delve', ost: 0.06, rev: 0.85, always: true, battle: true },
  deep: { root: 61, mode: 'aeolian', bpm: 60, progs: [[0, 0, 6, 0], [0, 3, 0, 0], [0, 0, 5, 6]], drone: 0.085, pad: 0.034, padCut: 480, padOpen: true, harp: { p: 'sparse', dens: 0.45, v: 0.07, oct: 2 },
    drum: 'delve', heart: true, ost: 0.06, rev: 0.8, always: true, battle: true },
  sanctum: { root: 59, mode: 'phrygian', bpm: 58, progs: [[0, 1, 0, 1], [0, 6, 1, 0], [0, 0, 1, 1]], drone: 0.07, tritone: 0.018, choir: 0.055, vowel: 'ah', lead: { inst: 'horn', dens: 0.35, motif: 0.7, v: 0.06, oct: -1, invert: true },
    drum: 'delve', ost: 0.06, rev: 0.75, always: true, battle: true },
  arena: { root: 62, mode: 'dorian', bpm: 108, progs: [[0, 0, 6, 0], [0, 3, 0, 6], [0, 0, 3, 4]], drone: 0.06, drum: 'arena', ost: 0.065, lead: { inst: 'horn', dens: 0.5, motif: 0.6, v: 0.085, oct: 0, minI: 0.3 },
    choir: 0.035, choirI: 0.7, rev: 0.3, always: true, battle: true },
  dead: { root: 62, mode: 'aeolian', bpm: 60, progs: [[0, 0, 0, 0]], rev: 0.5, always: true },
};
// Night: slower, lower, darker; the flute keeps mostly quiet and a wordless choir comes in under the harp.
function nightOf(d) {
  return { ...d, root: d.root - 2, bpm: d.bpm * 0.88, padCut: (d.padCut || 1200) * 0.7, choir: (d.choir || 0) + 0.024, vowel: 'oo',
    harp: d.harp && { ...d.harp, dens: d.harp.dens * 0.65 }, lead: d.lead && { ...d.lead, dens: d.lead.dens * 0.55, oct: Math.min(d.lead.oct, 0) }, rest: d.rest && [d.rest[0] * 1.3, d.rest[1] * 1.3] };
}
const EXPLORE = { village: 1, settlement: 1, forest: 1, mountain: 1, mire: 1, lake: 1 };
export function defOf(name) { const [k, n] = name.split('.'); const d = DEFS[k] || DEFS.forest; return n === 'n' && EXPLORE[k] ? nightOf(d) : d; }

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ the engine
export function createEngine(ctx, dest) {
  const live = !(typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext);
  const E = { ctx, sessions: [], cur: null, name: '', I: 0, boss: false, busy: 0, queue: [], inst: {} };
  const nz = ctx === A.ctx ? A.noise : makeNoise(ctx, 1);
  const wave = (h) => { const re = new Float32Array(h.length + 1), im = new Float32Array(h.length + 1); h.forEach((v, i) => { im[i + 1] = v; }); return ctx.createPeriodicWave(re, im); };
  const W = { pluck: wave([1, 0.55, 0.32, 0.2, 0.13, 0.09, 0.06, 0.04, 0.03, 0.02]), flute: wave([1, 0.28, 0.1, 0.05, 0.02]), drone: wave([1, 0.3, 0.42, 0.1, 0.14]) };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  // sessions -> duck (pulled down while a stinger plays) -> out; reverb shared by all of it
  const rev = ctx.createConvolver(); rev.buffer = makeIR(ctx, 2.8, 2.6, 0.6); rev.connect(gain(0.9, dest));
  const duck = gain(1, dest), duckWet = gain(1, rev), sting = gain(1, dest);
  const stingWet = gain(0.45, rev); sting.connect(stingWet);

  // ---- instruments: (dest, time, midi, seconds, loudness)
  const I = E.inst;
  // harp: a plucked string, bright at the start and mellowing as it rings
  I.harp = (to, t, m, dur, v) => {
    const f = mtof(m), o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), dec = Math.max(0.9, Math.min(3.2, 3.4 - (m - 45) * 0.04));
    o.setPeriodicWave(W.pluck); o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(9000, f * 7), t); lp.frequency.exponentialRampToValueAtTime(Math.min(4000, f * 2), t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(v * 0.3, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0002, t + dec);
    o.connect(lp); lp.connect(g); g.connect(to); o.start(t); o.stop(t + dec + 0.02); reap(o, lp, g);
  };
  // pad: two detuned saws, slow in and out (the session's own low-pass makes them strings)
  I.pad = (to, t, m, dur, v, atk = 0.9, rel = 1.5) => {
    const f = mtof(m), g = ctx.createGain(); dur = Math.max(dur, atk + 0.05);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, rel / 3.5);
    const a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = b.type = 'sawtooth'; a.frequency.value = f; b.frequency.value = f; a.detune.value = -7; b.detune.value = 8;
    a.connect(g); b.connect(g); g.connect(to); const end = t + dur + rel * 1.7; a.start(t); b.start(t); a.stop(end); b.stop(end); reap(a, g); reap(b);
  };
  // horn: the same saws through a filter that opens with the attack
  I.horn = (to, t, m, dur, v) => {
    const f = mtof(m), g = ctx.createGain(), lp = ctx.createBiquadFilter(); dur = Math.max(dur, 0.12);
    lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.linearRampToValueAtTime(Math.min(5000, f * 5), t + 0.07); lp.frequency.setTargetAtTime(Math.min(3000, f * 2.6), t + 0.07, 0.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.045); g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.06);
    const a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = b.type = 'sawtooth'; a.frequency.value = f; b.frequency.value = f; b.detune.value = 9;
    a.connect(lp); b.connect(lp); lp.connect(g); g.connect(to); const end = t + dur + 0.4; a.start(t); b.start(t); a.stop(end); b.stop(end); reap(a, lp, g); reap(b);
  };
  // flute: a nearly pure tone with a breath of noise and a vibrato that arrives late
  I.flute = (to, t, m, dur, v) => {
    const f = mtof(m), o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); dur = Math.max(dur, 0.2);
    o.setPeriodicWave(W.flute); o.frequency.setValueAtTime(f * 0.985, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    l.frequency.value = 4.8 + Math.random() * 0.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(dur, 0.6)); l.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.07); g.gain.setValueAtTime(v * 0.9, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.07);
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), bg = ctx.createGain(); s.buffer = nz; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 1.2; bg.gain.value = 0.22;
    s.connect(bp); bp.connect(bg); bg.connect(g); o.connect(g); g.connect(to);
    const end = t + dur + 0.5; o.start(t); l.start(t); s.start(t, Math.random() * 0.5); o.stop(end); l.stop(end); s.stop(end); reap(o, g, lg, bp, bg); reap(l); reap(s);
  };
  // drone: a low root with a quiet fifth above it, breathing slowly
  I.drone = (to, t, m, dur, v) => {
    const f = mtof(m), g = ctx.createGain(), a = ctx.createOscillator(), b = ctx.createOscillator(), bg = ctx.createGain();
    a.setPeriodicWave(W.drone); a.frequency.value = f; b.type = 'sine'; b.frequency.value = f * 1.5 * 1.002; bg.gain.value = 0.3;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(3, dur * 0.4)); g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 1.2);
    a.connect(g); b.connect(bg); bg.connect(g); g.connect(to); const end = t + dur + 6; a.start(t); b.start(t); a.stop(end); b.stop(end); reap(a, g, bg); reap(b);
  };
  // choir: saws with a slow wobble, sung through the session's vowel filters
  I.choir = (to, t, m, dur, v) => {
    const f = mtof(m), g = ctx.createGain(), a = ctx.createOscillator(), b = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(); dur = Math.max(dur, 1.2);
    a.type = b.type = 'sawtooth'; a.frequency.value = f; b.frequency.value = f; a.detune.value = -11; b.detune.value = 10;
    l.frequency.value = 4.2 + Math.random() * 1.2; lg.gain.value = f * 0.004; l.connect(lg); lg.connect(a.frequency); lg.connect(b.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.7); g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.5);
    a.connect(g); b.connect(g); g.connect(to); const end = t + dur + 2.6; a.start(t); b.start(t); l.start(t); a.stop(end); b.stop(end); l.stop(end); reap(a, g, lg); reap(b); reap(l);
  };
  // drums: 'lo' and 'big' are skin and body (taiko), 'mid' a frame drum, 'rim' a stick on the shell
  const DR = { lo: [96, 44, 0.42, 250, 0.09, 0.5], big: [72, 30, 1.1, 190, 0.3, 0.7], mid: [175, 96, 0.2, 900, 0.06, 0.35] };
  I.drum = (to, t, type, v) => {
    if (type === 'rim') {
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = nz; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 2.5;
      g.gain.setValueAtTime(v * 0.5, t); g.gain.exponentialRampToValueAtTime(0.0002, t + 0.04);
      s.connect(bp); bp.connect(g); g.connect(to); s.start(t, Math.random() * 0.5); s.stop(t + 0.06); reap(s, bp, g); return;
    }
    const [f0, f1, dec, nf, nd, nv] = DR[type] || DR.lo;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.45);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0002, t + dec);
    o.connect(g); g.connect(to); o.start(t); o.stop(t + dec + 0.02); reap(o, g);
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain(); s.buffer = nz; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = nf;
    ng.gain.setValueAtTime(v * nv, t); ng.gain.exponentialRampToValueAtTime(0.0002, t + nd);
    s.connect(lp); lp.connect(ng); ng.connect(to); s.start(t, Math.random() * 0.5); s.stop(t + nd + 0.02); reap(s, lp, ng);
  };

  // ---- sessions
  const VOWELS = { ah: [[650, 5, 1], [1080, 7, 0.5], [2650, 8, 0.22]], oo: [[330, 5, 1], [760, 7, 0.4], [2400, 8, 0.12]] };
  function open(name, t, o = {}) {
    const d = o.def || defOf(name), fade = o.fade ?? 3;
    const s = { name, def: d, root: d.root, mode: d.mode, beat: 60 / d.bpm, next: t + (o.delay ?? 0.05), bi: 0, bar: 0, bars: 0, no: 0, phase: 'play', restUntil: 0, alive: true, dieAt: 0,
      q: [], prog: d.progs[0], lastProg: -1, prev: -9, deg: 4, len: d.len ? Math.round(rnd(d.len[0], d.len[1]) / 4) * 4 : 0, nodes: [] };
    const N = s.nodes, node = (n) => { N.push(n); return n; };
    s.fader = node(gain(0, duck)); s.wet = node(gain(0, duckWet)); s.tonal = node(gain(1, s.fader)); s.tonal.connect(s.wet); s.drums = node(gain(1, s.fader));
    const lp = node(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = d.padCut || 1200; lp.Q.value = 0.4; lp.connect(s.tonal); s.padIn = lp;
    s.choirIn = node(gain(1)); const co = node(gain(3.2, s.tonal));
    for (const [f, q, g] of VOWELS[d.vowel || 'ah']) { const bp = node(ctx.createBiquadFilter()); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; s.choirIn.connect(bp); bp.connect(node(gain(g, co))); }
    const lvl = d.gain ?? 1;
    s.fader.gain.setTargetAtTime(lvl, t, fade / 3); s.wet.gain.setTargetAtTime(lvl * (d.rev ?? 0.4), t, fade / 3);
    if (o.restUntil) { s.phase = 'rest'; s.restUntil = o.restUntil; }
    E.sessions.push(s);
    return s;
  }
  function close(s, t, fade) {
    if (!s.alive) return;
    s.alive = false; s.fader.gain.setTargetAtTime(0, t, fade / 4); s.wet.gain.setTargetAtTime(0, t, fade / 4); s.dieAt = t + fade * 1.3 + 8;
  }
  // Change state: the old session fades out over `out` seconds while the new one fades in over `fade`.
  E.setState = (name, t = ctx.currentTime, o = {}) => {
    if (name === E.name && !o.force) return E.cur;
    const old = E.cur;
    if (old) close(old, t, o.out ?? 3);
    E.name = name; E.cur = open(name, t, o); E.changedAt = t;
    return E.cur;
  };

  // ---- harmony
  const sd = (s, k) => s.root + 12 * Math.floor(k / 7) + MODES[s.mode][((k % 7) + 7) % 7];   // scale degree -> MIDI
  function chord(s, deg) {
    const r = sd(s, deg), th = sd(s, deg + 2), fi = sd(s, deg + 4);
    if (s.def.padOpen) return [r, fi];
    return (fi - r) % 12 === 6 ? [r, th] : [r, th, fi];            // no diminished fifths
  }
  const into = (m, lo) => lo + ((((m - lo) % 12) + 12) % 12);     // move a note into the octave starting at `lo`
  const chordDegs = (c) => [c, c + 2, c + 4];
  function nearestChordDeg(c, want) { let best = c, bd = 99; for (let o = -14; o <= 14; o += 7) for (const k of chordDegs(c)) { const d = Math.abs(k + o - want); if (d < bd) { bd = d; best = k + o; } } return best; }

  function planBar(s, t) {
    const d = s.def, pi = s.bar % 4, bar = s.beat * 4, Ix = d.battle ? E.I : 0, boss = d.battle && E.boss;
    if (pi === 0) {
      if (!d.always && s.len && s.bars >= s.len) s.ending = true;
      const list = boss && d.bossProgs ? d.bossProgs : d.progs; let i = Math.floor(Math.random() * list.length);
      if (list.length > 1 && i === s.lastProg) i = (i + 1) % list.length;
      // the second phrase of every piece is given to the theme: choose chords it sits well on
      if (d.lead && s.bars === 4) for (let k = 0; k < list.length; k++) { const j = (i + k) % list.length, c1 = list[j][1]; if (c1 === 0 || c1 === 3 || c1 === 5) { i = j; break; } }
      s.lastProg = i; s.prog = list[i]; s.mode = (boss && d.bossMode) || d.mode;
    }
    const c = s.ending ? 0 : s.prog[pi], tones = chord(s, c), hold = s.ending ? 2 : 1;
    s.c = c;
    if (d.drone && pi === 0) { I.drone(s.tonal, t, into(s.root, boss ? 26 : 33), bar * 4, d.drone * (boss ? 1.3 : 1)); if (d.tritone) I.drone(s.tonal, t + bar, into(s.root + 6, 45), bar * 2, d.tritone); }
    if (d.pad && (c !== s.prev || pi === 0 || s.ending)) {
      let n = 1; if (!s.ending) while (pi + n < 4 && s.prog[pi + n] === c) n++;
      I.pad(s.padIn, t, into(tones[0], 38), bar * n * hold, d.pad * 0.9);
      for (const m of tones) I.pad(s.padIn, t + Math.random() * 0.05, into(m, 55), bar * n * hold, d.pad);
    }
    if (d.choir && s.bar >= (d.choirFrom || 0) && (!d.choirI || Ix >= d.choirI || boss)) for (const m of tones) I.choir(s.choirIn, t, into(m, 52), bar * hold - 0.3, d.choir * (boss ? 1.25 : 1));
    s.prev = c;
    // harp
    const h = d.harp;
    if (h) {
      const base = into(tones[0], 55 + 12 * h.oct), asc = [];
      for (let o = 0; o < 2; o++) for (const m of tones) asc.push(into(m, base) + 12 * o);
      asc.sort((a, b) => a - b);
      if (s.ending) { q(s, 0, 'harp', into(tones[0], 43), 4, h.v); asc.slice(0, 4).forEach((m, i) => q(s, 0.08 * (i + 1) / s.beat, 'harp', m, 4, h.v * 0.8)); }
      else if (h.p === 'sparse') {
        const n = (Math.random() < h.dens ? 1 : 0) + (Math.random() < h.dens * 0.6 ? 1 : 0);
        for (let i = 0; i < n; i++) { let m = asc[2 + Math.floor(Math.random() * (asc.length - 2))]; if (h.sour && Math.random() < 0.25) m = sd(s, c + 1) + 12; q(s, Math.floor(Math.random() * 8) / 2, 'harp', m, 3, h.v * rnd(0.7, 1)); }
      } else {
        const pat = h.p === 'flow' ? ARPS[s.bar % 2] : (s.pat && Math.random() < 0.6 ? s.pat : (s.pat = pick(ARPS)));
        for (let i = 0; i < 8; i++) {
          if (i > 0 && Math.random() > h.dens * (i % 2 ? 0.75 : 1)) continue;
          q(s, i / 2 + Math.random() * 0.012, 'harp', asc[pat[i] % asc.length], 2, h.v * (i === 0 ? 1 : i % 2 ? 0.6 : 0.8) * rnd(0.85, 1.1));
        }
        if (pi === 0 || h.p === 'flow') q(s, 0, 'harp', into(tones[0], 43), 4, h.v * 0.9);
      }
    }
    // the lead: a two-bar phrase, the theme or a free line that leans on the chord
    const L = d.lead;
    if (L && pi % 2 === 0 && !s.ending && Ix >= (L.minI || 0)) {
      const c1 = s.prog[pi + 1], oct = 12 * L.oct, first = s.bars === 4;
      if (first || Math.random() < L.dens) {
        if ((first || Math.random() < L.motif) && c === 0 && (c1 === 0 || c1 === 3 || c1 === 5)) {
          const openEnd = c1 === 0 && Math.random() < 0.3;
          for (const [b, k, len] of MOTIF) { const kk = L.invert ? -k : openEnd && b === 6 ? 4 : k; q(s, b, L.inst, sd(s, kk) + oct, len * s.beat * 0.94, L.v * (b === 0 || b === 4 ? 1 : 0.85)); }
          s.deg = openEnd ? 4 : 0; s.motifs = (s.motifs || 0) + 1;
        } else {
          const rh = pick(RHYTHMS); let b = 0;
          for (let i = 0; i < rh.length; i++) {
            const len = rh[i], cc = b < 4 ? c : c1, last = i === rh.length - 1;
            let k = s.deg + pick([-2, -1, -1, 1, 1, 2]);
            if (i === 0 || last || len >= 1.5) k = nearestChordDeg(cc, k);
            k = Math.max(-3, Math.min(9, k)); s.deg = k;
            q(s, b, L.inst, sd(s, k) + oct, len * s.beat * (last ? 0.8 : 0.94), L.v * rnd(0.8, 1));
            b += len;
          }
        }
      }
    }
  }
  function q(s, b, inst, m, dur, v) { s.q.push({ at: s.no + b, inst, m, dur, v }); }

  function beat(s, t) {
    const d = s.def;
    if (s.phase === 'rest') {
      if (t < s.restUntil) return;
      s.phase = 'play'; s.bi = 0; s.bars = 0; s.bar = 0; s.ending = false; s.prev = -9; s.len = d.len ? Math.round(rnd(d.len[0], d.len[1]) / 4) * 4 : 0;
    }
    if (s.bi === 0) planBar(s, t);
    for (let i = s.q.length - 1; i >= 0; i--) {
      const n = s.q[i]; if (n.at >= s.no + 1) continue;
      const at = t + Math.max(0, n.at - s.no) * s.beat;
      if (n.inst === 'harp') I.harp(s.tonal, at, n.m, n.dur, n.v); else I[n.inst](s.tonal, at, n.m, n.dur, n.v);
      s.q.splice(i, 1);
    }
    // drums and the low ostinato answer to the fight as it is this beat, not as it was when the bar began
    const Ix = d.battle ? E.I : 0, boss = d.battle && E.boss;
    if (d.drum === 'title') { if (s.bar >= 4 && s.bi === 0 && s.bar % 2 === 0) I.drum(s.drums, t, 'big', 0.3); if (s.bar >= 8 && s.bi === 2 && s.bar % 2 === 1) I.drum(s.drums, t, 'lo', 0.16); }
    else if (d.drum && (d.drum !== 'delve' || Ix > 0)) {
      const k = d.drum === 'arena' ? Math.max(Ix, 0.25) : Ix, vol = d.drum === 'delve' ? 0.3 : 0.34;
      for (const [off, type, v, min] of DRUMS[d.drum === 'arena' ? 'arena' : 'combat'][s.bi]) if (k >= min) I.drum(s.drums, t + off * s.beat, type, v * vol * (0.75 + 0.25 * k));
      if (s.bi === 0 && s.bar % 2 === 0 && (k >= 0.7 || boss)) I.drum(s.drums, t, 'big', 0.32);
      if (boss && s.bi === 3) for (let i = 0; i < 4; i++) I.drum(s.drums, t + i * 0.25 * s.beat, 'lo', 0.14 + i * 0.04);
    }
    if (d.heart && Ix === 0 && s.bi === 0 && s.bar % 2 === 0) { I.drum(s.drums, t, 'lo', 0.2); I.drum(s.drums, t + 0.36, 'lo', 0.13); }
    if (d.ost && Ix >= 0.3 && !s.ending) {
      const r = into(sd(s, s.c ?? 0), 36), fifth = r + 7, seq = [r, r, fifth, r, r, r + 12, fifth, r];
      const sub = d.bpm < 90 ? 4 : 2;   // slow beds play sixteenths so a fight still drives
      for (let i = 0; i < sub; i++) I.horn(s.tonal, t + i * s.beat / sub, seq[(s.bi * 2 + i) % 8], s.beat / sub * 0.55, d.ost * (0.6 + 0.5 * Ix) * (i === 0 ? 1 : 0.75));
    }
    s.no++; s.bi = (s.bi + 1) % 4;
    if (s.bi === 0) {
      s.bar++; s.bars++;
      if (s.ending) { s.ending = false; s.phase = 'rest'; s.restUntil = t + s.beat * 4 + rnd(d.rest[0], d.rest[1]); s.q.length = 0; }
    }
  }
  // Schedule every beat that starts before `until`. Called ten times a second with a short look-ahead when
  // live; called once with the whole length when rendering offline.
  E.advance = (until) => {
    const now = ctx.currentTime;
    for (let i = E.sessions.length - 1; i >= 0; i--) {
      const s = E.sessions[i];
      if (!s.alive) { if (now > s.dieAt) { for (const n of s.nodes) { try { n.disconnect(); } catch { /* gone */ } } E.sessions.splice(i, 1); } continue; }
      if (live && s.next < now - 0.02) s.next = now + 0.03;      // a long frame made us late: carry on from now
      let guard = 0;
      while (s.next < until && guard++ < 4000) { beat(s, s.next); s.next += s.beat; }
    }
    if (live && E.queue.length && now >= E.busy) playStinger(E.queue.shift(), now + 0.05);
  };

  // ---- stingers: short set pieces in the key of whatever is playing; the score ducks under them
  function playStinger(name, t) {
    const r = into(E.cur ? E.cur.root : 62, 57), H = (m, at, dur, v) => I.harp(sting, t + at, r + m, dur, v), F = (m, at, dur, v) => I.flute(sting, t + at, r + m, dur, v),
      B = (m, at, dur, v) => I.horn(sting, t + at, r + m, dur, v), P = (m, at, dur, v) => I.pad(sting, t + at, r + m, dur, v, 0.25, 1.2), Dm = (type, at, v) => I.drum(sting, t + at, type, v);
    let len = 3, depth = 0.3;
    if (name === 'discover') { [-12, -5, 0, 2, 7, 12].forEach((m, i) => H(m, i * 0.15, 3, 0.11)); F(7, 0.5, 0.6, 0.09); F(12, 1.1, 1.5, 0.1); len = 3.2; depth = 0.45; }
    else if (name === 'quest') { [[0, 0, 0.4], [0.4, 7, 0.6], [1.0, 5, 0.2], [1.2, 7, 0.45], [1.7, 4, 0.5], [2.2, 2, 0.25], [2.45, 0, 1.6]].forEach(([at, m, d]) => { F(m + 12, at, d, 0.12); H(m, at, 2, 0.1); }); [-12, 0, 4, 7].forEach(m => P(m, 2.45, 1.6, 0.03)); Dm('lo', 2.45, 0.25); len = 4.6; }
    else if (name === 'level') { [0, 4, 7, 12, 16, 19].forEach((m, i) => H(m, i * 0.09, 3, 0.11)); B(7, 0.5, 0.3, 0.07); B(7, 0.85, 0.12, 0.07); B(12, 1.0, 1.5, 0.08); [-12, 0, 4, 7].forEach(m => P(m, 1.0, 1.8, 0.035)); Dm('big', 1.0, 0.4); Dm('mid', 0.5, 0.25); Dm('mid', 0.85, 0.2); len = 3.8; }
    else if (name === 'victory') { Dm('big', 0, 0.45); B(-5, 0, 0.3, 0.07); B(0, 0.3, 0.3, 0.075); B(7, 0.6, 1.5, 0.08); [-12, -5, 0, 4].forEach(m => P(m, 0.6, 1.6, 0.035)); [0, 4, 7, 12].forEach((m, i) => H(m, 0.6 + i * 0.07, 3, 0.1)); len = 3.2; }
    else if (name === 'triumph') {   // the whole theme, in the major, with everything
      const S = [0, 2, 4, 5, 7, 9, 11], bt = 0.5;
      for (const [b, k, l] of MOTIF) { const m = S[k]; B(m, b * bt, l * bt * 0.92, 0.085); F(m + 12, b * bt, l * bt * 0.92, 0.08); }
      [[0, [-12, 0, 4, 7]], [2, [-7, 0, 5, 9]], [3, [-12, 0, 4, 7, 12]]].forEach(([at, ch]) => ch.forEach(m => P(m, at, at === 3 ? 2.6 : 1.1, 0.03)));
      [0, 4, 7, 12, 16].forEach((m, i) => H(m, 3 + i * 0.08, 3, 0.11)); Dm('big', 0, 0.45); Dm('lo', 1, 0.3); Dm('lo', 2, 0.3); Dm('mid', 2.5, 0.3); Dm('mid', 2.75, 0.3); Dm('big', 3, 0.5); len = 6.4; depth = 0.2;
    }
    else if (name === 'deed') { [0, 7, 12, 16, 19].forEach((m, i) => H(m, i * 0.07, 2.5, 0.1)); B(0, 0.1, 0.25, 0.06); B(7, 0.4, 0.9, 0.07); [-12, 0, 7].forEach(m => P(m, 0.4, 1.0, 0.03)); Dm('mid', 0.1, 0.22); Dm('lo', 0.4, 0.3); len = 2.4; depth = 0.5; }
    else if (name === 'calm') { H(-5, 0, 3, 0.09); H(2, 0.25, 3, 0.08); H(0, 0.7, 3, 0.09); P(-12, 0.7, 1.2, 0.03); P(-5, 0.7, 1.2, 0.03); len = 2.4; depth = 0.6; }
    else if (name === 'death') { Dm('big', 0, 0.5); [[0, 12], [0.9, 10], [1.8, 8], [2.7, 7]].forEach(([at, m]) => B(m - 12, at, 0.85, 0.07)); [-12, 0, 3, 7].forEach(m => P(m, 2.7, 3, 0.035)); I.drone(sting, t, r - 24, 5, 0.08); Dm('lo', 2.7, 0.3); len = 6.5; depth = 0.05; }
    else return;
    duck.gain.setTargetAtTime(depth, t, 0.06); duckWet.gain.setTargetAtTime(depth, t, 0.06);
    duck.gain.setTargetAtTime(1, t + len * 0.75, 0.6); duckWet.gain.setTargetAtTime(1, t + len * 0.75, 0.6);
    E.busy = t + len; E.lastStinger = name;
  }
  // Play a stinger now, or after the one already sounding (at most two wait; a repeat is dropped).
  E.stinger = (name, t) => {
    if (t !== undefined) return playStinger(name, t);
    const now = ctx.currentTime;
    if (name === 'death') { E.queue.length = 0; return playStinger(name, now + 0.05); }
    if (now >= E.busy) return playStinger(name, now + 0.05);
    if (E.queue.length < 2 && !E.queue.includes(name) && E.lastStinger !== name) E.queue.push(name);
  };
  E.duckLevel = () => duck.gain.value;
  E.dispose = () => { for (const s of E.sessions) for (const n of s.nodes) { try { n.disconnect(); } catch { /* gone */ } } E.sessions.length = 0; try { duck.disconnect(); duckWet.disconnect(); sting.disconnect(); stingWet.disconnect(); rev.disconnect(); } catch { /* gone */ } };
  return E;
}

// ------------------------------------------------------------------ the director
// Reads the game and tells the engine what to play.
let E = null, auto = true;
const dir = { want: '', since: 0, combat: false, calmT: 0, kills: 0, bossKill: false, lastExplore: 0 };
const SETTLE = [['ashvale', 'village'], ['brindle', 'settlement'], ['greywatch', 'settlement']];
function region(P) {
  for (const [id, st] of SETTLE) { const L = LOCATIONS[id]; if (L && Math.hypot(P.pos.x - L.x, P.pos.z - L.z) < L.r) return st; }
  const w = weatherState();
  if (w.mire > 0.35 || Math.hypot(P.pos.x + 330, P.pos.z - 275) < 40) return 'mire';
  if (w.cold > 0.45 || P.pos.y > 40) return 'mountain';
  if (Math.hypot(P.pos.x + 110, P.pos.z - 70) < 62) return 'lake';
  return 'forest';
}
// How hard the fight is: every enemy on your heels adds to it, the strong ones more. Returns 0 when at peace.
export function threat() {
  const P = G.player; let w = 0, boss = false;
  if (!P || P.dead) return { w: 0, boss };
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i]; if (e.dead || e.state !== 'chase') continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, far = e.def.boss ? 95 : 60;
    if (dx * dx + dz * dz > far * far) continue;
    if (e.def.boss) { w += 3; boss = true; } else w += (e.elite ? 1.5 : 0.55) + Math.min(1, (e.lvl || 1) / 12) * 0.6;
  }
  return { w, boss };
}
function direct(now) {
  if (!E) return;
  if (auto) {
    const P = G.player; let want;
    if (!G.running || !P) want = 'title';
    else if (P.dead) want = 'dead';
    else {
      const th = threat();
      if (th.w > 0) { if (!dir.combat) { dir.combat = true; dir.kills = 0; dir.bossKill = false; } dir.calmT = now; E.I += (Math.max(0.2, Math.min(1, th.w / 5)) - E.I) * 0.25; E.boss = th.boss; }
      else if (dir.combat && now - dir.calmT > (G.instance ? 2.5 : 4)) {      // the fight is over
        dir.combat = false; E.I = 0; E.boss = false;
        E.stinger(dir.bossKill ? 'triumph' : dir.kills > 0 ? 'victory' : 'calm');
      } else if (!dir.combat) E.I = 0;
      if (G.instance) want = DEFS[G.instance.id] ? G.instance.id : 'depths';
      else if (dir.combat) want = 'combat';
      else want = region(P) + (daylight() < 0.25 ? '.n' : '');
    }
    if (want !== dir.want) { dir.want = want; dir.since = now; }
    const cur = E.name, exploring = (n) => !!EXPLORE[n.split('.')[0]];
    if (want !== cur) {
      if (exploring(want) && exploring(cur)) {
        // walking from one region to another: wait until you have really arrived, then let the old piece go
        // before the new one starts; a silence in progress carries over
        if (now - dir.since > 5) { const s = E.cur; E.setState(want, now, { fade: 4, out: 3, delay: 2.6, restUntil: s && s.phase === 'rest' ? s.restUntil : 0 }); }
      } else if (want === 'combat') E.setState(want, now, { fade: 0.25, out: 1.2 });
      else if (want === 'dead') E.setState(want, now, { fade: 1, out: 0.8 });
      else if (cur === 'combat') E.setState(want, now, { fade: 4, out: 2.5, restUntil: now + rnd(14, 28) });   // quiet after a fight
      else if (cur === 'dead' || cur === 'title' || cur === '') E.setState(want, now, { fade: 3, out: 2.5, delay: want === 'title' ? 0.3 : 2.2 });
      else E.setState(want, now, { fade: 2.5, out: 2, delay: exploring(want) ? 3 : 0.6, restUntil: exploring(want) && !exploring(cur) && cur !== 'title' ? now + rnd(8, 16) : 0 });
    }
  }
  if (E.cur) A.key = E.cur.root;
  E.advance(now + 0.45);
}
onAudio(() => { E = createEngine(A.ctx, A.music); onAudioTick(direct); });

const sting = (n) => { if (E && A.ctx.state === 'running') E.stinger(n); };
on('levelUp', () => sting('level'));
on('questDone', () => sting('quest'));
on('discover', () => sting('discover'));
on('death', () => sting('death'));
on('deed', () => sting('deed'));
on('instanceClear', () => { dir.bossKill = false; dir.kills = 0; sting('triumph'); });
on('arenaWave', () => sting('victory'));
on('kill', (e) => { dir.kills++; if (e && e.def && e.def.boss) { dir.bossKill = true; if (e.type === 'dragon') { dir.bossKill = false; sting('triumph'); } } });
const reset = () => { dir.combat = false; dir.kills = 0; dir.bossKill = false; if (E) { E.I = 0; E.boss = false; E.queue.length = 0; } };
on('newGame', reset); on('load', reset);

// ------------------------------------------------------------------ test and console handle
// Render `seconds` of a state (or one instrument) on an OfflineAudioContext and measure it.
async function offline(what, seconds = 8, o = {}) {
  const sr = 44100, oc = new OfflineAudioContext(2, Math.floor(sr * seconds), sr), eng = createEngine(oc, oc.destination);
  const pcs = new Array(12).fill(0); let notes = 0, msum = 0;        // what was played: pitch classes and mean pitch
  for (const k of ['harp', 'pad', 'horn', 'flute', 'drone', 'choir']) { const f = eng.inst[k]; eng.inst[k] = (to, t, m, dur, v, a, b) => { pcs[((Math.round(m) % 12) + 12) % 12]++; notes++; msum += m; return f(to, t, m, dur, v, a, b); }; }
  let drums = 0; { const f = eng.inst.drum; eng.inst.drum = (to, t, type, v) => { drums++; return f(to, t, type, v); }; }
  if (eng.inst[what] || o.drum) {
    if (o.drum) for (let i = 0; i < 4; i++) eng.inst.drum(oc.destination, 0.1 + i * 0.5, what, 0.5);
    else [57, 64, 69].forEach((m, i) => eng.inst[what](oc.destination, 0.1 + i * 0.6, m + (what === 'drone' ? -24 : 0), 1.2, 0.2));
  } else if (o.stinger) eng.stinger(what, 0.1);
  else { eng.I = o.I || 0; eng.boss = !!o.boss; eng.setState(what, 0, { fade: 0.6 }); eng.advance(seconds); }
  const buf = await oc.startRendering(), L = buf.getChannelData(0), Rr = buf.getChannelData(1);
  let sum = 0, peak = 0, dc = 0, nan = 0, quiet = 0, win = 0, wn = 0; const W = Math.floor(sr * 0.5);
  for (let i = 0; i < L.length; i++) {
    const v = (L[i] + Rr[i]) * 0.5; if (v !== v) { nan++; continue; }
    sum += v * v; dc += v; win += v * v; if (Math.abs(L[i]) > peak) peak = Math.abs(L[i]); if (Math.abs(Rr[i]) > peak) peak = Math.abs(Rr[i]);
    if (++wn === W) { if (Math.sqrt(win / W) < 0.002) quiet++; win = 0; wn = 0; }
  }
  const n = L.length, out = { rms: +Math.sqrt(sum / n).toFixed(4), peak: +peak.toFixed(3), dc: +(dc / n).toFixed(5), nan, quietHalfSeconds: quiet, of: Math.floor(n / W) };
  // spectral centroid (Hz) of the mono mix, averaged over 4096-sample frames
  { const N = 4096, re = new Float32Array(N), im = new Float32Array(N), mag = new Float64Array(N / 2); let frames = 0;
    for (let o = 0; o + N <= n; o += N * 2) {
      for (let i = 0; i < N; i++) { re[i] = (L[o + i] + Rr[o + i]) * 0.5 * (0.5 - 0.5 * Math.cos(6.283185 * i / N)); im[i] = 0; }
      for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
      for (let len = 2; len <= N; len <<= 1) { const an = -6.283185307 / len, wr = Math.cos(an), wi = Math.sin(an);
        for (let i = 0; i < N; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
      for (let i = 1; i < N / 2; i++) mag[i] += re[i] * re[i] + im[i] * im[i]; frames++;
    }
    let num = 0, den = 0, lo = 0; for (let i = 1; i < N / 2; i++) { num += mag[i] * i * sr / N; den += mag[i]; if (i * sr / N < 200) lo += mag[i]; }
    out.centroid = den ? Math.round(num / den) : 0; out.below200 = den ? +(lo / den).toFixed(3) : 0;
  }
  out.notes = notes; out.drums = drums; out.meanMidi = notes ? +(msum / notes).toFixed(1) : 0; out.pcs = pcs.join(',');
  if (eng.cur) { out.bars = eng.cur.bar; out.motifs = eng.cur.motifs || 0; }
  return out;
}
(window.__mods = window.__mods || {}).music = {
  get engine() { return E; }, DEFS, MOTIF, threat, offline, dir, enterInstance, leaveInstance,
  // take the score out of the game's hands (auto off) and play a state, for tests and for listening
  force(name, o = {}) { auto = false; if (!E) return false; if (o.I !== undefined) E.I = o.I; E.boss = !!o.boss; E.setState(name, A.ctx.currentTime, { fade: o.fade ?? 1, out: o.out ?? 1, force: true }); return true; },
  release() { auto = true; }, stinger: (n) => sting(n),
};
