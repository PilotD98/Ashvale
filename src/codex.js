// The Codex: a journal tab that fills in as you play. Bestiary entries open up as you fight each kind of
// enemy (and full knowledge of a creature is worth +5% damage against it), every discovered place and every
// person you speak with gets a page, and a dozen books and notes lie around the valley to be read.
// Entries for enemies, places and people that other modules add are built from the data tables.
import * as THREE from 'three';
import { G } from './state.js';
import { ENEMIES, LOCATIONS } from './data.js';
import { on, emit, registerTab, registerAction, registerPlace, addHitMod } from './ext.js';
import { notify, openJournal, refreshPanel, esc } from './ui.js';
import { sfx } from './audio.js';
import { ground, pointBlocked, addCircle } from './world.js';
import { mat } from './models.js';
import { NPC_DEFS } from './entities.js';

// ---------------------------------------------------------------- bestiary
export const FAMILIES = {
  beast:  { name: 'Beasts',          color: '#b89a6a' },
  bandit: { name: 'Bandits',         color: '#c8705a' },
  undead: { name: 'The Restless Dead', color: '#7ab8c8' },
  cult:   { name: 'The Hollow',      color: '#a88ad8' },
  dragon: { name: 'Dragons',         color: '#e8a04a' },
  other:  { name: 'Other Things',    color: '#a99c80' },
};
const FAMILY_OF = { wolf: 'beast', direwolf: 'beast', bear: 'beast', frostmaw: 'beast', bandit: 'bandit', archer: 'bandit', chief: 'bandit', marauder: 'bandit', hakon: 'bandit',
  draugr: 'undead', lord: 'undead', wight: 'undead', cultist: 'cult', necro: 'cult', dragon: 'dragon' };
// Enemy types from other modules may carry `family` on their def; otherwise the undead flag decides.
export const familyOf = (type) => { const d = ENEMIES[type] || {}; return FAMILY_OF[type] || (FAMILIES[d.family] ? d.family : d.undead ? 'undead' : 'other'); };

const BEASTS = {
  wolf: { line: 'Grey valley wolves, lean after a hard winter.', weak: 'One wolf is no trouble. Kill the first quickly, and keep a wall or a tree at your back so the rest cannot circle.',
    lore: 'Torvald says the packs were never this large, nor this bold. Something on the high slopes has pushed them down into the farmland, and a hungry wolf will take a sheep from inside the wall if the gate is left open. They hunt in threes and fours. The one you see is there to hold your eye.' },
  direwolf: { line: 'A black wolf the size of a pony, with a coarse mane.', weak: 'It leaps from ten paces. Step aside as it gathers itself and strike while it lands. Fire makes it shy.',
    lore: 'The dire wolves keep to the northern slopes and the cold country past Stormcrag. Hunters call them the old pack, and say they were here before the valley had a name. A dire wolf does not run a man down. It waits until he is tired, and then it jumps.' },
  bear: { line: 'A cave bear, slow to anger and slower to forgive.', weak: 'It hits hard and turns slowly. Get behind it. A bear that has not seen you can be walked around.',
    lore: 'Cave bears den in the eastern and western wilds and want nothing from people but distance. Most maulings in Ashvale begin with a berry picker and a cub. The pelts are thick and fetch good coin, which is why there are fewer bears every year and fewer hunters too.' },
  frostmaw: { line: 'A white bear the size of a hay cart.', weak: 'Its swings reach farther than they look. Turn the big blows aside or be elsewhere, and spend your stamina on staying alive.',
    lore: 'Old Frostmaw has denned in the high snow for longer than Torvald has been hunting. It took his brother\'s arm twenty winters ago and has taken four hunters since. The den is floored with the bones of dire wolves, which says all that needs saying about who rules that mountain.' },
  bandit: { line: 'A cutthroat off the roads, in boiled leather.', weak: 'Poorly trained. Raise your guard just before the blow lands and the opening is yours.',
    lore: 'Half of them were farmhands two summers ago. When the Stormcrag carts stopped and the tithe did not, Redfang Camp filled up with men who had nothing left to sell but a strong arm. They pay tribute south to Greywatch, and Greywatch tells them which roads to watch.' },
  archer: { line: 'A bandit with a hunting bow and a good eye.', weak: 'Frail up close and slow to draw. Close the distance behind cover, or turn the arrow aside as it comes.',
    lore: 'Every camp keeps one or two bowmen back from the fight. They are poachers mostly, men who learned on the reeve\'s deer. They will not stand when you reach them, so reach them first.' },
  chief: { line: 'Varg, who calls himself the Redfang.', weak: 'Big and mean, and proud of it. His archers are the danger; deal with them, then make him miss.',
    lore: 'Varg ran the camp southeast of Ashvale and wore Brenna\'s stolen amulet on his belt like a trophy. He was a drover once. The red in his name is rust: he dyed his beard with it after his first killing, and never washed it out.' },
  marauder: { line: 'A soldier of Greywatch, in plate, with a blade as long as a fence rail.', weak: 'When one winds up for a great swing, do not hold your guard against it. Step out, or parry at the last instant.',
    lore: 'The marauders are what is left of the Greywatch garrison, and the sons of what is left. They drill. They keep their plate oiled. Captain Rolf says that is the worst of it: they are still soldiers, they have only changed who they answer to.' },
  hakon: { line: 'Hakon, last sergeant of Greywatch, now its warlord.', weak: 'He fights like a drill yard: patient, heavy, and certain. Break the rhythm. Parry the great swings and make him turn.',
    lore: 'When the crown\'s pay stopped coming, the garrison at Greywatch voted to go home. Hakon voted to stay. He held the keep with eleven men through one winter and with sixty by the next, and every bandit from Redfang to the mine sent him a share. He kept the old muster roll, and added to it.' },
  draugr: { line: 'One of the barrow dead, walking.', weak: 'Fire, silvered steel and the Turn Undead prayer. They are slow; do not let several close on you at once.',
    lore: 'The barrow kings were buried with their household guard, sworn to stand watch until the mound was opened by one of the blood. The oath outlasted the blood. Now the guard stand watch against everyone, and of late they have been seen in places where no mound was ever raised.' },
  wight: { line: 'A grave-priest of the old kings, wrapped in frost.', weak: 'It throws cold from a distance and is brittle up close. Fire and silver, as with all the dead. A ward stops the shards.',
    lore: 'Where the draugr were the kings\' guard, the wights were their priests, buried to keep speaking the rites. The cold they throw is the cold of the mound itself. In Mirefen they walk above ground, which the old songs say happens only when someone is calling.' },
  lord: { line: 'The Deathlord of Hollowmere, crowned and armed.', weak: 'His reach is long and his blows are slow. Fire and silver bite deep. Do not fight him among his guard.',
    lore: 'The last king laid in Hollowmere Barrow held the Dragonstone in his own dead hands: a carved map of every lair the old kings had found. He was buried sitting up, sword across his knees, facing the door. Whoever opened it was meant to meet him first.' },
  cultist: { line: 'A robed figure with ash on its hands and a hollow painted on its brow.', weak: 'They cast fire from far off and wear nothing but wool. A ward, a shield, or a fast pair of legs.',
    lore: 'The Hollow began in a fever year, among people who had buried too many. Their creed is short: death is a door that only opens one way, and it can be taken off its hinges. They mean it kindly. That is what makes them so hard to talk to.' },
  necro: { line: 'Morvath the Hollow, keeper of the grey book.', weak: 'He will not fight alone: the dead rise to him. Kill what he raises quickly, or do not let him finish the calling.',
    lore: 'Morvath was a deacon in Brindleford before the fever took his family in one week. He walked into Mirefen with a spade and came out with a book bound in grey hide. The green lights over the fen began that autumn. He does not think of himself as a villain. He thinks of himself as nearly finished.' },
  dragon: { line: 'Vyrmathax, the shadow over Frostspire.', weak: 'No blade reaches it in the air. The Voice forces it down. Then strike, and leave before it breathes.',
    lore: 'The old songs give it three hundred winters of sleep under the peak, and a name that means Ash-Maker. It burned the first village in this valley to the ground, and the people who rebuilt on the cinders named the place for what was left. It has woken hungry, and it remembers where the sheep were.' },
};
const attacksOf = (d) => {
  const a = [];
  if (d.ranged && d.cast === 'efire') a.push('Hurls firebolts from range.');
  else if (d.ranged && d.cast === 'frost') a.push('Throws shards of frost that chill.');
  else if (d.ranged) a.push('Shoots from range and backs away when pressed.');
  else a.push(d.model === 'dragon' ? 'Bites and rakes on the ground; breathes fire from the air.' : 'Strikes up close.');
  if (d.lunge) a.push('Leaps at its prey from several paces.');
  if (d.summons && ENEMIES[d.summons]) a.push(`Calls ${ENEMIES[d.summons].name.toLowerCase()} to its side.`);
  if (d.boss && d.model !== 'dragon') a.push('Winds up heavy blows that crash through a held guard.');
  return a.join(' ');
};
// The page for any enemy type: hand-written where we have it, otherwise put together from its stats.
function beastEntry(type) {
  const d = ENEMIES[type], w = BEASTS[type] || {};
  return { name: d.name, family: familyOf(type), boss: !!d.boss,
    line: w.line || (d.undead ? 'One of the walking dead.' : d.ranged ? 'A foe that fights from a distance.' : 'A dangerous thing of the wilds.'),
    attacks: attacksOf(d),
    weak: w.weak || (d.undead ? 'Fire, silvered steel and the Turn Undead prayer.' : d.ranged ? 'Close the distance; it is frail up close.' : 'Keep striking: steady pressure breaks its guard and leaves it reeling.'),
    lore: w.lore || `Little is written of the ${d.name.toLowerCase()}. What is known was learned the hard way, by those who came back to tell it.` };
}
// Knowledge of a creature, 0–4: unseen, sighted, fought (stats), known (attacks and weaknesses), studied (lore, +5% damage).
const STEPS = [1, 4, 10];
export function knowledge(type) {
  if (!C.seen[type] && !C.kills[type]) return 0;
  const k = C.kills[type] || 0, d = ENEMIES[type];
  if (d && d.boss) return k >= 1 ? 4 : 1;
  return 1 + STEPS.filter(n => k >= n).length;
}
export const studied = (type) => knowledge(type) >= 4;
export const STUDY_BONUS = 1.05;
addHitMod((e, h) => { if (studied(e.type)) h.dmg *= STUDY_BONUS; });

// ---------------------------------------------------------------- places and people
const PLACES = {
  ashvale: 'A village of hunters and smiths behind a timber wall their grandparents raised. The well in the square is older than the wall, and the black soil under the gardens is older than the well: dig a spade down anywhere and you will turn up charcoal. Nobody here finds that strange. It is where the name comes from.',
  redfang: 'A bandit camp on the southeast road, built from stolen wagon boards. It began as a drovers\' rest. The drovers stopped coming when the camp started charging for the road.',
  barrow: 'The mound of the old kings, northwest along the oldest road in the valley. The door faces the midwinter sunrise. It was sealed for longer than anyone has kept count, and it is not sealed now.',
  shrine: 'A windy hill north of the barrow where a wall of carved stone leans into the weather. The wind here does not drop, even on still days. Shepherds say the hill is talking to itself.',
  frostspire: 'The highest peak in the valley. Nothing grows above the snowline and the rock near the top is glazed, as if it had been in a kiln. Bones lie among the stones: sheep, elk, and things larger than elk.',
  stones: 'Three standing stones on a rise east of the village. Each is cut with a different sign: a sword, a staff, and a horse. Touch one and you carry its blessing, and only one at a time.',
  lake: 'Cold, clear water ringed with silver pines. Frostbloom grows along the shore where the meltwater comes in. Lovely at dawn, and the wolves think so too.',
  tower: 'A watchtower south of the village, raised when Greywatch still kept the south road. It was the garrison\'s northern eye. From the top you can see Ashvale\'s gate, which is why bandits want it.',
  cabin: 'A hunter\'s cabin far out on the east road, with a smoke hole and a drying rack. Travelers leave a stick of firewood for the next person through. It is the last roof before Brindleford.',
  wreck: 'A trade wagon on its side just off the east road, one wheel still turning in the wind. The horses were cut loose. The crates were not all taken.',
  brindle: 'A mining town at the east end of the road, built on Stormcrag iron. It has a chapel, a quartermaster, and a great many men who would rather be underground and are not allowed to be.',
  mine: 'The iron mine north of Brindleford. Grey rock streaked with orange, and timbering that goes back four generations. The deepest gallery was boarded over in Eirik\'s grandfather\'s time. The ledger does not say why.',
  den: 'A cave in the high snow of the far northeast. The drifts outside are trodden flat and the smell reaches you before the sight does. Hunters who come here bring a friend to carry the news home.',
  greywatch: 'The valley\'s old garrison keep, at the end of the south road where it meets the pass. Built to watch for armies that never came. It has a new master, and he watches the valley instead.',
  mire: 'A drowned wood in the southwest, all black water and violet mushrooms. Green lights move over it after dark. The ground remembers every footstep for a long time.',
  blackroot: 'A ring of dead trees beyond Mirefen whose roots have grown together into a wall. Hilde\'s mother would not let her children say its name. Inside the ring nothing rots, and nothing rests.',
  stormcall: 'A second carved wall, on a hill in the far northwest where the old road gives out. Lightning strikes the hill more often than it should. The dead who guard it were set there on purpose.',
};
const PEOPLE = {
  maren: { role: 'Elder of Ashvale', text: 'Maren has kept the village\'s songs and its accounts for forty years and trusts the accounts more. She was the first to read the omens for what they were. She will ask a great deal of you and she will say thank you once, when it is over.' },
  torvald: { role: 'Hunter', text: 'Torvald has walked every slope of the valley with a bow. His brother came home from Frostmaw\'s mountain with one arm, and Torvald has been getting ready to go back up ever since. He is too old for the climb and knows it.' },
  brenna: { role: 'Smith', text: 'Brenna took over the forge from her mother and the amulet with it. She will temper anything you carry, if the ore holds out. She judges people by how they treat their tools.' },
  hilde: { role: 'Herbwife and hedge-witch', text: 'Hilde sells poultices and knows a good deal more than poultices. She learned runes from a book she was told to burn, and did not burn it. She calls everyone dearie, including the reeve.' },
  ysolde: { role: 'Trader', text: 'Ysolde buys whatever is dragged back from the wilds and sells it east at a profit. Her wagons are the only regular traffic left on the Brindleford road. She keeps the good stock under the counter for people who have earned it.' },
  gunnar: { role: 'Innkeeper of the Sleeping Stag', text: 'Gunnar hears everything said in the valley, a week late and slightly wrong. Ten gold buys a bed and the bed is clean. The mead is better than the rumors.' },
  rolf: { role: 'Captain of the Ashvale watch', text: 'Rolf served at Greywatch as a young man and walked out with the rest when the pay stopped. He has a handful of spears and a wall to hold with them. He knew Hakon. He does not talk about it unless asked.' },
  eirik: { role: 'Mine foreman, Brindleford', text: 'Eirik\'s family have run the Stormcrag shifts for four generations. He can tell good iron by the sound it makes under a pick. His crew are miners, not soldiers, and he would like to keep them that way.' },
  ylva: { role: 'Sister of the Brindleford chapel', text: 'Ylva nursed half the town through the fever year and buried most of the rest. She brews what she needs from what the fen gives. She remembers Deacon Morvath as a kind man and has not forgiven him for it.' },
  halvard: { role: 'Quartermaster, Brindleford', text: 'Thirty years counting spears for other men\'s wars. Halvard sells arms and armor from the old Greywatch stores, which he bought fairly, from a sergeant who had not yet decided to keep the keep.' },
  peddler: { role: 'Wandering peddler', text: 'He camps off the road with a lantern and a pack, never two nights in one place. He carries what the towns do not: runes, elixirs, and sky-iron when the stars have been generous. He will not say where he winters.' },
};
const npcName = (id) => { const d = NPC_DEFS.find(n => n.id === id) || G.npcs.find(n => n.id === id); return d ? d.name : id === 'peddler' ? 'Wandering Peddler' : id; };

// ---------------------------------------------------------------- books
// Twelve books and notes left around the valley. `at` is where the stand is put (nudged to clear ground at build).
// Stands are kept well away from people, so a book never takes the interaction prompt from a conversation.
export const BOOKS = [
  { id: 'winters', title: 'Three Hundred Winters', where: 'Ashvale, by the elder\'s door', at: [5.5, -12.5], col: 0x6a2a22,
    text: ['The first village in this valley had another name. It is not written anywhere, because everything it was written on burned.',
      'The songs say the dragon came down from Frostspire in the last week of harvest and made one pass over the roofs. The ones who lived were in the fields. They came back to a valley floor of grey ash, knee deep, still warm, and they built on it because the ash grew barley better than the soil ever had.',
      'They called the new place Ashvale. They raised no wall, the first generation. What would a wall do?',
      'Vyrmathax was not seen again in their lifetimes, nor their children\'s. Three hundred winters, the elders count. A dragon sleeps the way a mountain does. Nobody alive has heard it wake. We would do well to remember that this is not the same as its being dead.'] },
  { id: 'sleeper', title: 'The Sleeper Under the Peak', where: 'Frostspire Summit', at: [171, -173], col: 0x3a4a6a,
    text: ['Left for whoever climbs this high. I came to see whether the songs were true.',
      'The rock up here has run like wax. There is a hollow under the summit the shape of something coiled, and the snow does not settle in it. I put my hand on the stone and it was warm.',
      'It does not hoard gold, whatever the children are told. It hoards the mountain. Every elk and sheep it takes it carries up here and eats facing the valley, where it can see the smoke of our chimneys. I think it is counting us.',
      'The old people forced it out of the sky with a Word. I do not have a Word. I have a rope and a bad knee, and I am going down while I still can.'] },
  { id: 'muster', title: 'Greywatch Muster Roll, Final Leaf', where: 'Ashvale, by the watch post', at: [-6, 41.5], col: 0x2a4a7a,
    text: ['Garrison of Greywatch Keep, by the crown\'s commission, to hold the south pass against all armies.',
      'Strength at midsummer: one captain, two sergeants, forty-four spears. Pay in arrears: fourteen months. Armies sighted in the pass since the keep was raised: none.',
      'At the autumn muster the company voted to stand down and go home to the harvest. Carried, forty-one to six. The captain surrendered the commission and the keys.',
      'Sergeant Hakon would not take his discharge. He said a keep without a garrison belongs to whoever is standing in it. Five stayed with him. Rolf, spearman, asked that it be written here that he argued against leaving them the armory. It is written.'] },
  { id: 'orders', title: 'Standing Orders of the Keep', where: 'Greywatch Keep', at: [33, 331], col: 0x4a4e66,
    text: ['By Hakon, commanding.',
      'One. We are not bandits. Bandits take what they can carry. We take a tenth, every month, from every road, and we write it down.',
      'Two. Redfang answers to us. The mine answers to us. Any camp that keeps its tenth back loses its chief, and the next chief pays double.',
      'Three. Plate is oiled nightly. Drill at dawn. A man who lets his edge rust goes back to the fields, if they will have him.',
      'Four. Ashvale is not to be touched. Their captain served here. He will come himself one day, or send someone, and I want him to find a garrison when he does. Let him see that one of us kept the watch.'] },
  { id: 'deacon', title: 'A Deacon\'s Letter, Unsent', where: 'Brindleford chapel', at: [320, 84], col: 0x7a7a6a,
    text: ['Sister Ylva. You will not read this, because I am not going to give it to you.',
      'I buried Asta on the Monday, the boys on the Wednesday, and I read the rite over each of them as I have read it over two hundred others, and for the first time I listened to the words. We tell them: go on, the door is open, do not look back. Who are we to tell them that? Who asked them?',
      'There is an older rite. The fen people had it before the chapel came. It does not say go on. It says wait.',
      'I do not want to raise an army. I want my sons at the table. If I can hold that door open for them, I can hold it for everyone, and then there will be no more Mondays like that one. Pray for me if you like. I am going to the fen.'] },
  { id: 'liturgy', title: 'A Leaf of the Hollow Liturgy', where: 'Blackroot Circle', at: [-333, 279], col: 0x3a3a3a,
    text: ['What is the Hollow? It is the place in a house where someone used to sit.',
      'Who made it? The door that opens one way.',
      'What do we do with a door? We take it off its hinges.',
      'The first kings knew the way and bound their dead to stand. We bind no one. We only call, and those who loved the light come back to it. If they come back cold, it is because the grave is cold. If they come back angry, it is because they were left there.',
      'The Ash-Maker stirs on the mountain and the graves stir with it. This is not a curse. It is the hinge beginning to turn. Be glad.'] },
  { id: 'voice', title: 'On the Voice', where: 'Windward Shrine', at: [-59, -188], col: 0x4a6a7a,
    text: ['The dragons did not teach us the Voice. We overheard it.',
      'A dragon\'s breath is a word spoken with nothing held back. The first people of the valley listened from their cellars for a generation, and those who lived wrote down what they heard, a sound at a time, on the only thing that would not burn.',
      'A Word Wall is not a spell. It is a memory aid, cut by people who expected to be dead before their grandchildren were old enough to learn. Stand before it and the Word is simply there, as a name is when you see a face.',
      'The Word on this hill is the first of three that mean, together, to push without relenting. It was chosen because it does the one thing no spear can do. It reaches up.'] },
  { id: 'rubbings', title: 'Stormcall Rubbings', where: 'Stormcall Shrine', at: [-311, -287], col: 0x5a4a2a,
    text: ['Charcoal on birch bark, with notes in a cramped hand.',
      'The second wall is older than the first, I am sure of it now. The cutting is deeper and less careful. They were in a hurry.',
      'The Word here is RO. Set beside the first it does not add to it, it leans on it, as a second man leans on a door the first is already pushing.',
      'The dead on this hill were not buried here. They were posted here. The wall names them: a watch of nine, sworn to keep the Word from anyone who would use it on something other than a dragon. I have explained that I am a scholar. They do not appear to draw the distinction.',
      'There is a place cut for a third Word. The stone there is blank.'] },
  { id: 'stones', title: 'The Three Who Stayed', where: 'The Guardian Stones', at: [73.5, -51.5], col: 0x6a5a2a,
    text: ['A children\'s telling, as Old Hilde\'s mother gave it.',
      'After the burning, most of the people went south over the pass and did not come back. Three would not go.',
      'The first was a shield-woman who said: someone must stand between the ash and what comes to pick over it. The second was a hedge-wizard who said: someone must remember how it was done, in case it must be done again. The third was a horse-boy who said nothing, because he was already riding to bring the others home.',
      'They held the valley through the first winter. When each one died, the people set up a stone and cut a sign on it. Put your hand on the sword, the staff or the horse and that one walks with you a while. Only one. They never did agree with each other about anything.'] },
  { id: 'tally', title: 'A Hunter\'s Tally', where: 'The Hunter\'s Cabin', at: [201, 47.5], col: 0x5a4a30,
    text: ['Notched on the doorpost and written here for those who cannot read notches.',
      'Wolves: more every year. They are coming down off the north slopes thin and frightened. Wolves are not frightened of much.',
      'Dire wolves: three seen below the snowline. In my father\'s day you climbed a week to see one.',
      'Bear: the white one. Tracks as long as my forearm, crossing the mine track bold as you like. It used to keep to the den.',
      'Everything on that mountain is moving downhill. I have hunted here thirty years and I know what it looks like when game is being driven. I do not know what is big enough to drive Old Frostmaw. I have stopped going up to find out.'] },
  { id: 'ledger', title: 'Stormcrag Shift Ledger', where: 'Stormcrag Mine', at: [323, -77], col: 0x6a3a1a,
    text: ['Third gallery, east face. Good ore, orange streak, forty carts.',
      'Third gallery, east face. Broke through into a void at the end of shift. Not a natural cave: the walls are dressed. Lamp shows carving. Foreman sent for.',
      'Foreman says the carving is the same hand as the hill shrines. A wall, he says, or the start of one, with a place cut for writing and nothing written. There is a draught coming out of the blank stone. Lads say it sounds like someone taking a breath.',
      'Gallery boarded over by order. No man to be docked for refusing the east face. We dig west from now on.',
      'Later hand: Grandfather never told us what he saw. He only said the mountain was not finished saying something.'] },
  { id: 'kings', title: 'The Barrow Kings', where: 'Hollowmere Barrow', at: [-144, -123], col: 0x3a5a4a,
    text: ['Before the village there were kings in this valley, and the kings had one fear.',
      'They had seen what the Ash-Maker did, and they spent their reigns finding where such things slept. Every lair their riders found was cut into a stone map, and the map was handed from king to king. The last of them took it into the mound in his own hands, so that it could never be lost or sold.',
      'They bound their guard to stand watch in death. It was thought a great honour. The rite asked the guard whether they were willing. It did not ask them how long.',
      'The Hollow priests say they are only doing what the kings did. That is true. It is the best argument against it that I know.'] },
];
const bookById = (id) => BOOKS.find(b => b.id === id);

// ---------------------------------------------------------------- state
const fresh = () => ({ seen: {}, kills: {}, books: {}, met: {} });
let C = fresh();
const view = { sec: 'beasts', id: null };

export const counts = () => ({
  beasts: Object.keys(ENEMIES).filter(t => knowledge(t) > 0).length, beastTotal: Object.keys(ENEMIES).length,
  studied: Object.keys(ENEMIES).filter(studied).length,
  books: BOOKS.filter(b => C.books[b.id]).length, bookTotal: BOOKS.length,
  met: Object.keys(C.met).length, peopleTotal: new Set([...Object.keys(PEOPLE), ...Object.keys(C.met)]).size,
  places: Object.keys(LOCATIONS).filter(k => G.flags.discovered[k]).length, placeTotal: Object.keys(LOCATIONS).length,
});

function sight(type) {
  if (C.seen[type] || !ENEMIES[type]) return;
  C.seen[type] = true;
  notify(`Codex: ${ENEMIES[type].name} added to the bestiary`, 'quest');
}
on('kill', (e) => {
  if (!ENEMIES[e.type]) return;
  const before = knowledge(e.type); C.seen[e.type] = true; C.kills[e.type] = (C.kills[e.type] || 0) + 1;
  const after = knowledge(e.type);
  if (after === before) return;
  if (after >= 4) { notify(`Codex: ${ENEMIES[e.type].name} fully studied. +5% damage against it`, 'gold'); sfx.skill(); emit('studied', e.type); }
  else notify(`Codex: you learn more about the ${ENEMIES[e.type].name}`, 'quest');
});
// first sightings: anything hunting you, or close enough to get a good look at
let sightT = 0;
on('tick', (dt) => {
  sightT -= dt; if (sightT > 0) return; sightT = 0.5;
  const P = G.player;
  for (const e of G.enemies) {
    if (e.dead || C.seen[e.type]) continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
    if (d2 < 30 * 30 || (e.state === 'chase' && d2 < 70 * 70)) sight(e.type);
  }
});
// people: whoever's name is on the dialogue panel when a conversation opens
let lastUi = null;
on('frame', () => {
  if (G.ui === lastUi) return; lastUi = G.ui;
  if (G.ui !== 'dialogue') return;
  const sp = document.querySelector('#panel .speaker'), name = sp && sp.textContent;
  const n = name && G.npcs.find(x => x.name === name);
  if (n && !C.met[n.id]) { C.met[n.id] = true; emit('met', n.id); }
});

// ---------------------------------------------------------------- books in the world
const stands = [];   // { book, g, glint, it }
registerPlace((scene) => {
  const wood = mat(0x5a4632, { roughness: 0.95 }), page = mat(0xe8dcc0, { roughness: 0.9 }), gold = mat(0xffd36a, { basic: true, glow: 2.2 });
  const stumpG = new THREE.CylinderGeometry(0.3, 0.36, 0.8, 8), coverG = new THREE.BoxGeometry(0.46, 0.1, 0.34), pageG = new THREE.BoxGeometry(0.42, 0.07, 0.3), glintG = new THREE.OctahedronGeometry(0.07);
  for (const b of BOOKS) {
    // nudge the stand off walls, rocks and water
    let [x, z] = b.at;
    for (let i = 0; i < 40 && (pointBlocked(x, ground(x, z) + 0.5, z) || ground(x, z) < 0.5); i++) { const a = i * 2.4, r = 0.8 + i * 0.25; x = b.at[0] + Math.cos(a) * r; z = b.at[1] + Math.sin(a) * r; }
    const y = ground(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = (x * 7 + z * 3) % 6.28;
    const stump = new THREE.Mesh(stumpG, wood); stump.position.y = 0.4; stump.castShadow = true; stump.receiveShadow = true; g.add(stump);
    const cover = new THREE.Mesh(coverG, mat(b.col, { roughness: 0.7 })); cover.position.y = 0.86; cover.rotation.y = 0.35; cover.castShadow = true; g.add(cover);
    const pages = new THREE.Mesh(pageG, page); pages.position.set(0.012, 0.86, 0); pages.rotation.y = 0.35; g.add(pages);
    const glint = new THREE.Mesh(glintG, gold); glint.position.y = 1.25; g.add(glint);
    scene.add(g); addCircle(x, z, 0.38, 1);
    const st = { book: b, g, glint, pos: new THREE.Vector3(x, y, z) };
    st.it = { kind: 'custom', book: b.id, pos: st.pos, range: 2.4, label: `Read "${b.title}"`, act: () => readBook(b.id) };
    stands.push(st);
  }
});
// The core clears every 'custom' interactable on new game and load, so the stands are put back afterwards.
function placeBooks() {
  for (const st of stands) { if (!G.interactables.includes(st.it)) G.interactables.push(st.it); st.glint.visible = !C.books[st.book.id]; }
}
on('tick', () => { const t = performance.now() * 0.002; for (const st of stands) if (st.glint.visible) { st.glint.rotation.y = t; st.glint.position.y = 1.25 + Math.sin(t * 1.3 + st.pos.x) * 0.05; } });
export function readBook(id) {
  const b = bookById(id); if (!b) return;
  if (!C.books[id]) {
    C.books[id] = true; sfx.quest();
    const c = counts(); notify(`Codex: "${b.title}" (${c.books}/${c.bookTotal} writings found)`, 'quest');
    emit('bookRead', id);
    for (const st of stands) if (st.book.id === id) st.glint.visible = false;
  }
  view.sec = 'books'; view.id = id;
  if (G.ui === 'journal') refreshPanel(); else openJournal('codex');
}

// ---------------------------------------------------------------- journal tab
const bar = (frac) => `<div class="xpbar"><div style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%"></div></div>`;
function listHTML() {
  let h = '';
  const item = (id, label, right, col, known = true) => `<button class="skill ${view.id === id ? 'on' : ''} ${known ? '' : 'unk'}" ${known ? `data-act="cxSel" data-arg="${esc(id)}"` : 'disabled'} style="--c:${col}"><span class="sn">${known ? esc(label) : '? ? ?'}</span><span class="sl">${right}</span></button>`;
  if (view.sec === 'beasts') {
    for (const f in FAMILIES) {
      const types = Object.keys(ENEMIES).filter(t => familyOf(t) === f); if (!types.length) continue;
      h += `<div class="cxgrp">${FAMILIES[f].name}</div>`;
      for (const t of types) { const k = knowledge(t); h += item(t, ENEMIES[t].name, k >= 4 ? '✦' : k ? `${k}/4` : '', FAMILIES[f].color, k > 0); }
    }
  } else if (view.sec === 'places') {
    for (const k in LOCATIONS) h += item(k, LOCATIONS[k].name, G.flags.discovered[k] ? LOCATIONS[k].icon : '', '#b8b0a0', !!G.flags.discovered[k]);
  } else if (view.sec === 'people') {
    const ids = [...new Set([...Object.keys(PEOPLE), ...Object.keys(C.met)])];
    for (const id of ids) h += item(id, npcName(id), '', '#c08ad8', !!C.met[id]);
  } else {
    for (const b of BOOKS) h += item(b.id, b.title, '', '#d9a35a', !!C.books[b.id]);
  }
  return h;
}
function pageHTML() {
  const id = view.id;
  if (view.sec === 'beasts' && ENEMIES[id] && knowledge(id) > 0) {
    const d = ENEMIES[id], en = beastEntry(id), k = knowledge(id), kills = C.kills[id] || 0, fam = FAMILIES[en.family];
    const next = d.boss ? (k < 4 ? 'Defeat it to learn the rest.' : '') : k < 4 ? `${STEPS[k - 1] - kills} more kill${STEPS[k - 1] - kills === 1 ? '' : 's'} to learn more.` : '';
    return `<div class="cxttl" style="color:${fam.color}">${esc(en.name)}${en.boss ? ' <span class="tag">NAMED</span>' : ''}</div>
      <div class="dim small">${fam.name} · slain <b class="gold">${kills}</b> · knowledge ${k}/4${k >= 4 ? ' · <span class="gold">studied: +5% damage against it</span>' : ''}</div>${bar(k / 4)}
      <p class="cxline">${esc(en.line)}</p>
      ${k >= 2 ? `<div class="stats"><span>Level <b>${d.lvl || 1}</b></span><span>Health <b>${d.hp}</b></span><span>Damage <b>${d.dmg}</b></span><span>Experience <b>${d.xp}</b></span></div>` : ''}
      ${k >= 3 ? `<h3>How it fights</h3><p>${esc(en.attacks)}</p><h3>Weaknesses</h3><p>${esc(en.weak)}</p>` : ''}
      ${k >= 4 ? `<h3>Lore</h3><p class="cxlore">${esc(en.lore)}</p>` : `<p class="dim small">${next}</p>`}`;
  }
  if (view.sec === 'places' && LOCATIONS[id] && G.flags.discovered[id]) {
    const L = LOCATIONS[id];
    return `<div class="cxttl">${L.icon} ${esc(L.name)}</div><p class="cxlore">${esc(PLACES[id] || `${L.name}. You have marked it on your map; nobody in Ashvale could tell you much more about it.`)}</p>`;
  }
  if (view.sec === 'people' && C.met[id]) {
    const p = PEOPLE[id] || { role: 'Someone you met on the road', text: 'You have spoken, and that is all you know so far.' };
    return `<div class="cxttl">${esc(npcName(id))}</div><div class="dim small">${esc(p.role)}</div><p class="cxlore">${esc(p.text)}</p>`;
  }
  if (view.sec === 'books' && bookById(id) && C.books[id]) {
    const b = bookById(id);
    return `<div class="cxbook"><div class="cxttl">${esc(b.title)}</div><div class="dim small">Found at ${esc(b.where)}</div>${b.text.map(p => `<p>${esc(p)}</p>`).join('')}</div>`;
  }
  const hint = { beasts: 'Creatures appear here once you have laid eyes on them. Fight them to learn their strength, their habits and their weaknesses. A creature you have fully studied takes 5% more damage from you.',
    places: 'Every place you discover is written up here.', people: 'The people you speak with are remembered here.',
    books: 'Books and loose pages lie on stumps and tables around the valley, marked by a small gold glint. Read one and its text is kept here.' }[view.sec];
  return `<p class="dim">${hint}</p>`;
}
function codexHTML() {
  const c = counts();
  const secs = [['beasts', 'Bestiary', `${c.beasts}/${c.beastTotal}`], ['places', 'Places', `${c.places}/${c.placeTotal}`], ['people', 'People', `${c.met}/${c.peopleTotal}`], ['books', 'Writings', `${c.books}/${c.bookTotal}`]];
  return `<div class="cxnav">${secs.map(([id, n, k]) => `<button class="${view.sec === id ? 'on' : ''}" data-act="cxSec" data-arg="${id}">${n} <small>${k}</small></button>`).join('')}</div>
    <div class="skwrap cx"><div class="sklist">${listHTML()}</div><div class="cxpage">${pageHTML()}</div></div>`;
}
registerTab({ id: 'codex', label: 'Codex', key: 'L', html: codexHTML });
registerAction('cxSec', (s) => { view.sec = s; view.id = null; refreshPanel(); });
registerAction('cxSel', (id) => { view.id = id; refreshPanel(); });

// ---------------------------------------------------------------- persistence
on('save', (d) => { d.codex = C; });
on('load', (d) => {
  C = Object.assign(fresh(), d.codex ? JSON.parse(JSON.stringify(d.codex)) : null);
  // an old save knows which named foes are dead: credit those pages in full
  for (const t in ENEMIES) { const u = ENEMIES[t].unique; if (u && G.flags.killed[u] && !C.kills[t]) { C.kills[t] = 1; C.seen[t] = true; } }
  placeBooks();
});
on('newGame', () => { C = fresh(); placeBooks(); });

export const codex = { get state() { return C; }, knowledge, studied, counts, readBook, familyOf, BOOKS, stands, view, FAMILIES };
(G.prog || (G.prog = {})).codex = codex;
