/**
 * Baril des primitives visuelles de `brain/` — celles qu'une feature consomme.
 *
 * Posé à l'itération 1 de `production`, avec `MenuPrincipal` ; étendu à
 * l'itération 3 aux deux primitives de saisie promues depuis `chronometre`
 * (`ReferenceField`, `ShortcutPill`), qui avaient alors un second consommateur
 * réel (l'écran « Nouvelle séance »), puis à l'itération 4 au geste de balayage
 * (`LigneBalayable`), seul de la liste à naître directement ici. `ShortcutPill`
 * en est SORTIE le 2026-08-28 : les deux rangées de pastilles qui la
 * consommaient ont été retirées à la demande de l'utilisatrice, et une primitive
 * à zéro appelant est une dette, pas une réserve.
 *
 * Itération 1 de `catalogue` : `BoutonValidationGuarde` (promu depuis
 * `features/cloture/`) et `ChampMontant` (promu depuis le corps de
 * `FormulaireSeance.tsx`) rejoignent la liste, chacun avec son second
 * consommateur réel — l'écran Modèle d'objet. Le site d'appel de `cloture` passe
 * par ce baril lui aussi : deux chemins d'import pour un même composant, et rien
 * ne dirait lequel fait foi.
 *
 * Itération 3 de `catalogue` : `BoutonActionDangereuse` (promue depuis le corps de
 * `features/cloture/components/BlocActionsSeance.tsx`) rejoint la liste, sur le même
 * critère — un second consommateur réel, la fiche de modèle du Catalogue. Le site
 * d'appel de `cloture` passe par ce baril lui aussi.
 *
 * Itération 1 de `creneaux` : `ControleSegmente` rejoint la liste, née directement
 * ici comme `LigneBalayable` — le roadmap nomme déjà ses consommateurs suivants
 * (`periodOpts` et `rangeOpts` de CA-STA-2, feature `statistiques`), ce qui est le
 * critère pour poser une primitive en `brain/` dès sa création plutôt qu'après
 * coup.
 *
 * Itération 1 d'`autocompletion-reference` : aucune primitive de plus, mais un
 * LITTÉRAL — `TEXTE_AUCUNE_PROPOSITION`, la ligne « aucune correspondance » du menu
 * d'autocomplétion. `ReferenceField` le publie sans le choisir : c'est l'appelant
 * qui le passe (`texteAucuneProposition`), et il y a deux sites d'appel pour une
 * seule formulation (Accueil en it1, Nouvelle séance en it2). Le ré-exporter ici
 * évite qu'un des deux écrans recopie la phrase et la fasse diverger de l'autre.
 *
 * `CoquilleEcran` et `DialogueConfirmation` s'importent toujours par leur chemin de
 * fichier depuis une douzaine d'endroits, et ce n'est pas un oubli : les faire
 * passer par ici serait une réécriture qui ne tient ni à ce lot ni à cette
 * itération, et un baril à moitié adopté est pire que pas de baril du tout — deux
 * chemins d'import pour le même composant, et rien pour dire lequel fait foi. Celles
 * qui sont ici n'ont, elles, **qu'un** chemin d'import dans tout le dépôt.
 *
 * Itération 2 de `statistiques` : `PastilleCategorie` rejoint la liste, promue
 * depuis `features/vacances/components/` sur la condition que son docbloc
 * d'origine annonçait — un second consommateur réel, la ligne du rapport de
 * période — et non sur une promotion posée d'avance. Le site d'appel de `vacances`
 * passe par ce baril lui aussi : deux chemins d'import pour un même composant, et
 * rien ne dirait lequel fait foi.
 *
 * Itération 1 de `autre` (lot 2, contrat) : `ChampDureeHHMM` rejoint la liste,
 * promue depuis `features/cloture/components/BlocJournees.tsx` — même critère
 * qu'à chaque fois, un second consommateur réel désigné dès le plan (l'écran
 * « Temps « Autre » » du lot 3). Le site d'appel de `cloture` passe par ce
 * baril lui aussi.
 *
 * Aucune logique : ce fichier est hors couverture (`coveragePathIgnorePatterns`,
 * `jest.config.cjs`).
 */

export { BoutonActionDangereuse } from './BoutonActionDangereuse'
export type { ProprietesBoutonActionDangereuse } from './BoutonActionDangereuse'

export { BoutonValidationGuarde } from './BoutonValidationGuarde'
export type { ProprietesBoutonValidationGuarde } from './BoutonValidationGuarde'

export { ChampDureeHHMM } from './ChampDureeHHMM'
export type { ProprietesChampDureeHHMM } from './ChampDureeHHMM'

export { ChampMontant } from './ChampMontant'
export type { ProprietesChampMontant } from './ChampMontant'

export { ControleSegmente } from './ControleSegmente'
export type { OptionSegment, ProprietesControleSegmente } from './ControleSegmente'

export { LigneBalayable } from './LigneBalayable'
export type { ProprietesLigneBalayable } from './LigneBalayable'

export { MenuPrincipal, LIBELLE_FERMER, LIBELLE_MARQUE, LIBELLE_NAVIGATION } from './MenuPrincipal'
export type { EntreeMenu, ProprietesMenuPrincipal } from './MenuPrincipal'

export { PastilleCategorie } from './PastilleCategorie'
export type { ProprietesPastilleCategorie } from './PastilleCategorie'

export { ReferenceField, TEXTE_AUCUNE_PROPOSITION } from './ReferenceField'
export type { ProprietesReferenceField, VarianteReferenceField } from './ReferenceField'
