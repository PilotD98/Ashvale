// Helpers shared by the story tests (same idea as /home/claude/ashtools/atest.py).
const G = __G, { PL, LG, UI, EN } = __mods, ST = window.__story, out = {};
const P = () => G.player;
const step = (n, dt = 0.033) => __step(n, dt, false);
const face = (x, z) => { const p = P(); p.yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z)); p.pitch = 0; };
const panelOpts = () => [...document.querySelectorAll('#panel [data-act="opt"]')].map(b => b.textContent.replace(/^\d+/, ''));
const say = () => (document.querySelector('#panel .say') || {}).textContent || '';
const closeAll = () => { if (G.ui) { G.ui = null; document.getElementById('panel').classList.add('hidden'); document.getElementById('panel').innerHTML = ''; } };
const pick = (re) => { const o = panelOpts(); const i = o.findIndex(t => re.test(t)); if (i < 0) throw new Error('no option ' + re + ' in ' + JSON.stringify(o) + ' :: ' + say()); UI.chooseOption(i); return o[i]; };
const hasOpt = (re) => panelOpts().some(t => re.test(t));
const calm = () => { for (const e of G.enemies) if (!e.dead && e.state === 'chase') e.state = 'idle'; };
const talk = (id) => { closeAll(); const n = G.npcs.find(n => n.id === id); if (!n) throw new Error('no npc ' + id); const p = P(); p.pos.set(n.pos.x + 1.6, n.pos.y, n.pos.z + 1.6); face(n.pos.x, n.pos.z); p.vel.set(0, 0, 0); G.interact = null; const it0 = LG.findInteractable(); const it = it0 && /Talk to/.test(it0.label) ? it0 : (step(1), LG.findInteractable()); if (!it || !/Talk to/.test(it.label)) throw new Error('cannot talk to ' + id + ' got ' + (it && it.label)); it.act(); return panelOpts(); };
// walk up to a story interactable by id and use it through findInteractable, the way the E key does
const use = (id) => { closeAll(); const it = G.interactables.find(i => i.sid === id); if (!it) throw new Error('no interactable ' + id); if (it.gone) throw new Error('interactable hidden: ' + id); const p = P(); p.pos.set(it.pos.x + 0.9, it.pos.y, it.pos.z + 0.9); p.vel.set(0, 0, 0); face(it.pos.x, it.pos.z); let f = LG.findInteractable(); if (!f || f.label !== it.label) { step(1); p.pos.set(it.pos.x + 0.9, it.pos.y, it.pos.z + 0.9); face(it.pos.x, it.pos.z); step(1); f = LG.findInteractable(); } if (!f || f.label !== it.label) throw new Error('cannot use ' + id + ', got ' + (f && f.label)); f.act(); return f.label; };
const usable = (id) => { const it = G.interactables.find(i => i.sid === id); return !!it && !it.gone; };
const killAll = (pred) => { let n = 0; for (const e of [...G.enemies]) if (!e.dead && pred(e)) { EN.damageEnemy(e, 1e9); n++; } return n; };
const tp = (x, z) => { const p = P(); p.pos.set(x, ST.ground(x, z), z); p.vel.set(0, 0, 0); };
const Q = (id) => G.quests[id] ? { stage: G.quests[id].stage, done: G.quests[id].done } : null;
const SF = () => G.flags.story || {};
const eq = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); console.log('# ' + (a === b ? 'ok ' : 'FAIL ') + name); if (a !== b) { out['FAIL ' + name] = { got, want }; } else out['ok ' + name] = got; };
const truthy = (name, v) => { console.log('# ' + (v ? 'ok ' : 'FAIL ') + name); if (!v) out['FAIL ' + name] = v ?? null; else out['ok ' + name] = v === true ? true : v; };
const god = () => { P().maxHp = P().hp = 1e7; };
const fresh = () => { closeAll(); LG.newGame(); god(); G.time = 12; };
