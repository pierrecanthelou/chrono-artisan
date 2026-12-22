import { act, renderHook, waitFor } from '@testing-library/react'

import type { ResumeSeance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { useListeSeances } from '../hooks/useListeSeances'

/**
 * Tests du hook `useListeSeances`, itération 1 de `production`
 * (.claude/raffinage/production-it1.plan.md §5 lot 2) — calque de
 * `useDetailSeance` (cloture) : chargement au montage, rejet géré, `rafraichir`.
 * Aucun test nommé au §7 pour ce fichier propre (le contrat du hook, pas un
 * critère produit).
 */

function creerResume(id: string): ResumeSeance {
	return {
		seance: {
			id,
			reference: `creation-${id}`,
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: 0,
		},
		dernierJour: '2026-08-04',
		totalFabricationMs: 0,
	}
}

describe('useListeSeances', () => {
	it('chargement true puis liste vide au montage, sans surcharge', async () => {
		const service = creerSeanceServiceFactice()
		const { result } = renderHook(() => useListeSeances(service))

		expect(result.current.chargement).toBe(true)
		expect(result.current.seances).toEqual([])

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.seances).toEqual([])
	})

	it('charge au montage la liste rendue par listerSeances', async () => {
		const resume = creerResume('s1')
		const service = creerSeanceServiceFactice({
			listerSeances: async () => [resume],
		})
		const { result } = renderHook(() => useListeSeances(service))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.seances).toEqual([resume])
	})

	it('rejet gere : chargement ne reste jamais bloque a true', async () => {
		const service = creerSeanceServiceFactice({
			listerSeances: () => Promise.reject(new Error('lecture indisponible')),
		})
		const { result } = renderHook(() => useListeSeances(service))

		expect(result.current.chargement).toBe(true)
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.seances).toEqual([])
	})

	it('rafraichir relit la persistance', async () => {
		let seances: readonly ResumeSeance[] = []
		const service = creerSeanceServiceFactice({
			listerSeances: async () => seances,
		})
		const { result } = renderHook(() => useListeSeances(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.seances).toEqual([])

		seances = [creerResume('s1')]
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.seances).toEqual(seances)
	})
})
