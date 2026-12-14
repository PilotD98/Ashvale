// Remaining branches and robustness: starting from the satchel, attacking Veyra (and abandoning the fight),
// save/load mid-questline and mid-fight, the two endings not covered elsewhere, an old-format save, lore and barks.
async () => {
  const M = ST.main, H = () => Q('hollow'), inv = (id) => G.inv[id] || 0;
  fresh();
  use('hcSatchel'); closeAll(); eq('started from the satchel', H(), { stage: 0, done: false });
  // jump to the infiltration (stages 1-6 are covered by the other tests)
  G.quests.hollow.stage = 7; SF().hcRunner = 'caught'; ST.sync(); step(3);
  P().invisT = 9999; use('hcReliquary'); closeAll(); step(3); P().invisT = 0; eq('stage 8', H().stage, 8);
  for (const e of G.enemies) e.state = 'idle';
  talk('veyra'); pick(/did not come to talk/);
  eq('veyra fights', [!!G.npcs.find(n => n.id === 'veyra'), G.enemies.some(e => e.type === 'veyraE' && !e.dead), H().stage], [false, true, 8]);
  // abandon the fight: she is willing to talk again (no soft lock)
  for (const e of [...G.enemies]) if (e.type === 'veyraE') { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); } step(20);
  eq('fight abandoned: veyra is back', [!!G.npcs.find(n => n.id === 'veyra'), !!SF().hcVeyraFight], [true, false]);
  talk('veyra'); pick(/Say it/); pick(/And the king/); pick(/heard enough/);
  EN.damageEnemy(G.enemies.find(e => e.type === 'veyraE'), 1e6); step(3);
  eq('veyra dead -> osric path', [H().stage, SF().hcSide, !!SF().hcVeyraDead], [9, 'osric', true]);
  // ---- save / load mid-questline
  LG.save(true); const snap = JSON.stringify([G.quests.hollow, SF()]);
  LG.newGame(); eq('new game clears the story', [!!G.quests.hollow, Object.keys(SF().seen).length], [false, 0]);
  eq('new game: clues are back', usable('hcSatchel'), true);
  truthy('load', LG.load()); god(); eq('round trip', JSON.stringify([G.quests.hollow, SF()]), snap);
  eq('after load: clapper usable, satchel not, osric at camp', [usable('hcClapper'), usable('hcSatchel'), Math.hypot(G.npcs.find(n => n.id === 'osric').pos.x - 20, G.npcs.find(n => n.id === 'osric').pos.z + 272) < 10], [true, false, true]);
  talk('osric'); pick(/She is dead/); truthy('osric on her death', /not pretend to mourn/.test(say())); closeAll();
  use('hcClapper'); LG.addItem('relic', 3, true); LG.addItem('ironOre', 4, true); step(12);
  talk('brenna'); pick(/river stone/); pick(/Take the Caged/); talk('osric'); pick(/Begin the rite/); eq('stage 12', H().stage, 12);
  // ---- save / load mid-fight: the king is not saved; the rite can be begun again
  LG.save(true); LG.load(); god(); step(5);
  eq('after load mid-fight', [H().stage, G.enemies.some(e => e.type === 'hollowKing'), /broken off/.test(LG.questText('hollow'))], [12, false, true]);
  talk('osric'); pick(/Begin again/); const k = G.enemies.find(e => e.type === 'hollowKing'); truthy('king again', !!k);
  tp(-290, 2); step(5); EN.damageEnemy(k, k.hp - k.maxHp * 0.6); step(3); killAll(e => e.tag === 'hkAdd'); step(3);
  EN.damageEnemy(k, k.hp - k.maxHp * 0.3); step(3); killAll(e => e.tag === 'hkAdd'); step(8);
  eq('phase 3 without veyra (she is dead)', [M.B.p3, G.enemies.some(e => e.tag === 'hkVeyra')], [true, false]);
  EN.damageEnemy(k, 1e6); step(3); talk('osric'); pick(/keeping it/); truthy('osric on a kept crown', /crowned another/.test(say())); pick(/steps onto/);
  talk('maren'); pick(/It is finished/); pick(/It is done/); eq('ending osric_kept', SF().ending, 'osric_kept');
  truthy('epilogue osric_kept', /The Warden's Crown/.test(M.epilogueHTML()) && /Veyra died believing/.test(M.epilogueHTML()));
  truthy('cairn stands at the camp', __storyProps.osricCairn.visible);
  // ---- veyra_destroyed, from the crown choice
  fresh(); G.quests.hollow = { stage: 13, done: false, n: 0 }; SF().hcSide = 'veyra'; LG.addItem('hollowCrown', 1, true); ST.sync();
  talk('veyra'); pick(/Break it/); pick(/Go well/); talk('maren'); pick(/It is finished/); eq('no crown line', /Keep it wrapped/.test(say()), false); pick(/It is done/);
  eq('ending veyra_destroyed', [SF().ending, inv('hollowCrown'), !!SF().boons.valeBlessing], ['veyra_destroyed', 0, true]);
  truthy('epilogue veyra_destroyed', /The Unburied, Buried/.test(M.epilogueHTML()));
  talk('veyra'); truthy('veyra mends the roof', /bees have come back/.test(say())); closeAll();
  // ---- an old-format save (no story flags at all) loads and can start everything
  LG.save(true); const d = JSON.parse(localStorage.getItem('ashvale_save_v1'));
  const old = { v: 1, time: 9, gold: 77, inv: { healthPotion: 2 }, equip: { weapon: 'iron', armor: 'clothes' }, owned: { weapons: ['iron'], armors: ['clothes'] },
    quests: { main: { stage: 6, done: true, n: 0 }, wolves: { stage: 1, done: true, n: 5 } }, flags: { discovered: { ashvale: true }, chests: {}, herbs: {}, killed: { dragon: true }, stone: null, shout: true, victory: true },
    player: Object.assign({}, d.player, { pos: [2, 3, 30], level: 9, bonus: undefined }) };
  localStorage.setItem('ashvale_save_v1', JSON.stringify(old)); truthy('old save loads', LG.load()); god(); step(20);
  eq('old save: story state defaults', [Object.keys(SF().boons).length, !!G.quests.hollow], [0, false]);
  for (const id of ['osric', 'leif', 'ingrid', 'dagny', 'bera', 'tove']) truthy('old save npc ' + id, !!G.npcs.find(n => n.id === id));
  truthy('old save: maren offers the new questline', talk('maren').some(o => /ground shook/.test(o))); pick(/ground shook/); pick(/I will look/); closeAll(); eq('old save: started', H().stage, 0);
  truthy('old save: side quests on offer', talk('rolf').some(o => /look grim/.test(o)) && (closeAll(), talk('gunnar').some(o => /scrap of hide/.test(o)))); closeAll();
  // ---- every NPC has the talk branch; rumours and reactions come out; barks fire with a cooldown
  const ids = ['maren', 'torvald', 'brenna', 'hilde', 'ysolde', 'gunnar', 'rolf', 'eirik', 'ylva', 'halvard', 'osric', 'leif', 'ingrid', 'dagny', 'bera', 'tove'], bad = [];
  for (const id of ids) {
    talk(id); pick(/Talk a while/); const hello = say(); pick(/about yourself/); const self = say(); pick(/Something else/); pick(/about this place/); const place = say(); pick(/Something else/); pick(/rumours/); const r1 = say(); 
    if (hello.length < 20 || self.length < 40 || place.length < 40 || r1.length < 20 || /undefined|null/.test(hello + self + place + r1)) bad.push(id);
    if (panelOpts().length > 9) bad.push(id + ' too many options');
    closeAll();
  }
  eq('talk branch on every NPC', bad, []);
  talk('maren'); pick(/Talk a while/); truthy('maren reacts to the dragon', /dragonslaying/.test(say())); closeAll();
  G.flags.renown = 14; talk('gunnar'); pick(/Talk a while/); pick(/make of all/); const a = say(); pick(/besides that/); truthy('reactions cycle', a !== say() && /Thane|Dragonslayer/.test(a + say())); closeAll();
  eq('root menus fit the number keys', ids.filter(id => { const n = talk(id).length; closeAll(); return n > 9; }), []);
  const notes = () => [...document.querySelectorAll('#notifs .notif.bark')].map(e => e.textContent);
  document.getElementById('notifs').innerHTML = ''; killAll(e => e.state === 'chase'); tp(40, 60); step(400); tp(8, 34); step(30);
  const b1 = notes(); truthy('a bark on walking up', b1.length === 1 && /^(Torvald|Leif|Rolf|Brenna|Dagny): "/.test(b1[0]) && b1[0]);
  tp(40, 60); step(30); tp(8, 34); step(30); eq('cooldown holds', notes().length, 1);
  G.weather = { kind: 'rain' }; G.time = 12; truthy('weather-aware line exists', [...Array(40)].some(() => /Wet ground|print/.test(__storyLore.barkFor({ id: 'torvald' })))); G.weather = 'storm'; eq('string weather', __storyLore.weather(), 'storm'); delete G.weather;
  localStorage.removeItem('ashvale_save_v1');
  return out;
}
