import { creerEventBus } from '../EventBus'
import {
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import {
	creerSeanceService,
	type EntreeJournee,
	type IntervalleActif,
	type Seance,
} from '../SeanceService'
import { cleJour, type Horloge } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Tests de contrat de `SeanceService.listerSeances` (CA-LST-1).
 *
 * Ils prouvent la **forme**, l'**ordre** et les **clés touchées** — jamais un
 * parcours d'écran. Aucune assertion ne dépend de l'horloge réelle : l'horloge est
 * injectée et pilotée à la main, comme partout ailleurs dans ce domaine (KR-002).
 *
 * Les données sont semées **directement dans la persistance factice** plutôt que
 * par de vrais appels de service, et c'est délibéré ici : cette itération n'a
 * aucune façon légitime de fabriquer une séance `nouveau` (`creerSansDemarrer`
 * arrive à l'it3), ni de faire cohabiter cinq statuts sur le même appareil. Semer
 * l'état permet d'éprouver la lecture sur des combinaisons que le produit
 * atteindra plus tard, sans attendre les bascules qui les produiront.
 */

const T0 = 1_785_000_000_000
const UN_JOUR_MS = 24 * 60 * 60 * 1000
const DIX_MINUTES_MS = 10 * 60 * 1000
const VINGT_MINUTES_MS = 20 * 60 * 1000

/** Horloge injectée, pilotée à la main. Aucune lecture d'horloge ambiante. */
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

function monter(persistance: PersistanceFactice, instantInitial = T0) {
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(instantInitial)
	const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	return { bus, horloge, service }
}

function seance(
	id: string,
	reference: string,
	statut: StatutSeance,
	creeeLe: number,
): Readonly<Record<string, Seance>> {
	return {
		[cleSeance(id)]: { id, reference, statut, quantite: null, prixUnitaire: null, creeeLe },
	}
}

function journee(idSeance: string, jour: string, dureeCumuleeMs: number) {
	return {
		[cleJournee(jour, idSeance)]: { idSeance, jour, dureeCumuleeMs } satisfies EntreeJournee,
	}
}

function intervalleSeance(idSeance: string, debut: number) {
	return {
		[cleChronoIntervalleActif()]: {
			cible: { type: 'seance', idSeance },
			debut,
		} satisfies IntervalleActif,
	}
}

/** Les jours dérivés de l'horloge du test — jamais une date écrite à la main. */
const JOUR_T0 = cleJour(T0)
const JOUR_VEILLE = cleJour(T0 - UN_JOUR_MS)
const JOUR_AVANT_VEILLE = cleJour(T0 - 2 * UN_JOUR_MS)

describe('listerSeances — ordre antichronologique (CA-LST-1)', () => {
	it('repli sur creeeLe : une seance sans aucune JourneeTravail se range sur son jour de creation', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				// Créée aujourd'hui, jamais chronométrée : aucune entrée de journée.
				...seance('a', 'vache', 'nouveau', T0),
				// Travaillée avant-hier, donc rangée plus bas — même si elle a été créée
				// APRÈS. Sans le repli, la vierge n'aurait aucun jour et le départage
				// tomberait sur `creeeLe`, qui range ces deux-là à l'envers.
				...seance('b', 'mobile', 'pause', T0 + UN_JOUR_MS),
				...journee('b', JOUR_AVANT_VEILLE, DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual(['a', 'b'])
	})

	it('departage a dernierJour identique : la plus recemment creee passe en premier', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('ancienne', 'vache', 'pause', T0),
				...journee('ancienne', JOUR_VEILLE, DIX_MINUTES_MS),
				...seance('recente', 'mobile', 'pause', T0 + 1),
				...journee('recente', JOUR_VEILLE, DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual(['recente', 'ancienne'])
	})

	it('passage d annee : 2026-01-01 passe avant 2025-12-31', async () => {
		// Les deux jours sont écrits en littéral EXPRÈS : c'est la forme
		// `AAAA-MM-JJ` de la clé qui rend le tri lexicographique chronologique, et
		// c'est elle qu'on éprouve ici — pas le calendrier de la machine.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('sylvestre', 'vache', 'termine', T0),
				...journee('sylvestre', '2025-12-31', DIX_MINUTES_MS),
				...seance('nouvelAn', 'mobile', 'termine', T0),
				...journee('nouvelAn', '2026-01-01', DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual(['nouvelAn', 'sylvestre'])
	})
})

describe('listerSeances — intervalle en cours fusionne dans la vue', () => {
	it('seance creee avant-hier, intervalle relance aujourd hui sans entree versee : premiere, ecoule compris', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('relancee', 'vache', 'demarre', T0 - 2 * UN_JOUR_MS),
				...journee('relancee', JOUR_AVANT_VEILLE, DIX_MINUTES_MS),
				// Une autre séance travaillée hier : sans la fusion de l'intervalle, la
				// relancée resterait rangée sur avant-hier, donc DERRIÈRE celle-ci.
				...seance('hier', 'mobile', 'pause', T0),
				...journee('hier', JOUR_VEILLE, DIX_MINUTES_MS),
				// L'intervalle a rouvert aujourd'hui, rien n'a encore été versé.
				...intervalleSeance('relancee', T0 - VINGT_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual(['relancee', 'hier'])
		expect(liste[0]?.dernierJour).toBe(JOUR_T0)
		// 10 min versées avant-hier + 20 min en cours : « exactement ce que la
		// persistance écrirait si tout s'arrêtait à cet instant ».
		expect(liste[0]?.totalFabricationMs).toBe(DIX_MINUTES_MS + VINGT_MINUTES_MS)
		// Rien n'a été versé : la fusion vit dans la vue, jamais dans le stockage.
		expect(await persistance.keys(`${PREFIXE_JOURNEE}${JOUR_T0}/`)).toEqual([])
	})

	it('dernierJour reflete le jour de l intervalle actif, distinct du jour de creation', async () => {
		// Séance créée avant-hier, démarrée aujourd'hui, jamais mise en pause : aucune
		// journée versée nulle part. `dernierJour` doit valoir le jour de l'intervalle
		// — pas `null`, et surtout pas le jour de création.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('active', 'vache', 'demarre', T0 - 2 * UN_JOUR_MS),
				...intervalleSeance('active', T0 - DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste[0]?.dernierJour).toBe(JOUR_T0)
		expect(liste[0]?.dernierJour).not.toBe(JOUR_AVANT_VEILLE)
		expect(liste[0]?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})

	it('le jour retenu est celui du DEBUT de l intervalle, pas celui de l horloge', async () => {
		// Intervalle ouvert la veille à 23 h, horloge à 00 h 30 le lendemain : la
		// séance appartient à SON jour de début (doc de critères § 14, point ouvert
		// nº 4, tranché — même règle que `cleJour`, `cumulerIntervalle` et
		// `totaliserJourMs`, jamais une seconde règle qui divergerait).
		const veilleA23h = new Date(2026, 7, 9, 23, 0, 0).getTime()
		const lendemainA00h30 = new Date(2026, 7, 10, 0, 30, 0).getTime()

		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('nuit', 'vache', 'demarre', veilleA23h),
				...intervalleSeance('nuit', veilleA23h),
			},
		})
		const { service } = monter(persistance, lendemainA00h30)

		const liste = await service.listerSeances()

		expect(liste[0]?.dernierJour).toBe(cleJour(veilleA23h))
		expect(liste[0]?.dernierJour).not.toBe(cleJour(lendemainA00h30))
		// L'écoulé, lui, court bien sur 1 h 30 : le jour d'imputation et la durée
		// mesurée sont deux questions distinctes.
		expect(liste[0]?.totalFabricationMs).toBe(lendemainA00h30 - veilleA23h)
	})

	it('un intervalle qui vise une AUTRE cible ne compte dans aucune ligne', async () => {
		// « Autre » en cours : il n'appartient au temps de fabrication d'aucune séance
		// (KR-001). Ni le total ni le rangement ne doivent bouger.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'pause', T0),
				...journee('a', JOUR_VEILLE, DIX_MINUTES_MS),
				[cleChronoIntervalleActif()]: {
					cible: { type: 'autre', idSeanceLiee: null },
					debut: T0 - VINGT_MINUTES_MS,
				} satisfies IntervalleActif,
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste[0]?.totalFabricationMs).toBe(DIX_MINUTES_MS)
		expect(liste[0]?.dernierJour).toBe(JOUR_VEILLE)
	})
})

describe('listerSeances — charge utile', () => {
	it('une seance jamais travaillee rend dernierJour null — le repli de tri ne fuit pas', async () => {
		// Le repli `?? cleJour(creeeLe)` vit dans `comparerParDernierTravail`, et
		// nulle part ailleurs : le porter dans la charge utile ferait passer « jamais
		// travaillée » pour « travaillée le jour de sa création », et l'écran ne
		// pourrait plus faire la différence.
		const persistance = creerPersistanceFactice({
			donneesInitiales: seance('vierge', 'vache', 'nouveau', T0),
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste).toHaveLength(1)
		expect(liste[0]?.dernierJour).toBeNull()
		expect(liste[0]?.dernierJour).not.toBe(JOUR_T0)
		// 0 ms est une valeur MESURÉE, pas une absence : la ligne affichera « 0 min ».
		expect(liste[0]?.totalFabricationMs).toBe(0)
		expect(liste[0]?.seance.reference).toBe('vache')
	})

	it('aucune seance enregistree rend une liste vide, jamais null', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monter(persistance)

		expect(await service.listerSeances()).toEqual([])
	})
})

describe('listerSeances — statuts', () => {
	it('exclut uniquement archive, et le tri des autres n est pas decale', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('nouvelle', 'a', 'nouveau', T0 + 3),
				...journee('nouvelle', JOUR_T0, DIX_MINUTES_MS),
				...seance('demarree', 'b', 'demarre', T0 + 2),
				...journee('demarree', JOUR_VEILLE, DIX_MINUTES_MS),
				...seance('enPause', 'c', 'pause', T0 + 1),
				...journee('enPause', JOUR_AVANT_VEILLE, DIX_MINUTES_MS),
				...seance('terminee', 'd', 'termine', T0),
				...journee('terminee', '2025-12-31', DIX_MINUTES_MS),
				// Archivée, et travaillée AUJOURD'HUI : si elle passait, elle serait
				// première — son absence ne peut donc pas être un hasard de tri.
				...seance('archivee', 'e', 'archive', T0 + 4),
				...journee('archivee', JOUR_T0, DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual([
			'nouvelle',
			'demarree',
			'enPause',
			'terminee',
		])
		expect(liste.map((resume) => resume.seance.statut)).not.toContain('archive')
	})
})

describe('listerSeances — partition des journees et cout de lecture', () => {
	it('partition par dernier segment de cle : a1 ne ramasse jamais les journees de a12 (KR-012)', async () => {
		// `cle.includes('a1')` trouverait `journee/<jour>/a12` : le total de `a1`
		// serait faux et son `dernierJour` viendrait d'une séance voisine, sans
		// qu'une seule ligne d'erreur ne le dise. Les identifiants réels sont un
		// instant en base 36 suivi d'un suffixe aléatoire — rien n'interdit ce
		// préfixe.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a1', 'vache', 'pause', T0),
				...journee('a1', JOUR_AVANT_VEILLE, DIX_MINUTES_MS),
				...seance('a12', 'mobile', 'pause', T0),
				...journee('a12', JOUR_VEILLE, VINGT_MINUTES_MS),
				...journee('a12', JOUR_T0, DIX_MINUTES_MS),
			},
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()
		const parId = new Map(liste.map((resume) => [resume.seance.id, resume]))

		expect(parId.get('a1')?.totalFabricationMs).toBe(DIX_MINUTES_MS)
		expect(parId.get('a1')?.dernierJour).toBe(JOUR_AVANT_VEILLE)
		expect(parId.get('a12')?.totalFabricationMs).toBe(VINGT_MINUTES_MS + DIX_MINUTES_MS)
		expect(parId.get('a12')?.dernierJour).toBe(JOUR_T0)
		// Et l'ordre suit : `a12` a travaillé aujourd'hui, `a1` avant-hier.
		expect(liste.map((resume) => resume.seance.id)).toEqual(['a12', 'a1'])
	})

	it('un seul balayage journee/ quel que soit le nombre de seances', async () => {
		// Rejouer le chemin de `detailSeance` séance par séance ferait N+1 balayages
		// complets de `journee/`. L'écran de liste est le premier appelant du produit
		// à ouvrir plusieurs séances d'un coup : la garde est ici, pas dans l'écran.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'pause', T0),
				...journee('a', JOUR_VEILLE, DIX_MINUTES_MS),
				...seance('b', 'mobile', 'pause', T0),
				...journee('b', JOUR_VEILLE, DIX_MINUTES_MS),
				...seance('c', 'lapin', 'pause', T0),
				...journee('c', JOUR_T0, DIX_MINUTES_MS),
			},
		})
		const espionKeys = jest.spyOn(persistance, 'keys')
		const { service } = monter(persistance)

		await service.listerSeances()

		const prefixesBalayes = espionKeys.mock.calls.map(([prefixe]) => prefixe)
		expect(prefixesBalayes).toEqual([PREFIXE_SEANCE, PREFIXE_JOURNEE])
	})

	it('une cle disparue entre keys() et get() est ignoree, elle ne fait pas echouer la liste', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'pause', T0),
				...journee('a', JOUR_VEILLE, DIX_MINUTES_MS),
			},
		})
		// Deux clés énumérées par `keys()` dont la valeur n'existe pas au moment du
		// `get()` — une séance et une journée. Le stockage a le droit de bouger entre
		// deux lectures qui ne sont pas dans la même transaction : la liste ne doit
		// pas échouer, et surtout pas rendre une ligne `null`.
		const vraiKeys = persistance.keys
		jest.spyOn(persistance, 'keys').mockImplementation(async (prefixe: string) => {
			const cles = await vraiKeys(prefixe)
			if (prefixe === PREFIXE_SEANCE) {
				return [...cles, cleSeance('fantome')]
			}
			if (prefixe === PREFIXE_JOURNEE) {
				return [...cles, cleJournee(JOUR_T0, 'fantome')]
			}
			return cles
		})
		const { service } = monter(persistance)

		const liste = await service.listerSeances()

		expect(liste.map((resume) => resume.seance.id)).toEqual(['a'])
		expect(liste[0]?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})
})

describe('listerSeances — cles touchees (famille KR-023)', () => {
	it('lit seance/, journee/ et l intervalle actif ; jamais chrono/seance-courante', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'pause', T0),
				...journee('a', JOUR_VEILLE, DIX_MINUTES_MS),
				[cleSeanceCourante()]: { idSeance: 'a' },
			},
		})
		const espionGet = jest.spyOn(persistance, 'get')
		const espionKeys = jest.spyOn(persistance, 'keys')
		const { service } = monter(persistance)

		await service.listerSeances()

		const clesLues = espionGet.mock.calls.map(([cle]) => cle)
		expect(clesLues).toContain(cleSeance('a'))
		expect(clesLues).toContain(cleJournee(JOUR_VEILLE, 'a'))
		expect(clesLues).toContain(cleChronoIntervalleActif())
		// La liste ne dépend pas de ce que l'Accueil montre : lire ce pointeur ferait
		// dépendre l'écran Production d'un état qui ne le concerne pas.
		expect(clesLues).not.toContain(cleSeanceCourante())
		expect(espionKeys.mock.calls.map(([prefixe]) => prefixe)).toEqual([
			PREFIXE_SEANCE,
			PREFIXE_JOURNEE,
		])
	})

	it('l intervalle actif est lu EN DERNIER, apres les journees deja versees', async () => {
		// Ces lectures ne passent pas par la file sérialisante : une pause peut
		// résoudre au milieu. Dans cet ordre, le pire cas est un sous-comptage
		// transitoire ; dans l'ordre inverse, ce serait un DOUBLE comptage — le
		// défaut de KR-003, affiché au lieu d'être écrit.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'demarre', T0),
				...journee('a', JOUR_VEILLE, DIX_MINUTES_MS),
				...intervalleSeance('a', T0 - DIX_MINUTES_MS),
			},
		})
		const espionGet = jest.spyOn(persistance, 'get')
		const { service } = monter(persistance)

		await service.listerSeances()

		const clesLues = espionGet.mock.calls.map(([cle]) => cle)
		expect(clesLues[clesLues.length - 1]).toBe(cleChronoIntervalleActif())
		expect(clesLues.indexOf(cleJournee(JOUR_VEILLE, 'a'))).toBeLessThan(
			clesLues.indexOf(cleChronoIntervalleActif()),
		)
	})

	it('n ecrit rien et n emet rien — lecture pure', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				...seance('a', 'vache', 'demarre', T0),
				...intervalleSeance('a', T0 - DIX_MINUTES_MS),
			},
		})
		const avant = persistance.instantane()
		const { bus, service } = monter(persistance)
		const auditeur = jest.fn()
		bus.souscrire('journee:maj', auditeur)
		bus.souscrire('seance:statut-change', auditeur)
		bus.souscrire('chrono:demarre', auditeur)
		bus.souscrire('chrono:arrete', auditeur)
		bus.souscrire('seance:creee', auditeur)

		await service.listerSeances()

		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(avant)
		expect(auditeur).not.toHaveBeenCalled()
	})
})
