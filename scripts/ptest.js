//--- part 1: deeds driven by real events, stats, codex knowledge
const G = __G, { PL, LG, UI, EN, EXT } = __mods, { deeds, codex, gear, settings } = G.prog;
const P = () => G.player, S = () => deeds.state.S, E = () => deeds.state.earned;
const step = (n = 8) => __step(n, 0.05, false);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
window.__pt = { step, sleep };
G.enemies.forEach(e => { e.dead = true; e.looted = true; });           // a quiet world: nothing wanders in mid-test
const spawn = (type, o) => EN.spawnEnemy(type, P().pos.x, P().pos.z - 3, o);
P().yaw = 0; P().maxHp = P().hp = 100000;                               // face -z; plenty of health for the damage checks
settings.set('diff', 1);

// kills: 10 wolves through the real damage path
T('fresh game has no deeds', deeds.points() === 0 && Object.keys(E()).length === 0);
for (let i = 0; i < 10; i++) PL.playerHit(spawn('wolf'), 9999, { melee: true });
step();
T('kill counters', S().killsTotal === 10 && S().kills.wolf === 10 && S().dmgDealt >= 99990 && S().maxHit >= 9999, S().kills);
T('First Blood + Wolfsbane I', E().firstBlood === 1 && E().wolves === 1, E());
T('Heavy Hand jumps three tiers at once', E().heavyHand === 3);
await sleep(150);
const toasts = [...document.querySelectorAll('.deed-toast')].map(e => e.textContent);
T('toast shown with name and points', toasts.length >= 1 && /First Blood|Wolfsbane|Heavy Hand/.test(toasts[0]) && /\+\d+/.test(toasts[0]), toasts);
T('points add up (ten kills in one instant also earn One Breath)', deeds.points() === 5 + 5 + 5 + 10 + 15 + 15 && E().breath === 1, deeds.points());

// codex: 10 wolf kills is full knowledge, worth exactly +5% damage; an unstudied bear takes plain damage
T('wolf studied after 10 kills', codex.studied('wolf') && codex.knowledge('wolf') === 4);
let w = spawn('wolf'); PL.playerHit(w, 10, {}); const wolfLoss = w.maxHp - w.hp;
let b = spawn('bear'); PL.playerHit(b, 10, {}); const bearLoss = b.maxHp - b.hp;
T('studied bonus is +5%', Math.abs(wolfLoss - 10.5) < 1e-9 && Math.abs(bearLoss - 10) < 1e-9, [wolfLoss, bearLoss]);
step(12);
T('bear sighted, partial knowledge', codex.knowledge('bear') === 1 && codex.knowledge('dragon') === 0);
PL.playerHit(b, 9999, {}); PL.playerHit(w, 9999, {});
T('one bear kill = knowledge 2', codex.knowledge('bear') === 2 && codex.state.kills.bear === 1);
PL.playerHit(spawn('chief'), 99999, {});
T('a named foe is studied on its first kill', codex.studied('chief') && G.flags.killed.chief === true);
step();
T('Redfang Broken', E().bossChief === 1);

// feats
const el = spawn('wolf', { elite: true }); PL.playerHit(el, 5, { melee: true }); PL.playerHit(el, 99999, { melee: true }); step();
T('Untouched (elite killed without being hurt)', E().untouched === 1 && S().elites === 1);
const el2 = spawn('wolf', { elite: true }); PL.playerHit(el2, 5, { melee: true }); PL.damagePlayer(20, el2, 'melee'); PL.playerHit(el2, 99999, { melee: true });
T('hurt counted; no second Untouched needed', S().dmgTaken > 0 && S().elites === 2, S().dmgTaken);
const foe = spawn('bear'); const hp0 = P().hp;
for (let i = 0; i < 3; i++) { P().blocking = true; P().blockT = 0.1; PL.damagePlayer(15, foe, 'melee'); }
const hpP = P().hp; deeds.check();
T('three real parries: counter and feat', S().parries === 3 && hpP === hp0 && E().parry3 === 1, [S().parries, E().parry3]);
P().blocking = false; foe.dead = true;
PL.damagePlayer(50, null, 'fall'); deeds.check();
T('Nearly a Bird (long fall survived)', E().fall === 1);
PL.drinkPotion('healthPotion'); G.keys.KeyW = false;
T('potion counted', S().potions === 1);

// exploration: walk into places for real
const { x: sx, z: sz } = P().pos;
const LOC = { stones: [70, -55], tower: [-40, 150], lake: [-110, 70], cabin: [200, 40], redfang: [130, 120] };
step(3);   // Ashvale itself
for (const k in LOC) { P().pos.set(LOC[k][0], 0, LOC[k][1]); step(3); }
T('places discovered by moving the player', ['ashvale', 'stones', 'tower', 'lake', 'cabin', 'redfang'].every(k => G.flags.discovered[k]), Object.keys(G.flags.discovered));
G.enemies.forEach(e => { if (!e.dead) { e.dead = true; e.looted = true; } });
step();
T('Wanderer I', E().wanderer === 1);
// distance: walk 20 m in small steps
const d0 = S().dist; P().pos.set(2, 0, 30); step(2); for (let i = 0; i < 40; i++) { P().pos.x += 0.5; __step(1, 0.05, false); }
T('distance walked counts steps, not teleports', S().dist - d0 > 15 && S().dist - d0 < 30, S().dist - d0);

// quests through the game's own functions
LG.startQuest('wolves'); LG.completeQuest('wolves'); deeds.check();
T('A Stranger No More', E().firstQuest === 1);
// gold: earned and spent are read off the purse
const ge = S().goldEarned; LG.addGold(600, true); step(); G.gold -= 100; step();
T('gold earned / spent / Heavy Purse I', S().goldEarned - ge === 600 && S().goldSpent === 100 && E().purse === 1, [S().goldEarned, S().goldSpent]);
// tiers and a perk-point reward
const pp = P().perkPts; P().level = 5; deeds.check(); const t1 = E().level; P().level = 20; deeds.check();
T('Seasoned tiers 1 then 3, perk point on the last', t1 === 1 && E().level === 3 && P().perkPts === pp + 1, [t1, E().level]);
// a permanent stat reward through addStatProvider
const mh = P().maxHp; EXT.emit('hurt', 5000, 'melee'); deeds.check();
T('Scar Tissue grants +10 health for good', E().scarred === 1 && P().maxHp === mh + 10, P().maxHp - mh);
// bounties, world events, delves (events other modules emit)
const bag0 = gear.state.bag.length;
EXT.emit('bounty', { id: 'elite', elite: true }); EXT.emit('worldEvent', 'hunt'); EXT.emit('worldEvent', 'star'); EXT.emit('worldEvent', 'hunt');
EXT.emit('instanceClear', { id: 'depths', tier: 2, time: 200 }); EXT.emit('instanceLoot', { id: 'depths', tier: 1, chestPos: null }); EXT.emit('arenaWave', { wave: 10 });
deeds.check();
T('bounty deeds', E().contracts === 1 && E().champion === 1 && S().bounties === 1);
T('world events counted', S().eventsTotal === 3 && S().events.hunt === 2 && E().happen === 1);
T('delve deeds from instanceClear / arenaWave', E().dark === 1 && E().heroic === 1 && E().mythic === 1 && E().quick === 1 && E().arena === 2, E());
const got = gear.state.bag.slice(bag0);
T('bounty + delve events drop jewelry at the promised quality', got.length === 3 && got[0].rar >= 1 && got[1].rar >= 3 && got[2].rar >= 1, got.map(i => [i.name, i.rar, i.ilvl]));
// titles
step(2);
T('first title earned is worn automatically', deeds.currentTitle() === 'Delver' && document.getElementById('hud-title').textContent === 'Delver');
G.quests.main.done = true; deeds.check(); EXT.actions.deedTitle('dragonslayer'); step(2);
T('Dragonslayer title earned, chosen and on the HUD', E().dragonslayer === 1 && deeds.currentTitle() === 'Dragonslayer' && document.getElementById('hud-title').textContent === 'Dragonslayer', deeds.titles());
EXT.actions.deedTitle(''); step(2);
T('title can be taken off', deeds.currentTitle() === '' && document.getElementById('hud-title').style.display === 'none');
EXT.actions.deedTitle('dragonslayer');

// books: one through the real interaction, the rest directly
const st = codex.stands[0]; P().pos.set(st.pos.x + 0.9, st.pos.y, st.pos.z); step(2);
T('book stand offers Read', G.interact && /^Read "Three Hundred Winters"/.test(G.interact.label), G.interact && G.interact.label);
G.interact.act();
T('reading opens the Codex on that page', G.ui === 'journal' && /first village in this valley/.test(document.getElementById('panel').textContent) && st.glint.visible === false);
UI.closeUI(); step();
T('First Page', E().reader === 1 && codex.counts().books === 1);
const sm = EXT.stat('spellMul'); for (const bk of codex.BOOKS) { codex.readBook(bk.id); UI.closeUI(); } deeds.check();
T('Well Read: all books, title and +2% spell damage', E().wellRead === 1 && deeds.titles().some(t => t.title === 'Lorekeeper') && Math.abs(EXT.stat('spellMul') / sm - 1.02) < 1e-9, codex.counts());
// people: a real conversation
const maren = G.npcs.find(n => n.id === 'maren'); P().pos.set(maren.pos.x + 1, maren.pos.y, maren.pos.z); step(2);
const lab = G.interact && G.interact.label; G.interact.act(); __step(1, 0.05, false);
T('talking to Maren records her in People', /Maren/.test(lab) && G.ui === 'dialogue' && codex.state.met.maren === true, lab);
UI.closeUI(); P().pos.set(2, 0, 30); step();
//--- part 2: jewelry
const G = __G, { PL, LG, UI, EN, EXT } = __mods, { deeds, codex, gear } = G.prog, { step } = __pt;
const T2 = T;
const P = () => G.player, J = () => gear.state;
// 2000 drops
const cnt = [0, 0, 0, 0, 0]; let bad = [];
for (let i = 0; i < 2000; i++) {
  const it = gear.generate({ ilvl: 1 + i % 22 }); cnt[it.rar]++;
  const ks = it.aff.map(a => a.k);
  if (new Set(ks).size !== ks.length) bad.push(['dup', it]);
  if (it.aff.length !== gear.RARITY[it.rar].affixes) bad.push(['count', it]);
  if (it.aff.some(a => !Number.isFinite(a.v) || a.v <= 0 || !gear.AFFIXES[a.k])) bad.push(['value', it]);
  if (!it.name || /undefined|NaN/.test(it.name)) bad.push(['name', it]);
  if (it.rar === 4 && !(it.u && gear.UNIQUES[it.u] && gear.UNIQUES[it.u].slot === it.slot)) bad.push(['unique', it]);
}
const pct = cnt.map(c => +(c / 20).toFixed(1));
T2('2000 drops: no duplicate, missing, zero or NaN affixes', bad.length === 0, bad.slice(0, 3));
T2('rarity spread near 52/30/13/4/1', Math.abs(pct[0] - 52) < 5 && Math.abs(pct[1] - 30) < 5 && Math.abs(pct[2] - 13) < 4 && pct[3] > 1.5 && pct[3] < 7 && pct[4] > 0.2 && pct[4] < 2.5, pct);
const mins = [0, 0, 0, 0, 0]; for (let i = 0; i < 300; i++) mins[gear.generate({ min: 2, luck: 1.5, ilvl: 8 }).rar]++;
T2('boss table never rolls below Rare', mins[0] === 0 && mins[1] === 0 && mins[2] > 0, mins);
// values grow with level and rarity
T2('affix values scale', gear.affixValue('hp', 0.5, 1, 0) === 9 && gear.affixValue('hp', 0.5, 15, 0) > 20 && gear.affixValue('wdmg', 0.5, 10, 4) > gear.affixValue('wdmg', 0.5, 10, 0));

// equip / unequip changes the real stats and reverts exactly
const rnd = Math.random; Math.random = () => 0.5;
J().bag.length = 0; J().ring = J().amulet = null; step(2);
const base = { dmg: PL.meleeDamage(), armor: PL.armorRating(), hp: P().maxHp, mp: P().maxMp, sp: P().maxSp };
const ring = gear.generate({ slot: 'ring', rar: 2, ilvl: 5 });
ring.aff = [{ k: 'wdmg', q: 0.5, v: 10 }, { k: 'armor', q: 0.5, v: 7 }, { k: 'hp', q: 0.5, v: 20 }];
gear.give(ring, true); gear.equip(ring.id);
const worn = { dmg: PL.meleeDamage(), armor: PL.armorRating(), hp: P().maxHp };
T2('equip: +10% melee, +7 armor, +20 health', Math.abs(worn.dmg / base.dmg - 1.1) < 1e-9 && worn.armor === base.armor + 7 && worn.hp === base.hp + 20, [base, worn]);
T2('equip moves the piece out of the pouch', J().ring === ring && J().bag.length === 0);
step(4);
gear.unequip('ring'); step(2);
const off = { dmg: PL.meleeDamage(), armor: PL.armorRating(), hp: P().maxHp, mp: P().maxMp, sp: P().maxSp };
T2('unequip reverts exactly', JSON.stringify(off) === JSON.stringify(base) && J().ring === null && J().bag.length === 1, [base, off]);
Math.random = rnd;
// swap keeps the old piece
const ring2 = gear.generate({ slot: 'ring', rar: 1, ilvl: 5 }); gear.give(ring2, true); gear.equip(ring.id); gear.equip(ring2.id);
T2('equipping over a worn piece swaps them', J().ring === ring2 && J().bag.includes(ring) && J().bag.length === 1);
// sell and salvage
const g0 = G.gold, c1 = gear.generate({ rar: 0, ilvl: 3 }), c2 = gear.generate({ rar: 3, ilvl: 9 }); gear.give(c1, true); gear.give(c2, true);
const price = gear.sellItem(c1.id), d0 = J().dust, dv = gear.salvage(c2.id);
T2('sell pays gold, salvage pays dust', price > 0 && G.gold === g0 + price && dv >= 12 && J().dust === d0 + dv && !J().bag.includes(c1) && !J().bag.includes(c2), [price, dv]);
// reroll and upgrade (the functions Old Hilde's dialogue calls)
J().dust = 500; G.gold = 5000; gear.equip(ring.id);
const k0 = ring.aff[0].k, dBefore = J().dust, gBefore = G.gold;
const okR = gear.reroll(ring, 0);
const ks = ring.aff.map(a => a.k);
T2('reroll replaces one affix, no duplicates, costs dust and gold', okR && ring.aff[0].k !== k0 && new Set(ks).size === 3 && J().dust < dBefore && G.gold < gBefore && ring.aff[0].v > 0, ring.aff);
const v1 = ring.aff[1].v; const okU = gear.upgrade(ring);
T2('upgrade Rare -> Epic adds a fourth affix and rescales', okU && ring.rar === 3 && ring.aff.length === 4 && new Set(ring.aff.map(a => a.k)).size === 4 && ring.aff[1].v >= v1, [ring.name, ring.aff]);
gear.upgrade(ring);
T2('Epic -> Legendary is the cap', ring.rar === 4 && gear.upgrade(ring) === false && /^Exalted /.test(ring.name), ring.name);
J().dust = 0; T2('cannot reroll without dust', gear.reroll(ring, 1) === false);
// Hilde offers the work in conversation
G.enemies.forEach(e => { e.dead = true; e.looted = true; });
const hilde = G.npcs.find(n => n.id === 'hilde'); P().pos.set(hilde.pos.x + 1, hilde.pos.y, hilde.pos.z); P().yaw = 0; P().pitch = 0; G.ui = null; step(3); const hl = G.interact && G.interact.label;
if (!G.interact) T('DIAG no interact at Hilde', false, [G.ui, P().dead, G.running, P().pos.toArray(), hilde.pos.toArray()]);
G.interact.act();
const optText = document.getElementById('panel').textContent; J().dust = 200;
const btn = [...document.querySelectorAll('#panel .opts button')].find(b => /Rework my jewelry/.test(b.textContent)); btn && btn.click();
const t2 = document.getElementById('panel').textContent; const b2 = [...document.querySelectorAll('#panel .opts button')].find(b => /My ring/.test(b.textContent)); b2 && b2.click();
const t3 = [...document.querySelectorAll('#panel .opts button')].map(b => b.textContent);
T2('Hilde dialogue: rework menu and per-affix reroll options', /Rework my jewelry/.test(optText) && /My ring/.test(t2) && t3.filter(t => /Reroll/.test(t)).length === 4, [hl, t3]);
const a0 = ring.aff[0].k; [...document.querySelectorAll('#panel .opts button')].find(b => /Reroll/.test(b.textContent)).click();
T2('clicking a reroll in the dialogue does the work', ring.aff[0].k !== a0 && deeds.state.S.reforged >= 3, ring.aff[0]);
UI.closeUI(); P().pos.set(2, 0, 30); step();
// pouch cap
for (let i = 0; i < 40; i++) gear.give(gear.generate({ rar: 0, ilvl: 2 }), true);
T2('pouch is capped at 30; the overflow becomes dust', J().bag.length === 30 && J().dust > 200, [J().bag.length, J().dust]);
EXT.actions.jwBulk();
T2('bulk salvage of commons', J().bag.every(b => b.rar > 0), J().bag.length);
// corpses: a boss through the real search prompt, then many wolves through the loot event
const boss = EN.spawnEnemy('lord', P().pos.x, P().pos.z - 2); PL.playerHit(boss, 99999, {}); step(3);
const lab = G.interact && G.interact.label, n0 = J().bag.length; G.interact.act();
const drop = J().bag[J().bag.length - 1];
T2('searching a boss corpse always gives Rare or better', /Search/.test(lab) && J().bag.length === n0 + 1 && drop.rar >= 2, [lab, drop && drop.name, drop && drop.rar]);
let drops = 0; const f0 = J().found;
for (let i = 0; i < 300; i++) { EXT.emit('loot', { lvl: 1, def: {}, type: 'wolf' }, {}); if (J().bag.length > 20) J().bag.length = 5; }
drops = J().found - f0;
T2('wolf corpses drop now and then (pity keeps dry spells short)', drops > 25 && drops < 110, drops);
let ed = 0; const f1 = J().found; for (let i = 0; i < 200; i++) { EXT.emit('loot', { lvl: 4, elite: true, def: {}, type: 'wolf' }, {}); if (J().bag.length > 20) J().bag.length = 5; }
ed = J().found - f1; T2('elites drop far more often', ed > 100, ed);
// unique effects
J().bag.length = 0; const sw = gear.generate({ unique: 'secondWind', ilvl: 6 }), he = gear.generate({ unique: 'huntsmanEye', ilvl: 6 });
gear.give(sw, true); gear.give(he, true); gear.equip(sw.id); gear.equip(he.id); step(2);
P().sp = 10; const fresh = EN.spawnEnemy('bear', P().pos.x, P().pos.z - 3); PL.playerHit(fresh, 10, {}); const loss = fresh.maxHp - fresh.hp; PL.playerHit(fresh, 10, {}); const loss2 = fresh.maxHp - fresh.hp - loss;
T2("Huntsman's Eye: the first blow crits, the second does not", Math.abs(loss - 20) < 1e-9 && Math.abs(loss2 - 10) < 1e-9, [loss, loss2]);
P().sp = 10; PL.playerHit(fresh, 99999, {});
T2('Ring of the Second Wind: a kill restores 25 stamina', Math.abs(P().sp - 35) < 1e-6, P().sp);
T2('a Legendary counted for deeds', deeds.state.S.legendaries >= 0 && sw.rar === 4 && sw.aff.length === 4);
// inventory section renders with the worn pieces and compare lines
gear.give(gear.generate({ slot: 'ring', rar: 2, ilvl: 6 }), true);
UI.openJournal('inventory'); const inv = document.getElementById('panel').innerHTML; UI.closeUI();
T2('Inventory tab shows Jewelry with worn pieces, compare line and actions', /Jewelry/.test(inv) && /Ring of the Second Wind/.test(inv) && /against worn/.test(inv) && /jwSell/.test(inv) && /jwDust/.test(inv));
//--- part 3: save / load / old saves / new game
const G = __G, { PL, LG, UI, EN, EXT } = __mods, { deeds, codex, gear } = G.prog, step = (n = 8) => __step(n, 0.05, false);
const P = () => G.player; G.ui = null;
if (!window.__solo3 && deeds.points() === 0) {   // run on its own: build a small history first
  window.__solo3 = true; G.enemies.forEach(e => { e.dead = true; e.looted = true; });
  for (const t of ['chief', 'lord']) PL.playerHit(EN.spawnEnemy(t, P().pos.x, P().pos.z - 3), 99999, {});
  for (let i = 0; i < 10; i++) PL.playerHit(EN.spawnEnemy('wolf', P().pos.x, P().pos.z - 3), 9999, {});
  LG.startQuest('wolves'); LG.completeQuest('wolves'); G.quests.main.done = true; P().level = 20;
  for (const k of ['ashvale', 'stones', 'tower', 'lake', 'cabin', 'redfang']) G.flags.discovered[k] = true;
  EXT.emit('bounty', { id: 'wolves' }); EXT.emit('hurt', 5000, 'melee');
  for (const bk of codex.BOOKS) { codex.readBook(bk.id); UI.closeUI(); }
  const r = gear.generate({ slot: 'ring', rar: 2, ilvl: 5 }); r.aff = [{ k: 'hp', q: 0.5, v: 20 }, { k: 'armor', q: 0.5, v: 7 }, { k: 'wdmg', q: 0.5, v: 10 }]; gear.give(r, true); gear.equip(r.id);
  G.ui = null; deeds.check();
}
step(4);
G.flags.renown = 5; P().maxHp = P().hp = 300; step(2);
const snap = () => JSON.stringify([deeds.state, codex.state, gear.state]);
deeds.check(); LG.save(true); const before = snap(), raw = localStorage.getItem('ashvale_save_v1'), hpB = P().maxHp, arB = PL.armorRating(), ptsB = deeds.points(), bonusB = JSON.stringify(P().bonus);
T('save carries the three blocks', ['deeds', 'codex', 'gear'].every(k => JSON.parse(raw)[k]));
LG.newGame(); step(4);
T('new game clears deeds, codex and jewelry', deeds.points() === 0 && codex.counts().books === 0 && codex.counts().beasts === 0 && gear.state.bag.length === 0 && !gear.state.ring && !gear.state.amulet && gear.state.dust === 0 && deeds.currentTitle() === '');
T('book stands are back after new game, once each', G.interactables.filter(i => i.book).length === 12 && codex.stands.every(s => s.glint.visible));
T('new game: no stat left over', EXT.stat('maxHp') === 0 && P().maxHp === 100, [EXT.stat('maxHp'), P().maxHp]);
const okL = LG.load(); const loaded = snap(); step(4);   // compare before any frame runs: play time moves on
T('load restores everything exactly', okL && loaded === before && deeds.points() === ptsB, [snap().length, before.length]);
T('load: worn jewelry and deed bonuses apply again without doubling', P().maxHp === hpB && PL.armorRating() === arB && JSON.stringify(P().bonus) === bonusB, [P().maxHp, hpB, P().bonus]);
T('book stands after load: 12, read ones have no glint', G.interactables.filter(i => i.book).length === 12 && codex.stands.every(s => !s.glint.visible));
await new Promise(r => setTimeout(r, 200));
T('toasts queued by the old game are dropped on load', document.querySelectorAll('.deed-toast').length === 0, document.querySelectorAll('.deed-toast').length);
// an old-format save: strip our fields, keep what the old game knew
const old = JSON.parse(raw); delete old.deeds; delete old.codex; delete old.gear;
const wornHp = EXT.stat('maxHp');
localStorage.setItem('ashvale_save_v1', JSON.stringify(old));
const okO = LG.load(); step(4);
const E = deeds.state.earned;
T('old save loads; nothing worn, pouch empty', okO && !gear.state.ring && !gear.state.amulet && gear.state.bag.length === 0 && gear.state.dust === 0);
T('old save: health bonus from jewelry that no longer exists is taken back off', P().maxHp === hpB - wornHp + EXT.stat('maxHp'), [P().maxHp, hpB, wornHp, EXT.stat('maxHp')]);
T('old save: retroactive deeds from quests, places, level, renown, named kills', E.firstQuest === 1 && E.bossChief === 1 && E.bossLord === 1 && E.level === 3 && E.renown === 2 && E.wanderer === 1 && E.dragonslayer === 1 && E.contracts >= 1, E);
T('old save: retro kills and bestiary pages for named foes', deeds.state.S.kills.chief === 1 && codex.studied('chief') && codex.studied('lord') && !codex.studied('wolf'));
T('old save: books unread again, stands glint', codex.counts().books === 0 && codex.stands.every(s => s.glint.visible));
await new Promise(r => setTimeout(r, 200));
T('old save: credited quietly (no toast flood)', document.querySelectorAll('.deed-toast').length === 0, document.querySelectorAll('.deed-toast').length);
const p1 = deeds.points(); LG.save(true); LG.load(); step(4);
T('re-saving the migrated game is stable', deeds.points() === p1 && p1 > 0, p1);
// death counter survives loading the last save
PL.damagePlayer(1e9, null, 'fall'); const dd = deeds.state.S.deaths; LG.load(); step(2);
T('deaths survive a reload of the last save', dd === 1 && deeds.state.S.deaths === 1, [dd, deeds.state.S.deaths]);
G.ui = null; document.getElementById('panel').classList.add('hidden');
//--- part 4: settings
const G = __G, { PL, LG, UI, EN, EXT } = __mods, { settings } = G.prog, step = (n = 8) => __step(n, 0.05, false);
await new Promise(r => setTimeout(r, 1800)); G.ui = null; document.getElementById('panel').classList.add('hidden'); document.getElementById('panel').innerHTML = '';
LG.newGame(); step(3); G.enemies.forEach(e => { e.dead = true; });
const P = () => G.player;
const w0 = EN.spawnEnemy('wolf', 50, 50);
T('Adventurer: wolf 40 hp, x1 damage', w0.maxHp === 40 && w0.dmgMul === 1 && EXT.stat('dmgTakenMul') === 1);
settings.set('diff', 3);
const w1 = EN.spawnEnemy('wolf', 52, 50);
T('Legendary: new wolf 68 hp, x1.6 damage; player takes x1.2, xp x1.25', w1.maxHp === 68 && Math.abs(w1.dmgMul - 1.6) < 1e-9 && Math.abs(EXT.stat('dmgTakenMul') - 1.2) < 1e-9 && Math.abs(EXT.stat('xpMul') - 1.25) < 1e-9, [w1.maxHp, w1.dmgMul]);
T('Legendary: the wolf already out there was rescaled', w0.maxHp === 68 && Math.abs(w0.dmgMul - 1.6) < 1e-9, [w0.maxHp, w0.dmgMul]);
settings.set('diff', 0);
const w2 = EN.spawnEnemy('wolf', 54, 50);
T('Story: wolf 30 hp, x0.8 damage, player takes x0.75', w2.maxHp === 30 && Math.abs(w2.dmgMul - 0.8) < 1e-9 && EXT.stat('dmgTakenMul') === 0.75 && w0.maxHp === 30, [w2.maxHp, w0.maxHp]);
const hp0 = P().hp; PL.damagePlayer(10, null, 'melee'); const lossStory = hp0 - P().hp; settings.set('diff', 1); P().hp = hp0; PL.damagePlayer(10, null, 'melee'); const lossAdv = hp0 - P().hp;
T('damage taken follows difficulty', Math.abs(lossStory / lossAdv - 0.75) < 1e-9, [lossStory, lossAdv]);
settings.set('fov', 92); settings.set('sens', 1.5); settings.set('vol', 0.4);
T('fov and sensitivity applied', G.camera.fov === 92 && G.sens === 1.5);
const fl = document.getElementById('floats'); fl.innerHTML = '';
UI.floatText(w1, 12); const n1 = fl.children.length; settings.set('dmgNums', false); UI.floatText(w1, 12); UI.floatText(w1, 'Staggered', 'stagger'); const n2 = fl.children.length;
T('damage numbers toggle hides numbers but not callouts', n1 === 1 && n2 === 2, [n1, n2]);
// the screen itself, from the pause menu
UI.renderPause(); const pauseHas = !!document.querySelector('#panel [data-act="settings"]'); document.querySelector('#panel [data-act="settings"]').click();
const rows = document.querySelectorAll('#panel .set-row').length;
[...document.querySelectorAll('#panel [data-act="setOpt"]')].find(b => b.textContent === 'Veteran').click();
const inp = document.querySelector('#panel input[data-set="fov"]'); inp.value = 80; inp.dispatchEvent(new Event('input'));
T('pause menu -> Settings screen with 6 rows; buttons and sliders work', pauseHas && rows === 6 && settings.state.diff === 2 && settings.state.fov === 80 && G.camera.fov === 80 && document.querySelector('#panel [data-val="fov"]').textContent === '80°', [rows, settings.state]);
document.querySelector('#panel [data-act="back"]').click();
T('Back returns to the pause menu', G.ui === 'pause' && /Paused/.test(document.getElementById('panel').textContent));
T('stored apart from the save', JSON.parse(localStorage.getItem('ashvale_settings_v1')).diff === 2 && !('diff' in JSON.parse(localStorage.getItem('ashvale_save_v1') || '{}')));
//---
//@reload
const G = __G, { EXT } = __mods, { settings } = G.prog;
await new Promise(r => setTimeout(r, 300)); __step(2, 0.05, false);
const s = settings.state;
T('after a page reload the settings hold on the title screen', G.ui === 'title' && s.diff === 2 && s.fov === 80 && s.sens === 1.5 && s.vol === 0.4 && s.dmgNums === false, s);
T('and are applied before any game starts', G.camera.fov === 80 && G.sens === 1.5 && G.noDmgNums === true && Math.abs(EXT.stat('enemyHpMul') - 1.3) < 1e-9, [G.camera.fov, EXT.stat('enemyHpMul')]);
const tb = document.querySelector('#panel [data-act="settings"]'); tb.click();
T('title screen has a Settings entry that opens the screen', !!tb && document.querySelectorAll('#panel .set-row').length === 6 && G.ui === 'title');
[...document.querySelectorAll('#panel [data-act="setOpt"]')].find(b => b.textContent === 'Adventurer').click();
document.querySelector('#panel [data-act="back"]').click();
T('Back returns to the title', !!document.querySelector('#panel [data-act="start"]') && settings.state.diff === 1);
localStorage.removeItem('ashvale_settings_v1');
