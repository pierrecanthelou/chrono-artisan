import { agregerPeriode, type SourcesJourVentilables } from '../utils/rapport'

/**
 * CA-STA-5 — **le total affiché égale la somme des lignes de la période**, exact à
 * la milliseconde.
 *
 * Fichier séparé et invariant unique, parce que c'est le seul instrument de deux
 * risques que rien d'autre ne voit :
 *
 *  · **KR-071** — deux définitions du même nombre livrées ensemble. `totalMs` est
 *    demandé jour par jour à `totaliserJourMs` ; les lignes viennent de
 *    `ventilerJourMs`. Les deux chemins sont indépendants, et leur égalité est
 *    précisément ce qu'on mesure : une divergence de la règle de rattachement d'un
 *    intervalle, ou du plancher du reste, rougirait ici et nulle part ailleurs.
 *  · **KR-073** — une répartition au prorata en millisecondes entières ne somme
 *    pas au total sans règle de reliquat. `Σ round(reste × pᵢ) ≠ reste` en général,
 *    et l'écart d'une milliseconde est **invisible à l'affichage**, qui est arrondi
 *    à la minute : CA-STA-5 devient faux sans qu'aucun test de forme ne rougisse.
 *
 * D'où **`toBe` et jamais `toBeCloseTo`** : un comparateur approché rendrait ce
 * fichier incapable de voir le seul défaut qu'il existe pour voir.
 */

const MINUTE_MS = 60_000
const HEURE_MS = 60 * MINUTE_MS

const JOUR = '2026-08-24'

function instantDuJour(heures: number, minutes = 0): number {
	return new Date(2026, 7, 24, heures, minutes).getTime()
}

const SOURCES_VIDES: SourcesJourVentilables = {
	jour: JOUR,
	cumulesFabricationMs: [],
	autresClos: [],
	plages: [],
	autreImposeMs: null,
	intervalleEnCours: null,
}

const INSTANT = instantDuJour(23, 0)

/** `Σ lignes` — la somme que CA-STA-5 oppose au total rendu. */
function sommeDesLignes(jours: readonly SourcesJourVentilables[]): number {
	return agregerPeriode(jours, INSTANT).lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)
}

function totalRendu(jours: readonly SourcesJourVentilables[]): number {
	return agregerPeriode(jours, INSTANT).totalMs
}

/**
 * Les cas 4 à 11 du § 14 point 14, **le même jeu de fixtures** que celui dont
 * `rapport.test.ts` épingle les valeurs une à une — c'est la condition posée par
 * KR-071 : l'égalité stricte se prouve sur les fixtures partagées, pas sur un jeu
 * choisi pour qu'elle tienne.
 *
 * Les trois cas de **recouvrement** (cas 11, tranché le 2026-08-29) y sont pour une
 * raison propre à cet invariant : le partage à parts égales met des poids `dᵢ`
 * RATIONNELS (une minute partagée entre trois créneaux pèse ⅓) là où le balayage
 * précédent n'attribuait que des minutes entières. `Σ lignes = totalMs` doit tenir
 * dans ce régime-là aussi, reliquat non rond compris — sans quoi CA-STA-5
 * deviendrait faux d'une milliseconde que l'affichage à la minute ne montre pas.
 */
const CAS: readonly { readonly nom: string; readonly sources: SourcesJourVentilables }[] = [
	{
		nom: 'cas 4 — creneau + fabrication',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			cumulesFabricationMs: [6 * HEURE_MS],
		},
	},
	{
		nom: 'cas 5 — creneau + Autre',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(12) }],
		},
	},
	{
		nom: 'cas 6 — creneau + fabrication + Autre',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			cumulesFabricationMs: [6 * HEURE_MS],
			autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(11) }],
		},
	},
	{
		nom: 'cas 7 — vacances + fabrication (les vacances ne sont pas une source)',
		sources: { ...SOURCES_VIDES, cumulesFabricationMs: [6 * HEURE_MS] },
	},
	{
		nom: 'cas 8 — deux creneaux disjoints',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '09:00', fin: '12:00', categorie: 'marche' },
				{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
			],
		},
	},
	{
		nom: 'cas 8 bis / cas 11 — deux creneaux qui se recouvrent partiellement',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '09:00', fin: '14:00', categorie: 'marche' },
				{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
			],
		},
	},
	{
		nom: 'cas 11 — deux marches et une boutique sur la meme minute (poids en tiers)',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '09:00', fin: '19:00', categorie: 'marche' },
				{ debut: '09:00', fin: '19:00', categorie: 'marche' },
				{ debut: '09:00', fin: '19:00', categorie: 'boutique' },
			],
		},
	},
	{
		nom: 'cas 11 — recouvrement a poids RATIONNELS et reliquat non rond',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '00:00', fin: '00:03', categorie: 'marche' },
				{ debut: '00:02', fin: '00:05', categorie: 'boutique' },
			],
			cumulesFabricationMs: [299_993],
		},
	},
	{
		nom: 'cas 8 ter — deux creneaux de meme heure de debut (les deux au defaut 09:00-19:00)',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '09:00', fin: '19:00', categorie: 'marche' },
				{ debut: '09:00', fin: '19:00', categorie: 'boutique' },
			],
		},
	},
	{
		nom: 'cas 9 — creneau deborde',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			cumulesFabricationMs: [12 * HEURE_MS],
		},
	},
	{
		nom: 'cas 10 — deux creneaux de types differents, reste au prorata',
		sources: {
			...SOURCES_VIDES,
			plages: [
				{ debut: '09:00', fin: '12:00', categorie: 'marche' },
				{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
			],
			cumulesFabricationMs: [4 * HEURE_MS],
			autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
		},
	},
	{
		nom: 'intervalle en cours, de categorie production',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'production' },
		},
	},
	{
		nom: 'intervalle en cours commence la veille — il appartient a la veille',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			intervalleEnCours: { debut: new Date(2026, 7, 23, 22).getTime(), categorie: 'autre' },
		},
	},
	{
		nom: 'CA-AUT-2 — ajustement Autre sous une enveloppe de boutique',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autreImposeMs: 3 * HEURE_MS,
		},
	},
	{
		nom: 'CA-AUT-1 — ajustement qui REMPLACE une mesure, sous un creneau',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
			autresClos: [{ debut: instantDuJour(10), fin: instantDuJour(12) }],
			cumulesFabricationMs: [MINUTE_MS],
			autreImposeMs: 35 * MINUTE_MS,
		},
	},
	{
		nom: 'CA-AUT-4 — ajustement et Autre EN COURS : l en-cours est ignore',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autreImposeMs: 3 * HEURE_MS,
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'autre' },
		},
	},
	{
		nom: 'CA-AUT-4 — ajustement et seance EN COURS : la fabrication court encore',
		sources: {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
			autreImposeMs: 3 * HEURE_MS,
			intervalleEnCours: { debut: instantDuJour(10), categorie: 'production' },
		},
	},
	{
		nom: 'KR-074 — un jour que SEUL un ajustement porte, sans aucun creneau',
		sources: { ...SOURCES_VIDES, autreImposeMs: 2 * HEURE_MS + 35 * MINUTE_MS },
	},
]

describe('CA-STA-5 — la somme des lignes EST le total, cas par cas', () => {
	for (const cas of CAS) {
		it(`${cas.nom}`, () => {
			expect(sommeDesLignes([cas.sources])).toBe(totalRendu([cas.sources]))
		})
	}

	it('et sur la periode entiere, tous les cas empiles', () => {
		// Une période réelle mélange les cas : le report d'un reliquat d'un jour sur
		// l'autre est exactement ce qu'un cas isolé ne verrait pas.
		const jours = CAS.map((cas, rang) => ({
			...cas.sources,
			jour: `2026-08-${String(24 + (rang % 7)).padStart(2, '0')}`,
		}))
		expect(sommeDesLignes(jours)).toBe(totalRendu(jours))
	})

	it('une periode vide somme a zero, sans division ni NaN', () => {
		expect(sommeDesLignes([])).toBe(0)
		expect(totalRendu([])).toBe(0)
	})
})

/**
 * Les six permutations, **énumérées à la main** et non générées : une génération se
 * tromperait de la même façon que le code qu'elle éprouve, et un test qui produit
 * ses propres entrées cesse de dire lesquelles ont été essayées.
 *
 * La journée est celle du cas 10 — marché 9 h–12 h, boutique 12 h–19 h, 4 h de
 * fabrication, 1 h d'« Autre » — dont la plage de boutique est saisie en **deux
 * créneaux jointifs** (12 h–15 h puis 15 h–19 h). L'union est identique, la
 * ventilation attendue aussi (1 h 30 au marché, 3 h 30 à la boutique), et trois
 * plages donnent bien 3! = 6 ordres. La source l'exige explicitement : le prorata
 * est « le seul partage indépendant de l'ordre de saisie », puisque rien n'ordonne
 * les créneaux d'un même jour.
 */
const MARCHE = { debut: '09:00', fin: '12:00', categorie: 'marche' } as const
const BOUTIQUE_MATIN = { debut: '12:00', fin: '15:00', categorie: 'boutique' } as const
const BOUTIQUE_SOIR = { debut: '15:00', fin: '19:00', categorie: 'boutique' } as const

const COMMUN_CAS_10 = {
	...SOURCES_VIDES,
	cumulesFabricationMs: [4 * HEURE_MS],
	autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
}

const PERMUTATIONS = [
	[MARCHE, BOUTIQUE_MATIN, BOUTIQUE_SOIR],
	[MARCHE, BOUTIQUE_SOIR, BOUTIQUE_MATIN],
	[BOUTIQUE_MATIN, MARCHE, BOUTIQUE_SOIR],
	[BOUTIQUE_MATIN, BOUTIQUE_SOIR, MARCHE],
	[BOUTIQUE_SOIR, MARCHE, BOUTIQUE_MATIN],
	[BOUTIQUE_SOIR, BOUTIQUE_MATIN, MARCHE],
] as const

describe('cas 10 — les six permutations d entree rendent le meme resultat', () => {
	it('les six ordres sont bien enumeres, et tous distincts', () => {
		expect(PERMUTATIONS).toHaveLength(6)
		const empreintes = PERMUTATIONS.map((ordre) =>
			ordre.map((plage) => `${plage.categorie}${plage.debut}`).join('|'),
		)
		expect(new Set(empreintes).size).toBe(6)
	})

	for (const [rang, plages] of PERMUTATIONS.entries()) {
		it(`permutation ${rang + 1} — memes valeurs et somme exacte`, () => {
			const rapport = agregerPeriode([{ ...COMMUN_CAS_10, plages: [...plages] }], INSTANT)

			expect(rapport.totalMs).toBe(10 * HEURE_MS)
			expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([
				4 * HEURE_MS,
				1 * HEURE_MS,
				90 * MINUTE_MS,
				210 * MINUTE_MS,
			])
			expect(rapport.lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)).toBe(
				rapport.totalMs,
			)
		})
	}
})

/**
 * KR-073 — le reliquat entier. `⌊reste × dᵢ / D⌋` perd les millisecondes que la
 * division n'attribue à personne ; sans règle de reliquat, `Σ lignes` vaut une
 * milliseconde de moins que le total, et l'affichage à la minute ne le montre pas.
 *
 * La règle : les plus forts restes fractionnaires d'abord, **égalité tranchée par
 * l'index dans `CATEGORIES_RAPPORT`** (production, autre, marché, boutique). Jamais
 * l'ordre de saisie, jamais celui d'un `Object.keys` — « la dernière absorbe »
 * donnerait la même somme mais biaiserait systématiquement la boutique
 * (désaccord nº 9 du plan).
 */
describe('KR-073 — le reliquat entier, place a la milliseconde pres', () => {
	it('a egalite de reste, la milliseconde va a la categorie la plus haute du registre', () => {
		// Marché 1 min, boutique 1 min (D = 2 min), 119 999 ms de fabrication : le
		// total du jour vaut 120 000 ms (l'union des plages), le reste 1 ms, et les
		// deux restes fractionnaires sont égaux. Marché précède boutique dans
		// `CATEGORIES_RAPPORT` : c'est lui qui reçoit.
		const rapport = agregerPeriode(
			[
				{
					...SOURCES_VIDES,
					plages: [
						{ debut: '00:00', fin: '00:01', categorie: 'marche' },
						{ debut: '00:01', fin: '00:02', categorie: 'boutique' },
					],
					cumulesFabricationMs: [119_999],
				},
			],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(120_000)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([119_999, 0, 1, 0])
		expect(rapport.lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)).toBe(120_000)
	})

	it('sur des bases NON NULLES, le depart se joue sur le reste FRACTIONNAIRE, pas sur la duree de plage', () => {
		// Le cas qui sépare vraiment les deux règles. Marché 3 min, boutique 2 min
		// (D = 5 min), 299 993 ms de fabrication : total 300 000 ms, reste 7 ms.
		// Les bases valent 4 et 2 — NON NULLES, contrairement aux deux cas
		// ci-dessous, où elles sont toutes deux à zéro et où le reste fractionnaire
		// se confond avec le numérateur. Ici les restes fractionnaires valent 1 et
		// 4 : c'est la BOUTIQUE, la plage la plus COURTE, qui reçoit la
		// milliseconde. Un départage qui suivrait la durée de plage la donnerait au
		// marché — et la somme resterait juste, donc seule cette valeur-ci le voit.
		const rapport = agregerPeriode(
			[
				{
					...SOURCES_VIDES,
					plages: [
						{ debut: '00:00', fin: '00:03', categorie: 'marche' },
						{ debut: '00:03', fin: '00:05', categorie: 'boutique' },
					],
					cumulesFabricationMs: [299_993],
				},
			],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(300_000)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([299_993, 0, 4, 3])
		expect(rapport.lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)).toBe(300_000)
	})

	it('hors egalite, la milliseconde va au plus fort reste — pas au premier du registre', () => {
		// Marché 1 min, boutique 2 min (D = 3 min), 179 999 ms de fabrication : reste
		// de 1 ms, restes fractionnaires 1 et 2. C'est la BOUTIQUE qui reçoit, bien
		// qu'elle soit la dernière du registre — sans quoi l'ordre du registre
		// deviendrait la règle au lieu d'être le seul départage.
		const rapport = agregerPeriode(
			[
				{
					...SOURCES_VIDES,
					plages: [
						{ debut: '00:00', fin: '00:01', categorie: 'marche' },
						{ debut: '00:01', fin: '00:03', categorie: 'boutique' },
					],
					cumulesFabricationMs: [179_999],
				},
			],
			INSTANT,
		)

		expect(rapport.totalMs).toBe(180_000)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([179_999, 0, 0, 1])
		expect(rapport.lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)).toBe(180_000)
	})

	it('le reliquat ne depend pas de l ordre de saisie des deux creneaux', () => {
		const plages = [
			{ debut: '00:01', fin: '00:03', categorie: 'boutique' } as const,
			{ debut: '00:00', fin: '00:01', categorie: 'marche' } as const,
		]
		const rapport = agregerPeriode(
			[{ ...SOURCES_VIDES, plages, cumulesFabricationMs: [179_999] }],
			INSTANT,
		)

		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([179_999, 0, 0, 1])
	})

	it('sous un RECOUVREMENT, deux poids egaux ne rendent pas deux lignes egales', () => {
		// Marché 00:00–00:03 et boutique 00:02–00:05 : la minute commune pèse une
		// demi-minute pour chacun, donc DEUX POIDS ÉGAUX de 2,5 min. Le reste vaut
		// 7 ms — impair : les deux lignes ne PEUVENT pas être égales sans que la
		// somme cesse d'être exacte. L'écart d'une milliseconde est donc la preuve
		// que le reliquat a bien été placé, et le `toBe` sur la somme celle qu'il
		// n'a été placé qu'une fois. Un poids rationnel est le régime que le
		// balayage par attribution ne produisait jamais.
		const jour: SourcesJourVentilables = {
			...SOURCES_VIDES,
			plages: [
				{ debut: '00:00', fin: '00:03', categorie: 'marche' },
				{ debut: '00:02', fin: '00:05', categorie: 'boutique' },
			],
			cumulesFabricationMs: [299_993],
		}
		const rapport = agregerPeriode([jour], INSTANT)

		expect(rapport.totalMs).toBe(300_000)
		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([299_993, 0, 4, 3])
		expect(sommeDesLignes([jour])).toBe(rapport.totalMs)
	})

	it('un reste parfaitement divisible ne cree AUCUN reliquat', () => {
		// Le pendant du test précédent : quand la division tombe juste, personne ne
		// reçoit de milliseconde en plus. Une règle de reliquat qui servirait tout
		// le temps ferait dépasser le total d'une milliseconde, invisible à l'écran.
		const rapport = agregerPeriode(
			[
				{
					...SOURCES_VIDES,
					plages: [
						{ debut: '09:00', fin: '12:00', categorie: 'marche' },
						{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
					],
					cumulesFabricationMs: [4 * HEURE_MS],
					autresClos: [{ debut: instantDuJour(15), fin: instantDuJour(16) }],
				},
			],
			INSTANT,
		)

		expect(rapport.lignes.map((ligne) => ligne.dureeMs)).toEqual([
			4 * HEURE_MS,
			1 * HEURE_MS,
			90 * MINUTE_MS,
			210 * MINUTE_MS,
		])
		expect(rapport.lignes.reduce((somme, ligne) => somme + ligne.dureeMs, 0)).toBe(
			rapport.totalMs,
		)
	})
})
