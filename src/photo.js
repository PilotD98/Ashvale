// Photo mode. The world stops, the HUD and your sword arm are hidden and the camera flies free: move with
// the movement keys (Sprint for speed, Jump to rise), drag the mouse to look, wheel or slider for field of
// view, and a slider for the hour. Leaving puts the camera, the field of view and the hour back as they were.
import * as THREE from 'three';
import { G } from './state.js';
import { on, emit, registerEsc, registerPauseItem, registerAction } from './ext.js';
import { ground } from './world.js';
import { openUI, closeUI, notify } from './ui.js';
import { bindAction, glyph } from './keys.js';

let st = null;                       // saved state while photo mode is on
const el = document.createElement('div'); el.id = 'photo-ui'; el.className = 'hidden';
document.body.appendChild(el);
const F = new THREE.Vector3(), R = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');

export const photoOn = () => !!st;
export function enterPhoto() {
  const P = G.player, cam = G.camera;
  if (st || !G.running || G.ui || P.dead) return false;
  st = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov, time: G.time, yaw: P.yaw, pitch: P.pitch, hudHidden: document.getElementById('hud').classList.contains('hidden'), x: cam.position.x, y: cam.position.y, z: cam.position.z, cy: P.yaw, cp: P.pitch, panel: true };
  openUI('photo'); G.photo = true;
  document.getElementById('hud').classList.add('hidden');
  for (const c of cam.children) c.visible = false;
  el.className = '';
  el.innerHTML = `<div class="pbar"><b>Photo mode</b>
    <label>Field of view <input type="range" id="ph-fov" min="20" max="110" step="1" value="${Math.round(cam.fov)}"></label>
    <label>Hour <input type="range" id="ph-time" min="0" max="23.9" step="0.1" value="${G.time.toFixed(1)}"></label>
    <button id="ph-hide">Hide this bar</button><button id="ph-shot">Save picture</button><button id="ph-exit">Leave ${glyph('photo')}</button>
    <span class="dim small">Move: ${glyph('forward')}${glyph('left')}${glyph('back')}${glyph('right')} · ${glyph('jump')} up · ${glyph('sprint')} fast · drag to look · wheel zooms</span></div>`;
  el.querySelector('#ph-fov').oninput = (ev) => setFov(+ev.target.value);
  el.querySelector('#ph-time').oninput = (ev) => { G.time = +ev.target.value; };
  el.querySelector('#ph-hide').onclick = () => { st.panel = false; el.classList.add('bare'); };
  el.querySelector('#ph-shot').onclick = shot;
  el.querySelector('#ph-exit').onclick = exitPhoto;
  emit('photo', true);
  return true;
}
function setFov(v) { const cam = G.camera; cam.fov = Math.max(20, Math.min(110, v)); cam.updateProjectionMatrix(); const s = el.querySelector('#ph-fov'); if (s) s.value = Math.round(cam.fov); }
export function exitPhoto() {
  if (!st) return false;
  const cam = G.camera, P = G.player;
  cam.position.copy(st.pos); cam.quaternion.copy(st.quat); cam.fov = st.fov; cam.updateProjectionMatrix();
  G.time = st.time; P.yaw = st.yaw; P.pitch = st.pitch;
  if (!st.hudHidden) document.getElementById('hud').classList.remove('hidden');
  el.className = 'hidden'; el.innerHTML = '';
  st = null; G.photo = false;
  closeUI();
  emit('photo', false);
  return true;
}
function shot() {
  // draw one frame and read it back in the same task, before the browser clears the buffer
  try {
    if (G.post) G.post.render(); else G.renderer.render(G.scene, G.camera);
    const a = document.createElement('a'); a.download = `ashvale-${Date.now()}.png`; a.href = G.renderer.domElement.toDataURL('image/png'); a.click();
    notify('Picture saved');
  } catch { notify('The picture could not be saved', 'warn'); }
}
bindAction('photo', () => { if (st) exitPhoto(); else enterPhoto(); });
registerEsc('photo', exitPhoto);
registerAction('photo', () => { const p = document.getElementById('panel'); p.classList.add('hidden'); p.innerHTML = ''; G.ui = null; enterPhoto(); });
registerPauseItem(() => '<button data-act="photo">Photo Mode</button>');

// the free camera (the sim is stopped, so this runs from the frame event)
on('frame', (dt) => {
  if (!st) return;
  const cam = G.camera, K = G.keys, P = G.player;
  if (G.ui !== 'photo') { exitPhoto(); return; }                 // something else took the screen
  E.set(st.cp, st.cy, 0); cam.quaternion.setFromEuler(E);
  cam.getWorldDirection(F); R.set(Math.cos(st.cy), 0, -Math.sin(st.cy));
  const sp = (K.ShiftLeft ? 14 : 5) * Math.min(dt, 0.05);
  if (K.KeyW) { st.x += F.x * sp; st.y += F.y * sp; st.z += F.z * sp; }
  if (K.KeyS) { st.x -= F.x * sp; st.y -= F.y * sp; st.z -= F.z * sp; }
  if (K.KeyD) { st.x += R.x * sp; st.z += R.z * sp; }
  if (K.KeyA) { st.x -= R.x * sp; st.z -= R.z * sp; }
  if (K.Space) st.y += sp;
  // stay within forty metres of where you stand, and above the ground
  const dx = st.x - P.pos.x, dz = st.z - P.pos.z, d = Math.hypot(dx, dz);
  if (d > 40) { st.x = P.pos.x + dx / d * 40; st.z = P.pos.z + dz / d * 40; }
  st.y = Math.max(ground(st.x, st.z) + 0.3, Math.min(P.pos.y + 45, st.y));
  cam.position.set(st.x, st.y, st.z);
});
addEventListener('mousemove', (e) => {
  if (!st || !(e.buttons & 1) || e.target !== G.renderer.domElement) return;
  st.cy -= e.movementX * 0.004; st.cp = Math.max(-1.5, Math.min(1.5, st.cp - e.movementY * 0.004));
});
addEventListener('wheel', (e) => { if (st) setFov(G.camera.fov + (e.deltaY > 0 ? 3 : -3)); }, { passive: true });
addEventListener('keyup', () => { if (st && !st.panel) { st.panel = true; el.classList.remove('bare'); } });
on('death', () => { if (st) exitPhoto(); });
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).photo = { enterPhoto, exitPhoto, photoOn, state: () => st };
