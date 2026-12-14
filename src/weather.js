// Weather: clear, overcast, rain, storm and fog, drifting from one to the next over time.
//  - plugs into the lighting update through registerEnv (fog, cloud cover, light levels, wet surfaces, wind)
//  - rain streaks and snowflakes are drawn in a box that wraps around the camera (moved in the vertex shader)
//  - rain turns to snow above the snow line and around Frostspire and Frostmaw's Den, where a little always falls
//  - morning mist pools in the low ground; Mirefen keeps its own fog bank
//  - storms flash with lightning: emit('lightning', metres) at the flash, emit('thunder', metres) when the sound arrives
//  - emit('weather', kind) on every change; G.weather holds the current kind
//  - suppressed while G.instance is set (interiors); saved and restored with the game
// API: setWeather(kind, instant = false), currentWeather(), weatherState(); also on window.__mods.weather.
import * as THREE from 'three';
import { G } from './state.js';
import { on, emit, registerEnv } from './ext.js';
import { GFX } from './textures.js';
import { ground } from './world.js';
import { QUALITY } from './quality.js';

export const WEATHER_KINDS = ['clear', 'overcast', 'rain', 'storm', 'fog'];
//               cloud cover, sky greyed, fog thickened, ground fog, rain, wind, sunlight kept
const TARGET = {
  clear:    { cover: 0.4,  over: 0,    fog: 1,   mist: 0,     rain: 0,    wind: 1,   sun: 1 },
  overcast: { cover: 0.9,  over: 0.8,  fog: 1.5, mist: 0.002, rain: 0,    wind: 1.3, sun: 0.4 },
  rain:     { cover: 0.97, over: 0.93, fog: 2.1, mist: 0.004, rain: 0.55, wind: 1.7, sun: 0.28 },
  storm:    { cover: 1,    over: 1,    fog: 2.6, mist: 0.005, rain: 1,    wind: 2.6, sun: 0.16 },
  fog:      { cover: 0.62, over: 0.6,  fog: 3.4, mist: 0.03,  rain: 0,    wind: 0.5, sun: 0.5 },
};
// what tends to follow what
const NEXT = {
  clear: { clear: 0.42, overcast: 0.33, rain: 0.15, fog: 0.1 }, overcast: { clear: 0.35, rain: 0.35, overcast: 0.12, storm: 0.18 },
  rain: { overcast: 0.4, storm: 0.25, clear: 0.25, rain: 0.1 }, storm: { rain: 0.6, overcast: 0.4 }, fog: { clear: 0.7, overcast: 0.3 },
};
const cur = { ...TARGET.clear };
let kind = 'clear', timer = 200, wet = 0, mistSeed = 0.5, lastHour = 8;
let flash = 0, flashT = 9, flashK = 0, strikeIn = 8, coldNow = 0, mireNow = 0;
const thunderQ = [];
G.weather = kind;

export const currentWeather = () => kind;
export function setWeather(k, instant = false) {
  if (!TARGET[k]) return false;
  const changed = k !== kind;
  kind = k; G.weather = k; timer = 150 + Math.random() * 210;
  if (instant) { Object.assign(cur, TARGET[k]); wet = TARGET[k].rain > 0 ? 1 : 0; }
  if (changed) emit('weather', k);
  return true;
}
export const weatherState = () => ({ kind, timer, wet, flash, cold: coldNow, mire: mireNow, rain: cur.rain * (1 - coldNow), snow: snowAmount(), ...cur });
const snowAmount = () => coldNow * Math.max(cur.rain, 0.22);
function pickNext() {
  const t = NEXT[kind], morning = G.time > 4 && G.time < 9;
  let sum = 0; for (const k in t) sum += k === 'fog' && !morning ? t[k] * 0.25 : t[k];
  let r = Math.random() * sum;
  for (const k in t) { r -= k === 'fog' && !morning ? t[k] * 0.25 : t[k]; if (r <= 0) return k; }
  return 'clear';
}
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ particles
let rain, snow, splash, built = false;
const N_RAIN = QUALITY === 'low' ? 600 : QUALITY === 'high' ? 2600 : 1500, N_SNOW = QUALITY === 'low' ? 500 : 1300, N_SPLASH = 56;
let splashI = 0, splashAcc = 0;
function build() {
  built = true;
  const R = () => Math.random();
  { // rain: one quad per streak; `position` is a random spot in a unit cube, `corner` the quad corner
    const pos = new Float32Array(N_RAIN * 12), cor = new Float32Array(N_RAIN * 8), idx = new Uint16Array(N_RAIN * 6);
    for (let i = 0; i < N_RAIN; i++) {
      const x = R(), y = R(), z = R();
      for (let c = 0; c < 4; c++) { pos.set([x, y, z], i * 12 + c * 3); cor.set([c % 2 ? 1 : -1, c < 2 ? 0 : 1], i * 8 + c * 2); }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.BufferAttribute(cor, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    rain = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { gTime: GFX.time, cam: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3(0, -15, 0) }, amount: { value: 0 }, tint: { value: new THREE.Color(0.6, 0.66, 0.75) } },
      vertexShader: `attribute vec2 corner; uniform float gTime, amount; uniform vec3 cam, vel; varying float vA; varying float vX;
        const vec3 BOX = vec3(22.0, 16.0, 22.0);
        void main(){
          float r1 = fract(position.x * 37.31 + position.z * 11.7), keep = step(fract(position.y * 91.7 + position.x * 13.3), amount);
          vec3 v = vel * (0.8 + 0.4 * r1);
          vec3 p = cam + mod(position * BOX + mod(v * gTime, BOX) - cam + BOX * 0.5, BOX) - BOX * 0.5;
          vec3 dir = normalize(v), side = normalize(cross(dir, p - cam));
          p += dir * (corner.y * (0.4 + r1 * 0.4)) + side * (corner.x * 0.009);
          float d = distance(p, cam);
          vA = keep * smoothstep(0.4, 2.0, d) * (1.0 - smoothstep(8.0, 11.0, d)); vX = corner.x;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 tint; varying float vA; varying float vX;
        void main(){ gl_FragColor = vec4(tint, vA * (1.0 - vX * vX) * 0.3);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
  }
  { // snow: soft points that drift as they fall
    const pos = new Float32Array(N_SNOW * 3); for (let i = 0; i < pos.length; i++) pos[i] = R();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    snow = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { gTime: GFX.time, cam: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3(0, -1.3, 0) }, amount: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) }, scale: { value: 600 } },
      vertexShader: `uniform float gTime, amount, scale; uniform vec3 cam, vel; varying float vA;
        const vec3 BOX = vec3(30.0, 20.0, 30.0);
        void main(){
          float r1 = fract(position.x * 37.31 + position.z * 11.7), keep = step(fract(position.y * 91.7 + position.x * 13.3), amount);
          vec3 drift = vec3(sin(gTime * 0.7 + r1 * 40.0), 0.0, cos(gTime * 0.6 + r1 * 31.0)) * 0.5;
          vec3 p = cam + mod(position * BOX + mod(vel * (0.7 + 0.6 * r1) * gTime, BOX) + drift - cam + BOX * 0.5, BOX) - BOX * 0.5;
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z;
          vA = keep * smoothstep(0.3, 1.5, d) * (1.0 - smoothstep(11.0, 15.0, d));
          gl_Position = projectionMatrix * mv; gl_PointSize = scale * (0.035 + 0.03 * r1) / max(d, 0.3);
        }`,
      fragmentShader: `uniform vec3 tint; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(tint, vA * smoothstep(0.5, 0.15, r) * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
  }
  { // splashes where drops land: a small pool of points, each reborn at a fresh spot near the player
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_SPLASH * 3).fill(-999), 3)); g.setAttribute('born', new THREE.BufferAttribute(new Float32Array(N_SPLASH).fill(-99), 1));
    splash = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { gTime: GFX.time, tint: { value: new THREE.Color(0.7, 0.75, 0.82) }, scale: { value: 600 } },
      vertexShader: `attribute float born; uniform float gTime, scale; varying float vAge;
        void main(){ vAge = (gTime - born) / 0.32; vec4 mv = viewMatrix * vec4(position + vec3(0.0, 0.04 + vAge * 0.05, 0.0), 1.0);
          gl_Position = projectionMatrix * mv; gl_PointSize = scale * (0.05 + vAge * 0.2) / max(-mv.z, 0.3); }`,
      fragmentShader: `uniform vec3 tint; varying float vAge;
        void main(){ if (vAge > 1.0 || vAge < 0.0) discard; float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(tint, smoothstep(1.0, 0.8, r) * smoothstep(0.3, 0.75, r + (1.0 - vAge) * 0.4) * (1.0 - vAge) * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
  }
  for (const m of [rain, snow, splash]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 5; G.scene.add(m); }
}

// ------------------------------------------------------------------ simulation (while playing)
on('tick', (dt) => {
  if (G.instance) return;                       // time indoors does not move the weather on
  timer -= dt;
  if (timer <= 0) setWeather(pickNext());
  if (lastHour < 12 && G.time >= 12) mistSeed = Math.random();     // each day brings a different morning
  lastHour = G.time;
  const T = TARGET[kind], k = 1 - Math.exp(-dt / 11);
  for (const key in T) cur[key] += (T[key] - cur[key]) * k;
  const P = G.player.pos;
  // snow country: the heights, Frostspire and Frostmaw's Den
  const cold = Math.max(ss(40, 52, P.y), ss(75, 45, Math.hypot(P.x - 170, P.z + 170)), ss(60, 32, Math.hypot(P.x - 295, P.z + 290)));
  coldNow += (cold - coldNow) * (1 - Math.exp(-dt / 3));
  mireNow += (ss(125, 60, Math.hypot(P.x + 290, P.z - 195)) - mireNow) * (1 - Math.exp(-dt / 4));
  const raining = cur.rain * (1 - coldNow);
  wet += ((raining > 0.08 ? 1 : 0) - wet) * (1 - Math.exp(-dt / (raining > 0.08 ? 14 : 70)));
  // lightning
  flashT += dt;
  flash = flashT < 1 ? flashK * Math.max(Math.exp(-flashT * 9), flashT > 0.16 ? 0.75 * Math.exp(-(flashT - 0.16) * 11) : 0, flashT > 0.42 ? 0.4 * Math.exp(-(flashT - 0.42) * 14) : 0) : 0;
  if (kind === 'storm' && cur.rain > 0.75) {
    strikeIn -= dt;
    if (strikeIn <= 0) {
      const dist = 150 + Math.random() * Math.random() * 2400;
      strikeIn = 5 + Math.random() * 14; flashT = 0; flashK = 1.15 - dist / 2600;
      thunderQ.push({ t: dist / 340, dist }); emit('lightning', dist);
    }
  }
  for (let i = thunderQ.length - 1; i >= 0; i--) { thunderQ[i].t -= dt; if (thunderQ[i].t <= 0) { emit('thunder', thunderQ[i].dist); thunderQ.splice(i, 1); } }
  // splashes
  if (built && raining > 0.05) {
    splashAcc += dt * raining * 110;
    const pa = splash.geometry.attributes.position, ba = splash.geometry.attributes.born;
    let any = false;
    while (splashAcc >= 1) {
      splashAcc -= 1; any = true;
      const a = Math.random() * 6.283, r = 0.8 + Math.random() * 8, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      pa.setXYZ(splashI, x, Math.max(ground(x, z), 0), z); ba.setX(splashI, GFX.time.value); splashI = (splashI + 1) % N_SPLASH;
    }
    if (any) { pa.needsUpdate = true; ba.needsUpdate = true; }
  }
});

// ------------------------------------------------------------------ light, fog and sky (every frame, after the core has set its defaults)
const C = new THREE.Color();
registerEnv((refs, day) => {
  if (!built) build();
  if (G.instance) { rain.visible = snow.visible = splash.visible = false; GFX.wet.value = 0; return; }
  const o = cur.over, cam = G.camera.position;
  // morning mist (thick on some days, absent on others) and the Mirefen fog bank
  const h = G.time, morning = Math.max(0, 1 - Math.abs(h - 6.3) / 2.4) * ss(0.25, 0.8, mistSeed) * (1 - cur.rain);
  const mist = cur.mist + morning * 0.022 + mireNow * 0.02;
  refs.fog.density *= cur.fog + mireNow * 0.7 + morning * 0.5;
  GFX.fogP.value[2] += mist; GFX.fogP.value[3] *= 1 - o;
  const fsc = GFX.fogSunCol.value; fsc[0] *= 1 - o; fsc[1] *= 1 - o; fsc[2] *= 1 - o;
  // the haze greys over and dims with the light; the mire stains it green
  const fc = refs.fog.color, lum = (fc.r * 0.3 + fc.g * 0.55 + fc.b * 0.15) * (1 - 0.45 * o * cur.cover);
  fc.lerp(C.setRGB(lum * 0.93, lum * 0.97, lum * 1.04), o * 0.85);
  fc.lerp(C.setRGB(lum * 0.86, lum * 0.98, lum * 0.78), mireNow * 0.55);
  const su = refs.sky.material.uniforms, cu = refs.clouds.material.uniforms;
  su.fogGlow.value.multiplyScalar(1 - o);
  refs.sun.intensity *= 1 - (1 - cur.sun) * o; refs.hemi.intensity *= 1 - 0.18 * o + flash * 3;
  refs.scene.environmentIntensity = refs.scene.environmentIntensity * (1 - 0.3 * o) + flash * 1.6;
  su.overcast.value = o; su.flash.value = flash * 0.5;
  cu.cover.value = cur.cover; cu.flash.value = flash;
  const dark = 1 - 0.55 * o * (0.5 + 0.5 * cur.rain);
  cu.col.value.lerp(cu.shade.value, o * 0.7).multiplyScalar(dark); cu.shade.value.multiplyScalar(dark * (1 - 0.25 * o)); cu.rim.value.multiplyScalar(1 - o);
  refs.stars.material.opacity *= 1 - o;
  GFX.wet.value = wet; GFX.wind.value.z = cur.wind; GFX.shaft.value *= (1 - o) * (1 + morning);
  if (refs.water && refs.water.userData.uniforms) refs.water.userData.uniforms.wChop.value = 1 + cur.rain * 1.3 + (cur.wind - 1) * 0.35;
  // particles
  const raining = cur.rain * (1 - coldNow), snowing = snowAmount(), w = GFX.wind.value, light = 0.18 + day * 0.6 + flash * 2;
  rain.visible = raining > 0.02; snow.visible = snowing > 0.02; splash.visible = raining > 0.05;
  if (rain.visible) {
    const u = rain.material.uniforms; u.cam.value.copy(cam); u.amount.value = Math.min(1, raining * 1.15); u.vel.value.set(w.x * cur.wind * 1.6, -15, w.y * cur.wind * 1.6);
    u.tint.value.setRGB(0.62 * light, 0.68 * light, 0.78 * light);
    splash.material.uniforms.tint.value.setRGB(0.75 * light, 0.8 * light, 0.88 * light); splash.material.uniforms.scale.value = G.renderer.domElement.height * 0.65;
  }
  if (snow.visible) {
    const u = snow.material.uniforms; u.cam.value.copy(cam); u.amount.value = Math.min(1, snowing * 1.1); u.vel.value.set(w.x * cur.wind * 0.9, -1.3, w.y * cur.wind * 0.9);
    u.tint.value.setRGB(1.2 * light, 1.22 * light, 1.28 * light); u.scale.value = G.renderer.domElement.height * 0.65;
  }
});

// ------------------------------------------------------------------ save / load
on('save', (d) => { d.weather = { kind, timer, wet, mistSeed }; });
on('load', (d) => {
  const s = d && d.weather;
  if (s && TARGET[s.kind]) { setWeather(s.kind, true); timer = s.timer ?? timer; wet = s.wet ?? wet; mistSeed = s.mistSeed ?? 0.5; }
  else setWeather('clear', true);
  thunderQ.length = 0; flashT = 9;
});
on('newGame', () => { setWeather('clear', true); timer = 120 + Math.random() * 120; mistSeed = 0.5; wet = 0; thunderQ.length = 0; flashT = 9; });

(window.__mods = window.__mods || {}).weather = { setWeather, currentWeather, weatherState, WEATHER_KINDS };
