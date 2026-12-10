import os
REPO=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP=os.environ.get('RUSH_TMP','/tmp/rush');os.makedirs(TMP,exist_ok=True)
import asyncio, json, random, time, sys, re
from playwright.async_api import async_playwright
SEED=int(sys.argv[1]) if len(sys.argv)>1 else 1
N=int(sys.argv[2]) if len(sys.argv)>2 else 200
random.seed(SEED)
VP={'width':820,'height':1180} if 'tab' in sys.argv else {'width':1366,'height':900}
STORE={}; LEASES={}; NET={'mode':'ok'}   # ok | flaky | off
BUGS=[]; LOG=[]; DEBUG=[1]
def bug(msg):
    BUGS.append(msg); print('BUG:',msg,flush=True)
def merge(a,b):
    for k,v in b.items():
        if isinstance(v,dict) and isinstance(a.get(k),dict): merge(a[k],v)
        else: a[k]=v
def pydb(op,path,data):
    if op=='acquire':
        if NET['mode']=='off' or (NET['mode']=='flaky' and random.random()<0.35): return 'fail'
        o=json.loads(data);now=time.time();cur=LEASES.get(path)
        if cur and cur[0]!=o['holder'] and cur[1]>now: return json.dumps({'acquired':False})
        LEASES[path]=(o['holder'],now+o.get('ttlMs',30000)/1000);return json.dumps({'acquired':True})
    if op=='delete':
        if NET['mode']=='off' or (NET['mode']=='flaky' and random.random()<0.35): return 'fail'
        STORE.pop(path,None); return 'ok'
    if op in('set','update'):
        if NET['mode']=='off' or (NET['mode']=='flaky' and random.random()<0.35): return 'fail'
        if op=='set': STORE[path]=json.loads(data); return 'ok'
        if path not in STORE: return 'missing'
        merge(STORE[path],json.loads(data)); return 'ok'
    if NET['mode']=='off': return 'fail'
    if op=='get': return json.dumps(STORE.get(path))
    if op=='query':
        fl=json.loads(data);out=[]
        for p,d in STORE.items():
            if not p.startswith(path+'/'): continue
            ok=True
            for f,o,v in fl:
                x=d.get(f)
                if o=='==' and x!=v: ok=False
                if o=='>=' and not (x is not None and x>=v): ok=False
                if o=='<=' and not (x is not None and x<=v): ok=False
                if o=='<' and not (x is not None and x<v): ok=False
            if ok: out.append(d)
        return json.dumps(out)
MOCK="""
try{const ids=['2026-12-09-mises-a-jour','2026-12-09-acomptes','2026-12-10-pointeuse','2026-12-10-personnaliser','2026-12-10-mode-test'];localStorage.setItem('caisse-nouveautes-vues',JSON.stringify({c1:ids,c2:ids,c3:ids,admin:ids}))}catch(e){}

(()=>{const off=(Math.random()-0.5)*60000;const _n=Date.now;Date.now=()=>_n()+off;})();
const lat=()=>new Promise(r=>setTimeout(r,20+Math.random()*120));
const call=async(op,p,d)=>{await lat();const r=await window.pyDb(op,p,d);if(r==='fail')throw {code:'unavailable',message:'net'};return r};
const mkQ=(p,fl)=>({where:(f,o,v)=>mkQ(p,fl.concat([[f,o,v]])),limit:n=>mkQ(p,fl),
  get:async()=>{const docs=JSON.parse(await call('query',p,JSON.stringify(fl)));return {docs:docs.map(d=>({exists:true,data:()=>d})),metadata:{fromCache:false,hasPendingWrites:false}}},
  onSnapshot(next){let last='';const g=async()=>{try{const raw=await call('query',p,JSON.stringify(fl));if(raw!==last){last=raw;const docs=JSON.parse(raw);next({docs:docs.map(d=>({exists:true,data:()=>d})),metadata:{fromCache:false,hasPendingWrites:false}})}}catch(e){}};g();setInterval(g,300);return()=>{}}});
const DB={doc:p=>({
  set:async d=>{await call('set',p,JSON.stringify(d))},
  update:async d=>{const r=await call('update',p,JSON.stringify(d));if(r==='missing')throw {code:'invalid_argument'}},
  delete:async()=>{await call('delete',p,'')},
  get:async()=>{const r=JSON.parse(await call('get',p,''));return {exists:!!r,data:()=>r,metadata:{fromCache:false,hasPendingWrites:false}}},
  acquire:async o=>{const r=await call('acquire',p,JSON.stringify(o));return JSON.parse(r)},
  onSnapshot(next){let last=null;const f=async()=>{try{const raw=await call('get',p,'');if(raw!==last){last=raw;const r=JSON.parse(raw);next({exists:!!r,data:()=>r,metadata:{fromCache:false,hasPendingWrites:false}})}}catch(e){}};f();setInterval(f,300);return()=>{}}}),
 collection:p=>mkQ(p,[])};
const _c=HTMLDialogElement.prototype.close;HTMLDialogElement.prototype.close=function(){if(this.innerHTML.includes("Ouverture de la caisse"))console.log("DLGCLOSE "+new Error().stack.split("\\n").slice(1,4).join(" | "));return _c.apply(this,arguments)};window.__saved=[];const DL={save:async r=>{window.__saved.push(r.filename);window.__savedData=(window.__savedData||[]).concat([r.data]);return {status:'saved'}}};
window.claude={use:async n=>n==='db'?DB:n==='downloads'?DL:null};
window.__copied=[];try{Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__copied.push(t)}}})}catch(e){}
"""

_h=open(os.path.join(REPO,'app','index.html')).read().replace("connect(0);","connect(0);\nwindow.__dbg=()=>({all:allSess(),loc:S.sess,r:rSess,sq:S.sq,me:me&&me.id,net});",1)
open(TMP+'/index_dbg.html','w').write(_h)
SEEDCFG={"name":"Mon Fast-Food","tva":19,"fondNext":2000,"remise":50,"users":[{"id":"c1","name":"Manager 1","pin":"1111","role":"mgr"},{"id":"c2","name":"Manager 2","pin":"2222","role":"mgr"},{"id":"c3","name":"Manager 3","pin":"3333","role":"mgr"},{"id":"admin","name":"Partenaire","pin":"0000","role":"admin"}],
"menu":[{"c":"Burgers","id":"p0","n":"Classic Burger","p":450},{"c":"Burgers","id":"p1","n":"Cheeseburger","p":500},{"c":"Burgers","id":"p2","n":"Double Cheese","p":700},{"c":"Burgers","id":"p3","n":"Chicken Burger","p":550},{"c":"Burgers","id":"p4","n":"Burger Spécial","p":750},{"c":"Burgers","id":"p5","n":"Tacos poulet","p":600,"py":700},{"c":"Accompagnements","id":"p11","n":"Frites moyenne","p":150},{"c":"Accompagnements","id":"p12","n":"Frites grande","p":200,"py":250},{"c":"Accompagnements","id":"p13","n":"Potatoes","p":250},{"c":"Accompagnements","id":"p14","n":"Nuggets x6","p":400},{"c":"Accompagnements","id":"p15","n":"Onion rings","p":300},{"c":"Accompagnements","id":"p16","n":"Sauce en plus","p":50},{"c":"Boissons","id":"p17","n":"Soda 33 cl","p":100,"py":150},{"c":"Boissons","id":"p18","n":"Soda 1 L","p":200},{"c":"Boissons","id":"p19","n":"Eau 50 cl","p":50},{"c":"Boissons","id":"p20","n":"Jus","p":150},{"c":"Boissons","id":"p21","n":"Café","p":100}]}
STORE['config/main']=json.loads(json.dumps(SEEDCFG))
PINS={'c1':'1111','c2':'2222','c3':'3333','admin':'0000'}
def menu(): return STORE.get('config/main',{}).get('menu',[])
async def code(pg,c):
    for ch in c: await pg.click(f'#lock [data-k="{ch}"]')
async def login(pg,uid):
    if not await pg.is_hidden('#lock'): pass
    else: await pg.click('[data-v=caisse]')
    await pg.click(f'[data-pick={uid}]'); await code(pg,PINS[uid]); await asyncio.sleep(0.15)
    if await pg.locator('#dlg[open] #fondv').count():
        v=await pg.input_value('#fondv')
        if random.random()<0.15:
            await pg.fill('#fondv',''); await pg.click('[data-x=fondok]')
            if not await pg.locator('#dlg[open] #fondv').count(): bug(f'{uid}: fond vide accepté')
        await pg.fill('#fondv',str(random.choice([2000,2000,3000,5000,1500]))); await pg.click('[data-x=fondok]')
async def ensure(pg,uid):
    who=await pg.inner_text('#who')
    if 'Aucun' in who: await login(pg,uid)
async def errs_check(pg,name):
    if pg.errs: bug(f'{name}: erreurs JS {pg.errs[:3]}'); pg.errs.clear()
def expected_total(items,eq,rem):
    base=sum(q*p for _,p,q in items)
    if eq=='remise': return base, round(base*(1-rem/100)) if True else 0
    if eq=='repas': return base,0
    return base,base
async def one_order(pg,uid,dev,k):
    await ensure(pg,uid)
    cats=['Burgers','Accompagnements','Boissons']
    cart={}  # name -> q
    mode=random.choices(['Sur place','À emporter','Yassir'],[5,3,2])[0]
    # random adds
    for _ in range(random.randint(1,7)):
        c=random.choice(cats); await pg.click(f'#cats [data-c="{c}"]')
        n=await pg.locator('#grid .prod:not([disabled])').count()
        i=random.randrange(n); name=(await pg.locator('#grid .prod:not([disabled]) b').nth(i).inner_text()).strip()
        clicks=random.choice([1,1,1,2,3])
        # par le nom : une rupture changée en direct par le Partenaire peut décaler les boutons
        for _ in range(clicks): await pg.click(f'#grid .prod:not([disabled]):has(b:text-is("{name}"))')
        cart[name]=cart.get(name,0)+clicks
        if DEBUG:
            ui={}
            for j in range(await pg.locator('#lines .line').count()):
                nm=(await pg.locator('#lines .line .nm').nth(j).inner_text()).split('\n')[0].strip();ui[nm]=int(await pg.locator('#lines .line .qty span').nth(j).inner_text())
            if ui!=cart: print('DBG mismatch after add',c,i,name,clicks,ui,cart,flush=True); DEBUG.clear()
    # random removes
    if random.random()<0.3 and cart:
        lines=await pg.locator('#lines .line').count()
        j=random.randrange(lines); nm=(await pg.locator('#lines .line .nm').nth(j).inner_text()).split('\n')[0].strip()
        await pg.click(f'#lines [data-dec="{j}"]'); cart[nm]-=1
        if cart[nm]==0: del cart[nm]
    if random.random()<0.05 and cart:
        await pg.click('#clear'); cart={}
        if await pg.locator('#lines .line').count(): bug(f'{dev}: Vider n\'a pas vidé')
        if await pg.is_visible('#toast') and 'Annuler' in (await pg.inner_text('#toast')): bug(f'{dev}: message Annuler après Vider')
        c=random.choice(cats); await pg.click(f'#cats [data-c="{c}"]'); await pg.click('#grid .prod:not([disabled]) >> nth=0')
        nm=(await pg.locator('#grid .prod:not([disabled]) b').nth(0).inner_text()).strip(); cart[nm]=1
    if not cart:
        await pg.click('#grid .prod:not([disabled]) >> nth=0'); nm=(await pg.locator('#grid .prod:not([disabled]) b').nth(0).inner_text()).strip(); cart[nm]=1
    await pg.click(f'#mode [data-m="{mode}"]')
    # équipier
    eq=''
    if random.random()<0.12:
        eq=random.choice(['remise','repas']); await pg.click('#eqhb'); await pg.click(f'[data-eqc={eq}]')
        if random.random()<0.3:
            await pg.click('#eqok')
            if 'nom' not in (await pg.inner_text('#tmsg')).lower(): bug(f'{dev}: équipier sans nom accepté')
        await pg.fill('#eqi',random.choice(['Karim','Sofiane','Amel','Yacine'])); await pg.click('#eqok')
    # check panel lines match model
    ui={}
    for j in range(await pg.locator('#lines .line').count()):
        nm=(await pg.locator('#lines .line .nm').nth(j).inner_text()).split('\n')[0].strip()
        q=int(await pg.locator('#lines .line .qty span').nth(j).inner_text()); ui[nm]=ui.get(nm,0)+q
    if ui!=cart: bug(f'{dev}: panier affiché {ui} ≠ attendu {cart}')
    # recap
    await pg.click('#payb'); await asyncio.sleep(0.05)
    if not await pg.locator('#dlg[open] [data-x=topay]').count():
        bug(f'{dev}: récap pas ouvert'); return None
    if random.random()<0.1:  # change mode in recap
        mode=random.choice(['Sur place','À emporter','Yassir']); await pg.click(f'[data-rm="{mode}"]')
    ref=''
    if mode=='Yassir' and random.random()<0.6:
        ref=str(random.randint(10000,99999)); await pg.fill('#yref',ref)
    m={p['n']:p for p in menu()}
    items=[(n,(m[n].get('py',m[n]['p']) if mode=='Yassir' else m[n]['p']),q) for n,q in cart.items()]
    rem=STORE['config/main'].get('remise',50)
    base,due=expected_total(items,eq,rem)
    rtxt=await pg.inner_text('#dlg .grand .price')
    if int(re.sub(r'\D','',rtxt) or 0)!=due: bug(f'{dev}: total récap {rtxt} ≠ {due} (mode {mode}, eq {eq})')
    if random.random()<0.08:  # go back and modify
        await pg.click('#dlg [data-x=close]'); await pg.click('#cats [data-c="Boissons"]'); await pg.click('#grid .prod:not([disabled]) >> nth=0')
        nm=(await pg.locator('#grid .prod:not([disabled]) b').nth(0).inner_text()).strip(); cart[nm]=cart.get(nm,0)+1
        await pg.click('#payb')
        if ref: await pg.fill('#yref',ref) if await pg.locator('#dlg[open] #yref').count() else None
        items=[(n,(m[n].get('py',m[n]['p']) if mode=='Yassir' else m[n]['p']),q) for n,q in cart.items()]
        base,due=expected_total(items,eq,rem)
    await pg.click('[data-x=topay]'); await asyncio.sleep(0.03)
    given=0
    if eq!='repas':
        if not await pg.locator('#dlg[open] #given').count(): bug(f'{dev}: écran paiement absent'); return None
        if random.random()<0.2 and due>0:
            await pg.fill('#given',str(due-50 if due>50 else 0))
            if not await pg.is_disabled('#conf'): bug(f'{dev}: paiement insuffisant accepté ({due})')
        if random.random()<0.1:
            await pg.click('[data-x=recap]'); await pg.click('[data-x=topay]')
        r=random.random()
        if r<0.4: await pg.click('[data-g] >> nth=0'); given=due
        elif r<0.7:
            n=await pg.locator('[data-g]').count(); i=random.randrange(n); given=int(await pg.get_attribute(f'[data-g] >> nth={i}','data-g')); await pg.click(f'[data-g] >> nth={i}')
        else:
            given=due+random.choice([0,50,100,1000]); await pg.fill('#given',random.choice([str(given),f'{given:,}'.replace(',',' ')]))
        rendu=await pg.inner_text('#rendu')
        if int(re.sub(r'\D','',rendu) or 0)!=given-due: bug(f'{dev}: rendu {rendu} ≠ {given-due}')
        if random.random()<0.15: await pg.dblclick('#conf')
        else: await pg.click('#conf')
    try: await pg.wait_for_selector('#dlg[open] #rcp',timeout=10000)
    except Exception: pass
    if not await pg.locator('#dlg[open] #rcp').count(): bug(f'{dev}: pas de ticket après paiement'); return None
    no=(await pg.inner_text('#dlg .bigt')).replace('n° ','').strip()
    kit=await pg.inner_text('#kit'); rc=await pg.inner_text('#rcp')
    if any(ch.isdigit() and 'DA' in line for line in kit.split('\n') for ch in line): bug(f'{dev}: prix sur ticket cuisine')
    if mode=='Yassir' and 'YASSIR' not in kit: bug(f'{dev}: ticket cuisine sans YASSIR')
    if ref and ref not in rc: bug(f'{dev}: réf Yassir absente du ticket')
    if eq=='repas' and 'REPAS' not in kit: bug(f'{dev}: repas équipier absent ticket cuisine')
    if random.random()<0.1: await pg.click('[data-pr=ck]')
    if random.random()<0.05: await pg.click('[data-x=copy]')
    await pg.click('#dlg [data-x=close]')
    if await pg.locator('#lines .line').count(): bug(f'{dev}: panier pas vidé après vente')
    if not await pg.is_hidden('#eqban'): bug(f'{dev}: bande équipier reste après vente')
    LOG.append(dict(dev=dev,uid=uid,no=no,mode=mode,eq=eq,items=items,base=base,total=due,given=given if eq!='repas' else 0,ref=ref))
    return no
async def close_shift(pg,uid,dev):
    await ensure(pg,uid)
    pre=await pg.evaluate("window.__dbg()")
    if not any(x['uid']==uid and not x.get('closeTs') for x in pre['all']): print('   NOOPEN before closeb',dev,json.dumps(pre)[:2500],flush=True)
    await pg.click('#closeb'); await asyncio.sleep(0.05)
    if not await pg.locator('#dlg[open] #clc').count():
        st=await pg.evaluate("({open:document.getElementById('dlg').open,html:document.getElementById('dlg').innerHTML.slice(0,120),toast:document.getElementById('tmsg').textContent,who:document.getElementById('who').textContent,lines:document.querySelectorAll('#lines .line').length,lock:document.getElementById('lock').hidden})")
        print('   CLOSESTATE',dev,st,flush=True);print('   SESS',json.dumps(await pg.evaluate("window.__dbg()"))[:3000],flush=True); bug(f'{dev}: dialogue fermeture absent'); return
    exp=int(await pg.get_attribute('#clc','data-exp'))
    counted=exp-random.choice([0,0,0,50,200,-100])
    await pg.fill('#clc',str(counted))
    if counted<exp:
        if not await pg.is_visible('#clm'): bug(f'{dev}: champ motif absent sur manque')
        if random.random()<0.5: await pg.fill('#clm','erreur rendu')
    await asyncio.sleep(0.02)
    auto=int(await pg.input_value('#clf'))
    if auto>counted: bug(f'{dev}: fond laissé {auto} > compté {counted} non ajusté')
    fl=random.choice([auto,auto,min(1500,counted)])
    if random.random()<0.1:
        await pg.fill('#clf',str(counted+500)); await pg.click('[data-x=closeok]')
        if await pg.locator('#dlg[open] #clt').count(): bug(f'{dev}: fond laissé > compté accepté')
    await pg.fill('#clf',str(fl)); await pg.click('[data-x=closeok]'); await asyncio.sleep(0.05)
    t=await pg.inner_text('#clt')
    if counted<exp and 'MANQUE' not in t: bug(f'{dev}: ticket clôture sans MANQUE')
    if counted<exp and 'Motif' not in t: bug(f'{dev}: ticket clôture sans Motif')
    if 'Service de' not in t: bug(f'{dev}: ticket clôture sans horaires')
    retire=int(re.sub(r'\D','',[l for l in t.split('\n') if 'Argent retiré' in l][0]))
    if retire!=counted-fl: bug(f'{dev}: argent retiré {retire} ≠ {counted-fl}')
    await pg.click('[data-x=cllock]')
    if 'Aucun' not in await pg.inner_text('#who'): bug(f'{dev}: pas déconnecté après fermeture')
PKLOG={'made':0,'paid':0,'cancel':0}
async def pk_make(pg,uid,dev):
    await ensure(pg,uid)
    if await pg.locator('#lines .line').count(): await pg.click('#clear')
    for i in range(random.randint(1,3)): await pg.click(f'#grid .prod:not([disabled]) >> nth={random.randrange(await pg.locator("#grid .prod:not([disabled])").count())}')
    await pg.click('#mode [data-m="À récupérer"]'); await pg.click('#payb')
    if not await pg.locator('#dlg[open] #pkn').count(): bug(f'{dev}: champs à récupérer absents'); return
    await pg.fill('#pkn',random.choice(['Samir','Lina','Nadir','Imane'])); await pg.click('[data-x=pksave]')
    try: await pg.wait_for_selector('#dlg[open] #kit',timeout=10000)
    except Exception: pass
    if not await pg.locator('#dlg[open] #kit').count(): bug(f'{dev}: pas de ticket cuisine à récupérer'); return
    PKLOG['made']+=1; await pg.click('#dlg [data-x=close]')
    if await pg.locator('#lines .line').count(): bug(f'{dev}: panier pas vidé après enregistrement à récupérer')
async def pk_take(pg,uid,dev):
    await ensure(pg,uid)
    if await pg.locator('#lines .line').count(): await pg.click('#clear')
    await pg.click('#pkb'); await asyncio.sleep(0.05)
    n=await pg.locator('#dlg[open] [data-pkpay]').count()
    if not n: await pg.click('#dlg [data-x=close]'); return
    if random.random()<0.2:
        await pg.click('[data-pkcancel] >> nth=0')
        if not await pg.locator('#dlg[open] [data-x=yes]').count(): return
        await pg.click('[data-x=yes]'); PKLOG['cancel']+=1; await asyncio.sleep(0.1)
        if await pg.locator('#dlg[open] .pkl').count(): await pg.click('#dlg [data-x=close]')
        return
    await pg.click('[data-pkpay] >> nth=0')
    for _ in range(60):
        if await pg.locator('#dlg[open] [data-x=topay]').count() or await pg.locator('#dlg[open] #fondv').count(): break
        t=await pg.inner_text('#tmsg')
        if ('déjà' in t or 'réessayez' in t or 'instable' in t) and await pg.is_visible('#toast'): break
        await asyncio.sleep(0.1)
    if not await pg.locator('#dlg[open] [data-x=topay]').count():
        t=await pg.inner_text('#tmsg')
        if 'déjà' in t or 'réessayez' in t or 'instable' in t:
            if await pg.locator('#dlg[open]').count(): await pg.click('#dlg [data-x=close]')
            return
        if await pg.locator('#dlg[open] #fondv').count(): return
        st=await pg.evaluate("({open:document.getElementById('dlg').open,html:document.getElementById('dlg').innerHTML.slice(0,200),toast:document.getElementById('tmsg').textContent,tv:!document.getElementById('toast').hidden,ban:!document.getElementById('pkban').hidden})")
        print('   PKSTATE',dev,st,flush=True)
        bug(f'{dev}: encaissement à récupérer impossible'); return
    await pg.click('[data-x=topay]'); await pg.click('[data-g] >> nth=0'); await pg.click('#conf')
    try: await pg.wait_for_selector('#dlg[open] #rcp',timeout=10000)
    except Exception: pass
    rc=await pg.inner_text('#rcp')
    if 'Client :' not in rc: bug(f'{dev}: ticket sans client à récupérer')
    no=(await pg.inner_text('#dlg .bigt')).replace('n° ','').strip(); PKLOG['paid']+=1; PKLOG.setdefault('nos',[]).append((uid,no))
    await pg.click('#dlg [data-x=close]')
async def pl_make(pg,uid,dev):
    await ensure(pg,uid)
    if await pg.locator('#lines .line').count(): await pg.click('#clear')
    for i in range(random.randint(1,4)): await pg.click(f'#grid .prod:not([disabled]) >> nth={random.randrange(await pg.locator("#grid .prod:not([disabled])").count())}')
    await pg.click(f'#mode [data-m="{random.choice(["Sur place","À emporter"])}"]'); await pg.click('#payb')
    if not await pg.locator('#dlg[open] [data-x=later]').count(): bug(f'{dev}: bouton Payer après absent'); return
    await pg.click('[data-x=later]')
    if random.random()<0.2:
        await pg.click('[data-x=latersave]')
        if 'table' not in (await pg.inner_text('#tmsg')).lower(): bug(f'{dev}: Payer après sans nom accepté')
    await pg.fill('#pln',random.choice(['Table 1','Table 4','Table 7','Karim'])); await pg.click('[data-x=latersave]')
    try: await pg.wait_for_selector('#dlg[open] #kit',timeout=10000)
    except Exception: pass
    if not await pg.locator('#dlg[open] #kit').count(): bug(f'{dev}: pas de ticket cuisine Payer après'); return
    if 'PAYER APR' not in await pg.inner_text('#kit'): bug(f'{dev}: ticket cuisine sans PAYER APRÈS')
    PKLOG['made']+=1; PKLOG['later']=PKLOG.get('later',0)+1; await pg.click('#dlg [data-x=close]')
    if await pg.locator('#lines .line').count(): bug(f'{dev}: panier pas vidé après Payer après')
async def pk_more(pg,uid,dev):
    await ensure(pg,uid)
    if await pg.locator('#lines .line').count(): await pg.click('#clear')
    await pg.click('#pkb'); await asyncio.sleep(0.05)
    n=await pg.locator('#dlg[open] [data-pkadd]').count()
    if not n: await pg.click('#dlg [data-x=close]'); return
    i=random.randrange(n); await pg.click(f'[data-pkadd] >> nth={i}')
    for _ in range(60):
        if await pg.is_visible('#pkban') or await pg.locator('#dlg[open] #fondv').count(): break
        t=await pg.inner_text('#tmsg')
        if ('déjà' in t or 'réessayez' in t or 'instable' in t) and await pg.is_visible('#toast'): break
        await asyncio.sleep(0.1)
    if await pg.locator('#dlg[open] #fondv').count(): return
    if not await pg.is_visible('#pkban'):
        if await pg.locator('#dlg[open]').count(): await pg.click('#dlg [data-x=close]')
        return
    before={}
    for j in range(await pg.locator('#lines .line').count()):
        nm=(await pg.locator('#lines .line .nm').nth(j).inner_text()).split('\n')[0].strip(); before[nm]=int(await pg.locator('#lines .line .qty span').nth(j).inner_text())
    if not before: bug(f'{dev}: commande en attente rechargée vide'); return
    added={}
    for _ in range(random.randint(1,3)):
        c=random.choice(['Burgers','Accompagnements','Boissons']); await pg.click(f'#cats [data-c="{c}"]')
        k=random.randrange(await pg.locator('#grid .prod:not([disabled])').count()); nm=(await pg.locator('#grid .prod:not([disabled]) b').nth(k).inner_text()).strip()
        await pg.click(f'#grid .prod:not([disabled]) >> nth={k}'); added[nm]=added.get(nm,0)+1
    await pg.click('#payb'); await asyncio.sleep(0.03)
    if not await pg.locator('#dlg[open] [data-x=pkupd]').count(): bug(f'{dev}: bouton Enregistrer sans payer absent'); return
    await pg.click('[data-x=pkupd]'); await asyncio.sleep(0.05)
    if not await pg.locator('#dlg[open] #kit').count(): bug(f'{dev}: pas de ticket AJOUT'); return
    kt=await pg.inner_text('#kit')
    if 'AJOUT' not in kt: bug(f'{dev}: ticket sans AJOUT')
    rows=[l for l in kt.split('\n') if '×' in l]
    got={}
    for l in rows:
        q_,nm_=l.split('×',1); got[nm_.strip()]=int(q_.strip())
    for nm,q in added.items():
        if got.get(nm)!=q: bug(f'{dev}: ticket AJOUT ne contient pas {q}× {nm}: {got}')
    for nm in got:
        if nm not in added: bug(f'{dev}: ticket AJOUT contient un produit non ajouté {nm}')
    PKLOG['more']=PKLOG.get('more',0)+1; await pg.click('#dlg [data-x=close]')
    if await pg.locator('#lines .line').count(): bug(f'{dev}: panier pas vidé après ajout')
PAGES=[];OUTS={};STK={}
async def stock_toggle(pg,uid,dev):
    await ensure(pg,uid)
    if await pg.locator('#lines .line').count(): await pg.click('#clear')
    await pg.click('#stockb')
    if not await pg.is_visible('#stkbar'): bug(f'{dev}: mode ruptures pas affiché'); return
    c=random.choice(['Burgers','Accompagnements','Boissons']); await pg.click(f'#cats [data-c="{c}"]')
    names=[x.strip() for x in await pg.locator('#grid .prod b').all_inner_texts()]
    outs=[n for n,v in OUTS.items() if v]
    if outs and random.random()<0.6:
        nm=random.choice(outs)
        cat=[p['c'] for p in menu() if p['n']==nm][0]; await pg.click(f'#cats [data-c="{cat}"]')
        names=[x.strip() for x in await pg.locator('#grid .prod b').all_inner_texts()]
    else:
        if len(outs)>=2: await pg.click('#stkdone'); return
        nm=random.choice(names)
    i=names.index(nm); was=OUTS.get(nm,False)
    await pg.click(f'#grid .prod >> nth={i}'); OUTS[nm]=not was
    STK['n']=STK.get('n',0)+1
    await pg.click('#stkdone')
    if await pg.is_visible('#stkbar'): bug(f'{dev}: mode ruptures ne se ferme pas')
    await asyncio.sleep(2.5)
    for j,other in enumerate(PAGES[:3]):
        if 'Aucun' in await other.inner_text('#who'): continue
        cur=[p['c'] for p in menu() if p['n']==nm][0]
        dis=await other.evaluate('''([n,c])=>{const b=[...document.querySelectorAll('#grid .prod')].find(x=>x.querySelector('b').textContent.trim()===n);return b?b.disabled:null}''',[nm,cur])
        if dis is not None and dis!=OUTS[nm]: bug(f'rupture {nm} pas synchronisée sur Caisse{j+1} (attendu {OUTS[nm]}, vu {dis})')
async def device(pg,uid,dev,count):
    done=0
    while done<count:
        r=random.random()
        try:
            if r<0.04: await close_shift(pg,uid,dev)
            elif r<0.09:
                await ensure(pg,uid); await pg.click('#lockb')
            elif r<0.13: await pk_make(pg,uid,dev)
            elif r<0.17: await pk_take(pg,uid,dev)
            elif r<0.21: await pl_make(pg,uid,dev)
            elif r<0.25: await pk_more(pg,uid,dev)
            elif r<0.28: await stock_toggle(pg,uid,dev)
            else:
                await one_order(pg,uid,dev,done); done+=1
        except Exception as e:
            bug(f'{dev}: exception scénario {done}: {str(e)[:400]}')
            try:
                st=await pg.evaluate("({open:document.getElementById('dlg').open,html:document.getElementById('dlg').innerHTML.slice(0,90),lock:document.getElementById('lock').hidden,toast:document.getElementById('tmsg').textContent})")
                print('   STATE',dev,st,flush=True)
                await pg.screenshot(path=fTMP+'/err-{dev}-{done}.png')
            except Exception: pass
            try:
                await pg.keyboard.press('Escape')
                await pg.evaluate("document.getElementById('dlg').open&&document.getElementById('dlg').close()")
            except Exception: pass
            done+=1
        await errs_check(pg,dev)
async def partner(pg,stop):
    await login(pg,'admin'); k=0
    while not stop.is_set():
        await asyncio.sleep(random.uniform(1,3)); k+=1
        try:
            r=random.random()
            if r<0.3:
                await pg.click('[data-v=ventes]'); await pg.click('[data-vp=jour]'); await asyncio.sleep(0.2)
                if await pg.locator('[data-void]').count() and random.random()<0.6:
                    await pg.click('[data-void] >> nth=0'); await pg.click('[data-x=yes]')
            elif r<0.4:
                await pg.click('[data-v=menu]'); await pg.click('[data-ms=produits]')
                i=random.randrange(await pg.locator('[data-f=py]').count())
                await pg.fill(f'[data-f=py] >> nth={i}',str(random.choice([300,450,650,800]))); await pg.press(f'[data-f=py] >> nth={i}','Tab')
            elif r<0.5:
                await pg.click('[data-v=ventes]'); await pg.click(random.choice(['[data-vp=semaine]','[data-vp=mois]','[data-vp=jour]']))
            elif r<0.55 and not __import__('os').environ.get('NONET'): NET['mode']='flaky'
            elif r<0.58 and not __import__('os').environ.get('NONET'): NET['mode']='off'
            else: NET['mode']='ok'
        except Exception as e: bug(f'partenaire: exception {str(e)[:120]}')
        await errs_check(pg,'partenaire')
    NET['mode']='ok'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pages=[]
        for i in range(4):
            ctx=await b.new_context(viewport=VP if i<3 else {'width':1366,'height':900})
            await ctx.expose_function('pyDb',pydb);await ctx.add_init_script(MOCK)
            pg=await ctx.new_page();pg.on('console',lambda m,i=i: print('CONSOLE',i,m.text[:300],flush=True) if m.text.startswith('DLGCLOSE') else None);pg.errs=[];pg.on('pageerror',lambda e,pg=pg:pg.errs.append(str(e)))
            await pg.goto('file://'+TMP+'/index_dbg.html');pages.append(pg);PAGES.append(pg)
        await asyncio.sleep(1.5)
        if 'config/main' not in STORE:
            # seed config like the real one (admin login pushes cfg)
            pass
        stop=asyncio.Event()
        ptask=asyncio.create_task(partner(pages[3],stop))
        await asyncio.sleep(1.5)
        per=N//3
        t0=time.time()
        await asyncio.gather(*[device(pages[i],f'c{i+1}',f'Caisse{i+1}',per+(1 if i<N%3 else 0)) for i in range(3)])
        stop.set(); await ptask; NET['mode']='ok'
        await asyncio.sleep(20)  # let retries sync (push retry 15 s)
        for i_ in range(3):
            st_=await pages[i_].evaluate("({sq:document.getElementById('net').textContent})")
            print('   net status caisse',i_+1,st_,flush=True)
        for j,other in enumerate(pages[:3]):
            if 'Aucun' in await other.inner_text('#who'): continue
            for nm,v in OUTS.items():
                cur=[p_['c'] for p_ in menu() if p_['n']==nm][0]
                await other.click(f'#cats [data-c="{cur}"]')
                dis=await other.evaluate('''([n])=>{const b=[...document.querySelectorAll('#grid .prod')].find(x=>x.querySelector('b').textContent.trim()===n);return b?b.disabled:null}''',[nm])
                if dis is not None and dis!=v: bug(f'FIN: rupture {nm} fausse sur Caisse{j+1} (attendu {v}, vu {dis})')
        # ---- global checks
        sales={}
        for pth,d in STORE.items():
            if pth.startswith('days/'):
                for sid,s in (d.get('sales') or {}).items():
                    if s['ts']>(d.get('wipedAt') or 0): sales[s['id']]=dict(s,void=bool(s.get('void') or (d.get('voids') or {}).get(s['id'])))
        nos={}
        seen={}
        for s in sales.values():
            key=(s['uid'],s['no']); nos[key]=s
            if s.get('pk'): continue
            if s['no'] in seen: bug(f"numéro de commande en double {s['no']} ({seen[s['no']]} et {s['uid']})")
            seen[s['no']]=s['uid']
        pkn=[d.get('no') for k,d in STORE.items() if k.startswith('pickups/')]
        for n_ in pkn:
            if n_ in seen: bug(f'numéro {n_} donné à une vente et à une commande en attente')
        if len(set(pkn))!=len(pkn): bug('numéro en double entre commandes en attente')
        simple=[s['no'] for s in sales.values() if not str(s['no']).startswith('C')]
        print(f"--- numéros: {len(simple)} simples (ex. {sorted(simple)[:5]}), {len(sales)-len(simple)} de secours")
        for e in LOG:
            s=nos.get(({'Caisse1':'c1','Caisse2':'c2','Caisse3':'c3'}[e['dev']],e['no']))
            if not s: bug(f"vente perdue {e['dev']} {e['no']}"); continue
            if s['total']!=e['total']: bug(f"total stocké {s['total']} ≠ {e['total']} pour {e['no']}")
            if sorted((i['n'],i['p'],i['q']) for i in s['items'])!=sorted(e['items']): bug(f"articles stockés ≠ pour {e['no']}: {s['items']} vs {e['items']}")
            if s['mode']!=e['mode']: bug(f"mode stocké ≠ {e['no']}")
            if (s.get('eq') or '')!=e['eq']: bug(f"équipier stocké ≠ {e['no']}")
        sids={k for pth,d in STORE.items() if pth.startswith('days/') for k in (d.get('sessions') or {})}
        orph=[s['no'] for s in sales.values() if s['uid']!='admin' and s.get('sid') not in sids]
        if orph: bug(f'ventes sans ouverture de caisse: {orph[:10]}')
        for pth,d in STORE.items():
            if not pth.startswith('days/'): continue
            for k,se in (d.get('sessions') or {}).items():
                if se.get('closeTs'):
                    v=sum(x['total'] for x in sales.values() if x.get('sid')==k and not x['void'])
                    if se.get('ca') is not None and se['ca']!=v: print('   info: clôture',k,'chiffre figé',se['ca'],'≠ ventes actuelles',v,'(annulation après clôture ?)')
        pks=[x for x in sales.values() if x.get('pk')]
        if len(pks)!=PKLOG['paid']: bug(f"ventes à récupérer en base {len(pks)} ≠ encaissées {PKLOG['paid']}")
        if len({x['pk'] for x in pks})!=len(pks): bug('commande à récupérer encaissée deux fois')
        left=[k for k in STORE if k.startswith('pickups/') and STORE[k].get('status')=='wait']
        for k in left:
            d=STORE[k]
            if d['total']!=sum(i['p']*i['q'] for i in d['items']): bug(f"commande en attente {d['name']}: total {d['total']} ≠ articles")
        for x in pks:
            if x['total']!=sum(i['p']*i['q'] for i in x['items']) and not x.get('eq'): bug(f"vente en attente {x['no']}: total ≠ articles")
        print(f"--- ruptures changées: {STK.get('n',0)}, en rupture à la fin: {[k for k,v in OUTS.items() if v]}")
        print(f"--- payer après: {PKLOG.get('later',0)} créées, ajouts de produits: {PKLOG.get('more',0)}")
        print(f"--- à récupérer: {PKLOG['made']} créées, {PKLOG['paid']} encaissées, {PKLOG['cancel']} annulées, {len(left)} en attente")
        if len(left)!=PKLOG['made']-PKLOG['paid']-PKLOG['cancel']: bug(f"en attente {len(left)} ≠ {PKLOG['made']-PKLOG['paid']-PKLOG['cancel']}")
        if len(sales)-len(pks)!=len(LOG): bug(f'nb ventes en base {len(sales)} ≠ nb ventes faites {len(LOG)}')
        # partenaire view total
        pg=pages[3]
        await pg.click('[data-v=ventes]'); await pg.click('[data-vp=jour]'); await pg.click('[data-vf=all]'); await asyncio.sleep(1)
        ca=int(re.sub(r'\D','',await pg.inner_text('.kpi >> nth=0')) or 0)
        exp=sum(s['total'] for s in sales.values() if not s['void'])
        if ca!=exp: bug(f'CA partenaire {ca} ≠ base {exp}')
        for i in range(3): await errs_check(pages[i],f'Caisse{i+1}')
        print(f'--- {len(LOG)} ventes, {sum(1 for s in sales.values() if s["void"])} annulées, CA {exp} DA, durée {time.time()-t0:.0f}s')
        print(f'--- BUGS: {len(BUGS)}')
        for b_ in sorted(set(BUGS)): print('  *',b_, f'(x{BUGS.count(b_)})')
        await b.close()
asyncio.run(main())
