# Tour 2 — QA — cadrage `autre`

## RÉPONSE AUX OBJECTIONS

1. **KR-074 (Tech Lead)** — j'accepte la fermeture : C1 rend le jour **non éditable**, adressé par la ligne ; le `[remove, set]` de KR-049 ne se déclenche jamais. **Numéro libéré, réaffecté** au risque C3 (point 4), pas inventé ailleurs.
2. **CA-AUT-3 (Tech Lead)** — sans objet tel qu'écrit : sous substitution, il n'y a rien à fusionner. Je le **réécris** sur ce que l'artisane **voit** pendant que la substitution masque le mesuré (libellé distinct, jamais un effacement muet).
3. **`tsc` comme instrument (Tech Lead)** — recevable pour un **site oublié** : deux sites de construction qui rougissent ensemble ferment un risque structurel réel, mieux qu'un préfixe à balayer. Mais `tsc` ne prouve **ni** l'arithmétique de `?? Σ` (→ mutation, `temps.ts` déjà muté) **ni** le comportement du `null` de retrait à l'exécution (→ jest). Ces deux-là restent des tests.
4. **Conséquence C3** — critère **requis**, sinon régression silencieuse contre CA-CHR-1. Voir CA-AUT-4.
5. **Découpage** — je rejoins le Tech Lead (**2**) contre le PM (4) : une définition de fini se vérifie par lot **contrat vs feature**, pas par geste utilisateur. Mais **j'exige que C6 (retrait `null`) soit testé unitairement dès it1**, même sans UI : c'est un chemin du contrat livré, et non testé ce serait un trou de porte de commit.

## MES OBJECTIONS

- **KR-074 initial** : **RETIRÉE** — C1 ferme le risque.
- **CA-AUT-3 initial** : **RETIRÉE**, remplacée par sa version révisée ci-dessous.

## CRITÈRES ET KR SIGNÉS

- **CA-AUT-1**, **CA-AUT-2** — inchangés (tour 1).
- **CA-AUT-3 (révisé)** — « Quand un ajustement remplace le cumul mesuré d'un "Autre" du jour, l'écran **nomme l'état** (mention distincte, ex. "ajusté") plutôt que d'effacer silencieusement le temps mesuré. » **QA** : poser un ajustement sur un jour portant un « Autre » chronométré clos → l'écran affiche le libellé d'état, jamais une valeur nue indiscernable d'une saisie manuelle normale.
- **CA-AUT-4 (neuf)** — « Un ajustement posé sur le **jour en cours** fige le cumul affiché : il cesse de se réactualiser (**dérogation nommée à CA-CHR-1**) tant que l'ajustement tient ; il reprend au retrait (`null`). » **QA** : horloge injectée +5 min → cumul inchangé sous ajustement ; retrait → cumul recalculé sur le mesuré.
- **KR-074 (réaffecté)** — `autreImposeMs !== null` ignore l'intervalle « Autre » en cours (C3) : test nommé sur `totaliserJourMs` couvrant **les deux branches**, + mutation au même commit (KR-043/064).
- **KR-075** — inchangé (tour 1) : borne `23:59` / `estDureeRepresentableEnHHMM` avant rendu.
- **Non-régression neuve** — test unitaire de `SeanceService.ajusterAutreDuJour(jour, null)` **dès it1**, même sans UI.

## VERDICT

**Recevable sous réserve** : CA-AUT-3 révisé et CA-AUT-4 entrent au doc de critères **avant** le `/raffiner` d'it1, et le test du `null` d'it1 est écrit **dans le lot `contrat`**.
