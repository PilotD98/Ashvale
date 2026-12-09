// ---------- Static game data: locations, items, enemies, quests, perks ----------

export const LOCATIONS = {
  ashvale:    { name: 'Ashvale', x: 0, z: 0, r: 46, icon: '⌂' },
  redfang:    { name: 'Redfang Camp', x: 130, z: 120, r: 30, icon: '⚔' },
  barrow:     { name: 'Hollowmere Barrow', x: -150, z: -120, r: 30, icon: '☗' },
  shrine:     { name: 'Windward Shrine', x: -60, z: -195, r: 20, icon: '᛭' },
  frostspire: { name: 'Frostspire Summit', x: 170, z: -170, r: 32, icon: '▲' },
  stones:     { name: 'Guardian Stones', x: 70, z: -55, r: 16, icon: '◆' },
  lake:       { name: 'Silverpine Lake', x: -110, z: 70, r: 42, icon: '≈' },
  tower:      { name: 'Old Watchtower', x: -40, z: 150, r: 20, icon: '♜' },
  cabin:      { name: "Hunter's Cabin", x: 200, z: 40, r: 16, icon: '⌂' },
  // ---- the wider valley
  wreck:      { name: 'Broken Wagon', x: 250, z: 58, r: 12, icon: '✖' },
  brindle:    { name: 'Brindleford', x: 305, z: 70, r: 34, icon: '⌂' },
  mine:       { name: 'Stormcrag Mine', x: 320, z: -70, r: 26, icon: '⚒' },
  den:        { name: "Frostmaw's Den", x: 295, z: -290, r: 24, icon: '❄' },
  greywatch:  { name: 'Greywatch Keep', x: 30, z: 315, r: 36, icon: '♜' },
  mire:       { name: 'Mirefen', x: -290, z: 190, r: 44, icon: '≈' },
  blackroot:  { name: 'Blackroot Circle', x: -330, z: 275, r: 22, icon: '☠' },
  stormcall:  { name: 'Stormcall Shrine', x: -310, z: -290, r: 20, icon: '᛭' },
};
// Rough danger rating by region, used for bounties and the map legend.
export const WORLD_HALF = 440, WORLD_RIM = 368;

// Roads radiate from Ashvale's well. Each is a polyline of [x,z] points.
export const ROADS = [
  [[0, 0], [60, 40], [130, 120]],
  [[0, 0], [-60, -50], [-150, -120], [-95, -170], [-60, -195]],
  [[0, 0], [-20, 80], [-40, 150], [-10, 235], [30, 315]],
  [[0, 0], [70, -55], [120, -110]],
  [[0, 0], [100, 20], [200, 40], [250, 58], [305, 70]],
  // branch roads (these do not start at the village)
  [[305, 70], [325, 0], [320, -70], [335, -180], [295, -290]],
  [[-40, 150], [-160, 172], [-290, 190], [-330, 275]],
  [[-150, -120], [-240, -205], [-310, -290]],
];

export const ITEMS = {
  healthPotion:  { name: 'Health Potion', price: 30, sell: 12, kind: 'potion', desc: 'Restores 60 health. [Q]' },
  magickaPotion: { name: 'Magicka Potion', price: 30, sell: 12, kind: 'potion', desc: 'Restores 60 magicka. [R]' },
  staminaPotion: { name: 'Stamina Potion', price: 20, sell: 8, kind: 'potion', desc: 'Restores all stamina.' },
  wolfPelt:      { name: 'Wolf Pelt', sell: 10, kind: 'misc', desc: 'Torvald would like to see these.' },
  bearPelt:      { name: 'Bear Pelt', sell: 40, kind: 'misc', desc: 'Thick, warm and valuable.' },
  relic:         { name: 'Ancient Relic', sell: 25, kind: 'misc', desc: 'A tarnished burial trinket.' },
  gem:           { name: 'Flawless Sapphire', sell: 60, kind: 'misc', desc: 'Traders pay well for these.' },
  frostbloom:    { name: 'Frostbloom', sell: 5, kind: 'misc', desc: 'A pale blue flower that is cold to the touch.' },
  amulet:        { name: "Brenna's Amulet", kind: 'quest', desc: 'A silver amulet with a hammer motif.' },
  dragonstone:   { name: 'Dragonstone', kind: 'quest', desc: 'A carved stone map marking a dragon lair.' },
  // ---- the wider valley
  greaterHealth: { name: 'Greater Health Potion', price: 90, sell: 35, kind: 'potion', desc: 'Restores 150 health.' },
  elixirMight:   { name: 'Elixir of Might', price: 140, sell: 50, kind: 'potion', desc: 'Weapon and spell damage +30% for 90 seconds.' },
  elixirStone:   { name: 'Elixir of Stone', price: 140, sell: 50, kind: 'potion', desc: 'Take 30% less damage for 90 seconds.' },
  ironOre:       { name: 'Iron Ore', sell: 8, kind: 'misc', desc: 'Brenna tempers weapons and armor with this.' },
  starmetal:     { name: 'Starmetal', sell: 120, kind: 'misc', desc: 'Sky-iron from a fallen star. Needed for the finest tempering.' },
  direPelt:      { name: 'Dire Wolf Pelt', sell: 28, kind: 'misc', desc: 'Black, coarse and twice the size of a wolf pelt.' },
  mireshroom:    { name: 'Mireshroom', sell: 7, kind: 'misc', desc: 'A violet cap that grows in the fen. Used in elixirs.' },
  runeFlame:     { name: 'Rune of Flame', sell: 90, kind: 'rune', slot: 'weapon', desc: 'Weapon rune: blows burn for extra fire damage.' },
  runeFrost:     { name: 'Rune of Frost', sell: 90, kind: 'rune', slot: 'weapon', desc: 'Weapon rune: blows chill and slow.' },
  runeLeech:     { name: 'Rune of Leeching', sell: 110, kind: 'rune', slot: 'weapon', desc: 'Weapon rune: heal for 8% of melee damage dealt.' },
  runeGuard:     { name: 'Rune of Warding', sell: 90, kind: 'rune', slot: 'armor', desc: 'Armor rune: +22 armor rating.' },
  runeVigor:     { name: 'Rune of Vigor', sell: 90, kind: 'rune', slot: 'armor', desc: 'Armor rune: health and stamina return faster.' },
  shipment:      { name: "Ysolde's Shipment", kind: 'quest', desc: 'A sealed crate of trade goods.' },
  grimoire:      { name: 'Hollow Grimoire', kind: 'quest', desc: 'A book bound in grey hide. It is cold to hold.' },
  frostmawHide:  { name: "Frostmaw's Hide", kind: 'quest', desc: 'The white pelt of the great bear.' },
};
export const RUNES = ['runeFlame', 'runeFrost', 'runeLeech', 'runeGuard', 'runeVigor'];

export const WEAPONS = {
  iron:       { name: 'Iron Sword', dmg: 12, price: 0, color: 0x9a9a9a },
  steel:      { name: 'Steel Sword', dmg: 18, price: 240, color: 0xc8ccd2 },
  elven:      { name: 'Elven Blade', dmg: 26, price: 650, color: 0xe6c66a },
  dragonbone: { name: 'Dragonbone Blade', dmg: 38, price: 0, color: 0xf2ecd9 },
  silver:     { name: 'Silvered Sword', dmg: 21, price: 420, color: 0xeef2ff, bane: 'undead', note: '+50% vs undead' },
  nightsteel: { name: 'Nightsteel Blade', dmg: 32, price: 0, color: 0x4a4e66 },
};

export const ARMORS = {
  clothes:     { name: 'Traveler\'s Clothes', armor: 8, price: 0, type: 'none' },
  leather:     { name: 'Leather Armor', armor: 24, price: 180, type: 'light' },
  steel:       { name: 'Steel Plate', armor: 42, price: 480, type: 'heavy' },
  dragonscale: { name: 'Dragonscale Armor', armor: 60, price: 0, type: 'light' },
  hunter:      { name: "Hunter's Leathers", armor: 34, price: 0, type: 'light' },
  nightplate:  { name: 'Nightsteel Plate', armor: 54, price: 1150, type: 'heavy' },
};
// Tempering at the forge: each level adds 12% weapon damage or 10% armor. Cost to go from level n to n+1.
export const MAX_TEMPER = 5;
export const temperCost = (n) => ({ gold: 70 + n * 60, ore: 2 + n, star: n >= 3 ? 1 : 0 });

// ---------------- Skills: improve by use (15 → 100), like Skyrim ----------------
export const SKILLS = {
  oneHanded:   { name: 'One-Handed', start: 20, color: '#d9a35a', desc: 'Swords and axes. Improves by landing melee hits.' },
  block:       { name: 'Block', start: 15, color: '#b8b0a0', desc: 'Parrying blows. Improves by blocking attacks.' },
  heavyArmor:  { name: 'Heavy Armor', start: 15, color: '#9aa4b0', desc: 'Plate armor. Improves by taking hits while wearing it.' },
  lightArmor:  { name: 'Light Armor', start: 15, color: '#a88a5e', desc: 'Leather and scale. Improves by taking hits while wearing it.' },
  destruction: { name: 'Destruction', start: 20, color: '#e0603a', desc: 'Fire, frost and shock. Improves by damaging enemies with spells.' },
  restoration: { name: 'Restoration', start: 20, color: '#f0d870', desc: 'Healing and wards. Improves by restoring health.' },
  sneak:       { name: 'Sneak', start: 15, color: '#7a8a9a', desc: 'Stay unseen. Press C to crouch. Improves by sneaking near enemies and sneak attacks.' },
  speech:      { name: 'Speech', start: 15, color: '#c08ad8', desc: 'Bartering and persuasion. Improves by buying and selling.' },
};

// Perk trees. `pre`: needs ANY one of these perks. `active`: unlocks an ability for the hotbar.
// x/y place the node on the constellation (0–100, root at the bottom).
const P_ = (skill, name, req, pre, x, y, desc, active) => ({ skill, name, req, pre, x, y, desc, active });
export const PERKS = {
  armsman:          P_('oneHanded', 'Armsman', 0, [], 50, 90, 'Sword and axe attacks deal 25% more damage.'),
  fightingStance:   P_('oneHanded', 'Fighting Stance', 20, ['armsman'], 28, 70, 'Power attacks cost 25% less stamina.'),
  whirlwindPerk:    P_('oneHanded', 'Whirlwind Strike', 30, ['fightingStance'], 14, 44, 'Spin and strike every enemy around you.', 'whirlwind'),
  bladesman:        P_('oneHanded', 'Bladesman', 40, ['armsman'], 72, 66, '15% chance of a critical hit for double damage.'),
  savageStrike:     P_('oneHanded', 'Savage Strike', 50, ['fightingStance'], 42, 42, 'Power attacks deal 25% more damage and stagger.'),
  paralyzingStrike: P_('oneHanded', 'Paralyzing Strike', 80, ['savageStrike', 'bladesman'], 62, 14, 'Power attacks have a 25% chance to paralyze for 3 seconds.'),

  shieldWall:       P_('block', 'Shield Wall', 0, [], 50, 90, 'Blocking absorbs 20% more damage.'),
  shieldBashPerk:   P_('block', 'Shield Bash', 20, ['shieldWall'], 28, 66, 'Bash enemies in front of you, knocking them back.', 'shieldBash'),
  deflectArrows:    P_('block', 'Deflect Arrows', 30, ['shieldWall'], 72, 66, 'Arrows that hit you while blocking do no damage.'),
  riposte:          P_('block', 'Riposte', 50, ['shieldBashPerk'], 24, 38, 'Blocked melee attacks reflect 40% of the damage back.'),
  elementalProt:    P_('block', 'Elemental Protection', 50, ['deflectArrows'], 76, 38, 'Blocking cuts frost and dragon breath by an extra 50%.'),
  blockRunner:      P_('block', 'Block Runner', 70, ['riposte', 'elementalProt'], 50, 14, 'Move at full speed while blocking.'),

  juggernaut:       P_('heavyArmor', 'Juggernaut', 0, [], 50, 90, 'Heavy armor rating +30%.'),
  conditioning:     P_('heavyArmor', 'Conditioning', 30, ['juggernaut'], 28, 60, 'Heavy armor no longer slows you down.'),
  ironWillPerk:     P_('heavyArmor', 'Iron Will', 40, ['juggernaut'], 72, 60, 'Brace yourself: +80 armor rating for 15 seconds.', 'stoneskin'),
  reflectBlows:     P_('heavyArmor', 'Reflect Blows', 70, ['conditioning', 'ironWillPerk'], 50, 22, '15% chance to reflect melee damage back at the attacker.'),

  agileDefender:    P_('lightArmor', 'Agile Defender', 0, [], 50, 90, 'Light armor rating +30%.'),
  evasionPerk:      P_('lightArmor', 'Evasive Roll', 20, ['agileDefender'], 28, 60, 'Dash out of harm\'s way, briefly untouchable.', 'dodge'),
  windWalker:       P_('lightArmor', 'Wind Walker', 30, ['agileDefender'], 72, 60, 'Stamina regenerates 50% faster and sprinting costs 40% less.'),
  deftMovement:     P_('lightArmor', 'Deft Movement', 60, ['evasionPerk', 'windWalker'], 50, 22, '15% chance to avoid all melee damage.'),

  noviceDest:       P_('destruction', 'Novice Destruction', 0, [], 50, 92, 'Destruction spells cost 25% less magicka.'),
  augFlames:        P_('destruction', 'Augmented Flames', 20, ['noviceDest'], 18, 72, 'Fire spells deal 35% more damage.'),
  augFrost:         P_('destruction', 'Augmented Frost', 20, ['noviceDest'], 50, 70, 'Frost spells deal 35% more damage and slow longer.'),
  augShock:         P_('destruction', 'Augmented Shock', 20, ['noviceDest'], 82, 72, 'Shock spells deal 35% more damage.'),
  fireballPerk:     P_('destruction', 'Fireball', 40, ['augFlames'], 14, 44, 'A huge explosive ball of fire.', 'fireball'),
  deepFreeze:       P_('destruction', 'Deep Freeze', 50, ['augFrost'], 50, 42, 'Frost spells have a 25% chance to freeze enemies solid.'),
  chainPerk:        P_('destruction', 'Chain Lightning', 50, ['augShock'], 86, 44, 'Lightning that arcs between up to 4 enemies.', 'chain'),
  impact:           P_('destruction', 'Impact', 40, ['augFlames', 'augFrost', 'augShock'], 32, 22, 'Destruction spells stagger enemies.'),
  expertDest:       P_('destruction', 'Expert Destruction', 75, ['fireballPerk', 'deepFreeze', 'chainPerk'], 68, 14, 'Destruction spells cost another 25% less and deal 20% more damage.'),

  noviceResto:      P_('restoration', 'Novice Restoration', 0, [], 50, 92, 'Restoration spells cost 25% less magicka.'),
  regeneration:     P_('restoration', 'Regeneration', 20, ['noviceResto'], 26, 72, 'Healing spells restore 50% more.'),
  wardPerk:         P_('restoration', 'Ward', 25, ['noviceResto'], 74, 72, 'A magical barrier that absorbs incoming damage.', 'ward'),
  respite:          P_('restoration', 'Respite', 30, ['regeneration'], 14, 48, 'Healing spells also restore stamina.'),
  recovery:         P_('restoration', 'Recovery', 30, ['noviceResto'], 50, 56, 'Magicka regenerates 50% faster.'),
  turnUndeadPerk:   P_('restoration', 'Turn Undead', 40, ['wardPerk'], 84, 46, 'Burn and terrify nearby undead.', 'turnUndead'),
  grandHealPerk:    P_('restoration', 'Grand Healing', 50, ['regeneration', 'recovery'], 38, 30, 'A powerful heal that restores 150 health.', 'grandHeal'),
  avoidDeath:       P_('restoration', 'Avoid Death', 80, ['grandHealPerk', 'turnUndeadPerk'], 62, 12, 'Once a minute, dropping below 10% health heals you for 150.'),

  stealth:          P_('sneak', 'Stealth', 0, [], 50, 90, 'You are 25% harder to detect while sneaking.'),
  backstab:         P_('sneak', 'Backstab', 30, ['stealth'], 24, 64, 'Sneak attacks with a blade deal 4× damage instead of 2×.'),
  muffled:          P_('sneak', 'Muffled Movement', 30, ['stealth'], 76, 64, 'Moving while sneaking is far quieter.'),
  vanishPerk:       P_('sneak', 'Shadow Cloak', 50, ['muffled'], 74, 36, 'Turn invisible for 8 seconds. Enemies lose track of you.', 'vanish'),
  assassin:         P_('sneak', 'Assassin\'s Blade', 70, ['backstab'], 26, 32, 'Sneak attacks with a blade deal 6× damage.'),
  shadowWarrior:    P_('sneak', 'Shadow Warrior', 90, ['assassin', 'vanishPerk'], 50, 10, 'Crouching in combat makes enemies briefly lose sight of you.'),

  haggling:         P_('speech', 'Haggling', 0, [], 50, 90, 'Buy for 10% less and sell for 10% more.'),
  persuasion:       P_('speech', 'Persuasion', 20, ['haggling'], 26, 64, 'Quest rewards pay 25% more gold.'),
  intimidatePerk:   P_('speech', 'Intimidate', 40, ['persuasion'], 22, 34, 'Terrify nearby enemies so they flee.', 'intimidate'),
  merchant:         P_('speech', 'Merchant', 30, ['haggling'], 74, 64, 'Sell items for 20% more.'),
  masterTrader:     P_('speech', 'Master Trader', 60, ['merchant', 'intimidatePerk'], 62, 26, 'Buy for a further 15% less.'),
};

// ---------------- Spells and active powers (assignable to hotbar keys 1–8) ----------------
export const ABILITIES = {
  firebolt:   { name: 'Firebolt', icon: '🔥', school: 'destruction', mp: 15, desc: 'Hurls a ball of fire that sets the target ablaze.' },
  frost:      { name: 'Frost Nova', icon: '❄', school: 'destruction', mp: 30, desc: 'Blasts nearby enemies with cold, slowing them.' },
  lightning:  { name: 'Lightning Bolt', icon: 'ϟ', school: 'destruction', mp: 22, desc: 'An instant bolt of lightning.' },
  fireball:   { name: 'Fireball', icon: '☄', school: 'destruction', mp: 45, cd: 2, desc: 'An explosive fireball that hits everything in a wide area.' },
  chain:      { name: 'Chain Lightning', icon: '⚡', school: 'destruction', mp: 40, cd: 1.5, desc: 'Lightning that arcs to up to 4 enemies.' },
  heal:       { name: 'Healing', icon: '✚', school: 'restoration', mp: 25, desc: 'Restores 45 health.' },
  ward:       { name: 'Ward', icon: '⛨', school: 'restoration', mp: 30, cd: 10, desc: 'Absorbs up to 70 damage for 10 seconds.' },
  turnUndead: { name: 'Turn Undead', icon: '☀', school: 'restoration', mp: 35, cd: 12, desc: 'Burns undead within 14 m and makes them flee.' },
  grandHeal:  { name: 'Grand Healing', icon: '✜', school: 'restoration', mp: 60, cd: 4, desc: 'Restores 150 health.' },
  whirlwind:  { name: 'Whirlwind Strike', icon: '🌀', skill: 'oneHanded', sp: 30, cd: 8, desc: 'Spin attack that hits every enemy around you.' },
  shieldBash: { name: 'Shield Bash', icon: '⛊', skill: 'block', sp: 20, cd: 5, desc: 'Knock back and stagger enemies in front of you.' },
  stoneskin:  { name: 'Iron Will', icon: '🛡', skill: 'heavyArmor', cd: 45, desc: '+80 armor rating for 15 seconds.' },
  dodge:      { name: 'Evasive Roll', icon: '➶', skill: 'lightArmor', sp: 15, cd: 1.5, desc: 'Dash in your movement direction, untouchable for a moment.' },
  vanish:     { name: 'Shadow Cloak', icon: '◐', skill: 'sneak', cd: 60, desc: 'Invisible for 8 seconds. Attacking breaks it.' },
  intimidate: { name: 'Intimidate', icon: '☠', skill: 'speech', cd: 45, desc: 'Enemies within 15 m flee for 6 seconds (not bosses).' },
  iceSpike:   { name: 'Ice Spike', icon: '🧊', school: 'destruction', mp: 26, desc: 'A lance of ice that hits hard and slows. Learned from the Hollow Grimoire.' },
};

export const STONES = {
  warrior: { name: 'The Warrior Stone', color: 0xff5533, desc: 'Sword damage +20%.' },
  mage:    { name: 'The Mage Stone', color: 0x4499ff, desc: 'Spells cost 20% less magicka.' },
  steed:   { name: 'The Steed Stone', color: 0x44ff88, desc: 'Move 15% faster and +25 stamina.' },
};

export const ENEMIES = {
  wolf:   { name: 'Wolf', lvl: 1, hp: 40, dmg: 8, speed: 7.5, xp: 15, radius: 0.8, height: 1.1, aggro: 24, range: 1.9, cd: 1.2, model: 'wolf',
            loot: () => ({ items: { wolfPelt: 1 } }) },
  bear:   { name: 'Cave Bear', lvl: 4, hp: 140, dmg: 18, speed: 6.5, xp: 45, radius: 1.3, height: 1.8, aggro: 18, range: 2.6, cd: 1.8, model: 'bear',
            loot: () => ({ items: { bearPelt: 1 } }) },
  bandit: { name: 'Bandit', lvl: 3, hp: 70, dmg: 11, speed: 5.6, xp: 30, radius: 0.55, height: 1.9, aggro: 28, range: 2.0, cd: 1.3, model: 'bandit',
            loot: () => ({ gold: 5 + Math.floor(Math.random() * 20), items: Math.random() < 0.35 ? { healthPotion: 1 } : {} }) },
  archer: { name: 'Bandit Archer', lvl: 3, hp: 50, dmg: 9, speed: 5.0, xp: 30, radius: 0.55, height: 1.9, aggro: 34, range: 22, cd: 2.2, model: 'archer', ranged: true,
            loot: () => ({ gold: 5 + Math.floor(Math.random() * 15), items: Math.random() < 0.3 ? { staminaPotion: 1 } : {} }) },
  chief:  { name: 'Varg the Redfang', lvl: 5, hp: 240, dmg: 20, speed: 5.8, xp: 120, radius: 0.65, height: 2.1, aggro: 28, range: 2.3, cd: 1.4, model: 'chief', boss: true, unique: 'chief',
            loot: () => ({ gold: 90, items: { amulet: 1, healthPotion: 1 } }) },
  draugr: { name: 'Draugr', lvl: 4, undead: true, hp: 85, dmg: 13, speed: 4.3, xp: 40, radius: 0.55, height: 1.9, aggro: 24, range: 2.0, cd: 1.5, model: 'draugr',
            loot: () => ({ gold: Math.floor(Math.random() * 10), items: Math.random() < 0.6 ? { relic: 1 } : {} }) },
  lord:   { name: 'Draugr Deathlord', lvl: 8, undead: true, hp: 360, dmg: 24, speed: 4.6, xp: 220, radius: 0.75, height: 2.4, aggro: 26, range: 2.6, cd: 1.7, model: 'lord', boss: true, unique: 'lord',
            loot: () => ({ gold: 120, items: { dragonstone: 1, gem: 1 } }) },
  // ---- the wider valley
  direwolf: { name: 'Dire Wolf', hp: 95, dmg: 15, speed: 8.3, xp: 42, radius: 0.95, height: 1.35, aggro: 28, range: 2.1, cd: 1.15, model: 'direwolf', lunge: true, lvl: 6,
            loot: () => ({ items: { direPelt: 1 } }) },
  frostmaw: { name: 'Old Frostmaw', hp: 540, dmg: 34, speed: 6.9, xp: 320, radius: 1.6, height: 2.3, aggro: 26, range: 3.0, cd: 1.7, model: 'frostbear', boss: true, unique: 'frostmaw', lvl: 12,
            loot: () => ({ gold: 60, items: { frostmawHide: 1, bearPelt: 2 } }) },
  marauder: { name: 'Marauder', hp: 135, dmg: 17, speed: 5.4, xp: 58, radius: 0.6, height: 2.0, aggro: 28, range: 2.2, cd: 1.4, model: 'marauder', lvl: 7,
            loot: () => ({ gold: 15 + Math.floor(Math.random() * 30), items: Math.random() < 0.3 ? { healthPotion: 1 } : Math.random() < 0.25 ? { ironOre: 2 } : {} }) },
  hakon:  { name: 'Warlord Hakon', hp: 560, dmg: 28, speed: 5.9, xp: 340, radius: 0.7, height: 2.3, aggro: 30, range: 2.6, cd: 1.5, model: 'hakon', boss: true, unique: 'hakon', lvl: 11,
            loot: () => ({ gold: 240, weapon: 'nightsteel', items: { runeGuard: 1, greaterHealth: 2 } }) },
  cultist: { name: 'Hollow Cultist', hp: 75, dmg: 15, speed: 4.8, xp: 50, radius: 0.55, height: 1.9, aggro: 32, range: 21, cd: 2.5, model: 'cultist', ranged: true, cast: 'efire', lvl: 8,
            loot: () => ({ gold: Math.floor(Math.random() * 18), items: Math.random() < 0.4 ? { magickaPotion: 1 } : Math.random() < 0.3 ? { mireshroom: 2 } : {} }) },
  wight:  { name: 'Barrow Wight', hp: 115, dmg: 13, speed: 4.2, xp: 60, radius: 0.55, height: 1.95, aggro: 28, range: 19, cd: 2.8, model: 'wight', ranged: true, cast: 'frost', undead: true, lvl: 8,
            loot: () => ({ gold: Math.floor(Math.random() * 14), items: Math.random() < 0.6 ? { relic: 1 } : {} }) },
  necro:  { name: 'Morvath the Hollow', hp: 430, dmg: 22, speed: 4.6, xp: 300, radius: 0.6, height: 2.05, aggro: 34, range: 24, cd: 2.0, model: 'necro', ranged: true, cast: 'efire', boss: true, unique: 'necro', summons: 'draugr', lvl: 10,
            loot: () => ({ gold: 180, items: { grimoire: 1, runeFrost: 1, gem: 1 } }) },
  dragon: { name: 'Vyrmathax', lvl: 15, hp: 1000, dmg: 30, speed: 9, xp: 1200, radius: 4, height: 4, aggro: 200, range: 7, cd: 2.0, model: 'dragon', boss: true, unique: 'dragon',
            loot: () => ({ gold: 300, items: { gem: 3 } }) },
};

// Enemy placements. `tag` groups enemies for quests.
export const SPAWNS = [
  { type: 'wolf', x: 60, z: 75, n: 3 },
  { type: 'wolf', x: -75, z: -40, n: 3 },
  { type: 'wolf', x: 115, z: -30, n: 3 },
  { type: 'wolf', x: -170, z: 10, n: 2 },
  { type: 'wolf', x: 25, z: -125, n: 3 },
  { type: 'wolf', x: -10, z: 205, n: 2 },
  { type: 'bear', x: 190, z: 75, n: 1 },
  { type: 'bear', x: -205, z: -45, n: 1 },
  { type: 'bear', x: 95, z: -115, n: 1 },
  { type: 'bandit', x: 130, z: 118, n: 3, spread: 8 },
  { type: 'archer', x: 128, z: 126, n: 2, spread: 10 },
  { type: 'chief', x: 136, z: 130, n: 1, spread: 0 },
  { type: 'bandit', x: -40, z: 146, n: 2, spread: 5, tag: 'tower' },
  { type: 'archer', x: -36, z: 154, n: 1, spread: 3, tag: 'tower' },
  { type: 'draugr', x: -150, z: -118, n: 4, spread: 10 },
  { type: 'lord', x: -150, z: -130, n: 1, spread: 0 },
  // ---- the wider valley
  { type: 'wight', x: -146, z: -110, n: 1, spread: 4 },
  { type: 'wolf', x: 150, z: 215, n: 3 },
  { type: 'wolf', x: -215, z: 95, n: 3 },
  { type: 'direwolf', x: 265, z: -150, n: 3 },
  { type: 'direwolf', x: 215, z: -265, n: 3 },
  { type: 'direwolf', x: -235, z: -110, n: 2 },
  { type: 'direwolf', x: 250, z: 240, n: 3 },
  { type: 'bear', x: 330, z: 205, n: 1 },
  { type: 'bear', x: -330, z: 30, n: 1 },
  { type: 'frostmaw', x: 295, z: -292, n: 1, spread: 0 },
  { type: 'bandit', x: 252, z: 62, n: 3, spread: 6, tag: 'wreck' },
  { type: 'bandit', x: 318, z: -66, n: 3, spread: 8, tag: 'mine' },
  { type: 'marauder', x: 324, z: -74, n: 2, spread: 5, tag: 'mine' },
  { type: 'marauder', x: 30, z: 312, n: 4, spread: 14 },
  { type: 'archer', x: 26, z: 322, n: 3, spread: 12 },
  { type: 'bandit', x: 36, z: 300, n: 3, spread: 10 },
  { type: 'hakon', x: 30, z: 318, n: 1, spread: 0 },
  { type: 'draugr', x: -275, z: 205, n: 3, spread: 12 },
  { type: 'wight', x: -300, z: 180, n: 2, spread: 10 },
  { type: 'cultist', x: -328, z: 268, n: 4, spread: 9 },
  { type: 'necro', x: -332, z: 282, n: 1, spread: 0 },
  { type: 'draugr', x: -306, z: -280, n: 3, spread: 8 },
  { type: 'wight', x: -314, z: -296, n: 1, spread: 3 },
  { type: 'cultist', x: -200, z: 290, n: 2, spread: 6 },
  { type: 'marauder', x: 180, z: 300, n: 2, spread: 6 },
  { type: 'archer', x: 184, z: 306, n: 1, spread: 4 },
];

export const CHESTS = [
  { id: 'camp', x: 140, z: 133, gold: 150, items: { healthPotion: 2 } },
  { id: 'barrow', x: -150, z: -136, gold: 200, items: { magickaPotion: 2, gem: 2 } },
  { id: 'tower', x: -36, z: 146, gold: 60, items: { staminaPotion: 1, healthPotion: 1 } },
  { id: 'cabin', x: 204, z: 45, gold: 40, items: { healthPotion: 2, wolfPelt: 2 } },
  { id: 'summit', x: 176, z: -178, gold: 500, items: { gem: 4 } },
  { id: 'shrine', x: -56, z: -191, gold: 50, items: { magickaPotion: 2 } },
  { id: 'lakeshore', x: -112, z: 98, gold: 80, items: { healthPotion: 1, magickaPotion: 1 } },
  // ---- the wider valley
  { id: 'wreck', x: 254, z: 64, gold: 30, items: { shipment: 1 } },
  { id: 'mine', x: 327, z: -80, gold: 140, items: { ironOre: 6, healthPotion: 1 } },
  { id: 'den', x: 300, z: -298, gold: 220, items: { gem: 2, runeVigor: 1 } },
  { id: 'greywatch', x: 36, z: 334, gold: 380, items: { greaterHealth: 2, runeFlame: 1 } },
  { id: 'mire', x: -296, z: 204, gold: 110, items: { mireshroom: 3, magickaPotion: 2 } },
  { id: 'blackroot', x: -338, z: 286, gold: 260, items: { runeLeech: 1, elixirMight: 1 } },
  { id: 'stormcall', x: -316, z: -284, gold: 160, items: { starmetal: 1, magickaPotion: 2 } },
  { id: 'brindle', x: 316, z: 86, gold: 45, items: { staminaPotion: 2 } },
  { id: 'southhill', x: 238, z: 208, gold: 120, items: { ironOre: 3, gem: 1 } },
];

// Gatherable nodes: [kind, x, z]. Ore is mined, mireshrooms are picked. They grow back after a while.
export const NODES = [
  ['ore', 312, -78], ['ore', 328, -62], ['ore', 334, -84], ['ore', 318, -90], ['ore', 306, -60], ['ore', 340, -70],
  ['ore', 96, -118], ['ore', 214, -92], ['ore', 232, -100], ['ore', -196, -52], ['ore', 230, 196], ['ore', 246, 214],
  ['ore', -210, -178], ['ore', -226, -190], ['ore', 60, 290], ['ore', 280, -270],
  ['shroom', -270, 176], ['shroom', -284, 208], ['shroom', -300, 172], ['shroom', -312, 196], ['shroom', -262, 198],
  ['shroom', -296, 222], ['shroom', -322, 240], ['shroom', -250, 214], ['shroom', -276, 232], ['shroom', -308, 214],
];

export const HERBS = [
  [-78, 48], [-136, 100], [-88, 104], [-146, 46], [-70, 80],
  [-42, -176], [-82, -176], [122, -128], [142, -120], [86, -72], [-30, -150], [205, -110],
];

export const QUESTS = {
  main: {
    title: 'The Dragon of Frostspire', main: true,
    stages: [
      { text: 'Speak with Elder Maren in Ashvale.', target: 'npc:maren' },
      { text: 'Travel to Hollowmere Barrow, northwest of Ashvale.', target: 'loc:barrow' },
      { text: 'Defeat the Draugr Deathlord and claim the Dragonstone.', target: 'loc:barrow' },
      { text: 'Bring the Dragonstone to Elder Maren.', target: 'npc:maren' },
      { text: 'Find the Word Wall at Windward Shrine.', target: 'loc:shrine' },
      { text: 'Climb Frostspire and slay the dragon Vyrmathax.', target: 'loc:frostspire' },
      { text: 'Return to Elder Maren.', target: 'npc:maren' },
    ],
  },
  wolves: {
    title: 'The Wolf Problem',
    stages: [
      { text: 'Hunt wolves in the wilds around Ashvale ({n}/5).' },
      { text: 'Return to Torvald the Hunter.', target: 'npc:torvald' },
    ],
  },
  heirloom: {
    title: 'Family Heirloom',
    stages: [
      { text: "Recover Brenna's amulet from Varg at Redfang Camp.", target: 'loc:redfang' },
      { text: 'Return the amulet to Brenna.', target: 'npc:brenna' },
    ],
  },
  herbs: {
    title: 'Frostbloom Harvest',
    stages: [
      { text: 'Gather Frostbloom near Silverpine Lake and the northern hills ({n}/5).', target: 'loc:lake' },
      { text: 'Bring the Frostbloom to Old Hilde.', target: 'npc:hilde' },
    ],
  },
  tower: {
    title: 'Bandits at the Watchtower',
    stages: [
      { text: 'Clear the bandits from the Old Watchtower ({n}/3).', target: 'loc:tower' },
      { text: 'Report to Captain Rolf.', target: 'npc:rolf' },
    ],
  },
  // ---- the wider valley. A stage may carry `kill: { type | tag | unique, n }` or `have: { item, n }`;
  //      those advance on their own. The last stage is always the hand-in.
  ore: {
    title: 'Ore for the Forge',
    stages: [
      { text: 'Mine iron ore at Stormcrag Mine, or from rusty outcrops in the hills ({n}/6).', target: 'loc:mine', have: { item: 'ironOre', n: 6 } },
      { text: 'Bring the ore to Brenna.', target: 'npc:brenna' },
    ],
  },
  warlord: {
    title: 'The Greywatch Warlord',
    stages: [
      { text: 'Kill Warlord Hakon at Greywatch Keep, far down the south road.', target: 'loc:greywatch', kill: { unique: 'hakon', n: 1 } },
      { text: 'Report to Captain Rolf.', target: 'npc:rolf' },
    ],
  },
  bigGame: {
    title: 'Big Game',
    stages: [
      { text: "Track Old Frostmaw to its den in the far northeast and bring back its hide.", target: 'loc:den', have: { item: 'frostmawHide', n: 1 } },
      { text: "Bring Frostmaw's hide to Torvald.", target: 'npc:torvald' },
    ],
  },
  shipment: {
    title: 'The Lost Shipment',
    stages: [
      { text: "Find Ysolde's wagon on the east road and recover the shipment.", target: 'loc:wreck', have: { item: 'shipment', n: 1 } },
      { text: 'Return the shipment to Ysolde.', target: 'npc:ysolde' },
    ],
  },
  mireLights: {
    title: 'Lights in the Mire',
    stages: [
      { text: 'Find the source of the lights at Blackroot Circle, beyond Mirefen.', target: 'loc:blackroot', have: { item: 'grimoire', n: 1 } },
      { text: 'Bring the Hollow Grimoire to Old Hilde.', target: 'npc:hilde' },
    ],
  },
  secondWord: {
    title: 'Echoes of the Voice',
    stages: [
      { text: 'Find the second Word Wall at Stormcall Shrine, northwest beyond the barrow.', target: 'loc:stormcall' },
      { text: 'Tell Elder Maren what you learned.', target: 'npc:maren' },
    ],
  },
  claim: {
    title: 'Claim Jumpers',
    stages: [
      { text: 'Drive the bandits out of Stormcrag Mine ({n}/5).', target: 'loc:mine', kill: { tag: 'mine', n: 5 } },
      { text: 'Tell Eirik the mine is clear.', target: 'npc:eirik' },
    ],
  },
  poultice: {
    title: 'Mireshroom Poultice',
    stages: [
      { text: 'Pick mireshrooms in Mirefen, far to the southwest ({n}/5).', target: 'loc:mire', have: { item: 'mireshroom', n: 5 } },
      { text: 'Bring the mireshrooms to Sister Ylva in Brindleford.', target: 'npc:ylva' },
    ],
  },
};

// ---------------- Bounties: repeatable contracts from the boards in Ashvale and Brindleford ----------------
export const BOUNTIES = [
  { id: 'wolves', type: 'wolf', n: 6, gold: 90, title: 'Cull the wolf packs', where: 'the forests around Ashvale' },
  { id: 'bandits', type: 'bandit', n: 5, gold: 120, title: 'Thin out the bandits', where: 'Redfang Camp and the roads' },
  { id: 'draugr', type: 'draugr', n: 5, gold: 140, title: 'Put the dead to rest', where: 'Hollowmere Barrow and Mirefen' },
  { id: 'bears', type: 'bear', n: 2, gold: 130, title: 'Bear trouble', where: 'the eastern and western wilds' },
  { id: 'dire', type: 'direwolf', n: 4, gold: 190, title: 'Dire wolves on the high ground', where: 'the northern slopes', min: 4 },
  { id: 'marauders', type: 'marauder', n: 4, gold: 220, title: 'Marauders on the south road', where: 'Greywatch Keep', min: 5 },
  { id: 'cultists', type: 'cultist', n: 4, gold: 230, title: 'Hollow cultists', where: 'Blackroot Circle', min: 6 },
  { id: 'wights', type: 'wight', n: 3, gold: 240, title: 'Barrow wights', where: 'Mirefen and Stormcall Shrine', min: 6 },
  { id: 'elite', elite: true, n: 1, gold: 260, title: 'A champion in the wilds', where: 'anywhere beyond the walls', min: 3 },
];
export const RENOWN = [[0, 'Stranger'], [2, 'Friend of Ashvale'], [5, 'Protector'], [9, 'Champion of the Vale'], [14, 'Thane']];
export const renownRank = (n) => { let r = RENOWN[0]; for (const x of RENOWN) if (n >= x[0]) r = x; return r[1]; };

export const xpForLevel = (lvl) => 80 + lvl * 70;
