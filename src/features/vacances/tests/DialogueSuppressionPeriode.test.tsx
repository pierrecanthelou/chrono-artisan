import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'
import { DialogueSuppressionPeriode } from '../components/DialogueSuppressionPeriode'

/**
 * Tests de composant de `DialogueSuppressionPeriode` — itération 3
 * (.claude/raffinage/vacances-it3.plan.md §7, lot 2). Composant testé en
 * isolation, jamais monté à travers `EcranVacances` (voir `EcranVacances.test.tsx`
 * pour le câblage bout-en-bout). Calque `DialogueSuppressionCreneau.test.tsx`.
 *
 * KR-009 : le verrou anti-double-soumission protège contre une double écriture
 * SILENCIEUSE -- `supprimer()` ne rejette pas un second appel par construction.
 *
 * Bouchon LOCAL de `VacancesService` : aucun `brain/tests/vacancesServiceFactice.ts`
 * n'existe -- hors périmètre du lot 2 (`src/brain/tests/**` appartient au lot
 * contrat).
 */

function creerVacancesServiceFactice(surcharges?: Partial<VacancesService>): VacancesService {
	return {
		creer: async () => {
			throw new Error('vacancesServiceFactice -- creer non prevue par ce bouchon')
		},
		lister: async () => [],
		lire: async () => {
			throw new Error('vacancesServiceFactice -- lire non prevue par ce bouchon')
		},
		modifier: async () => {
			throw new Error('vacancesServiceFactice -- modifier non prevue par ce bouchon')
		},
		supprimer: async () => {
			throw new Error('vacancesServiceFactice -- supprimer non prevue par ce bouchon')
		},
		...surcharges,
	}
}

const PERIODE: PeriodeVacances = {
	id: 'p1',
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: "Fermeture de l'atelier",
	creeLe: 0,
}

describe('DialogueSuppressionPeriode -- verrou anti-double-soumission (KR-009)', () => {
	it('deux clics synchrones sur Confirmer n appellent supprimer qu une seule fois', async () => {
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerVacancesServiceFactice({ supprimer: supprimerMock })
		const onSupprime = jest.fn()

		render(
			<DialogueSuppressionPeriode
				periode={PERIODE}
				ouvert
				vacancesService={service}
				onFermer={() => {}}
				onSupprime={onSupprime}
			/>,
		)

		const boutonConfirmer = screen.getByRole('button', { name: 'Supprimer' })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que DialogueSuppressionCreneau.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(supprimerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onSupprime).toHaveBeenCalledTimes(1))
		expect(supprimerMock).toHaveBeenCalledTimes(1)
	})
})

describe('DialogueSuppressionPeriode -- Annuler ne supprime rien', () => {
	it('Annuler appelle onFermer sans jamais appeler supprimer, meme en vol', () => {
		const supprimerMock = jest.fn(async () => {})
		const service = creerVacancesServiceFactice({ supprimer: supprimerMock })
		const onFermer = jest.fn()

		render(
			<DialogueSuppressionPeriode
				periode={PERIODE}
				ouvert
				vacancesService={service}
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
		const service = creerVacancesServiceFactice({ supprimer: supprimerMock })
		const onFermer = jest.fn()
		const onSupprime = jest.fn()

		render(
			<DialogueSuppressionPeriode
				periode={PERIODE}
				ouvert
				vacancesService={service}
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

	it('un clic reel sur le bouton aria-disabled n appelle jamais supprimer', async () => {
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerVacancesServiceFactice({ supprimer: supprimerMock })
		const onSupprime = jest.fn()

		render(
			<DialogueSuppressionPeriode
				periode={PERIODE}
				ouvert
				vacancesService={service}
				onFermer={() => {}}
				onSupprime={onSupprime}
			/>,
		)

		const boutonConfirmer = screen.getByRole('button', { name: 'Supprimer' })
		fireEvent.click(boutonConfirmer)

		// KR-017 : `aria-disabled` reste cliquable en RTL -- clic REEL, verifie
		// l'absence d'un second appel.
		fireEvent.click(boutonConfirmer)
		expect(supprimerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onSupprime).toHaveBeenCalledTimes(1))
	})
})

describe('DialogueSuppressionPeriode -- corps figure', () => {
	it('rend le titre, le corps et le CTA importes de textesPeriode, jamais recomposes', () => {
		const service = creerVacancesServiceFactice()

		render(
			<DialogueSuppressionPeriode
				periode={PERIODE}
				ouvert
				vacancesService={service}
				onFermer={() => {}}
				onSupprime={() => {}}
			/>,
		)

		expect(screen.getByText('Supprimer cette période ?')).toBeInTheDocument()
		expect(screen.getByText("10 → 24 août 2026 — Fermeture de l'atelier.")).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
	})

	it('rend le corps sans motif -- ni tiret ni espace en trop', () => {
		const service = creerVacancesServiceFactice()
		const periodeSansMotif: PeriodeVacances = {
			id: 'p2',
			dateDebut: '2026-12-28',
			dateFin: '2027-01-04',
			motif: '',
			creeLe: 0,
		}

		render(
			<DialogueSuppressionPeriode
				periode={periodeSansMotif}
				ouvert
				vacancesService={service}
				onFermer={() => {}}
				onSupprime={() => {}}
			/>,
		)

		expect(screen.getByText('28 décembre → 4 janvier 2027.')).toBeInTheDocument()
	})
})
