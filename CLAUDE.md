# Caisse Fast-Food : consignes pour les mises à jour

Logiciel de caisse (Electron) pour un fast-food en Algérie. Prix en dinars algériens (DA), sans TVA sur les tickets. Interface en français simple : les managers ne sont pas informaticiens.

## Fichiers
- `app/index.html` : toute la caisse (une seule page). C'est presque toujours le seul fichier à modifier.
- `main.js`, `server.js`, `shim.js`, `preload.js` : la « coque » (fenêtre, serveur de la caisse principale, impression, mises à jour). Si l'un d'eux change, augmenter `caisseCoque` dans `package.json` : les caisses devront réinstaller le logiciel au lieu d'utiliser le bouton.
- `nouveautes/` : les nouveautés montrées aux managers, avec images.

## À chaque mise à jour
1. Modifier `app/index.html` et tester (rush à plusieurs caisses si la vente, la clôture ou la synchronisation sont touchées).
2. **Toujours ajouter une nouveauté illustrée** quand quelque chose change pour les managers :
   - faire des captures d'écran réelles de la caisse (format tablette 1280×800) ;
   - les annoter : cadre jaune autour de l'élément, bulle verte avec la consigne en quelques mots ;
   - enregistrer en `.jpg` (~60 Ko, qualité 75-80) dans `nouveautes/` ;
   - ajouter l'entrée EN PREMIER dans `nouveautes/nouveautes.json` (`id` unique, `date` AAAA-MM-JJ, une page par nouveauté : titre court, texte de 2-3 phrases simples, image) ;
   - lancer `node outils/nouveautes.js` pour intégrer les images dans `app/index.html`.
3. Message de commit = une phrase en français : elle s'affiche comme « Nouveautés » de la version.
4. Envoyer sur `main` : GitHub fabrique la version Windows et publie `app.html` ; les caisses affichent alors le bouton vert « Mise à jour ».

Chaque manager voit les nouveautés une seule fois, à sa prochaine connexion. Elles restent visibles 45 jours (bouton « Nouveautés » sur l'écran de connexion). Pour s'entraîner sur une nouveauté, les managers ont le bouton « Test » (mode test : rien n'est enregistré).
