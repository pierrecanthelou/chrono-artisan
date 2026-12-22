import { act, renderHook } from '@testing-library/react'

import type { Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { useDemarrageModele } from '../hooks/useDemarrageModele'

/**
 * Tests du hook `useDemarrageModele`, itération 7 de `catalogue`
 * (`.claude/raffinage/catalogue-it7.plan.md` §5 lot 2, §7) — même patron que
 * `BlocReprendreSeance.test.tsx` (`cloture`), au niveau du hook plutôt que du
 * composant : verrou anti-double-tap (KR-041, KR-009) et rejet géré
 * (KR-024). Service bouchon (`creerSeanceServiceFactice`) : ce fichier porte
 * sur le contrat du HOOK, pas sur celui de `SeanceService.creerEtDemarrer`,
 * éprouvé ailleurs.
 */

const SEANCE: Seance = {
	id: 's-1',
	reference: 'Vache',
	statut: 'demarre',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 1_785_000_000_000,
}

describe('useDemarrageModele', () => {
	it('deux appels dans le meme tick, deux libelles differents : un seul creerEtDemarrer, onDemarree une seule fois apres resolution (KR-041, KR-009)', async () => {
		let resoudre: ((seance: Seance) => void) | undefined
		const creerEtDemarrer = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = resolve
				}),
		)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const onDemarree = jest.fn()

		const { result } = renderHook(() => useDemarrageModele(seanceService, onDemarree))

		// Deux appels synchrones, sans attendre entre les deux (KR-009, meme
		// technique que BlocReprendreSeance.test.tsx) -- deux libelles DIFFERENTS,
		// pour prouver que le verrou porte sur l'appel, jamais sur l'argument.
		act(() => {
			result.current('Vache')
			result.current('Mouton')
		})

		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(creerEtDemarrer).toHaveBeenCalledWith('Vache')
		expect(onDemarree).not.toHaveBeenCalled()

		await act(async () => {
			resoudre?.(SEANCE)
			await Promise.resolve()
		})

		expect(onDemarree).toHaveBeenCalledTimes(1)
		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
	})

	it('creerEtDemarrer rejette : onDemarree jamais appele, aucune rejection non geree, verrou relache pour un appel ulterieur (KR-024)', async () => {
		const creerEtDemarrer = jest
			.fn<Promise<Seance>, [string]>()
			.mockRejectedValueOnce(new Error('panne'))
			.mockResolvedValueOnce(SEANCE)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const onDemarree = jest.fn()

		const { result } = renderHook(() => useDemarrageModele(seanceService, onDemarree))

		await act(async () => {
			result.current('Vache')
			await Promise.resolve()
			await Promise.resolve()
		})

		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(onDemarree).not.toHaveBeenCalled()

		// Verrou relache dans le `finally`, y compris sur rejet : un appel
		// ulterieur repasse.
		await act(async () => {
			result.current('Vache')
			await Promise.resolve()
			await Promise.resolve()
		})

		expect(creerEtDemarrer).toHaveBeenCalledTimes(2)
		expect(onDemarree).toHaveBeenCalledTimes(1)
	})
})
