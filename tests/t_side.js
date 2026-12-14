// Every side quest, every branch, through real dialogue and interactables. A new game per branch.
async () => {
  const inv = (id) => G.inv[id] || 0, O = (id) => SF().out[id], done = (id) => !!(G.quests[id] && G.quests[id].done);
  const lvl = () => { P().level = 3; };
  const sp = (n) => { P().skills.speech.lvl = n; };
  // ---------- 1. murder: three outcomes
  const murderStart = () => { fresh(); lvl(); talk('rolf'); pick(/look grim/); pick(/find who did it/); closeAll(); };
  murderStart(); eq('murder started', Q('murder').stage, 0);
  talk('rolf'); pick(/About Bjarni/); truthy('too few clues to accuse', /worth the name/.test(say())); closeAll();
  for (const [id, re] of [['gunnar', /Did you see Bjarni/], ['ysolde', /Tell me about Bjarni/], ['bera', /argued with Bjarni/], ['leif', /found Bjarni/]]) { talk(id); pick(re); truthy('witness ' + id, say().length > 80); closeAll(); }
  use('mdBody'); closeAll(); use('mdBedroll'); closeAll();
  talk('rolf'); pick(/may know who/); eq('cannot name redfang yet', hasOpt(/Redfang knife/), false); pick(/not sure/); closeAll();
  use('mdPalisade'); closeAll(); use('mdGrass'); closeAll(); step(3); eq('murder stage 1', Q('murder').stage, 1);
  talk('rolf'); pick(/may know who/); pick(/Redfang knife/); pick(/not see morning/); eq('murder stage 2', Q('murder').stage, 2);
  truthy('skarn spawned', G.enemies.some(e => e.type === 'skarn' && !e.dead));
  killAll(e => e.type === 'skarn'); step(3); eq('murder stage 3', Q('murder').stage, 3);
  talk('rolf'); pick(/Skarn the Knife is dead/); pick(/wear it/);
  eq('murder solved', [done('murder'), O('murder'), G.owned.armors.includes('watchman')], [true, 'solved', true]);
  UI.openJournal('quests'); truthy('journal outcome', /Skarn the Knife killed Bjarni/.test(document.querySelector('#panel .jbody').textContent)); closeAll();
  for (const who of ['bera', 'leif']) {
    murderStart(); use('mdBody'); closeAll(); use('mdGrass'); closeAll();
    talk('rolf'); pick(/may know who/); pick(who === 'bera' ? /^Bera/ : /^Leif/); pick(/my answer/);
    eq('murder wrong ' + who, [done('murder'), O('murder'), G.enemies.some(e => e.type === 'skarn')], [true, who, false]);
    talk(who); pick(/Talk a while/); truthy(who + ' is bitter', /named me|lock-up/.test(say())); closeAll();
    UI.openJournal('quests'); eq('skipped stages hidden ' + who, /Bring him down/.test(document.querySelector('#panel .jbody').textContent), false); closeAll();
  }
  // ---------- 2. feud: reconciled (three ways to win each father), eloped, betrayed
  const feudTo2 = () => { fresh(); talk('leif'); pick(/^Ask/); pick(/Give me the letter/); closeAll(); talk('ingrid'); pick(/letter for you/); pick(/take it to him/); talk('leif'); pick(/sent an answer/); pick(/think on it/); };
  feudTo2(); eq('feud stage 2', [Q('feud').stage, inv('leifLetter'), inv('ingridReply')], [2, 0, 0]);
  talk('torvald'); pick(/About Leif/); pick(/never felled/); truthy('persuade fails at low speech', /lame horses/.test(say())); closeAll(); eq('torvald unmoved', !!SF().feudTorvald, false);
  G.gold = 500; talk('eirik'); pick(/About Ingrid/); pick(/100 gold/); eq('eirik won by the pony gift', [!!SF().feudEirik, G.gold], [true, 400]); closeAll();
  talk('torvald'); pick(/About Leif/); pick(/Eirik has agreed/); eq('torvald follows', !!SF().feudTorvald, true); closeAll();
  talk('leif'); pick(/Both of them/); pick(/Be happy/); eq('feud reconciled', [done('feud'), O('feud'), !!SF().boons.bothHouses, G.owned.weapons.includes('seax')], [true, 'reconciled', true, true]);
  truthy('leif stays in ashvale', Math.hypot(G.npcs.find(n => n.id === 'leif').pos.x - 17, G.npcs.find(n => n.id === 'leif').pos.z - 31) < 3);
  feudTo2(); sp(40); talk('torvald'); pick(/About Leif/); pick(/never felled/); eq('persuade torvald', !!SF().feudTorvald, true); closeAll();
  G.quests.claim = { stage: 9, done: true, n: 0 }; talk('eirik'); pick(/About Ingrid/); pick(/owe me for the mine/); eq('favour wins eirik', !!SF().feudEirik, true); closeAll();
  feudTo2(); talk('leif'); pick(/Take her and go/); pick(/^Go/);
  eq('feud eloped', [done('feud'), O('feud'), !!SF().boons.pitLamp], [true, 'eloped', true]);
  truthy('both at the cabin', ['leif', 'ingrid'].every(id => Math.hypot(G.npcs.find(n => n.id === id).pos.x - 200, G.npcs.find(n => n.id === id).pos.z - 41) < 6));
  talk('ingrid'); truthy('ingrid at cabin line', /grandest house/.test(say())); closeAll();
  fresh(); talk('leif'); pick(/^Ask/); pick(/Give me the letter/); closeAll(); const g0 = G.gold;
  talk('eirik'); pick(/writing to a hunter/); pick(/Betray/); eq('feud betrayed', [done('feud'), O('feud'), inv('leifLetter'), G.gold > g0], [true, 'betrayed', 0, true]);
  talk('leif'); truthy('leif cold', /nothing to say/.test(say())); closeAll();
  // ---------- 3. split map: three outcomes
  const mapTo2 = () => { fresh(); talk('gunnar'); pick(/scrap of hide/); pick(/find the rest/); closeAll(); use('mapTower'); closeAll(); use('mapWreck'); closeAll(); step(3); use('mapDig'); closeAll(); step(12); };
  mapTo2(); eq('map stage 2', [Q('splitMap').stage, inv('mapPiece')], [2, 3]);
  talk('halvard'); pick(/pay chest/); pick(/sideways/); pick(/safe with me/); eq('map kept', [O('splitMap'), G.owned.weapons.includes('oathkeeper')], ['kept', true]);
  mapTo2(); const g1 = G.gold; talk('halvard'); pick(/pay chest/); pick(/Four hundred/); closeAll(); eq('map paid', [O('splitMap'), G.gold - g1 >= 400], ['paid', true]);
  mapTo2(); talk('halvard'); pick(/pay chest/); pick(/Sister Ylva/); closeAll(); eq('map mended', [O('splitMap'), G.flags.renown], ['mended', 1]);
  talk('ylva'); pick(/Talk a while/); truthy('ylva on the roof', /paid for the whole roof/.test(say())); closeAll();
  // ---------- 4. the well: three outcomes, started three ways
  fresh(); G.time = 12; use('wellListen'); truthy('by day only a well', /By day/.test(say())); pick(/Wait here/); eq('waited', G.time, 21);
  use('wellListen'); truthy('boy heard', /not a ghost/.test(say())); closeAll(); step(3); eq('well stage 1 (started at the well)', Q('well').stage, 1);
  talk('ylva'); pick(/boy in your well/); pick(/Haul him up/); closeAll(); eq('well ylva', O('well'), 'ylva');
  fresh(); talk('eirik'); pick(/about the well/); closeAll(); eq('well started by eirik', Q('well').stage, 0); G.time = 22; use('wellListen'); closeAll(); step(3);
  talk('halvard'); pick(/bread thief/); pick(/Do it/); eq('well halvard', O('well'), 'halvard');
  fresh(); talk('ylva'); pick(/well weeps/); closeAll(); G.time = 22; use('wellListen'); closeAll(); step(3); G.gold = 60;
  use('wellBoy'); pick(/50 gold/); pick(/^Go/); eq('well coin', [O('well'), G.gold, inv('gem')], ['coin', 10, 1]);
  // ---------- 5. deserter: three outcomes, and with Hakon already dead
  const desTo1 = () => { fresh(); G.flags.killed.hakon = true; talk('dagny'); pick(/hiding from/); truthy('dagny knows hakon is dead', /He is dead\?/.test(say())); pick(/fetch the roll/); closeAll(); use('oathRoll'); closeAll(); step(3); };
  desTo1(); eq('deserter stage 1', [Q('deserter').stage, inv('oathRoll')], [1, 1]);
  talk('dagny'); pick(/granary/); pick(/speak for you/); closeAll(); eq('deserter stage 2 vouch', Q('deserter').stage, 2);
  talk('rolf'); pick(/speak for her/); pick(/Agreed/); eq('deserter vouched', [O('deserter'), !!SF().boons.drill, inv('oathRoll')], ['vouched', true, 0]);
  truthy('dagny on the ashvale gate', Math.hypot(G.npcs.find(n => n.id === 'dagny').pos.x + 6, G.npcs.find(n => n.id === 'dagny').pos.z - 39) < 3);
  desTo1(); talk('dagny'); pick(/granary/); pick(/Rolf should have you/); closeAll(); talk('rolf'); pick(/line-sergeant is hiding/); pick(/does not/);
  eq('deserter turned in', [O('deserter'), !!G.npcs.find(n => n.id === 'dagny')], ['turnedIn', false]);
  desTo1(); talk('dagny'); pick(/granary/); pick(/north road/); pick(/Go far/); eq('deserter north', [O('deserter'), done('deserter'), inv('runeVigor'), !!G.npcs.find(n => n.id === 'dagny')], ['north', true, 1, false]);
  // ---------- 6. ledger: three outcomes
  const ledTo1 = () => { fresh(); talk('halvard'); pick(/short weight/); pick(/I will look/); closeAll(); use('ldBook'); closeAll(); step(3); };
  ledTo1(); eq('ledger stage 1', [Q('ledger').stage, inv('falseLedger')], [1, 1]);
  talk('halvard'); pick(/second book/); eq('no proof yet', hasOpt(/fours/), false); pick(/Hand it over/); closeAll(); eq('ledger blamed', O('ledger'), 'blamed');
  ledTo1(); talk('ysolde'); pick(/two ledgers/); pick(/Burn it/); closeAll(); eq('ledger buried', [O('ledger'), inv('falseLedger')], ['buried', 0]);
  ledTo1(); talk('ysolde'); pick(/two ledgers/); pick(/whose hand/); closeAll(); talk('halvard'); pick(/second book/); pick(/fours/); closeAll();
  eq('ledger truth', [O('ledger'), G.owned.armors.includes('brigandine')], ['truth', true]);
  // ---------- 7. wager: torvald, leif, spared (yield), and a wolf killed outright
  const wagStart = (who) => { fresh(); if (who === 'torvald') { talk('torvald'); pick(/have a wager/); } else { talk('leif'); pick(/mentioned a wolf/); } pick(/Where does she run/); closeAll(); };
  wagStart('torvald'); const ash = G.enemies.find(e => e.type === 'ashtooth'); truthy('ashtooth spawned', !!ash);
  EN.damageEnemy(ash, ash.maxHp * 0.75); step(3); eq('she yields', [!!SF().wagerYield, G.enemies.some(e => e.type === 'ashtooth'), Q('wager').stage], [true, false, 0]);
  use('ashWolf'); pick(/Spring the trap/); pick(/Go on/); eq('spared', [Q('wager').stage, !!SF().boons.packFriend], [1, true]);
  talk('torvald'); pick(/wager is void/); truthy('torvald humbled', /lift every jaw/.test(say())); pick(/earned it/); eq('wager spared', O('wager'), 'spared');
  wagStart('leif'); const a2 = G.enemies.find(e => e.type === 'ashtooth'); EN.damageEnemy(a2, a2.maxHp * 0.75); step(3); use('ashWolf'); pick(/Finish it/); eq('pelt taken', [inv('ashPelt'), Q('wager').stage], [1, 1]);
  talk('leif'); pick(/Say you took her/); pick(/winnings/); eq('wager leif', [O('wager'), G.owned.weapons.includes('seax'), inv('ashPelt')], ['leif', true, 0]);
  wagStart('torvald'); const a3 = G.enemies.find(e => e.type === 'ashtooth'); EN.damageEnemy(a3, 1e6); step(2);
  const p = P(); p.pos.set(a3.pos.x + 1.2, a3.pos.y, a3.pos.z); face(a3.pos.x, a3.pos.z); step(2); face(a3.pos.x, a3.pos.z); const li = LG.findInteractable(); truthy('corpse lootable', li && /Search Ashtooth/.test(li.label)); li.act(); step(3);
  eq('killed outright: pelt from the body', [inv('ashPelt'), Q('wager').stage], [1, 1]);
  talk('torvald'); pick(/It is yours/); pick(/winnings/); eq('wager torvald', O('wager'), 'torvald');
  // ---------- 8. lost child: found before the quest is given, and both endings
  fresh(); talk('tove'); pick(/no place for you/); pick(/speak to him/); eq('lost child started by finding her', Q('lostChild').stage, 1);
  use('sentinelTalk'); pick(/you are relieved/); pick(/Come along/); eq('released', [Q('lostChild').stage, SF().tovePlan, !!SF().boons.tokenSentinel], [2, 'released', true]);
  truthy('tove home', Math.hypot(G.npcs.find(n => n.id === 'tove').pos.x - 312, G.npcs.find(n => n.id === 'tove').pos.z - 82) < 3);
  talk('ylva'); pick(/Tove is safe/); truthy('ylva troubled', /keeps faith/.test(say())); pick(/earned his rest/); eq('lost child released', O('lostChild'), 'released');
  fresh(); talk('ylva'); pick(/Who is Tove/); pick(/bring her home/); closeAll(); talk('tove'); pick(/Sister Ylva sent me/); pick(/speak to him/);
  use('sentinelTalk'); pick(/Strike him down/); pick(/It is done/); talk('ylva'); pick(/Tove is safe/); pick(/what matters/); eq('lost child slain', [O('lostChild'), inv('runeGuard')], ['slain', 1]);
  talk('tove'); pick(/Talk a while/); truthy('tove remembers', /hurt the Grey Man/.test(say())); closeAll();
  // ---------- 9. debt: pay, haggle, fight (yield and one-blow), outwit, and an abandoned duel
  const debtStart = () => { fresh(); talk('gunnar'); pick(/woman at your door/); pick(/deal with it/); closeAll(); };
  debtStart(); G.gold = 320; talk('bera'); pick(/pay it/); closeAll(); eq('debt paid', [Q('debt').stage, G.gold, SF().debtHow], [1, 20, 'paid']);
  talk('gunnar'); pick(/debt is settled/); pick(/Keep the fire/); eq('debt done paid', [O('debt'), !!SF().boons.stagRoom], ['paid', true]);
  debtStart(); G.gold = 250; talk('bera'); eq('cannot afford 300', hasOpt(/pay it\. \(300/), false); pick(/Two hundred/); truthy('haggle refused', /do not haggle/.test(say())); closeAll(); eq('no coin taken', G.gold, 250);
  sp(40); talk('bera'); pick(/Two hundred/); closeAll(); eq('haggled', [Q('debt').stage, G.gold], [1, 50]);
  debtStart(); talk('bera'); pick(/settle it in the yard/); eq('bera steps out', [!!G.npcs.find(n => n.id === 'bera'), G.enemies.some(e => e.type === 'beraE')], [false, true]);
  killAll(e => false); for (const e of [...G.enemies]) if (e.type === 'beraE') { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); } step(3);
  eq('abandoned duel: she is back', [!!G.npcs.find(n => n.id === 'bera'), Q('debt').stage], [true, 0]);
  talk('bera'); pick(/settle it in the yard/); const be = G.enemies.find(e => e.type === 'beraE'); EN.damageEnemy(be, be.maxHp * 0.8); step(3);
  eq('she yields', [Q('debt').stage, SF().debtHow, G.enemies.some(e => e.type === 'beraE'), !!G.npcs.find(n => n.id === 'bera'), G.owned.weapons.includes('persuader')], [1, 'fought', false, true, true]);
  talk('gunnar'); pick(/debt is settled/); pick(/Keep the fire/); eq('debt fought', O('debt'), 'fought');
  debtStart(); talk('bera'); pick(/settle it in the yard/); EN.damageEnemy(G.enemies.find(e => e.type === 'beraE'), 1e6); step(3);
  eq('one blow still ends in a yield', [Q('debt').stage, G.enemies.some(e => e.type === 'beraE'), !!G.npcs.find(n => n.id === 'bera')], [1, false, true]);
  debtStart(); use('tallyBarrel'); closeAll(); talk('bera'); pick(/says PAID/); closeAll(); talk('gunnar'); pick(/debt is settled/); truthy('gunnar on the barrel', /herring barrel/.test(say())); pick(/Keep the fire/); eq('debt outwitted', O('debt'), 'outwitted');
  // ---------- 10. the last page: burned, read, bound
  const lpStart = () => { fresh(); eq('gated on mire lights', talk('hilde').some(o => /ink on your fingers/.test(o)), false); G.quests.mireLights = { stage: 9, done: true, n: 0 }; talk('hilde'); pick(/ink on your fingers/); pick(/Give it to me/); closeAll(); };
  lpStart(); eq('book in hand', [Q('lastPage').stage, inv('grimoire')], [0, 1]);
  talk('brenna'); pick(/Burn this book/); pick(/Let it burn/); closeAll(); talk('hilde'); pick(/dealt with/); pick(/Rest well/); eq('last page burned', [O('lastPage'), inv('grimoire'), !!SF().boons.hildeThimble], ['burned', 0, true]);
  lpStart(); const pp = P().perkPts; talk('brenna'); pick(/Burn this book/); pick(/Read the last page/); closeAll(); eq('read: a point for a price', [P().perkPts - pp, !!SF().boons.lastPage], [1, true]);
  talk('hilde'); pick(/dealt with/); truthy('hilde notices', /hands are cold/.test(say())); pick(/Rest well/); eq('last page read', O('lastPage'), 'read');
  lpStart(); talk('ylva'); pick(/made safe/); pick(/Take the bound book/); talk('hilde'); pick(/dealt with/); pick(/Rest well/); eq('last page bound', [O('lastPage'), inv('grimoire')], ['bound', 0]);
  // ---------- 11. the ghost: public and private
  const ghTo1 = () => { fresh(); use('ghostTalk'); pick(/I will find it/); use('duckStone'); closeAll(); step(3); };
  ghTo1(); eq('ghost stage 1', [Q('ghost').stage, inv('solveigCharm')], [1, 1]);
  talk('maren'); pick(/Who was Solveig/); pick(/At the well/); closeAll(); use('ghostTalk'); truthy('she is heard', /say my name/.test(say())); pick(/Rest, Solveig/);
  eq('ghost public', [O('ghost'), !!SF().boons.solveig, usable('ghostTalk')], ['public', true, false]);
  talk('maren'); pick(/Talk a while/); truthy('maren after', /said it at the well/.test(say())); closeAll();
  ghTo1(); talk('maren'); pick(/Who was Solveig/); pick(/Write it down/); closeAll(); eq('confession', inv('confession'), 1);
  use('ghostTalk'); pick(/Rest, Solveig/); eq('ghost private', [O('ghost'), !!SF().boons.solveigLesser, inv('confession'), inv('gem')], ['private', true, 0, 1]);
  return out;
}
