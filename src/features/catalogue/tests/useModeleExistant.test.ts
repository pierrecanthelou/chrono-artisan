import { renderHook, waitFor } from '@testing-library/react'

import type { Modele } from '../../../brain/ModeleService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { useModeleExistant } from '../hooks/useModeleExistant'

/**
 * Tests du hook `useModeleExistant`, itération 3 de `catalogue`
 * (`.claude/raffinage/catalogue-it3.plan.md` §5 lot 2, §7) — même patron que
 * `useDetailSeance` (cloture) : chargement au montage, `modele(id)` ET
 * `actionDisponible(id)` résolues ENSEMBLE, référence pendante, rejet géré.
 * Fichier ajouté au lot 2 en complétion mécanique d'une omission de la liste
 * (le plan §7 nomme ce fichier, la liste du lot ne le cite pas — même
 * précédent que `src/tests/App.test.tsx` en it2, `specification.json` →
 * `implementation.iterations_log[1].deviations_from_plan`).
 */

const MODELE: Modele = {
	id: 'm1',
	libelle: 'Vache',
	prixUnitaire: 28,
	prixMajLe: 0,
	creeLe: 0,
	archiveLe: null,
}

describe('useModeleExistant', () => {
	it('charge au montage le modele ET l action disponible, ensemble', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: async () => MODELE,
			actionDisponible: async () => 'supprimer',
		})

		const { result } = renderHook(() => useModeleExistant(modeleService, 'm1'))
		expect(result.current.statut).toBe('chargement')

		await waitFor(() => expect(result.current.statut).toBe('pret'))
		if (result.current.statut !== 'pret') {
			throw new Error('test setup: statut attendu pret')
		}
		expect(result.current.modele).toEqual(MODELE)
		expect(result.current.action).toBe('supprimer')
	})

	it('id perime (modele introuvable) -> statut introuvable, jamais de fiche a champs vides', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: async () => null,
			actionDisponible: async () => 'aucune',
		})

		const { result } = renderHook(() => useModeleExistant(modeleService, 'perime'))

		await waitFor(() => expect(result.current.statut).toBe('introuvable'))
	})

	it('rejet gere : chargement ne reste jamais bloque a true, degrade sur introuvable', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: () => Promise.reject(new Error('lecture indisponible')),
			actionDisponible: async () => 'aucune',
		})

		const { result } = renderHook(() => useModeleExistant(modeleService, 'm1'))

		expect(result.current.statut).toBe('chargement')
		await waitFor(() => expect(result.current.statut).toBe('introuvable'))
	})
})
