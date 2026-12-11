# Caisse Resto : consignes pour les mises à jour

Logiciel de caisse tactile (Electron, Windows) pour un restaurant en Algérie. Prix en dinars algériens (DA). Interface en français simple : les caissiers ne sont pas informaticiens.

## Dossiers
- `caisse/` : la caisse (une seule page `index.html` + images `img/`). C'est presque toujours ici qu'on modifie. Le menu est dans `index.html` (`P(id, catégorie, NOM, prix, cuisine)` et les familles `FAM`).
- `web/` : la version publiée de la caisse, **générée** à partir de `caisse/`. Les caisses installées se mettent à jour depuis ce dossier, sans clé (dépôt public), et seulement si la version est signée.
- `logiciel/` : le programme Windows (fenêtre, impression ESC/POS, tiroir, sauvegardes, WhatsApp, vérification des signatures). S'il change, il faut réinstaller le logiciel sur les caisses.
- `.github/workflows/valider.yml` + `.github/signer.js` : le bouton « Valider une version » (GitHub › Actions). Il écrit `signatures/<N>.json` (commit exact + empreinte de chaque fichier). Signature cryptographique seulement si le secret `SIGNING_KEY` est une clé valide (pour l'instant : validation **sans signature**, choisie par le partenaire le 10 déc).
- `securite/cle.json` (clé publique) et `signatures/` : ne jamais les créer ni les modifier à la main. Depuis le 11 déc, à la demande du partenaire, **chaque version envoyée sur `main` est validée toute seule** (valider.yml se lance quand `web/version.json` change). Le bouton « Run workflow » sert seulement à valider une version précise.
- Le dépôt est **public** (les caisses se mettent à jour sans clé) : ne jamais y mettre de clé, de mot de passe, de numéro de téléphone ni de données de vente.

## Publier une mise à jour
1. Modifier `caisse/` et tester en ouvrant `caisse/index.html` dans Chrome.
   **Toujours ajouter un récap** dans `NEWS` (caisse/index.html) : `{id:'rN',v:N,t:'Version N · …',d:'date',pour:['owner','gerant'],it:[[texte simple, image facultative dans img/news/]]}`. Il s'affiche au prochain passage des managers et des partenaires (pas des caissiers), qui touchent « Lu ».
2. Générer la version : lire le numéro actuel dans `web/version.json`, puis
   `python3 -I logiciel/build-src.py <numéro+1>` et remplacer `web/` par le contenu de `logiciel/src/`.
3. `git pull --rebase` (la validation ajoute des commits de signature), commit avec une phrase en français, puis envoyer sur `main`. GitHub fabrique l'installateur Windows dans « Releases ».
4. **Validation automatique** : après l'envoi, vérifier que « Valider une version » est passé au vert (`gh api repos/omarboudia2/caisse-fastfood/actions/runs?per_page=3`). Les caisses installent la version dans les 10 minutes (mode automatique).

## Dépôts
- Ce dépôt (public) : `omarboudia2/caisse-fastfood`.
- Sauvegardes (privé) : `omarboudia2/caisse-sauvegarde`.
- Les clés GitHub ne se mettent jamais dans le code. La caisse n'en a besoin que pour les sauvegardes en ligne (facultatif).
