import { comparerModeles, type CleTriModele } from '../utils/ordreModeles'

/**
 * Contrat de `comparerModeles` — l'ordre du catalogue (CA-CAT-2 : « triée par
 * dernière mise à jour de prix »).
 *
 * Fichier du périmètre du score de mutation (`stryker.config.json`) : chaque
 * assertion porte sur un **ordre exact**, jamais sur « la liste est triée ». Une
 * liste triée par hasard a l'air triée — même motif que `ordreSeances.ts`.
 */

const MARDI_4_AOUT = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const JOUR_MS = 24 * 60 * 60 * 1000

function cle(prixMajLe: number, libelle: string): CleTriModele {
	return { prixMajLe, libelle }
}

describe('comparerModeles — prixMajLe decroissant', () => {
	it('le prix mis a jour le plus recemment passe en premier', () => {
		const recent = cle(MARDI_4_AOUT, 'vache')
		const ancien = cle(MARDI_4_AOUT - JOUR_MS, 'mobile')

		expect(comparerModeles(recent, ancien)).toBeLessThan(0)
		expect(comparerModeles(ancien, recent)).toBeGreaterThan(0)
	})

	it('ordonne une liste entiere, du plus recemment mis a jour au plus ancien', () => {
		const modeles = [
			cle(MARDI_4_AOUT - 2 * JOUR_MS, 'lapin'),
			cle(MARDI_4_AOUT, 'vache'),
			cle(MARDI_4_AOUT - JOUR_MS, 'mobile forêt'),
		]

		expect([...modeles].sort(comparerModeles).map((modele) => modele.libelle)).toEqual([
			'vache',
			'mobile forêt',
			'lapin',
		])
	})

	it('une milliseconde d ecart suffit — aucun arrondi au jour', () => {
		// `prixMajLe` est un instant, pas un jour : deux écritures de prix dans la
		// même seconde restent ordonnées. C'est ce qui porte le « dernier prix
		// confirmé » de CA-CAT-3 (KR-031).
		const a = cle(MARDI_4_AOUT + 1, 'a')
		const b = cle(MARDI_4_AOUT, 'b')
		expect(comparerModeles(a, b)).toBeLessThan(0)
	})
})

describe('comparerModeles — egalite departagee par libelle croissant', () => {
	it('a instant EGAL, le libelle range dans l ordre alphabetique francais', () => {
		// Le cas nominal, pas un cas limite : l'amorçage du catalogue (it2) écrira
		// plusieurs modèles sur le même instant injecté. Sans ce départage, leur
		// ordre suivrait l'énumération des clés, donc le suffixe ALÉATOIRE de leurs
		// identifiants — vert par chance un jour, rouge le lendemain.
		expect(comparerModeles(cle(MARDI_4_AOUT, 'ane'), cle(MARDI_4_AOUT, 'boeuf'))).toBeLessThan(
			0,
		)
		expect(
			comparerModeles(cle(MARDI_4_AOUT, 'boeuf'), cle(MARDI_4_AOUT, 'ane')),
		).toBeGreaterThan(0)
	})

	it('range les accents a la francaise, jamais par point de code', () => {
		// `localeCompare('fr')` range « éléphant » avant « mobile » ; une comparaison
		// de points de code le rangerait après « vache ».
		const trie = [
			cle(MARDI_4_AOUT, 'vache'),
			cle(MARDI_4_AOUT, 'éléphant'),
			cle(MARDI_4_AOUT, 'mobile'),
		].sort(comparerModeles)

		expect(trie.map((modele) => modele.libelle)).toEqual(['éléphant', 'mobile', 'vache'])
	})

	it('rend 0 sur deux cles strictement identiques', () => {
		expect(comparerModeles(cle(MARDI_4_AOUT, 'vache'), cle(MARDI_4_AOUT, 'vache'))).toBe(0)
	})

	it('l instant prime TOUJOURS sur le libelle', () => {
		// Un départage qui prendrait le pas sur l'instant rendrait la liste
		// alphabétique, pas antichronologique — et « je viens de changer ce prix »
		// ne serait plus visible en tête.
		const recentEnZ = cle(MARDI_4_AOUT, 'zèbre')
		const ancienEnA = cle(MARDI_4_AOUT - 1, 'ane')
		expect(comparerModeles(recentEnZ, ancienEnA)).toBeLessThan(0)
	})
})
