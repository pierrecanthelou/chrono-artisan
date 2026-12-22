import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { SeanceService } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EnTeteSeance } from '../components/EnTeteSeance'

/**
 * Tests de composant de l'en-tete de l'ecran Terminer la seance, iteration 6
 * (cloture-it6.plan.md §7, lot `en-tete-renommage` : T9 a T11) — renommer une
 * seance non terminee depuis l'en-tete (CA-FIN-10).
 *
 * Le service est un bouchon : le contrat d'ecriture est prouve cote `brain/`
 * (`renommageSeance.test.ts`). Ici on prouve l'UI : garde, confirmation, ordre
 * des effets, verrou, rendu du crayon.
 *
 * KR-017 : un bouton `aria-disabled` reste cliquable — chaque test de garde
 * clique reellement. KR-061 : assertions ancrees (`within`).
 */

const LIBELLE_CRAYON = 'Renommer la séance'
const LIBELLE_GARDE = 'Choisis un nom de création'
const TITRE_DIALOGUE = 'Renommer la séance ?'
const LIBELLE_CHAMP = 'Nom de la création'

type MontageOptions = {
	readonly renommer?: SeanceService['renommer']
	readonly onRenommee?: () => Promise<void>
}

function monter({ renommer, onRenommee }: MontageOptions = {}) {
	const renommerMock = jest.fn(renommer ?? (async () => {}))
	const onRenommeeMock = jest.fn(onRenommee ?? (async () => {}))
	const service = creerSeanceServiceFactice({ renommer: renommerMock })
	const rendu = render(
		<EnTeteSeance
			reference="vache"
			sousTitre="Terminer la séance"
			renommage={{ idSeance: 'seance-1', seanceService: service, onRenommee: onRenommeeMock }}
		/>,
	)
	return { ...rendu, renommerMock, onRenommeeMock }
}

async function ouvrirEdition(utilisateur: ReturnType<typeof userEvent.setup>) {
	await utilisateur.click(screen.getByRole('button', { name: LIBELLE_CRAYON }))
	return screen.getByLabelText(LIBELLE_CHAMP)
}

async function saisir(
	utilisateur: ReturnType<typeof userEvent.setup>,
	champ: HTMLElement,
	texte: string,
) {
	await utilisateur.clear(champ)
	if (texte !== '') {
		await utilisateur.type(champ, texte)
	}
}

describe('EnTeteSeance -- renommer, nom vide (CA-FRM-1, KR-017)', () => {
	it('renommer vide clic reel : 0 appel, message affiche, champ aria-invalid, aucun dialogue', async () => {
		const utilisateur = userEvent.setup()
		const { renommerMock, onRenommeeMock } = monter()

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, '   ')

		const bouton = screen.getByRole('button', { name: LIBELLE_GARDE })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		expect(champ).not.toHaveAttribute('aria-invalid')

		await utilisateur.click(bouton)

		expect(renommerMock).not.toHaveBeenCalled()
		expect(onRenommeeMock).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(champ).toHaveAttribute('aria-invalid', 'true')
		const idDescription = champ.getAttribute('aria-describedby')
		expect(document.getElementById(idDescription ?? '')).toHaveTextContent(LIBELLE_GARDE)
	})

	it('Entree sur un nom vide : meme garde, aucun dialogue, aucun appel', async () => {
		const utilisateur = userEvent.setup()
		const { renommerMock } = monter()

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, '')
		await utilisateur.type(champ, '{Enter}')

		expect(renommerMock).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(champ).toHaveAttribute('aria-invalid', 'true')
	})
})

describe('EnTeteSeance -- ordre, verrou, annulation (KR-009, KR-024)', () => {
	it('ordre et verrou : renommer puis onRenommee puis fermeture, un double clic = 1 appel', async () => {
		const utilisateur = userEvent.setup()
		const ordre: string[] = []
		let resoudre: (() => void) | undefined
		let dialogueOuvertALaRelecture: boolean | undefined
		const { renommerMock, onRenommeeMock } = monter({
			renommer: jest.fn(async () => {
				ordre.push('renommer')
				await new Promise<void>((resolve) => {
					resoudre = resolve
				})
			}),
			onRenommee: async () => {
				ordre.push('onRenommee')
				dialogueOuvertALaRelecture = screen.queryByRole('dialog') !== null
			},
		})

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, '  mobile forêt  ')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName(TITRE_DIALOGUE)
		expect(dialogue).toHaveTextContent(
			'« vache » devient « mobile forêt ». Le temps enregistré et le chronomètre ne sont pas touchés.',
		)
		expect(renommerMock).not.toHaveBeenCalled()

		const confirmer = within(dialogue).getByRole('button', { name: 'Renommer' })
		fireEvent.click(confirmer)
		fireEvent.click(confirmer)
		expect(renommerMock).toHaveBeenCalledTimes(1)
		expect(renommerMock).toHaveBeenCalledWith('seance-1', 'mobile forêt')
		expect(onRenommeeMock).not.toHaveBeenCalled()

		await act(async () => {
			resoudre?.()
		})

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(ordre).toEqual(['renommer', 'onRenommee'])
		expect(dialogueOuvertALaRelecture).toBe(true)
		expect(renommerMock).toHaveBeenCalledTimes(1)
		expect(onRenommeeMock).toHaveBeenCalledTimes(1)
		// Retour au repos : le crayon est de retour, le champ a disparu.
		expect(screen.getByRole('button', { name: LIBELLE_CRAYON })).toBeInTheDocument()
		expect(screen.queryByLabelText(LIBELLE_CHAMP)).not.toBeInTheDocument()
	})

	it('pendant une confirmation en vol, les deux Annuler sont inertes puis la fermeture suit la resolution', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const { renommerMock, onRenommeeMock } = monter({
			renommer: jest.fn(
				() =>
					new Promise<void>((resolve) => {
						resoudre = resolve
					}),
			),
		})

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, 'mobile forêt')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))
		const dialogue = await screen.findByRole('dialog')
		fireEvent.click(within(dialogue).getByRole('button', { name: 'Renommer' }))
		expect(renommerMock).toHaveBeenCalledTimes(1)

		// Annuler du dialogue : la confirmation en vol aboutira, le dialogue reste.
		fireEvent.click(within(dialogue).getByRole('button', { name: 'Annuler' }))
		expect(screen.getByRole('dialog')).toBeInTheDocument()

		// Annuler de l'edition, masque derriere le dialogue modal : l'edition reste.
		const annulerEdition = screen
			.getAllByRole('button', { name: 'Annuler', hidden: true })
			.find((bouton) => !dialogue.contains(bouton))
		expect(annulerEdition).toBeDefined()
		fireEvent.click(annulerEdition as HTMLElement)
		expect(screen.getByLabelText(LIBELLE_CHAMP, { selector: 'input' })).toBeInTheDocument()

		await act(async () => {
			resoudre?.()
		})

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(onRenommeeMock).toHaveBeenCalledTimes(1)
		expect(screen.queryByLabelText(LIBELLE_CHAMP)).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: LIBELLE_CRAYON })).toBeInTheDocument()
	})

	it('Annuler ferme le dialogue sans appel, edition et saisie intactes', async () => {
		const utilisateur = userEvent.setup()
		const { renommerMock, onRenommeeMock } = monter()

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, 'mobile forêt')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))
		const dialogue = await screen.findByRole('dialog')

		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Annuler' }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(renommerMock).not.toHaveBeenCalled()
		expect(onRenommeeMock).not.toHaveBeenCalled()
		expect(screen.getByLabelText(LIBELLE_CHAMP)).toHaveValue('mobile forêt')
	})

	it('rejet de renommer : dialogue ferme, edition ouverte, saisie intacte, verrou relache, onRenommee appele', async () => {
		const utilisateur = userEvent.setup()
		const renommer = jest
			.fn<Promise<void>, [string, string]>()
			.mockRejectedValueOnce(new Error('ecriture refusee'))
			.mockResolvedValue(undefined)
		const { renommerMock, onRenommeeMock } = monter({ renommer })

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, 'mobile forêt')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))
		await utilisateur.click(
			within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renommer' }),
		)

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(renommerMock).toHaveBeenCalledTimes(1)
		expect(onRenommeeMock).toHaveBeenCalledTimes(1)
		expect(screen.getByLabelText(LIBELLE_CHAMP)).toHaveValue('mobile forêt')

		// Verrou relache : une seconde confirmation repart.
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))
		await utilisateur.click(
			within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renommer' }),
		)
		await waitFor(() => expect(renommerMock).toHaveBeenCalledTimes(2))
		await waitFor(() => expect(screen.queryByLabelText(LIBELLE_CHAMP)).not.toBeInTheDocument())
	})

	it('Echap dans le dialogue ferme le dialogue seul ; Echap dans le champ annule l edition', async () => {
		const utilisateur = userEvent.setup()
		const { renommerMock } = monter()

		const champ = await ouvrirEdition(utilisateur)
		await saisir(utilisateur, champ, 'mobile forêt')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))
		await screen.findByRole('dialog')

		fireEvent.keyDown(document, { key: 'Escape' })
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.getByLabelText(LIBELLE_CHAMP)).toHaveValue('mobile forêt')

		fireEvent.keyDown(screen.getByLabelText(LIBELLE_CHAMP), { key: 'Escape' })
		expect(screen.queryByLabelText(LIBELLE_CHAMP)).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: LIBELLE_CRAYON })).toHaveFocus()
		expect(renommerMock).not.toHaveBeenCalled()
	})
})

describe('EnTeteSeance -- repos, nom inchange, structure (KR-062, CA-FIN-10)', () => {
	it('nom inchange ferme sans dialogue : 0 appel, 0 dialogue, retour au repos', async () => {
		const utilisateur = userEvent.setup()
		const { renommerMock, onRenommeeMock } = monter()

		const champ = await ouvrirEdition(utilisateur)
		expect(champ).toHaveValue('vache')
		await saisir(utilisateur, champ, '  vache ')
		await utilisateur.click(screen.getByRole('button', { name: 'Renommer' }))

		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(renommerMock).not.toHaveBeenCalled()
		expect(onRenommeeMock).not.toHaveBeenCalled()
		expect(screen.queryByLabelText(LIBELLE_CHAMP)).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: LIBELLE_CRAYON })).toBeInTheDocument()
	})

	it('crayon dernier dans le DOM, frere du bloc texte, jamais imbrique ; absent en edition', async () => {
		const utilisateur = userEvent.setup()
		const { container } = monter()

		const crayon = screen.getByRole('button', { name: LIBELLE_CRAYON })
		expect(crayon).toHaveAttribute('title', LIBELLE_CRAYON)
		expect(crayon.parentElement?.lastElementChild).toBe(crayon)
		expect(crayon.textContent).toBe('')
		expect(screen.getByText('vache').tagName).toBe('P')
		expect(screen.getByText('vache').contains(crayon)).toBe(false)
		expect(container.querySelector('button button')).toBeNull()

		await utilisateur.click(crayon)

		expect(screen.queryByRole('button', { name: LIBELLE_CRAYON })).not.toBeInTheDocument()
		expect(screen.queryByText('Terminer la séance')).not.toBeInTheDocument()
		expect(container.querySelector('button button')).toBeNull()
		expect(screen.getByLabelText(LIBELLE_CHAMP)).toHaveFocus()
	})

	it('renommage null : titre et sous-titre seuls, aucun crayon', () => {
		render(<EnTeteSeance reference="vache" sousTitre="Éditer la séance" renommage={null} />)

		expect(screen.getByText('vache')).toBeInTheDocument()
		expect(screen.getByText('Éditer la séance')).toBeInTheDocument()
		expect(screen.queryByRole('button')).not.toBeInTheDocument()
	})
})
