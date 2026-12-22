import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'

import { useRafraichirPeriodiquement } from '../hooks/useRafraichirPeriodiquement'

/**
 * Tests du hook `useRafraichirPeriodiquement` — itération 7
 * (.claude/raffinage/chronometre-it7.plan.md §7, lot 1).
 *
 * Isolé de `SeanceService`/`useSeanceCourante` : ce fichier ne prouve que la
 * mécanique du minuteur (forme imposée par le plan, Timer Safety règle 5), pas
 * ce qui se relit. `jest.useFakeTimers()` couvre l'intégralité du fichier —
 * aucune assertion ne dépend de l'horloge réelle.
 */

const CINQ_MINUTES_MS = 5 * 60 * 1000

beforeEach(() => {
	jest.useFakeTimers()
})

afterEach(() => {
	jest.useRealTimers()
})

describe('useRafraichirPeriodiquement', () => {
	it('le cumul se relit tout seul a chaque tranche de 5 minutes, sans geste', () => {
		const rafraichir = jest.fn(async () => {})
		renderHook(() => useRafraichirPeriodiquement(true, CINQ_MINUTES_MS, rafraichir))

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})
		expect(rafraichir).toHaveBeenCalledTimes(1)

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})
		expect(rafraichir).toHaveBeenCalledTimes(2)
	})

	it('aucun rafraichissement seconde par seconde', () => {
		const rafraichir = jest.fn(async () => {})
		renderHook(() => useRafraichirPeriodiquement(true, CINQ_MINUTES_MS, rafraichir))

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})
		expect(rafraichir).toHaveBeenCalledTimes(1)

		act(() => {
			// 299 000 ms de plus : encore sous la prochaine tranche de 5 minutes
			// (300 000 ms). Le compte reste a 1 — jamais un tic partiel, jamais un
			// rafraichissement seconde par seconde.
			jest.advanceTimersByTime(299_000)
		})
		expect(rafraichir).toHaveBeenCalledTimes(1)
	})

	it('demontage : plus aucun rafraichissement apres unmount', () => {
		const rafraichir = jest.fn(async () => {})
		const espionErreur = jest.spyOn(console, 'error').mockImplementation(() => {})

		const { unmount } = renderHook(() =>
			useRafraichirPeriodiquement(true, CINQ_MINUTES_MS, rafraichir),
		)

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})
		expect(rafraichir).toHaveBeenCalledTimes(1)

		unmount()

		act(() => {
			jest.advanceTimersByTime(15 * 60 * 1000)
		})

		// Fige : aucun appel de plus, et aucune ligne jetee sur la console — un
		// minuteur mal nettoye tenterait un `setState` sur un composant demonte.
		expect(rafraichir).toHaveBeenCalledTimes(1)
		expect(espionErreur).not.toHaveBeenCalled()
	})

	it('StrictMode ne cree pas deux intervalles', () => {
		const rafraichir = jest.fn(async () => {})

		renderHook(() => useRafraichirPeriodiquement(true, CINQ_MINUTES_MS, rafraichir), {
			wrapper: StrictMode,
		})

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})

		// Le montage-demontage-remontage synthetique de StrictMode pose puis
		// nettoie un premier intervalle avant que le second, seul survivant, ne
		// s'arme : un seul tic a 5 minutes, jamais deux.
		expect(rafraichir).toHaveBeenCalledTimes(1)
	})

	it('un re-rendu ne rearme pas l intervalle', () => {
		const rafraichirA = jest.fn(async () => {})
		const rafraichirB = jest.fn(async () => {})

		const { rerender } = renderHook(
			({ rafraichir }: { rafraichir: () => Promise<void> }) =>
				useRafraichirPeriodiquement(true, CINQ_MINUTES_MS, rafraichir),
			{ initialProps: { rafraichir: rafraichirA } },
		)

		act(() => {
			jest.advanceTimersByTime(3 * 60 * 1000)
		})
		expect(rafraichirA).not.toHaveBeenCalled()
		expect(rafraichirB).not.toHaveBeenCalled()

		// Identite neuve de `rafraichir` (fermeture differente d'un rendu a
		// l'autre) : l'effet qui arme le `setInterval` ne depend que de
		// `[actif, periodeMs]`, jamais de `rafraichir` — ce re-rendu ne doit donc
		// pas rearmer le minuteur.
		rerender({ rafraichir: rafraichirB })

		act(() => {
			jest.advanceTimersByTime(2 * 60 * 1000)
		})

		// Si le minuteur avait ete rearme au re-rendu (t=3 min), le prochain tic
		// tomberait a 3+5=8 minutes — donc rien ici, a 5 minutes cumulees depuis le
		// montage. `rafraichirRef` porte deja la derniere fonction (rafraichirB) au
		// moment ou le tic arrive.
		expect(rafraichirA).not.toHaveBeenCalled()
		expect(rafraichirB).toHaveBeenCalledTimes(1)
	})

	it('masque, aucun rafraichissement periodique', () => {
		const rafraichir = jest.fn(async () => {})
		renderHook(() => useRafraichirPeriodiquement(false, CINQ_MINUTES_MS, rafraichir))

		act(() => {
			jest.advanceTimersByTime(15 * 60 * 1000)
		})

		expect(rafraichir).not.toHaveBeenCalled()
	})

	/**
	 * Test nommé — Tech Lead (revue de PR it7, majeur) : le test précédent
	 * monte DIRECTEMENT avec `actif=false`, un chemin qui n'existe pas en
	 * production — l'Accueil est la base de la pile (`src/App.tsx`), monté UNE
	 * SEULE FOIS avec `auSommet=true`, et ne devient masqué que par une
	 * TRANSITION `true → false` sur le composant déjà monté (un autre écran
	 * passe par-dessus). Sans ce test, le mutant qui retire `actif` des deps de
	 * l'effet (`}, [actif, periodeMs])` → `}, [periodeMs])`) survivait : un
	 * minuteur déjà armé aurait continué de tourner après le masquage, cassant
	 * le critère 3 en production sans qu'aucun test rougisse.
	 */
	it('actif passe de true a false sur un composant deja monte : le minuteur deja arme s arrete', () => {
		const rafraichir = jest.fn(async () => {})

		const { rerender } = renderHook(
			({ actif }: { actif: boolean }) =>
				useRafraichirPeriodiquement(actif, CINQ_MINUTES_MS, rafraichir),
			{ initialProps: { actif: true } },
		)

		act(() => {
			jest.advanceTimersByTime(CINQ_MINUTES_MS)
		})
		expect(rafraichir).toHaveBeenCalledTimes(1)

		// Un autre écran passe par-dessus l'Accueil : `auSommet` bascule à
		// `false` sur le MÊME composant, jamais un second montage.
		rerender({ actif: false })

		act(() => {
			jest.advanceTimersByTime(15 * 60 * 1000)
		})

		// Fige à la transition : aucun appel de plus, même largement au-delà de
		// la période — le minuteur déjà armé a bien été nettoyé, pas seulement
		// jamais posé.
		expect(rafraichir).toHaveBeenCalledTimes(1)
	})
})
