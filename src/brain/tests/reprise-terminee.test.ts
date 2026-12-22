import { creerEventBus } from '../EventBus'
import {
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
	PREFIXE_AUTRE,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import type { OperationAtomique } from '../PersistenceService'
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
 * Contrat de la **reprise d'une séance terminée** — itération 5 de `production`,
 * lot `contrat` (production-it5.plan.md §7), CA-LST-8 et CA-LST-9.
 *
 * La transition franchie ici est la **septième** de la spec consolidée § 1.3
 * (l.54, amendement ADD-01 daté sous le tableau) : « Terminé | Reprendre |
 * Démarré ». Elle est épinglée valeur par valeur dans `regles.golden.test.ts` ;
 * ce fichier-ci ne réépingle pas le registre, il prouve ce que la bascule EN FAIT
 * — les statuts des deux séances, le temps versé à la milliseconde, l'ordre des
 * écritures et celui des faits annoncés.
 *
 * Fichier séparé plutôt qu'un chapitre de plus dans `SeanceService.test.ts` (déjà
 * au-delà de 3 000 lignes), même précédent que `demarrageSeance.test.ts` à
 * l'itération 3.
 *
 * Aucune assertion ne dépend de l'horloge réelle : l'horloge est injectée et
 * pilotée à la main (CA-TEC-3, KR-002).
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

/**
 * Les valeurs exactes de la méthode QA de CA-LST-9 (`docs/Atelier - critères
 * d'acceptance.md`, l.106) : « Clôturer une séance à 12 unités / 28 €, la
 * reprendre […] : les valeurs restent 12 et 28. » Ce ne sont pas des nombres
 * décoratifs — c'est le couple que le critère nomme, et c'est lui qui doit
 * traverser la reprise intact.
 */
const QUANTITE_CLOTUREE = 12
const PRIX_UNITAIRE_CLOTURE = 28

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
 * Journalise tout ce qui passe sur le bus, dans l'ordre d'émission, avec l'état du
 * stockage AU MOMENT de l'émission : c'est ce qui prouve que les faits partent
 * après résolution de la persistance, et pas seulement dans le bon ordre entre eux.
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
function operationsDeLAppel(
	persistance: PersistanceFactice,
	rang: number,
): readonly OperationAtomique[] {
	return persistance.espions.ecrireAtomiquement.mock.calls[rang]?.[0] ?? []
}

/**
 * Une séance clôturée par le chemin réel du produit — `creerSansDemarrer` →
 * `demarrer` → `terminer` — et non par une écriture directe dans la persistance.
 *
 * Le détour compte : c'est `terminer` qui verse les dix minutes dans la journée,
 * efface l'intervalle et libère `chrono/seance-courante`. Une séance `termine`
 * fabriquée à la main partirait d'un stockage que le produit ne produit jamais, et
 * la reprise s'y jouerait trop facilement.
 */
async function seanceClotureeDeDixMinutes(
	service: ReturnType<typeof monter>['service'],
	horloge: ReturnType<typeof monter>['horloge'],
	reference: string,
): Promise<Seance> {
	const creee = await service.creerSansDemarrer(reference)
	await service.demarrer(creee.id)
	horloge.avancerDe(DIX_MINUTES_MS)
	return service.terminer(creee.id, {
		quantite: QUANTITE_CLOTUREE,
		prixUnitaire: PRIX_UNITAIRE_CLOTURE,
	})
}

describe('SeanceService — reprendre une seance terminee (CA-LST-8, 7e transition § 1.3 l.54)', () => {
	it('reprendre une seance terminee franchit la transition et absorbe une AUTRE seance active', async () => {
		const { persistance, bus, horloge, service } = monter()
		const jour = cleJour(T0)

		// C : clôturée à 12 unités / 28 €, dix minutes déjà versées dans sa journée.
		const c = await seanceClotureeDeDixMinutes(service, horloge, 'vache')
		expect(c.statut).toBe('termine')
		expect(await persistance.get(cleSeanceCourante())).toBeNull()

		// D : créée et démarrée cinq minutes plus tard — c'est elle qui tient
		// l'intervalle et le pointeur au moment de la reprise.
		horloge.avancerDe(CINQ_MINUTES_MS)
		const d = await service.creerEtDemarrer('mobile forêt')
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: d.id,
		})

		const journal = brancherJournal(bus, persistance)
		const rangAppel = persistance.espions.ecrireAtomiquement.mock.calls.length
		horloge.avancerDe(CINQ_MINUTES_MS)
		const instantReprise = T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS + CINQ_MINUTES_MS

		const reprise = await service.reprendre(c.id)

		// Critère #2 : C repart, D s'arrête. Les deux statuts, jamais l'un sans
		// l'autre — un bug qui démarrerait C sans absorber D laisserait deux séances
		// « en cours » sur l'appareil, ce que CA-LST-8 interdit explicitement.
		expect(reprise.statut).toBe('demarre')
		expect((await service.seance(c.id))?.statut).toBe('demarre')
		expect((await service.seance(d.id))?.statut).toBe('pause')

		// Le temps de D est VERSÉ, à la milliseconde : exactement les cinq minutes
		// qu'elle a tourné, ni la borne de la reprise ni un cumul arrondi.
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, d.id))).toEqual<EntreeJournee>(
			{
				idSeance: d.id,
				jour,
				dureeCumuleeMs: CINQ_MINUTES_MS,
			},
		)
		// La journée de C ne bouge PAS : une reprise ouvre un intervalle, elle n'en
		// ferme aucun. Les dix minutes de sa clôture restent seules et intactes.
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, c.id))).toEqual<EntreeJournee>(
			{
				idSeance: c.id,
				jour,
				dureeCumuleeMs: DIX_MINUTES_MS,
			},
		)
		expect(await persistance.keys(PREFIXE_JOURNEE)).toHaveLength(2)

		// Le pointeur suit C, et l'intervalle unique la vise à la borne exacte.
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: c.id,
		})
		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: c.id },
			debut: instantReprise,
		})

		// UNE seule transaction, ordre de KR-003 : journée absorbée → séance absorbée
		// → séance reprise → pointeur → intervalle **en dernier**.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(rangAppel + 1)
		expect(operationsDeLAppel(persistance, rangAppel).map((op) => op.cle)).toEqual([
			cleJournee(jour, d.id),
			cleSeance(d.id),
			cleSeance(c.id),
			cleSeanceCourante(),
			cleChronoIntervalleActif(),
		])
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// Ce qui s'arrête est annoncé avant ce qui commence, `chrono:arrete` avant
		// `chrono:demarre` — et chaque fait part APRÈS que la persistance a résolu.
		expect(journal.map((entree) => entree.nom)).toEqual([
			'journee:maj',
			'seance:statut-change',
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[1]?.charge).toEqual({ idSeance: d.id, avant: 'demarre', apres: 'pause' })
		expect(journal[2]?.charge).toEqual({ idSeance: c.id, avant: 'termine', apres: 'demarre' })
		expect(journal[4]?.charge).toEqual({
			cible: { type: 'seance', idSeance: c.id },
			debut: instantReprise,
		})
		for (const entree of journal) {
			expect(entree.clesDejaEcrites).toContain(cleChronoIntervalleActif())
			expect(entree.clesDejaEcrites).toContain(cleJournee(jour, d.id))
		}
	})

	it('reprendre une seance terminee arrete un chrono Autre en cours et verse son temps', async () => {
		// Critère #3 — l'inverse de KR-011 : `terminer` ne touche jamais un « Autre »
		// qui ne la vise pas, mais une bascule qui OUVRE un intervalle l'absorbe
		// toujours (spec consolidée § 1.3 : « démarrer ou reprendre l'un met
		// automatiquement en pause celui qui était actif », sans distinction de type).
		const { persistance, bus, horloge, service } = monter()
		const jour = cleJour(T0)

		const c = await seanceClotureeDeDixMinutes(service, horloge, 'vache')

		horloge.avancerDe(CINQ_MINUTES_MS)
		const debutAutre = T0 + DIX_MINUTES_MS + CINQ_MINUTES_MS
		await service.demarrerAutre()

		const journal = brancherJournal(bus, persistance)
		horloge.avancerDe(CINQ_MINUTES_MS)
		const instantReprise = debutAutre + CINQ_MINUTES_MS

		const reprise = await service.reprendre(c.id)

		expect(reprise.statut).toBe('demarre')

		// L'entrée « Autre » est close sur la borne d'ouverture de la reprise :
		// aucune milliseconde ne tombe entre le chronomètre qui s'arrête et celui qui
		// part, et l'écoulé fait exactement cinq minutes.
		const clesAutre = await persistance.keys(PREFIXE_AUTRE)
		expect(clesAutre).toHaveLength(1)
		const entreeAutre = await persistance.get<EntreeAutre>(clesAutre[0] ?? '')
		expect(entreeAutre?.debut).toBe(debutAutre)
		expect(entreeAutre?.fin).toBe(instantReprise)
		expect((entreeAutre?.fin ?? 0) - (entreeAutre?.debut ?? 0)).toBe(CINQ_MINUTES_MS)

		expect(await persistance.get<IntervalleActif>(cleChronoIntervalleActif())).toEqual({
			cible: { type: 'seance', idSeance: c.id },
			debut: instantReprise,
		})
		expect(await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())).toEqual({
			idSeance: c.id,
		})

		// Le temps « Autre » ne se déverse JAMAIS dans une journée de fabrication :
		// la journée de C reste à ses dix minutes de clôture.
		expect(await persistance.get<EntreeJournee>(cleJournee(jour, c.id))).toEqual<EntreeJournee>(
			{
				idSeance: c.id,
				jour,
				dureeCumuleeMs: DIX_MINUTES_MS,
			},
		)
		expect(await persistance.keys(PREFIXE_JOURNEE)).toHaveLength(1)

		// Aucun `journee:maj` : l'absorbé est un « Autre », rien n'y change de statut
		// et rien n'y est versé dans une journée de fabrication.
		expect(journal.map((entree) => entree.nom)).toEqual([
			'seance:statut-change',
			'chrono:arrete',
			'chrono:demarre',
		])
		expect(journal[0]?.charge).toEqual({ idSeance: c.id, avant: 'termine', apres: 'demarre' })
		expect(journal[1]?.charge).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: debutAutre,
			fin: instantReprise,
			jour: cleJour(debutAutre),
			dureeEcouleeMs: CINQ_MINUTES_MS,
		})
	})
})

describe('SeanceService — reprendre conserve la saisie de cloture (CA-LST-9)', () => {
	it('reprendre une seance terminee conserve quantite et prixUnitaire, a la valeur pres', async () => {
		const { persistance, horloge, service } = monter()

		const c = await seanceClotureeDeDixMinutes(service, horloge, 'vache')
		expect(c.quantite).toBe(QUANTITE_CLOTUREE)
		expect(c.prixUnitaire).toBe(PRIX_UNITAIRE_CLOTURE)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const reprise = await service.reprendre(c.id)

		// Les deux valeurs nommées par la méthode QA de CA-LST-9, une par une : 12 et
		// 28. `toBe` sur chacune plutôt qu'un seul `toEqual` — le message d'échec doit
		// dire LEQUEL des deux champs a été réinitialisé.
		expect(reprise.quantite).toBe(QUANTITE_CLOTUREE)
		expect(reprise.prixUnitaire).toBe(PRIX_UNITAIRE_CLOTURE)

		// Et rien d'autre non plus : `statut` est le SEUL champ que la reprise
		// réécrit. C'est le contrat `{ ...seanceLue, statut: apres }`, épinglé ici
		// plutôt que laissé à la bonne fortune du spread — un jour où la bascule
		// reconstruirait la séance champ par champ (comme le fait `creerEtDemarrer`),
		// `quantite`/`prixUnitaire` repartiraient à `null` sans qu'aucune assertion
		// de statut ne le voie.
		expect(reprise).toEqual({ ...c, statut: 'demarre' })

		// La même chose côté persistance : ce qui est rendu à l'appelant est ce qui
		// est écrit sur l'appareil, sinon la clôture suivante relirait autre chose.
		expect(await persistance.get<Seance>(cleSeance(c.id))).toEqual({
			...c,
			statut: 'demarre',
		})
	})

	it('la saisie survit a une reprise depuis pause tout autant que depuis termine', async () => {
		// Le pendant du cas d'origine : `reprendre` depuis `pause` ne touchait déjà
		// pas la saisie, et l'élargissement ne doit pas l'avoir introduit. Une séance
		// clôturée puis reprise puis mise en pause puis reprise de nouveau traverse
		// les DEUX statuts d'entrée du contrat avec les mêmes 12 / 28.
		const { horloge, service } = monter()

		const c = await seanceClotureeDeDixMinutes(service, horloge, 'vache')
		horloge.avancerDe(CINQ_MINUTES_MS)
		await service.reprendre(c.id)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const pausee = await service.pauser(c.id)
		expect(pausee.statut).toBe('pause')
		expect(pausee.quantite).toBe(QUANTITE_CLOTUREE)
		expect(pausee.prixUnitaire).toBe(PRIX_UNITAIRE_CLOTURE)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const seconde = await service.reprendre(c.id)
		expect(seconde.quantite).toBe(QUANTITE_CLOTUREE)
		expect(seconde.prixUnitaire).toBe(PRIX_UNITAIRE_CLOTURE)
		expect(seconde).toEqual({ ...c, statut: 'demarre' })
	})
})
