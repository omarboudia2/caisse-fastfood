# Tests « rush »

Simulent un service chargé : 3 caisses et le Partenaire en même temps, avec commandes, modes, équipiers, acomptes de clôture, commandes en attente, ruptures, changements de prix et coupures réseau. Ils vérifient ensuite qu'aucune vente n'est perdue ou doublée, que les numéros sont uniques, et que les totaux et les ruptures sont justes.

Il faut Python 3 avec Playwright (`pip install playwright` puis `playwright install chromium`) et Node.js.

```
python3 tests/rush.py 7 60          # base partagée simulée, 60 commandes (graine 7)
python3 tests/rush.py 7 60 tab      # même chose en format tablette
python3 tests/rushsrv.py 5 60       # avec le vrai serveur de la caisse principale (server.js + shim.js)
```

Le résultat se termine par `--- BUGS: N`. Une « rupture pas synchronisée » isolée pendant une coupure réseau simulée est attendue : elle se corrige au retour du réseau.
