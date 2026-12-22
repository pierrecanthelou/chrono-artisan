import { useCallback, useEffect, useRef, useState } from 'react'

import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'

/**
 * Charge une période existante par identifiant (CA-FRM-6 volet écran) --
 * `.claude/raffinage/vacances-it2.plan.md` §5 lot 2 -- calque de
 * `useCreneauExistant.ts` (creneaux-it2.plan.md §5 lot 2) : lecture au
 * montage, `monteRef` pour ignorer une résolution qui arrive après
 * démontage, `.catch()` pour ne jamais laisser `chargement` bloqué à `true`.
 *
 * Trois états : `'chargement'` (porte initiale, aucun squelette dédié) ;
 * `'introuvable'` (`lire(id) === null`, identifiant périmé -- la référence
 * pendante est exposée par `VacancesService`, jamais réparée en silence,
 * CLAUDE.md § Architecture ; c'est `EcranPeriodeVacances` qui décide, à la
 * vue de cet état, de sortir vers la liste plutôt que d'afficher un
 * formulaire à champs vides) ; `'pret'` avec la période lue.
 *
 * Un rejet de `lire` dégrade sur `'introuvable'` -- même traitement qu'une
 * référence pendante. Sans le `.catch()`, un rejet figerait `'chargement'`
 * pour de bon.
 *
 * **Non exporté par `index.ts`** (calque `useCreneauExistant`) : ce hook est
 * le seul point d'entrée de la lecture d'édition, jamais monté en même temps
 * que l'état de saisie -- `EcranPeriodeVacances` aiguille au parent.
 */

export type EtatPeriodeExistante =
	| { readonly statut: 'chargement' }
	| { readonly statut: 'introuvable' }
	| { readonly statut: 'pret'; readonly periode: PeriodeVacances }

const ETAT_INITIAL: EtatPeriodeExistante = { statut: 'chargement' }

export function usePeriodeExistante(
	vacancesService: VacancesService,
	idPeriode: string,
): EtatPeriodeExistante {
	const [etat, setEtat] = useState<EtatPeriodeExistante>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const periode = await vacancesService.lire(idPeriode)
		if (!monteRef.current) {
			return
		}
		if (periode === null) {
			setEtat({ statut: 'introuvable' })
			return
		}
		setEtat({ statut: 'pret', periode })
	}, [vacancesService, idPeriode])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` -- sans lui, un rejet laisserait l'état bloqué à
		// `'chargement'` pour de bon. Retombe sur `'introuvable'` plutôt que de
		// propager : l'écran sait déjà se dégrader sur une référence pendante.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setEtat({ statut: 'introuvable' })
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return etat
}
