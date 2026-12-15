import * as THREE from 'three';
import { G } from './state.js';
import { buildWorld, updateWorld, ground } from './world.js';
import { initFx, updateFx, burst, flash } from './fx.js';
import { createNPCs, updateNPCs, updateEnemies, damageEnemy } from './entities.js';
import { newPlayer, buildViewModel, updatePlayer, startAttack, releaseAttack, useHotbar, shout, drinkPotion, quickHeal, quickDodge, damagePlayer, playerHit, toggleCrouch } from './player.js';
import { updateEvents, triggerEvent } from './events.js';
import { findInteractable, updateDiscovery, tickAutosave, save } from './logic.js';
import { initUI, updateHUD, setPrompt, renderTitle, renderPause, openJournal, closeUI, lockPointer, chooseOption, notify, updateFloats } from './ui.js';
import { sfx } from './audio.js';
import { emit, refreshStats, uiEsc } from './ext.js';
import { KEYS, actionFor, canon, bindAction, fire, capturing, capture, syncTabs } from './keys.js';
import './modules.js';   // feature modules register themselves through ext.js
import { QUALITY, LOWQ, HIGHQ } from './quality.js';
import { buildPost } from './post.js';

// ---------------------------------------------------------------- renderer & scene
// Three quality tiers (see quality.js). With the post chain on, anti-aliasing is done by its FXAA pass.
const renderer = new THREE.WebGLRenderer({ antialias: LOWQ, powerPreference: 'high-performance' });
const LOW = LOWQ;
renderer.setPixelRatio(LOW ? 0.75 : Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !LOW; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.72;
document.getElementById('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 520);
scene.add(camera);
Object.assign(G, { renderer, scene, camera, low: LOW, quality: QUALITY });
// post-processing: bloom, colour grade and FXAA (plus ambient occlusion and sun shafts on High)
const post = buildPost(renderer, scene, camera), composer = post ? post.composer : null;

const loading = document.getElementById('loading');
setTimeout(() => {
  buildWorld(scene);
  initFx(scene);
  createNPCs();
  buildViewModel(camera);
  G.player = newPlayer();
  initUI();
  syncTabs();   // journal tabs that feature modules registered get their rows in the key table
  loading.remove();
  renderTitle();
  G.titleMs = Math.round(performance.now());   // time until the title screen is up
  requestAnimationFrame(frame);
}, 30);

// ---------------------------------------------------------------- projectile hooks
const C = new THREE.Vector3();
const hooks = {
  testHit(p) {
    if (p.owner === 'player') {
      for (const e of G.enemies) {
        if (e.dead) continue;
        C.copy(e.pos); C.y += e.def.height * 0.55;
        if (C.distanceTo(p.mesh.position) < e.def.radius + (p.size ?? 0.3) + 0.35) return e;
      }
    } else {
      const P = G.player; if (P.dead) return null;
      C.copy(P.pos); C.y += 1.0;
      if (Math.abs(p.mesh.position.y - C.y) < 1.1 && Math.hypot(p.mesh.position.x - C.x, p.mesh.position.z - C.z) < 0.7 + (p.size ?? 0)) return 'player';
    }
    return null;
  },
  onImpact(p, hit) {
    const pos = p.mesh.position;
    if (p.kind === 'fire') {
      const big = !!p.big, R = big ? 6.5 : 3;
      burst(pos, 0xff8a2a, big ? 60 : 22, big ? 12 : 7, 0.7, big ? 0.3 : 0.2, 3); burst(pos, 0xffd04a, 10, 4, 0.4, 0.15, 0);
      flash(pos, 0xff7a2a, big ? 10 : 6, big ? 0.6 : 0.35); sfx.boom();
      const o = { color: 0xff8a2a, skill: 'destruction', spell: true };
      for (const e of G.enemies) {
        if (e.dead) continue;
        if (e === hit) { playerHit(e, p.dmg, o); e.burnT = 3; continue; }
        C.copy(e.pos); C.y += e.def.height * 0.5;
        if (C.distanceTo(pos) < R + e.def.radius) { playerHit(e, p.dmg * (big ? 0.8 : 0.4), o); if (big) e.burnT = 3; }
      }
    } else if (p.kind === 'arrow') {
      if (hit === 'player') damagePlayer(p.dmg, p.src, 'arrow'); else burst(pos, 0x8a6a4a, 4, 2, 0.3, 0.06);
    } else if (p.kind === 'frost') {
      burst(pos, 0xd8f4ff, 8, 4, 0.4, 0.12, 2);
      if (hit === 'player') damagePlayer(p.dmg, p.src, 'frost');
    } else if (p.kind === 'efire') {            // a cultist's firebolt
      burst(pos, 0xff8a2a, 16, 6, 0.5, 0.18, 3); flash(pos, 0xff7a2a, 5, 0.3); sfx.boom();
      if (hit === 'player') damagePlayer(p.dmg, p.src, 'fire');
    } else if (p.kind === 'ice') {              // the player's Ice Spike
      burst(pos, 0xd8f4ff, 18, 6, 0.5, 0.14, 2); flash(pos, 0x88ccff, 4, 0.25);
      if (hit && hit !== 'player') { playerHit(hit, p.dmg, { color: 0xbfeaff, skill: 'destruction', spell: true }); hit.slowT = Math.max(hit.slowT, 4); }
    }
  },
};

// ---------------------------------------------------------------- input
const canvas = renderer.domElement;
const SENS = 0.0022;
// Keyboard input goes through the key table (keys.js): a physical key is looked up there, hold actions
// set G.keys under their default code and trigger actions run the handlers bound below. The gamepad
// (gamepad.js) calls the same press/release through G.input, so both devices do exactly the same things.
bindAction('interact', () => { if (G.interact) G.interact.act(); });
bindAction('sneak', toggleCrouch);
bindAction('shout', shout);
bindAction('heal', quickHeal);
bindAction('dodge', quickDodge);
bindAction('mana', () => drinkPotion('magickaPotion'));
bindAction('quicksave', () => save());
function press(k, repeat = false) {
  if (G.ui) {
    if (G.ui === 'photo') { if (k.hold) G.keys[canon(k)] = true; else if (k.id === 'photo' && !repeat) fire('photo'); return; }
    if (k.tab && !repeat && (G.ui === 'journal' || G.ui === 'shop')) { if (G.ui === 'journal') openJournal(k.tab); else closeUI(); }
    return;
  }
  if (!G.running) return;
  if (k.hold) G.keys[canon(k)] = true;
  if (repeat || G.player.dead) return;
  if (k.tab) openJournal(k.tab); else fire(k.id);
}
function release(k) { if (k.hold) G.keys[canon(k)] = false; }
// escape(): what the Escape key does in a menu; pause(): open the pause menu from the world
function escapeUI() {
  if (!G.ui) return;
  if (uiEsc[G.ui]) uiEsc[G.ui]();
  else if (['journal', 'dialogue', 'shop', 'victory', 'pause'].includes(G.ui)) closeUI();
}
G.input = {
  press: (id) => { const k = KEYS.find(x => x.id === id); if (k) press(k); }, release: (id) => { const k = KEYS.find(x => x.id === id); if (k) release(k); },
  hotbar: (i) => { if (G.running && !G.ui && !G.player.dead) useHotbar(i); },
  attack: (down) => { if (!G.running || G.ui) return; G.mouse.left = down; if (down) startAttack(); else releaseAttack(); },
  escape: escapeUI, pause: () => { if (G.running && !G.ui && !G.player.dead) renderPause(); },
};
addEventListener('keydown', (e) => {
  G.usingPad = false;
  if (capturing()) { e.preventDefault(); capture(e.code); return; }
  const k = actionFor(e.code);
  if (k || e.code === 'Tab' || e.code === 'AltLeft' || /^F\d+$/.test(e.code) && e.code !== 'F11' && e.code !== 'F12') e.preventDefault();
  if (G.ui) {
    if (G.ui === 'dialogue' && /^Digit[1-9]$/.test(e.code)) { chooseOption(+e.code.slice(5) - 1); return; }
    if (e.code === 'Escape') { escapeUI(); return; }
    if (k) press(k, e.repeat);
    return;
  }
  if (!G.running) return;
  if (/^Digit[1-8]$/.test(e.code)) { if (!e.repeat && !G.player.dead) useHotbar(+e.code.slice(5) - 1); return; }
  if (k) press(k, e.repeat);
});
addEventListener('keyup', (e) => { const k = actionFor(e.code); if (k) release(k); });
addEventListener('blur', () => { for (const k in G.keys) G.keys[k] = false; G.mouse.left = G.mouse.right = false; });
canvas.addEventListener('mousedown', (e) => {
  G.usingPad = false;
  if (!G.running || G.ui) return;
  if (!G.locked) { lockPointer(); return; }
  if (e.button === 0) { G.mouse.left = true; startAttack(); }
  if (e.button === 2) G.mouse.right = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) { G.mouse.left = false; if (G.running && !G.ui) releaseAttack(); } if (e.button === 2) G.mouse.right = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (!G.locked || G.ui) return;
  const P = G.player;
  P.yaw -= e.movementX * SENS * (G.sens || 1);
  G.swayX = (G.swayX || 0) + e.movementX; G.swayY = (G.swayY || 0) + e.movementY;
  P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - e.movementY * SENS * (G.sens || 1)));
});
document.addEventListener('pointerlockchange', () => {
  G.locked = document.pointerLockElement === canvas;
  if (G.locked) document.getElementById('click-to-play').classList.add('hidden');
  if (!G.locked && G.running && !G.ui && !G.player.dead) renderPause();
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); if (post) post.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
const titleCam = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  if (window.__pause) return;
  stepOnce(Math.min(clock.getDelta(), 0.05));
}
function stepOnce(dt, render = true) {
  if (G.running && !G.ui) {
    G.time = (G.time + dt * 24 / (16 * 60)) % 24;      // one in-game day = 16 real minutes
    for (const c of camera.children) c.visible = true;
    refreshStats();
    updatePlayer(dt);
    // hit-stop: freeze the world for a split second when a blow lands
    let wdt = dt;
    if (G.hitStop > 0) { G.hitStop -= dt; if (!G.noHitStop) wdt = dt * 0.06; }
    updateEnemies(wdt);
    updateNPCs(dt);
    updateFx(wdt, hooks);
    updateDiscovery();
    updateEvents(dt);
    tickAutosave(dt);
    G.interact = G.player.dead ? null : findInteractable();
    setPrompt(G.interact ? G.interact.label : '');
    updateHUD(dt);
    updateFloats(dt);
    emit('tick', dt);
    updateWorld(dt, G.player.pos);
  } else if (!G.running) {
    const t = performance.now() * 0.00004;
    titleCam.set(Math.cos(t) * 75, 0, Math.sin(t) * 75);
    titleCam.y = Math.max(ground(titleCam.x, titleCam.z), 0) + 26;
    camera.position.copy(titleCam); camera.lookAt(0, 6, 0);
    for (const c of camera.children) c.visible = false;
    updateWorld(dt, titleCam);
  } else {
    updateWorld(0, G.player.pos);
  }
  emit('frame', dt);
  if (!render) return;
  if (post) post.render(); else renderer.render(scene, camera);
  if (!G.loadMs) G.loadMs = Math.round(performance.now());   // time to the first finished frame, for load-time checks
}

// handle for tinkering from the browser console
window.__G = G;
import * as PL from './player.js';
import * as LG from './logic.js';
import * as UIm from './ui.js';
import * as EN from './entities.js';
import * as EXT from './ext.js';
window.__mods = Object.assign(window.__mods || {}, { PL, LG, UI: UIm, EN, EXT, triggerEvent });   // feature modules may add themselves first
Object.assign(G, { composer, post });
// test hook: advance the simulation n frames and render once (used for automated screenshots)
window.__step = (n = 1, dt = 0.05, render = true) => { for (let i = 0; i < n; i++) stepOnce(dt, render && i === n - 1); return render ? renderer.domElement.toDataURL('image/png') : null; };
