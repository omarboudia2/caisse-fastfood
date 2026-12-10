import shutil,os,re
import os.path as _p
B=_p.dirname(_p.abspath(__file__));S=_p.join(B,'..','caisse')+'/';D=_p.join(B,'src')+'/';os.makedirs(D,exist_ok=True)
s=open(S+'index.html').read()
s=s.replace('<link rel="preconnect" href="https://fonts.googleapis.com">','')
s=re.sub(r'<link href="https://fonts.googleapis.com/css2[^"]*" rel="stylesheet">','<link href="fonts/fonts.css" rel="stylesheet">',s)
s=s.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>','<script src="qrcode.min.js"></script>')
assert 'googleapis' not in s and 'cdnjs' not in s, 'externals left'
open(D+'index.html','w').write(s)
for f in ['fonts']:
  shutil.rmtree(D+f,ignore_errors=True);shutil.copytree(_p.join(B,'fonts'),D+'fonts')
shutil.copy(_p.join(B,'qrcode.min.js'),D+'qrcode.min.js')
if os.path.exists(D+'img'):shutil.rmtree(D+'img')
os.makedirs(D+'img')
for f in ['logo.png','logo-ticket.png','logo-sticker.png','mascotte-ticket.png','logo-ticket-inv.png','carte-livraison.png']:shutil.copy(S+'img/'+f,D+'img/'+f)
if os.path.exists(S+'img/news'):shutil.copytree(S+'img/news',D+'img/news')
import json,sys
ver=int(sys.argv[1]) if len(sys.argv)>1 else 1
import datetime
t=(datetime.datetime.utcnow()+datetime.timedelta(hours=1)).strftime('%d/%m à %Hh%M')
src=open(D+'index.html').read()
assert "const WEBV='dev',WEBT='';" in src
assert "var GV='dev';" in src
src=src.replace("var GV='dev';","var GV='%d';"%ver,1)
open(D+'index.html','w').write(src.replace("const WEBV='dev',WEBT='';","const WEBV='%d',WEBT='%s';"%(ver,t),1))
json.dump({'web':ver},open(D+'version.json','w'))
print('src ok',ver)
