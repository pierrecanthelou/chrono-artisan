import { useCallback, useEffect, useRef, useState } from 'react'

import type { ModeleService } from '../../../brain/ModeleService'

/**
 * Charge `ModeleService.suggestionsCatalogue()` au montage — le vivier complet
 * du catalogue actif, ordonné par fréquence puis par le reste du catalogue, NON
 * tronqué (CA-CAT-4). C'est l'appelant qui le resserre à la frappe et le
 * plafonne (`resserrerParSaisie`), jamais ce hook.
 *
 * La rangée de pastilles « Les créations les plus courantes » a été RETIRÉE le
 * 2026-08-28 (demande utilisatrice) : ce hook lisait aussi
 * `ModeleService.raccourcisCatalogue(limite)` pour l'alimenter, et ce second
 * appel part avec elle — avec son paramètre `limite` et son résultat
 * `libelles`. Il ne reste qu'une lecture, donc plus rien à synchroniser entre
 * deux sources — et le hook a été renommé dans le même geste (revue tech-lead,
 * constat m4) : `useReferencesFrequentes` annonçait un tri par fréquence qui
 * n'est plus son affaire. Il reste **délibérément dupliqué** avec
 * `features/production/hooks/useSuggestionsReference.ts` (KR-008) : les
 * fusionner traverserait une frontière de feature.
 *
 * Le `monteRef` des itérations précédentes est remplacé par un **compteur de
 * génération** (KR-038) : deux lectures concurrentes (un `rafraichir()`
 * déclenché pendant qu'un chargement précédent est encore en vol) ne peuvent
 * plus écraser un état plus récent — seule la génération la plus haute au
 * moment où sa promesse résout a le droit de poser `setEtat`.
 */

export type ResultatUseVivierCatalogue = {
	readonly chargement: boolean
	/** Vivier complet (`suggestionsCatalogue()`), NON tronqué — filtré à la frappe par l'appelant. */
	readonly vivier: readonly string[]
	rafraichir(): Promise<void>
}

type EtatVivierCatalogue = {
	readonly chargement: boolean
	readonly vivier: readonly string[]
}

export function useVivierCatalogue(modeleService: ModeleService): ResultatUseVivierCatalogue {
	const [etat, setEtat] = useState<EtatVivierCatalogue>({
		chargement: true,
		vivier: [],
	})
	// Compteur de génération (KR-038) : incrémenté à chaque lecture déclenchée,
	// jamais réinitialisé. Une lecture ne pose `setEtat` que si sa génération
	// est toujours la plus récente au moment où elle résout — sinon elle a été
	// dépassée par un `rafraichir()` déclenché entre-temps, et son résultat
	// serait périmé.
	const generationRef = useRef(0)

	const charger = useCallback(async (): Promise<void> => {
		const generation = (generationRef.current += 1)
		// Le `.catch()` vit ICI, à l'intérieur de la génération capturée — sans lui,
		// un rejet laisserait `chargement` bloqué à `true` pour de bon (héritage
		// tech-lead PR chronometre-it4). Retombe sur une liste vide plutôt que de
		// propager : l'Accueil sait déjà afficher le formulaire sans menu.
		const vivier = await modeleService
			.suggestionsCatalogue()
			.catch(() => [] as readonly string[])
		if (generationRef.current !== generation) {
			// Dépassée par un `rafraichir()` déclenché entre-temps (KR-038) : son
			// résultat, plus récent, a déjà remplacé — ou remplacera — cet état.
			return
		}
		setEtat({ chargement: false, vivier })
	}, [modeleService])

	useEffect(() => {
		void charger()
		// Un seul mécanisme pour les deux rôles (KR-038) : le cleanup invalide
		// aussi bien une lecture qui résout après le démontage (l'ancien `monteRef`,
		// couvert ici en repoussant la génération) qu'une lecture en vol quand
		// `modeleService` change — dans les deux cas, `generationRef`
		// avance et la lecture périmée ne pose plus jamais `setEtat`.
		return () => {
			generationRef.current += 1
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
