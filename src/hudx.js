// HUD extras and combat feel: boss bar, floating enemy health bars, hit marker, damage direction arcs,
// loot feed, autosave mark, parry timing feedback, heavy-attack glints, lock-on and aim assist, and the
// options that tune hit-stop and camera shake. Everything here hangs off events and the HUD hook; the
// combat rules themselves are untouched.
import * as THREE from 'three';
import { G } from './state.js';
import { ITEMS } from './data.js';
import { on, emit, registerHud } from './ext.js';
import { flash, burst } from './fx.js';
import { sfx } from './audio.js';
import { esc } from './ui.js';
import { wrapAngle } from './util.js';
import { O, onOpt, setOpt, toggleRow, optRow } from './opts.js';
import { addSettingsRow } from './settings.js';
import { bindAction, registerKey, glyph } from './keys.js';

const hud = document.getElementById('hud');
const mk = (id, html = '', parent = hud) => { const el = document.createElement('div'); el.id = id; el.innerHTML = html; parent.appendChild(el); return el; };
const V = new THREE.Vector3();

// ---------------------------------------------------------------- options -> globals the core reads
function apply() {
  G.shakeMul = O.reduceMotion ? 0 : O.shake;
  G.noHitStop = !O.hitStop;
  G.lootFeed = O.lootFeed; G.trackerFold = O.trackerFold;
  document.body.classList.toggle('cb', O.colourBlind);
  document.body.classList.toggle('rm', O.reduceMotion);
  document.documentElement.style.setProperty('--ui', O.uiScale);
}
apply(); onOpt(apply);
addSettingsRow(toggleRow('Interface', 'Enemy health bars', 'bars', 'A small bar with name and level over each foe that is fighting you.', 'Shown', 'Hidden'));
addSettingsRow(toggleRow('Interface', 'Loot feed', 'lootFeed', 'What you pick up is listed beside the crosshair instead of in the notices.', 'Shown', 'Hidden'));
addSettingsRow(optRow('Combat', 'Camera shake', 'shake', [[0, 'Off'], [0.5, 'Half'], [1, 'Full']]));
addSettingsRow(toggleRow('Combat', 'Hit-stop', 'hitStop', 'The world holds for a split second when a heavy blow or a killing blow lands.'));
addSettingsRow(toggleRow('Combat', 'Aim assist', 'assist', 'Your swing turns a little toward the nearest foe in reach.'));
addSettingsRow(toggleRow('Combat', 'Damage direction', 'dmgDir', 'A red arc shows where a blow came from.', 'Shown', 'Hidden'));
addSettingsRow(optRow('Display', 'Interface size', 'uiScale', [[0.85, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Huge']]));
addSettingsRow(toggleRow('Display', 'Colour-blind markers', 'colourBlind', 'Foes are orange diamonds, friends blue, and jewelry rarity is written as well as coloured.'));
addSettingsRow(toggleRow('Display', 'Reduced motion', 'reduceMotion', 'No camera shake, no pulsing or sliding in the interface.'));

// fold the quest tracker down to one line (ui.js reads G.trackerFold); kept with the other options
registerKey({ id: 'tracker', group: 'World', label: 'Fold or unfold the quest tracker', def: ['KeyN'] });
bindAction('tracker', () => setOpt('trackerFold', !O.trackerFold));
addSettingsRow(toggleRow('Interface', 'Quest tracker', 'trackerFold', 'Folded, it shows one line with the number of quests you follow.', 'Folded', 'Open'));

// ---------------------------------------------------------------- boss bar
const bossEl = mk('bossbar', '<div class="bn"></div><div class="bb"><div class="bf"></div><i style="left:33.3%"></i><i style="left:66.6%"></i></div><div class="bp"><div class="bpf"></div></div><div class="pips"></div>');
const bossName = bossEl.querySelector('.bn'), bossFill = bossEl.querySelector('.bf'), bossPoise = bossEl.querySelector('.bpf'), bossPips = bossEl.querySelector('.pips');
let boss = null, bossT = 0, bossShown = false, bossW = -1, bossPw = -1, bossPh = -1, bossNm = '';
function findBoss() {
  const P = G.player, run = G.instance;
  if (run && run.boss && !run.boss.dead) return run.boss;
  let best = null, bd = 70 * 70;
  for (const e of G.enemies) {
    if (e.dead || !e.def.boss || e.state !== 'chase') continue;
    const d = (e.pos.x - P.pos.x) ** 2 + (e.pos.z - P.pos.z) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
// which third of its health a boss is in: 1, 2 or 3 (the delve bosses change their fight at these marks)
export const bossPhase = (e) => (e.hp / e.maxHp > 0.66 ? 1 : e.hp / e.maxHp > 0.33 ? 2 : 3);
function updateBoss(dt) {
  bossT -= dt;
  if (bossT <= 0 || (boss && boss.dead)) { bossT = 0.3; boss = findBoss(); }
  const show = !!boss && !G.photo;
  if (show !== bossShown) { bossShown = show; bossEl.classList.toggle('show', show); hud.classList.toggle('bossfight', show); bossW = bossPw = bossPh = -1; bossNm = ''; }
  const tg = document.getElementById('target'), hide = show && G.target === boss;
  if (tg.dataset.h !== (hide ? '1' : '')) { tg.dataset.h = hide ? '1' : ''; tg.style.visibility = hide ? 'hidden' : ''; }
  if (!show) return;
  const nm = boss.name + '|' + boss.lvl;
  if (nm !== bossNm) { bossNm = nm; bossName.innerHTML = `<span class="tl">Lv ${boss.lvl || 1}</span> ${esc(boss.name || boss.def.name)}`; }
  const w = Math.max(0, Math.round(boss.hp / boss.maxHp * 1000) / 10);
  if (w !== bossW) { bossW = w; bossFill.style.width = w + '%'; }
  const pw = boss.type === 'dragon' ? 0 : boss.stunT > 0 ? 0 : Math.round(boss.poise / boss.maxPoise * 100);
  if (pw !== bossPw) { bossPw = pw; bossPoise.style.width = pw + '%'; bossEl.classList.toggle('stag', boss.stunT > 0); }
  const ph = bossPhase(boss);
  if (ph !== bossPh) { bossPh = ph; bossPips.innerHTML = [1, 2, 3].map(i => `<i class="${i >= ph ? 'on' : ''}"></i>`).join(''); }
}
export const currentBoss = () => boss;

// ---------------------------------------------------------------- floating enemy bars
const barsEl = mk('ebars');
const NB = 8, pool = [];
for (let i = 0; i < NB; i++) {
  const el = document.createElement('div'); el.className = 'eb'; el.innerHTML = '<div class="en"></div><div class="ebar"><div></div></div>'; barsEl.appendChild(el);
  pool.push({ el, name: el.firstChild, fill: el.lastChild.firstChild, e: null, w: -1, cls: '', nm: '', on: false });
}
let pickT = 0;
const shownOn = [];
function pickBars() {
  const P = G.player; shownOn.length = 0;
  if (!O.bars || G.photo) return;
  for (const e of G.enemies) {
    if (e.dead || e === boss || e.type === 'dragon') continue;
    if (e.state !== 'chase' && e.hp >= e.maxHp && e !== lock) continue;
    const d = (e.pos.x - P.pos.x) ** 2 + (e.pos.z - P.pos.z) ** 2;
    if (d > 30 * 30) continue;
    e._bd = d; shownOn.push(e);
  }
  shownOn.sort((a, b) => a._bd - b._bd); if (shownOn.length > NB) shownOn.length = NB;
}
function updateBars(dt) {
  pickT -= dt;
  if (pickT <= 0) { pickT = 0.2; pickBars(); }
  const w = innerWidth, h = innerHeight;
  for (let i = 0; i < NB; i++) {
    const b = pool[i], e = shownOn[i];
    let vis = false;
    if (e && !e.dead) {
      V.set(e.pos.x, e.pos.y + e.def.height * (e.mesh.scale.y || 1) + 0.35, e.pos.z).project(G.camera);
      vis = V.z < 1 && V.z > -1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05;
      if (vis) {
        if (b.e !== e) { b.e = e; b.w = -1; b.nm = ''; }
        const nm = e.name + e.lvl;
        if (nm !== b.nm) { b.nm = nm; b.name.innerHTML = `<span>${e.lvl || 1}</span> ${esc(e.name)}`; }
        const fw = Math.max(0, Math.round(e.hp / e.maxHp * 50) * 2);
        if (fw !== b.w) { b.w = fw; b.fill.style.width = fw + '%'; }
        const cls = 'eb' + (e.elite ? ' elite' : '') + (e.def.boss ? ' boss' : '') + (e.stunT > 0 ? ' stag' : '') + (e.heavy && e.atk > 0 ? ' heavy' : '') + (e === lock ? ' lock' : '') + (e === G.target && G.targetT > 0 ? ' tgt' : '');
        if (cls !== b.cls) { b.cls = cls; b.el.className = cls; }
        const s = Math.max(0.7, Math.min(1, 9 / Math.sqrt(e._bd + 1)));
        b.el.style.transform = `translate(-50%,-100%) translate(${((V.x + 1) / 2 * w).toFixed(1)}px,${((1 - V.y) / 2 * h).toFixed(1)}px) scale(${s.toFixed(2)})`;
      }
    }
    if (vis !== b.on) { b.on = vis; b.el.style.display = vis ? 'block' : 'none'; }
  }
}

// ---------------------------------------------------------------- hit marker, crit flash, kill mark
const hitEl = mk('hitmark', '<i></i><i></i><i></i><i></i>');
let lastMelee = -9, clockT = 0;
function hitMark(cls) { hitEl.className = ''; void hitEl.offsetWidth; hitEl.className = 'show ' + cls; }
on('hit', (e, dmg, o) => {
  if (!(dmg > 0)) return;
  if (o && o.melee) lastMelee = clockT;
  hitMark(o && o.crit ? 'crit' : '');
  if (o && o.crit) { G.hitStop = Math.max(G.hitStop || 0, 0.1); G.player.shake = Math.max(G.player.shake || 0, 0.7); }
});
on('kill', (e) => {
  hitMark('kill');
  // a killing blow in melee lands with a longer hold; a boss's death longer still
  if (clockT - lastMelee < 0.12) { G.hitStop = Math.max(G.hitStop || 0, e.def.boss ? 0.3 : e.elite ? 0.2 : 0.14); G.player.shake = Math.max(G.player.shake || 0, 0.8); }
  if (lock === e) lock = null;
});

// ---------------------------------------------------------------- damage direction
const dirEl = mk('dmgdir');
const arcs = [];
for (let i = 0; i < 4; i++) { const el = document.createElement('i'); dirEl.appendChild(el); arcs.push({ el, t: 0, x: 0, z: 0, k: 0 }); }
on('hurt', (amount, kind, src) => {
  parryFeedback(amount, kind, src);
  if (!O.dmgDir || !src || !src.pos) return;
  let a = arcs[0]; for (const o of arcs) if (o.t < a.t) a = o;
  a.t = 1.3; a.x = src.pos.x; a.z = src.pos.z; a.k = Math.min(1, 0.45 + amount / 40);
});
function updateArcs(dt) {
  const P = G.player;
  for (const a of arcs) {
    if (a.t <= 0) { if (a.on) { a.on = false; a.el.style.opacity = 0; } continue; }
    a.t -= dt; a.on = true;
    const rel = wrapAngle(Math.atan2(a.x - P.pos.x, -(a.z - P.pos.z)) + P.yaw);
    a.el.style.transform = `rotate(${rel.toFixed(3)}rad)`;
    a.el.style.opacity = (Math.min(1, a.t * 1.6) * a.k).toFixed(2);
  }
}

// ---------------------------------------------------------------- block / parry timing
const fbEl = mk('parryfb');
let fbT = 0;
function feedback(text, cls) { fbEl.textContent = text; fbEl.className = 'show ' + cls; fbT = 1.5; }
on('parry', () => { feedback('Parried', 'good'); hitEl.className = ''; void hitEl.offsetWidth; hitEl.className = 'show parry'; });
// a blow that got through a raised guard: say how far off a parry it was (the guard must go up in the last 0.3 s)
function parryFeedback(amount, kind, src) {
  const P = G.player;
  if (!P.blocking || !src || !src.pos || kind === 'fall' || kind === 'frost' || kind === 'fire') return;
  const early = P.blockT - 0.3;
  if (early > 0 && early < 1.2) feedback(`Blocked · guard up ${early.toFixed(1)}s too soon to parry`, 'late');
}
let ringOn = false;
function updateParry(dt) {
  const P = G.player, win = P.blocking && P.blockT < 0.3;
  if (win !== ringOn) { ringOn = win; hud.classList.toggle('parrywin', win); }
  if (fbT > 0) { fbT -= dt; if (fbT <= 0) fbEl.className = ''; }
}

// ---------------------------------------------------------------- heavy attack telegraph
// The red ring and the growl come from the core. Added here: a glint on the weapon as the wind-up starts, and
// a second, bright one with a tick exactly when a raised guard would start to count as a parry.
function updateTelegraphs() {
  const P = G.player, es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (e.dead || !(e.heavy && e.atk > 0)) { if (e._hv) e._hv = 0; continue; }
    if ((e.pos.x - P.pos.x) ** 2 + (e.pos.z - P.pos.z) ** 2 > 900) continue;
    if (!e._hv) { e._hv = 1; glint(e, 2.2, 0xffd8a0); emit('heavyWindup', e); }
    else if (e._hv === 1 && e.atk < 0.5 + 0.3 / 1.15) { e._hv = 2; glint(e, 4.5, 0xffffff); sfx.ui(); }
  }
}
function glint(e, size, color) {
  V.set(e.pos.x + Math.sin(e.yaw) * 0.6, e.pos.y + e.def.height * 0.95, e.pos.z + Math.cos(e.yaw) * 0.6);
  flash(V, color, size, 0.22); burst(V, color, 5, 2.5, 0.25, 0.05, 0);
}

// ---------------------------------------------------------------- lock-on and aim assist
let lock = null;
export const lockTarget = () => lock;
function pickTarget(maxD, cone) {
  const P = G.player, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  let best = null, bs = 1e9;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > maxD + e.def.radius || d < 0.01) continue;
    const dot = (dx * fx + dz * fz) / d;
    if (dot < cone) continue;
    const s = d * (1.6 - dot) * (e.state === 'chase' ? 1 : 1.6);
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}
bindAction('lockon', () => {
  if (lock) { lock = null; return; }
  lock = pickTarget(26, 0.5);
  if (lock) { G.target = lock; G.targetT = 6; sfx.ui(); }
});
function turnTo(e, rate, dt, pitchToo) {
  const P = G.player, dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.3) return;
  const want = Math.atan2(-dx, -dz), diff = wrapAngle(want - P.yaw);
  P.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff));
  if (pitchToo) { const wp = Math.atan2((e.pos.y + e.def.height * 0.6) - (P.pos.y + 1.6), d); P.pitch += Math.max(-rate * dt, Math.min(rate * dt, wp - P.pitch)) * 0.8; }
}
function updateAim(dt) {
  const P = G.player;
  if (P.dead) { lock = null; return; }
  if (lock) {
    if (lock.dead || Math.hypot(lock.pos.x - P.pos.x, lock.pos.z - P.pos.z) > 34 || !G.enemies.includes(lock)) lock = null;
    else { turnTo(lock, 7, dt, true); G.target = lock; G.targetT = Math.max(G.targetT, 1); return; }
  }
  // aim assist: only while a swing is winding up, only toward a foe already nearly in front and in reach
  if (O.assist && P.pendingHit > 0) { const e = pickTarget(3.6, 0.55); if (e) turnTo(e, 3.2, dt, false); }
}

// ---------------------------------------------------------------- loot feed
const feedEl = mk('lootfeed');
const feed = [];
function addFeed(key, icon, label, n, cls) {
  if (!O.lootFeed) return;
  let f = feed.find(x => x.key === key && x.t > 0.6);
  if (f) { f.n += n; f.t = 4; }
  else {
    const el = document.createElement('div'); el.className = 'lf ' + cls; feedEl.appendChild(el);
    f = { key, el, n, t: 4, icon, label }; feed.push(f);
    while (feed.length > 6) { const o = feed.shift(); o.el.remove(); }
  }
  f.el.innerHTML = `<i>${icon}</i>${esc(f.label)}${f.n > 1 || key === 'gold' ? ` <b>${key === 'gold' ? '+' + f.n : '×' + f.n}</b>` : ''}`;
  f.el.classList.remove('out');
}
const KIND_ICON = { potion: '⚱', rune: 'ᚱ', quest: '◇', misc: '▪' };
on('item', (id, n, silent) => { const d = ITEMS[id]; if (d && n > 0 && !silent) addFeed(id, KIND_ICON[d.kind] || '▪', d.name, n, d.kind || ''); });
on('gold', (n, silent) => { if (n > 0 && !silent) addFeed('gold', '◉', 'Gold', n, 'gold'); });
function updateFeed(dt) {
  for (let i = feed.length - 1; i >= 0; i--) {
    const f = feed[i]; f.t -= dt;
    if (f.t <= 0) { f.el.remove(); feed.splice(i, 1); }
    else if (f.t < 0.6 && !f.out) { f.out = true; f.el.classList.add('out'); }
    else if (f.t >= 0.6 && f.out) f.out = false;
  }
}

// ---------------------------------------------------------------- autosave mark
const saveEl = mk('saveind', '<i>◌</i> <span>Saved</span>');
let saveT = 0;
on('saved', (silent) => { saveEl.querySelector('span').textContent = silent ? 'Autosaved' : 'Saved'; saveEl.className = 'show'; saveT = 2; });
on('saveFailed', () => { saveEl.querySelector('span').textContent = 'Not saved'; saveEl.className = 'show bad'; saveT = 4; });

// ---------------------------------------------------------------- low health: a cue for the eyes here, events for the ears
let low = false, beatT = 0;
function updateLow(dt) {
  const P = G.player, is = !P.dead && P.hp / P.maxHp < 0.25;
  if (is !== low) { low = is; emit('lowHealth', is); beatT = 0; }
  if (low) { beatT -= dt; if (beatT <= 0) { beatT = 0.55 + 0.7 * (P.hp / P.maxHp) / 0.25; emit('heartbeat'); } }
}

// ---------------------------------------------------------------- one HUD hook drives all of it
registerHud((dt) => {
  clockT += dt;
  updateBoss(dt); updateBars(dt); updateArcs(dt); updateParry(dt); updateTelegraphs(); updateAim(dt); updateFeed(dt); updateLow(dt);
  if (saveT > 0) { saveT -= dt; if (saveT <= 0) saveEl.className = ''; }
});
on('newGame', () => { lock = null; boss = null; }); on('load', () => { lock = null; boss = null; });
on('instanceLeave', () => { lock = null; boss = null; bossT = 0; });
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).hudx = { currentBoss, lockTarget, bossPhase, glyph, shown: () => shownOn.slice(), feed: () => feed.map(f => ({ key: f.key, n: f.n })) };
