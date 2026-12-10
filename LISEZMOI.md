# Caisse Fast-Food

Logiciel de caisse pour fast-food, à installer sur Windows et Mac. Les prix sont en dinars algériens (DA).

## Comment ça marche

- **Une caisse principale** : un seul ordinateur du restaurant. Il garde toutes les ventes et les partage avec les autres caisses par le réseau du restaurant (Wi-Fi ou câble). Internet n'est pas nécessaire pour ça.
- **Caisses reliées** : les autres ordinateurs se relient à la caisse principale. Si elle est éteinte, ils continuent d'encaisser et envoient leurs ventes dès qu'elle revient.
- Les données sont dans le dossier de l'application, sous `donnees/`. Une copie est faite chaque jour et les 60 derniers jours sont gardés.
- La sauvegarde vers GitHub, l'imprimante de tickets et la largeur du papier se règlent dans **⚙ Paramètres → Ordinateur de caisse** (code Partenaire).

## Fabriquer les fichiers d'installation

À chaque envoi sur la branche `main`, GitHub fabrique automatiquement :
- `Caisse-Fast-Food-…-win-x64.exe` pour Windows ;
- `Caisse-Fast-Food-…-mac-arm64.dmg` pour Mac M1, M2, M3 et suivants ;
- `Caisse-Fast-Food-…-mac-x64.dmg` pour les anciens Mac Intel.

Ils apparaissent dans **Releases**, à droite de la page du dépôt. La fabrication prend environ 10 minutes. On peut la suivre dans l'onglet **Actions**.

## Installer

**Windows**
1. Lancez le fichier `.exe`.
2. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires** puis **Exécuter quand même**.
3. Au premier démarrage, si Windows demande d'autoriser l'accès au réseau, cochez **Réseaux privés** puis **Autoriser**.

**Mac**
1. Ouvrez le fichier `.dmg` et glissez « Caisse Fast-Food » dans **Applications**.
2. Pour la première ouverture, faites un clic droit sur l'application puis **Ouvrir**.
3. Si le Mac dit que l'application est endommagée, ouvrez le **Terminal**, tapez la commande suivante puis Entrée :

   ```
   xattr -cr "/Applications/Caisse Fast-Food.app"
   ```

## Codes de départ

| Poste | Code |
|---|---|
| Caisse 1 | 1111 |
| Caisse 2 | 2222 |
| Caisse 3 | 3333 |
| Partenaire | 0000 |

Changez-les dans **⚙ Paramètres → Caisses et codes**.
