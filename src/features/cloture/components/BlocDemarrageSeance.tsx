import { useRef } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'

import styles from './BlocDemarrageSeance.module.css'

/**
 * Corps de l'écran de clôture quand la séance ouverte n'a **jamais été démarrée**
 * (statut `nouveau`) — production-it3.plan.md §3, fermeture de KR-027.
 *
 * Ce n'est pas un écran de plus : c'est un branchement du même `EcranCloture`,
 * décidé **avant** le calcul de `mode` et rendu à la place de `FormulaireSeance`.
 * `ModeSaisieSeance` reste à deux valeurs (`cloture`, `edition`) — une troisième
 * ferait porter à tout le formulaire de saisie un état où il n'y a ni quantité, ni
 * prix, ni temps à ajuster.
 *
 * Sans ce branchement, une ligne `nouveau` de la liste Production (routée vers cet
 * écran depuis CA-LST-2, it2) présentait un CTA « Enregistrer et terminer » dont la
 * confirmation levait sur `franchir('nouveau', 'terminer')` : le registre ne porte
 * pas cette transition, et la spec consolidée § 1.3 non plus. Un cul-de-sac
 * réellement atteignable, pas une hypothèse.
 *
 * Deux éléments, dans cet ordre : la ligne d'état vide (règle des états vides,
 * CLAUDE.md — jamais un blanc muet là où il n'y a rien à montrer), puis le CTA
 * primaire plein, même patron que le `libelleValider` du mode `cloture`
 * (« Enregistrer et terminer »).
 *
 * **Aucun dialogue de confirmation** : démarrer une séance n'est ni destructif, ni
 * irréversible, ni une bascule de configuration (production-it3.plan.md §2) — même
 * statut que `creerEtDemarrer` sur l'Accueil, qui n'en a jamais eu.
 *
 * Verrou anti-double-tap (KR-009) : `useRef<boolean>`, posé AVANT l'`await`,
 * relâché dans le `finally` — même patron que `BlocActionsSeance` et
 * `useFormulaireSeance.soumettre`. `SeanceService.demarrer` est déjà idempotent
 * côté service (un second appel sur un intervalle qui vise déjà cette séance ne
 * réécrit rien) ; ce verrou évite le second appel inutile et garantit un seul
 * `onDemarree()`.
 *
 * `onDemarree()` est appelé **après** résolution de la persistance (CLAUDE.md), et
 * c'est le même rappel que `onEnregistree` côté `EcranCloture` : la navigation sort
 * de cet écran avant tout re-rendu, donc avant que la séance passée à `demarre` ne
 * puisse se relire en mode `cloture` (même garde que KR-024).
 */

export type ProprietesBlocDemarrageSeance = {
	readonly idSeance: string
	readonly seanceService: SeanceService
	/** Appelé après résolution de `demarrer()` — navigation après persistance (CLAUDE.md). */
	readonly onDemarree: () => void
}

/**
 * Texte exact du corps (production-it3.plan.md §3). Il dit ce qu'il en est plutôt
 * que de laisser un vide : une séance jamais démarrée n'a aucune journée de
 * travail, et la carte « Fabrication » du mode `cloture` n'aurait ici qu'un zéro à
 * montrer.
 */
const CORPS_AUCUN_TEMPS = "Aucun temps de fabrication enregistré pour l'instant."

/** Texte exact du CTA (production-it3.plan.md §3). */
const LIBELLE_DEMARRER = 'Enregistrer et démarrer'

/** Tracé de lecture — identique à celui de l'aplat d'action de l'Accueil. */
const TRACE_LECTURE = 'M6 3l14 9-14 9z'

function IconeLecture() {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d={TRACE_LECTURE} />
		</svg>
	)
}

export function BlocDemarrageSeance({
	idSeance,
	seanceService,
	onDemarree,
}: ProprietesBlocDemarrageSeance) {
	const soumissionEnCoursRef = useRef(false)

	async function soumettre(): Promise<void> {
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await seanceService.demarrer(idSeance)
			onDemarree()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleDemarrer(): void {
		soumettre().catch(() => {
			// L'écriture est atomique (`ecrireAtomiquement`) : un rejet ne laisse rien
			// à moitié posé et la séance reste `nouveau` — l’artisane peut retaper. Aucun
			// état d'erreur dédié à ce chemin (même arbitrage que `handleSoumission`
			// d'`EcranAccueil`) ; le `.catch()` évite une rejection non gérée.
		})
	}

	return (
		<div className={styles.corps}>
			<p className={styles.invite}>{CORPS_AUCUN_TEMPS}</p>
			<button type="button" className={styles.bouton} onClick={handleDemarrer}>
				<IconeLecture />
				<span>{LIBELLE_DEMARRER}</span>
			</button>
		</div>
	)
}
