# Tour 1 — `tech-lead` · `autre` it2

**RISQUE** — La découpe de `SeanceService.ts` promise par it1 n'est pas où le dossier la place. Les corps sont **déjà** dans `brain/seance/*` ; le poids est le **type** `SeanceService` documenté (l. 89-591), pas les méthodes. Sortir « des méthodes » ne rendrait rien et casserait la file. Et de nombreux fichiers importent `brain/SeanceService` : sans re-export à l'identique, le lot contrat happe la moitié du dépôt et collide avec le lot feature.

*(Vérifié par l'orchestrateur : `export type SeanceService` s'étend bien de la l. 89 à la l. 591, soit ~503 lignes sur 800. **61** fichiers, pas 83, contiennent `brain/SeanceService` — `grep -rl "brain/SeanceService" src/`. La conclusion tient.)*

**OBJECTION — la meilleure du tour.** Le `goal` cadre le refus CA-AUT-6 « à la pose ». **Faux** : dans `ajustementAutre.ts`, la garde `autreTourneCeJour` est l. 133-136, **après** le `if (dureeMs !== null)` — elle refuse donc **aussi le retrait**. Un bouton « Retirer » plein alors que le service refuse = clic sans effet + divergence CA-FRM-1. Il doit être atténué au même motif (`LIBELLE_REFUS_AUTRE_EN_COURS`, déjà domicilié dans `LigneJourAutre.tsx` — pas de seconde copie), avec le test de clic réel de KR-017.

*(Vérifié : la garde est bien commune aux deux branches. Objection fondée, et elle change le périmètre.)*

**PROPOSITION** — **Bouton « Retirer » dans la ligne**, rendu seulement si `autreImposeMs !== null`.
- `LigneBalayable` : **non** — la ligne porte un `<input type="time">` dont le pointeur et le focus entrent en concurrence avec le geste (KR-039), et jsdom n'a pas `PointerEvent` (KR-060/062) : CA-LST-3/4 y seraient non tenables. Le doc § 5 nomme quatre listes ; **la cinquième n'hérite pas du balayage**.
- Vidage du champ : **veto** — `ChampDureeHHMM` est une primitive `brain/` partagée avec `cloture` ; sa garde silencieuse est un détail interne que `autre` ne possède pas, et un champ vide est un état de saisie transitoire, indécidable d'un retrait. Action dangereuse : jamais déclenchée par `onChange` sans confirmation.

> **CORRECTION DE FAIT — orchestrateur.** « jsdom n'a pas `PointerEvent` » est **faux ici** : `jest.setup.ts` porte un **shim `PointerEvent`**, et `src/brain/tests/LigneBalayable.test.tsx` compte **19 tests** dont un balayage complet `pointerDown → pointerMove → pointerUp`. La primitive **est** testable. L'argument de concurrence avec l'`<input>` (KR-039/062) reste debout ; l'argument d'outillage tombe. Porté au tour 2.

**Borne `23:59` en persistance : non.** `lectures.ts` l. 374-378 l'a déjà arbitré ; borner effacerait du temps posé (CA-AUT-3) et rendrait le régime 2 de `ChampDureeHHMM` inatteignable — code et test morts. Le lot contrat reste refactor pur, diff de comportement nul. *(Converge avec la QA. Le dossier avait mal posé la question.)*

**Encapsulation** — aucune recherche DOM inter-composants (la ligne remonte `onRetirer(jour)`, l'écran porte le dialogue), aucun texte en double. Textes du dialogue proposés : titre « Retirer l'ajustement ? » · corps « Ce jour retrouvera son temps mesuré. Aucun temps chronométré n'est effacé. » · confirmer « Retirer ». Ne pas y mettre le nombre mesuré : `JourneeAutre` n'expose pas `mesureMs`, l'ajouter ferait un champ requis sur un type lu par des dizaines de fichiers.

> **CORRECTION DE FAIT — orchestrateur.** `JourneeAutre.mesureMs` **existe déjà** (`contrats.ts` l. 172, `readonly mesureMs: number`), livré à it1 précisément pour CA-AUT-3. Aucun champ à ajouter, aucun fichier à toucher : le dialogue **peut** nommer le temps mesuré. Arbitrage rendu à l'UX au tour 2.

**VERDICT** — **recevable sous réserve** : (1) refus du retrait sous « Autre » en cours porté à l'UI ; (2) CA-LST-3/4 déclarés hors périmètre pour cette liste ; (3) dette gabarit `ChampDureeHHMM.module.css` (§ 4.5) **hors périmètre** tant que l'arbitrage utilisatrice manque — si retenue, elle rejoint le lot 1 et perd le « diff nul » pour `cloture`.

## ANNEXE — découpage (§ 5 du plan)

2 lots, listes disjointes, exécution **séquentielle** (lot 1 puis lot 2).

| lot | contrat ? | ouvrier | but | fichiers (N)/(R) | expose / consomme | critères |
|---|---|---|---|---|---|---|
| **1** | **oui** — seul, en premier | `dev-contrat` | Honorer l'engagement d'it1 : `SeanceService.ts` 800 l. → façade. Sort le **type** `SeanceService` (l. 89-591) et ses docblocs, restaure les 3 comprimés. La façade ne garde qu'imports, `DependancesSeanceService`, la file `enSerie` et `creerSeanceService`. Refactor pur : aucun corps déplacé, aucun appelant touché. | `src/brain/seance/contrat.ts` **(N)** · `src/brain/SeanceService.ts` **(R)** | expose : `export type { SeanceService, JourneeAutre, ResultatAjustementAutre, … } from './seance/contrat'` — **liste de noms exportés identique nom pour nom** ; `creerSeanceService(deps): SeanceService` inchangée. Preuve : `tsc --noEmit` + `jest` verts, **aucun importateur modifié**. Aucun champ ajouté à un type partagé → parade `grep -rl` sans objet. | aucun critère produit · KR-019/015 |
| **2** | non | `dev-lot` (`autre`) | Retrait de l'ajustement + confirmation, CA-FRM-1 complet, plancher de ligne, garde KR-069 testée, état vide. | `features/autre/components/LigneJourAutre.tsx` **(R)** · `LigneJourAutre.module.css` **(R)** · `EcranTempsAutre.tsx` **(R)** · `EcranTempsAutre.module.css` **(R)** · `components/DialogueRetraitAjustement.tsx` **(N)** · `tests/LigneJourAutre.test.tsx` **(R)** · `tests/EcranTempsAutre.test.tsx` **(R)** · `tests/DialogueRetraitAjustement.test.tsx` **(N)** | expose : `ProprietesLigneJourAutre` += `readonly onRetirer: (jour: JourISO) => void` ; `DialogueRetraitAjustement({ ouvert, label, onConfirmer, onAnnuler })` — verrou `useRef` avant l'`await`, relâché en `finally` (KR-009), calqué sur `creneaux/DialogueSuppressionCreneau.tsx`. consomme (**rien de neuf**) : `ajusterAutreDuJour(jour, null)` · `JourneeAutre.{autreImposeMs, autreEnCours, retenuMs}` · `LIBELLE_ETAT_AJUSTE` · `DialogueConfirmation`, `BoutonActionDangereuse` · tokens existants. | CA-AUT-3, CA-AUT-6 (pose **et** retrait), CA-FRM-1, CA-LST-7, KR-069, KR-009, KR-017, état vide · **hors** CA-LST-3/4 |
