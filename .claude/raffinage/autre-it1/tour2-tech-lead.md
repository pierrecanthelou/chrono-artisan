# Tour 2 — `tech-lead` — `autre` it1

## Réponses nominatives

**QA, proposition 2 (catégorie sur `SourcesJour.intervalleEnCours`) — ADOPTÉE, c'est ma Proposition 1, et elle est gratuite.** Vérifié : `IntervalleActif = { cible: CibleChrono; debut: number }` (`seance/contrats.ts:44`) — la catégorie est **déjà disponible** aux trois seuls producteurs (`lectures.ts:227`, `:406`, `:540`), aucune donnée nouvelle à lire. La suppression de l'override dans `SourcesJourVentilables` (`rapport.ts:71`) **ne casse aucun appelant** : `seaux.ts` ne mentionne jamais `intervalleEnCours` (grep : zéro occurrence), `rapport.ts:349` le lit déjà avec `categorie`. Site de vérité unique : `totaliserJourMs`.

**QA, objection 2 (CA-AUT-6 « aucune écriture ») — oui, ma Proposition 2 rend l'assertion possible au niveau contrat, et le critère se scinde en deux.** La garde vit dans `ajusterAutreDuJour`, qui rend un résultat discriminé : `expect(persistance.set).not.toHaveBeenCalled()` s'écrit dans **L1**. Le libellé de refus reste RTL dans **L3**. Aucun DOM n'est sollicité pour prouver l'absence d'écriture.

**PM, condition (a) — les deux comptes sont faux, voici la liste fermée.** Le PM compte des **gestes**, pas des fichiers : `chronometre` = **5**. Mon tableau était faux sur `cloture` = **3**, pas 4 : le 2ᵉ CSS que j'y comptais est `ChampDureeHHMM.module.css`, qui vit dans `brain/components/`.

**PM, condition (b) — KR-076 est tranché ici**, avant le code.

## Mes objections

- **OBJ 1 « KR-074 sans CA » — RETIRÉE.** Motif : l'invariant est de calcul, pas un observable produit ; le test nommé par la QA lui donne son instrument dans L1.
- **OBJ 2 « QA de CA-AUT-4 fausse si une séance tourne » — MAINTENUE, non durcie en veto** (la rédaction d'une QA n'est pas mon domaine de veto). Correctif : **deux cas, pas un**. Lue au pied de la lettre, la version actuelle fait geler **tout** le cumul et contredit CA-CHR-1.

## Les deux tranchages

**L1 ∥ L2 : sûr, confirmé.** Aucun fichier commun, aucune signature commune : L2 est purement présentationnel, piloté par props, et n'importe de `temps.ts` que `formaterDureeHeuresMinutes` et `estDureeRepresentableEnHHMM` — **L1 ne touche ni l'une ni l'autre**. C'est l'unique surface de rendez-vous, et elle est figée. **L3 ne démarre qu'après fusion des deux.**

**Libellé « ajusté » : un export unique, porté par L1.** `LIBELLE_ETAT_AJUSTE = 'Ajusté'` dans `brain/regles.ts`, épinglé dans `regles.golden.test.ts` **en citant CA-AUT-5** (la valeur vient de la source qui fait foi, pas du code). Même mot exact aux deux surfaces. `regles.ts` est un registre **hors périmètre `mutate`** : aucun littéral d'interface n'entre dans un fichier de calcul.

---

## Renvoi de l'orchestrateur — deux trous mesurés, tranchés

**Trou 1 — quatre fixtures non attribuées : L1 les absorbe, sans fabrique.** `autreImposeMs` reste **requis**, donc chaque littéral gagne `autreImposeMs: null`. Une fabrique exportée n'économise rien — il faudrait éditer exactement les mêmes quatre fichiers pour l'appeler : **abstraction à coût égal, donc dette**. `PanneauGraphique.test.tsx` : **édition de test seulement, zéro fichier de production dans `statistiques`**. La liste verrouillée du PM porte sur les **surfaces produit** ; elle tient. Un cinquième site futur entrerait dans le lot `contrat`, jamais dans un lot feature.

**Trou 2 — la lecture est rétablie dans L1.**

```ts
type JourneeAutre = {
	readonly jour: JourISO
	readonly mesureMs: number             // « Autre » mesuré du jour, clos + en-cours
	readonly autreImposeMs: number | null // l'ajustement posé, sinon null
	readonly retenuMs: number             // autreImposeMs ?? mesureMs — déjà résolu
	readonly autreEnCours: boolean        // un « Autre » tourne sur ce jour
}
listerJourneesAutre(maintenant: number): Promise<readonly JourneeAutre[]>
```

Rendue **antichronologique et sans borne par le service**, horloge injectée. L3 rend `retenuMs`, affiche `LIBELLE_ETAT_AJUSTE` quand `autreImposeMs !== null`, atténue le champ quand `autreEnCours` — **aucun calcul, aucun tri, aucune clé lue** côté feature. Le jour d'un ajustement seul y figure (KR-074, même jointure de préfixes que `sourcesPeriodeImpl`).

## ANNEXE — § lots (définitive)

| Id | Titre | Type | Fichiers (N)/(R) — exclusifs | Interface exacte |
|---|---|---|---|---|
| **L1** | Contrat de calcul « ajustement Autre » | **contrat** | `brain/persistenceKeys.ts` (R) · `brain/utils/temps.ts` (R) · `brain/utils/rapport.ts` (R) · `brain/seance/lectures.ts` (R) · `brain/seance/periode.ts` (R) · `brain/seance/contrats.ts` (R) · `brain/SeanceService.ts` (R) · `brain/regles.ts` (R) · `brain/regles.golden.test.ts` (R) · `brain/tests/temps.test.ts` (R) · `brain/tests/rapport.test.ts` (R) · `brain/tests/rapport.invariant-total.test.ts` (R) · `brain/tests/seaux.test.ts` (R) · `brain/tests/SeanceService.periode.test.ts` (R) · `brain/tests/SeanceService.ajustement-autre.test.ts` (N) · `features/statistiques/tests/PanneauGraphique.test.tsx` (R, **fixture seule**) · `stryker.config.json` (R) | `PREFIXE_AJUSTEMENT_AUTRE = 'ajustement-autre/'` ; `cleAjustementAutre(jour: JourISO): string` ; `SourcesJour.intervalleEnCours: { readonly debut: number; readonly categorie: CategorieTemps } \| null` ; `SourcesJour.autreImposeMs: number \| null` (**requis**) ; `SourcesJourVentilables = Omit<SourcesJour, 'plages'> & {…}` ; `ajusterAutreDuJour(jour, dureeMs: number \| null): Promise<{ ok: true } \| { ok: false; motif: 'autre-en-cours' }>` ; `listerJourneesAutre(maintenant: number): Promise<readonly JourneeAutre[]>` + `JourneeAutre` ; `cumulDuJour` rend en plus `{ autreImposeMs, autreEnCours }` ; `LIBELLE_ETAT_AJUSTE: 'Ajusté'` |
| **L2** | `ChampDureeHHMM` monté en `brain/components/` | **contrat** | `brain/components/ChampDureeHHMM.tsx` (N) · `.module.css` (N) · `brain/components/index.ts` (R) · `brain/tests/ChampDureeHHMM.test.tsx` (N) · `features/cloture/components/BlocJournees.tsx` (R) · `.module.css` (R) · `features/cloture/tests/BlocJournees.test.tsx` (R) | `type ProprietesChampDureeHHMM = { readonly valeurMs: number; readonly label: string; readonly desactive?: boolean; readonly messageEmpechement?: string \| null; readonly onValider: (dureeMs: number) => void }` — `aria-label` `` `Temps du ${label}` ``, `step=60`, max `23:59` ; hors barème → texte + « non ajustable », **jamais** `Math.min` (KR-069) ; `onValider` seulement sur saisie valide |
| **L3** | Écran « Temps « Autre » » + entrée depuis l'Accueil | feature | `features/autre/index.ts` (N) · `components/EcranTempsAutre.tsx` (N) + `.module.css` (N) · `components/LigneJourAutre.tsx` (N) + `.module.css` (N) · `hooks/useJourneesAutre.ts` (N) · `tests/EcranTempsAutre.test.tsx` (N) · `tests/useJourneesAutre.test.ts` (N) · `features/chronometre/components/BlocCumulJour.tsx` (R) + `.module.css` (R) · `.../EcranAccueil.tsx` (R) · `features/chronometre/tests/BlocCumulJour.test.tsx` (R) · `.../tests/EcranAccueil.test.tsx` (R) · `src/routes.ts` (R) · `src/CompositionEcrans.tsx` (R) · `src/tests/App.test.tsx` (R) | Consomme **uniquement** `listerJourneesAutre`, `ajusterAutreDuJour`, `cumulDuJour`, `ChampDureeHHMM`, `LIBELLE_ETAT_AJUSTE`. Aucune clé lue ou écrite en direct, aucun tri, aucun cumul recalculé. Refus CA-AUT-6 = champ atténué + libellé, piloté par `autreEnCours` |

**Ordonnancement** : `L1 ∥ L2` → fusion → `L3`. Aucun fichier partagé, aucun fichier sans lot.
