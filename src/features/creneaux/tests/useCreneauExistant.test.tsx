import { renderHook, waitFor } from '@testing-library/react'

import type { Creneau } from '../../../brain/CreneauService'
import { creerCreneauServiceFactice } from '../../../brain/tests/creneauServiceFactice'
import { useCreneauExistant } from '../hooks/useCreneauExistant'

/**
 * Contrat du hook `useCreneauExistant` (CA-FRM-4 volet écran) --
 * `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2, §7 -- calque de
 * `useModeleExistant.test.ts` (catalogue).
 */

const CRENEAU: Creneau = {
	id: 'c1',
	type: 'boutique',
	lieu: 'Marché de Cluny',
	jour: '2026-08-08',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('useCreneauExistant', () => {
	it('appelle lire une seule fois au montage avant que useSaisieCreneau initialise son etat', async () => {
		const lire = jest.fn(async (id: string) => (id === 'c1' ? CRENEAU : null))
		const service = creerCreneauServiceFactice({ lire })

		const { result } = renderHook(() => useCreneauExistant(service, 'c1'))

		// La valeur pré-remplie n'existe pas avant résolution -- rien pour
		// `useSaisieCreneau` à amorcer tant que le statut n'est pas 'pret'.
		expect(result.current.statut).toBe('chargement')

		await waitFor(() => expect(result.current.statut).toBe('pret'))
		if (result.current.statut !== 'pret') {
			throw new Error('test setup: statut attendu pret')
		}
		expect(result.current.creneau).toEqual(CRENEAU)
		expect(lire).toHaveBeenCalledTimes(1)
		expect(lire).toHaveBeenCalledWith('c1')
	})

	it('id perime (creneau introuvable) -> statut introuvable, jamais de formulaire a champs vides', async () => {
		const service = creerCreneauServiceFactice({ lire: async () => null })

		const { result } = renderHook(() => useCreneauExistant(service, 'perime'))

		await waitFor(() => expect(result.current.statut).toBe('introuvable'))
	})

	it('rejet gere : chargement ne reste jamais bloque a true, degrade sur introuvable', async () => {
		const service = creerCreneauServiceFactice({
			lire: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useCreneauExistant(service, 'c1'))

		expect(result.current.statut).toBe('chargement')
		await waitFor(() => expect(result.current.statut).toBe('introuvable'))
	})
})
