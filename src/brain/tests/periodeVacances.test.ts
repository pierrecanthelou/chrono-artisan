import { estFinValide, nombreJoursPeriode } from '../utils/periodeVacances'

/**
 * `brain/utils/periodeVacances.ts` entre dans le périmètre du score de mutation à
 * l'itération 1 de `vacances` (KR-064, `stryker.config.json` au même commit). Les
 * assertions portent donc sur des **valeurs exactes** et sur des **messages
 * précis**, jamais sur « ça lève » :
 *  · une valeur exacte tue les `ArithmeticOperator` (`-` → `+`, `/` → `*`, et
 *    surtout le `+ 1` du compte inclusif) ;
 *  · un message précis tue les `StringLiteral` (un message vidé n'est plus le même
 *    message) et distingue les mutants de la garde de FORME de ceux de la garde de
 *    CALENDRIER, qui lèvent tous les deux ;
 *  · les deux côtés de la frontière `>=` tuent l'`EqualityOperator` ;
 *  · les entrées à préfixe, à suffixe et à nombre de chiffres décalé tuent les
 *    mutants de `Regex` (ancres retirées, `{n}` élargi en `{n,}` ou `{0,n}`).
 *
 * **Source des valeurs** : spec consolidée § 3, l.161-165 (modèle `Vacances`) et
 * l.173 (compte inclusif, fermeture d'un seul jour), toutes deux écrites dans la
 * spec **avant** ce fichier (KR-013). Aucune valeur ne vient du code, ni des
 * données `VACS` du prototype, non portables par déclaration du bundle.
 */

describe('estFinValide', () => {
	it('accepte fin egale a debut (periode d un jour)', () => {
		// LA frontière inclusive de la feature (`>=` contre `>`), un seul caractère.
		// Une fermeture d'atelier d'un seul jour est une période légitime — spec
		// consolidée § 3, l.173. C'est le contraste ASSUMÉ avec `estFinApresDebut`
		// (`heures.ts`), qui lit « suivre » strictement pour un créneau de vente
		// (KR-065) : deux features, le même verbe, deux sens, et la divergence est
		// documentée des deux côtés.
		expect(estFinValide('2026-08-10', '2026-08-10')).toBe(true)
		expect(estFinValide('2026-01-01', '2026-01-01')).toBe(true)
		expect(estFinValide('2026-12-31', '2026-12-31')).toBe(true)
	})

	it('refuse une fin anterieure au debut', () => {
		expect(estFinValide('2026-08-24', '2026-08-10')).toBe(false)
		// Un seul jour d'écart suffit : la frontière est nette, pas « significative ».
		expect(estFinValide('2026-08-10', '2026-08-09')).toBe(false)
		expect(estFinValide('2027-01-05', '2026-12-20')).toBe(false)
	})

	it('accepte une fin posterieure, y compris a cheval sur deux annees', () => {
		expect(estFinValide('2026-08-10', '2026-08-24')).toBe(true)
		expect(estFinValide('2026-08-10', '2026-08-11')).toBe(true)
		// Comparaison LEXICOGRAPHIQUE : le passage d'année se range tout seul grâce
		// au remplissage sur quatre chiffres, sans une seule `Date`.
		expect(estFinValide('2026-12-20', '2027-01-05')).toBe(true)
	})

	it('ne leve jamais sur un champ encore vide — c est un predicat d ecran', () => {
		// Le formulaire l'appelle à chaque frappe, sur des champs que l’artisane n'a pas
		// finis de remplir. Lever ici ferait tomber l'écran sur une saisie en cours ;
		// le garde-fou du formulaire, lui, nomme le manque dans l'ordre.
		expect(estFinValide('2026-08-10', '')).toBe(false)
		expect(estFinValide('', '2026-08-10')).toBe(true)
	})
})

describe('nombreJoursPeriode', () => {
	it('compte les jours bornes comprises (spec § 3)', () => {
		// LA valeur du § 4 bis du plan d'itération : du 10 au 24 août 2026 fait
		// **15** jours, et non 14. Source : spec consolidée § 3, l.173 — écrite
		// avant ce fichier, jamais relevée sur le code ni sur `dayCount` du
		// prototype (l.749-752, données factices par construction).
		expect(nombreJoursPeriode('2026-08-10', '2026-08-24')).toBe(15)
	})

	it('une fermeture d un seul jour compte 1 jour', () => {
		// Le même `+ 1`, à la borne : jamais 0. Une période d'un jour qui compterait
		// zéro jour serait indistinguable d'une période vide à l'écran.
		expect(nombreJoursPeriode('2026-08-10', '2026-08-10')).toBe(1)
		expect(nombreJoursPeriode('2026-01-01', '2026-01-01')).toBe(1)
		// 29 février d'une année bissextile : un jour qui existe, et qui compte 1.
		expect(nombreJoursPeriode('2024-02-29', '2024-02-29')).toBe(1)
	})

	it('compte exactement sur deux jours, deux mois et deux annees', () => {
		expect(nombreJoursPeriode('2026-08-10', '2026-08-11')).toBe(2)
		// Août (31 j) : du 1er au 31 inclus.
		expect(nombreJoursPeriode('2026-08-01', '2026-08-31')).toBe(31)
		// À cheval sur deux mois ET deux années — 12 jours de décembre + 5 de
		// janvier. Aucune arithmétique de calendrier n'est écrite pour ça.
		expect(nombreJoursPeriode('2026-12-20', '2027-01-05')).toBe(17)
	})

	it('reste exact a travers un changement d heure d ete — bornes en UTC, aucun arrondi', () => {
		// Du 1er mars au 1er avril 2026, l'Europe passe à l'heure d'été (29 mars) :
		// construites en heure LOCALE, les deux bornes seraient distantes de
		// 31 jours moins une heure, la division rendrait 31,958… et il faudrait un
		// `Math.round` pour rattraper. En UTC il n'y a rien à arrondir — et c'est
		// un ENTIER exact qui l'atteste, pas une tolérance.
		const compte = nombreJoursPeriode('2026-03-01', '2026-04-01')
		expect(compte).toBe(32)
		expect(Number.isInteger(compte)).toBe(true)
	})

	it('rend un nombre negatif quand la fin precede le debut, sans rien masquer', () => {
		// Ni `Math.abs`, ni `Math.max(0, …)`, ni levée : trancher la validité n'est
		// pas le travail de ce calcul, c'est celui d'`estFinValide`. Un `0` rendu ici
		// se lirait comme une période vide au lieu de se voir comme une donnée
		// corrompue.
		expect(nombreJoursPeriode('2026-08-24', '2026-08-10')).toBe(-13)
		expect(nombreJoursPeriode('2026-08-11', '2026-08-10')).toBe(0)
	})

	it('refuse une forme hors AAAA MM JJ', () => {
		// Les entrées à préfixe et à suffixe sont là exprès : sans ancre `^` ou `$`,
		// la regex accepterait « x2026-08-10 » ou « 2026-08-10x » sans un mot. Les
		// entrées à 3, 5 et 1 chiffres le sont aussi : sans les quantificateurs
		// EXACTS `{4}` et `{2}`, « 026-08-10 », « 20265-08-10 » et « 2026-8-10 »
		// passeraient — et rendraient un compte faux, jamais une erreur.
		for (const entree of [
			'',
			'   ',
			'2026-8-10',
			'2026-08-1',
			'026-08-10',
			'26-08-10',
			'20265-08-10',
			'2026-081-10',
			'2026-08-100',
			'2026/08/10',
			'20260810',
			'2026-08-10T00:00',
			' 2026-08-10',
			'2026-08-10 ',
			'x2026-08-10',
			'2026-08-10x',
			'abcd-08-10',
			'2026-ab-10',
			'2026-08-cd',
			'4/8/26',
		]) {
			expect(() => nombreJoursPeriode(entree, '2026-08-24')).toThrow(/mal formé/)
			expect(() => nombreJoursPeriode('2026-08-10', entree)).toThrow(/mal formé/)
		}
	})

	it('refuse un jour inexistant au calendrier — message DIFFERENT de la forme', () => {
		// La forme est bonne, le jour n'existe pas. Message distinct, jamais le même :
		// « 2026-02-31 » et « 4/8/26 » sont deux défauts différents, et un message
		// unique rendrait le second indiscernable du premier dans un journal. Sans
		// cette garde, le 31 février se replierait sur le 3 mars et la période
		// compterait trois jours de trop, sans une ligne d'erreur nulle part.
		for (const entree of [
			'2026-02-31',
			'2026-04-31',
			'2025-02-29',
			'2026-13-01',
			'2026-00-10',
			'2026-08-00',
			'2026-08-32',
		]) {
			expect(() => nombreJoursPeriode(entree, '2026-08-24')).toThrow(
				/inexistant au calendrier/,
			)
			expect(() => nombreJoursPeriode('2026-08-10', entree)).toThrow(
				/inexistant au calendrier/,
			)
		}
	})

	it('un mois hors bareme est refuse, jamais replie sur l annee voisine', () => {
		// `2026-00-10` et `2026-13-10` passent la garde de FORME (deux chiffres de
		// chaque côté) et n'existent pas. Sans la garde de calendrier, ils se
		// replieraient en silence sur décembre 2025 et janvier 2027 — une période
		// comptée sur la mauvaise année, sans une ligne d'erreur nulle part.
		expect(() => nombreJoursPeriode('2026-00-10', '2026-08-24')).toThrow(
			/inexistant au calendrier/,
		)
		expect(() => nombreJoursPeriode('2026-13-10', '2026-08-24')).toThrow(
			/inexistant au calendrier/,
		)
	})

	it('une annee sur quatre chiffres commencant par zero garde SON calendrier', () => {
		// `Date.UTC(100, …)` mappe l'année sur 2000, qui est bissextile — l'an 100
		// ne l'est pas (divisible par 100, pas par 400). Sans la remise explicite de
		// l'année, « 0100-02-29 » serait accepté comme une date valide. La forme
		// `AAAA-MM-JJ` autorise ces années-là : la garde doit donc dire le vrai sur
		// toute la plage qu'elle admet, pas seulement sur celle qu'on attend.
		expect(() => nombreJoursPeriode('0100-02-29', '0100-03-01')).toThrow(
			/inexistant au calendrier/,
		)
		expect(nombreJoursPeriode('0100-02-28', '0100-03-01')).toBe(2)
	})

	it('le message nomme la fonction ET le jour fautif — sinon un journal ne dit ni ou ni quoi', () => {
		// Deux exigences dans la même ligne, et chacune tue son mutant : le nom de la
		// fonction (un message qui ne le porte plus envoie chercher le défaut
		// ailleurs) et la valeur reçue (sans elle, on sait qu'une date est fausse
		// mais pas laquelle des deux).
		expect(() => nombreJoursPeriode('4/8/26', '2026-08-24')).toThrow(/^nombreJoursPeriode — /)
		expect(() => nombreJoursPeriode('4/8/26', '2026-08-24')).toThrow('4/8/26')
		expect(() => nombreJoursPeriode('2026-08-10', '2026-02-31')).toThrow(
			/^nombreJoursPeriode — /,
		)
		expect(() => nombreJoursPeriode('2026-08-10', '2026-02-31')).toThrow('2026-02-31')
	})
})
