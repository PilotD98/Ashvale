// The side quests and the people who come with them: Leif and Bera in Ashvale, Ingrid in Brindleford,
// Dagny in her hollow north of Greywatch, Tove at the fen's edge, and a grey woman in Silverpine Lake.
// Quest tables are in story-data.js; this file is the talking, the clues and the choices.
import * as THREE from 'three';
import { G } from './state.js';
import { on, registerSideWork } from './ext.js';
import { spawnEnemy } from './entities.js';
import { skill } from './player.js';
import { burst } from './fx.js';
import { sfx } from './audio.js';
import { notify, banner } from './ui.js';
import { addItem, addGold, reward, node, bye } from './logic.js';
import { SF, PLACE, LOOKS, stageOf, isDone } from './story-data.js';
import { at, active, advance, finish, begin, clue, addIt, addStoryNPC, addGroup, grantBoon, awardWeapon, awardArmor, take, sync, read, propWhen, isNight } from './story-core.js';
import { talkAWhile } from './story-lore.js';

const killed = (u) => !!G.flags.killed[u];
const inv = (id) => G.inv[id] || 0;
const say = (n, text, options) => node(n.name, text, options);
const backTo = (n, h) => ({ label: 'Back', fn: () => h.dialogue(n) });
const pay = (n) => { addGold(-n, true); notify(`- ${n} gold`, 'gold'); sfx.gold(); };
const renown = (n = 1) => { G.flags.renown = (G.flags.renown || 0) + n; };
const V1 = new THREE.Vector3();
const anyOldQuest = () => ['wolves', 'heirloom', 'herbs', 'tower'].some(isDone);

// ================================================================ 1. A Death at the Well
const MD_CLUES = ['mdBody', 'mdBedroll', 'mdPalisade', 'mdGrass'];
const mdSeen = () => MD_CLUES.filter(c => SF().seen[c]).length;
const mdStage = [0, 1];
clue({ id: 'mdBody', x: 3.2, z: 3.8, quest: 'murder', stages: mdStage, label: 'Look under the blanket', title: 'Bjarni the carter', visible: () => at('murder', 0, 1),
  text: 'One wound, under the ribs on the left, driven upward. No cuts on his hands: he did not see it coming, or he knew the hand. His purse is still on his belt with eleven gold in it. Whoever did this did not want his money.' });
clue({ id: 'mdBedroll', x: -24, z: -14.2, quest: 'murder', stages: mdStage, label: 'Search Bjarni\'s bedroll', title: 'A carter\'s pack',
  text: 'Under the spare shirt, a letter begun and never sent. "Varg. I gave you the day and the road and you gave me twenty. The wagon was worth four hundred. I want my share, or the Captain hears who..." The page ends there.' });
clue({ id: 'mdPalisade', x: 41, z: 18, quest: 'murder', stages: mdStage, label: 'Examine the palisade', title: 'The east palisade',
  text: 'Fresh scuffs on the inside of two posts, and mud on the points above. Someone went over the wall here from the inside, in a hurry, in soft boots. The gate was shut all night. It did not need to be open.' });
clue({ id: 'mdGrass', x: 22, z: 10, quest: 'murder', stages: mdStage, label: 'Search the trampled grass', title: 'Trampled grass',
  text: 'Trodden flat, and something trodden into it: a strip of red-dyed leather knotted round a wolf\'s fang. Redfang men wear them at the wrist. It is not a thing anyone in Ashvale would own. Or admit to.' });
on('tick', () => { if (at('murder', 0) && mdSeen() === 4) advance('murder', 1); });
addGroup({ id: 'skarn', tag: 'skarnCamp', when: () => at('murder', 2) && !killed('skarn'),
  list: [['skarn', PLACE.skarn.x, PLACE.skarn.z, 1, 0], ['bandit', PLACE.skarn.x + 3, PLACE.skarn.z + 2, 2, 3]] });

function accuse(n, h) {
  const canName = SF().seen.mdBedroll && SF().seen.mdPalisade && SF().seen.mdGrass;
  const wrong = (who, line) => ({ label: line, fn: () => say(n, `${who === 'bera' ? 'Bera. It fits well enough: the debt, the quarrel at dusk.' : 'Leif. He found the body, and he was out when he should not have been.'} I will put ${who === 'bera' ? 'her' : 'him'} in the lock-up and see what a night does. ...If you are wrong, neither of us will know it until it is too late.`,
    [{ label: 'That is my answer.', fn: () => { addGold(reward(80)); finish('murder', who); return null; } }, { label: 'Wait. Let me look again.', fn: () => h.dialogue(n) }]) });
  const opts = [wrong('bera', 'Bera. He owed her, and could not pay.'), wrong('leif', 'Leif. He found the body and he is hiding something.')];
  if (canName) opts.push({ label: 'Neither. A Redfang knife came over your wall.', fn: () => {
    advance('murder', 2);
    return say(n, 'Over the wall. ...The scuffs on the east palisade; I took them for children. And a Redfang token. Then it is Skarn: Varg\'s knife-man, the one who does the quiet work. If Bjarni sold the wagon road and then asked for more, Skarn is who they would send. He will not have gone far. He will want to see whether we hang one of our own for it. Try the scrub south-east of the wall, off the Redfang road. I cannot leave the gate. Go.', [bye('He will not see morning.')]);
  } });
  opts.push({ label: 'I am not sure yet.', fn: () => h.dialogue(n) });
  return say(n, canName ? 'You have the look of someone with an answer. Who?' : 'You have looked at some of it. If you must name someone now, name them. But I would rather you were sure.', opts);
}
registerSideWork('rolf', (n, h) => {
  const out = [], s = stageOf('murder');
  if (s === -1 && (G.player.level >= 2 || anyOldQuest())) out.push({ label: 'You look grim, Captain.', fn: () => say(n, 'Bjarni, Ysolde\'s carter. Found at first light by the well with a knife wound under the ribs. One thrust, upward: somebody who had done it before. The gate was shut all night, so I am looking at my own village, and I do not like it. I am a soldier, not a reeve. Ask about. Look where I have not thought to.',
    [{ label: 'I will find who did it.', fn: () => { begin('murder'); return say(n, 'He lies by the well under a blanket. He slept under the north eave of the inn. Leif, the hunter\'s boy, found him. And the debt-woman Bera was heard arguing with him at dusk. Start there, and look at the ground between the well and the east wall while you are about it.', [bye()]); } }, bye('Not now.')]) });
  if (s === 0 || s === 1) out.push({ label: mdSeen() >= 2 ? 'About Bjarni. I may know who did it.' : 'About Bjarni...', fn: () => (mdSeen() >= 2 ? accuse(n, h) : say(n, `You have found ${mdSeen()} thing${mdSeen() === 1 ? '' : 's'} worth the name. The body, his bedroll at the inn, the ground toward the east wall, the wall itself. And talk to Leif, Bera, Gunnar and Ysolde.`, [backTo(n, h), bye()])) });
  if (s === 2) out.push({ label: 'About Skarn...', fn: () => say(n, 'South-east of the wall, in the scrub off the Redfang road. He will have a cold camp and a couple of friends.', [backTo(n, h), bye()]) });
  if (s === 3) out.push({ label: 'Skarn the Knife is dead.', fn: () => say(n, 'Then Bjarni can be buried, and Ysolde can be told what he was. I will leave out the worst of it; the man is dead. This was my sergeant\'s, at Greywatch, before any of us had heard of Hakon. It should be worn by someone who looks twice.',
    [{ label: 'I will wear it.', fn: () => { awardArmor('watchman'); addGold(reward(200)); renown(); finish('murder', 'solved'); return null; } }]) });
  // The Sworn Mark: Dagny's fate is settled here
  if (at('deserter', 2)) {
    if (SF().dagnyPlan === 'vouch') out.push({ label: 'A Greywatch sergeant wants to come in. I will speak for her.', fn: () => say(n, 'Dagny. I know that name: it is on my wall, under "granary". You have Hakon\'s roll? ...It is all here. She does not spare herself, I will say that for her. Very well. She comes in unarmed. She mends what she burned with her own hands. She stands the night watch until I say otherwise. And if so much as a spoon goes missing, I hold you to account.',
      [{ label: 'Agreed.', fn: () => { take('oathRoll'); grantBoon('drill'); addGold(reward(150)); renown(); finish('deserter', 'vouched'); return null; } }]) });
    else out.push({ label: 'Hakon\'s line-sergeant is hiding north of Greywatch. Here is the oath-roll.', fn: () => say(n, 'The granary. Three families went hungry that winter. ...I will send four men tonight. You have done the valley a service. It will not feel like one.',
      [{ label: 'No. It does not.', fn: () => { take('oathRoll'); addGold(reward(300)); renown(); finish('deserter', 'turnedIn'); return null; } }]) });
  }
  return out;
});
// what the others saw
const mdAsk = (id, label, text) => registerSideWork(id, (n, h) => (at('murder', 0, 1) ? [{ label, fn: () => say(n, text, [backTo(n, h), bye()]) }] : []));
mdAsk('gunnar', 'Did you see Bjarni the night he died?', 'He drank alone and paid in new coin, which was not like him. The debt-woman came in and they had words: she wanted eighty, and he laughed and said he would have ten times that by the week\'s end. He left by the back at moonrise. I heard nothing after. I sleep like the dead. ...Poor choice of words.');
mdAsk('ysolde', 'Tell me about Bjarni.', 'Six years my carter. Lately he asked things a carter has no need to know: which day, which road, how many guards. I thought he meant to set up on his own. ...You do not think he... No. Look at his things before you say it to me.');

// ================================================================ 2. Two Roofs
const CABIN_L = { x: 198, z: 40.5 }, CABIN_I = { x: 201.6, z: 41.6 };
addStoryNPC({ id: 'leif', name: 'Leif', look: LOOKS.leif, at: () => (SF().out.feud === 'eloped' ? CABIN_L : { x: 17, z: 31 }), talk: (n, h) => leifTalk(n, h) });
addStoryNPC({ id: 'ingrid', name: 'Ingrid', look: LOOKS.ingrid, at: () => (SF().out.feud === 'eloped' ? CABIN_I : { x: 309, z: 58 }), talk: (n, h) => ingridTalk(n, h) });
function leifTalk(n, h) {
  const s = stageOf('feud'), o = SF().out.feud, opts = [], back = backTo(n, h);
  let text = 'You are the one everyone is talking about. ...Could I ask you something? It is not about wolves.';
  if (o === 'betrayed') text = 'I have nothing to say to you.';
  else if (o === 'eloped') text = 'Mind the step, it is rotten. Everything here is rotten. It is the best house I ever had.';
  else if (o === 'reconciled') text = 'Midsummer! You will come? You had better come. You are the reason there is anything to come to.';
  else if (s === -1) opts.push({ label: 'Ask.', fn: () => say(n, 'I have a letter for Ingrid, the foreman\'s daughter in Brindleford. I cannot take it. Eirik says he will set the pit dogs on me. He and Torvald have not spoken in two years except to shout: Torvald\'s trap lamed a pit pony, and Eirik\'s men felled the Kingswood stand where Torvald\'s father\'s ashes went. We had no part in either. Will you carry it?',
    [{ label: 'Give me the letter.', fn: () => { begin('feud'); addItem('leifLetter'); return say(n, 'She keeps the tally house, by the foreman\'s door. Red hair, ink on her hands. Do not give it to anyone else. Not anyone.', [bye()]); } }, bye('Not now.')]) });
  else if (s === 0) text = 'She keeps the tally house in Brindleford, by the foreman\'s door. Red hair. Give it to no one else.';
  else if (s === 1) {
    text = 'You are back! Did she... is there...';
    opts.push({ label: 'She sent an answer.', fn: () => { take('ingridReply'); advance('feud', 2); return say(n, '"Da will never agree and neither will your Torvald. So either they are made to, or we stop asking. Arne\'s widow gave me the key to the old cabin. Your move, hunter." ...She has the key to the cabin on the east road. We could simply go. Or... you have a way with people. Could you make them see sense? Both of them?', [bye('Let me think on it.')]); } });
  } else if (s === 2) {
    text = 'Well? Do we wait for two old men to grow up, or do we go?';
    if (SF().feudTorvald && SF().feudEirik) opts.push({ label: 'Both of them have come round. You have their blessing.', fn: () => { awardWeapon('seax'); grantBoon('bothHouses'); addGold(reward(200)); finish('feud', 'reconciled'); return say(n, 'Both? Torvald? You are not joking. ...I am going to be sick. No. I am going to be married. Take this: it was to be my wedding knife, and I would rather you had it than anyone.', [bye('Be happy, Leif.')]); } });
    else opts.push({ label: 'I am working on your fathers.', fn: () => say(n, `Torvald ${SF().feudTorvald ? 'has agreed, I can hardly believe it' : 'is at his hides, same as always'}. Eirik ${SF().feudEirik ? 'has agreed' : 'is in Brindleford by the well'}. If one gives way the other may follow, only so as not to be outdone.`, [back, bye()]) });
    opts.push({ label: 'Take her and go. Do not wait for anyone\'s blessing.', fn: () => { awardWeapon('seax'); grantBoon('pitLamp'); finish('feud', 'eloped'); return say(n, 'Tonight, then. Before I think. Here: my good knife, and Ingrid said if you told us to go I was to give you her pit-lamp charm for luck. She knew you would say it. She always knows.', [bye('Go.')]); } });
  }
  // The Ashtooth Wager can be taken up from either hunter
  if (o !== 'betrayed') opts.push(...wagerOpts(n, h, 'leif'));
  if (at('murder', 0, 1)) opts.push({ label: 'You found Bjarni\'s body.', fn: () => say(n, 'At first light. ...Earlier. I was coming back in; I was not meant to be out, and do not ask me where, I will not say. He was just lying there by the well. I turned him over. That is the blood on my sleeve. And I saw someone go over the east palisade, quick, like a cat. I thought I had dreamed it.', [back, bye()]) });
  opts.push(talkAWhile(n, h), bye());
  return say(n, text, opts);
}
function ingridTalk(n, h) {
  const s = stageOf('feud'), o = SF().out.feud, opts = [];
  let text = 'If you are here about a tally, it is right. If you are here about anything else, be quick: Da is watching.';
  if (o === 'betrayed') text = 'You carried my letter and then you carried tales. Da paid you, I hope. Go and spend it.';
  else if (o === 'eloped') text = 'Welcome to the grandest house on the east road. Mind the bear.';
  else if (o === 'reconciled') text = 'Midsummer. Da is already complaining about the cost of the ale, which is how I know he is pleased.';
  else if (s === 0 && inv('leifLetter')) opts.push({ label: 'I have a letter for you. From Leif.', fn: () => { take('leifLetter'); addItem('ingridReply'); advance('feud', 1); return say(n, '(She reads it twice. The second time she is trying not to smile.) He spells "beloved" with two Vs. Wait there. ...Here. It is on the back of yesterday\'s tally, so do not let Da see the figures either.', [bye('I will take it to him.')]); } });
  else if (s >= 1) text = 'He has my answer. The rest is up to him. And to you, it seems.';
  opts.push(talkAWhile(n, h), bye());
  return say(n, text, opts);
}
const speech = (min) => skill('speech') >= min;
registerSideWork('torvald', (n, h) => {
  const out = [], back = backTo(n, h);
  if (at('feud', 2) && !SF().feudTorvald) out.push({ label: 'About Leif and the foreman\'s daughter.', fn: () => {
    const win = (line) => { SF().feudTorvald = true; sync(); return say(n, line, [back, bye()]); };
    const opts = [];
    opts.push({ label: `Leif never felled a tree. Neither did she. ${speech(30) ? '(Persuade)' : '(Speech 30 needed)'}`, fn: () => (speech(30) ? win('...No. No, they did not. Hm. If the miner sends back the trap-jaws his lads took off my line, with a civil word, I will drink with him. Once.') : say(n, 'Fine words. I have heard finer from men selling lame horses.', [back, bye()])) });
    if (isDone('wolves')) opts.push({ label: 'You owe me for the wolves. I am collecting.', fn: () => win('...I do owe you. Damn you. One drink with the miner. If he is civil, two.') });
    if (SF().feudEirik) opts.push({ label: 'Eirik has agreed. He will replant the Kingswood stand.', fn: () => win('Replant it. Did he say that? ...Then he is a better man than I took him for, and I will not be the worse one. Tell the boy yes.') });
    opts.push(back);
    return say(n, 'So that is where he goes. A miner\'s girl. Her father\'s men felled the Kingswood, where my father\'s ashes are. And now the boy wants my blessing on it.', opts);
  } });
  out.push(...wagerOpts(n, h, 'torvald'));
  return out;
});
registerSideWork('eirik', (n, h) => {
  const out = [], back = backTo(n, h);
  if (at('feud', 2) && !SF().feudEirik) out.push({ label: 'About Ingrid and a hunter\'s lad.', fn: () => {
    const win = (line) => { SF().feudEirik = true; sync(); return say(n, line, [back, bye()]); };
    const opts = [];
    opts.push({ label: `The pony was two years ago. Your daughter is now. ${speech(30) ? '(Persuade)' : '(Speech 30 needed)'}`, fn: () => (speech(30) ? win('...Aye. She is. And she is her mother all over, which means she will do as she likes and I can either be at the wedding or hear about it. Tell the hunter I will replant his damned trees.') : say(n, 'You talk like a tallyman who cannot add.', [back, bye()])) });
    if (isDone('claim')) opts.push({ label: 'You owe me for the mine.', fn: () => win('That I do. And a foreman pays. Tell the hunter I will replant the stand, and he can keep his iron off my road.') });
    if (SF().feudTorvald) opts.push({ label: 'Torvald will shake on it if you will.', fn: () => win('Torvald said that? The one with the face like a dropped pie? ...Then I will not be outdone by a man in a fur hat. Aye.') });
    if (G.gold >= 100) opts.push({ label: 'Here is 100 gold for the pony, from Ashvale\'s side.', fn: () => { pay(100); return win('...For the pony. Hm. It is not the coin, you understand. It is that somebody finally said the word "pony". Aye. She can have her hunter.'); } });
    opts.push(back);
    return say(n, 'Leif. Torvald\'s boy. I know: a father always knows. I was waiting for her to tell me. That hunter\'s iron lamed my best pony and he never sent so much as a word.', opts);
  } });
  if (active('feud') && !SF().feudEirik) out.push({ label: 'Your daughter is writing to a hunter in Ashvale.', fn: () => say(n, 'Is she. ...Is she, now. And you have been carrying for them. Here. For your trouble, and for telling her father first.',
    [{ label: 'Take the gold. (Betray them)', fn: () => { take('leifLetter', 9); take('ingridReply', 9); addGold(reward(150)); finish('feud', 'betrayed'); return null; } }, { label: 'Forget I spoke.', fn: () => h.dialogue(n) }]) });
  if (stageOf('well') === -1) out.push({ label: 'What is this about the well?', fn: () => { begin('well'); return say(n, 'It cries. At night, low, like a child with its face in a blanket. My father dug that well and nobody ever fell in it that I heard of. Go and listen after dark, if you have the stomach.', [back, bye()]); } });
  return out;
});

// ================================================================ 3. The Split Map
clue({ id: 'mapTower', x: -38.2, z: 148.4, quest: 'splitMap', stages: [0, 0], item: 'mapPiece', label: 'Pull the loose stone by the tower door', title: 'Behind the stone',
  text: 'Wrapped in oilcloth: the second third of the map. And a line scratched in the mortar with a knife point: "H. has the rest of us for fools."' });
clue({ id: 'mapWreck', x: 250, z: 62.8, quest: 'splitMap', stages: [0, 0], item: 'mapPiece', label: 'Pry up the wagon\'s false floor', title: 'Under the wagon bed',
  text: 'Ysolde bought this wagon second-hand. Under a false board, older than her paint: the last third of the map. Whoever drove this thirty years ago never came back for it.' });
clue({ id: 'mapDig', x: PLACE.dig.x + 0.9, z: PLACE.dig.z + 0.9, quest: 'splitMap', stages: [1, 1], label: 'Dig under the cairn', title: 'The strongbox',
  text: 'Two feet down, a regimental pay chest, its lock forced long ago. Empty, but for a slip of oiled leather: a quartermaster\'s tally, the kind stamped on army crates. The mark is an H inside a shield. You have seen that mark over a door in Brindleford.' });
propWhen('digBox', () => !!SF().seen.mapDig);
registerSideWork('gunnar', (n, h) => {
  const out = [], back = backTo(n, h);
  if (stageOf('splitMap') === -1) out.push({ label: 'What is that scrap of hide over the bar?', fn: () => say(n, 'Won it at dice off a Redfang man who could not cover his bet. A third of a map: you can see where it was cut. He said the other two pieces went to the mates of the fellow who drew it. One died at the Old Watchtower; one was last seen driving a wagon east. Thirty years it has hung there. Take it. If you find a fortune, I want a new roof.',
    [{ label: 'I will find the rest.', fn: () => { begin('splitMap'); addItem('mapPiece'); return say(n, 'The watchtower is down the south road. The wagon, well. Ysolde bought an old one for the Brindleford run, and it is lying on its side on the east road as we speak.', [bye()]); } }, bye('Not now.')]) });
  if (at('splitMap', 0, 1)) out.push({ label: 'About the map...', fn: () => say(n, at('splitMap', 0) ? 'One piece at the Old Watchtower, one in the wagon on the east road. That is all the Redfang man knew.' : 'Three pieces! Where do they meet? ...The crown of the south hill, past Redfang. Take a spade.', [back, bye()]) });
  // A Debt of Salt
  if (stageOf('debt') === -1) out.push({ label: 'Who is the woman at your door?', fn: () => say(n, 'Bera Ironpurse. She collects for a lender on the south road. Sigrid borrowed three hundred for the roof, the year before the fever, and I paid it. I know I paid it. But the lender says not, and he has the note, and she has the cudgel. I have thirty gold in the world. Make it go away and the best room is yours for life.',
    [{ label: 'I will deal with it.', fn: () => { begin('debt'); return say(n, 'Sigrid kept every reckoning we ever had in the old herring barrels round the back. I have not had the heart to open them. If there is proof, it is in there.', [bye()]); } }, bye('Not now.')]) });
  if (at('debt', 0)) out.push({ label: 'About the debt...', fn: () => say(n, 'She is by the door. She is always by the door. The old reckonings are in the barrels behind the inn, if they are any use.', [back, bye()]) });
  if (at('debt', 1)) out.push({ label: 'Your debt is settled.', fn: () => {
    const how = SF().debtHow;
    const text = how === 'paid' ? 'You paid it? Three hundred, of your own? I cannot... Sigrid would know what to say. I only pour ale. The room at the top of the stairs is yours until the roof falls in.'
      : how === 'fought' ? 'I heard it from the cellar. I thought the wall had come down. And she tore the note up herself? Ha! The room at the top of the stairs is yours, and so is this: I had it put by for the lender.'
      : 'Paid? It says PAID? In his own cut? Thirty years, Sigrid, thirty years, and you had it in a herring barrel! ...Forgive me. The room at the top of the stairs is yours. And this. And anything on the top shelf.';
    return say(n, text, [{ label: 'Keep the fire lit, Gunnar.', fn: () => { grantBoon('stagRoom'); if (how === 'paid') { addItem('greaterHealth', 2); addGold(30); } else if (how === 'fought') addGold(reward(120)); else { addGold(reward(150)); addItem('elixirMight'); } finish('debt', how); return null; } }]);
  } });
  return out;
});
registerSideWork('halvard', (n, h) => {
  const out = [], back = backTo(n, h);
  if (at('splitMap', 2)) out.push({ label: 'I dug up a pay chest on the south hill. Your mark was in it.', fn: () => say(n, '...Shut the door. ...Thirty-one years. There were four of us: deserters, with a regimental pay chest. Three wanted to drink it. I wanted to stop being what I was. So I went back alone, and I took it, and I put every coin into steel, and that steel has kept this village alive for thirty years. I will not say it was mine to take. What do you want?',
    [{ label: 'Nothing. A man can pay a debt sideways.', fn: () => { awardWeapon('oathkeeper'); finish('splitMap', 'kept'); return say(n, 'Then take this. I carried it out of that regiment and have not drawn it since. It should belong to someone who keeps things.', [bye('It is safe with me.')]); } },
     { label: 'Four hundred gold, and I forget the cairn.', fn: () => { addGold(reward(400)); finish('splitMap', 'paid'); return say(n, 'A price. Good. I understand prices. Here. We need not speak of it again.', [bye()]); } },
     { label: 'Tell Sister Ylva. Give what is left to the chapel.', fn: () => { addItem('greaterHealth', 3); addItem('elixirStone', 2); addGold(reward(120)); renown(); finish('splitMap', 'mended'); return say(n, '...Aye. I have waited thirty years for someone to say it, so that I would not have to choose to. Take these from the stores. The roof first. Then whatever penance she can think of.', [bye()]); } }]) });
  // False Weights
  if (stageOf('ledger') === -1) out.push({ label: 'You think Ysolde sends short weight?', fn: () => say(n, 'I know it. Two seasons the Ashvale sacks have come in light and the tallies come in heavy. I cannot leave the armoury, and she would not show me her book if I did. You go everywhere. Get a look at her ledger and tell me what is in it.',
    [{ label: 'I will look.', fn: () => { begin('ledger'); return say(n, 'She keeps it under the counter of her stall. Do not let her catch you at it; she bites.', [bye()]); } }, bye('Not now.')]) });
  if (at('ledger', 0)) out.push({ label: 'About Ysolde\'s ledger...', fn: () => say(n, 'Under the counter of her stall in Ashvale. Look at the Brindleford consignments.', [back, bye()]) });
  if (at('ledger', 1) && inv('falseLedger')) out.push({ label: 'I have her ledger. There is a second book.', fn: () => {
    const opts = [];
    if (SF().ledgerProof) opts.push({ label: 'It is her dead carter\'s hand, not hers. Look at the fours.', fn: () => { take('falseLedger'); awardArmor('brigandine'); addGold(reward(150)); finish('ledger', 'truth'); return say(n, '...Open fours. So they are. Her carter was robbing us both, and I have called an honest woman a cheat for two seasons. Hm. I will send her a cask. And a quartermaster pays for good intelligence: this was a factor\'s coat, made for the regiment and never issued.', [bye()]); } });
    opts.push({ label: 'See for yourself. (Hand it over)', fn: () => { take('falseLedger'); addGold(reward(200)); finish('ledger', 'blamed'); return say(n, 'A tenth light on every load, and a column for the difference. I knew it. Brindleford buys no more from Ysolde. Your fee.', [bye()]); } });
    opts.push(back);
    return say(n, 'A second book. Show me.', opts);
  } });
  // The Well That Weeps
  if (at('well', 1)) out.push({ label: 'I found your bread thief. A Redfang boy, in the well.', fn: () => say(n, 'In the... Hm. How old? ...Twelve. I was told to hold horses at twelve. Still. Rules are what keep a village from becoming a camp. I will march him to the Greywatch road with a loaf and my boot, and he may count himself lucky.',
    [{ label: 'Do it.', fn: () => { addGold(reward(150)); finish('well', 'halvard'); return null; } }, { label: 'No. Leave him to me.', fn: () => h.dialogue(n) }]) });
  return out;
});

// ================================================================ 4. The Well That Weeps
const WELL = { x: 305, z: 71.9 };
addIt({ id: 'wellListen', x: WELL.x, z: WELL.z, range: 3, label: 'Listen at the well', show: () => stageOf('well') <= 0 && !SF().seen.wellListen,
  act: () => {
    if (!isNight()) return read('The well', 'By day it is only a well: a rope, a bucket, your own face a long way down. Whatever weeps here does it after dark.', [{ label: 'Wait here until nightfall.', fn: () => { G.time = 21; notify('You wait. The lamps are lit, and then put out.'); return null; } }, bye('Step back.')]);
    SF().seen.wellListen = true; begin('well'); sync();
    read('The well', 'You lean over the coping. Far down, where the old side-shaft opens above the water, someone is crying and trying hard to do it quietly. Then a boy\'s voice, hoarse: "Is someone there? I\'m not a ghost. Please don\'t tell the quartermaster."');
  } });
addIt({ id: 'wellBoy', x: WELL.x, z: WELL.z, range: 3, label: 'Speak to the boy in the well', show: () => at('well', 1),
  act: () => read('Joren', 'I ran from Redfang. Varg had me hold the horses when they hit the Ashvale wagon. I\'m twelve. I came down the rope to hide, and now I can\'t climb back: my arm\'s bad. The girl with the yellow hair brings me crusts. The quartermaster says he\'ll march Redfang folk to the Greywatch road. They\'d kill me there.',
    [...(G.gold >= 50 ? [{ label: 'Here is 50 gold. When I pull you up, take the north road and do not stop.', fn: () => { pay(50); addItem('gem'); finish('well', 'coin'); return node('Joren', '(It takes a long time to haul him up. He weighs nothing.) I won\'t stop. I swear. Here. It was on Varg\'s belt. I was going to buy my way home with it, only I haven\'t got one.', [bye('Go.')]); } }] : []),
     { label: 'Hold on. I will fetch someone.', fn: () => null }, bye('Stay quiet a while longer.')]) });
registerSideWork('ylva', (n, h) => {
  const out = [], back = backTo(n, h);
  if (stageOf('well') === -1) out.push({ label: 'You said the well weeps?', fn: () => { begin('well'); return say(n, 'After dark. I have blessed it twice, and it went on weeping, so either the saint is busy or it is not that kind of trouble. Go and listen for yourself.', [back, bye()]); } });
  if (at('well', 1)) out.push({ label: 'There is a boy in your well. A Redfang runaway.', fn: () => say(n, 'A child? In the well? And I have been blessing him like a damp patch. Halvard will want him marched off. Halvard is not the chapel. Fetch a rope. I will fetch a blanket.',
    [{ label: 'Haul him up.', fn: () => { addItem('greaterHealth', 2); addItem('magickaPotion', 2); addGold(reward(100)); finish('well', 'ylva'); return say(n, 'Twelve, and an arm set crooked by someone who did not care. I can break it again and set it straight. He will hate me for a month. Then he will sweep. Take these: you look as if you fall down wells yourself.', [bye()]); } }, back]) });
  // Little Lost Light
  if (stageOf('lostChild') === -1) out.push({ label: 'Who is Tove?', fn: () => say(n, 'The chapel\'s foundling. Seven years old, and afraid of nothing, which is the trouble. Two nights ago she followed the lights toward Mirefen. I cannot leave the fever ward, and the men here will not go near the fen. If she is alive she is at the edge of it: she is fearless, not stupid.',
    [{ label: 'I will bring her home.', fn: () => { begin('lostChild'); return say(n, 'The fen\'s north-east edge, where the dry ground gives out. And if anything dead is walking near her, put it down. I do not care how quiet it stands.', [bye()]); } }, bye('Not now.')]) });
  if (at('lostChild', 0, 1)) out.push({ label: 'About Tove...', fn: () => say(n, 'The north-east edge of Mirefen. Hurry.', [back, bye()]) });
  if (at('lostChild', 2)) out.push({ label: 'Tove is safe.', fn: () => {
    const plan = SF().tovePlan;
    return plan === 'released'
      ? say(n, 'She says a dead man kept the wights off her for two nights, and that you told him he could stop, and he saluted. ...I have preached against the dead all my life. I do not know what to do with a dead man who keeps faith. Take these. And thank you, for not doing as I said.', [{ label: 'He had earned his rest.', fn: () => { addItem('greaterHealth', 3); addGold(reward(180)); finish('lostChild', 'released'); return null; } }])
      : say(n, 'She is home, she is whole, and she will not speak to either of us. You did what I told you. I shall have to think about what I told you. Take this; you earned it.', [{ label: 'She is alive. That is what matters.', fn: () => { addItem('elixirStone'); addGold(reward(220)); finish('lostChild', 'slain'); return null; } }]);
  } });
  // The Last Page
  if (at('lastPage', 0)) out.push({ label: 'Can this book be made safe?', fn: () => say(n, 'Give it here. No: do not open it. ...Chapel linen, three knots, and the saint\'s name on each. It will not burn anyone who leaves it shut. It is not safe. It is asleep. Tell Hilde I said she was a fool, and that I am glad she asked.',
    [{ label: 'Take the bound book.', fn: () => { SF().lastPage = 'bound'; advance('lastPage', 1); return null; } }, back]) });
  return out;
});

// ================================================================ 5. The Sworn Mark
addStoryNPC({ id: 'dagny', name: 'Dagny', look: LOOKS.dagny,
  at: () => { const o = SF().out.deserter; return o === 'vouched' ? { x: -6, z: 39 } : o ? null : { x: PLACE.dagny.x, z: PLACE.dagny.z }; },
  talk: (n, h) => dagnyTalk(n, h) });
clue({ id: 'oathRoll', x: 37.2, z: 320.6, quest: 'deserter', stages: [0, 0], item: 'oathRoll', label: 'Take the oath-roll', title: 'The Greywatch oath-roll',
  text: 'A long roll of names in a clerk\'s hand, each with a mark and a sum. You find hers quickly. "Dagny, line-sergeant: the Ashvale granary, fired, 40. The watchtower, taken, 25. The smith\'s forge, raided, 25." Further down, in different ink: "Paid by the grey clerk, dark of each moon, for the south road: 200."' });
function dagnyTalk(n, h) {
  const s = stageOf('deserter'), o = SF().out.deserter, opts = [];
  let text = 'Do not shout. Please. ...You are not one of his. Good.';
  if (o === 'vouched') text = 'Night watch, and the granary roof by day. It is more than I am owed. Walk on, the gate is safe.';
  else if (s === -1) opts.push({ label: 'Who are you hiding from?', fn: () => say(n, `Everyone. I am Dagny. I was a line-sergeant at Greywatch, and I am done with it. But ${killed('hakon') ? 'Hakon kept' : 'Hakon keeps'} an oath-roll: every name sworn to him, and what each was paid for. While my name is on it any reeve in the north can hang me. ${killed('hakon') ? 'He is dead? The roll is not. ' : ''}It lies on a table by the keep door. Bring it to me, and I will tell you all I know of that place.`,
    [{ label: 'I will fetch the roll.', fn: () => { begin('deserter'); return say(n, 'Inside the walls, by the door of the keep. Do not stop to read it.', [bye()]); } }, bye('Not my trouble.')]) });
  else if (s === 0) text = 'The roll. On the table by the keep door, inside the walls.';
  else if (s === 1) {
    text = 'You have it. ...And you have read it. I can see that you have.';
    opts.push({ label: 'The granary. The watchtower. Brenna\'s forge. All yours.', fn: () => say(n, 'All three. I gave the orders, and at the granary I carried the torch myself. I meant to burn that page before you could see it. I will not ask you to pretend you did not. I only ask what happens now.',
      [{ label: 'Come to Ashvale and face Rolf. I will speak for you.', fn: () => { SF().dagnyPlan = 'vouch'; advance('deserter', 2); return say(n, 'Face him. ...Yes. Better that than this hole. Go ahead of me and say what you can. If he sends men instead of an answer, I will not blame you.', [bye()]); } },
       { label: 'You burned their granary. Rolf should have you.', fn: () => { SF().dagnyPlan = 'turnIn'; advance('deserter', 2); return say(n, '...Yes. I thought you might say so. I will not run. I am tired of running: that is the whole reason I am sitting here.', [bye()]); } },
       { label: 'Burn your page and take the north road. I never saw you.', fn: () => { take('oathRoll'); addItem('runeVigor'); addGold(60); finish('deserter', 'north'); return say(n, '(She feeds the whole roll to the fire, not only her page.) Let them all have the chance, then. Take this. It is the only thing I own that I did not steal.', [bye('Go far.')]); } }]) });
  } else if (s === 2) text = SF().dagnyPlan === 'vouch' ? 'Rolf, then. I will be here until someone comes.' : 'I said I would not run. I am not running.';
  opts.push(talkAWhile(n, h), bye());
  return say(n, text, opts);
}

// ================================================================ 6. False Weights
clue({ id: 'ldBook', x: -17.6, z: 15.1, range: 2.6, quest: 'ledger', stages: [0, 0], item: 'falseLedger', label: 'Look under the counter', title: 'Two ledgers',
  text: 'Two books, not one. The top one is Ysolde\'s: neat, dull, and it balances. Under it lies a second ledger for the same season, with every Brindleford consignment a tenth lighter, and the difference carried to a column headed only "R." It is not in her hand. The fours are open-topped, the way a carter chalks them on a crate.' });
registerSideWork('ysolde', (n, h) => {
  const out = [], back = backTo(n, h);
  if (at('ledger', 1) && inv('falseLedger') && !SF().ledgerProof) out.push({ label: 'There are two ledgers under your counter.', fn: () => say(n, 'Two? Give me... That is not my hand. That is Bjarni\'s: open fours. He was skimming my Brindleford loads and paying someone called R. Redfang. He was paying Redfang out of my own sacks and keeping the book of it under my own counter. If Halvard sees this he will never believe I did not know.',
    [{ label: 'Then show him whose hand it is. Give me something Bjarni wrote.', fn: () => { SF().ledgerProof = true; return say(n, 'His last wage receipt. Same fours, same slant. Put the two side by side under that old soldier\'s nose and make him look. ...Thank you. You could have gone straight to him.', [bye('I will see it put right.')]); } },
     { label: 'Burn it. I will tell Halvard your books are clean.', fn: () => { take('falseLedger'); addGold(reward(220)); finish('ledger', 'buried'); return say(n, '(It goes into the brazier. She watches until the binding curls.) There was never a second book. Here: for the errand you ran for me, whatever it was.', [bye()]); } },
     back]) });
  return out;
});

// ================================================================ 7. The Ashtooth Wager
addGroup({ id: 'ashtooth', tag: 'ashDen', when: () => at('wager', 0) && !killed('ashtooth') && !SF().wagerYield, list: [['ashtooth', PLACE.ash.x, PLACE.ash.z, 1, 0]] });
const ashWaiting = () => !!SF().wagerYield && at('wager', 0) && !SF().wagerSpared && !inv('ashPelt');
propWhen('ashYield', ashWaiting); propWhen('ashTrap', () => ashWaiting() || !!SF().wagerSpared);
addIt({ id: 'ashWolf', x: PLACE.ash.x + 1.2, z: PLACE.ash.z + 1.3, range: 3.4, label: 'Approach the lamed wolf', show: ashWaiting,
  act: () => read('Ashtooth', 'She lies with her head on one forepaw. The other is in an old iron trap of Torvald\'s make, the jaws rusted shut round a leg long since healed crooked. She has hunted on three legs for three winters. She watches you with her one eye, and does not get up.',
    [{ label: 'Spring the trap.', fn: () => { SF().wagerSpared = true; grantBoon('packFriend'); advance('wager', 1); return node('Ashtooth', 'The jaws come apart with a shriek of rust. She stands, tries the leg, and looks at you for a long moment. Then she is gone into the pines, and you find you are walking a little lighter.', [bye('Go on, then.')]); } },
     { label: 'Finish it. (Take the pelt)', fn: () => { G.flags.killed.ashtooth = true; addItem('ashPelt'); advance('wager', 1); return null; } },
     bye('Step back.')]) });
on('tick', () => {
  if (!at('wager', 0)) return;
  if (inv('ashPelt')) return advance('wager', 1);
  if (SF().wagerYield) return;
  for (const e of G.enemies) {
    if (e.type !== 'ashtooth' || e.dead || e.hp > e.maxHp * 0.3) continue;
    // she yields rather than die: the fight ends and the choice is the player's
    SF().wagerYield = true;
    burst(V1.copy(e.pos).setY(e.pos.y + 0.8), 0x9a9a94, 20, 4, 0.7, 0.14, 2);
    notify('Ashtooth breaks off and drags herself back to her lie-up. There is iron on her forepaw.', 'quest');
    sync();
    break;
  }
});
function wagerOpts(n, h, who) {
  const s = stageOf('wager'), out = [], back = backTo(n, h);
  if (s === -1) {
    if (who === 'torvald') out.push({ label: 'I hear you and Leif have a wager.', fn: () => say(n, 'Ashtooth. Dire wolf, one eye, grey as a dead fire. Three winters she has gone round my snares as if she could read. The boy swears he will have her pelt before I do. Loser carries the other\'s pack for a year. Bring me that pelt and I will make it worth more than a year of his sulking.',
      [{ label: 'Where does she run?', fn: () => { begin('wager'); return say(n, 'North-east of the Guardian Stones, on the broken ground under the hill. She will come at you from ten paces. Keep moving.', [bye()]); } }, bye('Not now.')]) });
    else out.push({ label: 'Torvald mentioned a wolf.', fn: () => say(n, 'Ashtooth! He has been after her three winters and I mean to have her first. Loser carries the other\'s pack for a year. If I win, he has to stop calling me "boy". ...Would you bring the pelt to me instead of him? I cannot pay what he can. But I would never forget it.',
      [{ label: 'Where does she run?', fn: () => { begin('wager'); return say(n, 'North-east of the Guardian Stones, under the hill. She has only the one eye, so come at her from the left. Her left. No: your left. Just be careful.', [bye()]); } }, bye('Not now.')]) });
  } else if (s === 0) out.push({ label: 'About Ashtooth...', fn: () => say(n, 'North-east of the Guardian Stones, on the broken ground under the hill.', [back, bye()]) });
  else if (s === 1 && SF().wagerSpared) out.push({ label: 'The wager is void. She was in one of Torvald\'s traps, three winters.', fn: () => say(n, who === 'torvald'
    ? '...One of mine. Three winters on three legs, and she still beat me. Hm. Void, then. I will tell the boy. And tomorrow I walk my lines and lift every jaw I ever set.'
    : 'Void? ...A trap. All that time. I would have skinned her and bragged of it. Thank you for not letting me.',
    [{ label: 'She earned it.', fn: () => { addGold(reward(120)); finish('wager', 'spared'); return null; } }]) });
  else if (s === 1 && inv('ashPelt')) out.push({ label: who === 'torvald' ? 'Ashtooth\'s pelt. It is yours.' : 'Ashtooth\'s pelt. Say you took her.', fn: () => say(n, who === 'torvald'
    ? 'Ha! Look at her. Look at the size of her. ...There is an old break in this foreleg. Hm. No matter. The boy carries my pack for a year, and you, take this.'
    : 'You are giving it to me? Over him? ...He will know I did not take her alone. But he will have to say "Leif" for a year, and that is worth lying for.',
    [{ label: 'Enjoy your winnings.', fn: () => { take('ashPelt'); if (who === 'torvald') { addGold(reward(220)); addItem('greaterHealth', 2); } else if (G.owned.weapons.includes('seax')) addGold(reward(160)); else { awardWeapon('seax'); addGold(reward(60)); } finish('wager', who); return null; } }]) });
  return out;
}

// ================================================================ 8. Little Lost Light
addStoryNPC({ id: 'tove', name: 'Tove', look: LOOKS.tove, at: () => (stageOf('lostChild') >= 2 ? { x: 312, z: 82 } : { x: PLACE.tove.x, z: PLACE.tove.z }), talk: (n, h) => toveTalk(n, h) });
propWhen('sentinel', () => stageOf('lostChild') < 2 && !SF().tovePlan);
function toveTalk(n, h) {
  const s = stageOf('lostChild'), opts = [];
  let text = 'Sister says I must not go past the last house. I am not past it. I am beside it.';
  if (s <= 0) {
    text = 'I am not lost. I know where I am: I am by the Grey Man. The lights were pretty, and then the cold ladies came, and he stood in front of me and they went away. He does not talk. He was a soldier.';
    opts.push({ label: s === 0 ? 'Sister Ylva sent me. It is time to come home.' : 'This is no place for you. Come, I will take you to Brindleford.', fn: () => { begin('lostChild'); advance('lostChild', 1); return say(n, 'I will not go without him. He has stood there since before the chapel. He wants to be told he can stop. I told him, but I am little. You tell him.', [bye('I will speak to him.')]); } });
  } else if (s === 1) text = 'Tell him. He is listening. He is always listening.';
  opts.push(talkAWhile(n, h), bye());
  return say(n, text, opts);
}
addIt({ id: 'sentinelTalk', x: PLACE.tove.x + 2.6, z: PLACE.tove.z - 1.2, range: 3.2, label: 'Face the Grey Man', show: () => at('lostChild', 1) && !SF().tovePlan,
  act: () => read('The Grey Man', 'A dead soldier in the mail of the old Greywatch garrison, shield grounded, facing the fen. His eyes burn low and yellow. He does not raise his sword. On the shield rim, under the rust, someone once cut a line of words: HOLD UNTIL RELIEVED.',
    [{ label: 'Sentinel: you are relieved. Stand down.', fn: () => { SF().tovePlan = 'released'; grantBoon('tokenSentinel'); advance('lostChild', 2); return node('The Grey Man', 'The helm turns. For a moment the yellow eyes are a man\'s. He brings his fist to his chest, grounds his sword point down, and sits with his back to the shield. The light goes out of him gently, like a banked fire. Tove takes your hand.', [bye('Come along, Tove.')]); } },
     { label: 'The dead should not walk. (Strike him down)', fn: () => { SF().tovePlan = 'slain'; addItem('relic', 2); addItem('runeGuard'); advance('lostChild', 2); return node('The Grey Man', 'He does not lift his shield. It takes one blow. Behind you Tove makes a small sound, and then no sound at all. She walks ahead of you the whole way to the causeway.', [bye('It is done.')]); } },
     bye('Not yet.')]) });

// ================================================================ 9. A Debt of Salt
addStoryNPC({ id: 'bera', name: 'Bera Ironpurse', look: LOOKS.bera, at: () => (SF().beraDuel ? null : { x: -14, z: 3 }), talk: (n, h) => beraTalk(n, h) });
clue({ id: 'tallyBarrel', x: -30.2, z: -7.3, quest: 'debt', stages: [0, 0], item: 'tallyHalf', label: 'Search the tally barrels', title: 'Thirty years of reckonings',
  text: 'Near the bottom, under Sigrid\'s neat bundles: half a hazel tally stick with three hundred notches, and cut across them in a different knife, PAID. The lender kept the other half. And, it seems, a short memory.' });
function beraYield(e) {
  if (e) { G.scene.remove(e.mesh); const i = G.enemies.indexOf(e); if (i >= 0) G.enemies.splice(i, 1); if (G.target === e) G.target = null; }
  SF().beraDuel = false; SF().debtHow = 'fought';
  awardWeapon('persuader'); banner('Bera Yields', '"Enough. Enough! The note is torn."');
  notify('Bera tears the note in two and holds out her cudgel, grip first: "Take the stick as well. You hit harder with yours."', 'quest');
  advance('debt', 1);
}
on('kill', (e) => { if (e.type === 'beraE' && at('debt', 0)) beraYield(e); });
on('tick', () => {
  if (!SF().beraDuel) return;
  const e = G.enemies.find(o => o.type === 'beraE' && !o.dead);
  if (!e) { SF().beraDuel = false; sync(); return; }                    // the fight was abandoned (or the game reloaded): she is back at her post
  if (e.hp < e.maxHp * 0.25 && at('debt', 0)) beraYield(e);
});
function beraTalk(n, h) {
  const s = stageOf('debt'), o = SF().out.debt || (s === 1 ? SF().debtHow : ''), opts = [], back = backTo(n, h);
  let text = 'I am waiting for an innkeeper to remember what he owes. I am good at waiting. It is most of the work.';
  if (o === 'fought') text = 'You have made your point, and my jaw remembers it. The note is torn. I am only finishing my drink.';
  else if (o === 'outwitted') text = 'I am staying on a few days. I want to be close by when my employer explains himself.';
  else if (o === 'paid') text = 'Paid in full. I have no business with you, which is the best thing I can say to anyone.';
  else if (s === 0) {
    opts.push({ label: 'What does Gunnar owe?', fn: () => say(n, 'Three hundred, principal, on a note twelve years old. I do not charge for my time. The lender does, so it is in everyone\'s interest that I am quick.', [back, bye()]) });
    if (inv('tallyHalf')) opts.push({ label: 'This tally says PAID, in your lender\'s own knife-hand.', fn: () => { take('tallyHalf'); SF().debtHow = 'outwitted'; advance('debt', 1); return say(n, 'Give me that. ...That is his cut. I know his cut. He has been paid, and he sent me anyway. (She takes out her own half, fits the two together, and snaps both across her knee.) I collect debts. I do not collect lies. Tell the innkeeper he owes nothing. And tell him I shall be drinking here.', [bye()]); } });
    if (G.gold >= 300) opts.push({ label: 'I will pay it. (300 gold)', fn: () => { pay(300); SF().debtHow = 'paid'; advance('debt', 1); return say(n, 'Counted. Correct. (She writes PAID across the note in letters an inch high and hands it to you.) A stranger paying an innkeeper\'s debt. I shall have to make a new column.', [bye()]); } });
    if (G.gold >= 200) opts.push({ label: `Two hundred, today, in coin, and no more visits. ${speech(35) ? '(Persuade)' : '(Speech 35 needed)'}`, fn: () => { if (!speech(35)) return say(n, 'Three hundred is the sum. I do not haggle. Haggling is for people who are unsure of their arithmetic.', [back, bye()]); pay(200); SF().debtHow = 'paid'; advance('debt', 1); return say(n, '...Two hundred in the hand against three hundred in a dead woman\'s promise. The lender will take it and call it my fault. Done.', [bye()]); } });
    opts.push({ label: 'That note is false. Put up your stick and we will settle it in the yard.', fn: () => { SF().beraDuel = true; sync(); const e = spawnEnemy('beraE', -14, 3, { temp: true, tag: 'beraDuel', state: 'chase' }); G.target = e; G.targetT = 6; notify('Bera: "Good. I was getting cold standing still."', 'warn'); return null; } });
  }
  if (at('murder', 0, 1)) opts.push({ label: 'You argued with Bjarni the night he died.', fn: () => say(n, 'I did. He owed eighty, a month overdue. He laughed, and said he was coming into money. Men who say that are about to be robbed or about to rob. I went to find him at moonrise to hear more, and found him by the well, already down. I felt for his breath, found none, and left. A collector found standing over a dead debtor does not get asked polite questions. That is all of it.', [back, bye()]) });
  opts.push(talkAWhile(n, h), bye());
  return say(n, text, opts);
}

// ================================================================ 10. The Last Page
registerSideWork('hilde', (n, h) => {
  const out = [];
  if (stageOf('lastPage') === -1 && isDone('mireLights')) out.push({ label: 'You have ink on your fingers.', fn: () => say(n, 'I said one page, dearie. I have read eleven. It is the last one I cannot leave be: it is blank, and I can very nearly read it. My hands are cold all the time now. Take the book. Burn it in Brenna\'s forge, for it wants a real fire; or ask that sour nun in Brindleford if her saint has a use for it. Only take it, before I get to the end.',
    [{ label: 'Give it to me.', fn: () => { begin('lastPage'); addItem('grimoire'); return say(n, 'There. Oh, it does not like leaving. Do not read it, dearie. Not even the spine.', [bye()]); } }, bye('Not now.')]) });
  if (at('lastPage', 1)) out.push({ label: 'About the book. It is dealt with.', fn: () => {
    const how = SF().lastPage;
    const text = how === 'bound' ? 'In linen? With her saint\'s name on it? Ha. Give it here. ...Asleep. I can live with asleep. So can it. Tell that nun she ties a good knot, for a prig.'
      : `Gone? All of it? ...Oh. Oh, that is quiet. I had forgotten the kettle made a noise.${how === 'read' ? ' ...Your hands are cold, dearie. No matter. It is a cold day.' : ''} Here: it was my mother\'s, and it has kept my fingers out of trouble for sixty years, until lately.`;
    return say(n, text, [{ label: 'Rest well, Hilde.', fn: () => { if (how === 'bound') { take('grimoire'); addItem('magickaPotion', 3); addGold(reward(100)); } else addGold(reward(150)); grantBoon('hildeThimble'); finish('lastPage', how); return null; } }]);
  } });
  return out;
});
registerSideWork('brenna', (n, h) => (at('lastPage', 0) ? [{ label: 'Burn this book in your forge.', fn: () => say(n, 'That thing? Gladly. Stand back. ...It does not want to go in. Hold the tongs. (As it catches, the last page falls open. It is not blank.)',
  [{ label: 'Let it burn.', fn: () => { take('grimoire'); SF().lastPage = 'burned'; advance('lastPage', 1); return say(n, 'Blue flame. And did you hear it? No. Nor did I. Nobody heard anything.', [bye()]); } },
   { label: 'Read the last page before it goes.', fn: () => { take('grimoire'); SF().lastPage = 'read'; grantBoon('lastPage'); G.player.perkPts++; notify('You understand something you did not. (+1 perk point)', 'gold'); advance('lastPage', 1); return say(n, 'What are you... Get back from it! ...What did it say? No. Do not tell me. Your lips have gone blue.', [bye('It is nothing.')]); } },
   backTo(n, h)]) }] : []));

// ================================================================ 11. What the Lake Keeps
propWhen('ghostTalk', () => !isDone('ghost'));
clue({ id: 'duckStone', x: PLACE.duck.x + 0.9, z: PLACE.duck.z + 0.9, quest: 'ghost', stages: [0, 0], item: 'solveigCharm', label: 'Examine the ducking stone', title: 'The ducking stone',
  text: 'An iron ring is leaded into the stone at ankle height. Knotted to it with fishing line gone green: a birch-bark charm against frost, the kind hedge-witches make for children. On the back, scratched with a pin in a child\'s letters: FOR MAREN. FROM SOLVEIG.' });
addIt({ id: 'ghostTalk', x: PLACE.ghost.x + 1.1, z: PLACE.ghost.z + 0.4, range: 3.6, label: 'Speak to the grey woman', show: () => !isDone('ghost'),
  act: () => {
    const s = stageOf('ghost'), W = 'The Grey Woman';
    if (s === -1) return read(W, '(She stands to her ankles in water that does not ripple.) You can see me. Most cannot, or will not. I am Solveig. They put me in this lake with a stone at my feet, the winter the frost killed the lambs, because a child said she had seen me walk the fields at night, whispering. I was gathering frostbloom for her mother\'s cough. Find the stone on the far shore. My charm is tied to it still. Take it to the child. She is old now. Ask her what she saw.',
      [{ label: 'I will find it.', fn: () => { begin('ghost'); return null; } }, bye('I cannot help you.')]);
    if (s === 0) return read(W, 'The west shore. The stone with the iron ring.');
    if (s === 1) return read(W, 'The child\'s name was Maren. She will know the charm.');
    if (SF().ghostPlan === 'public') return read(W, '(For the first time, the water moves.) Aloud? At the well, where they can all hear? ...I have waited fifty years for one of them to say my name without spitting. Tell her the cough mixture was on the second shelf. Her mother never had it. (She is thinner now, like breath on glass.) Hold out your hand.',
      [{ label: 'Rest, Solveig.', fn: () => { take('solveigCharm'); grantBoon('solveig'); finish('ghost', 'public'); return null; } }]);
    return read(W, '"I was nine and I was frightened and I said what they wanted. She had been kind to me. I have been elder for forty years and have never once been brave." ...So she knows. She only will not let them know. (A long silence.) It is not enough. It is what there is. And I am tired of being owed.',
      [{ label: 'Rest, Solveig.', fn: () => { take('solveigCharm'); take('confession'); grantBoon('solveigLesser'); addItem('gem'); finish('ghost', 'private'); return null; } }]);
  } });
registerSideWork('maren', (n, h) => (at('ghost', 1) ? [{ label: 'Who was Solveig?', fn: () => say(n, '(She sits down.) Where did you hear that name? ...The charm. She made it for me. She was my sister, did you know? Half-sister; nobody says so. I was nine. The lambs were dying and the men wanted someone. They asked had I seen her in the fields at night, and I had. They asked was she whispering, and I said yes, because they wanted yes. She was counting flowers. I have been elder here forty years on the strength of being the child who told the truth.',
  [{ label: 'Then tell it now. At the well, where they can all hear.', fn: () => { SF().ghostPlan = 'public'; advance('ghost', 2); return say(n, '...Yes. At dawn, before I can think better of it. Go and tell her. I will not have her hear it from the wind.', [bye()]); } },
   { label: 'Write it down. I will read it to her, and no one else need know.', fn: () => { SF().ghostPlan = 'private'; addItem('confession'); addGold(150); advance('ghost', 2); return say(n, '(She writes four lines. It takes her a long time.) Take it to the lake. And take this. It is not payment. I do not know what it is.', [bye()]); } }]) }] : []));
