import { act, renderHook, waitFor } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import { creerSeanceService } from '../../../brain/SeanceService'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { type Horloge } from '../../../brain/utils/temps'
import { useDetailSeance } from '../hooks/useDetailSeance'

/**
 * Tests du hook `useDetailSeance`, itération 1 de `cloture`
 * (cloture-it1.plan.md — même patron que `useSeanceCourante`/
 * `useVivierCatalogue` de `chronometre`, aucun test nommé au §7 pour ce
 * fichier propre, couvre le contrat du hook lui-même : chargement au montage,
 * rejet géré, référence inconnue, `rafraichir`).
 */

function creerHorlogePilotee(instantInitial: number): {
	maintenant: Horloge
	avancerDe(ms: number): void
} {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

const T0 = 1_785_000_000_000
const DIX_MINUTES_MS = 10 * 60 * 1000

describe('useDetailSeance', () => {
	it('charge au montage le detail de la seance visee', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)
		const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		const { result } = renderHook(() => useDetailSeance(service, seance.id))

		expect(result.current.chargement).toBe(true)
		expect(result.current.detail).toBeNull()

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.detail?.seance.id).toBe(seance.id)
		expect(result.current.detail?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})

	it('rend detail null pour une reference inconnue, sans lever', async () => {
		const service = creerSeanceServiceFactice()
		const { result } = renderHook(() => useDetailSeance(service, 'introuvable'))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.detail).toBeNull()
	})

	it('rejet gere : chargement ne reste jamais bloque a true', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: () => Promise.reject(new Error('lecture indisponible')),
		})
		const { result } = renderHook(() => useDetailSeance(service, 'seance-1'))

		expect(result.current.chargement).toBe(true)
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.detail).toBeNull()
	})

	it('rafraichir relit la persistance', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)
		const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const seance = await service.creerEtDemarrer('vache')

		const { result } = renderHook(() => useDetailSeance(service, seance.id))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.detail?.totalFabricationMs).toBe(0)

		horloge.avancerDe(DIX_MINUTES_MS)
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.detail?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})
})
