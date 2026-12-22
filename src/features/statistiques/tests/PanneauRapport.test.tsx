import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { creerVacancesServiceFactice } from '../../../brain/tests/vacancesServiceFactice'
import type { LecturePeriode } from '../../../brain/SeanceService'
import type { PeriodeVacances } from '../../../brain/VacancesService'
import type { JourISO } from '../../../brain/utils/temps'
import { PanneauRapport } from '../components/PanneauRapport'

/**
 * Contrat de `PanneauRapport` (CA-STA-2, plan `statistiques-it3.plan.md` § 5
 * lot 2, § 7) : possède `periodeActive`, rend le filtre en premier enfant,
 * relit `sourcesPeriode` à chaque changement de pilule, et se dégrade sur
 * échec de lecture (BUG-107) plutôt que de rester bloqué à `'chargement'`.
 *
 * `sourcesPeriode` résout par défaut sur une lecture vide (bouchon partagé) :
 * ces tests portent sur le CABLAGE filtre -> hook -> vue, jamais sur le
 * contenu détaillé du rapport (couvert par `VueRapport.test.tsx`).
 */

describe('PanneauRapport', () => {
	it('changer de pilule relit la periode : bornes du mois puis de l annee', async () => {
		const utilisateur = userEvent.setup()
		const sourcesPeriode = jest.fn<Promise<LecturePeriode>, [JourISO, JourISO]>(async () => ({
			instant: 0,
			jours: [],
		}))
		// Instant fixe (12 aout 2026) pour situer les periodes sans ambiguite.
		const INSTANT_12_AOUT_2026 = new Date(2026, 7, 12).getTime()
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_12_AOUT_2026,
			sourcesPeriode,
		})

		const vacancesService = creerVacancesServiceFactice()

		render(<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />)

		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(1))
		expect(sourcesPeriode).toHaveBeenNthCalledWith(1, '2026-08-10', '2026-08-16')

		await utilisateur.click(screen.getByRole('radio', { name: 'Mois' }))
		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(2))
		expect(sourcesPeriode).toHaveBeenNthCalledWith(2, '2026-08-01', '2026-08-31')
		await waitFor(() => expect(screen.getByText('Août 2026')).toBeInTheDocument())

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))
		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(3))
		expect(sourcesPeriode).toHaveBeenNthCalledWith(3, '2026-01-01', '2026-12-31')
		await waitFor(() => expect(screen.getByText('Année 2026')).toBeInTheDocument())
	})

	it('la fleche droite change la periode : radios natives, clavier', async () => {
		const utilisateur = userEvent.setup()
		const INSTANT_12_AOUT_2026 = new Date(2026, 7, 12).getTime()
		const seanceService = creerSeanceServiceFactice({ maintenant: () => INSTANT_12_AOUT_2026 })

		const vacancesService = creerVacancesServiceFactice()

		render(<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />)

		const semaine = screen.getByRole('radio', { name: 'Semaine' })
		const mois = screen.getByRole('radio', { name: 'Mois' })
		expect(semaine).toBeChecked()

		semaine.focus()
		await utilisateur.keyboard('{ArrowRight}')

		expect(mois).toBeChecked()
		await waitFor(() => expect(screen.getByText('Août 2026', { exact: false })).toBeTruthy())
	})

	it('echec de lecture : rapport vide, intitule juste, sur chacune des trois periodes', async () => {
		// Non-regression BUG-107 : sans la garde `.catch()` d'`useRapportPeriode`,
		// l'etat resterait bloque a `'chargement'` pour de bon -- un panneau BLANC
		// permanent, que le § Empty states de CLAUDE.md interdit.
		const INSTANT_12_AOUT_2026 = new Date(2026, 7, 12).getTime()
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_12_AOUT_2026,
			sourcesPeriode: async () => {
				throw new Error('persistance indisponible')
			},
		})

		const vacancesService = creerVacancesServiceFactice()

		render(<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />)

		await waitFor(() => expect(screen.getByText('de travail')).toBeInTheDocument())
		expect(screen.getAllByRole('listitem')).toHaveLength(4)
		expect(screen.getAllByText('0 %')).toHaveLength(4)
		// L'intitule reste juste (les bornes venaient d'avant l'appel) meme si la
		// lecture a echoue.
		expect(screen.getByText(/Semaine du/)).toBeInTheDocument()

		const utilisateur = userEvent.setup()
		await utilisateur.click(screen.getByRole('radio', { name: 'Mois' }))
		await waitFor(() => expect(screen.getByText('Août 2026')).toBeInTheDocument())
		expect(screen.getAllByRole('listitem')).toHaveLength(4)
		expect(screen.getAllByText('0 %')).toHaveLength(4)

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))
		await waitFor(() => expect(screen.getByText('Année 2026')).toBeInTheDocument())
		expect(screen.getAllByRole('listitem')).toHaveLength(4)
		expect(screen.getAllByText('0 %')).toHaveLength(4)
	})

	it('bornes corrompues : aucun chiffre, libelle et phrase seuls (BUG-115, critere #6)', async () => {
		// Non-regression du defaut releve par l'integrateur (mutation temps.ts,
		// getMonth()+1 -> -1) : `intitulePeriode` leve deliberement sur des bornes
		// mal formees. Rappeler la fonction DANS le `.catch()` terminal de la chaine
		// de promesses la faisait lever une seconde fois -- un rejet alors NON GERE
		// qui tuait le worker Node plutot que de rougir un test. `maintenant()`
		// renvoie NaN ici pour reproduire des bornes illisibles SANS toucher
		// temps.ts/periodes.ts/jourMois.ts (hors perimetre de ce lot) : un instant
		// non numerique suffit a faire produire a `cleJour` un jour qui ne
		// correspond a aucun calendrier.
		//
		// Arbitrage utilisateur du 2026-08-30 (BUG-115) : cet etat n'est PAS le
		// rapport a zero de BUG-107 (bornes SAINES, lecture en echec, zero
		// chiffres qui restent une vraie mesure). Ici l'entree elle-meme est
		// corrompue : plus aucun chiffre, ni total, ni les quatre lignes, ni la
		// note de bas de bloc -- seuls le libelle et la phrase habitent le
		// panneau.
		const sourcesPeriode = jest.fn<Promise<LecturePeriode>, [JourISO, JourISO]>(async () => ({
			instant: 0,
			jours: [],
		}))
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => Number.NaN,
			sourcesPeriode,
		})

		const lister = jest.fn<Promise<readonly PeriodeVacances[]>, []>(async () => [])
		const vacancesService = creerVacancesServiceFactice({ lister })

		render(<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />)

		// Degrade immediatement, sans meme appeler sourcesPeriode -- aucune lecture
		// ne repare un intitule illisible.
		await waitFor(() => expect(screen.getByText('Période indisponible')).toBeInTheDocument())
		expect(
			screen.getByText("Aucune donnée n'a pu être lue pour cette période."),
		).toBeInTheDocument()
		expect(sourcesPeriode).not.toHaveBeenCalled()
		// Bornes illisibles : aucune lecture des vacances non plus (contrat § 4
		// point « la branche intitule === null reste avant toute lecture »).
		expect(lister).not.toHaveBeenCalled()

		// Plus aucun chiffre : ni les quatre lignes de categorie, ni le total, ni
		// la note de bas de bloc -- ce qui distingue cet etat de BUG-107.
		expect(screen.queryAllByRole('listitem')).toHaveLength(0)
		expect(screen.queryByText('de travail')).not.toBeInTheDocument()
		expect(screen.queryByText(/\d/)).not.toBeInTheDocument()
	})

	it('lister rejette, rapport intact : quatre lignes et total affiches, mention absente (critere #5)', async () => {
		const INSTANT_12_AOUT_2026 = new Date(2026, 7, 12).getTime()
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_12_AOUT_2026,
			sourcesPeriode: async () => ({ instant: 0, jours: [] }),
		})
		const vacancesService = creerVacancesServiceFactice({
			lister: async () => {
				throw new Error('vacances indisponibles')
			},
		})

		render(<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />)

		await waitFor(() => expect(screen.getByText('de travail')).toBeInTheDocument())
		expect(screen.getAllByRole('listitem')).toHaveLength(4)
		expect(screen.getAllByText('0 %')).toHaveLength(4)
		expect(screen.getByText(/Semaine du/)).toBeInTheDocument()

		// Aucune mention de vacances -- ni ligne, ni « 0 j » (arbitrage nº 6).
		expect(screen.queryByText(/Vacances/)).not.toBeInTheDocument()
		expect(screen.queryByText(/0 j/)).not.toBeInTheDocument()
	})

	it('le filtre de periode est le premier enfant du panneau', () => {
		const seanceService = creerSeanceServiceFactice()
		const vacancesService = creerVacancesServiceFactice()
		const { container } = render(
			<PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />,
		)

		const panneau = container.firstElementChild
		expect(panneau).not.toBeNull()
		const premierEnfant = panneau?.firstElementChild
		expect(premierEnfant?.tagName).toBe('FIELDSET')
		expect(within(premierEnfant as HTMLElement).getAllByRole('radio')).toHaveLength(3)
	})
})
