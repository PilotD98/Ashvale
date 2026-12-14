// Story content tables: the places, items, gear, enemies and quests added by the second main questline
// ("The King Under the Root") and the eleven side quests. Everything here is plain data pushed into the
// core tables at import time; the behaviour lives in story.js, story-main.js and story-side.js.
import { G } from './state.js';
import { LOCATIONS, ITEMS, WEAPONS, ARMORS, ENEMIES, QUESTS } from './data.js';
import { registerModel } from './ext.js';
import { humanoid, quadruped } from './models.js';

// ---------------------------------------------------------------- story state
// All story memory lives in G.flags.story, so it is saved and loaded with the rest of the flags.
// `seen` holds inspected clues, `boons` the lasting blessings and burdens, `out` how each branching quest ended.
export const SF = () => {
  const f = G.flags.story || (G.flags.story = {});
  f.seen = f.seen || {}; f.boons = f.boons || {}; f.out = f.out || {};
  return f;
};
export const stageOf = (id) => { const q = G.quests[id]; return !q ? -1 : q.done ? 99 : q.stage; };
export const isDone = (id) => !!(G.quests[id] && G.quests[id].done);
export const dragonDead = () => !!G.flags.killed.dragon;
const inv = (id) => G.inv[id] || 0;

// ---------------------------------------------------------------- places
export const PLACE = {
  chapel: { x: -178, z: 118 },      // Saint Edda's Chapel, in the woods west of Silverpine Lake
  hermit: { x: 20, z: -272 },       // Osric's camp on the north moor
  crown: { x: -290, z: -10 },       // the Crownstones, on the western plateau
  thornwick: { x: -152, z: 224 },   // Thornwick Hollow, the cult's hideout between Mirefen and Greywatch
  fork: { x: 4, z: 262 },           // where the paymaster leaves the south road
  skarn: { x: 58, z: 104 },         // a cold camp in the scrub south-east of Ashvale
  dagny: { x: 16, z: 204 },         // a hollow off the south road, north of Greywatch
  dig: { x: 240, z: 200 },          // the top of the south hill
  ash: { x: 150, z: -40 },          // Ashtooth's lie-up, north-east of the Guardian Stones
  tove: { x: -250, z: 152 },        // the fen's north-east edge
  ghost: { x: -70, z: 66 },         // the east shore of Silverpine Lake
  duck: { x: -137, z: 67 },         // the west shore
  stones: { x: 70, z: -55 },
};
// the paymaster's run, from the fork to the hollow
export const RUN_PATH = [[4, 262], [-40, 252], [-80, 246], [-115, 238], [-146, 227]];

LOCATIONS.chapel = { name: "Saint Edda's Chapel", x: PLACE.chapel.x, z: PLACE.chapel.z, r: 18, icon: '✝' };
LOCATIONS.hermit = { name: "Hermit's Camp", x: PLACE.hermit.x, z: PLACE.hermit.z, r: 13, icon: '⌂' };
LOCATIONS.crownstones = { name: 'The Crownstones', x: PLACE.crown.x, z: PLACE.crown.z, r: 26, icon: '♛' };
LOCATIONS.thornwick = { name: 'Thornwick Hollow', x: PLACE.thornwick.x, z: PLACE.thornwick.z, r: 22, icon: '☠' };

// ---------------------------------------------------------------- items
Object.assign(ITEMS, {
  sealedLetter: { name: 'Sealed Letter', kind: 'quest', desc: 'Grey wax, a root pressed into it. Taken from a dead courier at the chapel.' },
  cultOrders:   { name: "Captain's Orders", kind: 'quest', desc: 'Marching orders for the Hollow, in a neat clerk\'s hand.' },
  hollowKey:    { name: "Paymaster's Token", kind: 'quest', desc: 'A lead disc stamped with a root. The Hollow\'s sentries let its bearer pass.' },
  bellClapper:  { name: 'Sky-Iron Clapper', kind: 'quest', desc: 'The tongue of Saint Edda\'s bell. It hums when the ground does.' },
  wardstone:    { name: 'Caged Wardstone', kind: 'quest', desc: 'A river stone in a cage of sky-iron. It is heavier than it should be.' },
  unbinding:    { name: 'Draught of Unbinding', kind: 'quest', desc: 'Black, and it smells of turned earth. Do not drink it.' },
  hollowCrown:  { name: 'The Hollow Crown', kind: 'quest', desc: 'A circlet of grey root grown round a king\'s brow. It is warm.' },
  leifLetter:   { name: "Leif's Letter", kind: 'quest', desc: 'Folded small, sealed with pine pitch and a thumbprint.' },
  ingridReply:  { name: "Ingrid's Answer", kind: 'quest', desc: 'Written on the back of an ore tally.' },
  mapPiece:     { name: 'Map Fragment', kind: 'quest', desc: 'A third of a hide map. The ink is thirty years old.' },
  oathRoll:     { name: 'Greywatch Oath-Roll', kind: 'quest', desc: 'Every name sworn to Hakon, and what each was paid for.' },
  falseLedger:  { name: 'The Second Ledger', kind: 'quest', desc: 'The same season as Ysolde\'s book, with different sums.' },
  ashPelt:      { name: "Ashtooth's Pelt", kind: 'quest', desc: 'Grey as hearth ash, one ear notched, one eye long gone.' },
  tallyHalf:    { name: 'Split Tally Stick', kind: 'quest', desc: 'Half a notched hazel stick, marked PAID in the lender\'s own knife-hand.' },
  solveigCharm: { name: "Solveig's Charm", kind: 'quest', desc: 'A birch-bark charm against frost. A child scratched the name on it.' },
  confession:   { name: "Maren's Confession", kind: 'quest', desc: 'Four lines, and the ink has run in one place.' },
});

// ---------------------------------------------------------------- unique gear
Object.assign(WEAPONS, {
  skarnKnife: { name: "Skarn's Long Knife", dmg: 23, price: 0, color: 0x8a8f98, note: 'took a carter\'s life' },
  seax:       { name: 'Fang-Hilted Seax', dmg: 25, price: 0, color: 0xd8d2c4, note: 'Leif\'s first good blade' },
  persuader:  { name: "Bera's Persuader", dmg: 24, price: 0, color: 0x6e5a48, note: 'it has settled many accounts' },
  oathkeeper: { name: 'Oathkeeper', dmg: 31, price: 0, color: 0xb8c4d8, note: 'never failed the man who bore it' },
  eddasMercy: { name: "Edda's Mercy", dmg: 41, price: 0, color: 0xfff0c0, bane: 'undead', note: '+50% vs undead' },
  rootcleaver: { name: 'Rootcleaver', dmg: 45, price: 0, color: 0x5a4a7a, note: 'it cut a king loose' },
});
Object.assign(ARMORS, {
  watchman:   { name: "Watchman's Hauberk", armor: 48, price: 0, type: 'heavy' },
  brigandine: { name: "Factor's Brigandine", armor: 40, price: 0, type: 'light' },
  wardenMantle: { name: "Warden's Mantle", armor: 52, price: 0, type: 'light' },
  paleShroud: { name: 'Pale Sister\'s Shroud', armor: 46, price: 0, type: 'light' },
});

// Lasting blessings and burdens earned from quests. Each feeds the stat system (see ext.js for the keys).
export const BOONS = {
  stoneWarden: { name: 'Stone-Warden', desc: 'The Guardian Stones remember who stood for them. +8 armor.', stats: { armor: 8 } },
  valeBlessing: { name: 'The Valley\'s Thanks', desc: 'The crown is ash. +30 health, and wounds close a little faster.', stats: { maxHp: 30, hpRegen: 0.6 } },
  hollowCrown: { name: 'Bearer of the Hollow Crown', desc: 'It lends you a king\'s strength and a king\'s enemies. +15% weapon and spell damage; you take 10% more harm.', stats: { dmgMul: 1.15, spellMul: 1.15, dmgTakenMul: 1.1 } },
  paleShroud: { name: 'Pale Sister', desc: 'While you wear the Shroud, spells bite 10% deeper.', stats: { spellMul: 1.1 }, armor: 'paleShroud' },
  wardenMantle: { name: 'Warden of Saint Edda', desc: 'While you wear the Mantle, +15 health.', stats: { maxHp: 15 }, armor: 'wardenMantle' },
  packFriend: { name: 'Wolf-Stride', desc: 'You sprang the trap. You move 5% faster.', stats: { speedMul: 1.05 } },
  solveig: { name: "Solveig's Rest", desc: 'A drowned woman forgave the valley. +25 magicka.', stats: { maxMp: 25 } },
  solveigLesser: { name: "Solveig's Silence", desc: 'She went quietly, and not gladly. +10 magicka.', stats: { maxMp: 10 } },
  drill: { name: "Soldier's Drill", desc: 'Dagny taught you how the Greywatch line holds. +8 armor.', stats: { armor: 8 } },
  bothHouses: { name: 'Friend of Both Houses', desc: 'Ashvale and Brindleford both deal fairly with you. +10% gold found.', stats: { goldMul: 1.1 } },
  pitLamp: { name: 'Pit-Lamp Charm', desc: 'Ingrid\'s luck for the dark places. +15 stamina.', stats: { maxSp: 15 } },
  lastPage: { name: 'The Last Page', desc: 'You read it. Something was taken and something given. -10 health, +20 magicka.', stats: { maxHp: -10, maxMp: 20 } },
  hildeThimble: { name: "Hilde's Thimble", desc: 'A silver thimble, warm from her pocket. +12 magicka.', stats: { maxMp: 12 } },
  stagRoom: { name: 'A Bed at the Stag', desc: 'Gunnar keeps a room for you. +10 health from sleeping warm.', stats: { maxHp: 10 } },
  tokenSentinel: { name: "Sentinel's Leave", desc: 'An old soldier stood down at your word. +6 armor.', stats: { armor: 6 } },
};

// ---------------------------------------------------------------- enemies
Object.assign(ENEMIES, {
  thrall: { name: 'Hollow Thrall', lvl: 9, undead: true, hp: 150, dmg: 18, speed: 4.9, xp: 65, radius: 0.55, height: 1.9, aggro: 26, range: 2.1, cd: 1.4, model: 'thrall',
    loot: () => ({ gold: Math.floor(Math.random() * 12), items: Math.random() < 0.5 ? { relic: 1 } : {} }) },
  zealot: { name: 'Hollow Zealot', lvl: 9, hp: 120, dmg: 19, speed: 5.5, xp: 62, radius: 0.55, height: 1.9, aggro: 28, range: 2.1, cd: 1.3, model: 'zealot',
    loot: () => ({ gold: 8 + Math.floor(Math.random() * 20), items: Math.random() < 0.35 ? { healthPotion: 1 } : {} }) },
  hcaptain: { name: 'Captain Skeld of the Hollow', lvl: 11, hp: 380, dmg: 24, speed: 5.6, xp: 220, radius: 0.65, height: 2.1, aggro: 30, range: 2.4, cd: 1.4, model: 'hcaptain', boss: true, unique: 'hcaptain',
    loot: () => ({ gold: 110, items: { greaterHealth: 1 } }) },
  runner: { name: 'Hollow Paymaster', lvl: 8, hp: 110, dmg: 8, speed: 7.3, xp: 80, radius: 0.55, height: 1.9, aggro: 0, range: 1.8, cd: 2, model: 'runner',
    loot: () => ({ gold: 150 }) },
  veyraE: { name: 'Veyra the Pale', lvl: 12, hp: 460, dmg: 24, speed: 4.8, xp: 320, radius: 0.6, height: 1.95, aggro: 34, range: 24, cd: 1.9, model: 'veyra', ranged: true, cast: 'efire', boss: true, unique: 'veyra', summons: 'thrall',
    loot: () => ({ gold: 160, items: { runeLeech: 1, magickaPotion: 2 } }) },
  hollowKing: { name: 'Aldric, the King Under the Root', lvl: 17, undead: true, hp: 1500, dmg: 30, speed: 5.3, xp: 1500, radius: 0.9, height: 2.9, aggro: 70, range: 3.1, cd: 1.6, model: 'hollowKing', boss: true, unique: 'hollowKing',
    loot: () => ({ gold: 400, items: { gem: 3, starmetal: 1 } }) },
  skarn: { name: 'Skarn the Knife', lvl: 7, hp: 260, dmg: 21, speed: 6.2, xp: 160, radius: 0.6, height: 1.95, aggro: 28, range: 2.1, cd: 1.1, model: 'skarn', boss: true, unique: 'skarn',
    loot: () => ({ gold: 70, weapon: 'skarnKnife', items: { healthPotion: 1 } }) },
  beraE: { name: 'Bera Ironpurse', lvl: 8, hp: 300, dmg: 20, speed: 5.4, xp: 150, radius: 0.62, height: 2.0, aggro: 30, range: 2.3, cd: 1.5, model: 'bera', boss: true,
    loot: () => ({}) },
  ashtooth: { name: 'Ashtooth', lvl: 10, hp: 420, dmg: 24, speed: 8.2, xp: 240, radius: 1.1, height: 1.5, aggro: 30, range: 2.3, cd: 1.2, model: 'ashtooth', lunge: true, boss: true, unique: 'ashtooth',
    loot: () => ({ items: { ashPelt: 1, direPelt: 1 } }) },
});

// ---------------------------------------------------------------- looks
export const LOOKS = {
  osric: { skin: 0xd8b090, hair: 0xe8e8e8, hairStyle: 'bald', beard: 0xe8e8e8, beardStyle: 'long', face: { age: 1, eyeCol: 0x8ab0c8, scar: true },
    outfit: { type: 'robe', base: 0x6a6252, trim: 0x3a3428, accent: 0xc8b890, motif: 'knot' }, skirt: 'robe', mantle: 0x8a8272, boots: 0x3a2a1c, gloves: 0x4a3a28 },
  veyra: { build: 'female', skin: 0xe8dcd4, hair: 0x14101a, hairStyle: 'long', face: { female: true, eyeCol: 0x9a6ad8, paint: 0x3a1a5a, paintStyle: 'band', age: 0.2 },
    outfit: { type: 'robe', base: 0x2a1c3c, trim: 0x120c1c, accent: 0xc8c8e0, motif: 'diamond' }, skirt: 'robe', cape: 0x1a1226, capeTrim: 0xc8c8e0, boots: 0x14101a, gloves: 0x14101a },
  leif: { skin: 0xe0b090, hair: 0xd8b060, hairStyle: 'ponytail', face: { eyeCol: 0x5a8a5a, freckles: true },
    outfit: { type: 'leather', base: 0x4a5a34, trim: 0x2a2a18, bracers: 0x3a2a1a }, pants: { base: 0x4a3a2a, wraps: 0x6a5a40 }, boots: 0x3a2a1c, gloves: 0x3a2618, weapon: 'bow' },
  ingrid: { build: 'female', skin: 0xe6b898, hair: 0x8a3a1a, hairStyle: 'braid', face: { female: true, eyeCol: 0x5a6a8a, freckles: true },
    outfit: { type: 'tunic', base: 0x3a5a7a, trim: 0x20344a, accent: 0xd8d0b0, apron: 0x8a8070 }, bareArms: true, pants: { base: 0x3a342c }, boots: 0x3a2a1c },
  dagny: { build: 'female', skin: 0xc89878, hair: 0x2a2018, hairStyle: 'short', face: { female: true, eyeCol: 0x6a6a5a, scar: true, age: 0.4 },
    outfit: { type: 'plate', base: 0x5a5a60, rust: 0.7 }, pants: { base: 0x2e2a26, metal: true }, boots: 0x1e1612, pauldrons: 'metal', cape: 0x4a4a48, gloves: 0x2a1a10, weapon: 'sword' },
  bera: { build: 'female', scale: 1.08, skin: 0xd0a080, hair: 0x9a9a98, hairStyle: 'bun', face: { female: true, eyeCol: 0x4a4a3a, age: 0.7, angry: true },
    outfit: { type: 'chain', tabard: 0x5a1a1a, accent: 0xc8a040 }, pants: { base: 0x3a3028 }, boots: 0x2a1c12, mantle: 0x4a4038, gloves: 0x2a1a10, weapon: 'hammer' },
  tove: { build: 'female', scale: 0.66, skin: 0xf0c8a8, hair: 0xe8d080, hairStyle: 'braid', face: { female: true, eyeCol: 0x5a8ab8, freckles: true },
    outfit: { type: 'tunic', base: 0xc8a040, trim: 0x8a6a20, accent: 0xf0e0b0 }, pants: { base: 0x5a4a3a }, boots: 0x4a3a2a },
  sentinel: { undead: true, scale: 1.1, skin: 0x7a8274, face: { eyeGlow: 0xffd070 }, hair: 0xb0b0a0, hairStyle: 'long', beard: 0xa0a090, beardStyle: 'long',
    outfit: { type: 'chain', tabard: 0x4a5a4a, accent: 0xb0a070 }, pants: { base: 0x3a362e }, boots: 0x2a2620, helmet: { col: 0x6a6a5a, rust: true }, pauldrons: 'metal', weapon: 'sword', shield: { paint: 0x4a5a4a, design: 'quarters' } },
};

registerModel('thrall', () => humanoid({ undead: true, skin: 0x6e6a7a, face: { eyeGlow: 0xb060ff }, hair: 0x8a8a8a, hairStyle: 'long',
  outfit: { type: 'wraps', base: 0x34303c }, pants: { base: 0x2a2630 }, boots: 0x201c24, skirt: 'tunic', pauldrons: Math.random() < 0.5 ? 'metal' : undefined, weapon: Math.random() < 0.5 ? 'axe' : 'sword' }));
registerModel('zealot', () => humanoid({ skin: 0xb8a898, face: { paint: 0x3a1a5a, paintStyle: 'claws', eyeCol: 0x9a6ad8, age: 0.3 }, build: Math.random() < 0.4 ? 'female' : undefined,
  outfit: { type: 'leather', base: 0x2a2038, trim: 0x140e20 }, pants: { base: 0x1e1a26, wraps: 0x3a3048 }, hood: 0x1a1428, boots: 0x1a1410, gloves: 0x1a1410, cape: 0x1a1428, weapon: 'sword',
  shield: { paint: 0x2a1c3c, design: 'quarters', accent: 0x9a6ad8 } }));
registerModel('hcaptain', () => humanoid({ scale: 1.14, skin: 0xb09888, hair: 0x1a1a1a, hairStyle: 'short', beard: 0x1a1a1a, beardStyle: 'full', face: { paint: 0x3a1a5a, paintStyle: 'band', eyeCol: 0x9a6ad8, angry: true, scar: true, age: 0.5 },
  outfit: { type: 'plate', base: 0x2e2838, accent: 0x9a6ad8, runes: true }, pants: { base: 0x1e1a26, metal: true }, boots: 0x141018, helmet: { col: 0x2e2838, band: 0x9a6ad8 }, pauldrons: 'metal', cape: 0x2a1c3c, capeTrim: 0x9a6ad8, gloves: 0x141018, weapon: 'axe' }));
registerModel('runner', () => humanoid({ skin: 0xc8a888, hair: 0x5a4430, hairStyle: 'short', face: { eyeCol: 0x5a4a3a, age: 0.4 },
  outfit: { type: 'leather', base: 0x3a3440, trim: 0x1a1620 }, pants: { base: 0x2a2630, wraps: 0x4a4458 }, hood: 0x2a2434, boots: 0x1a1410, gloves: 0x1a1410, mantle: 0x3a3440 }));
registerModel('veyra', () => humanoid(LOOKS.veyra));
registerModel('hollowKing', () => humanoid({ scale: 1.5, undead: true, skin: 0x5c5866, face: { eyeGlow: 0xc070ff, angry: true }, hair: 0xb8b8c0, hairStyle: 'long', beard: 0xa8a8b0, beardStyle: 'braided',
  outfit: { type: 'plate', base: 0x3a3444, accent: 0xc070ff, runes: true, rust: 0.3 }, pants: { base: 0x1e1a26, metal: true }, boots: 0x141018,
  helmet: { col: 0x5a5040, horns: true, band: 0xc8a040 }, pauldrons: 'metal', mantle: 0x2a2630, cape: 0x1a1226, capeTrim: 0xc070ff, gloves: 0x141018, weapon: 'axe' }));
registerModel('skarn', () => humanoid({ skin: 0xc89070, hair: 0x8a2a1a, hairStyle: 'short', beard: 0x8a2a1a, beardStyle: 'full', face: { paint: 0x8a1a1a, paintStyle: 'claws', scar: true, eyeCol: 0x4a3a2a, angry: true },
  outfit: { type: 'leather', base: 0x4a2a20, trim: 0x2a1410 }, pants: { base: 0x3a2e22, wraps: 0x6a5a40 }, boots: 0x2a1c12, hood: 0x3a2018, gloves: 0x2a1410, weapon: 'sword' }));
registerModel('bera', () => humanoid(LOOKS.bera));
registerModel('ashtooth', () => { const m = quadruped('wolf', { coat: 0x7a7a74, belly: 0xa8a8a0, leg: 0x5a5a56, legBelly: 0x8a8a84, eye: 0xffc040 }); m.scale.setScalar(1.55); return m; });

// ---------------------------------------------------------------- quests
// A stage's `text` and `target` may be functions here: they are installed as getters, so the core (which
// reads them as plain strings) follows the player's choices without knowing about them. Extra stage keys
// are handled in story.js: reach {x,z,r}, inspect [ids], gather {item: n}, and skip() for the journal.
const S = (o) => {
  for (const k of ['text', 'target']) if (typeof o[k] === 'function') { const f = o[k]; delete o[k]; Object.defineProperty(o, k, { get: f, enumerable: true }); }
  return o;
};
const side = () => SF().hcSide;                        // 'osric' | 'veyra'
const ally = () => (side() === 'veyra' ? 'Veyra' : 'Osric');
const seenN = (ids) => ids.filter(id => SF().seen[id]).length;
const mmss = (t) => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const LIVE = { stones: 100, wave: 0, waves: 3, chase: 0, runner: null };   // live numbers the quest text shows (not saved)

export const CHAPEL_CLUES = ['hcSatchel', 'hcAltar', 'hcBell'];
export const GATHER = {
  osric: { bellClapper: 1, relic: 3, ironOre: 4 },
  veyra: { bellClapper: 1, relic: 3, mireshroom: 3 },
};
const gatherText = () => {
  const need = GATHER[side() || 'osric'];
  return Object.entries(need).map(([id, n]) => `${ITEMS[id].name} ${Math.min(n, inv(id))}/${n}`).join(', ');
};

QUESTS.hollow = {
  title: 'The King Under the Root', main: true, xp: 800,
  outcome: () => ({ osric_destroyed: 'The Ward was renewed and the crown burned. Osric keeps the Crownstones now, in his way.',
    osric_kept: 'The Ward was renewed. You carry the Hollow Crown, and the wardstone hums when you pass.',
    veyra_destroyed: 'The King Under the Root is dead for good, and his crown with him. The dead of the valley lie quiet.',
    veyra_kept: 'The King Under the Root is dead. You wear what he wore.' }[SF().out.hollow] || ''),
  stages: [
    S({ text: () => `Search the ruined chapel of Saint Edda, in the woods west of Silverpine Lake (${seenN(CHAPEL_CLUES)}/3).`, target: 'loc:chapel', inspect: CHAPEL_CLUES }),
    S({ text: 'Show the sealed letter to Old Hilde in Ashvale.', target: 'npc:hilde', talk: 'hilde', skip: () => !!SF().hcSkippedHilde }),
    S({ text: 'Find the hermit Osric at his camp on the north moor, beyond the Guardian Stones.', target: 'loc:hermit', talk: 'osric' }),
    S({ text: () => (LIVE.wave ? `Hold the Guardian Stones: wave ${LIVE.wave}/${LIVE.waves}. The stones stand at ${Math.ceil(LIVE.stones)}%. Kill the chanters first.` : 'Go to the Guardian Stones before dusk and hold them against the Hollow.'), target: 'loc:stones', defend: true }),
    S({ text: 'Bring the captain\'s orders to Osric.', target: 'npc:osric', talk: 'osric' }),
    S({ text: 'Wait for the Hollow\'s paymaster where his track leaves the south road, north of Greywatch.', target: `pos:${PLACE.fork.x},${PLACE.fork.z}`, reach: { x: PLACE.fork.x, z: PLACE.fork.z, r: 16 } }),
    S({ text: () => `Run the paymaster down before he reaches Thornwick Hollow (${mmss(LIVE.chase)}).`, target: () => (LIVE.runner ? `pos:${LIVE.runner.pos.x.toFixed(0)},${LIVE.runner.pos.z.toFixed(0)}` : 'loc:thornwick'), chase: true }),
    S({ text: () => `Slip into Thornwick Hollow and open the reliquary at its heart.${SF().hcSeen ? '' : ' (Bonus: do it without being seen.)'}`, target: 'loc:thornwick', inspect: ['hcReliquary'] }),
    S({ text: 'Hear out the woman at the reliquary.', target: 'npc:veyra', talk: 'veyra' }),
    S({ text: () => `Gather what ${ally()} needs: ${gatherText()}. The clapper hangs in Saint Edda's bell.`, target: () => (inv('bellClapper') ? null : 'loc:chapel'), gather: () => GATHER[side() || 'osric'] }),
    S({ text: () => (side() === 'veyra' ? 'Have Old Hilde brew the Draught of Unbinding.' : 'Have Brenna cage the wardstone in sky-iron.'), target: () => (side() === 'veyra' ? 'npc:hilde' : 'npc:brenna') }),
    S({ text: () => `Meet ${ally()} at the Crownstones, on the plateau far to the west of Hollowmere Barrow.`, target: 'loc:crownstones' }),
    S({ text: () => (LIVE.king ? 'Break the King Under the Root. When he wards himself, cut down his thralls or Shout the ward apart.' : `The rite was broken off. Speak to ${ally()} at the Crownstones to begin again.`), target: 'loc:crownstones' }),
    S({ text: () => `The king is down. Decide what becomes of his crown: speak to ${ally()}.`, target: () => `npc:${side() === 'veyra' ? 'veyra' : 'osric'}` }),
    S({ text: 'Carry word to Elder Maren.', target: 'npc:maren', talk: 'maren' }),
  ],
};

const out = (id) => SF().out[id];
QUESTS.murder = {
  title: 'A Death at the Well', xp: 300,
  outcome: () => ({ solved: 'Skarn the Knife killed Bjarni to keep Redfang\'s secret. You brought him down.', leif: 'You named Leif. Rolf could prove nothing and let him go. The killer was never found.', bera: 'You named Bera. Rolf could prove nothing and let her go. The killer was never found.' }[out('murder')] || ''),
  stages: [
    S({ text: () => `Find out who killed Bjarni the carter. Look around Ashvale and ask questions (${seenN(['mdBody', 'mdBedroll', 'mdPalisade', 'mdGrass'])}/4 clues).`, target: 'npc:rolf' }),
    S({ text: 'Tell Captain Rolf who killed Bjarni.', target: 'npc:rolf', talk: 'rolf' }),
    S({ text: 'Skarn the Knife is lying up in the scrub south-east of Ashvale. Bring him down.', target: `pos:${PLACE.skarn.x},${PLACE.skarn.z}`, kill: { unique: 'skarn', n: 1 }, skip: () => out('murder') !== 'solved' && isDone('murder') }),
    S({ text: 'Tell Captain Rolf it is done.', target: 'npc:rolf', talk: 'rolf', skip: () => out('murder') !== 'solved' && isDone('murder') }),
  ],
};
QUESTS.feud = {
  title: 'Two Roofs', xp: 260,
  outcome: () => ({ reconciled: 'Torvald and Eirik shook hands over a barrel. Leif and Ingrid will wed at midsummer.', eloped: 'Leif and Ingrid keep the old cabin on the east road, under neither father\'s roof.', betrayed: 'You told Eirik. Ingrid is kept close to home now, and Leif does not speak of it.' }[out('feud')] || ''),
  stages: [
    S({ text: 'Carry Leif\'s letter to Ingrid in Brindleford.', target: 'npc:ingrid', talk: 'ingrid' }),
    S({ text: 'Bring Ingrid\'s answer back to Leif in Ashvale.', target: 'npc:leif', talk: 'leif' }),
    S({ text: () => `Settle it: win over both fathers (Torvald ${SF().feudTorvald ? '✓' : '–'}, Eirik ${SF().feudEirik ? '✓' : '–'}), or tell Leif to take her and go.`, target: 'npc:leif' }),
  ],
};
QUESTS.splitMap = {
  title: 'The Split Map', xp: 280,
  outcome: () => ({ kept: 'Halvard\'s secret is safe with you. Oathkeeper was the price of it.', paid: 'You took Halvard\'s silver for your silence.', mended: 'Halvard gave the last of the gold to the chapel roof, and told Ylva why.' }[out('splitMap')] || ''),
  stages: [
    S({ text: () => `Find the other pieces of the map: one at the Old Watchtower, one in the Broken Wagon (${Math.min(3, inv('mapPiece'))}/3).`, target: () => (!SF().seen.mapTower ? 'loc:tower' : 'loc:wreck'), have: { item: 'mapPiece', n: 3 } }),
    S({ text: 'Dig where the three pieces meet: the crown of the south hill, beyond Redfang.', target: `pos:${PLACE.dig.x},${PLACE.dig.z}`, inspect: ['mapDig'] }),
    S({ text: 'The strongbox was empty but for a quartermaster\'s tally. Ask Halvard about it.', target: 'npc:halvard', talk: 'halvard' }),
  ],
};
QUESTS.well = {
  title: 'The Well That Weeps', xp: 240,
  outcome: () => ({ ylva: 'Joren the Redfang boy sweeps the chapel now.', halvard: 'You gave Joren up. Halvard marched him to Greywatch road with a loaf and a warning.', coin: 'Joren took your coin and the north road.' }[out('well')] || ''),
  stages: [
    S({ text: 'Listen at the well in Brindleford after dark.', target: 'loc:brindle', inspect: ['wellListen'] }),
    S({ text: 'There is a boy hiding in the well. Decide what to do about him: speak to Sister Ylva or to Halvard, or settle it at the well.', target: 'loc:brindle' }),
  ],
};
QUESTS.deserter = {
  title: 'The Sworn Mark', xp: 280,
  outcome: () => ({ vouched: 'Dagny stands watch on the Ashvale gate. Rolf has her mending what she broke.', turnedIn: 'You gave Dagny to Captain Rolf. She went without a word.', north: 'Dagny took the north road with her name burned off the roll.' }[out('deserter')] || ''),
  stages: [
    S({ text: 'Take the oath-roll from Hakon\'s hall in Greywatch Keep.', target: 'loc:greywatch', have: { item: 'oathRoll', n: 1 } }),
    S({ text: 'Bring the oath-roll to Dagny in her hollow north of Greywatch.', target: 'npc:dagny', talk: 'dagny' }),
    S({ text: () => (SF().dagnyPlan === 'turnIn' ? 'Tell Captain Rolf where Dagny is hiding.' : 'Speak for Dagny to Captain Rolf.'), target: 'npc:rolf', talk: 'rolf', skip: () => out('deserter') === 'north' }),
  ],
};
QUESTS.ledger = {
  title: 'False Weights', xp: 260,
  outcome: () => ({ truth: 'You showed Halvard and Ysolde whose hand forged the second book. They trade again.', buried: 'Ysolde burned the second ledger. Halvard was told her books are clean.', blamed: 'Halvard has the forged ledger and thinks the worst of Ysolde.' }[out('ledger')] || ''),
  stages: [
    S({ text: 'Get a look at Ysolde\'s ledger, under the counter of her stall in Ashvale.', target: 'npc:ysolde', inspect: ['ldBook'] }),
    S({ text: 'There are two ledgers. Take it up with Ysolde, or carry the second book to Halvard.', target: 'npc:ysolde' }),
  ],
};
QUESTS.wager = {
  title: 'The Ashtooth Wager', xp: 280,
  outcome: () => ({ torvald: 'Torvald won the wager with the pelt you brought him.', leif: 'Leif won the wager, and a little of Torvald\'s respect.', spared: 'You sprang the trap and let Ashtooth go. The wager was void.' }[out('wager')] || ''),
  stages: [
    S({ text: 'Find the one-eyed wolf Ashtooth, north-east of the Guardian Stones.', target: `pos:${PLACE.ash.x},${PLACE.ash.z}` }),
    S({ text: () => (SF().wagerSpared ? 'You let Ashtooth go. Tell Torvald or Leif the wager is void.' : 'Bring Ashtooth\'s pelt to Torvald or to Leif. Only one of them can win.'), target: 'npc:torvald' }),
  ],
};
QUESTS.lostChild = {
  title: 'Little Lost Light', xp: 260,
  outcome: () => ({ released: 'Tove is home. The Grey Man stood down from his watch at last.', slain: 'Tove is home. She does not ask about the Grey Man any more.' }[out('lostChild')] || ''),
  stages: [
    S({ text: 'Find Tove, the chapel\'s foundling, at the edge of Mirefen.', target: `pos:${PLACE.tove.x},${PLACE.tove.z}`, talk: 'tove' }),
    S({ text: 'Tove will not leave the Grey Man. Deal with the dead soldier, one way or the other.', target: `pos:${PLACE.tove.x},${PLACE.tove.z}` }),
    S({ text: 'Tell Sister Ylva that Tove is safe.', target: 'npc:ylva', talk: 'ylva' }),
  ],
};
QUESTS.debt = {
  title: 'A Debt of Salt', xp: 240,
  outcome: () => ({ paid: 'You paid Gunnar\'s debt yourself.', fought: 'You beat Bera in the yard and she tore up the note.', outwitted: 'The split tally proved the debt was paid twice over. Bera snapped the stick herself.' }[out('debt')] || ''),
  stages: [
    S({ text: 'Settle Gunnar\'s debt with Bera: pay it, fight her for it, or find proof it was never owed. Gunnar keeps old tallies in the barrels behind the inn.', target: 'npc:bera' }),
    S({ text: 'Tell Gunnar the debt is settled.', target: 'npc:gunnar', talk: 'gunnar' }),
  ],
};
QUESTS.lastPage = {
  title: 'The Last Page', xp: 260,
  outcome: () => ({ burned: 'The Hollow Grimoire burned in Brenna\'s forge. Hilde sleeps again.', read: 'You read the last page and then burned the book. You have not told Hilde.', bound: 'Sister Ylva bound the grimoire in chapel linen. Hilde keeps it shut.' }[out('lastPage')] || ''),
  stages: [
    S({ text: 'Be rid of the Hollow Grimoire: burn it at Brenna\'s forge, or ask Sister Ylva if it can be made safe.', target: 'npc:brenna' }),
    S({ text: 'Tell Old Hilde what became of the book.', target: 'npc:hilde', talk: 'hilde' }),
  ],
};
QUESTS.ghost = {
  title: 'What the Lake Keeps', xp: 300,
  outcome: () => ({ public: 'Maren told Ashvale the truth at the well. Solveig is at rest.', private: 'Maren\'s confession was read to the lake, and to no one else.' }[out('ghost')] || ''),
  stages: [
    S({ text: 'Find the ducking stone on the west shore of Silverpine Lake.', target: `pos:${PLACE.duck.x},${PLACE.duck.z}`, have: { item: 'solveigCharm', n: 1 } }),
    S({ text: 'Ask Elder Maren about Solveig.', target: 'npc:maren', talk: 'maren' }),
    S({ text: () => (SF().ghostPlan === 'public' ? 'Maren will speak at the well. Tell the grey woman at the lake.' : 'Read Maren\'s confession to the grey woman at the lake.'), target: `pos:${PLACE.ghost.x},${PLACE.ghost.z}` }),
  ],
};
export const SIDE_QUESTS = ['murder', 'feud', 'splitMap', 'well', 'deserter', 'ledger', 'wager', 'lostChild', 'debt', 'lastPage', 'ghost'];
