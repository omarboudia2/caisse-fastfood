import sys,os,subprocess,json,shutil,urllib.request,time
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rush.py')).read()
pre,post=src.split('async def main():')
exec(pre)  # defines STORE, MOCK, helpers, writes index_dbg
APIP=4391;APPP=4390
dd=TMP+'/srvdata';shutil.rmtree(dd,ignore_errors=True)
json.dump({'config/main':SEEDCFG},open(TMP+'/seed.json','w'))
env=dict(os.environ,PORT=str(APIP),APP_PORT=str(APPP),APP_HTML=TMP+'/index_dbg.html',ALLOW_DUMP='1',DATA_DIR=dd,SEED_FILE=TMP+'/seed.json')
SRV=subprocess.Popen(['node',os.path.join(REPO,'server.js')],env=env,stdout=open(TMP+'/srv.log','w'),stderr=subprocess.STDOUT)
time.sleep(1)
def dump():
    r=urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{APIP}/api',data=json.dumps({'op':'dump'}).encode(),headers={'Content-Type':'application/json'}));return json.loads(r.read())['result']
MOCK2=MOCK.split('const lat=')[0]+MOCK[MOCK.index('const _c=HTMLDialogElement'):].replace("window.claude={use:async n=>n==='db'?DB:n==='downloads'?DL:null};","window.claude={use:async n=>n==='downloads'?DL:null};")
post=post.replace("await ctx.expose_function('pyDb',pydb);await ctx.add_init_script(MOCK)","await ctx.add_init_script(MOCK2);CTXS.append(ctx)")
post=post.replace("await pg.goto('file://'+TMP+'/index_dbg.html')",f"await pg.goto('http://127.0.0.1:{APPP}/')")
post=post.replace("        stop=asyncio.Event()\n","        stop=asyncio.Event()\n        bg=asyncio.create_task(bgtask())\n",1)
post=post.replace("        # ---- global checks\n","        for pg_ in pages: print('SHIM',await pg_.evaluate('window.__caisseLien&&window.__caisseLien()'),flush=True)\n        # ---- global checks\n",1)
post=post.replace("        # ---- global checks\n","        BGSTOP.set();await bg;await refresh()\n        # ---- global checks\n",1)
post=post.replace("        await pg.click('[data-v=ventes]'); await pg.click('[data-vp=jour]')","        await refresh()\n        await pg.click('[data-v=ventes]'); await pg.click('[data-vp=jour]')",1)
helpers='''
CTXS=[];BGSTOP=asyncio.Event()
async def refresh():
    d=await asyncio.get_event_loop().run_in_executor(None,dump);STORE.clear();STORE.update(d)
async def bgtask():
    cur=None
    while not BGSTOP.is_set():
        try: await refresh()
        except Exception as e: print('dump err',e)
        m=NET['mode'];off = m=='off' or (m=='flaky' and random.random()<0.35)
        if off!=cur:
            for c in CTXS: await c.set_offline(off)
            cur=off
        await asyncio.sleep(0.4)
    for c in CTXS: await c.set_offline(False)
'''
CODE_='async def main():'+post
CODE_=CODE_.replace("asyncio.run(main())","").replace("p.chromium.launch()","p.chromium.launch(args=['--no-proxy-server'])")
exec(helpers+CODE_)
try: asyncio.run(main())
finally:
    SRV.terminate()
