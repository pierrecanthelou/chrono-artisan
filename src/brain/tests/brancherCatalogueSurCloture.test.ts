import { creerEventBus, type EventBus } from '../EventBus'
import { brancherCatalogueSurCloture } from '../modele/brancherCatalogueSurCloture'
import {
	creerModeleService,
	type ModeleService,
	type ResultatEnregistrement,
} from '../ModeleService'
import { PREFIXE_MODELE } from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import { creerSeanceService, type SeanceService } from '../SeanceService'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Câblage `seance:statut-change` → catalogue — itération 2 de `catalogue`
 * (CA-CAT-3, source « clôture d'une séance »).
 *
 * Ce fichier prouve le **quand**, pas le **quoi** : la règle métier (nom inconnu,
 * prix différent, prix identique) est assertée dans `ModeleService.test.ts`, sans
 * bus. Ici, quatre choses et quatre seulement — qu'une clôture déclenche
 * l'écriture, qu'une simple modification (CA-FRM-2) ne la déclenche jamais, qu'un
 * échec ne remonte pas dans le gestionnaire, et que deux clôtures rapprochées ne
 * s'entrelacent pas.
 *
 * Services et bus **réels** (`creerSeanceService`, `creerModeleService`,
 * `creerEventBus`) : seule la persistance est un bouchon. Un bus factice ne
 * prouverait rien de l'ordre d'émission de `terminerImpl`, qui est justement ce
 * dont dépend le résultat.
 *
 * Horloge **injectée** de bout en bout (KR-002) : aucune assertion ne dépend du
 * temps mural, et le point d'observation est `enAttente()` — jamais une attente.
 */

const MARDI_4_AOUT_9H = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const TRENTE_MINUTES_MS = 30 * 60 * 1000

type Atelier = {
	readonly bus: EventBus
	readonly persistance: PersistanceFactice
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
	/** Pose l'horloge injectée — aucune lecture de temps mural nulle part. */
	readonly poserInstant: (instant: number) => void
}

function creerAtelier(): Atelier {
	let instant = MARDI_4_AOUT_9H
	const maintenant = () => instant
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const seanceService = creerSeanceService({ persistance, bus, maintenant })
	const modeleService = creerModeleService({ persistance, maintenant, seances: seanceService })
	return {
		bus,
		persistance,
		seanceService,
		modeleService,
		poserInstant: (nouvel) => {
			instant = nouvel
		},
	}
}

describe('brancherCatalogueSurCloture — quand la cloture alimente le catalogue', () => {
	it('brancherCatalogueSurCloture — enAttente() resout apres l ecriture catalogue declenchee par terminer()', async () => {
		const { bus, seanceService, modeleService, poserInstant } = creerAtelier()
		const branchement = brancherCatalogueSurCloture({ bus, modeleService })

		const seance = await seanceService.creerEtDemarrer('Vache')
		poserInstant(MARDI_4_AOUT_9H + TRENTE_MINUTES_MS)
		await seanceService.terminer(seance.id, { quantite: 3, prixUnitaire: 28 })

		// LE point d'observation : l'auditeur d'un bus rend `void`, donc sans cette
		// promesse le test serait vert par ordonnancement de microtâches, pas par
		// correction — et une attente sur horloge murale scintillerait.
		await branchement.enAttente()

		const catalogue = await modeleService.lister()
		expect(catalogue).toHaveLength(1)
		expect(catalogue[0]?.libelle).toBe('Vache')
		expect(catalogue[0]?.prixUnitaire).toBe(28)
		// L'instant de la clôture, pas celui de la création de la séance.
		expect(catalogue[0]?.prixMajLe).toBe(MARDI_4_AOUT_9H + TRENTE_MINUTES_MS)

		branchement.arreter()
	})

	it('arreter() coupe le branchement : une cloture posterieure ne touche plus le catalogue', async () => {
		const { bus, seanceService, modeleService } = creerAtelier()
		const branchement = brancherCatalogueSurCloture({ bus, modeleService })

		branchement.arreter()

		const seance = await seanceService.creerEtDemarrer('Vache')
		await seanceService.terminer(seance.id, { quantite: 3, prixUnitaire: 28 })
		await branchement.enAttente()

		expect(await modeleService.lister()).toEqual([])
	})

	it('brancherCatalogueSurCloture — modifier() sur une seance deja terminee ne declenche jamais enregistrerDepuisCloture', async () => {
		// CA-CAT-3 cite DEUX sources, et deux seulement. `modifier()` (CA-FRM-2) n'en
		// est ni l'une ni l'autre : elle n'émet aucun `seance:statut-change`, et c'est
		// cette absence d'émission qui garantit à elle seule que le catalogue n'y
		// réagit pas. Épinglé plutôt que documenté — une régression qui ferait émettre
		// `modifier()` alimenterait le catalogue en silence.
		const { bus, seanceService } = creerAtelier()
		const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
		espion.mockResolvedValue({ statut: 'ignore' })
		const branchement = brancherCatalogueSurCloture({
			bus,
			modeleService: { enregistrerDepuisCloture: espion },
		})

		const seance = await seanceService.creerEtDemarrer('Vache')
		await seanceService.terminer(seance.id, { quantite: 3, prixUnitaire: 28 })
		await branchement.enAttente()
		expect(espion).toHaveBeenCalledTimes(1)
		expect(espion).toHaveBeenCalledWith(seance.id)

		espion.mockClear()
		await seanceService.modifier(seance.id, { quantite: 4, prixUnitaire: 35 })
		await branchement.enAttente()

		expect(espion).not.toHaveBeenCalled()
		branchement.arreter()
	})

	it.each<{ readonly avant: StatutSeance; readonly apres: StatutSeance }>([
		{ avant: 'nouveau', apres: 'demarre' },
		{ avant: 'demarre', apres: 'pause' },
		{ avant: 'pause', apres: 'demarre' },
	])(
		'transition $avant vers $apres : le catalogue n est pas alimente, seule une cloture compte',
		async ({ avant, apres }) => {
			const { bus } = creerAtelier()
			const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
			espion.mockResolvedValue({ statut: 'ignore' })
			const branchement = brancherCatalogueSurCloture({
				bus,
				modeleService: { enregistrerDepuisCloture: espion },
			})

			bus.emettre('seance:statut-change', {
				idSeance: 's-1',
				avant,
				apres,
			})
			await branchement.enAttente()

			expect(espion).not.toHaveBeenCalled()
			branchement.arreter()
		},
	)

	it('archiver() (termine vers archive) ne realimente pas le catalogue', async () => {
		// Même événement, autre transition : le filtre porte sur `apres`, pas sur le
		// fait qu'un `seance:statut-change` soit passé.
		const { bus, seanceService } = creerAtelier()
		const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
		espion.mockResolvedValue({ statut: 'ignore' })
		const branchement = brancherCatalogueSurCloture({
			bus,
			modeleService: { enregistrerDepuisCloture: espion },
		})

		const seance = await seanceService.creerEtDemarrer('Vache')
		await seanceService.terminer(seance.id, { quantite: 3, prixUnitaire: 28 })
		await branchement.enAttente()
		espion.mockClear()

		await seanceService.archiver(seance.id)
		await branchement.enAttente()

		expect(espion).not.toHaveBeenCalled()
		branchement.arreter()
	})

	it('brancherCatalogueSurCloture — une erreur d ecriture catalogue ne remonte pas dans le gestionnaire d evenement', async () => {
		const { bus } = creerAtelier()
		const panne = new Error('catalogue indisponible')
		const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
		espion.mockRejectedValueOnce(panne)
		espion.mockResolvedValue({ statut: 'ignore' })
		const signalerEchec = jest.fn()
		const branchement = brancherCatalogueSurCloture({
			bus,
			modeleService: { enregistrerDepuisCloture: espion },
			signalerEchec,
		})

		// `emettre` appelle ses auditeurs en SYNCHRONE, au milieu de la séquence
		// d'émission de `terminerImpl` : une exception qui remonterait ferait sauter
		// les événements suivants d'une clôture pourtant déjà persistée.
		expect(() => {
			bus.emettre('seance:statut-change', {
				idSeance: 's-1',
				avant: 'demarre',
				apres: 'termine',
			})
		}).not.toThrow()

		// Le point d'observation ne rejette pas non plus : l'échec part par
		// `signalerEchec`, il ne se rattrape pas au point d'observation.
		await expect(branchement.enAttente()).resolves.toBeUndefined()
		expect(signalerEchec).toHaveBeenCalledTimes(1)
		expect(signalerEchec).toHaveBeenCalledWith(panne)

		// La file n'est pas empoisonnée : une file bloquée en rejet ferait taire
		// TOUTES les clôtures suivantes, en silence.
		bus.emettre('seance:statut-change', {
			idSeance: 's-2',
			avant: 'pause',
			apres: 'termine',
		})
		await branchement.enAttente()

		expect(espion).toHaveBeenCalledTimes(2)
		expect(espion).toHaveBeenLastCalledWith('s-2')
		expect(signalerEchec).toHaveBeenCalledTimes(1)
		branchement.arreter()
	})

	it('un signalerEchec qui leve lui-meme n empoisonne pas la file ni le point d observation', async () => {
		// Dernière maille : `traiterCloture` avale l'échec du service, mais si le
		// rapporteur lève à son tour, c'est la file qui prendrait le rejet. Sans le
		// neutralisant, TOUTES les clôtures suivantes seraient enfilées derrière une
		// promesse rejetée et ne s'exécuteraient jamais — en silence, ce qui est le
		// seul mode de panne que rien d'autre ne verrait.
		const { bus } = creerAtelier()
		const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
		espion.mockRejectedValueOnce(new Error('catalogue indisponible'))
		espion.mockResolvedValue({ statut: 'ignore' })
		const signalerEchec = jest.fn(() => {
			throw new Error('rapporteur en panne')
		})
		const branchement = brancherCatalogueSurCloture({
			bus,
			modeleService: { enregistrerDepuisCloture: espion },
			signalerEchec,
		})

		bus.emettre('seance:statut-change', { idSeance: 's-1', avant: 'demarre', apres: 'termine' })
		await expect(branchement.enAttente()).resolves.toBeUndefined()

		bus.emettre('seance:statut-change', { idSeance: 's-2', avant: 'pause', apres: 'termine' })
		await expect(branchement.enAttente()).resolves.toBeUndefined()

		expect(espion).toHaveBeenCalledTimes(2)
		expect(espion).toHaveBeenLastCalledWith('s-2')
		branchement.arreter()
	})

	it('sans signalerEchec, un echec d ecriture reste absorbe et la file continue', async () => {
		const { bus } = creerAtelier()
		const espion = jest.fn<Promise<ResultatEnregistrement>, [string]>()
		espion.mockRejectedValueOnce(new Error('catalogue indisponible'))
		espion.mockResolvedValue({ statut: 'ignore' })
		const branchement = brancherCatalogueSurCloture({
			bus,
			modeleService: { enregistrerDepuisCloture: espion },
		})

		bus.emettre('seance:statut-change', { idSeance: 's-1', avant: 'demarre', apres: 'termine' })
		bus.emettre('seance:statut-change', { idSeance: 's-2', avant: 'pause', apres: 'termine' })
		await expect(branchement.enAttente()).resolves.toBeUndefined()

		expect(espion).toHaveBeenCalledTimes(2)
		branchement.arreter()
	})

	it('brancherCatalogueSurCloture — deux clotures rapprochees au meme nom ne s entrelacent pas', async () => {
		// Deux `terminer()` lancés sans attendre le premier, sur le même nom à deux
		// graphies. La file du service sérialise les clôtures, celle du branchement
		// sérialise les écritures catalogue : le résultat est déterministe — une seule
		// ligne, portant le prix de la DERNIÈRE clôture, et jamais l'inverse selon
		// l'ordonnancement des microtâches (famille KR-009).
		const { bus, seanceService, modeleService, persistance } = creerAtelier()
		const branchement = brancherCatalogueSurCloture({ bus, modeleService })

		const premiere = await seanceService.creerEtDemarrer('Vache')
		// La seconde création absorbe l'intervalle de la première, qui passe en pause.
		const seconde = await seanceService.creerEtDemarrer('vache')

		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		await Promise.all([
			seanceService.terminer(premiere.id, { quantite: 3, prixUnitaire: 28 }),
			seanceService.terminer(seconde.id, { quantite: 2, prixUnitaire: 35 }),
		])
		await branchement.enAttente()

		const catalogue = await modeleService.lister()
		expect(catalogue).toHaveLength(1)
		expect(catalogue[0]?.libelle).toBe('Vache')
		expect(catalogue[0]?.prixUnitaire).toBe(35)

		// Deux écritures catalogue exactement : la création, puis la mise à jour de
		// prix. Une troisième voudrait dire qu'une réécriture à l'identique a eu lieu ;
		// une seule, qu'une clôture a été perdue.
		const ecrituresCatalogue = persistance.espions.ecrireAtomiquement.mock.calls
			.slice(ecrituresAvant)
			.filter((appel) =>
				appel[0].every((operation) => operation.cle.startsWith(PREFIXE_MODELE)),
			)
		expect(ecrituresCatalogue).toHaveLength(2)

		branchement.arreter()
	})
})
