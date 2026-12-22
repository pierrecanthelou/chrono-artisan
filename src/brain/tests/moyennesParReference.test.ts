import { creerEventBus } from '../EventBus'
import {
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import {
	creerSeanceService,
	type EntreeJournee,
	type IntervalleActif,
	type Seance,
} from '../SeanceService'
import { cleJour } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Tests de contrat de `SeanceService.moyennesParReference` (spec consolidee § 1.5,
 * l.80-81).
 *
 * Ils prouvent ce que la **lecture** fait : quelles cles elle touche, dans quel
 * ordre, combien de fois elle lit l horloge, et comment elle regroupe. Le calcul
 * lui-meme est epingle par `moyennes.test.ts`, sur le fichier pur que le score de
 * mutation sonde — deux instruments, deux perimetres.
 *
 * Les donnees sont semees directement dans la persistance factice : cette lecture
 * doit voir des combinaisons de statuts qu aucune sequence d appels de service ne
 * produit d un coup.
 *
 * Aucune assertion ne depend de l horloge reelle (KR-002).
 */

const T0 = 1_785_000_000_000
const MINUTE_MS = 60_000

/**
 * Horloge injectee, espionnee. Aucune lecture d horloge ambiante (KR-002), et le
 * nombre d appels est lui-meme une assertion : deux lectures dans le meme appel
 * pourraient tomber de part et d autre de minuit.
 */
function monter(persistance: PersistanceFactice, instant = T0) {
	const bus = creerEventBus()
	const maintenant: jest.Mock<number, []> = jest.fn(() => instant)
	const service = creerSeanceService({ persistance, bus, maintenant })
	return { maintenant, service }
}

function seance(
	id: string,
	reference: string,
	statut: StatutSeance,
	quantite: number | null,
	creeeLe = T0,
): Readonly<Record<string, Seance>> {
	return {
		[cleSeance(id)]: { id, reference, statut, quantite, prixUnitaire: null, creeeLe },
	}
}

function journee(
	idSeance: string,
	dureeCumuleeMs: number,
): Readonly<Record<string, EntreeJournee>> {
	const jour = cleJour(T0)
	return { [cleJournee(jour, idSeance)]: { idSeance, jour, dureeCumuleeMs } }
}

describe('SeanceService.moyennesParReference', () => {
	it('lit l horloge une seule fois par appel', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'termine', 2),
				...journee('s1', 60 * MINUTE_MS),
				...seance('s2', 'Mobile', 'archive', 1),
				...journee('s2', 30 * MINUTE_MS),
			},
		})
		const { maintenant, service } = monter(persistance)

		await service.moyennesParReference()

		expect(maintenant).toHaveBeenCalledTimes(1)
	})

	it('rend la moyenne par unite de chaque reference close', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				// Deux seances closes de la MEME reference, quantites INEGALES :
				// 60 min / 1 = 60 min et 90 min / 3 = 30 min -> moyenne 45 min.
				// Graphies differentes a la casse pres : une seule cle, et la graphie
				// rendue est celle de la seance close la plus RECENTE.
				...seance('s1', 'vache', 'termine', 1),
				...journee('s1', 60 * MINUTE_MS),
				...seance('s2', 'Vache', 'archive', 3, T0 + 1000),
				...journee('s2', 90 * MINUTE_MS),
			},
		})
		const { service } = monter(persistance)

		const groupes = await service.moyennesParReference()

		expect(groupes).toEqual([
			{ cle: 'vache', libelle: 'Vache', nombreSeances: 2, moyenneParUniteMs: 45 * MINUTE_MS },
		])
	})

	it('ne rend aucun groupe pour une reference sans seance close', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'pause', 1),
				...journee('s1', 60 * MINUTE_MS),
				...seance('s2', 'Mobile', 'nouveau', 1),
				...seance('s3', 'Renard', 'demarre', 1),
			},
		})
		const { service } = monter(persistance)

		expect(await service.moyennesParReference()).toEqual([])
	})

	it('compte une seance close sans quantite exploitable sans la faire peser', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'termine', 2),
				...journee('s1', 60 * MINUTE_MS),
				...seance('s2', 'Vache', 'termine', null),
				...journee('s2', 300 * MINUTE_MS),
			},
		})
		const { service } = monter(persistance)

		const groupes = await service.moyennesParReference()

		expect(groupes[0]?.nombreSeances).toBe(2)
		expect(groupes[0]?.moyenneParUniteMs).toBe(30 * MINUTE_MS)
	})

	it('regroupe les journees par dernier segment de cle, jamais par includes', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a1', 'Vache', 'termine', 1),
				...journee('a1', 10 * MINUTE_MS),
				...seance('a12', 'Mobile', 'termine', 1),
				...journee('a12', 90 * MINUTE_MS),
			},
		})
		const { service } = monter(persistance)

		const groupes = await service.moyennesParReference()
		const parCle = new Map(groupes.map((groupe) => [groupe.cle, groupe.moyenneParUniteMs]))

		// `a1` ne ramasse pas la journee de `a12` (KR-012).
		expect(parCle.get('vache')).toBe(10 * MINUTE_MS)
		expect(parCle.get('mobile')).toBe(90 * MINUTE_MS)
	})

	it('ne compte pas un intervalle en cours qui vise une autre cible', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0 - 30 * MINUTE_MS,
		}
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'termine', 1),
				...journee('s1', 60 * MINUTE_MS),
				[cleChronoIntervalleActif()]: actif,
			},
		})
		const { service } = monter(persistance)

		const groupes = await service.moyennesParReference()

		expect(groupes[0]?.moyenneParUniteMs).toBe(60 * MINUTE_MS)
	})

	it('lit seance et journee une seule fois chacun, et l intervalle actif en dernier', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'termine', 1),
				...journee('s1', 60 * MINUTE_MS),
				...seance('s2', 'Mobile', 'termine', 1),
				...journee('s2', 30 * MINUTE_MS),
			},
		})
		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')
		const { service } = monter(persistance)

		await service.moyennesParReference()

		const prefixes = espionKeys.mock.calls.map(([prefixe]) => prefixe)
		expect(prefixes).toEqual([PREFIXE_SEANCE, PREFIXE_JOURNEE])
		const clesLues = espionGet.mock.calls.map(([cle]) => cle)
		expect(clesLues[clesLues.length - 1]).toBe(cleChronoIntervalleActif())
		// Ni `seance/` filtre par statut cote persistance, ni `vacances/`, ni
		// `creneau/` : la moyenne ne depend que de `seance/` et `journee/`.
		expect(clesLues.some((cle) => cle.startsWith('vacances/'))).toBe(false)
		expect(clesLues.some((cle) => cle.startsWith('creneau/'))).toBe(false)
	})

	it('necrit rien et nemet aucun evenement', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('s1', 'Vache', 'termine', 1),
				...journee('s1', 60 * MINUTE_MS),
			},
		})
		const { service } = monter(persistance)

		await service.moyennesParReference()

		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	})

	it('rend une liste vide sur un appareil vierge', async () => {
		const { service } = monter(creerPersistanceFactice())

		expect(await service.moyennesParReference()).toEqual([])
	})
})
