import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import type { Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { BlocDemarrageSeance } from '../components/BlocDemarrageSeance'

/**
 * Tests de composant du corps « séance jamais démarrée » (production-it3.plan.md
 * §7, lot `contrat`) — fermeture de KR-027 côté écran.
 *
 * Le service est un bouchon (`creerSeanceServiceFactice`) : ce fichier porte sur le
 * contrat du COMPOSANT (ce qu'il rend, ce qu'il appelle, ce qu'il n'appelle pas
 * deux fois), pas sur celui de `SeanceService.demarrer`, éprouvé dans
 * `src/brain/tests/demarrageSeance.test.ts`.
 */

const SEANCE_DEMARREE: Seance = {
	id: 'seance-1',
	reference: 'vache',
	statut: 'demarre',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 1_785_000_000_000,
}

const LIBELLE_CTA = 'Enregistrer et démarrer'
const CORPS_AUCUN_TEMPS = "Aucun temps de fabrication enregistré pour l'instant."

describe('BlocDemarrageSeance', () => {
	it('Enregistrer et demarrer appelle demarrer() puis onDemarree', async () => {
		const demarrerMock = jest.fn(async (_id: string) => SEANCE_DEMARREE)
		const service = creerSeanceServiceFactice({ demarrer: demarrerMock })
		const onDemarree = jest.fn()

		render(
			<BlocDemarrageSeance
				idSeance={SEANCE_DEMARREE.id}
				seanceService={service}
				onDemarree={onDemarree}
			/>,
		)

		// L'état vide parle plutôt que de laisser un blanc (CLAUDE.md, états vides).
		expect(screen.getByText(CORPS_AUCUN_TEMPS)).toBeInTheDocument()
		// Jamais le CTA du mode `cloture` : c'est tout l'objet du branchement.
		expect(
			screen.queryByRole('button', { name: 'Enregistrer et terminer' }),
		).not.toBeInTheDocument()

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_CTA }))

		await waitFor(() => expect(onDemarree).toHaveBeenCalledTimes(1))
		expect(demarrerMock).toHaveBeenCalledTimes(1)
		expect(demarrerMock).toHaveBeenCalledWith(SEANCE_DEMARREE.id)
	})

	it('verrou anti-double-tap : deux clics rapides n appellent demarrer qu une fois', async () => {
		let resoudre: (() => void) | undefined
		const demarrerMock = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = () => resolve(SEANCE_DEMARREE)
				}),
		)
		const service = creerSeanceServiceFactice({ demarrer: demarrerMock })
		const onDemarree = jest.fn()

		render(
			<BlocDemarrageSeance
				idSeance={SEANCE_DEMARREE.id}
				seanceService={service}
				onDemarree={onDemarree}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_CTA })
		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre (même
		// technique que `EcranCloture.test.tsx`, KR-009).
		fireEvent.click(bouton)
		fireEvent.click(bouton)

		expect(demarrerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onDemarree).toHaveBeenCalledTimes(1))
		expect(demarrerMock).toHaveBeenCalledTimes(1)
	})

	it('un rejet de demarrer ne navigue pas et laisse le CTA reutilisable', async () => {
		const demarrerMock = jest
			.fn<Promise<Seance>, [string]>()
			.mockRejectedValueOnce(new Error('panne'))
			.mockResolvedValueOnce(SEANCE_DEMARREE)
		const service = creerSeanceServiceFactice({ demarrer: demarrerMock })
		const onDemarree = jest.fn()

		render(
			<BlocDemarrageSeance
				idSeance={SEANCE_DEMARREE.id}
				seanceService={service}
				onDemarree={onDemarree}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_CTA })
		fireEvent.click(bouton)
		await waitFor(() => expect(demarrerMock).toHaveBeenCalledTimes(1))
		expect(onDemarree).not.toHaveBeenCalled()

		// Le verrou est relâché dans le `finally`, y compris sur rejet : sans ça, un
		// échec réseau condamnerait le seul geste de l'écran jusqu'au remontage.
		fireEvent.click(bouton)
		await waitFor(() => expect(onDemarree).toHaveBeenCalledTimes(1))
		expect(demarrerMock).toHaveBeenCalledTimes(2)
	})
})
