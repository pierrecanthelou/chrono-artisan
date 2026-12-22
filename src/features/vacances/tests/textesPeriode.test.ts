import type { PeriodeVacances } from '../../../brain/VacancesService'
import {
	corpsSuppressionPeriode,
	CTA_SUPPRESSION_PERIODE,
	formaterPlage,
	LIBELLE_BALAYAGE_SUPPRIMER,
	LIBELLE_BOUTON_FICHE,
	TITRE_SUPPRESSION_PERIODE,
} from '../utils/textesPeriode'

/**
 * Textes de la suppression d'une période — `.claude/raffinage/vacances-it3.plan.md`
 * § 3 (contrat de design), § 6 critère nº 8 et § 7 (tests nommés).
 *
 * Seul endroit où les quatre libellés et les deux chaînes figées du § 3 sont
 * **comparés** à leur énoncé : c'est ce qui rend visible la divergence le jour où
 * un écran recomposerait la phrase de son côté. Et seul endroit qui teste
 * `formaterPlage` **pour elle-même** depuis sa descente hors de `LignePeriode.tsx`
 * (§ 8 désaccord nº 3) — `LignePeriode.test.tsx` la teste désormais à travers son
 * rendu, ce qui est un autre oracle.
 */

/** La période d'exemple nº 1 du § 3, au caractère près : 10 → 24 août 2026, avec motif. */
const PERIODE_AVEC_MOTIF: PeriodeVacances = {
	id: 'p1',
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: "Fermeture de l'atelier",
	creeLe: 0,
}

/** La période d'exemple nº 2 du § 3 : 28 décembre 2026 → 4 janvier 2027, motif vide. */
const PERIODE_SANS_MOTIF: PeriodeVacances = {
	id: 'p2',
	dateDebut: '2026-12-28',
	dateFin: '2027-01-04',
	motif: '',
	creeLe: 0,
}

describe('textesPeriode', () => {
	describe('corpsSuppressionPeriode', () => {
		it('chaine figee avec motif', () => {
			// Égalité STRICTE, jamais un `toContain` : le gabarit du § 3 porte son
			// tiret cadratin, ses espaces et son point final, et c'est justement ce
			// qu'un texte recomposé ailleurs perdrait en premier.
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).toBe(
				"10 → 24 août 2026 — Fermeture de l'atelier.",
			)

			// Le séparateur est le tiret CADRATIN (U+2014) du canonique l.935, jamais
			// le demi-cadratin (U+2013) que `textesCreneau.ts` pose entre deux heures.
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).toContain('—')
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).not.toContain('–')

			// AUCUNE clause « Les graphiques remontreront un creux sur ces jours. »,
			// que le canonique porte pourtant (§ 8 désaccord nº 6) : `statistiques`
			// (8) n'est pas livrée. Et aucune clause de non-conséquence : le worker
			// n'existe pas, la phrase promettrait une sauvegarde que l’artisane n'a pas.
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).not.toMatch(/graphique/i)
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).not.toMatch(/creux/i)
			expect(corpsSuppressionPeriode(PERIODE_AVEC_MOTIF)).not.toMatch(/sauvegarde/i)
		})

		it('sans motif, ni tiret ni espace en trop', () => {
			// Le prédicat de vacuité est `motif !== ''`, celui de `LignePeriode` : la
			// période sans motif rend la plage et le point, RIEN entre les deux.
			expect(corpsSuppressionPeriode(PERIODE_SANS_MOTIF)).toBe(
				'28 décembre → 4 janvier 2027.',
			)

			// Les trois façons de rater ce cas, nommées une par une : le séparateur
			// laissé seul, l'espace avant le point, le motif vide qui deviendrait
			// « undefined ».
			expect(corpsSuppressionPeriode(PERIODE_SANS_MOTIF)).not.toContain('—')
			expect(corpsSuppressionPeriode(PERIODE_SANS_MOTIF)).not.toContain(' .')
			expect(corpsSuppressionPeriode(PERIODE_SANS_MOTIF)).not.toContain('undefined')
		})

		it('un motif qui n est pas vide entre tel quel, sans troncature', () => {
			// Aucune borne de longueur : rien dans la spec consolidée ni dans le doc
			// de critères n'en porte une, et un chiffre inventé ici serait une règle
			// métier sortie du code. Le motif est déjà rogné à l'écriture par
			// `VacancesService`.
			const long = 'Fermeture annuelle de l atelier, retour prevu le lundi suivant'
			expect(corpsSuppressionPeriode({ ...PERIODE_AVEC_MOTIF, motif: long })).toBe(
				`10 → 24 août 2026 — ${long}.`,
			)
		})
	})

	describe('formaterPlage', () => {
		it('meme mois et meme annee', () => {
			// Jour SEUL en tête — le mois et l'année ne sont dits qu'une fois.
			expect(formaterPlage(PERIODE_AVEC_MOTIF)).toBe('10 → 24 août 2026')
		})

		it('mois differents', () => {
			// Jour + mois des deux côtés, l'année une seule fois, à la fin.
			expect(
				formaterPlage({
					...PERIODE_AVEC_MOTIF,
					dateDebut: '2026-07-30',
					dateFin: '2026-08-02',
				}),
			).toBe('30 juillet → 2 août 2026')
		})

		it('annees differentes', () => {
			// L'année rendue est celle de la FIN (canonique l.753-757) : une période à
			// cheval sur deux années porte 2027, jamais 2026.
			expect(formaterPlage(PERIODE_SANS_MOTIF)).toBe('28 décembre → 4 janvier 2027')
		})

		it('une periode d un seul jour rend la meme date des deux cotes', () => {
			// Fin ÉGALE au début : cas accepté par le service (spec consolidée § 3,
			// l.173, KR-065). La plage ne le traite pas à part.
			expect(
				formaterPlage({
					...PERIODE_AVEC_MOTIF,
					dateDebut: '2026-08-12',
					dateFin: '2026-08-12',
				}),
			).toBe('12 → 12 août 2026')
		})
	})

	it('les libelles du dialogue et des deux declencheurs sont ceux du contrat de design', () => {
		expect(LIBELLE_BALAYAGE_SUPPRIMER).toBe('Suppr.')
		expect(LIBELLE_BOUTON_FICHE).toBe('Supprimer cette période')
		expect(TITRE_SUPPRESSION_PERIODE).toBe('Supprimer cette période ?')
		expect(CTA_SUPPRESSION_PERIODE).toBe('Supprimer')
	})
})
