// Story engine (story-core.js): the shared machinery behind the second main questline and the side quests.
//   - story flags and boons (lasting stat bonuses earned from quests)
//   - story interactables (clues, letters, things to dig up) that survive new game / load
//   - story NPCs whose presence and position follow the state of the quests
//   - story spawn groups (camps and ambushes that exist only while a quest wants them)
//   - extra objective kinds on quest stages: reach {x,z,r}, inspect [ids], gather {item: n}
// The quests themselves are scripted in story-main.js, story-side.js and story-lore.js.
import * as THREE from 'three';
import { G } from './state.js';
import { QUESTS, ITEMS, WEAPONS, ARMORS } from './data.js';
import { on, emit, addStatProvider, refreshStats, registerInvSection, registerPlace } from './ext.js';
import { ground, roadDist } from './world.js';
import { addNPC, removeNPC, spawnEnemy } from './entities.js';
import { setStage, completeQuest, startQuest, addItem, giveWeapon, giveArmor, node, bye } from './logic.js';
import { notify, banner, openDialogue, esc } from './ui.js';
import { sfx } from './audio.js';
import { SF, BOONS, stageOf, isDone } from './story-data.js';
import { PROPS } from './story-places.js';

export { SF, stageOf, isDone };
export const active = (id) => !!(G.quests[id] && !G.quests[id].done);
export const at = (id, ...stages) => stages.includes(stageOf(id));
export const between = (id, a, b) => { const s = stageOf(id); return s >= a && s <= b; };
export const playerNear = (x, z, r) => Math.hypot(G.player.pos.x - x, G.player.pos.z - z) < r;
export const isNight = () => G.time >= 20 || G.time < 5;

// ---------------------------------------------------------------- progress helpers
export function advance(id, stage) { setStage(id, stage); syncWorld(); }
// Finish a quest, remembering which way it went (shown in the journal and the epilogue).
export function finish(id, outcome) {
  if (outcome) SF().out[id] = outcome;
  if (G.quests[id] && !G.quests[id].done) completeQuest(id);
  syncWorld();
}
export function begin(id) { if (!G.quests[id]) startQuest(id); checkObjectives(); syncWorld(); }

// Unique gear is put on only when it is better than what the player is using.
export function awardWeapon(id) {
  if (G.owned.weapons.includes(id)) return;
  if (WEAPONS[id].dmg > WEAPONS[G.equip.weapon].dmg) giveWeapon(id);
  else { G.owned.weapons.push(id); notify(`+ ${WEAPONS[id].name} (in your pack)`, 'gold'); }
}
export function awardArmor(id) {
  if (G.owned.armors.includes(id)) return;
  if (ARMORS[id].armor > ARMORS[G.equip.armor].armor) giveArmor(id);
  else { G.owned.armors.push(id); notify(`+ ${ARMORS[id].name} (in your pack)`, 'gold'); }
}
export function take(id, n = 1) { const have = G.inv[id] || 0; if (have <= n) delete G.inv[id]; else G.inv[id] = have - n; }

// ---------------------------------------------------------------- boons
export function grantBoon(id) {
  if (SF().boons[id]) return;
  SF().boons[id] = true; refreshStats();
  notify(`${BOONS[id].name}: ${BOONS[id].desc}`, 'gold'); sfx.heal();
}
export const hasBoon = (id) => !!SF().boons[id];
const boonTotals = {};
addStatProvider(() => {
  if (!G.player) return null;
  for (const k in boonTotals) delete boonTotals[k];
  const b = SF().boons;
  for (const id in b) {
    const B = BOONS[id]; if (!b[id] || !B || (B.armor && G.equip.armor !== B.armor)) continue;
    for (const k in B.stats) boonTotals[k] = k.endsWith('Mul') ? (boonTotals[k] ?? 1) * B.stats[k] : (boonTotals[k] || 0) + B.stats[k];
  }
  return boonTotals;
});
registerInvSection(() => {
  const ids = Object.keys(SF().boons).filter(id => SF().boons[id] && BOONS[id]);
  if (!ids.length) return '';
  return '<h3>Boons</h3>' + ids.map(id => `<div class="row"><span>${esc(BOONS[id].name)}</span><span class="dim small">${esc(BOONS[id].desc)}${BOONS[id].armor && G.equip.armor !== BOONS[id].armor ? ' <i>(not worn)</i>' : ''}</span></div>`).join('');
});

// ---------------------------------------------------------------- interactables
// def: { id, x, z, range, label: string | () => string, show: () => bool, act: (def) => void, visible?: () => bool }
// A prop built in story-places.js under the same id is shown and hidden with it (or by `visible`).
const its = [];
export function addIt(def) { its.push(def); return def; }
function pushIts() {
  for (const d of its) {
    if (!d.it) d.it = { kind: 'custom', sid: d.id, pos: new THREE.Vector3(d.x, 0, d.z), range: d.range || 3, label: '', gone: true, act: () => d.act(d) };
    d.it.pos.y = ground(d.x, d.z);
    if (!G.interactables.includes(d.it)) G.interactables.push(d.it);
  }
  refreshIts();
}
function refreshIts() {
  for (const d of its) {
    if (!d.it) continue;
    const show = !!d.show();
    d.it.gone = !show; d.it.label = typeof d.label === 'function' ? d.label() : d.label;
    const m = PROPS[d.id]; if (m) m.visible = d.visible ? !!d.visible() : show;
  }
  for (const id in propRules) if (PROPS[id]) PROPS[id].visible = !!propRules[id]();
}
// scenery with no interaction of its own that still comes and goes with the story
const propRules = {};
export function propWhen(id, fn) { propRules[id] = fn; }

// Something to read or examine. Marks itself seen, hands over an item if it has one, shows its text.
// def adds: quest (id it belongs to), stages [a, b] (inclusive; default any while active), title, text,
// item, again (stays readable after the first look), then(def) called after the first look.
export function clue(def) {
  return addIt({
    range: 3, ...def,
    show: def.show || (() => {
      if (SF().seen[def.id] && !def.again) return false;
      if (!def.quest) return true;
      if (!active(def.quest)) return false;
      return !def.stages || between(def.quest, def.stages[0], def.stages[1]);
    }),
    act: (d) => {
      const first = !SF().seen[d.id];
      SF().seen[d.id] = true;
      if (first && d.item) addItem(d.item);
      if (first && d.then) d.then(d);
      checkObjectives(); syncWorld();
      const text = typeof d.text === 'function' ? d.text() : d.text;
      if (text) read(d.title || d.label, text);
    },
  });
}
export function read(title, text, options) { openDialogue(node(typeof title === 'function' ? title() : title, text, options || [bye('Step back.')])); }

// ---------------------------------------------------------------- story NPCs
// def: { id, name, look, at: () => ({ x, z, yaw? }) | null, talk: (npc, helpers) => node }
const storyNPCs = [];
export function addStoryNPC(def) { storyNPCs.push(def); }
function syncNPCs() {
  if (!G.scene) return;
  for (const d of storyNPCs) {
    const want = d.at(), cur = G.npcs.find(n => n.id === d.id), key = want ? `${want.x},${want.z}` : '';
    if (cur && cur.storyKey === key) continue;
    if (cur) removeNPC(d.id);
    if (want) { const n = addNPC({ id: d.id, name: d.name, x: want.x, z: want.z, yaw: want.yaw, look: d.look, talk: d.talk }); n.storyKey = key; }
  }
}

// ---------------------------------------------------------------- story spawns
// group: { id, tag, list: [[type, x, z, n, spread]], when: () => bool, opts?: object }. Present only while
// `when` holds; if it stops holding, the living members are quietly removed (and kept removed).
const groups = [];
let spawned = {};
export function addGroup(g) { groups.push(g); }
function removeTagged(tag) {
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.tag === tag && !e.dead) { G.scene.remove(e.mesh); G.enemies.splice(i, 1); if (G.target === e) G.target = null; }
  }
}
export { removeTagged };
function syncSpawns() {
  if (!G.scene || !G.player) return;
  for (const g of groups) {
    const want = !!g.when();
    if (want && !spawned[g.id]) {
      spawned[g.id] = true;
      for (const [type, x, z, n = 1, spread = 0] of g.list) for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, r = Math.random() * spread;
        const e = spawnEnemy(type, x + Math.cos(a) * r, z + Math.sin(a) * r, { tag: g.tag, ...(g.opts || {}) });
        if (g.each) g.each(e);
      }
    } else if (!want) { spawned[g.id] = false; removeTagged(g.tag); }
  }
}

// ---------------------------------------------------------------- objectives
// Checked a few times a second, so anything done out of order is picked up as soon as its stage arrives.
export function checkObjectives() {
  const P = G.player; if (!P) return;
  for (const id in G.quests) {
    const q = G.quests[id], def = QUESTS[id]; if (q.done || !def) continue;
    const st = def.stages[q.stage]; if (!st) continue;
    if (st.reach) { if (playerNear(st.reach.x, st.reach.z, st.reach.r)) setStage(id, q.stage + 1); }
    else if (st.inspect) { if (st.inspect.every(c => SF().seen[c])) setStage(id, q.stage + 1); }
    else if (st.gather) {
      const need = typeof st.gather === 'function' ? st.gather() : st.gather;
      if (Object.keys(need).every(k => (G.inv[k] || 0) >= need[k])) setStage(id, q.stage + 1);
    }
  }
}

// ---------------------------------------------------------------- wiring
export function syncWorld() { syncNPCs(); syncSpawns(); refreshIts(); }
export const sync = syncWorld;
// the story's people are built with the world (behind the loading screen), not when a game starts
registerPlace(() => syncNPCs());
on('newGame', () => { spawned = {}; pushIts(); syncWorld(); });
on('load', () => { spawned = {}; SF(); pushIts(); syncWorld(); });
on('questStart', () => syncWorld());
on('questStage', () => syncWorld());
on('questDone', () => syncWorld());
on('item', () => checkObjectives());
let slowT = 0;
on('tick', (dt) => {
  slowT -= dt; if (slowT > 0) return;
  slowT = 0.3;
  checkObjectives(); refreshIts();
  // members of a group that should not be here (re-grown by the core's respawn timer) are removed again
  for (const g of groups) if (!g.when()) { if (G.enemies.some(e => e.tag === g.tag && !e.dead)) removeTagged(g.tag); }
});

// A quieter notification for things NPCs call out as you pass.
const style = document.createElement('style');
style.textContent = '.notif.bark { border-left-color: #8a7a5a; color: #cfc4a8; font-style: italic; font-size: 13px; background: rgba(0,0,0,.38); }' +
  '.epilogue { max-width: 760px; text-align: left; max-height: 86vh; overflow-y: auto; padding: 26px 34px; background: rgba(10,8,6,.86); border: 1px solid #5a4a30; }' +
  '.epilogue h2 { text-align: center; color: var(--gold); letter-spacing: 5px; font-weight: normal; margin: 0 0 2px; } .epilogue .sub { text-align: center; color: #cfc4a8; font-style: italic; margin-bottom: 14px; }' +
  '.epilogue p { line-height: 1.5; margin: 9px 0; } .epilogue p b { color: #e8d8a8; font-weight: normal; letter-spacing: 1px; } .epilogue .menu { display: flex; justify-content: center; margin-top: 14px; }';
document.head.appendChild(style);

// test and console handle
window.__storyProps = PROPS;
window.__story = { ground, roadDist, SF, sync: syncWorld, checkObjectives, its, groups, storyNPCs, emit };
