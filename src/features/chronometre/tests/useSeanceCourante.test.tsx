import { act, renderHook, waitFor } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import { cleChronoIntervalleActif } from '../../../brain/persistenceKeys'
import { creerSeanceService, type ResumeSeance, type Seance } from '../../../brain/SeanceService'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { cleJour, type Horloge } from '../../../brain/utils/temps'
import { useSeanceCourante } from '../hooks/useSeanceCourante'

/**
 * Tests du hook `useSeanceCourante`.
 *
 * Itération 3 : aucun test n'est nommé pour ce fichier au §7 du plan (les tests
 * nommés portent sur `ActiveSessionCard` et `EcranAccueil`) — celui-ci couvre le
 * contrat propre du hook : composition de `seanceCourante()` +
 * `intervalleActif()`, dérivation de `debut`, `rafraichir`.
 *
 * Itération 5 (.claude/raffinage/chronometre-it5.plan.md §7) : `autreEnCours`
 * (dérivé de `intervalleActif().cible.type === 'autre'`) et le test nommé
 * « rejet géré » — `void charger()` gagne son `.catch()`, `chargement` ne reste
 * jamais bloqué à `true` (clôt l'open_question tech-lead PR it4).
 *
 * Itération 7 (.claude/raffinage/chronometre-it7.plan.md §7, lot 1) : deux tests
 * nommés supplémentaires pour les deux gardes posées dans `charger()` — le
 * compteur de génération (KR-038, un tic périodique lent ne doit jamais écraser
 * un geste plus récent) et le non-effacement de `cumul` sur un tic en échec.
 */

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

const T0 = 1_785_000_000_000
const DIX_MINUTES_MS = 10 * 60 * 1000

function monter(instantInitial = T0) {
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(instantInitial)
	const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	return { persistance, bus, horloge, service }
}

describe('useSeanceCourante', () => {
	it('rend courante null quand aucune seance n est active', async () => {
		const { service } = monter()
		const { result } = renderHook(() => useSeanceCourante(service))

		expect(result.current.chargement).toBe(true)

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante).toBeNull()
	})

	it('une seance demarree porte son statut et le debut de l intervalle actif', async () => {
		const { service } = monter()
		const seance = await service.creerEtDemarrer('vache')

		const { result } = renderHook(() => useSeanceCourante(service))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'demarre',
			debut: T0,
		})
	})

	it('une seance en pause porte debut null, l intervalle actif etant efface', async () => {
		const { service, horloge } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		const { result } = renderHook(() => useSeanceCourante(service))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'pause',
			debut: null,
		})
	})

	it('rafraichir relit la persistance apres une bascule externe au hook', async () => {
		const { service, horloge } = monter()
		const seance = await service.creerEtDemarrer('vache')

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante?.statut).toBe('demarre')

		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		// Le hook ne se resynchronise pas tout seul (pas de useEffect qui
		// souscrirait au bus dans cette iteration) : sans rafraichir(), la vue
		// reste perimee.
		expect(result.current.courante?.statut).toBe('demarre')

		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'pause',
			debut: null,
		})
	})

	it('demonte puis remonte relit la meme seance en pause depuis la persistance partagee', async () => {
		const persistance = creerPersistanceFactice()
		const horloge = creerHorlogePilotee(T0)
		const busAvant = creerEventBus()
		const serviceAvant = creerSeanceService({
			persistance,
			bus: busAvant,
			maintenant: horloge.maintenant,
		})
		const seance = await serviceAvant.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await serviceAvant.pauser(seance.id)

		const premier = renderHook(() => useSeanceCourante(serviceAvant))
		await waitFor(() => expect(premier.result.current.chargement).toBe(false))
		premier.unmount()

		const busApres = creerEventBus()
		const serviceApres = creerSeanceService({
			persistance,
			bus: busApres,
			maintenant: horloge.maintenant,
		})
		const second = renderHook(() => useSeanceCourante(serviceApres))
		await waitFor(() => expect(second.result.current.chargement).toBe(false))

		expect(second.result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'pause',
			debut: null,
		})
	})

	it('un intervalle actif qui vise une autre cible ne fait pas croire que la seance courante tourne', async () => {
		const { persistance, service } = monter()
		const seance = await service.creerEtDemarrer('vache')

		// Redirection manuelle de l intervalle actif vers une autre cible : jamais
		// un chemin de l API publique, mais l invariant doit tenir quand meme --
		// meme motif que les cas de pointeur corrompu de SeanceService.test.ts.
		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'seance', idSeance: 'une-autre-seance' }, debut: T0 },
			},
		])

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))

		expect(result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'demarre',
			debut: null,
		})
	})

	it('autreEnCours vaut true exactement quand l intervalle actif vise autre, meme sans seance courante', async () => {
		const { service } = monter()

		await service.demarrerAutre()

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))

		expect(result.current.courante).toBeNull()
		expect(result.current.autreEnCours).toBe(true)
	})

	it('autreEnCours vaut true et courante porte la seance mise en pause par Autre', async () => {
		const { service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		await service.demarrerAutre()

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))

		expect(result.current.autreEnCours).toBe(true)
		expect(result.current.courante).toEqual({
			id: seance.id,
			reference: 'vache',
			statut: 'pause',
			debut: null,
		})
	})

	it('rejet gere : le rejet de charger() est catche, chargement ne reste jamais bloque a true', async () => {
		const service = creerSeanceServiceFactice({
			seanceCourante: () => Promise.reject(new Error('lecture indisponible')),
			intervalleActif: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useSeanceCourante(service))

		expect(result.current.chargement).toBe(true)

		// Sans `.catch()`, cette promesse resterait rejetée sans jamais retomber
		// `chargement` à false — le hook resterait figé sur la coquille vide.
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante).toBeNull()
		// `cumul` retombe à `null` : l'en-tête n'affiche aucun nombre plutôt qu'un
		// zéro qui se ferait passer pour une mesure.
		expect(result.current.cumul).toBeNull()
	})

	/**
	 * Test nommé itération 6 (.claude/raffinage/chronometre-it6.plan.md §7,
	 * contrainte de lot §5.1) : le cumul rejoint le `Promise.all` EXISTANT — pas
	 * de second hook, pas de second `rafraichir`, pas de ticker.
	 */
	it('le cumul entre dans le meme chargement que la seance courante, un seul appel a cumulDuJour par charger()', async () => {
		const jour = cleJour(T0)
		const espionCumul = jest.fn(async () => ({
			jour,
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		}))
		const service = creerSeanceServiceFactice({ cumulDuJour: espionCumul })

		const { result } = renderHook(() => useSeanceCourante(service))

		// Pendant le chargement, aucun cumul : le nombre n'apparaît pas avant sa
		// lecture, il ne part pas d'un zéro provisoire.
		expect(result.current.chargement).toBe(true)
		expect(result.current.cumul).toBeNull()

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.cumul).toEqual({
			jour,
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
		// UN seul appel pour le montage — un second hook, ou un `useEffect` qui
		// recopierait le cumul, en produirait deux.
		expect(espionCumul).toHaveBeenCalledTimes(1)

		// `rafraichir()` (le même que celui qu'appellent soumettre/basculerSeance/
		// basculerAutre) relit tout d'un bloc : exactement un appel de plus.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(espionCumul).toHaveBeenCalledTimes(2)
	})

	it('le cumul suit la persistance apres une pause, sans second appel ni second hook', async () => {
		const { service, horloge } = monter()
		const seance = await service.creerEtDemarrer('vache')

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		// Rien d'écoulé au montage : l'intervalle vient de s'ouvrir.
		expect(result.current.cumul).toEqual({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})

		horloge.avancerDe(DIX_MINUTES_MS)

		// Le hook ne se resynchronise pas tout seul : sans `rafraichir()`, le nombre
		// affiché ne bouge pas d'une milliseconde — c'est exactement « Pas de temps
		// réel » (CA-CHR-1), et c'est ce que garantit l'absence de ticker.
		expect(result.current.cumul?.totalMs).toBe(0)

		await service.pauser(seance.id)
		await act(async () => {
			await result.current.rafraichir()
		})

		expect(result.current.cumul).toEqual({
			jour: cleJour(T0),
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	/**
	 * Test nommé — revue de PR tech-lead it6 (finding majeur) : les trois lectures
	 * du `Promise.all` n'ont pas la même surface d'échec. `cumulDuJour` (2 ×
	 * `keys()` + N × `get()`) peut rejeter alors que `seanceCourante`/
	 * `intervalleActif` (un `get()` chacun) réussissent — son rejet ne doit ni
	 * effacer la séance courante, ni faire rejeter `rafraichir()`.
	 */
	it('un cumul en echec laisse la seance courante intacte et ne fait pas rejeter rafraichir', async () => {
		const seanceFactice: Seance = {
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const service = creerSeanceServiceFactice({
			seanceCourante: async () => seanceFactice,
			intervalleActif: async () => ({
				cible: { type: 'seance', idSeance: 'seance-1' },
				debut: T0,
			}),
			cumulDuJour: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useSeanceCourante(service))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		// La seance courante est intacte malgre l echec du cumul : les trois
		// lectures ne sont plus tout-ou-rien.
		expect(result.current.courante).toEqual({
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre',
			debut: T0,
		})
		expect(result.current.cumul).toBeNull()

		// rafraichir() ne rejette jamais du seul fait que cumulDuJour echoue : un
		// second appel garde la meme forme, rien n est jete sur le test-runner.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.courante?.statut).toBe('demarre')
		expect(result.current.cumul).toBeNull()
	})

	/**
	 * Test nommé itération 7 (.claude/raffinage/chronometre-it7.plan.md §7, KR-038,
	 * critère 5) : un tic périodique lent, émis AVANT un geste de l’artisane qui
	 * résout plus vite, ne doit jamais écraser l'état que ce geste a déjà posé
	 * une fois qu'il résout APRÈS coup — le compteur de génération de `charger()`
	 * protège cette course.
	 */
	it('un tic qui resout apres un geste n ecrase pas l etat plus recent', async () => {
		const seanceRapide: Seance = {
			id: 'seance-rapide',
			reference: 'rapide',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const seanceLente: Seance = {
			id: 'seance-lente',
			reference: 'lent',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}

		let resoudreMontage: (valeur: Seance | null) => void = () => {}
		const promesseMontage = new Promise<Seance | null>((resolve) => {
			resoudreMontage = resolve
		})
		let resoudreTic: (valeur: Seance | null) => void = () => {}
		const promesseTic = new Promise<Seance | null>((resolve) => {
			resoudreTic = resolve
		})

		let appels = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: () => {
				appels += 1
				if (appels === 1) {
					// Chargement au montage (génération 1).
					return promesseMontage
				}
				if (appels === 2) {
					// Le tic périodique (génération 2) — reste en vol.
					return promesseTic
				}
				// Le geste de l’artisane (génération 3) — résout tout de suite.
				return Promise.resolve(seanceRapide)
			},
			intervalleActif: async () => null,
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: 0,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		resoudreMontage(null)
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.courante).toBeNull()

		// Le tic périodique part en premier (génération 2) mais reste en vol :
		// sa promesse n'est volontairement pas attendue ici.
		let promesseAppelTic: Promise<void> = Promise.resolve()
		act(() => {
			promesseAppelTic = result.current.rafraichir()
		})

		// Le geste de l’artisane part ensuite (génération 3) et résout aussitôt.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.courante).toEqual({
			id: 'seance-rapide',
			reference: 'rapide',
			statut: 'demarre',
			debut: null,
		})

		// Le tic périodique résout enfin, en retard : sa génération (2) n'est plus
		// la plus récente (3 l'a emportée) — son écriture est ignorée.
		await act(async () => {
			resoudreTic(seanceLente)
			await promesseAppelTic
		})
		expect(result.current.courante).toEqual({
			id: 'seance-rapide',
			reference: 'rapide',
			statut: 'demarre',
			debut: null,
		})
	})

	/**
	 * Test nommé — QA (revue de PR it7) : le test précédent exerce la garde de
	 * génération dans le CORPS de `charger()` (deux appels de `rafraichir()`),
	 * mais jamais sa seconde moitié — le `.catch()` de l'EFFET DE MONTAGE
	 * (contrainte non négociable du plan §5 : « La garde de génération protège
	 * aussi le `.catch()` de l'effet de montage, pas seulement le corps de
	 * `charger()` »). Une mutation qui neutraliserait `generation !==
	 * generationRef.current` dans CE `.catch()` (en laissant `!monteRef.current`
	 * intact) laissait les 72 tests de `chronometre` verts avant l'ajout de ce
	 * test — reproduit ici : le chargement de montage (génération 1) reste en vol
	 * pendant qu'un geste plus récent (génération 2) écrit déjà un état, puis
	 * rejette en retard.
	 */
	it('un montage qui rejette apres un geste plus recent n efface pas l etat qu il a deja pose', async () => {
		const seanceRecente: Seance = {
			id: 'seance-recente',
			reference: 'recente',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}

		let rejeterMontage: (raison: unknown) => void = () => {}
		const promesseMontage = new Promise<Seance | null>((_resolve, reject) => {
			rejeterMontage = reject
		})

		let appels = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: () => {
				appels += 1
				if (appels === 1) {
					// Chargement au montage (génération 1) — reste en vol, rejettera
					// APRÈS le geste plus récent ci-dessous.
					return promesseMontage
				}
				// Geste plus récent (génération 2) — résout tout de suite.
				return Promise.resolve(seanceRecente)
			},
			intervalleActif: async () => null,
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: 0,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		expect(result.current.chargement).toBe(true)

		// Le geste (génération 2) résout avant le chargement de montage.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.courante).toEqual({
			id: 'seance-recente',
			reference: 'recente',
			statut: 'demarre',
			debut: null,
		})

		// Le chargement de montage (génération 1) rejette maintenant, en retard :
		// sans la garde de génération sur CE `.catch()`, son repli
		// (chargement:false, courante:null, cumul:null) écraserait l'état plus
		// récent que le geste vient de poser.
		await act(async () => {
			rejeterMontage(new Error('lecture indisponible'))
			for (let tour = 0; tour < 20; tour += 1) {
				await Promise.resolve()
			}
		})

		expect(result.current.chargement).toBe(false)
		expect(result.current.courante).toEqual({
			id: 'seance-recente',
			reference: 'recente',
			statut: 'demarre',
			debut: null,
		})
	})

	/**
	 * Test nommé — Tech Lead (revue de PR it7, mineur 3) : si la lecture de
	 * montage ET un tic plus récent échouent TOUS LES DEUX, le tic plus récent
	 * échoue en silence — son propre `charger()` rejette avant d'écrire quoi que
	 * ce soit (aucun `setEtat`, garde de génération). Le repli du `.catch()` de
	 * montage était jusqu'ici entièrement sauté par la garde de génération
	 * (« periodique périmée ») : `chargement` restait bloqué à `true` jusqu'au
	 * tic suivant — la garantie d'it5 (« chargement ne reste jamais bloqué à
	 * true ») se rouvrait dans ce cas précis. Corrigé en posant `chargement:
	 * false` même dans la branche « génération périmée », sans toucher
	 * `courante`/`cumul` (protégés, aucune vraie donnée n'a été perdue).
	 */
	it('montage et tic plus recent echouent tous les deux : chargement ne reste jamais bloque a true', async () => {
		let rejeterMontage: (raison: unknown) => void = () => {}
		const promesseMontage = new Promise<Seance | null>((_resolve, reject) => {
			rejeterMontage = reject
		})
		let rejeterTic: (raison: unknown) => void = () => {}
		const promesseTic = new Promise<Seance | null>((_resolve, reject) => {
			rejeterTic = reject
		})

		let appels = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: () => {
				appels += 1
				if (appels === 1) {
					// Chargement au montage (génération 1) — reste en vol.
					return promesseMontage
				}
				// Tic plus récent (génération 2) — reste en vol aussi.
				return promesseTic
			},
			intervalleActif: async () => null,
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: 0,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		expect(result.current.chargement).toBe(true)

		// Le tic plus récent (génération 2) part avant que le montage
		// (génération 1) n'ait résolu.
		let promesseAppelTic: Promise<void> = Promise.resolve()
		act(() => {
			promesseAppelTic = result.current.rafraichir().catch(() => {})
		})

		// Il échoue en premier : son propre `charger()` rejette avant d'écrire
		// quoi que ce soit — l'état reste celui du montage (`chargement: true`).
		await act(async () => {
			rejeterTic(new Error('lecture indisponible'))
			await promesseAppelTic
		})
		expect(result.current.chargement).toBe(true)

		// Le montage échoue à son tour, en retard, génération périmée (1 ≠ 2) :
		// sans le correctif, ce repli était entièrement sauté et `chargement`
		// restait bloqué à `true` — figé jusqu'au tic suivant (5 minutes).
		await act(async () => {
			rejeterMontage(new Error('lecture indisponible'))
			for (let tour = 0; tour < 20; tour += 1) {
				await Promise.resolve()
			}
		})

		expect(result.current.chargement).toBe(false)
		expect(result.current.courante).toBeNull()
		expect(result.current.cumul).toBeNull()
	})

	/**
	 * Test nommé itération 7 (.claude/raffinage/chronometre-it7.plan.md §7,
	 * critère 4) : un tic dont la lecture de `cumulDuJour()` échoue (rattrapée en
	 * interne par `.catch(() => null)`) ne doit jamais effacer un cumul déjà
	 * affiché — `cumul: cumul ?? precedent.cumul`, jamais `null` après un premier
	 * succès.
	 */
	it('un tic en echec n efface jamais un cumul deja affiche', async () => {
		const jour = cleJour(T0)
		let appels = 0
		const service = creerSeanceServiceFactice({
			cumulDuJour: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve({
						jour,
						totalMs: DIX_MINUTES_MS,
						autreImposeMs: null,
						autreEnCours: false,
					})
				}
				return Promise.reject(new Error('lecture indisponible'))
			},
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.cumul).toEqual({
			jour,
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})

		// Tic en échec (deuxième appel à cumulDuJour) : la valeur déjà affichée
		// reste intacte, jamais retombée à null.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.cumul).toEqual({
			jour,
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	/**
	 * Test nommé itération 12 (.claude/raffinage/chronometre-it12.plan.md §7,
	 * critère #7, KR-038) : `listerSeances()` rejette au tic — même garde de
	 * non-effacement que `cumul` (`nonTerminees: liste ?? precedent.nonTerminees`) :
	 * la zone d'action ne se vide jamais du seul fait d'une lecture en échec.
	 */
	it('nonTerminees conserve la valeur precedente si la 4e lecture echoue', async () => {
		const seanceFactice: Seance = {
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const resume: ResumeSeance = {
			seance: seanceFactice,
			dernierJour: null,
			totalFabricationMs: 0,
		}
		// it15 : `OccupantZone` porte en plus le temps de fabrication LU et le fait
		// que l'intervalle actif visait cette séance — les deux moitiés du chrono
		// affiché sur la carte.
		const occupantAttendu = {
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre' as const,
			totalFabricationMs: 0,
			enCours: true,
		}
		let appels = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: async () => seanceFactice,
			intervalleActif: async () => ({
				cible: { type: 'seance', idSeance: 'seance-1' },
				debut: T0,
			}),
			listerSeances: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([resume])
				}
				return Promise.reject(new Error('lecture indisponible'))
			},
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.nonTerminees).toEqual([occupantAttendu])

		// Tic en échec (deuxième appel à listerSeances) : la valeur déjà affichée
		// reste intacte, chargement ne reste pas bloqué à true.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.chargement).toBe(false)
		expect(result.current.nonTerminees).toEqual([occupantAttendu])
	})

	/**
	 * Test nommé itération 12 (.claude/raffinage/chronometre-it12.plan.md §7,
	 * critère #7, KR-038) : `nonTerminees` hérite de la MÊME garde de génération
	 * que `courante`/`cumul` — un tic lent qui résoudrait après un geste plus
	 * récent ne doit jamais écraser l'état que ce geste a déjà posé.
	 */
	it('nonTerminees et cumul partagent la meme generation (KR-038)', async () => {
		const seanceFactice: Seance = {
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const resumeRecent: ResumeSeance = {
			seance: seanceFactice,
			dernierJour: null,
			totalFabricationMs: 0,
		}
		const resumePerime: ResumeSeance = {
			seance: { ...seanceFactice, reference: 'perime' },
			dernierJour: null,
			totalFabricationMs: 0,
		}

		let resoudreMontage: (valeur: readonly ResumeSeance[]) => void = () => {}
		const promesseMontage = new Promise<readonly ResumeSeance[]>((resolve) => {
			resoudreMontage = resolve
		})
		let resoudreTic: (valeur: readonly ResumeSeance[]) => void = () => {}
		const promesseTic = new Promise<readonly ResumeSeance[]>((resolve) => {
			resoudreTic = resolve
		})

		let appels = 0
		const service = creerSeanceServiceFactice({
			seanceCourante: async () => seanceFactice,
			intervalleActif: async () => ({
				cible: { type: 'seance', idSeance: 'seance-1' },
				debut: T0,
			}),
			listerSeances: () => {
				appels += 1
				if (appels === 1) {
					// Chargement au montage (génération 1).
					return promesseMontage
				}
				if (appels === 2) {
					// Le tic périodique (génération 2) — reste en vol.
					return promesseTic
				}
				// Le geste de l’artisane (génération 3) — résout tout de suite.
				return Promise.resolve([resumeRecent])
			},
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		resoudreMontage([])
		await waitFor(() => expect(result.current.chargement).toBe(false))

		// Le tic périodique part en premier (génération 2) mais reste en vol.
		let promesseAppelTic: Promise<void> = Promise.resolve()
		act(() => {
			promesseAppelTic = result.current.rafraichir()
		})

		// Le geste de l’artisane part ensuite (génération 3) et résout aussitôt.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.nonTerminees).toEqual([
			{
				id: 'seance-1',
				reference: 'vache',
				statut: 'demarre',
				totalFabricationMs: 0,
				enCours: true,
			},
		])

		// Le tic périodique résout enfin, en retard, avec une donnée PÉRIMÉE : sa
		// génération (2) n'est plus la plus récente (3 l'a emportée), son écriture
		// est ignorée.
		await act(async () => {
			resoudreTic([resumePerime])
			await promesseAppelTic
		})
		expect(result.current.nonTerminees).toEqual([
			{
				id: 'seance-1',
				reference: 'vache',
				statut: 'demarre',
				totalFabricationMs: 0,
				enCours: true,
			},
		])
	})

	/**
	 * Tests d'épinglage — QA (revue avant porte utilisateur, chronometre-it12).
	 * Le plan §5 présuppose `courante` présente dans `listerSeances()` ; ces deux
	 * cas (absence, statuts divergents pour le MÊME id) n'y sont pas décrits.
	 * Ces tests épinglent le comportement RÉEL d'`assemblerNonTerminees` sans le
	 * changer — un changement de règle d'état appartient au comité, pas à un lot
	 * d'exécution (voir compte rendu de lot : point remonté en écart/BLOCAGE).
	 */
	describe('assemblerNonTerminees — comportement epingle sur les cas non decrits par le plan', () => {
		it('courante absente de listerSeances() : une entree est synthetisee depuis seanceCourante()', async () => {
			const seanceFactice: Seance = {
				id: 'seance-1',
				reference: 'vache',
				statut: 'demarre',
				quantite: null,
				prixUnitaire: null,
				creeeLe: T0,
			}
			const service = creerSeanceServiceFactice({
				seanceCourante: async () => seanceFactice,
				intervalleActif: async () => ({
					cible: { type: 'seance', idSeance: 'seance-1' },
					debut: T0,
				}),
				// `listerSeances()` ne porte PAS `courante` — deux lectures
				// indépendantes désynchronisées (même montage que
				// EcranAccueil.arrierePlan.test.tsx, hors lot).
				listerSeances: async () => [],
			})

			const { result } = renderHook(() => useSeanceCourante(service))
			await waitFor(() => expect(result.current.chargement).toBe(false))

			// Comportement épinglé : une entrée est SYNTHÉTISÉE depuis la séance déjà
			// lue par `seanceCourante()` — {id, reference, statut} seulement (minor
			// accepté n°1, revue tech-lead it12) : aucun appel à `listerSeances()`
			// supplémentaire, aucune vraie lecture de journée. it15 : son temps de
			// fabrication vaut donc `null` — NON LU, et surtout pas « 0 mesuré ».
			expect(result.current.nonTerminees).toEqual([
				{
					id: 'seance-1',
					reference: 'vache',
					statut: 'demarre',
					totalFabricationMs: null,
					enCours: false,
				},
			])
		})

		/**
		 * Cas non décrit par le plan (§5 présuppose une seule vérité de statut) :
		 * la MÊME séance porte un statut différent selon la lecture qui la
		 * rapporte. Comportement épinglé : `listerSeances()` l'EMPORTE pour
		 * l'AFFICHAGE de cet occupant — `courante.statut` (lu séparément) n'écrase
		 * jamais l'entrée déjà présente. Conséquence non triviale, remontée en
		 * écart/BLOCAGE plutôt que corrigée ici : si les deux lectures divergent
		 * un jour en production (fenêtre de course étroite, hors de la garde de
		 * génération KR-038 qui protège seulement ENTRE deux appels de
		 * `charger()`, jamais À L'INTÉRIEUR d'un seul), la zone peut montrer un
		 * occupant « en pause, reprenable » alors qu'il tourne réellement (ou
		 * l'inverse) — un tap dessus resterait sans danger côté service
		 * (`reprendre()` sur une séance déjà démarrée avec son propre intervalle
		 * est un no-op idempotent, `reprendreImpl`), mais l'affichage resterait
		 * trompeur jusqu'au prochain rafraîchissement.
		 *
		 * G4 — .claude/raffinage/chronometre-it13.plan.md §7/§8 (désaccord #4) :
		 * ce comportement n'est PAS un défaut d'it13. CA-CHR-5 exige que le mot
		 * d'état affiché soit `LIBELLES_ETAT[etat]` — c'est `listerSeances()` qui
		 * fixe cet `etat` pour l'affichage, au caractère près, y compris dans ce
		 * cas divergent ; `courante.statut` ne le recouvre jamais. Intitulé et
		 * commentaire seuls modifiés ici, comportement et assertions inchangés.
		 */
		it('meme id, statuts divergents entre les deux lectures : listerSeances() l emporte pour l affichage (CA-CHR-5)', async () => {
			const jour = cleJour(T0)
			const seanceCourantePercue: Seance = {
				id: 'seance-1',
				reference: 'vache',
				statut: 'demarre',
				quantite: null,
				prixUnitaire: null,
				creeeLe: T0,
			}
			const resumeListerSeances: ResumeSeance = {
				seance: { ...seanceCourantePercue, statut: 'pause' },
				dernierJour: jour,
				totalFabricationMs: DIX_MINUTES_MS,
			}
			const service = creerSeanceServiceFactice({
				seanceCourante: async () => seanceCourantePercue,
				intervalleActif: async () => ({
					cible: { type: 'seance', idSeance: 'seance-1' },
					debut: T0,
				}),
				listerSeances: async () => [resumeListerSeances],
			})

			const { result } = renderHook(() => useSeanceCourante(service))
			await waitFor(() => expect(result.current.chargement).toBe(false))

			// `courante.statut` (exposé séparément par le hook) reste 'demarre' —
			// lu directement depuis `seanceCourante()`, jamais recalculé.
			expect(result.current.courante?.statut).toBe('demarre')
			// L'occupant de la zone, lui, porte le statut de `listerSeances()` tel
			// quel ('pause') : AUCUNE fusion, AUCUNE priorité donnée à `courante`
			// quand l'id est déjà présent dans la liste.
			expect(result.current.nonTerminees).toEqual([
				{
					id: 'seance-1',
					reference: 'vache',
					statut: 'pause',
					totalFabricationMs: DIX_MINUTES_MS,
					// it15 : `enCours` suit l'INTERVALLE (qui vise bien cette séance),
					// jamais le statut affiché. C'est l'intervalle qui a décidé si
					// `listerSeances()` comptait un écoulé — s'aligner sur le statut
					// ferait sauter le nombre au premier désaccord entre les deux
					// lectures, précisément le cas de ce test.
					enCours: true,
				},
			])
			expect(result.current.nonTerminees[0]?.statut).toBe('pause')
		})
	})

	/**
	 * Test nommé — MAJOR, revue tech-lead it12 (NON APPROUVÉ, corrigé dans ce
	 * même lot) : `listerSeances()` rejette DÈS LE MONTAGE, avant que
	 * `precedent.nonTerminees` n'ait jamais porté autre chose que l'état initial
	 * ([]). Avant correctif, `nonTerminees ?? precedent.nonTerminees` retombait
	 * sur [] alors que `seance` est `demarre` — la zone se serait rendue VIDE
	 * (aplat de 196px sans carte ni pilule) PENDANT qu'un chronomètre tourne.
	 * `repliNonTerminees` synthétise `courante` seule dans ce cas précis.
	 */
	it('listerSeances rejette au montage : la carte de courante est quand meme rendue', async () => {
		const seanceFactice: Seance = {
			id: 'seance-1',
			reference: 'vache',
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		}
		const service = creerSeanceServiceFactice({
			seanceCourante: async () => seanceFactice,
			intervalleActif: async () => ({
				cible: { type: 'seance', idSeance: 'seance-1' },
				debut: T0,
			}),
			listerSeances: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useSeanceCourante(service))
		await waitFor(() => expect(result.current.chargement).toBe(false))

		// La carte de `courante` reste présente : jamais une zone vide pendant
		// qu'un chronomètre tourne, même si la toute première lecture de
		// `listerSeances()` échoue.
		expect(result.current.nonTerminees).toEqual([
			{
				id: 'seance-1',
				reference: 'vache',
				statut: 'demarre',
				// it15 : la lecture a ECHOUE, le temps n'a donc ete mesure nulle part.
				// `null` et pas 0 — la carte n'affichera aucune duree plutot qu'un
				// « 0 min » faux sur une seance qui tourne.
				totalFabricationMs: null,
				enCours: false,
			},
		])
		expect(result.current.courante?.statut).toBe('demarre')
	})
})
