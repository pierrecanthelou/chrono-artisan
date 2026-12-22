import { comparerCreneaux, type CleTriCreneau } from '../utils/ordreCreneaux'

/**
 * `brain/utils/ordreCreneaux.ts` entre dans le périmètre du score de mutation à
 * l'itération 1 de `creneaux`, par inclusion volontaire — même motif
 * qu'`ordreSeances.ts` et `ordreModeles.ts` : une liste triée par hasard a l'air
 * triée.
 *
 * Les assertions portent sur la **valeur exacte** rendue par le comparateur
 * (`-1`, `1`, `0`), jamais seulement sur l'ordre du tableau trié : le signe est ce
 * qui distingue les quatre `if` francs les uns des autres, et c'est lui que les
 * mutants `<=` / `>=` / `UnaryOperator` déplacent.
 */

function cle(jour: string, creeLe: number): CleTriCreneau {
	return { jour, creeLe }
}

describe('comparerCreneaux', () => {
	it('jour decroissant', () => {
		// Le plus récent d'abord (CA-LST-1) : l'ordre est antichronologique, donc
		// l'inverse de la comparaison naturelle des chaînes.
		expect(comparerCreneaux(cle('2026-08-04', 10), cle('2026-08-05', 10))).toBe(1)
		expect(comparerCreneaux(cle('2026-08-05', 10), cle('2026-08-04', 10))).toBe(-1)
	})

	it('compare les jours lexicographiquement — le passage d annee se range tout seul', () => {
		// Aucune arithmétique de calendrier : c'est le remplissage sur quatre
		// chiffres de `AAAA-MM-JJ` qui le garantit.
		expect(comparerCreneaux(cle('2026-01-01', 1), cle('2025-12-31', 1))).toBe(-1)
		expect(comparerCreneaux(cle('2025-12-31', 1), cle('2026-01-01', 1))).toBe(1)
		expect(comparerCreneaux(cle('2026-08-31', 1), cle('2026-09-01', 1))).toBe(1)
	})

	it('depart sur creeLe quand le jour est egal', () => {
		// Le cas NOMINAL d'une liste de créneaux : un marché le matin, une boutique
		// l'après-midi. Sans ce départage, leur ordre dépendrait de l'ordre
		// d'énumération de `keys()`, donc du suffixe aléatoire des identifiants —
		// vert par chance un jour, rouge le lendemain.
		expect(comparerCreneaux(cle('2026-08-04', 1), cle('2026-08-04', 2))).toBe(1)
		expect(comparerCreneaux(cle('2026-08-04', 2), cle('2026-08-04', 1))).toBe(-1)
	})

	it('deux creneaux du meme jour et du meme creeLe restent stables', () => {
		// Retombée `0` : deux créneaux peuvent naître dans la même milliseconde
		// (horloge injectée des tests, écriture en rafale). `Array.prototype.sort`
		// est stable depuis ES2019, donc l'ordre livré reste déterministe —
		// départager plus loin demanderait l'identifiant, que `CleTriCreneau` ne
		// porte pas exprès.
		expect(comparerCreneaux(cle('2026-08-04', 7), cle('2026-08-04', 7))).toBe(0)
	})

	it('trie une liste entiere du plus recent au plus ancien, departage compris', () => {
		const liste: readonly CleTriCreneau[] = [
			cle('2026-08-04', 100),
			cle('2026-09-01', 50),
			cle('2026-08-04', 300),
			cle('2026-07-31', 999),
		]
		expect([...liste].sort(comparerCreneaux)).toEqual([
			cle('2026-09-01', 50),
			cle('2026-08-04', 300),
			cle('2026-08-04', 100),
			cle('2026-07-31', 999),
		])
	})

	it('est antisymetrique — le comparateur est un ordre TOTAL', () => {
		// Un comparateur qui rendrait le même signe dans les deux sens produirait un
		// tri dépendant de l'implémentation de `sort`, donc une liste juste par
		// chance. Vérifié sur les trois familles de cas.
		const paires: readonly (readonly [CleTriCreneau, CleTriCreneau])[] = [
			[cle('2026-08-04', 1), cle('2026-08-05', 1)],
			[cle('2026-08-04', 1), cle('2026-08-04', 2)],
			[cle('2026-08-04', 1), cle('2026-08-04', 1)],
		]
		for (const [a, b] of paires) {
			// Somme et non opposé : `expect(0).toBe(-0)` échoue (`Object.is`), et le
			// cas d'égalité fait justement partie de ce qu'on veut vérifier.
			expect(comparerCreneaux(a, b) + comparerCreneaux(b, a)).toBe(0)
		}
	})

	it('ne regarde QUE le jour et creeLe — jamais le lieu ni le type', () => {
		// `CleTriCreneau` est structurel : un `Creneau` entier le satisfait, mais le
		// comparateur n'en lit que deux champs. Un comparateur qui connaîtrait le
		// lieu ne serait plus une règle d'affichage.
		const avecBruit = { jour: '2026-08-04', creeLe: 5, lieu: 'zzz', type: 'boutique' }
		const nu = cle('2026-08-04', 5)
		expect(comparerCreneaux(avecBruit, nu)).toBe(0)
		expect(comparerCreneaux(nu, avecBruit)).toBe(0)
	})
})
