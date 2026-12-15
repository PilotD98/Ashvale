// Extension points. Feature modules (achievements, delves, loot, weather, music, settings...) plug
// into the core through this file instead of editing the core files, so they stay independent.
// This module imports nothing from the game, so anything may import it without cycles.
//
// EVENTS  on(name, fn) / emit(name, a, b). The core emits:
//   tick(dt)                 every simulated frame while playing with no menu open
//   frame(dt)                every frame, playing or not (title screen and menus included)
//   newGame()                after a new game has been set up
//   save(data)               before the save is written: add your own fields to `data`
//   load(data)               after a save has been applied: read your fields back (they may be missing)
//   kill(e)                  an enemy died (e.type, e.def, e.elite, e.temp, e.tag, e.name, e.lvl)
//   loot(e, L)               the player searched corpse e; L is its loot table
//   chest(it)                a world chest was opened
//   item(id, n, silent)  gold(n, silent)   the player gained items / gold (n may be negative for gold spent)
//   saved(silent)  saveFailed(full)        the save was written / could not be (full: storage quota)
//   xp(n)  levelUp(level)
//   discover(locId)  travel(locId)
//   questStart(id)  questStage(id, stage)  questDone(id)
//   bounty(def)              a bounty was paid out
//   worldEvent(id)           a world event fired (ambush, hunt, risen, star, peddler, champion)
//   hit(e, dmg, o)           the player damaged enemy e (o.melee / o.spell / o.crit)
//   hurt(amount, kind, src)  the player took damage (after armor)
//   parry(src)  dodge()  death()  cast(abilityId)  potion(itemId)  shout()
//   craft(kind, id)          kind: 'temper' | 'rune' | 'brew'
//   skillUp(skillId, level)  perk(perkId)
// The interface modules emit:
//   lowHealth(on)            the player dropped under / climbed back over a quarter health (audio may add a heartbeat)
//   heartbeat()              one beat, about once a second while health is low
//   heavyWindup(e)           enemy e has begun a heavy, telegraphed attack
//   photo(on)                photo mode was entered / left
//   slot(n)                  the active save slot changed
// Instances (instances.js) emit:
//   instanceEnter(id, tier)  instanceLeave(id, reason)   reason: 'exit' | 'death' | 'done' | 'reset'
//   instanceClear({ id, tier, time })      a delve's boss fell (id 'depths' | 'deep' | 'sanctum', tier 0/1/2, time in seconds)
//   instanceLoot({ id, tier, chestPos })   the reward chest of a cleared delve was opened
//   arenaWave({ wave })                    a Proving Ground wave was beaten
// Feature modules emit a few of their own (listen freely, they may never fire in a given build):
//   instanceClear({ id, tier, time })  instanceLoot({ id, tier, chestPos })  arenaWave({ wave })   (delves)
//   jewel(item)  salvage(item, dust)  reforge(kind, item)                                           (gear.js)
//   bookRead(id)  studied(enemyType)  met(npcId)                                                    (codex.js)
//   deed(def, tier)                                                                                 (achievements.js)
//   timeSkip(hours)  the clock jumped (sleeping, sitting)   rideBlocked(what)  an attack/spell/shout was tried in the saddle   (life*.js)
const listeners = {};
export function on(name, fn) { (listeners[name] || (listeners[name] = [])).push(fn); }
export function emit(name, a, b, c) { const l = listeners[name]; if (l) for (let i = 0; i < l.length; i++) l[i](a, b, c); }

// STATS  addStatProvider(() => ({ dmgMul: 1.1, armor: 12, maxHp: 20 })). Keys ending in "Mul" multiply
// together (default 1); every other key adds up (default 0). The core reads:
//   dmgMul (melee), spellMul, armor, maxHp, maxMp, maxSp, critChance (0–1, melee), lifesteal (0–1, melee),
//   dmgTakenMul, goldMul, xpMul, speedMul, hpRegen (per second), enemyHpMul, enemyDmgMul.
// Values are recomputed once per frame; call refreshStats() after changing something mid-frame.
const providers = [];
let cache = {};
export function addStatProvider(fn) { providers.push(fn); refreshStats(); }
export function refreshStats() {
  const c = {};
  for (const p of providers) { const o = p(); if (!o) continue; for (const k in o) { if (k.endsWith('Mul')) c[k] = (c[k] ?? 1) * o[k]; else c[k] = (c[k] || 0) + o[k]; } }
  cache = c;
}
export const stat = (key) => cache[key] ?? (key.endsWith('Mul') ? 1 : 0);

// COMBAT  addHitMod((e, h) => void) runs just before the player's damage lands on enemy e.
// h = { dmg, crit, melee, spell }: change h.dmg or h.crit in place (bestiary bonuses, gear effects).
export const hitMods = [];
const HIT = { dmg: 0, crit: false, melee: false, spell: false };
export function addHitMod(fn) { hitMods.push(fn); }
export function runHitMods(e, dmg, crit, o) {
  HIT.dmg = dmg; HIT.crit = crit; HIT.melee = !!o.melee; HIT.spell = !!o.spell;
  for (let i = 0; i < hitMods.length; i++) hitMods[i](e, HIT);
  return HIT;
}

// UI
// registerTab({ id, label, key, html: () => string, after: (panelEl) => void })   a journal tab; `key` is the hint shown beside the label
// registerAction(name, (arg, el) => void)        handler for any <button data-act="name" data-arg="..."> in a panel
// registerHud((dt) => void)                      called every HUD update; draw into your own element
// registerInvSection(() => string)               extra HTML appended to the left column of the Inventory tab
// registerPauseItem(() => string)                extra HTML (usually a button with data-act) in the pause menu
export const tabs = [], actions = {}, huds = [], invSections = [], pauseItems = [];
export function registerTab(t) { tabs.push(t); }
export function registerAction(name, fn) { actions[name] = fn; }
export function registerHud(fn) { huds.push(fn); }
export function registerInvSection(fn) { invSections.push(fn); }
export function registerPauseItem(fn) { pauseItems.push(fn); }
// registerEsc(uiName, fn)                        what Escape does while G.ui === uiName (screens the core does not know)
// registerBuff(() => [{ icon, label, t, max, bad }])   extra entries for the row of active effects above the health bar
//                                                (t: seconds left, max: full duration for the timer ring, bad: a harmful effect)
export const uiEsc = {}, buffs = [];
// mapView.html() / mapView.mount(): the journal's Map tab, supplied by map.js (the core falls back to a plain note without it)
export const mapView = {};
export function registerEsc(name, fn) { uiEsc[name] = fn; }
export function registerBuff(fn) { buffs.push(fn); }

// MARKERS  registerMarker({ id, x, z, icon, label, kind, show: () => bool, travel: locId })
// A fixed place worth showing on the compass, the minimap and the map that is not one of data.js LOCATIONS
// (delve doors, the arena, a stable, a book stand...). `kind` picks the colour ('door', 'place', 'npc',
// 'friend'); `show` hides it until it is true (default: always). Re-registering an id replaces the old one.
export const markers = [];
export function registerMarker(m) { const i = markers.findIndex(o => o.id === m.id); if (i >= 0) markers[i] = m; else markers.push(m); return m; }
export function removeMarker(id) { const i = markers.findIndex(o => o.id === id); if (i >= 0) markers.splice(i, 1); }

// DIALOGUE  registerSideWork(npcId, (npc, h) => options[]) adds conversation options to an NPC.
// `h` carries the core's helpers: { node, bye, questOpt, done, has, trainNode, dialogue, openShop }.
export const sideWorkers = {};
// addDialogueMod((npc, node) => node | void) runs on every conversation node the core opens for an NPC, after the
// NPC's own lines and side work are in. Change the node in place or return another (closed shops at night, a
// follower's orders). Keep it cheap and leave the 'Farewell' option last.
export const dialogueMods = [];
export function addDialogueMod(fn) { dialogueMods.push(fn); }
export function registerSideWork(npcId, fn) { (sideWorkers[npcId] || (sideWorkers[npcId] = [])).push(fn); }

// WORLD
// registerEnv((refs, day, dt) => void)   runs at the end of every lighting update. refs = { scene, hemi, sun, sky, stars, clouds, fog }.
//                                        Weather and interiors adjust fog, light and sky here.
// G.groundFn = (x, z) => y | null        while set, replaces the terrain height lookup (interiors far outside the valley).
// G.instance                             truthy while the player is inside an instanced space; the core then skips
//                                        discovery, world events, grass and autosave of the player's position.
export const envMods = [];
export function registerEnv(fn) { envMods.push(fn); }

// CONTENT  The data tables in data.js (ITEMS, WEAPONS, ARMORS, ENEMIES, SPAWNS, CHESTS, QUESTS, LOCATIONS,
// ABILITIES, BOUNTIES) are plain mutable objects/arrays: a module may add entries at import time, which is
// before the world is built and before any game starts. Two things need a function as well:
// registerModel(name, () => Object3D)   the look for an enemy whose def has model: name (build with humanoid()/quadruped())
// registerPlace((scene) => void)        build scenery for a new place; runs once during world build, after the
//                                       built-in places and before pickups and vegetation
export const models = {}, places = [];
export function registerModel(name, fn) { models[name] = fn; }
export function registerPlace(fn) { places.push(fn); }
