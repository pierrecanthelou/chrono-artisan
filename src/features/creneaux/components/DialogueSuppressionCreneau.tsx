import { useRef } from 'react'

import { DialogueConfirmation } from '../../../brain/components/DialogueConfirmation'
import type { Creneau, CreneauService } from '../../../brain/CreneauService'
import {
	CTA_SUPPRESSION_CRENEAU,
	TITRE_SUPPRESSION_CRENEAU,
	corpsSuppressionCreneau,
} from '../utils/textesCreneau'

/**
 * Dialogue de confirmation de suppression d'un créneau (CA-LST-3, CA-LST-4) —
 * déclenché par le bouton révélé de `brain/components/LigneBalayable` dans
 * `EcranCreneaux` (lot 2) **et** par le bouton « Supprimer ce créneau » de la
 * fiche en édition (lot 3, `EcranFormulaireCreneau`). Patron
 * `DialogueSuppressionSeance.tsx` (production) : `DialogueConfirmation` en
 * `ton='destructif'`, verrou anti-double-soumission (KR-009) posé avant l'`await`
 * et relâché en `finally`.
 *
 * **Titre, corps et CTA viennent d'`utils/textesCreneau.ts`, jamais recomposés
 * ici** (plan `creneaux-it3` § 3/§ 5, interdit de lot) — les deux déclencheurs
 * rendent donc, au caractère près, le même dialogue.
 *
 * **Ouverture possédée par l'appelant** (`ouvert`), comme `DialogueConfirmation`
 * lui-même : ce composant ne porte aucun état d'ouverture propre, seulement le
 * verrou de soumission. `onFermer` couvre les trois chemins d'annulation
 * (Annuler, voile, `Escape`, relayés par `DialogueConfirmation.onAnnuler`) ;
 * `onSupprime` n'est appelé qu'après résolution de `creneauService.supprimer` —
 * navigation/rafraîchissement après persistance, à charge de l'appelant.
 *
 * `creneau` est `Creneau | null` : `null` quand aucune suppression n'est en
 * attente. Ses champs ne sont jamais lus dans cet état — `ouvert` vaut alors
 * `false`, et `corpsSuppressionCreneau` n'est appelée que si `creneau` est posé.
 */

export type ProprietesDialogueSuppressionCreneau = {
	readonly creneau: Creneau | null
	readonly ouvert: boolean
	readonly creneauService: CreneauService
	/** Les trois chemins d'annulation (Annuler, voile, Escape) — jamais la suppression elle-même. */
	readonly onFermer: () => void
	/** Appelé une fois `creneauService.supprimer` résolu — jamais avant. */
	readonly onSupprime: () => void
}

export function DialogueSuppressionCreneau({
	creneau,
	ouvert,
	creneauService,
	onFermer,
	onSupprime,
}: ProprietesDialogueSuppressionCreneau) {
	// KR-009 : posé avant l'`await`, relâché dans le `finally` -- patron exact de
	// `DialogueSuppressionSeance.soumettreSupprimer`. Un seul verrou, une seule
	// action possible sur ce dialogue.
	const soumissionEnCoursRef = useRef(false)

	async function soumettreSupprimer(): Promise<void> {
		if (soumissionEnCoursRef.current || creneau === null) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await creneauService.supprimer(creneau.id)
			onSupprime()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleConfirmer(): void {
		soumettreSupprimer().catch(() => {
			// Rejet ignoré ici : l'écriture est atomique (`ecrireAtomiquement`), un
			// échec ne laisse rien à moitié posé. Le dialogue reste ouvert -- même
			// choix que `DialogueSuppressionSeance`.
		})
	}

	function handleAnnuler(): void {
		// Ignoré si une confirmation est déjà en vol -- l'écriture va aboutir quoi
		// qu'il arrive, même garde que `DialogueSuppressionSeance.handleAnnulerDialogue`.
		if (soumissionEnCoursRef.current) {
			return
		}
		onFermer()
	}

	return (
		<DialogueConfirmation
			ouvert={ouvert}
			titre={TITRE_SUPPRESSION_CRENEAU}
			corps={creneau !== null ? corpsSuppressionCreneau(creneau) : ''}
			libelleConfirmer={CTA_SUPPRESSION_CRENEAU}
			ton="destructif"
			onConfirmer={handleConfirmer}
			onAnnuler={handleAnnuler}
		/>
	)
}
