// Caisse Fast-Food : logiciel pour Windows et Mac.
// Un poste est la « caisse principale » (il garde les données et les partage par le Wi-Fi / réseau du restaurant),
// les autres postes s'y relient. Chaque poste peut encaisser même si le réseau est coupé.
'use strict';
const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');
const { startServer, startAppServer } = require('./server');

const API_PORT = 4321;      // serveur de données (caisse principale)
const APP_PORT = 4320;      // fenêtre locale de chaque poste
const DISC_PORT = 4322;     // recherche automatique de la caisse principale
const USER = app.getPath('userData');
const CFG_FILE = path.join(USER, 'poste.json');
const DATA_DIR = path.join(USER, 'donnees');
const LOG_FILE = path.join(USER, 'journal.txt');
const MAJ_DIR = path.join(USER, 'mises-a-jour');
const MAJ_FILE = path.join(MAJ_DIR, 'actuelle.json');
const COQUE = require('./package.json').caisseCoque || 1;   // à augmenter quand main.js / server.js / shim.js changent
let BUNDLE = { build: 0, repo: '' };
try { BUNDLE = Object.assign(BUNDLE, JSON.parse(fs.readFileSync(path.join(__dirname, 'build', 'version.json'), 'utf8'))); } catch (e) { }

function log(m) { try { fs.appendFileSync(LOG_FILE, new Date().toISOString() + ' ' + m + '\n'); } catch (e) { } }
function readCfg() { try { return JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch (e) { return null; } }
function writeCfg(c) { fs.mkdirSync(USER, { recursive: true }); fs.writeFileSync(CFG_FILE, JSON.stringify(c, null, 2)); }
function ips() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

let cfg = readCfg(), win = null, api = null, disc = null, quitting = false;

// ---------- Mises à jour : la page de la caisse est téléchargée depuis les « Releases » GitHub
function readMaj() { try { return JSON.parse(fs.readFileSync(MAJ_FILE, 'utf8')); } catch (e) { return null; } }
function writeMaj(m) { fs.mkdirSync(MAJ_DIR, { recursive: true }); fs.writeFileSync(MAJ_FILE, JSON.stringify(m, null, 2)); }
function currentPage() {
  const m = readMaj();
  if (m && m.build > BUNDLE.build && m.file) { const f = path.join(MAJ_DIR, m.file); if (fs.existsSync(f)) return { build: m.build, file: f, updatedAt: m.updatedAt, maj: m }; }
  return { build: BUNDLE.build, file: path.join(__dirname, 'app', 'index.html'), updatedAt: null, maj: null };
}
let majCache = null, majWatch = null;
function ghHeaders(token, accept) {
  const h = { 'User-Agent': 'caisse-fastfood', Accept: accept || 'application/vnd.github+json' };
  const t = String(token || '').replace(/[^\w.-]/g, ''); if (t) h.Authorization = 'Bearer ' + t;
  return h;
}
async function checkUpdate(o) {
  o = o || {};
  if (!BUNDLE.repo) return { available: false, error: 'logiciel non relié à GitHub', checkedAt: Date.now() };
  if (!o.force && majCache && Date.now() - majCache.checkedAt < 25 * 60000) return majCache;
  let r;
  try { r = await fetch('https://api.github.com/repos/' + BUNDLE.repo + '/releases/latest', { headers: ghHeaders(o.token), signal: AbortSignal.timeout(20000) }); }
  catch (e) { return { available: false, error: 'pas d\'internet', checkedAt: Date.now() }; }
  if (r.status === 404) return { available: false, error: o.token ? 'aucune version publiée pour le moment' : 'dépôt privé ou aucune version publiée : entrez le jeton GitHub dans « Sauvegarde sur GitHub »', checkedAt: Date.now() };
  if (!r.ok) return { available: false, error: 'GitHub ' + r.status, checkedAt: Date.now() };
  const rel = await r.json();
  const build = +((String(rel.tag_name || '').match(/(\d+)$/) || [])[1] || 0);
  const coque = +((String(rel.body || '').match(/coque\s*:\s*(\d+)/i) || [])[1] || 1);
  const notes = ((String(rel.body || '').match(/Nouveautés\s*:\s*(.+)/) || [])[1] || '').trim().slice(0, 200);
  const cur = currentPage(), bad = (readMaj() || {}).bad || [];
  const asset = (rel.assets || []).find(a => a.name === 'app.html');
  majCache = { available: build > cur.build && !bad.includes(build) && (coque > COQUE || !!asset), full: coque > COQUE, version: String(build), notes, url: rel.html_url, asset: asset ? { url: asset.url, dl: asset.browser_download_url } : null, checkedAt: Date.now() };
  return majCache;
}
async function applyUpdate(o) {
  const m = await checkUpdate({ force: true, token: o && o.token });
  if (!m.available) return { ok: false, error: m.error || 'déjà à jour' };
  if (m.full || !m.asset) return { ok: false, error: 'il faut installer la nouvelle version complète' };
  let html;
  try {
    let r = await fetch(m.asset.url, { headers: ghHeaders(o && o.token, 'application/octet-stream'), signal: AbortSignal.timeout(60000) });
    if (!r.ok) r = await fetch(m.asset.dl, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) return { ok: false, error: 'téléchargement refusé (' + r.status + ')' };
    html = await r.text();
  } catch (e) { return { ok: false, error: 'téléchargement interrompu' }; }
  if (html.length < 50000 || !html.includes('id="grid"') || !/^<script>\s*$/m.test(html)) return { ok: false, error: 'fichier de mise à jour invalide' };
  const prev = readMaj() || {};
  const file = 'caisse-' + m.version + '.html';
  fs.mkdirSync(MAJ_DIR, { recursive: true });
  fs.writeFileSync(path.join(MAJ_DIR, file), html);
  writeMaj({ build: +m.version, file, updatedAt: Date.now(), prev: prev.build ? { build: prev.build, file: prev.file, updatedAt: prev.updatedAt } : null, bad: prev.bad || [], aVerifier: true });
  // anciennes versions : on garde les 3 dernières
  try { const l = fs.readdirSync(MAJ_DIR).filter(n => /^caisse-\d+\.html$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]); while (l.length > 3) fs.unlinkSync(path.join(MAJ_DIR, l.shift())); } catch (e) { }
  majCache = null;
  log('Mise à jour installée : ' + m.version);
  setTimeout(() => { if (win) win.reload(); }, 300);
  return { ok: true };
}
// Si la nouvelle version ne démarre pas en 25 s, on revient à la précédente
function watchUpdate() {
  const m = readMaj();
  if (!m || !m.aVerifier) return;
  clearTimeout(majWatch);
  majWatch = setTimeout(() => {
    const cur = readMaj(); if (!cur || !cur.aVerifier) return;
    log('La version ' + cur.build + ' ne démarre pas : retour à la précédente');
    const bad = (cur.bad || []).concat([cur.build]);
    writeMaj(cur.prev ? Object.assign({}, cur.prev, { bad }) : { build: 0, bad });
    if (win) win.reload();
  }, 25000);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function menu() {
  const tpl = [];
  if (process.platform === 'darwin') tpl.push({ role: 'appMenu' });
  tpl.push({ role: 'editMenu' }, { label: 'Affichage', submenu: [{ role: 'reload', label: 'Recharger' }, { role: 'togglefullscreen', label: 'Plein écran' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

function makeWindow(file) {
  win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#f4efe8',
    title: 'Caisse Fast-Food', icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('http://127.0.0.1:' + APP_PORT) && !url.startsWith('file:')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.on('close', e => {
    if (quitting || !cfg || cfg.mode !== 'server') return;
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Fermer quand même', 'Annuler'], defaultId: 1, cancelId: 1, title: 'Caisse principale', message: 'Fermer la caisse principale ?', detail: 'Les autres caisses continueront d\'encaisser, mais les ventes ne seront partagées qu\'à sa réouverture.' });
    if (r === 1) e.preventDefault(); else quitting = true;
  });
  win.on('closed', () => { win = null; });
  win.webContents.on('did-finish-load', watchUpdate);
  if (file) win.loadFile(file); else win.loadURL('http://127.0.0.1:' + APP_PORT + '/');
}

function startDiscovery() {
  try {
    disc = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    disc.on('message', (msg, r) => {
      if (String(msg) !== 'CAISSE-FASTFOOD?') return;
      const rep = Buffer.from('CAISSE-FASTFOOD!' + JSON.stringify({ nom: os.hostname(), port: API_PORT }));
      disc.send(rep, r.port, r.address);
    });
    disc.on('error', e => log('Recherche réseau : ' + e.message));
    disc.bind(DISC_PORT);
  } catch (e) { log('Recherche réseau impossible : ' + e.message); }
}

function discover(ms) {
  return new Promise(resolve => {
    const found = new Map();
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const done = () => { try { s.close(); } catch (e) { } resolve([...found.values()]); };
    s.on('message', (msg, r) => {
      const t = String(msg);
      if (!t.startsWith('CAISSE-FASTFOOD!')) return;
      let info = {}; try { info = JSON.parse(t.slice(16)); } catch (e) { }
      found.set(r.address, { host: r.address, nom: info.nom || r.address });
    });
    s.on('error', () => done());
    s.bind(0, () => {
      try { s.setBroadcast(true); } catch (e) { }
      const q = Buffer.from('CAISSE-FASTFOOD?');
      const targets = new Set(['255.255.255.255']);
      for (const ip of ips()) { const p = ip.split('.'); p[3] = '255'; targets.add(p.join('.')); }
      for (const t of targets) s.send(q, DISC_PORT, t, () => { });
    });
    setTimeout(done, ms || 1500);
  });
}

async function start() {
  if (!gotLock) return;
  menu();
  if (!cfg) return makeWindow(path.join(__dirname, 'setup.html'));
  const apiUrl = cfg.mode === 'server' ? 'http://127.0.0.1:' + API_PORT : 'http://' + cfg.host + ':' + API_PORT;
  if (cfg.mode === 'server') {
    try { api = await startServer({ port: API_PORT, dataDir: DATA_DIR, log }); startDiscovery(); }
    catch (e) {
      log('Serveur : ' + e.message);
      dialog.showErrorBox('Caisse principale', 'Impossible de démarrer le serveur de la caisse (port ' + API_PORT + ' déjà utilisé ?).\n\n' + e.message);
    }
  }
  try { await startAppServer({ port: APP_PORT, html: () => currentPage().file, api: apiUrl }); }
  catch (e) { dialog.showErrorBox('Caisse Fast-Food', 'Le logiciel est peut-être déjà ouvert.\n\n' + e.message); app.quit(); return; }
  makeWindow();
  try { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true }); } catch (e) { }
}

// ---------- Fonctions offertes à la page (impression, imprimantes, GitHub, réglages)
ipcMain.handle('info', async () => {
  let postes = null;
  if (cfg && cfg.mode === 'server') { try { const r = await fetch('http://127.0.0.1:' + API_PORT + '/statut'); postes = (await r.json()).postes; } catch (e) { } }
  const cp = currentPage();
  return { mode: cfg && cfg.mode, host: cfg && cfg.host, ips: ips(), port: API_PORT, version: app.getVersion(), build: cp.build, updatedAt: cp.updatedAt, repo: BUNDLE.repo, dataDir: DATA_DIR, postes, platform: process.platform };
});
ipcMain.handle('printers', async () => {
  if (!win) return [];
  const l = await win.webContents.getPrintersAsync();
  return l.map(p => ({ name: p.name, label: p.displayName || p.name, isDefault: !!(p.isDefault || (p.options && p.options['printer-is-default'])) }));
});
ipcMain.handle('printImage', async (e, dataUrl, o) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return { ok: false, error: 'ticket invalide' };
  const pw = new BrowserWindow({ show: false, width: 400, height: 800, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{margin:0}html,body{margin:0;padding:0;background:#fff}img{width:100%;display:block}</style></head><body><img src="' + dataUrl + '"></body></html>';
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const w = Math.max(40, Math.min(120, +o.widthMm || 80)), h = Math.max(30, Math.min(3000, +o.heightMm || 150));
    const res = await new Promise(resolve => {
      pw.webContents.print({ silent: true, printBackground: true, deviceName: o.printer || undefined, margins: { marginType: 'none' }, pageSize: { width: Math.round(w * 1000), height: Math.round(h * 1000) } },
        (ok, reason) => resolve(ok ? { ok: true } : { ok: false, error: reason === 'cancelled' ? 'impression annulée' : 'imprimante : ' + (reason || 'échec') }));
    });
    return res;
  } catch (err) { return { ok: false, error: err.message }; }
  finally { setTimeout(() => { if (!pw.isDestroyed()) pw.destroy(); }, 1500); }
});
ipcMain.handle('http', async (e, method, url, token, body) => {
  if (!/^https:\/\/api\.github\.com\//.test(url)) return { code: 0, j: null, err: 'adresse refusée' };
  try {
    const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + String(token || '').replace(/[^\w.-]/g, ''), 'User-Agent': 'caisse-fastfood', Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: body == null ? undefined : body, signal: AbortSignal.timeout(60000) });
    let j = null; try { j = await r.json(); } catch (x) { }
    return { code: r.status, j, err: '' };
  } catch (err) { return { code: 0, j: null, err: 'connect ' + err.message }; }
});
ipcMain.handle('openData', () => shell.openPath(DATA_DIR));
ipcMain.handle('checkUpdate', (e, o) => checkUpdate(o));
ipcMain.handle('applyUpdate', (e, o) => applyUpdate(o));
ipcMain.handle('ready', () => { clearTimeout(majWatch); const m = readMaj(); if (m && m.aVerifier) { delete m.aVerifier; writeMaj(m); } return true; });
ipcMain.handle('openUrl', (e, u) => { if (/^https:\/\/github\.com\//.test(String(u))) shell.openExternal(u); });
ipcMain.handle('setup', () => { try { fs.unlinkSync(CFG_FILE); } catch (e) { } quitting = true; app.relaunch(); app.exit(0); });
// Écran de choix
ipcMain.handle('discover', () => discover(1800));
ipcMain.handle('checkHost', async (e, host) => {
  try { const r = await fetch('http://' + host + ':' + API_PORT + '/statut', { signal: AbortSignal.timeout(3000) }); const j = await r.json(); return !!j.caisse; } catch (err) { return false; }
});
ipcMain.handle('saveSetup', (e, c) => {
  if (!c || (c.mode !== 'server' && c.mode !== 'client')) return false;
  if (c.mode === 'client' && !/^[\w.-]{1,100}$/.test(c.host || '')) return false;
  writeCfg({ mode: c.mode, host: c.mode === 'client' ? c.host : undefined });
  quitting = true; app.relaunch(); app.exit(0); return true;
});
ipcMain.handle('myIps', () => ips());

app.whenReady().then(start);
app.on('before-quit', () => { quitting = true; if (api) api.close(); });
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win && cfg) makeWindow(); });
