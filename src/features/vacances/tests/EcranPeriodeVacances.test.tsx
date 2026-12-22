import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EcranCourant } from '../../../brain/Router'
import type {
	PeriodeVacances,
	SaisiePeriodeVacances,
	VacancesService,
} from '../../../brain/VacancesService'
import { EcranPeriodeVacances } from '../components/EcranPeriodeVacances'
import {
	CTA_SUPPRESSION_PERIODE,
	TITRE_SUPPRESSION_PERIODE,
	corpsSuppressionPeriode,
} from '../utils/textesPeriode'

/**
 * Contrat de `EcranPeriodeVacances` (CA-FRM-1, CA-FRM-2, CA-FRM-5, CA-FRM-6,
 * CA-NAV-5, KR-009, KR-016/017) -- `.claude/raffinage/vacances-it1.plan.md`
 * §5 lot 2, étendu `.claude/raffinage/vacances-it2.plan.md` §3/§5/§7.
 *
 * Bouchon LOCAL de `VacancesService`, même motif qu'`EcranVacances.test.tsx`.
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

const ECRAN_NOUVELLE_PERIODE: EcranCourant = {
	id: 'nouvelle-periode',
	titre: 'Nouvelle période',
	presentation: 'modale',
}

const ECRAN_MODIFIER_PERIODE: EcranCourant = {
	id: 'modifier-periode',
	titre: 'Modifier la période',
	presentation: 'modale',
}

const PERIODE_CREEE: PeriodeVacances = {
	id: 'p1',
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: '',
	creeLe: 0,
}

describe('EcranPeriodeVacances', () => {
	it('un clic reel sur le CTA desactive ne soumet pas (KR-016/017, CA-FRM-1)', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn()
		const service = creerVacancesServiceFactice({ creer })

		render(
			<EcranPeriodeVacances
				ecran={ECRAN_NOUVELLE_PERIODE}
				vacancesService={service}
				idPeriode={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', { name: 'Choisis une date de début' })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')

		// Clic REEL, pas une lecture de l'attribut : `aria-disabled` reste
		// cliquable en RTL (KR-017).
		await utilisateur.click(bouton)

		expect(creer).not.toHaveBeenCalled()
	})

	it('nomme les trois manques dans l ordre exact, jamais un quatrieme (CA-FRM-1, CA-FRM-5)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerVacancesServiceFactice({ creer: async () => PERIODE_CREEE })

		render(
			<EcranPeriodeVacances
				ecran={ECRAN_NOUVELLE_PERIODE}
				vacancesService={service}
				idPeriode={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		// 1) aucune date : "Choisis une date de debut".
		await utilisateur.click(screen.getByRole('button', { name: 'Choisis une date de début' }))

		// 2) debut saisi, fin absente : "Choisis une date de fin".
		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-24' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Choisis une date de fin' }))

		// 3) fin anterieure au debut : "La fin doit suivre le debut".
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-10' } })
		await utilisateur.click(screen.getByRole('button', { name: 'La fin doit suivre le début' }))

		// Jamais un quatrieme message : une fois les trois manques resolus, le
		// bouton passe directement a l'etat pret.
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })
		expect(screen.getByRole('button', { name: 'Ajouter la période' })).toBeInTheDocument()
	})

	it('double soumission : verrou synchrone, un seul appel a creer (KR-009)', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const creer = jest.fn(
			(_saisie: SaisiePeriodeVacances) =>
				new Promise<PeriodeVacances>((resolve) => {
					resoudre = () => resolve(PERIODE_CREEE)
				}),
		)
		const onEcritureResolue = jest.fn()
		const service = creerVacancesServiceFactice({ creer })

		render(
			<EcranPeriodeVacances
				ecran={ECRAN_NOUVELLE_PERIODE}
				vacancesService={service}
				idPeriode={null}
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-10' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })

		const bouton = screen.getByRole('button', { name: 'Ajouter la période' })
		// Deux clics avant resolution du premier -- le verrou `useRef` est pose
		// SYNCHRONIQUEMENT avant l'`await` de `soumettre` (KR-009).
		await utilisateur.click(bouton)
		await utilisateur.click(bouton)

		expect(creer).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
	})

	it('affiche Ajouter la periode en creation', () => {
		const service = creerVacancesServiceFactice()
		render(
			<EcranPeriodeVacances
				ecran={ECRAN_NOUVELLE_PERIODE}
				vacancesService={service}
				idPeriode={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-10' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })
		expect(screen.getByRole('button', { name: 'Ajouter la période' })).toBeInTheDocument()
	})

	it('affiche Enregistrer la periode en edition', async () => {
		const service = creerVacancesServiceFactice({ lire: async () => PERIODE_CREEE })
		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="p1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		expect(
			await screen.findByRole('button', { name: 'Enregistrer la période' }),
		).toBeInTheDocument()
	})

	it('affiche Modifier la periode en edition', async () => {
		const service = creerVacancesServiceFactice({ lire: async () => PERIODE_CREEE })
		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="p1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		// titre visible ET nom accessible de la region (CA-NAV-5).
		await waitFor(() => {
			const region = screen.getByRole('region', { name: 'Modifier la période' })
			expect(within(region).getByText('Modifier la période')).toBeInTheDocument()
		})
	})

	it('prerempli les trois champs depuis la periode lue', async () => {
		const periode: PeriodeVacances = {
			id: 'p1',
			dateDebut: '2026-08-10',
			dateFin: '2026-08-24',
			motif: 'Fermeture aout',
			creeLe: 0,
		}
		const service = creerVacancesServiceFactice({ lire: async () => periode })
		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="p1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		expect(await screen.findByDisplayValue('Fermeture aout')).toBeInTheDocument()
		expect(screen.getByLabelText('Début')).toHaveValue('2026-08-10')
		expect(screen.getByLabelText('Fin')).toHaveValue('2026-08-24')
	})

	it('en edition, refuse tant que la saisie est invalide et un clic reel ne soumet pas', async () => {
		const utilisateur = userEvent.setup()
		const modifier = jest.fn()
		const service = creerVacancesServiceFactice({
			lire: async () => PERIODE_CREEE,
			modifier,
		})
		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="p1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await waitFor(() => expect(screen.getByLabelText('Début')).toHaveValue('2026-08-10'))

		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Choisis une date de début' }))

		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-24' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Choisis une date de fin' }))

		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-10' } })
		await utilisateur.click(screen.getByRole('button', { name: 'La fin doit suivre le début' }))

		expect(modifier).not.toHaveBeenCalled()
	})

	it('double soumission en edition', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const modifier = jest.fn(
			() =>
				new Promise<PeriodeVacances>((resolve) => {
					resoudre = () => resolve(PERIODE_CREEE)
				}),
		)
		const onEcritureResolue = jest.fn()
		const service = creerVacancesServiceFactice({
			lire: async () => PERIODE_CREEE,
			modifier,
		})

		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="p1"
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Enregistrer la période' })
		await utilisateur.click(bouton)
		await utilisateur.click(bouton)

		expect(modifier).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
	})

	it('identifiant introuvable : aucun champ vide, sortie une seule fois', async () => {
		const onSortir = jest.fn()
		const service = creerVacancesServiceFactice({ lire: async () => null })

		// `onSortir` recoit une identite NEUVE a chaque rendu -- c'est tout
		// l'enjeu du garde `sortieDeclencheeRef`. `App.tsx` reconstruit
		// `handleRetour` a chaque rendu, donc les deps de l'effet changent et il
		// rejoue. Repasser la MEME reference ici rendrait ce test vert meme si
		// l'on supprimait le garde : il ne prouverait plus rien.
		const { rerender } = render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="introuvable"
				onSortir={() => onSortir()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
		expect(screen.queryByLabelText('Début')).not.toBeInTheDocument()
		expect(screen.queryByLabelText('Fin')).not.toBeInTheDocument()

		rerender(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="introuvable"
				onSortir={() => onSortir()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('lecture en echec : rendu vide et sortie une seule fois', async () => {
		// Branche `.catch()` d'`usePeriodeExistante` : sans elle l'etat resterait
		// bloque a `'chargement'` pour de bon. Un rejet se degrade donc comme une
		// reference pendante -- meme rendu vide, meme sortie unique.
		const onSortir = jest.fn()
		const service = creerVacancesServiceFactice({
			lire: async () => {
				throw new Error('persistance indisponible')
			},
		})

		render(
			<EcranPeriodeVacances
				ecran={ECRAN_MODIFIER_PERIODE}
				vacancesService={service}
				idPeriode="en-echec"
				onSortir={() => onSortir()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
		expect(screen.queryByLabelText('Début')).not.toBeInTheDocument()
		expect(screen.queryByLabelText('Fin')).not.toBeInTheDocument()
	})

	describe('suppression depuis la fiche', () => {
		it('confirmer appelle supprimer(id) puis onEcritureResolue', async () => {
			const utilisateur = userEvent.setup()
			const ordre: string[] = []
			const supprimer = jest.fn(async () => {
				ordre.push('supprimer')
			})
			const onEcritureResolue = jest.fn(() => {
				ordre.push('onEcritureResolue')
			})
			const service = creerVacancesServiceFactice({
				lire: async () => PERIODE_CREEE,
				supprimer,
			})

			render(
				<EcranPeriodeVacances
					ecran={ECRAN_MODIFIER_PERIODE}
					vacancesService={service}
					idPeriode="p1"
					onSortir={jest.fn()}
					onEcritureResolue={onEcritureResolue}
				/>,
			)

			const boutonFiche = await screen.findByRole('button', {
				name: 'Supprimer cette période',
			})
			await utilisateur.click(boutonFiche)

			// Meme dialogue que le chemin par balayage (critere #4) -- titre, corps
			// et CTA compares aux valeurs IMPORTEES de `textesPeriode.ts`, jamais
			// recomposees ici.
			const dialogue = await screen.findByRole('dialog')
			expect(dialogue).toHaveAccessibleName(TITRE_SUPPRESSION_PERIODE)
			expect(
				within(dialogue).getByText(corpsSuppressionPeriode(PERIODE_CREEE)),
			).toBeInTheDocument()

			expect(supprimer).not.toHaveBeenCalled()
			expect(onEcritureResolue).not.toHaveBeenCalled()

			await utilisateur.click(
				within(dialogue).getByRole('button', { name: CTA_SUPPRESSION_PERIODE }),
			)

			await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
			expect(supprimer).toHaveBeenCalledTimes(1)
			expect(supprimer).toHaveBeenCalledWith('p1')
			// Ordre : `onEcritureResolue` tire APRES resolution de `supprimer`, jamais
			// avant (CLAUDE.md, navigation apres persistance).
			expect(ordre).toEqual(['supprimer', 'onEcritureResolue'])
		})

		it('en creation aucun bouton Supprimer cette periode n est rendu', () => {
			const service = creerVacancesServiceFactice()
			render(
				<EcranPeriodeVacances
					ecran={ECRAN_NOUVELLE_PERIODE}
					vacancesService={service}
					idPeriode={null}
					onSortir={jest.fn()}
					onEcritureResolue={jest.fn()}
				/>,
			)

			expect(
				screen.queryByRole('button', { name: 'Supprimer cette période' }),
			).not.toBeInTheDocument()
		})
	})
})
