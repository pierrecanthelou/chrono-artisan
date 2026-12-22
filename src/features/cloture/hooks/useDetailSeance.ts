import { useCallback, useEffect, useRef, useState } from 'react'

import type { DetailSeance, SeanceService } from '../../../brain/SeanceService'

/**
 * Charge `SeanceService.detailSeance(idSeance)` au montage (CA-FIN-1, CA-FIN-5).
 *
 * Même patron que `useVivierCatalogue`/`useSeanceCourante` (chronometre,
 * précédent de lecture-au-montage) : lecture au montage plutôt qu'un état
 * initialisé une fois, `monteRef` pour ignorer une résolution qui arrive après
 * démontage, `.catch()` sur l'appel initial pour ne jamais laisser `chargement`
 * bloqué à `true` (même défaut que chronometre-it4/it5, déjà corrigé là-bas —
 * pas à redécouvrir ici).
 *
 * `rafraichir` relit la persistance, jamais une valeur locale reconstruite :
 * `SeanceService` reste la seule source de vérité (même motif que
 * `useSeanceCourante.rafraichir`). Non consommé par l'écran de clôture à cette
 * itération (aucune écriture externe ne change le détail pendant la saisie),
 * exposé pour la même raison de contrat que `useSeanceCourante`.
 */

export type ResultatUseDetailSeance = {
	readonly chargement: boolean
	readonly detail: DetailSeance | null
	rafraichir(): Promise<void>
}

type EtatDetailSeance = {
	readonly chargement: boolean
	readonly detail: DetailSeance | null
}

const ETAT_INITIAL: EtatDetailSeance = { chargement: true, detail: null }

export function useDetailSeance(
	seanceService: SeanceService,
	idSeance: string,
): ResultatUseDetailSeance {
	const [etat, setEtat] = useState<EtatDetailSeance>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const detail = await seanceService.detailSeance(idSeance)
		if (!monteRef.current) {
			return
		}
		setEtat({ chargement: false, detail })
	}, [seanceService, idSeance])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet de `detailSeance()` laisserait `chargement`
		// bloqué à `true` pour de bon. Retombe sur `detail: null` plutôt que de
		// propager : l'écran sait déjà se dégrader sur une référence pendante.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setEtat({ chargement: false, detail: null })
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
