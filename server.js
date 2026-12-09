// Serveur de la caisse : garde toutes les données du restaurant et les partage en direct avec les autres caisses.
// Uniquement des modules intégrés à Node : aucun paquet à installer.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function merge(a, b) {
  for (const k of Object.keys(b)) {
    const v = b[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], v);
    else a[k] = clone(v);
  }
}
function cmp(x, op, v) {
  if (op === '==') return x === v;
  if (op === '!=') return x !== v;
  if (x === undefined || x === null) return false;
  if (op === '>=') return x >= v;
  if (op === '<=') return x <= v;
  if (op === '<') return x < v;
  if (op === '>') return x > v;
  return false;
}
const validPath = p => typeof p === 'string' && /^[\w.-]+(\/[\w.-]+)*$/.test(p) && p.length < 300;

// ---------- Le magasin de données (mémoire + fichier)
function createStore(dataDir, log) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'caisse-donnees.json');
  let docs = {};
  for (const f of [file, file + '.bak']) {
    try { docs = JSON.parse(fs.readFileSync(f, 'utf8')).docs || {}; log('Données chargées : ' + Object.keys(docs).length + ' documents (' + path.basename(f) + ')'); break; }
    catch (e) { if (e.code !== 'ENOENT') log('Lecture impossible de ' + f + ' : ' + e.message); }
  }
  let saveT = null, dirty = false;
  function saveNow() {
    if (!dirty) return;
    dirty = false;
    const body = JSON.stringify({ savedAt: Date.now(), docs });
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
      fs.writeFileSync(file + '.tmp', body);
      fs.renameSync(file + '.tmp', file);
      // Copie du jour (on garde les 60 derniers jours)
      const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const bdir = path.join(dataDir, 'copies');
      fs.mkdirSync(bdir, { recursive: true });
      fs.writeFileSync(path.join(bdir, 'caisse-' + day + '.json'), body);
      const old = fs.readdirSync(bdir).filter(n => /^caisse-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
      while (old.length > 60) fs.unlinkSync(path.join(bdir, old.shift()));
    } catch (e) { log('Enregistrement impossible : ' + e.message); dirty = true; }
  }
  function touch() { dirty = true; clearTimeout(saveT); saveT = setTimeout(saveNow, 250); }
  return { docs, touch, saveNow, file };
}

// ---------- Le serveur
function startServer(opts) {
  const log = opts.log || (m => console.log(new Date().toISOString(), m));
  const store = createStore(opts.dataDir, log);
  const docs = store.docs;
  const leases = {};
  const clients = new Map(); // cid -> { subs: Map(sid -> sub), queue: [], waiter: null, seen }
  function client(cid, create) {
    let c = clients.get(cid);
    if (!c && create) { c = { subs: new Map(), queue: [], waiter: null, seen: Date.now() }; clients.set(cid, c); }
    return c;
  }

  function queryDocs(coll, filters, limit) {
    const out = [];
    const pre = coll + '/';
    for (const p of Object.keys(docs)) {
      if (!p.startsWith(pre) || p.indexOf('/', pre.length) !== -1) continue;
      const d = docs[p];
      if ((filters || []).every(([f, op, v]) => cmp(d[f], op, v))) out.push({ id: p.slice(pre.length), data: d });
      if (limit && out.length >= limit) break;
    }
    return out;
  }
  function subValue(s) { return s.kind === 'doc' ? (docs[s.path] === undefined ? null : docs[s.path]) : queryDocs(s.path, s.filters, s.limit); }
  function flush(c) {
    if (!c.waiter || !c.queue.length) return;
    const res = c.waiter; c.waiter = null; clearTimeout(c.wt);
    const ev = c.queue; c.queue = [];
    try { res.end(JSON.stringify({ ev })); } catch (e) { }
  }
  function send(c, msg) {
    // une seule valeur en attente par abonnement : la plus récente
    const i = c.queue.findIndex(m => m.sid === msg.sid);
    if (i >= 0) c.queue[i] = msg; else c.queue.push(msg);
    flush(c);
  }
  function notify(changed) {
    for (const c of clients.values()) {
      for (const [sid, s] of c.subs) {
        if (s.kind === 'doc' ? s.path !== changed : !changed.startsWith(s.path + '/')) continue;
        const v = subValue(s), j = JSON.stringify(v);
        if (j === s.last) continue;
        s.last = j;
        send(c, { sid, v });
      }
    }
  }
  setInterval(() => { const lim = Date.now() - 90000; for (const [cid, c] of clients) if (!c.waiter && c.seen < lim) clients.delete(cid); }, 30000).unref();
  function write(p) { store.touch(); notify(p); }

  function op(b) {
    const p = b.path;
    switch (b.op) {
      case 'ping': return { ok: true, t: Date.now() };
      case 'get': if (!validPath(p)) throw { code: 'invalid_argument' }; return docs[p] === undefined ? null : docs[p];
      case 'set': if (!validPath(p) || !b.data || typeof b.data !== 'object') throw { code: 'invalid_argument' }; docs[p] = clone(b.data); write(p); return true;
      case 'update':
        if (!validPath(p) || !b.data || typeof b.data !== 'object') throw { code: 'invalid_argument' };
        if (docs[p] === undefined) throw { code: 'invalid_argument', message: 'document absent' };
        merge(docs[p], b.data); write(p); return true;
      case 'delete': if (!validPath(p)) throw { code: 'invalid_argument' }; if (docs[p] !== undefined) { delete docs[p]; write(p); } return true;
      case 'acquire': {
        if (!validPath(p)) throw { code: 'invalid_argument' };
        const now = Date.now(), cur = leases[p], ttl = Math.max(1000, Math.min(600000, +b.ttlMs || 30000));
        if (cur && cur.holder !== b.holder && cur.exp > now) return { acquired: false };
        leases[p] = { holder: String(b.holder), exp: now + ttl };
        return { acquired: true };
      }
      case 'query': if (!validPath(p)) throw { code: 'invalid_argument' }; return queryDocs(p, b.filters, b.limit);
      case 'sub': {
        if (!/^[\w-]{4,40}$/.test(b.cid || '') || !validPath(p)) throw { code: 'invalid_argument' };
        const c = client(b.cid, true);
        const s = { kind: b.kind === 'doc' ? 'doc' : 'query', path: p, filters: b.filters || [], limit: b.limit || 0, last: '' };
        c.subs.set(b.sid, s);
        const v = subValue(s); s.last = JSON.stringify(v); send(c, { sid: b.sid, v });
        return true;
      }
      case 'unsub': { const c = clients.get(b.cid); if (c) c.subs.delete(b.sid); return true; }
      case 'dump': if (!opts.allowDump) throw { code: 'permission_denied' }; return docs;
      default: throw { code: 'invalid_argument', message: 'opération inconnue' };
    }
  }

  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (url.pathname === '/poll' && req.method === 'POST') {
      const cid = url.searchParams.get('cid') || '';
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors));
      req.resume();
      const c = /^[\w-]{4,40}$/.test(cid) ? clients.get(cid) : null;
      if (!c) return res.end(JSON.stringify({ reset: true, ev: [] }));
      c.seen = Date.now();
      if (c.waiter) { const old = c.waiter; c.waiter = null; clearTimeout(c.wt); try { old.end(JSON.stringify({ ev: [] })); } catch (e) { } }
      c.waiter = res;
      c.wt = setTimeout(() => { if (c.waiter === res) { c.waiter = null; c.seen = Date.now(); res.end(JSON.stringify({ ev: [] })); } }, 25000);
      res.on('close', () => { if (c.waiter === res) { c.waiter = null; clearTimeout(c.wt); } });
      flush(c);
      return;
    }
    if (url.pathname === '/api' && req.method === 'POST') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', ch => { body += ch; if (body.length > 8e6) req.destroy(); });
      req.on('end', () => {
        let out;
        try { const b = JSON.parse(body); out = { result: op(b) }; }
        catch (e) { out = { error: (e && e.code) || 'internal', message: (e && e.message) || String(e) }; }
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors));
        res.end(JSON.stringify(out));
      });
      return;
    }
    if (url.pathname === '/statut') { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); return res.end(JSON.stringify({ caisse: true, docs: Object.keys(docs).length, postes: clients.size })); }
    res.writeHead(404, cors); res.end();
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(opts.port, opts.host || '0.0.0.0', () => {
      log('Serveur de caisse prêt sur le port ' + opts.port);
      resolve({ server: srv, store, close: () => { store.saveNow(); srv.close(); for (const c of clients.values()) if (c.waiter) try { c.waiter.end(JSON.stringify({ ev: [] })); } catch (e) { } } });
    });
  });
}

// ---------- Petit serveur local qui sert l'application à la fenêtre de ce poste
function startAppServer(opts) {
  const html = () => {
    let h = fs.readFileSync(typeof opts.html === 'function' ? opts.html() : opts.html, 'utf8');
    const inj = '<script>window.CAISSE_API=' + JSON.stringify(opts.api) + ';</script><script src="/shim.js"></script>';
    const i = h.search(/^<script>\s*$/m);
    return i < 0 ? h.replace('</head>', inj + '</head>') : h.slice(0, i) + inj + '\n' + h.slice(i);
  };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x').pathname;
    if (u === '/' || u === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(html()); }
    if (u === '/shim.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(path.join(__dirname, 'shim.js'))); }
    res.writeHead(404); res.end();
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(opts.port, '127.0.0.1', () => resolve(srv)); });
}

module.exports = { startServer, startAppServer };

// Lancement direct (tests) : node server.js
if (require.main === module) {
  const port = +process.env.PORT || 4321;
  const dataDir = process.env.DATA_DIR || path.join(__dirname, 'donnees-test');
  if (process.env.SEED_FILE && !fs.existsSync(path.join(dataDir, 'caisse-donnees.json'))) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'caisse-donnees.json'), JSON.stringify({ docs: JSON.parse(fs.readFileSync(process.env.SEED_FILE, 'utf8')) }));
  }
  startServer({ port, dataDir, allowDump: !!process.env.ALLOW_DUMP }).then(() => {
    if (process.env.APP_PORT) startAppServer({ port: +process.env.APP_PORT, html: process.env.APP_HTML || path.join(__dirname, 'app', 'index.html'), api: process.env.API || ('http://127.0.0.1:' + port) });
  });
}
