// Tracked quests. The player pins the quests to follow in the journal; the tracker on the HUD, the compass,
// the minimap and the map show only those. A new quest is pinned by itself while there is room, so nobody
// has to open the journal to get a marker. Saved with the game (data.tracked).
import { G } from './state.js';
import { QUESTS } from './data.js';
import { on } from './ext.js';
import { questTargets } from './logic.js';

export const MAX_AUTO = 4;        // a new quest pins itself while fewer than this are pinned
let T = {};                        // quest id -> true
G.tracked = T;
export const isPinned = (id) => !!T[id];
export const pinnedIds = () => Object.keys(T).filter(id => G.quests[id] && !G.quests[id].done && QUESTS[id]);
export function setPin(id, on_) { if (on_) T[id] = true; else delete T[id]; }
export function togglePin(id) { setPin(id, !T[id]); return !!T[id]; }
// targets of the pinned quests only: [{ x, z, id, title }]
export function pinnedTargets() { return questTargets().filter(q => T[q.id]); }
function pinDefault() {
  T = G.tracked = {};
  const ids = Object.keys(G.quests).filter(id => !G.quests[id].done && QUESTS[id]).sort((a, b) => ((b === 'main') - (a === 'main')) || (!!QUESTS[b].main - !!QUESTS[a].main));
  for (const id of ids.slice(0, MAX_AUTO)) T[id] = true;
}
on('newGame', pinDefault);
on('save', (d) => { d.tracked = Object.keys(T); });
on('load', (d) => { if (Array.isArray(d.tracked)) { T = G.tracked = {}; for (const id of d.tracked) if (QUESTS[id]) T[id] = true; } else pinDefault(); });
on('questStart', (id) => { if (QUESTS[id] && (QUESTS[id].main || pinnedIds().length < MAX_AUTO)) T[id] = true; });
on('questDone', (id) => { delete T[id]; });
