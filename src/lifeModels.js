// Creature models for the living world, built from a few shared primitives: hoofed animals (deer, stag,
// elk, horse), rabbits, chickens, and the small quadrupeds that reuse the wolf rig (fox, dog, cat).
// Each model carries its own animator as userData.parts.anim, with the same signature as animQuad.
import * as THREE from 'three';
import { mat, quadruped } from './models.js';
import { registerModel } from './ext.js';

const geos = new Map();
const geo = (key, fn) => { if (!geos.has(key)) geos.set(key, fn()); return geos.get(key); };
const cap = (r, l) => geo(`c${r}_${l}`, () => new THREE.CapsuleGeometry(r, l, 3, 8));
const sph = (r) => geo(`s${r}`, () => new THREE.SphereGeometry(r, 10, 8));
const cone = (r, h) => geo(`k${r}_${h}`, () => new THREE.ConeGeometry(r, h, 6));
const boxG = (w, h, d) => geo(`b${w}_${h}_${d}`, () => new THREE.BoxGeometry(w, h, d));
function mesh(g, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; }   // only the trunk of each animal casts a shadow
function pivot(x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); return g; }
const lerp = (a, b, t) => a + (b - a) * t, cl01 = (x) => Math.max(0, Math.min(1, x));
const R2 = (v) => Math.round(v * 100) / 100;   // keeps geometry cache keys short and shared between sizes

// ------------------------------------------------------------------ hoofed animals
// o: { s (size), coat, belly, dark (legs, muzzle), neck (length), antlers: 0 | 1 (stag) | 2 (elk), horse, saddle }
export function hoofed(o = {}) {
  const s = o.s ?? 1, g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const coat = mat(o.coat ?? 0x9a6a40, { roughness: 0.95 }), dark = mat(o.dark ?? 0x3a2a1c, { roughness: 0.9 });
  const horse = !!o.horse, br = R2((horse ? 0.3 : 0.23) * s), bl = R2((horse ? 0.95 : 0.7) * s), legU = R2((horse ? 0.5 : 0.4) * s), legL = R2((horse ? 0.52 : 0.44) * s);
  const hy = legU + legL + br * 0.75;
  const body = pivot(0, hy, 0); rig.add(body);
  const torso = mesh(cap(br, bl), coat); torso.rotation.x = Math.PI / 2; body.add(torso);
  torso.castShadow = true;
  const chest = mesh(sph(R2(br * 1.08)), o.belly !== undefined && !horse ? mat(o.belly, { roughness: 0.95 }) : coat, 0, -br * 0.02, bl * 0.48); chest.scale.set(0.92, 1, 1); body.add(chest);
  const rump = mesh(sph(R2(br * 1.05)), coat, 0, br * 0.04, -bl * 0.5); body.add(rump);
  // neck and head: the neck pivots at the chest so the animal can lower it to graze
  const nl = R2((o.neck ?? (horse ? 0.7 : 0.48)) * s), nr = R2((horse ? 0.15 : 0.085) * s);
  const neck = pivot(0, br * 0.45, bl * 0.5 + br * 0.5); body.add(neck);
  const nm = mesh(cap(nr, nl), o.maneCol !== undefined && !horse ? mat(o.maneCol, { roughness: 1 }) : coat, 0, nl * 0.5, 0); neck.add(nm);
  const head = pivot(0, nl + nr * 0.4, 0); neck.add(head);
  const hl = R2((horse ? 0.34 : 0.2) * s), hr = R2((horse ? 0.1 : 0.07) * s);
  const skull = mesh(sph(R2(hr * 1.45)), coat); skull.scale.set(0.9, 0.95, 1.15); head.add(skull);
  const snout = mesh(cap(hr, hl), coat, 0, -hr * 0.3, hl * 0.62); snout.rotation.x = Math.PI / 2 + 0.25; head.add(snout);
  head.add(mesh(sph(R2(hr * 0.85)), dark, 0, -hr * 0.62, hl * 1.12));
  for (const sx of [-1, 1]) {
    const ear = mesh(cone(R2(hr * 0.55), R2(hr * 2.1)), coat, sx * hr * 1.15, hr * 1.45, -hr * 0.4); ear.rotation.z = -sx * 0.55; head.add(ear);
    head.add(mesh(sph(R2(hr * 0.26)), mat(0x0c0a08, { roughness: 0.2 }), sx * hr * 1.05, hr * 0.35, hr * 0.75));
  }
  if (o.antlers) {
    const bone = mat(0xd8ccb0, { roughness: 0.7 }), big = o.antlers === 2 ? 1.5 : 1;
    for (const sx of [-1, 1]) {
      const beam = pivot(sx * hr * 0.7, hr * 1.2, -hr * 0.3); beam.rotation.set(-0.45, 0, -sx * 0.5); head.add(beam);
      const L = R2(0.34 * s * big); beam.add(mesh(cap(R2(0.014 * s), L), bone, 0, L / 2, 0));
      for (let i = 0; i < (big > 1 ? 4 : 3); i++) { const t = mesh(cap(R2(0.011 * s), R2(0.13 * s * big)), bone, 0, L * (0.3 + i * 0.24), 0.06 * s * big); t.rotation.x = 0.9 - i * 0.12; beam.add(t); }
    }
  }
  if (horse) {
    const hair = mat(o.mane ?? 0x1e1610, { roughness: 1 });
    neck.add(mesh(boxG(R2(0.05 * s), nl * 1.05, R2(0.1 * s)), hair, 0, nl * 0.52, -nr * 0.95));
    head.add(mesh(boxG(R2(0.05 * s), R2(0.1 * s), R2(0.16 * s)), hair, 0, hr * 1.5, hr * 0.3));
  }
  const legs = [], lr = R2((horse ? 0.075 : 0.05) * s), lr2 = R2((horse ? 0.05 : 0.032) * s);
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const p = pivot(x * br * 0.62, -br * 0.55, z * bl * 0.52); body.add(p);
    p.add(mesh(cap(lr, legU), coat, 0, -legU * 0.5, 0));
    const low = pivot(0, -legU, 0); p.add(low);
    low.add(mesh(cap(lr2, legL), dark, 0, -legL * 0.5, 0));
    legs.push({ p, low });
  }
  const tail = pivot(0, br * 0.5, -bl * 0.5 - br * 0.85); body.add(tail);
  if (horse) { const tm = mesh(cap(R2(0.06 * s), R2(0.55 * s)), mat(o.mane ?? 0x1e1610, { roughness: 1 }), 0, -0.32 * s, -0.05 * s); tm.rotation.x = 0.15; tail.add(tm); }
  else tail.add(mesh(cone(R2(0.05 * s), R2(0.16 * s)), mat(0xf0ece0, { roughness: 1 }), 0, -0.02 * s, -0.03 * s)).rotation.x = -2.2;
  if (o.saddle) {
    body.add(mesh(boxG(R2(br * 2.15), R2(0.05 * s), R2(bl * 0.62)), mat(0x6a2a22, { roughness: 1 }), 0, br * 0.98, -bl * 0.02));
    body.add(mesh(boxG(R2(br * 1.5), R2(0.09 * s), R2(bl * 0.42)), mat(0x4a3020, { roughness: 0.7 }), 0, br * 1.06, -bl * 0.02));
    body.add(mesh(boxG(R2(br * 1.3), R2(0.12 * s), R2(0.06 * s)), mat(0x3a2418, { roughness: 0.7 }), 0, br * 1.13, bl * 0.19));
  }
  g.userData.parts = { rig, body, neck, head, legs, tail, quad: true, anim: animHoof, hy, br, neck0: horse ? 0.72 : 0.6 };
  return g;
}

// s: the usual anim state, plus graze (head down), alert (head high).
export function animHoof(p, s, dt) {
  s.t = (s.t || 0) + dt;
  s.mb = lerp(s.mb || 0, s.move || 0, Math.min(1, dt * 6));
  s.gb = lerp(s.gb || 0, s.graze && !s.move ? 1 : 0, Math.min(1, dt * 2.2));
  const m = s.mb, ph = s.phase || 0, t = s.t, gal = cl01((m - 0.45) * 2.4), amp = 0.62 * Math.min(1, m * 2.6);
  let rz = 0, rx = Math.sin(ph * 2) * 0.05 * m * (0.4 + gal), py = Math.abs(Math.sin(ph)) * 0.09 * m * gal;
  const bp = ph + Math.PI * (1 - gal * 0.5);
  for (let i = 0; i < 4; i++) {
    const a = (i < 2 ? ph : bp) + (i % 2) * Math.PI * (1 - gal * 0.85), l = p.legs[i];
    l.p.rotation.x = Math.sin(a) * amp; l.low.rotation.x = Math.max(0, -Math.cos(a)) * 1.1 * amp;
  }
  let nx = p.neck0 + s.gb * 1.55 + m * 0.25 - (s.alert ? 0.3 : 0) + Math.sin(t * 0.7 + ph) * 0.04 + Math.sin(ph * 2) * 0.06 * m;
  let hx = 0.35 + s.gb * 0.85 - nx + Math.sin(t * 1.3) * 0.03, hyaw = Math.sin(t * 0.4 + (s.t0 || 0)) * 0.5 * (1 - m) * (1 - s.gb);
  if (s.hitT > 0) { nx -= 0.4 * s.hitT; rz += Math.sin(t * 30) * 0.05 * s.hitT; }
  if (s.stun) rz += Math.sin(t * 22) * 0.05;
  if (s.deadT >= 0) {
    const f = cl01(s.deadT / 0.6); const e = f * f;
    rz = e * 1.52; py = -e * (p.hy - p.br * 0.9); nx = lerp(nx, 1.3, e);
    for (let i = 0; i < 4; i++) { p.legs[i].p.rotation.x = lerp(p.legs[i].p.rotation.x, i % 2 ? 0.35 : -0.3, e); p.legs[i].low.rotation.x = lerp(p.legs[i].low.rotation.x, 0.3, e); }
  }
  p.rig.rotation.set(rx, 0, rz); p.rig.position.y = py;
  p.neck.rotation.set(nx, hyaw * 0.5, 0); p.head.rotation.set(hx, hyaw * 0.5, 0);
  p.tail.rotation.x = Math.sin(t * 5) * 0.08 + m * 0.5; p.tail.rotation.z = Math.sin(t * 2.3) * 0.15;
}

// ------------------------------------------------------------------ rabbit
export function rabbitModel(col = 0x9a8468) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const fur = mat(col, { roughness: 1 }), pale = mat(0xe8e0d0, { roughness: 1 });
  const body = mesh(sph(0.13), fur, 0, 0.14, 0); body.scale.set(0.85, 0.85, 1.35); rig.add(body);
  const head = pivot(0, 0.24, 0.15); rig.add(head);
  head.add(mesh(sph(0.075), fur));
  const ears = [];
  for (const sx of [-1, 1]) { const e = mesh(cap(0.018, 0.11), fur, sx * 0.035, 0.1, -0.02); e.rotation.z = -sx * 0.15; head.add(e); ears.push(e); head.add(mesh(sph(0.012), mat(0x0c0a08, { roughness: 0.2 }), sx * 0.055, 0.02, 0.045)); }
  rig.add(mesh(sph(0.045), pale, 0, 0.16, -0.19));
  const feet = mesh(boxG(0.16, 0.05, 0.2), fur, 0, 0.03, -0.04); rig.add(feet);
  g.userData.parts = { rig, head, ears, feet, quad: true, anim: animRabbit };
  return g;
}
function animRabbit(p, s, dt) {
  s.t = (s.t || 0) + dt; s.mb = lerp(s.mb || 0, s.move || 0, Math.min(1, dt * 8));
  const hop = Math.abs(Math.sin((s.phase || 0) * 1.4)) * s.mb;
  p.rig.position.y = hop * 0.22; p.rig.rotation.set(-hop * 0.35 + (s.alert && !s.mb ? -0.5 : 0), 0, 0);
  p.head.rotation.x = s.alert ? -0.2 : Math.sin(s.t * 3) * 0.08 + 0.15;
  for (const e of p.ears) e.rotation.x = -0.25 - s.mb * 0.9 + Math.sin(s.t * 2.1) * 0.05;
  if (s.deadT >= 0) { const f = cl01(s.deadT / 0.4); p.rig.rotation.z = f * 1.5; p.rig.position.y = f * 0.06; }
  else p.rig.rotation.z = 0;
}

// ------------------------------------------------------------------ chicken
export function chickenModel(col = 0xe8e0d0) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const fea = mat(col, { roughness: 1 }), leg = mat(0xd8a040, { roughness: 0.8 });
  const body = mesh(sph(0.13), fea, 0, 0.26, 0); body.scale.set(0.9, 0.95, 1.25); rig.add(body);
  const tail = mesh(cone(0.07, 0.2), fea, 0, 0.36, -0.17); tail.rotation.x = -0.9; rig.add(tail);
  const neck = pivot(0, 0.3, 0.12); rig.add(neck);
  neck.add(mesh(cap(0.04, 0.1), fea, 0, 0.08, 0));
  neck.add(mesh(sph(0.055), fea, 0, 0.17, 0.01));
  const beak = mesh(cone(0.02, 0.06), leg, 0, 0.16, 0.075); beak.rotation.x = Math.PI / 2; neck.add(beak);
  neck.add(mesh(boxG(0.02, 0.05, 0.07), mat(0xc82a1a, { roughness: 0.8 }), 0, 0.23, 0.01));
  const legs = [];
  for (const sx of [-1, 1]) { const l = pivot(sx * 0.05, 0.16, 0); l.add(mesh(geo('chleg', () => new THREE.CylinderGeometry(0.012, 0.012, 0.16, 4)), leg, 0, -0.08, 0)); rig.add(l); legs.push(l); }
  g.userData.parts = { rig, neck, legs, quad: true, anim: animChicken };
  return g;
}
function animChicken(p, s, dt) {
  s.t = (s.t || 0) + dt; s.mb = lerp(s.mb || 0, s.move || 0, Math.min(1, dt * 8));
  const ph = s.phase || 0, peck = s.graze && !s.move ? Math.max(0, Math.sin(s.t * 3.1 + (s.t0 || 0))) : 0;
  p.neck.rotation.x = peck * 1.5 + Math.sin(ph * 2) * 0.25 * s.mb;
  p.legs[0].rotation.x = Math.sin(ph * 2) * 0.7 * s.mb; p.legs[1].rotation.x = -Math.sin(ph * 2) * 0.7 * s.mb;
  p.rig.rotation.z = Math.sin(ph * 2) * 0.08 * s.mb;
}

// ------------------------------------------------------------------ small quadrupeds on the wolf rig
function small(scale, o) { const g = quadruped('wolf', o); g.scale.setScalar(scale); return g; }
export const foxModel = () => small(0.55, { coat: 0xb85a22, belly: 0xf0e8dc, leg: 0x2a1c14, legBelly: 0x3a2a1c, eye: 0x2a1a0a });
export const dogModel = () => small(0.72, { coat: 0x8a6a48, belly: 0xd8c8a8, leg: 0x7a5a3c, legBelly: 0xc8b898, eye: 0x1a120a });
export const catModel = () => small(0.34, { coat: 0x3a3a3e, belly: 0x8a8a8e, leg: 0x2e2e32, legBelly: 0x6a6a6e, eye: 0x9ad84a });

export const deerModel = () => hoofed({ coat: 0xa8743e, belly: 0xe0d0b0, dark: 0x4a3422 });
export const stagModel = () => hoofed({ s: 1.12, coat: 0x9a6636, belly: 0xd8c8a8, dark: 0x3e2c1e, antlers: 1 });
export const elkModel = () => hoofed({ s: 1.38, coat: 0x8a6a4a, belly: 0xc8b898, dark: 0x2e2218, maneCol: 0x4a3626, antlers: 2 });
export const horseModel = (o = {}) => hoofed({ s: 1.5, horse: true, coat: o.coat ?? 0x6a4428, belly: o.belly ?? 0x7a5434, dark: o.dark ?? 0x2a1c12, mane: o.mane ?? 0x1a120c, saddle: o.saddle });

registerModel('deer', deerModel); registerModel('stag', stagModel); registerModel('elk', elkModel);
registerModel('rabbit', () => rabbitModel()); registerModel('fox', foxModel);

// ------------------------------------------------------------------ a bird for instanced flocks
// Two wings set in a shallow V and a sliver of body, about 0.5 m across. Flipping the instance's Y scale
// between +1 and -1 reads as a wingbeat from any distance, which is all a flock needs.
export function birdGeo() {
  const g = new THREE.BufferGeometry();
  const v = [0, 0, 0.12, 0.26, 0.09, -0.02, 0, 0, -0.1, 0, 0, 0.12, 0, 0, -0.1, -0.26, 0.09, -0.02, 0, 0.02, 0.16, 0.03, 0, -0.14, -0.03, 0, -0.14];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}
