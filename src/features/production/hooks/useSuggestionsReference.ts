import { useCallback, useEffect, useRef, useState } from 'react'

import type { ModeleService } from '../../../brain/ModeleService'

/**
 * Charge `ModeleService.suggestionsCatalogue()` au montage — l'UNION ordonnée
 * du catalogue actif, sans plafond, qui alimente le menu d'autocomplétion.
 * Calqué sur `features/chronometre/hooks/useVivierCatalogue.ts`
 * (`.claude/raffinage/autocompletion-reference-it3.plan.md` §5 lot 1),
 * délibérément **dupliqué**, jamais importé d'une feature à l'autre (KR-008).
 *
 * La rangée de pastilles a été RETIRÉE le 2026-08-28 (demande utilisatrice) :
 * `raccourcisCatalogue(limite)` — l'INTERSECTION stricte qui l'alimentait —
 * part avec elle, ainsi que `limite` et `libelles`. Une seule lecture reste.
 *
 * Compteur de génération (KR-038), pas de `monteRef` : le cleanup
 * `generationRef.current += 1` couvre à la fois une résolution après
 * démontage et un changement de deps — jamais les deux ensemble. Pas de
 * `rafraichir` exposé : la modale se démonte à sa fermeture, ce serait une
 * abstraction à zéro appelant.
 */

export type ResultatUseSuggestionsReference = {
	readonly chargement: boolean
	/** `suggestionsCatalogue()` — UNION, sans plafond, menu. */
	readonly vivier: readonly string[]
}

export function useSuggestionsReference(
	modeleService: ModeleService,
): ResultatUseSuggestionsReference {
	const [etat, setEtat] = useState<ResultatUseSuggestionsReference>({
		chargement: true,
		vivier: [],
	})
	const generationRef = useRef(0)

	const charger = useCallback(async (): Promise<void> => {
		const generation = (generationRef.current += 1)
		// `.catch()` — sans lui, un rejet laisserait `chargement` bloqué à `true`
		// pour de bon. Retombe sur une liste vide plutôt que de propager :
		// l'écran sait déjà se rendre sans correspondance.
		const vivier = await modeleService
			.suggestionsCatalogue()
			.catch(() => [] as readonly string[])
		if (generationRef.current !== generation) {
			// Dépassée par une lecture déclenchée entre-temps (KR-038) : son
			// résultat, plus récent, a déjà remplacé — ou remplacera — cet état.
			return
		}
		setEtat({ chargement: false, vivier })
	}, [modeleService])

	useEffect(() => {
		void charger()
		return () => {
			generationRef.current += 1
		}
	}, [charger])

	return etat
}
