// A companion: Runa Crowfoot, a sellsword who sits by the wall of the Sleeping Stag in Ashvale.
// Pay her once and she follows you: fights whatever you fight, waits or follows when told, goes down
// instead of dying and gets back up when the fight is over, waits outside any delve you enter, and
// says what she thinks about where you take her. She stays a normal NPC in G.npcs (id 'runa').
import * as THREE from 'three';
import { G } from './state.js';
import { LOCATIONS } from './data.js';
import { ground, resolveCollision, moveCircle } from './world.js';
import { addNPC, damageEnemy } from './entities.js';
import { on, registerPlace } from './ext.js';
import { wrapAngle } from './util.js';
import { notify, banner } from './ui.js';
import { sfx } from './audio.js';
import { solid, pick, biomeAt } from './life.js';

const HOME = { x: -17.6, z: -14.6, yaw: Math.PI / 2 };
export const PRICE = 150;
const LOOK = { build: 'female', skin: 0xcf9a78, hair: 0x1e1a1a, hairStyle: 'braid', face: { female: true, eyeCol: 0x6a8a9a, scar: true, age: 0.35, paint: 0x1a1a1a, paintStyle: 'band' },
  outfit: { type: 'leather', base: 0x3e3a36, trim: 0x1a1614, bracers: 0x2a221c }, pants: { base: 0x2e2a26, wraps: 0x4a4038 }, boots: 0x1e1612,
  mantle: 0x2a2a30, pauldrons: 'fur', cape: 0x23232b, capeTrim: 0x15151a, gloves: 0x1e1612, weapon: 'sword' };

// state: 'idle' (unhired, at the inn) | 'follow' | 'wait' | 'outside' (you are in a delve) | 'leaving'
const fresh = () => ({ hired: false, paid: false, state: 'idle', hp: 140, down: false });
let C = fresh(), npc = null;
let foe = null, scanT = 0, cd = 0, hitAt = 0, stuckT = 0, lastD = 0, calmT = 0, sayT = 30, museT = 120, leaveT = 0, warnT = 0;
const maxHp = () => 130 + G.player.level * 12;
const dmg = () => 9 + G.player.level * 2.2;
export const companion = () => C;

function say(line, force) {
  if (!line || (!force && sayT > 0)) return;
  sayT = 22; notify(`Runa: "${line}"`, 'bark');
}

// ---------------------------------------------------------------- conversation
function talk(n, h) {
  const { node, bye } = h, me = n.name, back = { label: 'Back', fn: () => talk(n, h) };
  if (!C.hired) {
    const hire = () => {
      if (!C.paid && G.gold < PRICE) return node(me, 'That purse is lighter than your promises. A hundred and fifty, when you have it.', [back, bye()]);
      if (!C.paid) { G.gold -= PRICE; C.paid = true; sfx.gold(); }
      C.hired = true; C.state = 'follow'; C.hp = maxHp(); C.down = false; n.col.dead = true;
      banner('Runa Crowfoot joins you', 'Talk to her to give orders');
      return node(me, 'Then I am yours until one of us is tired of it. I walk behind and to the right. Do not swing wide.', [bye('Let us go.')]);
    };
    if (C.paid) return node(me, 'Back for me? The bench was getting dull. Say the word.', [{ label: 'Come with me.', fn: hire }, bye('Not yet.')]);
    return node(me, 'Runa Crowfoot. I held a stretch of Greywatch wall until there was no wall worth the name. Now I hold this one up. If you have work that pays, I am listening.', [
      { label: 'I could use a sword at my back.', fn: () => node(me, `A hundred and fifty gold, paid once. For that I follow where you go and fight what you fight. I feed myself and I say so when a plan is bad. If I fall, leave me lying: I get up when it is quiet.`, [
        { label: `Hire her. (${PRICE} gold)`, fn: hire }, back, bye('Not now.')]) },
      { label: 'Why "Crowfoot"?', fn: () => node(me, 'A crow followed my company for a whole winter. The others threw stones. I threw crusts. In spring it led me off the road an hour before the Redfangs hit the column. I do not throw stones at crows.', [back, bye()]) },
      { label: 'What happened at Greywatch?', fn: () => node(me, 'The garrison was promised relief by the first snow. Hakon came instead. Some of us left by the postern with what we could carry, and that is all I will say sober.', [back, bye()]) },
      bye()]);
  }
  const hurt = C.hp < maxHp() * 0.5;
  const opts = [];
  if (C.state === 'wait') opts.push({ label: 'Follow me.', fn: () => { C.state = 'follow'; return node(me, 'Behind you.', [bye('Good.')]); } });
  else opts.push({ label: 'Wait here.', fn: () => { C.state = 'wait'; return node(me, 'I will be here. Try not to need me.', [bye('I will be back.')]); } });
  opts.push({ label: 'How are you holding up?', fn: () => node(me, hurt ? 'Bleeding, a little. It stops when the fighting does.' : pick(['Fed, armed and mostly dry. Ask again after the next fight.', 'Better than the bench. Do not tell the bench.', 'My boots are holding. That is all a soldier asks.']), [back, bye()]) });
  opts.push({ label: 'What do you make of this place?', fn: () => node(me, placeLine() || 'Ground, sky, and nothing trying to kill us yet. I have no complaints.', [back, bye()]) });
  opts.push({ label: 'We part ways here.', fn: () => node(me, 'As you like. The coin is spent and I do not sell the same sword twice: come to the Stag and I will walk out with you again for nothing.', [
    { label: 'Go back to Ashvale.', fn: () => { dismiss(); return null; } }, back]) });
  opts.push(bye());
  return node(me, C.state === 'wait' ? 'Still here. Still bored.' : pick(['Yes?', 'I am listening.', 'Say it.']), opts);
}
function dismiss() { C.hired = false; C.state = 'leaving'; leaveT = 7; foe = null; C.down = false; npc.anim.deadT = -1; }
function goHome() {
  C.state = 'idle'; C.hired = false; C.down = false;
  npc.pos.set(HOME.x, ground(HOME.x, HOME.z), HOME.z); npc.yaw = HOME.yaw; npc.mesh.position.copy(npc.pos);
  npc.anim.deadT = -1; npc.anim.move = 0; npc.anim.stance = false; moveCircle(npc.col, HOME.x, HOME.z); npc.col.dead = false;
}

// ---------------------------------------------------------------- remarks
const PLACE_LINES = {
  ashvale: 'Timber wall, one well, and an innkeeper who waters the mead. I have defended worse.',
  redfang: 'Redfang colours. They fight in a rush and break if you kill the loud one first.',
  barrow: 'Barrows. The dead here were buried with their swords, which tells you what their kin expected.',
  shrine: 'Windy up here. The old stones hum if you stand still. I would rather not stand still.',
  frostspire: 'If the dragon comes, I am behind the biggest rock. I advise you to be behind the second biggest.',
  stones: 'Three stones, three blessings, one at a time. Even the gods ration.',
  lake: 'Silverpine. Good water, good fish, and you can see anything coming for a mile.',
  tower: 'A watchtower nobody watches from. Somebody will move in. Somebody always does.',
  cabin: 'A hunter lives well out here, if the bears let him.',
  wreck: 'Wagon went over at speed. Whoever drove it was looking behind, not ahead.',
  brindle: 'Brindleford. Miners, a healer and a quartermaster who counts every nail. Honest town.',
  mine: 'Stormcrag. I do not like roofs made of rock. Go in if you must. I will mind the door.',
  den: 'Smell that? Bear, and old kills. Something large sleeps here, and not deeply.',
  greywatch: 'Greywatch. I know every stone of that wall. I know which ones we bled on.',
  mire: 'Mirefen. Keep to the firm ground and do not follow any lights.',
  blackroot: 'Robes and whispering. I have never met a cult that was pleased to see visitors.',
  stormcall: 'They say the storms answer from this hill. I say do not ask them anything.',
};
function placeLine() {
  const P = G.player;
  for (const k in LOCATIONS) { const L = LOCATIONS[k]; if (Math.hypot(P.pos.x - L.x, P.pos.z - L.z) < L.r + 10 && PLACE_LINES[k]) return PLACE_LINES[k]; }
  return null;
}
const active = () => C.hired && (C.state === 'follow') && !C.down && !G.instance;
on('discover', (id) => { if (active() && PLACE_LINES[id]) setTimeout(() => say(PLACE_LINES[id], true), 2500); });
on('kill', (e) => {
  if (!active() || e.def.wild) return;
  if (e.def.boss) say('That one had a name. Had.', true);
  else if (e.elite) say('A hard one. Check its purse.');
  else if (Math.random() < 0.12) say(pick(['Next.', 'Clean enough.', 'That is one fewer.', 'You fight like you mean it. Good.']));
});
on('levelUp', () => { if (active()) say('You move differently than you did. Sharper.'); });
on('weather', (k) => { if (active()) { if (k === 'rain') say('Rain. Of course. Mind your footing.'); if (k === 'storm') say('That sky wants someone dead. Let it not be us.'); if (k === 'fog') say('Fog. Stay close, I cannot guard what I cannot see.'); } });
on('rideBlocked', () => {});
function muse() {
  const P = G.player, b = biomeAt(P.pos.x, P.pos.z), t = G.time;
  const pool = [];
  if (P.ride) pool.push('You ride, I run. Remember this when you next count out pay.');
  if (t > 21 || t < 4.5) pool.push('Dark enough to lose a boot in. We should have a fire by now.', 'Listen. When the frogs stop, something is moving.');
  if (t > 5 && t < 7.5) pool.push('First light. Best hour to march, worst hour to be woken.');
  if (b === 'forest') pool.push('Too many trees to see through. Keep your shield arm loose.', 'Deer sign. Fresh, too.');
  if (b === 'meadow') pool.push('Open ground. Nothing sneaks up on us here but weather.');
  if (b === 'high' || b === 'snow') pool.push('Thin air and thin soup, that is the high country.');
  if (b === 'shore' || b === 'water') pool.push('If you mean to fish, I mean to sit.');
  if (b === 'mire') pool.push('Everything here is wet, including things that should not be.');
  if (b === 'town') pool.push('Walls and cooking smoke. I could get used to it. I will not.');
  pool.push('My sword arm is bored.', 'I once guarded a mule train for a month. The mules were better company than most captains.');
  say(pick(pool));
}

// ---------------------------------------------------------------- following and fighting
function behindPlayer() {
  const P = G.player;
  for (let k = 0; k < 9; k++) {
    const a = P.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, r = 2.4 + (k > 4 ? 1 : 0);
    const x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;      // the player looks along -sin/-cos, so this is behind
    if (!solid(x, z) && ground(x, z) > -0.3) return [x, z];
  }
  return [P.pos.x, P.pos.z];
}
function teleport() {
  const [x, z] = behindPlayer();
  npc.pos.set(x, ground(x, z), z); npc.mesh.position.copy(npc.pos); stuckT = 0;
}
function stepTo(tx, tz, spd, dt) {
  const dx = tx - npc.pos.x, dz = tz - npc.pos.z, d = Math.hypot(dx, dz); if (d < 0.05) return;
  const st = Math.min(d, spd * dt), nx = npc.pos.x + dx / d * st, nz = npc.pos.z + dz / d * st;
  if (ground(nx, nz) < -0.7) return;                       // she does not swim after you; she catches up on the far side
  npc.pos.x = nx; npc.pos.z = nz; resolveCollision(npc.pos, 0.4); npc.pos.y = ground(npc.pos.x, npc.pos.z);
  npc.yaw += wrapAngle(Math.atan2(dx, dz) - npc.yaw) * Math.min(1, dt * 9);
  npc.anim.move = Math.min(1, spd / 5.5); npc.anim.phase += dt * (2.2 + spd * 0.9);
}
function pickFoe() {
  const P = G.player; let best = null, bd = 1e9;
  const t = G.target;
  if (t && !t.dead && !t.def.wild && t.state === 'chase' && Math.hypot(t.pos.x - npc.pos.x, t.pos.z - npc.pos.z) < 24 && Math.abs(t.pos.y - ground(t.pos.x, t.pos.z)) < 3) return t;
  for (const e of G.enemies) {
    if (e.dead || e.def.wild || e.state !== 'chase' || Math.abs(e.pos.y - ground(e.pos.x, e.pos.z)) > 3) continue;
    const d = Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z);
    if (d < 17 && d < bd) { bd = d; best = e; }
  }
  return best;
}
function takeBlows() {
  // enemies aim at the player; a swing that lands while she is inside its reach catches her too
  for (const e of G.enemies) {
    if (e.dead || e.state !== 'chase' || e.def.ranged || e.def.wild) continue;
    if (e.atk > 0.5 || e.atk <= 0) { e.runaHit = false; continue; }
    if (e.runaHit) continue; e.runaHit = true;
    if (Math.hypot(e.pos.x - npc.pos.x, e.pos.z - npc.pos.z) < e.def.range + 0.9) {
      C.hp -= e.def.dmg * (e.dmgMul || 1) * 0.5; npc.anim.hitT = 1;
      if (C.hp <= 0) { C.hp = 0; C.down = true; npc.anim.deadT = 0; npc.anim.stance = false; foe = null; say('Down... keep going...', true); }
    }
  }
}
on('tick', (dt) => {
  if (!npc || G.instance) return;
  const P = G.player, A = npc.anim;
  sayT -= dt; warnT -= dt;
  A.hitT = Math.max(0, (A.hitT || 0) - dt / 0.35);
  if (C.state === 'leaving') {
    leaveT -= dt;
    const dx = npc.pos.x - P.pos.x, dz = npc.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    stepTo(npc.pos.x + dx / d * 5, npc.pos.z + dz / d * 5, 3.2, dt); npc.mesh.position.copy(npc.pos);
    if (leaveT <= 0 || d > 30) goHome();
    return;
  }
  if (!C.hired) return;
  npc.col.dead = true;
  const dx = P.pos.x - npc.pos.x, dz = P.pos.z - npc.pos.z, d = Math.hypot(dx, dz);
  if (C.down) {
    // lying where she fell until the fight is over
    A.deadT += dt; A.move = 0;
    let fight = false;
    for (const e of G.enemies) if (!e.dead && e.state === 'chase' && !e.def.wild && Math.hypot(e.pos.x - npc.pos.x, e.pos.z - npc.pos.z) < 32) { fight = true; break; }
    calmT = fight ? 0 : calmT + dt;
    if (calmT > 4 || d > 70) { C.down = false; C.hp = maxHp() * 0.5; A.deadT = -1; calmT = 0; say(pick(['I am up. Nothing broken that matters.', 'Do not look at me like that. I was resting.']), true); if (d > 40) teleport(); }
    return;
  }
  if (C.state === 'outside') C.state = 'follow';        // you are back in the open air
  A.move = 0;
  if (C.state === 'wait') { A.stance = false; C.hp = Math.min(maxHp(), C.hp + 4 * dt); return; }
  // fight
  scanT -= dt;
  if (scanT <= 0) { scanT = 0.3; foe = P.dead ? null : pickFoe(); }
  if (foe && (foe.dead || !G.enemies.includes(foe))) foe = null;
  takeBlows();
  if (C.down) return;
  if (foe) {
    const ex = foe.pos.x - npc.pos.x, ez = foe.pos.z - npc.pos.z, ed = Math.hypot(ex, ez), reach = 1.45 + foe.def.radius;
    A.stance = true; cd -= dt;
    if (ed > reach) stepTo(foe.pos.x, foe.pos.z, 6.4, dt);
    else {
      npc.yaw += wrapAngle(Math.atan2(ex, ez) - npc.yaw) * Math.min(1, dt * 10);
      if (cd <= 0) { cd = 1.35 + Math.random() * 0.3; A.atk = 1; A.atkKind = 'swing'; hitAt = 0.42; sfx.swing(); }
    }
    if (hitAt > 0) { hitAt -= dt; if (hitAt <= 0 && ed < reach + 0.9) damageEnemy(foe, dmg(), { poise: dmg() * 0.7 }); }
    if (P.hp < P.maxHp * 0.25 && warnT <= 0) { warnT = 40; say('You are bleeding. Drink something!', true); }
    if (d > 45) teleport();
  } else {
    A.stance = false; hitAt = 0;
    C.hp = Math.min(maxHp(), C.hp + 5 * dt);
    if (d > 36) teleport();
    else if (d > 3.3) {
      // a spot behind and to the right of the player
      const tx = P.pos.x + Math.sin(P.yaw) * 1.3 + Math.cos(P.yaw) * 1.7, tz = P.pos.z + Math.cos(P.yaw) * 1.3 - Math.sin(P.yaw) * 1.7;
      stepTo(tx, tz, P.ride ? 13.5 : d > 9 ? 9.6 : 5.4, dt);
      // not getting any closer for a while (a wall, a river, a fence): step through
      stuckT += dt;
      if (stuckT > 1) { if (lastD - d < 0.5 && d > 6) { if ((npc.stuckN = (npc.stuckN || 0) + 1) >= 3) { teleport(); npc.stuckN = 0; } } else npc.stuckN = 0; stuckT = 0; lastD = d; }
    } else if (d < 1.3) {
      // never in the way: give ground when the player backs into her
      stepTo(npc.pos.x - dx / (d || 1) * 2, npc.pos.z - dz / (d || 1) * 2, 2.6, dt);
    } else { stuckT = 0; lastD = d; }
    museT -= dt; if (museT <= 0) { museT = 150 + Math.random() * 120; muse(); }
  }
  npc.mesh.position.copy(npc.pos); npc.mesh.rotation.y = npc.yaw;
});
on('instanceEnter', () => { if (C.hired && C.state === 'follow' && !C.down) { C.state = 'outside'; npc.anim.move = 0; npc.anim.stance = false; foe = null; } });
on('instanceLeave', () => { if (C.state === 'outside') { C.state = 'follow'; say(pick(['You took your time. Anything worth carrying?', 'Still alive. Good. I had started composing the eulogy.']), true); } });

// ---------------------------------------------------------------- lifecycle
registerPlace(() => {
  npc = addNPC({ id: 'runa', name: 'Runa Crowfoot', x: HOME.x, z: HOME.z, yaw: HOME.yaw, look: LOOK, talk });
  npc.lifeNPC = true;
});
on('newGame', () => { C = fresh(); if (npc) goHome(); foe = null; sayT = 30; museT = 120; });
on('save', (d) => { (d.life || (d.life = {})).companion = { ...C, state: C.state === 'outside' ? 'follow' : C.state === 'leaving' ? 'idle' : C.state, hired: C.state === 'leaving' ? false : C.hired, down: false, x: npc.pos.x, z: npc.pos.z }; });
on('load', (d) => {
  C = fresh(); foe = null; if (!npc) return;
  const s = d.life && d.life.companion;
  goHome();
  if (!s) return;
  C.paid = !!s.paid; C.hired = !!s.hired; C.hp = s.hp > 0 ? s.hp : maxHp();
  if (C.hired) {
    C.state = s.state === 'wait' ? 'wait' : 'follow'; npc.col.dead = true;
    if (isFinite(s.x) && isFinite(s.z)) { npc.pos.set(s.x, ground(s.x, s.z), s.z); npc.mesh.position.copy(npc.pos); }
  }
});

window.__life = Object.assign(window.__life || {}, { companion: { get state() { return C; }, get npc() { return npc; }, get foe() { return foe; }, PRICE, teleport, HOME } });
void THREE;
