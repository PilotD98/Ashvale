(() => { const G = __G, R = {}; const st = (n) => __step(n, 0.05, false);
  R.afterDismiss = [__mods.hints.currentHint(), __mods.hints.hintsSeen()];
  st(60); R.next = __mods.hints.currentHint();
  // minimap
  const cv = __mods.map.canvas(); R.mmFrames = __mods.map.frames(); R.mmVisible = cv && cv.parentNode.style.display !== 'none';
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let nz = 0; const cols = new Set(); for (let i = 0; i < d.length; i += 4 * 37) { if (d[i + 3]) nz++; cols.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); }
  R.mmOpaque = nz; R.mmColours = cols.size;
  // quest marker: yellow tri where the tracked quest target is (north-up to make the maths plain)
  const mods = __mods; const tg = mods.LG.questTargets(); R.targets = tg.map(q => [q.id, Math.round(q.x), Math.round(q.z)]); R.tracked = Object.keys(G.tracked);
  R.rect = (() => { const r = cv.parentNode.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })();
  return R; })()
