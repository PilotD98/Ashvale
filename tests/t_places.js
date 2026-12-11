async () => {
  fresh();
  const g = ST.ground;
  // every story interactable and NPC stands on dry ground
  const wet = ST.its.filter(d => g(d.x, d.z) < 0.5).map(d => d.id);
  eq('interactables on dry ground', wet, []);
  truthy('interactable count', ST.its.length >= 20 && ST.its.length);
  const npcs = G.npcs.map(n => n.id);
  for (const id of ['osric', 'leif', 'ingrid', 'dagny', 'bera', 'tove']) truthy('npc present ' + id, npcs.includes(id));
  eq('veyra hidden at start', npcs.includes('veyra'), false);
  eq('npcs dry', G.npcs.filter(n => g(n.pos.x, n.pos.z) < 0.5).map(n => n.id), []);
  // new places: dry, clear of roads and of the old places
  const L = { chapel: [-178, 118], hermit: [20, -272], crownstones: [-290, -10], thornwick: [-152, 224] };
  for (const k in L) { const [x, z] = L[k]; truthy('place dry+off road ' + k, g(x, z) > 2 && ST.roadDist(x, z) > 20 && [g(x, z).toFixed(1), Math.round(ST.roadDist(x, z))]); }
  // the paymaster's path is dry all the way
  const path = [[4, 262], [-40, 252], [-80, 246], [-115, 238], [-146, 227]]; let mn = 99;
  for (let i = 0; i < path.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) mn = Math.min(mn, g(path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t));
  truthy('chase path dry', mn > 0.8 && +mn.toFixed(1));
  out.guards = G.enemies.filter(e => e.tag === 'hollowG').map(e => e.type);
  // walk the world for a while near each new place: nothing throws
  for (const k in L) { tp(L[k][0] + 6, L[k][1] + 14); step(40); }
  out.discovered = Object.keys(G.flags.discovered);
  const look = (x, z, tx, tz, time = 12) => `(() => { const P = __G.player; __G.time = ${time}; for (const e of __G.enemies) { e.state = 'idle'; } P.maxHp = P.hp = 1e7; P.pos.set(${x}, __story.ground(${x}, ${z}), ${z}); P.vel.set(0,0,0); P.yaw = Math.atan2(-(${tx} - ${x}), -(${tz} - ${z})); P.pitch = ${0}; __G.ui = null; for (const e of [...__G.enemies]) if (Math.hypot(e.pos.x - ${x}, e.pos.z - ${z}) < 60 && !e.dead) { __G.scene.remove(e.mesh); __G.enemies.splice(__G.enemies.indexOf(e), 1); } __step(3, 0.016, true); })()`;
  out.__shots = [
    ['chapel', look(-172, 138, -178, 118)], ['chapel2', look(-190, 112, -172, 120)],
    ['hermit', look(27, -262, 20, -273)], ['crown', look(-290, 18, -290, -10)], ['crown2', look(-272, -2, -290, -10, 22)],
    ['thornwick', look(-126, 228, -152, 224)], ['thornwick2', look(-146, 236, -152, 223)],
    ['osric', look(24.5, -271.5, 21.8, -274.2)], ['leif', look(19.2, 32.8, 17, 31)], ['bera', look(-11.8, 4.6, -14, 3)],
    ['ingrid', look(311.2, 59.8, 309, 58)], ['dagny', look(18.4, 206, 16, 204)], ['tove', look(-250, 156.5, -249, 151.5)],
    ['ghost', look(-66, 69, -70, 66, 22)], ['duck', look(-133, 71, -137, 67)],
  ];
  return out;
}
