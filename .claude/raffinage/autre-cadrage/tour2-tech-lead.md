# Tour 2 — Tech Lead — cadrage `autre`

## RÉPONSE AUX OBJECTIONS

**1 — à l'UX.** Ton gabarit est le bon, je le signe ; le désaccord ne porte que sur la **frontière**. `BlocJournees` fait 212 l., dont ~45 partageables. Hors du champ : `LIBELLE_SECTION` (« Journées de travail »), `formaterLabelJour` — dont le docbloc dit lui-même « feature-local à `cloture` tant qu'aucun second consommateur n'existe », et qui est distinct de `formaterDateCourte` — et une liste de `FluxJournee`, type de **séance** qu'`autre` ne manipule pas. Promouvoir le bloc mettrait un libellé de clôture **et** un second formateur de date dans `brain/`. `cloture` **garde** section, formateur, liste, `onAjuster`, rendu identique ; elle **perd** 3 règles de son module CSS (elles suivent le champ) et le droit de retoucher le champ seul. L'`aria-label` devient une propriété : les deux écrans n'ont pas la même phrase.

**2 — au PM.** Deux choses. Ta valeur autoritaire **existe, mais à la lecture** : `autreImposeMs`, substitution totale portée par le *type*. À l'**écriture**, `ajustement-autre/` est bien une **seconde clé** — et c'est le prix de ton propre risque : `EntreeAutre` porte des bornes absolues et `idSeanceLiee` ; une valeur unique par jour exigerait de **détruire des intervalles mesurés**, la perte invisible que ta note dénonce. `EntreeJournee.dureeCumuleeMs` est écrasable parce que c'est **déjà une durée** ; `autre/` non.

**3 — à la QA.** KR-074 tel qu'écrit : **sans objet**, le jour n'est pas saisissable (segment de clé, adressé par la ligne). CA-AUT-3 : sans objet, une saisie ne crée aucun intervalle. Il subsiste **autre chose**, et je propose de renuméroter (annexe § KR).

**4 — ma C3.** Repli si le PM refuse le gel : annexe § C3-bis. La variante « en-cours additionné » est **refusée** — au `fermerAutre` le jour retomberait de 2 h 05 à 2 h 00, temps mesuré **avalé en silence**.

**5 — itérations.** Je maintiens **2**, sur une dépendance : C3 change `SourcesJour`, donc `lectures.ts` **et** `periode.ts` ne compilent plus — ta ventilation (it3) ne peut pas être reportée. Ce que ça n'interdit **pas** de reporter : retrait, états vides, CA-FRM-1, garde KR-069 sur persisté, dialogue de confirmation → mon it2. Et tes it1/it2 sont **le même `set` sur la même clé** : « ajouter » et « modifier » n'ont pas deux mécaniques ici. Ta réserve *(ii)* est tenue, sur une **autre couture** : le **retrait** est le seul geste qui n'est pas un `set`.

## MES OBJECTIONS

- **O1** (frontière d'extraction) : **MAINTENUE** — le risque du PM l'appuie.
- **O2** (espace de clés distinct) : **DURCIE EN VETO** — `periode.ts` et `retrait.ts` font `get<EntreeAutre>` sur tout `autre/` ; un id réservé donnerait `debut`/`fin` `undefined` → `NaN` propagé par `reduce` et `max`, **faux et plausible** (KR-070).
- **O3** (pas de rendu dans l'écran de `creneaux`) : **MAINTENUE**, veto debout.
- **Désaccord C7** (champ seul contre bloc) : **MAINTENU**.

---

## ANNEXE

### Contrats révisés

| # | Élément | Signature / décision |
|---|---|---|
| C1 | `persistenceKeys.ts` (R) | inchangé — `PREFIXE_AJUSTEMENT_AUTRE = 'ajustement-autre/'`, `cleAjustementAutre(jour: JourISO): string`. Jour **non saisissable**. |
| C2 | `seance/contrats.ts` (R) | inchangé — `type AjustementAutre = { readonly dureeTotaleMs: number }`. |
| C3 | `utils/temps.ts` (R, **muté**) | inchangé — `SourcesJour += readonly autreImposeMs: number \| null` ; `autreMs = sources.autreImposeMs ?? Σ dureeEcoulee(…)` ; en-cours « Autre » **ignoré** si `!== null`. |
| **C3-bis** | *repli si le PM refuse le gel* | `fermerAutre` **incrémenterait** `ajustement-autre/<jour>` de l'intervalle clos, dans le même `ecrireAtomiquement`. **Coût** : 2ᵉ écrivain de la substitution, la valeur cesse d'être « ce que l'artisane a décidé », `null` ne rend plus la mesure. À n'ouvrir que sur demande PM. **Moins cher** : borner la saisie aux jours `< aujourd'hui` — le conflit devient inatteignable, décision **produit**. |
| C4 | `utils/rapport.ts` (R) | inchangé + `mutate` au même commit. |
| C5 | `seance/lectures.ts` (R), `seance/periode.ts` (R) | **révisé** — `periode.ts` construit aussi un `SourcesJour` pour un jour connu **du seul** `ajustement-autre/` (cf. KR-074). |
| C6 | `SeanceService.ts` (R) | inchangé — `ajusterAutreDuJour(jour: JourISO, dureeTotaleMs: number \| null): Promise<void>`. |
| C7 | `brain/components/ChampDureeHHMM.tsx` (N) + `index.ts` (R) ; `cloture/…/BlocJournees.tsx` (R) + `.module.css` (R) | **précisé** — `{ dureeMs: number; libelle: string; onChanger: (ms: number) => void }`, `step=60`, `max=23:59`, repli `estDureeRepresentableEnHHMM` + `formaterDureeHeuresMinutes` + « non ajustable ». `BlocJournees` **ne monte pas**. |
| C8 | `src/routes.ts` (R) | inchangé, `ENTREES_MENU` intact. |

### KR

| Id | Énoncé | Parade constatable |
|---|---|---|
| **KR-074** | Un jour ne portant **qu'un** ajustement (aucun `autre/`, aucune fabrication, aucun créneau) est absent des jeux de jours construits par `keys()` : il **disparaît du rapport, sans erreur**. | Test `periode` : période dont le seul contenu est `ajustement-autre/<jour>` → le jour figure dans `sourcesPeriodeImpl` avec son `autreImposeMs`. |
| KR-075 | *(QA, inchangé)* durée > `23:59` persistée rendue sans `estDureeRepresentableEnHHMM` → BUG-100. | Test de non-régression sur le rendu. |
| CA-AUT-3 | **reformulé** : « un ajustement n'efface aucun intervalle chronométré ; le retrait rend la valeur mesurée à la minute ». | Poser puis retirer → total **identique** à l'initial. |

### Itérations

| It | Démo | Contenu | Lots |
|---|---|---|---|
| 1 | « L'artisane pose une durée "Autre" en h:mm sur une journée et la voit au cumul du jour. » | C1→C8 + écran minimal ; ventilation et rapport suivent par C4/C5. | lot `contrat` C1–C8 **seul et premier** ; puis 1 lot feature. |
| 2 | « L'artisane retire un ajustement et retrouve le temps mesuré. » | Retrait (`null`), états vides, CA-FRM-1, confirmation, garde KR-069, CA-LST-7. | 1 lot feature. |

## VERDICT

**Recevable sous réserve** : O2 en veto ; C3 tranché par le PM (gel / C3-bis / bornage aux jours passés) ; `CA-AUT-1/2/3` + KR-074/075 écrits au doc de critères avant `/raffiner`.
