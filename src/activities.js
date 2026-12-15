// Small things to do: fishing at any water's edge (F, with a rod), cooking at campfires, sitting on
// benches and by fires to pass time, and sleeping (a rented bed at the Sleeping Stag, or your own
// bedroll by a fire or under the sky) for a Well Rested bonus to experience.
import * as THREE from 'three';
import { G } from './state.js';
import { ITEMS, LOCATIONS } from './data.js';
import { ground } from './world.js';
import { addItem, removeItem, node, bye, SHOPS, I, autosave } from './logic.js';
import { on, emit, registerInvSection, registerAction, addDialogueMod, registerHud, registerPlace } from './ext.js';
import { notify, openDialogue, openJournal, closeUI } from './ui.js';
import { sfx } from './audio.js';
import { maxSp } from './player.js';
import { addIt, onKey, setBuff, skipTime, fade, hoursUntil, enemiesNear, clock } from './life.js';
import { BENCHES } from './townlife.js';

// ---------------------------------------------------------------- items
Object.assign(ITEMS, {
  fishingRod: { name: 'Fishing Rod', price: 35, sell: 10, kind: 'misc', desc: 'Ash pole, gut line, bone hook. Press [G] at the water\'s edge.' },
  bedroll:    { name: 'Bedroll', price: 80, sell: 20, kind: 'misc', desc: 'Sleep by any campfire, or lay it out from here when no enemies are near.' },
  perch:      { name: 'Perch', sell: 5, kind: 'misc', desc: 'A striped lake fish. Good grilled.' },
  trout:      { name: 'Brook Trout', sell: 9, kind: 'misc', desc: 'Speckled and quick. Best smoked.' },
  pike:       { name: 'Pike', sell: 18, kind: 'misc', desc: 'All teeth and temper. A meal for two.' },
  mudeel:     { name: 'Mire Eel', sell: 7, kind: 'misc', desc: 'Slippery, ugly, and better than it looks.' },
  silverfin:  { name: 'Silverfin', sell: 48, kind: 'misc', desc: 'The lake\'s namesake. Rarely seen, more rarely caught.' },
  roastVenison:   { name: 'Roast Venison', sell: 14, kind: 'food', desc: 'Eat: +30 health and faster healing for 5 minutes.' },
  rabbitStew:     { name: 'Rabbit Stew', sell: 12, kind: 'food', desc: 'Eat: +30 stamina for 5 minutes.' },
  grilledPerch:   { name: 'Grilled Perch', sell: 11, kind: 'food', desc: 'Eat: +25 magicka for 4 minutes.' },
  smokedTrout:    { name: 'Smoked Trout', sell: 16, kind: 'food', desc: 'Eat: health returns faster for 5 minutes.' },
  pikeSteak:      { name: 'Pike Steak', sell: 30, kind: 'food', desc: 'Eat: +15 armor for 5 minutes.' },
  jelliedEel:     { name: 'Jellied Eel', sell: 14, kind: 'food', desc: 'Eat: take 8% less damage for 4 minutes.' },
  silverfinBroth: { name: 'Silverfin Broth', sell: 90, kind: 'food', desc: 'Eat: spells hit 12% harder for 6 minutes.' },
  huntersStew:    { name: "Hunter's Stew", sell: 34, kind: 'food', desc: 'Eat: +10% weapon damage and +20 health for 6 minutes.' },
});
export const FOODS = {
  roastVenison: { t: 300, stats: { maxHp: 30, hpRegen: 1 } }, rabbitStew: { t: 300, stats: { maxSp: 30 } }, grilledPerch: { t: 240, stats: { maxMp: 25 } },
  smokedTrout: { t: 300, stats: { hpRegen: 2 } }, pikeSteak: { t: 300, stats: { armor: 15 } }, jelliedEel: { t: 240, stats: { dmgTakenMul: 0.92 } },
  silverfinBroth: { t: 360, stats: { spellMul: 1.12 } }, huntersStew: { t: 360, stats: { dmgMul: 1.1, maxHp: 20 } },
};
export const COOKING = [
  { out: 'roastVenison', needs: { venison: 1 } },
  { out: 'rabbitStew', needs: { gameMeat: 1, frostbloom: 1 } },
  { out: 'grilledPerch', needs: { perch: 1 } },
  { out: 'smokedTrout', needs: { trout: 1 } },
  { out: 'pikeSteak', needs: { pike: 1 } },
  { out: 'jelliedEel', needs: { mudeel: 1, mireshroom: 1 } },
  { out: 'silverfinBroth', needs: { silverfin: 1, frostbloom: 1 } },
  { out: 'huntersStew', needs: { venison: 1, gameMeat: 1, mireshroom: 1 } },
];
SHOPS.ysolde.stock.push(I('fishingRod'), I('bedroll'));
SHOPS.halvard.stock.push(I('fishingRod'), I('bedroll'));
const has = (id, n = 1) => (G.inv[id] || 0) >= n;

// ---------------------------------------------------------------- eating
export function eat(id) {
  const f = FOODS[id], P = G.player; if (!f || !has(id) || P.dead) return false;
  removeItem(id, 1);
  setBuff('meal', ITEMS[id].name, f.t, f.stats);
  P.hp = Math.min(P.maxHp, P.hp + 25); sfx.pickup(); notify(`You eat the ${ITEMS[id].name.toLowerCase()}.`); emit('eat', id);
  return true;
}
registerAction('lifeEat', (id) => { eat(id); if (G.ui === 'journal') openJournal('inventory'); });
registerAction('lifeBedroll', () => { closeUI(); sleepRough(); });
registerInvSection(() => {
  let h = '';
  for (const id in FOODS) if (has(id)) h += `<div class="row"><span>${ITEMS[id].name} <b>×${G.inv[id]}</b></span><span class="dim small">${ITEMS[id].desc}</span><button data-act="lifeEat" data-arg="${id}">Eat</button></div>`;
  if (has('bedroll')) h += `<div class="row"><span>Bedroll</span><span class="dim small">Sleep until morning where you stand.</span><button data-act="lifeBedroll">Sleep</button></div>`;
  return h ? `<h3>Provisions</h3>${h}` : '';
});

// ---------------------------------------------------------------- resting
function restore(frac) { const P = G.player; P.hp = Math.min(P.maxHp, P.hp + P.maxHp * frac); P.mp = Math.min(P.maxMp, P.mp + P.maxMp * frac); P.sp = maxSp(); }
function canRest() {
  if (G.instance) { notify('Not in here', 'warn'); return false; }
  if (G.player.ride) { notify('Get down from the saddle first', 'warn'); return false; }
  if (enemiesNear(45)) { notify('You cannot rest with enemies near', 'warn'); return false; }
  return true;
}
export function sitFor(hours, words) { if (!canRest()) return false; skipTime(hours); restore(Math.min(1, hours * 0.2)); fade(words || `${clock()}`); return true; }
// Sleep until 7 in the morning (or 8 hours, by day). where: 'inn' | 'rough'
export function sleep(where) {
  const h = G.time >= 19 || G.time < 6.5 ? hoursUntil(7) : 8;
  skipTime(h); restore(1);
  if (where === 'inn') setBuff('rest', 'Well Rested (+10% experience)', 900, { xpMul: 1.1 });
  else setBuff('rest', 'Rested (+5% experience)', 600, { xpMul: 1.05 });
  fade(where === 'inn' ? 'You sleep soundly at the Sleeping Stag' : 'You sleep under your own blanket'); emit('sleep', where);
  return h;
}
export function sleepRough() { if (!has('bedroll')) { notify('You have no bedroll', 'warn'); return false; } if (!canRest()) return false; if (G.player.swimming) return false; sleep('rough'); autosave(); return true; }
// Gunnar already rents a room (the core handles the gold and the clock): add the rested bonus and tell the town the night passed
addDialogueMod((n, d) => {
  if (n.id !== 'gunnar' || !d.options) return;
  for (const o of d.options) if (/^Rent a room/.test(o.label) && !o.lifeWrapped) {
    const f = o.fn; o.lifeWrapped = true;
    o.fn = () => { const g0 = G.gold, t0 = G.time, r = f(); if (G.gold < g0) { emit('timeSkip', ((G.time - t0) % 24 + 24) % 24); setBuff('rest', 'Well Rested (+10% experience)', 900, { xpMul: 1.1 }); fade('You sleep soundly at the Sleeping Stag'); emit('sleep', 'inn'); } return r; };
  }
});

// ---------------------------------------------------------------- campfires and benches
function cookNode(back) {
  const opts = COOKING.map(r => {
    const needs = Object.entries(r.needs).map(([id, k]) => `${k} ${ITEMS[id].name}`).join(', ');
    const ok = Object.entries(r.needs).every(([id, k]) => has(id, k));
    return { label: `${ITEMS[r.out].name}  [${needs}]${ok ? '' : '  — missing'}`, fn: () => {
      if (!ok) return cookNode(back);
      for (const [id, k] of Object.entries(r.needs)) removeItem(id, k);
      addItem(r.out); sfx.fire(); emit('cook', r.out); return cookNode(back);
    } };
  });
  return node('Campfire', 'Meat on a green stick, fish on a flat stone, a pot if there are herbs for it. What goes on the fire?', [...opts, { label: 'Back', fn: back }]);
}
function untilOpts() {
  const t = G.time, out = [{ label: 'Sit for an hour.', fn: () => { sitFor(1, 'An hour passes'); return null; } }];
  if (t >= 6 && t < 17) out.push({ label: 'Sit until evening.', fn: () => { sitFor(hoursUntil(18), 'The light goes long and gold'); return null; } });
  else out.push({ label: 'Sit until morning.', fn: () => { sitFor(hoursUntil(6.5), 'The night wears away'); return null; } });
  return out;
}
function fireNode() {
  const opts = [{ label: 'Cook something.', fn: () => cookNode(fireNode) }, ...untilOpts()];
  if (has('bedroll')) opts.push({ label: 'Sleep in your bedroll until morning.', fn: () => { sleepRough(); return null; } });
  else if (has('deerHide', 2)) opts.push({ label: 'Stitch a bedroll.  [2 Deer Hide]', fn: () => { removeItem('deerHide', 2); addItem('bedroll'); return fireNode(); } });
  opts.push(bye('Get up.'));
  return node('Campfire', `The fire ticks and settles. It is ${clock()}.`, opts);
}
const benchNode = () => node('Bench', `A worn plank, warm from the sun or cold from the night. It is ${clock()}.`, [...untilOpts(), bye('Get up.')]);
let filed = false;
function fileIts() {
  if (filed) return; filed = true;
  for (const f of G.campfires || []) addIt({ pos: new THREE.Vector3(f.x, ground(f.x, f.z), f.z), range: 2.9, label: 'Sit by the fire', act: () => { if (canRest()) openDialogue(fireNode()); } });
  for (const b of BENCHES) addIt({ pos: new THREE.Vector3(b.x, b.y, b.z), range: 2.2, label: 'Sit on the bench', act: () => { if (canRest()) openDialogue(benchNode()); } });
}
registerPlace(() => setTimeout(fileIts, 0));     // after every module has built its fires
on('newGame', fileIts); on('load', fileIts);

// ---------------------------------------------------------------- fishing
// cast (F) → wait for the float to dip → strike (F) within a moment → reel: press F while the marker is in the band.
const WATERS = {
  lake: [['perch', 55], ['pike', 25], ['trout', 12], ['silverfin', 8]],
  mire: [['mudeel', 60], ['perch', 30], ['pike', 10]],
  stream: [['trout', 50], ['perch', 35], ['pike', 12], ['silverfin', 3]],
};
const HARD = { perch: [0.3, 2, 0.9], trout: [0.26, 2, 1.15], mudeel: [0.28, 2, 1.0], pike: [0.2, 3, 1.3], silverfin: [0.15, 3, 1.6] };   // band width, hits needed, marker speed
export const F = { state: null, t: 0, x: 0, z: 0, px: 0, pz: 0, fish: null, m: 0, dir: 1, band: 0.4, hits: 0, miss: 0 };
let bobber = null, fhud = null;
function waterKind(x, z) {
  if (Math.hypot(x - LOCATIONS.lake.x, z - LOCATIONS.lake.z) < 70) return 'lake';
  if (Math.hypot(x - LOCATIONS.mire.x, z - LOCATIONS.mire.z) < 100) return 'mire';
  return 'stream';
}
function rollFish(kind) {
  const tbl = WATERS[kind], night = G.time > 20 || G.time < 5; let sum = 0;
  for (const [id, w] of tbl) sum += id === 'silverfin' && night ? w * 2.5 : w;
  let r = Math.random() * sum;
  for (const [id, w] of tbl) { r -= id === 'silverfin' && night ? w * 2.5 : w; if (r <= 0) return id; }
  return tbl[0][0];
}
function endFishing(msg) { F.state = null; if (bobber) bobber.visible = false; if (msg) notify(msg); }
export function fishKey() {
  const P = G.player;
  if (F.state === 'wait') { endFishing('You reel in. Nothing.'); return; }
  if (F.state === 'bite') { F.state = 'reel'; F.t = 9; F.m = 0; F.dir = 1; F.hits = 0; F.miss = 0; F.band = 0.2 + Math.random() * 0.5; sfx.pickup(); return; }
  if (F.state === 'reel') {
    const [w, need] = HARD[F.fish];
    if (F.m >= F.band && F.m <= F.band + w) {
      F.hits++; sfx.ui();
      if (F.hits >= need) { const id = F.fish; endFishing(); addItem(id); emit('fish', id); sfx.quest(); return; }
      F.band = 0.1 + Math.random() * (0.8 - w);
    } else { F.miss++; sfx.block(); if (F.miss >= 2) endFishing('The line goes slack. It is gone.'); }
    return;
  }
  if (G.instance || P.ride || P.swimming) return;
  if (!has('fishingRod')) { notify('You need a fishing rod. Ysolde and Halvard sell them.'); return; }
  if (enemiesNear(30)) { notify('Not with enemies near', 'warn'); return; }
  // water within a cast in front of you?
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  for (let r = 2.5; r <= 9; r += 0.75) {
    const x = P.pos.x + fx * r, z = P.pos.z + fz * r;
    if (ground(x, z) < -0.35) {
      F.state = 'wait'; F.x = x; F.z = z; F.px = P.pos.x; F.pz = P.pos.z; F.fish = rollFish(waterKind(x, z));
      F.t = (2.5 + Math.random() * 5) * (G.weather === 'rain' ? 0.6 : 1);
      if (!bobber) { bobber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd83a2a })); G.scene.add(bobber); }
      bobber.visible = true; bobber.position.set(x, 0.04, z); sfx.swing();
      return;
    }
  }
  notify('Face the water from its edge to cast.');
}
onKey('KeyG', fishKey, 'fish', 'Fish at the water\'s edge (needs a rod)');
on('hurt', () => { if (F.state) endFishing('You drop the line.'); });
on('tick', (dt) => {
  if (!F.state) return;
  const P = G.player;
  if (G.instance || P.dead || Math.hypot(P.pos.x - F.px, P.pos.z - F.pz) > 1.6) { endFishing(F.state === 'reel' ? 'You let the fish go.' : null); return; }
  F.t -= dt;
  const tt = performance.now() * 0.004;
  if (F.state === 'wait') { bobber.position.y = 0.04 + Math.sin(tt) * 0.015; if (F.t <= 0) { F.state = 'bite'; F.t = 1.1; sfx.ui(); } }
  else if (F.state === 'bite') { bobber.position.y = -0.05 + Math.sin(tt * 6) * 0.03; if (F.t <= 0) { F.state = 'wait'; F.t = 2 + Math.random() * 4; F.fish = rollFish(waterKind(F.x, F.z)); notify('Too slow. It spat the hook.'); } }
  else {
    const sp = HARD[F.fish][2];
    F.m += F.dir * sp * dt; if (F.m > 1) { F.m = 1; F.dir = -1; } if (F.m < 0) { F.m = 0; F.dir = 1; }
    bobber.position.y = -0.03 + Math.sin(tt * 3) * 0.04;
    if (F.t <= 0) endFishing('It ran the line out and broke free.');
  }
});
registerHud(() => {
  if (!fhud) {
    const root = document.getElementById('hud'); if (!root) return;
    fhud = document.createElement('div');
    fhud.style.cssText = 'position:absolute;left:50%;top:62%;transform:translateX(-50%);color:#e8dcb8;font-size:14px;text-shadow:0 1px 3px #000;text-align:center;pointer-events:none;display:none';
    fhud.innerHTML = '<div class="t"></div><div style="position:relative;width:260px;height:12px;margin:6px auto 0;background:rgba(0,0,0,.6);border:1px solid #5a4a30"><div style="position:absolute;top:0;height:100%;background:#4a8a4a"></div><div style="position:absolute;top:-3px;width:3px;height:18px;background:#f0e8c8"></div></div>';
    root.appendChild(fhud);
  }
  const show = !!F.state; if ((fhud.style.display !== 'none') !== show) fhud.style.display = show ? '' : 'none';
  if (!show) return;
  const bar = fhud.lastChild, txt = F.state === 'wait' ? 'Waiting for a bite…  (G to reel in)' : F.state === 'bite' ? 'A bite!  Press G' : `Reel: press G in the green  (${F.hits}/${HARD[F.fish][1]})`;
  if (fhud.firstChild.textContent !== txt) fhud.firstChild.textContent = txt;
  bar.style.visibility = F.state === 'reel' ? 'visible' : 'hidden';
  if (F.state === 'reel') { bar.firstChild.style.left = F.band * 100 + '%'; bar.firstChild.style.width = HARD[F.fish][0] * 100 + '%'; bar.lastChild.style.left = F.m * 100 + '%'; }
});
on('newGame', () => endFishing()); on('load', () => endFishing());

window.__life = Object.assign(window.__life || {}, { act: { F, fishKey, eat, sleep, sleepRough, sitFor, FOODS, COOKING, fireNode, cookNode, benchNode, waterKind } });
