import { useRef } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'

import styles from './BlocReprendreSeance.module.css'

/**
 * Action « Reprendre » de l'écran de clôture/édition (CA-LST-8, CA-LST-9 —
 * production-it5, corrigé après retour utilisateur : l'affordance vit dans le
 * détail de la séance, jamais sur la ligne de la liste Production). Rendue par
 * `EcranCloture` dans le logement `piedEcran` de `CoquilleEcran` (déplacé
 * depuis `actions` de `FormulaireSeance`, retour utilisateur 2026-08-16 — voir
 * plus bas), pour une séance `pause` (mode `cloture`) OU `termine` (mode
 * `edition`) — jamais pour `demarre` (déjà en cours) ni `nouveau` (branché sur
 * `BlocDemarrageSeance`, qui ne coexiste jamais avec `FormulaireSeance`).
 *
 * `SeanceService.reprendre` accepte les deux statuts, absorbe l'intervalle
 * actif d'une autre séance ou d'« Autre », et réécrit `chrono/seance-courante`
 * (contrat posé au lot contrat de production-it5, inchangé par ce
 * déplacement). Quantité et prix déjà saisis ne sont jamais touchés
 * (CA-LST-9) — déjà garanti par le préremplissage de `useFormulaireSeance`,
 * qui ne dépend pas d'où vient le geste de reprise.
 *
 * `onReprise` est le MÊME rappel qu'`onEnregistree` côté `EcranCloture` — les
 * deux disent « l'écriture a résolu, sors de cet écran » (même précédent que
 * `BlocDemarrageSeance.onDemarree`, production-it3) : l’artisane revient sur
 * Production, dont la liste se rafraîchit au retour (`useRafraichirAuRetour`,
 * KR-026), jamais un troisième rappel qui ferait diverger deux navigations
 * identiques.
 *
 * **Aucun dialogue de confirmation** (raffinage production-it5 §8 désaccord
 * #5, inchangé par ce déplacement) : reprendre n'est ni destructif, ni
 * irréversible, ni une bascule de configuration — même statut que
 * `demarrer()`/`creerEtDemarrer()`.
 *
 * **Contour vert doux, jamais l'aplat primaire** (retour utilisateur —
 * d'abord neutre à sa pose, puis recoloré 2026-08-16) : même registre visuel
 * qu'Archiver (`BlocActionsSeance` → `BoutonActionDangereuse`, ton `primaire`
 * — contour `--color-primary`, fond `--color-surface`, texte
 * `--color-primary`) — reprendre n'est pas le CTA de l'écran, la garde nommée
 * du formulaire (CA-FRM-1) garde seule ce registre ; c'est un contour, jamais
 * un aplat plein. `BoutonActionDangereuse` lui-même n'est pas réutilisé ici
 * (il impose un dialogue de confirmation) : seul son DESSIN est repris,
 * dupliqué dans `BlocReprendreSeance.module.css`.
 *
 * Verrou anti-double-tap (KR-009) : `useRef<boolean>`, posé AVANT l'`await`,
 * relâché dans le `finally` — même patron que `BlocDemarrageSeance` et
 * `useFormulaireSeance.soumettre`.
 */

export type ProprietesBlocReprendreSeance = {
	readonly idSeance: string
	readonly seanceService: SeanceService
	/** Appelé après résolution de `reprendre()` — navigation après persistance (CLAUDE.md), même rappel qu'`onEnregistree`. */
	readonly onReprise: () => void
}

/** Texte exact du bouton. */
const LIBELLE_REPRENDRE = 'Reprendre cette séance'

/** Tracé de lecture — identique à `ActiveSessionCard`/`BlocDemarrageSeance` (motif « lecture/reprise » déjà établi). */
const TRACE_LECTURE = 'M6 3l14 9-14 9z'

function IconeLecture() {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d={TRACE_LECTURE} />
		</svg>
	)
}

export function BlocReprendreSeance({
	idSeance,
	seanceService,
	onReprise,
}: ProprietesBlocReprendreSeance) {
	const soumissionEnCoursRef = useRef(false)

	async function soumettre(): Promise<void> {
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await seanceService.reprendre(idSeance)
			onReprise()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleReprendre(): void {
		soumettre().catch(() => {
			// Écriture atomique (`ecrireAtomiquement`) : un rejet ne laisse rien à
			// moitié posé. Aucun état d'erreur dédié (même arbitrage que
			// `BlocDemarrageSeance.handleDemarrer`) ; le `.catch()` évite une
			// rejection non gérée.
		})
	}

	return (
		<button type="button" className={styles.bouton} onClick={handleReprendre}>
			<IconeLecture />
			<span>{LIBELLE_REPRENDRE}</span>
		</button>
	)
}
