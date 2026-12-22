import { useEffect, useState } from 'react'

import type { ModeleService } from '../../../brain/ModeleService'
import type { MoyenneReference, SeanceService } from '../../../brain/SeanceService'
import { fusionnerMoyennes } from '../../../brain/utils/moyennes'

/**
 * Lecture + jointure du temps de fabrication moyen par unité, par référence
 * (§ 1.5 « Moyennes par référence », onglet Moyennes de l'écran Statistiques).
 *
 * Forme calquée sur `useRapportPeriode.ts` (plan d'itération § 5 lot 2, note
 * du TL) : union discriminée à trois variantes, les deux services entiers en
 * paramètres. **Aucune arithmétique ici** (KR-043) : `moyenneParUnite`,
 * `partRelative` et la jointure par `cle` vivent dans `brain/utils/moyennes.ts`
 * (périmètre muté) -- ce hook ne fait que lire les deux services et rendre
 * `fusionnerMoyennes(modeles, groupes)` tel quel.
 *
 * **Liste vide et lecture échouée ne se confondent pas** (BUG-107, raison
 * d'être de la troisième variante) : un rejet de `modeleService.lister()` ou
 * `seanceService.moyennesParReference()` rend `'indisponible'`, jamais une
 * liste vide -- contrairement à `useRapportPeriode`, dont le rapport à zéro
 * EST une vraie mesure d'une vraie période, ce qui n'a pas d'équivalent ici :
 * une lecture qui échoue n'a mesuré ni le catalogue ni les séances.
 *
 * Garde `annule` classique (même motif que `useRapportPeriode`) : protège
 * contre un `setState` après démontage (CLAUDE.md § Timer Safety appliqué à
 * un effet asynchrone) et contre une réponse tardive d'un rendu précédent.
 */

export type EtatMoyennes =
	| { readonly statut: 'chargement' }
	| { readonly statut: 'pret'; readonly moyennes: readonly MoyenneReference[] }
	| { readonly statut: 'indisponible' }

export function useMoyennesReferences(
	seanceService: SeanceService,
	modeleService: ModeleService,
): EtatMoyennes {
	const [etat, setEtat] = useState<EtatMoyennes>({ statut: 'chargement' })

	useEffect(() => {
		let annule = false

		void Promise.all([modeleService.lister(), seanceService.moyennesParReference()])
			.then(([modeles, groupes]) => {
				if (annule) {
					return
				}
				setEtat({ statut: 'pret', moyennes: fusionnerMoyennes(modeles, groupes) })
			})
			.catch(() => {
				if (annule) {
					return
				}
				setEtat({ statut: 'indisponible' })
			})

		return () => {
			annule = true
		}
	}, [seanceService, modeleService])

	return etat
}
