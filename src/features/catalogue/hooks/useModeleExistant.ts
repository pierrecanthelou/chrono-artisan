import { useCallback, useEffect, useRef, useState } from 'react'

import type { ActionModele, Modele, ModeleService } from '../../../brain/ModeleService'

/**
 * Charge un modèle existant du catalogue par identifiant — `modele(id)` et
 * `actionDisponible(id)` en parallèle, au montage (catalogue-it3.plan.md §3/§5
 * lot 2). Même patron que `useDetailSeance` (cloture) : lecture au montage,
 * `monteRef` pour ignorer une résolution qui arrive après démontage,
 * `.catch()` sur l'appel initial pour ne jamais laisser `chargement` bloqué à
 * `true`.
 *
 * Trois états, pas deux : `'chargement'` (porte initiale, aucun squelette
 * dédié — l'écran actuel la couvre) ; `'introuvable'` (`modele(id) === null`,
 * identifiant périmé — la référence pendante est exposée, jamais réparée en
 * silence, CLAUDE.md § Architecture ; c'est `EcranModele` qui décide, à la
 * vue de cet état, de retourner immédiatement au Catalogue plutôt que
 * d'afficher une fiche à champs vides) ; `'pret'` avec le modèle ET l'action
 * de retrait qu'il autorise (`ActionModele`, CA-CAT-5) — les deux lectures
 * résolues ensemble, jamais l'une sans l'autre : un rendu qui n'aurait que le
 * modèle sans savoir quel bouton offrir n'aurait rien à afficher de sûr.
 *
 * Un rejet de l'une ou l'autre lecture dégrade sur `'introuvable'` — même
 * traitement qu'une référence pendante : mieux vaut un retour silencieux au
 * Catalogue qu'une fiche cassée.
 */

export type EtatModeleExistant =
	| { readonly statut: 'chargement' }
	| { readonly statut: 'introuvable' }
	| { readonly statut: 'pret'; readonly modele: Modele; readonly action: ActionModele }

const ETAT_INITIAL: EtatModeleExistant = { statut: 'chargement' }

export function useModeleExistant(
	modeleService: ModeleService,
	idModele: string,
): EtatModeleExistant {
	const [etat, setEtat] = useState<EtatModeleExistant>(ETAT_INITIAL)
	const monteRef = useRef(false)

	const charger = useCallback(async (): Promise<void> => {
		const [modele, action] = await Promise.all([
			modeleService.modele(idModele),
			modeleService.actionDisponible(idModele),
		])
		if (!monteRef.current) {
			return
		}
		if (modele === null) {
			setEtat({ statut: 'introuvable' })
			return
		}
		setEtat({ statut: 'pret', modele, action })
	}, [modeleService, idModele])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet laisserait l'état bloqué à `'chargement'`
		// pour de bon. Retombe sur `'introuvable'` plutôt que de propager : l'écran
		// sait déjà se dégrader sur une référence pendante.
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
