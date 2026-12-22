import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'
import { atteintLeSmic, pourcentageDuSmic, tauxHoraireParObjet } from '../utils/rentabilite'

/**
 * Tests de contrat du rapport unitaire — CA-FIN-5.
 *
 * Fichier à part, même motif que `temps.test.ts` : `src/brain/utils/rentabilite.ts`
 * entre dans le périmètre du score de mutation (`stryker.config.json`,
 * docs/WORKFLOW.md § Score de mutation) et `enableFindRelatedTests` ne retrouve les
 * tests d'un mutant que par le graphe d'imports.
 *
 * Les assertions portent sur des **valeurs exactes** — le montant par heure au
 * centime, le pourcentage à la décimale — jamais sur le déroulé. Toute la promesse
 * du produit tient à ce nombre-là : « est-ce que cet objet est rentable, oui ou
 * non ». Un test qui vérifierait « un nombre est retourné » passerait au vert sur
 * un calcul faux, et ferait prendre une décision de métier à l'envers.
 *
 * Les valeurs d'essai sont construites pour que chaque opération soit
 * **discriminante** : les jeux choisis donnent des résultats différents selon que
 * la quantité divise ou multiplie, selon que le pourcentage se multiplie ou se
 * divise par cent — aucune coïncidence numérique ne peut faire passer une formule
 * fausse.
 */

const MS_PAR_HEURE = 3_600_000

describe('utils/rentabilite — tauxHoraireParObjet, « ce que rapporte 1 objet par heure » (CA-FIN-5)', () => {
	it('tauxHoraireParObjet applique prix ÷ (temps ÷ quantite), a la valeur exacte', () => {
		// Spec consolidée § 1.5, l.74 : « Rentabilité de l'objet = Prix unitaire ÷
		// (Temps de fabrication ÷ Quantité) ». 2 h pour 1 objet vendu 28 € :
		// 28 ÷ (2 h ÷ 1) = 14 €/h.
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 1, 28)).toBe(14)

		// La quantité DIVISE le temps, elle ne le multiplie pas : 4 h pour 2 objets à
		// 30 € font 2 h par objet, donc 15 €/h. Une multiplication rendrait 3,75 €/h
		// — quatre fois moins, et personne ne le verrait sur une assertion de forme.
		expect(tauxHoraireParObjet(4 * MS_PAR_HEURE, 2, 30)).toBe(15)
		expect(tauxHoraireParObjet(4 * MS_PAR_HEURE, 2, 30)).not.toBe(3.75)

		// 3 h pour 6 objets à 12 € : 30 min par objet, donc 24 €/h.
		expect(tauxHoraireParObjet(3 * MS_PAR_HEURE, 6, 12)).toBe(24)

		// 45 min pour 3 objets à 7,50 € : 15 min par objet, donc 30 €/h. La minute
		// n'est pas l'heure — si la conversion valait 60 000 au lieu de 3 600 000, on
		// lirait 0,5 €/h.
		expect(tauxHoraireParObjet(45 * 60_000, 3, 7.5)).toBe(30)

		// Les trois jeux d'essai que réclame la ligne QA de CA-FIN-5 : très en
		// dessous, à parité, au-dessus du SMIC de référence (9,4 €/h).
		expect(tauxHoraireParObjet(4 * MS_PAR_HEURE, 1, 8)).toBe(2)
		expect(tauxHoraireParObjet(MS_PAR_HEURE, 1, 9.4)).toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
		expect(tauxHoraireParObjet(30 * 60_000, 1, 12)).toBe(24)
	})

	it('tauxHoraireParObjet rend null si duree ou quantite est nulle ou negative, jamais Infinity ni NaN', () => {
		// La division par la quantité a un cas à zéro : il se décide, il ne se
		// découvre pas en production. Une séance tout juste créée n'a aucune journée
		// de travail — c'est exactement ce cas-là, et il arrive au premier usage.
		expect(tauxHoraireParObjet(0, 1, 28)).toBeNull()
		expect(tauxHoraireParObjet(-1, 1, 28)).toBeNull()
		expect(tauxHoraireParObjet(-MS_PAR_HEURE, 2, 28)).toBeNull()

		// Quantité nulle ou négative : même refus. C'est le diviseur qui casse le
		// calcul, celui-là même pour lequel `Seance.quantite` est nullable plutôt
		// qu'à zéro par défaut.
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 0, 28)).toBeNull()
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, -3, 28)).toBeNull()

		// La borne est bien à zéro EXCLU des deux côtés : une milliseconde et un
		// objet donnent un taux énorme mais fini, jamais `null`. Sans cette
		// assertion, un garde écrit `< 0` au lieu de `<= 0` resterait vert sur
		// toutes les lignes ci-dessus… en laissant passer `Infinity`.
		const tauxUneMilliseconde = tauxHoraireParObjet(1, 1, 1)
		expect(tauxUneMilliseconde).not.toBeNull()
		expect(Number.isFinite(tauxUneMilliseconde)).toBe(true)
		expect(tauxHoraireParObjet(1, 1, 1)).toBeCloseTo(MS_PAR_HEURE, 3)
		expect(tauxHoraireParObjet(MS_PAR_HEURE, 1, 28)).toBe(28)

		// Aucun retour n'est `Infinity` ni `NaN` : ils s'afficheraient tels quels
		// dans le bandeau (« ∞ €/h », « NaN €/h ») au lieu du tiret de l'état vide.
		for (const cas of [
			[0, 1, 28],
			[2 * MS_PAR_HEURE, 0, 28],
			[0, 0, 28],
		] as const) {
			const rendu = tauxHoraireParObjet(cas[0], cas[1], cas[2])
			expect(rendu).toBeNull()
			expect(rendu).not.toBe(Number.POSITIVE_INFINITY)
			expect(Number.isNaN(rendu as unknown as number)).toBe(false)
		}

		// Une entrée non finie ne vaut pas zéro : elle ne vaut rien. Un prix `NaN`
		// (champ de saisie mal converti) rendrait sinon un taux `NaN` affichable.
		expect(tauxHoraireParObjet(Number.NaN, 1, 28)).toBeNull()
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, Number.NaN, 28)).toBeNull()
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 1, Number.NaN)).toBeNull()
		expect(tauxHoraireParObjet(Number.POSITIVE_INFINITY, 1, 28)).toBeNull()
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 1, Number.POSITIVE_INFINITY)).toBeNull()
	})

	it('tauxHoraireParObjet suit le prix proportionnellement, sans plancher ni plafond cache', () => {
		// Un prix nul est une saisie que l'interface bloque (CA-FIN-3), pas une
		// donnée impossible pour le calcul : 0 €/h est la valeur juste, et la
		// masquer par un `null` ferait disparaître un vrai zéro derrière un « — ».
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 1, 0)).toBe(0)
		// Doubler le prix double le taux — le prix multiplie, il ne s'additionne pas.
		expect(tauxHoraireParObjet(2 * MS_PAR_HEURE, 1, 56)).toBe(28)
	})
})

describe('utils/rentabilite — pourcentageDuSmic (spec consolidee § 1.5, l.75)', () => {
	it('pourcentageDuSmic calcule le ratio x 100, non arrondi', () => {
		// « Pourcentage vs SMIC = Rentabilité de l'objet ÷ SMIC horaire de référence
		// × 100 ». Parité, double, moitié : trois valeurs rondes, distinctes deux à
		// deux, sur le SMIC par défaut de la spec (9,4 €/h).
		expect(pourcentageDuSmic(9.4, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(100)
		expect(pourcentageDuSmic(18.8, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(200)
		expect(pourcentageDuSmic(4.7, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(50)

		// Un SMIC de référence différent est une donnée comme une autre (CA-SET-1) :
		// 12 €/h contre 8 €/h de référence font 150 %.
		expect(pourcentageDuSmic(12, 8)).toBe(150)
		expect(pourcentageDuSmic(3, 12)).toBe(25)

		// Multiplié par cent, jamais divisé ni additionné : le ratio 0,5 rend 50,
		// pas 0,005 et pas 100,5.
		expect(pourcentageDuSmic(4.7, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).not.toBe(0.005)
		expect(pourcentageDuSmic(4.7, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).not.toBe(100.5)

		// **Non arrondi** : l'arrondi appartient à l'écran qui affiche. 2 €/h contre
		// 9,4 valent 21,2765957… % — la valeur pleine, pas 21.
		expect(pourcentageDuSmic(2, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBeCloseTo(
			21.27659574468085,
			10,
		)
		expect(pourcentageDuSmic(2, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).not.toBe(21)
		expect(pourcentageDuSmic(24, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBeCloseTo(
			255.3191489361702,
			10,
		)

		// Zéro reste zéro : un taux nul vaut 0 % du SMIC, pas 100 %.
		expect(pourcentageDuSmic(0, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(0)
	})

	it('pourcentageDuSmic rend zero sur un SMIC de reference nul, negatif ou non fini, jamais Infinity', () => {
		// Un SMIC de référence ≤ 0 n'est pas une référence : le rapport n'a pas de
		// valeur. `0` est ici une valeur DÉCIDÉE (la signature rend un `number`,
		// figée au plan d'itération § 4) — `Infinity` s'afficherait « Infinity % du
		// SMIC » dans le bandeau, ce qui est le défaut et non sa signalisation.
		// Branche non atteignable par un geste de l’artisane à cette itération : le SMIC
		// vient de `regles.ts` et le réglage de CA-SET-1 n'existe pas encore.
		expect(pourcentageDuSmic(14, 0)).toBe(0)
		expect(pourcentageDuSmic(14, -9.4)).toBe(0)
		expect(pourcentageDuSmic(14, Number.NaN)).toBe(0)
		expect(pourcentageDuSmic(Number.NaN, 9.4)).toBe(0)
		expect(pourcentageDuSmic(14, Number.POSITIVE_INFINITY)).toBe(0)

		expect(pourcentageDuSmic(14, 0)).not.toBe(Number.POSITIVE_INFINITY)
		expect(Number.isFinite(pourcentageDuSmic(14, 0))).toBe(true)

		// La borne est à zéro EXCLU : un SMIC minuscule mais positif reste une
		// référence, et rend un pourcentage énorme mais fini.
		expect(pourcentageDuSmic(14, 0.1)).toBe(14_000)
	})

	it('le taux et son pourcentage se composent sur les trois jeux d essai de CA-FIN-5', () => {
		// Bout à bout, les deux fonctions sur la ligne QA du critère : « très en
		// dessous, à parité, au-dessus ». C'est ce couple-là que le bandeau affiche.
		const tresEnDessous = tauxHoraireParObjet(4 * MS_PAR_HEURE, 1, 8)
		const aParite = tauxHoraireParObjet(MS_PAR_HEURE, 1, 9.4)
		const auDessus = tauxHoraireParObjet(30 * 60_000, 1, 12)

		expect(tresEnDessous).toBe(2)
		expect(aParite).toBe(9.4)
		expect(auDessus).toBe(24)

		expect(
			pourcentageDuSmic(tresEnDessous ?? 0, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE),
		).toBeCloseTo(21.27659574468085, 10)
		expect(pourcentageDuSmic(aParite ?? 0, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(100)
		expect(pourcentageDuSmic(auDessus ?? 0, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBeCloseTo(
			255.3191489361702,
			10,
		)

		// La bascule de couleur du bandeau (CA-FIN-6) se lit sur le même nombre :
		// « vert si Rentabilité ≥ SMIC de référence, rouge sinon » (§ 1.5, l.77) —
		// déléguée à `atteintLeSmic`, jamais réimplémentée ici (revue PR it1 : un
		// test qui recompose la comparaison est vrai quoi qu'il arrive au code).
		expect(atteintLeSmic(tresEnDessous, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(false)
		expect(atteintLeSmic(aParite, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(true)
		expect(atteintLeSmic(auDessus, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(true)
	})
})

describe('utils/rentabilite — atteintLeSmic, la comparaison de CA-FIN-6 (§ 1.5, l.77)', () => {
	it('rend true exactement a la borne, jamais false a parite', () => {
		// « vert au niveau ou au-dessus » : l'inégalité est large. Une mutation qui
		// ferait glisser `>=` vers `>` ferait basculer une séance exactement au
		// SMIC dans le rouge — le seul cas que ce test épingle.
		expect(
			atteintLeSmic(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE),
		).toBe(true)
	})

	it('rend false un centieme sous la borne, true un centieme au-dessus', () => {
		expect(
			atteintLeSmic(
				SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE - 0.01,
				SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
			),
		).toBe(false)
		expect(
			atteintLeSmic(
				SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE + 0.01,
				SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
			),
		).toBe(true)
	})

	it('rend true quand le taux est null — bandeau neutre, jamais l alerte sur un calcul impossible', () => {
		expect(atteintLeSmic(null, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(true)
	})

	it('rend true sur un SMIC de reference nul ou negatif — pas de reference, pas d alerte', () => {
		expect(atteintLeSmic(5, 0)).toBe(true)
		expect(atteintLeSmic(5, -9.4)).toBe(true)
	})
})
