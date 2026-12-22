import { useCallback, useEffect, useRef, useState } from 'react'

import type { JourneeAutre, SeanceService } from '../../../brain/SeanceService'

/**
 * Charge `SeanceService.listerJourneesAutre(maintenant)` au montage (CA-LST-1,
 * CA-LST-6) — calque de `useListeCreneaux` (feature `creneaux`) : lecture au
 * montage, `monteRef` pour ignorer une résolution qui arrive après démontage,
 * `.catch()` sur l'appel initial pour ne jamais laisser `chargement` bloqué à
 * `true`.
 *
 * `chargement` distingue « pas encore lu » de « aucune journée sur l'appareil » —
 * sans cette distinction, l'état vide (CA-LST-6) clignoterait sur un appareil qui
 * a des journées, le temps de la première lecture.
 *
 * L'instant vient de `seanceService.maintenant` — le seul légitime (KR-002) : ni
 * `Date.now()`, ni une horloge propre à ce hook, qui ferait diverger l'instant lu
 * de celui que le service utilise déjà pour écrire.
 *
 * Le service rend déjà la liste **triée, antichronologique, sans borne** (D6, plan
 * §4) — ce hook ne trie rien, ne tronque rien : le trier ici referait un travail
 * déjà fait, avec le risque de diverger de l'ordre du service.
 */

export type ResultatUseJourneesAutre = {
	readonly chargement: boolean
	readonly journees: readonly JourneeAutre[]
	rafraichir(): Promise<void>
}

type EtatJourneesAutre = {
	readonly chargement: boolean
	readonly journees: readonly JourneeAutre[]
}

const ETAT_INITIAL: EtatJourneesAutre = { chargement: true, journees: [] }

export function useJourneesAutre(seanceService: SeanceService): ResultatUseJourneesAutre {
	const [etat, setEtat] = useState<EtatJourneesAutre>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const journees = await seanceService.listerJourneesAutre(seanceService.maintenant())
		if (!monteRef.current) {
			return
		}
		setEtat({ chargement: false, journees })
	}, [seanceService])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet de `listerJourneesAutre` laisserait
		// `chargement` bloqué à `true` pour de bon. Retombe sur une liste vide
		// plutôt que de propager : l'écran sait déjà se dégrader vers l'état vide.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setEtat({ chargement: false, journees: [] })
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
