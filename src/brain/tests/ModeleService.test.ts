import {
	creerModeleService,
	type Modele,
	type ModeleService,
	type ResultatEnregistrement,
} from '../ModeleService'
import { cleModele, PREFIXE_MODELE } from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import type { ReferenceClasseeSeance } from '../seance/referencesClassees'
import type { DetailSeance, Seance } from '../SeanceService'
import { cleReference } from '../utils/frequences'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Contrat de `brain/ModeleService` — itérations 1 et 2 de `catalogue` (CA-CAT-2,
 * CA-CAT-3, CA-FIN-3).
 *
 * L'horloge est **injectée** (KR-002) : chaque assertion sur `creeLe`/`prixMajLe`
 * porte sur une valeur choisie par le test, jamais sur du temps mural. Un test
 * qui attend est un test qui scintille, et l'ordre du catalogue dépend
 * directement de ces deux instants.
 *
 * Ce que ce fichier prouve, et que rien d'autre ne prouvera : le refus de
 * doublon est une **valeur de retour** (pas une exception, pas un instantané de
 * liste détenu par un écran), l'écriture est unique et atomique, et la borne de
 * prix tient même si l'interface l'oublie.
 *
 * Itération 2 — l'alimentation par la clôture (`enregistrerDepuisCloture`) est
 * assertée **ici, sans bus** : le service ne s'abonne à rien, il expose un verbe.
 * Le câblage sur `seance:statut-change` a son propre fichier
 * (`brancherCatalogueSurCloture.test.ts`), et les deux ne se recouvrent pas.
 */

const MARDI_4_AOUT_9H = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const UNE_HEURE_MS = 60 * 60 * 1000

type Atelier = {
	readonly service: ModeleService
	readonly persistance: PersistanceFactice
	/** Avance l'horloge injectée — aucune lecture de temps mural nulle part. */
	readonly poserInstant: (instant: number) => void
	/**
	 * Pose ce que `detailSeance` rendra pour cette séance-là.
	 *
	 * Bouchon **local** et minuscule : `seanceServiceFactice.ts` porte le contrat
	 * complet de `SeanceService`, dont ce fichier n'a besoin d'aucune autre
	 * méthode. `DependancesModeleService.seances` est un `Pick` de deux lectures —
	 * le bouchon a exactement la même forme, et c'est le compilateur qui le
	 * vérifie.
	 */
	readonly poserSeance: (seance: Seance) => void
	/**
	 * Pose ce que `SeanceService.referencesClassees` rendra — le **fait de
	 * fabrication**, déclaré par le test.
	 *
	 * Déclaré, jamais recalculé depuis les séances posées : la règle « quels
	 * statuts comptent » appartient à `referencesClassees.test.ts` et y est
	 * assertée. La rejouer ici rendrait ce fichier vert par construction sur la
	 * jointure, qui est justement ce qu'il doit prouver (KR-033).
	 */
	readonly poserClassees: (
		entrees: readonly {
			readonly libelle: string
			readonly fabriquee: boolean
			/**
			 * Prix de la dernière séance close de ce nom — ce que l'amorçage
			 * inscrira (itération 4). Absent = aucune séance close exploitable,
			 * donc aucune ligne à créer. La règle qui le calcule appartient à
			 * `referencesClassees.test.ts`, comme `fabriquee`.
			 */
			readonly prixDerniereClose?: number | null
		}[],
	) => void
}

/**
 * Une séance telle que `detailSeance` la rendrait. Les journées et le total sont
 * **vides** : `enregistrerDepuisCloture` ne lit que `reference`, `statut` et
 * `prixUnitaire`, et remplir le reste laisserait croire que le temps de
 * fabrication entre dans la décision. Il n'y entre pas.
 */
function seanceClose(options: {
	readonly id: string
	readonly reference: string
	readonly prixUnitaire: number | null
	readonly statut?: StatutSeance
}): Seance {
	return {
		id: options.id,
		reference: options.reference,
		statut: options.statut ?? 'termine',
		quantite: 3,
		prixUnitaire: options.prixUnitaire,
		creeeLe: MARDI_4_AOUT_9H,
	}
}

function creerAtelier(options?: {
	readonly instantInitial?: number
	readonly donneesInitiales?: Readonly<Record<string, unknown>>
	/**
	 * Remplace la lecture du classement — le seul moyen de piloter **le moment**
	 * où elle résout, ce dont vit l'assertion d'ordonnancement de `lister()`
	 * (itération 4). Absente, le classement posé par `poserClassees` est rendu
	 * immédiatement, comme jusqu'ici.
	 */
	readonly referencesClassees?: () => Promise<readonly ReferenceClasseeSeance[]>
}): Atelier {
	let instant = options?.instantInitial ?? MARDI_4_AOUT_9H
	const persistance = creerPersistanceFactice({
		donneesInitiales: options?.donneesInitiales ?? {},
	})
	const seances = new Map<string, Seance>()
	let classees: readonly ReferenceClasseeSeance[] = []
	const service = creerModeleService({
		persistance,
		maintenant: () => instant,
		seances: {
			detailSeance: async (idSeance: string): Promise<DetailSeance | null> => {
				const seance = seances.get(idSeance)
				return seance === undefined ? null : { seance, journees: [], totalFabricationMs: 0 }
			},
			referencesClassees:
				options?.referencesClassees ??
				(async (): Promise<readonly ReferenceClasseeSeance[]> => classees),
		},
	})
	return {
		service,
		persistance,
		poserInstant: (nouvel) => {
			instant = nouvel
		},
		poserSeance: (seance) => {
			seances.set(seance.id, seance)
		},
		poserClassees: (entrees) => {
			classees = entrees.map((entree) => ({
				cle: cleReference(entree.libelle),
				libelle: entree.libelle,
				occurrences: 1,
				dernierUsage: MARDI_4_AOUT_9H,
				fabriquee: entree.fabriquee,
				prixDerniereClose: entree.prixDerniereClose ?? null,
			}))
		},
	}
}

/** Un modèle déjà présent sur l'appareil, actif ou archivé selon `archiveLe`. */
function modeleSeme(options: {
	readonly id: string
	readonly libelle: string
	readonly prixUnitaire?: number
	readonly archiveLe?: number | null
}): Modele {
	return {
		id: options.id,
		libelle: options.libelle,
		prixUnitaire: options.prixUnitaire ?? 28,
		prixMajLe: MARDI_4_AOUT_9H,
		creeLe: MARDI_4_AOUT_9H,
		archiveLe: options.archiveLe ?? null,
	}
}

describe('ModeleService.creer — un modele porte un nom et un prix (CA-CAT-2)', () => {
	it('cree le modele, rend statut cree, et ecrit UNE seule cle modele/<id>', async () => {
		const { service, persistance } = creerAtelier()

		const resultat = await service.creer('Vache', 28)

		expect(resultat.statut).toBe('cree')
		expect(resultat.modele.libelle).toBe('Vache')
		expect(resultat.modele.prixUnitaire).toBe(28)
		expect(resultat.modele.archiveLe).toBeNull()

		// Une seule transaction, une seule opération, sur la seule clé du catalogue.
		// Un `set` direct ferait de `modele/<id>` une clé écrite par deux chemins.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'set', cle: cleModele(resultat.modele.id), valeur: resultat.modele },
		])
		expect(Object.keys(persistance.instantane())).toEqual([cleModele(resultat.modele.id)])
	})

	it('creeLe et prixMajLe valent le MEME instant injecte a la creation', async () => {
		const { service } = creerAtelier({ instantInitial: MARDI_4_AOUT_9H })

		const resultat = await service.creer('Vache', 28)

		// Une seule lecture d'horloge par opération : deux lectures pourraient les
		// faire diverger d'une milliseconde sans que rien ne le dise, et la ligne se
		// rangerait alors selon un instant que personne n'explique (KR-031).
		expect(resultat.modele.creeLe).toBe(MARDI_4_AOUT_9H)
		expect(resultat.modele.prixMajLe).toBe(MARDI_4_AOUT_9H)
	})

	it('rogne les espaces de bord du nom, et ne stocke aucune cle de normalisation', async () => {
		const { service } = creerAtelier()

		const resultat = await service.creer('  Mobile forêt  ', 42)

		// La graphie affichée est rognée ; la clé d'unicité, elle, est DÉRIVÉE et
		// jamais stockée — deux sources de vérité pour un même nom divergeraient à
		// la première correction de casse.
		expect(resultat.modele.libelle).toBe('Mobile forêt')
		expect(Object.keys(resultat.modele).sort()).toEqual([
			'archiveLe',
			'creeLe',
			'id',
			'libelle',
			'prixMajLe',
			'prixUnitaire',
		])
	})

	it('deux modeles crees dans la MEME milliseconde ont deux identifiants distincts', async () => {
		const { service, persistance } = creerAtelier()

		const premier = await service.creer('Vache', 28)
		const second = await service.creer('Lapin', 12)

		expect(premier.modele.id).not.toBe(second.modele.id)
		expect(Object.keys(persistance.instantane()).sort()).toEqual(
			[cleModele(premier.modele.id), cleModele(second.modele.id)].sort(),
		)
	})

	it('n ecrit que sous modele/ — aucune cle de seance ni de chronometre touchee', async () => {
		const { service, persistance } = creerAtelier()

		await service.creer('Vache', 28)

		for (const cle of Object.keys(persistance.instantane())) {
			expect(cle.startsWith(PREFIXE_MODELE)).toBe(true)
		}
	})
})

describe('ModeleService.creer — nom deja pris, refus TYPE et sans ecriture (CA-CAT-3 partiel)', () => {
	it('refuse une casse differente et rend le modele qui occupe deja le nom', async () => {
		const { service, persistance } = creerAtelier()
		const premier = await service.creer('Vache', 28)
		const instantaneAvant = persistance.instantane()

		const second = await service.creer('vache', 35)

		expect(second.statut).toBe('refuse-nom-existant')
		expect(second.modele).toEqual(premier.modele)
		// AUCUNE écriture : ni doublon, ni prix écrasé, ni identifiant consommé.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})

	it('refuse aussi une graphie a espaces de bord — meme normalisation que les references de seance', async () => {
		const { service } = creerAtelier()
		await service.creer('Vache', 28)

		const resultat = await service.creer('  VACHE ', 35)

		expect(resultat.statut).toBe('refuse-nom-existant')
		expect(resultat.modele.libelle).toBe('Vache')
	})

	it('n assimile PAS deux graphies accentuees differentes — poupee et poupee accentuee sont deux creations', async () => {
		// `cleReference` fait `trim` + minuscule locale, et RIEN d'autre : ni
		// `normalize()`, ni dépliage d'accents. Deux mots que l’artisane a écrits
		// différemment restent deux créations — rien dans la spec produit ne dit de
		// les confondre.
		const { service } = creerAtelier()
		await service.creer('poupée', 28)

		const resultat = await service.creer('poupee', 30)

		expect(resultat.statut).toBe('cree')
	})

	it('deux creations concurrentes du meme nom : une seule passe, l autre est refusee', async () => {
		// La lecture qui précède l'écriture est dans la section critique, pas devant :
		// hors file, les deux liraient un catalogue sans doublon et écriraient chacune
		// le leur. L'unicité de CA-CAT-3 tomberait sans qu'aucune exception ne parte,
		// et le verrou d'interface (KR-009) ne couvre qu'un seul point d'entrée.
		const { service, persistance } = creerAtelier()

		const [premier, second] = await Promise.all([
			service.creer('Vache', 28),
			service.creer('vache', 35),
		])

		expect([premier.statut, second.statut].sort()).toEqual(['cree', 'refuse-nom-existant'])
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(Object.keys(persistance.instantane())).toHaveLength(1)
	})
})

describe('ModeleService.creer — bornes de saisie, levees et non silencieuses (CA-FIN-3)', () => {
	it.each([0, -1, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
		'prix %p : leve, et rien n est ecrit',
		async (prix) => {
			const { service, persistance } = creerAtelier()

			await expect(service.creer('Vache', prix)).rejects.toThrow(/prix unitaire invalide/)
			expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
			expect(persistance.instantane()).toEqual({})
		},
	)

	it('accepte le premier centime au-dessus de zero — la borne est STRICTE, pas un plancher', async () => {
		const { service } = creerAtelier()

		const resultat = await service.creer('Vache', 0.01)

		expect(resultat.statut).toBe('cree')
		expect(resultat.modele.prixUnitaire).toBe(0.01)
	})

	it.each(['', '   ', '\t'])('nom %p : leve, et rien n est ecrit', async (libelle) => {
		const { service, persistance } = creerAtelier()

		await expect(service.creer(libelle, 28)).rejects.toThrow(/nom de création non vide/)
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
	})

	it('une levee ne bloque pas la file — la creation suivante aboutit', async () => {
		const { service } = creerAtelier()

		await expect(service.creer('Vache', 0)).rejects.toThrow()
		const resultat = await service.creer('Vache', 28)

		expect(resultat.statut).toBe('cree')
	})
})

describe('ModeleService.modele — lecture par identifiant stable', () => {
	it('rend le modele ecrit, champ pour champ', async () => {
		const { service } = creerAtelier()
		const cree = await service.creer('Vache', 28)

		expect(await service.modele(cree.modele.id)).toEqual(cree.modele)
	})

	it('rend null sur un identifiant inconnu — reference pendante exposee, jamais reparee', async () => {
		const { service } = creerAtelier()

		expect(await service.modele('inconnu')).toBeNull()
	})

	it('relaie le refus d un identifiant vide, plutot que de lire le prefixe nu', async () => {
		const { service } = creerAtelier()

		await expect(service.modele('')).rejects.toThrow(/sans identifiant de modèle/)
	})
})

describe('ModeleService.lister — ordre total, dernier prix mis a jour en tete (CA-CAT-2)', () => {
	it('rend la liste vide sur une installation neuve (CA-CAT-1)', async () => {
		const { service } = creerAtelier()

		expect(await service.lister()).toEqual([])
	})

	it('range par prixMajLe decroissant, jamais par ordre d ecriture ni par cle', async () => {
		const { service, poserInstant } = creerAtelier()

		poserInstant(MARDI_4_AOUT_9H)
		await service.creer('Vache', 28)
		poserInstant(MARDI_4_AOUT_9H + 60_000)
		await service.creer('Lapin', 12)
		poserInstant(MARDI_4_AOUT_9H - 60_000)
		await service.creer('Mobile', 42)

		const libelles = (await service.lister()).map((modele) => modele.libelle)
		expect(libelles).toEqual(['Lapin', 'Vache', 'Mobile'])
	})

	it('departage deux modeles du MEME instant par libelle croissant, accents a la francaise', async () => {
		const { service } = creerAtelier()

		await service.creer('vache', 28)
		await service.creer('éléphant', 12)
		await service.creer('mobile', 42)

		const libelles = (await service.lister()).map((modele) => modele.libelle)
		expect(libelles).toEqual(['éléphant', 'mobile', 'vache'])
	})

	it('lit le catalogue actif deja present sur l appareil, sans en perdre une ligne', async () => {
		// Une ligne écrite avant cette version de l'application se lit telle quelle :
		// le filtre d'archivage de l'itération 3 (CA-CAT-6) porte sur `archiveLe`, et
		// une ligne active n'en est jamais écartée.
		const deja: Modele = {
			id: 'm-1',
			libelle: 'Poupée',
			prixUnitaire: 34,
			prixMajLe: MARDI_4_AOUT_9H + 3_600_000,
			creeLe: MARDI_4_AOUT_9H,
			archiveLe: null,
		}
		const { service } = creerAtelier({
			donneesInitiales: { [cleModele(deja.id)]: deja },
		})

		await service.creer('Vache', 28)

		expect((await service.lister()).map((modele) => modele.libelle)).toEqual([
			'Poupée',
			'Vache',
		])
	})
})

/**
 * Resserre le résultat sur sa variante porteuse de modèle.
 *
 * `expect(resultat.statut).toBe('cree')` ne resserre pas l'union pour le
 * compilateur, et un `as` masquerait précisément le cas qu'on veut voir échouer :
 * ici, `ignore` fait tomber le test à voix haute au lieu de laisser lire
 * `undefined.prixUnitaire`.
 */
function exigerModele(resultat: ResultatEnregistrement): Modele {
	if (resultat.statut === 'ignore') {
		throw new Error(
			'ModeleService.test — attendu un resultat porteur de modele, recu « ignore »',
		)
	}
	return resultat.modele
}

describe('ModeleService.enregistrerDepuisCloture — la cloture alimente le catalogue (CA-CAT-3)', () => {
	it('enregistrerDepuisCloture — nom inconnu : nouvelle ligne au nom et prix de la seance', async () => {
		const { service, persistance, poserSeance } = creerAtelier()
		poserSeance(seanceClose({ id: 's-1', reference: 'Vache', prixUnitaire: 28 }))

		const resultat = await service.enregistrerDepuisCloture('s-1')

		expect(resultat.statut).toBe('cree')
		const modele = exigerModele(resultat)
		expect(modele.libelle).toBe('Vache')
		expect(modele.prixUnitaire).toBe(28)
		expect(modele.creeLe).toBe(MARDI_4_AOUT_9H)
		expect(modele.prixMajLe).toBe(MARDI_4_AOUT_9H)
		expect(modele.archiveLe).toBeNull()

		// L'identifiant est STABLE : celui rendu est celui de la ligne du catalogue,
		// et c'est par lui que la ligne se relit — jamais par son nom.
		expect(await service.modele(modele.id)).toEqual(modele)
		expect(await service.lister()).toEqual([modele])

		// Une seule transaction, une seule opération, sur la seule clé du catalogue —
		// même exigence que `creer` : un `set` direct ferait de `modele/<id>` une clé
		// écrite par deux chemins différents.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'set', cle: cleModele(modele.id), valeur: modele },
		])
	})

	it('rogne les espaces de bord de la reference de la seance, comme la saisie manuelle', async () => {
		const { service, poserSeance } = creerAtelier()
		poserSeance(seanceClose({ id: 's-1', reference: '  Mobile forêt  ', prixUnitaire: 42 }))

		const modele = exigerModele(await service.enregistrerDepuisCloture('s-1'))

		expect(modele.libelle).toBe('Mobile forêt')
	})

	it('enregistrerDepuisCloture — nom connu, casse differente, prix different : une seule ligne, dernier prix, meme id, prixMajLe reecrit', async () => {
		const { service, persistance, poserInstant, poserSeance } = creerAtelier()
		const premier = (await service.creer('Vache', 28)).modele

		// Une heure plus tard, l’artisane clôture une séance « vache » à 35 € — même
		// création (`cleReference` : casse et espaces de bord indifférents), prix
		// différent.
		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		poserSeance(seanceClose({ id: 's-1', reference: ' VACHE ', prixUnitaire: 35 }))

		const resultat = await service.enregistrerDepuisCloture('s-1')

		expect(resultat.statut).toBe('prix-mis-a-jour')
		const modele = exigerModele(resultat)
		// Réécriture EN PLACE : le même enregistrement, pas un second (KR-030/KR-031).
		expect(modele.id).toBe(premier.id)
		expect(modele.creeLe).toBe(MARDI_4_AOUT_9H)
		// La graphie du catalogue ne bouge PAS : clôturer « VACHE » met le prix à
		// jour, pas le nom — renommer un modèle déjà fabriqué n'est au contrat
		// d'aucune méthode (KR-030).
		expect(modele.libelle).toBe('Vache')
		expect(modele.prixUnitaire).toBe(35)
		// Le « dernier prix confirmé » de CA-CAT-3 se lit sur `prixMajLe`, jamais sur
		// un tri par `creeLe` : c'est l'instant de CETTE clôture.
		expect(modele.prixMajLe).toBe(MARDI_4_AOUT_9H + UNE_HEURE_MS)

		// UNE seule ligne au catalogue, une seule clé de persistance.
		expect(await service.lister()).toEqual([modele])
		expect(Object.keys(persistance.instantane())).toEqual([cleModele(premier.id)])
	})

	it('enregistrerDepuisCloture — nom connu, meme prix : aucune ecriture, prixMajLe inchange', async () => {
		const { service, persistance, poserInstant, poserSeance } = creerAtelier()
		const premier = (await service.creer('Vache', 28)).modele
		const ecrituresApresCreation = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		poserSeance(seanceClose({ id: 's-1', reference: 'vache', prixUnitaire: 28 }))

		const resultat = await service.enregistrerDepuisCloture('s-1')

		expect(resultat.statut).toBe('inchange')
		expect(exigerModele(resultat)).toEqual(premier)
		// AUCUNE écriture : réécrire à l'identique ferait remonter la ligne en tête de
		// `lister()` sans qu'aucun prix n'ait changé — CA-CAT-3 dit « s'il est
		// différent ».
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(ecrituresApresCreation)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(instantaneAvant)
		expect((await service.lister())[0]?.prixMajLe).toBe(MARDI_4_AOUT_9H)
	})

	it('enregistrerDepuisCloture — prix non exploitable : statut ignore, catalogue inchange', async () => {
		// Défense, pas un chemin d'interface : l'écran de clôture bloque déjà la
		// saisie (CA-FIN-3). Ce qui reste réellement possible est le prix **nul**, que
		// `SeanceService.terminer` accepte et que CA-CAT-2 refuse — les deux bornes ne
		// coïncident pas, et c'est ici que l'écart se tranche.
		const { service, persistance, poserSeance } = creerAtelier()
		const prixRefuses: readonly (number | null)[] = [
			0,
			-1,
			-0.01,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			null,
		]

		for (const [rang, prixUnitaire] of prixRefuses.entries()) {
			poserSeance(seanceClose({ id: `s-${rang}`, reference: 'Vache', prixUnitaire }))

			expect(await service.enregistrerDepuisCloture(`s-${rang}`)).toEqual({
				statut: 'ignore',
			})
		}

		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
		expect(await service.lister()).toEqual([])
	})

	it('seance inconnue : statut ignore, aucune levee, catalogue inchange', async () => {
		// Référence pendante exposée par une valeur, jamais par une exception : le
		// seul appelant est un gestionnaire d'événement, et la clôture qu'il annonce
		// est déjà persistée.
		const { service, persistance } = creerAtelier()

		expect(await service.enregistrerDepuisCloture('inconnue')).toEqual({ statut: 'ignore' })
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	})

	it.each<StatutSeance>(['nouveau', 'demarre', 'pause', 'archive'])(
		'seance au statut %s : statut ignore — seule une seance terminee alimente le catalogue',
		async (statut) => {
			const { service, persistance, poserSeance } = creerAtelier()
			poserSeance(seanceClose({ id: 's-1', reference: 'Vache', prixUnitaire: 28, statut }))

			expect(await service.enregistrerDepuisCloture('s-1')).toEqual({ statut: 'ignore' })
			expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		},
	)

	it.each(['', '   ', '\t'])(
		'reference %p apres rognage : statut ignore, aucune ligne sans nom au catalogue',
		async (reference) => {
			const { service, persistance, poserSeance } = creerAtelier()
			poserSeance(seanceClose({ id: 's-1', reference, prixUnitaire: 28 }))

			expect(await service.enregistrerDepuisCloture('s-1')).toEqual({ statut: 'ignore' })
			expect(persistance.instantane()).toEqual({})
		},
	)

	it('deux clotures concurrentes au meme nom : une seule ligne, la file les serialise', async () => {
		// La lecture du catalogue est DANS la section critique, et
		// `enregistrerDepuisCloture` passe par la MÊME file que `creer` : hors file,
		// les deux liraient un catalogue sans cette ligne et écriraient chacune la
		// leur. Ce test tombe aussi si l'implémentation appelle `creer()` au lieu du
		// corps interne — `enSerie` imbriqué dans `enSerie` s'auto-attend et ne rend
		// jamais la main.
		const { service, poserSeance } = creerAtelier()
		poserSeance(seanceClose({ id: 's-1', reference: 'Vache', prixUnitaire: 28 }))
		poserSeance(seanceClose({ id: 's-2', reference: 'vache', prixUnitaire: 35 }))

		const [premier, second] = await Promise.all([
			service.enregistrerDepuisCloture('s-1'),
			service.enregistrerDepuisCloture('s-2'),
		])

		expect([premier.statut, second.statut]).toEqual(['cree', 'prix-mis-a-jour'])
		const catalogue = await service.lister()
		expect(catalogue).toHaveLength(1)
		expect(catalogue[0]?.prixUnitaire).toBe(35)
	})

	it('un modele cree par la cloture est ensuite refuse a la saisie manuelle — un seul registre', async () => {
		const { service, poserSeance } = creerAtelier()
		poserSeance(seanceClose({ id: 's-1', reference: 'Vache', prixUnitaire: 28 }))
		const parCloture = exigerModele(await service.enregistrerDepuisCloture('s-1'))

		const manuelle = await service.creer('  vache ', 35)

		// Les deux sources écrivent dans le MÊME registre, dédoublonné par la même
		// règle : « deux sources, et deux seulement » ne veut pas dire deux catalogues.
		expect(manuelle.statut).toBe('refuse-nom-existant')
		expect(manuelle.modele).toEqual(parCloture)
	})
})

describe('ModeleService.actionDisponible — au plus UNE action, jamais les deux (CA-CAT-5)', () => {
	it('modele jamais fabrique et non archive : supprimer', async () => {
		const { service, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		// Le nom est connu des séances mais rien n'a été clôturé : la ligne est
		// encore effaçable.
		poserClassees([{ libelle: 'Vache', fabriquee: false }])

		expect(await service.actionDisponible(cree.id)).toBe('supprimer')
	})

	it('modele deja fabrique : archiver — la casse et les espaces ne separent pas', async () => {
		const { service, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: '  VACHE ', fabriquee: true }])

		// Jointure par `cleReference`, la même normalisation que le dédoublonnage :
		// une séance close écrite « VACHE » parle bien du modèle « Vache ».
		expect(await service.actionDisponible(cree.id)).toBe('archiver')
	})

	it('un homonyme partiel ne rend PAS le modele fabrique — jamais includes() (KR-033)', async () => {
		const { service, poserClassees } = creerAtelier()
		const cree = (await service.creer('vache', 28)).modele
		poserClassees([
			{ libelle: 'vache2', fabriquee: true },
			{ libelle: 'vach', fabriquee: true },
		])

		// `includes()` aurait fait disparaître Supprimer d'un modèle jamais fabriqué,
		// et rien à l'écran n'aurait pu le dire (même discipline que KR-012).
		expect(await service.actionDisponible(cree.id)).toBe('supprimer')
	})

	it('modele deja archive : aucune — la troisieme branche existe et se teste', async () => {
		const archive = modeleSeme({ id: 'm-1', libelle: 'Vache', archiveLe: MARDI_4_AOUT_9H })
		const { service, poserClassees } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		poserClassees([{ libelle: 'Vache', fabriquee: true }])

		expect(await service.actionDisponible('m-1')).toBe('aucune')
	})

	it('identifiant inconnu : aucune, sans levee — la fiche ne propose rien', async () => {
		const { service } = creerAtelier()

		expect(await service.actionDisponible('inconnu')).toBe('aucune')
	})

	it('ne lit AUCUNE seance et n ecrit rien — lecture pure', async () => {
		const { service, persistance, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: 'Vache', fabriquee: true }])
		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length
		const instantaneAvant = persistance.instantane()

		await service.actionDisponible(cree.id)

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(ecrituresAvant)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})
})

describe('ModeleService.archiver — sort de la liste, jamais des comptes (CA-CAT-5, CA-CAT-6)', () => {
	it('archive un modele fabrique : archiveLe pose, tout le reste intact, UNE ecriture', async () => {
		const { service, persistance, poserInstant, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: 'Vache', fabriquee: true }])
		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)

		const archive = await service.archiver(cree.id)

		expect(archive.archiveLe).toBe(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		expect({ ...archive, archiveLe: null }).toEqual(cree)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenLastCalledWith([
			{ operation: 'set', cle: cleModele(cree.id), valeur: archive },
		])
	})

	it('l archive quitte lister() mais reste lisible par modele(id) — ses seances restent comptees', async () => {
		const { service, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: 'Vache', fabriquee: true }])

		const archive = await service.archiver(cree.id)

		expect(await service.lister()).toEqual([])
		// La ligne n'est pas effacée : c'est toute la différence avec `supprimer`.
		expect(await service.modele(cree.id)).toEqual(archive)
	})

	it('leve sur un modele DEJA archive, et n ecrit rien', async () => {
		const { service, persistance, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: 'Vache', fabriquee: true }])
		await service.archiver(cree.id)
		const instantaneAvant = persistance.instantane()
		const ecrituresAvant = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Refus par EXCEPTION, jamais par valeur : l'écran interroge
		// `actionDisponible` avant d'offrir le bouton, donc c'est un défaut
		// d'appelant — pas un état d'interface.
		await expect(service.archiver(cree.id)).rejects.toThrow(/déjà archivé/)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(ecrituresAvant)
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})

	it('leve sur un identifiant inconnu', async () => {
		const { service, persistance } = creerAtelier()

		await expect(service.archiver('inconnu')).rejects.toThrow(/aucun modèle/)
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	})
})

describe('ModeleService.supprimer — seulement ce qui n a jamais ete fabrique (CA-CAT-5)', () => {
	it('supprime un modele jamais fabrique : la cle disparait, par la transaction', async () => {
		const { service, persistance, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		poserClassees([{ libelle: 'Vache', fabriquee: false }])

		await service.supprimer(cree.id)

		expect(await service.modele(cree.id)).toBeNull()
		expect(await service.lister()).toEqual([])
		expect(persistance.instantane()).toEqual({})
		// Par la transaction, jamais un `remove` direct : `modele/<id>` reste une clé
		// écrite par un seul chemin.
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenLastCalledWith([
			{ operation: 'remove', cle: cleModele(cree.id) },
		])
	})

	it('leve sur un modele DEJA FABRIQUE, et n efface rien', async () => {
		const { service, persistance, poserClassees } = creerAtelier()
		const cree = (await service.creer('Vache', 28)).modele
		const instantaneAvant = persistance.instantane()
		// La garde est relue DANS la section critique : entre l'ouverture de la fiche
		// et la confirmation, une séance à ce nom a pu être clôturée. C'est la seule
		// perte de données irréversible de la feature.
		poserClassees([{ libelle: 'vache', fabriquee: true }])

		await expect(service.supprimer(cree.id)).rejects.toThrow(/déjà été fabriquée/)
		expect(persistance.instantane()).toEqual(instantaneAvant)
		expect(await service.modele(cree.id)).toEqual(cree)
	})

	it('leve sur un modele ARCHIVE — un archive ne se supprime pas', async () => {
		const archive = modeleSeme({ id: 'm-1', libelle: 'Vache', archiveLe: MARDI_4_AOUT_9H })
		const { service, persistance, poserClassees } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		poserClassees([{ libelle: 'Vache', fabriquee: true }])

		await expect(service.supprimer('m-1')).rejects.toThrow(/archivé/)
		expect(persistance.instantane()).toEqual({ [cleModele('m-1')]: archive })
	})

	it('leve sur un identifiant inconnu', async () => {
		const { service, persistance } = creerAtelier()

		await expect(service.supprimer('inconnu')).rejects.toThrow(/aucun modèle/)
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	})
})

describe('ModeleService.lister — les archives sortent de la liste (CA-CAT-6)', () => {
	it('exclut toute ligne archiveLe non nulle, garde les actives dans leur ordre', async () => {
		const actif = modeleSeme({ id: 'm-actif', libelle: 'Lapin' })
		const archive = modeleSeme({
			id: 'm-archive',
			libelle: 'Vache',
			archiveLe: MARDI_4_AOUT_9H + UNE_HEURE_MS,
		})
		const { service } = creerAtelier({
			donneesInitiales: {
				[cleModele(actif.id)]: actif,
				[cleModele(archive.id)]: archive,
			},
		})

		expect(await service.lister()).toEqual([actif])
		// Le filtre porte sur la LISTE, jamais sur l'existence : la fiche atteinte
		// par un identifiant direct doit pouvoir s'afficher et dire qu'aucune action
		// n'est possible.
		expect(await service.modele(archive.id)).toEqual(archive)
	})

	it('un catalogue entierement archive rend la liste vide, pas une erreur (CA-CAT-1)', async () => {
		const archive = modeleSeme({ id: 'm-1', libelle: 'Vache', archiveLe: MARDI_4_AOUT_9H })
		const { service } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})

		expect(await service.lister()).toEqual([])
	})
})

describe('ModeleService.supprimer — un modele d origine amorcage reste sous CA-CAT-5', () => {
	it('supprimer() rejette un modele cree par amorcerDepuisHistorique — il est deja fabrique', async () => {
		const { service, persistance, poserClassees } = creerAtelier()
		// Une ligne née de l'amorçage est, par construction, adossée à au moins une
		// séance close : le classement qui l'a produite la déclare fabriquée. C'est la
		// moitié « produit » de la double protection de KR-040 (§ 8 rangée 1) — l'autre
		// moitié, le marqueur jamais effacé, est assertée dans `amorcageCatalogue.test.ts`.
		poserClassees([{ libelle: 'Vache', fabriquee: true, prixDerniereClose: 28 }])
		await service.amorcerDepuisHistorique()
		const amorce = (await service.lister())[0]
		const instantaneAvant = persistance.instantane()

		await expect(service.supprimer(amorce?.id ?? '')).rejects.toThrow(/déjà été fabriquée/)

		// La seule action possible reste l'archivage, comme pour n'importe quel modèle
		// déjà fabriqué : l'origine amorçage n'ouvre aucun régime particulier.
		expect(await service.actionDisponible(amorce?.id ?? '')).toBe('archiver')
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})
})

describe('ModeleService.lister — attend l amorcage en vol, ne le declenche jamais', () => {
	/** Laisse passer les microtâches ET la boucle d'événements, sans rien mesurer. */
	function rendreLaMain(): Promise<void> {
		return new Promise((resoudre) => {
			setTimeout(resoudre, 0)
		})
	}

	it('amorcage non attendu puis lister() immediat : la liste attend, jamais un instantane partiel', async () => {
		let resoudreClassees: (valeur: readonly ReferenceClasseeSeance[]) => void = () => {}
		const classementEnVol = new Promise<readonly ReferenceClasseeSeance[]>((resoudre) => {
			resoudreClassees = resoudre
		})
		const { service } = creerAtelier({ referencesClassees: () => classementEnVol })

		// Déclenché sans être attendu, exactement comme `main.tsx` le fait.
		void service.amorcerDepuisHistorique()

		let listeResolue = false
		const liste = service.lister().then((valeur) => {
			listeResolue = true
			return valeur
		})
		await rendreLaMain()

		// SI `lister()` n'attendait pas, elle aurait déjà résolu — sur un catalogue
		// vide. C'est exactement le premier rendu qui ferait clignoter l'état vide
		// canonique sous les yeux de l’artisane avant que le catalogue n'apparaisse.
		expect(listeResolue).toBe(false)

		resoudreClassees([
			{
				cle: 'vache',
				libelle: 'Vache',
				occurrences: 1,
				dernierUsage: MARDI_4_AOUT_9H,
				fabriquee: true,
				prixDerniereClose: 28,
			},
		])

		expect((await liste).map((modele) => modele.libelle)).toEqual(['Vache'])
	})

	it('un amorcage qui rejette ne fait jamais rejeter lister() — le catalogue existant est rendu tel quel', async () => {
		const deja = modeleSeme({ id: 'm-1', libelle: 'Poupée' })
		const { service, persistance } = creerAtelier({
			donneesInitiales: { [cleModele(deja.id)]: deja },
			referencesClassees: async () => {
				throw new Error('historique illisible')
			},
		})

		// L'échec part bien à SON appelant — `main.tsx`, qui l'absorbe.
		await expect(service.amorcerDepuisHistorique()).rejects.toThrow('historique illisible')

		expect(await service.lister()).toEqual([deja])
		// Et rien n'a été écrit : ni ligne, ni marqueur — le prochain lancement
		// réessaiera.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
	})

	it('lister() n amorce jamais d elle-meme : sans declenchement, aucun balayage ni ecriture', async () => {
		// Le veto du Tech Lead, asserté : une lecture qui ATTEND une promesse posée
		// ailleurs reste une lecture ; une lecture qui la POSERAIT serait un écrivain
		// déguisé (§ 8 rangée 2).
		const espionClassees = jest.fn(async (): Promise<readonly ReferenceClasseeSeance[]> => [])
		const { service, persistance } = creerAtelier({ referencesClassees: espionClassees })

		expect(await service.lister()).toEqual([])

		expect(espionClassees).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
	})
})

describe('ModeleService — un homonyme archive est REACTIVE, jamais double (CA-CAT-3, CA-CAT-6)', () => {
	it('creer() sur le nom d un modele archive le reactive en place', async () => {
		const archive = modeleSeme({
			id: 'm-1',
			libelle: 'Vache',
			prixUnitaire: 28,
			archiveLe: MARDI_4_AOUT_9H,
		})
		const { service, persistance, poserInstant } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)

		const resultat = await service.creer('  vache ', 35)

		// Ni refus, ni doublon : un seul `cleReference` dans tout le catalogue,
		// archivé ou non (`specification.json`, resolved_decisions « Cadrage, tour 3 »).
		expect(resultat.statut).toBe('reactive')
		expect(resultat.modele.id).toBe('m-1')
		expect(resultat.modele.creeLe).toBe(MARDI_4_AOUT_9H)
		// La graphie ne bouge pas (KR-030) : le nom normalisé est le seul lien avec
		// les séances déjà closes.
		expect(resultat.modele.libelle).toBe('Vache')
		expect(resultat.modele.prixUnitaire).toBe(35)
		expect(resultat.modele.prixMajLe).toBe(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		expect(resultat.modele.archiveLe).toBeNull()

		// UNE seule ligne, la même clé : la réactivation est une réécriture en place.
		expect(await service.lister()).toEqual([resultat.modele])
		expect(Object.keys(persistance.instantane())).toEqual([cleModele('m-1')])
	})

	it('enregistrerDepuisCloture() sur un homonyme archive le reactive, prix DIFFERENT', async () => {
		const archive = modeleSeme({
			id: 'm-1',
			libelle: 'Vache',
			prixUnitaire: 28,
			archiveLe: MARDI_4_AOUT_9H,
		})
		const { service, persistance, poserInstant, poserSeance } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		poserSeance(seanceClose({ id: 's-1', reference: ' VACHE ', prixUnitaire: 35 }))

		const resultat = await service.enregistrerDepuisCloture('s-1')

		expect(resultat.statut).toBe('reactive')
		const modele = exigerModele(resultat)
		expect(modele.id).toBe('m-1')
		expect(modele.creeLe).toBe(MARDI_4_AOUT_9H)
		expect(modele.libelle).toBe('Vache')
		expect(modele.prixUnitaire).toBe(35)
		expect(modele.prixMajLe).toBe(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		expect(modele.archiveLe).toBeNull()
		expect(Object.keys(persistance.instantane())).toEqual([cleModele('m-1')])
	})

	it('enregistrerDepuisCloture() reactive AUSSI au meme prix — jamais inchange', async () => {
		// La branche « archivé » est testée AVANT celle du prix identique : sans cet
		// ordre, clôturer « Vache » au prix d'une « Vache » archivée n'écrirait rien
		// et la création resterait invisible au catalogue, sans erreur nulle part.
		const archive = modeleSeme({
			id: 'm-1',
			libelle: 'Vache',
			prixUnitaire: 28,
			archiveLe: MARDI_4_AOUT_9H,
		})
		const { service, poserInstant, poserSeance } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		poserInstant(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		poserSeance(seanceClose({ id: 's-1', reference: 'vache', prixUnitaire: 28 }))

		const resultat = await service.enregistrerDepuisCloture('s-1')

		expect(resultat.statut).toBe('reactive')
		expect(exigerModele(resultat).archiveLe).toBeNull()
		expect(exigerModele(resultat).prixMajLe).toBe(MARDI_4_AOUT_9H + UNE_HEURE_MS)
		expect(await service.lister()).toHaveLength(1)
	})

	it('un homonyme ACTIF reste refuse — la reactivation ne desserre pas l unicite', async () => {
		const { service } = creerAtelier()
		await service.creer('Vache', 28)

		const resultat = await service.creer('vache', 35)

		expect(resultat.statut).toBe('refuse-nom-existant')
	})

	it('le modele reactive redevient archivable, et ses seances comptent toujours', async () => {
		const archive = modeleSeme({ id: 'm-1', libelle: 'Vache', archiveLe: MARDI_4_AOUT_9H })
		const { service, poserClassees } = creerAtelier({
			donneesInitiales: { [cleModele(archive.id)]: archive },
		})
		// Les séances closes à ce nom n'ont pas bougé : elles n'ont jamais été
		// touchées par l'archivage (CA-CAT-6).
		poserClassees([{ libelle: 'Vache', fabriquee: true }])

		await service.creer('Vache', 35)

		expect(await service.actionDisponible('m-1')).toBe('archiver')
	})
})

/**
 * Contrat de `ModeleService.suggestionsCatalogue` — le vivier de la saisie
 * assistée (itération 9 : CA-CAT-4, moitié « saisie assistée »).
 *
 * Describe autrefois **séparé** de celui de `raccourcisCatalogue`, retiré le
 * 2026-08-28 avec les rangées de pastilles :
 * les deux lectures partagent leurs sources et **rien d'autre**, et c'est
 * exactement ce que ce fichier doit continuer de prouver (§ 8 désaccord 4). Le
 * classement est **déclaré**, jamais recalculé depuis des séances posées : la
 * règle de regroupement appartient à `frequences.test.ts`, la règle d'union à
 * `raccourcis.test.ts`. Ce qui se prouve ici, et nulle part ailleurs : que ce
 * service compose bien `lister()` et `referencesClassees()`, sans plafond, sans
 * écrire, et sans relire les séances lui-même.
 */
describe('ModeleService.suggestionsCatalogue — le vivier de la saisie assistee (CA-CAT-4)', () => {
	/** Laisse passer les microtâches ET la boucle d'événements, sans rien mesurer. */
	function rendreLaMain(): Promise<void> {
		return new Promise((resoudre) => {
			setTimeout(resoudre, 0)
		})
	}

	function classeeSemee(libelleDeSeance: string): ReferenceClasseeSeance {
		return {
			cle: cleReference(libelleDeSeance),
			libelle: libelleDeSeance,
			occurrences: 1,
			dernierUsage: MARDI_4_AOUT_9H,
			fabriquee: true,
			prixDerniereClose: 28,
		}
	}

	it('suggestionsCatalogue rend le vivier complet sans plafond', async () => {
		// Six créations actives, une archivée. Tous les modèles partagent le même
		// `prixMajLe`, donc `lister()` les rend par libellé croissant — l'ordre est
		// total et connu, il ne dépend pas de l'ordre d'énumération des clés.
		const actifs = ['Chat', 'Girafe', 'Lapin', 'Mobile forêt', 'Ourson', 'Vache'].map(
			(libelle, rang) => modeleSeme({ id: `m-${rang + 1}`, libelle }),
		)
		const archive = modeleSeme({ id: 'm-7', libelle: 'Renard', archiveLe: MARDI_4_AOUT_9H })
		const donneesInitiales: Record<string, unknown> = {
			[cleModele(archive.id)]: archive,
		}
		for (const actif of actifs) {
			donneesInitiales[cleModele(actif.id)] = actif
		}
		const espionClassees = jest.fn(async (): Promise<readonly ReferenceClasseeSeance[]> => [
			classeeSemee('VACHE'),
			classeeSemee('mobile forêt'),
			// Archivée : sortie de `lister()`, donc du vivier (CA-CAT-6).
			classeeSemee('Renard'),
			// Fabriquée mais jamais cataloguée, et NON confondue avec « Ourson » :
			// la jointure est exacte, pas une sous-chaîne (KR-012).
			classeeSemee('Ourson à roulettes'),
		])
		const { service, persistance } = creerAtelier({
			donneesInitiales,
			referencesClassees: espionClassees,
		})

		// SIX propositions, alors que l'écran n'en affichera que quatre : le plafond
		// est une décision d'écran et il s'applique APRÈS le filtre de saisie.
		// Les deux fabriquées en tête dans l'ordre du CLASSEMENT, à la graphie du
		// CATALOGUE ; les quatre jamais fabriquées derrière, dans l'ordre de
		// `lister()`.
		expect(await service.suggestionsCatalogue()).toEqual([
			'Vache',
			'Mobile forêt',
			'Chat',
			'Girafe',
			'Lapin',
			'Ourson',
		])

		// La fréquence ne se relit qu'au contrat, une seule fois par appel.
		expect(espionClassees).toHaveBeenCalledTimes(1)
		// Lecture pure : aucune écriture, aucun identifiant consommé, hors file.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
	})

	it('un catalogue vide ne rend aucun candidat, meme sur un historique riche (CA-CAT-4)', async () => {
		// L'état de premier lancement, et celui que l'écran Nouvelle séance doit
		// savoir rendre sans se vider : rangée montée, message, champ validable.
		const { service } = creerAtelier({
			referencesClassees: async () => [classeeSemee('Vache'), classeeSemee('Mobile forêt')],
		})

		expect(await service.suggestionsCatalogue()).toEqual([])
	})

	it('herite de lister() l attente de l amorcage, sans la rejouer (KR-032)', async () => {
		// Le hook de Nouvelle séance charge ce vivier AU MONTAGE, en concurrence avec
		// l'amorçage déclenché par `main.tsx`. Sans cette attente, la rangée se
		// remplirait sous les yeux de l’artisane après un premier rendu vide.
		let resoudreClassees: (valeur: readonly ReferenceClasseeSeance[]) => void = () => {}
		const classementEnVol = new Promise<readonly ReferenceClasseeSeance[]>((resoudre) => {
			resoudreClassees = resoudre
		})
		const { service } = creerAtelier({ referencesClassees: () => classementEnVol })

		// Déclenché sans être attendu, exactement comme `main.tsx` le fait.
		void service.amorcerDepuisHistorique()

		let resolu = false
		const vivier = service.suggestionsCatalogue().then((valeur) => {
			resolu = true
			return valeur
		})
		await rendreLaMain()

		expect(resolu).toBe(false)

		resoudreClassees([classeeSemee('Vache')])

		expect(await vivier).toEqual(['Vache'])
	})
})
