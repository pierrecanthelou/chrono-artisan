import { creerEventBus } from '../EventBus'
import {
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
	PREFIXE_AUTRE,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import type { OperationAtomique } from '../PersistenceService'
import {
	creerSeanceService,
	type EntreeJournee,
	type IntervalleActif,
	type PointeurSeanceCourante,
	type Seance,
} from '../SeanceService'
import { cleJour, type Horloge } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Contrat des deux bascules de démarrage posées à l'itération 3 de `production`
 * (production-it3.plan.md §4/§7, lot `contrat`) : `creerSansDemarrer` et
 * `demarrer`.
 *
 * Fichier séparé de `SeanceService.test.ts` pour la même raison que
 * `listerSeances.test.ts` l'est déjà : ce dernier passe les 3 500 lignes, et un
 * contrat neuf s'éprouve dans son propre fichier plutôt qu'en allongeant celui de
 * tout le service. Ce qui reste là-bas, et n'en bouge pas : la **non-régression**
 * de `creerEtDemarrer`/`reprendre` sur l'absorption séance→séance, qui est une
 * modification de bascules existantes.
 *
 * S'y ajoute, à l'itération 5 de `production`, la **garde défensive de
 * `reprendre`** : elle n'est pas une non-régression mais la copie conforme de la
 * garde de `demarrer` posée ici, et les deux se lisent l'une contre l'autre
 * (production-it5.plan.md §5, lot `contrat`).
 *
 * Aucune assertion ne dépend de l'horloge réelle : l'horloge est injectée et
 * pilotée à la main, comme partout ailleurs dans ce domaine (CA-TEC-3, KR-002).
 */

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

const T0 = 1_785_000_000_000
const CINQ_MINUTES_MS = 5 * 60 * 1000
const DIX_MINUTES_MS = 10 * 60 * 1000

function monter(instantInitial = T0) {
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(instantInitial)
	const service = creerSeanceService({
		persistance,
		bus,
		maintenant: horloge.maintenant,
	})
	return { persistance, bus, horloge, service }
}

type EntreeJournal = {
	nom: string
	charge: unknown
}

/** Journalise tout ce qui passe sur le bus, dans l'ordre d'émission. */
function brancherJournal(bus: ReturnType<typeof creerEventBus>) {
	const journal: EntreeJournal[] = []
	const noter =
		(nom: string) =>
		(charge: unknown): void => {
			journal.push({ nom, charge })
		}
	bus.souscrire('seance:creee', noter('seance:creee'))
	bus.souscrire('chrono:demarre', noter('chrono:demarre'))
	bus.souscrire('journee:maj', noter('journee:maj'))
	bus.souscrire('seance:statut-change', noter('seance:statut-change'))
	bus.souscrire('chrono:arrete', noter('chrono:arrete'))
	return journal
}

/** Les opérations d'écriture atomique du n-ième appel, pour asserter leur ordre. */
function operationsDeLAppel(
	persistance: PersistanceFactice,
	rang: number,
): readonly OperationAtomique[] {
	return persistance.espions.ecrireAtomiquement.mock.calls[rang]?.[0] ?? []
}

describe('SeanceService — creerSansDemarrer', () => {
	it('creerSansDemarrer cree une seance nouveau sans toucher chrono/*', async () => {
		const { persistance, bus, service } = monter()
		// Un « Autre » tourne pendant la création : le chemin le plus exigeant du
		// contrat « aucune clé chrono/* touchée ». Sans ce montage, l'assertion
		// passerait au vert sur un stockage où il n'y a rien à toucher.
		await service.demarrerAutre()
		const intervalleAvant = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

		const journal = brancherJournal(bus)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		const seance = await service.creerSansDemarrer('vache')

		expect(seance.statut).toBe('nouveau')
		expect(seance.reference).toBe('vache')
		expect(seance.quantite).toBeNull()
		expect(seance.prixUnitaire).toBeNull()
		expect(seance.creeeLe).toBe(T0)
		expect(await persistance.get<Seance>(cleSeance(seance.id))).toEqual(seance)

		// UNE seule opération, sur la seule clé `seance/<id>` : ni pointeur, ni
		// intervalle, ni journée.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(appelsAvant + 1)
		expect(operationsDeLAppel(persistance, appelsAvant)).toEqual([
			{ operation: 'set', cle: cleSeance(seance.id), valeur: seance },
		])
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// L'intervalle « Autre » est intact, sur sa borne d'origine : créer une
		// séance en attente ne vole pas le chronomètre en cours.
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual(
			intervalleAvant,
		)
		expect(await persistance.get(cleSeanceCourante())).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])

		// Un seul fait annoncé, et pas de `seance:statut-change` : aucune transition
		// n'a été franchie, la séance naît dans l'état initial.
		expect(journal).toEqual([
			{
				nom: 'seance:creee',
				charge: { idSeance: seance.id, reference: 'vache', instant: T0 },
			},
		])
	})

	it('creerSansDemarrer refuse une reference vide', async () => {
		const { persistance, bus, service } = monter()
		const journal = brancherJournal(bus)

		await expect(service.creerSansDemarrer('')).rejects.toThrow(/nom de création non vide/)
		// Des espaces seuls sont un nom vide : `trim()` fait foi, ici comme dans
		// `creerEtDemarrer`.
		await expect(service.creerSansDemarrer('   ')).rejects.toThrow(/nom de création non vide/)

		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
		expect(journal).toEqual([])
	})

	it('creerSansDemarrer trime la reference avant de l ecrire', async () => {
		const { service } = monter()
		const seance = await service.creerSansDemarrer('  mobile forêt  ')
		expect(seance.reference).toBe('mobile forêt')
	})
})

describe('SeanceService — demarrer', () => {
	it('demarrer franchit nouveau vers demarre et reecrit chrono/seance-courante dans la meme transaction', async () => {
		const { persistance, bus, horloge, service } = monter()

		// Séance A active (elle porte le pointeur et l'intervalle), séance B en
		// attente. `demarrer(B)` doit absorber A ET faire suivre le pointeur.
		const active = await service.creerEtDemarrer('vache')
		const enAttente = await service.creerSansDemarrer('mobile forêt')
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: active.id,
		})

		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length
		horloge.avancerDe(DIX_MINUTES_MS)
		const debut = T0 + DIX_MINUTES_MS

		const demarree = await service.demarrer(enAttente.id)

		expect(demarree.statut).toBe('demarre')
		expect(demarree.id).toBe(enAttente.id)
		// A est passée en pause au sens plein — journée flushée, statut réécrit.
		expect((await service.seance(active.id))?.statut).toBe('pause')
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), active.id)),
		).toEqual<EntreeJournee>({
			idSeance: active.id,
			jour: cleJour(T0),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})

		// Le pointeur suit la séance qui prend la main : sans cette réécriture, la
		// carte de l'Accueil montrerait la séance que l’artisane vient de mettre en pause.
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: enAttente.id,
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: enAttente.id },
			debut,
		})

		// UNE seule transaction pour tout le geste, dans l'ordre de KR-003 : journée
		// absorbée -> séance absorbée -> séance démarrée -> pointeur -> intervalle
		// **en dernier**. Deux transactions rouvriraient la fenêtre de double
		// comptage, et un pointeur écrit hors de celle-ci pourrait survivre à un
		// démarrage qui n'a pas eu lieu.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(rangAppel + 1)
		expect(operationsDeLAppel(persistance, rangAppel).map((op) => op.cle)).toEqual([
			cleJournee(cleJour(T0), active.id),
			cleSeance(active.id),
			cleSeance(enAttente.id),
			cleSeanceCourante(),
			cleChronoIntervalleActif(),
		])
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// Ce qui s'arrête est annoncé avant ce qui commence, et `chrono:arrete`
		// précède toujours `chrono:demarre` (brain/EventBus.ts).
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[1]?.charge).toEqual({
			idSeance: active.id,
			avant: 'demarre',
			apres: 'pause',
		})
		expect(journal[2]?.charge).toEqual({
			idSeance: enAttente.id,
			avant: 'nouveau',
			apres: 'demarre',
		})
		expect(journal[4]?.charge).toEqual({
			cible: { type: 'seance', idSeance: enAttente.id },
			debut,
		})
	})

	it('demarrer absorbe un Autre en cours, a la borne exacte de son arret', async () => {
		const { persistance, horloge, service } = monter()
		const enAttente = await service.creerSansDemarrer('vache')
		await service.demarrerAutre()

		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.demarrer(enAttente.id)

		// L'entrée « Autre » est close sur la borne d'ouverture de la séance : aucune
		// milliseconde ne tombe entre le chronomètre qui s'arrête et celui qui part.
		const clesAutre = await persistance.keys(PREFIXE_AUTRE)
		expect(clesAutre).toHaveLength(1)
		expect(await persistance.get(clesAutre[0] ?? '')).toEqual({
			id: expect.any(String),
			debut: T0,
			fin: T0 + CINQ_MINUTES_MS,
			idSeanceLiee: null,
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: enAttente.id },
			debut: T0 + CINQ_MINUTES_MS,
		})
	})

	it('demarrer sans aucun intervalle actif n absorbe rien et n ecrit aucune journee', async () => {
		const { persistance, bus, service } = monter()
		const enAttente = await service.creerSansDemarrer('vache')

		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.demarrer(enAttente.id)

		expect(operationsDeLAppel(persistance, rangAppel).map((op) => op.cle)).toEqual([
			cleSeance(enAttente.id),
			cleSeanceCourante(),
			cleChronoIntervalleActif(),
		])
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])
		expect(journal.map((entree) => entree.nom)).toEqual([
			'seance:statut-change',
			'chrono:demarre',
		])
	})

	it('demarrer est idempotent sur un second appel', async () => {
		const { persistance, bus, horloge, service } = monter()
		const enAttente = await service.creerSansDemarrer('vache')
		const premiere = await service.demarrer(enAttente.id)

		const journal = brancherJournal(bus)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		// L'horloge a avancé : si le second appel écrivait, il écraserait la borne de
		// début et effacerait cinq minutes déjà chronométrées.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const seconde = await service.demarrer(enAttente.id)

		expect(seconde).toEqual(premiere)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(appelsAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
		expect(journal).toEqual([])
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: enAttente.id },
			debut: T0,
		})
	})

	it('demarrer leve si l intervalle vise idSeance mais que le statut est reste nouveau', async () => {
		const { persistance, bus, service } = monter()
		const enAttente = await service.creerSansDemarrer('vache')

		// Stockage incohérent construit à la main : l'intervalle vise déjà cette
		// séance, mais son statut n'a jamais franchi nouveau→demarre. Un second
		// appel ne doit PAS lire ça comme une reprise déjà faite (revue tech-lead
		// PR, production-it3) — sinon `demarrer` résoudrait « avec succès » sans
		// jamais avoir écrit la transition, et la ligne resterait indéfiniment
		// « Pas encore démarrée » à chaque réouverture.
		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'seance', idSeance: enAttente.id }, debut: T0 },
			},
		])

		const journal = brancherJournal(bus)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		await expect(service.demarrer(enAttente.id)).rejects.toThrow(/stockage incohérent/)

		expect((await service.seance(enAttente.id))?.statut).toBe('nouveau')
		expect(journal).toEqual([])
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})

	it('demarrer leve sur une seance non nouveau', async () => {
		const { persistance, bus, service } = monter()

		// Trois statuts non `nouveau`, aucun intervalle ne les visant : ni
		// idempotence, ni transition possible. `franchir` refuserait déjà, mais la
		// garde est ici — le message doit nommer le statut fautif, pas l'action.
		const pausee = await service.creerEtDemarrer('vache')
		await service.pauser(pausee.id)

		const terminee = await service.creerSansDemarrer('mobile forêt')
		await service.demarrer(terminee.id)
		await service.terminer(terminee.id, { quantite: 1, prixUnitaire: 10 })

		const archivee = await service.creerSansDemarrer('ourson')
		await service.demarrer(archivee.id)
		await service.terminer(archivee.id, { quantite: 1, prixUnitaire: 10 })
		await service.archiver(archivee.id)

		const journal = brancherJournal(bus)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		for (const id of [pausee.id, terminee.id, archivee.id]) {
			await expect(service.demarrer(id)).rejects.toThrow(/n'accepte qu'une séance nouvelle/)
		}

		// Trois refus, et ce sont des refus : aucun octet bougé, aucun fait annoncé.
		expect(journal).toEqual([])
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
		expect(instantaneAvant[cleSeance(pausee.id)]).toEqual(
			await persistance.get(cleSeance(pausee.id)),
		)
	})

	it('demarrer leve sur une seance demarre dont aucun intervalle ne releve la marche', async () => {
		const { persistance, service } = monter()

		// Le cas le plus insidieux du contrat : le statut dit `demarre`, mais aucun
		// intervalle ne la vise. C'est une incohérence de données, pas un geste — elle
		// est exposée, jamais réparée en silence par un intervalle neuf qui repartirait
		// de maintenant en effaçant ce qui avait déjà tourné.
		const orpheline = await service.creerSansDemarrer('renard')
		await service.demarrer(orpheline.id)
		await persistance.ecrireAtomiquement([
			{ operation: 'remove', cle: cleChronoIntervalleActif() },
		])

		await expect(service.demarrer(orpheline.id)).rejects.toThrow(
			/n'accepte qu'une séance nouvelle/,
		)
		expect((await service.seance(orpheline.id))?.statut).toBe('demarre')
		expect(await persistance.get(cleChronoIntervalleActif())).toBeNull()
	})

	it('demarrer leve sur une seance inconnue', async () => {
		const { persistance, bus, service } = monter()
		const journal = brancherJournal(bus)

		await expect(service.demarrer('seance-fantome')).rejects.toThrow(/séance inconnue/)

		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(await persistance.keys(PREFIXE_SEANCE)).toEqual([])
		expect(journal).toEqual([])
	})

	it('demarrer expose une reference pendante plutot que de l absorber', async () => {
		const { persistance, service } = monter()
		const enAttente = await service.creerSansDemarrer('vache')

		// L'intervalle vise une séance qui n'existe pas : l'absorber verserait son
		// temps nulle part, donc le perdrait sans erreur ni événement.
		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'seance', idSeance: 'disparue' }, debut: T0 },
			},
		])

		await expect(service.demarrer(enAttente.id)).rejects.toThrow(/séance inconnue « disparue »/)
		expect((await service.seance(enAttente.id))?.statut).toBe('nouveau')
	})
})

describe('SeanceService — reprendre, garde defensive (production-it5)', () => {
	/**
	 * Le pendant exact de « demarrer leve si l intervalle vise idSeance mais que le
	 * statut est reste nouveau », ci-dessus : même classe d'anomalie, même refus
	 * (production-it5.plan.md §8, désaccord 3).
	 *
	 * L'idempotence de `reprendre` ne vaut QUE si les deux conditions tiennent —
	 * l'intervalle vise cette séance ET son statut est `demarre`. Sur la première
	 * seule, rendre la séance telle quelle dissimulerait l'incohérence
	 * indéfiniment ; la « réparer » en réécrivant la transition émettrait un second
	 * `seance:statut-change` contradictoire sur le même identifiant. Elle est donc
	 * exposée, comme partout ailleurs dans ce service.
	 *
	 * Les DEUX statuts d'entrée du contrat élargi sont couverts : `pause` (contrat
	 * d'origine) et `termine` (7e transition de la § 1.3, l.54). Un seul des deux
	 * laisserait la garde à moitié prouvée sur le statut que cette itération ajoute.
	 */
	async function monterStockageIncoherent(statutFige: 'pause' | 'termine') {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		if (statutFige === 'pause') {
			await service.pauser(seance.id)
		} else {
			await service.terminer(seance.id, { quantite: 3, prixUnitaire: 12 })
		}
		expect((await service.seance(seance.id))?.statut).toBe(statutFige)

		// L'intervalle vise de nouveau cette séance alors que son statut n'a jamais
		// franchi vers `demarre` : un état que rien dans le service ne produit, et
		// que la garde doit refuser plutôt que d'interpréter.
		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: {
					cible: { type: 'seance', idSeance: seance.id },
					debut: T0 + DIX_MINUTES_MS,
				},
			},
		])

		return { persistance, bus, horloge, service, seance }
	}

	it.each(['pause', 'termine'] as const)(
		'reprendre leve sur un intervalle actif incoherent — statut fige a %s, jamais franchi vers demarre',
		async (statutFige) => {
			const { persistance, bus, service, seance } = await monterStockageIncoherent(statutFige)

			const journal = brancherJournal(bus)
			const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
			const instantaneAvant = persistance.instantane()

			await expect(service.reprendre(seance.id)).rejects.toThrow(/stockage incohérent/)
			// Le message nomme le statut fautif : sans lui, l'anomalie est signalée
			// sans être diagnosticable depuis le journal.
			await expect(service.reprendre(seance.id)).rejects.toThrow(
				new RegExp(`« ${statutFige} »`),
			)

			// C'est un refus : aucun octet bougé, aucun fait annoncé, statut intact.
			expect((await service.seance(seance.id))?.statut).toBe(statutFige)
			expect(journal).toEqual([])
			expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
			expect(persistance.instantane()).toEqual(instantaneAvant)
		},
	)

	it('reprendre reste idempotente quand les DEUX conditions tiennent (intervalle + statut demarre)', async () => {
		// Le contre-exemple de la garde : c'est bien la conjonction qui décide, pas
		// la seule cible de l'intervalle. Sans ce test, la garde pourrait avaler le
		// second déclenchement légitime sans que rien ne le dise.
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)
		horloge.avancerDe(CINQ_MINUTES_MS)
		const premiere = await service.reprendre(seance.id)

		const journal = brancherJournal(bus)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		horloge.avancerDe(CINQ_MINUTES_MS)
		expect(await service.reprendre(seance.id)).toEqual(premiere)

		expect(journal).toEqual([])
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})
})

describe('SeanceService — exclusivite des seances en pause (CA-CHR-9)', () => {
	/**
	 * Statut de chaque séance connue de la persistance, scanné par préfixe — la
	 * cardinalité des critères se lit sur CE scan, jamais sur une lecture ciblée
	 * qui pourrait manquer une séance oubliée par erreur (plan it8 §5, contrainte
	 * « les deux, jamais l'un sans l'autre »).
	 */
	function statutsSeances(persistance: PersistanceFactice): Record<string, Seance['statut']> {
		const statuts: Record<string, Seance['statut']> = {}
		for (const [cle, valeur] of Object.entries(persistance.instantane())) {
			if (cle.startsWith(PREFIXE_SEANCE)) {
				statuts[cle] = (valeur as Seance).statut
			}
		}
		return statuts
	}

	it('CA-CHR-9 — pause de A, demarrage de B puis C : chaque precedente reste en pause octet pour octet, une seule en cours', async () => {
		const { persistance, horloge, service } = monter()

		// A : démarrée par le chemin Production (`creerSansDemarrer`+`demarrer`),
		// puis mise en pause EXPLICITEMENT — l'intervalle actif vise encore A à cet
		// instant, donc `pauser(A)` n'est pas un no-op.
		const a = await service.creerSansDemarrer('vache')
		await service.demarrer(a.id)
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.pauser(a.id)

		expect(statutsSeances(persistance)).toEqual({ [cleSeance(a.id)]: 'pause' })
		expect(await persistance.get(cleChronoIntervalleActif())).toBeNull()
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: a.id,
		})
		const seanceAApresPause = await persistance.get<Seance>(cleSeance(a.id))

		// B : même chemin. Aucun intervalle actif au moment où B démarre (A vient
		// d'être mise en pause explicitement, ce qui a effacé l'intervalle) :
		// `demarrer(B)` n'absorbe rien, A n'est touchée par aucune écriture.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const b = await service.creerSansDemarrer('mobile foret')
		await service.demarrer(b.id)

		// Critère 1 (CA-CHR-9) : A reste 'pause' inchangée, clé identique octet pour
		// octet ; B seule est 'demarre', un seul intervalle actif la visant.
		expect(await persistance.get(cleSeance(a.id))).toEqual(seanceAApresPause)
		expect(statutsSeances(persistance)).toEqual({
			[cleSeance(a.id)]: 'pause',
			[cleSeance(b.id)]: 'demarre',
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: b.id },
			debut: T0 + CINQ_MINUTES_MS * 2,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: b.id,
		})

		// C : créée et démarrée à son tour. L'intervalle actif vise B (jamais C) :
		// `demarrer(C)` met B en pause par ABSORPTION — jamais par un appel
		// explicite à `pauser(B)`, qui serait un no-op dès que l'intervalle ne vise
		// plus B (`bascules.ts` `pauserImpl` l.257-260, piège signalé au raffinage).
		// Aucun `pauser(B)` n'est appelé dans ce test : c'est `demarrer(C)` seul qui
		// doit produire la transition.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const c = await service.creerSansDemarrer('ourson')
		await service.demarrer(c.id)

		// Critère 2 (CA-CHR-9, méthode QA « Recommencer avec C ») : A et B restent
		// toutes deux 'pause' inchangées, C seule 'demarre'.
		expect(await persistance.get(cleSeance(a.id))).toEqual(seanceAApresPause)
		expect(statutsSeances(persistance)).toEqual({
			[cleSeance(a.id)]: 'pause',
			[cleSeance(b.id)]: 'pause',
			[cleSeance(c.id)]: 'demarre',
		})
		expect(await persistance.keys(PREFIXE_SEANCE)).toHaveLength(3)
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: c.id },
			debut: T0 + CINQ_MINUTES_MS * 3,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: c.id,
		})

		// Grand livre (revue tech-lead PR, majeur) : le temps de travail réellement
		// crédité, jamais seulement les statuts — un bug qui crediterait l'absorption
		// à l'id de la séance qui démarre plutôt qu'à celui de la séance absorbée
		// laisserait TOUTES les assertions ci-dessus vertes. A a tourné cinq minutes
		// avant sa pause explicite ; B a tourné cinq minutes avant d'être absorbée
		// par le démarrage de C ; C tourne encore, rien n'est flushé pour elle.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), a.id)),
		).toEqual<EntreeJournee>({
			idSeance: a.id,
			jour: cleJour(T0),
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), b.id)),
		).toEqual<EntreeJournee>({
			idSeance: b.id,
			jour: cleJour(T0),
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(await persistance.get(cleJournee(cleJour(T0), c.id))).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toHaveLength(2)
	})

	it('CA-CHR-9 — extension a 4 seances : 3 pauses simultanees sans interference', async () => {
		const { persistance, horloge, service } = monter()

		const a = await service.creerSansDemarrer('vache')
		await service.demarrer(a.id)
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.pauser(a.id)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const b = await service.creerSansDemarrer('mobile foret')
		await service.demarrer(b.id)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const c = await service.creerSansDemarrer('ourson')
		await service.demarrer(c.id)

		// À ce stade (3 séances) : A et B en pause, C seule en cours — même
		// invariant que le test précédent, avant d'ajouter le quatrième maillon.
		// Les deux lectures chrono/*, comme partout ailleurs dans ce fichier (« les
		// deux, jamais l'un sans l'autre » — plan it8 §5, point de contrôle
		// intermédiaire aligné sur la revue tech-lead PR, mineur).
		expect(statutsSeances(persistance)).toEqual({
			[cleSeance(a.id)]: 'pause',
			[cleSeance(b.id)]: 'pause',
			[cleSeance(c.id)]: 'demarre',
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: c.id },
			debut: T0 + CINQ_MINUTES_MS * 3,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: c.id,
		})

		// D : quatrième maillon de la chaîne. L'intervalle actif vise C (jamais D) :
		// `demarrer(D)` met C en pause par absorption, comme B l'a été par C —
		// jamais par un `pauser(C)` explicite.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const d = await service.creerSansDemarrer('renard')
		await service.demarrer(d.id)

		// Critère 3 : A, B et C restent simultanément 'pause' sans interférence
		// entre elles, D seule 'demarre' — un seul intervalle actif, un seul
		// pointeur.
		expect(statutsSeances(persistance)).toEqual({
			[cleSeance(a.id)]: 'pause',
			[cleSeance(b.id)]: 'pause',
			[cleSeance(c.id)]: 'pause',
			[cleSeance(d.id)]: 'demarre',
		})
		expect(await persistance.keys(PREFIXE_SEANCE)).toHaveLength(4)
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: d.id },
			debut: T0 + CINQ_MINUTES_MS * 4,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: d.id,
		})

		// Grand livre : trois entrées à cinq minutes chacune (A, B, C), aucune pour
		// D — elle tourne encore, rien n'est flushé pour elle.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), a.id)),
		).toEqual<EntreeJournee>({
			idSeance: a.id,
			jour: cleJour(T0),
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), b.id)),
		).toEqual<EntreeJournee>({
			idSeance: b.id,
			jour: cleJour(T0),
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), c.id)),
		).toEqual<EntreeJournee>({
			idSeance: c.id,
			jour: cleJour(T0),
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(await persistance.get(cleJournee(cleJour(T0), d.id))).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toHaveLength(3)
	})
})
