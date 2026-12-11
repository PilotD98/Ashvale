// Depth for the people of the valley: a "Talk a while" branch for every NPC (themselves, the place,
// rumours that point at real things to do, and what they make of the player's deeds), and short barks
// called out as the player walks past. All of it is driven by the tables below.
import { G } from './state.js';
import { renownRank } from './data.js';
import { on, registerSideWork } from './ext.js';
import { node, bye } from './logic.js';
import { notify } from './ui.js';
import { SF, stageOf, isDone, dragonDead } from './story-data.js';

const killed = (u) => !!G.flags.killed[u];
const ending = () => SF().ending || '';
const endSide = (s) => ending().startsWith(s);
const kept = () => ending().endsWith('kept');
const out = (q) => SF().out[q];
const rank = () => renownRank(G.flags.renown || 0);
const famed = () => (G.flags.renown || 0) >= 5;
const thane = () => (G.flags.renown || 0) >= 14;
const notStarted = (q) => !G.quests[q];
const night = () => G.time >= 20 || G.time < 5;
const dawn = () => G.time >= 5 && G.time < 8;
// G.weather belongs to the weather module, if there is one; it may be a string or an object
const weather = () => { const w = G.weather; return String(!w ? '' : typeof w === 'string' ? w : w.kind || w.type || w.id || w.name || '').toLowerCase(); };
const wet = () => /rain|storm|thunder|drizzle/.test(weather());
const snowing = () => /snow|blizzard/.test(weather());
const foggy = () => /fog|mist/.test(weather());

// react: first match opens the conversation. rumours: cycled, skipping any whose `when` is false.
const LORE = {
  maren: {
    hello: 'Sit, if you have the time. Elders are meant to be listened to, and it happens so seldom.',
    self: ['I was nine when they made my mother elder and twenty-six when they made me. I have buried everyone who voted for me. That is what an elder is, child: the one left holding the keys.',
      'I had a sister once. We do not speak of her in Ashvale. Perhaps we ought to.'],
    place: ['Ashvale began as a charcoal camp. The wall went up the winter the wolves took nine children; my grandmother cut the first post. Every family here has a post in that wall with a name carved on the inside, where the weather cannot reach it.'],
    rumours: [
      { t: 'The bell at Saint Edda\'s has been heard at night, out west past Silverpine Lake. No one has kept that chapel since Osric left it.', when: () => notStarted('hollow') },
      { t: 'Fishermen will not go to the east shore of Silverpine Lake after dark. They say a grey woman stands in the shallows. I... would rather you did not go looking.', when: () => notStarted('ghost') },
      { t: 'There is a second Word Wall at Stormcall Shrine, far to the north-west. The songs say a Voice that knows two Words can break more than bones.' },
      { t: 'The reeve pins bounties by the well. It is honest work, and Ashvale remembers who does it.' },
      { t: 'On the western plateau, beyond the barrow, there is a ring of nine stones older than the barrow itself. My mother called them the Crownstones and would not say why.' },
    ],
    react: [
      { when: () => endSide('osric'), t: 'I lit the candle for Osric at the well, as I said I would. Three people asked who it was for. I told them: a beekeeper.' },
      { when: () => endSide('veyra'), t: 'The barrow is quiet. I walked out to it yesterday, alone, for the first time since I was a girl. Nothing stirred. I do not know how to thank you for a silence.' },
      { when: () => out('ghost') === 'public', t: 'I said it at the well, in front of all of them. Some would not look at me. Old Hilde took my hand. It is strange, child: I feel lighter and I do not think I deserve to.' },
      { when: () => out('ghost') === 'private', t: 'You kept my shame for me. I have not decided whether that was a kindness.' },
      { when: () => thane(), t: 'Thane. I never thought to say that word to a living person. Ashvale has not had one in my lifetime.' },
      { when: () => dragonDead(), t: 'Children here play at dragonslaying now. They argue over who gets to be you.' },
      { when: () => killed('hakon'), t: 'With Hakon dead the south road is only dangerous, not hopeless. That is an improvement.' },
    ],
    barks: ['Walk carefully, child.', { t: 'The cups were on the floor again this morning.', when: () => stageOf('hollow') >= 0 && !isDone('hollow') }, { t: 'A quiet night. I had forgotten what those were.', when: () => endSide('veyra') && night() }],
  },
  torvald: {
    hello: 'Hm. You want talk, not pelts? Make it short. The light is going.',
    self: ['Hunted this valley forty years. My brother Arne and I had the cabin out east. Then Frostmaw took his arm and the drink took the rest. I do not go out there now.',
      'I took the boy Leif on when his father drowned. Good eyes. Soft heart. One of those will get him killed and I have not worked out which.'],
    place: ['Game is thin close to the wall and thick where it is dangerous. East for bear. North slopes for dire wolf, if you are tired of living. The fen has nothing a man can eat.'],
    rumours: [
      { t: 'There is a dire wolf working the ground north-east of the Guardian Stones. One eye, grey as ash. Leif and I have a wager on her pelt.', when: () => notStarted('wager') },
      { t: 'Wolf packs hunt whoever walks alone out there. You will hear them before you see them. Put your back to a rock.' },
      { t: 'Saw a star come down over the hills last month. Sky-iron. Brenna would give her teeth for it.' },
      { t: 'Someone has been sleeping rough in the hollow north of Greywatch, off the south road. Careful fire, banked low. A soldier\'s fire.', when: () => notStarted('deserter') },
    ],
    react: [
      { when: () => out('feud') === 'reconciled', t: 'I shook that miner\'s hand. Do not tell anyone I enjoyed the ale.' },
      { when: () => out('feud') === 'eloped', t: 'The boy has gone to live in my brother\'s cabin with the miner\'s girl. I should be angrier. Arne would have laughed himself sick.' },
      { when: () => out('wager') === 'spared', t: 'You let her go. Forty years I have set iron for wolves and you have made me feel it. ...I took the rest of the traps up.' },
      { when: () => dragonDead(), t: 'A dragon. I have tracked bear my whole life and you walk in and kill a dragon. I am not bitter. Much.' },
      { when: () => isDone('bigGame'), t: 'I hung Frostmaw\'s hide in the long house. Arne\'s widow came and stood under it for an hour.' },
      { when: () => famed(), t: `They call you ${rank()} now. I call you someone who still walks too loud.` },
    ],
    barks: ['Wind is from the north. Good tracking.', { t: 'Wet ground holds a print. Go and look.', when: wet }, { t: 'Up before the birds. Good.', when: dawn }, { t: 'Hides are curing. Do not lean on the rack.' }],
  },
  brenna: {
    hello: 'If you are going to stand there, stand out of the sparks.',
    self: ['My mother had this forge and her mother before her. The men in my family die young and the women get strong arms. I am not complaining.',
      'Mother made something for the hermit Osric once, when I was small. Would not let me watch and would not say what. She burned her apron afterwards.'],
    place: ['Ashvale iron comes from Stormcrag, when it comes. Bog iron from the fen is rubbish: it rusts if you look at it. If you want something that holds an edge, bring me ore from the mine or sky-iron from a fallen star.'],
    rumours: [
      { t: 'A woman has been leaning on the inn door all week with a cudgel and a ledger. Gunnar goes grey every time she smiles.', when: () => notStarted('debt') },
      { t: 'Halvard in Brindleford sells a good blade, I will give him that. Never says where he learned the trade, or where the coin to start came from.', when: () => notStarted('splitMap') },
      { t: 'Elites out in the wilds carry runes. Hilde can set them, once she remembers how.' },
      { t: 'They found Ysolde\'s carter dead by the well. Rolf has a blanket over him and a face like a shut door.', when: () => notStarted('murder') && G.player.level >= 2 },
    ],
    react: [
      { when: () => endSide('osric'), t: 'So that is what my mother made for him. A cage. And I made the second. I think I will keep the apron, all the same.' },
      { when: () => out('lastPage') === 'burned' || out('lastPage') === 'read', t: 'That book burned blue and it screamed. I have had to re-lay the hearth. Worth it.' },
      { when: () => dragonDead(), t: 'Dragonbone. I have been trying to work the splinters you left. It laughs at my files.' },
      { when: () => killed('chief'), t: 'Varg is dead and I have my mother\'s amulet. Some weeks are better than others.' },
    ],
    barks: ['Mind the sparks.', 'Edge needs oiling. I can see it from here.', { t: 'Rain in the quench trough again.', when: wet }, { t: 'Forge is the only warm place in the village today.', when: snowing }],
  },
  hilde: {
    hello: 'Come and sit by the pot, dearie. Not that pot. That one is not soup.',
    self: ['I was a hedge-witch\'s girl before I was a hedge-witch. Seventy winters. I have set bones, birthed half this village and cursed only two people, and one of them deserved it.',
      'I had it in mind to marry Osric once, when he still kept the chapel. He chose his saint. More fool him; the saint never made him porridge.'],
    place: ['This valley has a floor, dearie, and something under the floor. My mother knew it. You can tell by where the frostbloom grows: it likes cold coming up from below, not down from the sky.'],
    rumours: [
      { t: 'Osric\'s bees went through the village in a rope, heading east. Bees do not leave in autumn unless something is wrong with the ground.', when: () => notStarted('hollow') },
      { t: 'Sister Ylva over in Brindleford has lost a child. The chapel foundling, Tove. Followed the pretty lights toward the fen, they say.', when: () => notStarted('lostChild') },
      { t: 'The dead get up on dark nights, out in the open. Do not be caught far from a wall after sundown unless you mean to be.' },
      { t: 'They say the well in Brindleford cries at night. Wells do not cry, dearie. Something in them does.', when: () => notStarted('well') },
      { t: 'There are three stones east of here that give a blessing. Folk treat them like a wishing well. They are older than wishing.' },
    ],
    react: [
      { when: () => endSide('veyra'), t: 'I brewed that draught and I will answer for it. But the frostbloom by the lake has stopped coming up cold. Whatever was under the floor is gone, dearie.' },
      { when: () => endSide('osric'), t: 'He stepped on the stone, did he. Stubborn old goat. I took honey up to the cairn. The bees were there before me.' },
      { when: () => out('lastPage') === 'bound', t: 'It sits on the shelf in its linen and it says nothing at all. I had forgotten what my own thoughts sounded like.' },
      { when: () => out('lastPage') === 'burned', t: 'I slept nine hours. Nine! I woke up and did not know what year it was. Bless you and bless Brenna\'s forge.' },
      { when: () => killed('necro'), t: 'Morvath was a clever boy once. Came to me for wart charms. You never can tell.' },
      { when: () => dragonDead(), t: 'I saw it fall from my doorstep, dearie. Dropped a whole pan of tallow.' },
    ],
    barks: ['Mind the cat, dearie.', { t: 'My knee says rain. My knee is never wrong.', when: () => !wet() }, { t: 'Told you. The knee.', when: wet }, { t: 'You should be abed, dearie. So should I.', when: night }, { t: 'Fog like this, you could lose your own feet.', when: foggy }],
  },
  ysolde: {
    hello: 'Talk is free. Everything else has a price on it, and the price is fair.',
    self: ['My father carried salt over the pass on his back. I carry it in wagons. My daughter, if I ever stop long enough to have one, will carry it in ships.',
      'I keep one ledger and I keep it straight. Anyone who says otherwise can come and count the sacks.'],
    place: ['Ashvale buys iron and sells hides. Brindleford buys hides and sells iron. I stand in the middle and take a tenth for the standing. It is the only honest way to get rich.'],
    rumours: [
      { t: 'A peddler works the roads with runes and sky-iron. He undercuts me and I cannot even find him to complain.' },
      { t: 'Halvard thinks my weights are short. He has been asking questions in Brindleford. Let him ask.', when: () => notStarted('ledger') },
      { t: 'My carter Bjarni came back on foot from the wagon, shaking. Something on his mind besides bandits, I thought.', when: () => notStarted('murder') },
      { t: 'Bandits spring out on the roads. If you see a wagon wheel in the ditch, somebody did not look behind them.' },
    ],
    react: [
      { when: () => out('ledger') === 'truth', t: 'Halvard sent a cask of Brindleford brown and a note that said only "Hm." From him that is a love letter.' },
      { when: () => out('ledger') === 'blamed', t: 'Brindleford will not take my wagons. Someone carried a book to Halvard. I wonder who.' },
      { when: () => out('ledger') === 'buried', t: 'What book? There was never a book. Prices are the same for you as for anyone, which is to say: slightly better.' },
      { when: () => out('murder') === 'solved', t: 'Bjarni sold my road to Redfang. I trusted him with the strongbox. I am more angry at being a poor judge than at being robbed.' },
      { when: () => dragonDead(), t: 'Dragonslayer. Do you know what a dragon scale fetches in the south? No. Do not tell me you left them on the mountain.' },
      { when: () => killed('hakon'), t: 'Hakon is dead and my wagons go south again. I have named a mule after you. It is a compliment.' },
    ],
    barks: ['Fresh in from Brindleford. Nearly all of it.', 'Pelts? I am buying.', { t: 'Rain ruins salt. Buy now.', when: wet }, { t: 'I am shut. ...For you, I am nearly shut.', when: night }],
  },
  gunnar: {
    hello: 'Pull up a stool! Talk is the one thing in here I do not water.',
    self: ['I was going to be a soldier. Got as far as the Greywatch gate, saw how early they got up, and came home to pour ale instead. Best retreat of my life.',
      'My Sigrid ran this place until the fever. I keep it the way she had it. The stag over the door was her joke: it is not sleeping, it is drunk.'],
    place: ['Everybody comes through the Stag. Miners, hunters, the odd fellow who pays in coin from places that do not exist any more. I hear it all and forget half, which is why people still talk to me.'],
    rumours: [
      { t: 'I won a scrap of an old hide map at dice off a Redfang man. A third of one, anyway. Ask me about it, if you like treasure and disappointment.', when: () => notStarted('splitMap') },
      { t: 'There is a woman at my door about a debt. I would rather talk about anything else. ...Ask me about the debt.', when: () => notStarted('debt') },
      { t: 'A carter told me there are purple fires in a hollow of thorns between the fen and Greywatch. He did not stop to warm his hands.' },
      { t: 'Young Leif has been mooning about the gate with a letter in his shirt. Brindleford girl, I would wager.', when: () => notStarted('feud') },
      { t: 'They say an old hermit lives on the north moor past the Guardian Stones. Kept the chapel once. Does not like visitors, so naturally everyone wants to visit.' },
      { t: 'A champion beast is loose somewhere, the board says. There is always one. Pays well if you live.' },
    ],
    react: [
      { when: () => out('debt') === 'paid', t: 'You paid it. With your own coin. Sigrid would have married you on the spot and I would have let her. Your bed is made, always.' },
      { when: () => out('debt') === 'outwitted', t: 'Paid twice! Thirty years I have been paying that man twice! Bera drinks here now. She tips. I cannot get used to it.' },
      { when: () => out('debt') === 'fought', t: 'I had to mop the yard. But the note is torn up, so I mopped it whistling.' },
      { when: () => !!ending(), t: 'People keep buying you drinks you are not here to drink. I have been keeping a tally. You are owed forty-one.' },
      { when: () => dragonDead(), t: 'I have renamed the strong ale. It is called Dragonslayer now and it costs a penny more.' },
      { when: () => thane(), t: 'A Thane, in my inn! I would bow, but my back went in the spring.' },
    ],
    barks: ['Mead is warm!', { t: 'Come in out of the wet!', when: wet }, { t: 'Last orders was an hour ago. Sit down anyway.', when: night }, { t: 'Morning! Porridge is on.', when: dawn }, { t: 'Forty-one drinks, I make it.', when: () => !!ending() }],
  },
  rolf: {
    hello: 'Speak. I have a wall to walk.',
    self: ['Twenty years under arms. Six at Greywatch, before the garrison was pulled out and Hakon walked in. I knew him. He was a good sergeant. That is the worst of it.',
      'I have eleven men and a wall built by charcoal burners. I do not sleep much.'],
    place: ['Three roads meet at our well and I can watch one and a half of them. The south road is the one that matters. Whoever holds Greywatch holds the valley\'s throat.'],
    rumours: [
      { t: 'There is a man dead by the well and I do not think a stranger did it. If you have a head for questions, I have work.', when: () => notStarted('murder') && G.player.level >= 2 },
      { t: 'One of Hakon\'s lieutenants has gone missing from Greywatch. Deserted, or dead in a ditch. If she is alive she knows things I want to know.', when: () => notStarted('deserter') },
      { t: 'Bounties are on the board by the well. Do enough of them and the garrison will know your name.' },
      { t: 'Patrol reports hooded folk on the fen track at night, heading for the thorn hollow south of the watchtower. Not bandits. Bandits talk.' },
    ],
    react: [
      { when: () => out('murder') === 'solved', t: 'Skarn is dead and a carter is buried with his name clean enough. You asked better questions than I did.' },
      { when: () => out('murder') === 'leif' || out('murder') === 'bera', t: 'I held the one you named for a night and had to open the door in the morning. Nothing stuck. Somewhere a murderer is laughing at us both.' },
      { when: () => out('deserter') === 'vouched', t: 'Dagny keeps the night watch. She is better at it than any man I have. I still count the spoons.' },
      { when: () => out('deserter') === 'turnedIn', t: 'She is in the lock-up at Brindleford awaiting the reeve. She asked if it was you. I said yes. She nodded.' },
      { when: () => !!ending(), t: 'I am told there was a war under my feet and I slept through it. Next time, wake me.' },
      { when: () => killed('hakon'), t: 'I drank to Hakon the sergeant the night you killed Hakon the warlord. A man can be both.' },
      { when: () => dragonDead(), t: 'My men salute you now. I did not order it.' },
      { when: () => famed(), t: `${rank()}. The title is earned. Do not let it make you slow.` },
    ],
    barks: ['Gate stays shut after dark.', { t: 'Watch yourself. It is a black night.', when: night }, { t: 'Cannot see the tree line in this.', when: foggy }, 'All quiet. I do not trust it.'],
  },
  eirik: {
    hello: 'You want a story? I have dust in my throat. Stories come out gravel.',
    self: ['Born in the pit cottages, like my father. He was foreman at Stormcrag for thirty years. I am foreman of whatever is left.',
      'I have one daughter, Ingrid, and she has more sense than me and her mother put together. Which is why I worry when she goes quiet.'],
    place: ['Brindleford sits on the best iron in the north. Ashvale folk think we are all soot and grudges. We think they are all sheep and sermons. We are both about half right.'],
    rumours: [
      { t: 'The well cries at night. Halvard says it is wind in the old adit. Halvard has never been down an adit.', when: () => notStarted('well') },
      { t: 'That hunter in Ashvale, Torvald, sets his iron traps on my timber road. Lamed a pit pony. I have not forgotten it.', when: () => !isDone('feud') },
      { t: 'There is an old cairn on the crown of the south hill, past Redfang. Lads say there is a strongbox under it. Lads say a lot.', when: () => !isDone('splitMap') },
      { t: 'The board by the green has work for anyone with a sword. Pays better than digging.' },
    ],
    react: [
      { when: () => out('feud') === 'reconciled', t: 'Torvald the hunter sent a haunch of venison and I sent back a set of trap-jaws with the springs filed safe. That is as near as either of us gets to poetry.' },
      { when: () => out('feud') === 'eloped', t: 'She has gone to the cabin on the east road with that hunter\'s boy. Left a note on an ore tally. ...It was a good note.' },
      { when: () => out('feud') === 'betrayed', t: 'You did right to tell me. She does not speak to me now, but she is under my roof. ...It is very quiet under my roof.' },
      { when: () => isDone('claim'), t: 'The seam is open and the carts are running. I would name a shaft after you but the men are superstitious.' },
      { when: () => dragonDead(), t: 'The whole pit felt it when the dragon came down. Props groaned. I thought the hill was coming in.' },
    ],
    barks: ['Mind the cart ruts.', { t: 'Good pit weather. It is all pit weather down there.', when: wet }, 'Iron is up a penny.', { t: 'Ingrid? Has anyone seen Ingrid?', when: () => out('feud') === 'eloped' }],
  },
  ylva: {
    hello: 'You may talk while I roll bandages. You may also roll bandages.',
    self: ['I came to the chapel at fourteen with a fever and never left. The old Sister said the saint keeps what she heals. I think the saint merely needed someone to do the washing.',
      'I do not hold with the walking dead, with necromancers, or with people who say "it is only a scratch". All three end the same way.'],
    place: ['Saint Edda had two chapels in this valley. This one, and the one in the western woods that Osric let fall down. Ours has a roof, mostly. Theirs had a bell worth more than our whole village.'],
    rumours: [
      { t: 'Tove has not come home. She is seven and she followed the lights toward Mirefen. I cannot leave the sick. Ask me about her, if you will go.', when: () => notStarted('lostChild') },
      { t: 'Something weeps in the village well at night. I have blessed it twice. It went on weeping.', when: () => notStarted('well') },
      { t: 'Mireshroom grows back in a few days. If you pass the fen, fill your pockets: I can brew with it.' },
      { t: 'Old Hilde of Ashvale has a book she should not have. I can smell it on her letters.', when: () => isDone('mireLights') && notStarted('lastPage') },
    ],
    react: [
      { when: () => out('lostChild') === 'released', t: 'Tove says the Grey Man saluted and sat down and went to sleep. I have preached against the dead all my life. I said a prayer for that one.' },
      { when: () => out('lostChild') === 'slain', t: 'Tove wakes crying for her soldier. You did what I asked. I am not certain any more that I asked rightly.' },
      { when: () => out('well') === 'ylva', t: 'Joren sweeps badly and prays worse. But he has stopped flinching when the door opens.' },
      { when: () => out('splitMap') === 'mended', t: 'Halvard has paid for the whole roof and told me why. I gave him a penance. He thanked me. Men are strange.' },
      { when: () => endSide('veyra'), t: 'I have not been called to a single haunting in a fortnight. I hardly know what to do with my evenings.' },
      { when: () => endSide('osric'), t: 'They say Osric is gone. He was a poor keeper of a chapel and, it seems, a good keeper of something else.' },
      { when: () => dragonDead(), t: 'I treated four people for dragon-fright the week it fell. Mostly they wanted to talk about you.' },
    ],
    barks: ['You are limping. Come in later.', { t: 'Cover your head in this. I am short of fever-bark.', when: wet }, 'Wash your hands.', { t: 'Tove, do not run with... oh. It is you.', when: () => isDone('lostChild') }],
  },
  halvard: {
    hello: 'Kit first, talk second. ...Your kit is in order. Talk.',
    self: ['Thirty years a quartermaster. A soldier with a bad blade dies; a soldier with a good one might not. I decided early which kind I would hand out.',
      'Where I served before? South. It was a long time ago and the regiment is disbanded. Why do you ask?'],
    place: ['Brindleford had no armoury before me. Men went up to the pit with picks and came back on shutters when the bandits called. I put steel in their hands. I consider the account... nearly settled.'],
    rumours: [
      { t: 'The trader Ysolde in Ashvale sends short weight. I have suspected it two seasons. I would pay to see her book.', when: () => notStarted('ledger') },
      { t: 'There is a Redfang brat hiding somewhere in this village; bread goes missing. Find him and I will see he is marched off.', when: () => notStarted('well') },
      { t: 'Marauders from Greywatch wear plate. Do not try to hold a shield against their big swings. Step out or turn it at the last instant.' },
      { t: 'A falling star means sky-iron. If you see one come down, run toward it, not away.' },
    ],
    react: [
      { when: () => out('splitMap') === 'kept', t: 'You hold a thing over me and have never once leaned on it. I notice. Oathkeeper is in good hands.' },
      { when: () => out('splitMap') === 'paid', t: 'You have been paid. We need not speak of it again.' },
      { when: () => out('splitMap') === 'mended', t: 'The chapel has a roof and I have a clean ledger, for the first time in thirty years. It cost me everything I had put by. Cheap.' },
      { when: () => out('ledger') === 'truth', t: 'I sent Ysolde a cask. I do not apologise in words. Words are not my trade.' },
      { when: () => killed('hakon'), t: 'Hakon carried a nightsteel blade. I see you have it. Keep the fuller clean; that steel pits.' },
      { when: () => dragonDead(), t: 'Dragonbone and dragonscale. I have handled every arm made in the north and I have never seen their like. May I? ...Thank you.' },
    ],
    barks: ['Strap is loose. Left side.', 'Blade wants a stone.', { t: 'Rust weather. Oil everything.', when: wet }, { t: 'Armoury is shut. Knock if it is urgent.', when: night }],
  },
  peddler: {
    hello: 'A customer who wants conversation! Rarer than sky-iron. Go on.',
    self: ['I walk the whole valley twice a season, and the next valley, and the one after. I have no house. I have a very good pair of boots.'],
    place: ['Your valley hums, did you know? Stand still on the western plateau and you feel it in your teeth. I do not camp there.'],
    rumours: [
      { t: 'I sold a lead token to a hooded fellow near Greywatch once. Stamped with a root. He paid double not to be asked why.' },
      { t: 'Stars fall often here. More than anywhere I walk. Something under your hills pulls at them, I think.' },
      { t: 'A wolf with one eye watched me eat my supper north-east of the three stones. Did not come closer. Did not leave.', when: () => notStarted('wager') },
    ],
    react: [
      { when: () => !!ending(), t: 'The hum has stopped. Or changed. I walked the plateau yesterday and my teeth were quiet. What did you people do?' },
      { when: () => dragonDead(), t: 'They are selling "genuine dragon teeth" three valleys over. Sheep, mostly.' },
    ],
    barks: ['Runes! Elixirs! Reasonable!'],
  },
  osric: {
    hello: 'You want to talk. Nobody walks up here to talk. Sit, then, and do not touch the slates.',
    self: ['I kept Saint Edda\'s chapel for thirty years and her secret for fifty. The bees were the better company. They do not ask what the bell is for.',
      'Hilde would have had me, once. I chose the Ward. I have had a long time on this moor to do the sum again, and it comes out the same, and I hate it.'],
    place: ['The moor is the lid of the valley. Nothing grows tall up here because nothing wants to put roots down. Clever plants.'],
    rumours: [
      { t: 'The Crownstones stand on the western plateau, past the barrow. Nine stones and a mound. If you ever see the mound open, do not go and look in.' },
      { t: 'The Word Walls are not monuments. They are the same sentence, cut twice, so that it cannot be forgotten. A Voice that knows it can shake what the Ward holds.' },
    ],
    react: [{ when: () => endSide('veyra'), t: 'Come to look at the last Warden? Look, then. There is not much to see.' }, { when: () => dragonDead(), t: 'Dragonslayer. Yes. I heard it come down. I have been listening to what woke up since.' }],
    barks: ['Mind the slates.', { t: 'Wind is in the east. The bees would have hated it.', when: () => true }],
  },
  veyra: {
    hello: 'Ask. I have spent my life being careful what I say. I am trying to stop.',
    self: ['I was born in the fen, in a house on stilts, to people who called themselves the Hollow because Aldric\'s line had nothing left inside it but waiting. Morvath taught me letters. I taught myself the rest.',
      'Morvath wanted to wear the crown. I held his books and nodded and wrote my own letters at night. I am not proud of how patient I was.'],
    place: ['The thorns of Thornwick grew by themselves, in one summer, the year the third lock began to slip. We only moved in.'],
    rumours: [{ t: 'Morvath\'s grimoire has a last page he never dared read. If the witch in Ashvale has it, tell her not to.' }],
    react: [{ when: () => kept(), t: 'You are still carrying the crown. It will ask you for something, one day, in your own voice. Say no.' }, { when: () => endSide('veyra'), t: 'I keep expecting to be afraid. It was the family trade. I do not know what to do with my hands.' }],
    barks: [{ t: 'The bell is sound. I checked.', when: () => endSide('veyra') }],
  },
  leif: {
    hello: 'Oh! Yes. I can talk. Torvald says I talk too much, so stop me.',
    self: ['My da drowned in Silverpine when I was ten. Torvald took me on. He has never once said a kind word and he has never once let me go hungry.',
      'I am the better shot. He knows it. He will die before he says it.'],
    place: ['Ashvale is small. Everyone knows where you were last night. That is the trouble with it.'],
    rumours: [{ t: 'There is a wolf north-east of the Stones that Torvald has been after for three winters. Ashtooth. I mean to have her first.', when: () => notStarted('wager') }, { t: 'Have you been to Brindleford? The foreman\'s daughter keeps the tally house. ...No reason.', when: () => notStarted('feud') }],
    react: [{ when: () => out('feud') === 'reconciled', t: 'Midsummer! We are to be wed at midsummer, and both of them are coming, and nobody is bringing an axe!' }, { when: () => out('feud') === 'eloped', t: 'The roof leaks and the bears look in at the window and I have never been so glad of anything.' }, { when: () => out('feud') === 'betrayed', t: 'I have nothing to say to you.' }, { when: () => out('murder') === 'leif', t: 'A night in Rolf\'s lock-up, on your word. I found the man dead and you named me for it.' }, { when: () => dragonDead(), t: 'Is it true you shouted it out of the sky? Torvald says that is not hunting. I say it is the best hunting I ever heard of.' }],
    barks: ['Torvald says walk quieter!', { t: 'Good light for shooting.', when: dawn }],
  },
  ingrid: {
    hello: 'I am counting ore. Talk slowly and I can do both.',
    self: ['I keep the tally for the pit: who dug what, who is owed what. Da thinks it is a clerk\'s job. It is the only job here where you find out who is lying.',
      'I am not staying in Brindleford for ever. I have told Da. He heard "for ever" and nothing else.'],
    place: ['Brindleford is three families who all remember what the other two did. It is restful, if you are a stone.'],
    rumours: [{ t: 'If you are going to Ashvale: there is a hunter\'s lad there called Leif. Tell him... no. If he has something to say, he can find a way to say it.', when: () => notStarted('feud') }, { t: 'Something is hiding in our well. Things go missing from sills: bread, a blanket. Ghosts do not take blankets.', when: () => notStarted('well') }],
    react: [{ when: () => out('feud') === 'reconciled', t: 'Da and Torvald spent a whole evening agreeing about the price of ale. I thought the sky would fall in.' }, { when: () => out('feud') === 'eloped', t: 'I miss my tally house. I do not miss being watched. Leif snores. It is a fair trade.' }, { when: () => out('feud') === 'betrayed', t: 'You carried my letter and then you carried tales. I hope he paid you well.' }],
    barks: ['Forty-two, forty-three... do not talk to me.', { t: 'Wet ore weighs heavy. Da will say I cheated.', when: wet }],
  },
  dagny: {
    hello: 'Keep your voice down and your hands where I can see them. ...Go on.',
    self: ['Eight years at Greywatch. Four under the old garrison, four under Hakon. The pay improved. Nothing else did.',
      'I did things on that roll that I will not say aloud. I know what I am asking you to carry.'],
    place: ['Greywatch was built facing north. Toward the valley, not away. Nobody ever asked what the garrison was meant to be watching.'],
    rumours: [{ t: 'Hakon took silver from hooded folk for leave to use the south road. A clerk came with it every dark of the moon and cut west before the keep.' }],
    react: [{ when: () => out('deserter') === 'vouched', t: 'Rolf has me mending the granary roof I burned. Every nail. He was right to.' }, { when: () => killed('hakon'), t: 'Hakon is dead. I thought I would feel more. He taught me to hold a line.' }],
    barks: [{ t: 'Gate is shut. All is well.', when: () => out('deserter') === 'vouched' && night() }, { t: 'Walk on. You did not see me.', when: () => out('deserter') !== 'vouched' }],
  },
  bera: {
    hello: 'I have a moment. I account for all my moments, so be worth this one.',
    self: ['I collect for the lenders of the south road. I do not set the sums. I carry the book, I carry the stick, and I have never once collected a penny that was not written down.',
      'My mother starved on a debt somebody forgot to cancel. I do not forget. Either way.'],
    place: ['Ashvale pays late and apologises. Brindleford pays on the day and curses you. I know which I prefer.'],
    rumours: [{ t: 'The dead carter owed me eighty. I have written it off. A debt does not follow a man into the ground; that is the lender\'s rule, not mine, and it is the only good one he has.', when: () => !isDone('murder') }],
    react: [{ when: () => out('debt') === 'outwitted', t: 'Paid twice. I have gone through the lender\'s whole book since. There are eleven more like it. He and I are going to have a conversation.' }, { when: () => out('debt') === 'fought', t: 'My jaw clicks when it rains now. Well struck.' }, { when: () => out('debt') === 'paid', t: 'Paid in full, by a stranger, without haggling. I have written "PAID" larger than usual.' }, { when: () => out('murder') === 'bera', t: 'You named me to the Captain. I break fingers, when I must. I have never killed a man over eighty gold. It would be poor arithmetic.' }],
    barks: ['Everything gets paid in the end.', { t: 'Rain. The ink will run.', when: wet }],
  },
  tove: {
    hello: 'Sister says not to talk to strangers. But you are not strange. You are only tall.',
    self: ['I am seven and three-quarters. I can read all the short words on the chapel wall.'],
    place: ['The fen has lights that are nice and ladies that are not. The Grey Man knows which is which.'],
    rumours: [{ t: 'There is a boy in the well. I gave him my crust. Do not tell.', when: () => !isDone('well') }],
    react: [{ when: () => out('lostChild') === 'released', t: 'The Grey Man is sleeping now. I put a flower on his shield.' }, { when: () => out('lostChild') === 'slain', t: 'You hurt the Grey Man. He was only standing.' }],
    barks: ['I can hop on one leg. Look!'],
  },
};

// ---------------------------------------------------------------- "Talk a while"
const rumourAt = {}, reactAt = {};
function nextOf(list, key, store) {
  const ok = list.filter(r => typeof r === 'string' || !r.when || r.when());
  if (!ok.length) return null;
  store[key] = ((store[key] ?? -1) + 1) % ok.length;
  const r = ok[store[key]];
  return typeof r === 'string' ? r : r.t;
}
// The option every NPC carries. `h` is the core's dialogue helper bundle.
export function talkAWhile(n, h) {
  const L = LORE[n.id];
  const open = () => {
    const first = (L.react || []).find(r => !r.when || r.when());
    return hub(first ? first.t : L.hello);
  };
  const hub = (text) => {
    const back = { label: 'Something else.', fn: () => hub(L.hello) };
    const pages = (lines, i) => node(n.name, lines[i], [...(i + 1 < lines.length ? [{ label: 'Go on.', fn: () => pages(lines, i + 1) }] : []), back, bye()]);
    const opts = [
      { label: 'Tell me about yourself.', fn: () => pages(L.self, 0) },
      { label: 'Tell me about this place.', fn: () => pages(L.place, 0) },
      { label: 'Heard any rumours?', fn: () => node(n.name, nextOf(L.rumours || [], n.id, rumourAt) || 'Nothing worth the breath. It has been quiet, for once.', [{ label: 'Anything else?', fn: () => hub(L.hello).options[2].fn() }, back, bye()]) },
    ];
    if ((L.react || []).filter(r => !r.when || r.when()).length > 1) opts.push({ label: 'What do you make of all that has happened?', fn: () => node(n.name, nextOf(L.react, n.id, reactAt), [{ label: 'And besides that?', fn: () => hub(L.hello).options[3].fn() }, back, bye()]) });
    opts.push({ label: 'Back', fn: () => h.dialogue(n) }, bye());
    return node(n.name, text, opts);
  };
  return { label: 'Talk a while.', fn: open };
}
// The people who were here before the story get the branch through side work; story NPCs add it themselves.
// Called last from story.js so that it sits below the quest options.
export function installTalk() {
  for (const id of ['maren', 'torvald', 'brenna', 'hilde', 'ysolde', 'gunnar', 'rolf', 'eirik', 'ylva', 'halvard', 'peddler'])
    registerSideWork(id, (n, h) => [talkAWhile(n, h)]);
}

// ---------------------------------------------------------------- barks
// A short line called out when the player walks up to someone: at most one every 20 seconds, and each
// person waits a good while before speaking again.
const BARK_GAP = 20, BARK_EACH = 80;
let barkT = 6, scanT = 0;
const lastBark = {}, wasNear = {};
const shortName = (n) => n.name.split(/[ ,]/)[0] === 'Old' || n.name.split(' ')[0] === 'Elder' || n.name.split(' ')[0] === 'Captain' || n.name.split(' ')[0] === 'Sister' ? n.name.split(/[ ,]/)[1] : n.name.split(/[ ,]/)[0];
export function barkFor(n) {
  const L = LORE[n.id]; if (!L || !L.barks) return null;
  const ok = L.barks.filter(b => typeof b === 'string' || !b.when || b.when());
  if (!ok.length) return null;
  // a line with a condition (weather, hour, deeds) is preferred over a stock one
  const special = ok.filter(b => typeof b !== 'string');
  const pool = special.length && Math.random() < 0.7 ? special : ok;
  const b = pool[Math.floor(Math.random() * pool.length)];
  return typeof b === 'string' ? b : b.t;
}
on('newGame', () => { barkT = 6; for (const k in lastBark) delete lastBark[k]; for (const k in wasNear) delete wasNear[k]; });
on('tick', (dt) => {
  barkT -= dt; scanT -= dt;
  for (const k in lastBark) lastBark[k] -= dt;
  if (scanT > 0) return;
  scanT = 0.5;
  const P = G.player; if (P.dead) return;
  for (const n of G.npcs) {
    const near = Math.hypot(P.pos.x - n.pos.x, P.pos.z - n.pos.z) < 8;
    const came = near && !wasNear[n.id];
    wasNear[n.id] = near;
    if (!came || barkT > 0 || (lastBark[n.id] || 0) > 0) continue;
    if (G.enemies.some(e => !e.dead && e.state === 'chase' && e.pos.distanceTo(P.pos) < 40)) continue;
    const line = barkFor(n); if (!line) continue;
    notify(`${shortName(n)}: "${line}"`, 'bark');
    barkT = BARK_GAP; lastBark[n.id] = BARK_EACH;
  }
});
window.__storyLore = { LORE, barkFor, weather };
