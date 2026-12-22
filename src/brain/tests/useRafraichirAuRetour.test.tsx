import { act, renderHook } from '@testing-library/react'

import { useRafraichirAuRetour } from '../hooks/useRafraichirAuRetour'

/**
 * Contrat de `useRafraichirAuRetour` — production-it2.plan.md §7, colonne « 1 ».
 *
 * Les quatre comportements du §4, un test chacun : rien au montage, rien tant que
 * l'écran reste au sommet, un rafraîchissement au passage faux→vrai, un rejet
 * absorbé. Aucun écran réel, aucun service : le hook ne connaît qu'un booléen et
 * une promesse, et c'est précisément ce qui le rend consommable par les deux
 * features qui l'appellent (`chronometre`, `production`) sans qu'elles se voient.
 */

type ProprietesPilote = { readonly auSommet: boolean }

function monterPilote(auSommetInitial: boolean, rafraichir: () => Promise<void>) {
	return renderHook(
		({ auSommet }: ProprietesPilote) => {
			useRafraichirAuRetour(auSommet, rafraichir)
		},
		{ initialProps: { auSommet: auSommetInitial } },
	)
}

describe('useRafraichirAuRetour', () => {
	it('ne declenche rien au montage', () => {
		const rafraichir = jest.fn(async () => {})

		// Monté DÉJÀ au sommet : c'est le cas de l'écran de fond au premier rendu de
		// l'application. Son hook de données a sa propre lecture initiale — un
		// rafraîchissement de plus ici serait une seconde lecture pour rien.
		monterPilote(true, rafraichir)
		expect(rafraichir).not.toHaveBeenCalled()

		// Monté sous une couche déjà poussée : rien non plus, l'écran n'est pas visible.
		monterPilote(false, rafraichir)
		expect(rafraichir).not.toHaveBeenCalled()
	})

	it('ne declenche rien tant que auSommet reste vrai', () => {
		const rafraichir = jest.fn(async () => {})
		const { rerender } = monterPilote(true, rafraichir)

		// Trois rendus de plus, tous au sommet : une saisie au clavier, une bascule
		// d'état local, n'importe quel re-rendu de l'écran visible passe par là.
		rerender({ auSommet: true })
		rerender({ auSommet: true })
		rerender({ auSommet: true })

		expect(rafraichir).not.toHaveBeenCalled()
	})

	it('declenche au passage faux vers vrai, une seule fois par aller-retour', () => {
		const rafraichir = jest.fn(async () => {})
		const { rerender } = monterPilote(false, rafraichir)

		rerender({ auSommet: true })
		expect(rafraichir).toHaveBeenCalledTimes(1)

		// Les rendus suivants, toujours au sommet, ne relisent rien : la transition a
		// été consommée, pas la valeur.
		rerender({ auSommet: true })
		rerender({ auSommet: true })
		expect(rafraichir).toHaveBeenCalledTimes(1)

		// Sortir du sommet ne relit rien non plus — l'écran part se faire masquer.
		rerender({ auSommet: false })
		expect(rafraichir).toHaveBeenCalledTimes(1)

		// Second aller-retour : un rafraîchissement de plus, un seul.
		rerender({ auSommet: true })
		expect(rafraichir).toHaveBeenCalledTimes(2)
	})

	it('un rejet de rafraichir est ignore, ne leve pas et ne laisse aucune rejection non geree', async () => {
		const rejetsNonGeres: unknown[] = []
		const capturer = (raison: unknown): void => {
			rejetsNonGeres.push(raison)
		}
		process.on('unhandledRejection', capturer)

		try {
			const rafraichir = jest.fn(() => Promise.reject(new Error('lecture indisponible')))
			const { rerender } = monterPilote(false, rafraichir)

			// Le retour au sommet déclenche la relecture, qui rejette : rien ne remonte
			// au rendu, la vue garde simplement la donnée qu'elle affichait déjà.
			expect(() => rerender({ auSommet: true })).not.toThrow()
			expect(rafraichir).toHaveBeenCalledTimes(1)

			// Draine la file de micro-tâches PUIS un tour de boucle d'événements :
			// c'est là, et pas avant, que le runtime signale une promesse rejetée
			// restée sans gestionnaire.
			await act(async () => {
				await new Promise((resolve) => {
					setTimeout(resolve, 0)
				})
			})

			expect(rejetsNonGeres).toEqual([])

			// L'écran reste vivant après l'échec : l'aller-retour suivant retente, le
			// hook ne se désarme pas sur un rejet.
			rerender({ auSommet: false })
			rerender({ auSommet: true })
			expect(rafraichir).toHaveBeenCalledTimes(2)

			await act(async () => {
				await new Promise((resolve) => {
					setTimeout(resolve, 0)
				})
			})
			expect(rejetsNonGeres).toEqual([])
		} finally {
			process.off('unhandledRejection', capturer)
		}
	})
})
