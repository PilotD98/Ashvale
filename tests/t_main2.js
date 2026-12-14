// The Veyra path: started through Hilde with the dragon alive, Hilde skipped (letter taken straight to
// Osric), the paymaster allowed to escape, the Hollow entered noisily, the door opened, the crown kept.
async () => {
  fresh();
  const M = ST.main, H = () => Q('hollow'), inv = (id) => G.inv[id] || 0;
  let ending = null; __mods.EXT.on('ending', (e) => { ending = e; });
  talk('hilde'); pick(/not slept/); truthy('hilde hook', /bees/.test(say())); pick(/Where is this chapel/); closeAll();
  eq('started via hilde', H(), { stage: 0, done: false });
  eq('hook gone once started', talk('hilde').some(o => /not slept/.test(o)), false); closeAll();
  talk('osric'); pick(/bell at your chapel/); truthy('osric early hint', /Bring me what you find/.test(say())); closeAll();
  for (const c of ['hcBell', 'hcAltar', 'hcSatchel']) { use(c); closeAll(); } step(12);
  eq('stage 1', H().stage, 1);
  // out of order: straight to Osric with the letter
  talk('osric'); pick(/dead man in your chapel/); truthy('dragon-alive lore', /came back to its post/.test(say())); pick(/Guardian Stones/); pick(/I am going/);
  eq('stage 3, hilde skipped', [H().stage, !!SF().hcSkippedHilde], [3, true]);
  eq('hilde no longer offered the letter', talk('hilde').some(o => /found this letter/.test(o)), false); closeAll();
  UI.openJournal('quests'); eq('journal hides the skipped stage', /Show the sealed letter/.test(document.querySelector('#panel .jbody').textContent), false); closeAll();
  // defend, letting the stones run down below the bonus line
  tp(70, -50); step(8);
  for (let w = 1; w <= 3; w++) { for (let i = 0; i < 400 && ST.live.wave < w; i++) step(5); if (w === 1) ST.live.stones = 55; killAll(e => e.tag === 'hcWave'); step(10); }
  eq('stage 4 without bonus', [H().stage, SF().hcStonesBonus], [4, false]);
  killAll(e => e.state === 'chase'); talk('osric'); pick(/These orders/); closeAll(); eq('no boon without bonus', !!SF().boons.stoneWarden, false);
  // the paymaster gets away
  tp(4, 262); step(12); eq('stage 6', H().stage, 6);
  tp(60, 262);                                   // stand well back and watch him go
  for (let i = 0; i < 300 && H().stage === 6; i++) step(10);
  eq('escaped', [H().stage, SF().hcRunner, inv('hollowKey'), G.enemies.some(e => e.type === 'runner')], [7, 'escaped', 0, false]);
  eq('extra sentries posted', G.enemies.filter(e => e.tag === 'hollowA' && !e.dead).length, 4);
  // walk in the front way: seen
  tp(-136, 226); step(90);
  truthy('alerted sentries see further', G.enemies.filter(e => (e.tag === 'hollowG' || e.tag === 'hollowA') && e.type === 'zealot' && !e.dead).every(e => e.def.aggro > 30));
  eq('seen', !!SF().hcSeen, true);
  use('hcReliquary'); closeAll(); step(4); eq('stage 8 seen', [H().stage, !!SF().hcGhost], [8, false]);
  talk('veyra'); truthy('veyra notes noise', /great deal of noise/.test(say())); eq('no dunstan line', /Dunstan/.test(say()), false);
  pick(/Say it/); pick(/And the king/); pick(/open the door/); truthy('veyra asks for the bell', /tongue of Edda/.test(say())); pick(/see it done/);
  eq('stage 9 veyra', [H().stage, SF().hcSide, G.owned.armors.includes('paleShroud'), !!SF().boons.paleShroud], [9, 'veyra', true, true]);
  step(20); eq('the hollow stands down', G.enemies.filter(e => (e.tag === 'hollowG' || e.tag === 'hollowA') && !e.dead).length, 0);
  truthy('veyra waits at the hollow', !!G.npcs.find(n => n.id === 'veyra'));
  truthy('shroud boon only while worn', (step(3), __mods.EXT.stat('spellMul') > 1.09)); G.equip.armor = 'clothes'; step(3); eq('boon off when unworn', __mods.EXT.stat('spellMul'), 1); G.equip.armor = 'paleShroud';
  talk('osric'); truthy('osric knows', /smell of her fire/.test(say())); eq('no mantle on this path', panelOpts().some(o => /refused/.test(o)), false); closeAll();
  // gather for the draught
  truthy('gather text is veyra\'s', /Gather what Veyra needs.*Mireshroom 0\/3/.test(LG.questText('hollow')));
  use('hcClapper'); LG.addItem('relic', 3, true); LG.addItem('mireshroom', 3, true); step(12); eq('stage 10', H().stage, 10);
  eq('brenna has no part in this', talk('brenna').some(o => /river stone/.test(o)), false); closeAll();
  talk('hilde'); pick(/draught brewed/); truthy('hilde hates it', /wish I did not/.test(say())); pick(/Take the Draught/);
  eq('stage 11', [H().stage, inv('unbinding'), inv('mireshroom')], [11, 1, 0]);
  const v = G.npcs.find(n => n.id === 'veyra'); truthy('veyra at the crownstones', Math.hypot(v.pos.x + 290, v.pos.z + 10) < 30);
  truthy('osric stays home', Math.hypot(G.npcs.find(n => n.id === 'osric').pos.x - 20, G.npcs.find(n => n.id === 'osric').pos.z + 272) < 10);
  talk('veyra'); pick(/^Begin/);
  const k = G.enemies.find(e => e.type === 'hollowKing'); eq('king is stronger on this path', [H().stage, k.maxHp], [12, 1800]);
  tp(-290, 2); step(10);
  EN.damageEnemy(k, k.hp - k.maxHp * 0.6); step(3); killAll(e => e.tag === 'hkAdd'); step(3);
  EN.damageEnemy(k, k.hp - k.maxHp * 0.3); step(3); eq('second ward brings wights too', G.enemies.filter(e => e.tag === 'hkAdd' && !e.dead).map(e => e.type).sort(), ['thrall', 'thrall', 'wight', 'wight']);
  // the ward burns out by itself if the player can do neither thing
  M.B.shieldT = 44.9; step(8); eq('ward times out', M.B.shield, false);
  step(5); eq('no veyra against you', G.enemies.some(e => e.type === 'veyraE'), false);
  // leaving the ring breaks the rite off; it can be begun again
  tp(-100, -10); step(5); eq('king sinks back', [G.enemies.some(e => e.type === 'hollowKing'), H().stage], [false, 12]);
  truthy('text says begin again', /broken off/.test(LG.questText('hollow')));
  talk('veyra'); pick(/Begin again/); const k2 = G.enemies.find(e => e.type === 'hollowKing'); truthy('king returns', !!k2 && k2.hp === k2.maxHp);
  EN.damageEnemy(k2, 1e7); step(3); eq('stage 13', [H().stage, inv('hollowCrown')], [13, 1]);
  talk('veyra'); pick(/keeping it/); truthy('veyra warns', /whisper/.test(say())); pick(/Go well/);
  eq('stage 14 kept', [H().stage, SF().hcCrown, inv('hollowCrown'), G.owned.weapons.includes('rootcleaver'), !!SF().boons.hollowCrown], [14, 'kept', 1, true, true]);
  step(3); eq('crown: more damage dealt and taken', [+__mods.EXT.stat('dmgMul').toFixed(2), +__mods.EXT.stat('dmgTakenMul').toFixed(2)], [1.15, 1.1]);
  const vc = G.npcs.find(n => n.id === 'veyra'); truthy('veyra goes to the chapel', Math.hypot(vc.pos.x + 178, vc.pos.z - 118) < 8);
  talk('maren'); pick(/It is finished/); truthy('maren on veyra + crown', /opened the door/.test(say()) && /Keep it wrapped/.test(say())); pick(/It is done/);
  eq('done', [H().done, SF().ending, ending && ending.id, ending && ending.dragonDead, ending && ending.paymaster], [true, 'veyra_kept', 'veyra_kept', false, 'escaped']);
  const html = M.epilogueHTML(); truthy('epilogue', /The Hollow Heir/.test(html) && /dragon still circles/.test(html) && /got through/.test(html));
  talk('osric'); truthy('osric after', /lie still/.test(say())); pick(/Talk a while/); truthy('osric lore reaction', /last Warden/.test(say())); closeAll();
  talk('veyra'); truthy('veyra after, crown kept', /still carrying it/.test(say())); closeAll();
  talk('ylva'); pick(/Talk a while/); truthy('ylva reacts', /haunting/.test(say())); closeAll();
  step(30); eq('hollow stays empty afterwards', G.enemies.filter(e => e.tag === 'hollowG' && !e.dead).length, 0);
  return out;
}
