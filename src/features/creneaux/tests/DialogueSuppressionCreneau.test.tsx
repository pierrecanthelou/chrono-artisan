import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import type { Creneau } from '../../../brain/CreneauService'
import { creerCreneauServiceFactice } from '../../../brain/tests/creneauServiceFactice'
import { DialogueSuppressionCreneau } from '../components/DialogueSuppressionCreneau'

/**
 * Tests de composant de `DialogueSuppressionCreneau` — itération 3
 * (.claude/raffinage/creneaux-it3.plan.md §7, lot 2). Composant testé en
 * isolation, jamais monté à travers `EcranCreneaux` (voir
 * `EcranCreneaux.test.tsx` pour le câblage bout-en-bout).
 *
 * KR-009 : le verrou anti-double-soumission protège contre une double écriture
 * SILENCIEUSE -- `supprimer()` ne rejette pas un second appel par construction.
 * Même patron que `DialogueSuppressionSeance.test.tsx` (production).
 */

const CRENEAU: Creneau = {
	id: 'c1',
	type: 'marche',
	lieu: 'Marché de Cluny',
	jour: '2026-08-04',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('DialogueSuppressionCreneau -- verrou anti-double-soumission (KR-009)', () => {
	it('deux clics synchrones sur Confirmer n appellent supprimer qu une seule fois', async () => {
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerCreneauServiceFactice({ supprimer: supprimerMock })
		const onSupprime = jest.fn()

		render(
			<DialogueSuppressionCreneau
				creneau={CRENEAU}
				ouvert
				creneauService={service}
				onFermer={() => {}}
				onSupprime={onSupprime}
			/>,
		)

		const boutonConfirmer = screen.getByRole('button', { name: 'Supprimer' })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que DialogueSuppressionSeance.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(supprimerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onSupprime).toHaveBeenCalledTimes(1))
		expect(supprimerMock).toHaveBeenCalledTimes(1)
	})
})

describe('DialogueSuppressionCreneau -- Annuler ne supprime rien', () => {
	it('Annuler appelle onFermer sans jamais appeler supprimer, meme en vol', () => {
		const supprimerMock = jest.fn(async () => {})
		const service = creerCreneauServiceFactice({ supprimer: supprimerMock })
		const onFermer = jest.fn()

		render(
			<DialogueSuppressionCreneau
				creneau={CRENEAU}
				ouvert
				creneauService={service}
				onFermer={onFermer}
				onSupprime={() => {}}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

		expect(supprimerMock).not.toHaveBeenCalled()
		expect(onFermer).toHaveBeenCalledTimes(1)
	})

	it('Annuler en vol (soumission en cours) est ignore', async () => {
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerCreneauServiceFactice({ supprimer: supprimerMock })
		const onFermer = jest.fn()
		const onSupprime = jest.fn()

		render(
			<DialogueSuppressionCreneau
				creneau={CRENEAU}
				ouvert
				creneauService={service}
				onFermer={onFermer}
				onSupprime={onSupprime}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
		fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

		expect(onFermer).not.toHaveBeenCalled()

		resoudre?.()
		await waitFor(() => expect(onSupprime).toHaveBeenCalledTimes(1))
	})
})

describe('DialogueSuppressionCreneau -- corps figuré', () => {
	it('rend le titre, le corps et le CTA identiques a textesCreneau, jamais recomposes', () => {
		const service = creerCreneauServiceFactice()

		render(
			<DialogueSuppressionCreneau
				creneau={CRENEAU}
				ouvert
				creneauService={service}
				onFermer={() => {}}
				onSupprime={() => {}}
			/>,
		)

		expect(screen.getByText('Supprimer ce créneau ?')).toBeInTheDocument()
		expect(
			screen.getByText(
				'Marché de Cluny du 4 août, 09 h 00 – 19 h 00 (10 h 00) sera retiré du temps de travail compté.',
			),
		).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
	})
})
