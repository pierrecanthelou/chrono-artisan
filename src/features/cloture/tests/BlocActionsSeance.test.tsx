import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { BlocActionsSeance } from '../components/BlocActionsSeance'

/**
 * Tests de composant de `BlocActionsSeance` — itération 5
 * (cloture-it5.plan.md §7, lot `ecran-retrait`). Composant testé en isolation
 * (jamais monté à travers `EcranCloture`, qui ne fait que le composer en
 * `actions` : voir `EcranCloture.test.tsx` pour la présence/absence liée au
 * mode, CA-FIN-8).
 *
 * KR-009 : le verrou anti-double-soumission protège contre une double
 * écriture SILENCIEUSE — ni `archiver()` ni `supprimer()` ne rejette un
 * second appel par construction (contrairement à `terminer`).
 *
 * **Sentinelle de la promotion (catalogue-it3, lot 1bis).** Les trois premiers
 * `describe` sont ceux de l'itération 5, **inchangés** : ils passaient sur le
 * composant qui portait lui-même ses boutons, ses dialogues et son verrou, et
 * ils passent sur celui qui compose deux
 * `brain/components/BoutonActionDangereuse`. C'est ce qui prouve que la
 * promotion n'a rien changé au comportement observable. Le quatrième est neuf :
 * il nomme le seul delta assumé (voir sa docstring).
 */

const REFERENCE = 'vache'
const ID_SEANCE = 'seance-1'

const SEANCE_ARCHIVEE: Seance = {
	id: ID_SEANCE,
	reference: REFERENCE,
	statut: 'archive',
	quantite: 3,
	prixUnitaire: 28,
	creeeLe: 1_785_000_000_000,
}

describe('BlocActionsSeance -- les deux dialogues nomment la reference de la seance (CA-FIN-9)', () => {
	it('le dialogue Archiver nomme la reference', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={() => {}}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Archiver' }))

		const dialogue = await screen.findByRole('dialog')
		expect(within(dialogue).getByText(REFERENCE, { exact: false })).toBeInTheDocument()
	})

	it('le dialogue Supprimer nomme la reference et precise que le temps Autre lie reste compte', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={() => {}}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))

		const dialogue = await screen.findByRole('dialog')
		expect(within(dialogue).getByText(REFERENCE, { exact: false })).toBeInTheDocument()
		expect(
			within(dialogue).getByText('reste compté dans les statistiques', { exact: false }),
		).toBeInTheDocument()
	})
})

describe('BlocActionsSeance -- confirmation appelle le bon verbe de service (CA-FIN-8/CA-FIN-9)', () => {
	it('confirmer Archiver appelle archiver(), jamais supprimer, puis onRetiree', async () => {
		const utilisateur = userEvent.setup()
		const archiverMock = jest.fn(async (_id: string) => SEANCE_ARCHIVEE)
		const supprimerMock = jest.fn()
		const service = creerSeanceServiceFactice({
			archiver: archiverMock,
			supprimer: supprimerMock,
		})
		const onRetiree = jest.fn()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={onRetiree}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Archiver' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Archiver' }))

		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(1))
		expect(archiverMock).toHaveBeenCalledWith(ID_SEANCE)
		expect(supprimerMock).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('confirmer Supprimer appelle supprimer(), jamais archiver, puis onRetiree', async () => {
		const utilisateur = userEvent.setup()
		const archiverMock = jest.fn()
		const supprimerMock = jest.fn(async (_id: string) => undefined)
		const service = creerSeanceServiceFactice({
			archiver: archiverMock,
			supprimer: supprimerMock,
		})
		const onRetiree = jest.fn()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={onRetiree}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(1))
		expect(supprimerMock).toHaveBeenCalledWith(ID_SEANCE)
		expect(archiverMock).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('annuler ferme le dialogue Supprimer sans appeler le service', async () => {
		const utilisateur = userEvent.setup()
		const supprimerMock = jest.fn()
		const service = creerSeanceServiceFactice({ supprimer: supprimerMock })

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={() => {}}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))
		await screen.findByRole('dialog')

		await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(supprimerMock).not.toHaveBeenCalled()
	})
})

describe('BlocActionsSeance -- verrou anti-double-soumission (KR-009)', () => {
	it('un clic pendant la soumission ne declenche pas un second appel', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const supprimerMock = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const service = creerSeanceServiceFactice({ supprimer: supprimerMock })
		const onRetiree = jest.fn()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={onRetiree}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))
		const dialogue = await screen.findByRole('dialog')
		const boutonConfirmer = within(dialogue).getByRole('button', { name: 'Supprimer' })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que EcranCloture.test.tsx/FormulaireSeance.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(supprimerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(1))
		expect(supprimerMock).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})

/**
 * Delta assumé de la promotion (catalogue-it3.plan.md §5, lot 1bis) — le SEUL.
 *
 * Avant : un état d'ouverture unique (`'archiver' | 'supprimer' | null`) et un
 * verrou `useRef` unique, partagés par les deux dialogues au niveau de ce
 * composant. Après : deux instances de `BoutonActionDangereuse`, donc deux
 * états et deux verrous indépendants.
 *
 * Inoffensif ici — le dialogue est modal (aucun geste n'atteint le second
 * bouton pendant qu'un dialogue est ouvert) et `onRetiree()` sort de l'écran
 * dès la résolution — mais il ne doit pas passer inaperçu : ces deux tests
 * l'écrivent noir sur blanc. L'exclusivité que l'union garantissait par
 * construction est désormais une propriété à observer, pas un fait de typage,
 * et c'est le premier test ci-dessous qui la tient. L'isolement des verrous
 * eux-mêmes est prouvé côté primitive
 * (`brain/tests/BoutonActionDangereuse.test.tsx`, « le verrou est PAR
 * INSTANCE »), au niveau où il est réellement atteignable.
 */
describe('BlocActionsSeance -- delta assume : deux etats et deux verrous independants (lot 1bis)', () => {
	it('chaque bouton ouvre et ferme SON propre dialogue, jamais deux a la fois', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={() => {}}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Archiver' }))
		expect(await screen.findByRole('dialog')).toHaveAccessibleName('Archiver cette séance ?')
		// L'exclusivité que garantissait l'état union : elle reste vraie, elle est
		// simplement devenue observable au lieu d'être structurelle.
		expect(screen.getAllByRole('dialog')).toHaveLength(1)

		await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }))
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))
		expect(await screen.findByRole('dialog')).toHaveAccessibleName('Supprimer définitivement ?')
		expect(screen.getAllByRole('dialog')).toHaveLength(1)

		await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }))
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
	})

	it('un cycle Archiver resolu laisse le chemin Supprimer entier — les verrous se relachent chacun de son cote', async () => {
		const utilisateur = userEvent.setup()
		const archiverMock = jest.fn(async (_id: string) => SEANCE_ARCHIVEE)
		const supprimerMock = jest.fn(async (_id: string) => undefined)
		const service = creerSeanceServiceFactice({
			archiver: archiverMock,
			supprimer: supprimerMock,
		})
		const onRetiree = jest.fn()

		render(
			<BlocActionsSeance
				idSeance={ID_SEANCE}
				reference={REFERENCE}
				seanceService={service}
				onRetiree={onRetiree}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Archiver' }))
		const dialogueArchiver = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogueArchiver).getByRole('button', { name: 'Archiver' }))
		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(1))

		// En vrai `onRetiree` sort de l'écran (KR-024) ; monté seul, le composant
		// reste là — ce qui permet justement de vérifier qu'aucun verrou posé par
		// le chemin Archiver n'est resté accroché au chemin Supprimer.
		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer' }))
		const dialogueSupprimer = await screen.findByRole('dialog')
		await utilisateur.click(
			within(dialogueSupprimer).getByRole('button', { name: 'Supprimer' }),
		)

		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(2))
		expect(supprimerMock).toHaveBeenCalledTimes(1)
		expect(supprimerMock).toHaveBeenCalledWith(ID_SEANCE)
		expect(archiverMock).toHaveBeenCalledTimes(1)
	})
})
