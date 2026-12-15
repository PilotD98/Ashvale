(() => { const { G, P, step, enter, live, god, tp } = T; const R = {}; const S = __mods.steer;
  enter('depths'); god(); const run = G.instance, K = run.def.K, nav = K.nav;
  R.nodes = nav.nodes.length; R.regions = K.regions.length;
  // find a doorway pair: an inside node (a) and its outside node (b) of the same piece, then the room centre c
  for (const e of [...live()]) { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); }
  const out = [];
  for (let i = 0; i < nav.nodes.length && out.length < 4; i++) {
    const c = nav.nodes[i]; if (i && nav.nodes[i - 1].grp === c.grp) continue;        // first node of a piece = its centre
    const a = nav.edges[i].map(j => nav.nodes[j]).find(n => n.grp === c.grp); if (!a) continue;
    const ai = nav.nodes.indexOf(a), b = nav.edges[ai].map(j => nav.nodes[j]).find(n => n.grp === c.grp && n !== c && Math.hypot(n.x - a.x, n.z - a.z) < 4.5); if (!b) continue;
    if (!S.pathClear(a.x, a.z, b.x, b.z, 0.3)) { (R.closed = R.closed || []).push(c.grp); continue; }   // a shut gate: nothing should get through
    // door axis a->b; the enemy starts inside the room, well to one side of the door, so the straight line to the player crosses the wall
    const ux = (b.x - a.x), uz = (b.z - a.z), ul = Math.hypot(ux, uz), dx = ux / ul, dz = uz / ul, px = -dz, pz = dx;
    let ex, ez, ok = false;
    for (const side of [1, -1]) for (const off of [5, 4, 3, 2.6, 6]) { ex = a.x - dx * 0.5 + px * off * side; ez = a.z - dz * 0.5 + pz * off * side;
      const tx = b.x + dx * 2.5, tz = b.z + dz * 2.5;
      const inRoom = K.regions.some(r => ex - K.ox > r.x0 + 0.8 && ex - K.ox < r.x1 - 0.8 && ez - K.oz > r.z0 + 0.8 && ez - K.oz < r.z1 - 0.8); if (!inRoom) continue;
      if (!S.pathClear(ex, ez, tx, tz, 0.4)) { ok = true; break; } if (ok) break; }
    if (!ok) continue;
    const tx = b.x + dx * 2.5, tz = b.z + dz * 2.5;
    P().pos.set(tx, P().pos.y, tz); P().vel.set(0, 0, 0); step(2);
    const y = P().pos.y;
    const e = __mods.EN.spawnEnemy('draugr', ex, ez, { temp: true, state: 'chase' }); e.inst = true; e.pos.y = y; e.state = 'chase';
    const d0 = Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z), clear0 = S.pathClear(e.pos.x, e.pos.z, P().pos.x, P().pos.z, 0.4);
    let t = 0, dmin = d0; const hp0 = P().hp;
    while (t < 400) { step(10); t += 10; P().pos.set(tx, P().pos.y, tz); const d = Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z); dmin = Math.min(dmin, d); if (d < 2.2 || e.dead) break; }
    out.push({ piece: c.grp, d0: +d0.toFixed(1), straightClear: clear0, frames: t, dEnd: +Math.hypot(e.pos.x - P().pos.x, e.pos.z - P().pos.z).toFixed(1), dmin: +dmin.toFixed(1), state: e.state, hit: P().hp < hp0 });
    G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1);
  }
  R.runs = out; R.stats = S.stats; return R; })()
