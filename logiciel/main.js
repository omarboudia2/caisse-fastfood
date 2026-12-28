const {app,BrowserWindow,ipcMain,Menu,shell,net,WebContentsView,session}=require('electron');
const path=require('path'),fs=require('fs'),{pathToFileURL}=require('url');
const BUNDLED=path.join(__dirname,'src');
// ---------- Mises à jour automatiques de la caisse (dossier web/ du dépôt GitHub privé) ----------
const REPO='omarboudia2/caisse-fastfood',BRANCH='main';
const UD=()=>app.getPath('userData');
const CFG=()=>path.join(UD(),'config.json');
const readCfg=()=>{try{return JSON.parse(fs.readFileSync(CFG(),'utf8'))}catch(_){return{}}};
const writeCfg=c=>fs.writeFileSync(CFG(),JSON.stringify(c,null,1));
const webVer=dir=>{try{return +JSON.parse(fs.readFileSync(path.join(dir,'version.json'),'utf8')).web||0}catch(_){return 0}};
const UPD=()=>path.join(UD(),'web-current');
let SRC=BUNDLED;
function pickSrc(){SRC=(fs.existsSync(path.join(UPD(),'index.html'))&&(readCfg().pin||webVer(UPD())>webVer(BUNDLED)))?UPD():BUNDLED;return SRC}
let updState={status:'',ready:false};
// Appel GitHub : module https de Node (délai max 25 s), sinon réseau de Chromium.
function httpsGet(url,headers){return new Promise((res,rej)=>{const https=require('https');
  const rq=https.get(url,{headers,timeout:25000},r=>{if(r.statusCode>=300&&r.statusCode<400&&r.headers.location){r.resume();const h={...headers};if(!/api\.github\.com/.test(r.headers.location))delete h.Authorization;return httpsGet(r.headers.location,h).then(res,rej)}
    const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({status:r.statusCode,body:Buffer.concat(ch)}));r.on('error',rej)});
  rq.on('timeout',()=>rq.destroy(new Error('pas de réponse de GitHub (internet ?)')));rq.on('error',rej)})}
async function netGet(url,headers){const ac=new AbortController();const t=setTimeout(()=>ac.abort(),25000);
  try{const r=await net.fetch(url,{headers,signal:ac.signal});return{status:r.status,body:Buffer.from(await r.arrayBuffer())}}finally{clearTimeout(t)}}
// Le dépôt des mises à jour est public : pas besoin de clé (une clé reste possible). La sécurité vient des signatures.
async function gh(p,raw){const c=readCfg();
  const url=(process.env.INTIK_GH_API||'https://api.github.com')+'/repos/'+REPO+'/'+p;
  const headers={...(c.token?{Authorization:'Bearer '+c.token}:{}),Accept:raw?'application/vnd.github.raw':'application/vnd.github+json','User-Agent':'intik-caisse','X-GitHub-Api-Version':'2022-11-28'};
  let r;try{r=await httpsGet(url,headers)}catch(e1){try{r=await netGet(url,headers)}catch(e2){throw new Error(e1.message)}}
  if(r.status<200||r.status>=300)throw new Error(r.status===401?'clé refusée':r.status===404?'introuvable sur GitHub':r.status===403||r.status===429?'GitHub occupé, nouvel essai plus tard':'GitHub '+r.status);
  return raw?r.body:JSON.parse(r.body.toString('utf8'))}
// Fichier brut à un commit donné : raw.githubusercontent.com (sans clé, sans limite), ou l'API avec la clé si elle existe
async function fetchRaw(ref,p){const c=readCfg();if(c.token)return gh('contents/'+p.split('/').map(encodeURIComponent).join('/')+'?ref='+ref,true);
  const url=(process.env.INTIK_RAW||'https://raw.githubusercontent.com')+'/'+REPO+'/'+ref+'/'+p.split('/').map(encodeURIComponent).join('/');
  const headers={'User-Agent':'intik-caisse','Cache-Control':'no-cache'};
  let r;try{r=await httpsGet(url,headers)}catch(e1){try{r=await netGet(url,headers)}catch(e2){throw new Error(e1.message)}}
  if(r.status!==200)throw new Error(r.status===404?'introuvable sur GitHub':'GitHub '+r.status);return r.body}
let checking=null;
const updMode=()=>readCfg().updMode==='manuel'?'manuel':'auto';
const crypto=require('crypto'),os=require('os');
// ---------- Sécurité : chaque version doit être signée par la clé du partenaire (créée sur son PC) ----------
// La clé publique est retenue à la première lecture (securite/cle.json), puis plus jamais changée à distance.
const CAISSE_ID=(()=>{try{return String(os.hostname()||'caisse').replace(/[^A-Za-z0-9_-]/g,'-').slice(0,40)||'caisse'}catch(_){return'caisse'}})();
const kidOf=spkiB64=>{const h=crypto.createHash('sha256').update(Buffer.from(spkiB64,'base64')).digest('hex').toUpperCase().slice(0,16);return h.match(/.{4}/g).join('-')};
async function pinKey(){const c=readCfg();if(c.pubKey)return c;
  let k;try{k=JSON.parse((await fetchRaw(BRANCH,'securite/cle.json')).toString('utf8'))}catch(_){return c}
  if(!k||!k.spki)return c;crypto.createPublicKey({key:Buffer.from(k.spki,'base64'),format:'der',type:'spki'});
  c.pubKey=k.spki;c.kid=kidOf(k.spki);c.pinnedAt=Date.now();writeCfg(c);return c}
async function getSig(v){try{return JSON.parse((await fetchRaw(BRANCH,'signatures/'+(+v)+'.json')).toString('utf8'))}catch(_){return null}}
// Chaque version doit être validée (bouton « Valider une version » sur GitHub) : la validation donne le commit exact et l'empreinte de chaque fichier.
// Si une clé de signature est connue, la validation doit en plus être signée par elle.
function checkSig(sig,v){const c=readCfg();
  if(!sig||!sig.payload)throw new Error('version '+v+' pas encore validée (bouton « Valider une version » sur GitHub)');
  if(!c.pubKey){const p=JSON.parse(sig.payload);if(+p.v!==+v)throw new Error('validation d\'une autre version : refusée');return p}
  if(!sig.sig)throw new Error('version '+v+' validée sans signature : refusée');
  const ok=crypto.verify('sha256',Buffer.from(sig.payload,'utf8'),{key:crypto.createPublicKey({key:Buffer.from(c.pubKey,'base64'),format:'der',type:'spki'}),dsaEncoding:'ieee-p1363'},Buffer.from(sig.sig,'base64'));
  if(!ok)throw new Error('signature fausse : version '+v+' refusée');
  const p=JSON.parse(sig.payload);if(+p.v!==+v)throw new Error('signature d\'une autre version : refusée');return p}
const sha256=b=>crypto.createHash('sha256').update(b).digest('hex');
function listFiles(dir,base=''){let out=[];for(const n of fs.readdirSync(dir)){const p=path.join(dir,n),r=base?base+'/'+n:n;if(fs.statSync(p).isDirectory())out=out.concat(listFiles(p,r));else out.push(r)}return out}
// Télécharge le dossier web/ tel qu'il était à ce commit (ou main), vérifie la signature, puis le met à la place de la version en cours
async function download(ref,want){const c=await pinKey();const stage=path.join(UD(),'web-staging');fs.rmSync(stage,{recursive:true,force:true});
  {// Version validée : on prend exactement les fichiers validés, au commit validé, et on vérifie chacun
    const P=checkSig(await getSig(want),want);if(!/^[0-9a-f]{40}$/.test(String(P.commit)))throw new Error('signature sans commit : refusée');
    for(const f of Object.keys(P.files||{})){if(f.includes('..')||f.startsWith('/'))throw new Error('nom de fichier refusé');
      const buf=await fetchRaw(P.commit,'web/'+f);if(sha256(buf)!==P.files[f]){fs.rmSync(stage,{recursive:true,force:true});throw new Error('fichier modifié ('+f+') : version refusée')}
      const out=path.join(stage,f);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,buf)}}

  if(!fs.existsSync(path.join(stage,'index.html'))||(want&&webVer(stage)!==want)){fs.rmSync(stage,{recursive:true,force:true});throw new Error('téléchargement incomplet')}
  fs.rmSync(UPD(),{recursive:true,force:true});fs.renameSync(stage,UPD());return webVer(UPD())}
// ---------- État de la caisse et commandes à distance (dépôt des sauvegardes) ----------
let lastReport=0;
async function bkPutJson(p,obj){const c=readCfg();if(!c.bkToken)return;let sha;try{sha=(await bkApi('GET','contents/'+p)).sha}catch(_){}
  await bkApi('PUT','contents/'+p,{message:'État '+CAISSE_ID,content:Buffer.from(JSON.stringify(obj,null,1),'utf8').toString('base64'),...(sha?{sha}:{})})}
let lastRep='';
// Envoie l'état seulement s'il a changé, ou une fois par heure (pour dire « je suis en ligne »)
async function report(extra){try{const c=readCfg();if(!c.bkToken)return;
    const o={caisse:CAISSE_ID,version:webVer(SRC),logiciel:app.getVersion(),mode:updMode(),cle:c.kid||'',etat:updState.status==='Vérification…'?'':(updState.status||''),pret:!!updState.ready,derniere:c.lastCmd||'',resultat:c.lastRes||'',...(extra||{})};
    const k=JSON.stringify(o);if(!extra&&k===lastRep&&Date.now()-lastReport<55*60000)return;
    await bkPutJson('etat/'+CAISSE_ID+'.json',{...o,t:new Date().toISOString()});lastRep=k;lastReport=Date.now()}catch(_){}}
async function remoteCmd(){const c=readCfg();if(!c.bkToken)return;let k;
  if(!c.pubKey)return; // pas de commande à distance sans clé de sécurité
  let raw;try{const r=await bkApi('GET','contents/commandes/'+CAISSE_ID+'.json');raw=JSON.parse(Buffer.from(r.content||'','base64').toString('utf8'))}catch(_){return}
  // La commande doit être signée par la clé du partenaire, pour cette caisse, et récente (7 jours)
  try{const ok=raw&&raw.payload&&raw.sig&&crypto.verify('sha256',Buffer.from(raw.payload,'utf8'),{key:crypto.createPublicKey({key:Buffer.from(c.pubKey,'base64'),format:'der',type:'spki'}),dsaEncoding:'ieee-p1363'},Buffer.from(raw.sig,'base64'));
    if(!ok)return;k=JSON.parse(raw.payload)}catch(_){return}
  if(!k||!k.id||k.id===c.lastCmd||k.caisse!==CAISSE_ID||!(Date.now()-Date.parse(k.t)<7*864e5))return;
  const done=m=>{const c2=readCfg();c2.lastCmd=k.id;c2.lastRes=m;writeCfg(c2);return report({commande:k.id})};
  if(k.action==='installer'&&/^[0-9a-f]{40}$/.test(String(k.sha))&&+k.v>0){
    try{const got=await download(k.sha,+k.v);const c2=readCfg();c2.pin=got<+(updState.remote||got);if(c2.pin)c2.updMode='manuel';writeCfg(c2);
      updState={...updState,status:'Version '+got+' prête (demandée depuis le PC)',ready:true};if(win)win.webContents.send('intik-update-ready',got);await done('version '+got+' téléchargée, installée dès que personne n\'est connecté')}
    catch(e){updState={...updState,status:'Erreur : '+e.message};await done('refusé : '+e.message)}}
  else if(k.action==='mode'){const c2=readCfg();c2.updMode=k.mode==='manuel'?'manuel':'auto';if(c2.updMode==='auto')c2.pin=false;writeCfg(c2);await done('mode '+c2.updMode)}
  else await done('commande inconnue')}
function checkUpdate(){if(checking)return checking;updState={...updState,status:'Vérification…'};const guard=setTimeout(()=>{checking=null},120000);checking=(async()=>{
  try{const c=await pinKey();
    const remote=+JSON.parse((await fetchRaw(BRANCH,'web/version.json')).toString('utf8')).web||0;
    const cur=webVer(SRC),have=updState.ready?Math.max(cur,webVer(UPD())):cur;
    if(remote<=have){updState={status:'À jour (version '+cur+')',ready:updState.ready,remote,avail:0}}
    else if(!(await getSig(remote))){updState={status:'Version '+remote+' en attente de ta validation (bouton « Valider une version » sur GitHub)',ready:updState.ready,remote,avail:0,unsigned:remote}}
    else if(updMode()==='manuel'){updState={status:'Version '+remote+' disponible : à installer à la main',ready:false,remote,avail:remote};
      if(win)win.webContents.send('intik-update-avail',remote)}
    else{await download(BRANCH,remote);const c2=readCfg();if(c2.pin){c2.pin=false;writeCfg(c2)}
      updState={status:'Version '+remote+' téléchargée'+(c.pubKey?' (signature vérifiée)':''),ready:true,remote,avail:0};
      if(win)win.webContents.send('intik-update-ready',remote)}
    return updState}
  catch(e){updState={status:'Erreur : '+e.message,ready:false};return updState}
  finally{clearTimeout(guard);checking=null;try{await remoteCmd()}catch(_){}report()}})();return checking}
ipcMain.handle('intik-upd-mode',(e,m)=>{const c=readCfg();c.updMode=m==='manuel'?'manuel':'auto';if(c.updMode==='auto')c.pin=false;writeCfg(c);return checkUpdate()});
// Liste des versions publiées (les 20 dernières), avec la date, la phrase du commit et si elle est signée
ipcMain.handle('intik-upd-list',async()=>{try{const c=readCfg();
    {const l=await gh('contents/signatures?ref='+BRANCH).catch(()=>[]);const out=[];
      for(const f of l.filter(f=>/^\d+\.json$/.test(f.name)).sort((a,b)=>parseInt(b.name)-parseInt(a.name)).slice(0,20)){
        try{const P=checkSig(JSON.parse((await fetchRaw(BRANCH,'signatures/'+f.name)).toString('utf8')),parseInt(f.name));out.push({v:+P.v,sha:P.commit,signed:true,t:Date.parse(P.t)||0,msg:P.msg||''})}catch(_){}}
      return{ok:true,list:out,secure:!!c.pubKey}}
    const cs=await gh('commits?path=web/version.json&sha='+BRANCH+'&per_page=20');const out=[],seen=new Set();
    for(const x of cs){let v=0;try{v=+JSON.parse((await fetchRaw(x.sha,'web/version.json')).toString('utf8')).web||0}catch(_){}
      if(!v||seen.has(v))continue;seen.add(v);out.push({v,sha:x.sha,signed:null,t:Date.parse(x.commit&&x.commit.committer&&x.commit.committer.date||'')||0,msg:String(x.commit&&x.commit.message||'').split('\n')[0]})}
    return{ok:true,list:out,secure:false}}catch(err){return{ok:false,error:String(err&&err.message||err)}}});
// Installer une version choisie : une ancienne version passe la caisse en mode manuel (sinon elle serait remplacée tout de suite)
ipcMain.handle('intik-upd-install',async(e,{sha,v,latest})=>{try{if(!/^[0-9a-f]{7,40}$/.test(String(sha)))throw new Error('version inconnue');
    const got=await download(sha,+v);const c=readCfg();c.pin=got<+latest;if(c.pin)c.updMode='manuel';writeCfg(c);
    updState={status:'Version '+got+' installée',ready:false,remote:+latest,avail:got<+latest?+latest:0};
    pickSrc();win.loadFile(path.join(SRC,'index.html'));report();return{ok:true}}
  catch(err){return{ok:false,error:String(err&&err.message||err)}}});
ipcMain.handle('intik-upd-info',()=>{const c=readCfg();return{app:app.getVersion(),web:webVer(SRC),hasToken:!!c.token,mode:updMode(),pin:!!c.pin,secure:!!c.pubKey,kid:c.kid||'',caisse:CAISSE_ID,...updState}});
// Oublier la clé de sécurité (sur place seulement, avec le code partenaire) : la prochaine clé publiée sera retenue
ipcMain.handle('intik-upd-forgetkey',()=>{const c=readCfg();delete c.pubKey;delete c.kid;writeCfg(c);return checkUpdate()});
ipcMain.handle('intik-upd-token',(e,t)=>{const c=readCfg();c.token=String(t||'').trim();writeCfg(c);return checkUpdate()});
ipcMain.handle('intik-upd-check',()=>checkUpdate());
ipcMain.handle('intik-upd-apply',()=>{const before=SRC;pickSrc();updState.ready=false;win.loadFile(path.join(SRC,'index.html'));return SRC!==before});
let win;
if(!app.requestSingleInstanceLock())app.quit();
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
app.whenReady().then(()=>{
  const MAC=process.platform==='darwin'; // Mac : fenêtre normale et menu (copier/coller, quitter) ; Windows : plein écran de caisse
  if(!MAC)Menu.setApplicationMenu(null);
  win=new BrowserWindow({fullscreen:!MAC,width:1280,height:800,backgroundColor:'#ffffff',title:'Caisse Resto',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,spellcheck:false}});
  pickSrc();win.loadFile(path.join(SRC,'index.html'));
  setTimeout(checkUpdate,20000);setInterval(checkUpdate,10*60000);
  win.webContents.on('before-input-event',(e,i)=>{
    if(i.type!=='keyDown')return;
    if(i.key==='F11'){win.setFullScreen(!win.isFullScreen());e.preventDefault()}
    if(i.key==='Escape'&&win.isFullScreen()){win.setFullScreen(false);e.preventDefault()}
    if(i.key==='F5'){win.reload();e.preventDefault()}
  });
  // liens externes (WhatsApp, Instagram) : navigateur du PC
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\/web\.whatsapp\.com/.test(url)){waOpen(url);return{action:'deny'}}if(/^https?:/.test(url))shell.openExternal(url);return{action:'deny'}});
  win.on('resize',waLayout);
  setTimeout(waInit,4000);
});
// ---------- WhatsApp Web dans la caisse (session à part, gardée dans %APPDATA%) ----------
const WA_BAR=64,WA_UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
let wa=null,waShown=false,waUnread=0;
function waLayout(){if(!wa||!win)return;const b=win.getContentBounds();wa.setBounds({x:0,y:WA_BAR,width:b.width,height:Math.max(0,b.height-WA_BAR)})}
function waSend(m){if(win&&!win.isDestroyed())win.webContents.send('intik-wa',m)}
function waInit(){if(wa||!win)return;
  const ses=session.fromPartition('persist:whatsapp');ses.setUserAgent(WA_UA);
  ses.setPermissionRequestHandler((wc,perm,cb)=>cb(['notifications','media','audioCapture','videoCapture','clipboard-sanitized-write','fullscreen'].includes(perm)));
  ses.setPermissionCheckHandler(()=>true);
  wa=new WebContentsView({webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,spellcheck:false}});
  wa.setVisible(false);win.contentView.addChildView(wa);waLayout();
  const wc=wa.webContents;wc.setUserAgent(WA_UA);
  wc.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))shell.openExternal(url);return{action:'deny'}});
  wc.on('page-title-updated',(e,t)=>{const m=/^\((\d+)\)/.exec(t||'');const n=m?+m[1]:0;if(n!==waUnread){const up=n>waUnread;waUnread=n;waSend({unread:n,up})}});
  // les notifications de WhatsApp sont aussi envoyées à la caisse (pop-up + bip)
  wc.on('dom-ready',()=>{wc.executeJavaScript(`(()=>{if(window.__intikN)return;window.__intikN=1;const N=window.Notification;if(!N)return;
    const W=function(t,o){try{console.log('INTIKWA:'+JSON.stringify({title:String(t||''),body:String(o&&o.body||'')}))}catch(e){}return new N(t,o)};
    W.prototype=N.prototype;Object.defineProperty(W,'permission',{get:()=>N.permission});W.requestPermission=(...a)=>N.requestPermission(...a);window.Notification=W})()`).catch(()=>{})});
  wc.on('console-message',(e,...a)=>{const msg=typeof a[1]==='string'?a[1]:(e&&e.message)||'';if(String(msg).startsWith('INTIKWA:')){try{waSend({notif:JSON.parse(String(msg).slice(8))})}catch(_){}}});
  wc.loadURL('https://web.whatsapp.com/')}
function waShow(on){if(!wa)waInit();waShown=!!on;wa.setVisible(waShown);waLayout();if(waShown)wa.webContents.focus();else win.webContents.focus();return waShown}
function waOpen(url){if(!wa)waInit();if(url)wa.webContents.loadURL(url);waShow(true);waSend({shown:true})}
ipcMain.handle('intik-wa-show',(e,on)=>waShow(on));
ipcMain.handle('intik-wa-open',(e,url)=>{if(!/^https:\/\/web\.whatsapp\.com\//.test(String(url||'')))url='';waOpen(url);return true});
ipcMain.handle('intik-wa-state',()=>({shown:waShown,unread:waUnread}));
ipcMain.handle('intik-wa-reload',()=>{if(wa)wa.webContents.loadURL('https://web.whatsapp.com/');return true});
app.on('window-all-closed',()=>app.quit());
ipcMain.handle('intik-version',()=>app.getVersion());
// ---------- Sauvegardes : Documents\Caisse Resto\Sauvegardes + dépôt GitHub privé à part ----------
const BKDIR=()=>path.join(app.getPath('documents'),'Caisse Resto','Sauvegardes');
let bkState={status:'',last:0};
function httpsPut(url,headers,body){return new Promise((res,rej)=>{const u=new URL(url);const https=require(u.protocol==='http:'?'http':'https');
  const rq=https.request({method:'PUT',hostname:u.hostname,port:u.port||undefined,path:u.pathname+u.search,headers:{...headers,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:60000},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({status:r.statusCode,body:Buffer.concat(ch)}));r.on('error',rej)});
  rq.on('timeout',()=>rq.destroy(new Error('pas de réponse de GitHub (internet ?)')));rq.on('error',rej);rq.end(body)})}
async function bkPush(name,json){const c=readCfg();if(!c.bkToken){bkState={...bkState,status:'Pas de clé GitHub pour les sauvegardes'};return bkState}
  const repo=c.bkRepo||'omarboudia2/caisse-sauvegarde';
  const url=(process.env.INTIK_GH_API||'https://api.github.com')+'/repos/'+repo+'/contents/sauvegardes/'+encodeURIComponent(name);
  const headers={Authorization:'Bearer '+c.bkToken,Accept:'application/vnd.github+json','User-Agent':'intik-caisse','X-GitHub-Api-Version':'2022-11-28'};
  try{const r=await httpsPut(url,headers,JSON.stringify({message:'Sauvegarde '+name,content:Buffer.from(json,'utf8').toString('base64')}));
    if(r.status>=200&&r.status<300)bkState={status:'Envoyée sur GitHub : '+name,last:Date.now()};
    else bkState={...bkState,status:'GitHub : '+(r.status===401?'clé refusée':r.status===404?'dépôt introuvable ou clé sans accès':r.status===403?'clé sans droit d\'écriture':'erreur '+r.status)}}
  catch(e){bkState={...bkState,status:'GitHub : '+e.message}}
  return bkState}
// ---------- Messages du téléphone : tickets (issues) ouverts du dépôt des sauvegardes. Lu = commentaire + fermeture ----------
function httpsReq(method,url,headers,body){return new Promise((res,rej)=>{const u=new URL(url);const https=require(u.protocol==='http:'?'http':'https');const b=body==null?null:JSON.stringify(body);
  const h={...headers};if(b){h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(b)}
  const rq=https.request({method,hostname:u.hostname,port:u.port||undefined,path:u.pathname+u.search,headers:h,timeout:25000},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({status:r.statusCode,body:Buffer.concat(ch)}));r.on('error',rej)});
  rq.on('timeout',()=>rq.destroy(new Error('pas de réponse de GitHub (internet ?)')));rq.on('error',rej);rq.end(b||undefined)})}
async function bkApi(method,p,body){const c=readCfg();if(!c.bkToken)throw new Error('pas de clé');const repo=c.bkRepo||'omarboudia2/caisse-sauvegarde';
  const url=(process.env.INTIK_GH_API||'https://api.github.com')+'/repos/'+repo+'/'+p;
  const r=await httpsReq(method,url,{Authorization:'Bearer '+c.bkToken,Accept:'application/vnd.github+json','User-Agent':'intik-caisse','X-GitHub-Api-Version':'2022-11-28'},body);
  if(r.status<200||r.status>=300)throw new Error('GitHub '+r.status);return r.body.length?JSON.parse(r.body.toString('utf8')):{}}
const WHO={}; // pseudo GitHub → nom affiché, ex. {moncompte:'PATRON'}
ipcMain.handle('intik-msg-list',async()=>{try{const l=await bkApi('GET','issues?state=open&per_page=30&sort=created&direction=asc');
    return{ok:true,msgs:(Array.isArray(l)?l:[]).filter(x=>!x.pull_request).map(x=>({id:'i'+x.number,n:x.number,t:Date.parse(x.created_at),from:WHO[String(x.user&&x.user.login||'').toLowerCase()]||(x.user&&x.user.login)||'',text:[x.title,x.body].filter(Boolean).join('\n')}))}}
  catch(err){return{ok:false,error:String(err&&err.message||err)}}});
ipcMain.handle('intik-msg-read',async(e,{n,by,when})=>{try{await bkApi('POST','issues/'+(+n)+'/comments',{body:'✅ Lu par '+by+' à '+when});await bkApi('PATCH','issues/'+(+n),{state:'closed'});return{ok:true}}
  catch(err){return{ok:false,error:String(err&&err.message||err)}}});
ipcMain.handle('intik-backup',async(e,{json,name})=>{try{const d=BKDIR();fs.mkdirSync(d,{recursive:true});
    const n=String(name).replace(/[\\/:*?"<>|]/g,'-');fs.writeFileSync(path.join(d,n),json);
    const all=fs.readdirSync(d).filter(f=>f.endsWith('.json')).sort();all.slice(0,Math.max(0,all.length-90)).forEach(f=>{try{fs.unlinkSync(path.join(d,f))}catch(_){}});
    const g=await bkPush(n,json);return{ok:true,path:path.join(d,n),github:g.status}}
  catch(err){return{ok:false,error:String(err&&err.message||err)}}});
ipcMain.handle('intik-backup-list',()=>{try{return fs.readdirSync(BKDIR()).filter(f=>f.endsWith('.json')).sort().reverse().map(f=>({name:f,size:fs.statSync(path.join(BKDIR(),f)).size}))}catch(_){return[]}});
ipcMain.handle('intik-backup-read',(e,name)=>{const f=path.join(BKDIR(),path.basename(String(name)));return fs.readFileSync(f,'utf8')});
ipcMain.handle('intik-backup-open',()=>{fs.mkdirSync(BKDIR(),{recursive:true});return shell.openPath(BKDIR())});
ipcMain.handle('intik-bk-info',()=>{const c=readCfg();return{hasToken:!!c.bkToken,repo:c.bkRepo||'omarboudia2/caisse-sauvegarde',...bkState}});
ipcMain.handle('intik-bk-token',(e,t)=>{const c=readCfg();c.bkToken=String(t||'').trim();writeCfg(c);return true});
// Clôtures rangées par année puis mois : Documents\Caisse Resto\Clotures\2026\12 - Décembre
const MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const CLO=()=>path.join(app.getPath('documents'),'Caisse Resto','Clotures');
const moisDir=(y,m)=>path.join(CLO(),String(y),String(m).padStart(2,'0')+' - '+MOIS[m-1]);
function rangerClotures(){try{const d=CLO();if(!fs.existsSync(d))return;for(const f of fs.readdirSync(d)){const m=/^cloture-(\d{4})-(\d{2})-/.exec(f);const full=path.join(d,f);
  if(!m||!fs.statSync(full).isFile())continue;const t=moisDir(+m[1],+m[2]);fs.mkdirSync(t,{recursive:true});const out=path.join(t,f);if(!fs.existsSync(out))fs.renameSync(full,out)}}catch(_){}}
app.whenReady().then(()=>setTimeout(rangerClotures,6000));
ipcMain.handle('intik-clo-open',()=>{fs.mkdirSync(CLO(),{recursive:true});return shell.openPath(CLO())});
ipcMain.handle('intik-savepdf',async(e,{html,name})=>{
  const nm=/^cloture-(\d{4})-(\d{2})-/.exec(String(name||''));const now=new Date();
  const dir=nm?moisDir(+nm[1],+nm[2]):moisDir(now.getFullYear(),now.getMonth()+1);fs.mkdirSync(dir,{recursive:true});
  const file=path.join(app.getPath('temp'),'intik-recap.html');
  fs.writeFileSync(file,html.replace('<!--FONTS-->','<link rel="stylesheet" href="'+pathToFileURL(path.join(SRC,'fonts','fonts.css')).href+'">').replace('__LOGO__',pathToFileURL(path.join(SRC,'img','logo.png')).href));
  const w=new BrowserWindow({show:false,width:900,height:1200,webPreferences:{contextIsolation:true}});
  try{await w.loadFile(file);await w.webContents.executeJavaScript('document.fonts.ready.then(()=>1)');
    const pdf=await w.webContents.printToPDF({printBackground:true,preferCSSPageSize:true});
    const out=path.join(dir,String(name||'cloture.pdf').replace(/[\\/:*?"<>|]/g,'-'));fs.writeFileSync(out,pdf);
    if(!process.env.INTIK_TEST_RAW)shell.openPath(out);return{ok:true,path:out}}
  catch(err){return{ok:false,error:String(err&&err.message||err)}}finally{w.destroy()}
});
ipcMain.handle('intik-isfull',()=>win.isFullScreen());
ipcMain.handle('intik-togglefull',()=>{win.setFullScreen(!win.isFullScreen());return win.isFullScreen()});
ipcMain.handle('intik-quit',()=>{setTimeout(()=>app.quit(),300);return true});
ipcMain.handle('intik-printers',async()=>(await win.webContents.getPrintersAsync()).map(p=>({name:p.name,isDefault:p.isDefault})));
// Impression : une file, un ticket à la fois.
// Le ticket est dessiné en image (576 points = 72 mm à 203 dpi), puis envoyé
// directement à l'imprimante en langage ESC/POS (mode RAW) avec coupe du papier.
const {execFile}=require('child_process');
const DOTS=576,CSSW=288,ZOOM=DOTS/CSSW;
let chain=Promise.resolve();
ipcMain.handle('intik-print',(e,job)=>{const p=chain.then(()=>printOne(job)).catch(err=>({ok:false,error:String(err&&err.message||err)}));chain=p;return p});
ipcMain.handle('intik-drawer',(e,printer)=>chain=chain.then(()=>sendRaw(printer,Buffer.from([0x1b,0x40,0x1b,0x70,0x00,0x19,0xfa,0x1b,0x70,0x01,0x19,0xfa]))).catch(err=>({ok:false,error:String(err)})));
async function render(html,css){
  const doc=`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(SRC,'fonts','fonts.css')).href}"><style>${css||''}</style>
<style>html,body{margin:0;padding:0;background:#fff}body{width:${CSSW}px;overflow:hidden}
.paper{width:${CSSW}px!important;max-width:none!important;margin:0!important;border:0!important;box-shadow:none!important;box-sizing:border-box;padding-left:2px!important;padding-right:2px!important}</style></head><body>${html}</body></html>`
    .replace(/src="img\//g,'src="'+pathToFileURL(path.join(SRC,'img')).href+'/');
  const file=path.join(app.getPath('temp'),'intik-print.html');
  fs.writeFileSync(file,doc);
  const w=new BrowserWindow({show:false,width:DOTS,height:400,useContentSize:true,webPreferences:{offscreen:true,zoomFactor:ZOOM,contextIsolation:true}});
  try{
    await w.loadFile(file);
    w.webContents.setZoomFactor(ZOOM);
    const h=await w.webContents.executeJavaScript(`document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r})))).then(()=>Math.ceil(Math.max(...[...document.body.querySelectorAll('*')].map(e=>e.getBoundingClientRect().bottom),10)))`);
    const H=Math.min(Math.ceil(h*ZOOM)+4,12000);
    w.setContentSize(DOTS,H);
    await new Promise(r=>setTimeout(r,350));
    const img=await w.webContents.capturePage({x:0,y:0,width:DOTS,height:H});
    return img;
  }finally{w.destroy()}
}
function toEscPos(img){
  const {width,height}=img.getSize();const bgra=img.toBitmap();
  const W=Math.min(width,DOTS),bytesW=DOTS/8;
  const out=[Buffer.from([0x1b,0x40])];
  const BAND=256;
  for(let y0=0;y0<height;y0+=BAND){
    const hh=Math.min(BAND,height-y0);const band=Buffer.alloc(bytesW*hh);
    for(let y=0;y<hh;y++)for(let x=0;x<W;x++){
      const i=((y0+y)*width+x)*4;const lum=0.114*bgra[i]+0.587*bgra[i+1]+0.299*bgra[i+2];
      const a=bgra[i+3];if(a>0&&lum<150)band[y*bytesW+(x>>3)]|=0x80>>(x&7);
    }
    out.push(Buffer.from([0x1d,0x76,0x30,0x00,bytesW&255,bytesW>>8,hh&255,hh>>8]),band);
  }
  out.push(Buffer.from([0x1b,0x64,0x05,0x1d,0x56,0x42,0x00]));
  return Buffer.concat(out);
}
const PS=`param([string]$printer,[string]$file)
$code=@"
using System;using System.Runtime.InteropServices;
public class IntikRaw{
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public class DOCINFO{[MarshalAs(UnmanagedType.LPWStr)]public string pDocName;[MarshalAs(UnmanagedType.LPWStr)]public string pOutputFile;[MarshalAs(UnmanagedType.LPWStr)]public string pDataType;}
 [DllImport("winspool.drv",EntryPoint="OpenPrinterW",SetLastError=true,CharSet=CharSet.Unicode)] public static extern bool OpenPrinter(string src,out IntPtr h,IntPtr pd);
 [DllImport("winspool.drv",SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
 [DllImport("winspool.drv",EntryPoint="StartDocPrinterW",SetLastError=true,CharSet=CharSet.Unicode)] public static extern bool StartDocPrinter(IntPtr h,int level,[In,MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);
 [DllImport("winspool.drv",SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
 [DllImport("winspool.drv",SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
 [DllImport("winspool.drv",SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
 [DllImport("winspool.drv",SetLastError=true)] public static extern bool WritePrinter(IntPtr h,IntPtr p,int c,out int w);
 public static string Send(string name,byte[] b){
  IntPtr h;if(!OpenPrinter(name,out h,IntPtr.Zero))return "imprimante introuvable ("+Marshal.GetLastWin32Error()+")";
  DOCINFO di=new DOCINFO();di.pDocName="Ticket INTIK";di.pDataType="RAW";string err="";
  if(StartDocPrinter(h,1,di)){
   if(StartPagePrinter(h)){IntPtr p=Marshal.AllocCoTaskMem(b.Length);Marshal.Copy(b,0,p,b.Length);int w;
    if(!WritePrinter(h,p,b.Length,out w))err="envoi impossible ("+Marshal.GetLastWin32Error()+")";Marshal.FreeCoTaskMem(p);EndPagePrinter(h);}
   EndDocPrinter(h);}else err="impression refusee ("+Marshal.GetLastWin32Error()+")";
  ClosePrinter(h);return err;}}
"@
Add-Type -TypeDefinition $code
$r=[IntikRaw]::Send($printer,[IO.File]::ReadAllBytes($file))
if($r){[Console]::Out.Write($r);exit 1}
`;
function sendRaw(printer,buf){
  if(process.env.INTIK_TEST_RAW){fs.writeFileSync(path.join(process.env.INTIK_TEST_RAW,printer+'-'+Date.now()+'.bin'),buf);return Promise.resolve({ok:true})}
  const tmp=app.getPath('temp');const ps=path.join(tmp,'intik-raw.ps1'),bin=path.join(tmp,'intik-'+Date.now()+'.bin');
  fs.writeFileSync(ps,'﻿'+PS,'utf8');fs.writeFileSync(bin,buf);
  return new Promise(res=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',ps,'-printer',printer,'-file',bin],{windowsHide:true,timeout:30000},(err,stdout,stderr)=>{
    try{fs.unlinkSync(bin)}catch(_){}
    if(err)res({ok:false,error:(String(stdout||'').trim()||String(stderr||'').trim().split('\n')[0]||err.message)});else res({ok:true});
  }));
}
async function printOne({html,css,printer}){
  const img=await render(html,css);
  if(process.env.INTIK_TEST_PNG)fs.writeFileSync(path.join(process.env.INTIK_TEST_PNG,printer+'-'+Date.now()+'.png'),img.toPNG());
  return sendRaw(printer,toEscPos(img));
}
