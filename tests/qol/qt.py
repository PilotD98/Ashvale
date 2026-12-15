# qol test runner: args are JS expressions / files, or commands RELOAD, KEY:<key>, SHOT:<path>, CLICK:<selector>, RCLICK:<sel>, WHEEL:<dy>
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright
URL='http://localhost:8790/index.html?quality=low'
START="(()=>{ const G=__G; document.getElementById('hud').classList.remove('hidden'); G.running=true; __mods.LG.newGame(); G.ui=null; G.locked=true; const p=document.getElementById('panel'); p.classList.add('hidden'); p.innerHTML=''; window.back=()=>{ __mods.UI.closeUI(); G.ui=null; G.locked=true; p.classList.add('hidden'); }; })()"
START2="(()=>{ const G=__G; G.ui=null; G.locked=true; const p=document.getElementById('panel'); p.classList.add('hidden'); window.back=()=>{ __mods.UI.closeUI(); G.ui=null; G.locked=true; p.classList.add('hidden'); }; })()"
async def boot(pg):
    t0=time.time(); await pg.wait_for_selector('[data-act="start"]', timeout=240000); print('title', round(time.time()-t0), flush=True)
    await pg.evaluate("window.__pause=true"); await pg.click('[data-act="start"]'); await pg.wait_for_timeout(300); await pg.evaluate(START2); print('started', round(time.time()-t0), flush=True)
    if os.path.exists('/tmp/dm/lib.js'): await pg.evaluate(open('/tmp/dm/lib.js').read()+';0')
import glob
MEM=glob.glob('/sys/fs/cgroup/memory/process_api/*/claude-code-bash/memory.usage_in_bytes')[0]
def used(): return int(open(MEM).read())//1048576
def wait_quiet():
    for _ in range(40):
        if used() < 3900: return
        time.sleep(5)
VP={'width':int(os.environ.get('VW','800')),'height':int(os.environ.get('VH','450'))}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport=VP); errs=[]
        pg.set_default_timeout(120000)
        pg.on('console', lambda m: errs.append(m.text[:400]) if m.type=='error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)[:900]))
        await pg.goto(URL); await boot(pg)
        for a in sys.argv[1:]:
            try:
                if a=='RELOAD': await pg.reload(); await boot(pg); print('reloaded')
                elif a.startswith('KEY:'): await pg.keyboard.press(a[4:])
                elif a.startswith('SHOT:'): await pg.evaluate("__step(1,0.016,true)"); await pg.screenshot(path=a[5:]); print('shot', a[5:])
                elif a.startswith('PSHOT:'): await pg.screenshot(path=a[6:]); print('shot', a[6:])
                elif a.startswith('CLICK:'): await pg.evaluate('(s)=>document.querySelector(s).click()', a[6:])
                elif a.startswith('RCLICK:'): await pg.click(a[7:], button='right', position={'x':200,'y':200})
                else:
                    js=open(a).read() if os.path.exists(a) else a
                    print(json.dumps(await pg.evaluate(js))[:3000])
            except Exception as e:
                if 'crashed' in str(e): raise
                print('ERR', a[:60], str(e)[:900])
        print('errors:', errs[:8]); await b.close()
for attempt in range(5):
    wait_quiet()
    try: asyncio.run(main()); break
    except Exception as e: print('RUN FAILED', str(e)[:200]); time.sleep(8)
