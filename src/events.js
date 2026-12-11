// World events: things that happen to you between places. Every couple of minutes in the wilds
// the valley rolls for one: an ambush on the road, a hunting pack, the dead rising after dark,
// a star falling, a peddler making camp, or a champion on the prowl. Nothing here is saved:
// events are moments, and a reload simply clears them.
import * as THREE from 'three';
import { G } from './state.js';
import { LOCATIONS, ENEMIES } from './data.js';
import { ground, roadDist, daylight } from './world.js';
import { spawnEnemy, addNPC, removeNPC } from './entities.js';
import { burst, flash, meteor } from './fx.js';
import { sfx } from './audio.js';
import { banner, notify } from './ui.js';
import { addItem, addGold } from './logic.js';
import { mat } from './models.js';
import { emit } from './ext.js';

let timer = 110, star = null, peddler = null;
const FIRST = 110, GAP = [150, 250];

export function resetEvents() {
  timer = FIRST;
  if (star) { G.scene.remove(star.g); star.it.gone = true; star = null; }
  if (peddler) { removeNPC('peddler'); G.scene.remove(peddler.g); peddler = null; }
  G.markers.length = 0;
  for (let i = G.interactables.length - 1; i >= 0; i--) if (G.interactables[i].kind === 'custom') G.interactables.splice(i, 1);
}

const inSettlement = (x, z) => Object.values(LOCATIONS).some(L => Math.hypot(x - L.x, z - L.z) < L.r + 12);
const dry = (x, z) => ground(x, z) > 0.9 && Math.abs(x) < 355 && Math.abs(z) < 355;
// a dry spot `r` metres from the player, preferring the direction they are heading
function spotNear(r, ahead = true) {
  const P = G.player, base = ahead ? Math.atan2(-Math.cos(P.yaw), -Math.sin(P.yaw)) : Math.random() * 6.28;
  for (let i = 0; i < 24; i++) {
    const a = base + (Math.random() - 0.5) * (ahead ? 1.6 : 6.28) * (1 + i * 0.1), x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
    if (dry(x, z) && !inSettlement(x, z)) return { x, z };
  }
  return null;
}
function pack(type, n, at, spread, o = {}) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * spread; out.push(spawnEnemy(type, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, { temp: true, state: 'chase', ...o })); }
  return out;
}
const lvl = () => G.player.level;

// Each event returns true if it actually happened.
const EVENTS = {
  ambush() {
    const P = G.player; if (roadDist(P.pos.x, P.pos.z) > 14) return false;
    const at = spotNear(26); if (!at) return false;
    pack('bandit', lvl() >= 7 ? 2 : 3, at, 5); pack('archer', 1, at, 7);
    if (lvl() >= 5) pack('marauder', lvl() >= 9 ? 2 : 1, at, 4);
    banner('Ambush!', 'Bandits spring from the roadside'); sfx.event();
    return true;
  },
  hunt() {
    const at = spotNear(34, false); if (!at) return false;
    const dire = lvl() >= 5 && Math.random() < 0.6;
    pack(dire ? 'direwolf' : 'wolf', dire ? 3 : 4, at, 6, { elite: false });
    if (Math.random() < 0.35) pack(dire ? 'direwolf' : 'wolf', 1, at, 3, { elite: true });
    banner('The Hunt', dire ? 'Dire wolves have your scent' : 'A wolf pack has your scent'); sfx.event();
    return true;
  },
  risen() {
    if (daylight() > 0.35) return false;
    const at = spotNear(16, false); if (!at) return false;
    const es = [...pack('draugr', lvl() >= 6 ? 4 : 3, at, 7), ...(lvl() >= 5 ? pack('wight', 1, at, 5) : [])];
    for (const e of es) burst(e.pos.clone().setY(e.pos.y + 0.4), 0x66ccff, 22, 4, 0.9, 0.16, -2);
    flash(new THREE.Vector3(at.x, ground(at.x, at.z) + 2, at.z), 0x66ccff, 8, 0.8); sfx.frost();
    banner('The Restless Dead', 'Old graves open around you');
    return true;
  },
  star() {
    if (star) return false;
    const at = spotNear(70 + Math.random() * 40, false); if (!at) return false;
    const y = ground(at.x, at.z), target = new THREE.Vector3(at.x, y, at.z);
    meteor(target, 2.6); sfx.star();
    banner('A Falling Star', 'Something bright comes down nearby');
    const g = new THREE.Group(); g.position.copy(target); g.visible = false; G.scene.add(g);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), mat(0x2a2e3a, { roughness: 0.4, metalness: 0.8 })); rock.position.y = 0.3; g.add(rock);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), mat(0x9fd8ff, { basic: true })); core.position.y = 0.75; g.add(core);
    const L = new THREE.PointLight(0x8ac8ff, 0, 26, 2); L.position.y = 2; g.add(L);
    const it = { kind: 'custom', pos: target, range: 3.2, label: 'Take the fallen star', gone: true, act: () => {
      it.gone = true; G.scene.remove(g); G.markers = G.markers.filter(m => m.star !== true); star = null;
      addItem('starmetal', Math.random() < 0.3 ? 2 : 1); if (Math.random() < 0.5) addItem('gem'); addGold(20 + Math.floor(Math.random() * 40));
    } };
    G.interactables.push(it);
    star = { g, it, L, core, land: 2.6, life: 600 };
    return true;
  },
  peddler() {
    if (peddler) return false;
    const P = G.player; if (roadDist(P.pos.x, P.pos.z) > 30) return false;
    // he camps just off the road, a short walk from you
    let at = null;
    for (let i = 0; i < 80 && !at; i++) {
      const a = Math.random() * 6.28, r = 24 + Math.random() * 36, x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r, rd = roadDist(x, z);
      if (rd > 4 && rd < 9 && dry(x, z) && !inSettlement(x, z)) at = { x, z };
    }
    if (!at) return false;
    addNPC({ id: 'peddler', name: 'Wandering Peddler', x: at.x, z: at.z, yaw: Math.atan2(P.pos.x - at.x, P.pos.z - at.z),
      look: { skin: 0xc89070, hair: 0x5a3a1a, hairStyle: 'short', beard: 0x6a4a2a, beardStyle: 'full', face: { eyeCol: 0x5a7a4a, age: 0.5 },
        outfit: { type: 'tunic', base: 0x7a4a2a, trim: 0x3a2414, accent: 0xe8c060 }, pants: { base: 0x4a3a2a, wraps: 0x7a6a50 }, mantle: 0x6a5a3a, hood: 0x5a4a2a, cape: 0x4a5a3a, gloves: 0x3a2618 } });
    // his pack and a lantern mark the camp
    const g = new THREE.Group(), y = ground(at.x + 1.4, at.z + 0.6); g.position.set(at.x + 1.4, y, at.z + 0.6); G.scene.add(g);
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat(0x7a5a3a, { roughness: 0.9 })); bag.scale.set(1, 0.9, 0.8); bag.position.y = 0.45; g.add(bag);
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), mat(0xffc060, { basic: true })); lamp.position.set(-0.7, 1.5, 0.3); g.add(lamp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.6, 5), mat(0x5a4030)); pole.position.set(-0.7, 0.8, 0.3); g.add(pole);
    const L = new THREE.PointLight(0xffb050, 18, 18, 2); L.position.set(-0.7, 1.6, 0.3); g.add(L);
    peddler = { g, life: 420 };
    G.markers.push({ x: at.x, z: at.z, icon: '⚖', label: 'Wandering Peddler', peddler: true });
    banner('A Peddler on the Road', 'He will not stay long'); sfx.event();
    return true;
  },
  champion() {
    const at = spotNear(55, false); if (!at) return false;
    const types = ['wolf', 'bear', 'bandit', 'draugr', 'direwolf', 'marauder'].filter(t => (ENEMIES[t].lvl || 1) <= lvl() + 3);
    const e = spawnEnemy(types[Math.floor(Math.random() * types.length)], at.x, at.z, { elite: true, temp: true });
    G.markers.push({ x: at.x, z: at.z, icon: '☠', label: e.name, e });
    banner('A Champion Stalks the Wilds', e.name); sfx.event();
    return true;
  },
};
const WEIGHTS = [['ambush', 3], ['hunt', 3], ['risen', 3], ['star', 2], ['peddler', 2], ['champion', 2]];

export function updateEvents(dt) {
  const P = G.player; if (P.dead || G.instance) return;
  // running events
  if (star) {
    if (star.land > 0) { star.land -= dt; if (star.land <= 0) { star.g.visible = true; star.it.gone = false; star.L.intensity = 30; sfx.boom(); burst(star.g.position, 0xffffff, 50, 11, 1.0, 0.28, 6); flash(star.g.position.clone().setY(star.g.position.y + 2), 0xbfe6ff, 12, 0.8); G.markers.push({ x: star.g.position.x, z: star.g.position.z, icon: '✦', label: 'Fallen star', star: true }); } }
    else { star.core.rotation.y += dt * 1.5; star.life -= dt; if (star.life <= 0) { G.scene.remove(star.g); star.it.gone = true; G.markers = G.markers.filter(m => !m.star); star = null; } }
  }
  if (peddler) {
    peddler.life -= dt;
    const n = G.npcs.find(x => x.id === 'peddler');
    if (peddler.life <= 0 && (!n || n.pos.distanceTo(P.pos) > 45) && G.ui !== 'shop' && G.ui !== 'dialogue') { removeNPC('peddler'); G.scene.remove(peddler.g); G.markers = G.markers.filter(m => !m.peddler); peddler = null; }
  }
  // champion markers follow their target and vanish with it
  for (let i = G.markers.length - 1; i >= 0; i--) { const m = G.markers[i]; if (m.e) { if (m.e.dead || !G.enemies.includes(m.e)) G.markers.splice(i, 1); else { m.x = m.e.pos.x; m.z = m.e.pos.z; } } }

  // the next roll: only out in the open, and never while you are already fighting
  timer -= dt;
  if (timer > 0) return;
  const busy = G.enemies.some(e => !e.dead && e.state === 'chase' && e.pos.distanceTo(P.pos) < 60);
  if (busy || inSettlement(P.pos.x, P.pos.z) || P.swimming) { timer = 20; return; }
  const total = WEIGHTS.reduce((s, w) => s + w[1], 0);
  for (let tries = 0; tries < 4; tries++) {
    let r = Math.random() * total, pickId = WEIGHTS[0][0];
    for (const [id, w] of WEIGHTS) { r -= w; if (r <= 0) { pickId = id; break; } }
    if (EVENTS[pickId]()) { emit('worldEvent', pickId); timer = GAP[0] + Math.random() * (GAP[1] - GAP[0]); return; }
  }
  timer = 40;
}

// test / console hook: force an event by name
export const triggerEvent = (id) => (EVENTS[id] ? EVENTS[id]() : false);
