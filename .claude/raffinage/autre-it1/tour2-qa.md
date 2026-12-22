# Tour 2 — `qa` — `autre` it1

**Réponse nommée — tech-lead, objection 2 (mon domaine). TENUE.** La QA actuelle de CA-AUT-4 code un gel du cumul **entier**, faux dès qu'une séance de fabrication tourne (CA-CHR-1 doit continuer de bouger). Réécriture retenue, à transcrire au § 3 bis :

> **CA-AUT-4** — *QA* — Horloge injectée +5 min, **aucun chronomètre de séance en cours** : cumul du jour inchangé. Horloge injectée +5 min, **une séance de fabrication démarrée sur ce jour** : la part fabrication du cumul continue de se réactualiser (CA-CHR-1) ; seule la part « Autre » reste gelée à sa valeur ajustée.

**Tech-lead, objection 1** — je retiens **un CA-AUT-7 neuf**, pas une ligne sur CA-AUT-3 : le manque porte sur l'**agrégation de période**, pas sur le non-effacement d'intervalle. Mélanger les deux masquerait la vraie surface (`sourcesPeriodeImpl`).

> **CA-AUT-7** — Un jour ne portant **aucun** créneau ni intervalle chronométré mais **un** ajustement « Autre » apparaît dans la période agrégée. *QA* — Jour J sans clé `chrono/*`, `creneau/*` ni `autre/J/*`, seulement `ajustement-autre/J` : `agregerPeriode` sur une période incluant J le compte, `totalAutreMs` = durée ajustée.

## Mes objections de tour 1 — statuées

**(a) KR cités sans test nommé dans le dossier — RETIRÉE sous condition de transcription.** La liste ci-dessous couvre chaque KR du § 3. Condition : elle entre au § 7 du plan **mot pour mot**, sinon elle redevient un veto au tour 3.

**(b) CA-AUT-6 « aucune écriture » non observable par le DOM — RETIRÉE, la donnée exposée suffit.** `definirAjustementAutre` retournant `{ ok: false; motif: 'autre-en-cours' }` place le refus **au niveau contrat**, testable sans rendu ni `ErrorBoundary`. « Aucune écriture » se vérifie sur le mock de persistance, jamais sur le DOM. Le volet visible (« le libellé nomme le manque ») reste un test composant **distinct** : les deux ensemble couvrent CA-AUT-6, **ni l'un ni l'autre seul**.

## KR-074 contre la forme réellement exposée

**Tient.** La 4ᵉ énumération `keys(PREFIXE_AJUSTEMENT_AUTRE)` dans `sourcesPeriodeImpl` est exactement le site que couvre CA-AUT-7 — **même test**, aucun test supplémentaire pour le KR.

## Liste définitive des tests nommés (→ § 7 du plan)

**Par critère**

- **CA-AUT-1** — `SeanceService.test.ts` › `definirAjustementAutre` › `pose 02:35 sur un jour mesure a 20min et remplace par 2h35, jamais 2h55` + `pose 02:35 sur un jour sans autre` ; `ChampDureeHHMM.test.tsx` › `step=60, max 23:59`.
- **CA-AUT-2** — `rapport.test.ts` › `ventilerJourMs` › `boutique 9h-19h avec ajustement 3h : total jour 10h, 3h autre, 7h boutique`.
- **CA-AUT-3** — `SeanceService.test.ts` › `definirAjustementAutre puis retirerAjustementAutre` › `restitue le total mesure a la minute, autre/<jour>/* inchange cle pour cle`.
- **CA-AUT-4** — `lectures.test.ts` › `cumulDuJourImpl sous ajustement Autre` › `sans seance en cours, +5min horloge ne change pas le cumul` + `avec seance en cours, +5min horloge fait avancer la part fabrication`.
- **CA-AUT-5** — `LigneJourneeAutre.test.tsx` › `affiche le libelle Ajuste sur un jour ajuste, jamais une valeur nue` ; `BlocCumulJour.test.tsx` › `affiche la pastille Ajuste quand CumulJour.autreAjuste est vrai`.
- **CA-AUT-6** — `SeanceService.test.ts` › `definirAjustementAutre` › `refuse et n'ecrit rien quand Autre est en cours sur ce jour (motif autre-en-cours)` ; `EcranAutre.test.tsx` › `affiche le libelle de refus nommant le manque, aucune navigation`.
- **CA-AUT-7** — `periode.test.ts` › `sourcesPeriodeImpl` › `un jour uniquement ajuste apparait dans la periode via keys(PREFIXE_AJUSTEMENT_AUTRE)`.

**Par KR**

- **KR-001** — `SeanceService.test.ts` › `definirAjustementAutre` › `n'ecrit jamais chrono/intervalle-actif`.
- **KR-003** — `SeanceService.test.ts` › `definirAjustementAutre` › `serialise les ecritures concurrentes via enSerie`.
- **KR-021** — `SeanceService.test.ts` › `definirAjustementAutre` › `remplace la valeur du jour de facon absolue, jamais un delta`.
- **KR-043/064** — pas un test jest : score de mutation Stryker sur `temps.ts` **+** `rapport.ts` au même commit, score **et nombre de mutants par fichier** recopiés dans la revue d'itération.
- **KR-049** — `ajustementAutre.test.ts` › `cleAjustementAutre` › `leve sur un jour mal forme, garde de cleAutre`.
- **KR-069 (075 absorbé)** — `ChampDureeHHMM.test.tsx` › `estDureeRepresentableEnHHMM appelee avant rendu` › `jour persiste hors bareme (>23:59) affiche le repli texte, jamais Math.min, jamais de levee`.
- **KR-070** — couvert par le test CA-AUT-2 (la **formule** de ventilation, pas l'enveloppe seule).
- **KR-074** — couvert par le test CA-AUT-7 (même site).
- **KR-076** — `temps.test.ts` (périmètre `mutate`) › `autreDuJourMs` › `ignore l'intervalle Autre en cours quand un ajustement est pose` + `compte l'intervalle Autre en cours quand aucun ajustement n'est pose`.

---

*Note de l'orchestrateur : trois libellés de la section « par KR » avaient été regroupés sous KR-001/003 alors qu'ils couvrent trois invariants distincts — séparés ci-dessus (KR-001 = `intervalle-actif` jamais touché, KR-003 = `enSerie`, KR-021 = absolu jamais delta). Le libellé KR-076 a été aligné sur les deux branches demandées au tour 1 (`null` / non-`null`), « sans catégorie » ne nommant pas la bonne condition.*
