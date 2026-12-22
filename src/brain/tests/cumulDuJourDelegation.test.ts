import type { Creneau } from '../CreneauService'
import { creerEventBus } from '../EventBus'
import { cleCreneau } from '../persistenceKeys'
import { cumulDuJourImpl } from '../seance/lectures'
import { cleJour, totaliserJourMs } from '../utils/temps'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * KR-071 — **une seule définition du nombre**, et le mapping est épinglé.
 *
 * Le risque que ce fichier ferme : deux définitions du même total livrées
 * ensemble (le cumul de l'Accueil, la ventilation des statistiques), chacune verte
 * dans son fichier, aucun test rouge. La parade est structurelle — `cumulDuJourImpl`
 * ne calcule RIEN : elle lit, projette, et délègue à `totaliserJourMs`. Ce test le
 * prouve en remplaçant la fonction de calcul par une sentinelle : si le total
 * remonté est celui de la sentinelle, aucune arithmétique n'a survécu dans la
 * lecture.
 *
 * **Fichier dédié, et c'est la raison de son existence** : `jest.mock` est hissé
 * au niveau du fichier. Le reste des tests de cumul doit tourner sur le vrai
 * calcul, sans quoi ils ne prouveraient plus rien.
 *
 * **`jest.mock` + `requireActual` + factory, jamais `jest.spyOn(temps, …)`**
 * (plan d'itération § 8, désaccord 2). Le `spyOn` sur un module ne prend que par
 * accident de transpilation (`ts-jest`, `module: 'CommonJS'`) : le jour où le
 * transform passe en ESM natif ou en SWC, la sentinelle n'arrive plus jusqu'à
 * l'appelant et le test **passe au vert sans rien prouver** — exactement le faux
 * vert qu'il est censé fermer. Le remplacement au registre de modules, lui, est
 * indifférent à la forme d'import du fichier de production.
 */
jest.mock('../utils/temps', () => {
	// `requireActual` et non un objet écrit à la main : `cumulDuJourImpl` se sert
	// aussi de `cleJour`, et un module de remplacement partiel ferait échouer la
	// lecture pour une raison qui n'a rien à voir avec ce qu'on mesure.
	const reel = jest.requireActual<typeof import('../utils/temps')>('../utils/temps')
	return { ...reel, totaliserJourMs: jest.fn(() => 999_999) }
})

const T0 = 1_785_000_000_000
const JOUR = cleJour(T0)

const creneau: Omit<Creneau, 'jour'> = {
	id: 'creneau-du-jour',
	type: 'marche',
	lieu: 'Place du marché',
	heureDebut: '09:00',
	heureFin: '11:00',
	creeLe: T0 - 1_000,
}

describe('cumulDuJourImpl — delegue tout le calcul a totaliserJourMs (KR-071)', () => {
	it('rend exactement la valeur de la sentinelle et lui passe les plages du jour', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: { [cleCreneau(JOUR, creneau.id)]: creneau },
		})

		const cumul = await cumulDuJourImpl({
			persistance,
			bus: creerEventBus(),
			maintenant: () => T0,
		})

		// Aucune arithmétique n'a survécu dans la lecture : le total remonté EST
		// celui de la sentinelle, pas 120 min de plage.
		expect(cumul).toEqual({
			jour: JOUR,
			totalMs: 999_999,
			autreImposeMs: null,
			autreEnCours: false,
		})

		// Et le mapping `Creneau → PlageJour` est épinglé au caractère près : le
		// créneau lu sous `creneau/<jour>/<id>` arrive en deux bornes horaires,
		// jamais en `heureDebut` / `heureFin`, jamais en durée déjà calculée.
		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledWith(
			expect.objectContaining({
				jour: JOUR,
				plages: [{ debut: '09:00', fin: '11:00' }],
			}),
			// L'instant est INJECTÉ jusque dans le calcul : une horloge lue à
			// l'intérieur rendrait le cumul intestable (KR-002).
			T0,
		)
		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledTimes(1)
	})

	it('passe une liste de plages VIDE, jamais un champ absent, sur une journee sans creneau', async () => {
		// `SourcesJour.plages` est requis : un appelant qui l'omettrait rendrait un
		// total faux en silence. Ici l'absence de créneau se dit `[]`, et c'est ce
		// que la sentinelle doit voir.
		const persistance = creerPersistanceFactice()

		await cumulDuJourImpl({ persistance, bus: creerEventBus(), maintenant: () => T0 })

		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledWith(
			expect.objectContaining({ plages: [] }),
			T0,
		)
	})
})
