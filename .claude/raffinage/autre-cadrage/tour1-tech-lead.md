# Tour 1 — Tech Lead — cadrage `autre`

**RISQUE** — La donnée neuve n'atterrit pas sous `autre/` : `sourcesPeriodeImpl` la rate **en silence**, le rapport reste faux et plausible (KR-070). Le seul garde-fou qui ne dépende de personne est le **compilateur** : faire porter la substitution par le **type** `SourcesJour`, dont les deux seuls sites de construction (`lectures.ts`, `periode.ts`) rougissent alors ensemble. Un préfixe qu'on « pensera » à balayer ne rougit jamais.

**OBJECTION 1** — « modifier **ou** ajouter » cache deux modèles. Une entrée synthétique sous `autre/<jour>/` sait ajouter, pas remplacer : poser `01:00` sur un jour chronométré à 1 h 40 exigerait de réécrire ou détruire des intervalles **mesurés** (bornes absolues, `fin < debut` interdit). Ce n'est donc pas une entrée de plus : c'est un **ajustement absolu par jour**, calque de CA-FIN-7 / KR-021.

**OBJECTION 2** — Un id réservé sous `autre/` (`autre/<jour>/@total`) serait lu comme `EntreeAutre` par `periode.ts` et `retrait.ts` → `NaN` silencieux. Espace de clés **distinct**, obligatoire.

**OBJECTION 3** — Si `autre` rend son formulaire dans l'écran de `creneaux`, c'est un import inter-features : **veto**. Seule couture admise : une route de `brain/routes.ts`.

**PROPOSITION** — Signatures en annexe. Écrivain unique : `SeanceService`, qui possède déjà `autre/` ; un `AutreService` neuf ferait **deux écrivains du même espace**. Promouvoir **le champ h:mm seul** en `brain/components/`, pas `BlocJournees` (feature envy) — second appelant nommé, promotion légitime. **Aucun événement neuf** : un auditeur unique est une dette.

**VERDICT** — **recevable sous réserve** : les trois objections tranchées au cadrage.

---

## Annexe — contrats, itérations, lot `contrat`

| # | Élément | Signature exacte / décision |
|---|---|---|
| C1 | `brain/persistenceKeys.ts` (R) | `export const PREFIXE_AJUSTEMENT_AUTRE = 'ajustement-autre/'` · `export function cleAjustementAutre(jour: JourISO): string` → `ajustement-autre/<jour>`, gardes de `cleAutre`. **Ne préfixe pas `autre/`** : `keys('autre/')` ne le voit pas. Jour **non éditable** (adressé par la ligne d'où on vient) → KR-049 reste fermé. |
| C2 | `brain/seance/contrats.ts` (R) | `export type AjustementAutre = { readonly dureeTotaleMs: number }` — jour dans la clé seule. |
| C3 | `brain/utils/temps.ts` (R, **muté**) | `SourcesJour` += `readonly autreImposeMs: number \| null`. Dans `totaliserJourMs` : `autreMs = sources.autreImposeMs ?? Σ dureeEcoulee(…)`, et l'`intervalleEnCours` de catégorie Autre **est ignoré quand `autreImposeMs !== null`** (KR-021 verbatim : l'ajustement remplace, y compris le jour du flush). **Conséquence UX à trancher par UX/PM : le cumul du jour ne tique plus tant que l'ajustement tient.** |
| C4 | `brain/utils/rapport.ts` (R) | `SourcesJourVentilables` hérite du champ ; la ventilation consomme `autreImposeMs`, sinon `statistiques` ventile la somme brute. Ajouter à `mutate` **au même commit** (KR-043/KR-064). |
| C5 | `brain/seance/lectures.ts` (R), `brain/seance/periode.ts` (R) | Lisent `PREFIXE_AJUSTEMENT_AUTRE` et alimentent `autreImposeMs`. Rendus rouges par C3 — c'est le mécanisme, pas un effet de bord. |
| C6 | `brain/SeanceService.ts` (R) | `ajusterAutreDuJour(jour: JourISO, dureeTotaleMs: number \| null): Promise<void>` — `null` = **retrait**, retour à la valeur mesurée (les intervalles chronométrés ne sont **jamais** réécrits ni supprimés). `enSerie` + `ecrireAtomiquement([{set}] \| [{remove}])` (KR-003). **Ne touche jamais `chrono/intervalle-actif`** (KR-001). Valide via `estDureeRepresentableEnHHMM` avant écriture. |
| C7 | `brain/components/ChampDureeHHMM.tsx` (N) + `index.ts` (R) ; `features/cloture/…/BlocJournees.tsx` (R) | Extraction du **seul contrôle `h:mm` sur durée** + repli KR-069 en rendu. `cloture` devient premier consommateur, comportement inchangé. `BlocJournees` **ne monte pas**. |
| C8 | `src/routes.ts` (R) | Une route pour l'écran porteur. `ENTREES_MENU` **inchangé** — CA-NAV-2 saturé. |

### Itérations et ordre imposé

Le changement de type C3 rend `periode.ts` rouge **immédiatement** : la lecture de période **ne peut pas** être reportée en it2.

| It | Démo (une phrase, sans « et ») | Contenu | Lots |
|---|---|---|---|
| **1** | « L'artisane pose une durée "Autre" en h:mm sur une journée et la voit dans le cumul du jour. » | C1→C8 + un écran minimal (poser / remplacer). `statistiques` suit **sans code neuf** via C4/C5. | **lot `contrat` = C1–C6 + C8, seul et en premier** ; lot feature `autre` (écran + tests) ensuite ; C7 dans le lot contrat (touche `cloture`). |
| **2** | « L'artisane retire un ajustement et retrouve le temps mesuré. » | Retrait, états vides, CA-FRM-1, garde KR-069 sur persisté, ligne CA-LST-7. | 1 lot feature. |

**MANQUE — dossier** : aucun `CA-XXX-n` ne couvre la feature ; le cadrage doit en **créer** dans le doc de critères (l'énoncé de la substitution, calqué sur la QA de CA-FIN-7), sinon la QA n'a rien à observer.
