import { creerEventBus } from '../EventBus'
import {
	cleAjustementAutre,
	cleAutre,
	cleChronoIntervalleActif,
	cleCreneau,
	cleJournee,
	jourDeLaCleAjustementAutre,
	PREFIXE_AJUSTEMENT_AUTRE,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import {
	creerSeanceService,
	type AjustementAutre,
	type EntreeAutre,
	type EntreeJournee,
	type IntervalleActif,
	type JourneeAutre,
} from '../SeanceService'
import { dureeAjustementLisible } from '../seance/lectures'
import { cleJour, type JourISO } from '../utils/temps'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * `ajusterAutreDuJour` et `listerJourneesAutre` — le **contrat** du rattrapage du
 * temps « Autre » (doc de critères § 3 bis, CA-AUT-1 à CA-AUT-6, écrits le
 * 2026-09-02), bout en bout sur la persistance factice.
 *
 * Ce qui s'éprouve ici est ce que le service **écrit**, ce qu'il n'écrit pas, ce
 * qu'il refuse, et sous quelle forme il rend ce qu'il lit. L'arithmétique de la
 * substitution, elle, vit dans `autreDuJourMs` (`brain/utils/temps.ts`) et son
 * fichier de test dédié — c'est ce fichier-là que le score de mutation sonde
 * (KR-071 : une seconde définition du même nombre serait verte dans son propre
 * fichier sans qu'un seul test rougisse).
 *
 * Les valeurs viennent de la QA des critères, jamais du code : « poser 02:35 sur
 * un jour mesuré à 20 min l'y met à 2 h 35, jamais à 2 h 55 » (CA-AUT-1), « poser
 * puis retirer : total identique à l'initial, `autre/<jour>/*` inchangé clé pour
 * clé » (CA-AUT-3).
 */

/** Mardi 4 août 2026, midi — l'horloge injectée de tous les cas (KR-002). */
const MIDI_4_AOUT = new Date(2026, 7, 4, 12, 0, 0, 0).getTime()
const JOUR = cleJour(MIDI_4_AOUT)
/** La veille, pour éprouver qu'un « Autre » d'un autre jour ne bloque rien. */
const JOUR_VEILLE = cleJour(new Date(2026, 7, 3, 12).getTime())

const MINUTE_MS = 60_000
const HEURE_MS = 60 * MINUTE_MS
/** 2 h 35 — la valeur que CA-AUT-1 fait poser. */
const DEUX_H_35_MS = 2 * HEURE_MS + 35 * MINUTE_MS
/** 2 h 55 — la somme que CA-AUT-1 interdit : 20 min mesurées PLUS 2 h 35. */
const DEUX_H_55_MS = 2 * HEURE_MS + 55 * MINUTE_MS
const VINGT_MINUTES_MS = 20 * MINUTE_MS

function le4AoutA(heures: number, minutes = 0): number {
	return new Date(2026, 7, 4, heures, minutes, 0, 0).getTime()
}

function monter(donneesInitiales: Readonly<Record<string, unknown>> = {}) {
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const maintenant = jest.fn(() => MIDI_4_AOUT)
	const bus = creerEventBus()
	const evenements: string[] = []
	bus.souscrire('journee:maj', () => evenements.push('journee:maj'))
	bus.souscrire('chrono:arrete', () => evenements.push('chrono:arrete'))
	bus.souscrire('chrono:demarre', () => evenements.push('chrono:demarre'))
	bus.souscrire('seance:statut-change', () => evenements.push('seance:statut-change'))
	const service = creerSeanceService({ persistance, bus, maintenant })
	return { persistance, maintenant, service, evenements }
}

/** L'entrée « Autre » de 20 min du 4 août : 09:00 → 09:20. */
function autreDe20Min(): EntreeAutre {
	return { id: 'a-20min', debut: le4AoutA(9), fin: le4AoutA(9, 20), idSeanceLiee: null }
}

/** L'instantané de `autre/`, clé pour clé — ce que CA-AUT-3 exige inchangé. */
function espaceAutre(instantane: Readonly<Record<string, unknown>>) {
	return Object.fromEntries(
		Object.entries(instantane).filter(([cle]) => cle.startsWith(PREFIXE_AUTRE)),
	)
}

describe('ajustement-autre — cleAjustementAutre, la grammaire de la cle', () => {
	it('leve sur un jour mal forme, garde de cleAutre', () => {
		// Mêmes gardes que `cleAutre`, mot pour mot (KR-049 reste fermé : le jour ne
		// se saisit pas, il vient de la ligne d'où l'écran est ouvert). Un jour mal
		// formé produirait une clé qui ne se range pas dans l'ordre lexicographique
		// dont vit la requête de plage.
		expect(() => cleAjustementAutre('2026-8-4')).toThrow(/mal formé/)
		expect(() => cleAjustementAutre('')).toThrow(/mal formé/)
		expect(() => cleAjustementAutre('2026-08-04T12:00')).toThrow(/mal formé/)
		expect(cleAjustementAutre(JOUR)).toBe(`${PREFIXE_AJUSTEMENT_AUTRE}${JOUR}`)
	})

	it('la cle porte DEUX segments et ne se confond jamais avec l espace autre/', () => {
		// `keys('autre/')` ne doit ramasser aucun ajustement : les deux espaces
		// portent deux données de natures différentes, et un ajustement compté comme
		// un intervalle mesuré ferait un total faux sans une ligne d'erreur.
		expect(cleAjustementAutre(JOUR).startsWith(PREFIXE_AUTRE)).toBe(false)
		expect(cleAutre(JOUR, 'a-1').startsWith(PREFIXE_AJUSTEMENT_AUTRE)).toBe(false)
		expect(cleAjustementAutre(JOUR).split('/')).toHaveLength(2)
	})

	it('jourDeLaCleAjustementAutre est l inverse exact, et rend null sur une cle etrangere', () => {
		expect(jourDeLaCleAjustementAutre(cleAjustementAutre(JOUR))).toBe(JOUR)
		// Une clé étrangère ne lève pas : elle serait sinon capable de faire échouer
		// un balayage entier — donc un écran — en n'étant même pas la sienne.
		expect(jourDeLaCleAjustementAutre(cleAutre(JOUR, 'a-1'))).toBeNull()
		expect(jourDeLaCleAjustementAutre(`${PREFIXE_AJUSTEMENT_AUTRE}pas-un-jour`)).toBeNull()
		expect(jourDeLaCleAjustementAutre(`${PREFIXE_AJUSTEMENT_AUTRE}${JOUR}/x`)).toBeNull()
	})
})

describe('ajusterAutreDuJour — la pose (CA-AUT-1)', () => {
	it('pose 02:35 sur un jour mesure a 20min et remplace par 2h35, jamais 2h55', async () => {
		const { persistance, service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
		})

		// Avant : le jour vaut sa mesure, 20 minutes.
		expect((await service.cumulDuJour()).totalMs).toBe(VINGT_MINUTES_MS)

		await expect(service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)).resolves.toEqual({ ok: true })

		const cumul = await service.cumulDuJour()
		expect(cumul.totalMs).toBe(DEUX_H_35_MS)
		expect(cumul.totalMs).not.toBe(DEUX_H_55_MS)
		expect(cumul.autreImposeMs).toBe(DEUX_H_35_MS)
		expect(cumul.autreEnCours).toBe(false)

		// Une seule clé écrite, et c'est la sienne : la valeur persistée porte la
		// durée, jamais le jour (il vit dans la clé).
		expect(
			await persistance.get<AjustementAutre>(cleAjustementAutre(JOUR)),
		).toEqual<AjustementAutre>({ dureeMs: DEUX_H_35_MS })
	})

	it('pose 02:35 sur un jour sans autre', async () => {
		// « L'ajouter là où il n'existait pas est LE MÊME GESTE » (CA-AUT-1) : aucune
		// entrée `autre/` préalable, aucun verbe différent, aucune création
		// d'intervalle de compensation.
		const { persistance, service } = monter()

		await expect(service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)).resolves.toEqual({ ok: true })

		expect((await service.cumulDuJour()).totalMs).toBe(DEUX_H_35_MS)
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])
	})

	it('remplace la valeur du jour de facon absolue, jamais un delta', async () => {
		// KR-021, étendu au-delà de la fabrication : deux poses successives ne
		// s'additionnent pas. 1 h puis 2 h vaut 2 h, jamais 3 h.
		const { service } = monter({ [cleAutre(JOUR, 'a-20min')]: autreDe20Min() })

		await service.ajusterAutreDuJour(JOUR, HEURE_MS)
		expect((await service.cumulDuJour()).totalMs).toBe(HEURE_MS)

		await service.ajusterAutreDuJour(JOUR, 2 * HEURE_MS)
		const cumul = await service.cumulDuJour()
		expect(cumul.totalMs).toBe(2 * HEURE_MS)
		expect(cumul.totalMs).not.toBe(3 * HEURE_MS)
		expect(cumul.totalMs).not.toBe(2 * HEURE_MS + VINGT_MINUTES_MS)
	})

	it('accepte zero comme une valeur mesuree, jamais comme une absence', async () => {
		// Poser « 00:00 » est un geste légitime : « je n'ai pas eu d'interruption ce
		// jour-là ». Le traiter comme un retrait rendrait les 20 min mesurées.
		const { persistance, service } = monter({ [cleAutre(JOUR, 'a-20min')]: autreDe20Min() })

		await expect(service.ajusterAutreDuJour(JOUR, 0)).resolves.toEqual({ ok: true })

		expect((await service.cumulDuJour()).totalMs).toBe(0)
		expect(await persistance.get<AjustementAutre>(cleAjustementAutre(JOUR))).toEqual({
			dureeMs: 0,
		})
	})

	it('leve sur une duree invalide, sans rien ecrire', async () => {
		// Régime d'ÉCRITURE (KR-069) : une durée que le contrôle h:mm ne sait pas
		// produire est une erreur d'appelant, elle se refuse à voix haute. Le refus
		// en donnée est réservé à CA-AUT-6, qui décrit un état atteignable.
		const { persistance, service } = monter()
		const ecritures = persistance.espions.ecrireAtomiquement.mock.calls.length

		await expect(service.ajusterAutreDuJour(JOUR, -1)).rejects.toThrow(/00:00 et 23:59/)
		await expect(service.ajusterAutreDuJour(JOUR, Number.NaN)).rejects.toThrow(/durée finie/)
		await expect(service.ajusterAutreDuJour(JOUR, Number.POSITIVE_INFINITY)).rejects.toThrow(
			/durée finie/,
		)
		// 24 h pile : un jour civil n'en porte pas plus, la borne est `23:59`
		// (CA-AUT-1). 23 h 59 passe, elle.
		await expect(service.ajusterAutreDuJour(JOUR, 24 * HEURE_MS)).rejects.toThrow(
			/00:00 et 23:59/,
		)
		await expect(
			service.ajusterAutreDuJour(JOUR, 23 * HEURE_MS + 59 * MINUTE_MS),
		).resolves.toEqual({ ok: true })

		// Un jour mal formé lève aussi, et avant toute lecture.
		await expect(service.ajusterAutreDuJour('2026-8-4', HEURE_MS)).rejects.toThrow(/mal formé/)

		// Une seule écriture au total : celle des 23 h 59.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(ecritures + 1)
	})
})

describe('ajusterAutreDuJour — le retrait (CA-AUT-3)', () => {
	it('pose puis retrait restitue le total mesure a la minute, autre/<jour>/* inchange cle pour cle', async () => {
		const { persistance, service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAutre(JOUR, 'a-7min')]: {
				id: 'a-7min',
				debut: le4AoutA(14),
				fin: le4AoutA(14, 7),
				idSeanceLiee: null,
			} satisfies EntreeAutre,
		})

		const autreAvant = espaceAutre(persistance.instantane())
		const totalAvant = (await service.cumulDuJour()).totalMs
		// 20 min + 7 min : la valeur initiale, posée et non recalculée.
		expect(totalAvant).toBe(27 * MINUTE_MS)

		await service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)
		expect((await service.cumulDuJour()).totalMs).toBe(DEUX_H_35_MS)

		await expect(service.ajusterAutreDuJour(JOUR, null)).resolves.toEqual({ ok: true })

		// « Total identique à l'initial » — à la milliseconde, donc à la minute.
		const cumul = await service.cumulDuJour()
		expect(cumul.totalMs).toBe(totalAvant)
		expect(cumul.autreImposeMs).toBeNull()

		// « `autre/<jour>/*` inchangé clé pour clé » : ni effacement, ni réécriture,
		// ni entrée de compensation. C'est tout CA-AUT-3.
		expect(espaceAutre(persistance.instantane())).toEqual(autreAvant)
		// Et la clé d'ajustement, elle, a bien disparu — pas mise à zéro.
		expect(await persistance.keys(PREFIXE_AJUSTEMENT_AUTRE)).toEqual([])
	})

	it('le retrait sur un jour sans ajustement est sans effet et ne leve pas', async () => {
		// Idempotent : `remove` sur une clé absente ne fait rien. Un rejet ici ferait
		// échouer un geste que l’artisane peut légitimement répéter.
		const { service } = monter({ [cleAutre(JOUR, 'a-20min')]: autreDe20Min() })

		await expect(service.ajusterAutreDuJour(JOUR, null)).resolves.toEqual({ ok: true })
		expect((await service.cumulDuJour()).totalMs).toBe(VINGT_MINUTES_MS)
	})
})

describe('ajusterAutreDuJour — le refus (CA-AUT-6)', () => {
	it('refuse et n ecrit rien quand Autre est en cours sur ce jour (motif autre-en-cours)', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'autre', idSeanceLiee: null },
			debut: le4AoutA(11, 50),
		}
		const { persistance, service, evenements } = monter({
			[cleChronoIntervalleActif()]: actif,
		})
		const avant = persistance.instantane()

		// Refus rendu EN DONNÉE, jamais levé : `src/` n'a aucun `ErrorBoundary`
		// (BUG-100), et le libellé de garde-fou de CA-FRM-1 a besoin d'un motif.
		await expect(service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)).resolves.toEqual({
			ok: false,
			motif: 'autre-en-cours',
		})

		// « Aucune écriture » : les trois chemins d'écriture du contrat sont muets,
		// et l'état de l'appareil est celui d'avant, clé pour clé.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(avant)
		expect(evenements).toEqual([])
	})

	it('refuse aussi le RETRAIT tant que l Autre du jour tourne', async () => {
		// Le refus porte sur le jour, pas sur le sens du geste : retirer pendant que
		// le chronomètre tourne écrirait une lecture qui changerait sous les pieds de
		// l arrêt en cours.
		const { persistance, service } = monter({
			[cleAjustementAutre(JOUR)]: { dureeMs: DEUX_H_35_MS } satisfies AjustementAutre,
			[cleChronoIntervalleActif()]: {
				cible: { type: 'autre', idSeanceLiee: null },
				debut: le4AoutA(11, 50),
			} satisfies IntervalleActif,
		})

		await expect(service.ajusterAutreDuJour(JOUR, null)).resolves.toEqual({
			ok: false,
			motif: 'autre-en-cours',
		})
		expect(await persistance.get<AjustementAutre>(cleAjustementAutre(JOUR))).toEqual({
			dureeMs: DEUX_H_35_MS,
		})
	})

	it('accepte quand le chronometre vise une SEANCE, ou un AUTRE JOUR', async () => {
		// Deux conditions, jamais une seule : sans le test de cible, une séance en
		// cours bloquerait un ajustement qui ne la concerne pas ; sans le test de
		// jour, un « Autre » ouvert hier bloquerait aujourd'hui.
		const { service } = monter({
			[cleChronoIntervalleActif()]: {
				cible: { type: 'seance', idSeance: 's-1' },
				debut: le4AoutA(11, 50),
			} satisfies IntervalleActif,
		})
		await expect(service.ajusterAutreDuJour(JOUR, HEURE_MS)).resolves.toEqual({ ok: true })

		const { service: serviceVeille } = monter({
			[cleChronoIntervalleActif()]: {
				cible: { type: 'autre', idSeanceLiee: null },
				debut: new Date(2026, 7, 3, 23, 45, 0, 0).getTime(),
			} satisfies IntervalleActif,
		})
		await expect(serviceVeille.ajusterAutreDuJour(JOUR, HEURE_MS)).resolves.toEqual({
			ok: true,
		})
		// Et le jour de l'intervalle, lui, reste refusé.
		await expect(serviceVeille.ajusterAutreDuJour(JOUR_VEILLE, HEURE_MS)).resolves.toEqual({
			ok: false,
			motif: 'autre-en-cours',
		})
	})
})

describe('ajusterAutreDuJour — exclusivite et atomicite (KR-001, KR-003)', () => {
	it('n ecrit jamais chrono/intervalle-actif', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'seance', idSeance: 's-1' },
			debut: le4AoutA(11, 50),
		}
		const { persistance, service } = monter({ [cleChronoIntervalleActif()]: actif })

		await service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)
		await service.ajusterAutreDuJour(JOUR, null)

		// L'exclusivité de CA-CHR-6 est STRUCTURELLE : elle tient parce que cette clé
		// n'a qu'un seul écrivain par geste. Ajuster une journée n'arrête aucun
		// chronomètre et ne fait disparaître aucune carte de l'Accueil.
		const clesEcrites = persistance.espions.ecrireAtomiquement.mock.calls.flatMap(
			([operations]) => operations.map((operation) => operation.cle),
		)
		expect(clesEcrites).toEqual([cleAjustementAutre(JOUR), cleAjustementAutre(JOUR)])
		expect(clesEcrites).not.toContain(cleChronoIntervalleActif())
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual(actif)
	})

	it('serialise les ecritures concurrentes via enSerie', async () => {
		const { persistance, service } = monter({ [cleAutre(JOUR, 'a-20min')]: autreDe20Min() })

		// Deux déclenchements dans le même tick — une double soumission. La file les
		// met bout à bout : aucun n'est rejeté, deux transactions distinctes, et le
		// dernier écrit gagne.
		const premier = service.ajusterAutreDuJour(JOUR, HEURE_MS)
		const second = service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)

		await expect(premier).resolves.toEqual({ ok: true })
		await expect(second).resolves.toEqual({ ok: true })

		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(2)
		expect(await persistance.get<AjustementAutre>(cleAjustementAutre(JOUR))).toEqual({
			dureeMs: DEUX_H_35_MS,
		})
		expect((await service.cumulDuJour()).totalMs).toBe(DEUX_H_35_MS)
	})

	it('relaie le rejet de la persistance sans rien laisser derriere', async () => {
		const { persistance, service } = monter({ [cleAutre(JOUR, 'a-20min')]: autreDe20Min() })
		persistance.armerPanne(cleAjustementAutre(JOUR))

		await expect(service.ajusterAutreDuJour(JOUR, DEUX_H_35_MS)).rejects.toThrow(/panne armee/)

		// L'écriture n'a pas eu lieu : le jour vaut toujours sa mesure. Avaler ce
		// rejet laisserait l'écran afficher une durée qui n'est pas sur l'appareil.
		expect((await service.cumulDuJour()).totalMs).toBe(VINGT_MINUTES_MS)
		expect(await persistance.keys(PREFIXE_AJUSTEMENT_AUTRE)).toEqual([])
	})
})

describe('listerJourneesAutre — le contrat de lecture de l ecran', () => {
	function journeeDe(journees: readonly JourneeAutre[], jour: JourISO) {
		return journees.find((journee) => journee.jour === jour)
	}

	it('rend une ligne par jour connu, du plus recent au plus ancien, sans borne', async () => {
		const { service } = monter({
			// Un jour connu de `journee/` seul — une séance de fabrication, aucun
			// « Autre » : l’artisane doit pouvoir y poser du temps (CA-AUT-1).
			[cleJournee('2026-08-01', 's-1')]: {
				idSeance: 's-1',
				jour: '2026-08-01',
				dureeCumuleeMs: HEURE_MS,
			} satisfies EntreeJournee,
			// Un jour connu de `creneau/` seul — la journée de boutique de CA-AUT-2.
			[cleCreneau('2026-08-02', 'c-1')]: {
				id: 'c-1',
				type: 'boutique',
				lieu: 'Boutique',
				heureDebut: '09:00',
				heureFin: '19:00',
				creeLe: MIDI_4_AOUT,
			},
			// Un jour connu de `autre/` seul.
			[cleAutre('2026-08-03', 'a-1')]: {
				id: 'a-1',
				debut: new Date(2026, 7, 3, 10).getTime(),
				fin: new Date(2026, 7, 3, 10, 45).getTime(),
				idSeanceLiee: null,
			} satisfies EntreeAutre,
			// Un jour connu du SEUL espace de clés neuf (KR-074).
			[cleAjustementAutre(JOUR)]: { dureeMs: DEUX_H_35_MS } satisfies AjustementAutre,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		// Antichronologique, et sans borne de profondeur (décision de raffinage nº 6 :
		// la liste défile, aucun « Voir plus », aucun nombre de jours à décider).
		expect(journees.map((journee) => journee.jour)).toEqual([
			JOUR,
			'2026-08-03',
			'2026-08-02',
			'2026-08-01',
		])
	})

	it('resout retenuMs : la valeur imposee quand elle existe, la mesure sinon', async () => {
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAjustementAutre(JOUR)]: { dureeMs: DEUX_H_35_MS } satisfies AjustementAutre,
			[cleAutre('2026-08-03', 'a-45min')]: {
				id: 'a-45min',
				debut: new Date(2026, 7, 3, 10).getTime(),
				fin: new Date(2026, 7, 3, 10, 45).getTime(),
				idSeanceLiee: null,
			} satisfies EntreeAutre,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		// Le jour ajusté : la mesure RESTE lisible sous l'ajustement (CA-AUT-3), et
		// c'est `retenuMs` qui porte ce que l'écran affiche.
		expect(journeeDe(journees, JOUR)).toEqual<JourneeAutre>({
			jour: JOUR,
			mesureMs: VINGT_MINUTES_MS,
			autreImposeMs: DEUX_H_35_MS,
			retenuMs: DEUX_H_35_MS,
			autreEnCours: false,
		})

		// Le jour non ajusté : `retenuMs` EST la mesure, et `autreImposeMs` reste
		// `null` — c'est ce qui décide de la pastille « Ajusté » (CA-AUT-5).
		expect(journeeDe(journees, '2026-08-03')).toEqual<JourneeAutre>({
			jour: '2026-08-03',
			mesureMs: 45 * MINUTE_MS,
			autreImposeMs: null,
			retenuMs: 45 * MINUTE_MS,
			autreEnCours: false,
		})
	})

	it('signale l Autre en cours sur son jour, et lui seul', async () => {
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleJournee(JOUR_VEILLE, 's-1')]: {
				idSeance: 's-1',
				jour: JOUR_VEILLE,
				dureeCumuleeMs: HEURE_MS,
			} satisfies EntreeJournee,
			[cleChronoIntervalleActif()]: {
				cible: { type: 'autre', idSeanceLiee: null },
				debut: le4AoutA(11, 50),
			} satisfies IntervalleActif,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		// Le jour de l'intervalle : `autreEnCours` vrai, et l'écoulé de 10 min compté
		// dans la mesure (20 + 10 = 30 min).
		expect(journeeDe(journees, JOUR)).toEqual<JourneeAutre>({
			jour: JOUR,
			mesureMs: 30 * MINUTE_MS,
			autreImposeMs: null,
			retenuMs: 30 * MINUTE_MS,
			autreEnCours: true,
		})
		// La veille n'est pas contaminée : c'est le jour de l'intervalle qui décide.
		expect(journeeDe(journees, JOUR_VEILLE)?.autreEnCours).toBe(false)
	})

	it('gele la mesure sous un ajustement, meme quand Autre tourne (KR-076)', async () => {
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAjustementAutre(JOUR)]: { dureeMs: DEUX_H_35_MS } satisfies AjustementAutre,
			[cleChronoIntervalleActif()]: {
				cible: { type: 'autre', idSeanceLiee: null },
				debut: le4AoutA(11, 50),
			} satisfies IntervalleActif,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		// `retenuMs` vaut la valeur imposée, jamais imposée + l'écoulé : c'est la
		// seconde branche de KR-076, celle qui ferait perdre du temps mesuré au
		// `fermerAutre` si elle tombait.
		expect(journeeDe(journees, JOUR)?.retenuMs).toBe(DEUX_H_35_MS)
		expect(journeeDe(journees, JOUR)?.retenuMs).not.toBe(DEUX_H_35_MS + 10 * MINUTE_MS)
		// La mesure, elle, continue de courir : elle est ce que le retrait rendra.
		expect(journeeDe(journees, JOUR)?.mesureMs).toBe(30 * MINUTE_MS)
		expect(journeeDe(journees, JOUR)?.autreEnCours).toBe(true)
	})

	it('une seance en cours ne verse rien dans le temps Autre du jour', async () => {
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleChronoIntervalleActif()]: {
				cible: { type: 'seance', idSeance: 's-1' },
				debut: le4AoutA(11, 50),
			} satisfies IntervalleActif,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		expect(journeeDe(journees, JOUR)).toEqual<JourneeAutre>({
			jour: JOUR,
			mesureMs: VINGT_MINUTES_MS,
			autreImposeMs: null,
			retenuMs: VINGT_MINUTES_MS,
			autreEnCours: false,
		})
	})

	it('balaie UNE fois chaque espace de cles et lit lintervalle actif en DERNIER', async () => {
		const { persistance, service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAjustementAutre(JOUR)]: { dureeMs: DEUX_H_35_MS } satisfies AjustementAutre,
		})
		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')

		await service.listerJourneesAutre(MIDI_4_AOUT)

		// QUATRE énumérations pour tout l'appel, jamais une par jour : c'est le N+1
		// de `listerSeances` (KR-012) à l'échelle d'un historique sans borne.
		expect(espionKeys.mock.calls.map(([prefixe]) => prefixe).sort()).toEqual(
			[PREFIXE_AJUSTEMENT_AUTRE, PREFIXE_AUTRE, PREFIXE_CRENEAU, PREFIXE_JOURNEE].sort(),
		)
		// `chrono/intervalle-actif` APRÈS les entrées versées : dans l'ordre inverse,
		// un arrêt qui résout au milieu ferait compter le même écoulé deux fois —
		// le défaut de KR-003, affiché au lieu d'être écrit.
		expect(espionGet.mock.calls.at(-1)?.[0]).toBe(cleChronoIntervalleActif())
	})

	it('ne fait pas echouer l ecran sur une cle enumeree dont la valeur a disparu', async () => {
		const persistance = creerPersistanceFactice({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
		})
		// `keys()` énumère la clé, `get()` ne rend rien : le stockage a le droit de
		// bouger entre deux lectures qui ne sont pas dans la même transaction.
		const persistanceTrouee = { ...persistance, get: async () => null }
		const service = creerSeanceService({
			persistance: persistanceTrouee,
			bus: creerEventBus(),
			maintenant: () => MIDI_4_AOUT,
		})

		await expect(service.listerJourneesAutre(MIDI_4_AOUT)).resolves.toEqual([])
	})

	it('rend une liste vide sur un appareil vierge, sans lever', async () => {
		const { service } = monter()
		await expect(service.listerJourneesAutre(MIDI_4_AOUT)).resolves.toEqual([])
	})

	it('ecarte une valeur d ajustement corrompue et retombe sur la mesure', async () => {
		// Régime de LECTURE (KR-069, KR-045) : une valeur illisible sur l'appareil se
		// comporte comme une entrée absente — le jour reste dans la liste, sur son
		// temps mesuré, plutôt que d'entrer dans un calcul avec une durée corrompue.
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAjustementAutre(JOUR)]: { dureeMs: 'deux heures' },
			[cleAjustementAutre('2026-08-03')]: { dureeMs: -1 },
			[cleAjustementAutre('2026-08-02')]: {},
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		expect(journeeDe(journees, JOUR)).toEqual<JourneeAutre>({
			jour: JOUR,
			mesureMs: VINGT_MINUTES_MS,
			autreImposeMs: null,
			retenuMs: VINGT_MINUTES_MS,
			autreEnCours: false,
		})
		// Les jours restent listés : la corruption ne les fait pas disparaître.
		expect(journees.map((journee) => journee.jour)).toEqual([JOUR, '2026-08-03', '2026-08-02'])
		expect(journeeDe(journees, '2026-08-03')?.autreImposeMs).toBeNull()
		expect(journeeDe(journees, '2026-08-02')?.autreImposeMs).toBeNull()
	})
})
describe('dureeAjustementLisible — la lecture hors bareme (KR-069)', () => {
	/** 30 h : au-dessus de `23:59`, donc refusé à l écriture, lisible en lecture. */
	const TRENTE_HEURES_MS = 30 * 3_600_000

	it('dureeAjustementLisible rend 30h intacte sans borner', async () => {
		// Le sens de la doctrine KR-069 : l écriture refuse déjà une durée au-delà de
		// `23:59` (test « leve sur une duree invalide » plus haut), donc une telle
		// valeur ne peut venir que d une restauration ou d une version antérieure. La
		// borner ici ferait DISPARAÎTRE du temps que l’artisane a posé : c est le rendu qui
		// s en accommode (`ChampDureeHHMM`, repli en texte), jamais la lecture.
		expect(dureeAjustementLisible({ dureeMs: TRENTE_HEURES_MS })).toBe(108_000_000)
		expect(dureeAjustementLisible({ dureeMs: TRENTE_HEURES_MS })).toBe(TRENTE_HEURES_MS)

		// Et l illisible retombe sur `null` — jamais sur un nombre inventé, jamais sur
		// `0`, qui est une durée mesurée et non une absence.
		expect(dureeAjustementLisible(null)).toBeNull()
		expect(dureeAjustementLisible({ dureeMs: Number.NaN })).toBeNull()
		expect(dureeAjustementLisible({ dureeMs: Number.POSITIVE_INFINITY })).toBeNull()
		expect(dureeAjustementLisible({ dureeMs: Number.NEGATIVE_INFINITY })).toBeNull()
		expect(dureeAjustementLisible({ dureeMs: -1 })).toBeNull()
		expect(dureeAjustementLisible({ dureeMs: '30h' } as unknown as AjustementAutre)).toBeNull()

		// Le contrat de l écran rend la même valeur, intacte : c est cette ligne-là que
		// `ChampDureeHHMM` replie en texte « non ajustable » au lieu d un champ h:mm.
		const { service } = monter({
			[cleAutre(JOUR, 'a-20min')]: autreDe20Min(),
			[cleAjustementAutre(JOUR)]: { dureeMs: TRENTE_HEURES_MS } satisfies AjustementAutre,
		})

		const journees = await service.listerJourneesAutre(MIDI_4_AOUT)

		expect(journees).toEqual<JourneeAutre[]>([
			{
				jour: JOUR,
				mesureMs: VINGT_MINUTES_MS,
				autreImposeMs: TRENTE_HEURES_MS,
				retenuMs: TRENTE_HEURES_MS,
				autreEnCours: false,
			},
		])
	})
})
