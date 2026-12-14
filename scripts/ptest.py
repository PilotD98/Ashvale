# Scripted checks for the progression modules (deeds, codex, jewelry, settings).
# usage: ASH_URL=http://localhost:8802/index.html python3 scripts/ptest.py [scripts/ptest.js]
# The JS file is split on lines starting with "//---"; each part is an async function body evaluated in the
# page and records checks with T(name, ok, info). A part whose first line is "//@reload" reloads the page first
# (staying on the title screen) so that settings persistence can be checked.
import os, sys, json, asyncio
from playwright.async_api import async_playwright
BASE = os.environ.get('ASH_URL', 'http://localhost:8802/index.html')
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ptest.js')
async def main():
    parts = [p for p in open(SRC).read().split('\n//---') if p.strip()]
    only = os.environ.get('PARTS')          # e.g. PARTS=3,4 runs just those parts (1-based); each part can stand alone
    if only: parts = [p for i, p in enumerate(parts) if str(i + 1) in only.split(',')]
    fails = 0; total = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('console', lambda m: errs.append(m.text[:400]) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:600]))
        async def boot(start=True):
            await pg.goto(BASE + '?quality=low')
            await pg.wait_for_selector('[data-act="start"]', timeout=180000)
            await pg.evaluate("window.__pause=true")
            if start:
                await pg.click('[data-act="start"]', timeout=150000); await pg.wait_for_timeout(300)
                await pg.evaluate("(()=>{__G.ui=null; __G.locked=true; document.getElementById('panel').classList.add('hidden');})()")
        for attempt in range(4):          # the test machine is shared and short of memory: a boot can die, so try again
            try:
                await boot(); break
            except Exception as e:
                print('boot failed, retrying:', str(e)[:80]); await asyncio.sleep(20)
                await pg.close(); pg = await b.new_page(viewport={'width': 1280, 'height': 720})
                pg.on('console', lambda m: errs.append(m.text[:400]) if m.type == 'error' else None)
                pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:600]))
        for part in parts:
            body = part.split('\n', 1)[1] if '\n' in part else ''      # drop the rest of the "//---" line
            if body.lstrip().startswith('//@reload'):
                await boot(start=False)
            try:
                res = await pg.evaluate('(async () => { const R = []; const T = (name, ok, info) => R.push([name, !!ok, info === undefined ? null : info]);\n'
                                        'try {\n' + body + '\n} catch (e) { R.push(["EXCEPTION", false, String(e && e.stack || e).slice(0, 900)]); }\nreturn R; })()')
            except Exception as e:
                res = [['EXCEPTION', False, str(e)[:1200]]]
            for name, ok, info in res or []:
                total += 1; fails += 0 if ok else 1
                print(('ok   ' if ok else 'FAIL ') + name + ('' if info is None else '  ' + json.dumps(info)[:600]))
        print('errors:', errs[:8]); print(f'{total - fails}/{total} checks passed' + ('' if not fails and not errs else '  TEST FAILED'))
        await b.close()
asyncio.run(main())
