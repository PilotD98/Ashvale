// Onboarding and contextual tips. A new game walks through the basics as small cards beside the screen:
// each card waits until it is relevant, goes away when the player does the thing (or dismisses it), and is
// never shown again. Later tips fire once on their first occasion (first elite, first delve door...).
// Which hints have been seen is kept in localStorage, not in the save, so a second character is not taught twice.
// The pause menu's Help entry lists every hint seen so far.
import { G } from './state.js';
import { on, registerHud, registerAction, registerPauseItem } from './ext.js';
import { showPanel, esc } from './ui.js';
import { glyph, registerKey, bindAction } from './keys.js';
import { O, toggleRow } from './opts.js';
import { addSettingsRow } from './settings.js';
import { currentBoss, lockTarget } from './hudx.js';

const KEY = 'ashvale_hints_v1';
let seen = {};
try { seen = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { seen = {}; }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* storage unavailable */ } };

// did(): things the player has done since the card came up (set from events and polled state)
const flags = {};
const did = (k) => !!flags[k];
const k = (id) => `[${glyph(id)}]`;
// guide: true marks the opening sequence (shown in order, one at a time). Others are contextual: `when` starts them.
// `done` ends a card early; without it the card stays for `hold` seconds.
export const HINTS = [
  { id: 'move', guide: true, title: 'Walking', text: () => `Move with ${k('forward')} ${k('left')} ${k('back')} ${k('right')}. Hold ${k('sprint')} to run and press ${k('jump')} to jump.`, done: () => did('moved') },
  { id: 'look', guide: true, title: 'Looking', text: () => `Turn with the ${glyph('look').toLowerCase()}. The strip at the top is your compass: ▼ marks where a tracked quest wants you, with the distance.`, done: () => did('looked') },
  { id: 'attack', guide: true, title: 'Striking', text: () => `${k('attack')} swings your blade. Three quick blows chain into a finisher. Hold it for a power attack that staggers.`, done: () => did('swung') },
  { id: 'block', guide: true, title: 'Guarding', text: () => `Hold ${k('block')} to block. Raise your guard in the last instant before a blow lands and you parry it: no harm done, and the foe reels. The ring round the crosshair shows the instant.`, done: () => did('blocked') },
  { id: 'dodge', guide: true, title: 'Sidestepping', text: () => `${k('dodge')} hops aside and nothing can touch you for a moment. A red ring on the ground means a heavy blow is coming: step out of it.`, done: () => did('dodged') },
  { id: 'cast', guide: true, title: 'Spells', text: () => `Keys ${k('hotbar')} use the spells and powers on your hotbar. Firebolt is on 1. Arrange them under Magic ${k('magic')}.`, done: () => did('cast') },
  { id: 'potion', guide: true, title: 'Potions', text: () => `${k('heal')} drinks a health potion, ${k('mana')} a magicka potion. The counts are on the right of the hotbar.`, hold: 9, done: () => did('potion') },
  { id: 'journal', guide: true, title: 'The journal', text: () => `${k('quests')} opens your quests. Pin the ones you want to follow: pinned quests show on the tracker, the compass and the map. ${k('inventory')} is your pack, ${k('skills')} your skills.`, done: () => did('journal') },
  { id: 'map', guide: true, title: 'The map', text: () => `${k('map')} opens the map. The wheel zooms, dragging moves it, and a right-click sets a pin of your own. Dark ground is where you have not been.`, done: () => did('map') },
  { id: 'travel', guide: true, title: 'Fast travel', text: () => 'On the map, click any place you have discovered to travel there. It takes time, and you cannot leave with foes on your heels.', hold: 10, when: () => Object.keys(G.flags.discovered).length >= 2 },
  { id: 'save', guide: true, title: 'Saving', text: () => `The game saves itself about once a minute. ${k('quicksave')} saves at once. The pause menu keeps three save slots.`, hold: 9 },
  // ---- contextual
  { id: 'shout', title: 'The Voice', text: () => `You know a Word of Power. ${k('shout')} shouts: it staggers what stands before you, and drags a dragon out of the sky.`, hold: 10, when: () => G.flags.shout },
  { id: 'elite', title: 'An elite', text: () => 'A foe with ★ by its name is an elite: tougher, with one twist to how it fights, named in front of its name. It always carries a rune.', hold: 10, when: () => G.enemies.some(e => e.elite && !e.dead && e.state === 'chase' && near(e, 30)) },
  { id: 'delve', title: 'A delve', text: () => 'This door leads to a delve: a run of rooms that ends in a boss and a chest. Inside, the corner map shows the rooms. Leave by the door and it will be as it was.', hold: 11, when: () => G.interact && /^Enter /.test(G.interact.label) && G.interactables.some(i => i.delve && near(i, 6)) },
  { id: 'jewel', title: 'Jewelry', text: () => `You found a ring or an amulet. Wear it from the Inventory ${k('inventory')}. The colour of its name is its rarity; what you do not want can be broken down.`, hold: 10, when: () => did('jewel') },
  { id: 'level', title: 'A new level', text: () => `You have grown. Open Skills ${k('skills')} to raise an attribute and spend your perk point among the stars.`, hold: 10, when: () => did('level') },
  { id: 'stagger', title: 'Staggered', text: () => 'The thin gold bar under a foe is its poise. Empty it with heavy blows and it reels, open to harder hits.', hold: 9, when: () => did('stagger') },
  { id: 'lock', title: 'Lock on', text: () => `${k('lockon')} fixes your eyes on the foe in front of you. Press it again to let go.`, hold: 9, when: () => G.enemies.filter(e => !e.dead && e.state === 'chase' && near(e, 14)).length >= 2, done: () => did('lock') },
  { id: 'lowhp', title: 'Badly hurt', text: () => `The edges of your sight darken when you are close to death. Drink ${k('heal')}, or break away: out of a fight your wounds knit by themselves.`, hold: 9, when: () => !G.player.dead && G.player.hp / G.player.maxHp < 0.25 },
  { id: 'sneak', title: 'Sneaking', text: () => 'Crouched, you are harder to notice, more so from behind and at night. A blow on a foe that has not seen you strikes for double or more.', hold: 9, when: () => G.player.crouch },
  { id: 'boss', title: 'A great foe', text: () => 'The bar across the top is a boss. The marks on it are thirds of its health: at each one the fight changes.', hold: 10, when: () => did('boss') },
  { id: 'photo', title: 'Photo mode', text: () => `${k('photo')} stops the world and frees the camera, for a picture of the valley.`, hold: 8, when: () => did('vista') },
];
const near = (o, r) => { const P = G.player; return (o.pos.x - P.pos.x) ** 2 + (o.pos.z - P.pos.z) ** 2 < r * r; };
const byId = {}; for (const h of HINTS) byId[h.id] = h;

// ---------------------------------------------------------------- watching what the player does
on('cast', () => { flags.cast = 1; }); on('potion', () => { flags.potion = 1; }); on('dodge', () => { flags.dodged = 1; });
on('parry', () => { flags.blocked = 1; }); on('levelUp', () => { flags.level = 1; }); on('jewel', () => { flags.jewel = 1; });
on('discover', (id) => { if (id !== 'ashvale') flags.vista = 1; });
let yaw0 = null, pos0 = null;
function poll() {
  const P = G.player;
  if (!pos0) { pos0 = P.pos.clone(); yaw0 = P.yaw; }
  if (P.pos.distanceTo(pos0) > 4) flags.moved = 1;
  if (Math.abs(P.yaw - yaw0) > 0.8) flags.looked = 1;
  if (P.swingT > 0) flags.swung = 1;
  if (P.blocking) flags.blocked = 1;
  if (G.enemies.some(e => !e.dead && e.stunT > 0.5 && near(e, 12))) flags.stagger = 1;
  if (currentBoss()) flags.boss = 1;
  if (lockTarget()) flags.lock = 1;
}
// journal and map are open while the sim is stopped, so they are noticed from the frame event
on('frame', () => { if (G.ui === 'journal') { flags.journal = 1; if (document.getElementById('mapcv')) flags.map = 1; } });

// ---------------------------------------------------------------- the card
const card = document.createElement('div'); card.id = 'hintcard';
card.innerHTML = '<div class="ht"></div><div class="hx"></div><div class="hk"></div>';
document.getElementById('hud').appendChild(card);
let cur = null, curT = 0, gap = 2, pollT = 0, guideOn = false;
function show(h) {
  cur = h; curT = 0;
  card.querySelector('.ht').textContent = h.title; card.querySelector('.hx').textContent = h.text();
  card.querySelector('.hk').textContent = `${glyph('dismiss')} dismiss${h.guide ? ' · skip the whole guide in the pause menu, under Help' : ''}`;
  card.className = 'show' + (h.guide ? ' guide' : '');
  if (h.guide) for (const f of ['moved', 'looked', 'swung', 'blocked', 'dodged', 'cast', 'potion', 'journal', 'map']) delete flags[f];   // a guide card wants the deed done after it appears
  pos0 = null;
}
function finish(markSeen = true) { if (!cur) return; if (markSeen) { seen[cur.id] = 1; store(); } cur = null; card.className = ''; gap = 1.2; }
export function dismissHint() { if (cur) finish(); }
registerKey({ id: 'dismiss', group: 'World', label: 'Dismiss a hint', def: ['Backspace'] });
bindAction('dismiss', dismissHint);
export const currentHint = () => (cur ? cur.id : null);
export const hintsSeen = () => Object.keys(seen).filter(id => byId[id]);

registerHud((dt) => {
  if (!O.hints || seen.__skip) { if (cur) finish(false); return; }
  pollT -= dt;
  if (pollT > 0) return;
  const step = 0.25 - pollT; pollT = 0.25;
  poll();
  if (cur) {
    curT += step;
    if ((cur.done && curT > 1.2 && cur.done()) || curT > (cur.hold || 40)) finish();
    return;
  }
  gap -= step;
  if (gap > 0 || G.player.dead) return;
  // contextual tips come first (their moment passes); otherwise the next card of the opening guide
  for (const h of HINTS) if (!h.guide && !seen[h.id] && h.when()) { show(h); return; }
  if (guideOn) {
    const h = HINTS.find(x => x.guide && !seen[x.id]);
    if (!h) { guideOn = false; return; }
    if (!h.when || h.when()) show(h);
  }
});
on('newGame', () => { finish(false); for (const f in flags) delete flags[f]; pos0 = null; guideOn = true; gap = 4; });
on('load', () => { finish(false); for (const f in flags) delete flags[f]; pos0 = null; guideOn = false; });

// ---------------------------------------------------------------- Help (pause menu)
function renderHelp() {
  const ids = hintsSeen();
  const list = ids.length ? ids.map(id => `<div class="helprow"><b>${esc(byId[id].title)}</b><span>${esc(byId[id].text())}</span></div>`).join('') : '<p class="dim">Nothing yet. Hints you have been shown are kept here to read again.</p>';
  const ui = G.ui;
  showPanel(`<div class="title small wide"><div class="logo">Help</div><div class="helplist">${list}</div>
    <p class="dim small">${ids.length} of ${HINTS.length} hints seen. ${seen.__skip ? 'The guide is switched off.' : ''}</p>
    <div class="menu row"><button data-act="hintSkip">${seen.__skip ? 'Turn hints back on' : 'Skip the guide'}</button><button data-act="hintReset">Show every hint again</button><button data-act="back" data-arg="pause">Back</button></div></div>`, 'full dim');
  G.ui = ui;
}
registerAction('help', renderHelp);
registerAction('hintSkip', () => { if (seen.__skip) delete seen.__skip; else { seen.__skip = 1; finish(false); } store(); renderHelp(); });
registerAction('hintReset', () => { seen = {}; store(); guideOn = true; gap = 2; renderHelp(); });
registerPauseItem(() => '<button data-act="help">Help</button>');
addSettingsRow(toggleRow('Interface', 'Hints', 'hints', 'Cards that explain a thing the first time it matters. Help in the pause menu lists the ones seen.'));
if (typeof window !== 'undefined') (window.__mods || (window.__mods = {})).hints = { HINTS, currentHint, hintsSeen, dismissHint, flags, reset: () => { seen = {}; store(); } };
