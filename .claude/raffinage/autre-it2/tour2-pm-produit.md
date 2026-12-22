# Tour 2 — `pm-produit` · `autre` it2

**RISQUE** — Les lots 1 (`contrat`) et 2 (`produit`) partagent le PATCH mais doivent rester **strictement séquentiels** : si la découpe de `SeanceService.ts` touche un seul appelant, le lot produit hérite d'une base non prouvée sans que la revue le distingue. **Pas de veto** — la preuve du Tech Lead (« aucun importateur modifié », `tsc`/`jest` verts avant d'ouvrir le lot 2) suffit ; discipline d'exécution, pas problème de périmètre.

**RÉPONSE NOMMÉE — Tech Lead, objection 1** (garde `autreTourneCeJour` commune à la pose et au retrait). **Elle entre dans cette itération, et je ne retire rien en échange** : ce n'est pas un ajout de surface, c'est une **correction du `goal`** sur un critère déjà cité au § 2 — CA-AUT-6 ne disait pas « à la pose seulement », c'est le dossier qui l'avait mal borné. Le libellé est déjà domicilié dans `LigneJourAutre.tsx`, réutilisé : zéro texte neuf, zéro fichier neuf. Un bouton « Retirer » plein qui ne fait rien serait pire pour l'artisane qu'un bouton correctement atténué.

**Dette § 4.5 (`ChampDureeHHMM`)** — je **maintiens** le hors-périmètre, désormais partagé par les trois rôles. Remontée à l'utilisatrice séparément, **hors PATCH**.

**Balayage contre bouton en ligne — je RÉVISE ma position de tour 1**, sur motif **produit**, pas technique : les quatre autres listes apprennent à l'artisane **un seul geste de suppression**, à une main, entre deux gestes d'atelier — une cinquième liste qui répond autrement casse cette cohérence pour elle. Le blocage initial du Tech Lead reposait sur un fait faux ; son argument restant (KR-039) est résolu par le contrat **conditionnel** de l'UX : balayage **seulement si** `autreImposeMs !== null`, donc jamais de double contrôle sur une ligne dont l'input reste actif. J'adopte ce contrat.

> **NOTE DE L'ORCHESTRATEUR — les deux rôles se sont croisés.** Au tour 2, l'**UX a retiré** `LigneBalayable` (collision d'interaction avec la roue native du `<input type="time">`, KR-039 non réfuté) au moment même où le **PM l'adoptait**. Le désaccord reste donc ouvert, mais il a changé de porteurs. Arbitré au § 8 du plan, et **remonté à l'utilisatrice** dans la fiche de validation.

**PROPOSITION — reformulation du `goal`, lot produit** : « retrait explicite (geste + confirmation) d'un ajustement, refusé au même motif que la pose si « Autre » tourne ce jour-là ; **aucune écriture par simple vidage du champ** ». Je **retire** ma formulation de tour 1 (« signal explicite sur champ vidé ») — elle ne me satisfait plus : le veto du Tech Lead sur le vidage repose sur un invariant que je porte aussi (`CLAUDE.md` § *Dangerous Actions* : toute suppression passe par une confirmation, jamais par un `onChange` silencieux). **Le retrait est une action dangereuse au sens produit ; CA-FRM-1 reste le garde-fou de la POSE, pas du retrait.**

**VERDICT** — **recevable**. Statut de mes points de tour 1 : risque « bouton de soumission mal appliqué » → **retiré** ; objection « `goal` vague sur CA-FRM-1 » → **maintenue, reformulée** ; « CA-LST-3/4 hors périmètre » → **retirée** ; hors-périmètre → **maintenu**.

## Hors périmètre définitif (§ 2 du plan)

- Gabarit `ChampDureeHHMM` (`--size-input`/`--radius-field` contre l'actuel) — arbitrage utilisatrice séparé, **hors PATCH**.
- Tout token neuf (`--size-swipe-action` existe déjà : à nommer, pas à créer).
- Tout évènement `AppEvents` neuf.
- Feature `sauvegarde` (§ 8, cadrage non validé, non suivi par git).
- **Le vidage de champ comme déclencheur de retrait** — rejeté : action dangereuse sans confirmation.
- Deux chronomètres « Autre » démarrés simultanément.
