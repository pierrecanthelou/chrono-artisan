import { cleJour } from '../../../brain/utils/temps'
import { formaterDateCourte } from '../utils/dateCourte'

/**
 * Libellé de date de l'en-tête de l'Accueil — contrat de design du plan
 * d'itération 6 §3 : « Mardi 4 août ». Jour de semaine à majuscule initiale,
 * quantième sans zéro initial, mois en toutes lettres minuscules, jamais d'année,
 * jamais de virgule.
 */

describe('formaterDateCourte', () => {
	it('formaterDateCourte rend "Mardi 4 aout" pour 2026-08-04', () => {
		// Le 4 août 2026 est un mardi (calendrier grégorien) — texte exact, verbatim.
		expect(formaterDateCourte('2026-08-04')).toBe('Mardi 4 août')

		// Quantième SANS zéro initial, alors que la clé en porte un.
		expect(formaterDateCourte('2026-08-01')).toBe('Samedi 1 août')
		expect(formaterDateCourte('2026-08-09')).toBe('Dimanche 9 août')
		// Jamais d'année, jamais de virgule, jamais de « de ».
		expect(formaterDateCourte('2026-12-31')).not.toMatch(/2026|,| de /)
		expect(formaterDateCourte('2026-12-31')).toBe('Jeudi 31 décembre')
		// Les douze mois portent leur nom français, accents compris.
		expect(formaterDateCourte('2026-01-05')).toBe('Lundi 5 janvier')
		expect(formaterDateCourte('2026-02-05')).toBe('Jeudi 5 février')
		expect(formaterDateCourte('2026-12-05')).toBe('Samedi 5 décembre')
	})

	it('formaterDateCourte ne decale jamais de jour pres de minuit', () => {
		// Le piège : `new Date('2026-08-04')` est parsé en UTC par la spécification du
		// langage — dans tout fuseau à l'ouest de Greenwich, il rend le 3 août en
		// heure locale. L'aller-retour ci-dessous mord dans n'importe quel fuseau :
		// la clé vient de `cleJour` (heure LOCALE), le libellé doit porter le même
		// quantième que l'instant d'origine, aux deux bornes de la journée.
		const bornes = [
			new Date(2026, 7, 4, 0, 0, 0, 0),
			new Date(2026, 7, 4, 23, 59, 59, 999),
			new Date(2026, 0, 1, 0, 0, 0, 0),
			new Date(2026, 11, 31, 23, 59, 59, 999),
		]

		for (const borne of bornes) {
			const libelle = formaterDateCourte(cleJour(borne.getTime()))
			expect(libelle).toContain(` ${borne.getDate()} `)
			// Le jour de semaine aussi : un décalage d'un jour le changerait.
			expect(libelle.startsWith('Dimanche')).toBe(borne.getDay() === 0)
		}

		// Les deux bornes du MÊME jour rendent le MÊME libellé : la date ne dépend
		// pas de l'heure à laquelle l'Accueil se monte.
		expect(formaterDateCourte(cleJour(new Date(2026, 7, 4, 0, 0, 0, 0).getTime()))).toBe(
			formaterDateCourte(cleJour(new Date(2026, 7, 4, 23, 59, 59, 999).getTime())),
		)
		// …et le jour suivant en rend un autre, à une milliseconde près.
		expect(formaterDateCourte(cleJour(new Date(2026, 7, 5, 0, 0, 0, 0).getTime()))).toBe(
			'Mercredi 5 août',
		)
	})

	it('formaterDateCourte refuse une cle mal formee ou hors calendrier', () => {
		// Une clé corrompue est une donnée corrompue : elle se voit, elle ne
		// s'affiche pas de travers (référence pendante exposée, jamais absorbée).
		expect(() => formaterDateCourte('')).toThrow(/mal formé/)
		expect(() => formaterDateCourte('2026-8-4')).toThrow(/mal formé/)
		expect(() => formaterDateCourte('04/08/2026')).toThrow(/mal formé/)
		expect(() => formaterDateCourte('2026-02-31')).toThrow(/inexistant/)
		expect(() => formaterDateCourte('2026-13-01')).toThrow(/inexistant/)
	})
})
