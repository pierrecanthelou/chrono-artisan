import { agregerPeriode, ventilerJourMs, type SourcesJourVentilables } from '../utils/rapport'
import { totaliserJourMs } from '../utils/temps'

/**
 * Ventilation du temps de travail par catégorie — la règle de l'ENVELOPPE, cas 4 à
 * 11 du § 14 point 14 de `docs/Atelier - critères d'acceptance.md`, valeur par
 * valeur. Le cas 11 (l'intersection de deux créneaux pèse à parts égales entre EUX)
 * a été tranché avec l'utilisatrice le 2026-08-29 ; le cas 10 (partage au prorata
 * du poids de plage) avec l’artisane le 2026-08-28 ; les cas 8 et 9 le 2026-08-27.
 *
 * **`jest.mock` + `requireActual` + factory, jamais `jest.spyOn(temps, …)`**
 * (KR-071, cadrage nº 4) : le `spyOn` sur un module ne prend que par accident de
 * transpilation (`ts-jest`, `module: 'CommonJS'`), et le jour où le transform
 * passe en ESM natif la sentinelle n'arriverait plus jusqu'à l'appelant — le test
 * de délégation passerait au vert sans rien prouver.
 *
 * Le remplacement est un **passe-plat** : `totaliserJourMs` garde son implémentation
 * réelle, si bien que tous les cas de valeur ci-dessous s'exécutent sur le vrai
 * calcul. Seul le test de délégation lui substitue une sentinelle, le temps d'un
 * appel (`mockReturnValueOnce`). Un remplacement permanent rendrait tout le reste
 * du fichier muet.
 */
jest.mock('../utils/temps', () => {
	const reel = jest.requireActual<typeof import('../utils/temps')>('../utils/temps')
	return { ...reel, totaliserJourMs: jest.fn(reel.totaliserJourMs) }
})

const MINUTE_MS = 60_000
const HEURE_MS = 60 * MINUTE_MS

/** Le jour de toutes les fixtures — lundi 24 août 2026. */
const JOUR = '2026-08-24'

/** Un instant local DANS ce jour-là, pour les intervalles. */
function instantDuJour(heures: number, minutes = 0): number {
	return new Date(2026, 7, 24, heures, minutes).getTime()
}

/** Le même, la veille — pour l'intervalle qui n'appartient pas à ce jour. */
function instantDeLaVeille(heures: number): number {
	return new Date(2026, 7, 23, heures).getTime()
}

const SOURCES_VIDES: SourcesJourVentilables = {
	jour: JOUR,
	cumulesFabricationMs: [],
	autresClos: [],
	plages: [],
	autreImposeMs: null,
	intervalleEnCours: null,
}

/** Fin de journée : l'instant auquel tous les totaux sont demandés. */
const INSTANT = instantDuJour(23, 0)

describe('ventilerJourMs — les cas de la regle de l enveloppe (§ 14 point 14)', () => {
	it('rend exactement les quatre categories de temps, jamais vacances', () => {
		// Le type l'interdit ; ce test le vérifie à l'exécution, parce que c'est le
		// jeu de clés que la vue itère.
		expect(Object.keys(ventilerJourMs(SOURCES_VIDES, INSTANT))).toEqual([
			'production',
			'autre',
			'marche',
			'boutique',
		])
	})

	it('cas 1 — fabrication seule : tout en production', () => {
		const ventile = ventilerJourMs(
			{ ...SOURCES_VIDES, cumulesFabricationMs: [3 * HEURE_MS, 1 * HEURE_MS] },
			INSTANT,
		)
		expect(ventile.production).toBe(4 * HEURE_MS)
		expect(ventile.autre).toBe(0)
		expect(ventile.marche).toBe(0)
		expect(ventile.boutique).toBe(0)
	})

	it('cas 2 — Autre seul : tout en autre', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				autresClos: [{ debut: instantDuJour(14), fin: instantDuJour(15, 30) }],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(0)
		expect(ventile.autre).toBe(90 * MINUTE_MS)
		expect(ventile.marche).toBe(0)
		expect(ventile.boutique).toBe(0)
	})

	it('cas 3 — un creneau seul : toute la plage a sa categorie', () => {
		const ventile = ventilerJourMs(
			{ ...SOURCES_VIDES, plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }] },
			INSTANT,
		)
		expect(ventile.marche).toBe(3 * HEURE_MS)
		expect(ventile.production).toBe(0)
		expect(ventile.autre).toBe(0)
		expect(ventile.boutique).toBe(0)
	})

	it('cas 4 — creneau + fabrication : la seance VENTILE la plage, elle ne s y ajoute pas', () => {
		// Boutique 9 h–19 h (10 h) portant 6 h de fabrication : dix heures au total,
		// dont six en production et quatre à la boutique. Additionner en donnerait
		// seize, et le total resterait plausible.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
				cumulesFabricationMs: [6 * HEURE_MS],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(6 * HEURE_MS)
		expect(ventile.boutique).toBe(4 * HEURE_MS)
		expect(ventile.autre).toBe(0)
		expect(ventile.marche).toBe(0)
	})

	it('cas 5 — creneau + Autre : l Autre ventile aussi la plage', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
				autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(12) }],
			},
			INSTANT,
		)
		expect(ventile.autre).toBe(2 * HEURE_MS)
		expect(ventile.boutique).toBe(8 * HEURE_MS)
		expect(ventile.production).toBe(0)
	})

	it('cas 6 — creneau + fabrication + Autre : la plage seule, les deux la ventilent', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
				cumulesFabricationMs: [6 * HEURE_MS],
				autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(11) }],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(6 * HEURE_MS)
		expect(ventile.autre).toBe(1 * HEURE_MS)
		expect(ventile.boutique).toBe(3 * HEURE_MS)
	})

	it('cas 7 — vacances + fabrication : les vacances ne masquent rien et n entrent nulle part', () => {
		// Une période de vacances est un MARQUEUR, pas une enveloppe : elle n'est
		// même pas une source de ce calcul. La journée compte sa fabrication en
		// entier, comme n'importe quelle journée sans créneau.
		const ventile = ventilerJourMs(
			{ ...SOURCES_VIDES, cumulesFabricationMs: [6 * HEURE_MS] },
			INSTANT,
		)
		expect(ventile.production).toBe(6 * HEURE_MS)
		expect(ventile.marche).toBe(0)
		expect(ventile.boutique).toBe(0)
	})

	it('cas 8 — deux creneaux disjoints : chacun sa plage entiere', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '09:00', fin: '12:00', categorie: 'marche' },
					{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
				],
			},
			INSTANT,
		)
		expect(ventile.marche).toBe(3 * HEURE_MS)
		expect(ventile.boutique).toBe(7 * HEURE_MS)
	})

	it('cas 8 bis — recouvrement PARTIEL : l intersection pese a parts egales (cas 11)', () => {
		// Marché 9 h–14 h et boutique 12 h–19 h : dix heures et non douze (le cas 8
		// n'est pas amendé), et les DEUX heures communes pèsent une heure pour
		// chacun — 3 h + 1 h au marché, 5 h + 1 h à la boutique.
		//
		// C'est le seul jeu d'entrée qui distingue « à parts égales entre les
		// créneaux » d'un prorata sur leurs durées BRUTES (5 h et 7 h), lequel
		// rendrait 4 h 10 et 5 h 50 pour une somme tout aussi juste. La valeur seule
		// les sépare, jamais le total.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '09:00', fin: '14:00', categorie: 'marche' },
					{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
				],
			},
			INSTANT,
		)
		expect(ventile.marche).toBe(4 * HEURE_MS)
		expect(ventile.boutique).toBe(6 * HEURE_MS)
		expect(ventile.production).toBe(0)
		expect(ventile.autre).toBe(0)
		// CA-STA-5 sur ce jour-là : la somme des quatre lignes EST le total rendu par
		// `totaliserJourMs`, à la milliseconde (`toBe`, jamais `toBeCloseTo`).
		expect(ventile.production + ventile.autre + ventile.marche + ventile.boutique).toBe(
			10 * HEURE_MS,
		)
	})

	it('cas 8 ter — deux creneaux au defaut 09:00-19:00 : CINQ heures chacun, dans les deux ordres de saisie', () => {
		// L'exemple chiffré du cas 11, mot pour mot : « deux créneaux 9h–19h, un
		// marché et une boutique, sans fabrication ni Autre : cinq heures chacun,
		// total dix heures ». Le cas est NOMINAL — `HEURE_DEBUT_DEFAUT` /
		// `HEURE_FIN_DEFAUT` valent `09:00`-`19:00` pour TOUT créneau, si bien qu'un
		// marché et une boutique laissés au défaut le même jour tombent ici.
		//
		// Ce jeu-là valait 10 h / 0 h à la livraison de l'itération 2, la ligne
		// servie dépendant de l'ordre de saisie (BUG-106) ; le correctif avait rendu
		// ce « premier servi » déterministe, l'arbitrage du cas 11 supprime
		// l'attribution elle-même (BUG-114). L'indépendance à l'ordre est désormais
		// STRUCTURELLE — aucun tri de plages ne la porte plus —, et les deux
		// permutations restent assertées : c'est le seul instrument qui verrait un
		// balayage avec attribution revenir un jour dans ce fichier.
		const marche = { debut: '09:00', fin: '19:00', categorie: 'marche' } as const
		const boutique = { debut: '09:00', fin: '19:00', categorie: 'boutique' } as const

		const marcheDAbord = ventilerJourMs(
			{ ...SOURCES_VIDES, plages: [marche, boutique] },
			INSTANT,
		)
		const boutiqueDAbord = ventilerJourMs(
			{ ...SOURCES_VIDES, plages: [boutique, marche] },
			INSTANT,
		)

		expect(marcheDAbord.marche).toBe(5 * HEURE_MS)
		expect(marcheDAbord.boutique).toBe(5 * HEURE_MS)
		expect(marcheDAbord.marche + marcheDAbord.boutique).toBe(10 * HEURE_MS)
		expect(boutiqueDAbord).toEqual(marcheDAbord)
	})

	it('cas 11 — deux marches et une boutique sur la meme minute : deux tiers, un tiers', () => {
		// La précision que le paragraphe du cas 11 pose explicitement, et le seul
		// test qui sépare « à parts égales entre les CRÉNEAUX » de « à parts égales
		// entre les CATÉGORIES » : trois créneaux 9 h–19 h — deux marchés, une
		// boutique — rendent 6 h 40 au marché et 3 h 20 à la boutique. Un partage
		// entre catégories rendrait 5 h et 5 h, pour un total identique de dix
		// heures : la somme ne le verrait pas.
		const marchePremier = { debut: '09:00', fin: '19:00', categorie: 'marche' } as const
		const marcheSecond = { debut: '09:00', fin: '19:00', categorie: 'marche' } as const
		const boutique = { debut: '09:00', fin: '19:00', categorie: 'boutique' } as const

		const ventile = ventilerJourMs(
			{ ...SOURCES_VIDES, plages: [marchePremier, marcheSecond, boutique] },
			INSTANT,
		)

		expect(ventile.marche).toBe(400 * MINUTE_MS)
		expect(ventile.boutique).toBe(200 * MINUTE_MS)
		expect(ventile.marche + ventile.boutique).toBe(10 * HEURE_MS)
		// Trois plages, donc un ordre de saisie de plus à ne pas dépendre.
		expect(
			ventilerJourMs(
				{ ...SOURCES_VIDES, plages: [boutique, marcheSecond, marchePremier] },
				INSTANT,
			),
		).toEqual(ventile)
	})

	it('cas 11 — un poids RATIONNEL ne fait perdre aucune milliseconde', () => {
		// Le régime que le balayage avec attribution ne produisait jamais : marché
		// 00:00–00:03 et boutique 00:02–00:05 se partagent la minute commune, d'où
		// deux poids de 2,5 minutes — non entiers. Union de 5 min (300 000 ms),
		// 299 993 ms de fabrication : reste de 7 ms, bases de 3 et 3, restes
		// fractionnaires ÉGAUX, et la milliseconde de reliquat va au marché, plus
		// haut au registre (KR-073). La somme reste exacte à la milliseconde.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '00:00', fin: '00:03', categorie: 'marche' },
					{ debut: '00:02', fin: '00:05', categorie: 'boutique' },
				],
				cumulesFabricationMs: [299_993],
			},
			INSTANT,
		)

		expect(ventile.production).toBe(299_993)
		expect(ventile.marche).toBe(4)
		expect(ventile.boutique).toBe(3)
		expect(ventile.production + ventile.autre + ventile.marche + ventile.boutique).toBe(300_000)
	})

	it('cas 8 quater — les plages arrivent dans le DESORDRE : le balayage trie ses bornes, pas ses entrees', () => {
		// Boutique 9 h–12 h et marché 12 h–19 h, saisis à l'envers. Le découpage en
		// segments élémentaires n'a de sens que sur des bornes croissantes : sans le
		// tri — ou sous un comparateur muté — les segments prendraient des longueurs
		// NÉGATIVES, et les deux lignes seraient fausses sous un total qui, lui,
		// resterait juste. C'est le seul test du fichier dont l'entrée n'est pas déjà
		// chronologique.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '12:00', fin: '19:00', categorie: 'marche' },
					{ debut: '09:00', fin: '12:00', categorie: 'boutique' },
				],
			},
			INSTANT,
		)
		expect(ventile.boutique).toBe(3 * HEURE_MS)
		expect(ventile.marche).toBe(7 * HEURE_MS)
	})

	it('cas 9 — creneau deborde : l enveloppe s etire, et la part du creneau tombe a ZERO', () => {
		// Doc de critères, cas 9 : « une journée de dix heures en boutique portant
		// douze heures de fabrication compte douze heures, dont douze ventilées en
		// fabrication et ZÉRO en boutique ». Plafonner ferait disparaître deux
		// heures de vrai travail.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
				cumulesFabricationMs: [12 * HEURE_MS],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(12 * HEURE_MS)
		expect(ventile.boutique).toBe(0)
	})

	it('cas 10 — deux creneaux de types differents : le reste au PRORATA de la plage', () => {
		// L'exemple de la source, mot pour mot : marché 9 h–12 h (3 h) puis boutique
		// 12 h–19 h (7 h), 4 h de fabrication et 1 h d'« Autre ». Reste de 5 h, dont
		// 1 h 30 au marché et 3 h 30 à la boutique, total 10 h.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '09:00', fin: '12:00', categorie: 'marche' },
					{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
				],
				cumulesFabricationMs: [4 * HEURE_MS],
				autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(4 * HEURE_MS)
		expect(ventile.autre).toBe(1 * HEURE_MS)
		expect(ventile.marche).toBe(90 * MINUTE_MS)
		expect(ventile.boutique).toBe(210 * MINUTE_MS)
	})

	it('cas 10 — le partage est independant de l ordre de saisie des creneaux', () => {
		// Propriété indispensable nommée par la source : rien n'ordonne les créneaux
		// d'un même jour. Les deux ordres, la même ventilation.
		const marche = { debut: '09:00', fin: '12:00', categorie: 'marche' } as const
		const boutique = { debut: '12:00', fin: '19:00', categorie: 'boutique' } as const
		const commun = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [4 * HEURE_MS],
			autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
		}

		expect(ventilerJourMs({ ...commun, plages: [marche, boutique] }, INSTANT)).toEqual(
			ventilerJourMs({ ...commun, plages: [boutique, marche] }, INSTANT),
		)
	})

	it('cas 10 — tous les creneaux du meme type : la regle se confond avec le cas 8', () => {
		// La source le dit : « quand tous les créneaux du jour sont du MÊME type, la
		// règle se confond avec le cas 8 et ne se voit pas ».
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '09:00', fin: '12:00', categorie: 'boutique' },
					{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
				],
				cumulesFabricationMs: [4 * HEURE_MS],
			},
			INSTANT,
		)
		expect(ventile.boutique).toBe(6 * HEURE_MS)
		expect(ventile.production).toBe(4 * HEURE_MS)
		expect(ventile.marche).toBe(0)
	})

	it('une journee SANS creneau ne divise par rien — D vaut zero, le reste aussi', () => {
		// Cas limite nommé au plan : `D === 0` ⟹ aucune division. Un `NaN` ici
		// rendrait un rapport à quatre lignes vides sous un total plausible.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				cumulesFabricationMs: [2 * HEURE_MS],
				autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
			},
			INSTANT,
		)
		expect(ventile.production).toBe(2 * HEURE_MS)
		expect(ventile.autre).toBe(1 * HEURE_MS)
		expect(ventile.marche).toBe(0)
		expect(ventile.boutique).toBe(0)
		expect(Number.isNaN(ventile.marche)).toBe(false)
	})

	it('une plage degeneree compte pour zero et ne retranche rien', () => {
		// `CreneauService.creer` la refuse déjà à la saisie (CA-FRM-3) : elle ne peut
		// venir que d'une donnée corrompue, et elle ne doit ni lever ni soustraire.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [
					{ debut: '12:00', fin: '09:00', categorie: 'marche' },
					{ debut: '14:00', fin: '19:00', categorie: 'boutique' },
				],
			},
			INSTANT,
		)
		expect(ventile.marche).toBe(0)
		expect(ventile.boutique).toBe(5 * HEURE_MS)
	})
})

describe('ventilerJourMs — l intervalle en cours', () => {
	it('verse son ecoule a la categorie qu il vise — production', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				intervalleEnCours: { debut: instantDuJour(10), categorie: 'production' },
			},
			instantDuJour(12),
		)
		expect(ventile.production).toBe(2 * HEURE_MS)
		expect(ventile.autre).toBe(0)
	})

	it('verse son ecoule a la categorie qu il vise — autre', () => {
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				intervalleEnCours: { debut: instantDuJour(10), categorie: 'autre' },
			},
			instantDuJour(12),
		)
		expect(ventile.autre).toBe(2 * HEURE_MS)
		expect(ventile.production).toBe(0)
	})

	it('un intervalle commence la VEILLE appartient a la veille, pas a ce jour', () => {
		// Même règle que `cleJour`, `cumulerIntervalle` et `totaliserJourMs` : une
		// séance à cheval sur minuit est rattachée à son jour de début (§ 14, point
		// ouvert nº 4, tranché). Si la ventilation en décidait autrement, elle
		// cesserait de sommer au total du jour.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				intervalleEnCours: { debut: instantDeLaVeille(22), categorie: 'production' },
			},
			instantDuJour(2),
		)
		expect(ventile.production).toBe(0)
		expect(ventile.autre).toBe(0)
	})

	it('l ecoule en cours ventile la plage comme le reste — il ne s y ajoute pas', () => {
		// Boutique 9 h–19 h, deux heures de chronomètre en cours : dix heures, dont
		// deux en production et huit à la boutique.
		const ventile = ventilerJourMs(
			{
				...SOURCES_VIDES,
				plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
				intervalleEnCours: { debut: instantDuJour(10), categorie: 'production' },
			},
			instantDuJour(12),
		)
		expect(ventile.production).toBe(2 * HEURE_MS)
		expect(ventile.boutique).toBe(8 * HEURE_MS)
	})
})

describe('ventilerJourMs — le temps Autre AJUSTE (CA-AUT-2, KR-076)', () => {
	it('boutique 9h-19h avec ajustement 3h : total jour 10h, 3h autre, 7h boutique', () => {
		// QA de CA-AUT-2, recopiée mot pour mot du doc de critères § 3 bis :
		// « Boutique 9 h–19 h, ajustement "Autre" de 3 h : le total du jour reste
		// 10 h ; le rapport porte 3 h en "Autre" et 7 h en "Boutique". »
		// L'ajustement VENTILE l'enveloppe, il ne s'y ajoute pas — treize heures
		// serait la somme, et c'est ce que la règle refuse (§ 14 point 14).
		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autreImposeMs: 3 * HEURE_MS,
		}
		const ventile = ventilerJourMs(sources, INSTANT)

		expect(ventile.autre).toBe(3 * HEURE_MS)
		expect(ventile.boutique).toBe(7 * HEURE_MS)
		expect(ventile.production).toBe(0)
		expect(ventile.marche).toBe(0)

		// Le total du jour reste dix heures, et la somme des lignes lui est égale à
		// la milliseconde : c'est CA-STA-5 sur la même journée.
		expect(totaliserJourMs(sources, INSTANT)).toBe(10 * HEURE_MS)
		expect(ventile.production + ventile.autre + ventile.marche + ventile.boutique).toBe(
			10 * HEURE_MS,
		)
	})

	it('la valeur imposee REMPLACE la mesure de la ligne Autre, jamais ne s y ajoute', () => {
		// Deux heures d'« Autre » chronométrées et un ajustement de 3 h : la ligne
		// vaut 3 h, jamais 5 h (CA-AUT-1, KR-021). C'est la ligne du rapport, pas
		// seulement le total : les deux se lisent l'un sous l'autre à l'écran.
		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(12) }],
			autreImposeMs: 3 * HEURE_MS,
		}
		const ventile = ventilerJourMs(sources, INSTANT)

		expect(ventile.autre).toBe(3 * HEURE_MS)
		expect(ventile.autre).not.toBe(5 * HEURE_MS)
		expect(ventile.boutique).toBe(7 * HEURE_MS)
	})

	it('un Autre EN COURS ne s ajoute pas a la ligne quand un ajustement tient', () => {
		// KR-076 vu du rapport : l'écoulé de l'« Autre » qui tourne est ignoré tant
		// que l'ajustement tient. Sans cette règle au même endroit que le total, la
		// somme des lignes cesserait d'égaler `totaliserJourMs` — CA-STA-5 tomberait
		// d'un montant plausible.
		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			autreImposeMs: 3 * HEURE_MS,
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'autre' },
		}
		const ventile = ventilerJourMs(sources, INSTANT)

		expect(ventile.autre).toBe(3 * HEURE_MS)
		expect(ventile.production).toBe(0)
		expect(totaliserJourMs(sources, INSTANT)).toBe(3 * HEURE_MS)
	})

	it('une seance EN COURS continue de verser en production sous un ajustement', () => {
		// L'autre moitié de CA-AUT-4 : le gel est borné à « Autre ». L'intervalle de
		// fabrication ouvert à 10 h vaut treize heures à 23 h — il verse en
		// production, l'ajustement ne le gèle pas.
		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			autreImposeMs: 3 * HEURE_MS,
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'production' },
		}
		const ventile = ventilerJourMs(sources, INSTANT)

		expect(ventile.autre).toBe(3 * HEURE_MS)
		expect(ventile.production).toBe(13 * HEURE_MS)
		expect(totaliserJourMs(sources, INSTANT)).toBe(16 * HEURE_MS)
	})
})

describe('ventilerJourMs — delegation du total (KR-071)', () => {
	it('rend exactement la valeur de totaliserJourMs, et lui passe l instant injecte', () => {
		// Aucune arithmétique de total n'a survécu ici : le total ventilé EST celui
		// de la sentinelle, pas les trois heures de plage. Une seconde définition du
		// même nombre serait verte dans son fichier sans qu'un test rougisse.
		jest.mocked(totaliserJourMs).mockReturnValueOnce(999_999)

		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
		}
		const ventile = ventilerJourMs(sources, INSTANT)

		expect(ventile.marche).toBe(999_999)
		expect(ventile.production + ventile.autre + ventile.marche + ventile.boutique).toBe(999_999)

		// L'instant est INJECTÉ jusque dans le calcul : une horloge lue à
		// l'intérieur rendrait la ventilation intestable (KR-002).
		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledWith(sources, INSTANT)
		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledTimes(1)
	})

	it('passe les sources TELLES QUELLES, catégorie comprise', () => {
		// `SourcesJourVentilables` reste assignable à `SourcesJour` : aucune copie,
		// aucune re-projection. Un type recopié à la main divergerait au premier
		// champ ajouté à `SourcesJour`, et le total cesserait d'être le même nombre
		// des deux côtés.
		const sources: SourcesJourVentilables = {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'autre' },
		}
		ventilerJourMs(sources, INSTANT)

		expect(jest.mocked(totaliserJourMs)).toHaveBeenCalledWith(
			expect.objectContaining({
				jour: JOUR,
				plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
			}),
			INSTANT,
		)
	})
})

describe('agregerPeriode', () => {
	it('rend quatre lignes, dans l ordre du registre, sans ligne Vacances', () => {
		const rapport = agregerPeriode([SOURCES_VIDES], INSTANT)
		expect(rapport.lignes.map((ligne) => ligne.categorie)).toEqual([
			'production',
			'autre',
			'marche',
			'boutique',
		])
	})

	it('cumule les jours de la periode, categorie par categorie', () => {
		const rapport = agregerPeriode(
			[
				{ ...SOURCES_VIDES, cumulesFabricationMs: [2 * HEURE_MS] },
				{
					...SOURCES_VIDES,
					jour: '2026-08-25',
					plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
				},
				{
					...SOURCES_VIDES,
					jour: '2026-08-26',
					cumulesFabricationMs: [1 * HEURE_MS],
					autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
				},
			],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(7 * HEURE_MS)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([
			3 * HEURE_MS,
			1 * HEURE_MS,
			3 * HEURE_MS,
			0,
		])
	})

	it('rend la part de chaque ligne en FRACTION du total, jamais en pourcentage', () => {
		const rapport = agregerPeriode(
			[
				{
					...SOURCES_VIDES,
					plages: [{ debut: '09:00', fin: '13:00', categorie: 'marche' }],
					cumulesFabricationMs: [1 * HEURE_MS],
				},
			],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(4 * HEURE_MS)
		expect(rapport.lignes.map((ligne) => ligne.part)).toEqual([0.25, 0, 0.75, 0])
	})

	it('une periode SANS entree rend un total nul et des parts a zero, jamais NaN', () => {
		// Cas limite nommé au plan : pas de division par zéro. `NaN %` sur quatre
		// lignes est exactement ce qu'un test de forme laisse passer.
		const rapport = agregerPeriode([], INSTANT)

		expect(rapport.totalMs).toBe(0)
		expect(rapport.lignes).toHaveLength(4)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([0, 0, 0, 0])
		expect(rapport.lignes.map((ligne) => ligne.part)).toEqual([0, 0, 0, 0])
	})

	it('une periode dont tous les jours sont vides rend aussi des parts a zero', () => {
		const rapport = agregerPeriode(
			[SOURCES_VIDES, { ...SOURCES_VIDES, jour: '2026-08-25' }],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(0)
		expect(rapport.lignes.map((ligne) => ligne.part)).toEqual([0, 0, 0, 0])
	})
})
