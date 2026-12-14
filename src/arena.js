// The Proving Ground: a fighting pit under Greywatch Keep. Waves come one after another, each drawn from
// the valley's families of foes and each a little stronger. Between waves you catch your breath and take
// one boon for the rest of the bout. You are paid by the wave when you walk out (half if you are carried).
import * as THREE from 'three';
import { G } from './state.js';
import { LOCATIONS, RUNES } from './data.js';
import { M } from './world.js';
import { burst } from './fx.js';
import { sfx } from './audio.js';
import { banner, notify, openDialogue } from './ui.js';
import { addGold, addItem, addXP, node, bye } from './logic.js';
import { mat } from './models.js';
import { triMat } from './textures.js';
import { emit, registerPlace } from './ext.js';
import { defineInstance, enterInstance, spawnIn, records } from './instances.js';
import { worldArch } from './delves.js';

// [type, cost]: a wave spends a budget that grows with its number
const FAM = {
  beasts: [['wolf', 1], ['direwolf', 1.7], ['bear', 2.3]],
  bandits: [['bandit', 1.2], ['archer', 1.3], ['marauder', 2.1]],
  dead: [['draugr', 1.4], ['wight', 1.9]],
  deep: [['cavespider', 1.5], ['broodmother', 4]],
  hollow: [['cultist', 1.7], ['zealot', 1.9], ['magus', 2.8]],
};
const ORDER = ['beasts', 'bandits', 'dead', 'deep', 'hollow'];
const FAM_NAME = { beasts: 'Beasts of the wild', bandits: 'Redfang blades', dead: 'The restless dead', deep: 'Things from the deep', hollow: 'The Hollow' };
export function waveList(w) {
  const fams = [ORDER[(w - 1) % 5]];
  if (w >= 4) fams.push(ORDER[(w + 1 + Math.floor(Math.random() * 3)) % 5]);
  if (w >= 9) fams.push(ORDER[Math.floor(Math.random() * 5)]);
  let budget = 2.6 + w * 1.25; const cap = 1 + w * 0.35, out = [];
  for (let guard = 0; guard < 40 && out.length < 9; guard++) {
    const f = FAM[fams[guard % fams.length]].filter(([, c]) => c <= budget + 0.25 && c <= cap + 0.35);
    if (!f.length) { if (guard > fams.length * 2) break; continue; }
    const [type, c] = f[Math.floor(Math.random() * f.length)];
    out.push(type); budget -= c;
    if (budget < 0.8) break;
  }
  if (!out.length) out.push(FAM[fams[0]][0][0]);
  return { list: out, fams };
}

// boons last for the bout: they feed the run's stat provider (see instances.js)
const BOONS = [
  { id: 'mend', name: 'Mending', note: 'your wounds close: health, magicka and stamina are restored', apply: () => { const P = G.player; P.hp = P.maxHp; P.mp = P.maxMp; P.sp = P.maxSp; sfx.heal(); } },
  { id: 'whet', name: 'Whetstone', note: 'weapons and spells strike 15% harder', apply: (b) => { b.dmgMul = (b.dmgMul || 1) * 1.15; b.spellMul = (b.spellMul || 1) * 1.15; } },
  { id: 'iron', name: 'Iron Skin', note: '+18 armor', apply: (b) => { b.armor = (b.armor || 0) + 18; } },
  { id: 'wind', name: 'Second Wind', note: 'health returns steadily, even in the thick of it', apply: (b) => { b.hpRegen = (b.hpRegen || 0) + 1.6; } },
  { id: 'fleet', name: 'Fleet Foot', note: 'you move 10% faster', apply: (b) => { b.haste = (b.haste || 1) * 1.1; } },
  { id: 'keen', name: 'Keen Eye', note: '+10% chance of a critical blow', apply: (b) => { b.critChance = (b.critChance || 0) + 0.1; } },
  { id: 'leech', name: 'Red Thirst', note: 'heal for 6% of the melee damage you deal', apply: (b) => { b.lifesteal = (b.lifesteal || 0) + 0.06; } },
  { id: 'stone', name: 'Stoneblood', note: 'take 10% less damage', apply: (b) => { b.dmgTakenMul = (b.dmgTakenMul || 1) * 0.9; } },
];
const pursePer = (w) => 15 + w * 10;

function startWave(run) {
  const A = run.data, w = ++A.wave, K = run.def.K, P = G.player;
  const { list, fams } = waveList(w);
  run.cur = [];
  const champ = w % 5 === 0 ? Math.floor(Math.random() * list.length) : -1;
  list.forEach((type, i) => {
    let x = 0, z = 0;
    for (let k = 0; k < 12; k++) { const a = Math.random() * 6.28, r = 8 + Math.random() * 8; x = Math.cos(a) * r; z = Math.sin(a) * r; if (Math.hypot(K.wx(x) - P.pos.x, K.wz(z) - P.pos.z) > 9) break; }
    const e = spawnIn(type, x, z, { state: 'chase', elite: i === champ, hpMul: 1 + (w - 1) * 0.09, dmgMul: 1 + (w - 1) * 0.05, lvlAdd: w - 1 });
    burst(e.pos.clone().setY(e.pos.y + 0.5), 0xc8b088, 16, 4, 0.7, 0.2, 3);
  });
  A.state = 'fight';
  banner(`Wave ${w}`, fams.map(f => FAM_NAME[f]).join(' and ') + (champ >= 0 ? ' · a champion leads them' : '')); sfx.event();
}
function offerBoons(run) {
  const A = run.data, pool = BOONS.slice(), picks = [];
  while (picks.length < 3) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  A.state = 'boon';
  openDialogue(node('The Proving Ground', `Wave ${A.wave} is beaten and ${A.purse} gold waits in your purse. The horn will sound again soon. Take one boon for the rest of this bout.`,
    picks.map(b => ({ label: `${b.name}: ${b.note}`, fn: () => { b.apply(run.boons); A.boons.push(b.name); A.state = 'rest'; A.restT = 6; notify(`Boon taken: ${b.name}`, 'gold'); return null; } }))));
}

const gw = LOCATIONS.greywatch;
export const arena = defineInstance({
  id: 'arena', kind: 'arena', name: 'The Proving Ground',
  blurb: 'A stair under the east wall goes down to the old garrison pit. Step into the ring and the horn sounds: wave after wave, each worse than the last. You are paid by the wave when you walk out, and half as much if you are carried.',
  origin: { x: 3000, z: 600 }, floorY: 60,
  door: { x: gw.x + 19.2, z: gw.z - 3 }, out: { x: gw.x + 15.5, z: gw.z - 3, yaw: Math.PI / 2 },
  start: { x: 0, z: 14, yaw: 0 }, exit: { x: 0, z: 17.8 },
  env: { fog: 0x0c0906, density: 0.017, hemi: 0x94826c, hemiGround: 0x2a2018, hemiI: 0.6 },
  build(K) {
    const wall = M.stone(0xa89c8c), dark = M.stone(0x7a7066), sand = triMat('sand', 0xc8b088, { scale: 0.3 }), iron = M.iron(0x3a3a40), FIRE = 0xff8a3a;
    K.round({ x: 0, z: 0, r: 19, h: 5.5, wall, floor: sand, n: 40 });
    // the stands: three stepped rings above the wall, and the dark beyond them
    for (let t = 0; t < 3; t++) { const R = 21.8 + t * 3, n = 36, w = 2 * (R + 1.5) * Math.tan(Math.PI / n) + 0.06; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.283; K.box(t % 2 ? wall : dark, w, 2, 3, Math.cos(a) * R, 4.6 + t * 1.5, Math.sin(a) * R, Math.PI / 2 - a); } }
    for (let i = 0; i < 40; i++) { const a = (i + 0.5) / 40 * 6.283; if (i % 2) K.box(dark, 1.5, 0.8, 1.3, Math.cos(a) * 19.6, 5.9, Math.sin(a) * 19.6, Math.PI / 2 - a); }   // merlons on the pit wall
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.26; K.cyl(wall, 0.6, 0.75, 14, Math.cos(a) * 30.6, 7, Math.sin(a) * 30.6, 8); K.banner([0x6a1a1a, 0x2a3a5a, 0x5a4a1a][i % 3], Math.cos(a) * 29.9, 9.6, Math.sin(a) * 29.9, Math.PI / 2 - a + Math.PI, 1.8, 5); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; K.brazier(Math.cos(a) * 17.4, Math.sin(a) * 17.4, FIRE, 60, 34); K.banner([0x6a1a1a, 0x2a3a5a][i % 2], Math.cos(a + 0.39) * 18.9, 3.2, Math.sin(a + 0.39) * 18.9, Math.PI / 2 - a - 0.39 + Math.PI, 1.4, 3.6); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; K.light(Math.cos(a) * 25, 9.5, Math.sin(a) * 25, 0xffa860, 30, 30); K.flame(Math.cos(a) * 24.5, 8.7, Math.sin(a) * 24.5, FIRE, 2.2); K.cyl(iron, 0.5, 0.3, 0.4, Math.cos(a) * 24.5, 8.6, Math.sin(a) * 24.5, 8); }
    // the two gates: the way out behind you, and the dark one the waves come from
    for (const [z, s] of [[18.6, 1], [-18.6, -1]]) {
      K.box(mat(0x030303), 3.4, 3.8, 0.5, 0, 1.9, z + s * 0.2); for (const e of [-1, 1]) K.box(dark, 0.7, 4.4, 1, e * 2.05, 2.2, z); K.box(dark, 5.2, 0.8, 1.1, 0, 4.4, z);
      if (s < 0) { for (let i = 0; i < 8; i++) K.box(iron, 0.09, 3.8, 0.09, -1.5 + i * 0.43, 1.9, z + 0.5); for (const y of [0.5, 2, 3.4]) K.box(iron, 3.4, 0.1, 0.12, 0, y, z + 0.5); }
    }
    // the ring's heart: a worn stone with the garrison's mark, and old stains
    K.put(dark, new THREE.CylinderGeometry(3, 3.1, 0.08, 28), 0, 0.02, 0);
    K.put(mat(0x8a1a14, { basic: true, glow: 0.9 }), new THREE.RingGeometry(2.3, 2.5, 5), 0, 0.07, 0, 0, -Math.PI / 2);
    for (const [x, z, r] of [[5, -3, 1.1], [-6, 4, 0.8], [2, 8, 1.3], [-9, -7, 0.9]]) K.put(mat(0x4a2018, { roughness: 1 }), new THREE.CircleGeometry(r, 9), x, 0.015, z, x, -Math.PI / 2);
    for (const a of [1.2, 2.0, 4.3, 5.1]) { const x = Math.cos(a) * 17.6, z = Math.sin(a) * 17.6; K.cyl(M.logs(), 0.13, 0.15, 2.2, x, 1.1, z, 7); K.cyl(M.cloth(0xb09a70), 0.3, 0.3, 0.8, x, 1.7, z, 10); K.solidCircle(x, z, 0.4, 2.2); }
  },
  entry(def) {
    const r = records();
    return node(def.name, `${def.blurb} ${r.arenaBest ? `Your best bout reached wave ${r.arenaBest}.` : 'You have not yet fought here.'}`,
      [{ label: 'Step into the ring.', fn: () => (enterInstance('arena', 0) ? null : undefined) }, bye('Not today.')]);
  },
  begin(run) {
    run.data = { wave: 0, state: 'rest', restT: 5, purse: 0, boons: [] };
    records().arenaRuns++;
    banner('The Proving Ground', 'The horn will sound. Stand ready.');
  },
  tick(run, dt) {
    const A = run.data;
    if (A.state === 'rest') { A.restT -= dt; if (A.restT <= 0) startWave(run); }
    else if (A.state === 'fight') {
      if (run.cur.some(e => !e.dead)) return;
      const w = A.wave, r = records(), P = G.player;
      A.purse += pursePer(w); if (w > r.arenaBest) { r.arenaBest = w; A.best = true; }
      addXP(20 + w * 12); P.hp = Math.min(P.maxHp, P.hp + P.maxHp * 0.15);
      if (w % 5 === 0) addItem(RUNES[Math.floor(Math.random() * RUNES.length)], 1);
      if (w % 10 === 0) addItem('starmetal', 1);
      emit('arenaWave', { wave: w });
      notify(`Wave ${w} beaten. Purse: ${A.purse} gold`, 'gold'); sfx.quest();
      A.state = 'won'; A.restT = 1.6;
    } else if (A.state === 'won') { A.restT -= dt; if (A.restT <= 0) offerBoons(run); }
    else if (A.state === 'boon') { A.state = 'rest'; A.restT = 5; notify('You take no boon.'); }   // the choice was closed unanswered
  },
  hud(run) {
    const A = run.data, left = run.cur.filter(e => !e.dead).length;
    const line = A.state === 'fight' ? `${left} ${left === 1 ? 'foe' : 'foes'} left` : A.state === 'rest' ? `The horn sounds in ${Math.ceil(Math.max(0, A.restT))}` : 'Catch your breath';
    return `<div class="dn">The Proving Ground</div><div class="dt">Wave ${Math.max(1, A.wave)}</div><div class="dr">${line} · purse ${A.purse} gold</div>${A.boons.length ? `<div class="dm">${A.boons.join(' · ')}</div>` : ''}`;
  },
  // paid on the way out: in full if you walk, half if you fall
  end(run, reason) {
    const A = run.data; if (reason === 'reset' || !A.wave) return;
    const beaten = A.state === 'fight' ? A.wave - 1 : A.wave, pay = Math.round(A.purse * (reason === 'death' ? 0.5 : 1));
    if (pay > 0) addGold(pay);
    banner(reason === 'death' ? 'Carried from the Ring' : 'The Proving Ground', `${beaten} ${beaten === 1 ? 'wave' : 'waves'} beaten · ${pay} gold${A.best ? ' · your best bout' : ''}`);
    return true;                                    // the banner is ours
  },
});

registerPlace((scene) => { worldArch(scene, gw.x + 20.7, gw.z - 3, -Math.PI / 2, M.stone(0xcfcac0), 0xff8a3a, 2.8, 3.6); });
