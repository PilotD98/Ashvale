// The King Under the Root, end to end through real dialogue and interactables, on the Osric path
// (crown destroyed), with the defence failing once first, the paymaster caught, and the Hollow entered unseen.
async () => {
  fresh();
  const M = ST.main, H = () => Q('hollow');
  let ending = null; __mods.EXT.on('ending', (e) => { ending = e; });
  const inv = (id) => G.inv[id] || 0;
  // ---- entry through Maren is closed until the dragon is dead
  eq('maren no hook before dragon', talk('maren').some(o => /ground shook/.test(o)), false); closeAll();
  G.flags.killed.dragon = true;
  talk('maren'); pick(/ground shook/); pick(/I will look/); closeAll();
  eq('started', H(), { stage: 0, done: false });
  truthy('chapel watchers', G.enemies.filter(e => e.tag === 'chapelW').length === 3);
  // ---- stage 0: three clues at the chapel
  use('hcSatchel'); truthy('satchel text', /grey wax/.test(say())); closeAll(); eq('still 0 after one clue', H().stage, 0);
  use('hcAltar'); closeAll(); use('hcBell'); closeAll(); step(12);
  eq('stage 1 after clues', H().stage, 1); eq('letter', inv('sealedLetter'), 1);
  eq('clues hidden once read', usable('hcSatchel'), false);
  // ---- stage 1: Hilde reads the letter
  talk('hilde'); pick(/found this letter/); truthy('hilde reads', /third lock/.test(say())); pick(/Who\?/); closeAll();
  eq('stage 2', H().stage, 2); eq('watchers gone', G.enemies.filter(e => e.tag === 'chapelW' && !e.dead).length, 0);
  // ---- stage 2: Osric
  talk('osric'); pick(/Read this/); truthy('osric dragon-dead lore', /killed the last watcher/.test(say())); pick(/Guardian Stones/); pick(/I am going/);
  eq('stage 3', H().stage, 3);
  // ---- stage 3: defend. First let the stones fail.
  tp(70, -50); step(8); truthy('defend started', M.D.on);
  step(110); eq('wave 1 up', G.enemies.filter(e => e.tag === 'hcWave' && !e.dead).length, 5);
  truthy('chanters chant', G.enemies.filter(e => e.chant).every(e => e.state === 'chant'));
  const s0 = ST.live.stones; step(60); truthy('stones drain while chanters live', ST.live.stones < s0 - 3 && +ST.live.stones.toFixed(1));
  truthy('quest text shows wave', /wave 1\/3/.test(LG.questText('hollow')) && LG.questText('hollow'));
  ST.live.stones = 0.5; step(30);
  eq('fail: defence reset', [M.D.on, G.enemies.filter(e => e.tag === 'hcWave' && !e.dead).length, H().stage], [false, 0, 3]);
  // second attempt, done properly: chanters first
  tp(70, -50); step(300); truthy('defend restarted', M.D.on);
  for (let w = 1; w <= 3; w++) {
    for (let i = 0; i < 400 && ST.live.wave < w; i++) step(5);
    eq('wave ' + w + ' spawned', ST.live.wave, w);
    killAll(e => e.tag === 'hcWave' && e.chant); const before = ST.live.stones; step(30); eq('no drain without chanters ' + w, ST.live.stones, before);
    killAll(e => e.tag === 'hcWave'); step(10);
  }
  eq('stage 4', H().stage, 4); eq('orders', inv('cultOrders'), 1); eq('bonus flagged', SF().hcStonesBonus, true);
  // ---- stage 4: orders to Osric
  killAll(e => e.state === 'chase');
  talk('osric'); pick(/These orders/); truthy('osric mentions thornwick', /Thornwick Hollow/.test(say())); closeAll();
  eq('stage 5', H().stage, 5); eq('stone-warden boon', !!SF().boons.stoneWarden, true); truthy('armor from boon', __mods.EXT.stat('armor') >= 8);
  // ---- stages 5/6: the fork and the chase
  tp(4, 262); step(12); eq('stage 6', H().stage, 6);
  const r = G.enemies.find(e => e.type === 'runner'); truthy('runner spawned', !!r);
  const d0 = Math.hypot(r.pos.x + 152, r.pos.z - 224); step(90); const d1 = Math.hypot(r.pos.x + 152, r.pos.z - 224);
  truthy('runner runs for the hollow', d0 - d1 > 12 && Math.round(d0 - d1));
  truthy('timer text', /\d:\d\d/.test(LG.questText('hollow')) && LG.questText('hollow'));
  truthy('marker follows runner', LG.questTargets().some(t => t.id === 'hollow' && Math.hypot(t.x - r.pos.x, t.z - r.pos.z) < 2));
  EN.damageEnemy(r, 30); step(5); eq('runner keeps running when hit', r.state, 'return');
  EN.damageEnemy(r, 1e6); step(4);
  eq('stage 7 caught', [H().stage, SF().hcRunner, inv('hollowKey')], [7, 'caught', 1]);
  eq('no extra sentries when caught', G.enemies.filter(e => e.tag === 'hollowA').length, 0);
  // ---- stage 7: infiltration, unseen (cloaked)
  killAll(e => e.state === 'chase'); P().invisT = 9999; tp(-140, 226); step(60);
  truthy('token dulls sentries', G.enemies.filter(e => e.tag === 'hollowG' && !e.dead).every(e => e.def.aggro < 20));
  use('hcReliquary'); truthy('reliquary text', /Finger-bones/.test(say())); closeAll(); step(5); P().invisT = 0;
  eq('stage 8 unseen', [H().stage, !!SF().hcGhost, !!SF().hcSeen], [8, true, false]);
  // ---- stage 8: the choice
  for (const e of G.enemies) if (e.tag === 'hollowG') e.state = 'idle';
  talk('veyra'); truthy('veyra notes token', /Dunstan/.test(say())); truthy('veyra notes stealth', /did not hear you/.test(say()));
  pick(/Say it/); pick(/And the king/); eq('three ways', panelOpts().length, 3);
  pick(/stand with Osric/); pick(/gone between/);
  eq('stage 9 osric', [H().stage, SF().hcSide], [9, 'osric']); eq('veyra gone', !!G.npcs.find(n => n.id === 'veyra'), false);
  truthy('sentries roused', G.enemies.filter(e => e.tag === 'hollowG' && !e.dead).every(e => e.state === 'chase'));
  // ---- stage 9: Osric's gift, then gather
  killAll(e => e.state === 'chase');
  talk('osric'); pick(/I refused her/); truthy('osric owns the price', /needs a life/.test(say())); closeAll();
  eq('mantle', G.owned.armors.includes('wardenMantle'), true);
  eq('clapper not yet with brenna', talk('brenna').some(o => /river stone/.test(o)), false); closeAll();
  use('hcClapper'); eq('clapper', inv('bellClapper'), 1);
  LG.addItem('relic', 3, true); step(12); eq('still 9 without ore', H().stage, 9);
  truthy('gather text counts', /Ancient Relic 3\/3.*Iron Ore 0\/4/.test(LG.questText('hollow')) && LG.questText('hollow'));
  LG.addItem('ironOre', 4, true); step(12); eq('stage 10', H().stage, 10);
  // ---- stage 10: Brenna cages the stone (and refuses if something was spent meanwhile)
  LG.removeItem('ironOre', 2); talk('brenna'); pick(/river stone/); truthy('short if spent', /You are short/.test(say())); closeAll();
  LG.addItem('ironOre', 2, true); talk('brenna'); pick(/river stone/); pick(/Take the Caged/);
  eq('stage 11', [H().stage, inv('wardstone'), inv('bellClapper'), inv('relic')], [11, 1, 0, 0]);
  // ---- stage 11/12: the rite and the king
  const on = G.npcs.find(n => n.id === 'osric'); truthy('osric at the crownstones', Math.hypot(on.pos.x + 290, on.pos.z + 10) < 30);
  talk('osric'); pick(/Begin the rite/);
  const k = G.enemies.find(e => e.type === 'hollowKing');
  eq('stage 12 with king', [H().stage, !!k, k && k.maxHp], [12, true, 1500]);
  tp(-290, 2); step(20);
  // telegraphed attacks land on a player who stands still
  let marks = 0; const hp0 = P().hp; for (let i = 0; i < 60; i++) { step(10); marks = Math.max(marks, M.B.marks.length); }
  truthy('telegraphs were placed', marks > 0 && marks); truthy('standing in them hurts', hp0 - P().hp > 20 && Math.round(hp0 - P().hp));
  // first ward at 66%
  EN.damageEnemy(k, k.hp - k.maxHp * 0.6); step(3);
  truthy('ward raised with thralls', M.B.shield && G.enemies.filter(e => e.tag === 'hkAdd' && !e.dead).length === 3);
  const saved = M.B.saved; EN.damageEnemy(k, 5000); step(3); eq('no harm through the ward', [k.dead, M.B.saved], [false, saved]);
  killAll(e => e.tag === 'hkAdd'); step(3); eq('ward drops with the thralls', [M.B.shield, Math.round(k.hp)], [false, Math.round(saved)]);
  // second ward at 33%, broken by the Voice
  EN.damageEnemy(k, k.hp - k.maxHp * 0.3); step(3); truthy('second ward', M.B.shield && M.B.used === 2);
  G.flags.shout = true; P().shoutCd = 0; P().pos.set(k.pos.x + 6, k.pos.y, k.pos.z); face(k.pos.x, k.pos.z); step(1); face(k.pos.x, k.pos.z); PL.shout(); step(2);
  eq('shout breaks the ward', M.B.shield, false);
  step(5); truthy('phase 3: veyra comes', M.B.p3 && G.enemies.some(e => e.tag === 'hkVeyra' && !e.dead));
  // the ally's Word staggers him
  M.B.aidT = 0; k.stunT = 0; step(2); truthy('ally aid stuns', k.stunT > 1.5);
  killAll(e => e.tag === 'hkAdd'); EN.damageEnemy(k, 1e6); step(3);
  eq('stage 13', [H().stage, inv('hollowCrown'), G.enemies.some(e => e.tag === 'hkVeyra' && !e.dead)], [13, 1, false]);
  // ---- stage 13: the crown
  talk('osric'); eq('crown choices', panelOpts().filter(o => /Destroy|keeping/.test(o)).length, 2);
  pick(/Destroy/); pick(/steps onto/);
  eq('stage 14 destroyed', [H().stage, SF().hcCrown, inv('hollowCrown'), G.owned.weapons.includes('eddasMercy'), !!SF().boons.valeBlessing], [14, 'destroyed', 0, true, true]);
  eq('osric is gone', !!G.npcs.find(n => n.id === 'osric'), false);
  truthy('max health boon applied', (step(3), P().bonus && P().bonus.hp >= 30));
  // ---- stage 14: Maren, ending, epilogue
  const g0 = G.gold; talk('maren'); pick(/It is finished/); truthy('maren on osric', /Osric/.test(say())); pick(/It is done/);
  eq('done', [H(), SF().out.hollow, SF().ending], [{ stage: 14, done: true }, 'osric_destroyed', 'osric_destroyed']);
  truthy('gold paid', G.gold - g0 >= 1500); eq('ending event', ending && [ending.id, ending.side, ending.crown, ending.stonesHeld, ending.paymaster, ending.unseen], ['osric_destroyed', 'osric', 'destroyed', true, 'caught', true]);
  M.showEpilogue(); const ep = document.querySelector('#panel .epilogue');
  truthy('epilogue panel', ep && /The Ward Renewed/.test(ep.textContent) && /cairn/.test(ep.textContent) && /never arrived/.test(ep.textContent) && ep.textContent.length);
  document.querySelector('#panel [data-act="victoryok"]').click(); eq('epilogue closes', G.ui, null);
  // ---- afterwards: people remember
  talk('maren'); pick(/Talk a while/); truthy('maren reacts to ending', /candle for Osric/.test(say())); closeAll();
  talk('hilde'); pick(/Talk a while/); truthy('hilde reacts', /Stubborn old goat/.test(say())); closeAll();
  UI.openJournal('quests'); truthy('journal shows outcome', /Osric keeps the Crownstones/.test(document.querySelector('#panel .jbody').textContent)); closeAll();
  UI.openJournal('inventory'); truthy('boons listed', /Stone-Warden/.test(document.querySelector('#panel .jbody').textContent)); closeAll();
  return out;
}
