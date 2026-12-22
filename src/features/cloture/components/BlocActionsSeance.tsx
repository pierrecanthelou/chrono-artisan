import { BoutonActionDangereuse } from '../../../brain/components'
import type { SeanceService } from '../../../brain/SeanceService'

import styles from './BlocActionsSeance.module.css'

/**
 * Deux boutons pleine largeur empilés (Archiver, Supprimer) — visibles
 * seulement en mode édition (CA-FIN-8), composés par `EcranCloture` via le
 * logement `piedEcran` de `CoquilleEcran` (déplacé depuis la prop `actions`
 * de `FormulaireSeance`, retour utilisateur 2026-08-16), jamais rendus par
 * `FormulaireSeance` lui-même (cloture-it5.plan.md §5 lot `ecran-retrait`).
 *
 * Depuis l'itération 3 de `catalogue` (lot 1bis), chaque bouton est une
 * instance de `brain/components/BoutonActionDangereuse` : la coquille
 * bouton + `DialogueConfirmation` + verrou KR-009 a été promue telle quelle,
 * sans `SeanceService` ni sémantique de séance. Ce qui reste ici est ce que
 * cette feature seule sait — l'identifiant, le service, les libellés, les
 * icônes et les textes des deux dialogues.
 *
 * Archiver reste en `ton='primaire'` (aucune perte de donnée, la séance reste
 * comptée dans les rapports/moyennes), Supprimer en `ton='destructif'` (seule
 * action irréversible du lot, cloture-it5.plan.md §8 désaccord 11) — le ton
 * pilote désormais le bouton ET son dialogue ensemble, là où le composant les
 * colorait séparément.
 *
 * **Delta assumé de la promotion** : l'état d'ouverture unique
 * (`'archiver' | 'supprimer' | null`) et le verrou unique deviennent deux
 * paires indépendantes, une par instance. Inoffensif — le dialogue est modal,
 * les deux ne peuvent pas s'ouvrir ensemble, et `onRetiree()` sort de l'écran
 * dès la résolution — mais vérifié explicitement dans
 * `BlocActionsSeance.test.tsx` plutôt que laissé au hasard.
 *
 * `archiver()`/`supprimer()` résolus appellent `onRetiree()` **avant** tout
 * autre effet : c'est ce qui ferme le trou de dérivation `archive→cloture`
 * (KR-024) — l'écran de clôture ne rafraîchit jamais son détail après une
 * résolution, il en sort. L'ordre « dialogue fermé, puis rappel » est tenu par
 * la primitive.
 *
 * Textes exacts (specification.json → design_contract.textes_exacts,
 * cloture-it5.plan.md §3) : les corps des deux dialogues nomment la
 * référence de la séance (CA-FIN-9, critères #2/#3 — « il nomme la
 * référence »), par le même patron de citation `« {reference} » …` déjà
 * établi par `dialogue_supprimer_corps` et par les dialogues Supprimer/
 * Archiver-modèle du canonique (`askDelModel`/`askArchiveModel`,
 * project/Atelier Artisan.dc.html l.1206-1207). Titres et CTA restent ceux
 * déjà figés au cadrage (`dialogue_archiver_titre`/`_cta`,
 * `dialogue_supprimer_titre`/`_cta`) — écart assumé sur `dialogue_archiver_corps`
 * uniquement, documenté dans la revue de ce lot.
 */

export type ProprietesBlocActionsSeance = {
	readonly idSeance: string
	readonly reference: string
	readonly seanceService: SeanceService
	/** Appelé après résolution d'`archiver()`/`supprimer()` — navigation après persistance (CLAUDE.md), avant tout re-rendu (KR-024). */
	readonly onRetiree: () => void
}

const LIBELLE_BOUTON_ARCHIVER = 'Archiver'
const LIBELLE_BOUTON_SUPPRIMER = 'Supprimer'

const TITRE_ARCHIVER = 'Archiver cette séance ?'
const CTA_ARCHIVER = 'Archiver'

const TITRE_SUPPRIMER = 'Supprimer définitivement ?'
const CTA_SUPPRIMER = 'Supprimer'

/**
 * Corps du dialogue Archiver — nomme la référence (CA-FIN-9), même patron de
 * citation que `corpsSupprimer` ci-dessous. Reprend le texte déjà figé
 * (`dialogue_archiver_corps`, « Elle disparaît de la liste des séances
 * terminées mais reste comptée dans les rapports et les moyennes. ») en
 * remplaçant le pronom « Elle » par la référence citée — seule modification,
 * le reste de la phrase est inchangé mot pour mot.
 */
function corpsArchiver(reference: string): string {
	return `« ${reference} » disparaît de la liste des séances terminées mais reste comptée dans les rapports et les moyennes.`
}

/**
 * Corps du dialogue Supprimer — texte exact figé au raffinage de
 * l'itération 5 (cloture-it5.plan.md §3, remplace « À ADAPTER ») : nomme la
 * référence (CA-FIN-9) et dément la perte du temps « Autre » que le texte
 * canonique affirmait à tort (KR-014).
 */
function corpsSupprimer(reference: string): string {
	return `« ${reference} » disparaît, avec les journées de travail rattachées. Le temps « Autre » lié reste compté dans les statistiques.`
}

/** Tracé d'une boîte d'archive — trait `--stroke-icon` posé par le module CSS de la primitive. */
function IconeArchiver() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
			<rect x="3" y="4" width="18" height="4" rx="1" strokeLinejoin="round" />
			<path
				d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path d="M10 13h4" strokeLinecap="round" />
		</svg>
	)
}

/** Tracé d'une corbeille — trait `--stroke-icon` posé par le module CSS de la primitive. */
function IconeSupprimer() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
			<path d="M4 7h16" strokeLinecap="round" />
			<path
				d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path
				d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path d="M10 11v6M14 11v6" strokeLinecap="round" />
		</svg>
	)
}

export function BlocActionsSeance({
	idSeance,
	reference,
	seanceService,
	onRetiree,
}: ProprietesBlocActionsSeance) {
	return (
		<div className={styles.bloc}>
			<BoutonActionDangereuse
				libelle={LIBELLE_BOUTON_ARCHIVER}
				icone={<IconeArchiver />}
				ton="primaire"
				titreDialogue={TITRE_ARCHIVER}
				corpsDialogue={corpsArchiver(reference)}
				libelleConfirmer={CTA_ARCHIVER}
				onConfirmer={async () => {
					await seanceService.archiver(idSeance)
				}}
				onResolu={onRetiree}
			/>
			<BoutonActionDangereuse
				libelle={LIBELLE_BOUTON_SUPPRIMER}
				icone={<IconeSupprimer />}
				ton="destructif"
				titreDialogue={TITRE_SUPPRIMER}
				corpsDialogue={corpsSupprimer(reference)}
				libelleConfirmer={CTA_SUPPRIMER}
				onConfirmer={async () => {
					await seanceService.supprimer(idSeance)
				}}
				onResolu={onRetiree}
			/>
		</div>
	)
}
