import { act, render } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import type { EcranCourant } from '../../../brain/Router'
import { creerSeanceService } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import type { Horloge } from '../../../brain/utils/temps'
import { EcranAccueil } from '../components/EcranAccueil'

/**
 * Le chrono de chaque création — itération 15, demande utilisatrice du
 * 2026-08-24 : « elle veut un chrono pour connaître le temps qu'elle met dans
 * une création […] "en cours" on voit les minutes défiler en temps réel, "en
 * pause" on voit le temps arrêté ».
 *
 * Fichier séparé, même motif qu'`EcranAccueil.rafraichissement.test.tsx` :
 * celui-ci a besoin de `jest.useFakeTimers()` pour faire avancer le tic
 * d'horloge sans attendre de temps mural, là où `EcranAccueil.test.tsx` tourne à
 * l'horloge réelle et doit le rester.
 *
 * **Ce que ces tests gardent avant tout : que le chrono avance SANS relire la
 * persistance.** C'est la différence entre cette itération et un
 * `useRafraichirPeriodiquement` réglé à la minute — lequel aurait multiplié par
 * cinq une charge de lecture déjà portée en question ouverte (CA-TEC-8), pour
 * afficher un nombre que l'application sait déjà calculer. Un « correctif » qui
 * remettrait une lecture dans le tic passerait toutes les autres assertions au
 * vert : seul l'espion sur `listerSeances` le verrait.
 *
 * `jest.advanceTimersByTime` ne fait avancer que l'horloge des MINUTEURS —
 * jamais l'horloge injectée du service (KR-002). Les deux avancent donc côte à
 * côte, à la main, dans chaque test.
 */

const ECRAN_ACCUEIL: EcranCourant = { id: 'accueil', titre: 'Accueil', presentation: 'racine' }

const T0 = 1_785_000_000_000
const MINUTE_MS = 60 * 1000
/** Doit rester la période de `PERIODE_HORLOGE_MS` (EcranAccueil.tsx). */
const PERIODE_HORLOGE_MS = 15 * 1000

async function drainerMicrotaches(tours = 20): Promise<void> {
	for (let tour = 0; tour < tours; tour += 1) {
		await Promise.resolve()
	}
}

function creerHorlogePilotee(instantInitial: number): {
	maintenant: Horloge
	avancerDe(ms: number): void
} {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

function monter() {
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(T0)
	const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	const modeleService = creerModeleServiceFactice()
	return { service, horloge, modeleService }
}

function rendreAccueil(
	service: ReturnType<typeof monter>['service'],
	modeleService: ReturnType<typeof monter>['modeleService'],
) {
	return render(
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
}

/**
 * Durée lue sur une carte de LA ZONE, jamais le cumul de l'en-tête (`.cumul`).
 *
 * Ancré sur `.zoneOccupants .duree` et non sur `.duree` nu (revue de PR it15) :
 * sous `identity-obj-proxy`, les classes des modules CSS ne sont pas
 * hachées — `.duree` est aussi le nom d'une classe de `production`, `cloture` et
 * `creneaux`. Sans danger tant qu'un seul écran est monté ; faux le jour où
 * cette assertion migre vers un test de parcours (KR-061).
 */
function dureesDesCartes(): (string | null)[] {
	return [...document.body.querySelectorAll('.zoneOccupants .duree')].map(
		(noeud) => noeud.textContent,
	)
}

describe('EcranAccueil — chrono de la creation', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		// `clearAllTimers` et non `runOnlyPendingTimers` : celui-ci rejoue les
		// minuteurs, et un `setInterval` s'y réarme sans fin.
		jest.clearAllTimers()
		jest.useRealTimers()
	})

	it('en cours : les minutes defilent, sans relire la persistance', async () => {
		const { service, horloge, modeleService } = monter()
		await service.creerEtDemarrer('vache')
		horloge.avancerDe(20 * MINUTE_MS)

		const espionLister = jest.spyOn(service, 'listerSeances')
		rendreAccueil(service, modeleService)
		await act(async () => {
			await drainerMicrotaches()
		})

		expect(dureesDesCartes()).toEqual(['20 min'])
		const lecturesApresMontage = espionLister.mock.calls.length
		// DEUX minuteurs en vol : celui des 5 minutes de
		// `useRafraichirPeriodiquement` (armé dès que l'écran est actif) et le tic
		// d'horloge d'it15. Le test en pause ci-dessous n'en compte qu'UN : le
		// delta est exactement le tic, et c'est la seule façon, en jsdom, de voir
		// qu'un minuteur ne tourne PAS.
		expect(jest.getTimerCount()).toBe(2)

		// Une minute passe, quatre tics d'horloge la traversent.
		await act(async () => {
			horloge.avancerDe(MINUTE_MS)
			jest.advanceTimersByTime(4 * PERIODE_HORLOGE_MS)
			await drainerMicrotaches()
		})

		expect(dureesDesCartes()).toEqual(['21 min'])
		// LE point de l'itération : aucune lecture de plus. Le nombre a avancé
		// parce que l'instant a avancé, pas parce qu'on a rouvert la persistance.
		expect(espionLister.mock.calls.length).toBe(lecturesApresMontage)

		// Et il continue, sur une heure entière.
		await act(async () => {
			horloge.avancerDe(39 * MINUTE_MS)
			jest.advanceTimersByTime(PERIODE_HORLOGE_MS)
			await drainerMicrotaches()
		})
		expect(dureesDesCartes()).toEqual(['1 h 00'])
		expect(espionLister.mock.calls.length).toBe(lecturesApresMontage)
	})

	it('en pause : le temps est arrete, et le minuteur ne tourne meme pas', async () => {
		const { service, horloge, modeleService } = monter()
		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(20 * MINUTE_MS)
		await service.pauser(vache.id)

		rendreAccueil(service, modeleService)
		await act(async () => {
			await drainerMicrotaches()
		})

		expect(dureesDesCartes()).toEqual(['20 min'])
		// UN seul minuteur : celui des 5 minutes de `useRafraichirPeriodiquement`.
		// Le tic d'horloge n'est pas armé — le test « en cours » ci-dessus en
		// compte deux au même endroit. Un tic toutes les quinze secondes sur un
		// écran figé serait invisible à l'œil et éternel.
		expect(jest.getTimerCount()).toBe(1)

		await act(async () => {
			horloge.avancerDe(45 * MINUTE_MS)
			jest.advanceTimersByTime(45 * MINUTE_MS)
			await drainerMicrotaches()
		})

		expect(dureesDesCartes()).toEqual(['20 min'])
	})

	it('trois occupants : seule celle qui tourne avance', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(10 * MINUTE_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(20 * MINUTE_MS)
		await service.creerEtDemarrer('cochon')
		horloge.avancerDe(30 * MINUTE_MS)

		rendreAccueil(service, modeleService)
		await act(async () => {
			await drainerMicrotaches()
		})

		// Ordre de la zone : cochon TOURNE donc passe en tête (point 18), puis
		// mouton, puis vache — antichronologique pour les deux autres.
		expect(dureesDesCartes()).toEqual(['30 min', '20 min', '10 min'])
		expect(mouton.id).not.toBe(vache.id)

		await act(async () => {
			horloge.avancerDe(5 * MINUTE_MS)
			jest.advanceTimersByTime(PERIODE_HORLOGE_MS)
			await drainerMicrotaches()
		})

		// Une seule a bougé. C'est CA-CHR-9 rendu visible : un seul chronomètre
		// tourne, et deux cartes qui avanceraient ensemble seraient la panne que
		// personne ne verrait sur une seule séance.
		expect(dureesDesCartes()).toEqual(['35 min', '20 min', '10 min'])
	})

	it('l ecran masque ne fait rien avancer, et rattrape au retour', async () => {
		const { service, horloge, modeleService } = monter()
		await service.creerEtDemarrer('vache')
		horloge.avancerDe(20 * MINUTE_MS)

		const { rerender } = rendreAccueil(service, modeleService)
		await act(async () => {
			await drainerMicrotaches()
		})
		expect(dureesDesCartes()).toEqual(['20 min'])

		// L'écran passe sous un autre : plus aucun minuteur du tout — ni le tic
		// d'horloge, ni le rafraîchissement des 5 minutes.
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
		expect(jest.getTimerCount()).toBe(0)

		await act(async () => {
			horloge.avancerDe(40 * MINUTE_MS)
			jest.advanceTimersByTime(40 * MINUTE_MS)
			await drainerMicrotaches()
		})
		expect(dureesDesCartes()).toEqual(['20 min'])

		// Retour au sommet : la durée est juste TOUT DE SUITE, sans attendre le
		// prochain tic. Quarante minutes de retard pendant quinze secondes de plus
		// seraient le mode de panne le plus discret du dispositif.
		await act(async () => {
			rerender(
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
			await drainerMicrotaches()
		})
		expect(dureesDesCartes()).toEqual(['1 h 00'])
	})
})
