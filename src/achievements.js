// Deeds: accomplishments, titles and a statistics page. Everything is driven by ext.js events and by reading
// game state, so nothing in the core knows this module exists. Each deed has a value function and one or more
// goals (tiers); when the value passes a goal the deed is recorded, a toast is shown and any reward is paid.
// Old saves carry no deeds: on load, whatever can be read from the save (quests, places, level, renown,
// named foes killed, chests) is credited quietly.
import { G } from './state.js';
import { QUESTS, LOCATIONS, ENEMIES, CHESTS, RENOWN, SKILLS, MAX_TEMPER } from './data.js';
import { on, emit, addStatProvider, refreshStats, registerTab, registerAction, registerHud } from './ext.js';
import { notify, openJournal, refreshPanel, esc } from './ui.js';
import { sfx } from './audio.js';
import { addGold } from './logic.js';
import { syncStatBonuses } from './player.js';
import { codex, familyOf, BOOKS } from './codex.js';
import { gear } from './gear.js';

export const CATS = {
  story:   { name: 'Story',              icon: '☗' },
  explore: { name: 'Exploration',        icon: '▲' },
  combat:  { name: 'Combat',             icon: '⚔' },
  slayer:  { name: 'Slayer',             icon: '☠' },
  craft:   { name: 'Crafting',           icon: '⚒' },
  wealth:  { name: 'Wealth',             icon: '◉' },
  skills:  { name: 'Skills',             icon: '✦' },
  bounty:  { name: 'Bounties & Renown',  icon: '⚖' },
  events:  { name: 'World Events',       icon: '☄' },
  delves:  { name: 'Delves',             icon: '▼' },
  lore:    { name: 'Lore',               icon: '᛭' },
  feats:   { name: 'Feats',              icon: '★' },
};

// ---------------------------------------------------------------- state
const freshStats = () => ({ time: 0, kills: {}, killsTotal: 0, elites: 0, dmgDealt: 0, dmgTaken: 0, goldEarned: 0, goldSpent: 0, maxGold: 0, dist: 0,
  potions: 0, parries: 0, dodges: 0, deaths: 0, bounties: 0, eliteBounties: 0, maxHit: 0, crits: 0, casts: 0, shouts: 0, temper: 0, rune: 0, brew: 0,
  events: {}, eventsTotal: 0, travels: 0, gathered: 0, starmetal: 0, jewels: 0, legendaries: 0, salvaged: 0, reforged: 0,
  delves: {}, delveClears: 0, delveTier: -1, delveFast: 0, arenaWave: 0 });
const fresh = () => ({ earned: {}, feats: {}, title: null, noTitle: false, S: freshStats() });
let A = fresh(), S = A.S;
const META_KEY = 'ashvale_meta_v1';   // deaths are kept outside the save: loading after dying must not forget them
const readMeta = () => { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } };
const writeMeta = (m) => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch { /* storage unavailable */ } };

// ---------------------------------------------------------------- helpers for values
const count = (o) => { let n = 0; for (const k in o) if (o[k]) n++; return n; };
const qDone = () => { let n = 0; for (const id in G.quests) if (G.quests[id].done && QUESTS[id]) n++; return n; };
const qTotal = () => Object.keys(QUESTS).length;
const places = () => { let n = 0; for (const k in LOCATIONS) if (G.flags.discovered[k]) n++; return n; };
const placeTotal = () => Object.keys(LOCATIONS).length;
const chests = () => count(G.flags.chests);
const killsOf = (...types) => types.reduce((s, t) => s + (S.kills[t] || 0), 0);
const famKills = (f) => { let n = 0; for (const t in S.kills) if (ENEMIES[t] && familyOf(t) === f) n += S.kills[t]; return n; };
const bossList = () => Object.keys(ENEMIES).filter(t => ENEMIES[t].boss && ENEMIES[t].unique);
const bossesDown = () => bossList().filter(t => G.flags.killed[ENEMIES[t].unique]).length;
const killed = (u) => (G.flags.killed[u] ? 1 : 0);
const maxSkill = () => Math.max(...Object.values(G.player.skills).map(s => s.lvl));
const minSkill = () => Math.min(...Object.keys(SKILLS).map(k => G.player.skills[k].lvl));
const maxTemper = () => Math.max(0, ...Object.values(G.upg.w || {}), ...Object.values(G.upg.a || {}));
const feat = (id) => () => (A.feats[id] ? 1 : 0);
const flag = (v) => (v ? 1 : 0);

// ---------------------------------------------------------------- the deeds
// D(id, category, name, description, points, value, options). `{n}` in a description is the next goal.
// options: tiers (array or function returning one), goal (number or function), hidden, when (only listed if true),
// reward: { gold, perk, title, stat: { <ext.js stat key>: value } } paid when the last tier is reached.
export const DEEDS = [];
const D = (id, cat, name, desc, pts, val, o = {}) => DEEDS.push({ id, cat, name, desc, pts, val, ...o });

D('firstQuest', 'story', 'A Stranger No More', 'Complete your first quest.', 5, qDone);
D('dragonstone', 'story', 'The Carved Map', 'Carry the Dragonstone out of Hollowmere Barrow to Elder Maren.', 10, () => flag(G.quests.main && (G.quests.main.stage >= 4 || G.quests.main.done)));
D('voice', 'story', 'The Voice', 'Learn a Word of Power from a Word Wall.', 10, () => flag(G.flags.shout));
D('voice2', 'story', 'Twice Spoken', 'Learn the second Word at Stormcall Shrine.', 15, () => flag(G.flags.shout2));
D('dragonslayer', 'story', 'Dragonslayer', 'Slay Vyrmathax and bring word to Elder Maren.', 50, () => flag(G.quests.main && G.quests.main.done), { reward: { title: 'Dragonslayer', perk: 1 } });
D('errands', 'story', 'Errands and Oaths', 'Complete {n} quests.', [5, 10, 15], qDone, { tiers: [3, 6, 10] });
D('allQuests', 'story', 'Every Door Knocked', 'Complete every quest in the valley.', 40, qDone, { goal: qTotal, reward: { title: 'the Steadfast', stat: { maxHp: 10 } } });
D('blessing', 'story', 'Stone-Blessed', 'Take the blessing of a Guardian Stone.', 5, () => flag(G.flags.stone));

D('wanderer', 'explore', 'Wanderer', 'Discover {n} places.', [5, 10, 25], places, { tiers: () => [5, 10, placeTotal()], reward: { title: 'Pathfinder', stat: { speedMul: 1.02 } } });
D('corners', 'explore', 'Four Corners', "Stand at Frostmaw's Den, Greywatch Keep, Blackroot Circle and Stormcall Shrine.", 15, () => ['den', 'greywatch', 'blackroot', 'stormcall'].filter(k => G.flags.discovered[k]).length, { goal: 4 });
D('summit', 'explore', 'Roof of the Valley', 'Reach Frostspire Summit.', 10, () => flag(G.flags.discovered.frostspire));
D('chests', 'explore', 'Lid Lifter', 'Open {n} chests.', [5, 10, 20], chests, { tiers: () => [3, 8, CHESTS.length], reward: { gold: 300 } });
D('boots', 'explore', 'Worn Boots', 'Walk {n} paces.', [5, 10, 20], () => Math.floor(S.dist), { tiers: [5000, 20000, 60000], reward: { stat: { maxSp: 10 } } });
D('roads', 'explore', 'The Long Road', 'Travel by map 10 times.', 5, () => S.travels, { goal: 10 });
D('gather', 'explore', 'Green Fingers', 'Gather 40 frostbloom, mireshrooms or lumps of ore.', 10, () => S.gathered, { goal: 40 });

D('firstBlood', 'combat', 'First Blood', 'Slay an enemy.', 5, () => S.killsTotal);
D('blooded', 'combat', 'Blooded', 'Slay {n} enemies.', [5, 10, 25], () => S.killsTotal, { tiers: [25, 100, 300], reward: { stat: { dmgMul: 1.02 } } });
D('heavyHand', 'combat', 'Heavy Hand', 'Deal {n} damage with a single blow.', [5, 10, 15], () => Math.floor(S.maxHit), { tiers: [100, 250, 500] });
D('keen', 'combat', 'Keen Edge', 'Land 50 critical hits.', 10, () => S.crits, { goal: 50 });
D('parry', 'combat', 'Turned Aside', 'Parry {n} attacks.', [5, 10, 20], () => S.parries, { tiers: [10, 50, 150], reward: { stat: { armor: 5 } } });
D('dodge', 'combat', 'Light on Your Feet', 'Sidestep 50 times.', 10, () => S.dodges, { goal: 50 });
D('loud', 'combat', 'Loud Enough', 'Shout 25 times.', 10, () => S.shouts, { goal: 25 });
D('spells', 'combat', 'Spellslinger', 'Use spells and powers {n} times.', [5, 15], () => S.casts, { tiers: [50, 250], reward: { stat: { maxMp: 10 } } });
D('potions', 'combat', 'Bottoms Up', 'Drink 25 potions.', 5, () => S.potions, { goal: 25 });
D('scarred', 'combat', 'Scar Tissue', 'Take 5000 damage, all told.', 10, () => Math.floor(S.dmgTaken), { goal: 5000, reward: { stat: { maxHp: 10 } } });

D('wolves', 'slayer', 'Wolfsbane', 'Slay {n} wolves and dire wolves.', [5, 10, 20], () => killsOf('wolf', 'direwolf'), { tiers: [10, 50, 200] });
D('bears', 'slayer', 'Bear Skinner', 'Slay {n} bears.', [5, 15], () => killsOf('bear', 'frostmaw'), { tiers: [3, 12] });
D('bandits', 'slayer', 'Law of the Road', 'Slay {n} bandits and marauders.', [5, 10, 20], () => famKills('bandit'), { tiers: [15, 60, 150] });
D('undead', 'slayer', 'Grave Keeper', 'Lay {n} of the walking dead to rest.', [5, 10, 20], () => famKills('undead'), { tiers: [15, 60, 150] });
D('cult', 'slayer', 'Unhollowed', 'Slay {n} of the Hollow.', [5, 15], () => famKills('cult'), { tiers: [8, 30] });
D('strange', 'slayer', 'Stranger Quarry', 'Slay {n} creatures of other kinds.', [5, 15], () => famKills('other'), { tiers: [10, 50], when: () => Object.keys(ENEMIES).some(t => familyOf(t) === 'other') });
D('elites', 'slayer', 'Champion Killer', 'Slay {n} elite enemies.', [5, 10, 20], () => S.elites, { tiers: [3, 10, 25], reward: { title: 'the Relentless' } });
D('bossChief', 'slayer', 'Redfang Broken', 'Kill Varg the Redfang.', 10, () => killed('chief'));
D('bossLord', 'slayer', "Deathlord's End", 'Put down the Draugr Deathlord of Hollowmere.', 15, () => killed('lord'));
D('bossFrostmaw', 'slayer', 'The White Bear', 'Kill Old Frostmaw.', 20, () => killed('frostmaw'));
D('bossHakon', 'slayer', "Warlord's Fall", 'Kill Warlord Hakon of Greywatch.', 20, () => killed('hakon'));
D('bossNecro', 'slayer', 'Morvath Silenced', 'Kill Morvath the Hollow.', 20, () => killed('necro'));
D('allBosses', 'slayer', 'No Master Left', 'Defeat every named foe in the valley.', 40, bossesDown, { goal: () => bossList().length, reward: { title: 'Bane of Tyrants', perk: 1 } });

D('temper', 'craft', 'Hammer and Tongs', 'Have Brenna temper your gear {n} times.', [5, 10, 15], () => S.temper, { tiers: [1, 5, 15] });
D('finest', 'craft', 'As Fine As It Gets', `Temper a weapon or armor to +${MAX_TEMPER}.`, 20, maxTemper, { goal: MAX_TEMPER });
D('rune', 'craft', 'Rune-Set', 'Have a rune set into your gear.', 5, () => flag(S.rune || G.runes.weapon || G.runes.armor));
D('brew', 'craft', 'Kitchen Alchemy', 'Have {n} potions brewed.', [5, 10], () => S.brew, { tiers: [3, 15] });
D('dust', 'craft', 'To Dust', 'Break down {n} pieces of jewelry.', [5, 10], () => S.salvaged, { tiers: [5, 40] });
D('rework', 'craft', 'Second Opinion', 'Have Old Hilde rework a piece of jewelry.', 10, () => S.reforged);

D('purse', 'wealth', 'Heavy Purse', 'Carry {n} gold at once.', [5, 10, 20], () => S.maxGold, { tiers: [500, 2000, 5000] });
D('earned', 'wealth', 'Coin of the Realm', 'Earn 10000 gold, all told.', 15, () => S.goldEarned, { goal: 10000, reward: { stat: { goldMul: 1.03 } } });
D('spent', 'wealth', 'Good Customer', 'Spend 3000 gold.', 10, () => S.goldSpent, { goal: 3000 });
D('magpie', 'wealth', 'Magpie', 'Find {n} rings and amulets.', [5, 10, 20], () => S.jewels, { tiers: [5, 25, 80] });
D('legend', 'wealth', 'A Thing of Legend', 'Find a Legendary ring or amulet.', 25, () => S.legendaries);
D('decked', 'wealth', 'Ringed and Chained', 'Wear a ring and an amulet of Rare quality or better.', 10, () => { const j = gear.state; return flag(j.ring && j.ring.rar >= 2 && j.amulet && j.amulet.rar >= 2); });

D('level', 'skills', 'Seasoned', 'Reach level {n}.', [5, 15, 30], () => G.player.level, { tiers: [5, 10, 20], reward: { perk: 1 } });
D('journeyman', 'skills', 'Journeyman', 'Raise any skill to 50.', 10, maxSkill, { goal: 50 });
D('master', 'skills', 'Master', 'Raise any skill to 100.', 30, maxSkill, { goal: 100, reward: { title: 'the Master' } });
D('stars', 'skills', 'Constellations', 'Unlock {n} perks.', [5, 10, 20], () => count(G.player.perks), { tiers: [5, 15, 30] });
D('jack', 'skills', 'Jack of All Trades', 'Raise every skill to 30.', 20, minSkill, { goal: 30, reward: { stat: { xpMul: 1.03 } } });

D('contracts', 'bounty', 'Contract Work', 'Collect on {n} bounties.', [5, 10, 20], () => S.bounties, { tiers: [1, 5, 15], reward: { gold: 500 } });
D('renown', 'bounty', 'Known in the Valley', 'Reach {n} renown.', [5, 10, 15, 25], () => G.flags.renown || 0, { tiers: () => RENOWN.slice(1).map(r => r[0]), reward: { title: RENOWN[RENOWN.length - 1][1] } });
D('champion', 'bounty', "A Champion's Head", 'Collect the bounty on a champion.', 10, () => S.eliteBounties);

D('happen', 'events', 'Things That Happen', 'Be there for {n} world events.', [5, 10, 20], () => S.eventsTotal, { tiers: [3, 15, 40] });
D('seenAll', 'events', 'Seen It All', 'Witness six different kinds of world event.', 20, () => count(S.events), { goal: 6 });
D('skyIron', 'events', 'Sky-Iron', 'Come by a piece of starmetal.', 10, () => S.starmetal);
D('night', 'events', 'Night Watch', 'Be set upon by the Restless Dead 3 times.', 10, () => S.events.risen || 0, { goal: 3 });
D('roadTrade', 'events', 'Road Trade', 'Meet the Wandering Peddler.', 5, () => flag(codex.state.met.peddler));

D('dark', 'delves', 'Into the Dark', 'Clear a delve.', 10, () => S.delveClears);
D('doors', 'delves', 'Three Doors', 'Clear three different delves.', 20, () => count(S.delves), { goal: 3 });
D('heroic', 'delves', 'The Harder Road', 'Clear a delve on Heroic.', 15, () => flag(S.delveTier >= 1));
D('mythic', 'delves', 'Mythic', 'Clear a delve on Mythic.', 30, () => flag(S.delveTier >= 2), { reward: { title: 'Delver', perk: 1 } });
D('quick', 'delves', 'Quick Work', 'Clear a delve in under five minutes.', 15, () => S.delveFast);
D('regular', 'delves', 'Regular Below', 'Clear {n} delves.', [10, 20], () => S.delveClears, { tiers: [5, 20] });
D('arena', 'delves', 'Last One Standing', 'Survive wave {n} of the arena.', [5, 10, 20], () => S.arenaWave, { tiers: [5, 10, 20] });

D('reader', 'lore', 'First Page', 'Read a book or a note found in the valley.', 5, () => codex.counts().books);
D('wellRead', 'lore', 'Well Read', 'Read every book and note in the valley.', 25, () => codex.counts().books, { goal: () => BOOKS.length, reward: { title: 'Lorekeeper', stat: { spellMul: 1.02 } } });
D('fieldNotes', 'lore', 'Field Notes', 'Fully study {n} kinds of creature.', [5, 10, 25], () => codex.counts().studied, { tiers: () => [3, 8, Object.keys(ENEMIES).length], reward: { stat: { critChance: 0.01 } } });
D('faces', 'lore', 'Familiar Faces', 'Speak with {n} people.', [5, 10], () => count(codex.state.met), { tiers: [5, 10] });

D('parry3', 'feats', 'Three in the Wind', 'Parry three attacks within ten seconds.', 20, feat('parry3'), { hidden: true });
D('untouched', 'feats', 'Untouched', 'Kill an elite without taking a scratch.', 20, feat('untouched'), { hidden: true });
D('young', 'feats', 'Before Your Time', 'Slay the dragon before reaching level 10.', 40, feat('young'), { hidden: true, reward: { title: 'the Reckless' } });
D('fall', 'feats', 'Nearly a Bird', 'Fall a long way and live.', 10, feat('fall'), { hidden: true });
D('thread', 'feats', 'By a Thread', 'Kill an enemy with less than a tenth of your health left.', 15, feat('thread'), { hidden: true });
D('breath', 'feats', 'One Breath', 'Kill three enemies within three seconds.', 15, feat('breath'), { hidden: true });
D('stubborn', 'feats', 'Stubborn', 'Die ten times and keep coming back.', 10, () => S.deaths, { hidden: true, goal: 10 });

const byId = {}; for (const d of DEEDS) byId[d.id] = d;
const goalsOf = (d) => { const t = d.tiers ? (typeof d.tiers === 'function' ? d.tiers() : d.tiers) : [typeof d.goal === 'function' ? d.goal() : d.goal || 1]; return t; };
const ptsOf = (d, tier) => (Array.isArray(d.pts) ? d.pts[Math.min(tier, d.pts.length) - 1] : d.pts);   // points for reaching tier (1-based)
const tierOf = (d) => A.earned[d.id] || 0;
const complete = (d) => tierOf(d) >= goalsOf(d).length;
const listed = (d) => !d.when || d.when() || tierOf(d) > 0;
export function points() { let p = 0; for (const d of DEEDS) for (let t = 1; t <= tierOf(d); t++) p += ptsOf(d, t); return p; }
export function maxPoints() { let p = 0; for (const d of DEEDS) if (listed(d)) for (let t = 1; t <= goalsOf(d).length; t++) p += ptsOf(d, t); return p; }
export const titles = () => DEEDS.filter(d => d.reward && d.reward.title && complete(d)).map(d => ({ id: d.id, title: d.reward.title }));
export const currentTitle = () => { const d = byId[A.title]; return d && d.reward && d.reward.title && complete(d) ? d.reward.title : ''; };

const STAT_TEXT = { maxHp: 'health', maxMp: 'magicka', maxSp: 'stamina', armor: 'armor', dmgMul: 'weapon damage', spellMul: 'spell damage', speedMul: 'move speed', goldMul: 'gold found', xpMul: 'experience', critChance: 'critical chance' };
function rewardText(r) {
  if (!r) return '';
  const out = [];
  if (r.gold) out.push(`${r.gold} gold`);
  if (r.perk) out.push('a perk point');
  for (const k in r.stat || {}) out.push(k.endsWith('Mul') ? `+${Math.round((r.stat[k] - 1) * 100)}% ${STAT_TEXT[k] || k}` : k === 'critChance' ? `+${Math.round(r.stat[k] * 100)}% ${STAT_TEXT[k]}` : `+${r.stat[k]} ${STAT_TEXT[k] || k}`);
  if (r.title) out.push(`the title "${r.title}"`);
  return out.join(', ');
}

// permanent bonuses from completed deeds, as one cached stat block
let bonus = {};
function recalc() {
  const o = {};
  for (const d of DEEDS) { const st = d.reward && d.reward.stat; if (!st || !complete(d)) continue; for (const k in st) o[k] = k.endsWith('Mul') ? (o[k] ?? 1) * st[k] : (o[k] || 0) + st[k]; }
  bonus = o; refreshStats();
  if (G.player) syncStatBonuses();
}
addStatProvider(() => bonus);

// ---------------------------------------------------------------- unlocking
let quiet = false, quietN = 0, quietP = 0;
function unlock(d, tier) {
  A.earned[d.id] = tier;
  const n = goalsOf(d).length, last = tier >= n, r = last ? d.reward : null;
  if (r) {
    if (r.gold) addGold(r.gold, true);
    if (r.perk) G.player.perkPts += r.perk;
    if (r.stat) recalc();
    if (r.title && !A.title && !A.noTitle) A.title = d.id;   // the first title earned is worn until the player picks another
  }
  emit('deed', d, tier);
  if (quiet) { quietN++; quietP += ptsOf(d, tier); return; }
  toast(d, tier, n, r);
}
export function check() {
  for (const d of DEEDS) {
    const g = goalsOf(d); let t = tierOf(d); if (t >= g.length) continue;
    const v = d.val();
    while (t < g.length && v >= g[t]) unlock(d, ++t);
  }
}
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
let toastAt = 0; const toastTimers = [];
// toasts belong to the game that earned them: a new game or a load drops any still on screen or waiting
function clearToasts() { for (const t of toastTimers) clearTimeout(t); toastTimers.length = 0; toastAt = 0; const box = document.getElementById('deed-toasts'); if (box) box.innerHTML = ''; }
function toast(d, tier, n, r) {
  let box = document.getElementById('deed-toasts');
  if (!box) { box = document.createElement('div'); box.id = 'deed-toasts'; document.body.appendChild(box); }
  const now = performance.now(), wait = Math.max(0, toastAt - now); toastAt = now + wait + 900;   // several at once arrive one after another
  const tid = setTimeout(() => {
    const ti = toastTimers.indexOf(tid); if (ti >= 0) toastTimers.splice(ti, 1);
    const el = document.createElement('div'); el.className = 'deed-toast';
    el.innerHTML = `<div class="di">${CATS[d.cat].icon}</div><div class="dt"><div class="dh">Deed done</div><div class="dn">${esc(d.name)}${n > 1 ? ' ' + ROMAN[tier] : ''}</div>${r ? `<div class="dr">${esc(rewardText(r))}</div>` : ''}</div><div class="dp">+${ptsOf(d, tier)}</div>`;
    box.appendChild(el); sfx.deed();
    while (box.children.length > 3) box.firstChild.remove();   // never more than three on screen
    setTimeout(() => el.remove(), 5200);
  }, wait);
  toastTimers.push(tid);
}

// ---------------------------------------------------------------- counting
let dirty = true, checkT = 0, slowT = 0, lastGold = null, hurtN = 0, px = 0, pz = 0, hasPos = false;
const parryT = [], killT = [];
const mark = () => { dirty = true; };
on('kill', (e) => {
  S.kills[e.type] = (S.kills[e.type] || 0) + 1; S.killsTotal++; if (e.elite) S.elites++;
  const P = G.player;
  if (e.elite && e._hurt0 === hurtN) A.feats.untouched = 1;
  if (e.type === 'dragon' && P.level < 10) A.feats.young = 1;
  if (!P.dead && P.hp > 0 && P.hp < P.maxHp * 0.1) A.feats.thread = 1;
  killT.push(S.time); if (killT.length > 3) killT.shift();
  if (killT.length === 3 && killT[2] - killT[0] <= 3) A.feats.breath = 1;
  mark();
});
on('hit', (e, dmg, o) => {
  S.dmgDealt += dmg; if (dmg > S.maxHit) S.maxHit = dmg; if (o && o.crit) S.crits++;
  if (e.elite && e._hurt0 === undefined) e._hurt0 = hurtN;
  mark();
});
on('hurt', (amount, kind) => {
  S.dmgTaken += amount; hurtN++;
  if (kind === 'fall' && amount >= 40 && G.player.hp > 0) A.feats.fall = 1;
  mark();
});
on('parry', () => {
  S.parries++; parryT.push(S.time); if (parryT.length > 3) parryT.shift();
  if (parryT.length === 3 && parryT[2] - parryT[0] <= 10) A.feats.parry3 = 1;
  mark();
});
on('dodge', () => { S.dodges++; mark(); });
on('potion', () => { S.potions++; mark(); });
on('shout', () => { S.shouts++; mark(); });
on('cast', () => { S.casts++; mark(); });
on('travel', () => { S.travels++; hasPos = false; mark(); });
on('item', (id, n) => { if (id === 'frostbloom' || id === 'mireshroom' || id === 'ironOre') S.gathered += n || 1; if (id === 'starmetal') S.starmetal += n || 1; mark(); });
on('bounty', (def) => { S.bounties++; if (def && def.elite) S.eliteBounties++; mark(); });
on('worldEvent', (id) => { S.events[id] = (S.events[id] || 0) + 1; S.eventsTotal++; mark(); });
on('craft', (kind) => { if (S[kind] !== undefined) S[kind]++; mark(); });
on('death', () => { S.deaths++; writeMeta({ deaths: S.deaths }); mark(); });
on('jewel', (it) => { S.jewels++; if (it && it.rar >= 4) S.legendaries++; mark(); });
on('salvage', () => { S.salvaged++; mark(); });
on('reforge', () => { S.reforged++; mark(); });
on('instanceClear', (d) => {
  d = d || {}; const id = d.id || 'delve', tier = d.tier || 0;
  S.delves[id] = Math.max(S.delves[id] || 0, tier + 1); S.delveClears++; S.delveTier = Math.max(S.delveTier, tier);
  if (d.time > 0 && d.time < 300) S.delveFast = 1;
  mark();
});
on('arenaWave', (d) => { if (d && d.wave > S.arenaWave) S.arenaWave = d.wave; mark(); });
for (const ev of ['questDone', 'questStage', 'discover', 'levelUp', 'skillUp', 'perk', 'chest', 'bookRead', 'studied', 'met', 'loot']) on(ev, mark);

on('tick', (dt) => {
  S.time += dt;
  const P = G.player;
  if (hasPos && !G.instance) { const d = Math.hypot(P.pos.x - px, P.pos.z - pz); if (d < 3) S.dist += d; }   // a bigger jump is a teleport, not a walk
  px = P.pos.x; pz = P.pos.z; hasPos = true;
  slowT += dt; if (slowT > 2) { slowT = 0; dirty = true; }
});
// Gold is counted by watching the purse, since shops and trainers move coin without an event.
on('frame', (dt) => {
  if (!G.running || !G.player) return;
  if (lastGold !== null && G.gold !== lastGold) { const d = G.gold - lastGold; if (d > 0) S.goldEarned += d; else S.goldSpent -= d; dirty = true; }
  lastGold = G.gold; if (G.gold > S.maxGold) S.maxGold = G.gold;
  checkT -= dt;
  if (dirty && checkT <= 0) { dirty = false; checkT = 0.3; check(); }
});

// ---------------------------------------------------------------- HUD title
let titleEl = null, shownTitle = null;
registerHud(() => {
  const t = currentTitle(); if (t === shownTitle) return; shownTitle = t;
  if (!titleEl) { titleEl = document.createElement('div'); titleEl.id = 'hud-title'; const row = document.getElementById('xprow'); row.parentNode.insertBefore(titleEl, row.nextSibling); }
  titleEl.textContent = t; titleEl.style.display = t ? '' : 'none';
});

// ---------------------------------------------------------------- journal tab
let viewCat = 'story';
const fmt = (n) => Math.round(n).toLocaleString('en-US');
function deedHTML(d) {
  const g = goalsOf(d), t = tierOf(d), done = t >= g.length;
  if (d.hidden && !t) return `<div class="deed hid"><div class="di">?</div><div class="db"><div class="dn">A feat not yet performed</div><div class="dd dim">Some deeds are only written down once they are done.</div></div><div class="dp">${ptsOf(d, 1)}</div></div>`;
  const goal = g[Math.min(t, g.length - 1)], v = Math.min(d.val(), goal), prev = 0;
  const pips = g.length > 1 ? `<span class="pips">${g.map((_, i) => `<i class="${i < t ? 'on' : ''}"></i>`).join('')}</span>` : '';
  const prog = done ? '' : goal > 1 ? `<div class="dbar"><div class="xpbar"><div style="width:${Math.round((v - prev) / (goal - prev) * 100)}%"></div></div><span>${fmt(v)} / ${fmt(goal)}</span></div>` : '';
  const pts = g.length > 1 ? `${g.map((_, i) => ptsOf(d, i + 1)).slice(0, t).reduce((a, b) => a + b, 0)}/${g.map((_, i) => ptsOf(d, i + 1)).reduce((a, b) => a + b, 0)}` : ptsOf(d, 1);
  return `<div class="deed ${done ? 'done' : t ? 'part' : ''}"><div class="di">${done ? '✓' : CATS[d.cat].icon}</div>
    <div class="db"><div class="dn">${esc(d.name)} ${pips}</div><div class="dd">${esc(d.desc.replace('{n}', fmt(goal)))}</div>${prog}${d.reward ? `<div class="dr">Reward: ${esc(rewardText(d.reward))}</div>` : ''}</div><div class="dp">${pts}</div></div>`;
}
function statsHTML() {
  const c = codex.counts(), h = Math.floor(S.time / 3600), m = Math.floor(S.time % 3600 / 60);
  const rows = [['Time played', `${h} h ${m} min`], ['Enemies slain', fmt(S.killsTotal)], ['Elites slain', fmt(S.elites)], ['Named foes defeated', `${bossesDown()} / ${bossList().length}`],
    ['Damage dealt', fmt(S.dmgDealt)], ['Damage taken', fmt(S.dmgTaken)], ['Highest hit', fmt(S.maxHit)], ['Critical hits', fmt(S.crits)],
    ['Attacks parried', fmt(S.parries)], ['Sidesteps', fmt(S.dodges)], ['Deaths', fmt(S.deaths)], ['Potions drunk', fmt(S.potions)],
    ['Gold earned', fmt(S.goldEarned)], ['Gold spent', fmt(S.goldSpent)], ['Most gold carried', fmt(S.maxGold)], ['Distance walked', `${(S.dist / 1000).toFixed(2)} km`],
    ['Places found', `${places()} / ${placeTotal()}`], ['Chests opened', `${chests()} / ${CHESTS.length}`], ['Quests done', `${qDone()} / ${qTotal()}`], ['Bounties paid', fmt(S.bounties)],
    ['World events', fmt(S.eventsTotal)], ['Spells and powers used', fmt(S.casts)], ['Shouts', fmt(S.shouts)], ['Journeys by map', fmt(S.travels)],
    ['Jewelry found', fmt(S.jewels)], ['Writings read', `${c.books} / ${c.bookTotal}`], ['Creatures studied', `${c.studied} / ${c.beastTotal}`], ['Delves cleared', fmt(S.delveClears)]];
  const kills = Object.keys(S.kills).filter(t => ENEMIES[t]).sort((a, b) => S.kills[b] - S.kills[a]);
  return `<h3>Statistics</h3><div class="stats">${rows.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</div>
    <h3>Kills by kind</h3>${kills.length ? `<div class="stats">${kills.map(t => `<span>${esc(ENEMIES[t].name)} <b>${fmt(S.kills[t])}</b></span>`).join('')}</div>` : '<p class="dim">Nothing has died by your hand yet.</p>'}`;
}
function deedsHTML() {
  const p = points(), mp = maxPoints(), ts = titles();
  let list = '';
  for (const c in CATS) {
    const ds = DEEDS.filter(d => d.cat === c && listed(d)); if (!ds.length) continue;
    let got = 0, all = 0; for (const d of ds) { all += goalsOf(d).length; got += Math.min(tierOf(d), goalsOf(d).length); }
    list += `<button class="skill ${viewCat === c ? 'on' : ''}" data-act="deedCat" data-arg="${c}" style="--c:${got >= all ? '#e8c46a' : '#b8a888'}"><span class="sn">${CATS[c].icon} ${CATS[c].name}</span><span class="sl">${got}/${all}</span><span class="sb"><span style="width:${got / all * 100}%"></span></span></button>`;
  }
  list += `<button class="skill ${viewCat === 'stats' ? 'on' : ''}" data-act="deedCat" data-arg="stats" style="--c:#9ab8d8"><span class="sn">▤ Statistics</span><span class="sl"></span></button>`;
  const body = viewCat === 'stats' ? statsHTML() : `<h3>${CATS[viewCat].name}</h3>` + DEEDS.filter(d => d.cat === viewCat && listed(d)).sort((a, b) => complete(b) - complete(a)).map(deedHTML).join('');
  const titleRow = ts.length ? `<div class="titles"><span class="dim small">Title</span><button class="mini ${currentTitle() ? '' : 'on'}" data-act="deedTitle" data-arg="">None</button>${ts.map(t => `<button class="mini ${A.title === t.id ? 'on' : ''}" data-act="deedTitle" data-arg="${t.id}">${esc(t.title)}</button>`).join('')}</div>`
    : '<div class="titles"><span class="dim small">Titles are earned from the greatest deeds, and shown under your level.</span></div>';
  return `<div class="skhead deedhead"><div><b>Deeds</b> <span class="dim small">${p} / ${mp} points</span><div class="xpbar"><div style="width:${mp ? p / mp * 100 : 0}%"></div></div></div>${titleRow}<div class="pts">Points <b>${p}</b></div></div>
    <div class="skwrap"><div class="sklist">${list}</div><div class="deedlist">${body}</div></div>`;
}
registerTab({ id: 'deeds', label: 'Deeds', key: 'O', html: deedsHTML });
registerAction('deedCat', (c) => { viewCat = c; refreshPanel(); });
registerAction('deedTitle', (id) => { A.title = id || null; A.noTitle = !id; shownTitle = null; refreshPanel(); });
// O opens Deeds and L opens the Codex, like the built-in journal keys
addEventListener('keydown', (e) => {
  const tab = { KeyO: 'deeds', KeyL: 'codex' }[e.code];
  if (!tab || e.repeat || !G.running || !G.player || G.player.dead || (G.ui && G.ui !== 'journal')) return;
  openJournal(tab);
});

// ---------------------------------------------------------------- persistence
function reset() { clearToasts(); parryT.length = killT.length = 0; lastGold = G.gold; hasPos = false; hurtN = 0; shownTitle = null; dirty = true; checkT = 0; }
on('save', (d) => { d.deeds = A; });
on('load', (d) => {
  const old = !d.deeds;
  A = fresh(); if (d.deeds) { const c = JSON.parse(JSON.stringify(d.deeds)); A.earned = c.earned || {}; A.feats = c.feats || {}; A.title = c.title || null; A.noTitle = !!c.noTitle; Object.assign(A.S, c.S); }
  S = A.S; S.deaths = Math.max(S.deaths, readMeta().deaths || 0);
  for (const id in A.earned) if (!byId[id]) delete A.earned[id];
  reset();
  if (old) {
    // a save from before deeds existed: rebuild what the save itself can prove, and credit it without fanfare
    for (const t of bossList()) if (G.flags.killed[ENEMIES[t].unique]) { S.kills[t] = 1; S.killsTotal++; }
    const rn = G.flags.renown || 0; S.bounties = Math.max(0, rn - (G.quests.warlord && G.quests.warlord.done ? 2 : 0));
    S.maxGold = G.gold; if (G.runes.weapon || G.runes.armor) S.rune = 1;
    S.temper = Object.values(G.upg.w || {}).concat(Object.values(G.upg.a || {})).reduce((a, b) => a + b, 0);
    quiet = true; quietN = quietP = 0; check(); quiet = false;
    if (quietN) notify(`${quietN} deed${quietN === 1 ? '' : 's'} recognised from your earlier travels (+${quietP} points). See Deeds [O].`, 'gold');
  }
  recalc();
});
on('newGame', () => { A = fresh(); S = A.S; writeMeta({ deaths: 0 }); reset(); recalc(); });

export const deeds = { get state() { return A; }, DEEDS, CATS, check, points, maxPoints, titles, currentTitle, goalsOf, rewardText };
(G.prog || (G.prog = {})).deeds = deeds;
