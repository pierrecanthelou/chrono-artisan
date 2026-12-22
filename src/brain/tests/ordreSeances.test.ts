import { comparerParDernierTravail, type CleTriSeance } from '../utils/ordreSeances'
import { cleJour } from '../utils/temps'

/**
 * `comparerParDernierTravail` — la règle d'ordre de la liste Production (CA-LST-1),
 * éprouvée **en pur, sur littéraux**.
 *
 * Aucun service, aucune persistance, aucune horloge : ce fichier n'assemble jamais
 * une liste de séances pour observer l'ordre qui en sort, il interroge le
 * comparateur lui-même. C'est ce qui le rend capable de tuer les mutants du
 * fichier — un test qui trie trois éléments ne distingue pas « antichronologique »
 * de « stable par chance », et c'est exactement le genre de règle qu'un test de
 * forme laisse passer.
 *
 * **Chaque cas s'asserte dans les DEUX sens.** Un comparateur n'est pas une
 * fonction booléenne : un mutant qui rend toujours `-1` (ou toujours `1`) satisfait
 * la moitié des assertions d'un seul sens et passerait au vert. Le signe opposé est
 * la seule preuve que la relation est antisymétrique, donc que le tri est un ordre.
 */

const T0 = 1_785_000_000_000
const UN_JOUR_MS = 24 * 60 * 60 * 1000

/** Signe d'une comparaison, ramené à -1 / 0 / 1 — la valeur exacte n'est pas le contrat. */
function signe(valeur: number): number {
	return Math.sign(valeur)
}

/**
 * Assertion d'ordre : `premier` doit précéder `second`, et la relation doit être
 * antisymétrique. Les deux appels, toujours.
 */
function attendrePrecede(premier: CleTriSeance, second: CleTriSeance): void {
	expect(signe(comparerParDernierTravail(premier, second))).toBe(-1)
	expect(signe(comparerParDernierTravail(second, premier))).toBe(1)
}

describe('comparerParDernierTravail — jour de rangement decroissant', () => {
	it('la seance travaillee le plus recemment passe en premier', () => {
		const recente: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 }
		const ancienne: CleTriSeance = { dernierJour: '2026-08-04', creeeLe: T0 }

		attendrePrecede(recente, ancienne)
	})

	it('le jour de rangement prime sur la date de creation', () => {
		// Le cas qui distingue « trié par dernier travail » de « trié par création » :
		// la séance la plus récemment CRÉÉE est celle qui a travaillé le plus tôt.
		// Un comparateur qui sauterait le test de jour rangerait ces deux-là à
		// l'envers, et personne ne le verrait sur un jeu de données ordinaire.
		const travailleeHier: CleTriSeance = { dernierJour: '2026-08-09', creeeLe: T0 + UN_JOUR_MS }
		const travailleeAujourdhui: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 }

		attendrePrecede(travailleeAujourdhui, travailleeHier)
	})

	it('le passage d annee se range sans arithmetique de calendrier', () => {
		// Comparaison lexicographique de deux chaînes `AAAA-MM-JJ` : c'est la forme
		// de `cleJour` (année sur quatre chiffres) qui la rend chronologique.
		// « 2026-01-01 » > « 2025-12-31 » à l'octet près.
		const nouvelAn: CleTriSeance = { dernierJour: '2026-01-01', creeeLe: T0 }
		const saintSylvestre: CleTriSeance = { dernierJour: '2025-12-31', creeeLe: T0 }

		attendrePrecede(nouvelAn, saintSylvestre)
	})
})

describe('comparerParDernierTravail — departage a jour de rangement identique', () => {
	it('a jour egal, la plus recemment creee passe en premier', () => {
		// Deux séances travaillées le même jour sont le cas NOMINAL d'une liste, pas
		// un cas limite : sans ce second critère, leur ordre dépendrait de l'ordre
		// d'énumération de `keys()`, donc du suffixe aléatoire des identifiants.
		const creeeApres: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 + 1 }
		const creeeAvant: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 }

		attendrePrecede(creeeApres, creeeAvant)
	})

	it('meme jour et meme milliseconde de creation : retombee a zero, dans les deux sens', () => {
		// La seule retombée `0` du comparateur. Elle laisse `Array.prototype.sort`
		// (stable depuis ES2019) décider, sur une entrée déjà ordonnée par clé de
		// persistance — l'ordre livré reste donc déterministe.
		const jumelleA: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 }
		const jumelleB: CleTriSeance = { dernierJour: '2026-08-10', creeeLe: T0 }

		expect(comparerParDernierTravail(jumelleA, jumelleB)).toBe(0)
		expect(comparerParDernierTravail(jumelleB, jumelleA)).toBe(0)
	})
})

describe('comparerParDernierTravail — repli sur le jour de creation', () => {
	it('une seance jamais travaillee se range sur le jour de sa creation', () => {
		// `dernierJour: null` n'est pas une donnée manquante : c'est une séance créée
		// sans jamais être chronométrée. Elle doit quand même se ranger quelque part,
		// et la spec range une séance sur son jour de début (doc de critères § 14,
		// point ouvert nº 4).
		const jamaisTravaillee: CleTriSeance = { dernierJour: null, creeeLe: T0 }
		const jourDeCreation = cleJour(T0)

		const memeJourVerse: CleTriSeance = { dernierJour: jourDeCreation, creeeLe: T0 }
		expect(comparerParDernierTravail(jamaisTravaillee, memeJourVerse)).toBe(0)
	})

	it('le repli passe AVANT une seance travaillee la veille, meme si elle a ete creee apres', () => {
		// Le cas qui tue le mutant « le repli n'existe pas » : sans lui, la séance
		// jamais travaillée n'aurait aucun jour, la comparaison retomberait sur
		// `creeeLe` seul, et la plus récemment créée passerait devant — l'inverse de
		// ce qui est attendu ici.
		const creeeAujourdhuiJamaisTravaillee: CleTriSeance = { dernierJour: null, creeeLe: T0 }
		const travailleeHierCreeeApres: CleTriSeance = {
			dernierJour: cleJour(T0 - UN_JOUR_MS),
			creeeLe: T0 + UN_JOUR_MS,
		}

		attendrePrecede(creeeAujourdhuiJamaisTravaillee, travailleeHierCreeeApres)
	})

	it('deux seances jamais travaillees se departagent sur leur creation', () => {
		const recente: CleTriSeance = { dernierJour: null, creeeLe: T0 + 1 }
		const ancienne: CleTriSeance = { dernierJour: null, creeeLe: T0 }

		attendrePrecede(recente, ancienne)
	})
})

describe('comparerParDernierTravail — ordre total sur une liste', () => {
	it('trier une liste melangee rend exactement l ordre attendu', () => {
		// Une seule assertion d'intégration, en fin de fichier : elle vérifie que le
		// comparateur est utilisable tel quel par `Array.prototype.sort`, pas la
		// règle elle-même (déjà éprouvée cas par cas ci-dessus).
		// Tous les jours sont DÉRIVÉS de la même horloge littérale : un jour écrit à
		// la main et un jour dérivé se mélangent mal — le second dépend du fuseau de
		// la machine, et l'ordre attendu basculerait d'un poste à l'autre.
		const jamaisTravaillee: CleTriSeance = { dernierJour: null, creeeLe: T0 }
		const veilleCreeeTot: CleTriSeance = {
			dernierJour: cleJour(T0 - UN_JOUR_MS),
			creeeLe: T0 - 2 * UN_JOUR_MS,
		}
		const veilleCreeeTard: CleTriSeance = { dernierJour: cleJour(T0 - UN_JOUR_MS), creeeLe: T0 }
		const avantVeille: CleTriSeance = {
			dernierJour: cleJour(T0 - 2 * UN_JOUR_MS),
			creeeLe: T0,
		}

		const melangee = [veilleCreeeTot, avantVeille, jamaisTravaillee, veilleCreeeTard]

		expect([...melangee].sort(comparerParDernierTravail)).toEqual([
			jamaisTravaillee,
			veilleCreeeTard,
			veilleCreeeTot,
			avantVeille,
		])
	})
})
