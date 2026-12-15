# Ashvale: The Dragon of Frostspire

A first-person fantasy RPG in the spirit of Skyrim that runs entirely in the browser. You explore a wide valley, take quests from two settlements, work the bounty boards, run into ambushes and falling stars on the road, temper and enchant your gear, level up eight skills and their perk trees, learn a Shout, and hunt the dragon Vyrmathax.

![Villagers of Ashvale](docs/characters.png)

**Play:** https://pilotd98.github.io/Ashvale/


Saves are stored in each player's browser for your Pages address. The game needs a keyboard and mouse. Loading takes a few seconds while textures are generated.

Slow computer? Switch **Graphics: Low** on the title screen, or add `?quality=low` to the address.

## New in 3.1: The Living Valley

- **Sound**: a generative score that changes with place, time of day, combat, each delve and the arena; ambience for wind, rain, thunder, water, fire and night creatures; reworked effects and footsteps by surface. Music, ambience and effects each have a volume slider. Everything is synthesised in the browser.
- **Wildlife and town life**: deer, elk, rabbits, foxes, birds, fish, bats and fireflies; villagers who keep daily routines, shut up shop at night and patrol the road.
- **Companion and horse**: hire Runa Crowfoot outside the Sleeping Stag in Ashvale (150 gold); buy a mare from Asta at the Ashvale stable (350 gold). E mounts, X dismounts, H whistles for her.
- **Things to do**: fishing (G at the water's edge with a rod), cooking and resting at campfires, bedrolls, benches.
- **Interface**: minimap, a full map with zoom, pins and fog of war, rebindable keys, gamepad support, one-time hints, a quest tracker that follows the quests you pin, enemy and boss health bars, three save slots, photo mode (F9), lock-on (F), and interface size, colour-blind and reduced-motion options.
- Enemies now steer around walls and through doorways.

## New in 3.0: The King Under the Root

- **A second main questline**, "The King Under the Root": 15 stages in three acts, two choices that change the later stages, four endings and an epilogue. Start it with Elder Maren after the dragon falls, with Old Hilde at any time, or by finding Saint Edda's Chapel.
- **Eleven more side quests** with choices and more than one outcome, seven new characters, four new places, and a "Talk a while" branch and passing remarks for everyone in the valley.
- **Delves**: three instanced dungeons (Hollowmere Depths at the barrow, Stormcrag Deep at the mine, the Hollow Sanctum at Blackroot Circle) on Normal, Heroic and Mythic, with boss mechanics, run timers and best times. **The Proving Ground** at Greywatch Keep is an endless wave arena with a boon to choose between waves.
- **Deeds** (key O): 81 achievements with titles and rewards, plus a statistics page. **Codex** (key L): a bestiary that fills in as you fight, places, people, and twelve books to find.
- **Jewelry**: rings and amulets in five rarities with rolled bonuses and eight named legendaries. Old Hilde reworks them for arcane dust.
- **Graphics**: normal-mapped materials, a new terrain, water, sky and cloud shaders, weather (rain, storms, fog, snow), new trees and grass, rebuilt houses, and three quality levels (Low, Medium, High).
- **Settings**: difficulty, volume, mouse sensitivity, field of view and graphics quality, from the title screen or the pause menu.

## Controls

| Key | Action | Key | Action |
|---|---|---|---|
| W A S D | Move | Left click | Attack (hold for a power attack) |
| Mouse | Look | Right click | Block |
| Shift | Sprint | 1 – 8 | Hotbar spells & powers |
| Space | Jump | Z | Shout (Unrelenting Force) |
| C / Ctrl | Sneak | Q / R | Health / magicka potion |
| E | Talk / loot / open / use | K | Skills & perk trees |
| P | Magic & hotbar setup | I or Tab | Inventory |
| J | Quests | M | Map |
| Esc | Pause menu | F5 | Quick save |
| V / Left Alt | Sidestep (brief invulnerability) | Right click, timed | Parry |
| M, then click | Fast travel to a discovered place | Q | Best health potion |

## Skills & perks (Skyrim-style)

Eight skills improve **by using them**. Each skill increase earns character XP, and every character level gives a perk point plus +10 Health, Magicka or Stamina.

| Skill | Improves by | Active perks (hotbar powers) | Passive perks (examples) |
|---|---|---|---|
| One-Handed | landing melee hits | Whirlwind Strike | Armsman, Bladesman crits, Savage/Paralyzing power attacks |
| Block | blocking attacks | Shield Bash | Deflect Arrows, Riposte, Block Runner |
| Heavy Armor | getting hit in plate | Iron Will | Juggernaut, Conditioning, Reflect Blows |
| Light Armor | getting hit in leather or scale | Evasive Roll | Agile Defender, Wind Walker, Deft Movement |
| Destruction | spell damage | Fireball, Chain Lightning | Augmented Flames/Frost/Shock, Deep Freeze, Impact |
| Restoration | healing | Ward, Turn Undead, Grand Healing | Regeneration, Respite, Recovery, Avoid Death |
| Sneak | sneaking near enemies, sneak attacks | Shadow Cloak | Stealth, Backstab (4×), Assassin's Blade (6×), Shadow Warrior |
| Speech | buying and selling | Intimidate | Haggling, Persuasion, Merchant, Master Trader |

Perk trees are drawn as constellations (**K**). Diamonds are active abilities and circles are passives. Each perk needs a minimum skill level and an earlier perk in its tree.
Trainers in Ashvale teach skills for gold (5 sessions per level): Brenna, Captain Rolf, Old Hilde, Torvald and Ysolde.

## Combat

- **Light attacks** chain into a three-hit combo; the third blow is a finisher that hits a third harder. **Hold** the button for a power attack.
- **Block** with right click. Raise your guard in the last instant before a blow lands and you **parry** it: no damage, stamina back, and the attacker reels.
- **Sidestep** with V or Left Alt for a short hop with a moment of invulnerability.
- Enemies have **poise** (the thin gold bar under their health). Finishers, power attacks and Shouts break it and leave them **staggered**; staggered enemies and enemies struck from behind take extra damage.
- Enemies fight back with more than swings: plate-armored marauders and bosses wind up **heavy attacks** (a red ring shows the reach; step out, sidestep or parry), dire wolves **lunge** from ten paces, cultists and wights **cast** fire and frost, and Morvath raises the dead as his health falls.
- **Elites** (★) carry an affix in their name (Frenzied, Ironhide, Deathless), hit harder, and always drop a rune.
- Damage numbers float up from every hit.

## The wider valley

The valley is 840 m across (it was 600), with 17 places to find. Beyond the original nine:

| Place | Where | What is there |
|---|---|---|
| Brindleford | far east, end of the east road | A second settlement: Eirik the Miner, Sister Ylva the alchemist, Halvard the quartermaster, a bounty board |
| Broken Wagon | east road | Ysolde's lost shipment, and the bandits who took it |
| Stormcrag Mine | north of Brindleford | Iron ore, claim jumpers |
| Frostmaw's Den | far northeast | Old Frostmaw, the white bear; dire wolves on the way up |
| Greywatch Keep | end of the south road | Warlord Hakon and his marauders, in a ruined castle |
| Mirefen | far southwest | Shallow pools, drowned trees, wights, mireshrooms |
| Blackroot Circle | beyond Mirefen | The Hollow cult and Morvath the Hollow |
| Stormcall Shrine | far northwest | A second Word Wall that strengthens your Shout |

Open the map (M) and click any place you have discovered to **fast travel** there.

### Quests

- **Main quest:** *The Dragon of Frostspire* (7 stages, ending in a dragon fight)
- **Ashvale:** *The Wolf Problem*, *Family Heirloom*, *Frostbloom Harvest*, *Bandits at the Watchtower*, and their follow-ups *Big Game* (Torvald), *Ore for the Forge* (Brenna), *Lights in the Mire* (Hilde), *The Greywatch Warlord* (Rolf), *The Lost Shipment* (Ysolde), *Echoes of the Voice* (Maren)
- **Brindleford:** *Claim Jumpers* (Eirik), *Mireshroom Poultice* (Ylva)
- **Bounties:** repeatable contracts from the boards in Ashvale and Brindleford. One at a time, paid at any board. Every bounty raises your **renown** (Stranger → Friend of Ashvale → Protector → Champion of the Vale → Thane), which raises the pay; every third bounty also pays a rune.

### World events

Every few minutes in the wilds something happens: an **ambush** on the road, a wolf or dire wolf **hunt**, the **restless dead** rising after dark, a **falling star** to track down for starmetal, a **wandering peddler** who sells runes and elixirs for a few minutes, or a **champion** stalking nearby. Events show on the compass and map.

### Upgrades

- **Tempering** (Brenna, after *Ore for the Forge*): raise your equipped weapon or armor up to +5 with iron ore and gold; the last two levels need starmetal. Each level is +12% damage or +10% armor.
- **Runes** (Old Hilde, after *Lights in the Mire*): one rune in your weapon (Flame, Frost, Leeching) and one in your armor (Warding, Vigor).
- **Alchemy** (Sister Ylva, after *Mireshroom Poultice*): brew greater health potions and the Elixirs of Might and Stone from mireshrooms and other finds.
- **New gear:** Silvered Sword (+50% against undead), Nightsteel Blade, Hunter's Leathers, Nightsteel Plate. A new spell, **Ice Spike**.
- **Gathering:** ore outcrops and mireshrooms grow back after a few minutes.

## What's in it

- **World:** an 840×840 valley with forests, lakes, a fen, causeway roads, snowy peaks, two settlements, a ruined keep and a day/night cycle
- **Graphics:** textured terrain that blends grass, dirt, rock, sand and snow; wind-blown grass; textured timber, stone and shingle buildings; physically based lighting with sky reflections; shadows, bloom, clouds and stars. Every texture is generated in code, so the game ships no image files
- **Characters:** skinned bodies that bend smoothly at every joint; sculpted heads (brow, sockets, cheekbones, nose, lips, jaw) with glossy eyeballs and blinking eyelids; skin with pores, natural flush and age lines; strand-card hair and beards; hands with fingers; fabric with sheen, stitched leather, chainmail, plate, fur, helmets, hoods and draugr wrappings
- **Animation:** jointed bodies (knees, elbows, spine) with walk/run cycles, combat stances, attacks with wind-up, strike and follow-through, hit flinches, staggers and collapsing deaths; first-person 3-hit sword combos, charged power attacks, hit-stop and screen shake
- **Enemies:** wolves, dire wolves, bears, bandits, archers, marauders, draugr, barrow wights, Hollow cultists, and bosses (Varg the Redfang, the Draugr Deathlord, Warlord Hakon, Old Frostmaw, Morvath the Hollow, Vyrmathax)
- **Progression:** 8 use-based skills with 48 perks, levels and attributes, trainers in both settlements, 3 Guardian Stone blessings, tempering, runes and alchemy
- **Economy:** loot corpses and chests, sell pelts, relics and gems, four merchants, rent a room at the inn
- **Audio:** sound effects are synthesized in the browser, so the game ships no audio files
- **Saves:** stored in the browser. Saves from before version 2.0 still load

## Modding / developing

Source is in `src/` (ES modules). `npm run build` bundles it with esbuild and inlines everything into `index.html`.

```bash
npm install
npm run dev     # live-reloading dev server on http://localhost:8080 (uses public/)
npm run build   # rebuilds the single-file index.html for deployment
```

| File | Contains |
|---|---|
| `src/data.js` | **Start here.** Locations, items, weapons, armor, skills, perk trees, spells and powers, enemy stats, spawn points, chests, quests |
| `src/textures.js` | Procedural terrain/scenery textures and the triplanar scenery material |
| `src/charTex.js` | Painted character textures: faces, outfits, armor, hair, fur, dragon scales |
| `src/human.js` | Realistic humans: skinned body, sculpted head, eyes, hair and beard cards, hands |
| `src/models.js` | Character gear, animals, the dragon, and all animation rigs |
| `src/logic.js` | Dialogue trees, quest logic, shop, loot, save/load |
| `src/world.js` | Terrain generation, village and dungeon layouts, trees, sky and lighting |
| `src/places.js` | The wider valley: Brindleford, Greywatch Keep, the mine, the den, Mirefen, Blackroot, Stormcall, bounty boards |
| `src/events.js` | World events: ambushes, hunts, the restless dead, falling stars, the peddler, champions |
| `src/entities.js` | Enemy AI, the dragon's flight behavior, NPC placement |
| `src/player.js` | Movement, melee, sneaking, skill gain, perk effects, all spells and powers |
| `src/ui.js` | HUD, compass, menus, journal, map |

To add a quest, add it to `QUESTS` in `data.js` (a stage can carry `kill: { type | tag | unique, n }` or `have: { item, n }` and will advance on its own) and give its NPC a `questOpt(...)` entry in `sideWork()` in `logic.js`. To add a bounty, add a line to `BOUNTIES`. To add an enemy, add it to `ENEMIES`, give it a look in `buildModel()` in `entities.js` and place it in `SPAWNS`.

After changing anything in `src/`, run `npm run build` and commit the rebuilt `index.html`: that single file is what GitHub Pages serves.

### Feature modules

Everything added in 3.0 lives in its own file and plugs into the core through `src/ext.js` (an event bus, stat providers and UI, dialogue, world and content registries). `src/modules.js` lists the modules; to add one, write the file and import it there. Tests: `scripts/ptest.py` (progression) and `tests/run.py` (story), both run against a local server with Playwright.
