# Dossier de cadrage — `autre`, itération 1

**Tu ne rouvres aucune source citée** : tout est ici, plus `CLAUDE.md`, la skill, et ≤ **6 fichiers de code**. S'il manque quelque chose → `MANQUE — <quoi>`, et tu statues sans.

## 1. La demande

**Démo** — « à la fin de cette itération, l'artisane pose en h:mm le temps « Autre » d'une journée, et le cumul du jour de l'Accueil le porte. »

Squelette vertical, `n = 2` : lot `contrat` seul et en premier, puis lot feature. Le retrait `null` est **livré au contrat et testé unitairement dès ici**, sans interface. L'it2 porte le retrait et son dialogue, les états vides, CA-FRM-1, KR-069, CA-LST-7.

## 2. Les critères — écrits au § 3 bis du doc de critères le 2026-09-02

Précondition du cadrage, tenue avant ce raffinage. Mot pour mot :

- **CA-AUT-1** — Le temps « Autre » d'une journée se pose par un **sélecteur heure:minute**, le même contrôle que CA-FIN-7. La valeur saisie est la **durée totale du jour** (absolue), jamais un écart. Elle **remplace** le cumul mesuré ; l'ajouter là où il n'existait pas est **le même geste**. *QA* — `02:35` sur un jour mesuré à 20 min l'y met à 2 h 35, jamais 2 h 55 ; sur un jour sans aucun « Autre », à 2 h 35. `step=60`, `23:59`.
- **CA-AUT-2** — Un « Autre » ajusté sur une journée portant un créneau **ventile** l'enveloppe, il ne s'y ajoute pas. *QA* — Boutique 9 h–19 h, ajustement 3 h : le total du jour reste 10 h ; le rapport porte 3 h « Autre » et 7 h « Boutique ».
- **CA-AUT-3** — Un ajustement **n'efface aucun** intervalle chronométré ; le retrait rend la valeur mesurée, à la minute. *QA* — Poser puis retirer : total identique à l'initial, `autre/<jour>/*` inchangé clé pour clé.
- **CA-AUT-4** — Tant qu'un ajustement tient sur le jour courant, le cumul de l'Accueil **cesse de se réactualiser** — dérogation nommée à CA-CHR-1 — et reprend au retrait. *QA* — Horloge injectée +5 min sous ajustement : cumul inchangé.
- **CA-AUT-5** — L'écran **nomme l'état** (« ajusté ») plutôt que d'effacer silencieusement le mesuré ; l'Accueil le signale au cumul. *QA* — Jour ajusté : le libellé d'état est présent, jamais une valeur nue indiscernable d'une mesure.
- **CA-AUT-6** — Poser un ajustement sur un jour dont l'« Autre » **tourne** est refusé, au motif nommé, selon CA-FRM-1. *QA* — « Autre » démarré, tenter l'ajustement de son jour : refusé, le libellé nomme le manque, **aucune écriture**.

Existants non régressés : **CA-CHR-1** (cumul = enveloppe, tic 5 min) · **CA-CHR-6** · **CA-FRM-1** (bouton atténué, libellé nommant le premier manque, aucune navigation si la saisie est invalide) · **CA-LST-1/2/6/7** (antichronologique, clic **et** clavier, état vide qui explique, plancher **déclaré** 56 px) · **CA-NAV-2** (six entrées) · **CA-NAV-4/5/8** — leurs QA comptent « 12 écrans » / « 11 secondaires », le 13ᵉ arrive : à corriger **à la livraison** · **CA-TEC-4** · **CA-A11Y-2**.

## 3. KR applicables

- **KR-001 / 003 / 021** — Exclusivité par `chrono/intervalle-actif`, **aucune écriture ici ne la touche** ; écriture atomique ; un ajustement **remplace** le cumul du jour, absolu, jamais un delta.
- **KR-043 / 064** — `rapport.ts` / `temps.ts` entrent à `mutate` **au même commit** que leur changement de signature ; la revue recopie score **et nombre de mutants par fichier**.
- **KR-049 (fermé, à garder fermé)** — Le jour de `ajustement-autre/<jour>` n'est **pas** saisissable : il vient de la ligne d'où l'on ouvre, donc la clé ne se déplace jamais.
- **KR-069 (075 absorbé)** — Borne `23:59` **structurelle** d'un `<input type="time">`. En rendu sur du **persisté**, interroger `estDureeRepresentableEnHHMM` d'abord : **zéro `ErrorBoundary` dans `src/`**, une levée démonte l'arbre (BUG-100). **Jamais de `Math.min`**.
- **KR-070** — L'enveloppe n'est pas observable en terrain réel : un total faux reste **plausible**. Critères **sur la formule**.
- **KR-074 / 076 (nouveaux)** — Un jour ne portant **qu'un** ajustement est absent des jeux construits par `keys()` : il **disparaît du rapport**. Et `autreImposeMs !== null` **ignore** l'en-cours « Autre » : l'additionner ferait retomber le jour de 2 h 05 à 2 h 00 au `fermerAutre`.

## 4. Décisions actées au cadrage (ne pas rejouer)

1. **Espace de clés distinct obligatoire** (veto tech-lead) — `ajustement-autre/<jour>`, deux segments. Un id sous `autre/` donnerait `debut`/`fin` `undefined` dans `periode.ts` et `retrait.ts`, donc `NaN` : faux **et** plausible.
2. **Substitution, jamais une entrée de plus** — une entrée sait ajouter, pas remplacer.
3. **Garde d'écriture (CA-AUT-6) ET règle de lecture retenues ENSEMBLE** — l'artisane peut ajuster à l'arrêt **puis** démarrer « Autre » ; et un intervalle ouvert hier et toujours actif appartient à hier.
4. **Pas de 7ᵉ entrée de menu** (CA-NAV-2 saturé) ni **de saisie dans « Marchés / Boutiques »** (import inter-features ; les lieux ne sont pas des catégories). L'entrée est le **bloc date + cumul de l'Accueil rendu actionnable**.
5. **Seul `ChampDureeHHMM` monte en `brain/components/`** ; **aucun évènement `AppEvents` neuf** ; **pastille et bloc actionnable AU LOT D'IT1** — un cumul figé sans signal est indiscernable d'une panne.

## 5. Question ouverte, à trancher ici

**Profondeur de la liste des journées.** « Les 30 derniers jours » (UX) ne vient d'**aucune** source faisant foi. **Pré-arbitrage à confirmer ou contester** : liste **sans borne**, défilante — CA-LST-1 et CA-NAV-8 la rendent possible **sans valeur à décider**.

## 6. Fichiers probablement touchés

**Contrat** — `persistenceKeys.ts` 18,1 k · `utils/temps.ts` 21,6 k (`SourcesJour` l.178, `totaliserJourMs` l.219) · `utils/rapport.ts` 20,9 k (`SourcesJourVentilables` l.71) · `seance/lectures.ts` 25,0 k (`cumulDuJourImpl` l.341) · `seance/periode.ts` 13,8 k (`sourcesPeriodeImpl` l.198) · `seance/contrats.ts` · `SeanceService.ts` 37,3 k (`enSerie` l.589) · `brain/components/index.ts` · `src/routes.ts` (l.97) · `src/CompositionEcrans.tsx` · **neuf** `ChampDureeHHMM.tsx` (+ CSS). `utils/seaux.ts` n'en **construit pas**.

**Feature** — **neuf** `src/features/autre/**` · `cloture/…/BlocJournees.tsx` **(perd son `<input type="time">`)** · `chronometre/…/BlocCumulJour.tsx` + CSS · `chronometre/…/EcranAccueil.tsx` (`debutEnTete` l.319). Motif : `creneaux/…/EcranCreneaux.tsx` + `LigneCreneau.tsx`.

## 7. Pour l'UX — canonique et tokens

**Aucun `data-screen-label` « Autre »** — douze relevés, aucun pour cette saisie. **Écart assumé** : rendu emprunté au **motif de liste de « Marché / Boutique » (l.409-431)** et au **contrôle h:mm de « Terminer la séance » (l.227-294)** ; bloc date + cumul de l'Accueil **l.177**. Le canonique fait foi sur le **rendu**, jamais sur les **nombres**.

**Tokens — tous existants, aucun neuf.** `--color-data-autre` (#33202a) = **catégorie** ; `--color-secondary` (#ec9f05) = **état**, porteur d'« Autre en cours » (CA-CHR-7), réemployé pour la pastille qui est aussi un état — **ne jamais confondre les deux**. `--size-row-min` 56px, `--size-input` 52px, `--radius-field` 16px ; `--color-flame` = retrait (it2). Un hex littéral en `.ts`/`.tsx` est un défaut.

## 8. Ce que tu rends

Au moins **une objection**. `tech-lead` : annexe = le § lots du plan, en tableau (id, titre, `contrat` ou non, fichiers **exacts et disjoints**, (N)/(R), signature). `ux-designer` : annexe = **textes visibles** + tokens.

**Deux tensions à traiter nommément :**

- l'itération touche **`autre` + `chronometre` + `cloture`**, là où la skill compte un signal de coupe au-delà d'**une** feature hors lot `contrat`. Le cadrage l'a arbitré (l'écran serait inatteignable sans l'Accueil) — ce découpage tient-il ?
- `SourcesJour.intervalleEnCours` ne porte **pas** la catégorie (`{ debut }` seul), là où `SourcesJourVentilables.intervalleEnCours` la porte. KR-076 demande d'ignorer l'en-cours **« Autre »** : où cette distinction se tranche-t-elle sans dupliquer la règle ?
