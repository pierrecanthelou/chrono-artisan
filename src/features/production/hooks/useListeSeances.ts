import { useCallback, useEffect, useRef, useState } from 'react'

import type { ResumeSeance, SeanceService } from '../../../brain/SeanceService'

/**
 * Charge `SeanceService.listerSeances()` au montage (CA-LST-1, CA-LST-6).
 *
 * Calque de `useDetailSeance` (`features/cloture/hooks/useDetailSeance.ts`,
 * `.claude/raffinage/production-it1.plan.md` §5 lot 2) : lecture au montage plutôt
 * qu'un état initialisé une fois, `monteRef` pour ignorer une résolution qui arrive
 * après démontage, `.catch()` sur l'appel initial pour ne jamais laisser
 * `chargement` bloqué à `true`.
 *
 * `chargement` distingue « aucune séance encore lue » de « aucune séance sur
 * l'appareil » : c'est ce qui empêche `EcranProduction` de montrer l'invite de
 * l'état vide avant que la première lecture n'ait résolu (contrat de design §3.E —
 * « pas de flash trompeur sur un compte qui a des séances »).
 */

export type ResultatUseListeSeances = {
	readonly chargement: boolean
	readonly seances: readonly ResumeSeance[]
	rafraichir(): Promise<void>
}

type EtatListeSeances = {
	readonly chargement: boolean
	readonly seances: readonly ResumeSeance[]
}

const ETAT_INITIAL: EtatListeSeances = { chargement: true, seances: [] }

export function useListeSeances(seanceService: SeanceService): ResultatUseListeSeances {
	const [etat, setEtat] = useState<EtatListeSeances>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const seances = await seanceService.listerSeances()
		if (!monteRef.current) {
			return
		}
		setEtat({ chargement: false, seances })
	}, [seanceService])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet de `listerSeances()` laisserait `chargement`
		// bloqué à `true` pour de bon. Retombe sur une liste vide plutôt que de
		// propager : l'écran sait déjà se dégrader vers l'état vide.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setEtat({ chargement: false, seances: [] })
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
