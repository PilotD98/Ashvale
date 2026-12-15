(() => { const G = __G, LG = __mods.LG, UI = __mods.UI;
  for (const id of ['wolves', 'herbs', 'hollow']) if (!G.quests[id]) LG.startQuest(id);
  __step(130, 0.05, false);
  LG.addItem('healthPotion', 2); LG.addGold(120); UI.notify('Maren: "The frost came early this year."', 'bark'); UI.notify('Discovered: Ashvale'); LG.save(true);
  let box = document.getElementById('deed-toasts'); if (!box) { box = document.createElement('div'); box.id = 'deed-toasts'; document.body.appendChild(box); }
  for (const n of ['First Blood', 'Wayfarer']) { const el = document.createElement('div'); el.className = 'deed-toast'; el.innerHTML = `<div class="di">⚔</div><div class="dt"><div class="dh">Deed done</div><div class="dn">${n}</div><div class="dr">+50 gold</div></div><div class="dp">+10</div>`; box.appendChild(el); }
  __step(3, 0.05, false);
  const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
  return { hint: __mods.hints.currentHint(), minimap: r('minimap'), hintcard: r('hintcard'), tracker: r('quest-tracker'), notifs: r('notifs'), feed: r('lootfeed'), toasts: r('deed-toasts'), saveind: r('saveind'), bottom: r('bottom'), clock: r('clock'), compass: r('compass') }; })()
