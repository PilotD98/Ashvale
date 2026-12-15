(() => { const G = __G, R = {}; const tr = () => document.getElementById('quest-tracker').textContent;
  // tracker: pin / unpin through the journal button
  for (const id of ['wolves', 'herbs', 'hollow']) if (__mods.EXT && !G.quests[id]) { try { __mods.LG.startQuest(id); } catch (e) { R['e_' + id] = String(e); } }
  __step(4, 0.05, false); R.quests = Object.keys(G.quests); R.tracked0 = Object.keys(G.tracked); R.tracker0 = tr();
  __mods.UI.openJournal('quests');
  const btns = [...document.querySelectorAll('#panel [data-act="pin"]')]; R.pinButtons = btns.map(b => b.dataset.arg + ':' + b.textContent);
  const id = btns[btns.length - 1].dataset.arg; btns[btns.length - 1].click();
  R.unpinned = id; R.trackedAfterUnpin = Object.keys(G.tracked); back(); __step(4, 0.05, false); R.tracker1 = tr();
  __mods.UI.openJournal('quests'); document.querySelector(`#panel [data-act="pin"][data-arg="${id}"]`).click(); back(); __step(4, 0.05, false); R.tracker2 = tr();
  return R; })()
