// Rarity gear: rings and amulets with rolled affixes, found on corpses, in chests, from bounties and delves.
// Two extra equipment slots (ring, amulet), a capped pouch in the Inventory tab, selling and salvaging into
// arcane dust, and Old Hilde reworking a worn piece for dust and gold. Everything plugs in through ext.js:
// stats through one stat provider, unique effects through events and the pre-damage hook.
import { G } from './state.js';
import { on, emit, addStatProvider, refreshStats, registerInvSection, registerAction, registerSideWork, addHitMod } from './ext.js';
import { notify, refreshPanel, esc } from './ui.js';
import { sfx } from './audio.js';
import { syncStatBonuses, meleeDamage, maxSp } from './player.js';
import { damageEnemy } from './entities.js';
import { sellPrice } from './logic.js';

export const SLOTS = ['ring', 'amulet'];
export const BAG_CAP = 30;
export const RARITY = [
  { name: 'Common',    color: '#c9c4b8', mul: 1,    affixes: 1, sell: 1,  dust: 1 },
  { name: 'Fine',      color: '#6fcf6a', mul: 1.1,  affixes: 2, sell: 2,  dust: 2 },
  { name: 'Rare',      color: '#5aa7ff', mul: 1.2,  affixes: 3, sell: 4,  dust: 5 },
  { name: 'Epic',      color: '#b97aff', mul: 1.35, affixes: 4, sell: 8,  dust: 12 },
  { name: 'Legendary', color: '#ff9d3a', mul: 1.5,  affixes: 4, sell: 16, dust: 30 },
];
// Affix pool. A roll is lo..hi at item level 1, grows by `g` per level and by the rarity multiplier.
// pct affixes are percentages; `neg` means the stat is a reduction (damage taken). `stat` is the ext.js stat key.
export const AFFIXES = {
  wdmg:  { stat: 'dmgMul',      lo: 3,   hi: 6,   g: 0.06, pct: true, label: 'weapon damage',     pre: 'Keen',      suf: 'of the Wolf' },
  sdmg:  { stat: 'spellMul',    lo: 3,   hi: 6,   g: 0.06, pct: true, label: 'spell damage',      pre: 'Runed',     suf: 'of Embers' },
  armor: { stat: 'armor',       lo: 4,   hi: 8,   g: 0.10,            label: 'armor',             pre: 'Warded',    suf: 'of the Shieldwall' },
  hp:    { stat: 'maxHp',       lo: 6,   hi: 12,  g: 0.12,            label: 'health',            pre: 'Hale',      suf: 'of the Bear' },
  mp:    { stat: 'maxMp',       lo: 6,   hi: 12,  g: 0.12,            label: 'magicka',           pre: 'Deep',      suf: 'of the Well' },
  sp:    { stat: 'maxSp',       lo: 6,   hi: 12,  g: 0.12,            label: 'stamina',           pre: 'Tireless',  suf: 'of the Stag' },
  crit:  { stat: 'critChance',  lo: 1.5, hi: 3,   g: 0.04, pct: true, label: 'critical chance',   pre: 'Cruel',     suf: 'of the Hawk' },
  leech: { stat: 'lifesteal',   lo: 1,   hi: 2,   g: 0.04, pct: true, label: 'life stolen',       pre: 'Thirsting', suf: 'of the Leech' },
  gold:  { stat: 'goldMul',     lo: 5,   hi: 10,  g: 0.04, pct: true, label: 'gold found',        pre: 'Gilded',    suf: 'of the Magpie' },
  xp:    { stat: 'xpMul',       lo: 3,   hi: 6,   g: 0.03, pct: true, label: 'experience',        pre: 'Wise',      suf: 'of the Elder' },
  speed: { stat: 'speedMul',    lo: 2,   hi: 4,   g: 0.03, pct: true, label: 'move speed',        pre: 'Fleet',     suf: 'of the Hare' },
  regen: { stat: 'hpRegen',     lo: 0.3, hi: 0.6, g: 0.08, dec: true, label: 'health a second',   pre: 'Mending',   suf: 'of the Hearth' },
  ward:  { stat: 'dmgTakenMul', lo: 2,   hi: 4,   g: 0.04, pct: true, neg: true, label: 'damage taken', pre: 'Stalwart', suf: 'of the Oak' },
};
const AFFIX_KEYS = Object.keys(AFFIXES);
const BASES = { ring: ['Band', 'Signet', 'Loop', 'Seal'], amulet: ['Pendant', 'Torc', 'Charm', 'Talisman'] };
const METALS = [[4, 'Copper'], [7, 'Bronze'], [10, 'Silver'], [14, 'Gold'], [18, 'Moonsilver'], [99, 'Starmetal']];
// Hand-made Legendaries. Three fixed affixes, one random, and an effect nothing else has.
export const UNIQUES = {
  secondWind:   { slot: 'ring',   name: 'Ring of the Second Wind',   fx: 'Each kill restores 25 stamina.', aff: ['sp', 'speed', 'wdmg'] },
  wardenSignet: { slot: 'ring',   name: "Greywatch Warden's Signet", fx: 'A parried attacker is cut as if you had struck it.', aff: ['armor', 'ward', 'hp'] },
  gambler:      { slot: 'ring',   name: "Gambler's Band",            fx: 'Purses taken from the dead hold half again as much gold.', aff: ['gold', 'crit', 'sp'] },
  hollowHeart:  { slot: 'ring',   name: 'The Hollow Heart',          fx: 'Each kill heals you for 8% of your health.', aff: ['leech', 'hp', 'sdmg'] },
  huntsmanEye:  { slot: 'amulet', name: "Huntsman's Eye",            fx: 'Your first blow against each enemy is a critical hit.', aff: ['crit', 'wdmg', 'speed'] },
  ember:        { slot: 'amulet', name: "Vyrmathax's Ember",         fx: 'Your melee blows set enemies burning.', aff: ['wdmg', 'sdmg', 'hp'] },
  stormTorc:    { slot: 'amulet', name: "Stormcaller's Torc",        fx: 'Your Shout returns a third sooner.', aff: ['mp', 'sdmg', 'regen'] },
  frostFang:    { slot: 'amulet', name: "Frostmaw's Fang",           fx: 'You deal 20% more damage to slowed or staggered enemies.', aff: ['wdmg', 'crit', 'armor'] },
};

// ---------------------------------------------------------------- state
const fresh = () => ({ ring: null, amulet: null, bag: [], dust: 0, pity: 0, dry: 0, seq: 1, sort: 'rarity', found: 0 });
let J = fresh();
let bonus = {}, fx = {};          // cached stat block and active unique effects, rebuilt when what is worn changes

const clampI = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
export function affixValue(k, q, ilvl, rar) {
  const A = AFFIXES[k], v = (A.lo + q * (A.hi - A.lo)) * (1 + A.g * (ilvl - 1)) * RARITY[rar].mul;
  return A.pct || A.dec ? Math.max(0.1, Math.round(v * 10) / 10) : Math.max(1, Math.round(v));
}
export function affixText(a) {
  const A = AFFIXES[a.k];
  return `${A.neg ? '−' : '+'}${A.pct || A.dec ? a.v.toFixed(1) : a.v}${A.pct ? '%' : ''} ${A.label}`;
}
function nameOf(it) {
  if (it.u && UNIQUES[it.u]) return UNIQUES[it.u].name;
  const metal = METALS.find(m => it.ilvl < m[0])[1], a = it.aff;
  return `${it.rar === 4 ? 'Exalted ' : ''}${AFFIXES[a[0].k].pre} ${metal} ${BASES[it.slot][it.base % 4]}${a[1] ? ' ' + AFFIXES[a[1].k].suf : ''}`;
}
function rollAffix(it, rnd, taken) {
  const pool = AFFIX_KEYS.filter(k => !taken.includes(k));
  const k = pool[Math.floor(rnd() * pool.length)], q = Math.round(rnd() * 1000) / 1000;
  return { k, q, v: affixValue(k, q, it.ilvl, it.rar) };
}
function rollRarity(min, luck, rnd) {
  // luck leans the table toward the better end; `min` cuts off the bottom
  const w = [52, 30, 13, 4, 1].map((x, i) => (i < min ? 0 : x * (1 + luck * i)));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 5; i++) { r -= w[i]; if (r < 0) return i; }
  return 4;
}
// Make one piece. o: { slot, ilvl, min (lowest rarity), luck, rar (force), unique (force id) }.
export function generate(o = {}, rnd = Math.random) {
  const rar = o.unique ? 4 : o.rar ?? rollRarity(o.min || 0, o.luck || 0, rnd);
  let slot = o.unique ? UNIQUES[o.unique].slot : o.slot || (rnd() < 0.5 ? 'ring' : 'amulet');
  const it = { id: J.seq++, slot, base: Math.floor(rnd() * 4), rar, ilvl: clampI(o.ilvl || 1, 1, 30), aff: [] };
  if (rar === 4) {
    // a Legendary drop is always one of the named pieces; ones you do not own yet come first
    const own = (id) => SLOTS.some(s => J[s] && J[s].u === id) || J.bag.some(b => b.u === id);
    const ids = Object.keys(UNIQUES).filter(id => UNIQUES[id].slot === slot), neu = ids.filter(id => !own(id));
    const pool = neu.length ? neu : ids;
    it.u = o.unique || pool[Math.floor(rnd() * pool.length)];
    for (const k of UNIQUES[it.u].aff) { const q = Math.round((0.4 + rnd() * 0.6) * 1000) / 1000; it.aff.push({ k, q, v: affixValue(k, q, it.ilvl, rar) }); }
  }
  while (it.aff.length < RARITY[rar].affixes) it.aff.push(rollAffix(it, rnd, it.aff.map(a => a.k)));
  it.name = nameOf(it);
  return it;
}
export const score = (it) => (it ? it.aff.reduce((s, a) => s + a.v / AFFIXES[a.k].hi * 10, it.u ? 15 : 0) : 0);
export const sellValue = (it) => sellPrice(Math.round((6 + it.ilvl * 3) * RARITY[it.rar].sell));
export const dustValue = (it) => RARITY[it.rar].dust + Math.floor(it.ilvl / 6);

// ---------------------------------------------------------------- stats and unique effects
function recalc() {
  const o = {}; fx = {};
  for (const s of SLOTS) {
    const it = J[s]; if (!it) continue;
    if (it.u) fx[it.u] = true;
    for (const a of it.aff) {
      const A = AFFIXES[a.k];
      if (A.stat.endsWith('Mul')) o[A.stat] = (o[A.stat] ?? 1) * (1 + (A.neg ? -a.v : a.v) / 100);
      else o[A.stat] = (o[A.stat] || 0) + (A.pct ? a.v / 100 : a.v);
    }
  }
  bonus = o;
  refreshStats();
  if (G.player) syncStatBonuses();
}
addStatProvider(() => bonus);

addHitMod((e, h) => {
  if (!e._struck) { e._struck = true; if (fx.huntsmanEye && !h.crit) { h.dmg *= 2; h.crit = true; } }
  if (fx.frostFang && (e.slowT > 0 || e.stunT > 0)) h.dmg *= 1.2;
});
on('hit', (e, dmg, o) => { if (fx.ember && o.melee && !e.dead) e.burnT = Math.max(e.burnT, 3); });
on('kill', () => {
  const P = G.player;
  if (fx.secondWind) P.sp = Math.min(maxSp(), P.sp + 25);
  if (fx.hollowHeart && !P.dead) P.hp = Math.min(P.maxHp, P.hp + P.maxHp * 0.08);
});
on('parry', (src) => { if (fx.wardenSignet && src && src.def && !src.dead && src.hp > 0) damageEnemy(src, meleeDamage() * 0.8, { color: 0xfff2c0 }); });
on('shout', () => { if (fx.stormTorc) G.player.shoutCd *= 0.67; });

// ---------------------------------------------------------------- finding, wearing, selling
function toast(it, verb = 'Found') { notify(`${verb}: ${it.name}  (${RARITY[it.rar].name} ${it.slot}, level ${it.ilvl})`, 'jw r' + it.rar); }
export function give(it, silent = false) {
  J.found++;
  if (it.rar >= 2) J.dry = 0; else J.dry++;
  emit('jewel', it);
  if (J.bag.length >= BAG_CAP) {
    const d = dustValue(it); J.dust += d;
    if (!silent) notify(`Your jewelry pouch is full: ${it.name} was broken down for ${d} arcane dust`, 'warn');
    emit('salvage', it, d);
    return it;
  }
  J.bag.push(it);
  if (!silent) { toast(it); sfx.jewel(); }
  return it;
}
// A drop from the world. Leans toward the slot you are weaker in and gets luckier the longer you go without a Rare.
function drop(ilvl, min = 0, luck = 0) {
  const weak = score(J.ring) <= score(J.amulet) ? 'ring' : 'amulet', other = weak === 'ring' ? 'amulet' : 'ring';
  J.pity = 0;
  return give(generate({ slot: Math.random() < 0.65 ? weak : other, ilvl, min, luck: luck + Math.min(J.dry, 12) * 0.12 }));
}
const find = (id) => J.bag.findIndex(b => b.id === +id);
export function equip(id) {
  const i = find(id); if (i < 0) return false;
  const it = J.bag[i], old = J[it.slot];
  J.bag.splice(i, 1); if (old) J.bag.push(old);
  J[it.slot] = it; recalc(); sfx.pickup();
  return true;
}
export function unequip(slot) {
  const it = J[slot]; if (!it) return false;
  if (J.bag.length >= BAG_CAP) { notify('Your jewelry pouch is full', 'warn'); return false; }
  J[slot] = null; J.bag.push(it); recalc();
  return true;
}
export function sellItem(id) {
  const i = find(id); if (i < 0) return 0;
  const it = J.bag.splice(i, 1)[0], p = sellValue(it);
  G.gold += p; sfx.gold(); notify(`Sold ${it.name} for ${p} gold`, 'gold');
  return p;
}
export function salvage(id, quiet = false) {
  const i = find(id); if (i < 0) return 0;
  const it = J.bag.splice(i, 1)[0], d = dustValue(it);
  J.dust += d; emit('salvage', it, d);
  if (!quiet) { sfx.mine(); notify(`${it.name} broken down: +${d} arcane dust`); }
  return d;
}
function sorted() {
  const by = { rarity: (a, b) => b.rar - a.rar || b.ilvl - a.ilvl || score(b) - score(a), level: (a, b) => b.ilvl - a.ilvl || b.rar - a.rar, kind: (a, b) => a.slot.localeCompare(b.slot) || b.rar - a.rar || b.ilvl - a.ilvl };
  return J.bag.slice().sort(by[J.sort] || by.rarity);
}

// ---------------------------------------------------------------- Old Hilde: reroll and upgrade
export const rerollCost = (it) => ({ dust: 2 + it.rar * 2, gold: 15 * it.ilvl });
export const upgradeCost = (it) => ({ dust: [4, 10, 25, 60][it.rar], gold: [60, 150, 400, 1000][it.rar] });
const canPay = (c) => J.dust >= c.dust && G.gold >= c.gold;
const pay = (c) => { J.dust -= c.dust; G.gold -= c.gold; };
export function reroll(it, i, rnd = Math.random) {
  const c = rerollCost(it); if (!it.aff[i] || !canPay(c)) return false;
  pay(c);
  it.aff[i] = rollAffix(it, rnd, it.aff.map(a => a.k));   // never the affix it had, never one it already carries
  it.name = nameOf(it); recalc(); emit('reforge', 'reroll', it);
  return true;
}
export function upgrade(it, rnd = Math.random) {
  if (it.rar >= 4) return false;
  const c = upgradeCost(it); if (!canPay(c)) return false;
  pay(c); it.rar++;
  for (const a of it.aff) a.v = affixValue(a.k, a.q, it.ilvl, it.rar);
  while (it.aff.length < RARITY[it.rar].affixes) it.aff.push(rollAffix(it, rnd, it.aff.map(a => a.k)));
  it.name = nameOf(it); recalc(); emit('reforge', 'upgrade', it);
  return true;
}
const costText = (c) => `${c.dust} dust, ${c.gold} gold`;
function pieceNode(n, h, slot) {
  const it = J[slot], back = { label: 'Back', fn: () => jewelNode(n, h) };
  if (!it) return jewelNode(n, h);
  const opts = it.aff.map((a, i) => ({ label: `Reroll "${affixText(a)}"  [${costText(rerollCost(it))}]`, fn: () => {
    if (!reroll(it, i)) return h.node(n.name, `That wants ${costText(rerollCost(it))}, dearie. You have ${J.dust} dust and ${G.gold} gold.`, [back]);
    sfx.heal(); notify(`${it.name}: now ${affixText(it.aff[i])}`, 'jw r' + it.rar);
    return pieceNode(n, h, slot);
  } }));
  if (it.rar < 4) opts.push({ label: `Raise it to ${RARITY[it.rar + 1].name}  [${costText(upgradeCost(it))}]`, fn: () => {
    if (!upgrade(it)) return h.node(n.name, `Too rich for what you carry. ${costText(upgradeCost(it))}; you have ${J.dust} dust and ${G.gold} gold.`, [back]);
    sfx.forge(); notify(`Raised to ${RARITY[it.rar].name}: ${it.name}`, 'jw r' + it.rar);
    return pieceNode(n, h, slot);
  } });
  return h.node(n.name, `${it.name}. ${RARITY[it.rar].name}, level ${it.ilvl}. It carries: ${it.aff.map(affixText).join(', ')}.${it.u ? ' ' + UNIQUES[it.u].fx : ''} I can burn one working out and let another settle in, or feed the whole piece until it is something finer. You have ${J.dust} dust.`, [...opts, back]);
}
function jewelNode(n, h) {
  const opts = SLOTS.filter(s => J[s]).map(s => ({ label: `My ${s}: ${J[s].name}`, fn: () => pieceNode(n, h, s) }));
  return h.node(n.name, opts.length ? `Rings and charms hold a working the way a cup holds water. Break the ones you do not want into dust, and I can pour that dust into the ones you wear. You have ${J.dust} arcane dust.`
    : `Put on the piece you want worked, dearie. I do not rummage in other people's pouches. You have ${J.dust} arcane dust.`, [...opts, { label: 'Back', fn: () => h.dialogue(n) }]);
}
registerSideWork('hilde', (n, h) => (J.ring || J.amulet || J.bag.length || J.dust ? [{ label: 'Rework my jewelry. (Arcane dust)', fn: () => jewelNode(n, h) }] : []));

// ---------------------------------------------------------------- drops
on('loot', (e, L) => {
  const lvl = e.lvl || 1, boss = !!e.def.boss;
  let ch = 0.06 + lvl * 0.012 + J.pity * 0.02, min = 0, luck = 0;
  if (e.elite) { ch = 0.6; luck = 1; }
  if (boss) { ch = 1; min = e.type === 'dragon' ? 3 : 2; luck = 1.5; }
  if (Math.random() >= ch) { J.pity++; return; }
  drop(Math.round((lvl + G.player.level) / 2) + (e.elite ? 1 : 0) + (boss ? 1 : 0), min, luck);
  L.taken = true;
});
on('chest', () => { if (Math.random() < 0.4 + J.pity * 0.02) drop(G.player.level + 1, 0, 0.5); else J.pity++; });
on('bounty', () => drop(G.player.level + 1, 1, 0.5));
// delves (emitted by the instances module): the boss chest and the clear reward always pay out, better by tier
on('instanceLoot', (d) => { const t = (d && d.tier) || 0; drop(G.player.level + t * 2, Math.min(3, t), 0.5 + t); });
on('instanceClear', (d) => { const t = (d && d.tier) || 0; drop(G.player.level + 1 + t * 2, Math.min(3, t + 1), 1 + t); });

// ---------------------------------------------------------------- inventory section
const nm = (it) => `<span class="jn" data-r="${it.rar}" style="color:${RARITY[it.rar].color}">${esc(it.name)}</span>`;   // data-r: the colour-blind option marks rarity with pips (style.css)
function compare(it) {
  const cur = J[it.slot]; if (!cur) return '<span class="dim">nothing worn in that slot</span>';
  const m = {}; for (const a of it.aff) m[a.k] = a.v; for (const a of cur.aff) m[a.k] = (m[a.k] || 0) - a.v;
  const parts = Object.keys(m).filter(k => Math.abs(m[k]) > 0.04).map(k => {
    const A = AFFIXES[k], v = m[k], good = v > 0;
    return `<b class="${good ? 'up' : 'dn'}">${good ? '▲' : '▼'} ${A.pct || A.dec ? Math.abs(v).toFixed(1) : Math.abs(v)}${A.pct ? '%' : ''} ${A.label}</b>`;
  });
  return `<span class="dim">against worn:</span> ${parts.join(' ') || '<span class="dim">the same</span>'}`;
}
function jewelryHTML() {
  let h = `<h3>Jewelry <span class="dim small" style="letter-spacing:0;text-transform:none">✦ ${J.dust} arcane dust</span></h3>`;
  for (const s of SLOTS) {
    const it = J[s];
    h += it ? `<div class="jw eq"><div class="jwh">${nm(it)}<span class="dim small">${s} · ${RARITY[it.rar].name} · level ${it.ilvl}</span></div>
        <div class="jwl"><span class="small">${it.aff.map(affixText).join(' · ')}</span><button data-act="jwOff" data-arg="${s}">Remove</button></div>${it.u ? `<div class="jwfx small">${esc(UNIQUES[it.u].fx)}</div>` : ''}</div>`
      : `<div class="jw empty"><div class="jwh"><span class="dim">No ${s} worn</span></div></div>`;
  }
  const low = J.bag.filter(b => b.rar === 0).length;
  h += `<div class="jwbar"><span class="dim small">Pouch ${J.bag.length}/${BAG_CAP}</span><span class="dim small">Sort</span>${['rarity', 'level', 'kind'].map(k => `<button class="mini ${J.sort === k ? 'on' : ''}" data-act="jwSort" data-arg="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
    ${low ? `<button class="mini" data-act="jwBulk" style="margin-left:auto">Salvage ${low} Common</button>` : ''}</div>`;
  for (const it of sorted()) {
    h += `<div class="jw"><div class="jwh">${nm(it)}<span class="dim small">${it.slot} · ${RARITY[it.rar].name} · level ${it.ilvl}</span></div>
      <div class="small">${it.aff.map(affixText).join(' · ')}</div>${it.u ? `<div class="jwfx small">${esc(UNIQUES[it.u].fx)}</div>` : ''}
      <div class="jwl"><span class="jwc small">${compare(it)}</span><button data-act="jwOn" data-arg="${it.id}">Wear</button><button data-act="jwSell" data-arg="${it.id}">◉ ${sellValue(it)}</button><button data-act="jwDust" data-arg="${it.id}" title="Break down into arcane dust">✦ ${dustValue(it)}</button></div></div>`;
  }
  if (!J.bag.length) h += '<p class="dim small">Your pouch is empty. Rings and amulets turn up on the dead, in chests and as bounty pay; elites and bosses carry the best.</p>';
  else h += '<p class="dim small">◉ sells a piece, ✦ breaks it into arcane dust. Old Hilde reworks the pieces you wear for dust and gold.</p>';
  return h;
}
registerInvSection(jewelryHTML);
registerAction('jwOn', (id) => { equip(id); refreshPanel(); });
registerAction('jwOff', (s) => { unequip(s); refreshPanel(); });
registerAction('jwSell', (id) => { sellItem(id); refreshPanel(); });
registerAction('jwDust', (id) => { salvage(id); refreshPanel(); });
registerAction('jwSort', (k) => { J.sort = k; refreshPanel(); });
registerAction('jwBulk', () => {
  let d = 0, n = 0;
  for (const it of J.bag.filter(b => b.rar === 0)) { d += salvage(it.id, true); n++; }
  if (n) { sfx.mine(); notify(`${n} common piece${n === 1 ? '' : 's'} broken down: +${d} arcane dust`); }
  refreshPanel();
});

// ---------------------------------------------------------------- persistence
const valid = (it) => it && SLOTS.includes(it.slot) && RARITY[it.rar] && Array.isArray(it.aff) && it.aff.length && it.aff.every(a => AFFIXES[a.k] && a.v > 0) && (!it.u || UNIQUES[it.u]);
on('save', (d) => { d.gear = J; });
on('load', (d) => {
  J = Object.assign(fresh(), d.gear ? JSON.parse(JSON.stringify(d.gear)) : null);
  for (const s of SLOTS) if (!valid(J[s]) || J[s].slot !== s) J[s] = null;
  J.bag = (Array.isArray(J.bag) ? J.bag : []).filter(valid).slice(0, BAG_CAP);
  recalc();
});
on('newGame', () => { J = fresh(); recalc(); });

// handle for the other progression modules and for scripted tests
export const gear = { get state() { return J; }, generate, give, equip, unequip, sellItem, salvage, reroll, upgrade, score, affixValue, RARITY, AFFIXES, UNIQUES, BAG_CAP };
(G.prog || (G.prog = {})).gear = gear;
