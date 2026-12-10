# Caisse Resto : consignes pour les mises à jour

Logiciel de caisse tactile (Electron, Windows) pour un restaurant en Algérie. Prix en dinars algériens (DA). Interface en français simple : les caissiers ne sont pas informaticiens.

## Dossiers
- `caisse/` : la caisse (une seule page `index.html` + images `img/`). C'est presque toujours ici qu'on modifie. Le menu est dans `index.html` (`P(id, catégorie, NOM, prix, cuisine)` et les familles `FAM`).
- `web/` : la version publiée de la caisse, **générée** à partir de `caisse/`. Les caisses installées se mettent à jour depuis ce dossier (lu par `logiciel/main.js` avec la clé GitHub collée dans Réglages › Mises à jour).
- `logiciel/` : le programme Windows (fenêtre, impression ESC/POS, tiroir, sauvegardes, WhatsApp). S'il change, il faut réinstaller le logiciel sur les caisses.

## Publier une mise à jour
1. Modifier `caisse/` et tester en ouvrant `caisse/index.html` dans Chrome.
2. Générer la version : lire le numéro actuel dans `web/version.json`, puis
   `python3 -I logiciel/build-src.py <numéro+1>` et remplacer `web/` par le contenu de `logiciel/src/`.
3. Commit avec une phrase en français, puis envoyer sur `main`. GitHub fabrique l'installateur Windows dans « Releases » ; les caisses installées trouvent la nouvelle version dans les 30 minutes.

## Dépôts
- Ce dépôt (privé) : `omarboudia2/caisse-fastfood`.
- Sauvegardes (privé) : `omarboudia2/caisse-sauvegarde`.
- Les clés GitHub ne se mettent jamais dans le code : seulement dans les Réglages du logiciel installé.
