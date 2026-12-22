import { act, renderHook, waitFor } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import { creerModeleService } from '../../../brain/ModeleService'
import { creerSeanceService } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import type { Horloge } from '../../../brain/utils/temps'
import { useVivierCatalogue } from '../hooks/useVivierCatalogue'

/**
 * Itération 4 (.claude/raffinage/chronometre-it4.plan.md §7) : « charge au
 * montage » — motif `useSeanceCourante` (chargement initial, `monteRef`).
 *
 * Itération 5 de `chronometre` (.claude/raffinage/chronometre-it5.plan.md §7) :
 * « rejet géré » — `void charger()` gagne son `.catch()`, `chargement` ne reste
 * jamais bloqué à `true` (clôt l'open_question tech-lead PR it4).
 *
 * Itération 1 d'`autocompletion-reference`
 * (.claude/raffinage/autocompletion-reference-it1.plan.md §4/§7 lot B geste 2) :
 * le hook gagne `vivier` (`suggestionsCatalogue()`, non tronqué). Un test nommé
 * prouve que le compteur de génération (KR-038) empêche une lecture concurrente
 * périmée d'écraser un état plus récent.
 *
 * **2026-08-28, demande utilisatrice** : la rangée de pastilles « Les créations
 * les plus courantes » est retirée. Le hook ne lit donc plus
 * `ModeleService.raccourcisCatalogue(limite)` et n'expose plus `libelles` — il
 * ne reste qu'une lecture, `suggestionsCatalogue()`, et son `vivier` NON
 * tronqué. Toutes les assertions de ce fichier basculent sur cette lecture-là ;
 * le test de troncature « au plus 3 libellés » part avec le plafond qu'il
 * mesurait. Ce qui est PRÉSERVÉ : les trois contrats qui n'avaient rien à voir
 * avec les pastilles — rejet géré, compteur de génération, `rafraichir()` sans
 * flash de coquille vide.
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

describe('useVivierCatalogue', () => {
	it('charge le vivier depuis ModeleService.suggestionsCatalogue, sur services REELS', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)
		const seanceService = creerSeanceService({
			persistance,
			bus,
			maintenant: horloge.maintenant,
		})
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: seanceService,
		})

		// Pause entre chaque création (KR-010) : `creerEtDemarrer` n'a aucune garde
		// d'intervalle libre.
		async function chronometrer(reference: string): Promise<void> {
			const seance = await seanceService.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await seanceService.pauser(seance.id)
			horloge.avancerDe(DIX_MINUTES_MS)
		}

		await chronometrer('vache')
		await chronometrer('mobile foret')
		await chronometrer('lapin')
		await chronometrer('ours')

		// Le vivier sort du CATALOGUE (union ordonnée) : sans ces créations, il
		// resterait vide malgré l'historique de séances ci-dessus.
		await modeleService.creer('vache', 10)
		await modeleService.creer('mobile foret', 10)
		await modeleService.creer('lapin', 10)
		await modeleService.creer('ours', 10)

		const { result } = renderHook(() => useVivierCatalogue(modeleService))

		expect(result.current.chargement).toBe(true)
		expect(result.current.vivier).toEqual([])

		await waitFor(() => expect(result.current.chargement).toBe(false))
		// Les QUATRE, jamais un sous-ensemble : le vivier n'a AUCUN plafond, c'est
		// l'écran qui le resserre à la frappe (`resserrerParSaisie`).
		expect(result.current.vivier).toHaveLength(4)
	})

	it('rejet gere : le rejet de charger() est catche, chargement ne reste jamais bloque a true', async () => {
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => Promise.reject(new Error('lecture indisponible')),
		})

		const { result } = renderHook(() => useVivierCatalogue(modeleService))

		expect(result.current.chargement).toBe(true)

		// Sans `.catch()`, cette promesse resterait rejetée sans jamais retomber
		// `chargement` à false — le hook resterait figé sur la coquille vide.
		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.vivier).toEqual([])
	})

	it('le vivier est rendu COMPLET, jamais tronque par le hook', async () => {
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['vache', 'lapin', 'mobile foret', 'ours'],
		})

		const { result } = renderHook(() => useVivierCatalogue(modeleService))

		await waitFor(() => expect(result.current.chargement).toBe(false))

		expect(result.current.vivier).toEqual(['vache', 'lapin', 'mobile foret', 'ours'])
	})

	/**
	 * KR-038, compteur de génération : un premier `rafraichir()` lent qui
	 * résout APRÈS un second `rafraichir()` plus rapide ne doit jamais écraser
	 * l'état posé par ce second, plus récent — sans quoi une réponse périmée
	 * gagnerait la course simplement parce qu'elle est arrivée en dernier sur
	 * le fil d'exécution.
	 */
	it('une seconde lecture concurrente n ecrase pas un etat plus recent', async () => {
		let resoudrePremiereLecture: (valeur: readonly string[]) => void = () => {}
		const premiereLecture = new Promise<readonly string[]>((resolve) => {
			resoudrePremiereLecture = resolve
		})
		let appel = 0
		const suggestionsCatalogue = jest.fn(async (): Promise<readonly string[]> => {
			appel += 1
			// Premier appel (montage) : lent, résolu à la main plus bas — APRÈS le
			// second. Deuxième appel (rafraichir explicite) : rapide, résout tout de
			// suite avec un résultat différent.
			return appel === 1 ? premiereLecture : ['plus recent']
		})
		const modeleService = creerModeleServiceFactice({ suggestionsCatalogue })

		const { result } = renderHook(() => useVivierCatalogue(modeleService))

		// Second `rafraichir()` déclenché et résolu AVANT la première lecture
		// (celle du montage) — sa génération est donc plus récente.
		await act(async () => {
			await result.current.rafraichir()
		})
		expect(result.current.vivier).toEqual(['plus recent'])

		// La première lecture (montage), plus lente, résout maintenant — en
		// dernier sur le fil d'exécution, mais avec la génération la plus
		// ANCIENNE : elle ne doit rien écraser.
		await act(async () => {
			resoudrePremiereLecture(['perime'])
			await Promise.resolve()
			await Promise.resolve()
		})

		expect(result.current.vivier).toEqual(['plus recent'])
		expect(result.current.chargement).toBe(false)
	})

	/**
	 * Revue tech-lead PR (minor m2, puis minor m8,
	 * .claude/raffinage/autocompletion-reference-it1.plan.md) : le compteur de
	 * génération reprend aussi le rôle de l'ancien `monteRef` — le cleanup de
	 * l'effet de montage avance la génération au démontage, pour qu'une lecture
	 * qui résout après ne pose plus jamais `setEtat` sur un composant mort.
	 *
	 * **Ce test ne peut pas rougir** (m8) : RTL fige `result.current` après
	 * `unmount()` quoi qu'il arrive, et React 18 avale silencieusement un
	 * `setEtat` posé sur un composant démonté — sans avertissement, sans effet
	 * observable. Les deux assertions ci-dessous passent identiquement avec ou
	 * sans la ligne de cleanup qu'elles prétendent épingler. Il documente
	 * l'INTENTION du correctif — le cleanup existe, la génération avance au
	 * démontage — pas une preuve : la garantie réelle (aucune écriture sur un
	 * composant mort) est invisible aux instruments de ce dépôt, même doctrine
	 * que les trois points laissés en porte humaine par le lot A.
	 */
	it('le demontage avance la generation, intention non assertable', async () => {
		let resoudreLecture: (valeur: readonly string[]) => void = () => {}
		const lectureEnVol = new Promise<readonly string[]>((resolve) => {
			resoudreLecture = resolve
		})
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => lectureEnVol,
		})

		const { result, unmount } = renderHook(() => useVivierCatalogue(modeleService))

		unmount()

		await act(async () => {
			resoudreLecture(['perime'])
			await Promise.resolve()
			await Promise.resolve()
		})

		// Ces deux assertions tiennent AVEC ou SANS le cleanup de démontage — voir
		// le commentaire d'en-tête. Conservées pour documenter l'état attendu,
		// jamais lues comme une preuve.
		expect(result.current.chargement).toBe(true)
		expect(result.current.vivier).toEqual([])
	})

	/**
	 * Contrainte dure du plan (.claude/raffinage/catalogue-it5.plan.md §5 lot 2,
	 * contrainte 2) : un retour sur l'écran ne doit jamais faire flasher la
	 * coquille vide — `rafraichir()` relit et remplace le vivier, mais ne
	 * repasse jamais `chargement` à `true` après un premier chargement réussi.
	 * C'est ce qui rend `useRafraichirAuRetour(auSommet, rafraichir)` sûr côté
	 * `EcranAccueil` (KR-028).
	 */
	it('rafraichir() relit sans repasser chargement a true', async () => {
		let appels = 0
		const suggestionsCatalogue = jest.fn(async (): Promise<readonly string[]> => {
			appels += 1
			return appels === 1 ? ['vache'] : []
		})
		const modeleService = creerModeleServiceFactice({ suggestionsCatalogue })

		const { result } = renderHook(() => useVivierCatalogue(modeleService))

		await waitFor(() => expect(result.current.chargement).toBe(false))
		expect(result.current.vivier).toEqual(['vache'])

		await act(async () => {
			await result.current.rafraichir()
		})

		// `chargement` n'est jamais repassé à `true` — observé au repos, APRÈS la
		// résolution de `rafraichir()` : aucun flash de coquille vide.
		expect(result.current.chargement).toBe(false)
		expect(result.current.vivier).toEqual([])
		expect(suggestionsCatalogue).toHaveBeenCalledTimes(2)
	})
})
