import { creerEventBus } from '../EventBus'
import { cleSeance } from '../persistenceKeys'
import { creerSeanceService, type Seance } from '../SeanceService'
import { classerReferences, cleReference } from '../utils/frequences'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * Tests de contrat du classement des références.
 *
 * Fichier dédié, même motif que `temps.test.ts` : `src/brain/utils/frequences.ts`
 * entre dans le périmètre du score de mutation (`stryker.config.json`) et
 * `enableFindRelatedTests` ne relie un mutant à ses tests que par le graphe
 * d'imports.
 *
 * Les assertions portent sur des **valeurs et un ordre exacts** — le libellé au
 * caractère près, le nombre d'occurrences, la position dans la liste — jamais sur
 * le déroulé. Chaque jeu de données est bâti pour que l'ordre d'entrée, son
 * inverse et l'ordre attendu soient trois ordres **distincts** : un classement qui
 * ne trierait pas, ou qui trierait à l'envers, ne peut pas passer par chance.
 *
 * Les deux derniers cas exercent `SeanceService.referencesFrequentes` : l'absence
 * de filtre par statut et la troncature sont des propriétés du service — la
 * fonction pure ne reçoit ni statut ni limite — et le plan d'itération 4 § 7 les
 * nomme dans ce fichier-ci.
 */

const T0 = 1_785_000_000_000
const UN_JOUR_MS = 24 * 60 * 60 * 1000

/** Une séance complète, telle qu'elle vit dans la persistance. */
function seanceStockee(
	id: string,
	reference: string,
	statut: Seance['statut'],
	creeeLe: number,
): Seance {
	return { id, reference, statut, quantite: null, prixUnitaire: null, creeeLe }
}

/** Un service branché sur une persistance déjà peuplée — aucune horloge réelle. */
function monterSur(seances: readonly Seance[]) {
	const persistance = creerPersistanceFactice({
		donneesInitiales: Object.fromEntries(
			seances.map((seance) => [cleSeance(seance.id), seance]),
		),
	})
	const service = creerSeanceService({
		persistance,
		bus: creerEventBus(),
		maintenant: () => T0,
	})
	return { persistance, service }
}

describe('utils/frequences — regroupement et ordre total', () => {
	it('egalite d occurrences : departage par creeeLe decroissant', () => {
		// Ordre d'entrée (première apparition) : vache, ourson, mobile foret.
		// Ordre attendu : mobile foret (3 usages), vache (2, le plus récent),
		// ourson (2, plus ancien). Ni l'ordre d'entrée ni son inverse ne
		// coïncident avec l'attendu.
		const classees = classerReferences([
			{ reference: 'vache', creeeLe: T0 + 1_000 },
			{ reference: 'ourson', creeeLe: T0 + 3_000 },
			{ reference: 'mobile foret', creeeLe: T0 },
			{ reference: 'vache', creeeLe: T0 + 5_000 },
			{ reference: 'mobile foret', creeeLe: T0 + 500 },
			{ reference: 'ourson', creeeLe: T0 + 2_000 },
			{ reference: 'mobile foret', creeeLe: T0 + 200 },
		])

		expect(classees).toEqual([
			{
				cle: 'mobile foret',
				libelle: 'mobile foret',
				occurrences: 3,
				// Le plus récent des trois est T0 + 500 : ni le dernier inséré
				// (T0 + 200), ni le premier (T0).
				dernierUsage: T0 + 500,
			},
			{ cle: 'vache', libelle: 'vache', occurrences: 2, dernierUsage: T0 + 5_000 },
			{ cle: 'ourson', libelle: 'ourson', occurrences: 2, dernierUsage: T0 + 3_000 },
		])

		// Le nombre d'usages l'emporte sur la récence : « mobile foret » est en tête
		// alors que son dernier usage est le plus ancien des trois.
		expect(classees.map((classee) => classee.libelle)).toEqual([
			'mobile foret',
			'vache',
			'ourson',
		])
	})

	it('egalite occurrences + creeeLe : departage par libelle', () => {
		// Quatre références, un usage chacune, toutes au même instant : seul le
		// libellé peut les départager.
		const classees = classerReferences([
			{ reference: 'ourson', creeeLe: T0 },
			{ reference: 'Vache', creeeLe: T0 },
			{ reference: 'mobile foret', creeeLe: T0 },
			{ reference: 'éléphant', creeeLe: T0 },
		])

		// Collation française : « éléphant » se range avant « mobile foret », là où
		// une comparaison de points de code le renverrait après « Vache ». C'est
		// cette assertion-là qui tient le `localeCompare(…, 'fr')`.
		expect(classees.map((classee) => classee.libelle)).toEqual([
			'éléphant',
			'mobile foret',
			'ourson',
			'Vache',
		])
		expect(classees.map((classee) => classee.occurrences)).toEqual([1, 1, 1, 1])
		expect(classees.map((classee) => classee.dernierUsage)).toEqual([T0, T0, T0, T0])
	})

	it('casse et espaces : "Vache", "vache ", " VACHE" comptent une seule reference, libelle = graphie la plus recente', () => {
		expect(cleReference('Vache')).toBe('vache')
		expect(cleReference('vache ')).toBe('vache')
		expect(cleReference(' VACHE')).toBe('vache')
		expect(cleReference('  Mobile Foret  ')).toBe('mobile foret')
		// La minuscule est locale : les caractères accentués ne se perdent pas et ne
		// se déplient pas — « Poupée » ne devient jamais « poupee ».
		expect(cleReference('Poupée')).toBe('poupée')

		const classees = classerReferences([
			{ reference: 'vache ', creeeLe: T0 + 1_000 },
			{ reference: ' VACHE', creeeLe: T0 + 2_000 },
			{ reference: 'Vache', creeeLe: T0 },
		])

		// Une seule référence, et la graphie affichée est celle de la séance la plus
		// récente — rognée de ses espaces de bord, jamais « ␣VACHE ».
		expect(classees).toEqual([
			{ cle: 'vache', libelle: 'VACHE', occurrences: 3, dernierUsage: T0 + 2_000 },
		])

		// Deux graphies au MÊME instant : le départage se fait alors sur le libellé,
		// donc il reste déterministe. Sans lui, la pilule affichée dépendrait de
		// l'ordre de lecture des clés — donc du suffixe aléatoire des identifiants.
		expect(
			classerReferences([
				{ reference: ' VACHE', creeeLe: T0 + 2_000 },
				{ reference: 'Vache', creeeLe: T0 + 2_000 },
			]),
		).toEqual([{ cle: 'vache', libelle: 'Vache', occurrences: 2, dernierUsage: T0 + 2_000 }])
	})

	it('seance archivee comptee dans la frequence', async () => {
		// 1. La fonction pure ne connaît même pas le statut : lui passer des séances
		//    entières prouve qu'aucun champ ne sert de filtre.
		expect(
			classerReferences([
				seanceStockee('s-demarre', 'vache', 'demarre', T0 + 3_000),
				seanceStockee('s-pause', 'vache', 'pause', T0 + 2_000),
				seanceStockee('s-termine', 'vache', 'termine', T0 + 1_000),
				seanceStockee('s-archive', 'vache', 'archive', T0),
			]),
		).toEqual([{ cle: 'vache', libelle: 'vache', occurrences: 4, dernierUsage: T0 + 3_000 }])

		// 2. Et le service ne filtre pas davantage. Les deux séances « vache » sont
		//    archivées ET plus anciennes que la seule séance vivante : si elles
		//    étaient écartées, « vache » ne serait pas seconde — elle serait absente.
		const { service } = monterSur([
			seanceStockee('archivee-1', 'vache', 'archive', T0 - 2 * UN_JOUR_MS),
			seanceStockee('archivee-2', 'vache', 'archive', T0 - UN_JOUR_MS),
		])

		await service.creerEtDemarrer('mobile foret')

		expect(await service.referencesFrequentes(5)).toEqual(['vache', 'mobile foret'])
	})
})

describe('utils/frequences — troncature exposee par SeanceService.referencesFrequentes', () => {
	it('limite nulle ou negative rend un tableau vide', async () => {
		const { service } = monterSur([
			seanceStockee('s-1', 'vache', 'pause', T0 + 2_000),
			seanceStockee('s-2', 'mobile foret', 'termine', T0 + 1_000),
			seanceStockee('s-3', 'ourson', 'archive', T0),
		])

		expect(await service.referencesFrequentes(0)).toEqual([])
		expect(await service.referencesFrequentes(-1)).toEqual([])
		expect(await service.referencesFrequentes(-3)).toEqual([])

		// Témoins : sans eux, un service qui rendrait toujours un tableau vide — ou
		// qui amputerait la FIN de la liste sur une limite négative — serait vert.
		expect(await service.referencesFrequentes(1)).toEqual(['vache'])
		expect(await service.referencesFrequentes(2)).toEqual(['vache', 'mobile foret'])
		expect(await service.referencesFrequentes(99)).toEqual(['vache', 'mobile foret', 'ourson'])
	})
})
