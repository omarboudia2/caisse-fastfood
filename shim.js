// Relie la caisse au serveur du restaurant (même interface que la base partagée utilisée en ligne).
(function () {
  'use strict';
  var API = (window.CAISSE_API || '').replace(/\/+$/, '');
  var cid = 'c' + Math.random().toString(36).slice(2, 12) + Math.floor(Date.now()).toString(36);
  var subs = new Map(), sidN = 0, alive = false, errSent = false;
  var jr = [], J = function (m) { jr.push(new Date().toISOString().slice(11, 19) + ' ' + m); if (jr.length > 50) jr.shift(); };
  var cl = function (v) { return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)); };
  var META = { fromCache: false, hasPendingWrites: false };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function post(url, body, ms) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms) : 0;
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined, cache: 'no-store' })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw { code: 'unavailable', message: 'serveur ' + r.status }; return r.json(); },
        function () { clearTimeout(t); throw { code: 'unavailable', message: 'Serveur de la caisse injoignable' }; });
  }
  function call(op, body) {
    return post(API + '/api', Object.assign({ op: op }, body || {}), 8000)
      .then(function (j) { if (j.error) throw { code: j.error, message: j.message || j.error }; return j.result; });
  }
  function docSnap(id, v) { return { id: id, exists: v !== null && v !== undefined, data: function () { var c = cl(v); return c === null ? undefined : c; }, metadata: META }; }
  function querySnap(list) { list = list || []; return { docs: list.map(function (x) { return docSnap(x.id, x.data); }), size: list.length, empty: !list.length, metadata: META }; }
  function deliver(s, v) {
    try { s.next(s.kind === 'doc' ? docSnap(s.path.split('/').pop(), v) : querySnap(v)); } catch (e) { console.error(e); }
  }
  function register(sid, s, n) {
    if (!alive || subs.get(sid) !== s) return;
    var gen = s.gen = (s.gen || 0) + (n ? 0 : 1);
    call('sub', { cid: cid, sid: sid, kind: s.kind, path: s.path, filters: s.filters, limit: s.limit }).catch(function () {
      // réseau coupé juste à ce moment : on réessaie
      setTimeout(function () { if (s.gen === gen) register(sid, s, (n || 0) + 1); }, Math.min(5000, 500 * ((n || 0) + 1)));
    });
  }
  var lastOn = 0;
  function online() {
    lastOn = Date.now(); alive = true; errSent = false; J('connecté');
    subs.forEach(function (s, sid) { register(sid, s); });
  }
  function offline() {
    alive = false;
    if (errSent) return;
    errSent = true; J('serveur injoignable');
    subs.forEach(function (s) { if (s.err) { try { s.err({ code: 'unavailable', message: 'Serveur de la caisse injoignable' }); } catch (e) { } } });
  }
  // Réception des changements : une requête reste ouverte jusqu'au prochain changement (25 s au plus)
  async function loop() {
    for (;;) {
      try {
        var j = await post(API + '/poll?cid=' + cid, {}, 35000);
        if (!alive) online();
        else if (j.reset) { if (Date.now() - lastOn > 4000) online(); else await sleep(300); }
        (j.ev || []).forEach(function (m) { var s = subs.get(m.sid); if (s) deliver(s, m.v); });
      } catch (e) {
        offline();
        await sleep(2000);
      }
    }
  }
  function listen(s, next, err) {
    var sid = 's' + (++sidN);
    s.next = next; s.err = err;
    subs.set(sid, s);
    register(sid, s);
    if (!alive && errSent && err) setTimeout(function () { if (!alive) try { err({ code: 'unavailable' }); } catch (e) { } }, 0);
    return function () { subs.delete(sid); if (alive) call('unsub', { cid: cid, sid: sid }).catch(function () { }); };
  }
  function query(path, filters, limit) {
    return {
      where: function (f, o, v) { return query(path, filters.concat([[f, o, v]]), limit); },
      limit: function (n) { return query(path, filters, n); },
      get: function () { return call('query', { path: path, filters: filters, limit: limit }).then(querySnap); },
      onSnapshot: function (next, err) { return listen({ kind: 'query', path: path, filters: filters, limit: limit }, next, err); }
    };
  }
  var DB = {
    doc: function (path) {
      var id = path.split('/').pop();
      return {
        id: id, path: path,
        get: function () { return call('get', { path: path }).then(function (v) { return docSnap(id, v); }); },
        set: function (d) { return call('set', { path: path, data: d }).then(function () { }); },
        update: function (d) { return call('update', { path: path, data: d }).then(function () { }); },
        delete: function () { return call('delete', { path: path }).then(function () { }); },
        acquire: function (o) { return call('acquire', { path: path, holder: o && o.holder, ttlMs: o && o.ttlMs }); },
        onSnapshot: function (next, err) { return listen({ kind: 'doc', path: path }, next, err); }
      };
    },
    collection: function (path) { return query(path, [], 0); }
  };
  window.__caisseLien = function () { return { connecte: alive, abonnements: subs.size, journal: jr.slice(-12) }; };
  loop();
  var prev = window.claude && typeof window.claude.use === 'function' ? window.claude.use : null;
  window.claude = { use: function (n) { return n === 'db' ? Promise.resolve(DB) : prev ? prev(n) : Promise.resolve(null); } };
})();
