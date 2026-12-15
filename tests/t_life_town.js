// Town life: every scheduled NPC reaches each of its daily spots over a simulated day, without stalling,
// and can be talked to at each. Usage: ASH_URL=... python3 tests/run.py tests/t_life_town.js
async () => {
  const L = __life, T = L.town, ids = Object.keys(T.SCHED);
  const npc = (id) => G.npcs.find(n => n.id === id);
  const spot = (n, slot) => T.SCHED[n.id][slot] || n.life.work;
  for (const base of [[30, 30], [318, 66]]) {
    fresh(); __mods.weather.setWeather('clear', true); G.time = 5.6; T.snapAll(); tp(base[0], base[1]);
    const tag = base[0] > 100 ? 'B' : 'A';
    const stall = {}, last = {}, moved = {}, seen = {};
    for (const id of ids) { stall[id] = 0; moved[id] = 0; seen[id] = {}; const n = npc(id); last[id] = [n.pos.x, n.pos.z]; }
    const log = [];
    let t0 = G.time, hours = 0, nextCheck = 0;
    const checks = [[12, 'work'], [20.3, 'eve'], [23.6, 'home']];
    while (hours < 23.9) {
      step(20, 0.1);                                  // 2 s of game time
      tp(base[0], base[1]); P().hp = P().maxHp; calm();
      hours += ((G.time - t0) % 24 + 24) % 24; t0 = G.time;
      for (const id of ids) {
        const n = npc(id), d = Math.hypot(n.pos.x - last[id][0], n.pos.z - last[id][1]);
        moved[id] += d; last[id] = [n.pos.x, n.pos.z];
        if (n.life.path) stall[id] = d < 0.2 ? stall[id] + 2 : 0; else stall[id] = 0;
        if (stall[id] > 14) out[`FAIL ${tag} ${id} stalled at ${n.pos.x.toFixed(1)},${n.pos.z.toFixed(1)} ${G.time.toFixed(2)}h`] = n.life.want;
        if (!n.life.path) seen[id][n.life.slot] = true;
      }
      if (nextCheck < checks.length && ((G.time - checks[nextCheck][0]) % 24 + 24) % 24 < 0.2) {
        const [, slot] = checks[nextCheck++];
        const row = [];
        for (const id of ids) {
          const n = npc(id), s = spot(n, slot), d = Math.hypot(n.pos.x - s[0], n.pos.z - s[1]);
          row.push(`${id}:${d.toFixed(1)}`);
          truthy(`${tag} ${id} at its ${slot} spot`, d < 0.7 && !n.life.path);
          let ok = false; try { const o = talk(id); ok = o.length > 0; } catch (e) { out[`FAIL ${tag} talk ${id} ${slot}`] = String(e).slice(0, 200); }
          if (ok && slot === 'home' && ['ysolde', 'ylva', 'halvard'].includes(id)) { pick(/wares|remedies|what you have/); truthy(`${tag} ${id} shop is shut at night`, /shut|locked|closed/i.test(say()) && G.ui === 'dialogue'); }
          if (ok && slot === 'work' && id === 'ysolde') { pick(/wares/); eq(`${tag} ysolde trades by day`, G.ui, 'shop'); }
          closeAll(); tp(base[0], base[1]);
        }
        log.push(`${slot}@${G.time.toFixed(2)} ` + row.join(' '));
      }
    }
    out[`${tag} log`] = log;
    out[`${tag} walked (m)`] = ids.map(id => `${id}:${moved[id].toFixed(0)}`).join(' ');
    for (const id of ids) { const want = ['work', ...(T.SCHED[id].eve ? ['eve'] : []), 'home']; truthy(`${tag} ${id} stood in every slot`, want.every(s => seen[id][s])); truthy(`${tag} ${id} walked`, moved[id] > 20); }
    out[`${tag} npc.pos matches mesh`] = G.npcs.every(n => Math.hypot(n.pos.x - n.mesh.position.x, n.pos.z - n.mesh.position.z) < 0.01);
    out[`${tag} folk`] = T.folk.map(p => `${p.name}:${p.mode || ''}${p.hidden ? '(in)' : ''}@${p.pos.x.toFixed(0)},${p.pos.z.toFixed(0)}`).join(' ');
  }
  return out;
}
