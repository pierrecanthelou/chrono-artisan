import { act, renderHook } from '@testing-library/react'

import type { Creneau } from '../../../brain/CreneauService'
import { creerCreneauServiceFactice } from '../../../brain/tests/creneauServiceFactice'
import { useSaisieCreneau } from '../hooks/useSaisieCreneau'

/**
 * Contrat de `useSaisieCreneau` -- état de saisie + garde-fou + commit
 * (`.claude/raffinage/creneaux-it1.plan.md` §5 lot 2, §7), étendu
 * `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2 (second paramètre
 * `creneauInitial`, toujours `null` dans ce fichier -- les tests d'édition
 * (préremplissage, `modifier`, CTA) vivent au niveau composant,
 * `EcranFormulaireCreneau.test.tsx`, jamais ici : test de double soumission en
 * édition RETIRÉ par la QA au tour 2 (plan §8 désaccord 12)).
 *
 * `creerCreneauServiceFactice` (motif `seanceServiceFactice`) : ce fichier
 * porte sur le contrat du HOOK, pas sur celui de `CreneauService.creer`, déjà
 * éprouvé dans `src/brain/tests/CreneauService.test.ts` (lot `contrat`).
 */

const CRENEAU_FACTICE: Creneau = {
	id: 'c1',
	type: 'marche',
	lieu: 'Marché de Cluny',
	jour: '2026-08-08',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('useSaisieCreneau -- ordre du garde-fou (CA-FRM-1, CA-FRM-3)', () => {
	it('ordre exact des quatre messages de garde fou', () => {
		const service = creerCreneauServiceFactice()
		const { result } = renderHook(() => useSaisieCreneau(service, null, jest.fn()))

		// État initial : lieu et jour vides, heures par défaut déjà valides
		// (09:00 -> 19:00) -- seul le lieu doit bloquer.
		expect(result.current.messageGardeFou).toBe('Indique un lieu')

		act(() => result.current.setLieu('Marché de Cluny'))
		expect(result.current.messageGardeFou).toBe('Choisis une date')

		act(() => result.current.setJour('2026-08-08'))
		expect(result.current.messageGardeFou).toBeNull()
		expect(result.current.pret).toBe(true)

		act(() => result.current.setHeureDebut(''))
		expect(result.current.messageGardeFou).toBe('Renseigne les heures')

		act(() => {
			result.current.setHeureDebut('20:00')
			result.current.setHeureFin('19:00')
		})
		expect(result.current.messageGardeFou).toBe('La fin doit suivre le début')

		act(() => {
			result.current.setHeureDebut('09:00')
			result.current.setHeureFin('19:00')
		})
		expect(result.current.messageGardeFou).toBeNull()
		expect(result.current.pret).toBe(true)
	})

	it('signale les DEUX champs d heure sur fin anterieure puis sur fin egale', async () => {
		const service = creerCreneauServiceFactice()
		const { result } = renderHook(() => useSaisieCreneau(service, null, jest.fn()))

		act(() => {
			result.current.setLieu('Marché de Cluny')
			result.current.setJour('2026-08-08')
		})

		// Fin antérieure au début.
		act(() => {
			result.current.setHeureDebut('20:00')
			result.current.setHeureFin('09:00')
		})
		await act(async () => {
			await result.current.soumettre()
		})
		expect(result.current.messageGardeFou).toBe('La fin doit suivre le début')
		expect(result.current.champsFautifs).toEqual({
			lieu: false,
			jour: false,
			heures: true,
		})

		// Fin ÉGALE au début (durée nulle interdite, resolved_decisions).
		act(() => {
			result.current.setHeureDebut('09:00')
			result.current.setHeureFin('09:00')
		})
		expect(result.current.messageGardeFou).toBe('La fin doit suivre le début')
		expect(result.current.champsFautifs).toEqual({
			lieu: false,
			jour: false,
			heures: true,
		})
	})

	it('signale la date au meme titre que le lieu', async () => {
		const service = creerCreneauServiceFactice()
		const { result } = renderHook(() => useSaisieCreneau(service, null, jest.fn()))

		// Tentative avec lieu vide -> le champ Lieu se signale fautif.
		await act(async () => {
			await result.current.soumettre()
		})
		expect(result.current.champsFautifs.lieu).toBe(true)
		expect(result.current.champsFautifs.jour).toBe(false)

		act(() => result.current.setLieu('Marché de Cluny'))
		// Jour toujours vide -> la tentative suivante signale le champ Date, au
		// même titre (même mécanisme) que le champ Lieu ci-dessus.
		await act(async () => {
			await result.current.soumettre()
		})
		expect(result.current.champsFautifs.jour).toBe(true)
		expect(result.current.champsFautifs.lieu).toBe(false)
		expect(result.current.messageGardeFou).toBe('Choisis une date')
	})
})

describe('useSaisieCreneau -- forme des heures (KR-050)', () => {
	it('une heure mal formee ne leve jamais : garde-fou et duree replient sur invalide', () => {
		const service = creerCreneauServiceFactice()
		const { result } = renderHook(() => useSaisieCreneau(service, null, jest.fn()))

		act(() => {
			result.current.setLieu('Marché de Cluny')
			result.current.setJour('2026-08-08')
			// Forme hors HH:MM -- jsdom ne valide pas `type="time"` a l'ecriture,
			// un navigateur reel ne l'aurait jamais laisse passer.
			result.current.setHeureDebut('25:99')
		})

		expect(result.current.messageGardeFou).toBe('La fin doit suivre le début')
		expect(result.current.dureeLisible).toBe('—')
	})
})

describe('useSaisieCreneau -- duree comptee (KR-050)', () => {
	it('duree lisible vaut le tiret tant que la saisie est invalide', () => {
		const service = creerCreneauServiceFactice()
		const { result } = renderHook(() => useSaisieCreneau(service, null, jest.fn()))

		// Plage par défaut déjà valide (09:00 -> 19:00).
		expect(result.current.dureeLisible).toBe('10 h 00')

		act(() => result.current.setHeureDebut(''))
		expect(result.current.dureeLisible).toBe('—')

		act(() => {
			result.current.setHeureDebut('20:00')
			result.current.setHeureFin('19:00')
		})
		expect(result.current.dureeLisible).toBe('—')
	})
})

describe('useSaisieCreneau -- verrou anti-double-soumission (KR-009)', () => {
	it('deux declenchements rapides du CTA pret ne creent qu un seul creneau', async () => {
		let resoudre: (() => void) | undefined
		const creer = jest.fn(
			() =>
				new Promise<Creneau>((resolve) => {
					resoudre = () => resolve(CRENEAU_FACTICE)
				}),
		)
		const onCreee = jest.fn()
		const service = creerCreneauServiceFactice({ creer })
		const { result } = renderHook(() => useSaisieCreneau(service, null, onCreee))

		act(() => {
			result.current.setLieu('Marché de Cluny')
			result.current.setJour('2026-08-08')
		})
		expect(result.current.pret).toBe(true)

		// Deux appels synchrones, avant résolution du premier -- le verrou est
		// posé AVANT l'`await`, donc le second doit ressortir immédiatement.
		act(() => {
			void result.current.soumettre()
			void result.current.soumettre()
		})

		expect(creer).toHaveBeenCalledTimes(1)

		await act(async () => {
			resoudre?.()
			await Promise.resolve()
			await Promise.resolve()
		})
		expect(onCreee).toHaveBeenCalledTimes(1)
	})
})
