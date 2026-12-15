(() => { const G = __G, R = {}; const st = (n) => __step(n, 0.05, false);
  st(120);   // 6 s: the first guide card should be up
  R.hint1 = __mods.hints.currentHint();
  R.cardShown = document.getElementById('hintcard').className;
  return R; })()
