import { joursVacancesDansBornes, type IntervalleJours } from '../utils/joursVacances'
import { nombreJoursPeriode } from '../utils/periodeVacances'
import type { BornesPeriode } from '../utils/periodes'
import type { PeriodeVacances } from '../VacancesService'

/**
 * `brain/utils/joursVacances.ts` entre dans le périmètre du score de mutation au
 * commit de sa création (KR-043, `stryker.config.json` au même commit). Les
 * assertions portent donc sur des **valeurs exactes** — `toBe`, jamais une plage,
 * jamais « un nombre est rendu » :
 *  · une valeur exacte tue les `ArithmeticOperator` (le `+ 1` du compte inclusif,
 *    le `+ 1` du successeur d'un jour déjà couvert, le `-` du comparateur de tri) ;
 *  · les deux côtés de la frontière `<=` tuent l'`EqualityOperator` (une période
 *    qui n'apporte qu'un seul jour neuf est le cas qui les sépare) ;
 *  · une liste donnée dans le désordre tue le `MethodExpression` qui retire le
 *    `.sort` — sans tri, la fusion cesse d'être une union ;
 *  · un chevauchement, une inclusion et une adjacence tuent les `Math.max` /
 *    `Math.min` échangés, seuls endroits où l'union se distingue d'une somme.
 *
 * **Source des valeurs** : `docs/Atelier - critères d'acceptance.md` l.160, clause
 * « CA-STA-3 — la cinquième catégorie, Vacances, se compte en JOURS » (tranchée
 * avec l'utilisatrice le 2026-08-29) pour le comptage en jours et pour les jours
 * **distincts** (« nombre de jours de fermeture »), appuyée par le cas 7 du § 14
 * point 14 (l.397, « la période de vacances est un **marqueur** ») ; spec
 * consolidée § 3, l.173 pour les bornes comprises (« du 10 au 24 août 2026 fait
 * 15 jours »). Aucune valeur ne vient du code, ni des données `VACS` du prototype,
 * non portables par déclaration du bundle.
 */

/**
 * Août 2026, du 1er au 31, bornes comprises — **31 jours**. La période de
 * référence de tous les cas ci-dessous : un mois entier laisse de la place des deux
 * côtés pour les périodes à cheval.
 */
const AOUT_2026: BornesPeriode = { debut: '2026-08-01', fin: '2026-08-31', periode: 'mois' }

/**
 * Le nombre de jours des bornes de référence, relu par la fonction qui le sait —
 * **une fonction, jamais une constante de module**.
 *
 * Ce n'est pas une préférence de style : `nombreJoursPeriode` vit dans un fichier
 * **muté**, et l'appeler au niveau module ferait échouer le CHARGEMENT de ce
 * fichier de test sous chacun de ses mutants. Jest rapporte alors « Test suite
 * failed to run », Stryker classe le mutant en `RuntimeError` **au lieu de `Killed`**
 * et le sort du dénominateur : mesuré le 2026-09-01, `periodeVacances.ts` tombait
 * de 28 mutants notés à 14, sans que le score de 100 % ne bouge d'un pouce. Une
 * base qui rétrécit en silence est une panne d'instrument, pas un résultat
 * (`docs/WORKFLOW.md` § Score de mutation, « RuntimeError : zéro toléré »).
 */
function joursDaout(): number {
	return nombreJoursPeriode(AOUT_2026.debut, AOUT_2026.fin)
}

function periode(dateDebut: string, dateFin: string): IntervalleJours {
	return { dateDebut, dateFin }
}

describe('joursVacancesDansBornes — cas limites, valeurs exactes', () => {
	it('compte une periode entierement dans les bornes, bornes comprises', () => {
		// LA valeur de la spec consolidée § 3, l.173 : du 10 au 24 août 2026 fait
		// **15** jours, et non 14. Écrite dans la spec avant tout code.
		expect(joursVacancesDansBornes([periode('2026-08-10', '2026-08-24')], AOUT_2026)).toBe(15)
	})

	it('rend zero sur une periode entierement hors des bornes', () => {
		// Avant les bornes, puis après : les deux côtés, parce que le rognage du bas
		// et celui du haut sont deux écritures différentes.
		expect(joursVacancesDansBornes([periode('2026-07-01', '2026-07-15')], AOUT_2026)).toBe(0)
		expect(joursVacancesDansBornes([periode('2026-09-01', '2026-09-10')], AOUT_2026)).toBe(0)
	})

	it('compte la seule part interieure dune periode a cheval sur le debut', () => {
		// Du 28 juillet au 3 août : seuls les 1er, 2 et 3 août sont dans les bornes.
		// Épreuve de KR-067 — sous un axe de clé par date, cette période-là serait
		// omise en silence ; elle est ici comptée pour sa part intérieure, exactement.
		expect(joursVacancesDansBornes([periode('2026-07-28', '2026-08-03')], AOUT_2026)).toBe(3)
	})

	it('compte la seule part interieure dune periode a cheval sur la fin', () => {
		// Du 29 août au 5 septembre : seuls les 29, 30 et 31 août sont dans les
		// bornes. Seconde moitié de l'épreuve de KR-067.
		expect(joursVacancesDansBornes([periode('2026-08-29', '2026-09-05')], AOUT_2026)).toBe(3)
	})

	it('compte toute la periode quand elle egale exactement les bornes', () => {
		expect(joursVacancesDansBornes([periode('2026-08-01', '2026-08-31')], AOUT_2026)).toBe(31)
	})

	it('compte un jour quand la periode et les bornes tiennent dans le meme jour', () => {
		// Une fermeture d'un seul jour est une période légitime et compte **1** jour,
		// jamais 0 (spec consolidée § 3, l.173). Le champ `periode` des bornes est
		// inerte pour ce calcul : aucune borne d'un seul jour ne sort de
		// `bornesPeriode`, mais le contrat porte sur la forme, pas sur le producteur.
		const unSeulJour: BornesPeriode = {
			debut: '2026-08-04',
			fin: '2026-08-04',
			periode: 'semaine',
		}
		expect(joursVacancesDansBornes([periode('2026-08-04', '2026-08-04')], unSeulJour)).toBe(1)
	})

	it('deux periodes chevauchantes ne comptent le jour commun qu une fois', () => {
		// Du 10 au 20 (11 jours) et du 15 au 24 (10 jours) : leur UNION court du 10
		// au 24, soit **15** jours de fermeture distincts. La somme naïve en dirait
		// 21 — un nombre plus grand qu'aucun test de forme ne verrait passer.
		// Clause CA-STA-3 du 2026-08-29 : « nombre de jours de fermeture ».
		const chevauchantes = [
			periode('2026-08-10', '2026-08-20'),
			periode('2026-08-15', '2026-08-24'),
		]

		expect(joursVacancesDansBornes(chevauchantes, AOUT_2026)).toBe(15)
		expect(joursVacancesDansBornes(chevauchantes, AOUT_2026)).not.toBe(11 + 10)
		// Critère #1 : le compte reste borné par la période elle-même.
		expect(joursVacancesDansBornes(chevauchantes, AOUT_2026)).toBeLessThanOrEqual(joursDaout())
	})

	it('deux periodes adjacentes ne fusionnent pas abusivement', () => {
		// Du 1er au 5 et du 6 au 10 : elles se touchent sans se recouvrir, aucun jour
		// n'est commun — 5 + 5 = **10**, et surtout pas 9.
		expect(
			joursVacancesDansBornes(
				[periode('2026-08-01', '2026-08-05'), periode('2026-08-06', '2026-08-10')],
				AOUT_2026,
			),
		).toBe(10)

		// Et avec un trou entre les deux, le trou reste un trou : 5 + 6 = **11**,
		// jamais les 15 jours du 1er au 15.
		expect(
			joursVacancesDansBornes(
				[periode('2026-08-01', '2026-08-05'), periode('2026-08-10', '2026-08-15')],
				AOUT_2026,
			),
		).toBe(11)
	})

	it('rend zero sur une liste vide', () => {
		// L'état de premier lancement : aucune période n'a jamais été saisie. Zéro
		// est une **mesure**, et elle est vraie.
		expect(joursVacancesDansBornes([], AOUT_2026)).toBe(0)
	})

	it('ignore une periode dont la fin precede le debut et ne rend jamais un nombre negatif', () => {
		// Enregistrement abîmé : la fonction ne lève pas, elle l'ignore (contrat § 4,
		// point 4) et ne rend surtout pas un compte négatif, qui se propagerait dans
		// l'écran comme « -15 j ».
		const alEnvers = [periode('2026-08-24', '2026-08-10')]
		expect(joursVacancesDansBornes(alEnvers, AOUT_2026)).toBe(0)

		// Les autres périodes restent comptées, à la valeur exacte.
		expect(
			joursVacancesDansBornes([...alEnvers, periode('2026-08-10', '2026-08-24')], AOUT_2026),
		).toBe(15)
	})
})

describe('joursVacancesDansBornes', () => {
	it('une periode illisible est ignoree, jamais levee', () => {
		// `nombreJoursPeriode` LÈVE sur une forme qui n'est pas `AAAA-MM-JJ` comme sur
		// un jour inexistant au calendrier — et c'est ce qu'elle doit faire à
		// l'écriture. Ici, en lecture, une levée serait rattrapée par le `.catch()`
		// terminal du hook de rapport et blanchirait TOUT le rapport pour un seul
		// enregistrement abîmé (contrat § 4, point 4).
		const illisibles = [
			// Forme refusée par la regex.
			periode('4/8/26', '2026-08-10'),
			// Forme acceptée, jour inexistant au calendrier.
			periode('2026-02-31', '2026-08-10'),
			// Mois inexistant du côté de la fin.
			periode('2026-08-05', '2026-13-01'),
		]

		expect(() => joursVacancesDansBornes(illisibles, AOUT_2026)).not.toThrow()
		expect(joursVacancesDansBornes(illisibles, AOUT_2026)).toBe(0)

		// Et les périodes saines de la MÊME liste restent comptées, exactement.
		expect(
			joursVacancesDansBornes(
				[...illisibles, periode('2026-08-10', '2026-08-24')],
				AOUT_2026,
			),
		).toBe(15)
	})

	it('des bornes illisibles rendent zero, sans lever', () => {
		// Le hook n'appelle jamais cette fonction sur des bornes corrompues — l'écran
		// est déjà en « Période indisponible ». Le contrat n'en dit pas moins « ne
		// lève jamais » : une fonction de lecture qui tombe est une fonction dont
		// l'appelant doit se protéger, et ce filet-là finirait recopié partout.
		const debutIllisible: BornesPeriode = { debut: 'hier', fin: '2026-08-31', periode: 'mois' }
		const finIllisible: BornesPeriode = {
			debut: '2026-08-01',
			fin: '2026-02-30',
			periode: 'mois',
		}
		const unePeriode = [periode('2026-08-10', '2026-08-24')]

		expect(() => joursVacancesDansBornes(unePeriode, debutIllisible)).not.toThrow()
		expect(joursVacancesDansBornes(unePeriode, debutIllisible)).toBe(0)
		expect(() => joursVacancesDansBornes(unePeriode, finIllisible)).not.toThrow()
		expect(joursVacancesDansBornes(unePeriode, finIllisible)).toBe(0)
	})

	it('le compte ne depasse jamais le nombre de jours des bornes', () => {
		// Une période qui déborde des DEUX côtés : le compte est exactement celui des
		// bornes, jamais celui de la période. C'est l'invariant du critère #1.
		const debordante = [periode('2026-07-01', '2026-09-30')]

		expect(joursVacancesDansBornes(debordante, AOUT_2026)).toBe(31)
		expect(joursVacancesDansBornes(debordante, AOUT_2026)).toBe(joursDaout())
	})

	it('une periode incluse dans une autre napporte aucun jour de plus', () => {
		// Inclusion stricte : du 5 au 10 est entièrement couvert par du 1er au 20.
		// L'union vaut donc les 20 jours de la plus grande, et l'ordre de la liste
		// n'y change rien.
		const incluses = [periode('2026-08-01', '2026-08-20'), periode('2026-08-05', '2026-08-10')]

		expect(joursVacancesDansBornes(incluses, AOUT_2026)).toBe(20)
		expect(joursVacancesDansBornes([...incluses].reverse(), AOUT_2026)).toBe(20)
	})

	it('lordre de la liste ne change pas le compte', () => {
		// `lister()` rend les périodes de la plus RÉCENTE à la plus ancienne
		// (CA-LST-1) : la liste arrive donc antichronologique, et la fusion ne peut
		// unir que des intervalles triés par début croissant. Sans tri, le second
		// intervalle serait avalé par le premier.
		const antichronologique = [
			periode('2026-08-20', '2026-08-25'),
			periode('2026-08-01', '2026-08-05'),
		]

		expect(joursVacancesDansBornes(antichronologique, AOUT_2026)).toBe(11)
		expect(joursVacancesDansBornes([...antichronologique].reverse(), AOUT_2026)).toBe(11)
	})

	it('aucune conversion horaire', () => {
		// KR-070 / critère #2 : le résultat est un NOMBRE DE JOURS. Convertir en
		// heures exigerait une journée de référence que rien dans ce produit ne
		// définit (clause CA-STA-3 du 2026-08-29, doc de critères l.160) ; le total
		// resterait plausible tout en étant inventé. Les trois nombres qui
		// permettraient la conversion sont écrits ICI, dans le test — et le critère
		// de sortie du lot est un `grep` qui vérifie qu'aucun d'eux n'est dans
		// `joursVacances.ts`.
		const JOURNEE_DE_REFERENCE_INVENTEE_H = 8
		const HEURES_PAR_JOUR = 24
		const MS_PAR_HEURE = 3_600_000

		const jours = joursVacancesDansBornes([periode('2026-08-10', '2026-08-24')], AOUT_2026)
		const dureeSiOnConvertissaitMs = 15 * HEURES_PAR_JOUR * MS_PAR_HEURE

		expect(jours).toBe(15)
		expect(Number.isInteger(jours)).toBe(true)
		// Les quatre conversions possibles, une par une : aucune ne tombe sur 15.
		expect(jours).not.toBe(15 * JOURNEE_DE_REFERENCE_INVENTEE_H)
		expect(jours).not.toBe(15 / JOURNEE_DE_REFERENCE_INVENTEE_H)
		expect(jours).not.toBe(15 * HEURES_PAR_JOUR)
		expect(jours).not.toBe(dureeSiOnConvertissaitMs / MS_PAR_HEURE)
	})

	it('accepte une PeriodeVacances telle que lister la rend, sans conversion', () => {
		// `IntervalleJours` est un type STRUCTUREL : le module n'importe pas
		// `VacancesService` (contrat § 4, point 6), et pourtant la sortie de
		// `lister()` s'y coule telle quelle — `id`, `motif` et `creeLe` en trop ne
		// gênent pas. C'est ce qui dispense l'appelant de tout `map` de conversion,
		// donc d'un second endroit où une borne pourrait se perdre.
		const listees: readonly PeriodeVacances[] = [
			{
				id: 'k3f9-a1b2c3d4',
				dateDebut: '2026-08-10',
				dateFin: '2026-08-24',
				motif: 'Fermeture annuelle',
				creeLe: 1_754_265_600_000,
			},
		]

		expect(joursVacancesDansBornes(listees, AOUT_2026)).toBe(15)
	})
})
