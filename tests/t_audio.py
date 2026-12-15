# Audio checks, by measurement (nobody can listen here). Usage: ASH_URL=http://localhost:8811/index.html python3 tests/t_audio.py [section ...]
# sections: unlock offline states sfx soak game   (default: all)
import os, sys, json, asyncio
from playwright.async_api import async_playwright
BASE = os.environ.get('ASH_URL', 'http://localhost:8811/index.html')
want = sys.argv[1:] or ['unlock', 'offline', 'states', 'sfx', 'soak', 'game']
fails = []
def check(name, ok, info=''):
    print(('ok   ' if ok else 'FAIL ') + name, info if not ok or info else '')
    if not ok: fails.append(name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.set_default_timeout(240000)
        pg.on('console', lambda m: errs.append(m.text[:300]) if m.type in ('error', 'warning') and 'GPU stall' not in m.text and 'WebGL' not in m.text else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:500]))
        await pg.goto(BASE + '?quality=low')
        await pg.wait_for_selector('[data-act="start"]', timeout=240000)
        await pg.evaluate("window.__pause=true")          # stop rendering: software GL would starve the audio clock
        ev = pg.evaluate
        if 'unlock' in want:
            check('no context before a gesture', await ev("__mods.audio.A.ctx === null"))
            check('sfx before a gesture do not throw', await ev("(()=>{ for (const k in __mods.audio.sfx) __mods.audio.sfx[k](); return true; })()"))
            await pg.mouse.click(5, 5); await pg.wait_for_timeout(600)
            check('context running after a click', await ev("__mods.audio.A.ctx && __mods.audio.A.ctx.state") == 'running')
            await pg.wait_for_timeout(6000)
            m = await ev("__mods.audio.meter('music', 3000)"); check('title theme sounds', m['rms'] > 0.004 and m['nan'] == 0, m)
            check('title state', await ev("__mods.music.engine.name") == 'title')
        else:
            await pg.mouse.click(5, 5); await pg.wait_for_timeout(600)
        if 'offline' in want:
            for inst in ['harp', 'pad', 'horn', 'flute', 'drone', 'choir']:
                r = await ev(f"__mods.music.offline('{inst}', 4)")
                check(f'instrument {inst}', r['nan'] == 0 and r['rms'] > 0.003 and r['peak'] < 0.99 and abs(r['dc']) < 0.003, r)
            for d in ['lo', 'big', 'mid', 'rim']:
                r = await ev(f"__mods.music.offline('{d}', 2.5, {{drum:true}})")
                check(f'drum {d}', r['nan'] == 0 and r['rms'] > 0.002 and r['peak'] < 0.99 and abs(r['dc']) < 0.003, r)
            for s in ['discover', 'quest', 'level', 'deed', 'victory', 'triumph', 'calm', 'death']:
                r = await ev(f"__mods.music.offline('{s}', 7, {{stinger:true}})")
                check(f'stinger {s}', r['nan'] == 0 and r['rms'] > 0.003 and r['peak'] < 0.9 and abs(r['dc']) < 0.003, r)
            sts = [('title', {}), ('village', {}), ('village.n', {}), ('settlement', {}), ('forest', {}), ('forest.n', {}), ('mountain', {}), ('mountain.n', {}), ('mire', {}), ('mire.n', {}), ('lake', {}), ('lake.n', {}),
                   ('combat', {'I': 0.2}), ('combat', {'I': 0.6}), ('combat', {'I': 1, 'boss': True}), ('depths', {}), ('depths', {'I': 0.8}), ('deep', {}), ('sanctum', {}), ('sanctum', {'I': 1, 'boss': True}), ('arena', {}), ('arena', {'I': 0.9})]
            for s, o in sts:
                r = await ev(f"__mods.music.offline('{s}', 24, {json.dumps(o)})")
                check(f'state {s} {o or ""}', r['nan'] == 0 and r['rms'] > 0.008 and r['peak'] < 0.9 and abs(r['dc']) < 0.003 and r['quietHalfSeconds'] <= 12, r)
        if 'states' in want:
            # live: drive each state, measure the music bus and the limited master, and see the crossfade finish
            for s, o in [('title', {}), ('village', {}), ('forest.n', {}), ('mountain', {}), ('mire', {}), ('lake', {}), ('combat', {'I': 0.3}), ('combat', {'I': 1, 'boss': True}), ('depths', {}), ('deep', {}), ('sanctum', {}), ('arena', {'I': 0.7})]:
                await ev(f"__mods.music.force('{s}', {json.dumps(o)})")
                await pg.wait_for_timeout(5000)
                m = await ev("__mods.audio.meter('music', 4000)"); mm = await ev("__mods.audio.meter('master', 1500)")
                st = await ev("(()=>{const E=__mods.music.engine; return {name:E.name, alive:E.sessions.filter(s=>s.alive).length, fader:+E.cur.fader.gain.value.toFixed(3), old:E.sessions.filter(s=>!s.alive).map(s=>+s.fader.gain.value.toFixed(4))}})()")
                check(f'live {s} {o or ""}', m['rms'] > 0.004 and m['nan'] == 0 and mm['peak'] < 1.0 and st['name'] == s and st['alive'] == 1 and st['fader'] > 0.95 and all(x < 0.02 for x in st['old']), (m, mm, st))
                print('     ', m, mm, st)
            await ev("__mods.music.stinger('level')"); await pg.wait_for_timeout(700)
            d1 = await ev("__mods.music.engine.duckLevel()"); await pg.wait_for_timeout(7000); d2 = await ev("__mods.music.engine.duckLevel()")
            check('stinger ducks the score and lets it back', d1 < 0.6 and d2 > 0.95, (d1, d2))
            await ev("__mods.music.release()")
        if 'sfx' in want:
            r = await ev("""async () => { const a = __mods.audio, out = {}; let peak = 0;
              for (const k of Object.keys(a.sfx)) { if (k === 'voice') continue; a.sfx[k](); const m = await a.meter('sfx', 450); out[k] = m.rms; await new Promise(r => setTimeout(r, 250)); }
              return out; }""")
            silent = [k for k, v in r.items() if v < (0.0003 if k == 'uiHover' else 0.0015)]   # RMS over 450 ms: short ticks read low, the hover tick is faint by design
            check('every sfx makes sound', not silent, silent); print('     ', r)
            r = await ev("""async () => { const a = __mods.audio, out = {}; const P = __G.camera.position;
              for (const fam of ['wolf','bear','draugr','cavespider','dragon','bandit','stonewarden']) for (const kind of ['alert','attack','hurt','death','idle']) {
                const e = { pos: { x: P.x + 6, y: P.y, z: P.z }, def: { model: fam, height: 1.8 }, type: fam };
                a.sfx.voice(e, kind); const m = await a.meter('sfx', 500); out[a.familyOf(e) + '.' + kind] = m.rms; await new Promise(r => setTimeout(r, 300)); }
              return out; }""")
            silent = [k for k, v in r.items() if v < 0.001 and k != 'human.idle']
            check('every creature voice makes sound', not silent, silent); print('     ', r)
            r = await ev("""async () => { const a = __mods.audio, out = {};
              for (const s of ['grass','road','stone','snow','wood','water']) for (const mode of ['walk','sprint','sneak']) { a.sfx.step({ surface: s, sprint: mode === 'sprint', sneak: mode === 'sneak' }); const m = await a.meter('sfx', 300); out[s + '.' + mode] = m.rms; await new Promise(r => setTimeout(r, 120)); }
              return out; }""")
            bad = [s for s in ['grass', 'road', 'stone', 'snow', 'wood', 'water'] if not (r[s + '.sneak'] < r[s + '.walk'] and r[s + '.walk'] > 0.001)]
            check('footsteps per surface, sneak quieter', not bad, bad); print('     ', r)
            # stereo: a voice to the right of the camera is louder in the right channel
            r = await ev("""async () => { const a = __mods.audio, c = a.A.ctx, sp = c.createChannelSplitter(2), L = c.createAnalyser(), R = c.createAnalyser(); a.A.bus.sfx.vol.connect(sp); sp.connect(L, 0); sp.connect(R, 1);
              const cam = __G.camera, m = cam.matrixWorld.elements, P = cam.position, res = {};
              for (const side of [1, -1]) { let l = 0, r = 0; a.sfx.voice({ pos: { x: P.x + m[0] * 12 * side, y: P.y, z: P.z + m[2] * 12 * side }, def: { model: 'bear', height: 1.8 } }, 'alert');
                const bl = new Float32Array(2048), br = new Float32Array(2048);
                for (let i = 0; i < 12; i++) { await new Promise(q => setTimeout(q, 60)); L.getFloatTimeDomainData(bl); R.getFloatTimeDomainData(br); for (let j = 0; j < 2048; j++) { l += bl[j] * bl[j]; r += br[j] * br[j]; } }
                res[side] = [Math.sqrt(l), Math.sqrt(r)]; await new Promise(q => setTimeout(q, 900)); }
              const near = await (async () => { a.sfx.voice({ pos: { x: P.x + 4, y: P.y, z: P.z }, def: { model: 'bear', height: 1.8 } }, 'alert'); return (await a.meter('sfx', 700)).rms; })(); await new Promise(q => setTimeout(q, 900));
              const far = await (async () => { a.sfx.voice({ pos: { x: P.x + 60, y: P.y, z: P.z }, def: { model: 'bear', height: 1.8 } }, 'alert'); return (await a.meter('sfx', 700)).rms; })();
              sp.disconnect(); return { right: res[1], left: res[-1], near, far }; }""")
            check('voices pan and fade with distance', r['right'][1] > r['right'][0] * 1.5 and r['left'][0] > r['left'][1] * 1.5 and r['near'] > r['far'] * 2.5, r); print('     ', r)
            mm = await ev("""async () => { const a = __mods.audio; const p = a.meter('master', 1500); for (let i = 0; i < 6; i++) { a.sfx.boom(); a.sfx.roar(); a.sfx.shout(); a.sfx.hit(); a.sfx.parry(); await new Promise(r => setTimeout(r, 120)); } return p; }""")
            check('limiter holds a pile of loud effects under 1.0', mm['peak'] < 1.0 and mm['peak'] > 0.2, mm)
        if 'soak' in want:
            # node counts over simulated minutes: cycle states and effects, then let everything ring out
            r = await ev("""async () => { const a = __mods.audio, mu = __mods.music, S = a.A.stats, log = []; const names = ['village', 'combat', 'forest.n', 'depths', 'arena', 'mire', 'combat', 'lake', 'sanctum', 'title'];
              let maxLive = 0, maxSess = 0;
              for (let i = 0; i < 30; i++) { mu.force(names[i % names.length], { I: (i % 3) / 2, boss: i % 4 === 0 }); if (i % 5 === 0) mu.stinger(['level', 'quest', 'discover', 'victory', 'triumph', 'death'][i / 5 | 0]);
                for (let k = 0; k < 8; k++) { a.sfx.step(); a.sfx.swing(); a.sfx.hit(); a.sfx.voice({ pos: { x: __G.camera.position.x + 5, y: 0, z: __G.camera.position.z }, def: { model: 'wolf', height: 1.1 } }, 'attack'); await new Promise(r => setTimeout(r, 500)); maxLive = Math.max(maxLive, S.created - S.ended); maxSess = Math.max(maxSess, mu.engine.sessions.length); }
                log.push(S.created - S.ended); }
              mu.force('dead'); await new Promise(r => setTimeout(r, 22000));
              return { created: S.created, ended: S.ended, liveAfter: S.created - S.ended, maxLive, maxSess, sessionsAfter: mu.engine.sessions.length, log }; }""")
            check('voices stay bounded and all end', r['maxLive'] < 320 and r['liveAfter'] <= 2 and r['maxSess'] <= 6 and r['sessionsAfter'] <= 2, r); print('     ', r)
            await ev("__mods.music.release()")
        if 'game' in want:
            await pg.click('[data-act="start"]'); await pg.wait_for_timeout(400)
            await ev("(()=>{__G.ui=null; __G.locked=true; document.getElementById('panel').classList.add('hidden');})()")
            await ev("__step(5, 0.05, false)"); await pg.wait_for_timeout(4000)
            check('director leaves the title for the village', (await ev("__mods.music.engine.name")).startswith('village'), await ev("__mods.music.engine.name"))
            # combat: put a wolf on the player
            await ev("(()=>{const P=__G.player; const e=__mods.EN.spawnEnemy('wolf', P.pos.x+6, P.pos.z, {state:'chase', temp:true}); window.__w=e; __step(4,0.05,false);})()")
            await pg.wait_for_timeout(1500)
            r = await ev("(()=>{const E=__mods.music.engine; return {name:E.name, I:+E.I.toFixed(2), boss:E.boss, th:__mods.music.threat()}})()")
            check('a chasing wolf starts combat music', r['name'] == 'combat' and r['I'] > 0, r)
            await ev("(()=>{const P=__G.player; for (let i=0;i<3;i++) __mods.EN.spawnEnemy('chief', P.pos.x+8+i, P.pos.z+2, {state:'chase', temp:true}); })()"); await pg.wait_for_timeout(2500)
            r2 = await ev("(()=>{const E=__mods.music.engine; return {I:+E.I.toFixed(2), boss:E.boss}})()")
            check('bosses raise intensity and the boss layer', r2['boss'] and r2['I'] > r['I'], (r, r2))
            m = await ev("__mods.audio.meter('music', 3000)"); check('combat sounds', m['rms'] > 0.01, m)
            await ev("(()=>{for (const e of [...__G.enemies]) if (e.temp && !e.dead) __mods.EN.damageEnemy(e, 99999); __step(2,0.05,false);})()")
            await pg.wait_for_timeout(6500)
            r = await ev("(()=>{const E=__mods.music.engine; return {name:E.name, last:E.lastStinger, phase:E.cur.phase}})()")
            check('combat ends with a stinger and quiet', r['name'].startswith('village') and r['last'] in ('victory', 'triumph') and r['phase'] == 'rest', r)
            # weather and ambience
            await ev("(()=>{__mods.weather.setWeather('storm', true); __step(3,0.05,false);})()"); await pg.wait_for_timeout(2500)
            lv = await ev("__mods.ambience.amb.levels"); m = await ev("__mods.audio.meter('amb', 1500)")
            check('storm: rain and wind beds up', lv['rain'] > 0.1 and lv['wind'] > 0.045 and m['rms'] > 0.01, (lv, m))
            m = await ev("(async()=>{ __mods.EXT.emit('thunder', 300); return __mods.audio.meter('amb', 1500); })()"); mm = await ev("__mods.audio.meter('master', 800)")
            check('thunder sounds and stays under the limiter', m['rms'] > 0.03 and mm['peak'] < 1.0, (m, mm))
            await ev("(()=>{__mods.weather.setWeather('clear', true); const P=__G.player; P.pos.set(-110, 0, 70); P.pos.y = 0; __G.time = 12; __step(3,0.05,false);})()"); await pg.wait_for_timeout(3000)
            lv = await ev("({l:__mods.ambience.amb.levels, n:__mods.ambience.amb.near, want:__mods.music.dir.want})")
            check('lake: water bed, lake music wanted', lv['l']['water'] > 0.05 and lv['want'] == 'lake' and lv['l']['rain'] < 0.01, lv)
            await ev("(()=>{const P=__G.player; P.pos.set(14, 0, 17); __G.time = 23; __step(3,0.05,false);})()"); await pg.wait_for_timeout(2500)
            lv = await ev("({l:__mods.ambience.amb.levels, n:__mods.ambience.amb.near, want:__mods.music.dir.want})")
            check('village at night by the forge: fire, crickets, murmur, night music', lv['l']['fire'] > 0.02 and lv['l']['crickets'] > 0.02 and lv['l']['murmur'] > 0 and lv['want'] == 'village.n', lv)
            await ev("(()=>{const P=__G.player; P.pos.set(170, 0, -170); __G.time = 12; __step(3,0.05,false);})()"); await pg.wait_for_timeout(2500)
            lv = await ev("({l:__mods.ambience.amb.levels, want:__mods.music.dir.want, y:__G.player.pos.y, s:__mods.audio.A.step()})")
            check('Frostspire: strong wind, mountain music, snow underfoot', lv['l']['wind'] > 0.08 and lv['want'] == 'mountain' and lv['s']['surface'] == 'snow', lv)
            sf = await ev("(()=>{const f=(x,z)=>{__G.player.pos.set(x,0,z); return __mods.audio.A.step().surface}; return {road:f(30,20), lake:f(-110,70)} })()")
            check('surfaces: road and water', sf['road'] == 'road' and sf['lake'] == 'water', sf)
            # an instance
            await ev("(()=>{const P=__G.player; P.pos.set(0,0,5); __step(2,0.05,false); for (const e of __G.enemies) if (e.state==='chase') e.state='idle'; })()")
            ent = await ev("__mods.music.enterInstance('depths', 0)")
            print('      enter:', ent)
            if ent is True:
                await ev("__step(3,0.05,false)"); await pg.wait_for_timeout(3500)
                r = await ev("({name:__mods.music.engine.name, l:__mods.ambience.amb.levels, cave:+__mods.audio.A.cave.gain.value.toFixed(2), s:__mods.audio.A.step().surface})")
                check('delve: its own music, rumble, cave reverb, stone floor', r['name'] == 'depths' and r['l']['rumble'] > 0.1 and r['cave'] > 0.2 and r['s'] == 'stone' and r['l']['wind'] == 0, r)
                await ev("(()=>{__mods.music.leaveInstance('exit'); __step(3,0.05,false);})()"); await pg.wait_for_timeout(3500)
                r = await ev("({name:__mods.music.engine.name, inst:!!__G.instance, cave:+__mods.audio.A.cave.gain.value.toFixed(2)})")
                check('leaving the delve returns to the valley', not r['inst'] and r['name'].split('.')[0] in ('village', 'forest', 'lake', 'mountain', 'mire', 'settlement', 'combat') and r['cave'] < 0.05, r)
            else: check('entered the delve', False, ent)
            # settings
            r = await ev("""(()=>{ const S = __G.prog.settings; S.set('volMusic', 0.5); S.set('volSfx', 1.2); S.set('volAmb', 0); S.set('vol', 0.8);
              const st = JSON.parse(localStorage.getItem('ashvale_settings_v1')), a = __mods.audio;
              const out = { st, music: a.busVolume('music'), sfx: a.busVolume('sfx'), amb: a.busVolume('amb'), master: a.master, rows: S.rows.map(f => f()).join('').match(/data-set="(\\w+)"/g) };
              S.set('volMusic', 1); S.set('volSfx', 1); S.set('volAmb', 1); S.set('vol', 1); return out; })()""")
            check('volume settings apply and persist', r['st']['volMusic'] == 0.5 and r['music'] == 0.5 and r['sfx'] == 1.2 and r['amb'] == 0 and r['master'] == 0.8 and len(r['rows']) == 6, r)
            # pause ducks, hidden suspends
            await ev("(()=>{__G.ui='pause';})()"); await pg.wait_for_timeout(1200)
            r = await ev("({m:+__mods.audio.A.bus.music.duck.gain.value.toFixed(2), a:+__mods.audio.A.bus.amb.duck.gain.value.toFixed(2)})"); await ev("__G.ui=null")
            check('pause ducks music and ambience', r['m'] < 0.5 and r['a'] < 0.2, r)
            r = await ev("""async () => { const c = __mods.audio.A.ctx; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 500)); const s1 = c.state, n1 = __mods.audio.A.stats.created;
              await new Promise(r => setTimeout(r, 2500)); const n2 = __mods.audio.A.stats.created;
              Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 500)); return { s1, s2: c.state, scheduledWhileHidden: n2 - n1 }; }""")
            check('hidden tab suspends and schedules nothing', r['s1'] == 'suspended' and r['s2'] == 'running' and r['scheduledWhileHidden'] == 0, r)
        print('errors:', errs[:8]); check('no console errors or warnings', not errs)
        await b.close()
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL OK')
asyncio.run(main())
