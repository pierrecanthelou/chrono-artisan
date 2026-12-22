import { creerEventBus } from '../EventBus'
import {
	cleAutre,
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
	PREFIXE_AUTRE,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import { STATUTS, type StatutSeance } from '../regles'
import {
	creerSeanceService,
	type EntreeAutre,
	type EntreeJournee,
	type IntervalleActif,
	type PointeurSeanceCourante,
	type Seance,
} from '../SeanceService'
import { cleJour, dureeEcoulee, type Horloge } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'
import { creerSeanceServiceFactice } from './seanceServiceFactice'

/**
 * Tests de contrat du cœur de l'itération 1.
 *
 * Ils prouvent la forme, l'ordre des effets et les cas d'échec — pas un parcours.
 * Aucune assertion ne dépend de l'horloge réelle : le domaine est un chronomètre,
 * et un test qui attend est un test qui scintille.
 *
 * `EventBus.ts` est éprouvé ici plutôt que dans un fichier à lui : c'est la primitive
 * dont `SeanceService` porte le contrat observable. `temps.ts` a le sien
 * (`temps.test.ts`) depuis qu'il est le périmètre du score de mutation ; `dureeEcoulee`
 * reste utilisée ici, mais comme **aide d'assertion** sur CA-TEC-3, pas comme sujet.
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
const VINGT_CINQ_MINUTES_MS = 25 * 60 * 1000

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
	clesDejaEcrites: string[]
}

/**
 * Journalise **tout** ce qui passe sur le bus, dans l'ordre d'émission, avec
 * l'état du stockage au moment de l'émission.
 *
 * Les cinq noms sont branchés explicitement plutôt que par une boucle : la liste
 * est le contrat (`AppEvents`), et un événement qu'on oublierait d'y ajouter doit
 * se voir ici, pas se diluer dans une itération générique.
 */
function brancherJournal(bus: ReturnType<typeof creerEventBus>, persistance: PersistanceFactice) {
	const journal: EntreeJournal[] = []
	const noter =
		(nom: string) =>
		(charge: unknown): void => {
			journal.push({ nom, charge, clesDejaEcrites: Object.keys(persistance.instantane()) })
		}
	bus.souscrire('seance:creee', noter('seance:creee'))
	bus.souscrire('chrono:demarre', noter('chrono:demarre'))
	bus.souscrire('journee:maj', noter('journee:maj'))
	bus.souscrire('seance:statut-change', noter('seance:statut-change'))
	bus.souscrire('chrono:arrete', noter('chrono:arrete'))
	return journal
}

/** Les opérations d'écriture atomique du n-ième appel, pour asserter leur ordre. */
function operationsDeLAppel(persistance: PersistanceFactice, rang: number) {
	return persistance.espions.ecrireAtomiquement.mock.calls[rang]?.[0] ?? []
}

describe('SeanceService — creerEtDemarrer, atomicite', () => {
	it('creerEtDemarrer echoue et ne persiste aucune des trois cles si la derniere ecriture leve', async () => {
		const { persistance, bus, service } = monter()
		const journal = brancherJournal(bus, persistance)

		persistance.armerPanne(cleChronoIntervalleActif())

		await expect(service.creerEtDemarrer('vache')).rejects.toThrow(/panne armee sur la cle/)

		// Ni la séance, ni le pointeur, ni l'intervalle : le premier échec annule
		// tout le lot, y compris les opérations déjà réussies dans le même appel.
		expect(await persistance.get(cleSeanceCourante())).toBeNull()
		expect(await persistance.keys(PREFIXE_SEANCE)).toEqual([])
		expect(await persistance.get(cleChronoIntervalleActif())).toBeNull()
		expect(persistance.instantane()).toEqual({})

		// L'écriture est passée par la transaction, pas par deux `set` successifs :
		// sans cette assertion, un service non transactionnel serait vert.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)

		// Aucun événement : rien ne s'est produit, donc rien ne s'annonce.
		expect(journal).toEqual([])
	})

	it('une creation qui echoue ne mange pas ce qui etait deja engage', async () => {
		const { persistance, horloge, service } = monter()
		const premiere = await service.creerEtDemarrer('mobile foret')
		horloge.avancerDe(DIX_MINUTES_MS)
		// Pause avant la seconde création : depuis l'itération 3 de `production`,
		// créer une séance pendant qu'une AUTRE tourne ABSORBE cette dernière et
		// ajoute deux opérations à la transaction (journée + statut de l'absorbée).
		// Ce test-ci mesure l'atomicité du chemin nu — la pause le garde tel quel.
		await service.pauser(premiere.id)

		persistance.armerPanne(cleChronoIntervalleActif())
		await expect(service.creerEtDemarrer('vache')).rejects.toThrow(/panne armee sur la cle/)

		// L'annulation porte sur le lot en cours, pas sur le passé : la première
		// séance et les dix minutes déjà chronométrées sont intactes. Un rollback trop
		// large volerait à l’artisane du temps déjà compté.
		expect(await persistance.keys(PREFIXE_SEANCE)).toEqual([cleSeance(premiere.id)])
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), premiere.id)),
		).toEqual<EntreeJournee>({
			idSeance: premiere.id,
			jour: cleJour(T0),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect(await service.intervalleActif()).toBeNull()
	})

	it('le chemin nominal ecrit les trois cles en une seule transaction', async () => {
		const { persistance, service } = monter()

		const seance = await service.creerEtDemarrer('vache')

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).not.toHaveBeenCalled()

		const operations = operationsDeLAppel(persistance, 0)
		expect(operations).toHaveLength(3)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: seance,
		})
		// Le pointeur de séance courante naît avec la séance : sans lui, la première
		// pause — qui efface l'intervalle — ferait disparaître la carte de l'Accueil.
		// Il porte l'identifiant, jamais une copie de la séance, qui divergerait.
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeanceCourante(),
			valeur: { idSeance: seance.id },
		})
		expect(operations[2]).toEqual({
			operation: 'set',
			cle: cleChronoIntervalleActif(),
			valeur: { cible: { type: 'seance', idSeance: seance.id }, debut: T0 },
		})
	})
})

describe('persistanceFactice — armerPanne, l instrument de l atomicite', () => {
	it('leve sur l operation ciblee, sans appliquer ni celle-la ni les precedentes', async () => {
		const persistance = creerPersistanceFactice({ donneesInitiales: { deja: 'la' } })
		persistance.armerPanne('b')

		await expect(
			persistance.ecrireAtomiquement([
				{ operation: 'set', cle: 'a', valeur: 1 },
				{ operation: 'set', cle: 'b', valeur: 2 },
				{ operation: 'set', cle: 'c', valeur: 3 },
			]),
		).rejects.toThrow(/panne armee sur la cle « b »/)

		// `a` précède la panne dans le même appel : elle ne doit pas subsister.
		expect(persistance.instantane()).toEqual({ deja: 'la' })
	})

	it('leve aussi quand la cible est la premiere operation du lot', async () => {
		const persistance = creerPersistanceFactice()
		persistance.armerPanne('a')

		await expect(
			persistance.ecrireAtomiquement([
				{ operation: 'set', cle: 'a', valeur: 1 },
				{ operation: 'set', cle: 'b', valeur: 2 },
			]),
		).rejects.toThrow()

		expect(persistance.instantane()).toEqual({})
	})

	it('la panne est consommee au premier declenchement', async () => {
		const persistance = creerPersistanceFactice()
		persistance.armerPanne('a')

		await expect(
			persistance.ecrireAtomiquement([{ operation: 'set', cle: 'a', valeur: 1 }]),
		).rejects.toThrow()
		await expect(
			persistance.ecrireAtomiquement([{ operation: 'set', cle: 'a', valeur: 1 }]),
		).resolves.toBeUndefined()

		expect(persistance.instantane()).toEqual({ a: 1 })
	})

	it('accepte une erreur fournie par l appelant', async () => {
		const persistance = creerPersistanceFactice()
		const panne = new Error('disque plein')
		persistance.armerPanne('a', panne)

		await expect(
			persistance.ecrireAtomiquement([{ operation: 'set', cle: 'a', valeur: 1 }]),
		).rejects.toBe(panne)
	})

	it('instantane rend l etat engage, jamais un brouillon en cours', async () => {
		const persistance = creerPersistanceFactice({ donneesInitiales: { a: 1 } })
		expect(persistance.instantane()).toEqual({ a: 1 })

		await persistance.ecrireAtomiquement([
			{ operation: 'remove', cle: 'a' },
			{ operation: 'set', cle: 'b', valeur: 2 },
		])
		expect(persistance.instantane()).toEqual({ b: 2 })
		expect(await persistance.keys('')).toEqual(['b'])
	})
})

describe('SeanceService — forme de la seance creee', () => {
	it('la seance nait demarree, sans quantite ni prix, horodatee a l instant injecte', async () => {
		const { service } = monter()

		const seance = await service.creerEtDemarrer('vache')

		expect(seance.reference).toBe('vache')
		expect(seance.statut).toBe('demarre')
		// Nullables : « pas encore su » n'est pas « vaut zéro », et zéro est
		// précisément le diviseur qui casserait la rentabilité (CA-FIN-2/-3).
		expect(seance.quantite).toBeNull()
		expect(seance.prixUnitaire).toBeNull()
		expect(seance.creeeLe).toBe(T0)
	})

	it('le nom de creation est nettoye de ses espaces de bord', async () => {
		const { service } = monter()
		const seance = await service.creerEtDemarrer('  mobile foret  ')
		expect(seance.reference).toBe('mobile foret')
	})

	it('un nom de creation vide ou blanc est refuse, sans rien ecrire ni annoncer', async () => {
		for (const entree of ['', '   ', '\t\n']) {
			const { persistance, bus, service } = monter()
			const journal = brancherJournal(bus, persistance)

			await expect(service.creerEtDemarrer(entree)).rejects.toThrow(
				/nom de création non vide/,
			)

			expect(persistance.instantane()).toEqual({})
			expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
			expect(journal).toEqual([])
		}
	})

	it('deux seances creees au meme instant injecte portent des identifiants distincts', async () => {
		const { persistance, service } = monter()

		const premiere = await service.creerEtDemarrer('vache')
		// L'horloge ne bouge pas : la pause verse zéro milliseconde, et les deux
		// séances naissent bien au MÊME instant injecté — ce que ce test mesure.
		await service.pauser(premiere.id)
		const seconde = await service.creerEtDemarrer('vache')

		expect(premiere.id).not.toBe(seconde.id)
		expect(premiere.creeeLe).toBe(seconde.creeeLe)
		expect(await persistance.keys(PREFIXE_SEANCE)).toHaveLength(2)
	})
})

describe('SeanceService — ordre des effets', () => {
	it('les evenements partent apres resolution de la persistance, dans l ordre', async () => {
		const { persistance, bus, service } = monter()
		const journal = brancherJournal(bus, persistance)

		const seance = await service.creerEtDemarrer('vache')

		expect(journal.map((entree) => entree.nom)).toEqual(['seance:creee', 'chrono:demarre'])
		// Un auditeur qui relit le stockage doit y trouver l'état annoncé : les trois
		// clés sont déjà là dès le premier événement.
		for (const entree of journal) {
			expect(entree.clesDejaEcrites.sort()).toEqual(
				[cleSeance(seance.id), cleSeanceCourante(), cleChronoIntervalleActif()].sort(),
			)
		}
	})

	it('les charges des deux evenements portent l identifiant et l instant injecte', async () => {
		const { bus, service } = monter()
		const creees: unknown[] = []
		const demarres: unknown[] = []
		bus.souscrire('seance:creee', (charge) => creees.push(charge))
		bus.souscrire('chrono:demarre', (charge) => demarres.push(charge))

		const seance = await service.creerEtDemarrer('vache')

		expect(creees).toEqual([{ idSeance: seance.id, reference: 'vache', instant: T0 }])
		expect(demarres).toEqual([{ cible: { type: 'seance', idSeance: seance.id }, debut: T0 }])
	})
})

describe('SeanceService — CA-TEC-3, la duree se recalcule sur des horodatages absolus', () => {
	it('la duree suit l horloge injectee, Date.now reel jamais appele', async () => {
		const espionDateNow = jest.spyOn(Date, 'now').mockImplementation(() => {
			throw new Error('KR-002 — Date.now() lu dans une unite qui recoit une horloge injectee')
		})
		try {
			const { horloge, service } = monter()

			await service.creerEtDemarrer('vache')

			// Dix minutes passent. Aucune interaction, aucun tick accumulé : la seule
			// chose qui bouge est l'horloge.
			horloge.avancerDe(DIX_MINUTES_MS)

			const intervalle = await service.intervalleActif()
			expect(intervalle).not.toBeNull()
			expect(intervalle?.debut).toBe(T0)
			expect(dureeEcoulee(intervalle?.debut ?? 0, horloge.maintenant())).toBe(600_000)

			// Et dix de plus : la borne stockée n'a pas bougé, la durée se recalcule.
			horloge.avancerDe(DIX_MINUTES_MS)
			expect(dureeEcoulee(intervalle?.debut ?? 0, horloge.maintenant())).toBe(1_200_000)

			expect(espionDateNow).not.toHaveBeenCalled()
		} finally {
			espionDateNow.mockRestore()
		}
	})

	it('relire apres un redemarrage restitue la meme seance et la meme borne de debut', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)

		const avant = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const seance = await avant.creerEtDemarrer('vache')

		horloge.avancerDe(DIX_MINUTES_MS)

		// « L'application est tuée » : un service tout neuf, la même persistance.
		const apres = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const relue = await apres.seance(seance.id)
		const intervalle = await apres.intervalleActif()

		expect(relue).toEqual<Seance>(seance)
		expect(intervalle).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
		})
		expect(dureeEcoulee(T0, horloge.maintenant())).toBe(600_000)
	})

	it('seance et intervalleActif rendent null quand rien n existe', async () => {
		const { service } = monter()
		expect(await service.seance('inconnue')).toBeNull()
		expect(await service.intervalleActif()).toBeNull()
	})
})

describe('SeanceService — pauser, KR-003 (ordre des ecritures, non-perte sous panne)', () => {
	it('pauser flushe la journee puis efface l intervalle actif, dans cet ordre, meme si l ecriture echoue en cours de route', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		// Journal branché APRÈS la création : seuls les événements de pause y entrent.
		const journal = brancherJournal(bus, persistance)
		const jour = cleJour(T0)

		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		// --- 1. Panne armée sur l'effacement de l'intervalle, DERNIÈRE opération du
		//        lot : le seul montage où « la journée est écrite mais l'intervalle
		//        n'est pas relâché » serait observable, c'est-à-dire où du temps
		//        serait compté deux fois à la prochaine tentative.
		persistance.armerPanne(cleChronoIntervalleActif())
		await expect(service.pauser(seance.id)).rejects.toThrow(/panne armee sur la cle/)

		// L'ordre du lot raté est déjà le bon — c'est ce qui rend l'assertion
		// suivante honnête plutôt que chanceuse.
		const operationsRatees = operationsDeLAppel(persistance, 1)
		expect(operationsRatees.map((operation) => operation.cle)).toEqual([
			cleJournee(jour, seance.id),
			cleSeance(seance.id),
			cleChronoIntervalleActif(),
		])

		// Rien n'a bougé : pas d'entrée de journée, statut intact, intervalle
		// toujours actif sur sa borne d'origine. Une pause ratée ne perd pas de
		// temps — elle n'a pas lieu.
		expect(await persistance.get(cleJournee(jour, seance.id))).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])
		expect(await service.seance(seance.id)).toEqual(seance)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
		})
		expect(journal).toEqual([])

		// --- 2. L’artisane retente, à la même seconde d'horloge injectée. Le temps est
		//        posé une fois, ni perdu ni doublé.
		const pausee = await service.pauser(seance.id)

		const operations = operationsDeLAppel(persistance, 2)
		expect(operations).toHaveLength(3)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(jour, seance.id),
			valeur: { idSeance: seance.id, jour, dureeCumuleeMs: VINGT_CINQ_MINUTES_MS },
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: { ...seance, statut: 'pause' },
		})
		expect(operations[2]).toEqual({ operation: 'remove', cle: cleChronoIntervalleActif() })

		// Une seule transaction, jamais des `set`/`remove` séparés : sans cette
		// assertion, un service non transactionnel serait vert.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		expect(pausee.statut).toBe('pause')
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, seance.id))).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		})
		expect(await service.intervalleActif()).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([cleJournee(jour, seance.id)])
	})

	it('les evenements de pause partent apres la persistance, dans l ordre arrete', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const journal = brancherJournal(bus, persistance)
		const jour = cleJour(T0)

		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.pauser(seance.id)

		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
		])
		// `journee:maj` porte le CUMUL du jour ; `chrono:arrete` porte l'écoulé de
		// CET intervalle. Ici les deux valent 1 500 000 — la journée était vide —,
		// donc les deux charges sont assertées en entier, pas par leur seul nombre.
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		})
		expect(journal[1]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'demarre',
			apres: 'pause',
		})
		expect(journal[2]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
			fin: T0 + VINGT_CINQ_MINUTES_MS,
			jour,
			dureeEcouleeMs: VINGT_CINQ_MINUTES_MS,
		})

		// Un auditeur qui relit le stockage au premier événement doit déjà y trouver
		// l'état annoncé : journée écrite, intervalle effacé, pointeur toujours là.
		for (const entree of journal) {
			expect(entree.clesDejaEcrites).toContain(cleJournee(jour, seance.id))
			expect(entree.clesDejaEcrites).toContain(cleSeanceCourante())
			expect(entree.clesDejaEcrites).not.toContain(cleChronoIntervalleActif())
		}
	})

	it('deux pauses rapides sur la meme seance n ajoutent l intervalle qu une fois a journee', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const journal = brancherJournal(bus, persistance)
		const jour = cleJour(T0)

		horloge.avancerDe(DIX_MINUTES_MS)

		// Deux appels lancés sans `await` entre eux : le second part avant que le
		// premier n'ait lu quoi que ce soit. Sans la file sérialisante, les deux
		// lisent la même journée (absente) et écrivent chacun la leur.
		const [premiere, seconde] = await Promise.all([
			service.pauser(seance.id),
			service.pauser(seance.id),
		])

		// Le NOMBRE d'écritures est ce qui discrimine, pas la valeur finale : sous
		// double écriture, les deux appels calculent 0 + 600 000 et la dernière
		// valeur écrite serait la même. Une assertion de valeur seule serait verte
		// sur le défaut exact qu'on cherche.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(2)
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
		])

		expect(await persistance.get<EntreeJournee>(cleJournee(jour, seance.id))).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect(await persistance.keys(PREFIXE_JOURNEE)).toHaveLength(1)

		// Le second appel est un no-op idempotent : il rend la séance telle qu'elle
		// est, il ne rejette pas — un double-tap n'est pas une erreur pour l’artisane.
		expect(premiere.statut).toBe('pause')
		expect(seconde).toEqual(premiere)
	})

	it('pauser une seconde fois, une fois la premiere resolue, ne rejoue rien', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		// L'horloge a avancé entre-temps : si la seconde pause écrivait, elle
		// ajouterait un intervalle qui n'a jamais tourné.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const rendue = await service.pauser(seance.id)

		expect(rendue.statut).toBe('pause')
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(journal).toEqual([])
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(T0),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
	})

	it('une seconde seance de travail dans la meme journee cumule au lieu d ecraser', async () => {
		const { persistance, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const jour = cleJour(T0)

		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.reprendre(seance.id)

		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.pauser(seance.id)

		// 10 min puis 25 min sur le même jour = 35 min = 2 100 000 ms, dans UNE
		// entrée. Le second versement lit le cumul du premier, il ne le remplace pas.
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, seance.id))).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
		})
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([cleJournee(jour, seance.id)])
	})
})

describe('SeanceService — reprendre', () => {
	it('reprendre est idempotente sur une reprise deja faite', async () => {
		const { persistance, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		// Cinq minutes de pause : le nouvel intervalle s'ouvre à l'instant courant,
		// pas à l'ancienne borne — sinon la pause serait comptée comme du travail.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const reprise = await service.reprendre(seance.id)

		expect(reprise.statut).toBe('demarre')
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS,
		})

		// Reprise déjà faite sur cette séance : no-op idempotent. Rouvrir un
		// intervalle écraserait la borne de début et effacerait du temps déjà
		// chronométré.
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		horloge.avancerDe(CINQ_MINUTES_MS)
		expect(await service.reprendre(seance.id)).toEqual(reprise)
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS,
		})
	})

	it('creerEtDemarrer et reprendre absorbent tous deux une seance etrangere active (KR-010 leve)', async () => {
		// Troisième écriture de ce cas, et la dernière raison en date figure au §8
		// désaccord 5 du plan `production-it3` : jusqu'à l'itération 5 de
		// `chronometre`, `creerEtDemarrer` ÉCRASAIT l'intervalle d'une séance
		// étrangère en silence (KR-010) ; l'itération 5 a remplacé le vol silencieux
		// par un rejet, faute d'écran qui y menât ; l'itération 3 de `production` en
		// ouvre deux (l'écran « Nouvelle séance » et la liste), et un rejet y serait
		// un cul-de-sac. La règle produit, elle, n'a jamais changé : « démarrer ou
		// reprendre l'un met automatiquement en pause celui qui était actif »
		// (spec consolidée § 1.3, l.58).
		//
		// Ce que ce test protège n'est donc pas le refus, mais ce que le refus
		// protégeait : le temps de l'intervalle absorbé est VERSÉ, jamais perdu.
		const { persistance, bus, horloge, service } = monter()

		const dormante = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(dormante.id)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const active = await service.creerEtDemarrer('mobile foret')
		const debutActive = T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS

		const journal = brancherJournal(bus, persistance)
		horloge.avancerDe(CINQ_MINUTES_MS)
		const instantReprise = debutActive + CINQ_MINUTES_MS

		// a) reprendre une séance pendant qu'une AUTRE tourne : l'étrangère passe en
		//    pause, son écoulé versé dans SA journée, et l'intervalle repart sur la
		//    séance reprise — une seule transaction, une seule borne.
		const reprise = await service.reprendre(dormante.id)
		expect(reprise.statut).toBe('demarre')
		expect((await service.seance(active.id))?.statut).toBe('pause')
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), active.id)),
		).toEqual<EntreeJournee>({
			idSeance: active.id,
			jour: cleJour(T0),
			// Cinq minutes exactement : de son ouverture à l'instant de la reprise.
			dureeCumuleeMs: CINQ_MINUTES_MS,
		})
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: dormante.id },
			debut: instantReprise,
		})

		// ASSERTION RETOURNÉE (production-it5, plan §5 lot 1). Ce fichier épinglait
		// jusqu'ici l'inverse : « `reprendre` ne touche jamais le pointeur », vrai
		// tant que la seule bascule possible partait de la carte de l'Accueil, donc
		// de la séance DÉJÀ pointée. La liste de Production reprend n'importe quelle
		// ligne — le pointeur doit suivre la séance qui prend la main, sinon la carte
		// désigne `active`, que cette même reprise vient de mettre en pause. Il
		// valait `active.id` avant l'appel : c'est bien la reprise qui l'a déplacé.
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: dormante.id,
		})

		// Ce qui s'arrête est annoncé avant ce qui commence, `chrono:arrete` avant
		// `chrono:demarre` — et chaque fait part APRÈS que la persistance a résolu.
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
			idSeance: dormante.id,
			avant: 'pause',
			apres: 'demarre',
		})
		for (const entree of journal) {
			expect(entree.clesDejaEcrites).toContain(cleJournee(cleJour(T0), active.id))
		}

		// b) créer une séance pendant qu'une autre tourne : même absorption. Les dix
		//    premières minutes de `dormante` (déjà versées) plus les cinq de la
		//    reprise font quinze — le cumul du jour s'additionne, il ne s'écrase pas.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const troisieme = await service.creerEtDemarrer('ourson')

		// CA-CHR-9, chemin `creerEtDemarrer` (plan it8 §6 critère 4) : la séance déjà
		// en pause AVANT ce troisième `creerEtDemarrer` (`active`, mise en pause par
		// la reprise de `dormante` ci-dessus) reste 'pause' — seule `dormante` bascule
		// ici, par absorption.
		expect((await service.seance(active.id))?.statut).toBe('pause')
		expect((await service.seance(dormante.id))?.statut).toBe('pause')
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), dormante.id)),
		).toEqual<EntreeJournee>({
			idSeance: dormante.id,
			jour: cleJour(T0),
			dureeCumuleeMs: DIX_MINUTES_MS + CINQ_MINUTES_MS,
		})
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: troisieme.id },
			debut: instantReprise + CINQ_MINUTES_MS,
		})
		// Le pointeur de l'Accueil suit la création, comme il l'a toujours fait — et
		// il avait déjà suivi la reprise juste avant (assertion retournée ci-dessus).
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: troisieme.id,
		})

		// Tout est passé par la transaction, jamais par un `set` isolé, et aucune
		// entrée « Autre » n'a été fabriquée au passage : une séance absorbée verse
		// dans `journee/`, pas dans `autre/`.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(await persistance.keys(PREFIXE_SEANCE)).toHaveLength(3)
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])
	})

	it('les evenements de reprise partent apres la persistance, dans l ordre arrete', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		const journal = brancherJournal(bus, persistance)
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.reprendre(seance.id)

		expect(journal.map((entree) => entree.nom)).toEqual([
			'seance:statut-change',
			'chrono:demarre',
		])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'pause',
			apres: 'demarre',
		})
		expect(journal[1]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS,
		})
		for (const entree of journal) {
			expect(entree.clesDejaEcrites).toContain(cleChronoIntervalleActif())
		}
	})

	it('reprendre sur une seance terminee resout desormais, la 7e transition ayant ete ajoutee a la spec', async () => {
		// ASSERTION RETOURNÉE (production-it5, plan §5 lot 1). Ce test s'appelait
		// « une transition interdite par la spec est refusee » et attendait
		// `rejects.toThrow(/transition interdite/)` sur EXACTEMENT ce montage : la
		// § 1.3 ne connaissait pas « Terminé + Reprendre ». Elle le connaît depuis
		// l'amendement ADD-01 (l.54) — la spec produit a été corrigée AVANT le
		// registre, et le registre avant ce test. Il prouve donc désormais l'inverse
		// mot pour mot : le même appel, sur le même stockage, résout.
		const { persistance, service } = monter()
		const seance = await service.creerEtDemarrer('vache')

		// Séance terminée réécrite directement dans la persistance, comme dans la
		// version d'origine de ce test : le montage n'a pas bougé, seule l'attente a
		// changé de sens.
		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleSeance(seance.id),
				valeur: { ...seance, statut: 'termine' },
			},
			{ operation: 'remove', cle: cleChronoIntervalleActif() },
		])

		const reprise = await service.reprendre(seance.id)
		expect(reprise.statut).toBe('demarre')
		expect((await service.seance(seance.id))?.statut).toBe('demarre')
	})

	it('reprendre reste refusee sur nouveau et sur archive — un seul statut de plus, pas un relachement', async () => {
		// Contrepartie de l'assertion retournée ci-dessus : l'élargissement vaut pour
		// UNE ligne du registre, pas pour la machine à états entière. `franchir`
		// refuse toujours ce que la § 1.3 ne porte pas, et le refus vient de là —
		// aucune précondition n'est recopiée dans `reprendreImpl`.
		const { persistance, bus, service } = monter()
		const neuve = await service.creerSansDemarrer('vache')

		const archivee = await service.creerSansDemarrer('mobile forêt')
		await service.demarrer(archivee.id)
		await service.terminer(archivee.id, { quantite: 1, prixUnitaire: 10 })
		await service.archiver(archivee.id)

		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		for (const id of [neuve.id, archivee.id]) {
			await expect(service.reprendre(id)).rejects.toThrow(/transition interdite/)
		}

		// Deux refus, et ce sont des refus : aucun octet bougé, aucun fait annoncé.
		expect(journal).toEqual([])
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})

	it('pauser et reprendre refusent une seance inconnue', async () => {
		const { service } = monter()
		await expect(service.pauser('fantome')).rejects.toThrow(/séance inconnue/)
		await expect(service.reprendre('fantome')).rejects.toThrow(/séance inconnue/)
	})
})

describe('SeanceService — Autre, CA-CHR-6 / CA-TEC-4 (un seul chronometre, tous types confondus)', () => {
	/**
	 * La clé « Autre » unique de l'appareil, plus l'entrée qu'elle porte.
	 *
	 * Passe par `keys(PREFIXE_AUTRE)` plutôt que par une clé reconstruite : c'est le
	 * seul montage où l'identifiant assertée est bien celui que le service a généré,
	 * et pas celui que le test aurait deviné.
	 */
	async function lireAutreUnique(persistance: PersistanceFactice): Promise<{
		cle: string
		entree: EntreeAutre
	}> {
		const cles = await persistance.keys(PREFIXE_AUTRE)
		expect(cles).toHaveLength(1)
		const cle = cles[0] ?? ''
		const entree = await persistance.get<EntreeAutre>(cle)
		expect(entree).not.toBeNull()
		return { cle, entree: entree as EntreeAutre }
	}

	it('demarrerAutre absorbe l intervalle de seance actif et flushe la journee', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const journal = brancherJournal(bus, persistance)
		const jour = cleJour(T0)
		const bascule = T0 + VINGT_CINQ_MINUTES_MS

		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.demarrerAutre()

		// --- Une SEULE transaction pour toute la bascule. Poser le temps d'un côté et
		//     ouvrir le chrono de l'autre en deux écritures rouvrirait la fenêtre de
		//     double comptage que KR-003 a fermée.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(2)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// --- Ordre d'écriture identique à `pauser` : journée → séance → intervalle en
		//     dernier. Seule la dernière opération diffère (un `set` qui remplace là où
		//     `pauser` efface) : l'intervalle n'est relâché qu'une fois son temps posé.
		const operations = operationsDeLAppel(persistance, 1)
		expect(operations).toHaveLength(3)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(jour, seance.id),
			valeur: { idSeance: seance.id, jour, dureeCumuleeMs: VINGT_CINQ_MINUTES_MS },
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: { ...seance, statut: 'pause' },
		})
		expect(operations[2]).toEqual({
			operation: 'set',
			cle: cleChronoIntervalleActif(),
			valeur: { cible: { type: 'autre', idSeanceLiee: null }, debut: bascule },
		})

		// --- Aucune perte d'écoulé : les 25 minutes sont dans la journée, et la borne
		//     d'ouverture d'« Autre » est EXACTEMENT la borne de fermeture de la séance.
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, seance.id))).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: 1_500_000,
		})
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: bascule,
		})
		expect((await service.seance(seance.id))?.statut).toBe('pause')
		// Le pointeur de l'Accueil survit : la carte reste, en attente.
		expect(await service.seanceCourante()).not.toBeNull()

		// --- Ordre des événements : faits de séance devant, `chrono:arrete` avant
		//     `chrono:demarre`. L'exclusivité de CA-CHR-6 se lit dans cette suite-là.
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		})
		expect(journal[1]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'demarre',
			apres: 'pause',
		})
		expect(journal[2]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
			fin: bascule,
			jour,
			dureeEcouleeMs: 1_500_000,
		})
		expect(journal[3]?.charge).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: bascule,
		})
		// Un auditeur qui relit le stockage y trouve déjà l'état annoncé.
		for (const entree of journal) {
			expect(entree.clesDejaEcrites).toContain(cleJournee(jour, seance.id))
			expect(entree.clesDejaEcrites).toContain(cleChronoIntervalleActif())
		}
	})

	it('demarrerAutre sans rien qui tourne ouvre un Autre autonome, et un second tap ne rejoue rien', async () => {
		const { persistance, bus, service, horloge } = monter()
		const journal = brancherJournal(bus, persistance)

		await service.demarrerAutre()

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(operationsDeLAppel(persistance, 0)).toEqual([
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'autre', idSeanceLiee: null }, debut: T0 },
			},
		])
		// Autonome : `idSeanceLiee` vaut `null` parce que rien ne le renseigne à cette
		// itération — une valeur décidée, pas une valeur manquante.
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0,
		})
		expect(journal.map((entree) => entree.nom)).toEqual(['chrono:demarre'])

		// Second déclenchement, cinq minutes plus tard : no-op idempotent. Rouvrir
		// l'intervalle écraserait sa borne de début, donc effacerait cinq minutes déjà
		// chronométrées (KR-009 étendu).
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.demarrerAutre()

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(journal.map((entree) => entree.nom)).toEqual(['chrono:demarre'])
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0,
		})
	})

	it('arreterAutre ecrit autre/<jour>/<id> et laisse la seance en pause', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.demarrerAutre()

		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const debutAutre = T0 + VINGT_CINQ_MINUTES_MS
		const finAutre = debutAutre + DIX_MINUTES_MS
		const jourAutre = cleJour(debutAutre)

		horloge.avancerDe(DIX_MINUTES_MS)
		await service.arreterAutre()

		// --- Une seule transaction : l'entrée « Autre » posée AVANT que l'intervalle
		//     ne soit relâché (même invariant que la pause, KR-003).
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(appelsAvant + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const { cle, entree } = await lireAutreUnique(persistance)
		const operations = operationsDeLAppel(persistance, appelsAvant)
		expect(operations).toEqual([
			{ operation: 'set', cle, valeur: entree },
			{ operation: 'remove', cle: cleChronoIntervalleActif() },
		])

		// --- Forme de `EntreeAutre` : quatre champs, exactement la spec consolidée
		//     § 3 (l.147-151). Deux bornes absolues, jamais une durée pré-calculée ; le
		//     jour vit dans la clé, pas dans la valeur.
		expect(entree).toEqual<EntreeAutre>({
			id: entree.id,
			debut: debutAutre,
			fin: finAutre,
			idSeanceLiee: null,
		})
		expect(Object.keys(entree).sort()).toEqual(['debut', 'fin', 'id', 'idSeanceLiee'])
		expect(entree.id.trim()).not.toBe('')
		// La clé est bâtie sur l'identifiant de l'entrée elle-même, jour en tête.
		expect(cle).toBe(cleAutre(jourAutre, entree.id))
		expect(entree.fin - entree.debut).toBe(600_000)

		// --- Ne reprend RIEN : la séance reste en pause, son temps de fabrication est
		//     inchangé, et l'intervalle est libre.
		expect((await service.seance(seance.id))?.statut).toBe('pause')
		expect(await service.intervalleActif()).toBeNull()
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(T0),
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		})

		// --- Un seul événement, et pas un `journee:maj` : le temps « Autre » n'entre
		//     pas dans la fabrication (spec consolidée § 1.4, l.68 — quatre catégories
		//     distinctes).
		expect(journal.map((notee) => notee.nom)).toEqual(['chrono:arrete'])
		expect(journal[0]?.charge).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: debutAutre,
			fin: finAutre,
			jour: jourAutre,
			dureeEcouleeMs: 600_000,
		})
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([
			cleJournee(cleJour(T0), seance.id),
		])
	})

	it('arreterAutre ne touche a rien quand rien ne tourne, ni quand c est une seance qui tourne', async () => {
		const { persistance, bus, horloge, service } = monter()

		// a) Rien ne tourne : no-op, aucune écriture, aucun événement.
		const journalVide = brancherJournal(bus, persistance)
		await service.arreterAutre()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(journalVide).toEqual([])

		// b) Une SÉANCE tourne : arrêter « Autre » n'arrête jamais autre chose
		//    qu'« Autre ». Sans cette garde, le geste volerait le temps de la séance
		//    dans une entrée `autre/` — du travail manuel compté comme interruption.
		const seance = await service.creerEtDemarrer('vache')
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const journal = brancherJournal(bus, persistance)

		horloge.avancerDe(DIX_MINUTES_MS)
		await service.arreterAutre()

		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(journal).toEqual([])
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
		})
		expect((await service.seance(seance.id))?.statut).toBe('demarre')
	})

	it('creerEtDemarrer absorbe un Autre autonome sans perte d ecoule', async () => {
		const { persistance, bus, horloge, service } = monter()
		await service.demarrerAutre()

		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const bascule = T0 + DIX_MINUTES_MS

		horloge.avancerDe(DIX_MINUTES_MS)
		const seance = await service.creerEtDemarrer('vache')

		// --- Une SEULE transaction pour l'arrêt implicite d'« Autre » et la création :
		//     quatre opérations, le temps d'« Autre » posé avant que son intervalle ne
		//     soit remplacé.
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const { cle, entree } = await lireAutreUnique(persistance)
		const operations = operationsDeLAppel(persistance, appelsAvant)
		expect(operations).toEqual([
			{ operation: 'set', cle, valeur: entree },
			{ operation: 'set', cle: cleSeance(seance.id), valeur: seance },
			{ operation: 'set', cle: cleSeanceCourante(), valeur: { idSeance: seance.id } },
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'seance', idSeance: seance.id }, debut: bascule },
			},
		])

		// --- Aucune perte : les dix minutes d'« Autre » sont écrites, et la séance
		//     s'ouvre EXACTEMENT à la borne de fermeture d'« Autre ».
		expect(entree.debut).toBe(T0)
		expect(entree.fin).toBe(bascule)
		expect(entree.fin - entree.debut).toBe(600_000)
		expect(entree.idSeanceLiee).toBeNull()
		expect(cle).toBe(cleAutre(cleJour(T0), entree.id))
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: bascule,
		})
		expect(seance.creeeLe).toBe(bascule)
		// Aucune journée de fabrication : « Autre » n'en produit pas.
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])

		expect(journal.map((notee) => notee.nom)).toEqual([
			'seance:creee',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[1]?.charge).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0,
			fin: bascule,
			jour: cleJour(T0),
			dureeEcouleeMs: 600_000,
		})
	})

	it('reprendre absorbe un Autre et repasse la seance en demarre, en une transaction', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		// La bascule vers « Autre » met la séance en pause : c'est l'état
		// `attenteAutre` que la carte de l'Accueil rendra (lot 2).
		await service.demarrerAutre()

		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const debutAutre = T0 + VINGT_CINQ_MINUTES_MS
		const retour = debutAutre + CINQ_MINUTES_MS

		horloge.avancerDe(CINQ_MINUTES_MS)
		const reprise = await service.reprendre(seance.id)

		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant + 1)
		const { cle, entree } = await lireAutreUnique(persistance)
		// Quatre opérations depuis production-it5, dans l'ordre de KR-003 : l'écriture
		// d'absorption, la séance, PUIS `chrono/seance-courante` (nouveau au rang 2),
		// PUIS l'intervalle en dernier. La reprise emmène le pointeur avec elle, et
		// dans la même transaction — écrit dehors, il pourrait survivre à une reprise
		// qui n'a pas eu lieu.
		expect(operationsDeLAppel(persistance, appelsAvant)).toEqual([
			{ operation: 'set', cle, valeur: entree },
			{
				operation: 'set',
				cle: cleSeance(seance.id),
				valeur: { ...seance, statut: 'demarre' },
			},
			{
				operation: 'set',
				cle: cleSeanceCourante(),
				valeur: { idSeance: seance.id },
			},
			{
				operation: 'set',
				cle: cleChronoIntervalleActif(),
				valeur: { cible: { type: 'seance', idSeance: seance.id }, debut: retour },
			},
		])

		expect(reprise.statut).toBe('demarre')
		expect(entree.debut).toBe(debutAutre)
		expect(entree.fin).toBe(retour)
		expect(entree.fin - entree.debut).toBe(300_000)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: retour,
		})
		// La reprise n'ajoute rien à la journée : elle ouvre un intervalle, elle n'en
		// ferme pas. Les 25 minutes d'avant la bascule restent seules et intactes.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(T0), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(T0),
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		})

		expect(journal.map((notee) => notee.nom)).toEqual([
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'pause',
			apres: 'demarre',
		})
		expect(journal[1]?.charge).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: debutAutre,
			fin: retour,
			jour: cleJour(debutAutre),
			dureeEcouleeMs: 300_000,
		})
		expect(journal[2]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: retour,
		})
	})

	it('deux Autre du meme jour font deux entrees distinctes, jamais un ecrasement', async () => {
		const { persistance, horloge, service } = monter()

		await service.demarrerAutre()
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.arreterAutre()

		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.demarrerAutre()
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.arreterAutre()

		// Deux interruptions dans la même journée sont deux faits distincts, pas un
		// cumul : l'identifiant est celui de l'entrée, jamais celui d'une séance ni
		// celui du jour — sinon la seconde écraserait la première.
		const cles = await persistance.keys(PREFIXE_AUTRE)
		expect(cles).toHaveLength(2)
		expect(new Set(cles).size).toBe(2)

		const entrees = await Promise.all(cles.map((cle) => persistance.get<EntreeAutre>(cle)))
		const durees = entrees.map((entree) => (entree?.fin ?? 0) - (entree?.debut ?? 0))
		// Dix minutes puis vingt-cinq : deux valeurs exactes, et leur somme vaut
		// exactement 35 minutes — les cinq minutes qui les séparent ne sont
		// comptées nulle part, ce qui est le sens même d'« Autre arrêté ».
		expect(durees.sort((a, b) => a - b)).toEqual([600_000, 1_500_000])
		expect(durees.reduce((somme, duree) => somme + duree, 0)).toBe(2_100_000)
		// Le tri des clés est chronologique dans le jour : l'identifiant est bâti sur
		// la borne de début, ce dont vivra le rapport périodique.
		expect(entrees.map((entree) => entree?.debut)).toEqual([
			T0,
			T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS,
		])
	})

	it('un Autre en cours survit au redemarrage complet, meme borne de debut', async () => {
		// CA-TEC-4 : « l'app est tuée » pendant qu'« Autre » tourne. Un service tout
		// neuf, la même persistance — aucun état en mémoire ne survit, seul le
		// stockage parle.
		const persistance = creerPersistanceFactice()
		const horloge = creerHorlogePilotee(T0)

		const avant = creerSeanceService({
			persistance,
			bus: creerEventBus(),
			maintenant: horloge.maintenant,
		})
		await avant.demarrerAutre()

		horloge.avancerDe(DIX_MINUTES_MS)

		const apres = creerSeanceService({
			persistance,
			bus: creerEventBus(),
			maintenant: horloge.maintenant,
		})
		expect(await apres.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0,
		})
		// La durée se RECALCULE depuis la borne stockée, elle ne s'accumule pas
		// (CA-TEC-3) : dix minutes de veille sont dix minutes comptées.
		expect(dureeEcoulee(T0, horloge.maintenant())).toBe(600_000)

		// Et l'arrêt, après redémarrage, verse bien l'intervalle entier.
		horloge.avancerDe(CINQ_MINUTES_MS)
		await apres.arreterAutre()

		const cles = await persistance.keys(PREFIXE_AUTRE)
		expect(cles).toHaveLength(1)
		const entree = await persistance.get<EntreeAutre>(cles[0] ?? '')
		expect(entree?.debut).toBe(T0)
		expect(entree?.fin).toBe(T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS)
		expect((entree?.fin ?? 0) - (entree?.debut ?? 0)).toBe(900_000)
	})

	it('demarrerAutre refuse d absorber un intervalle qui vise une seance disparue', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')

		// Référence pendante : la séance disparaît, son intervalle reste. Aucun chemin
		// public ne mène là — l'invariant doit tenir quand même, et surtout à voix
		// haute : basculer sur « Autre » emporterait les dix minutes avec elle.
		await persistance.ecrireAtomiquement([{ operation: 'remove', cle: cleSeance(seance.id) }])
		const journal = brancherJournal(bus, persistance)
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		horloge.avancerDe(DIX_MINUTES_MS)
		await expect(service.demarrerAutre()).rejects.toThrow(/séance inconnue/)

		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
		expect(journal).toEqual([])
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([])
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: T0,
		})
	})

	it('la duree Autre suit l horloge injectee, Date.now reel jamais appele', async () => {
		const espionDateNow = jest.spyOn(Date, 'now').mockImplementation(() => {
			throw new Error('KR-002 — Date.now() lu dans une unite qui recoit une horloge injectee')
		})
		try {
			const { persistance, horloge, service } = monter()
			await service.demarrerAutre()
			horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
			await service.arreterAutre()

			const { entree } = await lireAutreUnique(persistance)
			expect(entree.debut).toBe(T0)
			expect(entree.fin).toBe(T0 + VINGT_CINQ_MINUTES_MS)
			expect(entree.fin - entree.debut).toBe(1_500_000)
			expect(espionDateNow).not.toHaveBeenCalled()
		} finally {
			espionDateNow.mockRestore()
		}
	})

	it('deux demarrerAutre lances sans await ne creent qu un seul intervalle', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const journal = brancherJournal(bus, persistance)
		const jour = cleJour(T0)

		horloge.avancerDe(DIX_MINUTES_MS)

		// Deux appels lancés sans `await` entre eux : le second part avant que le
		// premier n'ait lu quoi que ce soit. Sans la file sérialisante, les deux
		// liraient la même journée (absente) et écriraient chacun la leur — dix
		// minutes comptées deux fois. Le NOMBRE d'écritures discrimine, pas la valeur
		// finale, qui serait identique sous le défaut.
		await Promise.all([service.demarrerAutre(), service.demarrerAutre()])

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(2)
		expect(journal.map((notee) => notee.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, seance.id))).toEqual({
			idSeance: seance.id,
			jour,
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0 + DIX_MINUTES_MS,
		})
	})
})

describe('SeanceService — seanceCourante, le pointeur de l Accueil', () => {
	it('seanceCourante rend null si le pointeur vise une seance absente', async () => {
		const { persistance, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		expect(await service.seanceCourante()).toEqual(seance)

		// La séance disparaît, le pointeur reste : référence pendante.
		await persistance.ecrireAtomiquement([{ operation: 'remove', cle: cleSeance(seance.id) }])
		const appelsAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		expect(await service.seanceCourante()).toBeNull()

		// Ne répare rien, n'efface rien : la référence pendante reste exposée à qui
		// ira la chercher, au lieu d'être absorbée en silence.
		expect(await persistance.get(cleSeanceCourante())).toEqual({ idSeance: seance.id })
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(appelsAvant)
	})

	it('seanceCourante rend null sans pointeur, et sur un pointeur corrompu', async () => {
		const { persistance, service } = monter()
		expect(await service.seanceCourante()).toBeNull()

		// Identifiant vide : traité comme absent, jamais relayé à `cleSeance` (qui
		// lèverait). C'est le premier appel de chaque lancement — le faire échouer
		// condamnerait l'Accueil au lieu de le ramener à son état vide.
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeanceCourante(), valeur: { idSeance: '  ' } },
		])
		expect(await service.seanceCourante()).toBeNull()
	})

	it('le pointeur survit a la pause et restitue la carte apres un redemarrage', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)

		const avant = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const seance = await avant.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await avant.pauser(seance.id)

		// « L'application est tuée » pendant la pause : un service tout neuf, la
		// même persistance. C'est le seul chemin par lequel la carte peut réapparaître
		// — l'intervalle, lui, a été effacé par la pause.
		const apres = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
		const courante = await apres.seanceCourante()

		expect(courante).not.toBeNull()
		expect(courante?.id).toBe(seance.id)
		expect(courante?.reference).toBe('vache')
		expect(courante?.statut).toBe('pause')
		expect(await apres.intervalleActif()).toBeNull()
	})
})

describe('SeanceService — referencesFrequentes, CA-CHR-4', () => {
	it('referencesFrequentes reflete l historique reel (creerEtDemarrer + pauser, horloge injectee)', async () => {
		const { persistance, bus, horloge, service } = monter()

		// Aucune séance sur l'appareil : pas de raccourci à proposer. C'est l'état
		// que l'Accueil rencontre au tout premier lancement.
		expect(await service.referencesFrequentes(3)).toEqual([])

		/**
		 * Sème l'historique par de VRAIS appels de service, jamais par injection
		 * d'objets bruts dans la persistance : c'est le seul montage où la graphie
		 * stockée, l'horodatage et le statut viennent du code livré.
		 *
		 * `pauser` entre deux créations, délibérément : sans lui, chaque création
		 * absorberait la précédente (itération 3 de `production`) et la graine
		 * mesurerait un enchaînement d'absorptions au lieu de six séances
		 * chronométrées puis mises en pause à la main. Avant l'itération 5 de
		 * `chronometre`, le même chemin écrasait `chrono/intervalle-actif` et perdait
		 * du temps en silence : une graine qui le traverse a toujours été complice
		 * d'un défaut ou d'une mesure fausse.
		 */
		async function chronometrer(reference: string): Promise<void> {
			const seance = await service.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await service.pauser(seance.id)
			horloge.avancerDe(CINQ_MINUTES_MS)
		}

		await chronometrer('vache')
		await chronometrer('Mobile foret')
		await chronometrer('vache')
		await chronometrer('mobile foret')
		// Graphie la plus récente du groupe « vache », espaces compris : la séance la
		// stocke rognée, le raccourci l'affiche telle quelle.
		await chronometrer('  Vache  ')
		// La PLUS RÉCENTE de toutes, et pourtant la dernière du classement : un seul
		// usage. C'est ce couple-là qui prouve que la fréquence prime la récence.
		await chronometrer('ourson')

		expect(await service.intervalleActif()).toBeNull()
		expect(await persistance.keys(PREFIXE_SEANCE)).toHaveLength(6)

		// Journal branché après la graine : la lecture ne doit rien annoncer.
		const journal = brancherJournal(bus, persistance)
		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		const espionDateNow = jest.spyOn(Date, 'now').mockImplementation(() => {
			throw new Error('KR-002 — Date.now() lu dans une lecture qui ne calcule aucune duree')
		})
		try {
			// « vache » 3 usages (graphie la plus récente : « Vache »),
			// « mobile foret » 2 usages (graphie la plus récente : la minuscule),
			// « ourson » 1 usage.
			expect(await service.referencesFrequentes(10)).toEqual([
				'Vache',
				'mobile foret',
				'ourson',
			])
			expect(await service.referencesFrequentes(2)).toEqual(['Vache', 'mobile foret'])
			expect(espionDateNow).not.toHaveBeenCalled()
		} finally {
			espionDateNow.mockRestore()
		}

		// Lecture pure : aucune écriture, aucun événement — et hors de la file
		// sérialisante, qui ne protège que les écritures.
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(ecrituresAvant)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(journal).toEqual([])
	})
})

/**
 * `cumulDuJour` — CA-CHR-1, itération 6.
 *
 * Lecture pure agrégée : fabrication (`journee/<jour>/*`) + « Autre »
 * (`autre/<jour>/*`) + l'écoulé de l'intervalle en cours, du jour de l'horloge
 * injectée. L'arithmétique elle-même vit dans `totaliserJourMs`
 * (`temps.test.ts`, périmètre du score de mutation) ; ce qui s'éprouve ici est ce
 * que le service **lit** et ce qu'il ne lit pas.
 */
describe('SeanceService — cumulDuJour, temps de travail du jour (CA-CHR-1)', () => {
	it('cumulDuJour rend zero et le jour de l horloge injectee sur un appareil vierge', async () => {
		const { service } = monter()

		expect(await service.cumulDuJour()).toEqual({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour totalise fabrication, Autre et intervalle en cours, a la milliseconde', async () => {
		const { service, horloge } = monter()

		// 10 min de fabrication, versées par une vraie pause.
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)
		expect(await service.cumulDuJour()).toEqual({
			jour: cleJour(T0),
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})

		// 5 min d'« Autre », versées par un vrai arrêt : les deux espaces de clés
		// s'additionnent, ils ne se remplacent pas.
		await service.demarrerAutre()
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.arreterAutre()
		expect((await service.cumulDuJour()).totalMs).toBe(DIX_MINUTES_MS + CINQ_MINUTES_MS)

		// Un intervalle rouvert compte AVANT d'être versé : « exactement ce que la
		// persistance écrirait si tout s'arrêtait à cet instant ».
		await service.reprendre(seance.id)
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		expect((await service.cumulDuJour()).totalMs).toBe(
			DIX_MINUTES_MS + CINQ_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
		)

		// …et le versement ne le compte pas une seconde fois : le total est le même
		// une fois la pause faite, à la milliseconde près.
		await service.pauser(seance.id)
		expect((await service.cumulDuJour()).totalMs).toBe(
			DIX_MINUTES_MS + CINQ_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
		)
	})

	it('cumulDuJour compte une entree de seance archivee', async () => {
		// Règle produit (CLAUDE.md) : « les séances archivées comptent dans les
		// rapports périodiques ». Elle est tenue ici **par construction** — le calcul
		// ne lit que `journee/`, donc aucun filtre de statut n'existe pour l'oublier.
		// `archiver` n'a pas encore de méthode de service (feature `cloture`) : la
		// séance archivée et son entrée de journée sont posées directement.
		const { persistance, service } = monter()
		const jour = cleJour(T0)
		const archivee: Seance = {
			id: 'seance-archivee',
			reference: 'vache',
			statut: 'archive',
			quantite: 4,
			prixUnitaire: 18,
			creeeLe: T0 - VINGT_CINQ_MINUTES_MS,
		}
		const entree: EntreeJournee = {
			idSeance: archivee.id,
			jour,
			dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeance(archivee.id), valeur: archivee },
			{ operation: 'set', cle: cleJournee(jour, archivee.id), valeur: entree },
		])

		expect(await service.cumulDuJour()).toEqual({
			jour,
			totalMs: VINGT_CINQ_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour ne lit jamais le prefixe seance/', async () => {
		const { persistance, service } = monter()
		const seance = await service.creerEtDemarrer('vache')

		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')

		await service.cumulDuJour()

		// Ni énumération, ni lecture unitaire d'un enregistrement de séance : le
		// statut d'une séance n'entre dans aucun terme du total (contrainte de lot
		// §5.4). Balayer `seance/` rouvrirait la porte à un filtre de statut, et donc
		// à l'oubli des archivées.
		const cles = [
			...espionKeys.mock.calls.map(([prefixe]) => prefixe),
			...espionGet.mock.calls.map(([cle]) => cle),
		]
		expect(cles.length).toBeGreaterThan(0)
		expect(cles.filter((cle) => cle.startsWith(PREFIXE_SEANCE))).toEqual([])
		expect(cles).not.toContain(cleSeance(seance.id))
		// Les deux préfixes attendus, eux, sont bien énumérés — au jour près.
		const jour = cleJour(T0)
		expect(espionKeys.mock.calls.map(([prefixe]) => prefixe)).toEqual(
			expect.arrayContaining([`${PREFIXE_JOURNEE}${jour}/`, `${PREFIXE_AUTRE}${jour}/`]),
		)
	})

	it('cumulDuJour ignore les entrees d un autre jour', async () => {
		const { persistance, service } = monter()
		const jour = cleJour(T0)
		const veille = cleJour(T0 - 24 * 60 * 60 * 1000)
		expect(veille).not.toBe(jour)

		await persistance.ecrireAtomiquement([
			{
				operation: 'set',
				cle: cleJournee(veille, 'seance-hier'),
				valeur: {
					idSeance: 'seance-hier',
					jour: veille,
					dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
				},
			},
			{
				operation: 'set',
				cle: cleJournee(jour, 'seance-aujourdhui'),
				valeur: { idSeance: 'seance-aujourdhui', jour, dureeCumuleeMs: DIX_MINUTES_MS },
			},
		])

		expect(await service.cumulDuJour()).toEqual({
			jour,
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour exclut un intervalle ouvert la veille et toujours actif', async () => {
		// Règle du jour du début (doc de critères § 14, point ouvert nº 4) : un
		// chronomètre parti hier soir n'appartient pas au total d'aujourd'hui.
		const { persistance, service } = monter()
		const debutHier = T0 - 24 * 60 * 60 * 1000
		expect(cleJour(debutHier)).not.toBe(cleJour(T0))

		const intervalle: IntervalleActif = {
			cible: { type: 'seance', idSeance: 'seance-hier' },
			debut: debutHier,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
		])

		expect(await service.cumulDuJour()).toEqual({
			jour: cleJour(T0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})

	it('cumulDuJour est une lecture pure : aucune ecriture, aucun evenement, aucune horloge ambiante', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		const journal = brancherJournal(bus, persistance)
		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		const espionDateNow = jest.spyOn(Date, 'now').mockImplementation(() => {
			throw new Error("KR-002 — Date.now() lu au lieu de l'horloge injectée")
		})
		try {
			expect((await service.cumulDuJour()).totalMs).toBe(DIX_MINUTES_MS)
		} finally {
			espionDateNow.mockRestore()
		}

		// Hors de la file sérialisante (qui ne protège que les écritures) : rien
		// n'est écrit, rien n'est annoncé.
		expect(persistance.espions.ecrireAtomiquement.mock.calls.length).toBe(ecrituresAvant)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(journal).toEqual([])
	})

	it('cumulDuJour ne fait pas echouer l Accueil sur une cle enumeree dont la valeur a disparu', async () => {
		const { persistance } = monter()
		const jour = cleJour(T0)
		// `keys()` énumère la clé, `get()` ne rend rien : l'écart entre les deux
		// lectures ne condamne pas l'écran, l'entrée ne compte simplement pas.
		const persistanceTrouee = {
			...persistance,
			keys: async (prefixe: string) =>
				prefixe === `${PREFIXE_JOURNEE}${jour}/` ? [cleJournee(jour, 'disparue')] : [],
		}
		const serviceTroue = creerSeanceService({
			persistance: persistanceTrouee,
			bus: creerEventBus(),
			maintenant: () => T0,
		})

		expect(await serviceTroue.cumulDuJour()).toEqual({
			jour,
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})
	})
})

/**
 * `detailSeance` et `terminer` — le contrat de la clôture (itération 1 de
 * `cloture`).
 *
 * Bornes de jour écrites en heure LOCALE, comme dans `temps.test.ts` : le
 * rattachement d'une séance se fait au jour tel que l’artisane le vit, et deux
 * journées distinctes ne s'obtiennent pas en ajoutant « environ 24 h » à un
 * horodatage.
 */
const MATIN_4_AOUT = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const MATIN_5_AOUT = new Date(2026, 7, 5, 9, 0, 0, 0).getTime()
const UN_JOUR_MS = MATIN_5_AOUT - MATIN_4_AOUT

describe('SeanceService — detailSeance, instantane de cloture (CA-FIN-5)', () => {
	it('detailSeance inclut l ecoule de l intervalle en cours sans qu aucune ecriture ne soit versee', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)
		await service.reprendre(seance.id)
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const stockageAvant = persistance.instantane()

		const detail = await service.detailSeance(seance.id)

		// 10 min versées + 25 min en cours = 35 min. Le taux affiché doit compter le
		// temps que l’artisane est en train de passer, à l'instant précis où elle décide.
		expect(detail?.totalFabricationMs).toBe(DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS)
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{
				idSeance: seance.id,
				jour: cleJour(MATIN_4_AOUT),
				dureeCumuleeMs: DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
			},
		])

		// Lecture PURE : rien n'est versé côté persistance, rien n'est annoncé. Le
		// stockage est identique octet pour octet — la journée y vaut toujours 10 min,
		// pas 35.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(ecrituresAvant)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(stockageAvant)
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect(journal).toEqual([])

		// L'intervalle en cours n'est pas refermé non plus : il tourne toujours, sur
		// la même borne de début.
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: MATIN_4_AOUT + DIX_MINUTES_MS,
		})
	})

	it('totalFabricationMs est exactement la somme des journees, invariant', async () => {
		const { horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('mobile forêt')

		// Jour 1 : 1 h 30 versées.
		horloge.avancerDe(90 * 60_000)
		await service.pauser(seance.id)

		// Jour 2 : 25 min versées, puis 10 min encore en cours.
		horloge.avancerDe(UN_JOUR_MS)
		await service.reprendre(seance.id)
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)
		await service.pauser(seance.id)
		await service.reprendre(seance.id)
		horloge.avancerDe(DIX_MINUTES_MS)

		const detail = await service.detailSeance(seance.id)
		expect(detail).not.toBeNull()

		// L'invariant lui-même : le total est LA somme de ce qui est affiché, à la
		// milliseconde. Les deux se lisent côte à côte à l'écran, et ils sont calculés
		// par deux chemins distincts (cumuls versés + intervalle d'un côté, entrées
		// fusionnées de l'autre) — sans quoi cette assertion serait tautologique.
		const somme = (detail?.journees ?? []).reduce(
			(total, entree) => total + entree.dureeCumuleeMs,
			0,
		)
		expect(detail?.totalFabricationMs).toBe(somme)

		// Et les valeurs exactes : 1 h 30 le premier jour, 25 + 10 min le second.
		expect(detail?.totalFabricationMs).toBe(
			90 * 60_000 + VINGT_CINQ_MINUTES_MS + DIX_MINUTES_MS,
		)
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{ idSeance: seance.id, jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 90 * 60_000 },
			{
				idSeance: seance.id,
				jour: cleJour(MATIN_5_AOUT),
				dureeCumuleeMs: VINGT_CINQ_MINUTES_MS + DIX_MINUTES_MS,
			},
		])
		// Triées par jour croissant — jamais l'ordre rendu par `keys()`.
		expect((detail?.journees ?? []).map((entree) => entree.jour)).toEqual([
			cleJour(MATIN_4_AOUT),
			cleJour(MATIN_5_AOUT),
		])
	})

	it('ne compte pas d ecoule fantome quand la seance est en pause', async () => {
		const { horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)

		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(DIX_MINUTES_MS)

		// Une heure passe, séance toujours en pause : le total ne bouge pas d'une
		// milliseconde. Un intervalle actif lu sans filtre — ou une borne de début
		// laissée derrière par la pause — ajouterait ici une heure de travail qui n'a
		// jamais eu lieu.
		horloge.avancerDe(60 * 60_000)
		const detail = await service.detailSeance(seance.id)
		expect(detail?.totalFabricationMs).toBe(DIX_MINUTES_MS)
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{ idSeance: seance.id, jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: DIX_MINUTES_MS },
		])
	})

	it('n attribue pas l ecoule de Autre a la seance active', async () => {
		const { horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		// Bascule sur « Autre » : la séance passe en pause au sens plein, ses 10 min
		// sont versées, et c'est « Autre » qui tourne désormais.
		await service.demarrerAutre()
		horloge.avancerDe(30 * 60_000)

		const detail = await service.detailSeance(seance.id)

		// 10 min, pas 40 : le temps « Autre » n'est PAS de la fabrication (spec
		// consolidée § 1.4). L'intervalle actif existe bien, mais il ne vise pas cette
		// séance — le filtrage est chez l'appelant, jamais dans l'addition (KR-001).
		expect(detail?.totalFabricationMs).toBe(DIX_MINUTES_MS)
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{ idSeance: seance.id, jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: DIX_MINUTES_MS },
		])
		expect((await service.intervalleActif())?.cible.type).toBe('autre')
	})

	it('ne confond pas idSeance a1 avec une entree de journee dont la cle se termine par a12, KR-012', async () => {
		// Cas adversarial : deux identifiants dont l'un est préfixe de l'autre. Il ne
		// s'obtient pas par de vrais appels de service — `genererId` tire un suffixe
		// aléatoire — d'où l'ensemencement direct de la persistance, le seul moyen de
		// mettre l'instrument à l'épreuve qu'il existe pour tenir.
		const seanceA1: Seance = {
			id: 'a1',
			reference: 'vache',
			statut: 'pause',
			quantite: null,
			prixUnitaire: null,
			creeeLe: MATIN_4_AOUT,
		}
		const seanceA12: Seance = { ...seanceA1, id: 'a12', reference: 'mobile forêt' }
		const jour = cleJour(MATIN_4_AOUT)
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleSeance('a1')]: seanceA1,
				[cleSeance('a12')]: seanceA12,
				[cleJournee(jour, 'a1')]: {
					idSeance: 'a1',
					jour,
					dureeCumuleeMs: DIX_MINUTES_MS,
				} satisfies EntreeJournee,
				[cleJournee(jour, 'a12')]: {
					idSeance: 'a12',
					jour,
					dureeCumuleeMs: VINGT_CINQ_MINUTES_MS,
				} satisfies EntreeJournee,
			},
		})
		const service = creerSeanceService({
			persistance,
			bus: creerEventBus(),
			maintenant: () => MATIN_4_AOUT,
		})

		// `cle.includes('a1')` compterait les deux entrées et rendrait 35 min : un
		// rapport faux, sans une ligne d'erreur nulle part.
		const detailA1 = await service.detailSeance('a1')
		expect(detailA1?.totalFabricationMs).toBe(DIX_MINUTES_MS)
		expect(detailA1?.journees).toHaveLength(1)
		expect(detailA1?.journees[0]?.idSeance).toBe('a1')

		// Et le sens inverse : `a12` ne récupère pas non plus les journées de `a1`.
		const detailA12 = await service.detailSeance('a12')
		expect(detailA12?.totalFabricationMs).toBe(VINGT_CINQ_MINUTES_MS)
		expect(detailA12?.journees).toHaveLength(1)
		expect(detailA12?.journees[0]?.idSeance).toBe('a12')
	})

	it('l intervalle en cours cree l entree de SON jour quand elle n existe pas encore, a sa place dans l ordre', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')

		// Jour 1 : 1 h 30 versées par une pause.
		horloge.avancerDe(90 * 60_000)
		await service.pauser(seance.id)

		// Jour 2 : reprise, et RIEN n'est versé — aucune pause. L'entrée du 5 août
		// n'existe donc pas en persistance : elle est fabriquée par la fusion.
		horloge.avancerDe(UN_JOUR_MS)
		await service.reprendre(seance.id)
		horloge.avancerDe(DIX_MINUTES_MS)

		const detail = await service.detailSeance(seance.id)

		// Deux entrées, dans l'ordre : la journée versée puis celle du jour en cours,
		// ajoutée à sa place. Sans le second tri, l'entrée fabriquée pourrait sortir
		// n'importe où — elle ne vient d'aucune clé.
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{ idSeance: seance.id, jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 90 * 60_000 },
			{ idSeance: seance.id, jour: cleJour(MATIN_5_AOUT), dureeCumuleeMs: DIX_MINUTES_MS },
		])
		expect(detail?.totalFabricationMs).toBe(90 * 60_000 + DIX_MINUTES_MS)

		// La persistance, elle, ne connaît toujours qu'une seule journée : la vue a
		// fusionné, elle n'a rien versé.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_5_AOUT), seance.id)),
		).toBeNull()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([
			cleJournee(cleJour(MATIN_4_AOUT), seance.id),
		])
	})

	it('detailSeance rend null sur une seance inconnue, et une entree a zero sur une seance tout juste creee', async () => {
		const { service } = monter(MATIN_4_AOUT)

		// Référence pendante : exposée, jamais réparée en silence.
		expect(await service.detailSeance('jamais-existe')).toBeNull()

		// Séance tout juste créée : aucune journée versée, un intervalle ouvert à
		// l'instant même. Zéro milliseconde est une valeur mesurée, pas une absence —
		// l'entrée du jour existe donc avec `0`, et l'invariant tient (0 === 0).
		const seance = await service.creerEtDemarrer('vache')
		const detail = await service.detailSeance(seance.id)
		expect(detail?.seance).toEqual(seance)
		expect(detail?.totalFabricationMs).toBe(0)
		expect(detail?.journees).toEqual<readonly EntreeJournee[]>([
			{ idSeance: seance.id, jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 0 },
		])
	})
})

describe('SeanceService — terminer, cloture atomique (CA-FIN-1, KR-011)', () => {
	it('terminer ne flushe l intervalle actif que s il vise cette seance, jamais {type:autre} actif, ajustements compris', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		// « Autre » prend la main : la séance passe en pause, ses 10 min sont versées.
		await service.demarrerAutre()
		const debutAutre = MATIN_4_AOUT + DIX_MINUTES_MS
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Un ajustement est fourni EN PARALLÈLE de l'« Autre » qui tourne (it3) : il
		// porte sur un jour où le chronomètre de cette séance n'a jamais tourné, et
		// il ne doit rien changer à la règle KR-011.
		const terminee = await service.terminer(seance.id, {
			quantite: 2,
			prixUnitaire: 28,
			ajustementsMs: [{ jour: cleJour(MATIN_5_AOUT), dureeCumuleeMs: 2_700_000 }],
		})

		// KR-011 : l'intervalle « Autre » n'est ni flushé, ni effacé, ni même relu
		// pour être réécrit. Son temps continue de courir sur la même borne.
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: debutAutre,
		})

		// Trois opérations : la journée ajustée (créée de toutes pièces), la séance
		// close et le pointeur de l'Accueil. Pas de flush (l'intervalle ne vise pas
		// cette séance), donc pas non plus d'effacement d'intervalle.
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toHaveLength(3)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_5_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_5_AOUT),
				dureeCumuleeMs: 2_700_000,
			},
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: terminee,
		})
		expect(operations[2]).toEqual({ operation: 'remove', cle: cleSeanceCourante() })

		// La journée ajustée s'annonce ; aucun flush, donc aucun `chrono:arrete` — le
		// chronomètre qui tourne n'est pas celui de cette séance.
		expect(journal.map((entree) => entree.nom)).toEqual(['journee:maj', 'seance:statut-change'])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_5_AOUT),
			dureeCumuleeMs: 2_700_000,
		})
		expect(journal[1]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'pause',
			apres: 'termine',
		})

		// La journée du 4 août reste à ses 10 min : ni les 25 min d'« Autre », ni
		// l'ajustement du 5 ne se sont invités dans la fabrication de ce jour-là.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		// 10 min versées + 45 min ajustées = 55 min, jamais 10 + 25 + 45.
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(
			DIX_MINUTES_MS + 2_700_000,
		)
		expect(terminee.statut).toBe('termine')
		expect(terminee.quantite).toBe(2)
		expect(terminee.prixUnitaire).toBe(28)
	})

	it('terminer compose le flush du jour en cours avec les ajustements, sans jamais les additionner', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('mobile forêt')

		// Jour 1 (4 août) : 1 h 30 versées, puis pause.
		horloge.avancerDe(90 * 60_000)
		await service.pauser(seance.id)

		// Jour 2 (5 août) : reprise, 25 min qui tournent encore au moment de clore.
		horloge.avancerDe(UN_JOUR_MS)
		await service.reprendre(seance.id)
		const debutIntervalle = MATIN_4_AOUT + 90 * 60_000 + UN_JOUR_MS
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// L’artisane corrige les deux journées : 1 h le 4 août (au lieu d'1 h 30) et
		// 45 min le 5 (au lieu des 25 min que le chronomètre vient de verser).
		const terminee = await service.terminer(seance.id, {
			quantite: 4,
			prixUnitaire: 32,
			ajustementsMs: [
				{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 3_600_000 },
				{ jour: cleJour(MATIN_5_AOUT), dureeCumuleeMs: 2_700_000 },
			],
		})

		// UNE seule transaction, ordre KR-003/KR-011 : journées (par jour croissant)
		// → séance → pointeur → intervalle **en dernier**.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toHaveLength(5)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_4_AOUT),
				dureeCumuleeMs: 3_600_000,
			},
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_5_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_5_AOUT),
				dureeCumuleeMs: 2_700_000,
			},
		})
		expect(operations[2]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: terminee,
		})
		expect(operations[3]).toEqual({ operation: 'remove', cle: cleSeanceCourante() })
		expect(operations[4]).toEqual({ operation: 'remove', cle: cleChronoIntervalleActif() })

		// KR-021, l'assertion qui compte : le jour du flush vaut l'ajustement SEUL —
		// jamais 25 min flushées + 45 min ajustées (4 200 000).
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_5_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_5_AOUT),
			dureeCumuleeMs: 2_700_000,
		})
		// Et le jour déjà versé vaut son ajustement, pas 1 h 30 + 1 h (9 000 000).
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 3_600_000,
		})
		// 1 h + 45 min = 6 300 000 ms, jamais les 6 900 000 chronométrés.
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(6_300_000)

		// UN `journee:maj` par entrée écrite, dans l'ordre du tableau, puis le statut,
		// puis l'arrêt du chronomètre — tous après résolution de la persistance.
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
		])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 3_600_000,
		})
		expect(journal[1]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_5_AOUT),
			dureeCumuleeMs: 2_700_000,
		})
		expect(journal[0]?.clesDejaEcrites).not.toContain(cleChronoIntervalleActif())

		// L'ajustement ne réécrit pas l'histoire du chronomètre : l'intervalle a bien
		// duré 25 minutes, et c'est ce que `chrono:arrete` annonce.
		expect(journal[3]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: debutIntervalle,
			fin: debutIntervalle + VINGT_CINQ_MINUTES_MS,
			jour: cleJour(MATIN_5_AOUT),
			dureeEcouleeMs: VINGT_CINQ_MINUTES_MS,
		})
	})

	it('un ajustementsMs vide laisse la transaction et les evenements identiques a it1/it2', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Tableau vide **fourni**, et non omis : c'est le cas que l'écran produit
		// quand l’artisane ne touche à aucun stepper. Il ne doit pas écrire une journée de
		// plus, ni en écrire une de moins.
		const terminee = await service.terminer(seance.id, {
			quantite: 1,
			prixUnitaire: 28,
			ajustementsMs: [],
		})

		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toHaveLength(4)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_4_AOUT),
				dureeCumuleeMs: DIX_MINUTES_MS,
			},
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: terminee,
		})
		expect(operations[2]).toEqual({ operation: 'remove', cle: cleSeanceCourante() })
		expect(operations[3]).toEqual({ operation: 'remove', cle: cleChronoIntervalleActif() })
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
		])
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})

	it('terminer refuse deux ajustements portant sur le meme jour, sans rien ecrire', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		const stockageAvant = persistance.instantane()
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Lequel des deux fait foi n'est pas une question qui se tranche en silence
		// par un dernier-gagne : c'est un appelant qui s'est trompé.
		await expect(
			service.terminer(seance.id, {
				quantite: 2,
				prixUnitaire: 28,
				ajustementsMs: [
					{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 600_000 },
					{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 1_200_000 },
				],
			}),
		).rejects.toThrow(/deux ajustements pour le même jour/)

		// Le refus n'a touché à rien : la séance tourne toujours, son temps est
		// toujours dans l'intervalle ouvert.
		expect(persistance.instantane()).toEqual(stockageAvant)
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel)
		expect((await service.seance(seance.id))?.statut).toBe('demarre')
	})

	it('terminer refuse un ajustement de duree negative ou non finie, sans rien ecrire', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		const stockageAvant = persistance.instantane()
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length
		const saisieAvec = (dureeCumuleeMs: number) => ({
			quantite: 2,
			prixUnitaire: 28,
			ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs }],
		})

		// Le plancher à zéro est posé côté interface par un clamp silencieux ; ici il
		// est gardé à voix haute — un temps de fabrication négatif figé dans une
		// séance close donnerait une rentabilité que plus rien ne corrigerait.
		await expect(service.terminer(seance.id, saisieAvec(-1))).rejects.toThrow(
			/ajustement de journée positif ou nul/,
		)
		await expect(service.terminer(seance.id, saisieAvec(Number.NaN))).rejects.toThrow(
			/ajustement de journée positif ou nul/,
		)
		await expect(
			service.terminer(seance.id, saisieAvec(Number.POSITIVE_INFINITY)),
		).rejects.toThrow(/ajustement de journée positif ou nul/)

		// Zéro, lui, passe : une journée remise à zéro est une valeur légitime.
		expect(persistance.instantane()).toEqual(stockageAvant)
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel)
		await service.terminer(seance.id, saisieAvec(0))
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 0,
		})
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(0)
	})

	it('terminer sur une seance en cours verse le dernier temps, ferme la seance et libere l Accueil, en une transaction', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)
		await service.reprendre(seance.id)
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		const terminee = await service.terminer(seance.id, { quantite: 3, prixUnitaire: 12.5 })

		// UNE seule transaction, ordre exact (KR-003 étendu par KR-011) : journée →
		// séance → pointeur → intervalle **en dernier**.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toHaveLength(4)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_4_AOUT),
				dureeCumuleeMs: DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
			},
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: terminee,
		})
		expect(operations[2]).toEqual({ operation: 'remove', cle: cleSeanceCourante() })
		expect(operations[3]).toEqual({ operation: 'remove', cle: cleChronoIntervalleActif() })

		// Événements après résolution, dans l'ordre arrêté : journée → statut → arrêt.
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'chrono:arrete',
		])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
		})
		expect(journal[2]?.charge).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: MATIN_4_AOUT + DIX_MINUTES_MS,
			fin: MATIN_4_AOUT + DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
			jour: cleJour(MATIN_4_AOUT),
			dureeEcouleeMs: VINGT_CINQ_MINUTES_MS,
		})
		// Chaque événement part APRÈS la persistance : au moment où le premier est
		// annoncé, l'intervalle est déjà effacé du stockage.
		expect(journal[0]?.clesDejaEcrites).not.toContain(cleChronoIntervalleActif())

		// L'Accueil est libéré : plus de pointeur, plus d'intervalle, plus de carte.
		expect(await service.seanceCourante()).toBeNull()
		expect(await service.intervalleActif()).toBeNull()
		// La séance close, elle, reste lisible — et porte enfin sa quantité et son prix.
		expect(await service.seance(seance.id)).toEqual<Seance>({
			...seance,
			statut: 'termine',
			quantite: 3,
			prixUnitaire: 12.5,
		})
		// Le détail relu après clôture donne le même total, sans intervalle en cours.
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(
			DIX_MINUTES_MS + VINGT_CINQ_MINUTES_MS,
		)
	})

	it('terminer n efface le pointeur de l Accueil que s il vise cette seance', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const autreSeance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(autreSeance.id)

		// Une séance close qui n'est PAS celle de la carte : elle est ensemencée
		// directement, aucun écran n'y menant encore (le chemin liste de CA-FIN-1 est
		// l'itération 4).
		const seanceHorsAccueil: Seance = {
			id: 'hors-accueil',
			reference: 'mobile forêt',
			statut: 'pause',
			quantite: null,
			prixUnitaire: null,
			creeeLe: MATIN_4_AOUT,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeance(seanceHorsAccueil.id), valeur: seanceHorsAccueil },
		])

		await service.terminer(seanceHorsAccueil.id, { quantite: 1, prixUnitaire: 40 })

		// Le pointeur vise toujours l'autre séance : la carte de l'Accueil ne
		// disparaît pas parce qu'on a clos une séance qui n'est pas la sienne.
		expect((await service.seanceCourante())?.id).toBe(autreSeance.id)
	})

	it('terminer refuse une transition interdite et une saisie impossible, sans rien ecrire', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		// Séance inconnue : refus à voix haute, comme `pauser`/`reprendre`.
		await expect(
			service.terminer('jamais-existe', { quantite: 1, prixUnitaire: 28 }),
		).rejects.toThrow(/séance inconnue/)

		// Saisie impossible : la quantité est le diviseur du rapport unitaire.
		const stockageAvant = persistance.instantane()
		await expect(
			service.terminer(seance.id, { quantite: 0, prixUnitaire: 28 }),
		).rejects.toThrow(/quantité d'au moins 1 objet/)
		await expect(
			service.terminer(seance.id, { quantite: -2, prixUnitaire: 28 }),
		).rejects.toThrow(/quantité d'au moins 1 objet/)
		await expect(
			service.terminer(seance.id, { quantite: Number.NaN, prixUnitaire: 28 }),
		).rejects.toThrow(/quantité d'au moins 1 objet/)
		await expect(
			service.terminer(seance.id, { quantite: 1, prixUnitaire: -5 }),
		).rejects.toThrow(/prix unitaire positif ou nul/)
		// Aucun de ces refus n'a touché au stockage : la séance tourne toujours.
		expect(persistance.instantane()).toEqual(stockageAvant)

		// Transition interdite : une séance déjà terminée ne se re-termine pas (spec
		// consolidée § 1.3 — ce qui n'est pas dans le tableau est interdit).
		await service.terminer(seance.id, { quantite: 1, prixUnitaire: 28 })
		await expect(
			service.terminer(seance.id, { quantite: 1, prixUnitaire: 28 }),
		).rejects.toThrow(/transition interdite/)
	})

	it('deux terminer lances sans await ne versent le temps qu une fois', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		// Deux déclenchements dans le même tick — la file sérialisante du service les
		// met bout à bout. Le second lit un statut `termine` et refuse la transition :
		// `terminer` n'est PAS idempotent, contrairement à `pauser`. Ce qui compte
		// ici, c'est qu'aucun temps ne soit compté deux fois.
		const premier = service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })
		const second = service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })

		await expect(premier).resolves.toMatchObject({ statut: 'termine' })
		await expect(second).rejects.toThrow(/transition interdite/)

		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})

	it('une cloture qui echoue ne perd pas de temps : elle n a pas lieu', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const journal = brancherJournal(bus, persistance)
		// La panne vise la DERNIÈRE opération du lot : tout ce qui précède doit être
		// annulé avec elle — même instrument que `creerEtDemarrer`.
		persistance.armerPanne(cleChronoIntervalleActif())

		await expect(
			service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 }),
		).rejects.toThrow(/panne armee sur la cle/)

		// Ni journée, ni statut, ni pointeur effacé : la séance tourne toujours, et
		// ses 25 minutes sont toujours dans l'intervalle ouvert.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toBeNull()
		expect((await service.seance(seance.id))?.statut).toBe('demarre')
		expect((await service.seanceCourante())?.id).toBe(seance.id)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: MATIN_4_AOUT,
		})
		expect(journal).toEqual([])

		// Le temps n'est pas perdu : il est toujours comptabilisé par le détail.
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(
			VINGT_CINQ_MINUTES_MS,
		)
	})

	it('terminer suit l horloge injectee, Date.now reel jamais appele', async () => {
		const espionDateNow = jest.spyOn(Date, 'now')
		const { horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		await service.terminer(seance.id, { quantite: 1, prixUnitaire: 28 })

		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(
			VINGT_CINQ_MINUTES_MS,
		)
		expect(espionDateNow).not.toHaveBeenCalled()
	})
})

/**
 * `modifier` — l'édition d'une séance DÉJÀ terminée (CA-FRM-2, itération 4).
 *
 * Ce que ces tests prouvent, et que rien d'autre ne rattrape : aucune transition
 * n'est franchie (le statut ressort `termine`), aucune clé `chrono/*` n'est lue ni
 * écrite (KR-023, famille KR-011), chaque ajustement est une valeur absolue
 * (KR-021), et un second appel ne rejette pas — contrairement à `terminer`.
 *
 * Les séances closes sont ensemencées directement dans le stockage quand le
 * chronomètre n'a rien à y faire : aucun écran ne mène encore à une liste de
 * séances terminées (feature `production`), même précédent que
 * « terminer n efface le pointeur de l Accueil que s il vise cette seance ».
 */
describe('SeanceService — modifier, edition d une seance deja terminee (CA-FRM-2)', () => {
	/** Une séance posée telle quelle dans le stockage, dans le statut voulu. */
	async function ensemencer(
		persistance: PersistanceFactice,
		id: string,
		statut: StatutSeance,
		saisie?: { readonly quantite: number; readonly prixUnitaire: number },
	): Promise<Seance> {
		const seance: Seance = {
			id,
			reference: 'mobile forêt',
			statut,
			quantite: saisie?.quantite ?? null,
			prixUnitaire: saisie?.prixUnitaire ?? null,
			creeeLe: MATIN_4_AOUT,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeance(id), valeur: seance },
		])
		return seance
	}

	/**
	 * Les statuts refusés sont **dérivés** du registre, jamais recopiés : seul
	 * `termine` se modifie, et un sixième statut entrerait ici tout seul. Quatre cas
	 * et non trois — `nouveau` compris (plan it4 § 8, désaccord 6).
	 */
	const STATUTS_REFUSES = STATUTS.filter((statut) => statut !== 'termine')

	it.each(STATUTS_REFUSES)(
		'modifier sur une seance de statut %s leve, sans rien ecrire',
		async (statut) => {
			const { persistance, bus, service } = monter(MATIN_4_AOUT)
			const seance = await ensemencer(persistance, 'seance-a-editer', statut)
			const journal = brancherJournal(bus, persistance)
			const stockageAvant = persistance.instantane()
			const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

			await expect(
				service.modifier(seance.id, { quantite: 3, prixUnitaire: 28 }),
			).rejects.toThrow(/modifier n'accepte qu'une séance terminée/)

			expect(persistance.instantane()).toEqual(stockageAvant)
			expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel)
			expect(journal).toEqual([])
		},
	)

	it('modifier sur une seance inconnue leve, sans rien ecrire', async () => {
		const { persistance, bus, service } = monter(MATIN_4_AOUT)
		const journal = brancherJournal(bus, persistance)
		const stockageAvant = persistance.instantane()

		// Référence pendante : exposée à voix haute, jamais réparée en silence —
		// même contrat que `pauser`, `reprendre` et `terminer`.
		await expect(
			service.modifier('jamais-existe', { quantite: 1, prixUnitaire: 28 }),
		).rejects.toThrow(/séance inconnue/)

		expect(persistance.instantane()).toEqual(stockageAvant)
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(journal).toEqual([])
	})

	it('modifier refuse une saisie impossible, sans rien ecrire', async () => {
		const { persistance, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencer(persistance, 'seance-close', 'termine', {
			quantite: 2,
			prixUnitaire: 28,
		})
		const stockageAvant = persistance.instantane()
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Même garde que `terminer`, mot pour mot (`exigerSaisieValide`), et appelée
		// AVANT toute lecture : la quantité est le diviseur du rapport unitaire, et
		// l'écrire à zéro figerait une rentabilité incalculable dans une séance close.
		// Le message nomme la bascule qui refuse, pas sa jumelle.
		await expect(
			service.modifier(seance.id, { quantite: 0, prixUnitaire: 28 }),
		).rejects.toThrow(/modifier exige une quantité d'au moins 1 objet/)
		await expect(
			service.modifier(seance.id, { quantite: 1, prixUnitaire: -5 }),
		).rejects.toThrow(/prix unitaire positif ou nul/)
		await expect(
			service.modifier(seance.id, {
				quantite: 1,
				prixUnitaire: 28,
				ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: -1 }],
			}),
		).rejects.toThrow(/ajustement de journée positif ou nul/)
		await expect(
			service.modifier(seance.id, {
				quantite: 1,
				prixUnitaire: 28,
				ajustementsMs: [
					{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 600_000 },
					{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 1_200_000 },
				],
			}),
		).rejects.toThrow(/deux ajustements pour le même jour/)

		expect(persistance.instantane()).toEqual(stockageAvant)
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel)
	})

	it('modifier sur une seance terminee reecrit quantite et prixUnitaire, statut inchange', async () => {
		const { persistance, bus, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencer(persistance, 'seance-close', 'termine', {
			quantite: 2,
			prixUnitaire: 28,
		})
		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		const modifiee = await service.modifier(seance.id, { quantite: 5, prixUnitaire: 32.5 })

		// UNE seule transaction, UNE seule opération : sans ajustement, il n'y a
		// aucune journée à réécrire, et surtout aucune clé `chrono/*` à toucher.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toEqual([
			{ operation: 'set', cle: cleSeance(seance.id), valeur: modifiee },
		])

		// Seuls la quantité et le prix changent : statut, référence, identifiant et
		// horodatage de création viennent de la séance lue.
		expect(modifiee).toEqual<Seance>({ ...seance, quantite: 5, prixUnitaire: 32.5 })
		expect(modifiee.statut).toBe('termine')
		expect(await service.seance(seance.id)).toEqual<Seance>(modifiee)

		// Aucun événement du tout : aucune transition n'a eu lieu, donc pas de
		// `seance:statut-change` — un `avant === apres` serait un mensonge (plan it4
		// § 8, désaccord 9) — et aucune journée n'a été réécrite.
		expect(journal).toEqual([])
	})

	it('modifier ne lit aucune horloge, ni injectee ni ambiante', async () => {
		const espionDateNow = jest.spyOn(Date, 'now')
		const persistance = creerPersistanceFactice()
		const horlogeEspionnee = jest.fn(() => MATIN_4_AOUT)
		const service = creerSeanceService({
			persistance,
			bus: creerEventBus(),
			maintenant: horlogeEspionnee,
		})
		const seance = await ensemencer(persistance, 'seance-close', 'termine', {
			quantite: 2,
			prixUnitaire: 28,
		})

		await service.modifier(seance.id, {
			quantite: 3,
			prixUnitaire: 30,
			ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 3_600_000 }],
		})

		// Rien ici ne calcule de durée : les ajustements sont des valeurs absolues
		// décidées à l'écran (KR-021), et aucun intervalle n'est refermé. Une horloge
		// lue serait le signe d'un flush qui n'a rien à faire dans une édition.
		expect(horlogeEspionnee).not.toHaveBeenCalled()
		expect(espionDateNow).not.toHaveBeenCalled()
	})

	it('modifier avec ajustementsMs remplace le cumul du jour vise, jamais une addition', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		// Une vraie séance close, chronomètre compris : 10 min versées le 4 août.
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// L’artisane rouvre la séance : 45 min le 4 août (au lieu des 10 chronométrées) et
		// 30 min posées sur le 5, jour où le chronomètre n'a jamais tourné. Fournis
		// dans le désordre exprès — l'écriture, elle, se fait par jour croissant.
		const modifiee = await service.modifier(seance.id, {
			quantite: 3,
			prixUnitaire: 31,
			ajustementsMs: [
				{ jour: cleJour(MATIN_5_AOUT), dureeCumuleeMs: 1_800_000 },
				{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 2_700_000 },
			],
		})

		// UNE transaction, ordre KR-003 : journées par jour croissant, puis la séance.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toHaveLength(3)
		expect(operations[0]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_4_AOUT),
				dureeCumuleeMs: 2_700_000,
			},
		})
		expect(operations[1]).toEqual({
			operation: 'set',
			cle: cleJournee(cleJour(MATIN_5_AOUT), seance.id),
			valeur: {
				idSeance: seance.id,
				jour: cleJour(MATIN_5_AOUT),
				dureeCumuleeMs: 1_800_000,
			},
		})
		expect(operations[2]).toEqual({
			operation: 'set',
			cle: cleSeance(seance.id),
			valeur: modifiee,
		})

		// KR-021, l'assertion qui compte : le jour déjà versé vaut l'ajustement SEUL —
		// jamais 10 min chronométrées + 45 min ajustées (3 300 000).
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 2_700_000,
		})
		// Le jour qu'aucune entrée ne portait est créé, pas ignoré.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_5_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_5_AOUT),
			dureeCumuleeMs: 1_800_000,
		})
		// 45 min + 30 min = 4 500 000 ms, jamais les 10 min chronométrées en plus.
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(4_500_000)
		expect(modifiee.statut).toBe('termine')

		// UN `journee:maj` par entrée écrite, dans l'ordre du tableau, et RIEN d'autre :
		// aucune transition, donc aucun `seance:statut-change` ; aucun intervalle
		// refermé, donc aucun `chrono:arrete`.
		expect(journal.map((entree) => entree.nom)).toEqual(['journee:maj', 'journee:maj'])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 2_700_000,
		})
		expect(journal[1]?.charge).toEqual({
			idSeance: seance.id,
			jour: cleJour(MATIN_5_AOUT),
			dureeCumuleeMs: 1_800_000,
		})
		// Chaque événement part APRÈS la persistance : au moment du premier, la journée
		// du 5 août — qui n'existait pas — est déjà dans le stockage.
		expect(journal[0]?.clesDejaEcrites).toContain(cleJournee(cleJour(MATIN_5_AOUT), seance.id))
	})

	it('modifier sans ajustementsMs : une seule ecriture, zero journee:maj', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Tableau vide **fourni**, et non omis : c'est ce que l'écran produit quand
		// L’artisane ne touche à aucun stepper. Aucune journée ne doit être réécrite — ni
		// remise à sa propre valeur, ni effacée.
		await service.modifier(seance.id, { quantite: 9, prixUnitaire: 12, ajustementsMs: [] })

		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations).toEqual([
			{
				operation: 'set',
				cle: cleSeance(seance.id),
				valeur: await service.seance(seance.id),
			},
		])
		expect(journal).toEqual([])
		// La journée déjà versée est intacte : ses 10 min ne sont ni réécrites ni
		// perdues, et le total de fabrication ne bouge pas.
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: DIX_MINUTES_MS,
		})
		expect((await service.detailSeance(seance.id))?.totalFabricationMs).toBe(DIX_MINUTES_MS)
	})

	it('modifier n altere pas un intervalle {type:autre} actif', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })
		// Un « Autre » tourne pendant que l’artisane édite une séance close.
		await service.demarrerAutre()
		const debutAutre = MATIN_4_AOUT + DIX_MINUTES_MS
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		const intervalleAvant = await service.intervalleActif()
		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Même persistance, service enveloppé : les clés RELUES sont l'instrument de
		// KR-023 — un intervalle qu'on ne lit pas est un intervalle qu'on ne peut pas
		// écraser. Les espions d'écriture ne diraient rien d'une lecture de trop.
		const clesLues: string[] = []
		const persistanceObservee: PersistanceFactice = {
			...persistance,
			get: <T>(cle: string): Promise<T | null> => {
				clesLues.push(cle)
				return persistance.get<T>(cle)
			},
		}
		const serviceEditeur = creerSeanceService({
			persistance: persistanceObservee,
			bus,
			maintenant: horloge.maintenant,
		})

		await serviceEditeur.modifier(seance.id, {
			quantite: 4,
			prixUnitaire: 30,
			ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 3_600_000 }],
		})

		// KR-023 (famille KR-011) : l'intervalle « Autre » n'est ni flushé, ni effacé,
		// ni même relu pour être réécrit. Son temps court toujours sur la même borne.
		expect(clesLues).toEqual([cleSeance(seance.id)])
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: debutAutre,
		})
		expect(await service.intervalleActif()).toEqual(intervalleAvant)

		// Aucune clé `chrono/*` dans la transaction non plus, ni en écriture ni en
		// effacement — et aucun `chrono:arrete` : éditer une séance close n'arrête
		// aucun chronomètre.
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(operations.map((operation) => operation.cle)).toEqual([
			cleJournee(cleJour(MATIN_4_AOUT), seance.id),
			cleSeance(seance.id),
		])
		expect(journal.map((entree) => entree.nom)).toEqual(['journee:maj'])
	})

	it('modifier n altere pas chrono/seance-courante d une autre seance', async () => {
		const { persistance, horloge, service } = monter(MATIN_4_AOUT)
		// La carte de l'Accueil montre une séance en pause…
		const seanceDeLAccueil = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seanceDeLAccueil.id)

		// … pendant qu'une AUTRE séance, déjà close, est éditée.
		const close = await ensemencer(persistance, 'hors-accueil', 'termine', {
			quantite: 1,
			prixUnitaire: 40,
		})
		await service.modifier(close.id, { quantite: 6, prixUnitaire: 18 })

		// Le pointeur vise toujours la séance de la carte : éditer une séance close
		// ne fait pas disparaître l'Accueil de l’artisane (famille KR-011).
		expect(
			await persistance.get<PointeurSeanceCourante>(cleSeanceCourante()),
		).toEqual<PointeurSeanceCourante>({ idSeance: seanceDeLAccueil.id })
		expect((await service.seanceCourante())?.id).toBe(seanceDeLAccueil.id)
		expect((await service.seance(close.id))?.quantite).toBe(6)
	})

	it('deux appels modifier sans attendre le premier serialisent, aucun n est rejete', async () => {
		const { persistance, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencer(persistance, 'seance-close', 'termine', {
			quantite: 2,
			prixUnitaire: 28,
		})
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Deux déclenchements dans le même tick. Contrairement à `terminer`, `modifier`
		// ne franchit aucune transition : le second n'a rien à refuser. La file
		// sérialisante les met bout à bout, et le dernier écrit gagne.
		const premier = service.modifier(seance.id, {
			quantite: 3,
			prixUnitaire: 30,
			ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 600_000 }],
		})
		const second = service.modifier(seance.id, {
			quantite: 7,
			prixUnitaire: 45,
			ajustementsMs: [{ jour: cleJour(MATIN_4_AOUT), dureeCumuleeMs: 1_200_000 }],
		})

		await expect(premier).resolves.toMatchObject({
			statut: 'termine',
			quantite: 3,
			prixUnitaire: 30,
		})
		await expect(second).resolves.toMatchObject({
			statut: 'termine',
			quantite: 7,
			prixUnitaire: 45,
		})

		// Deux transactions distinctes, jamais entrelacées, et l'état final est celui
		// du second appel — de bout en bout, séance comme journée.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 2)
		expect(await service.seance(seance.id)).toEqual<Seance>({
			...seance,
			quantite: 7,
			prixUnitaire: 45,
		})
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), seance.id)),
		).toEqual<EntreeJournee>({
			idSeance: seance.id,
			jour: cleJour(MATIN_4_AOUT),
			dureeCumuleeMs: 1_200_000,
		})
	})
})

/**
 * Retrait d'une séance — archiver (CA-FIN-8) et supprimer (CA-FIN-9), itération 5.
 *
 * Trois propriétés se prouvent ici et nulle part ailleurs : la précondition
 * d'archivage relue dans la section critique (rien n'est écrit quand elle refuse),
 * la cascade de suppression (les journées partent, le temps « Autre » reste —
 * KR-014/KR-012), et l'innocuité d'`archiver` vis-à-vis du chronomètre, assertée
 * sur les clés **lues** et non seulement écrites (KR-011/KR-023) : une clé qu'on ne
 * lit pas est une clé qu'on ne peut pas écraser.
 *
 * Ce que ce bloc ne porte **plus** depuis l'itération 4 de `production` :
 * l'élargissement de `supprimer` à tous les statuts et la purge de `chrono/*` qui
 * l'accompagne (CA-LST-3, KR-025). Ils vivent dans `suppressionSeance.test.ts` —
 * les tests ci-dessous continuent d'éprouver `termine` et `archive`, dont le
 * comportement n'a pas bougé d'un bit.
 */
describe('SeanceService — archiver et supprimer, retrait d une seance (CA-FIN-8, CA-FIN-9)', () => {
	/** Une séance posée telle quelle dans le stockage, dans le statut voulu. */
	async function ensemencerSeance(
		persistance: PersistanceFactice,
		id: string,
		statut: StatutSeance,
	): Promise<Seance> {
		const close = statut === 'termine' || statut === 'archive'
		const seance: Seance = {
			id,
			reference: 'mobile forêt',
			statut,
			quantite: close ? 3 : null,
			prixUnitaire: close ? 28 : null,
			creeeLe: MATIN_4_AOUT,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeance(id), valeur: seance },
		])
		return seance
	}

	async function ensemencerJournee(
		persistance: PersistanceFactice,
		idSeance: string,
		instantDuJour: number,
		dureeCumuleeMs: number,
	): Promise<EntreeJournee> {
		const entree: EntreeJournee = { idSeance, jour: cleJour(instantDuJour), dureeCumuleeMs }
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleJournee(entree.jour, idSeance), valeur: entree },
		])
		return entree
	}

	async function ensemencerAutre(
		persistance: PersistanceFactice,
		id: string,
		instantDebut: number,
		dureeMs: number,
		idSeanceLiee: string | null,
	): Promise<EntreeAutre> {
		const entree: EntreeAutre = {
			id,
			debut: instantDebut,
			fin: instantDebut + dureeMs,
			idSeanceLiee,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleAutre(cleJour(instantDebut), id), valeur: entree },
		])
		return entree
	}

	/**
	 * Les statuts refusés sont **dérivés** du registre, jamais recopiés : seul
	 * `termine` s'archive (spec consolidée § 1.3, l.53), et un sixième statut
	 * entrerait ici tout seul. `archive` en fait partie — archiver deux fois n'est
	 * pas une transition que la spec porte.
	 */
	const STATUTS_NON_ARCHIVABLES = STATUTS.filter((statut) => statut !== 'termine')

	it.each(STATUTS_NON_ARCHIVABLES)(
		'archiver() sur une seance de statut %s leve, sans rien ecrire',
		async (statut) => {
			const { persistance, bus, service } = monter(MATIN_4_AOUT)
			const seance = await ensemencerSeance(persistance, 'seance-a-retirer', statut)
			const journal = brancherJournal(bus, persistance)
			const stockageAvant = persistance.instantane()
			const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

			// Le refus vient du registre lui-même (`TRANSITIONS`, épinglé dans la table
			// dorée), pas d'une garde recopiée dans la bascule : le message le dit.
			await expect(service.archiver(seance.id)).rejects.toThrow(
				/transition interdite.*« archiver »/,
			)

			expect(persistance.instantane()).toEqual(stockageAvant)
			expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel)
			expect(journal).toEqual([])
		},
	)

	it('archiver() sur une seance inconnue leve, sans rien ecrire', async () => {
		const { persistance, bus, service } = monter(MATIN_4_AOUT)
		const journal = brancherJournal(bus, persistance)

		// Référence pendante : exposée à voix haute, jamais réparée en silence.
		await expect(service.archiver('jamais-existe')).rejects.toThrow(/séance inconnue/)

		expect(persistance.instantane()).toEqual({})
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(journal).toEqual([])
	})

	it('archiver() passe la seance en archive en une transaction, et l annonce apres la persistance', async () => {
		const { persistance, bus, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencerSeance(persistance, 'seance-close', 'termine')
		const journee = await ensemencerJournee(
			persistance,
			seance.id,
			MATIN_4_AOUT,
			DIX_MINUTES_MS,
		)
		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Le statut tel qu'il est DANS le stockage au moment où l'événement part : un
		// auditeur qui relit doit y trouver ce que l'événement annonce.
		const statutsVusALEmission: unknown[] = []
		bus.souscrire('seance:statut-change', () => {
			statutsVusALEmission.push(
				(persistance.instantane()[cleSeance(seance.id)] as Seance).statut,
			)
		})

		const archivee = await service.archiver(seance.id)

		// UNE transaction, UNE opération : rien d'autre que la séance ne change.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'set', cle: cleSeance(seance.id), valeur: archivee },
		])

		// Seul le statut bouge : référence, quantité, prix et horodatage de création
		// viennent de la séance lue. Archiver ne perd aucune donnée — c'est ce qui le
		// distingue de supprimer, et pourquoi son dialogue n'est pas destructif.
		expect(archivee).toEqual<Seance>({ ...seance, statut: 'archive' })
		expect(await service.seance(seance.id)).toEqual<Seance>(archivee)

		// La journée de travail reste : les rapports périodiques et les moyennes par
		// référence continuent de compter la séance (spec consolidée § 1.5, l.85).
		expect(
			await persistance.get<EntreeJournee>(cleJournee(journee.jour, seance.id)),
		).toEqual<EntreeJournee>(journee)

		// Un seul événement, déjà existant : `seance:statut-change`, jamais un
		// `seance:archivee` nouveau (plan it5 § 4).
		expect(journal.map((entree) => entree.nom)).toEqual(['seance:statut-change'])
		expect(journal[0]?.charge).toEqual({
			idSeance: seance.id,
			avant: 'termine',
			apres: 'archive',
		})
		expect(statutsVusALEmission).toEqual(['archive'])
	})

	// Il n'y a plus de « statut non supprimable » : la garde `termine | archive` est
	// retirée à l'itération 4 de `production` (CA-LST-3, KR-025), et l'élargissement
	// s'éprouve dans `suppressionSeance.test.ts` — statut par statut, purge de
	// `chrono/*` comprise. Ce qui reste ici est le comportement `termine`/`archive`,
	// inchangé, et c'est bien la question posée : rien n'a bougé pour eux.

	it('supprimer() accepte une seance archivee comme une seance terminee', async () => {
		const { persistance, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencerSeance(persistance, 'seance-archivee', 'archive')
		await ensemencerJournee(persistance, seance.id, MATIN_4_AOUT, DIX_MINUTES_MS)

		await expect(service.supprimer(seance.id)).resolves.toBeUndefined()
		expect(persistance.instantane()).toEqual({})
	})

	it('supprimer() efface la seance et ses journees en une transaction, sans emettre le moindre evenement', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		// Une vraie séance close, chronomètre compris : la clôture a déjà libéré
		// l'Accueil et l'intervalle, il ne reste que la séance et sa journée.
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		const rendu = await service.supprimer(seance.id)

		expect(rendu).toBeUndefined()
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		// L'ancre `seance/<id>` part **en dernier** : tant qu'elle est là, ses journées
		// sont atteignables. Une suppression ratée ne laisse pas de moitié.
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'remove', cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id) },
			{ operation: 'remove', cle: cleSeance(seance.id) },
		])

		expect(persistance.instantane()).toEqual({})
		expect(await service.seance(seance.id)).toBeNull()
		expect(await service.detailSeance(seance.id)).toBeNull()

		// Aucun événement : `seance:supprimee` n'a aucun consommateur, et un
		// `seance:statut-change` serait faux — il n'y a plus de statut du tout
		// (plan it5 § 8, désaccord 10).
		expect(journal).toEqual([])

		// Second appel : la référence est orpheline, et elle est exposée telle quelle.
		await expect(service.supprimer(seance.id)).rejects.toThrow(/séance inconnue/)
	})

	it('supprimer() delie idSeanceLiee sur les entrees Autre liees, ne les efface jamais', async () => {
		const { persistance, bus, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencerSeance(persistance, 'seance-close', 'termine')
		const journee = await ensemencerJournee(
			persistance,
			seance.id,
			MATIN_4_AOUT,
			DIX_MINUTES_MS,
		)
		// Deux interruptions rattachées à la séance supprimée, sur deux jours…
		const liee4Aout = await ensemencerAutre(
			persistance,
			'autre-du-4',
			MATIN_4_AOUT,
			CINQ_MINUTES_MS,
			seance.id,
		)
		const liee5Aout = await ensemencerAutre(
			persistance,
			'autre-du-5',
			MATIN_5_AOUT,
			VINGT_CINQ_MINUTES_MS,
			seance.id,
		)
		// … une rattachée à une AUTRE séance, et une autonome : ni l'une ni l'autre
		// ne doit bouger d'un bit.
		const dUneAutreSeance = await ensemencerAutre(
			persistance,
			'autre-voisin',
			MATIN_4_AOUT,
			CINQ_MINUTES_MS,
			'une-autre-seance',
		)
		const autonome = await ensemencerAutre(
			persistance,
			'autre-autonome',
			MATIN_4_AOUT,
			CINQ_MINUTES_MS,
			null,
		)
		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(seance.id)

		// KR-014 — l'assertion qui compte : les deux entrées liées existent TOUJOURS,
		// à la milliseconde près, seul leur rattachement a disparu. Spec consolidée
		// § 1.4, l.64 : une interruption « compte dans les statistiques de la période
		// dans tous les cas ».
		expect(
			await persistance.get<EntreeAutre>(cleAutre(cleJour(MATIN_4_AOUT), liee4Aout.id)),
		).toEqual<EntreeAutre>({ ...liee4Aout, idSeanceLiee: null })
		expect(
			await persistance.get<EntreeAutre>(cleAutre(cleJour(MATIN_5_AOUT), liee5Aout.id)),
		).toEqual<EntreeAutre>({ ...liee5Aout, idSeanceLiee: null })

		// Les deux autres n'ont pas été touchées — délier n'est pas « remettre tout le
		// monde à null ».
		expect(
			await persistance.get<EntreeAutre>(cleAutre(cleJour(MATIN_4_AOUT), dUneAutreSeance.id)),
		).toEqual<EntreeAutre>(dUneAutreSeance)
		expect(
			await persistance.get<EntreeAutre>(cleAutre(cleJour(MATIN_4_AOUT), autonome.id)),
		).toEqual<EntreeAutre>(autonome)
		// Quatre entrées avant, quatre entrées après : aucune n'a été effacée.
		expect(await persistance.keys(PREFIXE_AUTRE)).toHaveLength(4)

		// Ordre de la transaction : délestage → journées → séance en dernier.
		expect(
			operationsDeLAppel(persistance, rangAppel).map((operation) => [
				operation.operation,
				operation.cle,
			]),
		).toEqual([
			['set', cleAutre(cleJour(MATIN_4_AOUT), liee4Aout.id)],
			['set', cleAutre(cleJour(MATIN_5_AOUT), liee5Aout.id)],
			['remove', cleJournee(journee.jour, seance.id)],
			['remove', cleSeance(seance.id)],
		])
		expect(journal).toEqual([])
	})

	it('supprimer() efface les journees de cette seance, jamais celles d une seance dont l id la prefixe', async () => {
		const { persistance, service } = monter(MATIN_4_AOUT)
		// KR-012 — `a1` préfixe `a12` : un filtre par sous-chaîne (`cle.includes`)
		// emporterait les journées de la voisine sans une ligne d'erreur nulle part.
		// Les identifiants réels sont un instant en base 36 plus un suffixe aléatoire,
		// donc rien n'interdit ce préfixe.
		const cible = await ensemencerSeance(persistance, 'a1', 'termine')
		const voisine = await ensemencerSeance(persistance, 'a12', 'termine')
		await ensemencerJournee(persistance, cible.id, MATIN_4_AOUT, DIX_MINUTES_MS)
		await ensemencerJournee(persistance, cible.id, MATIN_5_AOUT, CINQ_MINUTES_MS)
		const journeeVoisine4 = await ensemencerJournee(
			persistance,
			voisine.id,
			MATIN_4_AOUT,
			VINGT_CINQ_MINUTES_MS,
		)
		const journeeVoisine5 = await ensemencerJournee(
			persistance,
			voisine.id,
			MATIN_5_AOUT,
			DIX_MINUTES_MS,
		)

		await service.supprimer(cible.id)

		// Les deux journées de `a1` sont parties, les deux de `a12` sont intactes.
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([
			cleJournee(cleJour(MATIN_4_AOUT), voisine.id),
			cleJournee(cleJour(MATIN_5_AOUT), voisine.id),
		])
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_4_AOUT), voisine.id)),
		).toEqual<EntreeJournee>(journeeVoisine4)
		expect(
			await persistance.get<EntreeJournee>(cleJournee(cleJour(MATIN_5_AOUT), voisine.id)),
		).toEqual<EntreeJournee>(journeeVoisine5)

		// Et la séance voisine elle-même : `seance/a1` seule a disparu.
		expect(await persistance.keys(PREFIXE_SEANCE)).toEqual([cleSeance(voisine.id)])
		expect((await service.detailSeance(voisine.id))?.totalFabricationMs).toBe(
			VINGT_CINQ_MINUTES_MS + DIX_MINUTES_MS,
		)
	})

	/**
	 * Resserré sur `archiver` **seul** à l'itération 4 de `production` : `supprimer`
	 * a cessé de partager cette propriété le jour où CA-LST-3 lui a ouvert tous les
	 * statuts (KR-025). Elle ne s'est pas relâchée, elle s'est scindée — la purge de
	 * `chrono/*` par la séance visée, et la non-purge de tout le reste, se prouvent
	 * cas par cas dans `suppressionSeance.test.ts`. Les fusionner ici ferait lire
	 * l'élargissement comme un assouplissement de KR-011/KR-023.
	 */
	it('archiver() ne lit ni n ecrit aucune cle chrono/*', async () => {
		const { persistance, bus, horloge, service } = monter(MATIN_4_AOUT)
		// Le décor : la carte de l'Accueil montre une séance en pause, un chronomètre
		// « Autre » tourne, et une entrée « Autre » close traîne dans le stockage.
		const seanceDeLAccueil = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seanceDeLAccueil.id)
		await service.demarrerAutre()
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.arreterAutre()
		await service.demarrerAutre()
		horloge.avancerDe(VINGT_CINQ_MINUTES_MS)

		// … pendant que l’artisane archive une TOUTE AUTRE séance, déjà close.
		const close = await ensemencerSeance(persistance, 'hors-accueil', 'termine')
		await ensemencerJournee(persistance, close.id, MATIN_4_AOUT, DIX_MINUTES_MS)

		const intervalleAvant = await service.intervalleActif()
		const pointeurAvant = await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())
		const [cleAutreClose] = await persistance.keys(PREFIXE_AUTRE)
		const journal = brancherJournal(bus, persistance)

		// Même persistance, service enveloppé : les clés RELUES sont l'instrument de
		// KR-011/KR-023 — un intervalle qu'on ne lit pas est un intervalle qu'on ne
		// peut pas écraser. Les espions d'écriture ne diraient rien d'une lecture.
		const clesLues: string[] = []
		const prefixesEnumeres: string[] = []
		const persistanceObservee: PersistanceFactice = {
			...persistance,
			get: <T>(cle: string): Promise<T | null> => {
				clesLues.push(cle)
				return persistance.get<T>(cle)
			},
			keys: (prefixe: string): Promise<string[]> => {
				prefixesEnumeres.push(prefixe)
				return persistance.keys(prefixe)
			},
		}
		const serviceObserve = creerSeanceService({
			persistance: persistanceObservee,
			bus,
			maintenant: horloge.maintenant,
		})

		const rangArchiver = persistance.espions.ecrireAtomiquement.mock.calls.length
		await serviceObserve.archiver(close.id)

		// Archiver ne lit QUE la séance : ni intervalle, ni pointeur, ni balayage — et
		// la liste est exacte, pas un simple filtre.
		expect(clesLues).toEqual([cleSeance(close.id)])
		expect(prefixesEnumeres).toEqual([])
		expect(
			[...clesLues, ...prefixesEnumeres].filter((cle) => cle.startsWith('chrono/')),
		).toEqual([])
		expect(operationsDeLAppel(persistance, rangArchiver).map((op) => op.cle)).toEqual([
			cleSeance(close.id),
		])

		// Le chronomètre « Autre » court toujours sur la même borne, et la carte de
		// l'Accueil montre toujours sa séance : archiver une séance close ne touche à
		// aucun des deux (KR-011, famille KR-003/KR-010).
		expect(await service.intervalleActif()).toEqual(intervalleAvant)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: MATIN_4_AOUT + DIX_MINUTES_MS + CINQ_MINUTES_MS,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual(
			pointeurAvant,
		)
		expect((await service.seanceCourante())?.id).toBe(seanceDeLAccueil.id)
		// Ni l'entrée « Autre » close, ni la journée de la séance de l'Accueil.
		expect(await persistance.keys(PREFIXE_AUTRE)).toEqual([cleAutreClose])
		expect((await service.detailSeance(seanceDeLAccueil.id))?.totalFabricationMs).toBe(
			DIX_MINUTES_MS,
		)
		// Aucun `chrono:arrete` : archiver une séance n'arrête aucun chronomètre.
		expect(journal.map((entree) => entree.nom)).toEqual(['seance:statut-change'])
	})

	it('une suppression qui echoue ne perd ni la seance, ni ses journees, ni le lien d une entree Autre', async () => {
		const { persistance, service } = monter(MATIN_4_AOUT)
		const seance = await ensemencerSeance(persistance, 'seance-close', 'termine')
		await ensemencerJournee(persistance, seance.id, MATIN_4_AOUT, DIX_MINUTES_MS)
		await ensemencerAutre(persistance, 'autre-du-4', MATIN_4_AOUT, CINQ_MINUTES_MS, seance.id)
		const stockageAvant = persistance.instantane()

		// La panne vise l'ancre, traitée en dernier : tout le lot est déjà passé dans
		// le brouillon quand elle se déclenche. C'est le pire cas, et il ne laisse
		// rien derrière — ni journée effacée, ni entrée « Autre » à demi déliée.
		persistance.armerPanne(cleSeance(seance.id))
		await expect(service.supprimer(seance.id)).rejects.toThrow(/panne armee sur la cle/)

		expect(persistance.instantane()).toEqual(stockageAvant)
		expect((await service.seance(seance.id))?.statut).toBe('termine')
		expect(
			(await persistance.get<EntreeAutre>(cleAutre(cleJour(MATIN_4_AOUT), 'autre-du-4')))
				?.idSeanceLiee,
		).toBe(seance.id)
	})
})

/**
 * Contrat du bouchon partagé (`seanceServiceFactice.ts`, itération 6).
 *
 * Il est éprouvé ici, du côté du contrat qu'il imite. Un bouchon dont les
 * écritures résoudraient en silence rendrait vert n'importe quel test de feature
 * qui déclenche une écriture qu'il n'a pas prévue — le pire genre de vert.
 */
describe('seanceServiceFactice — bouchon partage de SeanceService', () => {
	it('les lectures rendent l etat de premier lancement, les ecritures levent', async () => {
		const bouchon = creerSeanceServiceFactice()

		expect(await bouchon.seanceCourante()).toBeNull()
		expect(await bouchon.intervalleActif()).toBeNull()
		expect(await bouchon.seance('peu importe')).toBeNull()
		expect(await bouchon.referencesFrequentes(3)).toEqual([])
		expect(await bouchon.cumulDuJour()).toEqual({
			jour: cleJour(0),
			totalMs: 0,
			autreImposeMs: null,
			autreEnCours: false,
		})

		await expect(bouchon.creerEtDemarrer('vache')).rejects.toThrow(/creerEtDemarrer/)
		await expect(bouchon.pauser('x')).rejects.toThrow(/pauser/)
		await expect(bouchon.reprendre('x')).rejects.toThrow(/reprendre/)
		await expect(bouchon.demarrerAutre()).rejects.toThrow(/demarrerAutre/)
		await expect(bouchon.arreterAutre()).rejects.toThrow(/arreterAutre/)
		await expect(bouchon.modifier('x', { quantite: 1, prixUnitaire: 28 })).rejects.toThrow(
			/modifier/,
		)
		await expect(bouchon.archiver('x')).rejects.toThrow(/archiver/)
		await expect(bouchon.supprimer('x')).rejects.toThrow(/supprimer/)
	})

	it('une surcharge remplace la methode visee, et elle seule', async () => {
		const bouchon = creerSeanceServiceFactice({
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: DIX_MINUTES_MS,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})

		expect(await bouchon.cumulDuJour()).toEqual({
			jour: cleJour(T0),
			totalMs: DIX_MINUTES_MS,
			autreImposeMs: null,
			autreEnCours: false,
		})
		// Les autres gardent leur défaut : une surcharge n'ouvre pas le bouchon entier.
		expect(await bouchon.seanceCourante()).toBeNull()
		await expect(bouchon.pauser('x')).rejects.toThrow(/pauser/)
	})
})

describe('EventBus — contrat', () => {
	it('souscrire rend la desinscription, et un auditeur retire ne recoit plus rien', async () => {
		const { bus, service } = monter()
		const recues: unknown[] = []
		const desinscrire = bus.souscrire('seance:creee', (charge) => recues.push(charge))

		const premiere = await service.creerEtDemarrer('vache')
		expect(recues).toHaveLength(1)

		// Pause entre les deux créations : sans elle, la seconde création absorberait
		// la première et émettrait aussi ses faits de pause — le compte de `recues`
		// resterait juste, mais pour une raison qui n'est pas celle qu'on mesure.
		await service.pauser(premiere.id)

		desinscrire()
		await service.creerEtDemarrer('mobile foret')
		expect(recues).toHaveLength(1)
	})

	it('un evenement ne reveille pas les auditeurs d un autre nom', () => {
		const bus = creerEventBus()
		const autres: unknown[] = []
		bus.souscrire('chrono:demarre', (charge) => autres.push(charge))

		bus.emettre('seance:creee', { idSeance: 'x', reference: 'vache', instant: T0 })

		expect(autres).toEqual([])
	})

	it('emettre sans aucun auditeur ne leve pas', () => {
		const bus = creerEventBus()
		expect(() =>
			bus.emettre('chrono:demarre', {
				cible: { type: 'autre', idSeanceLiee: null },
				debut: T0,
			}),
		).not.toThrow()
	})

	it('un auditeur qui se desinscrit pendant l emission ne fait pas sauter le suivant', () => {
		const bus = creerEventBus()
		const vus: string[] = []
		const desinscrire = bus.souscrire('chrono:demarre', () => {
			vus.push('premier')
			desinscrire()
		})
		bus.souscrire('chrono:demarre', () => vus.push('second'))

		bus.emettre('chrono:demarre', { cible: { type: 'autre', idSeanceLiee: null }, debut: T0 })

		expect(vus).toEqual(['premier', 'second'])
	})
})
