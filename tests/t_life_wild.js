// Wildlife: biomes, fleeing (walk / sprint / sneak), the cap over ten minutes of walking, hunting and loot,
// cooking and eating, wolves hunting deer, the swarms, and silence inside an instance.
async () => {
  const L = __life, W = L.wild, EXT = __mods.EXT;
  const wildIn = () => G.enemies.filter(e => e.def.wild && !e.dead);
  const walkTo = (x, z) => { face(x, z); G.keys.KeyW = true; };
  // ---- 1. spawning in fitting biomes
  fresh(); tp(110, 60); step(1400, 0.05);
  out.spawned = W.list.map(e => `${e.type}:${L.biomeAt(e.wild.home.x, e.wild.home.z)}`).join(' ');
  truthy('animals spawn around the player', W.list.length >= 2);
  const OKB = { deer: ['meadow', 'forest', 'high'], stag: ['meadow', 'forest', 'high'], elk: ['forest', 'high'], rabbit: ['meadow', 'forest', 'high'], fox: ['meadow', 'forest'] };
  eq('every animal is in a biome its kind lives in', W.list.filter(e => !OKB[e.type].includes(L.biomeAt(e.wild.home.x, e.wild.home.z))).map(e => e.type), []);
  eq('none stand in water', W.list.filter(e => ST.ground(e.pos.x, e.pos.z) < 0).length, 0);
  truthy('all are in G.enemies and passive', W.list.every(e => G.enemies.includes(e) && e.def.wild && e.def.dmg === 0));
  // ---- 2. fleeing: how close can you get walking, sprinting, sneaking?
  const approach = (mode) => {
    fresh(); for (const e of [...W.list]) { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); } W.list.length = 0;
    tp(110, 60); W.spawnGroup('deer', 110, 110, 1); const e = W.list[0]; e.yaw = 0;      // facing +z, away from the player
    step(2, 0.05); e.pos.set(110, ST.ground(110, 110), 110); e.wild.mode = 'graze'; e.wild.go = false; e.wild.t = 99; e.wild.home = { x: 110, z: 110 }; e.state = 'wild';
    let alertD = null, fleeD = null, d0 = 50;
    for (let i = 0; i < 900 && fleeD === null; i++) {
      walkTo(e.pos.x, e.pos.z); G.keys.ShiftLeft = mode === 'sprint'; P().crouch = mode === 'sneak'; P().sp = 100; e.yaw = 0;
      step(1, 0.05); calm();
      const d = Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z);
      if (alertD === null && e.wild.mode === 'alert') alertD = d;
      if (e.wild.mode === 'flee') fleeD = d;
    }
    G.keys.KeyW = G.keys.ShiftLeft = false; P().crouch = false;
    const dFlee = Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z);
    step(60, 0.05);
    const dAfter = Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z);
    return { alertD: alertD && +alertD.toFixed(1), fleeD: fleeD && +fleeD.toFixed(1), ranTo: +dAfter.toFixed(1), moved: dAfter > dFlee + 15 };
  };
  const aw = approach('walk'), as = approach('sprint'), an = approach('sneak');
  out.approach = { walk: aw, sprint: as, sneak: an };
  truthy('a walking player is noticed, then the deer bolts', aw.alertD > aw.fleeD && aw.moved);
  truthy('sprinting spooks it from farther off', as.fleeD > aw.fleeD + 3);
  truthy('sneaking from behind gets you much closer', an.fleeD < aw.fleeD * 0.5 && an.fleeD < 5);
  // ---- 3. hunting, loot, cooking, eating
  fresh(); tp(110, 60); W.spawnGroup('deer', 113, 60, 1);
  const deer = W.list[W.list.length - 1], hp0 = deer.hp;
  P().invisT = 4; tp(deer.pos.x - 1.5, deer.pos.z); face(deer.pos.x, deer.pos.z);
  PL.startAttack(); PL.releaseAttack(); step(14, 0.033);
  truthy('a sword blow lands on a deer through the normal melee path', deer.hp < hp0 || deer.dead);
  if (!deer.dead) EN.damageEnemy(deer, 1e9);
  truthy('deer dies', deer.dead);
  step(30, 0.05); tp(deer.pos.x + 0.8, deer.pos.z); face(deer.pos.x, deer.pos.z); step(1);
  const it = LG.findInteractable(); eq('carcass can be searched', it && it.label, `Search ${deer.name}`);
  it.act();
  truthy('it yields meat and a hide', G.inv.venison >= 1 && G.inv.deerHide >= 1);
  truthy('hides sell', ITEMS_sell('deerHide') > 0);
  function ITEMS_sell(id) { const g0 = G.gold; LG.sell(id); return G.gold - g0; }
  // the fire in the inn yard, by day (nobody close)
  G.inv.venison = 2; G.inv.gameMeat = 1; G.inv.mireshroom = 1; G.inv.deerHide = 2;
  const fire = G.campfires.find(f => Math.hypot(f.x + 12.8, f.z + 12.2) < 1);
  tp(fire.x + 1.7, fire.z); face(fire.x, fire.z); step(1);
  const fi = LG.findInteractable(); eq('campfire offers a seat', fi && fi.label, 'Sit by the fire');
  fi.act(); pick(/Cook/); pick(/Roast Venison/); pick(/Hunter's Stew/);
  eq('cooking turns meat into food', [G.inv.roastVenison, G.inv.huntersStew, G.inv.venison || 0, G.inv.gameMeat || 0], [1, 1, 0, 0]);
  pick(/Back/); pick(/Stitch a bedroll/); eq('two hides make a bedroll', [G.inv.bedroll, G.inv.deerHide || 0], [1, 0]); closeAll();
  P().maxHp = P().hp = 200; const mh = P().maxHp;
  EXT.actions.lifeEat('roastVenison'); step(3);
  eq('eating gives a timed buff', [!!L.buffs.meal, EXT.stat('maxHp') >= 30, P().maxHp - mh, G.inv.roastVenison || 0], [true, true, 30, 0]);
  L.buffs.meal.t = 0.05; step(4); eq('the buff runs out', [!!L.buffs.meal, P().maxHp - mh], [false, 0]);
  god();
  // ---- 4. wolves run a deer down
  fresh(); tp(110, 60); for (const e of [...W.list]) { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); } W.list.length = 0;
  W.spawnGroup('deer', 110, 105, 2); const prey = W.list.slice();
  const xp0 = P().xp, lv0 = P().level;
  truthy('a hunt starts', W.startHunt());
  eq('two wolves are loosed', W.hunters.length, 2);
  let killedAt = -1; for (let i = 0; i < 1200 && killedAt < 0; i++) { step(1, 0.05); tp(110, 60); if (prey.some(e => e.dead)) killedAt = i * 0.05; }
  out.huntSeconds = killedAt;
  truthy('the wolves bring one down', killedAt > 0);
  eq('the player gets no credit for it', [P().xp, P().level], [xp0, lv0]);
  truthy('the wolves feed', W.hunters.every(w => w.prey && w.prey.feeding));
  // ---- 5. swarms
  fresh(); G.time = 12; __mods.weather.setWeather('clear', true); tp(110, 60); step(400, 0.05);
  const M = W.meshes();
  truthy('ground birds are out', W.flocks.some(f => f.on));
  const fl = W.flocks.find(f => f.on), fi0 = W.flocks.indexOf(fl) * 8, y0 = W.bird[fi0].y;
  tp(fl.x + 3, fl.z); step(40, 0.05);
  truthy('a flock takes off when disturbed', fl.state === 1 && W.bird[fi0].y > y0 + 3);
  truthy('hawks and ravens circle by day', [24, 25, 26, 27].every(i => W.bird[i].on && W.bird[i].y > ST.ground(W.bird[i].x, W.bird[i].z) + 20));
  tp(60, 30); step(200, 0.05); out.meadow = L.biomeAt(60, 30); truthy('butterflies in a meadow by day', W.meadow.on && M.flies.visible);
  tp(-80, 52); let shore = null; for (let a = 0; a < 6.28 && !shore; a += 0.1) for (let r = 5; r < 45 && !shore; r += 1) { const x = -110 + Math.cos(a) * r, z = 70 + Math.sin(a) * r; if (ST.ground(x, z) > 0.4 && ST.ground(x, z) < 1.2) shore = [x, z]; }
  tp(shore[0], shore[1]); step(120, 0.05); truthy('fish show in the shallows', W.fish.on && M.fish.visible && ST.ground(W.fish.x, W.fish.z) < -0.3);
  G.time = 23; step(200, 0.05); truthy('fireflies by the water at night', W.glow.on && M.fireflies.visible);
  truthy('no butterflies or hawks at night', !W.meadow.on && !W.bird[24].on);
  G.time = 19; tp(-150, -128); step(80, 0.05); truthy('bats at the barrow mouth at dusk', !!W.bats() && W.bird[28].on);
  G.time = 12; step(80, 0.05); truthy('bats gone by day', !W.bats());
  // ---- 6. nothing lives inside an instance
  fresh(); tp(-150, -129); step(100, 0.05);
  const before = wildIn().length;
  killAll(e => !e.def.wild && Math.hypot(e.pos.x + 150, e.pos.z + 125) < 60); calm();
  const door = G.interactables.find(i => i.delve === 'depths'); door.act(); UI.chooseOption(0); closeAll();
  truthy('inside an instance', !!G.instance);
  step(300, 0.05);
  eq('no wildlife in or during an instance', [W.list.length, G.enemies.filter(e => e.def.wild).length, W.hunters.length], [0, 0, 0]);
  out.wildBeforeInstance = before;
  return out;
}
