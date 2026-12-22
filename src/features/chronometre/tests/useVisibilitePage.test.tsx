import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'

import { useVisibilitePage } from '../hooks/useVisibilitePage'

/**
 * Tests du hook `useVisibilitePage` — chronometre-it9.plan.md §7, lot 1.
 *
 * Piège jsdom anticipé au plan (§5 contrainte 5) : jsdom ne change jamais
 * `document.visibilityState` seul et n'émet aucun `visibilitychange` de
 * lui-même. Chaque test redéfinit la propriété avec `Object.defineProperty`
 * (getter), puis émet l'évènement à la main — restauré en `afterEach`, sinon
 * une redéfinition qui fuit empoisonnerait les suites suivantes (motif du
 * fichier neuf plutôt qu'un ajout à un fichier partagé).
 */

let etatVisibiliteJsdom: DocumentVisibilityState = 'visible'

function definirVisibilite(etat: DocumentVisibilityState): void {
	etatVisibiliteJsdom = etat
}

function emettreChangement(etat: DocumentVisibilityState): void {
	definirVisibilite(etat)
	document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
	etatVisibiliteJsdom = 'visible'
	Object.defineProperty(document, 'visibilityState', {
		configurable: true,
		get: () => etatVisibiliteJsdom,
	})
})

afterEach(() => {
	// Restaure le comportement natif de jsdom (toujours 'visible') plutôt que de
	// laisser la redéfinition en place pour les suites suivantes.
	Reflect.deleteProperty(document, 'visibilityState')
})

function compterEcouteursVisibilitychange(
	espion: jest.SpiedFunction<typeof document.addEventListener>,
): number {
	return espion.mock.calls.filter(([type]) => type === 'visibilitychange').length
}

describe('useVisibilitePage', () => {
	it('rend true si visible au montage', () => {
		definirVisibilite('visible')

		const { result } = renderHook(() => useVisibilitePage())

		expect(result.current).toBe(true)
	})

	it('rend false si cache au montage', () => {
		definirVisibilite('hidden')

		const { result } = renderHook(() => useVisibilitePage())

		expect(result.current).toBe(false)
	})

	it('bascule cache vers visible', () => {
		definirVisibilite('hidden')
		const { result } = renderHook(() => useVisibilitePage())
		expect(result.current).toBe(false)

		act(() => {
			emettreChangement('visible')
		})

		expect(result.current).toBe(true)
	})

	it('bascule visible vers cache', () => {
		definirVisibilite('visible')
		const { result } = renderHook(() => useVisibilitePage())
		expect(result.current).toBe(true)

		act(() => {
			emettreChangement('hidden')
		})

		expect(result.current).toBe(false)
	})

	it('demontage : ecouteur retire, aucune fuite au remontage, pas de double abonnement en StrictMode', () => {
		definirVisibilite('visible')
		const espionAjout = jest.spyOn(document, 'addEventListener')
		const espionRetrait = jest.spyOn(document, 'removeEventListener')

		const { result, unmount } = renderHook(() => useVisibilitePage(), { wrapper: StrictMode })
		expect(result.current).toBe(true)

		// StrictMode monte-démonte-remonte en synthétique avant que le second
		// abonnement, seul survivant, ne s'arme : au plus UN écouteur reste actif
		// à l'issue du montage — même garantie que useRafraichirPeriodiquement en
		// StrictMode (docs/WORKFLOW.md, Timer Safety règle 4).
		expect(
			compterEcouteursVisibilitychange(espionAjout) -
				compterEcouteursVisibilitychange(espionRetrait),
		).toBe(1)

		unmount()

		// Démontage : le seul abonnement restant est retiré, plus aucun actif.
		expect(
			compterEcouteursVisibilitychange(espionAjout) -
				compterEcouteursVisibilitychange(espionRetrait),
		).toBe(0)

		// Un évènement après démontage ne doit rien affecter — l'écouteur du hook
		// démonté a bien été retiré, ce n'est pas une résolution qui arrive en
		// retard : aucun `setState` sur un composant démonté, donc aucune erreur.
		const espionErreur = jest.spyOn(console, 'error').mockImplementation(() => {})
		act(() => {
			emettreChangement('hidden')
		})
		expect(espionErreur).not.toHaveBeenCalled()
		espionErreur.mockRestore()

		// Remontage : nouvelle instance indépendante, lit l'état courant (hidden)
		// au montage — aucune fuite d'abonnement du premier montage qui
		// dupliquerait les rappels ou fausserait cette lecture.
		const second = renderHook(() => useVisibilitePage())
		expect(second.result.current).toBe(false)
		expect(
			compterEcouteursVisibilitychange(espionAjout) -
				compterEcouteursVisibilitychange(espionRetrait),
		).toBe(1)

		espionAjout.mockRestore()
		espionRetrait.mockRestore()
	})

	it('deux instances montees simultanement restent synchronisees', () => {
		definirVisibilite('visible')
		const premiere = renderHook(() => useVisibilitePage())
		const seconde = renderHook(() => useVisibilitePage())
		expect(premiere.result.current).toBe(true)
		expect(seconde.result.current).toBe(true)

		act(() => {
			emettreChangement('hidden')
		})

		expect(premiere.result.current).toBe(false)
		expect(seconde.result.current).toBe(false)
	})
})
