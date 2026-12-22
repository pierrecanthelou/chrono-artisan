import type { MoyenneGroupe } from '../SeanceService'
import {
	fusionnerMoyennes,
	moyenneParUnite,
	partRelative,
	type SeanceMoyennable,
} from '../utils/moyennes'

/**
 * Tests de contrat de `brain/utils/moyennes.ts` — les trois fonctions pures de
 * l onglet Moyennes.
 *
 * Ils portent sur des **valeurs exactes**, jamais sur le fait qu un nombre soit
 * rendu : c est le perimetre du score de mutation (`stryker.config.json`), et un
 * test de forme y serait vert sur une arithmetique fausse.
 *
 * La fixture de la premiere assertion a des **quantites inegales**, et c est le
 * point : a quantites egales, la moyenne des rapports et le rapport des sommes
 * donnent le meme nombre, donc les deux formules seraient vertes (plan
 * d iteration, desaccord nº 7).
 *
 * Aucune horloge : `fabricationMs` arrive deja totalise (KR-002).
 */

const MINUTE_MS = 60_000

function close(fabricationMs: number, quantite: number | null): SeanceMoyennable {
	return { statut: 'termine', quantite, fabricationMs }
}

describe('moyenneParUnite', () => {
	it('rend la moyenne des rapports, pas le rapport des sommes', () => {
		// 60 min pour 1 unite -> 60 min/unite ; 90 min pour 3 unites -> 30 min/unite.
		// Moyenne des rapports : (60 + 30) / 2 = 45 min.
		// Rapport des sommes (FAUX) : 150 / 4 = 37,5 min.
		const groupe = [close(60 * MINUTE_MS, 1), close(90 * MINUTE_MS, 3)]

		expect(moyenneParUnite(groupe)).toBe(45 * MINUTE_MS)
	})

	it('retient termine et archive, ecarte pause demarre et nouveau', () => {
		const groupe: SeanceMoyennable[] = [
			{ statut: 'termine', quantite: 1, fabricationMs: 60 * MINUTE_MS },
			{ statut: 'archive', quantite: 1, fabricationMs: 120 * MINUTE_MS },
			{ statut: 'pause', quantite: 1, fabricationMs: 10 * MINUTE_MS },
			{ statut: 'demarre', quantite: 1, fabricationMs: 20 * MINUTE_MS },
			{ statut: 'nouveau', quantite: 1, fabricationMs: 30 * MINUTE_MS },
		]

		// Seules les deux closes : (60 + 120) / 2 = 90 min. Les cinq donneraient 48 min.
		expect(moyenneParUnite(groupe)).toBe(90 * MINUTE_MS)
	})

	it('ecarte une quantite non exploitable sans ecarter le reste du groupe', () => {
		const exploitable = close(60 * MINUTE_MS, 1)

		expect(moyenneParUnite([exploitable, close(90 * MINUTE_MS, null)])).toBe(60 * MINUTE_MS)
		expect(moyenneParUnite([exploitable, close(90 * MINUTE_MS, 0)])).toBe(60 * MINUTE_MS)
		expect(moyenneParUnite([exploitable, close(90 * MINUTE_MS, -1)])).toBe(60 * MINUTE_MS)
		expect(moyenneParUnite([exploitable, close(90 * MINUTE_MS, Number.NaN)])).toBe(
			60 * MINUTE_MS,
		)
		expect(
			moyenneParUnite([exploitable, close(90 * MINUTE_MS, Number.POSITIVE_INFINITY)]),
		).toBe(60 * MINUTE_MS)
	})

	it('rend null quand aucune seance nest exploitable', () => {
		expect(moyenneParUnite([])).toBeNull()
		expect(moyenneParUnite([close(60 * MINUTE_MS, null)])).toBeNull()
		expect(
			moyenneParUnite([{ statut: 'pause', quantite: 1, fabricationMs: 60 * MINUTE_MS }]),
		).toBeNull()
	})

	it('compte une fabrication nulle pour zero, elle nest pas filtree', () => {
		// 0 ms pour 2 unites a un rapport defini : 0. Moyenne = (0 + 60) / 2 = 30 min.
		// Filtrer la seance a 0 rendrait 60 min.
		expect(moyenneParUnite([close(0, 2), close(60 * MINUTE_MS, 1)])).toBe(30 * MINUTE_MS)
	})

	it('ne clippe pas une fabrication negative', () => {
		// Doctrine de `dureeEcoulee` : le symptome se voit, il ne sefface pas.
		expect(moyenneParUnite([close(-60 * MINUTE_MS, 1)])).toBe(-60 * MINUTE_MS)
	})
})

describe('partRelative', () => {
	it('rend la part du maximum en pourcentage non arrondi', () => {
		expect(partRelative(30 * MINUTE_MS, 60 * MINUTE_MS)).toBe(50)
		expect(partRelative(60 * MINUTE_MS, 60 * MINUTE_MS)).toBe(100)
		expect(partRelative(45 * MINUTE_MS, 60 * MINUTE_MS)).toBe(75)
		// Non arrondi : 1 / 3 -> 33,33... et non 33.
		expect(partRelative(1, 3)).toBeCloseTo(100 / 3, 10)
	})

	it('rend zero sur une valeur absente ou une echelle sans sens', () => {
		expect(partRelative(null, 60 * MINUTE_MS)).toBe(0)
		expect(partRelative(30 * MINUTE_MS, 0)).toBe(0)
		expect(partRelative(30 * MINUTE_MS, -60 * MINUTE_MS)).toBe(0)
		expect(partRelative(Number.NaN, 60 * MINUTE_MS)).toBe(0)
		expect(partRelative(Number.POSITIVE_INFINITY, 60 * MINUTE_MS)).toBe(0)
		expect(partRelative(30 * MINUTE_MS, Number.NaN)).toBe(0)
		expect(partRelative(30 * MINUTE_MS, Number.POSITIVE_INFINITY)).toBe(0)
	})

	// Une moyenne NEGATIVE est un regime reel : moyenneParUnite ne clippe rien
	// (doctrine de dureeEcoulee) et l'open_question « horloge regressive » le tient
	// pour possible. Sans plancher, partRelative rendrait -50, donc width: -50%,
	// une declaration que le CSSOM REJETTE : la piste retomberait sur width: auto
	// et la reference la plus anormale dessinerait la barre la plus PLEINE.
	it('rend zero sur une valeur negative, jamais un pourcentage negatif', () => {
		expect(partRelative(-30 * MINUTE_MS, 60 * MINUTE_MS)).toBe(0)
		expect(partRelative(-1, 60 * MINUTE_MS)).toBe(0)
		expect(partRelative(Number.NEGATIVE_INFINITY, 60 * MINUTE_MS)).toBe(0)
	})

	it('ne rend jamais une jauge negative quand une moyenne du groupe est negative', () => {
		const rendu = fusionnerMoyennes(
			[
				{ id: 'm1', libelle: 'Vache' },
				{ id: 'm2', libelle: 'Mobile' },
			],
			[
				groupe('vache', 'Vache', 1, 60 * MINUTE_MS),
				groupe('mobile', 'Mobile', 1, -30 * MINUTE_MS),
			],
		)

		expect(rendu.map((ligne) => ligne.pourcentageJauge)).toEqual([100, 0])
		// La duree, elle, garde son signe : c'est la jauge qui refuse de le dessiner,
		// jamais le calcul qui l'efface.
		expect(rendu[1]?.moyenneParUniteMs).toBe(-30 * MINUTE_MS)
	})
})

function groupe(
	cle: string,
	libelle: string,
	nombreSeances: number,
	moyenneParUniteMs: number | null,
): MoyenneGroupe {
	return { cle, libelle, nombreSeances, moyenneParUniteMs }
}

describe('fusionnerMoyennes', () => {
	it('rend les modeles dans lordre du catalogue puis les orphelines', () => {
		const resultat = fusionnerMoyennes(
			[
				{ id: 'm1', libelle: 'Vache' },
				{ id: 'm2', libelle: 'Mobile' },
			],
			[
				groupe('vache', 'vache', 2, 60 * MINUTE_MS),
				groupe('poupee', 'poupee', 1, 30 * MINUTE_MS),
			],
		)

		expect(resultat.map((ligne) => ligne.libelle)).toEqual(['Vache', 'Mobile', 'poupee'])
		expect(resultat.map((ligne) => ligne.idModele)).toEqual(['m1', 'm2', null])
	})

	it('rend un modele sans seance close a zero seance et sans moyenne', () => {
		const [vache, mobile] = fusionnerMoyennes(
			[
				{ id: 'm1', libelle: 'Vache' },
				{ id: 'm2', libelle: 'Mobile' },
			],
			[groupe('vache', 'vache', 2, 60 * MINUTE_MS)],
		)

		expect(vache).toEqual({
			cle: 'vache',
			libelle: 'Vache',
			nombreSeances: 2,
			moyenneParUniteMs: 60 * MINUTE_MS,
			idModele: 'm1',
			pourcentageJauge: 100,
		})
		expect(mobile).toEqual({
			cle: 'mobile',
			libelle: 'Mobile',
			nombreSeances: 0,
			moyenneParUniteMs: null,
			idModele: 'm2',
			pourcentageJauge: 0,
		})
	})

	it('joint par cleReference, jamais par libelle brut', () => {
		// Meme cleReference a la casse pres : UNE seule entree, la graphie du catalogue.
		const casse = fusionnerMoyennes(
			[{ id: 'm1', libelle: 'Vache' }],
			[groupe('vache', 'vache', 3, 60 * MINUTE_MS)],
		)
		expect(casse).toHaveLength(1)
		expect(casse[0]?.libelle).toBe('Vache')
		expect(casse[0]?.nombreSeances).toBe(3)

		// `includes()` joindrait « vache » et « vache2 » : la cle ne le fait pas.
		const prefixe = fusionnerMoyennes(
			[{ id: 'm1', libelle: 'vache' }],
			[groupe('vache2', 'vache2', 1, 30 * MINUTE_MS)],
		)
		expect(prefixe).toHaveLength(2)
		expect(prefixe[0]?.nombreSeances).toBe(0)
		expect(prefixe[1]?.idModele).toBeNull()

		// Les accents ne sont pas deplies : deux mots ecrits differemment restent deux
		// references (docbloc de `cleReference`).
		const accents = fusionnerMoyennes(
			[{ id: 'm1', libelle: 'poupée' }],
			[groupe('poupee', 'poupee', 1, 30 * MINUTE_MS)],
		)
		expect(accents).toHaveLength(2)
	})

	it('echelonne la jauge sur le maximum de la liste rendue, orphelines comprises', () => {
		const resultat = fusionnerMoyennes(
			[
				{ id: 'm1', libelle: 'Vache' },
				{ id: 'm2', libelle: 'Mobile' },
			],
			[
				groupe('vache', 'vache', 1, 30 * MINUTE_MS),
				groupe('renard', 'renard', 1, 60 * MINUTE_MS),
			],
		)

		expect(resultat.map((ligne) => ligne.pourcentageJauge)).toEqual([50, 0, 100])
	})

	it('rend une liste vide sans catalogue ni groupe', () => {
		expect(fusionnerMoyennes([], [])).toEqual([])
	})

	it('rend zero partout quand aucune moyenne nest positive', () => {
		const resultat = fusionnerMoyennes(
			[{ id: 'm1', libelle: 'Vache' }],
			[groupe('vache', 'vache', 1, 0)],
		)

		expect(resultat[0]?.pourcentageJauge).toBe(0)
		expect(resultat[0]?.moyenneParUniteMs).toBe(0)
	})
})
