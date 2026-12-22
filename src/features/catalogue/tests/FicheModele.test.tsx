import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Modele } from '../../../brain/ModeleService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { FicheModele } from '../components/FicheModele'

/**
 * Tests de composant de `FicheModele`, itération 3 de `catalogue`
 * (`.claude/raffinage/catalogue-it3.plan.md` §5 lot 2, §7) : les 3 branches
 * d'action (CA-CAT-5), la confirmation (CA-FIN-9, KR-017), et le cas
 * concurrent (`supprimer()` qui lève après un `actionDisponible()` favorable
 * — doc `ModeleService.ts`).
 */

const MODELE: Modele = {
	id: 'm1',
	libelle: 'Vache',
	prixUnitaire: 28,
	prixMajLe: 0,
	creeLe: 0,
	archiveLe: null,
}

const TEXTE_VERROU = 'Cette création a déjà été fabriquée : son nom ne se modifie plus.'

describe('FicheModele -- 3 branches d action (CA-CAT-5)', () => {
	it('action supprimer : 1 bouton Supprimer, pas d Archiver, pas de texte de verrou', () => {
		render(
			<FicheModele
				modele={MODELE}
				action="supprimer"
				modeleService={creerModeleServiceFactice()}
				onRetire={jest.fn()}
			/>,
		)

		expect(screen.getByRole('button', { name: 'Supprimer ce modèle' })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Archiver ce modèle' })).not.toBeInTheDocument()
		expect(screen.queryByText(TEXTE_VERROU)).not.toBeInTheDocument()
	})

	it('action archiver : 1 bouton Archiver, pas de Supprimer, texte de verrou visible', () => {
		render(
			<FicheModele
				modele={MODELE}
				action="archiver"
				modeleService={creerModeleServiceFactice()}
				onRetire={jest.fn()}
			/>,
		)

		expect(screen.getByRole('button', { name: 'Archiver ce modèle' })).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Supprimer ce modèle' }),
		).not.toBeInTheDocument()
		expect(screen.getByText(TEXTE_VERROU)).toBeInTheDocument()
	})

	it('action aucune : aucun bouton', () => {
		render(
			<FicheModele
				modele={MODELE}
				action="aucune"
				modeleService={creerModeleServiceFactice()}
				onRetire={jest.fn()}
			/>,
		)

		expect(
			screen.queryByRole('button', { name: 'Supprimer ce modèle' }),
		).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Archiver ce modèle' })).not.toBeInTheDocument()
		expect(screen.queryByText(TEXTE_VERROU)).not.toBeInTheDocument()
	})

	it('nom et prix en lecture seule, aria-readonly, jamais disabled', () => {
		render(
			<FicheModele
				modele={MODELE}
				action="aucune"
				modeleService={creerModeleServiceFactice()}
				onRetire={jest.fn()}
			/>,
		)

		const champNom = screen.getByRole('textbox', { name: 'Nom de la création' })
		expect(champNom).toHaveValue('Vache')
		expect(champNom).toHaveAttribute('aria-readonly', 'true')
		expect(champNom).not.toBeDisabled()

		const champPrix = screen.getByLabelText('Prix unitaire')
		expect(champPrix).toHaveValue('28,00 €')
		expect(champPrix).toHaveAttribute('aria-readonly', 'true')
		expect(champPrix).not.toBeDisabled()
	})
})

describe('FicheModele -- confirmation (CA-FIN-9, KR-017)', () => {
	it('Supprimer : titre generique, corps nommant la creation, service appele seulement apres confirmation', async () => {
		const utilisateur = userEvent.setup()
		const supprimer = jest.fn(async () => undefined)
		const modeleService = creerModeleServiceFactice({ supprimer })
		const onRetire = jest.fn()

		render(
			<FicheModele
				modele={MODELE}
				action="supprimer"
				modeleService={modeleService}
				onRetire={onRetire}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer ce modèle' }))
		expect(supprimer).not.toHaveBeenCalled()

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer ce modèle ?')
		expect(within(dialogue).getByText('Vache', { exact: false })).toBeInTheDocument()

		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		await waitFor(() => expect(onRetire).toHaveBeenCalledTimes(1))
		expect(supprimer).toHaveBeenCalledWith('m1')
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('Archiver : titre generique, corps nommant la creation, service appele seulement apres confirmation', async () => {
		const utilisateur = userEvent.setup()
		const archiver = jest.fn(async () => MODELE)
		const modeleService = creerModeleServiceFactice({ archiver })
		const onRetire = jest.fn()

		render(
			<FicheModele
				modele={MODELE}
				action="archiver"
				modeleService={modeleService}
				onRetire={onRetire}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Archiver ce modèle' }))
		expect(archiver).not.toHaveBeenCalled()

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Archiver ce modèle ?')
		expect(within(dialogue).getByText('Vache', { exact: false })).toBeInTheDocument()

		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Archiver' }))

		await waitFor(() => expect(onRetire).toHaveBeenCalledTimes(1))
		expect(archiver).toHaveBeenCalledWith('m1')
	})

	it('annuler ferme le dialogue sans appeler le service', async () => {
		const utilisateur = userEvent.setup()
		const supprimer = jest.fn()
		const modeleService = creerModeleServiceFactice({ supprimer })

		render(
			<FicheModele
				modele={MODELE}
				action="supprimer"
				modeleService={modeleService}
				onRetire={jest.fn()}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer ce modèle' }))
		await screen.findByRole('dialog')
		await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(supprimer).not.toHaveBeenCalled()
	})

	it('cas concurrent : supprimer() qui leve ferme quand meme le dialogue et appelle onRetire (pas d ecran casse)', async () => {
		const utilisateur = userEvent.setup()
		const supprimer = jest.fn(() => Promise.reject(new Error('deja fabriquee (course)')))
		const modeleService = creerModeleServiceFactice({ supprimer })
		const onRetire = jest.fn()

		render(
			<FicheModele
				modele={MODELE}
				action="supprimer"
				modeleService={modeleService}
				onRetire={onRetire}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer ce modèle' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		await waitFor(() => expect(onRetire).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		// Le test ne prouve un cas concurrent que si le service a réellement été
		// appelé — sans cette assertion, un service jamais câblé laisserait aussi
		// passer ce test (revue tech-lead catalogue-it3, discipline de test).
		expect(supprimer).toHaveBeenCalledWith('m1')
	})
})
