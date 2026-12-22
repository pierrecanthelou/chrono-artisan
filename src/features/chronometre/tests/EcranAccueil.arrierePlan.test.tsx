import { act, fireEvent, render, screen } from '@testing-library/react'

import type { EcranCourant } from '../../../brain/Router'
import type { CumulJour, IntervalleActif, Seance } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { cleJour } from '../../../brain/utils/temps'
import { EcranAccueil } from '../components/EcranAccueil'

/**
 * Tests nommés de l'arrière-plan OS / `visibilitychange` de l'Accueil —
 * itération 9 (.claude/raffinage/chronometre-it9.plan.md §7, lot 1, CA-CHR-10).
 *
 * Fichier séparé d'`EcranAccueil.rafraichissement.test.tsx` (contrainte de lot
 * §5.5) : celui-ci ne touche jamais à `document.visibilityState`, celui-ci
 * REDÉFINIT la propriété à chaque test — une redéfinition qui fuiterait vers
 * les autres suites empoisonnerait les leurs. Piège jsdom anticipé au plan :
 * jsdom ne change jamais `visibilityState` seul et n'émet aucun
 * `visibilitychange` de lui-même, donc chaque test redéfinit la propriété avec
 * `Object.defineProperty` (getter) puis émet l'évènement à la main —
 * restauré en `afterEach`.
 *
 * `jest.useFakeTimers()` couvre tout le fichier (comme
 * `EcranAccueil.rafraichissement.test.tsx`) : `jest.advanceTimersByTime` ne
 * fait avancer que l'horloge des minuteurs, jamais l'horloge injectée du
 * service — aucune assertion ici ne dépend de l'écoulé réel (KR-002).
 */

const ECRAN_ACCUEIL: EcranCourant = { id: 'accueil', titre: 'Accueil', presentation: 'racine' }

const T0 = 1_785_000_000_000
const CINQ_MINUTES_MS = 5 * 60 * 1000

let etatVisibiliteJsdom: DocumentVisibilityState = 'visible'

function definirVisibilite(etat: DocumentVisibilityState): void {
	etatVisibiliteJsdom = etat
}

function emettreChangement(etat: DocumentVisibilityState): void {
	definirVisibilite(etat)
	document.dispatchEvent(new Event('visibilitychange'))
}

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

describe('EcranAccueil — arriere-plan OS / visibilitychange', () => {
	beforeEach(() => {
		jest.useFakeTimers()
		etatVisibiliteJsdom = 'visible'
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => etatVisibiliteJsdom,
		})
	})

	afterEach(() => {
		jest.useRealTimers()
		// Restaure le comportement natif de jsdom (toujours 'visible') plutôt que
		// de laisser la redéfinition en place pour les suites suivantes.
		Reflect.deleteProperty(document, 'visibilityState')
	})

	/**
	 * Critère 1 (CA-CHR-10) : au sommet, document masqué par le système puis
	 * redevenu visible — `rafraichir()` (cumul + séance courante) est appelé
	 * exactement une fois.
	 */
	it('au sommet, retour de visibilite : rafraichir() exactement une fois', async () => {
		definirVisibilite('hidden')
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
		// Chargement de montage (indépendant de la visibilité) : un seul appel.
		expect(espionCumul).toHaveBeenCalledTimes(1)

		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})

		expect(espionCumul).toHaveBeenCalledTimes(2)
	})

	/**
	 * Critère 3 (CA-CHR-1 amendé it7 / CA-CHR-10) : au sommet mais document
	 * caché tout du long — aucun tic périodique tant que le document reste
	 * caché, même largement au-delà de la période de 5 minutes.
	 */
	it('page cachee au sommet : aucun tic periodique', async () => {
		definirVisibilite('hidden')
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
		expect(espionCumul).toHaveBeenCalledTimes(1)

		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})

		// Document resté caché de bout en bout : le minuteur périodique n'a
		// jamais été armé (`ecranActif` est resté faux), aucun tic.
		expect(espionCumul).toHaveBeenCalledTimes(1)
	})

	/**
	 * Trouvé en revue de PR tech-lead : le test précédent prouve « un minuteur
	 * jamais armé ne tique pas », mais le chemin de production réel est
	 * l'inverse — l'Accueil est monté visible (minuteur ARMÉ dès le montage),
	 * puis l’artisane verrouille en cours de route. Ce test-ci couvre ce chemin :
	 * armé au montage → verrouillé avant l'échéance du tic → aucun tic pendant
	 * l'occultation → déverrouillé → relecture immédiate.
	 */
	it('arme et visible au montage, verrouille avant le tic : aucun tic pendant l occultation, relecture immediate au retour', async () => {
		definirVisibilite('visible')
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
		// Montage visible : le minuteur périodique est armé dès le départ.
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// Verrouille avant que le tic des 5 minutes ne tombe.
		await act(async () => {
			emettreChangement('hidden')
			await drainerMicrotaches()
		})

		// Le tic aurait dû tomber ici si le minuteur était resté armé.
		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// Déverrouille : relecture immédiate, pas d'attente du prochain tic.
		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})
		expect(espionCumul).toHaveBeenCalledTimes(2)
	})

	/**
	 * Critère 2 (CA-CHR-10) : l'Accueil masqué sous un autre écran
	 * (`auSommet` faux) — un retour de visibilité système ne déclenche aucune
	 * relecture, l'écran n'étant de toute façon pas affiché.
	 */
	it('pas au sommet : aucune relecture au retour de visibilite', async () => {
		definirVisibilite('hidden')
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
		expect(espionCumul).toHaveBeenCalledTimes(1)

		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})

		expect(espionCumul).toHaveBeenCalledTimes(1)
	})

	/**
	 * Critère 4 (KR-038) : un retour de visibilité dont la lecture résout
	 * APRÈS un geste plus récent (ici une pause) ne doit jamais écraser l'état
	 * que ce geste a déjà posé. La garde de génération vit dans
	 * `useSeanceCourante.charger()` (it7, fichier intouché par ce lot) — ce
	 * test prouve que la composition de ce lot (le retour de visibilité
	 * appelle bien le MÊME `rafraichir` guardé) ne rouvre pas la course.
	 */
	it('generation perimee ignoree : un retour de visibilite lent ne re-affiche pas un etat perime apres une pause', async () => {
		definirVisibilite('hidden')
		const seanceEnCours: Seance = {
			id: 's1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const seanceEnPause: Seance = { ...seanceEnCours, statut: 'pause' }
		const intervalleEnCours: IntervalleActif = {
			cible: { type: 'seance', idSeance: 's1' },
			debut: T0,
		}
		const cumul: CumulJour = {
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		}

		let resoudreVisibilite: (valeur: Seance | null) => void = () => {}
		const promesseVisibilite = new Promise<Seance | null>((resolve) => {
			resoudreVisibilite = resolve
		})

		let appelsSeance = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: () => {
				appelsSeance += 1
				// 1er appel = chargement de montage. 2e appel = retour de visibilité,
				// reste EN VOL. 3e appel = geste de pause, résout aussitôt.
				if (appelsSeance === 2) {
					return promesseVisibilite
				}
				return Promise.resolve(appelsSeance === 1 ? seanceEnCours : seanceEnPause)
			},
			intervalleActif: () => Promise.resolve(appelsSeance === 3 ? null : intervalleEnCours),
			cumulDuJour: async () => cumul,
			// Retour ignoré par `basculerSeance` (elle relit via `rafraichir()`
			// juste après) : seul compte que la promesse résout, avec la forme du
			// contrat (`Promise<Seance>`).
			pauser: async () => seanceEnPause,
		})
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
		expect(
			await screen.findByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()

		// Retour de visibilité : appelsSeance passe à 2, reste en vol.
		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})

		// Geste plus récent : l’artisane met la séance en pause pendant que le retour
		// de visibilité est toujours en vol.
		const boutonPause = screen.getByRole('button', { name: 'Pause · vache, en cours' })
		await act(async () => {
			fireEvent.click(boutonPause)
			await drainerMicrotaches()
		})
		expect(
			await screen.findByRole('button', { name: 'Reprendre vache, en pause' }),
		).toBeInTheDocument()

		// Le retour de visibilité résout enfin, en retard, avec une donnée
		// PÉRIMÉE (toujours « en cours ») : sans la garde de génération, cette
		// écriture écraserait l'état plus récent posé par la pause.
		await act(async () => {
			resoudreVisibilite(seanceEnCours)
			await drainerMicrotaches()
		})

		expect(
			screen.getByRole('button', { name: 'Reprendre vache, en pause' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Pause · vache, en cours' }),
		).not.toBeInTheDocument()
	})

	/**
	 * Critère 6 : un aller-retour de visibilité proche d'un tic périodique déjà
	 * armé — les deux déclencheurs partagent le même `rafraichir()`, sans jamais
	 * se dédupliquer activement (accepté tel quel, idempotent, §2 hors
	 * périmètre) — ne doit produire ni exception ni état incohérent, y compris
	 * une fois le minuteur périodique réarmé après le retour.
	 *
	 * Précision (2e passage de revue de PR) : `hidden` désarme le minuteur
	 * (`clearInterval`), `visible` le réarme avec une période NEUVE de 5
	 * minutes — le tic déjà armé au montage ne « tombe » donc jamais après
	 * l'aller-retour, il est remplacé. Ce test avance jusqu'à l'échéance du
	 * minuteur RÉARMÉ (pas de l'ancien) : il prouve que la coexistence
	 * transition-de-visibilité + tic périodique reste saine après un
	 * aller-retour, pas un chevauchement de deux minuteurs simultanés (qui ne
	 * peut structurellement pas se produire, un seul `setInterval` existant à
	 * la fois).
	 */
	it('retour proche d un tic periodique : aucun crash, etat coherent', async () => {
		definirVisibilite('visible')
		const espionErreur = jest.spyOn(console, 'error').mockImplementation(() => {})
		const service = creerSeanceServiceFactice({
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: 0,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})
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

		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS - 1_000)
			await drainerMicrotaches()
		})

		// Aller-retour de visibilité juste avant que le tic périodique déjà armé
		// au montage ne tombe — deux `act()` séparés, jamais un seul : émis dans
		// le même `act`, React 18 coalesce les deux changements et
		// `useSyncExternalStore` ne voit jamais la transition (le snapshot final
		// égale celui déjà rendu) — trouvé en revue de PR tech-lead, le test ne
		// prouvait alors rien du chevauchement qu'il prétendait couvrir.
		await act(async () => {
			emettreChangement('hidden')
			await drainerMicrotaches()
		})
		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})

		// Le minuteur réarmé par `visible` repart d'une période neuve de 5
		// minutes (pas de reprise d'un compte à rebours antérieur) : avancer
		// jusqu'à son échéance réelle, pas les 1 s restantes de l'ancien tic.
		await act(async () => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
			await drainerMicrotaches()
		})

		expect(espionErreur).not.toHaveBeenCalled()
		expect(cumulEnTete()).toBe('0 min')

		espionErreur.mockRestore()
	})

	/**
	 * Critère 5 (contrat de design §3) : aucun état de chargement visuel
	 * (spinner/skeleton/opacité réduite/`aria-busy`) n'apparaît sur
	 * `BlocCumulJour` ni `CarteSeanceActive` pendant la fenêtre d'attente d'un
	 * rafraîchissement déclenché par `visibilitychange` — la valeur précédente
	 * reste affichée jusqu'à résolution (garde de non-effacement KR-038).
	 */
	it('aucun etat de chargement pendant l attente d un retour de visibilite', async () => {
		definirVisibilite('hidden')
		const seance: Seance = {
			id: 's1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const intervalle: IntervalleActif = { cible: { type: 'seance', idSeance: 's1' }, debut: T0 }

		let appelsCumul = 0
		let resoudreCumul: (valeur: CumulJour) => void = () => {}
		const promesseCumulEnAttente = new Promise<CumulJour>((resolve) => {
			resoudreCumul = resolve
		})

		const service = creerSeanceServiceFactice({
			seanceCourante: async () => seance,
			intervalleActif: async () => intervalle,
			cumulDuJour: () => {
				appelsCumul += 1
				if (appelsCumul === 1) {
					return Promise.resolve({
						jour: cleJour(T0),
						totalMs: 0,
						autreImposeMs: null,
						autreEnCours: false,
					})
				}
				return promesseCumulEnAttente
			},
		})
		const modeleService = creerModeleServiceFactice()

		const { container } = render(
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

		// Retour de visibilité : la lecture du cumul reste EN VOL.
		await act(async () => {
			emettreChangement('visible')
			await drainerMicrotaches()
		})

		// Toujours en attente : la valeur précédente reste affichée (garde de
		// non-effacement), et aucun état de chargement n'est apparu entre-temps.
		expect(cumulEnTete()).toBe('0 min')
		expect(container.innerHTML).not.toMatch(/aria-busy="true"/)
		expect(container.innerHTML.toLowerCase()).not.toMatch(/chargement|loading|spinner|skeleton/)

		await act(async () => {
			resoudreCumul({
				jour: cleJour(T0),
				totalMs: 5 * 60 * 1000,
				autreImposeMs: null,
				autreEnCours: false,
			})
			await drainerMicrotaches()
		})

		expect(cumulEnTete()).toBe('5 min')
	})
})
