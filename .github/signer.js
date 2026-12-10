// Valide (signe) une version de la caisse. Lancé seulement par le bouton « Valider une version » (GitHub Actions).
// La clé privée est dans le secret SIGNING_KEY ; elle n'est jamais écrite dans le dépôt.
const crypto=require('crypto'),fs=require('fs'),{execFileSync}=require('child_process');
const v=String(process.env.VERSION||'').trim();
if(!/^\d{1,6}$/.test(v)){console.error('Numéro de version invalide : '+v);process.exit(1)}
if(!process.env.SIGNING_KEY){console.error('Secret SIGNING_KEY manquant');process.exit(1)}
const git=(...a)=>execFileSync('git',a,{maxBuffer:256*1024*1024});
// Dernier commit où web/version.json vaut cette version
let commit='';
for(const c of git('log','--format=%H','--','web/version.json').toString().trim().split('\n')){
  try{if(+JSON.parse(git('show',c+':web/version.json').toString()).web===+v){commit=c;break}}catch(_){}}
if(!commit){console.error('Version '+v+' introuvable');process.exit(1)}
const files={};
for(const f of git('ls-tree','-r','--name-only',commit,'web/').toString().trim().split('\n').sort())
  files[f.slice(4)]=crypto.createHash('sha256').update(git('show',commit+':'+f)).digest('hex');
if(!files['index.html']){console.error('Version incomplète');process.exit(1)}
// Lecture tolérante du secret : retours à la ligne perdus, espaces, « \n » écrits en toutes lettres…
let key;
try{const body=String(process.env.SIGNING_KEY).replace(/\\n/g,'\n').replace(/-----(BEGIN|END)[^-]*-----/g,'').replace(/[^A-Za-z0-9+/=]/g,'');
  key=crypto.createPrivateKey({key:Buffer.from(body,'base64'),format:'der',type:'pkcs8'});if(key.asymmetricKeyType!=='ec')throw 0}
catch(_){console.error('Le secret SIGNING_KEY n\'est pas une clé valide. Refais les étapes 2 et 3 de la page « Créer la clé de validation » (remplace le secret : Settings › Secrets › SIGNING_KEY › Update).');process.exit(1)}
const spki=crypto.createPublicKey(key).export({type:'spki',format:'der'});
const kid=crypto.createHash('sha256').update(spki).digest('hex').toUpperCase().slice(0,16).match(/.{4}/g).join('-');
// Première validation : publier la clé publique (la caisse la retient). Ensuite, refuser toute autre clé.
const pubFile='securite/cle.json';
if(fs.existsSync(pubFile)){const k=JSON.parse(fs.readFileSync(pubFile,'utf8'));if(k.spki!==spki.toString('base64')){console.error('La clé SIGNING_KEY ne correspond pas à securite/cle.json : refusé. Les caisses refuseraient cette signature.');process.exit(1)}}
else{fs.mkdirSync('securite',{recursive:true});fs.writeFileSync(pubFile,JSON.stringify({spki:spki.toString('base64'),kid,t:new Date().toISOString()},null,1)+'\n');console.log('Clé publique publiée : '+kid)}
const msg=git('log','-1','--format=%s',commit).toString().trim();
const payload=JSON.stringify({v:+v,commit,files,msg,kid,t:new Date().toISOString()});
const sig=crypto.sign('sha256',Buffer.from(payload),{key,dsaEncoding:'ieee-p1363'}).toString('base64');
fs.mkdirSync('signatures',{recursive:true});
fs.writeFileSync('signatures/'+(+v)+'.json',JSON.stringify({payload,sig},null,1)+'\n');
console.log('Version '+v+' validée (commit '+commit.slice(0,7)+', '+Object.keys(files).length+' fichiers, clé '+kid+')');
