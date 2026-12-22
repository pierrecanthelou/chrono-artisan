# Tour 2 — `tech-lead` · `autre` it2

**RISQUE** — Le seul risque encore ouvert est le montage `LigneBalayable` proposé par l'UX. Démontré ci-dessous sur le seul argument qui reste debout (KR-039), sources en main : il ne tient pas.

## Mes deux affirmations fausses — RETIRÉES

1. **`PointerEvent`** : shim dans `jest.setup.ts`, 19 tests dans `LigneBalayable.test.tsx`, geste complet couvert. **L'argument d'outillage tombe, je le retire sans réserve.**
2. **`JourneeAutre.mesureMs`** existe (`contrats.ts` l. 172), documenté l. 162-165 comme le point de CA-AUT-3. Le dialogue **peut** nommer le temps mesuré, à coût nul, sans toucher un importateur. Libellé à l'UX.

## RÉPONSE NOMMÉE — UX (O4) : la restriction ne suffit pas. Veto maintenu, durci.

`LigneBalayable.tsx` l. 183-197 : `handleFocus` appelle `onRevelerChange(true)` sur **tout** focus entrant dans l'enveloppe. Ses deux gardes couvrent la restitution après `Escape` et le focus arrivé *pendant* un geste pointeur — **pas le focus clavier**.

Or les lignes que l'UX propose d'envelopper (`autreImposeMs !== null`) sont exactement celles dont `ChampDureeHHMM` rend un `<input type="time">` **actif** : une tabulation dans le champ ouvre la ligne et la translate de 104 px pendant la saisie. Et la neutralisation sous translation **referme la boucle** : désactiver un input qui a le focus renvoie le focus au `body`, `relatedTarget` vaut `null`, donc `handleBlur` l. 204-209 (`contains(null)` faux) rappelle `onRevelerChange(false)` → la ligne se referme → l'input se réactive. **Clignotement, et le champ devient inatteignable au clavier sur les lignes ajustées** — CA-AUT-1 et CA-AUT-5 tombent précisément là où on voulait servir.

L'écran ne peut pas filtrer : `onRevelerChange(true)` ne distingue pas focus et balayage, et le distinguer demanderait `document.activeElement` — **recherche DOM inter-composants, veto**. La seule parade vit **dans** `LigneBalayable`, donc dans `brain/`, donc en lot 1 : elle modifierait la primitive de `production` et `creneaux` et leur retirerait CA-A11Y-3. Coût sans rapport avec le gain, en dernière itération.

> **VÉRIFIÉ par l'orchestrateur**, `LigneBalayable.tsx` l. 183-209 : `handleFocus` ne garde que `restitutionFocusRef` et `origineRef`, puis appelle `onRevelerChange(true)` ; `handleBlur` referme dès que `contains(relatedTarget)` est faux, ce que `null` produit. **La démonstration tient. Elle décide le désaccord.**

**CA-LST-3/4 restent hors périmètre pour cette 5ᵉ liste** (le doc § 5 en nomme quatre).

## RÉPONSE NOMMÉE — QA (§ 7) : confirmé, catégorique

`SeanceService.ts` : imports l. 1-70 · ré-exports 71-87 · `type SeanceService` 89-591 · `DependancesSeanceService` 593-597 · `creerSeanceService` 599-800. Le lot 1 ne déplace que **le type** : zéro corps, zéro arithmétique, **`mutate` inchangé**, rien à remesurer. Le type ne peut pas rejoindre `contrats.ts` (354 + 503 = 857 l., bloqueur de fusion) → fichier neuf **`serviceContrat.ts`**, nom délibérément distinct de `contrats.ts`.

## RÉPONSE NOMMÉE — QA (O6) : accepté, intégré

Les deux niveaux sont au plan : service en **lot 1**, écran en **lot 2** (clic réel, KR-017). Ma trouvaille du tour 1 est ce qui les rend nécessaires.

## Révision de mon tour 1

**Je retire le composant `DialogueRetraitAjustement`** — un `DialogueConfirmation` + verrou KR-009 posés dans `EcranTempsAutre` (112 l.) suffisent ; **un wrapper à un seul appelant est une dette**. Deux fichiers de moins.

**Positions maintenues** : vidage du champ comme déclencheur de retrait → **veto** · borne `23:59` en persistance → **non** · dette gabarit § 4.5 → **hors périmètre** · refus CA-AUT-6 porté à l'UI → **retenu**.

**PROPOSITION** — Retrait par **bouton icône en ligne**, 44 × 44, rendu si `autreImposeMs !== null`, atténué (`aria-disabled` + `LIBELLE_REFUS_AUTRE_EN_COURS`, copie unique déjà dans `LigneJourAutre.tsx`) si `autreEnCours`.

**VERDICT** — **recevable**, sous les réserves ci-dessus.

## ANNEXE — découpage définitif (§ 5 du plan)

2 lots, listes disjointes, **séquentiel** : lot 1 puis lot 2. Aucun fichier de `brain/` dans le lot 2.

| lot | contrat ? | ouvrier | but | fichiers (N)/(R) | expose / consomme | critères |
|---|---|---|---|---|---|---|
| **1** | **oui** — seul, en premier | `dev-contrat` | `SeanceService.ts` (800 l.) → façade. Sort le **type** `SeanceService` (l. 89-591) et ses docblocs, restaure les 3 comprimés. La façade ne garde qu'imports, ré-exports, `DependancesSeanceService`, la file `enSerie`, `creerSeanceService`. **Aucun corps déplacé, aucun appelant modifié, aucune arithmétique : `mutate` inchangé.** | `src/brain/seance/serviceContrat.ts` **(N)** · `src/brain/SeanceService.ts` **(R)** · `src/brain/tests/SeanceService.ajustement-autre.test.ts` **(R)** · `src/brain/components/ChampDureeHHMM.tsx` **(R)** · `src/brain/tests/ChampDureeHHMM.test.tsx` **(R)** | expose : `export type { SeanceService, … } from './seance/serviceContrat'` — **liste de noms exportés identique nom pour nom** ; `creerSeanceService(deps)` inchangée. Preuve : `tsc --noEmit` + `jest` verts, **zéro importateur touché** (61 fichiers). | CA-AUT-3 (service) · CA-AUT-6 (service, retrait) · KR-069 · KR-019/015 |
| **2** | non | `dev-lot` (`autre`) | Retrait dans la ligne + confirmation, CA-FRM-1 au retrait, plancher tenu par test, état vide non régressé. | `features/autre/components/LigneJourAutre.tsx` **(R)** · `…/LigneJourAutre.module.css` **(R)** · `…/EcranTempsAutre.tsx` **(R)** · `…/EcranTempsAutre.module.css` **(R)** · `features/autre/tests/LigneJourAutre.test.tsx` **(R)** · `features/autre/tests/EcranTempsAutre.test.tsx` **(R)** | expose : `ProprietesLigneJourAutre` += `readonly onRetirer: (jour: JourISO) => void` ; bouton rendu **seulement si** `autreImposeMs !== null`, `aria-disabled` + `LIBELLE_REFUS_AUTRE_EN_COURS` si `autreEnCours`. `EcranTempsAutre` porte **un seul** `DialogueConfirmation` (`ton='destructif'`), jour ciblé en état local, verrou `useRef` avant l'`await`, relâché en `finally` (KR-009). consomme, **rien de neuf**. **`LigneBalayable` et `--size-swipe-action` : non consommés.** | CA-AUT-3 (écran) · CA-AUT-6 au **retrait** · CA-FRM-1 · CA-LST-7 · KR-009/017 · état vide · **hors** CA-LST-3/4 |
