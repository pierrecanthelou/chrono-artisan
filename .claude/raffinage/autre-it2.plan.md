# Plan d'itération — `autre` · itération `2`

> Statut : `VALIDÉ` — porte 2 franchie par l'utilisatrice le `2026-09-04`. § 8 nº 1 tranché : **bouton × en ligne**, la dissidence PM est close. Correction au passage : l'encadré ci-dessous range Catalogue parmi les listes qui balaient — **c'est faux** (doc § 5 l.105 l'exempte de CA-LST-3/4, `FicheModele.tsx` supprime au bouton). Le décompte réel est 3 balayages contre 2 boutons sous dialogue.
> Produit par : pm-produit · tech-lead · ux-designer · qa — le `2026-09-02`
> Exécution : `séquentielle` (2 lots)
> Taille : voir § 11 — **plafond 25 kio**

*Écrit pour des agents qui ont déjà `CLAUDE.md`, `docs/WORKFLOW.md` et la skill en contexte : une règle écrite ailleurs ne se re-justifie pas ici, elle se cite.*

## Fiche de validation *(à lire en deux minutes — le reste est pour les agents)*

| | |
|---|---|
| **Démo** | « À la fin, l'artisane **retire l'ajustement d'une journée pour retrouver son temps mesuré.** » |
| **Tranche** | Bouton « Retirer » de la ligne → `DialogueConfirmation` → `SeanceService.ajusterAutreDuJour(jour, null)` → `ecrireAtomiquement([{ remove }])` → Dexie ; et redescente par `listerJourneesAutre`. Le contrat de service **existe déjà** (livré à it1) : cette itération lui donne son interface. |
| **Lots** | 2 lots · dont `contrat` : **1** (L1), exécuté seul et en premier |
| **Hors périmètre** | § 2 — pas de balayage (CA-LST-3/4 écartés) · pas de borne `23:59` en persistance · pas de retrait par vidage du champ · dette de gabarit `ChampDureeHHMM` **non traitée** |
| **Reporté** | § 8 nº 9 — l'arbitrage utilisatrice sur le gabarit 44/14 contre 52/16, **hors PATCH** |
| **À trancher par l'utilisatrice** | § 8 nº 1 — le **PM dissent** : il voulait le balayage, pour que les cinq listes se suppriment du même geste. J'ai tranché contre, sur une démonstration technique. Voir l'encadré ci-dessous. |

> **Le seul point où votre avis change le plan.** Les quatre autres listes (Production, Marchés/Boutiques, Vacances, Catalogue) suppriment **au balayage**. Cette cinquième liste ne le fera pas : sa ligne contient un champ h:mm, et `LigneBalayable` ouvre la ligne **sur tout focus clavier** (`LigneBalayable.tsx:183-197`, vérifié) — tabuler dans le champ translaterait la ligne de 104 px pendant la saisie, et la parade referme une boucle qui rend le champ **inatteignable au clavier** sur les lignes ajustées. Le retrait se fait donc par un **bouton × dans la ligne**. Si vous préférez la cohérence du geste malgré ce coût, dites-le : c'est votre appel, pas celui du comité.

---

## 1 — But raffiné

À la fin de cette itération, **L'artisane retire l'ajustement d'une journée pour retrouver son temps mesuré**.

## 2 — Hors périmètre

- **Aucun balayage.** CA-LST-3/4 ne s'appliquent pas à cette 5ᵉ liste (§ 8 nº 1-2). `LigneBalayable` et `--size-swipe-action` ne sont **pas** consommés.
- **Aucune borne `23:59` en persistance.** `dureeAjustementLisible` reste tel quel : borner effacerait du temps que l'artisane a posé et rendrait le régime de repli de `ChampDureeHHMM` inatteignable — code et test morts.
- **Aucun retrait par vidage du champ.** Une suppression passe par une confirmation, jamais par un `onChange` silencieux.
- **La dette de gabarit `ChampDureeHHMM`** (44/14 contre 52/16) n'est **pas** traitée : arbitrage utilisatrice séparé, hors PATCH.
- **Aucun token neuf, aucun évènement `AppEvents` neuf, aucune signature `brain/` neuve.**
- Feature `sauvegarde` (cadrage non validé, non suivi par git). Deux chronomètres « Autre » simultanés.
- **Aucun composant `DialogueRetraitAjustement`** : un wrapper à un seul appelant est une dette (§ 8 nº 6).

## 3 — Contrat de design

*(UX, tour 2. Coder sans inventer un mot ni une valeur.)*

### La ligne `LigneJourAutre` — 402 px, plancher `--size-row-min` (56 px)

Ordre gauche → droite, conteneur `.ligne` inchangé :

| # | Élément | Valeur exacte |
|---|---|---|
| 1 | Libellé jour | `--font-body` · `--weight-regular` · `--text-13` · `--color-ink` · ellipsis. **Inchangé.** |
| 2 | Pastille `Ajusté` | Visible si `autreImposeMs !== null`. **Inchangée** : `--color-secondary` / `--color-text-on-secondary` / `--radius-pill`. *(L'annexe UX proposait de la passer au barème atténué — refusé § 8 nº 8 : changement non annoncé, l'atténué est le barème du garde-fou, jamais celui d'un état.)* |
| 3 | **Bouton « Retirer »** *(neuf)* | Visible **uniquement** si `autreImposeMs !== null` — même condition que la pastille, ils apparaissent et disparaissent ensemble. Icône seule `×`, `aria-label="Retirer l'ajustement"`, cible **≥ 44 × 44** (`--size-touch-min`), fond transparent au repos, icône `--color-alert-strong` (**jamais** `--color-alert` brut, KR-016/020). **Toujours visible dès que la ligne est ajustée — aucun hover-reveal** : produit mobile d'abord, une icône de cette taille n'a pas d'équivalent tactile fiable au survol. |
| 4 | `ChampDureeHHMM` | Inchangé. |

**Ce qui cède en largeur** : le libellé jour, seul élément élastique (ellipsis). Jamais le champ, jamais le bouton.

### États

| État | Rendu |
|---|---|
| Défaut (non ajusté) | libellé + champ à la durée **mesurée**. Ni pastille, ni bouton. |
| Ajusté | libellé + pastille + bouton « Retirer » + champ à la valeur imposée. |
| « Autre » tourne ce jour (`autreEnCours`) | bouton **rendu mais atténué** — `--color-attenuated-surface` / `--color-text-attenuated`, `aria-disabled="true"`, **clic réel sans effet**. Même motif CA-FRM-1 que la pose, **même libellé** : `LIBELLE_REFUS_AUTRE_EN_COURS`, copie unique déjà dans `LigneJourAutre.tsx` — jamais un second littéral. |
| Champ vidé (saisie transitoire) | à la perte de focus sans valeur valide, le champ **réaffiche silencieusement sa dernière valeur**. Aucun dialogue, aucune écriture, **aucun vide affiché**. |
| Aucune journée | texte d'it1, **inchangé** : `Pas encore de journée enregistrée — elle apparaît dès ta première séance.` |

### Le dialogue — `DialogueConfirmation` monté dans `EcranTempsAutre`

| | Texte exact |
|---|---|
| Titre | `Retirer l'ajustement ?` |
| Corps | `` `Ce jour retrouvera son temps mesuré (${formaterDureeHeuresMinutes(journee.mesureMs)}). Aucun temps chronométré n'est effacé.` `` |
| Confirmer | `Retirer` |
| Annuler | `Annuler` |
| Ton | `ton="destructif"` (`TonDialogue`, `DialogueConfirmation.tsx:33`) — le ton pilote titre **et** bouton ensemble. |

`formaterDureeHeuresMinutes` (`brain/utils/temps.ts:530`) rend « 20 min » et « 1 h 30 » : **aucun format à réinventer**. `mesureMs` est déjà dans `JourneeAutre` (`contrats.ts:172`), livré à it1 — **aucun type à élargir**.

Fermeture par `Échap`, `Annuler` ou clic hors dialogue : **aucune écriture** dans les trois cas. Focus trap Radix, **focus initial sur `Annuler`**, jamais sur l'action destructive.

### Clavier

Bouton « Retirer » atteignable au `Tab` ; `Entrée`/`Espace` ouvre le **dialogue**, jamais le retrait direct. Dialogue : `Tab` piégé, `Échap` = Annuler. `ChampDureeHHMM` : comportement natif inchangé.

### Tenue en une hauteur

Aucun ajout : le bouton occupe une largeur déjà réservée dans la ligne, le dialogue est une couche modale hors flux. **Aucun token neuf** — `tokens.garde.test.ts` balaie.

## 4 — Contrats `brain/` touchés

| Contrat | Type | Sens | Signature figée |
|---|---|---|---|
| `SeanceService` (le **type**) | type | émet | **Déplacé** de `SeanceService.ts` (l. 89-591) vers `src/brain/seance/serviceContrat.ts`, ré-exporté **nom pour nom**. Aucune signature ne change. Nom délibérément distinct de `contrats.ts`, qui ne peut pas l'accueillir (354 + 503 = 857 l., bloqueur de fusion). |
| `creerSeanceService` | service | émet | `(deps: DependancesSeanceService) => SeanceService` — **inchangée**. |
| `SeanceService.ajusterAutreDuJour` | service | consomme | `(jour: JourISO, dureeMs: number \| null) => Promise<ResultatAjustementAutre>` — **existante**, `null` = retrait. La garde `autreTourneCeJour` (`ajustementAutre.ts` l. 133-136) est **inconditionnelle** : elle refuse la pose **et** le retrait. |
| `JourneeAutre` | type | consomme | `{ jour, mesureMs, autreImposeMs, retenuMs, autreEnCours }` — **existant, aucun champ ajouté.** |
| `ChampDureeHHMM` | composant | émet | Signature **inchangée**. Seul le comportement de perte de focus est ajouté (§ 6 critère 7). |
| `DialogueConfirmation` · `BoutonActionDangereuse` | composant | consomme | Existants, inchangés. |
| **Aucun évènement** | — | — | Auditeur unique = dette. Décision d'it1, non rouverte. |

## 4 bis — Valeurs métier engagées

| Valeur | Section source | Critère | Épinglée où |
|---|---|---|---|
| Le retrait rend la valeur **mesurée**, à la minute | doc de critères **§ 3 bis, CA-AUT-3** | CA-AUT-3 | `SeanceService.ajustement-autre.test.ts` l. 212 — **déjà livré** |
| Un ajustement n'efface **aucun** intervalle (`autre/<jour>/*` inchangé clé pour clé) | doc **§ 3 bis, CA-AUT-3** | CA-AUT-3 | idem, **déjà livré** |
| Le refus « Autre en cours » vaut **aussi au retrait** | doc **§ 3 bis, CA-AUT-6** | CA-AUT-6 | `SeanceService.ajustement-autre.test.ts` l. 282 — **déjà livré** |
| Plancher de ligne **56 px déclaré** | doc **§ 5, CA-LST-7** | CA-LST-7 | `LigneJourAutre.test.tsx` (à écrire) |
| Une durée `> 23:59` est **acceptée en lecture**, repliée au rendu | `lectures.ts` l. 374-378, doctrine **KR-069** | KR-069 | `ChampDureeHHMM.test.tsx` + `SeanceService.ajustement-autre.test.ts` |

**Aucune valeur nouvelle n'est introduite par cette itération.** Sens d'écriture spec → table dorée → code : sans objet ici, aucun registre n'est touché.

## 5 — Lots

> Deux lots ne nomment jamais le même fichier. **Ordonnancement : L1 → porte verte → L2.** Séquentiel, pas d'essaim.

### Lot 1 — `contrat-facade` `contrat`

- **Ouvrier** : `dev-contrat` (effort élevé, seul, en premier)
- **But** : honorer l'engagement d'it1 — `SeanceService.ts` (800 l., **au bloqueur de fusion exactement**) redevient une façade ; et fermer l'état vide du champ h:mm.
- **Fichiers** : `src/brain/seance/serviceContrat.ts` **(N)** · `src/brain/SeanceService.ts` **(R)** · `src/brain/components/ChampDureeHHMM.tsx` **(R)** · `src/brain/tests/ChampDureeHHMM.test.tsx` **(R)** · `src/brain/tests/SeanceService.ajustement-autre.test.ts` **(R)** · `src/features/cloture/tests/BlocJournees.test.tsx` **(R — garde de non-régression, diff possiblement nul, propriété déclarée)**
- **Expose** : `export type { SeanceService, … } from './seance/serviceContrat'`, **liste de noms exportés identique nom pour nom** ; `creerSeanceService(deps: DependancesSeanceService): SeanceService` inchangée.
- **Points non négociables** :
  - **Refactor pur** : aucun corps de méthode déplacé, aucune arithmétique touchée, **aucun des 61 importateurs modifié** (`grep -rl "brain/SeanceService" src/`). **`stryker.config.json` n'est pas touché** — rien n'entre à `mutate` (confirmé QA § 7).
  - Les **trois docblocs comprimés** à it1 pour tenir sous 800 lignes **se restaurent ici**. Comprimer de la documentation pour tenir sous un compteur était le signal, pas le remède.
  - `ChampDureeHHMM` : à la **perte de focus** sur un champ vide, réafficher la dernière valeur valide. **Aucune écriture, aucun appel à `onValider`** — c'est un renoncement de saisie, jamais un retrait. La signature ne change pas ; `cloture` en bénéficie à l'identique et **ne doit régresser sur aucun test existant**.
- **Critères couverts** : 6, 7, 8

### Lot 2 — `retrait-ajustement`

- **Ouvrier** : `dev-lot` — **ne démarre qu'après la porte verte de L1**
- **But** : l'action de retrait, son dialogue, son garde-fou, son plancher.
- **Fichiers** : `src/features/autre/components/LigneJourAutre.tsx` **(R)** · `…/LigneJourAutre.module.css` **(R)** · `…/EcranTempsAutre.tsx` **(R)** · `…/EcranTempsAutre.module.css` **(R)** · `src/features/autre/tests/LigneJourAutre.test.tsx` **(R)** · `src/features/autre/tests/EcranTempsAutre.test.tsx` **(R)**
- **Expose** : `ProprietesLigneJourAutre` **+=** `readonly onRetirer: (jour: JourISO) => void`
- **Consomme**, rien de neuf : `ajusterAutreDuJour(jour, null)` · `JourneeAutre.{mesureMs, autreImposeMs, autreEnCours, retenuMs}` · `LIBELLE_ETAT_AJUSTE` · `DialogueConfirmation`, `BoutonActionDangereuse`, `ChampDureeHHMM` · `formaterDureeHeuresMinutes`.
- **Points non négociables** :
  - **Aucun fichier de `brain/`** dans ce lot. **Aucune clé lue ou écrite en direct.**
  - `EcranTempsAutre` porte **un seul** `DialogueConfirmation`, jour ciblé en état local ; verrou `useRef` posé **avant** l'`await`, relâché en `finally` (KR-009, patron `creneaux/components/DialogueSuppressionCreneau.tsx`).
  - Le libellé de refus est **`LIBELLE_REFUS_AUTRE_EN_COURS`, déjà dans le fichier** — jamais un second littéral (§ Encapsulation).
  - Le rafraîchissement **suit** la résolution de l'écriture, jamais avant.
- **Critères couverts** : 1, 2, 3, 4, 5

## 6 — Critères d'acceptation

1. **Étant donné** une journée portant un ajustement de `02:35` sur un « Autre » mesuré à 20 min, **quand** L'artisane tape le bouton « Retirer » puis confirme, **alors** la ligne réaffiche 20 min, la pastille `Ajusté` disparaît et le bouton avec elle — **CA-AUT-3** — *composant* — *lot 2*
2. **Étant donné** le dialogue de retrait ouvert, **quand** L'artisane annule (bouton, `Échap` ou clic hors dialogue), **alors** aucune écriture n'a lieu et la ligne est inchangée — *composant* — *lot 2*
3. **Étant donné** une journée dont l'« Autre » **tourne**, **quand** L'artisane clique réellement sur son bouton « Retirer », **alors** le bouton est atténué, porte le libellé qui nomme le manque, et **aucun appel au service n'est émis** — **CA-AUT-6**, **CA-FRM-1**, KR-017 — *composant* — *lot 2*
4. **Étant donné** le dialogue ouvert, **quand** deux clics sur « Retirer » surviennent avant résolution de la promesse, **alors** `ajusterAutreDuJour` n'est appelée **qu'une fois** — KR-009 — *composant* — *lot 2*
5. **Étant donné** `LigneJourAutre.module.css`, **quand** on lit le bloc `.ligne`, **alors** il déclare `min-height: var(--size-row-min)` — et **retirer la déclaration fait échouer le test** — **CA-LST-7** — *unitaire (fichier source)* — *lot 2*
6. **Étant donné** un ajustement persisté à 30 h (restauration ou version antérieure), **quand** l'écran le rend, **alors** la durée s'affiche en texte avec la mention « non ajustable » et **aucun `<input>` n'est rendu** — jamais un écrêtage à `23:59` — **KR-069** — *contrat + composant* — *lot 1*
7. **Étant donné** un champ h:mm vidé par l'artisane, **quand** le champ perd le focus sans valeur valide, **alors** il réaffiche sa dernière valeur et **aucune écriture n'a lieu** — *composant* — *lot 1*
8. **Étant donné** la façade `SeanceService.ts` découpée, **quand** on relance `tsc --noEmit` et `jest`, **alors** les deux sont verts et **aucun des 61 importateurs n'a été modifié** — KR-019/015 — *contrat* — *lot 1*

## 7 — Tests nommés

| Test | Assertion | Niveau | KR / CA | Lot |
|---|---|---|---|---|
| `SeanceService.ajustement-autre.test.ts` l. 212 · `pose puis retrait restitue le total mesure a la minute, autre/<jour>/* inchange cle pour cle` | **déjà livré à it1** — ne pas réécrire | contrat | CA-AUT-3 | — |
| `SeanceService.ajustement-autre.test.ts` l. 282 · `refuse aussi le RETRAIT tant que l Autre du jour tourne` | **déjà livré à it1** — ne pas réécrire | contrat | CA-AUT-6 | — |
| `SeanceService.ajustement-autre.test.ts` · `dureeAjustementLisible rend 30h intacte sans borner` | `30 × 3 600 000` rendu tel quel ; `NaN` / négatif / non-fini → `null` | contrat | KR-069 | 1 |
| `ChampDureeHHMM.test.tsx` · `valeur hors bareme 30h se replie en texte non ajustable jamais un input` | `queryByRole('textbox')` absent ; durée formatée **≠** `23:59` ; mention présente | composant | KR-069 | 1 |
| `ChampDureeHHMM.test.tsx` · `un champ vide reaffiche sa derniere valeur au blur sans jamais appeler onValider` | valeur restaurée ; `onValider` non appelée | composant | états vides | 1 |
| `BlocJournees.test.tsx` | **non-régression `cloture`** : suite existante verte, diff attendu nul | composant | — | 1 |
| `LigneJourAutre.test.tsx` · `le retrait est atteignable mais desactive quand Autre tourne ce jour, clic reel sans effet` | `userEvent.click` **réel** ; `onRetirer` non appelée ; libellé de refus présent | composant | CA-AUT-6, CA-FRM-1, KR-017 | 2 |
| `LigneJourAutre.test.tsx` · `le bouton retirer n existe que sur une ligne ajustee` | absent si `autreImposeMs === null`, présent sinon | composant | CA-AUT-5 | 2 |
| `LigneJourAutre.test.tsx` · `declare un plancher de hauteur explicite --size-row-min, le retirer fait echouer le test` | lecture du `.module.css`, `toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)` | unitaire | CA-LST-7 | 2 |
| `EcranTempsAutre.test.tsx` · `retirer puis confirmer restitue le temps mesure sur la ligne` | service appelé avec `(jour, null)` ; liste rafraîchie **après** résolution | composant | CA-AUT-3 | 2 |
| `EcranTempsAutre.test.tsx` · `annuler le dialogue n ecrit rien et laisse la ligne inchangee` | trois chemins (bouton, `Échap`, voile) ; service non appelé | composant | — | 2 |
| `EcranTempsAutre.test.tsx` · `deux clics avant resolution ne declenchent qu un appel` | promesse différée ; un seul appel | composant | KR-009 | 2 |
| `LigneJourAutre.test.tsx` · `le bouton retirer porte color-alert-strong jamais color-alert brut` | lecture du `.module.css` : `--color-alert-strong` présent, `--color-alert` absent du bloc du bouton | unitaire | KR-016/020 | 2 |
| **Porte de lot 1** · `wc -l src/brain/SeanceService.ts` et `git diff --stat` | façade **sous 800 lignes** ; **aucun** des 61 importateurs dans le diff | porte | KR-019/015 | 1 |

Cas limites couverts : **annulation** · **double soumission** · **journée sans entrée** (état vide, non régressé) · **valeur persistée corrompue** · **retrait sur un jour sans ajustement** (déjà livré, sans effet, ne lève pas). Sans objet ici : doublon (une clé par jour) · quantité nulle · deux chronomètres démarrés.

**Non vérifiable en l'état — à recopier tel quel dans la revue** :
- **CA-LST-7 comme mesure de rendu.** « CA-LST-7 est vérifié par lecture du texte du module CSS, pas par une mesure de rendu — jsdom ne calcule aucune hauteur de boîte (KR-060). Le test échoue si la déclaration est retirée ou change de token ; il ne peut pas détecter une règle CSS plus spécifique qui l'annulerait ailleurs dans la cascade. »
- **Le contraste réel de `--color-alert-strong`** : jsdom ne calcule aucune teinte. Le test ne peut vérifier que l'absence du token interdit et la présence du bon nom, jamais le ratio 4,5:1.
- **La tenue de l'écran en une hauteur** après ajout du bouton : jsdom n'a pas de moteur de mise en page. Vérifiable seulement sur appareil, par l'utilisatrice.

## 8 — Registre des désaccords

| # | Rôle | Désaccord | Statut | Motif / destination |
|---|---|---|---|---|
| 1 | PM (t2) contre UX (t2) + TL | **Balayage** contre **bouton en ligne**. Les deux rôles se sont **croisés** : l'UX a retiré `LigneBalayable` au moment où le PM l'adoptait. | **RETENU : bouton en ligne** (lot 2) | Démonstration sourcée et vérifiée : `LigneBalayable.handleFocus` (l. 183-197) révèle sur **tout focus clavier**, et la neutralisation de l'input referme une boucle qui le rend **inatteignable au clavier** sur les lignes ajustées. Ce n'est pas un goût, c'est un défaut. **Dissidence PM enregistrée et remontée à l'utilisatrice** (cohérence du geste entre les cinq listes). |
| 2 | UX (t1) | CA-LST-3/4 s'appliquent à cette 5ᵉ liste | **REJETÉ** | Le doc § 5 en nomme quatre ; l'UX a elle-même retiré la position au tour 2. |
| 3 | Dossier contre QA + TL | Borner `dureeAjustementLisible` à `23:59` | **REJETÉ** | Le dossier avait posé un faux problème : l'absence de borne est documentée et voulue (`lectures.ts` l. 374-378). Borner effacerait du temps posé et tuerait le repli KR-069. |
| 4 | TL (veto) | Retrait par **vidage du champ** | **REJETÉ** | Primitive `brain/` partagée avec `cloture` ; et une suppression sans confirmation viole § *Dangerous Actions*. Le PM a convergé au tour 2. |
| 5 | UX (t2) | Un champ vidé ne doit jamais rester vide à l'écran | **RETENU** (lot 1) | Défaut d'état vide réel, interdit par `CLAUDE.md` ; et « les états vides » est un volet nommé du `goal`. Portée serrée : restauration au blur, aucune écriture, aucune signature changée. |
| 6 | TL (t2, révision) | Composant `DialogueRetraitAjustement` | **REJETÉ** | Un wrapper à **un seul appelant** est une dette. `DialogueConfirmation` monté dans `EcranTempsAutre`. Deux fichiers de moins. |
| 7 | UX contre TL | Textes du dialogue, deux rédactions | **RETENU : fusion UX** | Titre et bouton du TL ; corps enrichi de `mesureMs` — « décrire ce qui va se passer » est la fonction du corps (§ *Dangerous Actions*). `mesureMs` existe déjà, l'affirmation contraire du TL était fausse. |
| 8 | UX (t2) | Pastille `Ajusté` passée au barème atténué | **REJETÉ** | Changement **non annoncé** : it1 l'a livrée en `--color-secondary`. L'itération n'a aucun mandat pour la restyler, et l'atténué est le barème du garde-fou, pas d'un état. |
| 9 | UX contre TL + PM | Dette de gabarit `ChampDureeHHMM` (44/14 contre 52/16) | **REPORTÉ** → `open_questions` | Arbitrage utilisatrice, **hors PATCH**. Réouverture : à la prochaine itération qui touche `ChampDureeHHMM` ou `cloture`. |
| 10 | QA | CA-LST-7 : le patron prouve un littéral, pas un rendu | **RETENU** | Phrase exacte portée au § 7 « non vérifiable » et à la DoD. |
| 11 | UX (t1) | `--size-swipe-action` absent du dossier | **RETENU puis sans objet** | Objection fondée (`dimensions.css:85`), versée au dossier — puis sans effet, le balayage étant écarté. |
| 12 | TL (t1) | Le refus CA-AUT-6 vaut **aussi au retrait**, le `goal` disait faux | **RETENU** | Correction du `goal`, pas un élargissement : CA-AUT-6 ne disait pas « à la pose ». Zéro texte neuf, zéro fichier neuf. Le contrat est **déjà testé** (l. 282) ; seul le niveau composant manquait. |
| 13 | PM (t1) | Le `goal` est vague sur CA-FRM-1 | **RETENU, reformulé** | CA-FRM-1 reste le garde-fou de la **pose** ; le retrait a sa propre confirmation. Aucun bouton de soumission n'est inventé. |
| 14 | TL (t1) | « jsdom n'a pas `PointerEvent` » · « `JourneeAutre` n'expose pas `mesureMs` » | **REJETÉ (faits faux)** | Mesurés par l'orchestrateur : shim dans `jest.setup.ts` + 19 tests ; `contrats.ts:172`. Le TL a retiré les deux au tour 2. |

*Aucun veto ne subsiste. Aucun bloc `ESCALADE`.*

## 10 — Définition de fini

- [ ] Porte qualité verte : `npm run format` → `npm run typecheck` → `npm run lint` → `npm test`
- [ ] **Porte verte de L1 avant tout démarrage de L2** — et la preuve du refactor : `git diff --stat` ne montre **aucun** des 61 importateurs de `brain/SeanceService`
- [ ] `npm run test:mutation` : **non requis** — aucun fichier de calcul touché, `stryker.config.json` inchangé (confirmé QA § 7). À dire explicitement dans la revue, vérifié sur la liste `mutate`, pas déduit.
- [ ] Tests du § 7 écrits et passants ; les **deux déjà livrés** cités, non réécrits
- [ ] Critères du § 6 cochés un par un
- [ ] Aucune régression sur `cloture` (`BlocJournees.test.tsx`, `EcranCloture.test.tsx`)
- [ ] Aucun fichier touché hors de la liste de son lot
- [ ] **La phrase de CA-LST-7 du § 7 recopiée mot pour mot dans la revue** — le test prouve une déclaration, pas un rendu
- [ ] Budget de contexte relevé ; tout fichier au-dessus de son plafond compacté **dans ce lot-ci**
- [ ] Dossier de revue écrit : `.claude/raffinage/autre-it2.revue.md`

## 11 — Signatures

| Rôle | Verdict | Réserve levée | Tour 2 |
|---|---|---|---|
| PM | recevable | Reformulation CA-FRM-1 retenue (§ 8 nº 13) ; **dissidence maintenue sur le balayage** (§ 8 nº 1) | tenu |
| Tech Lead | recevable | Deux faits faux retirés ; `DialogueRetraitAjustement` retiré | tenu |
| UX | recevable sous réserve | `LigneBalayable` retiré ; pastille corrigée par l'orchestrateur (§ 8 nº 8) | tenu |
| QA | recevable sous réserve | Phrase CA-LST-7 en DoD ; six tests au § 7 | tenu |

**Compte d'agents** : **4** au tour 1 · **4** au tour 2 = 8 pour le raffinage. Aucun rôle n'avait de liste d'objections vide dans son domaine. Prévision pour l'itération entière : 8 + `dev-contrat` + `dev-lot` + intégrateur + QA mode B = **12**, avant la revue de PR `tech-lead` que `docs/WORKFLOW.md` rend obligatoire — **le plafond de 12 sera dépassé d'au moins 1**, comme à it1, et pour la même raison structurelle.
