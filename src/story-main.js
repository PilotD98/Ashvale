// The second main questline, "The King Under the Root": the people in it (Osric the hermit and Veyra of
// the Hollow), its set pieces (the defence of the Guardian Stones, the paymaster chase, the infiltration of
// Thornwick Hollow, the fight at the Crownstones) and its endings. Stage numbers refer to QUESTS.hollow
// in story-data.js.
import * as THREE from 'three';
import { G } from './state.js';
import { ENEMIES, ITEMS } from './data.js';
import { on, emit, registerSideWork } from './ext.js';
import { ground } from './world.js';
import { spawnEnemy } from './entities.js';
import { damagePlayer } from './player.js';
import { burst, ring, flash } from './fx.js';
import { sfx } from './audio.js';
import { notify, banner, showPanel, openUI, floatText, esc } from './ui.js';
import { addItem, addGold, addXP, reward, node, bye } from './logic.js';
import { SF, PLACE, RUN_PATH, LIVE, LOOKS, GATHER, CHAPEL_CLUES, stageOf, isDone, dragonDead, SIDE_QUESTS } from './story-data.js';
import { QUESTS } from './data.js';
import { at, between, active, advance, finish, begin, clue, addIt, addStoryNPC, addGroup, removeTagged, grantBoon, awardWeapon, awardArmor, take, playerNear, sync, propWhen } from './story-core.js';
import { talkAWhile } from './story-lore.js';

const H = 'hollow';
const killed = (u) => !!G.flags.killed[u];
const side = () => SF().hcSide;
const inv = (id) => G.inv[id] || 0;
const say = (n, text, options) => node(n.name, text, options);

// ================================================================ Act I: the chapel
const startIfNeeded = () => { if (!G.quests[H]) begin(H); };
const chapelShow = (id) => () => !SF().seen[id] && stageOf(H) <= 0;
clue({ id: 'hcSatchel', x: PLACE.chapel.x + 1.7, z: PLACE.chapel.z + 5.3, label: 'Search the dead courier', title: 'A dead man in a grey cloak', item: 'sealedLetter', show: chapelShow('hcSatchel'), then: startIfNeeded,
  text: 'Three days dead, with an arrow in his back of no fletching you know. His satchel holds a heel of bread, a lead token stamped with a root, and a letter sealed in grey wax. Whoever shot him did not stop to search him.' });
clue({ id: 'hcAltar', x: PLACE.chapel.x, z: PLACE.chapel.z - 3.1, label: 'Examine the altar', title: 'The altar of Saint Edda', show: chapelShow('hcAltar'), then: startIfNeeded,
  text: 'Someone has scoured the saint\'s name off the stone and drawn a ring there in something that still gives light. Inside the ring: three marks like standing stones, two like open mouths, one like a root. The third stone has been struck through.' });
clue({ id: 'hcBell', x: PLACE.chapel.x + 8.5, z: PLACE.chapel.z + 6.2, label: 'Look at the bell', title: 'The chapel bell', show: chapelShow('hcBell'), then: startIfNeeded,
  text: 'The bell is whole and the rope rotted through, yet the earth under the frame is churned as if it rang all night. Lay a hand on the bronze. It is trembling: not from the wind, but from below.' });
// the bell's clapper is wanted later, for the wardstone or the draught
addIt({ id: 'hcClapper', x: PLACE.chapel.x + 8.5, z: PLACE.chapel.z + 6.2, range: 3, label: 'Unhook the sky-iron clapper', show: () => at(H, 9, 10) && !inv('bellClapper') && !SF().hcClapperUsed,
  visible: () => !inv('bellClapper') && !SF().hcClapperUsed && stageOf(H) < 11,
  act: () => { addItem('bellClapper'); notify('The bell gives one flat note as its tongue comes away.'); } });

// the Hollow left a few of their own to watch the chapel
addGroup({ id: 'chapelWatch', tag: 'chapelW', when: () => stageOf(H) <= 1, list: [['cultist', PLACE.chapel.x - 9, PLACE.chapel.z - 3, 1, 2], ['thrall', PLACE.chapel.x + 3, PLACE.chapel.z - 11, 2, 3]] });

// who sends you there
registerSideWork('maren', (n, h) => {
  const out = [];
  if (!G.quests[H] && dragonDead()) out.push({ label: 'The ground shook when the dragon fell.', fn: () => say(n, 'It has not stopped, child. Three nights now the cups have walked off my shelf. And last night the bell at Saint Edda\'s rang, and no one has pulled that rope in forty years. The chapel stands in the woods west of Silverpine Lake. Go and see who is ringing it.',
    [{ label: 'I will look.', fn: () => { begin(H); return say(n, 'Take the track west from the Old Watchtower and turn north before the fen. Osric kept bees there once. Mind what you touch.', [bye()]); } }, bye('Not now.')]) });
  if (at(H, 14)) out.push({ label: 'It is finished. The king under the valley is dealt with.', fn: () => marenEnding(n) });
  return out;
});
registerSideWork('hilde', (n, h) => {
  const out = [], back = { label: 'Back', fn: () => h.dialogue(n) };
  if (!G.quests[H]) out.push({ label: 'You look as though you have not slept.', fn: () => say(n, 'It is the bees, dearie. Osric\'s bees from the old chapel came through the village in one long rope, heading east, and bees do not leave a hive in autumn. Then the chapel bell rang in the night with nobody near it. Somebody with younger knees than mine should go and look.',
    [{ label: 'Where is this chapel?', fn: () => { begin(H); return say(n, 'Saint Edda\'s. In the woods west of Silverpine Lake, north of the fen track. If there is anything lying about, bring it to me before you go poking it.', [bye()]); } }, bye('Not now.')]) });
  if (at(H, 0)) out.push({ label: 'About the chapel...', fn: () => say(n, 'Look at everything, dearie: the altar, the bell, and whatever does not belong. Then come and tell me.', [back, bye()]) });
  if (at(H, 1)) out.push({ label: 'I found this letter on a dead man at the chapel.', fn: () => say(n, `Grey wax. Do not... well, it is open now. "To Captain Skeld. The third lock is the weakest: put it out at the Stones on the dark of the moon. Greywatch has been paid for the road. She who speaks for the Root, V." ${killed('necro') ? 'Morvath signed with an M, and Morvath is dead. This is someone else. ' : ''}Locks. I only ever knew one man who talked about locks.`,
    [{ label: 'Who?', fn: () => { advance(H, 2); addGold(reward(60)); return say(n, 'Osric, who kept that chapel until the bees were all the company he had left. He went up onto the north moor to be let alone. Go past the Guardian Stones and keep on north until there is nothing; that is where he will be. Take the letter. And take this for your boots.', [bye()]); } }]) });
  if (at(H, 10) && side() === 'veyra') out.push({ label: 'I need a draught brewed. The recipe is in a book you have read.', fn: () => craft(n, 'veyra', back) });
  return out;
});
registerSideWork('brenna', (n, h) => {
  const back = { label: 'Back', fn: () => h.dialogue(n) };
  if (at(H, 10) && side() !== 'veyra') return [{ label: 'I need a river stone caged in this iron. Osric said no questions.', fn: () => craft(n, 'osric', back) }];
  return [];
});
function craft(n, who, back) {
  const need = GATHER[who], short = Object.keys(need).filter(k => inv(k) < need[k]);
  if (short.length) return say(n, `You are short. I still need: ${short.map(k => `${ITEMS[k].name} (${inv(k)}/${need[k]})`).join(', ')}.`, [back, bye()]);
  const text = who === 'osric'
    ? 'Sky-iron? Where did you... no. He said that to my mother once, too, and she never told me what she made for him. Leave it with me and do not watch. ...There. It is cold, and it weighs more than what went into it. Take it out of my forge.'
    : 'Root-loosening. I know it, and I wish I did not. Who taught you to ask for... no. Do not tell me, dearie. Sit. It wants stirring against the sun and I have a bad shoulder. ...There. Stopper it. If it starts to smell sweet, pour it away and run.';
  return say(n, text, [{ label: who === 'osric' ? 'Take the Caged Wardstone.' : 'Take the Draught of Unbinding.', fn: () => {
    for (const k in need) take(k, need[k]);
    SF().hcClapperUsed = true; addItem(who === 'osric' ? 'wardstone' : 'unbinding'); advance(H, 11); return null;
  } }]);
}

// ================================================================ Osric
const CROWN_ALLY = { x: PLACE.crown.x + 12, z: PLACE.crown.z + 11 };
addStoryNPC({ id: 'osric', name: 'Osric the Hermit', look: LOOKS.osric,
  at: () => {
    if ((SF().out[H] || '').startsWith('osric')) return null;                // he keyed the Ward himself
    if (side() !== 'veyra' && between(H, 11, 14) && !isDone(H)) return stageOf(H) === 14 ? null : CROWN_ALLY;
    return { x: PLACE.hermit.x + 1.8, z: PLACE.hermit.z - 2.2 };
  },
  talk: (n, h) => osricTalk(n, h) });
propWhen('osricCairn', () => (SF().out[H] || '').startsWith('osric') || (side() !== 'veyra' && at(H, 14)));

function osricLore(dragon) {
  return 'Give it here. ..."The third lock." So they can count. Listen, then. There is a king under this valley: Aldric, who would not die, and struck a bargain so that he need not. He is not dead and he is not asleep. He is kept. Saint Edda\'s order bound him with three stones for locks, two walls of Words for a voice to hold him, and one root to hold the rest. And the dragons were set to watch. '
    + (dragon ? 'You killed the last watcher. I do not blame you: it would have eaten Ashvale first. But nothing watches now.' : 'Why do you think one has woken on Frostspire? It felt the locks slip, and came back to its post.');
}
function osricTalk(n, h) {
  const s = stageOf(H), opts = [], back = { label: 'Back', fn: () => h.dialogue(n) };
  let text = 'You have walked a long way to bother an old man. If it is honey you want, the bees have gone. If it is talk, I have very little.';
  const toStones = () => { advance(H, 3); return say(n, 'To put out the third lock. They will come out of the trees with chanters, and it is the chanters who do the harm. Kill them first and the stones will hold. Stand among the Stones and they will come to you. Go on. I am too old to run and you are not.', [bye('I am going.')]); };
  if (s === 99) {
    text = 'The dead lie still, they tell me, from Hollowmere to the fen. Either I was wrong for fifty years or she was lucky for one night. I cannot tell which, and I am too old to learn.';
  } else if (side() === 'veyra' && s >= 9) {
    text = 'You have the smell of her fire on you. ...So. She told you what the Ward feeds on, and it is true, and I have carried it for fifty years. Did she tell you what happens if she is wrong about being able to kill him? No. Go on, then. I will not stop you. I could not.';
  } else if (s <= 0) {
    if (s === 0) opts.push({ label: 'The bell at your chapel has been ringing.', fn: () => say(n, 'Has it. Then look at it properly before you come back: the altar, the bell, and whoever is lying dead on my floor, for there is always someone. Bring me what you find.', [back, bye()]) });
  } else if (s === 1 || s === 2) {
    text = s === 1 ? 'That is grey wax in your belt. Where did you come by it?' : 'Hilde sent you. I can tell by the look of someone who has been called dearie against their will.';
    opts.push({ label: s === 1 ? 'On a dead man in your chapel. It speaks of locks.' : 'She said you know about locks. Read this.', fn: () => {
      if (s === 1) SF().hcSkippedHilde = true;
      return say(n, osricLore(dragonDead()), [{ label: 'What do they want at the Guardian Stones?', fn: toStones }]);
    } });
  } else if (s === 3) {
    text = 'Why are you here? The Guardian Stones. Stand among them, and kill the chanters first.';
  } else if (s === 4) {
    text = 'You are alive, so the Stones are too. What did their captain carry?';
    opts.push({ label: 'These orders.', fn: () => {
      take('cultOrders'); addGold(reward(220)); addItem('runeGuard');
      if (SF().hcStonesBonus) grantBoon('stoneWarden');
      advance(H, 5);
      return say(n, `"When the third lock is out, the paymaster rides from Greywatch with what Hakon is owed." They have been buying swords from the keep. ${killed('hakon') ? 'Hakon is dead, I hear, but a paymaster still wants paying. ' : ''}He will leave the south road north of Greywatch and cut west, to a place they call Thornwick Hollow. Catch him before the thorns and you will have his token. Miss him, and they will know you are coming.${SF().hcStonesBonus ? ' ...And the Stones are brighter than I have seen them in thirty years. They will remember who stood there.' : ''}`, [bye('I will be waiting for him.')]);
    } });
  } else if (s >= 5 && s <= 8) {
    text = 'Thornwick Hollow, between the fen and Greywatch. Whoever signs with a V will be at the heart of it. Do not let her talk to you for long.';
  } else if (s === 9 || s === 10) {
    if (!SF().hcMantle) {
      text = 'You are back, and in one piece. Did you find her?';
      opts.push({ label: SF().hcVeyraDead ? 'She is dead.' : 'I refused her.', fn: () => {
        SF().hcMantle = true; awardArmor('wardenMantle'); grantBoon('wardenMantle');
        return say(n, `Then you are a Warden, whether you like the word or not. Edda's people wore this; it is yours. ${SF().hcVeyraDead ? 'I will not pretend to mourn her. ' : ''}I will not lie to you, since she will have said it already: the stone needs a life to key it. It will be mine. I have had more than my share, and most of it alone. Now: the tongue of the chapel bell is sky-iron. Three relics off the barrow dead, for they knew him. Four lumps of ore. Take it all to Brenna, and tell her no questions.`, [back, bye()]);
      } });
    } else text = s === 9 ? 'The bell\'s tongue, three barrow relics, four of ore. Then Brenna, and no questions.' : 'Brenna has the making of it. Go to her.';
  } else if (s === 11) {
    text = 'Is that it? Smaller than I thought it would be. Set it in the crack when I say. He will feel it and come up to stop us, and that is as well: you cannot bind what you have not beaten. Are you ready?';
    opts.push({ label: 'Begin the rite.', fn: () => { take('wardstone'); startFight(); return null; } });
  } else if (s === 12) {
    text = 'He has gone back down to lick his wounds. Again, then. I have the words still.';
    opts.push({ label: 'Begin again.', fn: () => { startFight(); return null; } });
  } else if (s === 13) {
    text = 'Down. Not dead, he cannot be that, but down. Give me the crown and I will take it under with me. It is the hook he hung his life on. While it is whole there is something for another Morvath to find.';
    opts.push({ label: 'Take it down with you. (Destroy the crown)', fn: () => crownChoice(n, 'destroyed') });
    opts.push({ label: 'I am keeping it.', fn: () => crownChoice(n, 'kept') });
  }
  opts.push(talkAWhile(n, h));
  opts.push(bye());
  return say(n, text, opts);
}

// ================================================================ the defence of the Guardian Stones (stage 3)
const D = { on: false, wave: 0, gap: 0, cool: 0, puffT: 0 };
const WAVES = [
  { chanters: 2, pack: [['thrall', 3]] },
  { chanters: 2, pack: [['zealot', 2], ['cultist', 2]] },
  { chanters: 3, pack: [['hcaptain', 1], ['thrall', 2], ['zealot', 1]] },
];
const V1 = new THREE.Vector3();
function spawnWave(k) {
  const W = WAVES[k], c = PLACE.stones;
  for (let i = 0; i < W.chanters; i++) {
    const a = i / 3 * Math.PI * 2 + 0.4, e = spawnEnemy('cultist', c.x + Math.cos(a) * 9, c.z + Math.sin(a) * 9, { temp: true, tag: 'hcWave', state: 'chant' });
    e.chant = true; e.name = 'Hollow Chanter'; e.yaw = Math.atan2(c.x - e.pos.x, c.z - e.pos.z);
    burst(V1.copy(e.pos).setY(e.pos.y + 1), 0xb060ff, 20, 4, 0.8, 0.14, -2);
  }
  const base = Math.random() * 6.28;
  let j = 0;
  for (const [type, cnt] of W.pack) for (let i = 0; i < cnt; i++, j++) {
    let x = 0, z = 0;
    for (let t = 0; t < 8; t++) { const a = base + j * 0.5 + t * 0.7, r = 24 + Math.random() * 6; x = c.x + Math.cos(a) * r; z = c.z + Math.sin(a) * r; if (ground(x, z) > 0.8) break; }
    spawnEnemy(type, x, z, { temp: true, tag: 'hcWave', state: 'chase' });
  }
  LIVE.wave = k + 1; sfx.event();
  banner(k === 2 ? 'The Captain Comes' : `Wave ${k + 1}`, k === 0 ? 'Chanters at the stones. Cut them down!' : k === 1 ? 'More of them, and bolder' : 'Skeld of the Hollow leads the last of them');
}
function failDefend(why) {
  removeTagged('hcWave'); D.on = false; D.cool = 8; LIVE.wave = 0; LIVE.stones = 100;
  banner('The Stones Falter', why); notify('Fall back, draw breath, and come at them again.', 'warn');
}
function tickDefend(dt) {
  const P = G.player, c = PLACE.stones;
  if (!D.on) {
    D.cool -= dt;
    if (D.cool <= 0 && playerNear(c.x, c.z, 15) && !P.dead) { D.on = true; D.wave = 0; D.gap = 3; LIVE.stones = 100; LIVE.wave = 0; banner('The Guardian Stones', 'Something moves in the trees. Hold the ring.'); sfx.event(); }
    return;
  }
  if (P.dead) return;
  if (!playerNear(c.x, c.z, 75)) return failDefend('You left the ring, and the chanters finished their work');
  let alive = 0, chanting = 0;
  for (const e of G.enemies) {
    if (e.tag !== 'hcWave' || e.dead) continue;
    alive++;
    if (e.chant) { chanting++; e.state = 'chant'; e.yaw = Math.atan2(c.x - e.pos.x, c.z - e.pos.z); }
  }
  if (chanting) {
    LIVE.stones -= chanting * 1.15 * dt;
    D.puffT -= dt;
    if (D.puffT <= 0) { D.puffT = 0.5; for (const e of G.enemies) if (e.chant && !e.dead && e.tag === 'hcWave') burst(V1.copy(e.pos).setY(e.pos.y + 2.1), 0xb060ff, 3, 1.5, 0.7, 0.1, -1.5); }
    if (LIVE.stones <= 0) return failDefend('The third stone goes dark');
  }
  if (alive) return;
  if (D.wave >= WAVES.length) {
    D.on = false; LIVE.wave = 0;
    SF().hcStonesBonus = LIVE.stones >= 60;
    addItem('cultOrders'); notify('You take sealed orders from the captain\'s belt.', 'quest');
    if (SF().hcStonesBonus) notify('The Stones barely dimmed. (Bonus)', 'gold');
    advance(H, 4);
    return;
  }
  D.gap -= dt;
  if (D.gap <= 0) { spawnWave(D.wave); D.wave++; D.gap = 5; }
}

// ================================================================ the paymaster (stages 5 and 6)
const C = { e: null, wp: 1, hp: 0 };
function pathLeft(e, wp) {
  let d = Math.hypot(RUN_PATH[wp][0] - e.pos.x, RUN_PATH[wp][1] - e.pos.z);
  for (let i = wp; i < RUN_PATH.length - 1; i++) d += Math.hypot(RUN_PATH[i + 1][0] - RUN_PATH[i][0], RUN_PATH[i + 1][1] - RUN_PATH[i][1]);
  return d;
}
function startChase() {
  // he comes up the track a little ahead of you and bolts
  const [ax, az] = RUN_PATH[0], [bx, bz] = RUN_PATH[1], L = Math.hypot(bx - ax, bz - az), t = 20 / L;
  const e = spawnEnemy('runner', ax + (bx - ax) * t, az + (bz - az) * t, { temp: true, tag: 'hcRunner', state: 'return' });
  e.home = { x: bx, z: bz }; C.e = e; C.wp = 1; C.hp = e.hp; LIVE.runner = e;
  banner('The Paymaster', 'He has seen you. Run him down before the thorns!'); sfx.event();
}
function endChase(caught) {
  const e = C.e; C.e = null; LIVE.runner = null; LIVE.chase = 0;
  SF().hcRunner = caught ? 'caught' : 'escaped';
  if (caught) { addItem('hollowKey'); notify('You take the paymaster\'s token. The sentries at the Hollow will look twice before they shout.', 'quest'); }
  else { if (e && !e.dead) { G.scene.remove(e.mesh); const i = G.enemies.indexOf(e); if (i >= 0) G.enemies.splice(i, 1); } banner('He Is Through', 'The Hollow knows you are coming'); notify('More sentries will be posted at Thornwick Hollow.', 'warn'); }
  advance(H, 7);
}
function tickChase(dt) {
  if (!C.e) { if (!G.player.dead) startChase(); return; }
  const e = C.e;
  if (e.dead) return endChase(true);
  if (!G.enemies.includes(e)) { C.e = null; return; }
  if (e.hp > C.hp) e.hp = C.hp; else C.hp = e.hp;       // running home would heal him; he is not going home
  if (e.state !== 'return') e.state = 'return';
  const w = RUN_PATH[C.wp];
  if (Math.hypot(w[0] - e.pos.x, w[1] - e.pos.z) < 3.2) {
    C.wp++;
    if (C.wp >= RUN_PATH.length) return endChase(false);
    e.home = { x: RUN_PATH[C.wp][0], z: RUN_PATH[C.wp][1] };
  }
  LIVE.chase = pathLeft(e, C.wp) / e.def.speed;
}

// ================================================================ Thornwick Hollow (stages 7 and 8)
const TH = PLACE.thornwick;
addGroup({ id: 'hollowGuards', tag: 'hollowG', when: () => side() !== 'veyra',
  list: [['cultist', TH.x - 7, TH.z - 4, 1, 2], ['cultist', TH.x + 8, TH.z + 5, 1, 2], ['cultist', TH.x - 3, TH.z + 9, 1, 2], ['zealot', TH.x + 13, TH.z + 1, 1, 2], ['zealot', TH.x - 10, TH.z - 10, 1, 2], ['zealot', TH.x + 2, TH.z - 12, 1, 2]] });
addGroup({ id: 'hollowAlert', tag: 'hollowA', when: () => SF().hcRunner === 'escaped' && side() !== 'veyra' && !isDone(H),
  list: [['zealot', TH.x + 16, TH.z + 3, 2, 3], ['cultist', TH.x + 4, TH.z + 4, 1, 2], ['thrall', TH.x - 12, TH.z + 6, 1, 2]] });
// sentries look less hard at someone carrying the paymaster's token, and harder once he has warned them
const defCache = {};
function guardDef(type, mode) {
  const k = type + mode;
  return defCache[k] || (defCache[k] = { ...ENEMIES[type], aggro: ENEMIES[type].aggro * (mode === 'token' ? 0.55 : mode === 'alert' ? 1.25 : 1) });
}
function tickHollow() {
  const mode = SF().hcRunner === 'caught' && inv('hollowKey') ? 'token' : SF().hcRunner === 'escaped' ? 'alert' : '';
  for (const e of G.enemies) {
    if (e.dead || (e.tag !== 'hollowG' && e.tag !== 'hollowA')) continue;
    if (mode && e.def.aggro !== guardDef(e.type, mode).aggro) e.def = guardDef(e.type, mode);
    if (e.state === 'chase' && at(H, 7) && !SF().hcSeen && playerNear(TH.x, TH.z, 60)) { SF().hcSeen = true; notify('You have been seen. So much for doing this quietly.', 'warn'); }
  }
}
clue({ id: 'hcReliquary', x: TH.x, z: TH.z + 1.9, range: 3.2, label: 'Open the reliquary', title: 'The reliquary', quest: H, stages: [7, 7],
  text: 'Not gold. Finger-bones, dozens of them, each tied with a tag: a name, and a village. Ashvale. Brindleford. Greywatch. Some of the tags are new. Behind you a woman says, quite calmly: "They are owed, every one of them. Turn around."',
  then: () => { if (!SF().hcSeen) { SF().hcGhost = true; notify('No one saw you come. (Bonus)', 'gold'); addXP(150); addItem('elixirMight'); } } });

const VEYRA_SPOT = { x: TH.x + 2.8, z: TH.z + 3.4 };
addStoryNPC({ id: 'veyra', name: 'Veyra', look: LOOKS.veyra,
  at: () => {
    const s = stageOf(H);
    if (s === 8) return SF().hcVeyraFight || killed('veyra') ? null : VEYRA_SPOT;
    if (side() !== 'veyra') return null;
    if (s === 9 || s === 10) return VEYRA_SPOT;
    if (s >= 11 && s <= 13) return CROWN_ALLY;
    return { x: PLACE.chapel.x + 1.5, z: PLACE.chapel.z + 2 };      // afterwards she mends the chapel
  },
  talk: (n, h) => veyraTalk(n, h) });

function veyraAttack() {
  SF().hcVeyraFight = true; sync();
  const e = spawnEnemy('veyraE', VEYRA_SPOT.x, VEYRA_SPOT.z, { temp: true, tag: 'veyraFight', state: 'chase' });
  burst(V1.copy(e.pos).setY(e.pos.y + 1), 0xb060ff, 30, 5, 0.8, 0.16, -2); sfx.frost();
  notify('Veyra: "Then Osric has one more death to answer for."', 'warn');
  return null;
}
function veyraTalk(n, h) {
  const s = stageOf(H), opts = [], back = { label: 'Back', fn: () => h.dialogue(n) };
  let text = '...';
  if (s === 8) {
    text = `${SF().hcSeen ? 'You make a great deal of noise.' : 'I did not hear you come. No one has managed that before.'}${SF().hcRunner === 'caught' ? ' And you carry Dunstan\'s token, so Dunstan is dead. He was only a clerk.' : ''} I am Veyra. I wrote the letter you have been carrying about. Before you do what Osric sent you to do, answer me one thing: has he told you what the Ward eats?`;
    opts.push({ label: 'Say it.', fn: () => say(n, 'The dead. Every draugr in Hollowmere, every wight in the fen: the Ward wakes them and burns them a little each night, like tallow. That is what Saint Edda built, and that is why your dead do not rest. And each time it is renewed it wants one living. Ask him whose.',
      [{ label: 'And the king?', fn: () => say(n, 'Aldric is my grandfather\'s grandfather, six times over. He is not a devil. He is an old man who was afraid to die, and has been kept afraid for six hundred years. I do not want him freed. I want the door opened so that someone can kill him, properly, once. Morvath wanted the crown. I want it over.',
        [{ label: 'Then we open the door, and I kill him.', fn: () => {
            SF().hcSide = 'veyra'; awardArmor('paleShroud'); grantBoon('paleShroud'); advance(H, 9);
            return say(n, 'Then wear this; my people will know you by it, and stand aside. I need the tongue of Edda\'s bell, three relics off the barrow dead, and three mire-caps. Old Hilde can cook them. She will know the recipe and hate that she knows it. Then meet me at the Crownstones.', [bye('I will see it done.')]);
          } },
         { label: 'A locked door is still a door. I stand with Osric.', fn: () => {
            SF().hcSide = 'osric'; advance(H, 9);
            for (const e of G.enemies) if (!e.dead && (e.tag === 'hollowG' || e.tag === 'hollowA')) e.state = 'chase';
            return say(n, 'Then he will die on that stone, and the dead will go on burning, and in forty years some other fool will stand where you are standing. I shall be at the Crownstones too. One of us will stop the other.', [{ label: '(She is gone between one breath and the next.)', fn: () => null }]);
          } },
         { label: 'I have heard enough. (Attack her)', fn: veyraAttack }])
      }]) });
    opts.push({ label: 'I did not come to talk. (Attack her)', fn: veyraAttack });
    return say(n, text, opts);
  }
  if (s === 9) text = 'The tongue of Edda\'s bell, three barrow relics, three mire-caps. Then Hilde. I will wait; I am good at it.';
  else if (s === 10) text = 'You have it all. Hilde, then. Do not tell her my name; she knew my mother.';
  else if (s === 11) {
    text = 'Pour it into the crack and stand well back. He will come up angry and half blind. I will hold the ring shut so that nothing else comes up with him; the rest is yours. Are you ready?';
    opts.push({ label: 'Begin.', fn: () => { take('unbinding'); startFight(); return null; } });
  } else if (s === 12) {
    text = 'He went down again before you could finish it. The door is still open. Again?';
    opts.push({ label: 'Begin again.', fn: () => { startFight(); return null; } });
  } else if (s === 13) {
    text = 'It is done. Six hundred years, and it is done. ...The crown. Break it on the capstone. Or do not: I think it is only a crown now. I would not wear it. But I am not you.';
    opts.push({ label: 'Break it on the capstone. (Destroy the crown)', fn: () => crownChoice(n, 'destroyed') });
    opts.push({ label: 'I am keeping it.', fn: () => crownChoice(n, 'kept') });
  } else text = SF().hcCrown === 'kept' ? 'I am mending the roof. Someone ought to. ...You are still carrying it. I can hear it from here.' : 'I am mending the roof. Someone ought to. The bees have come back, did you see? Nobody told them it was safe. They simply knew.';
  opts.push(talkAWhile(n, h));
  opts.push(bye());
  return say(n, text, opts);
}

// ================================================================ the King Under the Root (stage 12)
const PAD = 1e7;
const B = { e: null, shield: false, used: 0, saved: 0, shieldT: 0, slamT: 0, lanceT: 0, aidT: 0, auraT: 0, p3: false, marks: [], queue: [] };
function resetFight() { B.e = null; B.shield = false; B.used = 0; B.p3 = false; B.marks.length = 0; B.queue.length = 0; LIVE.king = null; }
function startFight() {
  if (B.e && !B.e.dead && G.enemies.includes(B.e)) return;
  resetFight(); removeTagged('hkAdd'); removeTagged('hkVeyra');
  const c = PLACE.crown;
  const e = spawnEnemy('hollowKing', c.x, c.z + 4.5, { state: 'chase', temp: true, tag: 'hk', hpMul: side() === 'veyra' ? 1.2 : 1 });
  B.e = e; LIVE.king = e; B.slamT = 7; B.lanceT = 4; B.aidT = 16;
  for (let i = 0; i < 4; i++) burst(V1.set(c.x, ground(c.x, c.z) + 1 + i * 0.6, c.z), 0xb060ff, 30, 7, 1.2, 0.2, -1);
  flash(V1.set(c.x, ground(c.x, c.z) + 3, c.z), 0xb060ff, 14, 0.9); sfx.roar();
  banner('The King Under the Root', side() === 'veyra' ? 'The door is open. End him.' : 'He has come up to stop the binding');
  if (at(H, 11)) advance(H, 12);
  G.target = e; G.targetT = 8;
}
function mark(x, z, r, t, dmg, kind, color, delay = 0) {
  if (delay > 0) { B.queue.push({ x, z, r, t, dmg, kind, color, delay }); return; }
  ring(V1.set(x, ground(x, z), z), color, r, t);
  B.marks.push({ x, z, r, t, dmg, kind });
}
function raiseShield(e) {
  B.shield = true; B.used++; B.saved = e.hp; e.hp += PAD; B.shieldT = 0;
  const c = PLACE.crown, list = B.used === 1 ? ['thrall', 'thrall', 'thrall'] : side() === 'veyra' ? ['thrall', 'thrall', 'wight', 'wight'] : ['thrall', 'thrall', 'wight'];
  list.forEach((type, i) => {
    const a = i / list.length * 6.28 + B.used, m = spawnEnemy(type, c.x + Math.cos(a) * 11, c.z + Math.sin(a) * 11, { temp: true, tag: 'hkAdd', state: 'chase' });
    burst(V1.copy(m.pos).setY(m.pos.y + 0.5), 0xb060ff, 22, 5, 0.9, 0.16, -2);
  });
  ring(e.pos, 0xc070ff, 5, 0.8); sfx.frost();
  banner('The King Wards Himself', 'Cut down his thralls, or Shout the ward apart');
}
function dropShield(e, why) {
  B.shield = false; e.hp = Math.min(B.saved, e.hp); if (e.hp > B.saved - 1) e.hp = B.saved;
  e.stunT = Math.max(e.stunT, 2.2); floatText(e, 'Ward broken', 'stagger');
  burst(V1.copy(e.pos).setY(e.pos.y + 2), 0xe0c0ff, 40, 8, 0.9, 0.18, 2); sfx.parry();
  notify(why, 'gold');
}
on('shout', () => {
  const e = B.e; if (!e || e.dead || !B.shield) return;
  if (e.pos.distanceTo(G.player.pos) < 24) dropShield(e, 'Your Voice tears the ward open!');
});
function kingDown() {
  const e = B.e; resetFight();
  removeTagged('hkAdd');
  if (G.enemies.some(o => o.tag === 'hkVeyra' && !o.dead)) { removeTagged('hkVeyra'); notify('When the dust settles, Veyra is gone.', 'quest'); }
  if (!inv('hollowCrown')) addItem('hollowCrown');
  banner('The King Is Down', side() === 'veyra' ? 'Six hundred years, ended' : 'Now the binding can be spoken');
  if (at(H, 12)) advance(H, 13);
}
on('kill', (e) => { if (e.type === 'hollowKing') kingDown(); if (e.type === 'veyraE') veyraKilled(e); });
function veyraKilled(e) {
  SF().hcVeyraDead = true;
  if (at(H, 8)) { SF().hcVeyraFight = false; SF().hcSide = 'osric'; notify('Veyra is dead. Whatever she meant to tell you went with her.', 'quest'); advance(H, 9); }
}
function tickFight(dt) {
  const e = B.e, P = G.player;
  if (!e) { if (killed('hollowKing')) kingDown(); return; }
  if (e.dead) return;
  if (!G.enemies.includes(e)) { resetFight(); return; }                 // he was lost (the player went very far away): the rite must be begun again
  const c = PLACE.crown;
  if (!playerNear(c.x, c.z, 110) && !P.dead) { G.scene.remove(e.mesh); G.enemies.splice(G.enemies.indexOf(e), 1); removeTagged('hkAdd'); removeTagged('hkVeyra'); resetFight(); notify('You have left the Crownstones. The king sinks back under the mound.', 'warn'); return; }
  e.state = 'chase'; e.home.x = c.x; e.home.z = c.z;
  const hp = B.shield ? B.saved : e.hp, frac = hp / e.maxHp;
  // pending strikes
  for (let i = B.queue.length - 1; i >= 0; i--) { const q = B.queue[i]; q.delay -= dt; if (q.delay <= 0) { B.queue.splice(i, 1); mark(q.x, q.z, q.r, q.t, q.dmg, q.kind, q.color); } }
  for (let i = B.marks.length - 1; i >= 0; i--) {
    const m = B.marks[i]; m.t -= dt;
    if (m.t > 0) continue;
    B.marks.splice(i, 1);
    burst(V1.set(m.x, ground(m.x, m.z) + 0.4, m.z), m.kind === 'heavy' ? 0xc8b8a0 : 0x9a6ad8, 26, 7, 0.6, 0.16, 5);
    if (m.kind === 'heavy') sfx.boom();
    if (!P.dead && Math.hypot(P.pos.x - m.x, P.pos.z - m.z) < m.r && Math.abs(P.pos.y - ground(m.x, m.z)) < 3) damagePlayer(m.dmg * e.dmgMul, e, m.kind);
  }
  if (P.dead) return;
  // the ward: twice in the fight he cannot be hurt until his thralls are down or the Voice breaks it
  if (!B.shield && ((B.used === 0 && frac < 0.66) || (B.used === 1 && frac < 0.33))) raiseShield(e);
  if (B.shield) {
    B.shieldT += dt; B.auraT -= dt;
    if (e.hp < B.saved + PAD * 0.5) e.hp = B.saved + PAD;
    if (B.auraT <= 0) { B.auraT = 0.35; burst(V1.copy(e.pos).setY(e.pos.y + 1.6), 0xc070ff, 5, 2.5, 0.6, 0.14, -1); }
    if (!G.enemies.some(o => o.tag === 'hkAdd' && !o.dead)) dropShield(e, 'The last thrall falls and the ward gutters out.');
    else if (B.shieldT > 45) dropShield(e, 'The ward burns itself out.');
  }
  if (!B.p3 && B.used >= 2 && !B.shield) {
    B.p3 = true; sfx.roar(); notify('The king tears at the standing stones. The whole ring is shaking.', 'warn');
    if (side() !== 'veyra' && !SF().hcVeyraDead && !killed('veyra')) {
      const v = spawnEnemy('veyraE', c.x - 13, c.z - 9, { temp: true, tag: 'hkVeyra', state: 'chase' });
      burst(V1.copy(v.pos).setY(v.pos.y + 1), 0xb060ff, 30, 5, 0.8, 0.16, -2);
      notify('Veyra steps out from between the stones: "I told you one of us would stop the other."', 'warn');
    }
  }
  const d = e.pos.distanceTo(P.pos), fast = B.p3 ? 0.62 : 1;
  // Grave Slam: he plants his feet; the ring closes on him and everything inside it is struck
  B.slamT -= dt;
  if (B.slamT <= 0 && d < 15 && e.stunT <= 0) {
    B.slamT = 11 * fast; e.stunT = 1.45; e.atk = 0; e.heavy = false; sfx.heavy();
    mark(e.pos.x, e.pos.z, 7.5, 1.4, 40, 'heavy', 0xff4a8a);
  }
  // Root Lances: cold roots spear up where you stand, one after another
  B.lanceT -= dt;
  if (B.lanceT <= 0 && d < 40) {
    B.lanceT = 8 * fast;
    const n = B.p3 ? 5 : 3;
    for (let i = 0; i < n; i++) mark(P.pos.x + (i ? (Math.random() - 0.5) * (B.p3 ? 9 : 3) : 0), P.pos.z + (i ? (Math.random() - 0.5) * (B.p3 ? 9 : 3) : 0), 3, 1.1, 24, 'frost', 0x9a6ad8, i * 0.45);
  }
  // your ally is not idle
  B.aidT -= dt;
  if (B.aidT <= 0 && !B.shield) {
    B.aidT = 24; e.stunT = Math.max(e.stunT, 2.6); e.atk = 0; e.heavy = false;
    ring(e.pos, 0xffe08a, 4, 0.7); floatText(e, 'Bound', 'stagger');
    notify(side() === 'veyra' ? 'Veyra pulls the ring tight. The king staggers!' : 'Osric speaks a Word of binding. The king staggers!', 'gold');
  }
}

// ================================================================ the crown, and the ending
function crownChoice(n, what) {
  const veyra = side() === 'veyra';
  SF().hcCrown = what;
  awardWeapon(veyra ? 'rootcleaver' : 'eddasMercy');
  if (what === 'destroyed') { take('hollowCrown'); grantBoon('valeBlessing'); } else grantBoon('hollowCrown');
  advance(H, 14);
  const c = PLACE.crown; burst(V1.set(c.x, ground(c.x, c.z) + 1.5, c.z), what === 'destroyed' ? 0xffe08a : 0xb060ff, 50, 8, 1.4, 0.2, -1); sfx.heal();
  let text;
  if (!veyra) text = what === 'destroyed'
    ? 'Good. Then take this in trade: Edda\'s own blade, which I have had no right to since I stopped believing in her. Stand off the capstone. ...Tell Hilde the bees will come back. And tell Maren it held.'
    : 'Then I have bound one king tonight and crowned another. Keep it out of water, and away from children. Take Edda\'s blade as well; you may need something clean to hold. Stand off the capstone. ...Tell Maren it held.';
  else text = what === 'destroyed'
    ? 'There. Root and all. ...This was his, before the bargain: it cut him out of the ground tonight, in your hand. Keep it. I am going to see whether anyone still rings the bell at Saint Edda\'s.'
    : 'As you like. It will whisper; they always do. Take his sword too, then, and have the set. ...I am going to see whether anyone still rings the bell at Saint Edda\'s. Come and tell me if it starts to talk.';
  return say(n, text, [{ label: veyra ? 'Go well, Veyra.' : '(Osric steps onto the capstone, and is not there.)', fn: () => { sync(); return null; } }]);
}
function marenEnding(n) {
  const veyra = side() === 'veyra', kept = SF().hcCrown === 'kept';
  const text = (veyra ? 'A king. Under our feet, all this time, and the dead burning to keep him there... and you opened the door and killed him. I do not know whether to bless you or lock my own. The barrow has been quiet for three nights. Three. I counted.'
    : 'Osric. That stubborn, lonely old man. So the Ward holds, and the dead will go on walking at dusk as they always have, and nobody in Ashvale will ever know what it cost. I will know. I will light a candle at the well.')
    + (kept ? ' ...What is that you are carrying? No. Do not show me. Keep it wrapped.' : '');
  return say(n, text, [{ label: 'It is done.', fn: () => {
    const id = `${veyra ? 'veyra' : 'osric'}_${kept ? 'kept' : 'destroyed'}`;
    addGold(reward(1500)); SF().ending = id; finish(H, id);
    const summary = { id, side: veyra ? 'veyra' : 'osric', crown: kept ? 'kept' : 'destroyed', stonesHeld: !!SF().hcStonesBonus, paymaster: SF().hcRunner || 'escaped', unseen: !!SF().hcGhost, veyraDead: !!SF().hcVeyraDead || killed('veyra'), dragonDead: dragonDead() };
    emit('ending', summary);
    setTimeout(showEpilogue, 1500);
    return null;
  } }]);
}
const TITLES = { osric_destroyed: 'The Ward Renewed', osric_kept: 'The Warden\'s Crown', veyra_destroyed: 'The Unburied, Buried', veyra_kept: 'The Hollow Heir' };
export function epilogueHTML() {
  const f = SF(), id = f.ending || 'osric_destroyed', veyra = id.startsWith('veyra'), kept = id.endsWith('kept'), o = f.out, p = [];
  p.push(veyra
    ? '<b>The King.</b> Aldric, who bargained not to die, died at the Crownstones with your blade in him. Nothing holds the valley shut now, and nothing needs to. In Hollowmere the draugr lay down where they stood. The fen lights went out one by one.'
    : '<b>The King.</b> Aldric is under the capstone again, and will be for an age. The Ward is whole. It is fed the way it was always fed: at dusk the barrow dead still rise and burn a little, and the valley sleeps safe on top of them.');
  p.push(veyra
    ? `<b>Osric and Veyra.</b> Osric sits on at his camp on the moor, a Warden with nothing to ward. ${f.hcVeyraDead ? '' : 'Veyra has the chapel roof half mended. The bees came back before she was done. Some of the Hollow went home; the rest she sent.'}`
    : `<b>Osric and Veyra.</b> Osric stepped onto the stone and was the price of it. There is a cairn at his camp; someone leaves honey there. ${f.hcVeyraDead || G.flags.killed.veyra ? 'Veyra died believing she could have ended it for good. Perhaps she could.' : 'Veyra walked out of the valley by the north road. In forty years the Ward will want renewing, and she is patient.'}`);
  p.push(kept
    ? '<b>The Crown.</b> You kept it. It is warm in the pack, and on some nights it is heavier than on others. Strength comes easily to you now. So do enemies.'
    : '<b>The Crown.</b> It burned like any dry root. The valley does not know what it was spared, but it is kinder to you than it was, in small ways: a wound that closes clean, a door left on the latch.');
  p.push(`<b>The Stones.</b> ${f.hcStonesBonus ? 'The Guardian Stones never dimmed while you stood among them. Travellers say the three lights can be seen from Brindleford now.' : 'The Guardian Stones held, though the third burns lower than its sisters. It will mend, given years.'} ${dragonDead() ? 'No dragon watches from Frostspire. That was your doing too, and the valley has decided to call it a kindness.' : 'On Frostspire the dragon still circles. It has gone back to its post, and has not been told the watch is over.'}`);
  p.push(`<b>Thornwick Hollow.</b> ${f.hcRunner === 'caught' ? 'The paymaster never arrived; Greywatch\'s swords went unpaid and drifted off.' : 'The paymaster got through, and the Hollow was waiting for you.'} ${f.hcGhost ? 'Nobody there ever saw who opened the reliquary.' : 'They remember your face at the Hollow.'} The finger-bones were carried home, village by village.`);
  const sideLines = SIDE_QUESTS.filter(q => isDone(q) && QUESTS[q].outcome && QUESTS[q].outcome()).map(q => `<b>${esc(QUESTS[q].title)}.</b> ${esc(QUESTS[q].outcome())}`);
  if (sideLines.length) p.push('<i>And in the valley:</i>'); for (const s of sideLines) p.push(s);
  return `<div class="epilogue"><h2>${TITLES[id]}</h2><div class="sub">${veyra ? 'You opened the door.' : 'You kept the door shut.'} ${kept ? 'You kept the crown.' : 'You destroyed the crown.'}</div>${p.map(x => `<p>${x}</p>`).join('')}
    <div class="menu"><button data-act="victoryok">Walk on</button></div></div>`;
}
export function showEpilogue() { if (G.player.dead) return; openUI('victory'); showPanel(epilogueHTML(), 'full dim'); }

// ================================================================ ticking
function resetLive() { D.on = false; D.cool = 0; LIVE.wave = 0; LIVE.stones = 100; C.e = null; LIVE.runner = null; LIVE.chase = 0; resetFight(); }
on('newGame', resetLive); on('load', resetLive);
let slow = 0;
on('tick', (dt) => {
  const s = stageOf(H);
  if (s === 3) tickDefend(dt);
  else if (s === 6) tickChase(dt);
  else if (s === 12) tickFight(dt);
  slow -= dt;
  if (slow <= 0) {
    slow = 0.4;
    if (s >= 7 || SF().hcRunner) tickHollow();
    // if she was attacked and then lost (the player fled, or reloaded), she is willing to talk again
    if (s === 8 && SF().hcVeyraFight && !G.enemies.some(e => e.type === 'veyraE' && !e.dead)) { SF().hcVeyraFight = false; sync(); }
  }
});
window.__story.main = { D, C, B, startFight, epilogueHTML, showEpilogue, WAVES };
window.__story.live = LIVE;
