import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import type { Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { BlocReprendreSeance } from '../components/BlocReprendreSeance'

/**
 * Tests de composant de `BlocReprendreSeance` (production-it5, corrigé après
 * retour utilisateur — CA-LST-8, CA-LST-9) — même patron que
 * `BlocDemarrageSeance.test.tsx` (composant frère, même famille de bloc
 * action unique dans l'écran de clôture).
 *
 * Le service est un bouchon (`creerSeanceServiceFactice`) : ce fichier porte
 * sur le contrat du COMPOSANT, pas sur celui de `SeanceService.reprendre`,
 * éprouvé dans `src/brain/tests/reprise-terminee.test.ts` et
 * `SeanceService.test.ts`. La présence/absence liée au statut (`pause`/
 * `termine` seuls) vit dans `EcranCloture.test.tsx`, qui seul décide de
 * composer ce bloc.
 */

const SEANCE_EN_PAUSE: Seance = {
	id: 'seance-1',
	reference: 'vache',
	statut: 'pause',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 1_785_000_000_000,
}

const LIBELLE_CTA = 'Reprendre cette séance'

describe('BlocReprendreSeance', () => {
	it('Reprendre cette seance appelle reprendre() puis onReprise', async () => {
		const reprendreMock = jest.fn(async (_id: string) => ({
			...SEANCE_EN_PAUSE,
			statut: 'demarre' as const,
		}))
		const service = creerSeanceServiceFactice({ reprendre: reprendreMock })
		const onReprise = jest.fn()

		render(
			<BlocReprendreSeance
				idSeance={SEANCE_EN_PAUSE.id}
				seanceService={service}
				onReprise={onReprise}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_CTA }))

		await waitFor(() => expect(onReprise).toHaveBeenCalledTimes(1))
		expect(reprendreMock).toHaveBeenCalledTimes(1)
		expect(reprendreMock).toHaveBeenCalledWith(SEANCE_EN_PAUSE.id)
	})

	it('aucun dialogue de confirmation -- reprendre n est ni destructif ni irreversible', async () => {
		const service = creerSeanceServiceFactice({
			reprendre: async (id) => ({ ...SEANCE_EN_PAUSE, id, statut: 'demarre' as const }),
		})

		render(
			<BlocReprendreSeance
				idSeance={SEANCE_EN_PAUSE.id}
				seanceService={service}
				onReprise={() => {}}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_CTA }))
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('verrou anti-double-tap : deux clics rapides n appellent reprendre qu une fois', async () => {
		let resoudre: (() => void) | undefined
		const reprendreMock = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = () => resolve({ ...SEANCE_EN_PAUSE, statut: 'demarre' })
				}),
		)
		const service = creerSeanceServiceFactice({ reprendre: reprendreMock })
		const onReprise = jest.fn()

		render(
			<BlocReprendreSeance
				idSeance={SEANCE_EN_PAUSE.id}
				seanceService={service}
				onReprise={onReprise}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_CTA })
		// Deux clics synchrones, sans `await` entre les deux (KR-009, même
		// technique que BlocDemarrageSeance.test.tsx).
		fireEvent.click(bouton)
		fireEvent.click(bouton)

		expect(reprendreMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onReprise).toHaveBeenCalledTimes(1))
		expect(reprendreMock).toHaveBeenCalledTimes(1)
	})

	it('un rejet de reprendre ne navigue pas et laisse le CTA reutilisable', async () => {
		const reprendreMock = jest
			.fn<Promise<Seance>, [string]>()
			.mockRejectedValueOnce(new Error('panne'))
			.mockResolvedValueOnce({ ...SEANCE_EN_PAUSE, statut: 'demarre' })
		const service = creerSeanceServiceFactice({ reprendre: reprendreMock })
		const onReprise = jest.fn()

		render(
			<BlocReprendreSeance
				idSeance={SEANCE_EN_PAUSE.id}
				seanceService={service}
				onReprise={onReprise}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_CTA })
		fireEvent.click(bouton)
		await waitFor(() => expect(reprendreMock).toHaveBeenCalledTimes(1))
		expect(onReprise).not.toHaveBeenCalled()

		// Le verrou est relâché dans le `finally`, y compris sur rejet.
		fireEvent.click(bouton)
		await waitFor(() => expect(onReprise).toHaveBeenCalledTimes(1))
		expect(reprendreMock).toHaveBeenCalledTimes(2)
	})
})
