import { act, renderHook } from '@testing-library/react'

import { useHorlogeCourante } from '../hooks/useHorlogeCourante'

/**
 * `useHorlogeCourante` — itération 15, demande utilisatrice du 2026-08-24
 * (« le chrono d'une créa doit être mis à jour en direct »).
 *
 * Ce que ces tests gardent, et qui ne se voit nulle part ailleurs : le minuteur
 * est **armé et désarmé** au bon moment. Un minuteur qui survivrait à un écran
 * masqué ou à une zone entièrement en pause ne casserait rien de visible — il
 * tiquerait toutes les quinze secondes, indéfiniment, sur l'écran que l’artisane
 * laisse ouvert. C'est exactement la fuite que `CLAUDE.md` § Timer Safety
 * interdit sur ce produit-ci.
 *
 * L'horloge est **injectée** dans chaque cas : aucun test ne dépend de l'horloge
 * réelle, et le hook n'en lit aucune (KR-002).
 */

const T0 = 1_785_000_000_000
const PERIODE_MS = 15 * 1000

function creerHorlogePilotee(instantInitial: number) {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

describe('useHorlogeCourante', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		// `clearAllTimers` et non `runOnlyPendingTimers` : celui-ci REJOUE les
		// minuteurs en attente, et un `setInterval` s'y réarme sans fin — la sortie
		// de secours de la bibliothèque de faux minuteurs se déclenche alors et
		// crache une trace, sur une suite pourtant verte.
		jest.clearAllTimers()
		jest.useRealTimers()
	})

	it('rend l instant de l horloge injectee des le premier rendu', () => {
		const horloge = creerHorlogePilotee(T0)
		const { result } = renderHook(() =>
			useHorlogeCourante(true, PERIODE_MS, horloge.maintenant),
		)

		expect(result.current).toBe(T0)
	})

	it('arme : l instant avance a chaque periode, jamais entre deux', () => {
		const horloge = creerHorlogePilotee(T0)
		const { result } = renderHook(() =>
			useHorlogeCourante(true, PERIODE_MS, horloge.maintenant),
		)

		// L'horloge a bougé mais aucun tic n'a eu lieu : la valeur rendue est
		// encore celle du dernier tic. C'est voulu — le hook rend un instant
		// ÉCHANTILLONNÉ, il ne lit pas l'horloge à chaque rendu.
		act(() => {
			horloge.avancerDe(PERIODE_MS - 1)
		})
		expect(result.current).toBe(T0)

		act(() => {
			horloge.avancerDe(1)
			jest.advanceTimersByTime(PERIODE_MS)
		})
		expect(result.current).toBe(T0 + PERIODE_MS)

		act(() => {
			horloge.avancerDe(PERIODE_MS)
			jest.advanceTimersByTime(PERIODE_MS)
		})
		expect(result.current).toBe(T0 + 2 * PERIODE_MS)
	})

	it('desarme : aucun tic tant que actif est faux', () => {
		const horloge = creerHorlogePilotee(T0)
		const { result } = renderHook(
			({ actif }) => useHorlogeCourante(actif, PERIODE_MS, horloge.maintenant),
			{ initialProps: { actif: false } },
		)

		act(() => {
			horloge.avancerDe(10 * PERIODE_MS)
			jest.advanceTimersByTime(10 * PERIODE_MS)
		})
		// Dix périodes se sont écoulées : la valeur n'a pas bougé d'un cran.
		expect(result.current).toBe(T0)
	})

	it('au re-armement, releve l instant TOUT DE SUITE et pas au prochain tic', () => {
		// Le cas de l'écran qui revient au premier plan après dix minutes : montrer
		// la durée d'il y a dix minutes pendant quinze secondes de plus serait un
		// chrono qui ment, et le mode de panne le plus discret du dispositif.
		const horloge = creerHorlogePilotee(T0)
		const { result, rerender } = renderHook(
			({ actif }) => useHorlogeCourante(actif, PERIODE_MS, horloge.maintenant),
			{ initialProps: { actif: false } },
		)

		act(() => {
			horloge.avancerDe(10 * 60 * 1000)
		})
		expect(result.current).toBe(T0)

		act(() => {
			rerender({ actif: true })
		})
		expect(result.current).toBe(T0 + 10 * 60 * 1000)
	})

	it('desarmer en cours de route arrete le minuteur, sans le laisser fuir', () => {
		const horloge = creerHorlogePilotee(T0)
		const { result, rerender } = renderHook(
			({ actif }) => useHorlogeCourante(actif, PERIODE_MS, horloge.maintenant),
			{ initialProps: { actif: true } },
		)

		act(() => {
			horloge.avancerDe(PERIODE_MS)
			jest.advanceTimersByTime(PERIODE_MS)
		})
		expect(result.current).toBe(T0 + PERIODE_MS)

		act(() => {
			rerender({ actif: false })
		})
		const gele = result.current
		act(() => {
			horloge.avancerDe(10 * PERIODE_MS)
			jest.advanceTimersByTime(10 * PERIODE_MS)
		})
		expect(result.current).toBe(gele)
		// Aucun minuteur en attente : le nettoyage de l'effet a bien couru.
		expect(jest.getTimerCount()).toBe(0)
	})

	it('au demontage, aucun minuteur ne survit', () => {
		const horloge = creerHorlogePilotee(T0)
		const { unmount } = renderHook(() =>
			useHorlogeCourante(true, PERIODE_MS, horloge.maintenant),
		)

		expect(jest.getTimerCount()).toBeGreaterThan(0)
		unmount()
		expect(jest.getTimerCount()).toBe(0)
	})
})
