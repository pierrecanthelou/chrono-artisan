import type { Creneau } from '../CreneauService'
import { creerEventBus } from '../EventBus'
import {
	cleCreneau,
	cleJournee,
	cleVacances,
	PREFIXE_CRENEAU,
	PREFIXE_VACANCES,
} from '../persistenceKeys'
import { creerSeanceService, type EntreeJournee } from '../SeanceService'
import { cleJour } from '../utils/temps'
import type { PeriodeVacances } from '../VacancesService'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * `cumulDuJour` sous la règle de l'**enveloppe** — bout en bout, sur la
 * persistance factice.
 *
 * Fichier distinct de `SeanceService.test.ts`, et pas un `describe` de plus :
 * ce qui s'éprouve ici est la **jonction** entre l'espace de clés `creneau/` et
 * `totaliserJourMs` — la lecture par préfixe de jour, la projection
 * `Creneau → PlageJour`, et les deux espaces de clés qui ne sont PAS lus.
 * L'arithmétique, elle, a son fichier (`temps.test.ts`, périmètre du score de
 * mutation), et le fait qu'une seule définition du nombre existe a le sien
 * (`cumulDuJourDelegation.test.ts`, KR-071).
 *
 * Les deux valeurs attendues viennent du doc de critères § 14 point 14, table des
 * cas de cumul relue et validée avec l’artisane le 2026-08-28 : cas 3 (« un créneau
 * seul → la plage du créneau ») et cas 7 (« vacances + fabrication → la séance,
 * les vacances ne masquent rien »). Aucune ne vient du code ni d'un prototype.
 */

const T0 = 1_785_000_000_000
const JOUR = cleJour(T0)

/** 09:00 → 12:00 = 180 min = 10 800 000 ms — le créneau du scénario de recette. */
const TROIS_HEURES_MS = 10_800_000
/** 120 min de fabrication versées = 7 200 000 ms. */
const DEUX_HEURES_MS = 7_200_000

/**
 * La valeur réellement écrite sous `creneau/<jour>/<id>` : le créneau **sans son
 * jour**, qui vit dans la clé et nulle part ailleurs (`persistenceKeys.ts`).
 */
function creneauPersiste(id: string, heureDebut: string, heureFin: string): Omit<Creneau, 'jour'> {
	return {
		id,
		type: 'boutique',
		lieu: 'Boutique du bourg',
		heureDebut,
		heureFin,
		creeLe: T0 - 1_000,
	}
}

function monter(donneesInitiales: Readonly<Record<string, unknown>>) {
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const service = creerSeanceService({
		persistance,
		bus: creerEventBus(),
		// Horloge injectée, jamais `Date.now()` : le jour lu et les durées en
		// sortent ensemble (KR-002).
		maintenant: () => T0,
	})
	return { persistance, service }
}

describe('SeanceService — cumulDuJour compte les creneaux marche/boutique (CA-CHR-1)', () => {
	it('cas 3 — un creneau de 09:00 a 12:00 seul rend exactement 180 min', async () => {
		// Scénario de recette de l'itération, nommé d'avance : avant, ce jour
		// affichait 0 ; après, il affiche la plage. Aucune fabrication, aucun
		// « Autre », aucun intervalle en cours — rien d'autre ne peut expliquer le
		// nombre.
		const { service } = monter({
			[cleCreneau(JOUR, 'creneau-du-jour')]: creneauPersiste(
				'creneau-du-jour',
				'09:00',
				'12:00',
			),
		})

		expect(await service.cumulDuJour()).toEqual({
			jour: JOUR,
			totalMs: TROIS_HEURES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour enumere creneau/ au jour pres et ignore le creneau d un autre jour', async () => {
		const veille = cleJour(T0 - 24 * 60 * 60 * 1000)
		expect(veille).not.toBe(JOUR)

		const { persistance, service } = monter({
			[cleCreneau(JOUR, 'aujourdhui')]: creneauPersiste('aujourdhui', '09:00', '12:00'),
			// Un marché d'hier, de huit heures : s'il entrait dans le total, le
			// nombre serait plausible et faux.
			[cleCreneau(veille, 'hier')]: creneauPersiste('hier', '09:00', '17:00'),
		})

		const espionKeys = jest.spyOn(persistance, 'keys')

		expect((await service.cumulDuJour()).totalMs).toBe(TROIS_HEURES_MS)
		expect(espionKeys.mock.calls.map(([prefixe]) => prefixe)).toEqual(
			expect.arrayContaining([`${PREFIXE_CRENEAU}${JOUR}/`]),
		)
	})

	it('cas 8 — deux creneaux du meme jour qui se recouvrent ne comptent leur intersection qu une fois', async () => {
		// Même jonction que ci-dessus, mais sur deux clés : c'est la lecture par
		// préfixe qui doit les rendre toutes les deux à `unionPlagesMs`.
		// 09:00 → 14:00 et 12:00 → 19:00 font dix heures (36 000 000 ms), pas douze.
		const { service } = monter({
			[cleCreneau(JOUR, 'marche-matin')]: creneauPersiste('marche-matin', '09:00', '14:00'),
			[cleCreneau(JOUR, 'boutique-apres-midi')]: creneauPersiste(
				'boutique-apres-midi',
				'12:00',
				'19:00',
			),
		})

		expect((await service.cumulDuJour()).totalMs).toBe(36_000_000)
	})

	it('cas 4 — une seance chronometree pendant le creneau le ventile, elle ne s y ajoute pas', async () => {
		// 120 min de fabrication versées dans une plage de 180 min : le total reste
		// la plage (10 800 000 ms), jamais 300 min (18 000 000 ms).
		const entree: EntreeJournee = {
			idSeance: 'seance-en-boutique',
			jour: JOUR,
			dureeCumuleeMs: DEUX_HEURES_MS,
		}
		const { service } = monter({
			[cleCreneau(JOUR, 'creneau-du-jour')]: creneauPersiste(
				'creneau-du-jour',
				'09:00',
				'12:00',
			),
			[cleJournee(JOUR, entree.idSeance)]: entree,
		})

		expect((await service.cumulDuJour()).totalMs).toBe(TROIS_HEURES_MS)
	})

	it('cas 7 — vacances plus fabrication rend la seance, et vacances/ n est jamais lu', async () => {
		// « Les vacances ne masquent rien » : une période de fermeture n'est pas une
		// enveloppe, c'est un marqueur qui explique les creux. L’artisane est à son
		// compte — le temps passé en création pendant ses congés est du VRAI temps de
		// travail. 120 min versées = 7 200 000 ms, ni zéro ni la durée de la période.
		const periode: PeriodeVacances = {
			id: 'fermeture-aout',
			dateDebut: cleJour(T0 - 24 * 60 * 60 * 1000),
			dateFin: cleJour(T0 + 24 * 60 * 60 * 1000),
			motif: 'Fermeture annuelle',
			creeLe: T0 - 1_000,
		}
		const entree: EntreeJournee = {
			idSeance: 'seance-en-vacances',
			jour: JOUR,
			dureeCumuleeMs: DEUX_HEURES_MS,
		}
		const { persistance, service } = monter({
			[cleVacances(periode.id)]: periode,
			[cleJournee(JOUR, entree.idSeance)]: entree,
		})

		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')

		expect(await service.cumulDuJour()).toEqual({
			jour: JOUR,
			totalMs: DEUX_HEURES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})

		// Ni énumération, ni lecture unitaire : `vacances/` n'entre dans aucun terme
		// du total, et l'y faire entrer — même à zéro — installerait l'idée que la
		// période est une catégorie de temps.
		const cles = [
			...espionKeys.mock.calls.map(([prefixe]) => prefixe),
			...espionGet.mock.calls.map(([cle]) => cle),
		]
		expect(cles.length).toBeGreaterThan(0)
		expect(cles.filter((cle) => cle.startsWith(PREFIXE_VACANCES))).toEqual([])
	})

	it('cas 7 — une periode de vacances seule, sans seance ni creneau, ne cree aucun temps de travail', async () => {
		const periode: PeriodeVacances = {
			id: 'fermeture-aout',
			dateDebut: JOUR,
			dateFin: JOUR,
			motif: '',
			creeLe: T0 - 1_000,
		}
		const { service } = monter({ [cleVacances(periode.id)]: periode })

		expect(await service.cumulDuJour()).toEqual({
			jour: JOUR,
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour ecarte une plage illisible comme une entree disparue et totalise les plages saines', async () => {
		// Jumeau du test précédent, sur l'autre corruption possible : la clé est
		// bien là, la valeur aussi, mais l'heure ne se lit pas. `unionPlagesMs`
		// lève sur `9:00` (`heures.test.ts` épingle cette levée, et
		// `temps.test.ts` la répercute) — or `cumulDuJour` est appelée à CHAQUE
		// rendu de l'Accueil et `src/` n'a aucun `ErrorBoundary` : une levée ici
		// démonterait l'écran entier, y compris le chemin par lequel l’artisane
		// corrigerait le créneau fautif (KR-069).
		//
		// Le coût est assumé et nommé : le total est **sous-évalué en silence**,
		// pas exact. C'est le moindre mal, pas une absence de défaut.
		const { service } = monter({
			[cleCreneau(JOUR, 'saine')]: creneauPersiste('saine', '09:00', '12:00'),
			// Heure de longueur variable : ce n'est pas ce que rend un
			// `<input type="time">`, donc de la donnée corrompue sur l'appareil.
			[cleCreneau(JOUR, 'illisible')]: creneauPersiste('illisible', '9:00', '17:00'),
		})

		// Elle résout — elle ne rejette pas — et rend le total des plages SAINES.
		await expect(service.cumulDuJour()).resolves.toEqual({
			jour: JOUR,
			totalMs: TROIS_HEURES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})

		// Même chose quand la seule plage du jour est illisible : zéro, jamais une
		// levée, et jamais la plage fautive comptée à une valeur inventée.
		const { service: serviceHorsBornes } = monter({
			[cleCreneau(JOUR, 'illisible')]: creneauPersiste('illisible', '09:00', '25:00'),
		})

		await expect(serviceHorsBornes.cumulDuJour()).resolves.toEqual({
			jour: JOUR,
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour ne fait pas echouer l Accueil sur une cle de creneau dont la valeur a disparu', async () => {
		// `keys()` énumère la clé, `get()` ne rend rien : l'écart entre les deux
		// lectures ne condamne pas l'écran — même parade que `journee/` et `autre/`,
		// le stockage a le droit de bouger entre deux lectures hors transaction.
		const persistance = creerPersistanceFactice()
		const persistanceTrouee = {
			...persistance,
			keys: async (prefixe: string) =>
				prefixe === `${PREFIXE_CRENEAU}${JOUR}/` ? [cleCreneau(JOUR, 'disparu')] : [],
		}
		const service = creerSeanceService({
			persistance: persistanceTrouee,
			bus: creerEventBus(),
			maintenant: () => T0,
		})

		expect(await service.cumulDuJour()).toEqual({
			jour: JOUR,
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})
})
