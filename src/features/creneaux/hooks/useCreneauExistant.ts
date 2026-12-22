import { useCallback, useEffect, useRef, useState } from 'react'

import type { Creneau, CreneauService } from '../../../brain/CreneauService'

/**
 * Charge un créneau existant par identifiant (CA-FRM-4 volet écran) --
 * `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2 -- calque de
 * `useModeleExistant.ts` (catalogue-it3.plan.md §5 lot 2) : lecture au
 * montage, `monteRef` pour ignorer une résolution qui arrive après
 * démontage, `.catch()` pour ne jamais laisser `chargement` bloqué à `true`.
 *
 * Trois états : `'chargement'` (porte initiale, aucun squelette dédié --
 * précédent `EcranModele.tsx:249-253`) ; `'introuvable'` (`lire(id) === null`,
 * identifiant périmé -- la référence pendante est exposée par
 * `CreneauService`, jamais réparée en silence, CLAUDE.md § Architecture ;
 * c'est `EcranFormulaireCreneau` qui décide, à la vue de cet état, de sortir
 * vers la liste plutôt que d'afficher un formulaire à champs vides) ;
 * `'pret'` avec le créneau lu.
 *
 * Un rejet de `lire` dégrade sur `'introuvable'` -- même traitement qu'une
 * référence pendante. Sans le `.catch()`, un rejet figerait `'chargement'`
 * pour de bon (précédent `useModeleExistant.ts:59-66`).
 *
 * `useSaisieCreneau` reçoit le créneau résolu ICI en paramètre, déjà
 * disponible -- il n'appelle jamais lui-même `lire` (plan §5 lot 2, §8
 * désaccord 3) : ce hook est le seul point d'entrée de la lecture d'édition,
 * et `EcranFormulaireCreneau` ne monte jamais les deux hooks ensemble.
 */

export type EtatCreneauExistant =
	| { readonly statut: 'chargement' }
	| { readonly statut: 'introuvable' }
	| { readonly statut: 'pret'; readonly creneau: Creneau }

const ETAT_INITIAL: EtatCreneauExistant = { statut: 'chargement' }

export function useCreneauExistant(
	creneauService: CreneauService,
	idCreneau: string,
): EtatCreneauExistant {
	const [etat, setEtat] = useState<EtatCreneauExistant>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const creneau = await creneauService.lire(idCreneau)
		if (!monteRef.current) {
			return
		}
		if (creneau === null) {
			setEtat({ statut: 'introuvable' })
			return
		}
		setEtat({ statut: 'pret', creneau })
	}, [creneauService, idCreneau])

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
