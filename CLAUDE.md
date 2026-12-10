# Caisse Resto : consignes pour les mises à jour

Logiciel de caisse tactile (Electron, Windows) pour un restaurant en Algérie. Prix en dinars algériens (DA). Interface en français simple : les caissiers ne sont pas informaticiens.

## Dossiers
- `caisse/` : la caisse (une seule page `index.html` + images `img/`). C'est presque toujours ici qu'on modifie. Le menu est dans `index.html` (`P(id, catégorie, NOM, prix, cuisine)` et les familles `FAM`).
- `web/` : la version publiée de la caisse, **générée** à partir de `caisse/`. Les caisses installées se mettent à jour depuis ce dossier, sans clé (dépôt public), et seulement si la version est signée.
- `logiciel/` : le programme Windows (fenêtre, impression ESC/POS, tiroir, sauvegardes, WhatsApp, vérification des signatures). S'il change, il faut réinstaller le logiciel sur les caisses.
- `.github/workflows/valider.yml` + `.github/signer.js` : le bouton « Valider une version » (GitHub › Actions). Il signe la version avec le secret `SIGNING_KEY` et écrit `signatures/<N>.json`.
- `securite/cle.json` (clé publique) et `signatures/` : ne jamais les créer ni les modifier à la main. **Ne jamais lancer « Valider une version » soi-même** : c'est le partenaire qui valide.
- Le dépôt est **public** (les caisses se mettent à jour sans clé) : ne jamais y mettre de clé, de mot de passe, de numéro de téléphone ni de données de vente.

## Publier une mise à jour
1. Modifier `caisse/` et tester en ouvrant `caisse/index.html` dans Chrome.
2. Générer la version : lire le numéro actuel dans `web/version.json`, puis
   `python3 -I logiciel/build-src.py <numéro+1>` et remplacer `web/` par le contenu de `logiciel/src/`.
3. `git pull --rebase` (la validation ajoute des commits de signature), commit avec une phrase en français, puis envoyer sur `main`. GitHub fabrique l'installateur Windows dans « Releases ».
4. **Sécurité** : une version n'arrive sur les caisses qu'après « Valider une version » (GitHub › Actions), lancé par le partenaire. Lui dire à chaque publication : « valide la version N » avec le lien https://github.com/omarboudia2/caisse-fastfood/actions/workflows/valider.yml

## Dépôts
- Ce dépôt (public) : `omarboudia2/caisse-fastfood`.
- Sauvegardes (privé) : `omarboudia2/caisse-sauvegarde`.
- Les clés GitHub ne se mettent jamais dans le code. La caisse n'en a besoin que pour les sauvegardes en ligne (facultatif).
