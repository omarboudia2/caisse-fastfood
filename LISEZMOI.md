# Caisse de restaurant : mode d'emploi

Ce dossier contient un logiciel de caisse tactile complet. Il est livré **vide** : pas de vraie équipe, pas de ventes, pas de clés.

## 1. Essayer tout de suite (5 minutes)
1. Ouvre `caisse/index.html` dans Google Chrome.
2. Touche **PARTENAIRE**, puis tape le code **1234**.
3. Choisis « Vendre », tape un fond de caisse, puis encaisse une commande.

Pour s'entraîner sans rien compter, utilise **Mode test** (en bas de l'écran de connexion).

Codes de départ, **à changer tout de suite** dans Réglages › Caisses et codes :
- PARTENAIRE : 1234
- CAISSIER : 0000
- DÉPANNAGE : 9999

## 2. L'adapter à ton restaurant (avec Claude)
Ouvre un projet sur claude.ai, envoie-lui ce dossier en .zip, puis demande-lui par exemple :
- « Remplace le menu par le mien » (envoie ton menu en photo ou en PDF, avec les prix).
- « Mets mon logo » : remplace les fichiers du dossier `caisse/img/` (logo.png, logo-ticket.png…).
- « Mets le nom, l'adresse et le téléphone de mon restaurant sur le ticket ». Tu peux aussi le faire toi-même dans Réglages › Ticket.
- « Ajoute mon équipe et mes livreurs ». Tu peux aussi le faire toi-même dans Réglages › Personnel.
- « Mets mes zones de livraison ». Les zones actuelles sont celles des 57 communes d'Alger.

Les groupes sont : Sandwichs, Burgers, Pizzas, Frites, Boissons. Les produits fournis ne sont qu'un **exemple** : remplace-les dans Réglages › Produits et prix.

## 3. En faire un vrai logiciel installé sur le PC de caisse
Le dossier `logiciel/` contient le programme Windows (Electron) : plein écran, impression directe sur les imprimantes thermiques « TICKET » et « CUISINE », tiroir-caisse, sauvegardes, WhatsApp intégré.

Demande à Claude : « Fabrique l'installateur Windows avec le dossier logiciel ». Voici ce que Claude doit faire :
- `python3 logiciel/build-src.py 1`, qui crée `logiciel/src` à partir de `caisse/` ;
- `npm install` dans `logiciel/` (electron + electron-builder) ;
- `npx electron-builder --win dir`, puis `makensis installer.nsi` (ou electron-builder en nsis).

## 4. Mises à jour, sauvegardes, notifications (déjà branchées)
- **Installateur** : à chaque changement envoyé sur ce dépôt, GitHub fabrique `Installer-Caisse-Resto.exe` dans **Releases**.
- **Mises à jour automatiques** : le logiciel lit le dossier `web/` de ce dépôt (`omarboudia2/caisse-fastfood`). Dans Réglages › Mises à jour, colle une clé GitHub (fine-grained, **Contents : lecture** sur ce dépôt).
- **Sauvegardes en ligne** : dépôt privé `omarboudia2/caisse-sauvegarde`. Dans Réglages › Sauvegardes, colle une clé (**Contents : lecture et écriture** sur ce dépôt).
- Une seule clé peut servir aux deux : Contents en lecture et écriture sur les deux dépôts.
- **Notifications téléphone** : installe l'appli ntfy et choisis un nom de canal long et secret. Mets-le dans Réglages › Notifications téléphone, puis active-les.

Les clés ne se mettent **jamais** dans le code ni dans un message : seulement dans les Réglages du logiciel installé.

## 5. Mises à jour à distance et sécurité (sans clé)

- Les caisses se mettent à jour **sans clé GitHub** : elles lisent ce dépôt (public) toutes les 10 minutes.
- Une version ne s'installe **que si elle est validée** : sur GitHub (site ou téléphone), onglet **Actions › Valider une version › Run workflow**, tape le numéro, puis **Run workflow**. Lien direct : https://github.com/omarboudia2/caisse-fastfood/actions/workflows/valider.yml
- La validation enregistre le commit exact et l'empreinte SHA-256 de chaque fichier ; la caisse vérifie chaque fichier : un fichier modifié ou une version non validée est refusé. (Signature cryptographique en plus si le secret SIGNING_KEY contient une clé valide.)
- Seul ton compte GitHub peut valider : active la **double authentification** (Settings › Password and authentication).
- Les ventes, les codes et les sauvegardes ne sont **jamais** dans ce dépôt public : ils restent sur la caisse (et dans le dépôt privé des sauvegardes si tu le branches).

## Ce que fait la caisse (résumé)
- **Vente** : sur place, à emporter, à récupérer, livraison, Yassir ; suppléments, notes cuisine, ticket cuisine, séparation de l'addition, remises, promos et happy hours, client fidèle, liste noire.
- **Caisse** : fond de caisse, dépenses, relève entre caissiers, point en cours, clôture avec comptage des billets, écart expliqué, PDF de clôture.
- **Équipe** : pointage par code, planning, salaires par shift, acomptes, retards, primes, canettes du personnel, remarques.
- **Contrôle** : historique de tout (qui, quoi, quand), consultation à distance pour le patron, notifications des problèmes importants, bouton « Signaler ».
- **Sécurité** : verrouillage automatique, compte « Dépannage » (vente seulement), archives automatiques, retour à la version d'avant si une mise à jour casse.
