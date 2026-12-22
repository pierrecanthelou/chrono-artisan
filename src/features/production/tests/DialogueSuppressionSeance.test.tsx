import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { DialogueSuppressionSeance } from '../components/DialogueSuppressionSeance'

/**
 * Tests de composant de `DialogueSuppressionSeance` — itération 4
 * (.claude/raffinage/production-it4.plan.md §7, lot 2). Composant testé en
 * isolation, jamais monté à travers `EcranProduction` (voir
 * `EcranProduction.test.tsx` pour le câblage bout-en-bout).
 *
 * KR-009 : le verrou anti-double-soumission protège contre une double
 * écriture SILENCIEUSE -- `supprimer()` ne rejette pas un second appel par
 * construction. Même patron que `BlocActionsSeance.test.tsx` (cloture).
 */

const ID_SEANCE = 'seance-1'
const REFERENCE = 'vache'

describe('DialogueSuppressionSeance -- le corps nomme l arret du chrono selon le statut (KR-025)', () => {
	it.each(['demarre', 'pause'] as const)(
		'statut %s : le corps nomme explicitement l arret du chronometre',
		(statut) => {
			const service = creerSeanceServiceFactice()

			render(
				<DialogueSuppressionSeance
					idSeance={ID_SEANCE}
					reference={REFERENCE}
					statut={statut}
					ouvert
					seanceService={service}
					onFermer={() => {}}
					onSupprimee={() => {}}
				/>,
			)

			expect(screen.getByText(/chronomètre/i)).toBeInTheDocument()
		},
	)

	it.each(['nouveau', 'termine'] as const)(
		'statut %s : le corps ne mentionne pas le chronometre',
		(statut) => {
			const service = creerSeanceServiceFactice()

			render(
				<DialogueSuppressionSeance
					idSeance={ID_SEANCE}
					reference={REFERENCE}
					statut={statut}
					ouvert
					seanceService={service}
					onFermer={() => {}}
					onSupprimee={() => {}}
				/>,
			)

			expect(screen.queryByText(/chronomètre/i)).not.toBeInTheDocument()
		},
	)
})

describe('DialogueSuppressionSeance -- verrou anti-double-soumission (KR-009)', () => {
	it('deux clics synchrones sur Confirmer n appellent supprimer qu une seule fois', async () => {
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerSeanceServiceFactice({ supprimer: supprimerMock })
		const onSupprimee = jest.fn()

		render(
			<DialogueSuppressionSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				statut="demarre"
				ouvert
				seanceService={service}
				onFermer={() => {}}
				onSupprimee={onSupprimee}
			/>,
		)

		const boutonConfirmer = screen.getByRole('button', { name: 'Supprimer' })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que BlocActionsSeance.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(supprimerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onSupprimee).toHaveBeenCalledTimes(1))
		expect(supprimerMock).toHaveBeenCalledTimes(1)
	})
})

describe('DialogueSuppressionSeance -- Annuler ne supprime rien', () => {
	it('le bouton Annuler appelle onFermer sans jamais appeler supprimer', () => {
		const supprimerMock = jest.fn(async () => {})
		const service = creerSeanceServiceFactice({ supprimer: supprimerMock })
		const onFermer = jest.fn()

		render(
			<DialogueSuppressionSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				statut="termine"
				ouvert
				seanceService={service}
				onFermer={onFermer}
				onSupprimee={() => {}}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

		expect(supprimerMock).not.toHaveBeenCalled()
		expect(onFermer).toHaveBeenCalledTimes(1)
	})
})
