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

## 5. Mises à jour à distance et sécurité (depuis la France)

- Ouvre `pc/Centre-mises-a-jour.html` dans Chrome ou Edge sur ton PC.
- Première fois : choisis un mot de passe (12 caractères minimum) et colle une clé GitHub **fine-grained** (dépôts caisse-fastfood et caisse-sauvegarde, droit Contents en lecture et écriture, date de fin 1 an). La page crée ta **clé de sécurité** et télécharge sa sauvegarde chiffrée (`cle-caisse-resto.json`) : garde-la sur une clé USB.
- La caisse retient ta clé à sa prochaine vérification. Ensuite **aucune version ne s'installe sans ta validation** : chaque fichier est vérifié (empreinte SHA-256) et la signature (ECDSA P-256) est contrôlée avant l'installation. Un fichier modifié ou une fausse signature = version refusée.
- Dans la page : « Valider » une version, voir l'état de chaque caisse (version, dernière connexion), « Installer… » une version précise ou passer en mode automatique/manuel. Ces commandes sont signées elles aussi.
- La caisse vérifie toutes les 10 minutes et envoie son état dans le dépôt des sauvegardes.

**Pour un maximum de sécurité :**
1. Active la **double authentification** sur ton compte GitHub.
2. Clés GitHub : une par usage, limitée aux bons dépôts, avec une date de fin. Sur la caisse : clé des mises à jour en **lecture seule** (caisse-fastfood) et clé des sauvegardes (caisse-sauvegarde).
3. Ne donne jamais ton mot de passe ni ta sauvegarde de clé. Ils ne servent qu'à toi.
4. Sur le PC de caisse : session Windows sans droits administrateur pour les caissiers, Windows à jour.

## Ce que fait la caisse (résumé)
- **Vente** : sur place, à emporter, à récupérer, livraison, Yassir ; suppléments, notes cuisine, ticket cuisine, séparation de l'addition, remises, promos et happy hours, client fidèle, liste noire.
- **Caisse** : fond de caisse, dépenses, relève entre caissiers, point en cours, clôture avec comptage des billets, écart expliqué, PDF de clôture.
- **Équipe** : pointage par code, planning, salaires par shift, acomptes, retards, primes, canettes du personnel, remarques.
- **Contrôle** : historique de tout (qui, quoi, quand), consultation à distance pour le patron, notifications des problèmes importants, bouton « Signaler ».
- **Sécurité** : verrouillage automatique, compte « Dépannage » (vente seulement), archives automatiques, retour à la version d'avant si une mise à jour casse.
