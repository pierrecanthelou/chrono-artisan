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
import {
	creerSeanceService,
	type EntreeAutre,
	type EntreeJournee,
	type IntervalleActif,
	type PointeurSeanceCourante,
	type Seance,
} from '../SeanceService'
import { cleJour, type Horloge } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * `supprimer()` élargie à tous les statuts — itération 4 de `production`
 * (CA-LST-3, KR-025).
 *
 * Fichier à part de `SeanceService.test.ts`, et pas par confort de rangement : ce
 * que ces tests prouvent est **l'inverse** de ce que prouve KR-011 / KR-023 là-bas.
 * Là-bas, une bascule ne touche à aucune clé `chrono/*` ; ici, elle DOIT toucher
 * celles qui visent la séance effacée, et elles seules. Deux règles opposées dans
 * un même `describe` se relisent mal, et la seconde finirait par être lue comme un
 * assouplissement de la première alors qu'elle en est le complément exact.
 *
 * Quatre propriétés se prouvent ici :
 *  · la purge est **conditionnelle et par clé** — le pointeur d'Accueil et
 *    l'intervalle actif ont chacun leur condition, jamais celle de l'autre ;
 *  · elle ne déborde **jamais** sur une autre séance, ni sur un « Autre » en cours ;
 *  · elle tient dans **une seule transaction**, ancre en dernier ;
 *  · l'écoulé de l'intervalle purgé est **abandonné**, jamais versé (désaccord 1).
 *
 * Aucune assertion ne dépend de l'horloge réelle : l'horloge est injectée et
 * pilotée à la main, comme partout ailleurs dans ce domaine (CA-TEC-3).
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

/**
 * 4 août 2026, 9 h — construit en heure **locale**, comme dans
 * `SeanceService.test.ts` : le rattachement d'une séance se fait au jour tel que
 * L’artisane le vit, et un horodatage absolu écrit à la main tomberait un jour de
 * l'autre côté de minuit selon le fuseau qui exécute les tests.
 */
const MATIN_4_AOUT = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const CINQ_MINUTES_MS = 5 * 60 * 1000
const DIX_MINUTES_MS = 10 * 60 * 1000

function monter(instantInitial = MATIN_4_AOUT) {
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

/** Les opérations d'écriture atomique du n-ième appel, pour asserter leur ordre. */
function operationsDeLAppel(persistance: PersistanceFactice, rang: number) {
	return persistance.espions.ecrireAtomiquement.mock.calls[rang]?.[0] ?? []
}

/** Journalise tout ce qui passe sur le bus — une suppression n'émet rien. */
function brancherJournal(bus: ReturnType<typeof creerEventBus>) {
	const journal: string[] = []
	const noter = (nom: string) => () => {
		journal.push(nom)
	}
	bus.souscrire('seance:creee', noter('seance:creee'))
	bus.souscrire('chrono:demarre', noter('chrono:demarre'))
	bus.souscrire('journee:maj', noter('journee:maj'))
	bus.souscrire('seance:statut-change', noter('seance:statut-change'))
	bus.souscrire('chrono:arrete', noter('chrono:arrete'))
	return journal
}

/** Les clés `chrono/*` touchées par la transaction, dans l'ordre du lot. */
function clesChronoDeLAppel(persistance: PersistanceFactice, rang: number): string[] {
	return operationsDeLAppel(persistance, rang)
		.map((operation) => operation.cle)
		.filter((cle) => cle.startsWith('chrono/'))
}

describe('SeanceService.supprimer — purge de chrono/* (CA-LST-3, KR-025)', () => {
	it('une seance close sans chrono actif n ecrit aucune cle chrono/*', async () => {
		const { persistance, bus, horloge, service } = monter()
		// Le décor complet d'une séance close : créée, chronométrée, terminée. La
		// clôture a déjà relâché l'Accueil et l'intervalle — il ne reste rien à purger.
		const seance = await service.creerEtDemarrer('mobile foret')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.terminer(seance.id, { quantite: 2, prixUnitaire: 28 })

		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(seance.id)

		// Le repli de KR-011/KR-023 tient toujours quand il n'y a rien à arrêter :
		// une suppression ne fabrique pas d'écriture `chrono/*` par principe.
		expect(clesChronoDeLAppel(persistance, rangAppel)).toEqual([])
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'remove', cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id) },
			{ operation: 'remove', cle: cleSeance(seance.id) },
		])
		expect(persistance.instantane()).toEqual({})
		expect(journal).toEqual([])
	})

	it('une seance demarree visee par les deux cles les voit partir, dans l ordre, en une transaction', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		// Le décor à l'instant du balayage : la séance tourne, la carte la montre.
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: seance.id,
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: seance.id },
			debut: MATIN_4_AOUT,
		})

		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(seance.id)

		// UNE transaction, jamais deux, et jamais un `set`/`remove` direct : une
		// séance effacée sans son intervalle laisserait un chronomètre qui tourne sur
		// une séance qui n'existe plus.
		expect(persistance.espions.ecrireAtomiquement.mock.calls).toHaveLength(rangAppel + 1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		// L'ordre du § 4 du plan, ancre en dernier — et aucune journée à effacer : la
		// séance n'a jamais été mise en pause, donc rien n'a jamais été versé.
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'remove', cle: cleSeanceCourante() },
			{ operation: 'remove', cle: cleChronoIntervalleActif() },
			{ operation: 'remove', cle: cleSeance(seance.id) },
		])

		expect(persistance.instantane()).toEqual({})
		expect(await service.seanceCourante()).toBeNull()
		expect(await service.intervalleActif()).toBeNull()
		// Aucun événement, `chrono:arrete` compris : il porte un écoulé versé dans un
		// jour, et il n'y en a pas ici (plan it4 § 8, désaccord 1).
		expect(journal).toEqual([])
	})

	it('une seance en pause pointee par l Accueil, pendant qu Autre tourne : le pointeur part, l intervalle reste', async () => {
		const { persistance, bus, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('mobile foret')
		horloge.avancerDe(DIX_MINUTES_MS)
		// `demarrerAutre` met la séance en pause au sens plein ET ouvre un intervalle
		// « Autre » : la carte montre toujours la séance, mais ce qui tourne n'est
		// plus elle.
		await service.demarrerAutre()
		horloge.avancerDe(CINQ_MINUTES_MS)

		const intervalleAvant = await service.intervalleActif()
		expect(intervalleAvant).toEqual<IntervalleActif>({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: MATIN_4_AOUT + DIX_MINUTES_MS,
		})

		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(seance.id)

		// Chaque clé sous SA condition : le pointeur vise la séance, l'intervalle non.
		// Les lier ferait perdre à l’artisane le temps « Autre » qu'elle est en train de
		// passer — même règle que KR-014 pour les entrées « Autre » déjà closes.
		expect(clesChronoDeLAppel(persistance, rangAppel)).toEqual([cleSeanceCourante()])
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'remove', cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id) },
			{ operation: 'remove', cle: cleSeanceCourante() },
			{ operation: 'remove', cle: cleSeance(seance.id) },
		])

		// Le chronomètre « Autre » court toujours sur la même borne, à la milliseconde.
		expect(await service.intervalleActif()).toEqual(intervalleAvant)
		expect(await persistance.get(cleSeanceCourante())).toBeNull()
		expect(await service.seanceCourante()).toBeNull()
		expect(journal).toEqual([])
	})

	it('supprimer une seance n altere jamais les cles chrono/* d une AUTRE seance', async () => {
		const { persistance, bus, horloge, service } = monter()
		// La carte de l'Accueil montre une séance qui tourne…
		const seanceDeLAccueil = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		// … pendant que l’artisane balaie une TOUTE AUTRE séance, en pause, jamais pointée.
		const autre: Seance = {
			id: 'hors-accueil',
			reference: 'renard',
			statut: 'pause',
			quantite: null,
			prixUnitaire: null,
			creeeLe: MATIN_4_AOUT,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleSeance(autre.id), valeur: autre },
			{
				operation: 'set',
				cle: cleJournee(cleJour(MATIN_4_AOUT), autre.id),
				valeur: {
					idSeance: autre.id,
					jour: cleJour(MATIN_4_AOUT),
					dureeCumuleeMs: CINQ_MINUTES_MS,
				} satisfies EntreeJournee,
			},
		])

		const pointeurAvant = await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())
		const intervalleAvant = await service.intervalleActif()
		const journal = brancherJournal(bus)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(autre.id)

		// Aucune clé `chrono/*` dans la transaction : les deux visent quelqu'un
		// d'autre (famille KR-011/KR-023, plan §8 désaccord 9).
		expect(clesChronoDeLAppel(persistance, rangAppel)).toEqual([])
		expect(operationsDeLAppel(persistance, rangAppel)).toEqual([
			{ operation: 'remove', cle: cleJournee(cleJour(MATIN_4_AOUT), autre.id) },
			{ operation: 'remove', cle: cleSeance(autre.id) },
		])

		// La carte de l'Accueil et le chronomètre qui tourne sont exactement où ils
		// étaient : supprimer une ligne de la liste ne fait pas disparaître l'Accueil.
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual(
			pointeurAvant,
		)
		expect((await service.seanceCourante())?.id).toBe(seanceDeLAccueil.id)
		expect(await service.intervalleActif()).toEqual(intervalleAvant)
		expect(await persistance.keys(PREFIXE_SEANCE)).toEqual([cleSeance(seanceDeLAccueil.id)])
		expect(journal).toEqual([])
	})

	it('l ecoule de l intervalle purge n est jamais verse dans une journee', async () => {
		const { persistance, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('mobile foret')
		horloge.avancerDe(DIX_MINUTES_MS)
		// Une pause pour qu'une journée EXISTE déjà : sans elle, « aucune journée
		// écrite » serait vrai par accident plutôt que par décision.
		await service.pauser(seance.id)
		await service.reprendre(seance.id)
		horloge.avancerDe(CINQ_MINUTES_MS)

		const journeeAvant = await persistance.get<EntreeJournee>(
			cleJournee(cleJour(MATIN_4_AOUT), seance.id),
		)
		expect(journeeAvant?.dureeCumuleeMs).toBe(DIX_MINUTES_MS)

		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length
		await service.supprimer(seance.id)

		// Les cinq minutes en cours ne sont versées nulle part : la journée qui les
		// recevrait est effacée deux opérations plus loin, dans la même transaction
		// (plan it4 § 8, désaccord 1). Aucun `set` sur `journee/`, ni sur cette
		// journée-ci ni sur une journée neuve.
		const operations = operationsDeLAppel(persistance, rangAppel)
		expect(
			operations.filter(
				(operation) =>
					operation.operation === 'set' && operation.cle.startsWith('journee/'),
			),
		).toEqual([])
		expect(operations).toEqual([
			{ operation: 'remove', cle: cleJournee(cleJour(MATIN_4_AOUT), seance.id) },
			{ operation: 'remove', cle: cleSeanceCourante() },
			{ operation: 'remove', cle: cleChronoIntervalleActif() },
			{ operation: 'remove', cle: cleSeance(seance.id) },
		])
		// Et rien ne subsiste : ni journée orpheline, ni cumul reporté ailleurs.
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])
		expect(persistance.instantane()).toEqual({})
	})

	it('une seance nouveau, jamais demarree, se supprime aussi', async () => {
		const { persistance, service } = monter()
		// Le cas qui motive l'élargissement : une séance créée par erreur, qu'aucune
		// clôture ne peut atteindre (CA-FIN-3 exige un prix strictement positif).
		const seance = await service.creerSansDemarrer('renard')

		await expect(service.supprimer(seance.id)).resolves.toBeUndefined()
		expect(persistance.instantane()).toEqual({})
		// Second appel : la référence est orpheline, et elle est exposée telle quelle.
		await expect(service.supprimer(seance.id)).rejects.toThrow(/séance inconnue/)
	})

	it('une entree Autre liee a une seance demarree est deliee, jamais effacee (KR-014)', async () => {
		const { persistance, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)

		// Une interruption déjà close, rattachée à la séance qui tourne encore.
		const liee: EntreeAutre = {
			id: 'autre-du-4',
			debut: MATIN_4_AOUT - CINQ_MINUTES_MS,
			fin: MATIN_4_AOUT,
			idSeanceLiee: seance.id,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleAutre(cleJour(liee.debut), liee.id), valeur: liee },
		])
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length

		await service.supprimer(seance.id)

		// Le délestage garde sa place en TÊTE du lot, statut actif ou non : c'est la
		// non-régression de KR-014 sur les statuts nouvellement acceptés.
		expect(
			operationsDeLAppel(persistance, rangAppel).map((operation) => [
				operation.operation,
				operation.cle,
			]),
		).toEqual([
			['set', cleAutre(cleJour(liee.debut), liee.id)],
			['remove', cleSeanceCourante()],
			['remove', cleChronoIntervalleActif()],
			['remove', cleSeance(seance.id)],
		])
		expect(
			await persistance.get<EntreeAutre>(cleAutre(cleJour(liee.debut), liee.id)),
		).toEqual<EntreeAutre>({ ...liee, idSeanceLiee: null })
		expect(await persistance.keys(PREFIXE_AUTRE)).toHaveLength(1)
	})

	it('une suppression qui echoue laisse le chronometre exactement ou il etait', async () => {
		const { persistance, horloge, service } = monter()
		const seance = await service.creerEtDemarrer('mobile foret')
		horloge.avancerDe(DIX_MINUTES_MS)
		const stockageAvant = persistance.instantane()

		// La panne vise l'ancre, traitée en dernier : tout le lot est déjà dans le
		// brouillon quand elle se déclenche. Le pire cas — et il ne laisse ni séance
		// sans chronomètre, ni chronomètre sans séance.
		persistance.armerPanne(cleSeance(seance.id))
		await expect(service.supprimer(seance.id)).rejects.toThrow(/panne armee sur la cle/)

		expect(persistance.instantane()).toEqual(stockageAvant)
		expect((await service.seanceCourante())?.id).toBe(seance.id)
		expect(await service.intervalleActif()).toEqual<IntervalleActif>({
			cible: { type: 'seance', idSeance: seance.id },
			debut: MATIN_4_AOUT,
		})
	})
})
