# Tour 1 — UX — cadrage `autre`

**RISQUE** — Le dossier laisse ouvert *où* vit la saisie, mais visuellement les deux candidats sérieux imposent des formes différentes : « Marchés / Boutiques » (l.409-431) rend des **intervalles** début/fin type créneau, alors que l'intention demande une **durée absolue unique en h:mm**, exactement la forme de `BlocJournees` (CA-FIN-7). Réutiliser le gabarit « Nouveau créneau » (l.432-459, deux `<input type="time">` début/fin) pour « Autre » produirait un écran qui *a l'air* d'un créneau alors que la donnée cible (`EntreeAutre`) est un intervalle sans lieu ni type de vente — un mimétisme visuel trompeur, pas une fidélité.

**OBJECTION** — L'intention dit « modifier … en h:mm » sans dire si la saisie a posteriori crée une **vraie durée totale** (comme CA-FIN-7, un seul champ) ou un **intervalle horodaté** (comme un créneau, deux champs). `BlocJournees` est déjà écrit pour le premier cas ; le dossier cite les deux précédents sans trancher lequel guide le rendu. Un cadrage qui ouvre cette ambiguïté au visuel sans la refermer expose l'essaim à recopier le mauvais gabarit.

**PROPOSITION** — Trancher pour le gabarit `BlocJournees` (durée absolue unique, `step=60`, max `23:59`, repli hors barème en texte) plutôt que le gabarit créneau à deux champs : c'est la forme que l'intention nomme mot pour mot, et le composant existe déjà. Le remonter en `brain/components/` (ex. `ChampDureeJournee`) dès qu'un second écran le consomme — coût pour `cloture` : extraire, retirer le style local, réimporter par le nom partagé, **zéro changement de comportement**. Tokens : `--color-data-autre` (#33202a) pour la pastille/libellé de catégorie, **jamais** `--color-secondary` (#EC9F05, réservé à l'état « en cours », CA-CHR-7) — les confondre serait une faute de sens de couleur (§ 10). État vide : une journée sans « Autre » affiche `0 min` éditable directement (précédent déjà posé par `BlocJournees`), jamais un blanc.

**VERDICT** — **recevable sous réserve** : le dossier doit acter que le gabarit visuel est celui de `BlocJournees` (durée absolue), pas celui du créneau (intervalle), avant que l'essaim ne code.

---

## Annexe — contrat de design (partiel, ce qui est cadrable aujourd'hui)

- **Composant** : réutiliser `BlocJournees` (ou son successeur `brain/components/`) tel quel — `<input type="time">` par jour, `step={60}`, `max="23:59"`, repli texte + mention `non ajustable` si `!estDureeRepresentableEnHHMM`.
- **Tokens** : `--color-data-autre` #33202a (teinte de **catégorie**, jamais d'état) ; `--color-secondary` #EC9F05 réservé à « Autre en cours » ailleurs (Accueil) — ne pas le reprendre ici. `--size-row-min` 56 px, `--size-input` 52 px pour le champ h:mm, `--radius-field` pour ses coins.
- **Cible tactile** : le champ `time` hérite `--size-input` (52 px ≥ 44 px) ; toute poignée additionnelle (suppression de ligne) ≥ 44 px, cf. `--size-swipe-action` 104 px déjà posé pour les créneaux.
- **État vide** : jour sans « Autre » → champ à `00:00`, éditable, jamais absent de la liste.
- **Écart assumé** : aucun écran « Autre » au canonique — ce point reste `MANQUE` tant que le comité n'a pas choisi l'écran porteur ; la réserve porte sur la **forme du contrôle** (durée absolue, pas intervalle), pas sur le choix de l'écran, hors de son terrain.

*Fichiers consultés : le dossier, `project/Atelier Artisan.dc.html` (l.175-458), `src/features/cloture/components/BlocJournees.tsx`.*
