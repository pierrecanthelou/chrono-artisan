import { creerCreneauService, type SaisieCreneau } from '../CreneauService'
import {
	cleAutre,
	cleCreneau,
	cleJournee,
	cleModele,
	cleSeance,
	decomposerCleCreneau,
	PREFIXE_CRENEAU,
} from '../persistenceKeys'
import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Tests de **contrat** de `CreneauService` — la forme de ce qui est écrit, le
 * chemin d'écriture, l'ordre livré et les cas d'échec. Pas des tests d'écran :
 * l'ordre lui-même se prouve dans `ordreCreneaux.test.ts`, l'arithmétique des
 * heures dans `heures.test.ts`.
 *
 * L'horloge est **injectée** et pilotée à la main (KR-002, CA-TEC-3) : `creeLe`
 * est assertable à la milliseconde, donc le départage de la liste est vérifiable
 * sans dépendre du temps mural.
 */

const SAISIE_VALIDE: SaisieCreneau = {
	type: 'marche',
	lieu: 'Marché de Cluny',
	jour: '2026-08-04',
	heureDebut: '09:00',
	heureFin: '19:00',
}

/** Horloge injectée, avançable à la main — jamais `Date.now()`. */
function horlogePilotee(depart: number) {
	let instant = depart
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

function monterService(persistance: PersistanceFactice, depart = 1_000) {
	const horloge = horlogePilotee(depart)
	return {
		service: creerCreneauService({ persistance, maintenant: horloge.maintenant }),
		horloge,
	}
}

/**
 * Rend la main à la boucle d'événements plusieurs fois — de quoi élargir la
 * fenêtre d'entrelacement d'un test de concurrence, sans jamais dépendre du temps
 * mural.
 */
async function tourDeBoucle(): Promise<void> {
	await Promise.resolve()
	await Promise.resolve()
	await Promise.resolve()
}

/** Les clés qui portent cet identifiant — le DERNIER segment, jamais `includes` (KR-012). */
function clesPortant(cles: readonly string[], id: string): readonly string[] {
	return cles.filter((cle) => {
		const decomposee = decomposerCleCreneau(cle)
		return decomposee !== null && decomposee.id === id
	})
}

describe('CreneauService.creer', () => {
	it('creer ecrit sous creneau slash jour slash id par un seul ecrireAtomiquement', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance, 1_754_300_000_000)

		const creneau = await service.creer(SAISIE_VALIDE)

		// UNE transaction, et rien d'autre : un `set` direct ferait de
		// `creneau/<jour>/<id>` une clé écrite par deux chemins différents, et c'est
		// l'unicité de chemin qui rendra le déplacement de clé d'it2 vérifiable
		// (KR-049).
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const operations = persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]
		expect(operations).toHaveLength(1)
		expect(operations?.[0]?.operation).toBe('set')
		expect(operations?.[0]?.cle).toBe(cleCreneau('2026-08-04', creneau.id))

		// `creeLe` vient de l'HORLOGE INJECTÉE, jamais du temps mural.
		expect(creneau.creeLe).toBe(1_754_300_000_000)
		expect(creneau.jour).toBe('2026-08-04')
		expect(creneau.type).toBe('marche')
		expect(creneau.lieu).toBe('Marché de Cluny')
		expect(creneau.heureDebut).toBe('09:00')
		expect(creneau.heureFin).toBe('19:00')
		expect(creneau.id).not.toBe('')

		// La clé énumérée est bien celle-là, et une seule.
		expect(await persistance.keys(PREFIXE_CRENEAU)).toEqual([
			cleCreneau('2026-08-04', creneau.id),
		])
	})

	it('le jour vit dans la CLE et JAMAIS dans la valeur persistee', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const creneau = await service.creer(SAISIE_VALIDE)
		const valeur = persistance.instantane()[cleCreneau('2026-08-04', creneau.id)]

		// Un jour porté des deux côtés finirait par diverger, et deux lignes
		// identiques apparaîtraient dans la liste sans que rien ne le dise. C'est
		// aussi ce qui rendra le déplacement de clé d'it2 atomique sur UNE seule
		// vérité (KR-049).
		expect(valeur).not.toHaveProperty('jour')
		expect(Object.keys(valeur as object).sort()).toEqual([
			'creeLe',
			'heureDebut',
			'heureFin',
			'id',
			'lieu',
			'type',
		])
	})

	it('la duree n est pas un champ persiste — c est une vue recalculee', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const creneau = await service.creer(SAISIE_VALIDE)
		const valeur = persistance.instantane()[cleCreneau('2026-08-04', creneau.id)]

		// La persister la ferait diverger de ses bornes à la première correction
		// d'heure — et c'est une valeur qui entre dans le temps de travail compté.
		expect(valeur).not.toHaveProperty('dureeMs')
		expect(valeur).not.toHaveProperty('duree')
		expect(creneau).not.toHaveProperty('dureeMs')
	})

	it('rogne le lieu sans le tronquer ni le borner', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const rogne = await service.creer({ ...SAISIE_VALIDE, lieu: '  Marché de Cluny  ' })
		expect(rogne.lieu).toBe('Marché de Cluny')

		// AUCUNE borne de longueur : rien dans la spec consolidée ni dans le doc de
		// critères n'en porte une (arbitrage de cadrage). Ce test constate l'absence
		// de casse, il n'asserte aucune troncature.
		const tresLong = 'Marché de Cluny '.repeat(40).trim()
		const long = await service.creer({ ...SAISIE_VALIDE, lieu: tresLong })
		expect(long.lieu).toBe(tresLong)
	})

	it('creer leve sur lieu vide jour mal forme ou fin qui ne suit pas le debut, sans ecrire', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		// 1 — lieu vide après rognage (CA-FRM-3).
		await expect(service.creer({ ...SAISIE_VALIDE, lieu: '   ' })).rejects.toThrow(
			/lieu non vide/,
		)
		// 2 — jour mal formé : la garde vient de `persistenceKeys`, une seule
		//     grammaire de clé pour tout le produit.
		await expect(service.creer({ ...SAISIE_VALIDE, jour: '4 août 2026' })).rejects.toThrow(
			/jour mal formé/,
		)
		// 3 — heures mal formées.
		await expect(service.creer({ ...SAISIE_VALIDE, heureFin: '19h' })).rejects.toThrow(
			/mal formée/,
		)
		// 4 — fin ANTÉRIEURE au début.
		await expect(
			service.creer({ ...SAISIE_VALIDE, heureDebut: '19:00', heureFin: '09:00' }),
		).rejects.toThrow(/ne suit pas le début/)
		// 5 — fin ÉGALE au début : cinquième cas, absent des quatre énumérés par la
		//     méthode de CA-FRM-3, tranché au cadrage (durée nulle interdite).
		await expect(
			service.creer({ ...SAISIE_VALIDE, heureDebut: '09:00', heureFin: '09:00' }),
		).rejects.toThrow(/ne suit pas le début/)

		// AUCUNE écriture, par aucun des trois chemins — pas même un identifiant
		// consommé sur une clé qui resterait.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(await persistance.keys(PREFIXE_CRENEAU)).toEqual([])
	})

	it('deux creneaux nes dans la meme milliseconde portent deux cles distinctes', async () => {
		// L'horloge n'avance pas : seul le suffixe aléatoire de l'identifiant
		// distingue les deux. Sans lui, le second écraserait le premier en silence.
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const premier = await service.creer(SAISIE_VALIDE)
		const second = await service.creer({ ...SAISIE_VALIDE, lieu: 'Boutique du Bourg' })

		expect(premier.id).not.toBe(second.id)
		expect(await persistance.keys(PREFIXE_CRENEAU)).toHaveLength(2)
	})

	it('un echec de la transaction remonte tel quel et ne laisse rien derriere lui', async () => {
		// `creer` n'attrape rien : une panne de persistance n'est pas un refus métier,
		// et l'absorber ferait rendre un `Creneau` que l'appareil ne porte pas.
		const persistance = creerPersistanceFactice()
		const service = creerCreneauService({
			persistance: {
				...persistance,
				ecrireAtomiquement: async () => {
					throw new Error('persistance indisponible')
				},
			},
			maintenant: () => 2_000,
		})

		await expect(service.creer(SAISIE_VALIDE)).rejects.toThrow(/persistance indisponible/)
		expect(persistance.instantane()).toEqual({})
	})
})

describe('CreneauService.lister', () => {
	it('lister rend l ordre antichronologique et recompose le jour depuis la cle', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance, 1_000)

		const ancien = await service.creer({
			...SAISIE_VALIDE,
			jour: '2026-07-31',
			lieu: 'Juillet',
		})
		horloge.avancerDe(1)
		const jourPeupleTot = await service.creer({
			...SAISIE_VALIDE,
			jour: '2026-08-04',
			lieu: 'Cluny matin',
		})
		horloge.avancerDe(1)
		const jourPeupleTard = await service.creer({
			...SAISIE_VALIDE,
			jour: '2026-08-04',
			type: 'boutique',
			lieu: 'Bourg après-midi',
		})
		horloge.avancerDe(1)
		const recent = await service.creer({
			...SAISIE_VALIDE,
			jour: '2026-09-01',
			lieu: 'Septembre',
		})

		const listes = await service.lister()

		// Jour décroissant, puis `creeLe` décroissant : la dernière entrée d'un jour
		// déjà peuplé passe en tête de ce jour (CA-FRM-6, CA-LST-1).
		expect(listes.map((creneau) => creneau.lieu)).toEqual([
			'Septembre',
			'Bourg après-midi',
			'Cluny matin',
			'Juillet',
		])
		expect(listes.map((creneau) => creneau.id)).toEqual([
			recent.id,
			jourPeupleTard.id,
			jourPeupleTot.id,
			ancien.id,
		])

		// Le jour rendu vient de la CLÉ — la valeur persistée ne le porte pas.
		expect(listes.map((creneau) => creneau.jour)).toEqual([
			'2026-09-01',
			'2026-08-04',
			'2026-08-04',
			'2026-07-31',
		])
		// Et le type traverse intact, jusqu'à l'étiquette de la ligne (CA-FRM-4).
		expect(listes[1]?.type).toBe('boutique')
	})

	it('rend la liste vide sur un appareil neuf, jamais null ni une erreur', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)
		// L'état de premier lancement (CA-LST-6) : c'est la liste vide qui pilote
		// l'état vide habité, pas une absence de réponse.
		expect(await service.lister()).toEqual([])
	})

	it('ignore une cle etrangere et une valeur disparue plutot que d echouer', async () => {
		// Une clé qui n'est pas une clé de créneau, et une clé de créneau dont la
		// valeur a disparu entre `keys()` et `get()` : les deux sont écartées. Lever
		// ferait échouer l'écran entier sur une course que l'appelant ne peut ni
		// prévoir ni réparer.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleCreneau('2026-08-04', 'c1')]: {
					id: 'c1',
					type: 'marche',
					lieu: 'Cluny',
					heureDebut: '09:00',
					heureFin: '19:00',
					creeLe: 10,
				},
				'creneau/pas-un-jour/c2': { id: 'c2' },
				'creneau/2026-08-04/a/b': { id: 'c3' },
				// Clé de créneau parfaitement formée, valeur absente : la course
				// `keys()` puis `get()`. Rendue en trou, la liste afficherait une ligne
				// sans lieu ni heures ; en levant, l'écran entier tomberait.
				[cleCreneau('2026-08-03', 'c4')]: null,
			},
		})
		const { service } = monterService(persistance)

		const listes = await service.lister()
		expect(listes).toHaveLength(1)
		expect(listes[0]?.id).toBe('c1')
		expect(listes[0]?.jour).toBe('2026-08-04')
	})

	it('ne ramasse AUCUNE cle hors de l espace creneau', async () => {
		// Le temps de travail total additionne fabrication + Autre + marché +
		// boutique (spec consolidée § 1.4, l.68), quatre catégories distinctes : une
		// journée de fabrication lue comme un créneau se compterait deux fois.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleJournee('2026-08-04', 's1')]: { jour: '2026-08-04', dureeCumuleeMs: 3_600_000 },
				[cleAutre('2026-08-04', 'a1')]: { debut: 1, fin: 2 },
				[cleSeance('s1')]: { id: 's1' },
				[cleModele('m1')]: { id: 'm1' },
			},
		})
		const { service } = monterService(persistance)
		expect(await service.lister()).toEqual([])
	})
})

/**
 * Les cinq refus de `modifier` (CA-FRM-3 + identifiant inconnu).
 *
 * `idForce` à `null` = « prends l'identifiant réellement créé par le test » : ces
 * quatre cas-là portent sur la SAISIE, pas sur l'identifiant, et doivent lever même
 * quand le créneau visé existe bel et bien.
 */
const REFUS_MODIFIER: [string, string | null, SaisieCreneau, RegExp][] = [
	['identifiant inconnu', 'creneau-fantome', SAISIE_VALIDE, /créneau inconnu/],
	['lieu vide', null, { ...SAISIE_VALIDE, lieu: '   ' }, /lieu non vide/],
	['jour mal forme', null, { ...SAISIE_VALIDE, jour: '11 août 2026' }, /jour mal formé/],
	['heures mal formees', null, { ...SAISIE_VALIDE, heureFin: '19h' }, /mal formée/],
	// Fin ÉGALE au début : la frontière stricte de CA-FRM-3 (l.134, lu strictement).
	// La fin antérieure emprunte exactement le même chemin et est déjà couverte côté
	// `creer` — c'est la borne à un caractère qui mérite la place ici.
	[
		'fin qui ne suit pas le debut',
		null,
		{ ...SAISIE_VALIDE, heureDebut: '19:00', heureFin: '19:00' },
		/ne suit pas le début/,
	],
]

describe('CreneauService.modifier', () => {
	it('modifier change le jour et emet un seul ecrireAtomiquement portant un remove et un set', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance, 1_754_300_000_000)
		const creneau = await service.creer(SAISIE_VALIDE)
		persistance.espions.ecrireAtomiquement.mockClear()

		const modifie = await service.modifier(creneau.id, {
			...SAISIE_VALIDE,
			jour: '2026-08-11',
		})

		// UNE transaction, et rien d'autre : le déplacement de clé de KR-049 est un
		// geste indivisible. Deux `ecrireAtomiquement`, ou un `remove` puis un `set`
		// hors transaction, laisseraient le créneau nulle part entre les deux.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const operations = persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]
		expect(operations).toHaveLength(2)
		expect(operations?.[0]).toEqual({
			operation: 'remove',
			cle: cleCreneau('2026-08-04', creneau.id),
		})
		expect(operations?.[1]?.operation).toBe('set')
		expect(operations?.[1]?.cle).toBe(cleCreneau('2026-08-11', creneau.id))

		expect(modifie.jour).toBe('2026-08-11')
		// Le jour vit dans la CLÉ, et le déplacement ne l'a pas fait entrer dans la
		// valeur au passage.
		expect(persistance.instantane()[cleCreneau('2026-08-11', creneau.id)]).not.toHaveProperty(
			'jour',
		)
	})

	it('modifier a jour inchange emet un seul set et aucun remove', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance, 1_754_300_000_000)
		const creneau = await service.creer(SAISIE_VALIDE)
		persistance.espions.ecrireAtomiquement.mockClear()

		const modifie = await service.modifier(creneau.id, {
			...SAISIE_VALIDE,
			type: 'boutique',
			lieu: 'Boutique du Bourg',
			heureFin: '18:00',
		})

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		const operations = persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]
		expect(operations).toHaveLength(1)
		expect(operations?.[0]?.operation).toBe('set')
		expect(operations?.[0]?.cle).toBe(cleCreneau('2026-08-04', creneau.id))

		// AUCUN `remove`, ni dans la transaction ni hors d'elle : `[remove, set]` sur
		// la MÊME clé serait un chemin d'auto-effacement — interrompu entre les deux
		// opérations, il laisserait le créneau nulle part.
		expect(operations?.some((operation) => operation.operation === 'remove')).toBe(false)
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		expect(modifie.jour).toBe('2026-08-04')
		expect(modifie.type).toBe('boutique')
		expect(modifie.lieu).toBe('Boutique du Bourg')
		expect(modifie.heureFin).toBe('18:00')
		expect(clesPortant(await persistance.keys(PREFIXE_CRENEAU), creneau.id)).toEqual([
			cleCreneau('2026-08-04', creneau.id),
		])
	})

	it('apres un changement de jour une seule cle porte l identifiant', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)
		const creneau = await service.creer(SAISIE_VALIDE)

		await service.modifier(creneau.id, { ...SAISIE_VALIDE, jour: '2026-08-11' })

		// L'ancienne clé est bien PARTIE. Deux clés survivantes, c'est le doublon que
		// `lister()` compterait deux fois — une ligne fantôme au jour d'avant, que
		// rien n'annoncerait (KR-049).
		expect(clesPortant(await persistance.keys(PREFIXE_CRENEAU), creneau.id)).toEqual([
			cleCreneau('2026-08-11', creneau.id),
		])
		const listes = await service.lister()
		expect(listes).toHaveLength(1)
		expect(listes[0]?.jour).toBe('2026-08-11')
		expect(listes[0]?.id).toBe(creneau.id)
	})

	it('modifier conserve creeLe et l identifiant sans lire l horloge', async () => {
		const persistance = creerPersistanceFactice()
		const maintenant = jest.fn(() => 1_754_300_000_000)
		const service = creerCreneauService({ persistance, maintenant })

		const creneau = await service.creer(SAISIE_VALIDE)
		const appelsApresCreation = maintenant.mock.calls.length
		expect(appelsApresCreation).toBeGreaterThan(0)

		const modifie = await service.modifier(creneau.id, {
			...SAISIE_VALIDE,
			jour: '2026-09-01',
			lieu: 'Halle du Bourg',
		})

		// Le compteur d'appels de l'horloge INJECTÉE est inchangé : `modifier` ne la
		// lit pas. `creeLe` est l'horodatage de CRÉATION — CA-LST-1 trie sur le jour
		// du créneau et ne s'en sert que comme départage intra-jour, donc le mettre à
		// jour ferait sauter une ligne en tête de son jour sans que sa date ait bougé.
		expect(maintenant.mock.calls.length).toBe(appelsApresCreation)
		expect(modifie.id).toBe(creneau.id)
		expect(modifie.creeLe).toBe(creneau.creeLe)

		// Et la valeur RÉELLEMENT écrite, pas seulement celle rendue.
		const valeur = persistance.instantane()[cleCreneau('2026-09-01', creneau.id)]
		expect(valeur).toMatchObject({ id: creneau.id, creeLe: creneau.creeLe })
		// Aucun champ « dernière touche » n'est ajouté : aucune source produit n'en
		// porte un (arbitrage de raffinage, désaccord 5).
		expect(valeur).not.toHaveProperty('modifieLe')
	})

	it('deux modifier concurrents ne laissent qu une seule cle portant l identifiant', async () => {
		// PORTÉE RÉELLE, à ne pas surinterpréter : jest est mono-thread. Ce test
		// prouve un ORDONNANCEMENT de promesses soumises dans le même tick, jamais une
		// garantie contre une concurrence multi-processus ou multi-onglet — même
		// portée que le précédent `ModeleService.test.ts:282`.
		const socle = creerPersistanceFactice()
		const { service: amorce } = monterService(socle)
		const creneau = await amorce.creer(SAISIE_VALIDE)

		// Le contrôle d'entrelacement se pose ICI, par surcharge locale du bouchon —
		// `persistanceFactice` n'a pas à connaître ce test. `keys` rend la main
		// plusieurs fois avant de répondre : sans file, les deux corrections liraient
		// toutes deux la clé du 4 août, émettraient chacune `[remove 4 août, set son
		// jour]`, le second `remove` serait un no-op, et DEUX clés porteraient le même
		// identifiant.
		const persistance: PersistanceFactice = {
			...socle,
			keys: async (prefixe: string) => {
				await tourDeBoucle()
				return socle.keys(prefixe)
			},
		}
		const { service } = monterService(persistance)

		await Promise.all([
			service.modifier(creneau.id, { ...SAISIE_VALIDE, jour: '2026-08-11' }),
			service.modifier(creneau.id, { ...SAISIE_VALIDE, jour: '2026-08-18' }),
		])

		expect(clesPortant(await socle.keys(PREFIXE_CRENEAU), creneau.id)).toHaveLength(1)
		expect(await service.lister()).toHaveLength(1)
	})

	it.each(REFUS_MODIFIER)(
		'modifier leve sur %s sans aucune ecriture',
		async (_cas, idForce, saisie, message) => {
			const persistance = creerPersistanceFactice()
			const { service } = monterService(persistance)
			const creneau = await service.creer(SAISIE_VALIDE)
			const instantaneAvant = persistance.instantane()
			persistance.espions.ecrireAtomiquement.mockClear()

			await expect(service.modifier(idForce ?? creneau.id, saisie)).rejects.toThrow(message)

			// Aucune écriture par aucun des trois chemins, et l'appareil est
			// bit-à-bit celui d'avant : un refus qui aurait déjà retiré l'ancienne clé
			// aurait effacé le créneau que l’artisane voulait corriger.
			expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
			expect(persistance.espions.set).not.toHaveBeenCalled()
			expect(persistance.espions.remove).not.toHaveBeenCalled()
			expect(persistance.instantane()).toEqual(instantaneAvant)
		},
	)

	it('modifier un creneau ne touche pas un second creneau du meme jour', async () => {
		// Deux identifiants dont l'un est PRÉFIXE de l'autre — `c1` et `c12` : c'est
		// exactement ce qu'un `cle.includes(id)` confondrait (KR-012), et rien
		// n'interdit ce préfixe aux identifiants générés (instant en base 36 + suffixe
		// aléatoire). Le voisin serait déplacé, ou effacé, sans une ligne d'erreur.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleCreneau('2026-08-04', 'c1')]: {
					id: 'c1',
					type: 'marche',
					lieu: 'Cluny matin',
					heureDebut: '09:00',
					heureFin: '13:00',
					creeLe: 10,
				},
				[cleCreneau('2026-08-04', 'c12')]: {
					id: 'c12',
					type: 'boutique',
					lieu: 'Bourg après-midi',
					heureDebut: '14:00',
					heureFin: '18:00',
					creeLe: 20,
				},
			},
		})
		const { service } = monterService(persistance)
		const voisinAvant = persistance.instantane()[cleCreneau('2026-08-04', 'c12')]
		const appareilAvant = persistance.instantane()

		// Une SOUS-CHAÎNE d'identifiant ne désigne personne : `c` ne doit pas ramasser
		// `c1`. Sous un lookup par `includes`, cet appel-ci déplacerait le créneau du
		// voisin au lieu de lever.
		await expect(
			service.modifier('c', { ...SAISIE_VALIDE, jour: '2026-08-11' }),
		).rejects.toThrow(/créneau inconnu/)
		expect(persistance.instantane()).toEqual(appareilAvant)

		const modifie = await service.modifier('c1', {
			...SAISIE_VALIDE,
			jour: '2026-08-11',
			lieu: 'Cluny déplacé',
		})

		expect(modifie.id).toBe('c1')
		expect(modifie.creeLe).toBe(10)
		// Le voisin du même jour est intact, à l'octet près.
		expect(persistance.instantane()[cleCreneau('2026-08-04', 'c12')]).toEqual(voisinAvant)
		expect(await persistance.keys(PREFIXE_CRENEAU)).toEqual([
			cleCreneau('2026-08-04', 'c12'),
			cleCreneau('2026-08-11', 'c1'),
		])
	})
})

describe('CreneauService.lire', () => {
	it('lire recompose le jour depuis la cle, rend null sur identifiant inconnu, et appelle reellement persistance.get', async () => {
		const socle = creerPersistanceFactice({
			donneesInitiales: {
				[cleCreneau('2026-08-04', 'c1')]: {
					id: 'c1',
					type: 'boutique',
					lieu: 'Boutique du Bourg',
					heureDebut: '10:00',
					heureFin: '18:30',
					creeLe: 42,
				},
			},
		})

		// `persistanceFactice` n'espionne que les trois chemins d'ÉCRITURE. L'espion de
		// lecture se pose donc ICI, par surcharge locale du bouchon : sans lui, un
		// `lire` qui reconstruirait un créneau depuis la seule clé — ou depuis un
		// cache — passerait au vert sans jamais avoir touché l'appareil (CA-FRM-4,
		// volet persistance).
		const clesLues: string[] = []
		const persistance: PersistanceFactice = {
			...socle,
			get: async <T>(cle: string): Promise<T | null> => {
				clesLues.push(cle)
				return socle.get<T>(cle)
			},
		}
		const { service } = monterService(persistance)

		const lu = await service.lire('c1')

		expect(clesLues).toEqual([cleCreneau('2026-08-04', 'c1')])
		expect(lu).toEqual({
			id: 'c1',
			type: 'boutique',
			lieu: 'Boutique du Bourg',
			// Recomposé depuis la CLÉ — la valeur persistée ne porte pas de jour.
			jour: '2026-08-04',
			heureDebut: '10:00',
			heureFin: '18:30',
			creeLe: 42,
		})

		clesLues.length = 0
		// Identifiant inconnu : `null`, JAMAIS une levée — la référence pendante est
		// exposée, jamais réparée (même doctrine que `decomposerCleCreneau`).
		await expect(service.lire('c-fantome')).resolves.toBeNull()
		// Et `c1` ne répond pas pour `c` : le lookup porte sur le DERNIER segment de
		// la clé, jamais sur une sous-chaîne (KR-012).
		await expect(service.lire('c')).resolves.toBeNull()
		// Aucun `get` n'est parti sur un identifiant qui ne désigne rien.
		expect(clesLues).toEqual([])
	})
})

/**
 * Suppression (itération 3, plan `.claude/raffinage/creneaux-it3.plan.md` § 4 et
 * § 7) — quatre tests de **contrat**, pas d'écran : la clé réellement effacée, le
 * cas de l'identifiant inconnu, la sérialisation par `enSerie`, et le tour complet
 * côté service.
 *
 * Le libellé du `describe` suit le plan (« CreneauService -- supprimer ») et non la
 * graphie pointée des trois blocs plus haut : c'est celui que le plan nomme, donc
 * celui qu'on retrouve en cherchant la trace de l'itération.
 */
describe('CreneauService -- supprimer', () => {
	/**
	 * Identifiant **visé**, choisi pour être une sous-chaîne du segment JOUR d'une
	 * autre clé (`creneau/2026-08-04/c9`) : c'est le piège du plan § 7. Un lookup par
	 * `cle.includes(id)` (KR-012) ramasserait la clé piège AVANT la bonne — les clés
	 * sont énumérées triées, et « 2026-08-04… » précède « 2026-08-11… » — et
	 * effacerait le créneau du voisin sans une ligne d'erreur. Sans ce piège, le test
	 * est vert sur une implémentation fautive.
	 */
	const ID_VISE = '08-04'
	const CLE_VISEE = cleCreneau('2026-08-11', ID_VISE)
	const CLE_PIEGE = cleCreneau('2026-08-04', 'c9')

	function fixtureQuatreCles() {
		return creerPersistanceFactice({
			donneesInitiales: {
				[CLE_PIEGE]: {
					id: 'c9',
					type: 'marche',
					lieu: 'Piège du 4 août',
					heureDebut: '08:00',
					heureFin: '12:00',
					creeLe: 9,
				},
				[CLE_VISEE]: {
					id: ID_VISE,
					type: 'marche',
					lieu: 'Marché de Cluny',
					heureDebut: '09:00',
					heureFin: '19:00',
					creeLe: 10,
				},
				[cleCreneau('2026-08-18', 'c7')]: {
					id: 'c7',
					type: 'boutique',
					lieu: 'Boutique du Bourg',
					heureDebut: '10:00',
					heureFin: '18:30',
					creeLe: 20,
				},
				[cleCreneau('2026-09-01', 'c8')]: {
					id: 'c8',
					type: 'marche',
					lieu: 'Halle de septembre',
					heureDebut: '07:00',
					heureFin: '13:00',
					creeLe: 30,
				},
			},
		})
	}

	it('supprime la cle retrouvee par keys(), jamais recomposee', async () => {
		const socle = fixtureQuatreCles()

		// Espion de LECTURE posé ici — `persistanceFactice` n'espionne que les trois
		// chemins d'écriture. Sans lui, une implémentation qui recomposerait
		// `cleCreneau(jour, id)` à partir d'un jour venu d'ailleurs passerait au vert
		// tant que le jour deviné tombe juste : le point du contrat est que la clé
		// vient de l'ÉNUMÉRATION, pas d'une reconstruction.
		const prefixesEnumeres: string[] = []
		const persistance: PersistanceFactice = {
			...socle,
			keys: async (prefixe: string) => {
				prefixesEnumeres.push(prefixe)
				return socle.keys(prefixe)
			},
		}
		const { service } = monterService(persistance)

		await service.supprimer(ID_VISE)

		expect(prefixesEnumeres).toEqual([PREFIXE_CRENEAU])

		// UNE transaction, UNE opération, et la clé est celle du 11 août — jamais
		// celle du piège, dont le segment jour contient pourtant l'identifiant visé.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'remove', cle: CLE_VISEE },
		])
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// L'appareil : la clé visée est partie, les trois autres sont intactes.
		expect(await socle.keys(PREFIXE_CRENEAU)).toEqual([
			CLE_PIEGE,
			cleCreneau('2026-08-18', 'c7'),
			cleCreneau('2026-09-01', 'c8'),
		])
		const restants = await service.lister()
		expect(restants.map((creneau) => creneau.id).sort()).toEqual(['c7', 'c8', 'c9'])
	})

	it('un id inconnu resout sans lever et n appelle ni remove ni set ni ecrireAtomiquement', async () => {
		const persistance = fixtureQuatreCles()
		const { service } = monterService(persistance)
		const instantaneAvant = persistance.instantane()

		// Idempotence : l'état demandé est déjà celui de l'appareil. Lever ferait
		// tomber l'écran de l’artisane sur un double clic ou sur une ligne effacée
		// ailleurs, alors qu'il n'y a rien à réparer (critère nº 6 du plan).
		await expect(service.supprimer('c-fantome')).resolves.toBeUndefined()
		// Et une SOUS-CHAÎNE ne désigne personne : `c` ne ramasse pas `c7` (KR-012).
		await expect(service.supprimer('c')).resolves.toBeUndefined()
		// Le segment JOUR d'une clé n'est pas un identifiant non plus.
		await expect(service.supprimer('2026-08-04')).resolves.toBeUndefined()

		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})

	it('supprimer et modifier concurrents sur le meme creneau sont serialises par enSerie', async () => {
		// PORTÉE RÉELLE, à ne pas surinterpréter : jest est mono-thread. Ce test
		// prouve un ORDONNANCEMENT de promesses soumises dans le même tick, jamais une
		// garantie contre une concurrence multi-processus ou multi-onglet — même
		// portée que le test des deux `modifier` concurrents plus haut.
		const socle = creerPersistanceFactice()
		const { service: amorce } = monterService(socle)
		const creneau = await amorce.creer(SAISIE_VALIDE)
		socle.espions.ecrireAtomiquement.mockClear()

		// L'entrelacement se pilote ICI, par surcharge locale du bouchon.
		// `keys` rend la main plusieurs fois avant de répondre, et la PREMIÈRE
		// écriture est différée jusqu'à ce que le test la relâche : hors file, la
		// suppression lirait la clé du 4 août pendant que la correction s'apprête à
		// écrire celle du 11, effacerait une clé déjà retirée, et la NOUVELLE clé
		// survivrait à la suppression — le créneau reviendrait à l'écran suivant.
		let debloquer: () => void = () => {}
		const premiereEcritureDifferee = new Promise<void>((resoudre) => {
			debloquer = resoudre
		})
		let ecrituresVues = 0
		const persistance: PersistanceFactice = {
			...socle,
			keys: async (prefixe: string) => {
				await tourDeBoucle()
				return socle.keys(prefixe)
			},
			ecrireAtomiquement: async (operations) => {
				ecrituresVues += 1
				if (ecrituresVues === 1) {
					await premiereEcritureDifferee
				}
				return socle.ecrireAtomiquement(operations)
			},
		}
		const { service } = monterService(persistance)

		// Les deux partent SANS ATTENDRE — c'est le geste que le critère nº 7 décrit.
		const modification = service.modifier(creneau.id, { ...SAISIE_VALIDE, jour: '2026-08-11' })
		const suppression = service.supprimer(creneau.id)

		await tourDeBoucle()
		debloquer()
		await Promise.all([modification, suppression])

		// L'ORDRE des transactions dit la sérialisation, pas seulement l'état final :
		// le déplacement de clé d'abord, l'effacement ensuite — et l'effacement porte
		// la clé du 11 août, celle que la correction venait d'écrire.
		expect(socle.espions.ecrireAtomiquement).toHaveBeenCalledTimes(2)
		expect(socle.espions.ecrireAtomiquement.mock.calls[0]?.[0]).toEqual([
			{ operation: 'remove', cle: cleCreneau('2026-08-04', creneau.id) },
			{
				operation: 'set',
				cle: cleCreneau('2026-08-11', creneau.id),
				valeur: expect.anything(),
			},
		])
		expect(socle.espions.ecrireAtomiquement.mock.calls[1]?.[0]).toEqual([
			{ operation: 'remove', cle: cleCreneau('2026-08-11', creneau.id) },
		])

		// AUCUNE clé orpheline sous `creneau/` — ni celle du jour d'origine, ni celle
		// du jour d'arrivée.
		expect(clesPortant(await socle.keys(PREFIXE_CRENEAU), creneau.id)).toHaveLength(0)
		expect(await socle.keys(PREFIXE_CRENEAU)).toEqual([])
		expect(await service.lister()).toEqual([])
	})

	it('supprimer retire le creneau de lister()', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance, 1_754_300_000_000)

		const premier = await service.creer(SAISIE_VALIDE)
		horloge.avancerDe(1_000)
		const second = await service.creer({ ...SAISIE_VALIDE, lieu: 'Boutique du Bourg' })
		expect((await service.lister()).map((creneau) => creneau.id)).toEqual([
			second.id,
			premier.id,
		])

		await service.supprimer(second.id)

		// Le tour complet, côté service : la liste ne le porte plus, `lire` ne le
		// retrouve plus, et le voisin est intact.
		expect((await service.lister()).map((creneau) => creneau.id)).toEqual([premier.id])
		await expect(service.lire(second.id)).resolves.toBeNull()
		await expect(service.lire(premier.id)).resolves.toMatchObject({ id: premier.id })

		// Supprimer deux fois le même identifiant reste sans effet et sans levée.
		await expect(service.supprimer(second.id)).resolves.toBeUndefined()
		expect(await service.lister()).toHaveLength(1)
	})
})
