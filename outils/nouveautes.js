// Intègre les nouveautés (textes + images) dans app/index.html.
// Usage : node outils/nouveautes.js
// Source : nouveautes/nouveautes.json (la plus récente en premier) et les images du dossier nouveautes/.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const list = JSON.parse(fs.readFileSync(path.join(root, 'nouveautes', 'nouveautes.json'), 'utf8'));
const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const out = list.slice(0, 6).map(n => ({
  id: n.id, date: n.date, titre: n.titre,
  pages: n.pages.map(p => {
    const o = { titre: p.titre, texte: p.texte };
    if (p.image) {
      const f = path.join(root, 'nouveautes', p.image), ext = path.extname(f).toLowerCase();
      if (!mime[ext]) throw new Error('Format d\'image non pris en charge : ' + p.image);
      o.img = 'data:' + mime[ext] + ';base64,' + fs.readFileSync(f).toString('base64');
    }
    return o;
  }),
  quiz: (n.quiz || []).map(q => {
    if (!q.q || !Array.isArray(q.choix) || q.choix.length < 2 || !(q.bonne >= 0 && q.bonne < q.choix.length)) throw new Error('Question mal écrite dans ' + n.id + ' : ' + JSON.stringify(q));
    return { q: q.q, choix: q.choix, bonne: q.bonne, pourquoi: q.pourquoi || '' };
  })
}));
const file = path.join(root, 'app', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const re = /\/\*NOUVEAUTES-DEBUT\*\/[\s\S]*?\/\*NOUVEAUTES-FIN\*\//;
if (!re.test(html)) throw new Error('Repères NOUVEAUTES introuvables dans app/index.html');
const json = JSON.stringify(out).replace(/</g, '\\u003c');
fs.writeFileSync(file, html.replace(re, () => '/*NOUVEAUTES-DEBUT*/const NOUVEAUTES=' + json + ';/*NOUVEAUTES-FIN*/'));
console.log(out.length + ' nouveauté(s) intégrée(s), ' + out.reduce((a, n) => a + n.pages.length, 0) + ' page(s).');
