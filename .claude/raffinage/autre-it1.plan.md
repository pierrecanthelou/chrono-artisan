# Plan d'itération — `autre` · itération `1`

> Statut : **`validé`** le 2026-09-02 — D7 et les textes du § 3 validés par l'utilisatrice
> Produit par : pm-produit · tech-lead · ux-designer · qa — le `2026-09-02`
> Exécution : `essaim` (3 lots)
> Taille : voir § 11 — **plafond 25 kio**

*Écrit pour des agents qui ont déjà `CLAUDE.md`, `docs/WORKFLOW.md` et la skill en contexte : une règle écrite ailleurs ne se re-justifie pas ici.*

## Fiche de validation *(à lire en deux minutes)*

| | |
|---|---|
| **Démo** | « À la fin, l'artisane pose en h:mm le temps « Autre » d'une journée. » |
| **Tranche** | Bloc cumul de l'Accueil (actionnable) → écran-liste des journées → `ChampDureeHHMM` → `SeanceService.ajusterAutreDuJour` → `PersistenceService` → Dexie ; et redescente par `listerJourneesAutre` / `cumulDuJour`. Le rapport de statistiques suit **sans code neuf**, par `rapport.ts` et `periode.ts`. |
| **Lots** | 3 lots · dont `contrat` : **2** (L1, L2), exécutés en premier |
| **Hors périmètre** | § 2 — le retrait a son contrat mais **aucune interface** ; pas de dialogue de confirmation ; pas de balayage ; pas de sauvegarde en ligne |
| **Reporté** | § 8 — validation utilisatrice des textes (D9) ; mise à jour des comptes d'écrans de CA-NAV-4/5 **à la livraison** (D12) |

---

## 1 — But raffiné

À la fin de cette itération, **L'artisane pose en h:mm le temps « Autre » d'une journée** — sur un jour qui en portait déjà, comme sur un jour qui n'en portait aucun, c'est le même geste.

## 2 — Hors périmètre

- **Le retrait n'a aucune interface.** Son contrat est livré (`ajusterAutreDuJour(jour, null)`) et testé unitairement — un chemin livré non testé est un trou de porte de commit. L'action visible et son dialogue sont l'it2.
- **Aucun dialogue de confirmation** : poser un ajustement ne détruit aucun intervalle (CA-AUT-3).
- **Aucun balayage**, aucune action de ligne au survol. **Aucune sauvegarde en ligne**, aucune route worker.
- **Le garde-fou CA-FRM-1 complet sur la saisie et le plancher CA-LST-7 durci** sont l'it2. L'it1 porte l'état vide de la liste (§ 3) et le refus CA-AUT-6 : ce sont des critères, pas de la finition.
- **CA-NAV-4/5 et le § 11 (matrice)** comptent « 12 écrans » / « 11 secondaires ». Le 13ᵉ arrive : **mise à jour à la livraison**.

## 3 — Contrat de design

*(UX, tokens corrigés par l'orchestrateur — D8. Coder sans inventer un mot ni une valeur.)*

### Écran neuf « Temps « Autre » » — `EcranTempsAutre`

Motif de liste **emprunté à « Marché / Boutique »** (`.dc.html` l.409-431) ; aucun `data-screen-label` « Autre » au canonique — **écart assumé**, acté au cadrage.

| Élément | Valeur exacte |
|---|---|
| Titre d'en-tête | **`Temps « Autre »`** — `--font-heading`, `--weight-semibold` |
| Sortie | flèche de retour **unique** (CA-NAV-4), 44 × 44, `--color-ink` |
| Présentation | `push` — `routes.ts` : `'temps-autre': { titre: 'Temps « Autre »', presentation: 'push' }` |
| Ligne | libellé jour à gauche (`--color-ink`, ellipsis, **jamais** de retour à la ligne) · `ChampDureeHHMM` à droite |
| Hauteur de ligne | `--size-row-min` (56 px) **déclarée**, fond `--color-surface`, rayon `--radius-field` |
| Pastille d'état | `LIBELLE_ETAT_AJUSTE` (= `Ajusté`) · fond `--color-secondary` · texte `--color-text-on-secondary` · `border-radius: 999px` · **aucune animation** |
| État vide | une **ligne d'amorce non désactivée**, même hauteur qu'une vraie ligne : « **Pas encore de journée enregistrée — elle apparaît dès ta première séance.** », `--color-ink-muted` |
| Défilement | **seul le contenu défile** (CA-NAV-8) ; liste **sans borne** (D6) |

### Refus CA-AUT-6 (un « Autre » tourne sur ce jour)

Motif unique de garde-fou CA-FRM-1, **barème atténué** — jamais l'alerte :

- champ atténué : fond `--color-attenuated-surface`, texte `--color-text-attenuated` ;
- libellé qui nomme le manque : « **Arrête « Autre » avant d'ajuster ce jour.** » ;
- aucune écriture, aucune navigation.

### `ChampDureeHHMM` (primitive `brain/components/`)

`aria-label` = `` `Temps du ${label}` `` (repris **mot pour mot** de `BlocJournees`) · `--size-input` (52 px) · `--radius-field` (16 px) · fond `--color-surface` · `step=60` · `max="23:59"` · hors barème → durée en texte + mention « **non ajustable** » en `--color-ink-muted`.

### Bloc date + cumul de l'Accueil, rendu actionnable

`<button type="button">` remplaçant le `<div>`, **mêmes enfants, même padding — aucun ajout de chrome** : l'Accueil est à marge de hauteur **nulle** (741 px pour 741 disponibles). `min-height: 44px` (CA-A11Y-2) est déjà couvert par les deux lignes empilées. `aria-label` : `Temps « Autre » par jour`. État pressé : `outline` **interne** (`outline-offset: -2px`) pour ne pas grandir la boîte. Ouverture au **clic et au clavier** (CA-LST-2).

Pastille `Ajusté` à droite du total quand `cumulDuJour.autreImposeMs !== null` — elle **remplace** la pastille d'activité pulsée, **jamais les deux ensemble**.

**Aucun token neuf. Aucun hex littéral dans un `.ts`/`.tsx`** — `tokens.garde.test.ts` balaie.

## 4 — Contrats `brain/` touchés

| Contrat | Type | Sens | Signature figée |
|---|---|---|---|
| `PREFIXE_AJUSTEMENT_AUTRE` | registre | émet | `'ajustement-autre/'` — espace de clés **strictement distinct** de `autre/` |
| `cleAjustementAutre` | registre | émet | `(jour: JourISO) => string` — **deux** segments ; mêmes gardes que `cleAutre` (lève sur jour mal formé) |
| `SourcesJour` | type | émet | `+ readonly autreImposeMs: number \| null` (**requis**) ; `intervalleEnCours: { readonly debut: number; readonly categorie: CategorieTemps } \| null` |
| `SourcesJourVentilables` | type | émet | `Omit<SourcesJour, 'plages'> & { readonly plages: readonly PlageCategorisee[] }` — l'override d'`intervalleEnCours` **disparaît** |
| `SeanceService.ajusterAutreDuJour` | service | consomme | `(jour: JourISO, dureeMs: number \| null) => Promise<{ ok: true } \| { ok: false; motif: 'autre-en-cours' }>` — `null` = **retrait**. Via `enSerie`. Ne touche **jamais** `chrono/intervalle-actif` |
| `SeanceService.listerJourneesAutre` | service | consomme | `(maintenant: number) => Promise<readonly JourneeAutre[]>` — **antichronologique et sans borne, triée par le service** |
| `JourneeAutre` | type | émet | `{ readonly jour: JourISO; readonly mesureMs: number; readonly autreImposeMs: number \| null; readonly retenuMs: number; readonly autreEnCours: boolean }` — `retenuMs` **déjà résolu** : la feature ne calcule rien |
| `SeanceService.cumulDuJour` | service | consomme | rend **en plus** `{ autreImposeMs: number \| null; autreEnCours: boolean }` |
| `LIBELLE_ETAT_AJUSTE` | registre | émet | `'Ajusté'` dans `brain/regles.ts` — **un seul export**, deux surfaces. Jamais un texte recopié |
| `Router` | service | consomme | route `'temps-autre'`, `presentation: 'push'` |
| **Aucun évènement** | — | — | Décision de cadrage : un évènement à auditeur unique est une dette |

## 4 bis — Valeurs métier engagées

| Valeur | Section source | Critère | Épinglée où |
|---|---|---|---|
| `'Ajusté'` (libellé d'état) | doc de critères **§ 3 bis, CA-AUT-5** | CA-AUT-5 | **table dorée** `regles.golden.test.ts`, section source citée |
| Substitution **absolue**, jamais un delta | spec consolidée § 1.5 + doc § 3 bis | CA-AUT-1, KR-021 | `SeanceService.ajustement-autre.test.ts` |
| Ventilation d'enveloppe `max(union, fab + autre)` | doc **§ 14 point 14** | CA-AUT-2 | `rapport.test.ts` + score de mutation |
| Borne `23:59`, pas `60 s` | doc § 3 bis, CA-AUT-1 | CA-AUT-1, KR-069 | `ChampDureeHHMM.test.tsx` |

**Le sens d'écriture est spec → table dorée → code.** Aucune valeur ne se lit dans un `.dc.html` : ses données sont factices par conception (KR-013).

## 5 — Lots

> Deux lots ne nomment jamais le même fichier. **Ordonnancement : `L1 ∥ L2` → fusion → `L3`.**

### Lot 1 — `contrat-calcul` `contrat`

- **Ouvrier** : `dev-contrat` (effort élevé, en premier)
- **But** : la substitution s'écrit **dans le calcul**, jamais aux sites de construction — sinon deux rédactions, et KR-070 dit que l'écart ne se voit pas.
- **Fichiers** : `src/brain/persistenceKeys.ts` (R) · `src/brain/utils/temps.ts` (R) · `src/brain/utils/rapport.ts` (R) · `src/brain/seance/lectures.ts` (R) · `src/brain/seance/periode.ts` (R) · `src/brain/seance/contrats.ts` (R) · `src/brain/SeanceService.ts` (R) · `src/brain/regles.ts` (R) · `src/brain/regles.golden.test.ts` (R) · `src/brain/tests/temps.test.ts` (R) · `src/brain/tests/rapport.test.ts` (R) · `src/brain/tests/rapport.invariant-total.test.ts` (R) · `src/brain/tests/seaux.test.ts` (R) · `src/brain/tests/SeanceService.periode.test.ts` (R) · `src/brain/tests/SeanceService.ajustement-autre.test.ts` (N) · `src/features/statistiques/tests/PanneauGraphique.test.tsx` (R — **fixture seule**, `jourVide` l.27-29 et `JOUR_QUATRE_CATEGORIES` l.36-46, un champ par littéral ; **aucun fichier de production de `statistiques`**) · `stryker.config.json` (R)
- **Expose** : tout le § 4 sauf la route.
- **Points non négociables** :
  - `autreDuJourMs(sources, instant)` est le **site unique** de KR-076, appelé par `totaliserJourMs` **et** la ventilation. `autreImposeMs !== null` ⇒ l'en-cours « Autre » du jour est **ignoré** ; l'en-cours de **fabrication** continue de compter (CA-AUT-4, deuxième cas de QA).
  - `sourcesPeriodeImpl` gagne une **4ᵉ énumération** `keys(PREFIXE_AJUSTEMENT_AUTRE)` qui **crée le jour absent** (KR-074, CA-AUT-2 second cas). `chrono/intervalle-actif` reste lu **en dernier** (KR-003).
  - Le refus CA-AUT-6 est **exposé en donnée**, jamais une levée : `src/` n'a aucun `ErrorBoundary` (BUG-100).
  - `rapport.ts` entre à `mutate` **au même commit** que son changement de signature (KR-043/064).
- **Critères couverts** : 1, 2, 3, 4, 6

### Lot 2 — `champ-duree` `contrat`

- **Ouvrier** : `dev-lot` (parallèle à L1 — aucun fichier ni signature commune ; L2 n'importe de `temps.ts` que `formaterDureeHeuresMinutes` et `estDureeRepresentableEnHHMM`, que L1 ne touche pas)
- **But** : extraire le champ h:mm de `BlocJournees` vers `brain/components/`, **à rendu inchangé**.
- **Fichiers** : `src/brain/components/ChampDureeHHMM.tsx` (N) · `src/brain/components/ChampDureeHHMM.module.css` (N) · `src/brain/components/index.ts` (R) · `src/brain/tests/ChampDureeHHMM.test.tsx` (N) · `src/features/cloture/components/BlocJournees.tsx` (R) · `src/features/cloture/components/BlocJournees.module.css` (R) · `src/features/cloture/tests/BlocJournees.test.tsx` (R)
- **Expose** : `type ProprietesChampDureeHHMM = { readonly valeurMs: number; readonly label: string; readonly desactive?: boolean; readonly messageEmpechement?: string | null; readonly onValider: (dureeMs: number) => void }`
- **Points non négociables** : `estDureeRepresentableEnHHMM` interrogée **avant** rendu ; **jamais** `Math.min` (KR-069) ; garde silencieuse du champ vidé conservée ; `BlocJournees` garde `LIBELLE_SECTION` et `formaterLabelJour` — **seul le champ monte** ; comportement et tests existants de `cloture` **inchangés**.
- **Critères couverts** : 1 (moitié contrôle)

### Lot 3 — `ecran-temps-autre`

- **Ouvrier** : `dev-lot` — **ne démarre qu'après fusion de L1 et L2**
- **But** : l'écran atteignable, et le signal au cumul.
- **Fichiers** : `src/features/autre/index.ts` (N) · `src/features/autre/components/EcranTempsAutre.tsx` (N) + `.module.css` (N) · `src/features/autre/components/LigneJourAutre.tsx` (N) + `.module.css` (N) · `src/features/autre/hooks/useJourneesAutre.ts` (N) · `src/features/autre/tests/EcranTempsAutre.test.tsx` (N) · `src/features/autre/tests/useJourneesAutre.test.ts` (N) · `src/features/chronometre/components/BlocCumulJour.tsx` (R) + `.module.css` (R) · `src/features/chronometre/components/EcranAccueil.tsx` (R) · `src/features/chronometre/tests/BlocCumulJour.test.tsx` (R) · `src/features/chronometre/tests/EcranAccueil.test.tsx` (R) · `src/routes.ts` (R) · `src/CompositionEcrans.tsx` (R) · `src/tests/App.test.tsx` (R)
- **Consomme** : `listerJourneesAutre`, `ajusterAutreDuJour`, `cumulDuJour`, `ChampDureeHHMM`, `LIBELLE_ETAT_AJUSTE`.
- **Points non négociables** : **aucune clé lue ou écrite en direct**, aucun tri, aucun cumul recalculé — la feature rend `retenuMs` tel quel. **Aucun import `chronometre` ↔ `autre`** : les deux vivent dans ce lot, jamais dans deux. Le libellé d'état vient de `brain/regles.ts`, **jamais recopié** (§ Encapsulation).
- **Critères couverts** : 1, 5, 6

## 6 — Critères d'acceptation

*(Les six `CA-AUT-n` existent au doc de critères, § 3 bis, écrit le 2026-09-02 — ils sont **cités**, pas réécrits.)*

1. **Étant donné** un jour dont l'« Autre » mesuré vaut 20 min, **quand** L'artisane y pose `02:35`, **alors** le jour vaut 2 h 35 — jamais 2 h 55 ; et le même geste sur un jour sans aucun « Autre » l'y met aussi à 2 h 35 — **CA-AUT-1** — *contrat + composant* — *lots 1, 2, 3*
2. **Étant donné** une journée de boutique 9 h–19 h, **quand** un ajustement « Autre » de 3 h y tient, **alors** le total du jour reste 10 h, et le rapport porte 3 h « Autre » et 7 h « Boutique » ; **et** un jour ne portant que l'ajustement figure quand même dans la période agrégée — **CA-AUT-2** (second cas de QA ajouté le 2026-09-02) — *unitaire + contrat* — *lot 1*
3. **Étant donné** un jour ajusté, **quand** l'ajustement est retiré (`null`), **alors** le total redevient le mesuré à la minute et `autre/<jour>/*` est inchangé clé pour clé — **CA-AUT-3** — *contrat* — *lot 1*
4. **Étant donné** un jour courant ajusté, **quand** l'horloge injectée avance de 5 min **sans chronomètre de séance**, **alors** le cumul est inchangé ; **et quand** une séance de fabrication tourne, **alors** la part fabrication continue d'avancer, seule la part « Autre » reste gelée — **CA-AUT-4** — *unitaire* — *lot 1*
5. **Étant donné** un jour portant un « Autre » chronométré clos puis ajusté, **quand** l'écran et l'Accueil le rendent, **alors** le libellé `Ajusté` est présent — jamais une valeur nue indiscernable d'une mesure — **CA-AUT-5** — *composant* — *lot 3*
6. **Étant donné** un « Autre » qui tourne sur un jour, **quand** L'artisane tente d'ajuster ce jour, **alors** c'est refusé, le libellé nomme le manque, et **aucune écriture n'a lieu** — **CA-AUT-6**, motif CA-FRM-1 — *contrat + composant* — *lots 1, 3*

**Non régressés, vérifiés par les suites existantes** : CA-CHR-1, CA-CHR-6, CA-LST-1/2/6/7, CA-NAV-2/4/5/8, CA-TEC-4, CA-A11Y-2.

## 7 — Tests nommés

*(Liste rendue par la QA au tour 2, recopiée mot pour mot — condition de la levée de sa réserve.)*

| Test | Assertion | Niveau | KR / CA | Lot |
|---|---|---|---|---|
| `SeanceService.ajustement-autre.test.ts` › `definirAjustementAutre` › `pose 02:35 sur un jour mesure a 20min et remplace par 2h35, jamais 2h55` + `pose 02:35 sur un jour sans autre` | substitution absolue | contrat | CA-AUT-1 | L1 |
| `ChampDureeHHMM.test.tsx` › `step=60, max 23:59` | bornes du contrôle | composant | CA-AUT-1 | L2 |
| `rapport.test.ts` › `ventilerJourMs` › `boutique 9h-19h avec ajustement 3h : total jour 10h, 3h autre, 7h boutique` | ventilation d'enveloppe | unitaire + mutation | CA-AUT-2 · KR-070 | L1 |
| `SeanceService.periode.test.ts` › `sourcesPeriodeImpl` › `un jour uniquement ajuste apparait dans la periode via keys(PREFIXE_AJUSTEMENT_AUTRE)` | le jour nu n'est pas perdu | contrat | CA-AUT-2 (2ᵉ cas) · **KR-074** | L1 |
| `SeanceService.ajustement-autre.test.ts` › `pose puis retrait` › `restitue le total mesure a la minute, autre/<jour>/* inchange cle pour cle` | le retrait `null`, **livré sans interface** | contrat | CA-AUT-3 | L1 |
| `temps.test.ts` › `cumulDuJour sous ajustement` › `sans seance en cours, +5min horloge ne change pas le cumul` + `avec seance en cours, +5min horloge fait avancer la part fabrication` | la dérogation à CA-CHR-1 est **bornée** à « Autre » | unitaire + mutation | CA-AUT-4 | L1 |
| `LigneJourAutre.test.tsx` › `affiche le libelle Ajuste sur un jour ajuste, jamais une valeur nue` | l'état est nommé | composant | CA-AUT-5 | L3 |
| `BlocCumulJour.test.tsx` › `affiche la pastille Ajuste quand autreImposeMs n est pas null` | signal au cumul | composant | CA-AUT-5 | L3 |
| `SeanceService.ajustement-autre.test.ts` › `refuse et n'ecrit rien quand Autre est en cours sur ce jour (motif autre-en-cours)` | retour `{ ok: false, motif }` **et** `expect(persistance.set).not.toHaveBeenCalled()` | contrat | CA-AUT-6 | L1 |
| `EcranTempsAutre.test.tsx` › `affiche le libelle de refus nommant le manque, aucune navigation` | volet visible de CA-FRM-1 | composant | CA-AUT-6 | L3 |
| `SeanceService.ajustement-autre.test.ts` › `n'ecrit jamais chrono/intervalle-actif` | exclusivité structurelle | contrat | **KR-001** | L1 |
| `SeanceService.ajustement-autre.test.ts` › `serialise les ecritures concurrentes via enSerie` | atomicité | contrat | **KR-003** | L1 |
| `SeanceService.ajustement-autre.test.ts` › `remplace la valeur du jour de facon absolue, jamais un delta` | absolu, pas delta | contrat | **KR-021** | L1 |
| `ajustement-autre` › `cleAjustementAutre` › `leve sur un jour mal forme, garde de cleAutre` | la clé ne se déplace jamais | unitaire | **KR-049** | L1 |
| `ChampDureeHHMM.test.tsx` › `jour persiste hors bareme (>23:59) affiche le repli texte, jamais Math.min, jamais de levee` | garde de rendu | composant | **KR-069** | L2 |
| `temps.test.ts` › `autreDuJourMs` › `ignore l'intervalle Autre en cours quand un ajustement est pose` + `compte l'intervalle Autre en cours quand aucun ajustement n'est pose` | **les deux branches** | unitaire + mutation | **KR-076** | L1 |
| `regles.golden.test.ts` › `LIBELLE_ETAT_AJUSTE` | épingle `'Ajusté'`, **section source citée** | table dorée | CA-AUT-5 | L1 |
| Stryker sur `temps.ts` **+** `rapport.ts` | score **et nombre de mutants par fichier** recopiés dans la revue ; aucun fichier ne recule (±1 mutant) | mutation `brain/` | **KR-043/064** | L1 |

Cas limites couverts : journée sans entrée · jour connu du seul ajustement · deux chronomètres · valeur persistée hors barème · champ vidé · double soumission (via `enSerie`).

**Non vérifiable en l'état — à recopier dans la revue** :

- la **tenue de l'Accueil en une hauteur** après passage du bloc en `<button>` : jsdom n'a pas de moteur de mise en page (KR-056). Vérifiable seulement sur appareil, par l'utilisatrice.
- l'**étranglement réel du minuteur** par un navigateur mobile verrouillé (déjà noté à CA-CHR-10).

## 8 — Registre des désaccords

| # | Rôle | Désaccord | Statut | Motif / destination |
|---|---|---|---|---|
| 1 | tech-lead vs QA vs PM | KR-074 n'était couvert par **aucun** critère. QA voulait un `CA-AUT-7` neuf ; PM une ligne sur CA-AUT-3 ; tech-lead a **retiré** son objection | **RETENU — ni l'un ni l'autre : une ligne de QA sur CA-AUT-2**, portée par **L1** | Le PM invoquait « la QA de CA-AUT-2 porte déjà la promesse » — c'est ce que l'objection réfutait : cette QA **présuppose un créneau**. Et CA-AUT-3 gouverne une autre surface (le non-effacement à l'écriture) : lui adosser l'agrégation de période ferait tester deux chemins sans rapport par un seul critère. CA-AUT-2 **est** le critère du rapport : le manque se répare à sa source. Doc corrigé. |
| 2 | tech-lead | La QA de **CA-AUT-4** est fausse si une séance tourne : lue au pied de la lettre, elle fait geler le cumul **entier** et contredit CA-CHR-1 | **RETENU** — L1 | Réécriture de la QA rendue par la QA au tour 2, transcrite au § 3 bis : deux cas, gel **borné à la part « Autre »**. |
| 3 | QA + tech-lead | `SourcesJour.intervalleEnCours` ne portait pas la catégorie, là où `SourcesJourVentilables` la porte : KR-076 n'avait **pas de site de vérité** | **RETENU** — L1 | La catégorie **descend** dans `SourcesJour` ; l'override de `SourcesJourVentilables` disparaît. Vérifié : elle est déjà disponible aux trois producteurs, `seaux.ts` n'y touche pas. KR-076 s'écrit **une fois**. |
| 4 | QA | CA-AUT-6 « aucune écriture » n'est **pas** observable par le DOM | **RETENU** — L1 + L3 | Refus **exposé en donnée** (`{ ok: false; motif }`), assertion `expect(set).not.toHaveBeenCalled()` au contrat ; le libellé reste un test composant. **Objection retirée par la QA** au tour 2. |
| 5 | PM | Le « et » de la phrase de démo | **REJETÉ comme désaccord** | **Retiré par son émetteur** au tour 2 : une action et sa conséquence observable dans la même tranche, pas deux comportements. La phrase du § 1 est néanmoins écrite **sans « et »**. |
| 6 | UX (cadrage) | Profondeur de la liste : « les 30 derniers jours » | **REJETÉ** — liste **sans borne**, défilante | Valeur tracée à **aucune** source qui fasse foi. Les trois rôles l'ont confirmé : le canonique ne porte aucun « Voir plus », et CA-LST-1/CA-NAV-8 rendent la liste possible sans nombre à décider. **Ferme la question ouverte du cadrage.** |
| 7 | skill vs cadrage | L3 touche **deux** features (`autre` + `chronometre`), là où le signal de coupe est à une | **RETENU comme dérogation motivée** | `cloture` sort en lot `contrat` (extraction pure). `chronometre` n'est pas touché par confort : le bloc cumul **est** l'entrée (décision de cadrage n° 4) et le point d'affichage constitutif de CA-AUT-4/5. Tenus dans **un seul lot**. PM et tech-lead concordants, aucun veto. |
| 8 | UX | Annexe citant `--font-family-principale` et `--color-flame`, **tokens inexistants** ; et `--color-flame` pour le libellé de refus | **REJETÉ / corrigé** | Mesuré : ni l'un ni l'autre n'existe dans `src/styles/tokens/`. `--font-heading` + `--weight-semibold` ; le destructif est `--color-alert`. Le refus CA-AUT-6 suit le **barème atténué** de CA-FRM-1 (`--color-attenuated-surface` / `--color-text-attenuated`), jamais l'alerte : c'est un garde-fou, pas une destruction. |
| 9 | UX (`MANQUE`) | Textes de l'écran et du refus non validés par l'utilisatrice | **REPORTÉ** — porte 2 | Proposés au § 3, soumis dans la fiche de validation. **Jamais improvisés en essaim.** |
| 10 | tech-lead | Où vit le libellé « ajusté », L3 portant deux features | **RETENU** — L1 | Export **unique** `LIBELLE_ETAT_AJUSTE` depuis `brain/regles.ts`, épinglé en table dorée citant CA-AUT-5. Un texte recopié entre deux fichiers est une violation d'encapsulation. |
| 11 | orchestrateur | Découpage **renvoyé une fois** : quatre fixtures sans lot (`rapport.test.ts` 8 occ., `rapport.invariant-total.test.ts` 6, `seaux.test.ts` 5, `PanneauGraphique.test.tsx` 2 — hors `brain/`), et `listerJourneesAutre` supprimée alors que L3 en dépend | **RETENU** | `autreImposeMs` étant **requis**, tout littéral rougit : L1 absorbe les quatre (fabrique écartée — même nombre de fichiers à éditer, donc dette). `PanneauGraphique.test.tsx` = **édition de fixture**, zéro production. `listerJourneesAutre(maintenant)` rétablie, tri et bornes **côté service**. |
| 12 | orchestrateur | CA-NAV-4/5 comptent « 12 écrans » / « 11 secondaires » ; le 13ᵉ arrive | **REPORTÉ** — à la livraison | Ces comptes sont **vrais aujourd'hui**. Les corriger maintenant rendrait le doc faux avant que l'écran existe. Même précédent que CA-CHR-4/CA-CAT-4. § 11 (matrice, parcours 7) au même geste. |

## 9 — Innovation

Aucune. Le comité n'a produit aucune proposition hors-cadre — le budget d'une par itération reste inentamé.

## 10 — Définition de fini

- [ ] Porte qualité verte : `npm run format` → `npm run typecheck` → `npm run lint` → `npm test`
- [ ] `npm run test:mutation` au-dessus de `thresholds.break` ; `rapport.ts` **entré à `mutate` au même commit** ; scores **par fichier** recopiés dans la revue, aucun en recul (±1 mutant)
- [ ] `LIBELLE_ETAT_AJUSTE` épinglé en table dorée, **section source citée** (CA-AUT-5)
- [ ] Tests du § 7 écrits et passants
- [ ] Critères du § 6 cochés un par un
- [ ] Aucune régression sur `cloture` (L2 est à rendu inchangé) ni sur `statistiques` (L1 n'y touche qu'une fixture)
- [ ] Aucun fichier touché hors de la liste de son lot
- [ ] Les deux « non vérifiables » du § 7 recopiés tels quels dans la revue
- [ ] Dossier de revue écrit : `.claude/raffinage/autre-it1.revue.md`

## 11 — Signatures

| Rôle | Verdict | Réserve levée | Tour 2 |
|---|---|---|---|
| PM | recevable sous réserve | oui — liste de fichiers vérifiée satisfaite, KR-076 tranché | tenu |
| Tech Lead | recevable sous réserve | oui — OBJ 1 retirée, OBJ 2 portée au § 6 critère 4 | tenu (+ **un renvoi de découpage**) |
| UX | recevable sous réserve | partiellement — textes au § 3, **validation utilisatrice reportée** (D9) | `non tenu — aucune objection dans son domaine` |
| QA | recevable sous réserve | oui — les deux objections retirées, liste de tests recopiée mot pour mot au § 7 | tenu |

**Compte d'agents** : **4** au tour 1 · **3** au tour 2 (+ 1 renvoi au même agent, sans agent neuf) = **7 rôles**. Essaim prévu : 3 ouvriers + 1 intégrateur + 1 QA = **12 au total, plafond atteint, non dépassé**.
