import { useRef } from 'react'

import { DialogueConfirmation } from '../../../brain/components/DialogueConfirmation'
import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'
import {
	CTA_SUPPRESSION_PERIODE,
	TITRE_SUPPRESSION_PERIODE,
	corpsSuppressionPeriode,
} from '../utils/textesPeriode'

/**
 * Dialogue de confirmation de suppression d'une période de vacances (CA-LST-3,
 * CA-LST-4) — déclenché par le bouton révélé de `brain/components/LigneBalayable`
 * dans `EcranVacances` (lot 2) **et** par le bouton « Supprimer cette période » de
 * la fiche en édition (lot 3, `EcranPeriodeVacances`). Calque littéral de
 * `features/creneaux/components/DialogueSuppressionCreneau.tsx` (`creneaux` it3) :
 * `DialogueConfirmation` en `ton='destructif'`, verrou anti-double-soumission
 * (KR-009) posé avant l'`await` et relâché en `finally`.
 *
 * **Titre, corps et CTA viennent de `utils/textesPeriode.ts`, jamais recomposés
 * ici** (plan `vacances-it3` § 3/§ 5, interdit de lot) — les deux déclencheurs
 * rendent donc, au caractère près, le même dialogue.
 *
 * **Ouverture possédée par l'appelant** (`ouvert`), comme `DialogueConfirmation`
 * lui-même : ce composant ne porte aucun état d'ouverture propre, seulement le
 * verrou de soumission. `onFermer` couvre les trois chemins d'annulation
 * (Annuler, voile, `Escape`, relayés par `DialogueConfirmation.onAnnuler`) ;
 * `onSupprime` n'est appelé qu'après résolution de `vacancesService.supprimer` —
 * navigation/rafraîchissement après persistance, à charge de l'appelant.
 *
 * `periode` est `PeriodeVacances | null` : `null` quand aucune suppression n'est
 * en attente. Ses champs ne sont jamais lus dans cet état — `ouvert` vaut alors
 * `false`, et `corpsSuppressionPeriode` n'est appelée que si `periode` est posée.
 */

export type ProprietesDialogueSuppressionPeriode = {
	readonly periode: PeriodeVacances | null
	readonly ouvert: boolean
	readonly vacancesService: VacancesService
	/** Les trois chemins d'annulation (Annuler, voile, Escape) — jamais la suppression elle-même. */
	readonly onFermer: () => void
	/** Appelé une fois `vacancesService.supprimer` résolu — jamais avant. */
	readonly onSupprime: () => void
}

export function DialogueSuppressionPeriode({
	periode,
	ouvert,
	vacancesService,
	onFermer,
	onSupprime,
}: ProprietesDialogueSuppressionPeriode) {
	// KR-009 : posé avant l'`await`, relâché dans le `finally` -- patron exact de
	// `DialogueSuppressionCreneau.soumettreSupprimer`. Un seul verrou, une seule
	// action possible sur ce dialogue.
	const soumissionEnCoursRef = useRef(false)

	async function soumettreSupprimer(): Promise<void> {
		if (soumissionEnCoursRef.current || periode === null) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await vacancesService.supprimer(periode.id)
			onSupprime()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleConfirmer(): void {
		soumettreSupprimer().catch(() => {
			// Rejet ignoré ici : l'écriture est atomique (`ecrireAtomiquement`), un
			// échec ne laisse rien à moitié posé. Le dialogue reste ouvert -- même
			// choix que `DialogueSuppressionCreneau`.
		})
	}

	function handleAnnuler(): void {
		// Ignoré si une confirmation est déjà en vol -- l'écriture va aboutir quoi
		// qu'il arrive, même garde que `DialogueSuppressionCreneau.handleAnnuler`.
		if (soumissionEnCoursRef.current) {
			return
		}
		onFermer()
	}

	return (
		<DialogueConfirmation
			ouvert={ouvert}
			titre={TITRE_SUPPRESSION_PERIODE}
			corps={periode !== null ? corpsSuppressionPeriode(periode) : ''}
			libelleConfirmer={CTA_SUPPRESSION_PERIODE}
			ton="destructif"
			onConfirmer={handleConfirmer}
			onAnnuler={handleAnnuler}
		/>
	)
}
