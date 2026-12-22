import { useCallback, useEffect, useRef, useState } from 'react'

import type { Creneau, CreneauService } from '../../../brain/CreneauService'

/**
 * Charge `CreneauService.lister()` au montage (CA-LST-1, CA-LST-6) — calque de
 * `useListeSeances` (production) : lecture au montage, `monteRef` pour ignorer
 * une résolution qui arrive après démontage, `.catch()` sur l'appel initial
 * pour ne jamais laisser `chargement` bloqué à `true`.
 *
 * `chargement` distingue « pas encore lu » de « aucun créneau sur
 * l'appareil » — sans cette distinction, l'état vide (CA-LST-6) clignoterait
 * sur un appareil qui a des créneaux, le temps de la première lecture.
 */

export type ResultatUseListeCreneaux = {
	readonly chargement: boolean
	readonly creneaux: readonly Creneau[]
	rafraichir(): Promise<void>
}

type EtatListeCreneaux = {
	readonly chargement: boolean
	readonly creneaux: readonly Creneau[]
}

const ETAT_INITIAL: EtatListeCreneaux = { chargement: true, creneaux: [] }

export function useListeCreneaux(creneauService: CreneauService): ResultatUseListeCreneaux {
	const [etat, setEtat] = useState<EtatListeCreneaux>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const creneaux = await creneauService.lister()
		if (!monteRef.current) {
			return
		}
		setEtat({ chargement: false, creneaux })
	}, [creneauService])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet de `lister()` laisserait `chargement`
		// bloqué à `true` pour de bon. Retombe sur une liste vide plutôt que de
		// propager : l'écran sait déjà se dégrader vers l'état vide.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setEtat({ chargement: false, creneaux: [] })
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
