import { renderHook, waitFor } from '@testing-library/react'

import type { ModeleService } from '../../../brain/ModeleService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { useSuggestionsReference } from '../hooks/useSuggestionsReference'

/**
 * Itération 3 d'`autocompletion-reference`
 * (.claude/raffinage/autocompletion-reference-it3.plan.md §5/§7 lot 1) : le
 * hook lisait `raccourcisCatalogue(limite)` pour la rangée de pastilles ET
 * `suggestionsCatalogue()` pour le menu, calqué sur
 * `features/chronometre/hooks/useVivierCatalogue.ts` — MOINS `rafraichir`,
 * qui n'existe pas ici (la modale se démonte à sa fermeture).
 *
 * **2026-08-28, demande utilisatrice** : la rangée de pastilles est retirée, et
 * `raccourcisCatalogue` avec elle. Il ne reste qu'une lecture — le vivier — et
 * le hook n'a plus de paramètre `limite`. Le test de concurrence (KR-038) ne
 * peut donc plus déclencher sa seconde génération en changeant `limite` : il la
 * déclenche en changeant l'IDENTITÉ du service, l'autre dépendance de
 * `charger`. Même invariant, autre levier.
 */
describe('useSuggestionsReference', () => {
	it('charge le vivier au montage, forme { chargement, vivier }', async () => {
		const suggestionsCatalogue = jest.fn(async (): Promise<readonly string[]> => [
			'vache',
			'lapin',
			'mobile foret',
			'ours',
		])
		const modeleService = creerModeleServiceFactice({ suggestionsCatalogue })

		const { result } = renderHook(() => useSuggestionsReference(modeleService))

		expect(result.current.chargement).toBe(true)
		expect(result.current.vivier).toEqual([])

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.vivier).toEqual(['vache', 'lapin', 'mobile foret', 'ours'])
		// Sans argument : le vivier n'a AUCUN plafond, c'est l'écran qui le
		// resserre à la frappe (`resserrerParSaisie`).
		expect(suggestionsCatalogue).toHaveBeenCalledWith()
	})

	it('rejet gere : chargement retombe a false, vivier vide', async () => {
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useSuggestionsReference(modeleService))

		expect(result.current.chargement).toBe(true)

		// Sans `.catch()`, cette promesse resterait rejetee sans jamais retomber
		// `chargement` a false -- le hook resterait fige sur la coquille vide, et la
		// rejection resterait non geree (echec de la suite jest).
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.vivier).toEqual([])
	})

	it('aucune mise a jour apres demontage', async () => {
		let resoudre: ((vivier: readonly string[]) => void) | undefined
		const suggestionsCatalogue = jest.fn(
			() =>
				new Promise<readonly string[]>((resolve) => {
					resoudre = resolve
				}),
		)
		const modeleService = creerModeleServiceFactice({ suggestionsCatalogue })

		const { result, unmount } = renderHook(() => useSuggestionsReference(modeleService))

		expect(result.current.chargement).toBe(true)

		unmount()
		// La resolution arrive APRES le demontage : le compteur de generation
		// doit empecher tout `setState` sur un composant deja demonte.
		resoudre?.(['vache'])

		await Promise.resolve()
		await Promise.resolve()

		expect(result.current.chargement).toBe(true)
		expect(result.current.vivier).toEqual([])
	})

	/**
	 * KR-038, compteur de génération : un chargement lent déclenché au montage
	 * qui résout APRÈS un second chargement (déclenché par un changement de
	 * service, plus rapide) ne doit jamais écraser l'état posé par ce second,
	 * plus récent.
	 */
	it('une reponse tardive d une generation abandonnee n ecrase pas l etat courant', async () => {
		let resoudrePremiereLecture: (valeur: readonly string[]) => void = () => {}
		const premiereLecture = new Promise<readonly string[]>((resolve) => {
			resoudrePremiereLecture = resolve
		})

		// DEUX services distincts, jamais un seul reconfiguré : c'est le changement
		// d'IDENTITÉ qui fait avancer la génération, et il doit être visible ici.
		const serviceLent: ModeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => premiereLecture,
		})
		const serviceRapide: ModeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['plus recent'],
		})

		const { result, rerender } = renderHook(
			({ service }: { service: ModeleService }) => useSuggestionsReference(service),
			{ initialProps: { service: serviceLent } },
		)

		rerender({ service: serviceRapide })
		await waitFor(() => expect(result.current.vivier).toEqual(['plus recent']))

		// La première lecture (montage), plus lente, résout maintenant — en
		// dernier sur le fil d'exécution, mais avec la génération la plus
		// ANCIENNE : elle ne doit rien écraser.
		resoudrePremiereLecture(['perime'])
		await Promise.resolve()
		await Promise.resolve()

		expect(result.current.vivier).toEqual(['plus recent'])
		expect(result.current.chargement).toBe(false)
	})
})
