import { act, render, screen } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import type { EcranCourant } from '../../../brain/Router'
import { creerSeanceService } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { cleJour, type Horloge } from '../../../brain/utils/temps'
import { EcranAccueil } from '../components/EcranAccueil'
import { formaterDateCourte } from '../utils/dateCourte'

/**
 * Tests nommés du rafraîchissement périodique de l'Accueil — itération 7
 * (.claude/raffinage/chronometre-it7.plan.md §7, lot 1). Fichier séparé de
 * `EcranAccueil.test.tsx` (contrainte de lot §5) : celui-ci tourne à l'horloge
 * réelle et reste inchangé, ceux-ci utilisent `jest.useFakeTimers()` pour faire
 * avancer le minuteur de 5 minutes de `useRafraichirPeriodiquement` sans attendre
 * de temps mural.
 *
 * `jest.advanceTimersByTime` ne fait avancer que l'HORLOGE DES MINUTEURS
 * (`setInterval`) — jamais l'horloge injectée du service (KR-002 : aucune horloge
 * ambiante). Les deux avancent donc côte à côte, à la main, dans chaque test.
 */

const ECRAN_ACCUEIL: EcranCourant = { id: 'accueil', titre: 'Accueil', presentation: 'racine' }

const T0 = 1_785_000_000_000
const CINQ_MINUTES_MS = 5 * 60 * 1000

/** Draine la file de micro-tâches sans dépendre d'un minuteur, réel ou factice. */
async function drainerMicrotaches(tours = 20): Promise<void> {
	for (let tour = 0; tour < tours; tour += 1) {
		await Promise.resolve()
	}
}

/**
 * Cumul de l'EN-TÊTE, jamais une durée de carte — itération 15.
 *
 * Depuis que chaque carte de séance affiche son propre chrono, `getByText('2 min')`
 * peut trouver DEUX nœuds : le cumul du jour et la durée d'une création qui vaut
 * la même chose. Le piège n'est pas l'échec (`getMultipleElementsFoundError` est
 * bruyant), c'est ce qu'un « correctif » en `getAllByText(...)[0]` ferait ensuite :
 * un test qui passerait au vert en lisant la mauvaise des deux valeurs.
 *
 * Ancré sur `.cumul`, la classe du bloc d'en-tête (`BlocCumulJour.module.css`) —
 * même doctrine que KR-061, où deux ensembles de libellés identiques cohabitaient
 * dans le même document.
 */
function cumulEnTete(): string | null {
	return document.body.querySelector('.cumul')?.textContent ?? null
}

/** Symétrique du précédent : la durée d'une carte, jamais le cumul d'en-tête. */
function dureesDesCartes(): (string | null)[] {
	return [...document.body.querySelectorAll('.zoneOccupants .duree')].map(
		(noeud) => noeud.textContent,
	)
}

describe('EcranAccueil — rafraichissement periodique', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	/**
	 * Critère 2 (CA-TEC-3) : sans chronomètre actif, le tic relit quand même
	 * `cumulDuJour`, mais le nombre rendu ne bouge pas — relecture confirmée,
	 * valeur identique.
	 */
	it('sans chronometre actif, le tic relit mais le nombre ne bouge pas', async () => {
		const espionCumul = jest.fn(async () => ({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		}))
		const service = creerSeanceServiceFactice({ cumulDuJour: espionCumul })
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await act(async () => {
			await drainerMicrotaches()
		})

		expect(cumulEnTete()).toBe('0 min')
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// Deux tranches de 5 minutes : deux tics de plus, aucun chronomètre actif.
		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})

		expect(espionCumul).toHaveBeenCalledTimes(3)
		expect(cumulEnTete()).toBe('0 min')
	})

	/**
	 * Critère 8 : une séance à cheval sur minuit, écran resté ouvert — le tic fait
	 * passer le jour ET le cumul affichés au jour suivant dans le même rendu, les
	 * deux venant de la même lecture `cumul.jour`/`cumul.totalMs`.
	 */
	it('minuit : le jour et le cumul basculent au tic sans remontage', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		// 23 h 55 le 4 août 2026 : les 2 minutes de fabrication restent avant
		// minuit (23 h 57), et les 5 minutes du tic suivant le franchissent
		// (00 h 02 le 5).
		let instant = new Date(2026, 7, 4, 23, 55, 0, 0).getTime()
		const horloge: Horloge = () => instant
		const service = creerSeanceService({ persistance, bus, maintenant: horloge })

		// 2 minutes de fabrication versées le 4 août, puis la séance est mise en
		// pause (journée flushée, plus aucun intervalle actif à cheval sur minuit).
		const seance = await service.creerEtDemarrer('vache')
		instant += 2 * 60 * 1000
		await service.pauser(seance.id)
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await act(async () => {
			await drainerMicrotaches()
		})

		const jourAvant = cleJour(instant)
		expect(screen.getByText(formaterDateCourte(jourAvant))).toBeInTheDocument()
		expect(cumulEnTete()).toBe('2 min')

		// L'horloge du service ET le minuteur de rafraîchissement avancent
		// ensemble de 5 minutes : minuit est franchi au même instant que le tic.
		await act(async () => {
			instant += CINQ_MINUTES_MS
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})

		const jourApres = cleJour(instant)
		expect(jourApres).not.toBe(jourAvant)
		expect(screen.getByText(formaterDateCourte(jourApres))).toBeInTheDocument()
		expect(screen.queryByText(formaterDateCourte(jourAvant))).not.toBeInTheDocument()
		// Le jour suivant n'a encore rien versé : le cumul retombe à « 0 min »,
		// dans le même rendu que la date qui a basculé.
		expect(cumulEnTete()).toBe('0 min')
		// it15 — assertion RETOURNÉE, et c'est le point : « 2 min » n'a pas disparu
		// du document, il a changé de porteur. Le cumul du JOUR repart à zéro à
		// minuit ; le chrono de la CRÉATION, lui, est la somme de toutes ses
		// journées (spec consolidée § 1.2) et ne se remet jamais à zéro. Deux
		// nombres, deux portées — d'où l'ancrage sur l'en-tête juste au-dessus, et
		// ici l'ancrage symétrique sur la carte. Une requête au document nu les
		// confondrait, et c'est cette ligne-là qu'un futur « correctif »
		// transformerait en `getAllByText(...)[0]` (KR-061, revue de PR it15).
		expect(dureesDesCartes()).toEqual(['2 min'])
	})

	/**
	 * Critère 3 (CA-CHR-1, « tant que l'écran reste ouvert ») — QA (revue de PR
	 * it7) : jusqu'ici prouvé seulement au niveau du hook
	 * `useRafraichirPeriodiquement` isolé (`actif=false` direct,
	 * useRafraichirPeriodiquement.test.tsx). Ce test le prouve au niveau
	 * COMPOSANT, avec `<EcranAccueil auSommet={false}>` — c'est à ce niveau que
	 * le plan déclare le critère (« l'Accueil masqué sous un autre écran »).
	 */
	it('ecran masque sous un autre (auSommet false) : aucun rafraichissement periodique supplementaire', async () => {
		const espionCumul = jest.fn(async () => ({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		}))
		const service = creerSeanceServiceFactice({ cumulDuJour: espionCumul })
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet={false}
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await act(async () => {
			await drainerMicrotaches()
		})

		// Le chargement initial a lieu au montage, quel que soit `auSommet` :
		// c'est `useSeanceCourante` qui charge, indépendamment du rafraîchissement
		// périodique.
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// Largement plus que les 5 minutes de la période, écran toujours masqué :
		// aucun tic supplémentaire ne doit se déclencher.
		await act(async () => {
			jest.advanceTimersByTime(15 * 60 * 1000)
			await drainerMicrotaches()
		})

		expect(espionCumul).toHaveBeenCalledTimes(1)
	})

	/**
	 * Test nommé — Tech Lead (revue de PR it7, majeur, jumeau souhaité) : le
	 * test précédent monte directement avec `auSommet={false}`, un chemin qui
	 * n'existe pas en production. L'Accueil est la base de la pile
	 * (`src/App.tsx`) : il est monté UNE SEULE FOIS avec `auSommet={true}`, et
	 * ne devient masqué que par une TRANSITION sur le composant déjà monté
	 * (`rerender`, jamais un second `render`) quand un autre écran passe
	 * par-dessus.
	 */
	it('ecran deja au sommet qui devient masque (auSommet true puis false) : le minuteur deja arme s arrete', async () => {
		const espionCumul = jest.fn(async () => ({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		}))
		const service = creerSeanceServiceFactice({ cumulDuJour: espionCumul })
		const modeleService = creerModeleServiceFactice()

		const { rerender } = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await act(async () => {
			await drainerMicrotaches()
		})
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// Un premier tic pendant que l'écran est au sommet.
		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})
		expect(espionCumul).toHaveBeenCalledTimes(2)

		// Un autre écran passe par-dessus : `auSommet` bascule à `false` sur le
		// MÊME composant monté.
		rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet={false}
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await act(async () => {
			jest.advanceTimersByTime(15 * 60 * 1000)
			await drainerMicrotaches()
		})

		// Fige à la transition : aucun tic de plus, même largement au-delà de la
		// période — le minuteur déjà armé pendant que l'écran était au sommet a
		// bien été nettoyé, pas seulement jamais posé.
		expect(espionCumul).toHaveBeenCalledTimes(2)
	})
})
