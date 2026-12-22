import { renderHook, waitFor } from '@testing-library/react'

import type { JourneeAutre } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { useJourneesAutre } from '../hooks/useJourneesAutre'

/**
 * Tests du hook `useJourneesAutre`, itération 1 de `autre`
 * (`.claude/raffinage/autre-it1.plan.md` §5 lot 3) — même patron que
 * `useListeCreneaux` (feature `creneaux`) : chargement au montage, dégradation
 * sur liste vide plutôt que de propager, `rafraichir` = la même fonction de
 * chargement.
 */

const JOURNEE: JourneeAutre = {
	jour: '2026-08-03',
	mesureMs: 20 * 60_000,
	autreImposeMs: null,
	retenuMs: 20 * 60_000,
	autreEnCours: false,
}

describe('useJourneesAutre', () => {
	it('chargement vrai avant resolution, puis les journees rendues par le service, dans son ordre', async () => {
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => [JOURNEE],
		})

		const { result } = renderHook(() => useJourneesAutre(seanceService))
		expect(result.current.chargement).toBe(true)
		expect(result.current.journees).toEqual([])

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.journees).toEqual([JOURNEE])
	})

	it('aucune journee sur l appareil : etat vide, jamais bloque en chargement', async () => {
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => [],
		})

		const { result } = renderHook(() => useJourneesAutre(seanceService))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.journees).toEqual([])
	})

	it('rejet de la lecture initiale : degrade sur liste vide, chargement jamais bloque a true', async () => {
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useJourneesAutre(seanceService))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.journees).toEqual([])
	})

	it('appelle listerJourneesAutre avec l instant de seanceService.maintenant, jamais une horloge propre', async () => {
		let instantRecu: number | null = null
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => 1_785_000_000_000,
			listerJourneesAutre: async (maintenant) => {
				instantRecu = maintenant
				return []
			},
		})

		renderHook(() => useJourneesAutre(seanceService))

		await waitFor(() => expect(instantRecu).toBe(1_785_000_000_000))
	})

	it('rafraichir relit le service et remplace la liste affichee', async () => {
		let journees: readonly JourneeAutre[] = []
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => journees,
		})

		const { result } = renderHook(() => useJourneesAutre(seanceService))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.journees).toEqual([])

		journees = [JOURNEE]
		await result.current.rafraichir()

		await waitFor(() => expect(result.current.journees).toEqual([JOURNEE]))
	})
})
