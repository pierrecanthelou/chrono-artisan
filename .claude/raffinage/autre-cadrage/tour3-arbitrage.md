# Tour 3 — Arbitrage — cadrage `autre`

Comité : `pm-produit`, `tech-lead`, `ux-designer`, `qa`. **8 agents** (4 au tour 1, 4 au tour 2 — les quatre rôles étaient touchés par une objection dans leur domaine, aucun tour 2 sauté). Aucun `ESCALADE` : les deux vetos posés (PM sur la garde jour-actif, Tech Lead sur l'espace de clés) sont **compatibles** et retenus tous les deux.

## Registre des désaccords

| # | Désaccord | Statut | Motif |
|---|---|---|---|
| **A1** | **Modèle de la donnée** — entrée synthétique sous `autre/` contre ajustement absolu par jour | **RETENU : ajustement absolu**, clé `ajustement-autre/<jour>`, valeur `{ dureeTotaleMs }` | Une entrée de plus sait *ajouter*, pas *remplacer* : poser `01:00` sur un jour mesuré à 1 h 40 exigerait de **détruire des intervalles mesurés**. L'intention dit « modifier », donc substitution — calque de CA-FIN-7 / KR-021. |
| **A2** | **Espace de clés** — id réservé sous `autre/` contre préfixe distinct | **RETENU : préfixe distinct.** Veto Tech Lead, non contesté | `periode.ts` et `retrait.ts` font `get<EntreeAutre>` sur **tout** `autre/` : un id réservé y donnerait `debut`/`fin` `undefined`, donc `NaN` propagé par `reduce` et `max` — faux **et plausible** (KR-070). |
| **A3** | **« Une seule valeur autoritaire » (PM) contre « seconde clé » (TL)** | **REJETÉ comme désaccord** — les deux décrivent la même chose | Le PM visait l'invariant de **lecture** (jamais deux totaux divergents), tenu par `autreImposeMs` porté par le type ; le TL parlait de l'**écriture**. Le PM a lui-même écrit « même cible, pas de collision ». |
| **A4** | **Le cumul du jour cesse de tiquer** (C3) — gel, C3-bis, ou bornage aux jours passés | **RETENU : le gel (C3) COMME RÈGLE DE LECTURE, *plus* la garde du PM à l'écriture.** C3-bis **REJETÉ** | Voir « Ce que l'arbitrage a trouvé » ci-dessous : **aucune garde d'écriture ne referme le cas de lecture**, donc C3 doit exister de toute façon. C3-bis est rejeté sur l'argument du Tech Lead : un second écrivain ferait que la valeur cesse d'être « ce que l'artisane a décidé » et que `null` ne rendrait plus la mesure. |
| **A5** | **Garde jour-actif** (PM, veto) | **RETENU** — `ajusterAutreDuJour` refuse un jour dont un intervalle « Autre » est actif | Le geste ne se fait plus dans l'instant où il est le plus trompeur. Domaine PM (valeur pour l'artisane), veto recevable. Ne dispense **pas** de C3 (ci-dessous). |
| **A6** | **Chemin d'accès** — 7ᵉ entrée de menu (PM, tour 2) contre bloc date+cumul de l'Accueil rendu actionnable (UX) | **RETENU : l'entrée par l'Accueil. REJETÉ : la 7ᵉ entrée de menu** | **CA-NAV-2 est un critère** (« Six entrées, dans cet ordre »), et le PM l'avait lui-même déclaré saturé au tour 1 avant de proposer le contraire au tour 2. La solution UX coûte **zéro hauteur** sur un écran à marge nulle et laisse CA-NAV-2 intact. |
| **A7** | **Écran porteur** — « Marchés / Boutiques » | **REJETÉ** | Veto Tech Lead (rendre le formulaire d'`autre` dans l'écran de `creneaux` est un import inter-features) **et** motif PM (« Marchés / Boutiques » nomme des **lieux**, pas des catégories). Écran neuf, hors menu, atteint par une route. |
| **A8** | **Quelle primitive monte en `brain/components/`** — `BlocJournees` (UX) contre le champ seul (TL) | **RETENU : `ChampDureeHHMM` seul.** Désaccord clos par retrait de l'UX au tour 2 | `BlocJournees` porte `LIBELLE_SECTION` (« Journées de travail »), `formaterLabelJour` — feature-local par son propre docbloc — et une liste de `FluxJournee`, type de séance qu'`autre` ne manipule pas. Le monter mettrait un libellé de clôture dans `brain/`. |
| **A9** | **KR-074 et CA-AUT-3** — deux propositions concurrentes sous le même numéro | **RETENU : renumérotation** (table ci-dessous) | La QA et le Tech Lead ont réaffecté le **même** numéro à deux risques différents, et reformulé CA-AUT-3 dans deux sens différents (comportement contre affichage). Ce sont **deux critères distincts**, pas un. |
| **A10** | **Nombre d'itérations** — 4 (PM, tour 1) contre 2 (TL, QA, PM tour 2) | **RETENU : 2 — sous réserve d'une dérogation utilisatrice explicite** | Argument de **dépendance réelle**, pas de préférence : C3 change `SourcesJour`, donc `lectures.ts` et `periode.ts` cessent de compiler ensemble — la ventilation ne peut pas être reportée. Mais **2 < le plancher de 3** de `/cadrer` : le PM refuse de gonfler artificiellement et demande l'arbitrage de l'utilisatrice (précédent : décision 16 du roadmap, `reglages` cadrée à 1). **Porté à la porte humaine.** |
| **A11** | **Le badge « Ajusté » en it1** (UX, réserve de verdict) | **RETENU en it1** | C'est la seule chose qui rende le gel du cumul lisible dès la première démo. Un état figé sans signal est indiscernable d'une panne. |
| **A12** | **Test du retrait `null` dès it1** (QA, réserve de verdict) | **RETENU, dans le lot `contrat`** | `ajusterAutreDuJour(jour, null)` est un chemin du contrat **livré** en it1 ; non testé, c'est un trou de porte de commit — même si son UI n'arrive qu'en it2. |

## Ce que l'arbitrage a trouvé, et qu'aucune note ne dit

**La garde du PM (A5) ne referme pas le cas de lecture, donc C3 (A4) reste nécessaire.** Le PM propose de refuser l'écriture d'un ajustement sur un jour dont l'« Autre » tourne, en déduisant que le gel du cumul n'arrivera jamais. C'est faux dans une séquence banale : l'artisane **pose l'ajustement** sur aujourd'hui alors que rien ne tourne, **puis démarre « Autre »**. La garde est passée, l'ajustement est écrit, et l'intervalle en cours est là — exactement l'état que C3 doit trancher. Un second chemin y mène : un intervalle démarré **hier** et toujours actif appartient à hier (jour du début), et un ajustement posé sur hier le rencontre.

Les deux se cumulent donc, et ne font pas double emploi : **A5 empêche le geste dans l'instant où il trompe**, **C3 dit ce que le total vaut quand l'état survient quand même**. Retenir la garde seule aurait laissé un `Σ` et un `??` se disputer le même nombre, sans règle — le mode de panne exact que KR-070 décrit (un total faux et plausible).

## Critères à créer au doc de critères — avant tout `/raffiner`

Aucun `CA-XXX-n` ne couvre cette feature. Réserve **maintenue par le PM et la QA**, partagée par le Tech Lead.

| Id | Énoncé | Méthode de QA |
|---|---|---|
| **CA-AUT-1** | Le temps « Autre » d'une journée se pose par un **sélecteur heure:minute**, le même contrôle que CA-FIN-7. La valeur saisie est la **durée totale du jour** (absolue), jamais un écart. Elle remplace le cumul mesuré du jour ; l'ajouter là où il n'existait pas est **le même geste**. | Poser `02:35` sur un jour mesuré à 20 min l'y met à 2 h 35, jamais à 2 h 55. Poser `02:35` sur un jour sans aucun « Autre » l'y met à 2 h 35. Le contrôle borne à la minute (`step=60`) et à `23:59`. |
| **CA-AUT-2** | Un « Autre » ajusté sur une journée portant un créneau **ventile** l'enveloppe, il ne s'y ajoute pas (§ 14 pt 14). | Boutique 9h–19h, ajustement « Autre » de 3 h → **le total du jour reste 10 h** ; le rapport porte 3 h en « Autre » et 7 h en « Boutique ». |
| **CA-AUT-3** | Un ajustement **n'efface aucun intervalle chronométré** ; le retrait rend la valeur mesurée, à la minute. | Poser puis retirer → total **identique** à l'initial, `autre/<jour>/*` inchangé clé pour clé. |
| **CA-AUT-4** | Tant qu'un ajustement tient sur le jour courant, le cumul de l'Accueil **cesse de se réactualiser** — dérogation **nommée** à CA-CHR-1 — et reprend au retrait. | Horloge injectée +5 min sous ajustement : cumul inchangé. Retrait : cumul recalculé sur le mesuré. |
| **CA-AUT-5** | L'écran **nomme l'état** (« ajusté ») plutôt que d'effacer silencieusement le temps mesuré ; l'Accueil le signale au cumul du jour. | Jour portant un « Autre » chronométré clos puis ajusté : le libellé d'état est présent, jamais une valeur nue indiscernable d'une mesure. |
| **CA-AUT-6** | Poser un ajustement sur un jour dont l'« Autre » **tourne** est refusé, au motif **nommé**, selon le motif unique de garde-fou CA-FRM-1. | « Autre » démarré, tenter l'ajustement du jour : refusé, le libellé nomme le manque, aucune écriture. |

**Et une correction, dans le même geste** : le § 14 point 13 attribue à **CA-CHR-8** l'ajustement du temps de fabrication jour par jour. C'est **CA-FIN-7**.

## KR — numérotation arbitrée

| Id | Énoncé | Parade constatable |
|---|---|---|
| **KR-074** | Un jour ne portant **qu'un** ajustement (aucun `autre/`, aucune fabrication, aucun créneau) est absent des jeux de jours construits par `keys()` : il **disparaît du rapport, sans erreur**. | Test `periode` : période dont le seul contenu est `ajustement-autre/<jour>` → le jour figure dans `sourcesPeriodeImpl` avec son `autreImposeMs`. |
| **KR-075** | Une durée > `23:59` persistée, rendue sans `estDureeRepresentableEnHHMM`, lève en plein rendu — zéro `ErrorBoundary` dans `src/` (BUG-100). | Test de rendu sur une valeur hors barème : texte de repli + mention, jamais de levée, jamais de `Math.min`. |
| **KR-076** | `autreImposeMs !== null` **ignore** l'intervalle « Autre » en cours : une implémentation qui l'additionnerait ferait retomber le jour de 2 h 05 à 2 h 00 au `fermerAutre`, temps mesuré avalé en silence. | Test de `totaliserJourMs` sur **les deux branches** (`null` / non-`null`) avec un en-cours du même jour ; `temps.ts` déjà au périmètre muté. |

## Contrats `brain/` signés

`PREFIXE_AJUSTEMENT_AUTRE = 'ajustement-autre/'` · `cleAjustementAutre(jour: JourISO): string` · `type AjustementAutre = { readonly dureeTotaleMs: number }` · `SourcesJour += readonly autreImposeMs: number | null` (et son pendant dans `rapport.ts`) · `SeanceService.ajusterAutreDuJour(jour, dureeTotaleMs: number | null): Promise<void>` · `brain/components/ChampDureeHHMM` · une route pour l'écran neuf, `ENTREES_MENU` **inchangé**. **Aucun événement `AppEvents` neuf** — un auditeur unique est une dette.

## Reports

- **`open_questions`** — le palier de version : `autre` avance-t-elle en PATCH seul, comme `vacances` (décision 17), ou mérite-t-elle un palier ? Le PM l'a relevé en `MANQUE` sans le trancher.
- **`open_questions`** — `.claude/raffinage/sauvegarde-cadrage/` existe, non suivi par git : un `/cadrer sauvegarde` a été mené et **jamais validé**, aucune `src/features/sauvegarde/specification.json` n'a été écrite. Le roadmap avertit « ne pas cadrer plusieurs features d'avance » : à trancher avant d'entamer l'une ou l'autre.
