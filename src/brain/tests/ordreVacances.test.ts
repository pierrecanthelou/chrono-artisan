import { comparerPeriodes, type CleTriPeriode } from '../utils/ordreVacances'

/**
 * `brain/utils/ordreVacances.ts` entre dans le périmètre du score de mutation à
 * l'itération 1 de `vacances`, par inclusion volontaire — même motif
 * qu'`ordreCreneaux.ts`, `ordreSeances.ts` et `ordreModeles.ts` : une liste triée
 * par hasard a l'air triée.
 *
 * Les assertions portent sur la **valeur exacte** rendue par le comparateur
 * (`-1`, `1`, `0`), jamais seulement sur l'ordre du tableau trié : le signe est ce
 * qui distingue les quatre `if` francs les uns des autres, et c'est lui que les
 * mutants `<=` / `>=` / `UnaryOperator` déplacent.
 */

function cle(dateDebut: string, creeLe: number): CleTriPeriode {
	return { dateDebut, creeLe }
}

describe('comparerPeriodes', () => {
	it('ordonne par date de debut decroissante', () => {
		// Le plus récent d'abord (CA-LST-1) : l'ordre est antichronologique, donc
		// l'inverse de la comparaison naturelle des chaînes.
		expect(comparerPeriodes(cle('2026-08-10', 10), cle('2026-08-24', 10))).toBe(1)
		expect(comparerPeriodes(cle('2026-08-24', 10), cle('2026-08-10', 10))).toBe(-1)
	})

	it('compare les dates lexicographiquement — le passage d annee se range tout seul', () => {
		// Aucune arithmétique de calendrier : c'est le remplissage sur quatre
		// chiffres de `AAAA-MM-JJ` qui le garantit. Une période à cheval sur deux
		// années se range par sa borne de DÉBUT, comme toutes les autres.
		expect(comparerPeriodes(cle('2027-01-05', 1), cle('2026-12-20', 1))).toBe(-1)
		expect(comparerPeriodes(cle('2026-12-20', 1), cle('2027-01-05', 1))).toBe(1)
		expect(comparerPeriodes(cle('2026-08-31', 1), cle('2026-09-01', 1))).toBe(1)
	})

	it('departage a date egale par creeLe decroissant', () => {
		// Deux périodes déclarées le même jour de début sont possibles : aucune garde
		// de chevauchement n'existe en itération 1, et une saisie corrigée par une
		// seconde saisie est le cas courant. Sans ce départage, leur ordre dépendrait
		// de l'ordre d'énumération de `keys()`, donc du suffixe aléatoire des
		// identifiants — vert par chance un jour, rouge le lendemain.
		expect(comparerPeriodes(cle('2026-08-10', 1), cle('2026-08-10', 2))).toBe(1)
		expect(comparerPeriodes(cle('2026-08-10', 2), cle('2026-08-10', 1))).toBe(-1)
	})

	it('deux periodes de meme debut et de meme creeLe restent stables', () => {
		// Retombée `0` : deux périodes peuvent naître dans la même milliseconde
		// (horloge injectée des tests, écriture en rafale). `Array.prototype.sort`
		// est stable depuis ES2019, donc l'ordre livré reste déterministe —
		// départager plus loin demanderait l'identifiant, que `CleTriPeriode` ne
		// porte pas exprès.
		expect(comparerPeriodes(cle('2026-08-10', 7), cle('2026-08-10', 7))).toBe(0)
	})

	it('la date de debut prime TOUJOURS sur creeLe, jamais l inverse', () => {
		// La période la plus récemment saisie ne remonte pas au-dessus d'une période
		// qui commence plus tard : le premier critère est la date, le second ne fait
		// que départager à date égale.
		expect(comparerPeriodes(cle('2026-08-10', 999), cle('2026-08-24', 1))).toBe(1)
		expect(comparerPeriodes(cle('2026-08-24', 1), cle('2026-08-10', 999))).toBe(-1)
	})

	it('trie une liste entiere du plus recent au plus ancien, departage compris', () => {
		const liste: readonly CleTriPeriode[] = [
			cle('2026-08-10', 100),
			cle('2026-12-20', 50),
			cle('2026-08-10', 300),
			cle('2026-07-31', 999),
		]
		expect([...liste].sort(comparerPeriodes)).toEqual([
			cle('2026-12-20', 50),
			cle('2026-08-10', 300),
			cle('2026-08-10', 100),
			cle('2026-07-31', 999),
		])
	})
})
