import type { Creneau } from '../../../brain/CreneauService'
import {
	corpsSuppressionCreneau,
	CTA_SUPPRESSION_CRENEAU,
	formaterPlageHoraire,
	LIBELLE_BALAYAGE_SUPPRIMER,
	LIBELLE_BOUTON_FICHE,
	TITRE_SUPPRESSION_CRENEAU,
} from '../utils/textesCreneau'

/**
 * Textes de la suppression d'un créneau — `.claude/raffinage/creneaux-it3.plan.md`
 * § 3 (contrat de design) et § 7 (test nommé).
 *
 * Ce fichier est le seul endroit où les six chaînes du § 3 sont **comparées** à
 * leur énoncé : c'est ce qui rend visible la divergence le jour où un écran
 * recomposerait la phrase de son côté.
 */

/** Le créneau d'exemple du § 3, au caractère près : « Marché de Cluny », 4 août, 09:00 → 19:00. */
const CRENEAU_EXEMPLE: Creneau = {
	id: 'c1',
	type: 'marche',
	lieu: 'Marché de Cluny',
	jour: '2026-08-04',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('textesCreneau', () => {
	it('corpsSuppressionCreneau rend la chaine figee au caractere pres', () => {
		// Égalité stricte, jamais un `toContain` : le gabarit du § 3 porte sa
		// ponctuation, ses parenthèses et ses espaces, et c'est justement ce qu'un
		// texte recomposé ailleurs perdrait en premier.
		expect(corpsSuppressionCreneau(CRENEAU_EXEMPLE)).toBe(
			'Marché de Cluny du 4 août, 09 h 00 – 19 h 00 (10 h 00) sera retiré du temps de travail compté.',
		)

		// Aucune clause de non-conséquence : rien n'est rattaché à un créneau, et le
		// worker n'existe pas (§ 3, désaccord nº 1).
		expect(corpsSuppressionCreneau(CRENEAU_EXEMPLE)).not.toMatch(/sauvegarde/i)
		// Date en prose, jamais la graphie de colonne.
		expect(corpsSuppressionCreneau(CRENEAU_EXEMPLE)).not.toContain('AOÛ')
	})

	it('le corps distingue deux creneaux du meme lieu le meme jour', () => {
		// Motif de l'entrée de la plage horaire au corps (désaccord nº 2) : sans elle,
		// les deux dialogues seraient mot pour mot identiques et l’artisane ne saurait pas
		// lequel des deux elle efface.
		const matin = corpsSuppressionCreneau({ ...CRENEAU_EXEMPLE, heureFin: '12:00' })
		const apresMidi = corpsSuppressionCreneau({
			...CRENEAU_EXEMPLE,
			id: 'c2',
			heureDebut: '14:00',
		})

		expect(matin).toContain('09 h 00 – 12 h 00 (3 h 00)')
		expect(apresMidi).toContain('14 h 00 – 19 h 00 (5 h 00)')
		expect(matin).not.toBe(apresMidi)
	})

	it('formaterPlageHoraire rend la graphie de la ligne de liste', () => {
		// La MÊME graphie que celle rendue juste derrière le dialogue par
		// `LigneCreneau` — tiret demi-cadratin U+2013 entouré d'espaces (canonique
		// l.912). Une seconde implémentation de cette graphie tomberait sous le veto
		// d'encapsulation du plan § 5.
		expect(formaterPlageHoraire(CRENEAU_EXEMPLE)).toBe('09 h 00 – 19 h 00')
		expect(formaterPlageHoraire({ ...CRENEAU_EXEMPLE, heureDebut: '07:05' })).toBe(
			'07 h 05 – 19 h 00',
		)
	})

	it('les libelles du dialogue et des deux declencheurs sont ceux du contrat de design', () => {
		expect(LIBELLE_BALAYAGE_SUPPRIMER).toBe('Suppr.')
		expect(LIBELLE_BOUTON_FICHE).toBe('Supprimer ce créneau')
		expect(TITRE_SUPPRESSION_CRENEAU).toBe('Supprimer ce créneau ?')
		expect(CTA_SUPPRESSION_CRENEAU).toBe('Supprimer')
	})
})
