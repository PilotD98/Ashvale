import * as THREE from 'three';
import { G } from './state.js';
import { ITEMS, QUESTS, LOCATIONS, WEAPONS, ARMORS, STONES, PERKS, SKILLS, ABILITIES, ENEMIES, BOUNTIES, RUNES, MAX_TEMPER, temperCost, renownRank, xpForLevel } from './data.js';
import { sfx } from './audio.js';
import { notify, banner, openDialogue, openShop, showVictory, refreshPanel } from './ui.js';
import { newPlayer, refreshWeaponLook, maxSp, hasPerk, skill, useSkill, unlockPerk, learnAbility, temper, weaponBase, armorBase } from './player.js';
import { spawnAllEnemies, maybeSpawnDragon, spawnEnemy } from './entities.js';
import { resetEvents } from './events.js';
import { emit, stat, sideWorkers, dialogueMods } from './ext.js';
import { ground } from './world.js';
import { burst } from './fx.js';

let SAVE_KEY = 'ashvale_save_v1';   // the active save slot's storage key (saves.js switches it; slot 1 is this original key)
export const saveKey = () => SAVE_KEY;
export function setSaveKey(k) { SAVE_KEY = k; }

// ---------------------------------------------------------------- items & progression
export function addItem(id, n = 1, silent = false) {
  G.inv[id] = (G.inv[id] || 0) + n;
  if (!silent) { if (!G.lootFeed) notify(`+ ${ITEMS[id].name}${n > 1 ? ' ×' + n : ''}`); sfx.pickup(); }   // with the loot feed on (hudx.js) the pickup is listed there
  checkQuestItems();
  emit('item', id, n, silent);
}
export function removeItem(id, n = 1) { G.inv[id] = Math.max(0, (G.inv[id] || 0) - n); if (!G.inv[id]) delete G.inv[id]; }
export function addGold(n, silent = false) { if (n > 0) n = Math.round(n * stat('goldMul')); G.gold += n; if (!silent && n) { if (!G.lootFeed || n < 0) notify(`+ ${n} gold`, 'gold'); sfx.gold(); } emit('gold', n, silent); }

export function addXP(n) {
  const P = G.player; n = Math.round(n * stat('xpMul')); P.xp += n; emit('xp', n);
  while (P.xp >= xpForLevel(P.level)) {
    P.xp -= xpForLevel(P.level); P.level++; P.perkPts++; P.attrPts++; P.trained = 0;
    P.hp = P.maxHp; P.mp = P.maxMp; P.sp = maxSp();
    sfx.level(); banner(`Level ${P.level}`, 'Open Skills [K] to choose a perk and raise an attribute');
    burst(P.pos.clone().setY(P.pos.y + 1), 0xffd36a, 40, 5, 1.2, 0.12, -2);
    emit('levelUp', P.level);
  }
}

export function giveWeapon(id) { if (!G.owned.weapons.includes(id)) G.owned.weapons.push(id); G.equip.weapon = id; refreshWeaponLook(); notify(`Equipped ${WEAPONS[id].name}`, 'gold'); }
export function giveArmor(id) { if (!G.owned.armors.includes(id)) G.owned.armors.push(id); G.equip.armor = id; notify(`Equipped ${ARMORS[id].name}`, 'gold'); }

export function learnSpell(id, name) { learnAbility(id); banner('Spell Learned', name); sfx.quest(); }

// Quest gold, boosted by the Persuasion perk.
export const reward = (n) => Math.round(n * (hasPerk('persuasion') ? 1.25 : 1));
// Bounty pay grows a little with every rank of renown.
const bountyPay = (n) => reward(Math.round(n * (1 + Math.min(G.flags.renown || 0, 14) * 0.03)));
// Merchant prices, driven by Speech skill and perks.
export function buyPrice(base) {
  let m = 1.25 - skill('speech') / 300;
  if (hasPerk('haggling')) m *= 0.9; if (hasPerk('masterTrader')) m *= 0.85;
  return Math.max(1, Math.round(base * m));
}
export function sellPrice(base) {
  let m = 0.8 + skill('speech') / 300;
  if (hasPerk('haggling')) m *= 1.1; if (hasPerk('merchant')) m *= 1.2;
  return Math.max(1, Math.round(base * m));
}

// Skill trainers: pay gold for a skill point, up to 5 sessions per character level.
const trainCost = (id) => Math.round(skill(id) * 9 + 20);
function trainNode(n, ids, back) {
  const P = G.player, left = 5 - (P.trained || 0);
  return { speaker: n.name, text: left > 0 ? `I can teach you, for a price. (${left} training session${left === 1 ? '' : 's'} left this level)` : 'You\'ve learned all you can for now. Come back when you\'ve grown more experienced.',
    options: [...(left > 0 ? ids.map(id => ({ label: `Train ${SKILLS[id].name} ${skill(id)} → ${skill(id) + 1}  (${trainCost(id)} gold)`, fn: () => {
      if (skill(id) >= 90) return { speaker: n.name, text: 'There\'s nothing more I can teach you about that.', options: [{ label: 'Back', fn: () => trainNode(n, ids, back) }] };
      if (G.gold < trainCost(id)) return { speaker: n.name, text: 'Come back when you have the coin.', options: [{ label: 'Back', fn: () => trainNode(n, ids, back) }] };
      G.gold -= trainCost(id); P.trained = (P.trained || 0) + 1;
      const s = P.skills[id]; useSkill(id, 14 + s.lvl * 1.6 - s.xp + 0.01);
      return trainNode(n, ids, back);
    } })) : []), { label: 'Back', fn: back }] };
}

// ---------------------------------------------------------------- quests
export const qs = (id) => G.quests[id];
export function startQuest(id) {
  if (G.quests[id]) return;
  G.quests[id] = { stage: 0, done: false, n: 0 };
  sfx.quest(); banner('Quest Started', QUESTS[id].title);
  emit('questStart', id);
  // if the target was already dealt with before anyone asked, the quest picks up from there
  const k = QUESTS[id].stages[0].kill;
  if (k && k.unique && G.flags.killed[k.unique]) setStage(id, 1);
  checkQuestItems();
}
export function setStage(id, stage) {
  const q = G.quests[id]; if (!q || q.done || q.stage >= stage) return;
  q.stage = stage;
  notify(`Quest updated: ${QUESTS[id].title}`, 'quest');
  emit('questStage', id, stage);
  sfx.quest();
  if (id === 'main') {
    if (stage === 4 && G.flags.shout) setStage('main', 5);
    if (stage === 5) maybeSpawnDragon();
  }
  autosave();
}
export function completeQuest(id) {
  const q = G.quests[id]; if (!q) return;
  q.done = true; banner('Quest Completed', QUESTS[id].title); sfx.quest();
  addXP(id === 'main' ? 500 : OLD_QUESTS.includes(id) ? 120 : (QUESTS[id].xp ?? 220));
  emit('questDone', id);
  autosave();
}
const OLD_QUESTS = ['wolves', 'heirloom', 'herbs', 'tower'];
export function questText(id) {
  const q = G.quests[id], st = QUESTS[id].stages[q.stage];
  const n = id === 'herbs' ? Math.min(5, G.inv.frostbloom || 0) : st.have ? Math.min(st.have.n, G.inv[st.have.item] || 0) : q.n;
  return st.text.replace('{n}', n);
}
function targetPos(t) {
  if (!t) return null;
  const [kind, key] = t.split(':');
  if (kind === 'loc') { const L = LOCATIONS[key]; return L ? { x: L.x, z: L.z } : null; }
  if (kind === 'pos') { const [x, z] = key.split(',').map(Number); return { x, z }; }   // a bare point: 'pos:x,z'
  const n = G.npcs.find(n => n.id === key); return n ? { x: n.pos.x, z: n.pos.z } : null;
}
export function questTargets() {
  const out = [];
  for (const id in G.quests) {
    const q = G.quests[id]; if (q.done) continue;
    const p = targetPos(QUESTS[id].stages[q.stage].target);
    if (p) out.push({ ...p, id, title: QUESTS[id].title });
  }
  return out;
}

export function checkQuestItems() {
  const q = G.quests;
  if (q.herbs && !q.herbs.done && q.herbs.stage === 0 && (G.inv.frostbloom || 0) >= 5) setStage('herbs', 1);
  if (q.heirloom && !q.heirloom.done && q.heirloom.stage === 0 && G.inv.amulet) setStage('heirloom', 1);
  if (q.main && !q.main.done && q.main.stage < 3 && q.main.stage >= 1 && G.inv.dragonstone) setStage('main', 3);
  // data-driven quests: a stage with `have` advances when you carry enough of the item
  for (const id in q) {
    const st = !q[id].done && QUESTS[id] && QUESTS[id].stages[q[id].stage];
    if (st && st.have && (G.inv[st.have.item] || 0) >= st.have.n) setStage(id, q[id].stage + 1);
  }
}

export function onKill(e) {
  emit('kill', e);
  addXP(e.def.xp);
  if (e.def.unique) G.flags.killed[e.def.unique] = true;
  const q = G.quests;
  if (e.type === 'wolf' && q.wolves && q.wolves.stage === 0) { q.wolves.n++; notify(`Wolves hunted: ${Math.min(q.wolves.n, 5)}/5`, 'quest'); if (q.wolves.n >= 5) setStage('wolves', 1); }
  if (e.tag === 'tower') {
    if (q.tower && q.tower.stage === 0) {
      q.tower.n = Math.min(3, q.tower.n + 1); notify(`Watchtower bandits: ${q.tower.n}/3`, 'quest');
      if (!G.enemies.some(o => o.tag === 'tower' && !o.dead)) { q.tower.n = 3; setStage('tower', 1); }
    }
  }
  if (e.type === 'dragon') setStage('main', 6);
  // data-driven quests: a stage with `kill` counts matching kills
  for (const id in q) {
    const st = !q[id].done && QUESTS[id] && QUESTS[id].stages[q[id].stage], k = st && st.kill;
    if (!k) continue;
    if ((k.type && e.type !== k.type) || (k.tag && e.tag !== k.tag) || (k.unique && e.def.unique !== k.unique)) continue;
    q[id].n++;
    // a camp counts as cleared when its last defender falls, however many there turned out to be
    const cleared = k.tag && !G.enemies.some(o => o.tag === k.tag && !o.dead);
    if (cleared) q[id].n = k.n;
    if (k.n > 1) notify(`${QUESTS[id].title}: ${Math.min(q[id].n, k.n)}/${k.n}`, 'quest');
    if (q[id].n >= k.n) { setStage(id, q[id].stage + 1); q[id].n = 0; }
  }
  // bounties
  const b = G.bounty, bd = b && BOUNTIES.find(x => x.id === b.id);
  if (bd && b.n < bd.n && (bd.elite ? e.elite : e.type === bd.type)) {
    b.n++; notify(`Bounty: ${b.n}/${bd.n}`, 'quest');
    if (b.n >= bd.n) { banner('Bounty Fulfilled', 'Collect your pay at a bounty board'); sfx.quest(); }
  }
}

// ---------------------------------------------------------------- interaction
export function findInteractable() {
  const P = G.player, cam = G.camera;
  const f = new THREE.Vector3(); cam.getWorldDirection(f);
  let best = null, bestScore = 1e9;
  const consider = (pos, range, obj) => {
    const dx = pos.x - P.pos.x, dz = pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > range || Math.abs(pos.y - P.pos.y) > 4) return;
    const facing = d < 1.2 ? 1 : (dx * f.x + dz * f.z) / (d * Math.hypot(f.x, f.z) || 1);
    if (facing < 0.55) return;
    const score = d * (2 - facing);
    if (score < bestScore) { bestScore = score; best = obj; }
  };
  for (const n of G.npcs) consider(n.pos, 4, { label: `Talk to ${n.name}`, act: () => talkTo(n) });
  for (const e of G.enemies) if (e.dead && !e.looted) consider(e.pos, e.type === 'dragon' ? 9 : 3.2, { label: `Search ${e.name}`, act: () => lootCorpse(e) });
  for (const it of G.interactables) {
    if (it.kind === 'chest' && !G.flags.chests[it.id]) consider(it.pos, 2.8, { label: 'Open chest', act: () => openChest(it) });
    if (it.kind === 'herb' && !G.flags.herbs[it.id]) consider(it.pos, 2.6, { label: 'Pick Frostbloom', act: () => pickHerb(it) });
    if (it.kind === 'stone') consider(it.pos, 3.5, { label: G.flags.stone === it.id ? `${STONES[it.id].name} (active)` : `Touch ${STONES[it.id].name}`, act: () => chooseStone(it.id) });
    if (it.kind === 'wordwall') consider(it.pos, 6, { label: G.flags.shout ? 'Word Wall (learned)' : 'Approach the Word Wall', act: () => wordWall() });
    if (it.kind === 'wordwall2') consider(it.pos, 6, { label: G.flags.shout2 ? 'Word Wall (learned)' : 'Approach the Word Wall', act: () => wordWall2(it) });
    if (it.kind === 'node' && !(G.flags.nodes[it.id] > 0)) consider(it.pos, it.what === 'ore' ? 3 : 2.6, { label: it.what === 'ore' ? 'Mine iron ore' : 'Pick mireshroom', act: () => gatherNode(it) });
    if (it.kind === 'board') consider(it.pos, 3.4, { label: 'Read the bounty board', act: () => openDialogue(boardNode()) });
    if (it.kind === 'custom' && !it.gone) consider(it.pos, it.range || 3, { label: it.label, act: () => it.act(it) });
  }
  return best;
}

function lootCorpse(e) {
  e.looted = true;
  const L = e.loot || {};
  let any = false;
  if (L.gold) { addGold(L.gold); any = true; }
  for (const id in L.items || {}) { addItem(id, L.items[id]); any = true; }
  if (L.weapon && !G.owned.weapons.includes(L.weapon)) { giveWeapon(L.weapon); notify(`You take the ${WEAPONS[L.weapon].name}.`, 'gold'); any = true; }
  if (e.type === 'dragon') {
    giveWeapon('dragonbone'); giveArmor('dragonscale'); any = true;
    notify('You fashion a blade and armor from the dragon\'s remains.', 'gold');
  }
  const before = any; emit('loot', e, L);
  if (!before && !L.taken) notify('Nothing of value.');
}
function openChest(it) {
  G.flags.chests[it.id] = true; it.lid.rotation.x = -1.6;
  addGold(it.data.gold); for (const id in it.data.items) addItem(id, it.data.items[id]);
  emit('chest', it);
}
function pickHerb(it) { G.flags.herbs[it.id] = true; it.g.visible = false; addItem('frostbloom'); }
function chooseStone(id) {
  if (G.flags.stone === id) { notify('This blessing is already yours.'); return; }
  G.flags.stone = id; banner(STONES[id].name, STONES[id].desc); sfx.discover();
  burst(G.player.pos.clone().setY(G.player.pos.y + 1), STONES[id].color, 40, 4, 1.2, 0.12, -3);
}
function wordWall() {
  if (G.flags.shout) { notify('The wall\'s word already echoes within you.'); return; }
  G.flags.shout = true;
  banner('Word of Power Learned', 'Unrelenting Force — press [Z] to Shout');
  sfx.shout();
  const it = G.interactables.find(i => i.kind === 'wordwall');
  for (let i = 0; i < 4; i++) setTimeout(() => burst(it.pos.clone().setY(it.pos.y + 2), 0x6ad8ff, 30, 6, 1.2, 0.12, -2), i * 200);
  if (G.quests.main && G.quests.main.stage === 4) setStage('main', 5);
  autosave();
}

// Ore outcrops and mireshrooms: taking one hides it for a while, then it comes back.
const NODE_REGROW = 420;
function gatherNode(it) {
  G.flags.nodes[it.id] = NODE_REGROW; it.g.visible = false;
  if (it.what === 'ore') { sfx.mine(); setTimeout(sfx.mine, 180); burst(it.pos.clone().setY(it.pos.y + 0.6), 0xc8703a, 14, 4, 0.5, 0.1); addItem('ironOre', Math.random() < 0.35 ? 2 : 1); }
  else addItem('mireshroom');
}
export function tickNodes(dt) {
  for (const id in G.flags.nodes) {
    if (!(G.flags.nodes[id] > 0)) continue;
    G.flags.nodes[id] -= dt;
    if (G.flags.nodes[id] <= 0) { delete G.flags.nodes[id]; const it = G.interactables.find(i => i.kind === 'node' && i.id === id); if (it) it.g.visible = true; }
  }
}
function wordWall2(it) {
  if (G.flags.shout2) { notify('The wall\'s word already echoes within you.'); return; }
  if (!G.flags.shout) { notify('The carvings mean nothing to you yet. Seek the Word Wall at Windward Shrine first.', 'warn'); return; }
  G.flags.shout2 = true;
  banner('Word of Power Learned', 'RO: your Shout strikes harder, reaches farther and returns sooner');
  sfx.shout();
  for (let i = 0; i < 4; i++) setTimeout(() => burst(it.pos.clone().setY(it.pos.y + 2), 0xffc04a, 30, 6, 1.2, 0.12, -2), i * 200);
  if (!G.quests.secondWord) startQuest('secondWord');
  setStage('secondWord', 1);
  autosave();
}

// Fast travel from the map: only to places you have found, and never with enemies on your heels.
export function fastTravel(id) {
  const L = LOCATIONS[id], P = G.player;
  if (!L || !G.flags.discovered[id] || P.dead) return false;
  if (G.enemies.some(e => !e.dead && e.state === 'chase' && e.pos.distanceTo(P.pos) < 70)) { notify('You cannot travel while enemies are near', 'warn'); return false; }
  const dist = Math.hypot(L.x - P.pos.x, L.z - P.pos.z);
  if (dist < 30) { notify('You are already here'); return false; }
  // arrive on the road side of the place, a little outside it, facing in
  const a = Math.atan2(-L.z, -L.x) + (id === 'ashvale' ? 1.2 : 0), r = id === 'ashvale' ? 8 : Math.min(L.r * 0.75, 20);
  let x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r;
  for (let i = 0; i < 12 && ground(x, z) < 0.6; i++) { x += (L.x - x) * 0.2; z += (L.z - z) * 0.2; }
  P.pos.set(x, ground(x, z), z); P.vel.set(0, 0, 0); P.vy = 0; P.yaw = Math.atan2(-(L.x - x), -(L.z - z));
  G.time = (G.time + dist / 55) % 24;                     // the journey takes time
  banner(L.name, 'You arrive after a long walk'); sfx.discover();
  emit('travel', id);
  autosave();
  return true;
}

export function updateDiscovery() {
  const P = G.player; if (G.instance) return;
  for (const k in LOCATIONS) {
    if (G.flags.discovered[k]) continue;
    const L = LOCATIONS[k];
    if (Math.hypot(P.pos.x - L.x, P.pos.z - L.z) < L.r * 0.8) {
      G.flags.discovered[k] = true;
      banner('Discovered', L.name); sfx.discover(); emit('discover', k);
      if (k !== 'ashvale') addXP(OLD_PLACES.includes(k) ? 15 : 40);
      if (k === 'barrow' && G.quests.main && G.quests.main.stage === 1) setStage('main', 2);
    }
  }
  if (G.flags.discovered.barrow && G.quests.main && G.quests.main.stage === 1 && Math.hypot(P.pos.x - LOCATIONS.barrow.x, P.pos.z - LOCATIONS.barrow.z) < 30) setStage('main', 2);
}

const OLD_PLACES = ['redfang', 'barrow', 'shrine', 'frostspire', 'stones', 'lake', 'tower', 'cabin'];

// ---------------------------------------------------------------- dialogue
export const node = (speaker, text, options) => ({ speaker, text, options });
export const bye = (label = 'Farewell.') => ({ label, fn: () => null });

function talkTo(n) { openDialogue(dialogue(n)); }

// Every conversation goes through here: the NPC's own lines, plus any side work they have for you.
const helpers = () => ({ node, bye, questOpt, done, has, trainNode, dialogue, openShop });
function dialogue(n) {
  // an NPC added by a module may carry its own conversation: talk(npc, helpers) => node
  const d = n.talk ? n.talk(n, helpers()) : baseDialogue(n), extra = sideWork(n);
  for (const fn of sideWorkers[n.id] || []) extra.push(...(fn(n, helpers()) || []));
  if (extra.length) { const i = d.options.findIndex(o => /^(Farewell|Not now)/.test(o.label)); d.options.splice(i < 0 ? d.options.length : i, 0, ...extra); }
  let out = d; for (const f of dialogueMods) out = f(n, out) || out;   // modules may adjust the node (see ext.js)
  return out;
}

function baseDialogue(n) {
  const q = G.quests;
  switch (n.id) {
    case 'maren': {
      const m = q.main;
      if (!m || m.stage === 0) return node(n.name, 'Ah — a traveler, and armed. Good. Ashvale has seen dark omens: draugr walking in Hollowmere Barrow to the northwest, and a shadow with wings over Frostspire. The old songs say the barrow holds a Dragonstone — a carved map of every dragon lair in these lands. I need someone to fetch it.',
        [{ label: "I'll find the Dragonstone.", fn: () => { if (!q.main) startQuest('main'); setStage('main', 1); return node(n.name, 'Follow the old road northwest past the forest. The dead do not sleep easily there — and something worse guards the inner tomb. Go carefully.', [bye()]); } },
         { label: 'Tell me about Ashvale.', fn: () => node(n.name, 'A quiet village of hunters and smiths, ringed by a timber wall our grandparents raised. Trade with Ysolde, rest at the Sleeping Stag, and if you have a strong arm, folk here could use the help. Torvald, Brenna, Hilde and Captain Rolf all have troubles.', [{ label: 'Back', fn: () => dialogue(n) }, bye()]) },
         bye()]);
      if (m.stage <= 2) return node(n.name, G.inv.dragonstone ? 'You have it? Then hand it over!' : 'Hollowmere Barrow lies northwest along the old road. Beware the Deathlord who rules its dead.', [bye()]);
      if (m.stage === 3) return node(n.name, 'The Dragonstone! Look — the carving marks only one lair still active: Frostspire, the peak to the northeast. Vyrmathax nests there. No blade alone can bring a dragon down from the sky... but the Voice can. North of the barrow, on the windy hill, stands the Word Wall of Windward Shrine. Learn its Word.',
        [{ label: 'Hand over the Dragonstone.', fn: () => { removeItem('dragonstone'); addGold(reward(250)); setStage('main', 4); return node(n.name, 'Take this gold for your trouble. Now go — Windward Shrine, north of Hollowmere. The wind there carries old words.', [bye()]); } }]);
      if (m.stage === 4) return node(n.name, 'The Word Wall stands on the hill north of Hollowmere Barrow. Follow the old road past the barrow and up.', [bye()]);
      if (m.stage === 5) return node(n.name, 'Vyrmathax circles Frostspire to the northeast. When it flies, Shout [Z] at it to force it down — then strike! Bring potions. Many potions.', [bye()]);
      if (m.stage === 6 && !m.done) return node(n.name, 'The bells! The whole valley heard the dragon fall. You have done what no one in Ashvale has done in three hundred years. You are Dragonslayer.',
        [{ label: 'It is done.', fn: () => { addGold(reward(1000)); completeQuest('main'); G.flags.victory = true; setTimeout(showVictory, 1500); return null; } }]);
      return node(n.name, 'Ashvale owes you everything, Dragonslayer. The roads are yours to wander.', [bye()]);
    }
    case 'torvald': {
      const w = q.wolves;
      if (!w) return node(n.name, "Wolves. Bigger packs than I've seen in twenty winters, and bold enough to take sheep from inside the wall. I can't hunt them all myself. Put down five and I'll make it worth your while.",
        [{ label: 'I\'ll hunt them down.', fn: () => { startQuest('wolves'); return node(n.name, 'They range all around the valley — the forests east and west mostly. Watch your flanks; they hunt in packs.', [bye()]); } }, bye('Not now.')]);
      if (!w.done && w.stage === 0) return node(n.name, `Still hunting? ${w.n}/5 so far. Keep at it.`, [bye()]);
      if (!w.done && w.stage === 1) return node(n.name, 'Five wolves! The sheep will sleep easier, and so will I. Here — coin and a couple of my wife\'s potions.',
        [{ label: 'Glad to help.', fn: () => { addGold(reward(150)); addItem('healthPotion', 2); completeQuest('wolves'); return null; } }]);
      return node(n.name, 'Good hunting out there. If you take pelts, Ysolde pays fair coin for them.', [{ label: 'Teach me to move unseen. (Training)', fn: () => trainNode(n, ['sneak', 'lightArmor'], () => dialogue(n)) }, bye()]);
    }
    case 'brenna': {
      const h = q.heirloom;
      if (!h) return node(n.name, 'Bandits from Redfang Camp hit my forge last week. Took tools, steel, and... my mother\'s amulet. Their chief, Varg, wears it like a trophy. Get it back and I\'ll forge you a real blade.',
        [{ label: 'I\'ll get your amulet back.', fn: () => { startQuest('heirloom'); return node(n.name, 'The camp is southeast along the road. Varg is big and mean. Don\'t let his archers pin you down.', [bye()]); } }, bye('Not now.')]);
      if (!h.done && h.stage === 0) return node(n.name, 'Redfang Camp is southeast along the road. Varg has my amulet.', [bye()]);
      if (!h.done && h.stage === 1) return node(n.name, 'That\'s it — that\'s her amulet! Gods, thank you. A promise is a promise: this steel sword is the best thing I\'ve made all year.',
        [{ label: 'Take the sword.', fn: () => { removeItem('amulet'); giveWeapon('steel'); addGold(reward(80)); completeQuest('heirloom'); return null; } }]);
      return node(n.name, 'Keep that edge oiled. Ysolde sells some finer steel if you\'ve the coin.', [{ label: 'Train me. (Training)', fn: () => trainNode(n, ['oneHanded', 'heavyArmor'], () => dialogue(n)) }, bye()]);
    }
    case 'hilde': {
      const h = q.herbs;
      if (!h) return node(n.name, 'Frostbloom, dearie. Pale blue petals, cold as a winter morning — they grow by Silverpine Lake to the west and on the cold hills north. Bring me five and I\'ll teach you a spell that\'ll curl a bandit\'s beard.',
        [{ label: 'I\'ll gather them.', fn: () => { startQuest('herbs'); return node(n.name, 'They glow faintly. Look near the water\'s edge first.', [bye()]); } }, bye('Not now.')]);
      if (!h.done && h.stage === 0) return node(n.name, `You've got ${G.inv.frostbloom || 0} of five. The lake shore is the best place to look.`, [bye()]);
      if (!h.done && h.stage === 1) return node(n.name, 'Lovely, lovely. Now hold out your hand... feel that crackle? That\'s Lightning Bolt. Press [4] and point.',
        [{ label: 'Learn Lightning Bolt.', fn: () => { removeItem('frostbloom', 5); learnSpell('lightning', 'Lightning Bolt — added to your hotbar'); addItem('magickaPotion', 2); completeQuest('herbs'); return null; } }]);
      return node(n.name, 'Mind you don\'t zap yourself.', [{ label: 'Teach me magic. (Training)', fn: () => trainNode(n, ['destruction', 'restoration'], () => dialogue(n)) }, bye()]);
    }
    case 'rolf': {
      const t = q.tower;
      if (!t) return node(n.name, 'Bandits have taken the Old Watchtower south of the village. From there they can watch every road. I can\'t spare the men to root them out. Can you?',
        [{ label: 'Consider it done.', fn: () => { startQuest('tower'); return node(n.name, 'Follow the south road. There are at least three of them, one with a bow.', [bye()]); } }, bye('Not now.')]);
      if (!t.done && t.stage === 0) return node(n.name, 'The watchtower is down the south road. Clear out every last one.', [bye()]);
      if (!t.done && t.stage === 1) return node(n.name, 'The tower\'s clear? Fine work. Take this armor from the barracks — it\'ll serve you better than those rags.',
        [{ label: 'Thank you, Captain.', fn: () => { if (G.owned.armors.includes('leather') || ['steel', 'dragonscale'].includes(G.equip.armor)) addGold(reward(180)); else giveArmor('leather'); addGold(reward(100)); completeQuest('tower'); return null; } }]);
      return node(n.name, 'Roads are safer thanks to you.', [{ label: 'Spar with me. (Training)', fn: () => trainNode(n, ['block', 'oneHanded'], () => dialogue(n)) }, bye()]);
    }
    case 'ysolde':
      return node(n.name, 'Potions, steel, armor — and I buy whatever you drag back from the wilds. What\'ll it be?',
        [{ label: 'Show me your wares.', fn: () => { openShop(); return undefined; } }, { label: 'Teach me to haggle. (Training)', fn: () => trainNode(n, ['speech'], () => dialogue(n)) }, bye()]);
    case 'gunnar':
      return node(n.name, 'Welcome to the Sleeping Stag! Warm beds, warmer mead.',
        [{ label: 'Rent a room (10 gold) — rest until morning.', fn: () => {
            if (G.gold < 10) return node(n.name, 'Ten gold, friend. Come back when you\'ve got it.', [bye()]);
            G.gold -= 10; const P = G.player; P.hp = P.maxHp; P.mp = P.maxMp; P.sp = maxSp(); G.time = 7; autosave();
            return node(n.name, 'You sleep soundly and wake refreshed. (Health, magicka and stamina restored.)', [bye()]); } },
         { label: 'Heard any rumors?', fn: () => node(n.name, [
            'Folk say three standing stones east of here grant blessings to those who touch them. Only one at a time, mind.',
            'A hunter keeps a cabin far to the east. Bears roam out there.',
            'They say a chest sits atop Frostspire among the dragon bones. Nobody\'s been mad enough to fetch it.',
            'Draugr hate fire. And everything else, I suppose.',
            'Silverpine Lake to the west is lovely at dawn. Just watch for wolves.'][Math.floor(Math.random() * 5)], [{ label: 'Another rumor?', fn: () => dialogue(n).options[1].fn() }, bye()]) },
         bye()]);
    case 'eirik':
      return node(n.name, 'Brindleford was a mining town before it was anything else. Stormcrag is up the north track: good iron, when there is nobody standing on it with a sword.', [bye()]);
    case 'ylva':
      return node(n.name, 'Sit, if you are hurt. If you are not, buy something: the chapel roof will not mend itself.',
        [{ label: 'Show me your remedies.', fn: () => { openShop('ylva'); return undefined; } },
         ...(G.quests.poultice && G.quests.poultice.done ? [{ label: 'Brew something for me. (Alchemy)', fn: () => brewNode(n, () => dialogue(n)) }] : []),
         { label: 'Teach me the healing arts. (Training)', fn: () => trainNode(n, ['restoration'], () => dialogue(n)) }, bye()]);
    case 'halvard':
      return node(n.name, 'Thirty years a quartermaster and I have never sold a man a blade that failed him. Arms and armor, fairly priced, no haggling. Well. Some haggling.',
        [{ label: 'Show me what you have.', fn: () => { openShop('halvard'); return undefined; } },
         { label: 'Spar with me. (Training)', fn: () => trainNode(n, ['heavyArmor', 'block'], () => dialogue(n)) }, bye()]);
    case 'peddler':
      return node(n.name, 'Well met on the road! I carry what the towns do not: runes, elixirs, and a little sky-iron when the stars are generous. I will not be here long.',
        [{ label: 'Let me see.', fn: () => { openShop('peddler'); return undefined; } }, bye('Safe travels.')]);
  }
  return node(n.name, '...', [bye()]);
}

// ---------------------------------------------------------------- side work (the wider valley)
// One conversation option per quest and giver. It reads as an offer, a progress check or a hand-in,
// depending on where the quest stands. `when` gates the offer, usually on the giver's first quest.
export function questOpt(n, id, c) {
  const q = G.quests[id], def = QUESTS[id], back = { label: 'Back', fn: () => dialogue(n) };
  if (!q) {
    if (c.when && !c.when()) return null;
    return { label: c.ask, fn: () => node(n.name, c.offer, [{ label: c.accept || 'I will see it done.', fn: () => { startQuest(id); return node(n.name, c.sendoff, [bye()]); } }, bye('Not now.')]) };
  }
  if (q.done) return null;
  if (q.stage < def.stages.length - 1) return { label: `About "${def.title}"...`, fn: () => node(n.name, c.waiting, [back, bye()]) };
  return { label: c.report, fn: () => node(n.name, c.thanks, [{ label: c.take || 'Thank you.', fn: () => { c.reward(); completeQuest(id); return null; } }]) };
}
export const done = (id) => !!(G.quests[id] && G.quests[id].done);

function sideWork(n) {
  const out = [], add = (o) => { if (o) out.push(o); };
  switch (n.id) {
    case 'brenna':
      add(questOpt(n, 'ore', { when: () => done('heirloom'), ask: 'Could you make my gear better?',
        offer: 'I could, if I had the iron. Redfang cleaned me out and the Stormcrag carts stopped coming. Bring me six lumps of ore, from the mine past Brindleford or any rusty outcrop in the hills, and I will fire the big forge again. After that I temper whatever you carry, for cost.',
        sendoff: 'Look for grey rock streaked with orange. The hills north of the Guardian Stones have a little, Stormcrag has plenty.',
        waiting: 'Six lumps of iron ore. Stormcrag Mine is east, past the hunter\'s cabin and Brindleford.',
        report: 'I have your ore.', thanks: 'That will do it. Hear that? That is the big bellows. Bring me ore and coin and I will temper your blade and your armor, five times over if you can pay for it.',
        take: 'Fire it up.', reward: () => { removeItem('ironOre', 6); addGold(reward(120)); notify('Brenna can now temper your weapons and armor', 'gold'); } }));
      if (done('ore')) out.push({ label: 'Temper my gear. (Smithing)', fn: () => temperNode(n, () => dialogue(n)) });
      break;
    case 'rolf':
      add(questOpt(n, 'warlord', { when: () => done('tower'), ask: 'Who sent the bandits to the watchtower?',
        offer: 'A man called Hakon. He was a soldier once; now he calls himself a warlord and holds Greywatch Keep, a day down the south road past the tower. Every bandit in this valley pays him tribute. Kill him and the rest are just thieves.',
        sendoff: 'His marauders wear plate and they hit like falling trees. When one winds up for a big swing, do not try to hold your shield against it. Step out, or turn it aside at the last instant.',
        waiting: 'Greywatch Keep. Follow the south road past the Old Watchtower until it ends.',
        report: 'Hakon is dead.', thanks: 'Then Greywatch is just a ruin again. You have done more for this valley than my whole garrison. Take this: it was meant for my successor.',
        take: 'I am honoured.', reward: () => { addGold(reward(400)); addItem('runeGuard'); addItem('greaterHealth', 2); G.flags.renown = (G.flags.renown || 0) + 2; } }));
      break;
    case 'torvald':
      add(questOpt(n, 'bigGame', { when: () => done('wolves'), ask: 'Is there bigger game than wolves?',
        offer: 'There is one. Old Frostmaw. A white bear the size of a hay cart, dens in the high snow far to the northeast, past the mine. It took my brother\'s arm twenty years ago. I am too old to climb up there now. Bring me its hide and you can have the best leathers I ever made.',
        sendoff: 'Dire wolves hunt that slope too. They will jump at you from ten paces, so keep moving.',
        waiting: 'Frostmaw\'s den is in the far northeast. Take the track north from Brindleford, past Stormcrag Mine.',
        report: 'I have Frostmaw\'s hide.', thanks: 'By the gods. Look at the size of it. Twenty years... Here. I stitched these for the hunter who would bring that beast down. I always hoped it would be me.',
        take: 'I will wear them well.', reward: () => { removeItem('frostmawHide'); giveArmor('hunter'); addGold(reward(200)); } }));
      break;
    case 'ysolde':
      add(questOpt(n, 'shipment', { ask: 'You look worried.',
        offer: 'My wagon from Brindleford is three days late. The driver came back on foot: bandits jumped him on the east road, just past the hunter\'s cabin. The goods are still out there. Fetch my shipment and I will open the good stock to you.',
        sendoff: 'East road, past the cabin. You cannot miss a wagon on its side.',
        waiting: 'The wagon is on the east road, between the Hunter\'s Cabin and Brindleford.',
        report: 'I found your shipment.', thanks: 'Every crate! You are worth ten of my drivers. From now on you see the stock I keep under the counter.',
        take: 'A pleasure doing business.', reward: () => { removeItem('shipment'); addGold(reward(160)); notify('Ysolde now sells silvered blades and greater potions', 'gold'); } }));
      break;
    case 'hilde':
      add(questOpt(n, 'mireLights', { when: () => done('herbs'), ask: 'What do you know about the lights in the southwest?',
        offer: 'You have seen them? Green lights over Mirefen, and the dead walking where no barrow ever stood. Somebody is calling them. Beyond the fen there is a ring of black roots; my mother would not let us say its name. Whoever is in there has a book. Bring it to me before it teaches anyone else.',
        sendoff: 'Take the south road to the watchtower, then the track west. Fire is your friend in the fen. So is not standing in front of a wight.',
        waiting: 'Blackroot Circle, beyond Mirefen in the far southwest. Bring me the book.',
        report: 'I have the grimoire.', thanks: 'Do not open it, dearie. ...I opened it. One page, no more. Hold out your hand: this is Ice Spike. And now I can set runes into your gear, if you bring me any.',
        take: 'Learn Ice Spike.', reward: () => { removeItem('grimoire'); learnSpell('iceSpike', 'Ice Spike — added to your hotbar'); addGold(reward(220)); } }));
      if (done('mireLights')) out.push({ label: 'Set a rune into my gear. (Enchanting)', fn: () => runeNode(n, () => dialogue(n)) });
      else if (RUNES.some(r => G.inv[r])) out.push({ label: 'Can you do anything with these runes?', fn: () => node(n.name, 'Runes! I have not set one in forty years. I would need to remember how. There is a book I would need... ask me about the lights in the southwest.', [{ label: 'Back', fn: () => dialogue(n) }, bye()]) });
      break;
    case 'maren':
      add(questOpt(n, 'secondWord', { when: () => G.flags.shout, ask: 'Are there other Word Walls?',
        offer: 'One that I know of. Far to the northwest, beyond the barrow, the old road climbs to Stormcall Shrine. The songs say a second Word of the same Shout is carved there. The dead guard it. If you mean to face a dragon, or anything else, the Voice doubled is a fearsome thing.',
        sendoff: 'Follow the road northwest from Hollowmere Barrow until it ends on the hill.',
        waiting: 'Stormcall Shrine is in the far northwest, where the road beyond Hollowmere Barrow ends.',
        report: 'I learned the second Word.', thanks: 'I heard it from here, child. The whole valley did. Take this, and use that Voice kindly.',
        reward: () => { addGold(reward(250)); addItem('elixirMight', 2); } }));
      break;
    case 'eirik':
      add(questOpt(n, 'claim', { ask: 'Why is nobody working the mine?',
        offer: 'Because Hakon\'s people walked in a month ago and decided it was theirs. Five of them, two in plate. My crew are miners, not soldiers. Clear them out and you can have first pick of what is in the carts, and my thanks besides.',
        sendoff: 'Up the north track. The ones in plate hit hard, so watch for the big swings.',
        waiting: 'Stormcrag Mine, north of Brindleford. Drive out every last one of them.',
        report: 'The mine is yours again.', thanks: 'Ha! I will have the lads back at the face by morning. Here: ore, as promised, and a little something we dug out last spring that nobody here knows how to use.',
        take: 'Good luck with the dig.', reward: () => { addItem('ironOre', 8); addItem('runeFlame'); addGold(reward(180)); } }));
      out.push({ label: 'Teach me to swing a pick like a weapon. (Training)', fn: () => trainNode(n, ['oneHanded'], () => dialogue(n)) });
      break;
    case 'ylva':
      add(questOpt(n, 'poultice', { ask: 'Can I help the chapel?',
        offer: 'You can. Half the village has marsh-fever and I am out of mireshroom. It only grows in Mirefen, at the far southwest corner of the valley, and I will not send a villager there. Five caps. In return I will teach you what I know of brewing.',
        sendoff: 'Violet caps, low to the mud. They grow back in a few days, so do not be shy.',
        waiting: 'Five mireshrooms from Mirefen, in the far southwest.',
        report: 'I have the mireshrooms.', thanks: 'Bless you. That is the fever broken by week\'s end. Now, bring me ingredients and I will brew for you whenever you like.',
        reward: () => { removeItem('mireshroom', 5); addItem('greaterHealth', 2); addGold(reward(140)); notify('Sister Ylva can now brew potions and elixirs for you', 'gold'); } }));
      break;
  }
  return out;
}

// ---------------------------------------------------------------- crafting (through conversation)
const has = (id, n = 1) => (G.inv[id] || 0) >= n;
function temperNode(n, back) {
  const line = (kind, id, name, stat) => {
    const lvl = temper(kind, id), c = temperCost(lvl);
    if (lvl >= MAX_TEMPER) return { label: `${name} +${lvl} is as fine as I can make it.`, fn: () => temperNode(n, back) };
    const need = `${c.ore} ore${c.star ? ', 1 starmetal' : ''}, ${c.gold} gold`;
    return { label: `Temper ${name}${lvl ? ' +' + lvl : ''} → +${lvl + 1}  (${stat(lvl)} → ${stat(lvl + 1)})  [${need}]`, fn: () => {
      if (!has('ironOre', c.ore) || (c.star && !has('starmetal')) || G.gold < c.gold) return node(n.name, `For that I need ${need}. You have ${G.inv.ironOre || 0} ore${c.star ? ', ' + (G.inv.starmetal || 0) + ' starmetal' : ''} and ${G.gold} gold.`, [{ label: 'Back', fn: () => temperNode(n, back) }]);
      removeItem('ironOre', c.ore); if (c.star) removeItem('starmetal'); G.gold -= c.gold;
      G.upg[kind][id] = lvl + 1; sfx.forge(); emit('craft', 'temper', id); notify(`${name} tempered to +${lvl + 1}`, 'gold'); autosave();
      return temperNode(n, back);
    } };
  };
  const w = G.equip.weapon, a = G.equip.armor;
  return node(n.name, 'Put it on the anvil. I work on what you are carrying: the blade in your hand and the armor on your back. Each tempering takes more ore than the last, and past the third I need starmetal.',
    [line('w', w, WEAPONS[w].name, (l) => Math.round(WEAPONS[w].dmg * (1 + 0.12 * l)) + ' dmg'), line('a', a, ARMORS[a].name, (l) => Math.round(ARMORS[a].armor * (1 + 0.10 * l)) + ' armor'), { label: 'Back', fn: back }]);
}
function runeNode(n, back) {
  const opts = [];
  for (const id of RUNES) if (G.inv[id]) {
    const slot = ITEMS[id].slot, cur = G.runes[slot];
    opts.push({ label: `Set ${ITEMS[id].name} into my ${slot}${cur ? ` (replaces ${ITEMS[cur].name})` : ''}`, fn: () => {
      removeItem(id); G.runes[slot] = id; sfx.heal(); emit('craft', 'rune', id); notify(`${ITEMS[id].name} set into your ${slot}`, 'gold'); autosave();
      return runeNode(n, back);
    } });
  }
  const cur = `Weapon: ${G.runes.weapon ? ITEMS[G.runes.weapon].name : 'no rune'}. Armor: ${G.runes.armor ? ITEMS[G.runes.armor].name : 'no rune'}.`;
  return node(n.name, opts.length ? `One rune in your weapon and one in your armor, no more. The rune stays with you whatever you wield. A new rune burns out the old one. ${cur}` : `Bring me a rune and I will set it. Elites and champions carry them, and peddlers on the road sometimes sell them. ${cur}`, [...opts, { label: 'Back', fn: back }]);
}
export const RECIPES = [
  { out: 'greaterHealth', needs: { mireshroom: 2, healthPotion: 1 } },
  { out: 'magickaPotion', needs: { mireshroom: 1, frostbloom: 1 } },
  { out: 'elixirMight', needs: { mireshroom: 3, direPelt: 1 } },
  { out: 'elixirStone', needs: { mireshroom: 2, ironOre: 2 } },
  { out: 'healthPotion', needs: { mireshroom: 1, wolfPelt: 1 } },
];
function brewNode(n, back) {
  const opts = RECIPES.map(r => {
    const needs = Object.entries(r.needs).map(([id, k]) => `${k} ${ITEMS[id].name}`).join(', ');
    const ok = Object.entries(r.needs).every(([id, k]) => has(id, k));
    return { label: `${ITEMS[r.out].name}  [${needs}]${ok ? '' : '  — missing ingredients'}`, fn: () => {
      if (!ok) return brewNode(n, back);
      for (const [id, k] of Object.entries(r.needs)) removeItem(id, k);
      addItem(r.out); emit('craft', 'brew', r.out); return brewNode(n, back);
    } };
  });
  return node(n.name, 'Mireshroom is the heart of all of it. Bring me the caps and whatever else the recipe wants, and I will have it bottled before you can sit down.', [...opts, { label: 'Back', fn: back }]);
}

// ---------------------------------------------------------------- bounty board
const plural = (name, n) => (n === 1 ? name : /Wolf$/.test(name) ? name.replace(/Wolf$/, 'Wolves') : name + 's');
function boardNode() {
  const b = G.bounty, bd = b && BOUNTIES.find(x => x.id === b.id), rn = G.flags.renown || 0;
  const head = `Renown: ${renownRank(rn)} (${rn} bount${rn === 1 ? 'y' : 'ies'} paid).`;
  if (bd && b.n >= bd.n) return node('Bounty Board', `${bd.title}: done. The reeve has left your pay in the strongbox. ${head}`,
    [{ label: `Collect ${bountyPay(bd.gold)} gold.`, fn: () => {
      const before = renownRank(rn);
      addGold(bountyPay(bd.gold)); addXP(90 + bd.gold / 4); G.bounty = null; G.flags.renown = rn + 1; emit('bounty', bd);
      if ((rn + 1) % 3 === 0) addItem(RUNES[Math.floor(Math.random() * RUNES.length)]);
      const after = renownRank(rn + 1); if (after !== before) banner('Renown', `You are now known as ${after}`);
      sfx.quest(); autosave(); return boardNode(); } }]);
  if (bd) return node('Bounty Board', `Your contract: ${bd.title} (${b.n}/${bd.n}). Look in ${bd.where}. ${head}`,
    [{ label: 'Abandon this contract.', fn: () => { G.bounty = null; return boardNode(); } }, bye('Step away.')]);
  // three contracts at a time, rotating as you complete them; harder ones appear as you level
  const pool = BOUNTIES.filter(x => (x.min || 1) <= G.player.level), offers = [];
  for (let i = 0; i < pool.length && offers.length < 3; i++) offers.push(pool[(rn * 2 + i * (pool.length > 4 ? 2 : 1) + i) % pool.length]);
  const uniq = [...new Set(offers)];
  return node('Bounty Board', `Notices from the reeve, pinned three deep. One contract at a time; pay on completion at any board. ${head}`,
    [...uniq.map(x => ({ label: `${x.title}: ${x.elite ? 'slay an elite' : `kill ${x.n} ${plural(ENEMIES[x.type].name, x.n)}`} — ${bountyPay(x.gold)} gold`, fn: () => {
      G.bounty = { id: x.id, n: 0 }; sfx.quest(); banner('Bounty Accepted', x.title);
      if (x.elite) spawnChampionNear();
      return null; } })), bye('Step away.')]);
}
// An elite bounty always has a target: a champion is set loose somewhere beyond the walls.
function spawnChampionNear() {
  const P = G.player, types = ['wolf', 'bandit', 'draugr', 'direwolf', 'marauder'].filter(t => (ENEMIES[t].lvl || 1) <= G.player.level + 4);
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * 6.28, r = 90 + Math.random() * 60, x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
    if (ground(x, z) < 1 || Math.abs(x) > 350 || Math.abs(z) > 350 || Math.hypot(x, z) < 60) continue;
    const e = spawnEnemy(types[Math.floor(Math.random() * types.length)], x, z, { elite: true, temp: true });
    G.markers.push({ x, z, icon: '☠', label: e.name, e });
    notify(`A champion has been sighted: ${e.name}`, 'quest');
    return;
  }
}

// ---------------------------------------------------------------- shops
export const I = (id, when) => ({ kind: 'item', id, when }), W = (id, when) => ({ kind: 'weapon', id, when }), A = (id, when) => ({ kind: 'armor', id, when });
export const SHOPS = {
  ysolde: { title: "Ysolde's Goods", stock: [I('healthPotion'), I('magickaPotion'), I('staminaPotion'), I('greaterHealth', () => done('shipment')),
    W('steel'), W('silver', () => done('shipment')), W('elven'), A('leather'), A('steel')] },
  halvard: { title: "Halvard's Armory", stock: [W('steel'), W('silver'), W('elven'), A('leather'), A('steel'), A('nightplate'), I('healthPotion'), I('staminaPotion')] },
  ylva: { title: "Sister Ylva's Remedies", stock: [I('healthPotion'), I('greaterHealth'), I('magickaPotion'), I('staminaPotion'), I('elixirStone')] },
  peddler: { title: "The Peddler's Pack", stock: [I('runeFlame'), I('runeFrost'), I('runeGuard'), I('runeVigor'), I('runeLeech'), I('elixirMight'), I('elixirStone'), I('greaterHealth'), I('starmetal')] },
};
let shopId = 'ysolde';
export function setShop(id) { shopId = SHOPS[id] ? id : 'ysolde'; }
export const shopTitle = () => SHOPS[shopId].title;
export const shopStock = () => SHOPS[shopId].stock.filter(e => !e.when || e.when());
const PRICE_OVERRIDE = { runeFlame: 260, runeFrost: 260, runeGuard: 260, runeVigor: 260, runeLeech: 320, starmetal: 380 };
export function entryBase(entry) { return entry.kind === 'item' ? (ITEMS[entry.id].price ?? PRICE_OVERRIDE[entry.id] ?? ITEMS[entry.id].sell * 3) : entry.kind === 'weapon' ? WEAPONS[entry.id].price : ARMORS[entry.id].price; }
export function buy(entry) {
  if (!entry) return;
  const price = buyPrice(entryBase(entry));
  if (G.gold < price) { sfx.uiDeny(); notify('Not enough gold', 'warn'); return; }
  if (entry.kind === 'weapon' && G.owned.weapons.includes(entry.id)) return;
  if (entry.kind === 'armor' && G.owned.armors.includes(entry.id)) return;
  G.gold -= price; sfx.gold(); useSkill('speech', price / 8 + 1);
  if (entry.kind === 'item') addItem(entry.id, 1);
  else if (entry.kind === 'weapon') giveWeapon(entry.id); else giveArmor(entry.id);
  refreshPanel();
}
export function sell(id) {
  if (!G.inv[id] || ITEMS[id].kind === 'quest') return;
  if (id === 'frostbloom' && G.quests.herbs && !G.quests.herbs.done && (G.inv.frostbloom || 0) <= 5) notify('Hilde needs those!', 'warn');
  const price = sellPrice(ITEMS[id].sell);
  removeItem(id, 1); G.gold += price; sfx.gold(); useSkill('speech', price / 8 + 1); refreshPanel();
}

// ---------------------------------------------------------------- perks / attributes
export function buyPerk(id) { if (unlockPerk(id)) { autosave(); refreshPanel(); } }
export function raiseAttr(a) {
  const P = G.player; if (P.attrPts <= 0) return;
  P.attrPts--;
  if (a === 'hp') { P.maxHp += 10; P.hp = P.maxHp; } if (a === 'mp') { P.maxMp += 10; P.mp = P.maxMp; } if (a === 'sp') { P.maxSp += 10; P.sp = maxSp(); }
  sfx.ui(); refreshPanel();
}

// ---------------------------------------------------------------- save / load
export function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
export function save(silent = false) {
  if (G.player.dead) return;
  const P = G.player;
  const data = {
    v: 2, time: G.time, gold: G.gold, inv: G.inv, equip: G.equip, owned: G.owned, quests: G.quests, flags: G.flags, upg: G.upg, runes: G.runes, bounty: G.bounty,
    player: { ...P, pos: [P.pos.x, P.pos.y, P.pos.z], vel: undefined },
  };
  emit('save', data);   // modules add their own fields (and may rewrite data.player.pos while inside an instance)
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); if (!silent) notify('Game saved'); emit('saved', silent); return true; }
  catch (e) {
    // a full store is the usual cause: say so, and keep playing (the previous save in this slot is untouched)
    const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(e.message || ''));
    notify(full ? 'Could not save: the browser has no room left. Delete a save slot you do not need.' : 'Could not save (browser storage unavailable)', 'warn');
    emit('saveFailed', full);
    return false;
  }
}
let autosaveT = 0;
export function autosave() { save(true); autosaveT = 0; }
export function tickAutosave(dt) { autosaveT += dt; if (autosaveT > 60 && !G.instance) autosave(); tickNodes(dt); }

function resetWorldVisuals() {
  for (const it of G.interactables) {
    if (it.kind === 'chest') it.lid.rotation.x = G.flags.chests[it.id] ? -1.6 : 0;
    if (it.kind === 'herb') it.g.visible = !G.flags.herbs[it.id];
    if (it.kind === 'node') it.g.visible = !(G.flags.nodes[it.id] > 0);
  }
  resetEvents();
  refreshWeaponLook();
}

const freshFlags = () => ({ discovered: {}, chests: {}, herbs: {}, killed: {}, stone: null, shout: false, victory: false, shout2: false, renown: 0, nodes: {} });

export function newGame() {
  G.player = newPlayer();
  G.player.pos.y = ground(G.player.pos.x, G.player.pos.z);
  G.inv = { healthPotion: 3, magickaPotion: 2 }; G.gold = 50; G.time = 8;
  G.equip = { weapon: 'iron', armor: 'clothes' }; G.owned = { weapons: ['iron'], armors: ['clothes'] };
  G.quests = {}; G.flags = freshFlags();
  G.upg = { w: {}, a: {} }; G.runes = { weapon: null, armor: null }; G.bounty = null;
  G.quests.main = { stage: 0, done: false, n: 0 };
  resetWorldVisuals(); spawnAllEnemies();
  emit('newGame');
}

export function load() {
  let data;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { data = null; }
  if (!data) return false;
  const P = newPlayer();
  Object.assign(P, data.player);
  P.pos = new THREE.Vector3(...data.player.pos); P.vel = new THREE.Vector3(); P.dead = false; P.vy = 0;
  P.atkCd = P.castCd = 0; P.swingT = P.castT = 0; P.pendingHit = -1; P.blocking = false; P.atkHold = -1;
  // migrate saves from before the skill system
  const fresh = newPlayer();
  for (const k in SKILLS) if (!P.skills || !P.skills[k]) { P.skills = P.skills || {}; P.skills[k] = fresh.skills[k]; }
  for (const k in P.perks) if (!PERKS[k]) { delete P.perks[k]; P.perkPts++; }
  for (const k in P.spells) if (!ABILITIES[k] || !P.spells[k]) delete P.spells[k];
  if (!Array.isArray(P.hotbar)) { P.hotbar = fresh.hotbar.slice(); for (const k in P.spells) if (!P.hotbar.includes(k)) { const i = P.hotbar.indexOf(null); if (i >= 0) P.hotbar[i] = k; } }
  P.cds = {}; P.dodgeDir = new THREE.Vector3(); P.wardT = P.stoneT = P.invisT = P.dodgeT = 0; P.crouch = false;
  P.blockT = P.dodgeCd = 0; P.mightT = P.mightT || 0; P.guardT = P.guardT || 0; P.burnT = 0;
  G.player = P;
  G.time = data.time; G.gold = data.gold; G.inv = data.inv; G.equip = data.equip; G.owned = data.owned; G.quests = data.quests;
  G.flags = Object.assign(freshFlags(), data.flags);
  // saves from before the wider valley carry none of this
  G.upg = Object.assign({ w: {}, a: {} }, data.upg); G.runes = Object.assign({ weapon: null, armor: null }, data.runes); G.bounty = data.bounty || null;
  for (const id in G.quests) if (!QUESTS[id]) delete G.quests[id];
  G.owned.weapons = G.owned.weapons.filter(id => WEAPONS[id]); G.owned.armors = G.owned.armors.filter(id => ARMORS[id]);
  for (const id in G.inv) if (!ITEMS[id]) delete G.inv[id];
  resetWorldVisuals(); spawnAllEnemies();
  G.target = null;
  emit('load', data);
  return true;
}
