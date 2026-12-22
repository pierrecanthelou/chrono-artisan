import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import type { LecturePeriode } from '../../../brain/SeanceService'
import type { SourcesJourVentilables } from '../../../brain/utils/rapport'
import type { JourISO } from '../../../brain/utils/temps'
import { PanneauGraphique } from '../components/PanneauGraphique'

/**
 * Contrat de `PanneauGraphique` (CA-STA-2 moitié « graphique », CA-STA-4 ; plan
 * `statistiques-it4.plan.md` § 5 lot 2, § 6 critères #5 #6 #7 #8, § 7) : possède
 * `etendueActive`, rend le filtre en premier enfant, relit `sourcesPeriode` à
 * chaque changement de pilule (une seule lecture, un seul instant), et se
 * dégrade sur étendue vide / réponse tardive sans jamais afficher un histogramme
 * plat ni écraser la dernière étendue demandée (BUG-107).
 *
 * `sourcesPeriode` résout par défaut sur une lecture vide (bouchon partagé) :
 * ces tests portent sur le CÂBLAGE filtre -> hook -> vue.
 */

const HEURE_MS = 60 * 60 * 1000

/** Mercredi 26 août 2026, 14 h -- même instant de référence que `seaux.test.ts`. */
const INSTANT_26_AOUT_2026 = new Date(2026, 7, 26, 14).getTime()

function jourVide(jour: JourISO): SourcesJourVentilables {
	return {
		jour,
		cumulesFabricationMs: [],
		autresClos: [],
		plages: [],
		autreImposeMs: null,
		intervalleEnCours: null,
	}
}

/**
 * Un jour à quatre catégories non nulles, à cheval sur le troisième seau de
 * l'étendue « 3 mois » (2026-06-15 au 2026-06-21) ET sur le seau de juin de
 * l'étendue « Année » : une seule fixture peuple les deux étendues.
 */
const JOUR_QUATRE_CATEGORIES: SourcesJourVentilables = {
	...jourVide('2026-06-15'),
	plages: [
		{ debut: '09:00', fin: '12:00', categorie: 'marche' },
		{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
	],
	cumulesFabricationMs: [4 * HEURE_MS],
	autresClos: [
		{ debut: new Date(2026, 5, 15, 19).getTime(), fin: new Date(2026, 5, 15, 20).getTime() },
	],
}

const CATEGORIES: readonly ('production' | 'autre' | 'marche' | 'boutique')[] = [
	'production',
	'autre',
	'marche',
	'boutique',
]

describe('PanneauGraphique', () => {
	it('bascule de pilule : barres, titre et libelles d axe changent (critere #5)', async () => {
		const utilisateur = userEvent.setup()
		const sourcesPeriode = jest.fn<Promise<LecturePeriode>, [JourISO, JourISO]>(async () => ({
			instant: INSTANT_26_AOUT_2026,
			jours: [JOUR_QUATRE_CATEGORIES],
		}))
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode,
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		await waitFor(() =>
			expect(screen.getByText('3 derniers mois · par semaine')).toBeInTheDocument(),
		)
		expect(screen.getByText('15/06')).toBeInTheDocument()
		const barresAvant = container.querySelectorAll('.colonne').length

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))

		// Millesime EN DUR, jamais un /\d{4}/ : le titre de l etendue Annee se lit sur
		// les bornes du decoupage ANNUEL. Lu par erreur sur les bornes hebdomadaires
		// encore affichees (M1, revue de PR du 2026-08-31), il rendrait « Annee 2027 »
		// au tournant d annee -- et une expression reguliere sur \d{4} passerait au
		// vert dessus.
		await waitFor(() => expect(screen.getByText('Année 2026 · par mois')).toBeInTheDocument())
		expect(screen.getByText('06/26')).toBeInTheDocument()
		expect(screen.queryByText('3 derniers mois · par semaine')).not.toBeInTheDocument()
		expect(container.querySelectorAll('.colonne').length).not.toBe(barresAvant)
	})

	it('la classe CSS d un pan de barre et celle de sa pastille de legende sont identiques, x4 (critere #6)', async () => {
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode: async () => ({
				instant: INSTANT_26_AOUT_2026,
				jours: [JOUR_QUATRE_CATEGORIES],
			}),
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		await waitFor(() =>
			expect(screen.getByText('3 derniers mois · par semaine')).toBeInTheDocument(),
		)

		for (const categorie of CATEGORIES) {
			const segment = container.querySelector(`.segment.${categorie}`)
			const pastille = container.querySelector(`.pastilleLegende.${categorie}`)
			expect(segment).not.toBeNull()
			expect(pastille).not.toBeNull()
			expect(Array.from(segment?.classList ?? [])).toEqual(
				expect.arrayContaining([categorie]),
			)
			expect(Array.from(pastille?.classList ?? [])).toEqual(
				expect.arrayContaining([categorie]),
			)
		}
	})

	it('le nombre de barres rendues est celui du decoupage', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode: async () => ({
				instant: INSTANT_26_AOUT_2026,
				jours: [JOUR_QUATRE_CATEGORIES],
			}),
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		await waitFor(() => expect(container.querySelectorAll('.colonne')).toHaveLength(13))

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))

		await waitFor(() => expect(container.querySelectorAll('.colonne')).toHaveLength(12))
	})

	it('un seau a zero ne rend aucun segment dans sa barre', async () => {
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode: async () => ({
				instant: INSTANT_26_AOUT_2026,
				jours: [JOUR_QUATRE_CATEGORIES],
			}),
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		await waitFor(() => expect(container.querySelectorAll('.colonne')).toHaveLength(13))

		// Premier seau (2026-06-01 au 2026-06-07) : aucune source, donc aucun pan.
		const premiereColonne = container.querySelectorAll('.colonne')[0]
		expect(premiereColonne?.querySelectorAll('.segment')).toHaveLength(0)

		// Troisieme seau (2026-06-15 au 2026-06-21) : porte JOUR_QUATRE_CATEGORIES,
		// donc au moins un pan.
		const troisiemeColonne = container.querySelectorAll('.colonne')[2]
		expect(troisiemeColonne?.querySelectorAll('.segment').length).toBeGreaterThan(0)
	})

	it('etendue entierement vide : textes exacts, aucun histogramme dans le DOM (critere #7)', async () => {
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode: async () => ({ instant: INSTANT_26_AOUT_2026, jours: [] }),
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		await waitFor(() =>
			expect(screen.getByText('Pas encore de quoi tracer un graphique')).toBeInTheDocument(),
		)
		expect(
			screen.getByText('Termine une séance pour voir ton temps réparti ici.'),
		).toBeInTheDocument()
		expect(container.querySelector('.histogramme')).toBeNull()
		expect(container.querySelectorAll('.colonne')).toHaveLength(0)
	})

	it('reponse tardive : l etendue precedente n ecrase pas la nouvelle (critere #8, BUG-107)', async () => {
		const utilisateur = userEvent.setup()
		let resoudrePremiere: ((lecture: LecturePeriode) => void) | null = null
		let resoudreSeconde: ((lecture: LecturePeriode) => void) | null = null
		const sourcesPeriode = jest.fn<Promise<LecturePeriode>, [JourISO, JourISO]>()
		sourcesPeriode
			.mockImplementationOnce(
				() =>
					new Promise<LecturePeriode>((resolve) => {
						resoudrePremiere = resolve
					}),
			)
			.mockImplementationOnce(
				() =>
					new Promise<LecturePeriode>((resolve) => {
						resoudreSeconde = resolve
					}),
			)
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode,
		})

		render(<PanneauGraphique seanceService={seanceService} />)
		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(1))

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))
		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(2))

		// La lecture de l'etendue abandonnee (3 mois) resout APRES le changement de
		// pilule : si elle n'etait pas ignoree, son titre apparaitrait.
		await act(async () => {
			resoudrePremiere?.({ instant: INSTANT_26_AOUT_2026, jours: [JOUR_QUATRE_CATEGORIES] })
		})
		expect(screen.queryByText('3 derniers mois · par semaine')).not.toBeInTheDocument()

		await act(async () => {
			resoudreSeconde?.({ instant: INSTANT_26_AOUT_2026, jours: [JOUR_QUATRE_CATEGORIES] })
		})
		await waitFor(() => expect(screen.getByText('Année 2026 · par mois')).toBeInTheDocument())
	})

	it('horloge illisible : Periode indisponible sur les DEUX etendues, aucun chiffre (BUG-115)', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => Number.NaN,
			sourcesPeriode: async () => ({ instant: Number.NaN, jours: [] }),
		})

		const { container } = render(<PanneauGraphique seanceService={seanceService} />)

		// Etendue par defaut, « 3 mois » : son titre est une chaine FIXE, donc seule la
		// sonde du libelle d axe peut voir les bornes illisibles. Sans elle, l ecran
		// affichait « Pas encore de quoi tracer un graphique » -- rassurant, et faux.
		await waitFor(() => expect(screen.getByText('Période indisponible')).toBeInTheDocument())
		expect(
			screen.getByText("Aucune donnée n'a pu être lue pour cette période."),
		).toBeInTheDocument()
		expect(screen.queryByText('Pas encore de quoi tracer un graphique')).not.toBeInTheDocument()
		expect(container.querySelector('.histogramme')).toBeNull()
		expect(container.querySelectorAll('.colonne')).toHaveLength(0)

		// Et « Annee », ou c est le titre lui-meme qui leve.
		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))
		await waitFor(() => expect(screen.getByText('Période indisponible')).toBeInTheDocument())
		expect(container.querySelectorAll('.colonne')).toHaveLength(0)
	})

	it('relecture en cours : jamais l etendue neuve appariee aux seaux perimes (M1)', async () => {
		const utilisateur = userEvent.setup()
		let resoudreSeconde: ((lecture: LecturePeriode) => void) | null = null
		const sourcesPeriode = jest.fn<Promise<LecturePeriode>, [JourISO, JourISO]>()
		sourcesPeriode
			.mockResolvedValueOnce({
				instant: INSTANT_26_AOUT_2026,
				jours: [JOUR_QUATRE_CATEGORIES],
			})
			.mockImplementationOnce(
				() =>
					new Promise<LecturePeriode>((resolve) => {
						resoudreSeconde = resolve
					}),
			)
		const seanceService = creerSeanceServiceFactice({
			maintenant: () => INSTANT_26_AOUT_2026,
			sourcesPeriode,
		})

		render(<PanneauGraphique seanceService={seanceService} />)
		// L etendue « 3 mois » est RESOLUE et affichee avant le clic -- c est ce que le
		// test BUG-107 ci-dessus ne fait pas, et c est la seule situation ou le defaut
		// se voit : il y a des seaux a l ecran quand l etendue change.
		await waitFor(() =>
			expect(screen.getByText('3 derniers mois · par semaine')).toBeInTheDocument(),
		)

		await utilisateur.click(screen.getByRole('radio', { name: 'Année' }))
		await waitFor(() => expect(sourcesPeriode).toHaveBeenCalledTimes(2))

		// Pendant la relecture, la vue reste CELLE DE L ETENDUE AFFICHEE : titre, axe et
		// barres decrivent les memes seaux. Avant correctif, le titre etait recalcule sur
		// la pilule et rendait « Annee ... · par mois » -- lu sur des bornes de SEMAINE --
		// au-dessus de treize colonnes hebdomadaires etiquetees en mois.
		expect(screen.getByText('3 derniers mois · par semaine')).toBeInTheDocument()
		expect(screen.getByText('15/06')).toBeInTheDocument()
		expect(screen.queryByText('Année 2026 · par mois')).not.toBeInTheDocument()
		expect(screen.queryByText('06/26')).not.toBeInTheDocument()

		await act(async () => {
			resoudreSeconde?.({ instant: INSTANT_26_AOUT_2026, jours: [JOUR_QUATRE_CATEGORIES] })
		})
		await waitFor(() => expect(screen.getByText('Année 2026 · par mois')).toBeInTheDocument())
		expect(screen.getByText('06/26')).toBeInTheDocument()
		expect(screen.queryByText('3 derniers mois · par semaine')).not.toBeInTheDocument()
	})
})
