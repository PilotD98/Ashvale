import { G } from './state.js';
import { setQuality, nextQuality } from './quality.js';
import { ITEMS, WEAPONS, ARMORS, ABILITIES, PERKS, SKILLS, STONES, QUESTS, LOCATIONS, BOUNTIES, WORLD_HALF, renownRank, xpForLevel } from './data.js';
import { questText, questTargets, shopStock, shopTitle, setShop, fastTravel, buy, sell, buyPerk, raiseAttr, save, load, hasSave, newGame, giveWeapon, giveArmor, buyPrice, sellPrice, entryBase } from './logic.js';
import { drinkPotion, armorRating, abilityCost, maxSp, shoutCooldown, refreshWeaponLook, skill, skillXpNeeded, perkState, armorType, temper, weaponBase, armorBase } from './player.js';
import * as THREE from 'three';
import { tabs as extTabs, actions as extActions, huds, invSections, pauseItems, buffs as extBuffs, markers as extMarkers, mapView } from './ext.js';
import { KEYS, glyph, keyList, groups, PAD } from './keys.js';
import { isPinned, togglePin, pinnedIds, pinnedTargets } from './track.js';
import { sfx, initAudio } from './audio.js';
import { wrapAngle } from './util.js';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let journalTab = 'quests', dialogueNode = null, selSkill = 'oneHanded', selPerk = null;

// ---------------------------------------------------------------- pointer lock / UI state
export function lockPointer() {
  const c = G.renderer.domElement;
  try {
    const p = c.requestPointerLock();
    if (p && p.catch) p.catch(() => $('click-to-play').classList.remove('hidden'));
  } catch { $('click-to-play').classList.remove('hidden'); }
}
export function openUI(name) {
  G.ui = name;
  if (document.pointerLockElement) document.exitPointerLock();
  for (const k in G.keys) G.keys[k] = false;
  G.mouse.left = G.mouse.right = false;
  $('click-to-play').classList.add('hidden');
}
export function closeUI() {
  G.ui = null; $('panel').classList.add('hidden'); $('panel').innerHTML = '';
  lockPointer();
}

// ---------------------------------------------------------------- notifications
export function notify(msg, kind = '') {
  const el = document.createElement('div'); el.className = 'notif ' + kind; el.textContent = msg;
  const box = $('notifs'); box.appendChild(el);
  while (box.children.length > 6) box.removeChild(box.firstChild);
  setTimeout(() => el.classList.add('fade'), 3500);
  setTimeout(() => el.remove(), 4200);
}
let bannerTimer = 0;
export function banner(title, sub = '') {
  const b = $('banner'); b.querySelector('.t').textContent = title; b.querySelector('.s').textContent = sub;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.remove('show'), 3600);
}
export function damageFlash(k) { const d = $('damage-flash'); d.style.opacity = Math.max(+d.style.opacity || 0, 0.25 + k * 0.5); }

// ---------------------------------------------------------------- floating combat text
// Damage numbers and short callouts ("Staggered", "Parried") that rise from where a blow landed.
const floats = [], FV = new THREE.Vector3();
export function floatText(e, text, cls = '') {
  const box = $('floats'); if (!box || floats.length > 40 || (G.noDmgNums && typeof text === 'number')) return;
  const el = document.createElement('div'); el.className = 'ft ' + cls; el.textContent = text; box.appendChild(el);
  const h = e.def ? e.def.height : 1.6;
  floats.push({ el, x: e.pos.x + (Math.random() - 0.5) * 0.6, y: e.pos.y + h * (typeof text === 'number' ? 0.9 : 1.15), z: e.pos.z + (Math.random() - 0.5) * 0.6, t: 0, life: typeof text === 'number' ? 0.9 : 1.3 });
}
export function updateFloats(dt) {
  const w = innerWidth, h = innerHeight;
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.t += dt;
    if (f.t >= f.life) { f.el.remove(); floats.splice(i, 1); continue; }
    FV.set(f.x, f.y + f.t * 1.4, f.z).project(G.camera);
    if (FV.z > 1 || FV.z < -1) { f.el.style.opacity = 0; continue; }
    f.el.style.transform = `translate(-50%,-50%) translate(${((FV.x + 1) / 2 * w).toFixed(1)}px,${((1 - FV.y) / 2 * h).toFixed(1)}px) scale(${(f.t < 0.12 ? 0.7 + f.t * 4 : 1.18 - Math.min(0.18, (f.t - 0.12) * 0.6)).toFixed(2)})`;
    f.el.style.opacity = Math.min(1, (f.life - f.t) * 3).toFixed(2);
  }
}

// ---------------------------------------------------------------- HUD
const last = {};
function setW(id, frac) { const v = Math.max(0, Math.min(1, frac)); if (last[id] !== v) { last[id] = v; $(id).style.width = (v * 100).toFixed(1) + '%'; } }
function setT(id, text) { if (last['t' + id] !== text) { last['t' + id] = text; $(id).innerHTML = text; } }
let compassT = 0;
let hudT = 0;
const chip = (icon, label, t, max, bad) => `<span class="buff ${bad ? 'bad' : ''}" title="${esc(label)}"><i>${icon}</i>${esc(label)}${t > 0 ? ` <b>${t >= 60 ? Math.ceil(t / 60) + 'm' : Math.ceil(t) + 's'}</b>` : ''}${t > 0 && max > 0 ? `<u style="width:${Math.min(100, t / max * 100).toFixed(0)}%"></u>` : ''}</span>`;
function slowHUD(P) {
  // hotbar
  let ab = '';
  P.hotbar.forEach((id, i) => {
    if (!id) { ab += `<div class="ab empty"><span class="k">${i + 1}</span></div>`; return; }
    const A = ABILITIES[id], c = abilityCost(id), cd = P.cds[id] || 0;
    const short = (c.mp && P.mp < c.mp) || (c.sp && P.sp < c.sp);
    ab += `<div class="ab ${A.school ? 'spell' : 'power'} ${short ? 'nomana' : ''}" title="${esc(A.name)}"><span class="k">${i + 1}</span><span class="i">${A.icon}</span>${c.mp ? `<span class="c">${c.mp}</span>` : c.sp ? `<span class="c st">${c.sp}</span>` : ''}${cd > 0 ? `<div class="cd" style="height:${(Math.min(1, cd / A.cd) * 100).toFixed(0)}%"></div>` : ''}</div>`;
  });
  const scd = P.shoutCd / shoutCooldown();
  ab += `<div class="ab shout ${G.flags.shout ? '' : 'locked'}"><span class="k">${glyph('shout')}</span><span class="i">${G.flags.shout ? '◎' : '🔒'}</span>${G.flags.shout && P.shoutCd > 0 ? `<div class="cd" style="height:${(scd * 100).toFixed(0)}%"></div>` : ''}</div>`;
  ab += `<div class="ab pot"><span class="k">${glyph('heal')}</span><span class="i" style="color:#e55">⚱</span><span class="c">${(G.inv.healthPotion || 0) + (G.inv.greaterHealth || 0)}</span></div>`;
  ab += `<div class="ab pot"><span class="k">${glyph('mana')}</span><span class="i" style="color:#59f">⚱</span><span class="c">${G.inv.magickaPotion || 0}</span></div>`;
  setT('abilities', ab);

  // status: sneak eye, then one chip per active effect with its time left
  let st = '';
  if (P.crouch) {
    const seen = G.enemies.some(e => !e.dead && e.state === 'chase' && e.pos.distanceTo(P.pos) < 45);
    st += `<div class="eye ${seen ? 'seen' : ''}">${seen ? '◉ DETECTED' : '◌ HIDDEN'}</div>`;
  }
  if (P.invisT > 0) st += chip('◐', 'Cloak', P.invisT, 8);
  if (P.wardT > 0) st += chip('⛨', `Ward ${Math.ceil(P.wardHp)}`, P.wardT, 10);
  if (P.stoneT > 0) st += chip('🛡', 'Iron Will', P.stoneT, 15);
  if (P.mightT > 0) st += chip('⚔', 'Might', P.mightT, 90);
  if (P.guardT > 0) st += chip('⛰', 'Stone', P.guardT, 90);
  if (P.burnT > 0) st += chip('🔥', 'Burning', P.burnT, 2.5, true);
  for (const f of extBuffs) { const list = f(); if (list) for (const b of list) st += chip(b.icon || '✦', b.label, b.t || 0, b.max || 0, b.bad); }
  setT('status', st);

  // quest tracker: the quests pinned in the journal, main questlines first
  let qt = '';
  const all = pinnedIds().sort(mainFirst), ids = G.trackerFold ? [] : all.slice(0, 5);
  for (const id of ids) qt += `<div class="qt ${QUESTS[id].main ? 'main' : ''}"><div class="qn">${esc(QUESTS[id].title)}</div><div class="qo">◇ ${esc(questText(id))}</div></div>`;
  if (all.length > ids.length) qt += `<div class="qt more"><div class="qo">${G.trackerFold ? `${all.length} quest${all.length > 1 ? 's' : ''} followed · ${glyph('tracker')} unfolds` : `and ${all.length - ids.length} more pinned`}</div></div>`;
  const bo = G.bounty, bd = bo && BOUNTIES.find(x => x.id === bo.id);
  if (bd) qt += `<div class="qt bounty"><div class="qn">Bounty: ${esc(bd.title)}</div><div class="qo">◇ ${bo.n >= bd.n ? 'Collect your pay at a bounty board.' : `${bo.n}/${bd.n} · ${esc(bd.where)}`}</div></div>`;
  setT('quest-tracker', qt);
  const inv = P.invisT > 0; if (last.inv !== inv) { last.inv = inv; $('hud').classList.toggle('invis', inv); }
}

export function updateHUD(dt) {
  const P = G.player;
  setW('hp-fill', P.hp / P.maxHp); setW('mp-fill', P.mp / P.maxMp); setW('sp-fill', P.sp / maxSp());
  setW('xp-fill', P.xp / xpForLevel(P.level));
  setT('level', `Lv ${P.level}${P.perkPts || P.attrPts ? ' <b>+</b>' : ''}`);
  const d = $('damage-flash'); if (+d.style.opacity > 0) d.style.opacity = Math.max(0, +d.style.opacity - dt * 1.5);
  const lowHp = P.hp / P.maxHp < 0.25; if (last.low !== lowHp) { last.low = lowHp; $('hud').classList.toggle('lowhp', lowHp); }

  // target / boss bar
  G.targetT -= dt;
  const t = G.target;
  if (t && G.targetT > 0 && !t.dead) {
    $('target').classList.add('show'); setT('target-name', `<span class="tl">Lv ${t.lvl || 1}</span> ${esc(t.name || t.def.name)}${t.def.boss ? ' ☠' : t.elite ? ' ★' : ''}`);
    setW('target-fill', t.hp / t.maxHp); setW('target-poise', t.type === 'dragon' ? 0 : t.stunT > 0 ? 0 : t.poise / t.maxPoise);
    const tc = (t.elite ? 'elite ' : '') + (t.stunT > 0 ? 'stag' : ''); if (last.tc !== tc) { last.tc = tc; $('target').className = 'show ' + tc; }
  } else $('target').classList.remove('show');

  // The rest is text that changes a few times a second at most: build it at 10 Hz, not every frame.
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; slowHUD(P); }
  for (const h of huds) h(dt);

  // clock
  const h = Math.floor(G.time), m = Math.floor((G.time % 1) * 60);
  setT('clock', `${h >= 6 && h < 19 ? '☀' : '☾'} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} &nbsp; <span class="gold">◉ ${G.gold}</span>`);

  compassT -= dt;
  if (compassT <= 0) { compassT = 0.05; drawCompass(); }
}

// The compass strip is redrawn 20 times a second, so its markers are pooled elements that are moved and
// relabelled in place rather than rebuilt as HTML.
const cmPool = [];
let cmN = 0;
function cmPlace(bearing, heading, text, cls) {
  const rel = wrapAngle(bearing - heading);
  if (Math.abs(rel) > Math.PI / 2) return;
  let c = cmPool[cmN];
  if (!c) { c = cmPool[cmN] = { el: document.createElement('div'), text: null, cls: null, left: null, on: false }; $('compass-strip').appendChild(c.el); }
  cmN++;
  if (c.text !== text) { c.text = text; c.el.textContent = text; }
  if (c.cls !== cls) { c.cls = cls; c.el.className = 'cm ' + cls; }
  const left = (50 + rel / (Math.PI / 2) * 50).toFixed(1);
  if (c.left !== left) { c.left = left; c.el.style.left = left + '%'; }
  if (!c.on) { c.on = true; c.el.style.display = ''; }
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const fmtDist = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 5) * 5 + ' m');
function drawCompass() {
  const P = G.player, heading = -P.yaw;
  cmN = 0;
  for (let i = 0; i < 8; i++) cmPlace(i * Math.PI / 4, heading, DIRS[i], DIRS[i].length === 1 ? 'card' : 'sub');
  if (!G.instance) {
    for (const k in LOCATIONS) {
      const L = LOCATIONS[k], dx = L.x - P.pos.x, dz = L.z - P.pos.z, dist = Math.hypot(dx, dz);
      if (dist < 8) continue;
      if (G.flags.discovered[k] ? dist < 300 : dist < 120) cmPlace(Math.atan2(dx, -dz), heading, L.icon, G.flags.discovered[k] ? 'loc' : 'loc undisc');
    }
    for (let i = 0; i < extMarkers.length; i++) {
      const m = extMarkers[i]; if (m.show && !m.show()) continue;
      const dx = m.x - P.pos.x, dz = m.z - P.pos.z, dist = Math.hypot(dx, dz);
      if (dist > 6 && dist < (m.range || 160)) cmPlace(Math.atan2(dx, -dz), heading, m.icon, 'loc mk-' + (m.kind || 'place'));
    }
    // tracked objectives, each with the distance still to walk
    for (const q of pinnedTargets()) {
      const dx = q.x - P.pos.x, dz = q.z - P.pos.z, dist = Math.hypot(dx, dz);
      if (dist < 4) continue;
      cmPlace(Math.atan2(dx, -dz), heading, '▼ ' + fmtDist(dist), 'quest');
    }
    for (const m of G.markers) { const dx = m.x - P.pos.x, dz = m.z - P.pos.z; if (Math.hypot(dx, dz) > 4) cmPlace(Math.atan2(dx, -dz), heading, m.icon, 'event'); }
  }
  for (const e of G.enemies) {
    if (e.dead || e.state !== 'chase') continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z;
    if (dx * dx + dz * dz < 3600) cmPlace(Math.atan2(dx, -dz), heading, e.elite || e.def.boss ? '◆' : '•', 'enemy');
  }
  for (let i = cmN; i < cmPool.length; i++) if (cmPool[i].on) { cmPool[i].on = false; cmPool[i].el.style.display = 'none'; }
}

export function setPrompt(text) { setT('prompt', text ? `<span class="key">${glyph('interact')}</span> ${esc(text)}` : ''); if (last.pr !== !!text) { last.pr = !!text; $('prompt').style.opacity = text ? 1 : 0; } }

// ---------------------------------------------------------------- panels
export function showPanel(html, cls = '') {
  const p = $('panel'); p.className = cls; p.innerHTML = html;
  p.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', (ev) => { ev.stopPropagation(); sfx.ui(); (handlers[b.dataset.act] || extActions[b.dataset.act])?.(b.dataset.arg, b); }));
}
const handlers = {
  tab: (t) => { journalTab = t; renderJournal(); },
  pin: (id) => { togglePin(id); renderJournal(); },
  close: () => closeUI(),
  use: (id) => { drinkPotion(id); renderJournal(); },
  eqw: (id) => { G.equip.weapon = id; refreshWeaponLook(); renderJournal(); },
  eqa: (id) => { G.equip.armor = id; renderJournal(); },
  perk: (id) => buyPerk(id),
  selskill: (id) => { selSkill = id; selPerk = null; renderJournal(); },
  selperk: (id) => { selPerk = id; renderJournal(); },
  assign: (arg) => { const [id, slot] = arg.split(':'); const hb = G.player.hotbar; const old = hb.indexOf(id); if (old >= 0) hb[old] = null; hb[+slot] = id; renderJournal(); },
  unassign: (slot) => { G.player.hotbar[+slot] = null; renderJournal(); },
  attr: (a) => raiseAttr(a),
  buy: (i) => buy(shopStock()[+i]),
  sell: (id) => sell(id),
  opt: (i) => chooseOption(+i),
  resume: () => closeUI(),
  save: () => { save(); renderPause(); },
  // loading from the pause menu throws away unsaved play, so it asks first (saves.js); the death screen does not
  load: () => { const go = () => { if (load()) { closeUI(); notify('Game loaded'); } }; if (G.ui === 'pause' && extActions.confirmLoad) extActions.confirmLoad(go); else go(); },
  newgame: () => { if (extActions.newGameGuard && !extActions.newGameGuard('death')) return; newGame(); closeUI(); banner('Ashvale', 'Speak with Elder Maren'); },
  controls: () => renderControls(G.ui),
  back: (to) => { if (to === 'title') renderTitle(); else renderPause(); },
  title: () => { const go = () => { save(true); G.running = false; renderTitle(); }; if (extActions.confirmQuit) extActions.confirmQuit(go); else go(); },
  start: () => { if (extActions.newGameGuard && !extActions.newGameGuard('title')) return; initAudio(); $('hud').classList.remove('hidden'); G.running = true; newGame(); closeUI(); banner('Ashvale', 'Speak with Elder Maren'); },
  continue: () => { initAudio(); $('hud').classList.remove('hidden'); G.running = true; if (load()) { closeUI(); notify('Welcome back'); } },
  victoryok: () => closeUI(),
  gfx: () => { setQuality(nextQuality()); },
};

export function refreshPanel() {
  if (G.ui === 'journal') renderJournal();
  if (G.ui === 'shop') renderShop();
}

export function openJournal(tab) {
  if (G.ui === 'journal' && journalTab === tab) { closeUI(); return; }
  journalTab = tab; openUI('journal'); renderJournal();
}

function renderJournal() {
  const tabs = [['skills', 'Skills'], ['magic', 'Magic'], ['inventory', 'Inventory'], ['quests', 'Quests'], ['map', 'Map'], ...extTabs.map(t => [t.id, t.label])].map(([id, n]) => [id, n, KEYS.some(k => k.id === id) ? glyph(id) : '']);   // the key shown is the one bound now
  const ext = extTabs.find(t => t.id === journalTab);
  let body = ext ? ext.html() : '';
  if (journalTab === 'inventory') body = invHTML();
  if (journalTab === 'quests') body = questsHTML();
  if (journalTab === 'skills') body = skillsHTML();
  if (journalTab === 'magic') body = magicHTML();
  if (journalTab === 'map') body = mapView.html ? mapView.html() : '<p class="dim">No map.</p>';
  showPanel(`<div class="journal"><div class="tabs">${tabs.map(([id, n, k]) => `<button data-act="tab" data-arg="${id}" class="${journalTab === id ? 'on' : ''}">${n} <small>${k}</small></button>`).join('')}
    <button class="x" data-act="close">✕</button></div><div class="jbody">${body}</div></div>`, 'wide');
  if (journalTab === 'map' && mapView.mount) mapView.mount();
  if (ext && ext.after) ext.after($('panel'));
}

function invHTML() {
  const P = G.player;
  let w = '', a = '', it = '';
  const plus = (n) => (n ? ` <b class="tmp">+${n}</b>` : '');
  for (const id of G.owned.weapons) w += `<div class="row ${G.equip.weapon === id ? 'eq' : ''}"><span>${WEAPONS[id].name}${plus(temper('w', id))}</span><span class="dim">${Math.round(weaponBase(id))} dmg${WEAPONS[id].note ? ' · ' + WEAPONS[id].note : ''}</span>${G.equip.weapon === id ? '<em>equipped</em>' : `<button data-act="eqw" data-arg="${id}">Equip</button>`}</div>`;
  for (const id of G.owned.armors) a += `<div class="row ${G.equip.armor === id ? 'eq' : ''}"><span>${ARMORS[id].name}${plus(temper('a', id))}</span><span class="dim">${Math.round(armorBase(id))} armor${ARMORS[id].type !== 'none' ? ' · ' + ARMORS[id].type : ''}</span>${G.equip.armor === id ? '<em>equipped</em>' : `<button data-act="eqa" data-arg="${id}">Equip</button>`}</div>`;
  const rune = (slot) => `<div class="row rune"><span>${slot === 'weapon' ? 'Weapon' : 'Armor'} rune</span><span class="dim small">${G.runes[slot] ? `<b>${ITEMS[G.runes[slot]].name}</b> · ${esc(ITEMS[G.runes[slot]].desc.replace(/^\w+ rune: /, ''))}` : 'empty'}</span></div>`;
  const order = { potion: 0, rune: 1, misc: 2, quest: 3 };
  const ids = Object.keys(G.inv).filter(k => G.inv[k] > 0 && ITEMS[k]).sort((x, y) => order[ITEMS[x].kind] - order[ITEMS[y].kind]);
  for (const id of ids) {
    const d = ITEMS[id];
    it += `<div class="row"><span>${d.name} <b>×${G.inv[id]}</b></span><span class="dim small">${d.desc}</span>${d.kind === 'potion' ? `<button data-act="use" data-arg="${id}">Use</button>` : d.kind === 'quest' ? '<em>quest</em>' : d.kind === 'rune' ? '<em>rune</em>' : ''}</div>`;
  }
  const rn = G.flags.renown || 0;
  return `<div class="cols"><div><h3>Weapons</h3>${w}<h3>Armor</h3>${a}<h3>Runes</h3>${rune('weapon')}${rune('armor')}
    <p class="dim small">Brenna tempers gear with iron ore. Old Hilde sets runes. Elites (★) and champions carry runes.</p>${invSections.map(f => f()).join('')}</div>
    <div><h3>Items <span class="gold">◉ ${G.gold} gold</span> <span class="dim small" style="margin-left:10px">Renown: ${renownRank(rn)}</span></h3>${it || '<p class="dim">Your pack is empty.</p>'}</div></div>`;
}

// main questlines sort above side work (the first one, 'main', on top)
const mainFirst = (a, b) => ((b === 'main') - (a === 'main')) || (!!QUESTS[b].main - !!QUESTS[a].main);
function questsHTML() {
  const ids = Object.keys(G.quests);
  const active = ids.filter(id => !G.quests[id].done).sort(mainFirst);
  const done = ids.filter(id => G.quests[id].done);
  let h = '<h3>Active <span class="dim small" style="letter-spacing:0;text-transform:none">Pin the quests you want on the tracker, the compass and the map.</span></h3>';
  if (!active.length) h += '<p class="dim">No active quests. Talk to the people of Ashvale and Brindleford, or take a contract from a bounty board.</p>';
  const bo = G.bounty, bd = bo && BOUNTIES.find(x => x.id === bo.id);
  if (bd) h += `<div class="quest"><div class="qn">Bounty: ${esc(bd.title)} <small>CONTRACT</small></div><div class="qs">◇ ${bo.n >= bd.n ? 'Collect your pay at a bounty board.' : `${bo.n}/${bd.n}. Look in ${esc(bd.where)}.`}</div></div>`;
  for (const id of active) {
    const q = G.quests[id], def = QUESTS[id];
    h += `<div class="quest ${def.main ? 'main' : ''} ${isPinned(id) ? 'pinned' : ''}"><div class="qn">${def.title}${def.main ? ' <small>MAIN</small>' : ''}<button class="mini pin ${isPinned(id) ? 'on' : ''}" data-act="pin" data-arg="${id}" title="Pinned quests show on the tracker, the compass and the map">${isPinned(id) ? '◈ Tracked' : '◇ Track'}</button></div>`;
    // a stage may carry skip(): true when the path the player chose went round it
    for (let s = 0; s < q.stage; s++) if (!(def.stages[s].skip && def.stages[s].skip())) h += `<div class="qs done">✓ ${esc(def.stages[s].text.replace(/ \(\{n\}\/\d+\)/, ''))}</div>`;
    h += `<div class="qs">◇ ${esc(questText(id))}</div></div>`;
  }
  if (done.length) { h += '<h3>Completed</h3>'; for (const id of done) { const o = QUESTS[id].outcome && QUESTS[id].outcome(); h += `<div class="quest done"><div class="qn">✓ ${QUESTS[id].title}</div>${o ? `<div class="qs">${esc(o)}</div>` : ''}</div>`; } }   // outcome(): how a branching quest ended
  return h;
}

function skillsHTML() {
  const P = G.player;
  const attr = P.attrPts > 0 ? `<div class="attr"><span>Level up! Raise an attribute (${P.attrPts}):</span>
    <button data-act="attr" data-arg="hp" class="hp">+10 Health</button><button data-act="attr" data-arg="mp" class="mp">+10 Magicka</button><button data-act="attr" data-arg="sp" class="sp">+10 Stamina</button></div>` : '';
  let list = '';
  for (const id in SKILLS) {
    const sk = P.skills[id], frac = sk.lvl >= 100 ? 1 : sk.xp / skillXpNeeded(sk.lvl);
    const avail = Object.keys(PERKS).some(k => PERKS[k].skill === id && perkState(k) === 'available');
    list += `<button class="skill ${selSkill === id ? 'on' : ''}" data-act="selskill" data-arg="${id}" style="--c:${SKILLS[id].color}">
      <span class="sn">${SKILLS[id].name}${avail ? ' <i>✦</i>' : ''}</span><span class="sl">${sk.lvl}</span><span class="sb"><span style="width:${frac * 100}%"></span></span></button>`;
  }
  // constellation
  const ids = Object.keys(PERKS).filter(k => PERKS[k].skill === selSkill);
  let lines = '', nodes = '';
  for (const k of ids) for (const q of PERKS[k].pre) {
    const a = PERKS[q], b = PERKS[k], lit = P.perks[q] && P.perks[k];
    lines += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${lit ? 'lit' : ''}"/>`;
  }
  for (const k of ids) {
    const p = PERKS[k], st = perkState(k);
    const shape = p.active ? `<rect x="${p.x - 3.2}" y="${p.y - 3.2}" width="6.4" height="6.4" transform="rotate(45 ${p.x} ${p.y})"/>` : `<circle cx="${p.x}" cy="${p.y}" r="3.3"/>`;
    nodes += `<g class="node ${st} ${selPerk === k ? 'sel' : ''}" data-act="selperk" data-arg="${k}">${shape}<text x="${p.x}" y="${p.y + 8}">${esc(p.name)}</text></g>`;
  }
  let detail = `<p class="dim">${SKILLS[selSkill].desc}</p><p class="dim small">Select a star to see the perk. ◆ diamonds are active abilities, ● circles are passive bonuses.</p>`;
  if (selPerk && PERKS[selPerk]) {
    const p = PERKS[selPerk], st = perkState(selPerk);
    const reason = { owned: '<em>Unlocked</em>', locked: `<span class="warn">Requires ${p.pre.map(q => PERKS[q].name).join(' or ')}</span>`,
      needskill: `<span class="warn">Requires ${SKILLS[p.skill].name} ${p.req}</span>`, nopoints: '<span class="warn">No perk points. Level up to earn more.</span>',
      available: `<button data-act="perk" data-arg="${selPerk}" class="unlock">Unlock perk</button>` }[st];
    detail = `<div class="pd"><b>${esc(p.name)}</b> <span class="tag ${p.active ? 'act' : ''}">${p.active ? 'ACTIVE' : 'PASSIVE'}</span>
      <span class="dim small">· ${SKILLS[p.skill].name} ${p.req}</span><p>${esc(p.desc)}${p.active ? ` <span class="dim">(${esc(ABILITIES[p.active].desc)})</span>` : ''}</p>${reason}</div>`;
  }
  const at = armorType();
  return `<div class="skhead"><div><b>Level ${P.level}</b> <span class="dim small">${Math.floor(P.xp)} / ${xpForLevel(P.level)} XP</span><div class="xpbar"><div style="width:${P.xp / xpForLevel(P.level) * 100}%"></div></div></div>
      <div class="stats3"><span>Health <b>${P.maxHp}</b></span><span>Magicka <b>${P.maxMp}</b></span><span>Stamina <b>${maxSp()}</b></span><span>Armor <b>${armorRating()}</b> <small class="dim">${at === 'none' ? '' : at}</small></span><span>Blessing <b>${G.flags.stone ? STONES[G.flags.stone].name.replace('The ', '') : '—'}</b></span><span>Renown <b>${renownRank(G.flags.renown || 0)}</b></span></div>
      <div class="pts">Perk points <b>${P.perkPts}</b></div></div>${attr}
    <div class="skwrap"><div class="sklist">${list}</div>
      <div class="tree"><div class="treettl" style="color:${SKILLS[selSkill].color}">${SKILLS[selSkill].name} <span>${P.skills[selSkill].lvl}</span></div>
        <svg viewBox="-8 2 116 104" class="constel">${lines}${nodes}</svg><div class="detail">${detail}</div></div></div>
    <p class="dim small hint">Skills rise as you use them. Every skill increase earns character XP, and each new level gives a perk point. Trainers in Ashvale teach skills for gold.</p>`;
}

function magicHTML() {
  const P = G.player;
  let slots = '';
  P.hotbar.forEach((id, i) => {
    slots += `<div class="slot">${id ? `<span class="i">${ABILITIES[id].icon}</span><span>${esc(ABILITIES[id].name)}</span><button class="mini" data-act="unassign" data-arg="${i}">✕</button>` : '<span class="dim">empty</span>'}<b class="k">${i + 1}</b></div>`;
  });
  let rows = '';
  const known = Object.keys(ABILITIES).filter(id => P.spells[id]);
  for (const id of known) {
    const A = ABILITIES[id], c = abilityCost(id);
    const kind = A.school ? SKILLS[A.school].name + ' spell' : SKILLS[A.skill].name + ' power';
    const cost = c.mp ? `${c.mp} magicka` : c.sp ? `${c.sp} stamina` : 'free';
    rows += `<div class="arow"><span class="i">${A.icon}</span><div class="an"><b>${A.name}</b> <span class="dim small">${kind} · ${cost}${A.cd ? ` · ${A.cd}s cooldown` : ''}</span><br><span class="small">${esc(A.desc)}</span></div>
      <div class="assign">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<button class="mini ${P.hotbar[i] === id ? 'on' : ''}" data-act="assign" data-arg="${id}:${i}">${i + 1}</button>`).join('')}</div></div>`;
  }
  const locked = Object.keys(ABILITIES).filter(id => !P.spells[id]).map(id => ABILITIES[id].name);
  return `<h3>Hotbar</h3><div class="slots">${slots}</div>
    <h3>Known spells & powers</h3><p class="dim small">Click a number to put an ability on that hotbar key.</p>${rows}
    <h3>Shout</h3><div class="arow"><span class="i">◎</span><div class="an"><b>Unrelenting Force${G.flags.shout2 ? ' II' : ''}</b> <span class="dim small">[Z] · ${shoutCooldown()}s cooldown</span><br><span class="small">${G.flags.shout ? 'Staggers enemies and forces flying dragons to land.' + (G.flags.shout2 ? ' Two Words: harder, farther, sooner.' : ' A second Word is carved somewhere in the valley.') : 'Learn it from a Word Wall.'}</span></div></div>
    ${locked.length ? `<p class="dim small">Still to discover: ${locked.join(', ')}. Unlock them in the Skills perk trees, or from Old Hilde.</p>` : ''}`;
}

// ---------------------------------------------------------------- dialogue
export function openDialogue(n) { openUI('dialogue'); renderDialogue(n); }
function renderDialogue(n) {
  dialogueNode = n;
  showPanel(`<div class="dialogue"><div class="speaker">${esc(n.speaker)}</div><div class="say">${esc(n.text)}</div>
    <div class="opts">${n.options.map((o, i) => `<button data-act="opt" data-arg="${i}"><span class="num">${i + 1}</span>${esc(o.label)}</button>`).join('')}</div></div>`, 'bottom');
}
export function chooseOption(i) {
  if (G.ui !== 'dialogue' || !dialogueNode || !dialogueNode.options[i]) return;
  const next = dialogueNode.options[i].fn();
  if (next === undefined) return;
  if (next === null) { if (G.ui === 'dialogue') closeUI(); return; }
  renderDialogue(next);
}

// ---------------------------------------------------------------- shop
export function openShop(id = 'ysolde') { setShop(id); openUI('shop'); renderShop(); }
function renderShop() {
  let b = '', s = '';
  shopStock().forEach((e, i) => {
    const d = e.kind === 'item' ? ITEMS[e.id] : e.kind === 'weapon' ? WEAPONS[e.id] : ARMORS[e.id];
    const owned = (e.kind === 'weapon' && G.owned.weapons.includes(e.id)) || (e.kind === 'armor' && G.owned.armors.includes(e.id));
    const stat = e.kind === 'weapon' ? `${d.dmg} dmg${d.note ? ' · ' + d.note : ''}` : e.kind === 'armor' ? `${d.armor} armor · ${d.type}` : d.desc;
    const pr = buyPrice(entryBase(e));
    b += `<div class="row"><span>${d.name}</span><span class="dim small">${stat}</span>${owned ? '<em>owned</em>' : `<button data-act="buy" data-arg="${i}" ${G.gold < pr ? 'disabled' : ''}>◉ ${pr}</button>`}</div>`;
  });
  for (const id in G.inv) {
    const d = ITEMS[id]; if (!d || !G.inv[id] || d.kind === 'quest') continue;
    s += `<div class="row"><span>${d.name} <b>×${G.inv[id]}</b></span><button data-act="sell" data-arg="${id}">Sell ◉ ${sellPrice(d.sell)}</button></div>`;
  }
  showPanel(`<div class="journal"><div class="tabs"><span class="ttl">${esc(shopTitle())}</span><span class="gold">◉ ${G.gold} gold</span><span class="dim small" style="margin-left:12px">Speech ${skill('speech')}</span><button class="x" data-act="close">✕</button></div>
    <div class="jbody"><div class="cols"><div><h3>Buy</h3>${b}</div><div><h3>Sell</h3>${s || '<p class="dim">Nothing to sell.</p>'}</div></div></div></div>`, 'wide');
}

// ---------------------------------------------------------------- menus
export function renderTitle() {
  G.ui = 'title';
  $('hud').classList.add('hidden');
  showPanel(`<div class="title"><div class="logo">ASHVALE</div><div class="subtitle">The Dragon of Frostspire</div>
    <div class="menu">${hasSave() ? '<button data-act="continue">Continue</button>' : ''}<button data-act="start">New Game</button>${extActions.slots ? '<button data-act="slots" data-arg="title">Load Game</button>' : ''}<button data-act="controls">Controls</button>${extActions.settings ? '<button data-act="settings">Settings</button>' : ''}<button data-act="gfx">Graphics: ${G.quality[0].toUpperCase() + G.quality.slice(1)}</button></div>
    <p class="dim small">A first-person fantasy RPG · Saves in your browser · v3.0 "The King Under the Root"</p></div>`, 'full');
}
export function renderPause() {
  openUI('pause');
  showPanel(`<div class="title small"><div class="logo">Paused</div><div class="menu two">
    <button data-act="resume">Resume</button><button data-act="save">Save Game</button>${hasSave() ? '<button data-act="load">Load Last Save</button>' : ''}${extActions.slots ? '<button data-act="slots" data-arg="pause">Save Slots</button>' : ''}
    ${pauseItems.map(f => f()).join('')}<button data-act="controls">Controls</button><button data-act="title">Save & Quit to Title</button></div></div>`, 'full dim');
}
// The Controls screen is generated from the key table (keys.js), so a key added or rebound there shows here.
function renderControls(from) {
  const back = from === 'title' ? 'title' : 'pause';
  const pad = G.usingPad;
  let h = '';
  for (const g of groups()) {
    h += `<div class="cgrp"><h3>${g}</h3>`;
    for (const k of KEYS) if (k.group === g) h += `<div class="crow"><b>${esc(keyList(k.id))}</b><span>${esc(k.label)}</span>${PAD[k.id] ? `<i class="${pad ? 'on' : ''}">${PAD[k.id]}</i>` : '<i></i>'}</div>`;
    h += '</div>';
  }
  showPanel(`<div class="title small wide"><div class="logo">Controls</div><div class="controls keyref">${h}</div>
    <p class="dim small">The right-hand column is the gamepad. Keys can be changed under Settings, Controls.</p>
    <div class="menu"><button data-act="back" data-arg="${back}">Back</button></div></div>`, 'full dim');
  G.ui = from;
}
export function showDeath() {
  if (G.instance) return;   // a death inside an instance is handled by the instance (you wake at its entrance)
  const screen = extActions.deathScreen = () => {
    openUI('death');
    showPanel(`<div class="title small death"><div class="logo">You Died</div><div class="menu">
      ${hasSave() ? '<button data-act="load">Load Last Save</button>' : ''}<button data-act="newgame">New Game</button></div></div>`, 'full dim');
  };
  setTimeout(screen, 1600);
}
export function showVictory() {
  openUI('victory');
  showPanel(`<div class="title small"><div class="logo">Dragonslayer</div><div class="subtitle">Vyrmathax is dead and Ashvale is safe.</div>
    <p>Your legend is written, but the valley is far bigger than Frostspire. Greywatch Keep, Mirefen, Stormcall Shrine and Frostmaw's Den are still out there, and the bounty boards never run dry.</p>
    <div class="menu"><button data-act="victoryok">Continue Exploring</button></div></div>`, 'full dim');
}

export function initUI() {
  $('click-to-play').addEventListener('click', () => { $('click-to-play').classList.add('hidden'); lockPointer(); });
}
