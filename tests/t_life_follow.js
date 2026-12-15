// Companion (recruit, follow, fight, knock-down, wait, instance, dismiss, save/load), mount (buy, mount,
// speeds, no combat, dismount, stay, whistle, instance, save/load) and the small activities (fishing,
// inn bed, bedroll, bench). Usage: ASH_URL=... python3 tests/run.py tests/t_life_follow.js
async () => {
  const L = __life, EXT = __mods.EXT, C = () => L.companion.state, runa = () => G.npcs.find(n => n.id === 'runa'), H = L.mount.H;
  const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), toP = (o) => dist(o.pos || o, P().pos);
  const clearNear = (r) => { killAll(e => !e.def.wild && toP(e) < r); for (const e of [...G.enemies]) if (e.dead && toP(e) < r) { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); } calm(); };
  const SAVE = Object.keys(localStorage).find(k => /save/i.test(k)) || 'ashvale_save_v1';
  // =============================================================== companion
  fresh(); G.gold = 50;
  let o = talk('runa'); truthy('runa has a recruitment line', o.some(t => /sword at my back/.test(t)));
  pick(/Crowfoot/); truthy('she tells her story', /crow/i.test(say())); pick(/Back/);
  pick(/sword at my back/); pick(/Hire her/); truthy('no gold, no sword', /lighter/.test(say()) && !C().hired); closeAll();
  G.gold = 500; talk('runa'); pick(/sword at my back/); pick(/Hire her/);
  eq('hired for 150', [C().hired, C().state, G.gold], [true, 'follow', 350]); closeAll();
  truthy('she has no collider while she follows', runa().col.dead === true);
  tp(8, -12); step(160, 0.05); out.followDist = +toP(runa()).toFixed(1); truthy('she walks after you', toP(runa()) < 4.5);
  tp(110, 60); clearNear(60); step(10, 0.05); truthy('left far behind, she catches up at once', toP(runa()) < 5);
  truthy('npc.pos is where the mesh is', dist(runa().pos, runa().mesh.position) < 0.01);
  // fights what attacks you
  const wolf = EN.spawnEnemy('wolf', 116, 60, { temp: true, state: 'chase' }); const whp = wolf.hp;
  let n = 0; while (!wolf.dead && n++ < 500) { step(1, 0.05); P().hp = P().maxHp; }
  out.wolfKilledIn = +(n * 0.05).toFixed(1); truthy('she kills a wolf while you stand there', wolf.dead && whp > 0);
  // knocked down, not killed; gets up when it is quiet
  const bear = EN.spawnEnemy('bear', P().pos.x + 3, P().pos.z, { temp: true, state: 'chase', hpMul: 50 });
  C().hp = 6; n = 0; while (!C().down && n++ < 600) { step(1, 0.05); P().hp = P().maxHp; tp(runa().pos.x + 0.9, runa().pos.z); }
  truthy('a bear puts her on the ground', C().down && G.npcs.includes(runa()) && runa().anim.deadT >= 0);
  EN.damageEnemy(bear, 1e12); clearNear(80); step(130, 0.05);
  truthy('she gets up after the fight', !C().down && C().hp > 0 && runa().anim.deadT < 0);
  // wait / follow
  clearNear(80); talk('runa'); pick(/Wait here/); closeAll(); const wp = runa().pos.clone();
  tp(140, 90); step(120, 0.05); truthy('told to wait, she waits', dist(runa().pos, wp) < 0.5 && C().state === 'wait');
  tp(wp.x + 3, wp.z); talk('runa'); pick(/Follow me/); closeAll(); tp(125, 75); step(140, 0.05); truthy('told to follow, she follows', toP(runa()) < 5);
  // save / load
  LG.save(true); const saved = JSON.parse(localStorage.getItem(SAVE));
  truthy('the save carries her', saved.life && saved.life.companion && saved.life.companion.hired);
  runa().pos.set(0, 0, 0); LG.load(); god(); step(5, 0.05);
  eq('after load she is still with you', [C().hired, C().state, toP(runa()) < 6], [true, 'follow', true]);
  // waits outside an instance
  tp(-150, -129); clearNear(70); step(60, 0.05); clearNear(70);
  const door = G.interactables.find(i => i.delve === 'depths'); door.act(); UI.chooseOption(0); closeAll();
  const rp = runa().pos.clone(); step(80, 0.05);
  eq('she waits outside a delve', [!!G.instance, C().state, dist(runa().pos, rp) < 0.01], [true, 'outside', true]);
  const leave = G.interactables.find(i => /^Leave /.test(i.label || '')); leave.act(); closeAll(); step(60, 0.05);
  eq('and joins you when you come out', [!!G.instance, C().state, toP(runa()) < 8], [false, 'follow', true]);
  // dismiss, and hire again for nothing
  clearNear(70); talk('runa'); pick(/part ways/); pick(/Go back to Ashvale/); closeAll(); step(200, 0.05);
  eq('dismissed, she is back at the Stag', [C().hired, C().state, dist(runa().pos, L.companion.HOME) < 0.5, runa().col.dead], [false, 'idle', true, false]);
  const g1 = G.gold; talk('runa'); pick(/Come with me/); closeAll(); eq('the second hire costs nothing', [C().hired, G.gold], [true, g1]);
  // an old save knows nothing of her
  const old = JSON.parse(localStorage.getItem(SAVE)); delete old.life; localStorage.setItem(SAVE, JSON.stringify(old)); LG.load(); god(); step(5, 0.05);
  eq('old save: she is unhired at the inn', [C().hired, dist(runa().pos, L.companion.HOME) < 0.5, H.owned, Object.keys(L.buffs).length], [false, true, false, 0]);
  // =============================================================== mount
  fresh(); G.gold = 100;
  talk('asta'); pick(/take her/); truthy('a horse costs more than that', /350/.test(say()) && !H.owned); closeAll();
  G.gold = 1000; talk('asta'); pick(/take her/); pick(/Ember/);
  eq('bought and named', [H.owned, H.name, G.gold, H.state], [true, 'Ember', 650, 'idle']); closeAll();
  tp(H.pos.x + 1.6, H.pos.z + 0.4); face(H.pos.x, H.pos.z); step(1);
  let it = LG.findInteractable(); eq('E mounts', it && it.label, 'Mount Ember'); it.act(); step(40, 0.033);
  truthy('in the saddle', !!P().ride && H.state === 'ridden');
  out.eyeHeight = +(G.camera.position.y - P().pos.y).toFixed(2); truthy('the view is raised', out.eyeHeight > 2.2 && out.eyeHeight < 2.7);
  const speedOf = (shift, secs = 3) => { G.keys.KeyW = true; G.keys.ShiftLeft = shift; P().yaw = Math.PI / 2; step(20, 0.05); const a = P().pos.clone(); step(secs * 20, 0.05); const v = dist(a, P().pos) / secs; G.keys.KeyW = G.keys.ShiftLeft = false; step(10, 0.05); return +v.toFixed(1); };
  tp(140, 200); clearNear(80);
  const walkV = speedOf(false), st0 = H.stam, gallopV = speedOf(true), st1 = H.stam;
  truthy('the horse goes with you', dist(H.pos, P().pos) < 0.5);
  PL.startAttack(); eq('no blows from the saddle', P().atkHold, -1); PL.releaseAttack();
  const mp0 = P().mp; PL.useHotbar(0); eq('no spells from the saddle', P().mp, mp0);
  H.stam = 3; tp(140, 200); const blownV = speedOf(true, 2); truthy('a blown horse drops to a walk', H.winded && blownV < gallopV - 3);
  key('KeyX'); step(5, 0.05); eq('X dismounts', [!!P().ride, H.state], [false, 'idle']);
  tp(140, 200); clearNear(80); P().sp = P().maxSp;
  const footV = speedOf(false), sprintV = speedOf(true);
  out.speeds = { foot: footV, sprint: sprintV, horseWalk: walkV, gallop: gallopV, blown: blownV, staminaUsed: +(st0 - st1).toFixed(0) };
  truthy('riding is faster than walking, a gallop faster than a sprint', walkV > footV + 1.5 && gallopV > sprintV + 3 && st1 < st0);
  // stays where you leave it; comes to a whistle
  const hp = H.pos.clone(); tp(hp.x + 40, hp.z + 30); step(100, 0.05); truthy('she stays where you left her', dist(H.pos, hp) < 0.01);
  key('KeyH'); eq('H whistles', H.state, 'come'); n = 0; while (H.state === 'come' && n++ < 400) step(1, 0.05);
  out.whistleSeconds = +(n * 0.05).toFixed(1); truthy('she comes', H.state === 'idle' && toP(H) < 5);
  tp(-200, -260); clearNear(60); key('KeyH'); n = 0; while (H.state === 'come' && n++ < 400) step(1, 0.05);
  out.farWhistleSeconds = +(n * 0.05).toFixed(1); truthy('she comes from across the valley', H.state === 'idle' && toP(H) < 5);
  // not into instances
  tp(H.pos.x + 1.2, H.pos.z); face(H.pos.x, H.pos.z); step(1); LG.findInteractable().act(); step(5, 0.05); truthy('mounted again', !!P().ride);
  tp(-150, -129); clearNear(70); step(30, 0.05); clearNear(70);
  G.interactables.find(i => i.delve === 'depths').act(); UI.chooseOption(0); closeAll(); step(20, 0.05);
  eq('entering a delve leaves the horse at the door', [!!G.instance, !!P().ride, H.state, Math.hypot(H.pos.x + 150, H.pos.z + 129) < 6], [true, false, 'idle', true]);
  key('KeyH'); eq('no whistling underground', H.state, 'idle');
  G.interactables.find(i => /^Leave /.test(i.label || '')).act(); closeAll(); step(20, 0.05);
  // save in the saddle, load on your feet beside her
  tp(H.pos.x + 1.2, H.pos.z); face(H.pos.x, H.pos.z); step(1); LG.findInteractable().act(); step(20, 0.05); tp(100, 150); step(10, 0.05);
  LG.save(true); H.owned = false; LG.load(); god(); step(30, 0.05);
  eq('after load: owned, named, beside you, on foot', [H.owned, H.name, H.state, !!P().ride, toP(H) < 3, Math.abs(G.camera.position.y - P().pos.y - 1.7) < 0.15], [true, 'Ember', 'idle', false, true, true]);
  UI.renderPause(); document.querySelector('#panel [data-act="controls"]').click();
  const ctl = document.getElementById('panel').textContent; closeAll(); G.ui = null;
  truthy('the Controls screen lists the new keys', /Whistle/.test(ctl) && /Dismount/.test(ctl) && /Fish/.test(ctl));
  // =============================================================== activities
  fresh(); G.time = 10;
  LG.setShop('ysolde'); truthy('Ysolde sells rods and bedrolls', ['fishingRod', 'bedroll'].every(id => LG.shopStock().some(e => e.id === id)));
  let shore = null; for (let a = 0; a < 6.28 && !shore; a += 0.05) for (let r = 10; r < 50 && !shore; r += 0.5) { const x = -110 + Math.cos(a) * r, z = 70 + Math.sin(a) * r; if (ST.ground(x, z) > 0.5 && ST.ground(x, z) < 1.0 && ST.ground(x - Math.cos(a) * 5, z - Math.sin(a) * 5) < -0.5) shore = [x, z]; }
  tp(shore[0], shore[1]); face(-110, 70); clearNear(60); step(2);
  key('KeyG'); eq('no rod, no cast', L.act.F.state, null);
  G.inv.fishingRod = 1; P().yaw += Math.PI; key('KeyG'); eq('back to the water, no cast', L.act.F.state, null); face(-110, 70);
  const fishOnce = (good) => {
    key('KeyG'); if (L.act.F.state !== 'wait') return 'nocast';
    let k = 0; while (L.act.F.state === 'wait' && k++ < 400) step(1, 0.05);
    if (L.act.F.state !== 'bite') return 'nobite';
    key('KeyG'); if (L.act.F.state !== 'reel') return 'noreel';
    const kind = L.act.F.fish; k = 0;
    while (L.act.F.state === 'reel' && k++ < 600) { step(1, 0.02); const F = L.act.F; if (F.state !== 'reel') break; const w = { perch: 0.3, trout: 0.26, mudeel: 0.28, pike: 0.2, silverfin: 0.15 }[F.fish]; if (good ? (F.m > F.band + 0.03 && F.m < F.band + w - 0.03) : true) key('KeyG'); }
    return kind;
  };
  const inv0 = JSON.stringify(G.inv); const lost = fishOnce(false);
  out.fumbled = lost; truthy('mistimed pulls lose the fish', L.act.F.state === null && ['perch', 'pike', 'trout', 'silverfin'].every(f => !G.inv[f]));
  const caught = []; for (let i = 0; i < 4; i++) caught.push(fishOnce(true));
  out.caught = caught; out.fishInv = ['perch', 'pike', 'trout', 'silverfin', 'mudeel'].map(f => `${f}:${G.inv[f] || 0}`).join(' ');
  truthy('well-timed pulls land fish from the lake table', caught.every(f => ['perch', 'pike', 'trout', 'silverfin'].includes(f)) && ['perch', 'pike', 'trout', 'silverfin'].reduce((s, f) => s + (G.inv[f] || 0), 0) === 4);
  key('KeyG'); const fp = P().pos.clone(); tp(fp.x + 3, fp.z); step(3, 0.05); eq('walking off drops the line', L.act.F.state, null);
  // a rented bed
  G.time = 22; L.town.snapAll(); G.gold = 100; talk('gunnar'); pick(/Rent a room/);
  eq('a night at the Stag', [G.gold, G.time, !!L.buffs.rest, +EXT.stat('xpMul').toFixed(2) >= 1.1 || (EXT.refreshStats(), +EXT.stat('xpMul').toFixed(2))], [90, 7, true, true]); closeAll();
  step(3, 0.05); let got = 0; EXT.on('xp', (v) => { got = v; }); LG.addXP(100); out.xpFor100 = got; truthy('Well Rested: more experience', got >= 109);
  truthy('the village woke up with you', G.npcs.filter(n => n.life).every(n => n.life.slot === 'work'));
  // a bedroll by a fire in the wild
  G.inv.bedroll = 1; G.time = 21; delete L.buffs.rest; const f2 = G.campfires.find(f => Math.hypot(f.x - 245, f.z - 55) < 2);
  tp(f2.x + 1.7, f2.z); clearNear(80); face(f2.x, f2.z); step(2); clearNear(80);
  it = LG.findInteractable(); eq('a fire in the wild', it && it.label, 'Sit by the fire'); it.act(); pick(/Sleep in your bedroll/);
  eq('sleeping rough', [G.time, !!L.buffs.rest, L.buffs.rest && L.buffs.rest.stats.xpMul], [7, true, 1.05]); closeAll();
  G.time = 23; delete L.buffs.rest; EXT.actions.lifeBedroll(); eq('the bedroll works from the inventory too', [G.time, !!L.buffs.rest], [7, true]);
  // a bench
  G.time = 10; L.town.snapAll(); tp(-17.2, -9.2); face(-18.2, -10.3); step(2);
  it = LG.findInteractable(); eq('a bench by the inn wall', it && it.label, 'Sit on the bench'); it.act(); pick(/Sit for an hour/);
  eq('an hour passes', Math.round(G.time * 10) / 10, 11); closeAll();
  // life interactables never take E from a quest NPC
  const m = G.npcs.find(n => n.id === 'maren'); tp(m.pos.x + 1.6, m.pos.z + 1.6); face(m.pos.x, m.pos.z);
  eq('next to an NPC, E is theirs', LG.findInteractable().label, 'Talk to Elder Maren');
  return out;
}
