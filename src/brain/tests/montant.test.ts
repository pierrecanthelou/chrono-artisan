import { analyserMontant, estMontantExploitable, formaterMontantSaisi } from '../utils/montant'

/**
 * Contrat de `brain/utils/montant.ts` — les deux fonctions déplacées inchangées
 * depuis `features/cloture/hooks/useFormulaireSeance.ts` (où elles n'avaient
 * aucun test propre : leur comportement n'était couvert qu'indirectement, du
 * côté de l'écran de clôture) et la borne `estMontantExploitable`, neuve.
 *
 * Fichier du périmètre du score de mutation (`stryker.config.json`) : les
 * assertions portent sur des **valeurs exactes**, jamais sur la forme du retour.
 * « Une valeur est rendue » passerait au vert sur une virgule perdue.
 */

describe('analyserMontant — virgule francaise acceptee, invalide rendu null', () => {
	it('rend la valeur exacte, virgule ou point', () => {
		expect(analyserMontant('28')).toBe(28)
		expect(analyserMontant('12,50')).toBe(12.5)
		expect(analyserMontant('12.50')).toBe(12.5)
		expect(analyserMontant('0,05')).toBe(0.05)
		// Espaces de bord : la saisie est rognée avant conversion.
		expect(analyserMontant('  28  ')).toBe(28)
	})

	it('rend null sur une saisie vide ou blanche, jamais 0', () => {
		// LE piège que ce `null` existe pour éviter : `Number('')` et `Number('   ')`
		// valent tous les deux 0, un prix parfaitement valide au type près. Rien
		// n'aurait alors distingué « pas encore saisi » de « vaut zéro », et zéro est
		// précisément le prix que CA-FIN-3 refuse.
		expect(analyserMontant('')).toBeNull()
		expect(analyserMontant('   ')).toBeNull()
		expect(analyserMontant('\t')).toBeNull()
	})

	it('rend null sur une saisie non numerique, jamais NaN', () => {
		// `NaN` se propagerait en silence dans le rapport unitaire et ressortirait en
		// « — » à l'écran sans que rien n'ait su qu'une saisie était invalide.
		expect(analyserMontant('abc')).toBeNull()
		expect(analyserMontant('12€')).toBeNull()
		expect(analyserMontant('1,2,3')).toBeNull()
	})

	it('accepte 0 et les negatifs — la validite est une autre question (CA-FIN-3)', () => {
		// L'analyse et la borne sont deux règles distinctes : le bandeau de taux
		// recalcule à chaque frappe, MÊME sur un prix que le bouton refuse
		// (cloture-it2, CA-FIN-5 vs CA-FIN-3). Les confondre ici ferait disparaître
		// le chiffre au lieu de bloquer le bouton.
		expect(analyserMontant('0')).toBe(0)
		expect(analyserMontant('-5')).toBe(-5)
	})
})

describe('formaterMontantSaisi — inverse exact du parseur, jamais un format d affichage', () => {
	it('rend la virgule francaise, sans zero force', () => {
		expect(formaterMontantSaisi(28)).toBe('28')
		expect(formaterMontantSaisi(28.5)).toBe('28,5')
		expect(formaterMontantSaisi(0.05)).toBe('0,05')
		// Jamais « 28,00 » : ce qui revient dans le champ est ce que l’artisane a tapé,
		// pas une mise en forme de lecture.
		expect(formaterMontantSaisi(28)).not.toBe('28,00')
	})

	it('aller-retour exact : analyser(formater(x)) === x', () => {
		// Le POINT de `String(28.5)` est incompatible avec `analyserMontant`, qui
		// attend une virgule — c'est tout l'objet de cette fonction, et l'aller-retour
		// est la seule assertion qui le tient.
		for (const montant of [28, 28.5, 0.05, 1234.75]) {
			expect(analyserMontant(formaterMontantSaisi(montant))).toBe(montant)
		}
	})
})

describe('estMontantExploitable — fini ET strictement positif (CA-FIN-3, CA-CAT-2)', () => {
	it('accepte tout montant fini strictement positif, y compris juste au-dessus de zero', () => {
		expect(estMontantExploitable(0.01)).toBe(true)
		expect(estMontantExploitable(28)).toBe(true)
		expect(estMontantExploitable(Number.MIN_VALUE)).toBe(true)
	})

	it('refuse zero et le negatif — la borne est STRICTE', () => {
		// « Vide, 0 et valeur négative sont tous refusés » (doc de critères,
		// CA-FIN-3). Zéro est aussi le diviseur qui casse le rapport unitaire.
		expect(estMontantExploitable(0)).toBe(false)
		expect(estMontantExploitable(-0.01)).toBe(false)
		expect(estMontantExploitable(-28)).toBe(false)
	})

	it('refuse null — l absence de saisie n est pas un montant', () => {
		expect(estMontantExploitable(null)).toBe(false)
	})

	it('refuse le non-fini : NaN et les deux infinis', () => {
		// Ces trois-là n'arrivent pas du parseur (qui les rend en `null`) mais d'un
		// appelant qui passe un `number` brut — `ModeleService.creer` en est un.
		expect(estMontantExploitable(Number.NaN)).toBe(false)
		expect(estMontantExploitable(Number.POSITIVE_INFINITY)).toBe(false)
		expect(estMontantExploitable(Number.NEGATIVE_INFINITY)).toBe(false)
	})

	it('resserre le type : le compilateur voit un number apres la garde', () => {
		// Le prédicat de type n'est pas décoratif — c'est ce qui évite la seconde
		// garde `=== null` que chaque appelant devrait sinon réécrire, et deux gardes
		// pour une seule règle finissent toujours par diverger.
		const montant: number | null = analyserMontant('12,50')
		if (estMontantExploitable(montant)) {
			expect(montant.toFixed(2)).toBe('12.50')
		} else {
			throw new Error('12,50 doit etre exploitable')
		}
	})
})
