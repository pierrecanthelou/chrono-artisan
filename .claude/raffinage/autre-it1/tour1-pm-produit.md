# Tour 1 — `pm-produit` — `autre` it1

**RISQUE** — Le point de fragilité pour l'artisane n'est pas l'UI mais **CA-AUT-4 + KR-076 combinés** : si l'en-cours « Autre » (`{ debut }` sans catégorie) est mal ignoré au calcul, un jour ajusté affiche un total faux et **plausible** (KR-070) — exactement le nombre sur lequel elle juge sa rentabilité. Risque secondaire : la surface touchée hors `autre/` (chronometre + cloture) dilue la revue.

**OBJECTION** — La phrase de démo porte un « et » (« …et le cumul du jour de l'Accueil le porte »). Maintenue comme objection **de forme, sans veto** : ce ne sont pas deux comportements empilés, c'est la preuve que l'écriture traverse `brain/` jusqu'à la source unique de vérité (l'Accueil) — sans ce second verbe la démo ne prouverait qu'un formulaire local, pas un squelette vertical.

**Sur les deux tensions du § 8 :**

- **Trois features hors lot contrat** — le découpage **tient**. `chronometre` est le point d'entrée obligé (décision #4 actée, pas de 7ᵉ entrée de menu) ; `cloture` **retire** une capacité (le double moyen d'écrire la même valeur) plutôt que d'en ajouter une. Confirmé **à condition** que le tableau du tech-lead verrouille ces fichiers en liste **fermée et disjointe**.
- **KR-076** (`intervalleEnCours` sans catégorie) — architecture, **hors mon domaine de veto** ; je demande qu'elle soit tranchée par le tech-lead **avant** le code, pas découverte en cours de lot, vu son impact sur un nombre que l'artisane lit.

**§ 5 — profondeur de la liste** — Je **confirme** « sans borne, défilante ». « 30 derniers jours » n'est sourcé nulle part : l'introduire serait une valeur métier inventée contre la règle « la spec fait foi », et ajouterait une pagination à construire en it1 sans besoin (CA-LST-1/8 suffisent).

**PROPOSITION** — Verrouiller la liste de fichiers hors `autre/` : **2 dans `chronometre`, 1 retrait dans `cloture`**. Tout fichier supplémentaire renvoie en tour 2 — pas d'extension en cours de lot. Rien à ajouter aux six `CA-AUT-n` ni au `n = 2` déjà posé.

**VERDICT** — **recevable sous réserve** (liste de fichiers verrouillée + KR-076 tranché avant code).
