import { useRef } from 'react'

import { DialogueConfirmation } from '../../../brain/components/DialogueConfirmation'
import type { StatutSeance } from '../../../brain/regles'
import type { SeanceService } from '../../../brain/SeanceService'

/**
 * Dialogue de confirmation de suppression d'une séance (CA-LST-3, CA-LST-4,
 * KR-025) — déclenché par le bouton révélé de `brain/components/LigneBalayable`
 * dans `EcranProduction`, jamais rendu ailleurs. Patron `BlocActionsSeance.tsx`
 * (cloture) : `DialogueConfirmation` en `ton='destructif'`, verrou
 * anti-double-soumission (KR-009) posé avant l'`await` et relâché en `finally`.
 *
 * **Corps dérivé du statut, DANS ce composant** — jamais laissé à l'appelant
 * (contrat de design production-it4.plan.md §3) : une séance `demarre`/`pause`
 * nomme explicitement l'arrêt du chronomètre (KR-025), les deux autres statuts
 * n'en ont pas — aucun chrono actif ne peut viser une séance `nouveau`/`termine`.
 * La sélection porte sur `seance.statut`, jamais sur la présence effective d'un
 * intervalle en base : le dialogue s'affiche avant l'appel service, sur la donnée
 * déjà en main côté vue.
 *
 * **Ouverture possédée par l'appelant** (`ouvert`), comme `DialogueConfirmation`
 * lui-même : ce composant ne porte aucun état d'ouverture propre, seulement le
 * verrou de soumission. `onFermer` couvre les trois chemins d'annulation
 * (Annuler, voile, `Escape`, relayés par `DialogueConfirmation.onAnnuler`) ;
 * `onSupprimee` n'est appelé qu'après résolution de `seanceService.supprimer` —
 * navigation/rafraîchissement après persistance, à charge de l'appelant.
 */

const TITRE_SUPPRIMER = 'Supprimer définitivement ?'
const CTA_SUPPRIMER = 'Supprimer'

/**
 * Statut `nouveau` | `termine` — aucun chrono actif ne peut viser cette séance.
 */
function corpsSupprimerInactif(reference: string): string {
	return `« ${reference} » disparaît, avec les journées de travail rattachées. Le temps « Autre » lié reste compté dans les statistiques.`
}

/**
 * Statut `demarre` | `pause` — KR-025 : le dialogue nomme explicitement l'arrêt
 * du chrono.
 */
function corpsSupprimerActif(reference: string): string {
	return `« ${reference} » disparaît et son chronomètre s'arrête ; les journées de travail rattachées disparaissent avec elle. Le temps « Autre » lié reste compté dans les statistiques.`
}

/**
 * Une seule formulation pour `demarre`+`pause` (« séance en cours »), fidèle à la
 * catégorie déjà posée par CA-LST-3/-4 elles-mêmes (plan §3, désaccord #10).
 */
function corpsSupprimer(reference: string, statut: StatutSeance): string {
	return statut === 'demarre' || statut === 'pause'
		? corpsSupprimerActif(reference)
		: corpsSupprimerInactif(reference)
}

export type ProprietesDialogueSuppressionSeance = {
	readonly idSeance: string
	readonly reference: string
	readonly statut: StatutSeance
	readonly ouvert: boolean
	readonly seanceService: SeanceService
	/** Les trois chemins d'annulation (Annuler, voile, Escape) — jamais la suppression elle-même. */
	readonly onFermer: () => void
	/** Appelé une fois `seanceService.supprimer` résolu — jamais avant. */
	readonly onSupprimee: () => void
}

export function DialogueSuppressionSeance({
	idSeance,
	reference,
	statut,
	ouvert,
	seanceService,
	onFermer,
	onSupprimee,
}: ProprietesDialogueSuppressionSeance) {
	// KR-009 : posé avant l'`await`, relâché dans le `finally` -- patron exact de
	// `BlocActionsSeance.soumettreSupprimer`. Un seul verrou, une seule action
	// possible sur ce dialogue.
	const soumissionEnCoursRef = useRef(false)

	async function soumettreSupprimer(): Promise<void> {
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await seanceService.supprimer(idSeance)
			onSupprimee()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleConfirmer(): void {
		soumettreSupprimer().catch(() => {
			// Rejet ignoré ici : l'écriture est atomique (`ecrireAtomiquement`), un
			// échec ne laisse rien à moitié posé. Le dialogue reste ouvert -- même
			// choix que `BlocActionsSeance`, qui ne construit aucun état d'erreur
			// dédié à cette itération.
		})
	}

	function handleAnnuler(): void {
		// Ignoré si une confirmation est déjà en vol -- l'écriture va aboutir quoi
		// qu'il arrive, même garde que `BlocActionsSeance.handleAnnulerDialogue`.
		if (soumissionEnCoursRef.current) {
			return
		}
		onFermer()
	}

	return (
		<DialogueConfirmation
			ouvert={ouvert}
			titre={TITRE_SUPPRIMER}
			corps={corpsSupprimer(reference, statut)}
			libelleConfirmer={CTA_SUPPRIMER}
			ton="destructif"
			onConfirmer={handleConfirmer}
			onAnnuler={handleAnnuler}
		/>
	)
}
