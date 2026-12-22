import { useEffect, useRef, useState } from 'react'

import type { ReglagesService } from '../ReglagesService'
import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'

/**
 * Lit le SMIC horaire de référence **au montage** de l'écran qui l'appelle.
 *
 * Même patron que `useDetailSeance` (cloture) et `useSeanceCourante` (chronometre),
 * précédents de lecture-au-montage : `monteRef` pour ignorer une résolution qui
 * arrive après démontage, et un `.catch()` sur l'appel initial pour ne **jamais**
 * rester bloqué sur `null` — défaut déjà corrigé deux fois ailleurs, pas à
 * redécouvrir ici.
 *
 * Rend un **scalaire nu** (`number | null`), jamais un objet `{ chargement, valeur }`
 * : un objet neuf à chaque rendu est KR-018, et la signature suffit à dire les deux
 * états — `null` ⇒ lecture non résolue, un nombre ⇒ valeur en vigueur.
 *
 * **Aucun `rafraichir`, aucune souscription** (KR-046). « Immédiatement », pour
 * CA-SET-1, se lit « au prochain montage » : Réglages n'est atteignable que depuis
 * l'Accueil, donc l'écran de clôture est dépilé avant, donc remonté à la réouverture.
 * Le jour où un SECOND écran recevrait `onOuvrirMenu`, la parade serait
 * `useRafraichirAuRetour` ou une souscription au service — jamais avant : ce serait
 * de l'abstraction anticipée.
 *
 * L'appelant ne replie **jamais** `null` sur une valeur d'attente (`smicRef ?? 9.4`)
 * : il rend une porte de chargement. Un repli ferait basculer le bandeau du vert au
 * rouge sous les yeux de l’artisane entre deux rendus, et le défaut se déciderait à deux
 * endroits.
 */
export function useSmicReference(reglagesService: ReglagesService): number | null {
	const [smicRefEurParHeure, setSmicRefEurParHeure] = useState<number | null>(null)
	const monteRef = useRef(false)

	useEffect(() => {
		monteRef.current = true
		void reglagesService
			.smicReference()
			.then((valeur) => {
				if (!monteRef.current) {
					return
				}
				setSmicRefEurParHeure(valeur)
			})
			.catch(() => {
				if (!monteRef.current) {
					return
				}
				// Une panne du moteur de stockage retombe sur le défaut du registre —
				// jamais sur `null`, qui laisserait l'écran en chargement pour de bon.
				// La valeur vient de `regles.ts`, épinglée par la table dorée : elle
				// n'est ni recopiée ni redécidée ici.
				setSmicRefEurParHeure(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
			})
		return () => {
			monteRef.current = false
		}
	}, [reglagesService])

	return smicRefEurParHeure
}
