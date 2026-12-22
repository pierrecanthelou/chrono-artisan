import { creerEventBus } from '../EventBus'
import type { PersistenceService } from '../PersistenceService'
import { cleSeance } from '../persistenceKeys'
import { STATUTS, type StatutSeance } from '../regles'
import {
	aEteFabriquee,
	prixDerniereClose,
	referencesClasseesImpl,
} from '../seance/referencesClassees'
import { creerSeanceService, type Seance } from '../SeanceService'
import { classerReferences } from '../utils/frequences'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * Contrat de `brain/seance/referencesClassees` — itération 3 de `catalogue`
 * (CA-CAT-5), et non-régression de CA-CHR-4.
 *
 * Ce que ce fichier prouve, et que rien d'autre ne prouvera :
 *
 *  · **quels statuts comptent** comme « déjà fabriqué ». C'est la garde d'une
 *    suppression irréversible : un prédicat inversé laisserait effacer un modèle
 *    dont des séances sont closes, et un test de forme (« la fiche montre un
 *    bouton ») serait vert dans les deux sens ;
 *  · **la jointure se fait par `cleReference`**, jamais par sous-chaîne (KR-033,
 *    même discipline que KR-012) — « vach » et « vache2 » sont d'autres créations ;
 *  · **`classerReferences` n'a pas bougé** : ce fichier la compose, il ne
 *    l'étend pas, et `brain/utils/frequences.ts` reste intouché (plan
 *    `catalogue-it3.plan.md` § 8, désaccord 5).
 *
 * L'horloge est injectée (KR-002) : rien ici ne dépend du temps mural — et
 * `referencesClassees` n'en lit d'ailleurs aucune, elle ne calcule aucune durée.
 */

const T0 = 1_785_000_000_000
const UNE_MINUTE_MS = 60 * 1000

/** Une séance semée directement dans la persistance — pas de bascule à jouer ici. */
function seance(
	id: string,
	reference: string,
	statut: StatutSeance,
	creeeLe: number,
	prixUnitaire: number | null = null,
): Readonly<Record<string, Seance>> {
	return {
		[cleSeance(id)]: { id, reference, statut, quantite: null, prixUnitaire, creeeLe },
	}
}

/**
 * Une séance réduite à ce que `prixDerniereClose` en lit — quatre champs, jamais
 * la séance entière : la règle ne connaît ni identifiant, ni journée, ni quantité,
 * et lui en donner laisserait croire qu'elle pourrait s'en servir.
 */
function candidate(options: {
	readonly reference?: string
	readonly statut: StatutSeance
	readonly prixUnitaire: number | null
	readonly creeeLe: number
}): Pick<Seance, 'statut' | 'prixUnitaire' | 'reference' | 'creeeLe'> {
	return {
		reference: options.reference ?? 'Vache',
		statut: options.statut,
		prixUnitaire: options.prixUnitaire,
		creeeLe: options.creeeLe,
	}
}

function monter(donneesInitiales: Readonly<Record<string, unknown>>) {
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const service = creerSeanceService({
		persistance,
		bus: creerEventBus(),
		maintenant: () => T0,
	})
	return { persistance, service }
}

describe('aEteFabriquee — les statuts qui comptent comme deja fabrique (CA-CAT-5)', () => {
	// Source de la valeur, relue dans les documents d'autorité produit :
	// `docs/Atelier - critères d'acceptance.md` CA-CAT-5 (l.118, méthode QA :
	// « Après clôture d'une séance à ce nom : Supprimer a disparu ») et la machine
	// à états de la spec consolidée § 1.3 (l.53 : « Terminé → Archiver →
	// Archivé », donc une séance archivée a d'abord été clôturée).
	it.each<StatutSeance>(['nouveau', 'demarre', 'pause'])(
		'statut %s : PAS fabrique — une seance en cours n a encore rien produit',
		(statut) => {
			expect(aEteFabriquee([statut])).toBe(false)
		},
	)

	it.each<StatutSeance>(['termine', 'archive'])(
		'statut %s : fabrique — la cloture a eu lieu, archive strictement apres terminee',
		(statut) => {
			expect(aEteFabriquee([statut])).toBe(true)
		},
	)

	it('un SEUL statut clos dans un groupe encore en cours suffit', () => {
		// « au moins un », jamais « tous » : l’artisane peut refaire une vache alors
		// qu'une première est déjà terminée.
		expect(aEteFabriquee(['nouveau', 'demarre', 'termine', 'pause'])).toBe(true)
	})

	it('un groupe entier en cours n est pas fabrique', () => {
		expect(aEteFabriquee(['nouveau', 'demarre', 'pause'])).toBe(false)
	})

	it('un groupe vide n est pas fabrique', () => {
		expect(aEteFabriquee([])).toBe(false)
	})

	it('les cinq statuts du registre sont couverts, aucun oubli silencieux', () => {
		// Si un sixième statut entrait dans `regles.ts`, ce test rougirait — le
		// prédicat doit alors être re-tranché sur la spec, pas complété au jugé.
		const classes = STATUTS.map((statut) => aEteFabriquee([statut]))
		expect(classes).toEqual([false, false, false, true, true])
	})
})

describe('prixDerniereClose — le prix de la seance close la plus recente (CA-FIN-3, KR-031)', () => {
	// Sources de la valeur, relues dans les documents d'autorité produit :
	//  · statuts retenus — les mêmes que `aEteFabriquee` ci-dessus (CA-CAT-5 l.118 +
	//    machine à états § 1.3) : une séance close est une séance dont il est sorti
	//    quelque chose, donc dont le prix est résolu ;
	//  · borne du prix — CA-FIN-3 / CA-CAT-2 : « vide, 0 et valeur négative sont
	//    tous refusés », la même borne que `estMontantExploitable` tient déjà pour
	//    `ModeleService.creer` ;
	//  · ordre — `creeeLe` décroissant, proxy assumé de la date de clôture pour ce
	//    seed unique (`specification.json`, resolved_decisions « Cadrage, tour
	//    2-3 » ; KR-031 : `Seance` n'a pas de `termineLe`).
	it.each<StatutSeance>(['nouveau', 'demarre', 'pause'])(
		'statut %s : jamais candidate, meme avec un prix parfaitement exploitable',
		(statut) => {
			expect(
				prixDerniereClose([candidate({ statut, prixUnitaire: 28, creeeLe: T0 })]),
			).toBeNull()
		},
	)

	it.each<StatutSeance>(['termine', 'archive'])(
		'statut %s : candidate — la cloture a eu lieu, son prix est celui qui vaut',
		(statut) => {
			expect(prixDerniereClose([candidate({ statut, prixUnitaire: 28, creeeLe: T0 })])).toBe(
				28,
			)
		},
	)

	it.each([null, 0, -1, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
		'prix %p sur une seance close : pas exploitable, rien a inscrire au catalogue',
		(prixUnitaire) => {
			// `SeanceService.terminer` accepte un prix nul (0 €/h est une valeur juste
			// pour une séance) là où le catalogue le refuse (CA-CAT-2) : les deux bornes
			// ne coïncident pas, et c'est ici que l'écart se tranche.
			expect(
				prixDerniereClose([candidate({ statut: 'termine', prixUnitaire, creeeLe: T0 })]),
			).toBeNull()
		},
	)

	it('accepte le premier centime au-dessus de zero — la borne est STRICTE, pas un plancher', () => {
		expect(
			prixDerniereClose([candidate({ statut: 'termine', prixUnitaire: 0.01, creeeLe: T0 })]),
		).toBe(0.01)
	})

	it('retient la PLUS RECENTE des closes, quel que soit l ordre d entree', () => {
		// Graphies choisies pour que l'ordre alphabétique CONTREDISE l'ordre du temps :
		// c'est l'instant qui décide, et le départage par graphie n'intervient qu'à
		// instant égal. Avec deux graphies identiques, une comparaison d'instants
		// manquante se cacherait derrière la stabilité du tri.
		const ancienne = candidate({
			reference: 'Vache A',
			statut: 'termine',
			prixUnitaire: 28,
			creeeLe: T0,
		})
		const recente = candidate({
			reference: 'Vache B',
			statut: 'archive',
			prixUnitaire: 35,
			creeeLe: T0 + UNE_MINUTE_MS,
		})

		// Les deux ordres d'entrée, et c'est le fond du test : `keys()` trie par clé,
		// et une clé de séance porte un suffixe aléatoire — un classement qui se
		// reposerait sur l'ordre d'arrivée serait vert par chance un jour, rouge le
		// lendemain.
		expect(prixDerniereClose([ancienne, recente])).toBe(35)
		expect(prixDerniereClose([recente, ancienne])).toBe(35)
	})

	it('classe un groupe de trois closes, dans les deux sens de lecture', () => {
		// Trois éléments : le tri ne peut plus se réduire à une seule comparaison, et
		// un comparateur incohérent (qui dirait « après » et « avant » du même couple)
		// rendrait un résultat différent selon le sens de lecture.
		const groupe = [
			candidate({ reference: 'Vache A', statut: 'termine', prixUnitaire: 12, creeeLe: T0 }),
			candidate({
				reference: 'Vache C',
				statut: 'termine',
				prixUnitaire: 35,
				creeeLe: T0 + 2 * UNE_MINUTE_MS,
			}),
			candidate({
				reference: 'Vache B',
				statut: 'archive',
				prixUnitaire: 28,
				creeeLe: T0 + UNE_MINUTE_MS,
			}),
		]

		expect(prixDerniereClose(groupe)).toBe(35)
		expect(prixDerniereClose([...groupe].reverse())).toBe(35)
	})

	it('une seance EN COURS plus recente ne masque pas la derniere close', () => {
		// Le filtre passe AVANT le classement : une vache remise en chantier ce matin
		// n'efface pas le prix de celle qui a été vendue la semaine dernière.
		expect(
			prixDerniereClose([
				candidate({ statut: 'termine', prixUnitaire: 28, creeeLe: T0 }),
				candidate({ statut: 'demarre', prixUnitaire: 999, creeeLe: T0 + UNE_MINUTE_MS }),
			]),
		).toBe(28)
	})

	it('une close SANS prix exploitable ne masque pas une close plus ancienne qui en a un', () => {
		// Ce sont les CANDIDATES qui sont filtrées, jamais le groupe : une clôture à
		// 0 € ne fait pas disparaître du catalogue une création vendue la veille.
		expect(
			prixDerniereClose([
				candidate({ statut: 'termine', prixUnitaire: 28, creeeLe: T0 }),
				candidate({ statut: 'termine', prixUnitaire: 0, creeeLe: T0 + UNE_MINUTE_MS }),
			]),
		).toBe(28)
	})

	it('departage deux closes du MEME instant par reference croissante', () => {
		// Deux séances créées dans la même milliseconde sont un cas réel (horloge
		// injectée, données restaurées). Dans un vrai groupe les graphies ne diffèrent
		// que par la casse et les espaces de bord ; deux graphies franchement ordonnées
		// rendent le départage lisible sans dépendre des subtilités de collation.
		const premiere = candidate({
			reference: 'Vache A',
			statut: 'termine',
			prixUnitaire: 28,
			creeeLe: T0,
		})
		const seconde = candidate({
			reference: 'Vache B',
			statut: 'termine',
			prixUnitaire: 35,
			creeeLe: T0,
		})

		expect(prixDerniereClose([premiere, seconde])).toBe(28)
		expect(prixDerniereClose([seconde, premiere])).toBe(28)
	})

	it('rend null sur un groupe vide et sur un groupe sans aucune close', () => {
		expect(prixDerniereClose([])).toBeNull()
		expect(
			prixDerniereClose([candidate({ statut: 'pause', prixUnitaire: 28, creeeLe: T0 })]),
		).toBeNull()
	})

	it('ne reordonne pas le groupe recu — fonction pure, le tri porte sur une copie', () => {
		const ancienne = candidate({ statut: 'termine', prixUnitaire: 28, creeeLe: T0 })
		const recente = candidate({
			statut: 'termine',
			prixUnitaire: 35,
			creeeLe: T0 + UNE_MINUTE_MS,
		})
		const groupe = [ancienne, recente]

		prixDerniereClose(groupe)

		// L'appelant (`referencesClasseesImpl`) réutilise ce même tableau pour
		// `aEteFabriquee` : le réordonner sous ses pieds serait un effet de bord
		// qu'aucune signature n'annonce.
		expect(groupe).toEqual([ancienne, recente])
	})
})

describe('referencesClassees — jointure par cleReference, jamais par sous-chaine (KR-033)', () => {
	it('« vach » et « vache2 » closes ne rendent PAS « vache » fabriquee', async () => {
		const { service } = monter({
			...seance('s-1', 'vache', 'demarre', T0),
			...seance('s-2', 'vach', 'termine', T0 + UNE_MINUTE_MS),
			...seance('s-3', 'vache2', 'archive', T0 + 2 * UNE_MINUTE_MS),
		})

		const classees = await service.referencesClassees()

		// Trois références distinctes, et la seule qui nous intéresse est intacte :
		// `includes()` aurait rendu « vache » fabriquée par la faute de « vache2 »,
		// et la suppression aurait disparu de l'écran sans raison lisible.
		const parCle = new Map(classees.map((classee) => [classee.cle, classee.fabriquee]))
		expect(parCle.get('vache')).toBe(false)
		expect(parCle.get('vach')).toBe(true)
		expect(parCle.get('vache2')).toBe(true)
	})

	it('la casse et les espaces de bord ne separent pas deux graphies du meme nom', async () => {
		const { service } = monter({
			...seance('s-1', 'Vache', 'demarre', T0),
			...seance('s-2', '  VACHE ', 'termine', T0 + UNE_MINUTE_MS),
		})

		const classees = await service.referencesClassees()

		// Un seul groupe : clôturer « VACHE » rend bien « Vache » fabriquée — c'est
		// la même normalisation que le dédoublonnage du catalogue (CA-CAT-3).
		expect(classees).toHaveLength(1)
		expect(classees[0]?.cle).toBe('vache')
		expect(classees[0]?.fabriquee).toBe(true)
	})
})

describe('referencesClassees — ensemble compte et forme livree', () => {
	it('rend la liste vide sur un appareil neuf', async () => {
		const { service } = monter({})

		expect(await service.referencesClassees()).toEqual([])
	})

	it('une seance ARCHIVEE compte : la reference reste fabriquee', async () => {
		// Même doctrine que `referencesFrequentesImpl` : une séance archivée sort de
		// la liste des séances terminées, jamais des agrégats par référence (spec
		// consolidée § 1.5, l.85). L'exclure ici rendrait un modèle supprimable en
		// archivant simplement ses séances.
		const { service } = monter(seance('s-1', 'Vache', 'archive', T0))

		expect(await service.referencesClassees()).toEqual([
			{
				cle: 'vache',
				libelle: 'Vache',
				occurrences: 1,
				dernierUsage: T0,
				fabriquee: true,
				// Close, mais sans prix résolu : rien à inscrire au catalogue.
				prixDerniereClose: null,
			},
		])
	})

	it('une seance jamais close rend une reference connue mais NON fabriquee', async () => {
		const { service } = monter(seance('s-1', 'Mobile', 'nouveau', T0))

		expect(await service.referencesClassees()).toEqual([
			{
				cle: 'mobile',
				libelle: 'Mobile',
				occurrences: 1,
				dernierUsage: T0,
				fabriquee: false,
				prixDerniereClose: null,
			},
		])
	})

	it('projette prixDerniereClose PAR GROUPE, joint par cleReference comme fabriquee', async () => {
		const { service } = monter({
			// Deux graphies d'un même nom : le prix retenu est celui de la clôture la
			// plus récente du groupe, pas celui de la première rencontrée.
			...seance('s-1', 'Vache', 'termine', T0, 28),
			...seance('s-2', '  VACHE ', 'archive', T0 + UNE_MINUTE_MS, 35),
			// Un autre groupe, jamais clos : son prix reste `null` — la projection est
			// par groupe, jamais un prix global.
			...seance('s-3', 'Mobile', 'demarre', T0 + 2 * UNE_MINUTE_MS, 42),
		})

		const parCle = new Map(
			(await service.referencesClassees()).map((classee) => [
				classee.cle,
				classee.prixDerniereClose,
			]),
		)
		expect(parCle.get('vache')).toBe(35)
		expect(parCle.get('mobile')).toBeNull()
	})

	it('une cle enumeree dont la valeur a disparu ne compte pas et ne fait pas echouer la lecture', async () => {
		const { persistance } = monter(seance('s-1', 'Vache', 'termine', T0))
		// Course réelle : ces lectures ne passent pas par la file sérialisante, donc
		// une suppression peut résoudre entre `keys()` et `get()`.
		const avecFantome: PersistenceService = {
			...persistance,
			keys: async (prefixe) => [...(await persistance.keys(prefixe)), cleSeance('disparue')],
		}

		const classees = await referencesClasseesImpl({
			persistance: avecFantome,
			bus: creerEventBus(),
			maintenant: () => T0,
		})

		expect(classees).toHaveLength(1)
		expect(classees[0]?.fabriquee).toBe(true)
	})

	it('n ecrit rien et n emet rien — lecture pure, hors file', async () => {
		const { service, persistance } = monter(seance('s-1', 'Vache', 'termine', T0))
		const instantaneAvant = persistance.instantane()

		await service.referencesClassees()

		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual(instantaneAvant)
	})
})

describe('referencesClassees — non-regression de classerReferences (CA-CHR-4)', () => {
	const seances: readonly Seance[] = [
		{
			id: 's-1',
			reference: 'Vache',
			statut: 'termine',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0,
		},
		{
			id: 's-2',
			reference: 'vache ',
			statut: 'nouveau',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0 + UNE_MINUTE_MS,
		},
		{
			id: 's-3',
			reference: 'Mobile',
			statut: 'pause',
			quantite: null,
			prixUnitaire: null,
			creeeLe: T0 + 2 * UNE_MINUTE_MS,
		},
	]

	function semer(): Readonly<Record<string, unknown>> {
		return Object.fromEntries(seances.map((lue) => [cleSeance(lue.id), lue]))
	}

	it('rend EXACTEMENT le classement de classerReferences, plus les seuls champs derives', async () => {
		const { service } = monter(semer())

		const classees = await service.referencesClassees()

		// Composition, jamais extension : l'ordre, le regroupement, la graphie
		// dominante et les occurrences restent ceux de `brain/utils/frequences.ts`,
		// qui n'est pas touché par cette itération non plus.
		expect(
			classees.map(
				({ fabriquee: _fabriquee, prixDerniereClose: _prixDerniereClose, ...classee }) =>
					classee,
			),
		).toEqual(classerReferences(seances))
	})

	it('referencesFrequentes rend toujours les memes libelles dans le meme ordre', async () => {
		const { service } = monter(semer())

		// CA-CHR-4 inchangée : « vache » compte deux fois (casse et espace de bord
		// indifférents), la graphie affichée est celle de la séance la plus récente.
		expect(await service.referencesFrequentes(5)).toEqual(['vache', 'Mobile'])
	})
})
