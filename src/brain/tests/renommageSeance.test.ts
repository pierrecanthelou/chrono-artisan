import { creerEventBus, type EventBus } from '../EventBus'
import { brancherCatalogueSurCloture } from '../modele/brancherCatalogueSurCloture'
import { creerModeleService, type ModeleService } from '../ModeleService'
import {
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import { creerSeanceService, type Seance, type SeanceService } from '../SeanceService'
import { cleJour } from '../utils/temps'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Contrat de `SeanceService.renommer` — itération 6 de `cloture` (CA-FIN-10).
 *
 * Ce fichier prouve la **forme** du contrat et ses cas d'échec, pas un écran :
 * quels statuts se renomment, ce qui est écrit (une opération, une clé), ce qui ne
 * l'est jamais (`chrono/*`, `journee/*`, aucun événement, aucune horloge), et ce
 * que le nouveau nom devient côté catalogue à la clôture suivante (KR-030).
 *
 * Statuts admis et refusés écrits **en littéral** depuis CA-FIN-10 (doc de
 * critères, l.100), jamais lus dans `RENOMMABLE_PAR_STATUT` : un test qui itérerait
 * sur le registre suivrait le code au lieu de le contrôler. Le registre lui-même
 * est épinglé dans `regles.golden.test.ts`.
 *
 * Services et bus **réels** ; seule la persistance est un bouchon. Horloge
 * **injectée** et espionnée (KR-002) : aucune assertion ne dépend du temps mural.
 */

const MARDI_4_AOUT_9H = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const UNE_MINUTE_MS = 60 * 1000
const CINQ_MINUTES_MS = 5 * UNE_MINUTE_MS
const DIX_MINUTES_MS = 10 * UNE_MINUTE_MS
const TRENTE_MINUTES_MS = 30 * UNE_MINUTE_MS

const ID_SEMEE = 'seance-semee'

type Banc = {
	readonly bus: EventBus
	readonly persistance: PersistanceFactice
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
	/** L'horloge injectée, espionnée : un renommage ne doit jamais la lire. */
	readonly maintenant: jest.Mock<number, []>
	readonly avancerDe: (dureeMs: number) => void
}

function creerBanc(donneesInitiales: Readonly<Record<string, unknown>> = {}): Banc {
	let instant = MARDI_4_AOUT_9H
	const maintenant = jest.fn<number, []>(() => instant)
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const bus = creerEventBus()
	const seanceService = creerSeanceService({ persistance, bus, maintenant })
	const modeleService = creerModeleService({ persistance, maintenant, seances: seanceService })
	return {
		bus,
		persistance,
		seanceService,
		modeleService,
		maintenant,
		avancerDe: (dureeMs) => {
			instant += dureeMs
		},
	}
}

/**
 * Une séance posée directement dans la persistance, mal nommée, dans le statut
 * voulu. Quantité et prix **renseignés** pour tous les statuts : c'est ce qui rend
 * observable qu'un renommage les reprend tels quels — des `null` réécrits en
 * `null` ne prouveraient rien.
 */
function seanceSemee(statut: StatutSeance): Seance {
	return {
		id: ID_SEMEE,
		reference: 'Vahce',
		statut,
		quantite: 3,
		prixUnitaire: 28,
		creeeLe: MARDI_4_AOUT_9H,
	}
}

/** Remet à zéro les espions d'écriture : la mise en place en a déclenché. */
function effacerEspionsEcriture(persistance: PersistanceFactice): void {
	persistance.espions.ecrireAtomiquement.mockClear()
	persistance.espions.set.mockClear()
	persistance.espions.remove.mockClear()
}

function expectAucuneEcriture(persistance: PersistanceFactice): void {
	expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	expect(persistance.espions.set).not.toHaveBeenCalled()
	expect(persistance.espions.remove).not.toHaveBeenCalled()
}

describe('SeanceService.renommer — statuts admis (CA-FIN-10)', () => {
	it.each<StatutSeance>(['nouveau', 'demarre', 'pause'])(
		'renommer par statut admis — %s : nom nettoye, reste de la seance identique, une seule ecriture',
		async (statut) => {
			const avant = seanceSemee(statut)
			const { persistance, seanceService } = creerBanc({ [cleSeance(ID_SEMEE)]: avant })

			await seanceService.renommer(ID_SEMEE, '  Vache  ')

			// La séance entière, pas le seul nom : id, statut, quantité, prix et date
			// de création sont repris de la lecture, à l'identique.
			const attendue: Seance = { ...avant, reference: 'Vache' }
			expect(persistance.instantane()[cleSeance(ID_SEMEE)]).toEqual(attendue)

			// Une transaction, une opération, une clé.
			expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
			expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
				{ operation: 'set', cle: cleSeance(ID_SEMEE), valeur: attendue },
			])
			expect(persistance.espions.set).not.toHaveBeenCalled()
			expect(persistance.espions.remove).not.toHaveBeenCalled()
		},
	)
})

describe('SeanceService.renommer — refus sans ecriture (CA-FIN-10, CA-FRM-1, KR-080)', () => {
	it.each<StatutSeance>(['termine', 'archive'])(
		'renommer refuse termine archive vide inconnue — statut %s refuse, rien ecrit',
		async (statut) => {
			const { persistance, seanceService } = creerBanc({
				[cleSeance(ID_SEMEE)]: seanceSemee(statut),
			})
			const avant = persistance.instantane()

			await expect(seanceService.renommer(ID_SEMEE, 'Vache')).rejects.toThrow(`« ${statut} »`)

			expectAucuneEcriture(persistance)
			expect(persistance.instantane()).toEqual(avant)
		},
	)

	it.each(['', '   ', '\t \n'])(
		'renommer refuse termine archive vide inconnue — nom vide %j refuse avant toute lecture',
		async (nomVide) => {
			const { persistance, seanceService } = creerBanc({
				[cleSeance(ID_SEMEE)]: seanceSemee('demarre'),
			})
			const avant = persistance.instantane()
			const lecture = jest.spyOn(persistance, 'get')
			const enumeration = jest.spyOn(persistance, 'keys')

			await expect(seanceService.renommer(ID_SEMEE, nomVide)).rejects.toThrow('nom non vide')

			// Refusé sur la saisie seule : la séance n'a même pas été lue.
			expect(lecture).not.toHaveBeenCalled()
			expect(enumeration).not.toHaveBeenCalled()
			expectAucuneEcriture(persistance)
			expect(persistance.instantane()).toEqual(avant)
		},
	)

	it('renommer refuse termine archive vide inconnue — seance inconnue exposee, jamais creee', async () => {
		const { persistance, seanceService } = creerBanc()

		await expect(seanceService.renommer('seance-fantome', 'Vache')).rejects.toThrow(
			'séance inconnue « seance-fantome »',
		)

		// Un `set` sur une clé absente CRÉERAIT une séance orpheline, sans statut
		// d'origine : la référence pendante doit être exposée, pas comblée.
		expectAucuneEcriture(persistance)
		expect(persistance.instantane()).toEqual({})
	})

	it('un refus ne bloque pas la file : le renommage suivant passe', async () => {
		// La file sérialisante absorbe le rejet (`enSerie`) : un renommage refusé ne
		// doit pas condamner les écritures suivantes de la même instance.
		const { persistance, seanceService } = creerBanc({
			[cleSeance(ID_SEMEE)]: seanceSemee('pause'),
		})

		await expect(seanceService.renommer(ID_SEMEE, '   ')).rejects.toThrow('nom non vide')
		await seanceService.renommer(ID_SEMEE, 'Vache')

		expect(persistance.instantane()[cleSeance(ID_SEMEE)]).toEqual({
			...seanceSemee('pause'),
			reference: 'Vache',
		})
	})
})

describe('SeanceService.renommer — ne touche ni au chronometre ni aux journees (KR-011, KR-014, KR-023)', () => {
	it('renommer ne lit que la cle seance', async () => {
		// Le scénario où KR-023 a mordu : la séance est en pause parce qu'un « Autre »
		// qui lui est lié tourne, et elle porte déjà une journée versée. Toutes les
		// clés que le renommage ne doit pas toucher sont donc présentes.
		const { bus, persistance, seanceService, maintenant, avancerDe } = creerBanc()
		const creee = await seanceService.creerEtDemarrer('Vahce')
		avancerDe(DIX_MINUTES_MS)
		await seanceService.demarrerAutre()
		avancerDe(CINQ_MINUTES_MS)

		const avant = persistance.instantane()
		const jour = cleJour(MARDI_4_AOUT_9H)
		expect(Object.keys(avant)).toEqual(
			expect.arrayContaining([
				cleChronoIntervalleActif(),
				cleSeanceCourante(),
				cleJournee(jour, creee.id),
			]),
		)
		expect((avant[cleSeance(creee.id)] as Seance).statut).toBe('pause')

		// Espions posés JUSTE avant le renommage : la mise en place a lu, écrit,
		// émis et lu l'horloge, et ne doit rien compter ici.
		effacerEspionsEcriture(persistance)
		maintenant.mockClear()
		const lecture = jest.spyOn(persistance, 'get')
		const enumeration = jest.spyOn(persistance, 'keys')
		const emission = jest.spyOn(bus, 'emettre')

		await seanceService.renommer(creee.id, 'Vache')

		// Une seule lecture, et c'est la séance : aucune clé `chrono/*` ni
		// `journee/*` n'est lue — l'égalité exacte l'interdit sans liste noire.
		expect(lecture.mock.calls).toEqual([[cleSeance(creee.id)]])
		expect(enumeration).not.toHaveBeenCalled()
		// Les clés écrites sont lues dans les OPÉRATIONS de la transaction, pas dans
		// `set`/`remove`, que le service n'appelle de toute façon jamais.
		const clesEcrites = persistance.espions.ecrireAtomiquement.mock.calls.flatMap(
			([operations]) => operations.map((operation) => operation.cle),
		)
		expect(clesEcrites).toEqual([cleSeance(creee.id)])
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		// Aucun événement : rien n'a changé de statut.
		expect(emission).not.toHaveBeenCalled()
		expect(maintenant).not.toHaveBeenCalled()

		// Toutes les autres clés intactes, valeur pour valeur — intervalle « Autre »,
		// pointeur de séance courante, journée versée.
		expect(persistance.instantane()).toEqual({
			...avant,
			[cleSeance(creee.id)]: {
				...(avant[cleSeance(creee.id)] as Seance),
				reference: 'Vache',
			},
		})
	})

	it('renommer en cours de chrono conserve lecoule', async () => {
		const { persistance, seanceService, maintenant, avancerDe } = creerBanc()
		const creee = await seanceService.creerEtDemarrer('Vahce')
		avancerDe(DIX_MINUTES_MS)
		maintenant.mockClear()

		await seanceService.renommer(creee.id, 'Vache')

		// L'horloge n'a pas été lue : rien n'a pu être versé ni recalé.
		expect(maintenant).not.toHaveBeenCalled()
		// LE MÊME intervalle, ouvert à T0 — pas un intervalle rouvert à T0 + 10 min.
		// Une pause suivie d'une reprise donnerait aussi 15 min au total plus bas ;
		// c'est cette borne-ci, et l'absence de journée, qui l'excluent.
		expect(await seanceService.intervalleActif()).toEqual({
			cible: { type: 'seance', idSeance: creee.id },
			debut: MARDI_4_AOUT_9H,
		})
		expect(
			Object.keys(persistance.instantane()).filter((cle) => cle.startsWith(PREFIXE_JOURNEE)),
		).toEqual([])
		expect((await seanceService.seance(creee.id))?.statut).toBe('demarre')

		avancerDe(CINQ_MINUTES_MS)

		// 10 min avant le renommage + 5 min après = 900 000 ms, exactement.
		expect((await seanceService.detailSeance(creee.id))?.totalFabricationMs).toBe(900_000)
		await seanceService.pauser(creee.id)
		const jour = cleJour(MARDI_4_AOUT_9H)
		expect(persistance.instantane()[cleJournee(jour, creee.id)]).toEqual({
			idSeance: creee.id,
			jour,
			dureeCumuleeMs: 900_000,
		})
	})
})

describe('SeanceService.renommer — le nouveau nom est celui que tout le monde lit', () => {
	it('renommer rend le nouveau nom a seance et lister', async () => {
		const { seanceService } = creerBanc()
		const creee = await seanceService.creerEtDemarrer('Vahce')

		await seanceService.renommer(creee.id, 'Vache')

		expect((await seanceService.seance(creee.id))?.reference).toBe('Vache')
		const lignes = await seanceService.listerSeances()
		expect(lignes.map((ligne) => [ligne.seance.id, ligne.seance.reference])).toEqual([
			[creee.id, 'Vache'],
		])
		// Les deux autres lectures qui portent le nom à l'écran (Accueil, en-tête de
		// clôture) lisent la même clé — une seule source, aucune copie.
		expect((await seanceService.seanceCourante())?.reference).toBe('Vache')
		expect((await seanceService.detailSeance(creee.id))?.seance.reference).toBe('Vache')
	})
})

describe('SeanceService.renommer — puis terminer : le catalogue suit le nouveau nom (KR-030, CA-LST-8)', () => {
	it('renommer puis terminer cree le modele au nouveau nom — seance jamais close', async () => {
		const { bus, seanceService, modeleService, avancerDe } = creerBanc()
		const branchement = brancherCatalogueSurCloture({ bus, modeleService })

		const creee = await seanceService.creerEtDemarrer('Vahce')
		await seanceService.renommer(creee.id, 'Vache')
		avancerDe(TRENTE_MINUTES_MS)
		await seanceService.terminer(creee.id, { quantite: 3, prixUnitaire: 28 })
		await branchement.enAttente()

		// Un seul modèle, au nouveau nom : l'ancien n'a jamais existé au catalogue.
		const catalogue = await modeleService.lister()
		expect(catalogue.map((modele) => [modele.libelle, modele.prixUnitaire])).toEqual([
			['Vache', 28],
		])

		branchement.arreter()
	})

	it('renommer puis terminer cree le modele au nouveau nom — seance reprise apres cloture', async () => {
		const { bus, seanceService, modeleService, avancerDe } = creerBanc()
		const branchement = brancherCatalogueSurCloture({ bus, modeleService })

		const creee = await seanceService.creerEtDemarrer('Vahce')
		avancerDe(TRENTE_MINUTES_MS)
		await seanceService.terminer(creee.id, { quantite: 3, prixUnitaire: 28 })
		await branchement.enAttente()

		const premierCatalogue = await modeleService.lister()
		expect(premierCatalogue).toHaveLength(1)
		const modeleAncienNom = { ...premierCatalogue[0] }
		expect(modeleAncienNom.libelle).toBe('Vahce')

		// Reprise (CA-LST-8) : la séance redevient `demarre`, donc renommable.
		avancerDe(DIX_MINUTES_MS)
		await seanceService.reprendre(creee.id)
		await seanceService.renommer(creee.id, 'Vache')
		avancerDe(TRENTE_MINUTES_MS)
		const secondeCloture =
			MARDI_4_AOUT_9H + TRENTE_MINUTES_MS + DIX_MINUTES_MS + TRENTE_MINUTES_MS
		// Un AUTRE prix et une horloge plus tardive : si le renommage avait échoué en
		// silence, la seconde clôture réécrirait l'ancien modèle en place (prix et
		// `prixMajLe` changés), et l'égalité champ à champ plus bas rougirait.
		await seanceService.terminer(creee.id, { quantite: 4, prixUnitaire: 30 })
		await branchement.enAttente()

		const catalogue = await modeleService.lister()
		expect(catalogue).toHaveLength(2)
		// L'ancien modèle reste au catalogue, identique champ à champ.
		expect(catalogue.find((modele) => modele.libelle === 'Vahce')).toEqual(modeleAncienNom)
		// Le second naît au nouveau nom, au prix et à l'instant de la seconde clôture.
		const modeleNouveauNom = catalogue.find((modele) => modele.libelle === 'Vache')
		expect(modeleNouveauNom?.prixUnitaire).toBe(30)
		expect(modeleNouveauNom?.prixMajLe).toBe(secondeCloture)
		expect(modeleNouveauNom?.creeLe).toBe(secondeCloture)
		expect(modeleNouveauNom?.id).not.toBe(modeleAncienNom.id)

		branchement.arreter()
	})
})
