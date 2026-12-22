# Tour 1 — `pm-produit` · `autre` it2

**RISQUE** — Que « CA-FRM-1 complet sur la saisie » se traduise par l'invention d'un bouton de soumission sur un écran qui n'en a jamais eu (le champ h:mm écrit au `onChange`, patron validé par l'artisane le 2026-09-02). Réutiliser tel quel le motif CA-FRM-1 (bouton atténué + libellé de manque) romprait une interaction déjà livrée et ferait déborder une itération de retrait en refonte d'interaction — hors du `goal`.

**OBJECTION** — Le `goal` cite CA-FRM-1 sans dire ce qu'il exige *sur cet écran précis*. Le vrai trou du § 6 est une **garde silencieuse** (« un champ vidé ne remonte rien ») — pas l'absence du motif bouton/navigation, qui ne s'applique pas à une surface sans soumission. Tel qu'écrit, le `goal` laisse un ouvrier appliquer le motif à la lettre plutôt que son intention (aucune écriture invisible).

**PROPOSITION** — Une seule itération (`n = 2`, pas de dérogation à ouvrir), mais son `goal` se réécrit en **deux lots explicites dans le même PATCH** :

- **lot `contrat`** — découpe `SeanceService.ts` (zéro valeur l'artisane, engagement d'it1, avant tout changement de comportement) ;
- **lot `produit`** — retrait + dialogue de confirmation + **signal explicite sur champ vidé** (pas de bouton) + les deux tests manquants sur du code déjà livré (plancher CA-LST-7, repli KR-069).

Trancher aussi : **CA-LST-3/4 ne s'appliquent pas ici** — `LigneJourAutre` n'est pas un `<button>`, elle porte un `<input>` — donc **pas de balayage à coder**.

**HORS PÉRIMÈTRE à écrire noir sur blanc** : gabarit `ChampDureeHHMM` (§ 4.5, arbitrage utilisatrice en attente) · tout token neuf · tout évènement neuf · `sauvegarde` (§ 8).

**VERDICT** — **recevable sous réserve** : reformuler le point CA-FRM-1 avant essaim.
