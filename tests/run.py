# Story test runner. Usage: ASH_URL=http://localhost:8804/index.html python3 tests/run.py file.js [shot-prefix]
# Starts a new game with the sim paused, evaluates the JS file (an async arrow function that returns an object)
# with the helpers from tests/helpers.js prepended, and prints each key. If the result has __shots (a list of
# [name, js]) each js is evaluated and a screenshot saved as <prefix>-<name>.png.
import os, sys, json, asyncio
from playwright.async_api import async_playwright
BASE = os.environ.get('ASH_URL', 'http://localhost:8804/index.html')
HERE = os.path.dirname(os.path.abspath(__file__))
async def attempt():
    helpers = open(os.path.join(HERE, 'helpers.js')).read()
    body = open(sys.argv[1]).read()
    js = "async () => {\n" + helpers + "\nconst __t = " + body + ";\nreturn await __t(); }"
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('console', lambda m: errs.append(m.text[:400]) if m.type == 'error' else (print(m.text[:300], flush=True) if m.text.startswith('#') and os.environ.get('LIVE') else None))
        pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:800]))
        await pg.goto(BASE + '?quality=low')
        await pg.wait_for_selector('[data-act="start"]', timeout=240000)
        await pg.evaluate("window.__pause=true"); await pg.click('[data-act="start"]', timeout=240000, no_wait_after=True); await pg.wait_for_timeout(300)
        await pg.evaluate("(()=>{__G.ui=null; __G.locked=true; document.getElementById('panel').classList.add('hidden');})()")
        fails = 0
        try:
            r = await pg.evaluate(js)
            shots = r.pop('__shots', None) if isinstance(r, dict) else None
            for k, v in r.items():
                s = json.dumps(v, ensure_ascii=False)
                if k.startswith('FAIL'): fails += 1
                print(f'{k}: {s[:3000]}')
            if shots and len(sys.argv) > 2:
                for name, sjs in shots:
                    await pg.evaluate(sjs)
                    await pg.evaluate("__step(2, 0.016, true)")
                    await pg.wait_for_timeout(400)
                    await pg.screenshot(path=f'{sys.argv[2]}-{name}.png')
                    print('shot', name)
        except Exception as e:
            if 'crashed' in str(e) or 'closed' in str(e): await b.close(); raise
            fails += 1; print('TEST FAILED:', str(e)[:2500])
        print('errors:', errs[:10]); print('RESULT:', 'FAIL' if fails or errs else 'PASS')
        await b.close()
# the machine is shared and short of memory: a crashed browser is retried, a failed assertion is not
async def main():
    for i in range(4):
        try:
            await attempt(); return
        except Exception as e:
            if 'crashed' not in str(e) and 'Timeout' not in str(e) and 'closed' not in str(e): raise
            print('browser crashed, retrying...', flush=True); await asyncio.sleep(25)
asyncio.run(main())
