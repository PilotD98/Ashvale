(() => { const G = __G, R = {}; const P = G.player; const cv = __mods.map.canvas(), ctx = cv.getContext('2d');
  // north-up was set through the Settings UI before this; put the player 30 m south-west of the first tracked target
  const q = __mods.LG.questTargets().find(t => G.tracked[t.id]); P.pos.x = q.x - 20; P.pos.z = q.z + 25; __step(3, 0.05, false); __mods.map.drawMinimap();
  const sc = (cv.width / 2) / 62, px = Math.round(cv.width / 2 + (q.x - P.pos.x) * sc), py = Math.round(cv.height / 2 + (q.z - P.pos.z) * sc);
  const yellow = (x, y) => { const d = ctx.getImageData(x - 3, y - 4, 7, 7).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 220 && d[i + 1] > 170 && d[i + 2] < 100) n++; return n; };
  R.markerAtTarget = yellow(px, py); R.markerElsewhere = yellow(cv.width - px, cv.height - py);
  // untrack: marker goes
  delete G.tracked[q.id]; __mods.map.drawMinimap(); R.afterUnpin = yellow(px, py); G.tracked[q.id] = true;
  R.opt = JSON.parse(localStorage.getItem('ashvale_qol_v1'));
  return R; })()
