import { CATEGORIES_RAPPORT, type CategorieTemps } from '../regles'
import { bornesSemaine, type BornesPeriode } from '../utils/periodes'
import { agregerPeriode, type SourcesJourVentilables } from '../utils/rapport'
import {
	agregerSeaux,
	decouperEtendue,
	type DecoupageEtendue,
	type EtendueGraphique,
	type SeauAgrege,
} from '../utils/seaux'
import { cleJour, type JourISO } from '../utils/temps'

/**
 * Découpage d'une étendue de graphique et agrégat de ses seaux — itération 4 de
 * `statistiques`, lot 1 (`contrat`).
 *
 * Les règles épinglées ici sont écrites dans `docs/Atelier - critères
 * d'acceptance.md`, § 7 « Statistiques », clause « CA-STA-2 — les DEUX étendues du
 * GRAPHIQUE », tranchée avec l'utilisatrice le 2026-08-31 :
 *
 *  · point *(a)* — « 3 mois » porte **13 seaux d'une semaine civile** (lundi →
 *    dimanche, bornes comprises, la même semaine que le rapport), les treize
 *    dernières, la dernière étant **la semaine en cours** ;
 *  · point *(b)* — « Année » porte **12 seaux d'un mois civil**, du 1er janvier au
 *    31 décembre de l'année civile de l'instant.
 *
 * Ce fichier les lit ; il ne les déduit pas, et il ne recopie **aucune** valeur
 * venue du code ni du prototype (KR-013 : le `.dc.html` porte un générateur de
 * barres factice qui a l'air d'un résultat). Ce n'est pas une entrée de table
 * dorée, et la clause le dit elle-même : c'est un calcul, pas un registre de
 * littéraux — il s'épingle par des bornes exactes, un invariant de recouvrement et
 * le score de mutation.
 *
 * Les instants sont construits en **composants locaux** (`new Date(a, m, j, h)`) et
 * jamais en horodatage nu : les fonctions rendent des jours civils locaux, donc un
 * horodatage écrit en dur ferait dépendre les assertions du fuseau de la machine
 * qui exécute les tests. Aucun `Date.now()` nulle part (KR-002) : chaque fonction
 * reçoit son instant.
 */

/** Un instant local, en composants — le mois est indexé à zéro, comme `Date`. */
function instantLocal(
	annee: number,
	moisIndexeZero: number,
	quantieme: number,
	heures = 12,
	minutes = 0,
): number {
	return new Date(annee, moisIndexeZero, quantieme, heures, minutes).getTime()
}

const SECONDE_MS = 1000
const MINUTE_MS = 60 * SECONDE_MS
const HEURE_MS = 60 * MINUTE_MS

/** Mercredi 26 août 2026, 14 h — en pleine semaine du lundi 24 au dimanche 30. */
const MERCREDI_26_AOUT = instantLocal(2026, 7, 26, 14)

function semaine(debut: JourISO, fin: JourISO): BornesPeriode {
	return { debut, fin, periode: 'semaine' }
}

function mois(debut: JourISO, fin: JourISO): BornesPeriode {
	return { debut, fin, periode: 'mois' }
}

/**
 * Les treize semaines civiles attendues au 26 août 2026, de la plus ancienne à la
 * semaine en cours — **valeurs du calendrier**, dérivées de la clause point *(a)* :
 * la semaine en cours est celle du lundi 24 (la même que le rapport de
 * `periodes.test.ts`), et les douze précédentes reculent de sept quantièmes à la
 * fois. Treize lundis, treize dimanches, aucune valeur prise dans le code.
 */
const SEMAINES_DU_26_AOUT: readonly BornesPeriode[] = [
	semaine('2026-06-01', '2026-06-07'),
	semaine('2026-06-08', '2026-06-14'),
	semaine('2026-06-15', '2026-06-21'),
	semaine('2026-06-22', '2026-06-28'),
	semaine('2026-06-29', '2026-07-05'),
	semaine('2026-07-06', '2026-07-12'),
	semaine('2026-07-13', '2026-07-19'),
	semaine('2026-07-20', '2026-07-26'),
	semaine('2026-07-27', '2026-08-02'),
	semaine('2026-08-03', '2026-08-09'),
	semaine('2026-08-10', '2026-08-16'),
	semaine('2026-08-17', '2026-08-23'),
	semaine('2026-08-24', '2026-08-30'),
]

/**
 * Les douze mois civils de 2026 — clause point *(b)*. Février 2026 a 28 jours,
 * 2026 n'étant pas bissextile ; le cas bissextile a son propre test, sur 2028.
 */
const MOIS_DE_2026: readonly BornesPeriode[] = [
	mois('2026-01-01', '2026-01-31'),
	mois('2026-02-01', '2026-02-28'),
	mois('2026-03-01', '2026-03-31'),
	mois('2026-04-01', '2026-04-30'),
	mois('2026-05-01', '2026-05-31'),
	mois('2026-06-01', '2026-06-30'),
	mois('2026-07-01', '2026-07-31'),
	mois('2026-08-01', '2026-08-31'),
	mois('2026-09-01', '2026-09-30'),
	mois('2026-10-01', '2026-10-31'),
	mois('2026-11-01', '2026-11-30'),
	mois('2026-12-01', '2026-12-31'),
]

/**
 * Le nombre de seaux attendu par étendue — **et l'instrument d'exhaustivité de
 * `EtendueGraphique`** (§ 4 bis du plan, « deux étendues, pas trois »).
 *
 * Un `Record` sur l'union, jamais un tableau écrit à la main : une troisième valeur
 * ajoutée à l'union ferait manquer une clé ici, et ce fichier cesserait de compiler
 * (TS2741) au lieu de tester deux étendues sur trois sans un mot.
 */
const NOMBRE_DE_SEAUX_ATTENDU: Readonly<Record<EtendueGraphique, number>> = {
	troisMois: SEMAINES_DU_26_AOUT.length,
	annee: MOIS_DE_2026.length,
}

/** Les étendues à balayer — dérivées du `Record` ci-dessus, jamais réécrites. */
const ETENDUES = Object.keys(NOMBRE_DE_SEAUX_ATTENDU) as readonly EtendueGraphique[]

/**
 * Les quatre catégories que le rapport rend, **dans son ordre** — demandées à
 * `agregerPeriode` plutôt que recopiées : c'est cet ordre-là que les pans d'une
 * barre doivent suivre, et une cinquième catégorie de travail y entrerait sans
 * qu'on touche à ce fichier.
 */
const CATEGORIES_DU_RAPPORT: readonly CategorieTemps[] = agregerPeriode(
	[],
	MERCREDI_26_AOUT,
).lignes.map((ligne) => ligne.categorie)

function jourVide(jour: JourISO): SourcesJourVentilables {
	return {
		jour,
		cumulesFabricationMs: [],
		autresClos: [],
		plages: [],
		autreImposeMs: null,
		intervalleEnCours: null,
	}
}

function jourDeFabrication(jour: JourISO, dureeMs: number): SourcesJourVentilables {
	return { ...jourVide(jour), cumulesFabricationMs: [dureeMs] }
}

function jourDAutre(jour: JourISO, debut: number, fin: number): SourcesJourVentilables {
	return { ...jourVide(jour), autresClos: [{ debut, fin }] }
}

/**
 * Les jours du jeu de fixtures de l'étendue « 3 mois », placés **exprès** sur les
 * bornes : le tout premier jour de l'étendue, le dernier jour de son premier seau,
 * un jour sans aucune source, le dernier jour de l'étendue, et deux jours juste en
 * dehors (la veille et le lendemain).
 */
const PREMIER_JOUR = jourDeFabrication('2026-06-01', 2 * HEURE_MS)

const DIMANCHE_DU_PREMIER_SEAU = jourDAutre(
	'2026-06-07',
	instantLocal(2026, 5, 7, 9),
	instantLocal(2026, 5, 7, 10, 30),
)

/** Jour sans une seule source — le creux nominal, pas une corruption. */
const JOUR_SANS_RIEN = jourVide('2026-07-01')

/**
 * Le **cas 10** du § 14 point 14, mot pour mot : marché 9 h–12 h puis boutique
 * 12 h–19 h, 4 h de fabrication et 1 h d'« Autre » — 1 h 30 au marché, 3 h 30 à la
 * boutique, total dix heures. Ses pans tombent donc juste, sans reliquat.
 */
const JOURNEE_DE_CAS_10: SourcesJourVentilables = {
	...jourVide('2026-07-15'),
	plages: [
		{ debut: '09:00', fin: '12:00', categorie: 'marche' },
		{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
	],
	cumulesFabricationMs: [4 * HEURE_MS],
	autresClos: [{ debut: instantLocal(2026, 6, 15, 19), fin: instantLocal(2026, 6, 15, 20) }],
}

/**
 * Journée à **trois tiers exacts** : 1 h de fabrication, 1 h d'« Autre », un marché
 * de 9 h à 12 h. L'enveloppe rend trois heures, le reste d'une heure va au seul
 * créneau du jour, et les trois catégories pèsent 33,33 % chacune — le cas où le
 * reliquat de pourcentage existe et où son attribution se voit.
 */
const JOURNEE_AUX_TROIS_TIERS: SourcesJourVentilables = {
	...jourVide('2026-08-24'),
	plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
	cumulesFabricationMs: [HEURE_MS],
	autresClos: [{ debut: instantLocal(2026, 7, 24, 13), fin: instantLocal(2026, 7, 24, 14) }],
}

const DEBUT_DE_L_AUTRE_DU_17 = instantLocal(2026, 7, 17, 9)

/**
 * Journée où **le plus fort reste n'est pas la plus longue durée** : 50 min 24 s de
 * fabrication et 49 min 36 s d'« Autre » sur cent minutes, soit 50,4 % et 49,6 %.
 * Les deux bases entières font 99, et le point qui manque revient à l'« Autre » —
 * la plus **courte** des deux, mais celle dont le reste vaut 0,6 contre 0,4.
 *
 * C'est le seul régime où un reste calculé de travers se voit : partout ailleurs,
 * le plus gros reste appartient déjà à la plus grosse durée, et l'erreur rend le
 * même résultat.
 */
const JOURNEE_AU_RESTE_INVERSE: SourcesJourVentilables = {
	...jourVide('2026-08-17'),
	cumulesFabricationMs: [50 * MINUTE_MS + 24 * SECONDE_MS],
	autresClos: [
		{
			debut: DEBUT_DE_L_AUTRE_DU_17,
			fin: DEBUT_DE_L_AUTRE_DU_17 + 49 * MINUTE_MS + 36 * SECONDE_MS,
		},
	],
}

/** Chronomètre encore en marche depuis 13 h — son écoulé dépend de l'instant reçu. */
const JOURNEE_EN_COURS: SourcesJourVentilables = {
	...jourVide('2026-08-26'),
	intervalleEnCours: { debut: instantLocal(2026, 7, 26, 13), categorie: 'production' },
}

const DERNIER_JOUR = jourDeFabrication('2026-08-30', 45 * MINUTE_MS)

const VEILLE_DE_L_ETENDUE = jourDeFabrication('2026-05-31', 10 * HEURE_MS)
const LENDEMAIN_DE_L_ETENDUE = jourDeFabrication('2026-08-31', 10 * HEURE_MS)

const JOURS_DANS_L_ETENDUE: readonly SourcesJourVentilables[] = [
	PREMIER_JOUR,
	DIMANCHE_DU_PREMIER_SEAU,
	JOUR_SANS_RIEN,
	JOURNEE_DE_CAS_10,
	JOURNEE_AUX_TROIS_TIERS,
	JOURNEE_EN_COURS,
	DERNIER_JOUR,
]

const JOURS_AVEC_LES_DEBORDEMENTS: readonly SourcesJourVentilables[] = [
	VEILLE_DE_L_ETENDUE,
	...JOURS_DANS_L_ETENDUE,
	LENDEMAIN_DE_L_ETENDUE,
]

/** Jeu de l'étendue « Année » : un jour en janvier, un en juin, un le 31 décembre. */
const JOURS_DE_2026: readonly SourcesJourVentilables[] = [
	jourDeFabrication('2026-01-05', 3 * HEURE_MS),
	jourDAutre('2026-06-15', instantLocal(2026, 5, 15, 9), instantLocal(2026, 5, 15, 11)),
	{
		...jourVide('2026-12-31'),
		plages: [{ debut: '09:00', fin: '19:00', categorie: 'boutique' }],
		cumulesFabricationMs: [HEURE_MS],
	},
	jourDeFabrication('2025-12-31', 5 * HEURE_MS),
	jourDeFabrication('2027-01-01', 5 * HEURE_MS),
]

/**
 * Un découpage **à un seul seau** — la semaine du mercredi de référence, telle que
 * `bornesSemaine` la rend. Il isole une journée pour lire ses pans sans que les
 * douze autres semaines n'entrent dans la lecture.
 */
const SEMAINE_ISOLEE_DU_24_AOUT: DecoupageEtendue = {
	debut: '2026-08-24',
	fin: '2026-08-30',
	seaux: [bornesSemaine(MERCREDI_26_AOUT)],
}

function enDateLocale(jour: JourISO): Date {
	return new Date(
		Number(jour.slice(0, 4)),
		Number(jour.slice(5, 7)) - 1,
		Number(jour.slice(8, 10)),
	)
}

/** Le lendemain d'un jour civil, en arithmétique de calendrier. */
function jourSuivant(jour: JourISO): JourISO {
	const date = enDateLocale(jour)
	return cleJour(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime())
}

/** Tous les jours civils de l'étendue, bornes incluses. */
function joursDeLEtendue(decoupage: DecoupageEtendue): readonly JourISO[] {
	const jours: JourISO[] = []
	let jour = decoupage.debut
	while (jour <= decoupage.fin) {
		jours.push(jour)
		jour = jourSuivant(jour)
	}
	return jours
}

function nombreDeSeauxContenant(decoupage: DecoupageEtendue, jour: JourISO): number {
	return decoupage.seaux.filter((bornes) => jour >= bornes.debut && jour <= bornes.fin).length
}

/** Les jours qui tombent dans l'étendue — le filtre du critère #2, écrit à part. */
function joursDeLaPeriode(
	decoupage: DecoupageEtendue,
	jours: readonly SourcesJourVentilables[],
): readonly SourcesJourVentilables[] {
	return jours.filter((jour) => decoupage.debut <= jour.jour && jour.jour <= decoupage.fin)
}

function sommeDesTotaux(seaux: readonly SeauAgrege[]): number {
	return seaux.reduce((somme, seau) => somme + seau.rapport.totalMs, 0)
}

function dureeDe(seau: SeauAgrege, categorie: CategorieTemps): number {
	return seau.rapport.lignes
		.filter((ligne) => ligne.categorie === categorie)
		.reduce((somme, ligne) => somme + ligne.dureeMs, 0)
}

function sommeParCategorie(seaux: readonly SeauAgrege[], categorie: CategorieTemps): number {
	return seaux.reduce((somme, seau) => somme + dureeDe(seau, categorie), 0)
}

describe('decouperEtendue — les deux etendues de la clause du 2026-08-31', () => {
	it('3 mois — treize semaines civiles, la derniere etant celle en cours', () => {
		// Point (a) de la clause, valeurs exactes : treize lundis, treize dimanches,
		// le dernier seau portant la semaine du mercredi reçu.
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)

		expect(decoupage.seaux).toEqual(SEMAINES_DU_26_AOUT)
		expect(decoupage.debut).toBe('2026-06-01')
		expect(decoupage.fin).toBe('2026-08-30')
	})

	it('annee — douze mois civils, du 1er janvier au 31 decembre', () => {
		// Point (b) : la même année civile que le rapport, jamais douze mois
		// glissants — sinon le mot « Année » dirait deux choses selon l'onglet.
		const decoupage = decouperEtendue('annee', MERCREDI_26_AOUT)

		expect(decoupage.seaux).toEqual(MOIS_DE_2026)
		expect(decoupage.debut).toBe('2026-01-01')
		expect(decoupage.fin).toBe('2026-12-31')
	})

	it('le nombre de seaux est celui de la clause, pour les DEUX etendues', () => {
		// L'exhaustivité est portée par le `Record` : une troisième étendue ferait
		// manquer une clé et ce fichier cesserait de compiler.
		for (const etendue of ETENDUES) {
			expect(decouperEtendue(etendue, MERCREDI_26_AOUT).seaux).toHaveLength(
				NOMBRE_DE_SEAUX_ATTENDU[etendue],
			)
		}
	})

	it('la semaine en cours est le dernier seau, du lundi au dimanche', () => {
		// La fenêtre glisse d'une semaine à la fois, jamais d'un jour : les sept
		// jours d'une même semaine rendent le même découpage.
		const lundi = decouperEtendue('troisMois', instantLocal(2026, 7, 24, 0, 0))
		const dimanche = decouperEtendue('troisMois', instantLocal(2026, 7, 30, 23, 59))

		expect(lundi).toEqual(dimanche)
		expect(lundi.seaux.map((bornes) => bornes.fin).slice(-1)).toEqual(['2026-08-30'])
		expect(lundi.fin).toBe('2026-08-30')
	})

	it('une semaine de plus recule la fenetre entiere de sept jours', () => {
		// Le lundi suivant : les deux bornes avancent d'exactement sept jours, et le
		// seau le plus ancien disparaît.
		const suivante = decouperEtendue('troisMois', instantLocal(2026, 7, 31, 10, 30))

		expect(suivante.debut).toBe('2026-06-08')
		expect(suivante.fin).toBe('2026-09-06')
	})

	it('fevrier bissextile — aucune longueur de mois ecrite dans le decoupage', () => {
		// 2028 est bissextile : le seau de février doit finir le 29, sans qu'aucune
		// table de longueurs ni règle bissextile n'existe dans `seaux.ts`.
		const seaux = decouperEtendue('annee', instantLocal(2028, 5, 10)).seaux

		expect(seaux).toContainEqual(mois('2028-02-01', '2028-02-29'))
		expect(seaux.slice(-1)).toEqual([mois('2028-12-01', '2028-12-31')])
	})

	it('changement d heure — arithmetique de calendrier, jamais de millisecondes', () => {
		// Lundi 6 avril 2026, 00 h 30 : la fenêtre remonte au-delà du dernier
		// dimanche de mars. Un recul en `n × 86 400 000` ms ferait perdre une heure
		// aux seaux antérieurs, donc glisser leur jour de 00 h 30 à 23 h 30 la
		// veille — toute la fenêtre décalée d'une semaine, deux fois par an, sous
		// des totaux qui restent plausibles.
		const decoupage = decouperEtendue('troisMois', instantLocal(2026, 3, 6, 0, 30))

		expect(decoupage.debut).toBe('2026-01-12')
		expect(decoupage.fin).toBe('2026-04-12')
		expect(decoupage.seaux.slice(0, 2)).toEqual([
			semaine('2026-01-12', '2026-01-18'),
			semaine('2026-01-19', '2026-01-25'),
		])
	})

	it('ne lit aucune horloge ambiante — seul l instant recu compte', () => {
		// KR-002 : l'horloge est un paramètre. On plante l'horloge système sur une
		// tout autre année ; le découpage ne doit pas bouger d'un jour.
		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2021, 10, 3))
			expect(decouperEtendue('troisMois', MERCREDI_26_AOUT).seaux).toEqual(
				SEMAINES_DU_26_AOUT,
			)
			expect(decouperEtendue('annee', MERCREDI_26_AOUT).seaux).toEqual(MOIS_DE_2026)

			jest.setSystemTime(instantLocal(2030, 0, 1))
			expect(decouperEtendue('troisMois', MERCREDI_26_AOUT).seaux).toEqual(
				SEMAINES_DU_26_AOUT,
			)
			expect(decouperEtendue('annee', MERCREDI_26_AOUT).seaux).toEqual(MOIS_DE_2026)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('decouperEtendue — recouvrement', () => {
	it('seaux contigus, sans trou, couvrant exactement l etendue', () => {
		// Critère #1 : `seaux[0].debut === debut`, chaque seau commence le lendemain
		// du précédent, et le dernier finit sur `fin`.
		for (const etendue of ETENDUES) {
			const decoupage = decouperEtendue(etendue, MERCREDI_26_AOUT)
			const debutsAttendus = [
				decoupage.debut,
				...decoupage.seaux.slice(0, -1).map((bornes) => jourSuivant(bornes.fin)),
			]

			expect(decoupage.seaux.map((bornes) => bornes.debut)).toEqual(debutsAttendus)
			expect(decoupage.seaux.map((bornes) => bornes.fin).slice(-1)).toEqual([decoupage.fin])
		}
	})

	it('un jour de l etendue tombe dans un seau et un seul', () => {
		// Sans recouvrement : une journée comptée deux fois — ou perdue — laisserait
		// un total parfaitement plausible à l'écran.
		for (const etendue of ETENDUES) {
			const decoupage = decouperEtendue(etendue, MERCREDI_26_AOUT)
			const jours = joursDeLEtendue(decoupage)
			const malCouverts = jours.filter(
				(jour) => nombreDeSeauxContenant(decoupage, jour) !== 1,
			)

			expect(malCouverts).toEqual([])
			expect(jours.length).toBeGreaterThan(0)
		}
	})

	it('instant illisible — le decoupage degrade, il ne leve jamais', () => {
		// Un `maintenant()` rendant `NaN` a déjà fait tomber un écran entier
		// (BUG-115). Ici les deux fonctions rendent leur forme habituelle — le bon
		// nombre de seaux, des bornes illisibles, aucun jour retenu, zéro partout et
		// jamais `NaN` — sans jamais lever. Les FORMATEURS d'axe, eux, lèvent sur de
		// telles bornes : c'est à l'appelant de dégrader avant de les appeler.
		for (const etendue of ETENDUES) {
			const decoupage = decouperEtendue(etendue, Number.NaN)
			const seaux = agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, Number.NaN)

			expect(decoupage.seaux).toHaveLength(NOMBRE_DE_SEAUX_ATTENDU[etendue])
			expect(sommeDesTotaux(seaux)).toBe(0)
			expect(seaux.filter((seau) => Number.isNaN(seau.hauteurRelative))).toEqual([])
		}
	})

	it('la veille et le lendemain de l etendue ne sont dans aucun seau', () => {
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)

		expect(nombreDeSeauxContenant(decoupage, '2026-05-31')).toBe(0)
		expect(nombreDeSeauxContenant(decoupage, '2026-08-31')).toBe(0)
	})
})

describe('agregerSeaux — invariant de total', () => {
	it('la somme des seaux est le total NON buckete de l etendue, a la milliseconde', () => {
		// Critère #2, CA-STA-5 et KR-071 : les deux chemins sont indépendants — les
		// seaux passent par treize (ou douze) appels à `agregerPeriode`, le témoin
		// par un seul sur la période entière. `toBe`, jamais `toBeCloseTo` : un
		// comparateur approché rendrait ce test incapable de voir le seul défaut
		// qu'il existe pour voir.
		const jeux: readonly (readonly [EtendueGraphique, readonly SourcesJourVentilables[]])[] = [
			['troisMois', JOURS_AVEC_LES_DEBORDEMENTS],
			['annee', JOURS_DE_2026],
		]

		for (const [etendue, jours] of jeux) {
			const decoupage = decouperEtendue(etendue, MERCREDI_26_AOUT)
			const seaux = agregerSeaux(decoupage, jours, MERCREDI_26_AOUT)
			const temoin = agregerPeriode(joursDeLaPeriode(decoupage, jours), MERCREDI_26_AOUT)

			expect(sommeDesTotaux(seaux)).toBe(temoin.totalMs)
			expect(temoin.totalMs).toBeGreaterThan(0)
		}
	})

	it('la meme egalite tient sur CHACUNE des quatre categories de temps', () => {
		// Critère #3 : un seau qui rangerait une journée sous la mauvaise catégorie
		// laisserait le total juste et la barre fausse.
		for (const [etendue, jours] of [
			['troisMois', JOURS_AVEC_LES_DEBORDEMENTS],
			['annee', JOURS_DE_2026],
		] as const) {
			const decoupage = decouperEtendue(etendue, MERCREDI_26_AOUT)
			const seaux = agregerSeaux(decoupage, jours, MERCREDI_26_AOUT)
			const temoin = agregerPeriode(joursDeLaPeriode(decoupage, jours), MERCREDI_26_AOUT)

			for (const categorie of CATEGORIES_DU_RAPPORT) {
				const attendu = temoin.lignes
					.filter((ligne) => ligne.categorie === categorie)
					.reduce((somme, ligne) => somme + ligne.dureeMs, 0)

				expect(sommeParCategorie(seaux, categorie)).toBe(attendu)
			}
		}
	})

	it('les quatre categories du rapport sont celles du registre, dans son ordre', () => {
		// L'ordre des pans est celui-là, et c'est aussi lui qui tranche les égalités
		// de reliquat (KR-073) : le figer ici, c'est figer l'empilement des barres.
		expect(CATEGORIES_DU_RAPPORT).toEqual(
			CATEGORIES_RAPPORT.filter((categorie) => categorie !== 'vacances'),
		)
	})

	it('un jour hors de l etendue ne compte dans aucun seau', () => {
		// Les deux débordements portent dix heures chacun : s'ils entraient quelque
		// part, ils y seraient les plus gros seaux de l'étendue.
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)
		const avec = agregerSeaux(decoupage, JOURS_AVEC_LES_DEBORDEMENTS, MERCREDI_26_AOUT)
		const sans = agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)

		expect(sommeDesTotaux(avec)).toBe(sommeDesTotaux(sans))
		expect(avec.map((seau) => seau.rapport.totalMs)).toEqual(
			sans.map((seau) => seau.rapport.totalMs),
		)
	})

	it('rien que des jours hors etendue — tous les seaux a zero, aucune barre', () => {
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)
		const seaux = agregerSeaux(
			decoupage,
			[VEILLE_DE_L_ETENDUE, LENDEMAIN_DE_L_ETENDUE],
			MERCREDI_26_AOUT,
		)

		expect(sommeDesTotaux(seaux)).toBe(0)
		expect(seaux.map((seau) => seau.hauteurRelative)).toEqual(seaux.map(() => 0))
	})

	it('chaque seau porte exactement les jours de ses bornes', () => {
		// Valeurs exactes du dernier seau (lundi 24 → dimanche 30 août) : la journée
		// aux trois tiers (3 h), le chronomètre en cours depuis 13 h lu à 14 h (1 h)
		// et les 45 min du dimanche — 4 h 45 en tout, réparties 2 h 45 de
		// production, 1 h d'« Autre », 1 h de marché.
		const seaux = agregerSeaux(
			decouperEtendue('troisMois', MERCREDI_26_AOUT),
			JOURS_AVEC_LES_DEBORDEMENTS,
			MERCREDI_26_AOUT,
		)
		const dernier = seaux[seaux.length - 1]

		expect(dernier?.bornes).toEqual(semaine('2026-08-24', '2026-08-30'))
		expect(dernier?.rapport.totalMs).toBe(4 * HEURE_MS + 45 * MINUTE_MS)
		expect(dernier && dureeDe(dernier, 'production')).toBe(2 * HEURE_MS + 45 * MINUTE_MS)
		expect(dernier && dureeDe(dernier, 'autre')).toBe(HEURE_MS)
		expect(dernier && dureeDe(dernier, 'marche')).toBe(HEURE_MS)
		expect(dernier && dureeDe(dernier, 'boutique')).toBe(0)
	})

	it('les seaux sortent dans l ordre du decoupage', () => {
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)
		const seaux = agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)

		expect(seaux.map((seau) => seau.bornes)).toEqual(decoupage.seaux)
	})
})

describe('agregerSeaux — hauteur relative', () => {
	it('part du seau le plus haut, entre 0 et 1', () => {
		// Le seau du cas 10 porte dix heures et devient la référence : le premier
		// seau (2 h + 1 h 30) vaut 0,35, le dernier (4 h 45) vaut 0,475.
		const seaux = agregerSeaux(
			decouperEtendue('troisMois', MERCREDI_26_AOUT),
			JOURS_AVEC_LES_DEBORDEMENTS,
			MERCREDI_26_AOUT,
		)
		const hauteurs = seaux.map((seau) => seau.hauteurRelative)

		expect(Math.max(...hauteurs)).toBe(1)
		expect(hauteurs[0]).toBe(0.35)
		expect(hauteurs[6]).toBe(1)
		expect(hauteurs[hauteurs.length - 1]).toBe(0.475)
		expect(hauteurs.filter((hauteur) => hauteur < 0 || hauteur > 1)).toEqual([])
	})

	it('un seau vide dans une etendue peuplee vaut zero', () => {
		const seaux = agregerSeaux(
			decouperEtendue('troisMois', MERCREDI_26_AOUT),
			JOURS_DANS_L_ETENDUE,
			MERCREDI_26_AOUT,
		)

		expect(seaux[1]?.rapport.totalMs).toBe(0)
		expect(seaux[1]?.hauteurRelative).toBe(0)
	})

	it('etendue entierement vide — zero partout, jamais NaN', () => {
		// `0 / 0` peindrait des barres de hauteur indéfinie sur le premier écran
		// d'une nouvelle utilisatrice.
		const seaux = agregerSeaux(decouperEtendue('annee', MERCREDI_26_AOUT), [], MERCREDI_26_AOUT)

		expect(seaux).toHaveLength(NOMBRE_DE_SEAUX_ATTENDU.annee)
		expect(seaux.map((seau) => seau.hauteurRelative)).toEqual(seaux.map(() => 0))
		expect(seaux.filter((seau) => Number.isNaN(seau.hauteurRelative))).toEqual([])
	})

	it('decoupage sans aucun seau — aucune barre, aucune division', () => {
		const vide: DecoupageEtendue = { debut: '2026-08-24', fin: '2026-08-30', seaux: [] }

		expect(agregerSeaux(vide, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)).toEqual([])
	})

	it('etendue d un seul seau — il est sa propre reference', () => {
		const seaux = agregerSeaux(
			SEMAINE_ISOLEE_DU_24_AOUT,
			JOURS_DANS_L_ETENDUE,
			MERCREDI_26_AOUT,
		)

		expect(seaux).toHaveLength(1)
		expect(seaux[0]?.rapport.totalMs).toBe(4 * HEURE_MS + 45 * MINUTE_MS)
		expect(seaux[0]?.hauteurRelative).toBe(1)
	})
})

describe('agregerSeaux — segments', () => {
	it('quatre pans, dans l ordre du registre, sur chaque seau', () => {
		for (const etendue of ETENDUES) {
			const seaux = agregerSeaux(
				decouperEtendue(etendue, MERCREDI_26_AOUT),
				JOURS_AVEC_LES_DEBORDEMENTS,
				MERCREDI_26_AOUT,
			)

			for (const seau of seaux) {
				expect(seau.segments.map((segment) => segment.categorie)).toEqual(
					CATEGORIES_DU_RAPPORT,
				)
			}
		}
	})

	it('pourcentages entiers, somme exactement 100 des que le seau porte du temps', () => {
		// Critère #4 : sans reliquat, la somme vaudrait 97, 98 ou 99 selon la
		// journée, et la barre serait tronquée d'un liseré que rien ne relierait à
		// un arrondi.
		const seaux = agregerSeaux(
			decouperEtendue('troisMois', MERCREDI_26_AOUT),
			JOURS_AVEC_LES_DEBORDEMENTS,
			MERCREDI_26_AOUT,
		)
		const peuples = seaux.filter((seau) => seau.rapport.totalMs > 0)

		expect(peuples.length).toBeGreaterThan(0)
		for (const seau of peuples) {
			const pourcentages = seau.segments.map((segment) => segment.pourcentage)

			expect(pourcentages.filter((valeur) => !Number.isInteger(valeur))).toEqual([])
			expect(pourcentages.reduce((somme, valeur) => somme + valeur, 0)).toBe(100)
		}
	})

	it('cas 10 — 40 production, 10 autre, 15 marche, 35 boutique, sans reliquat', () => {
		// Les quatre parts tombent juste : 4 h, 1 h, 1 h 30 et 3 h 30 sur dix
		// heures. Aucun point de reliquat n'est distribué ici.
		const seaux = agregerSeaux(
			decouperEtendue('troisMois', MERCREDI_26_AOUT),
			JOURS_DANS_L_ETENDUE,
			MERCREDI_26_AOUT,
		)

		expect(seaux[6]?.segments.map((segment) => segment.pourcentage)).toEqual([40, 10, 15, 35])
	})

	it('egalite de reliquat tranchee par l index dans CATEGORIES_RAPPORT', () => {
		// Trois tiers exacts : 33 + 33 + 33 = 99, un point à placer, trois
		// prétendants à reste rigoureusement égal (KR-073). Il revient à
		// `production`, premier du registre — jamais à `marche`, jamais au hasard du
		// tri du moteur.
		const seaux = agregerSeaux(
			SEMAINE_ISOLEE_DU_24_AOUT,
			[JOURNEE_AUX_TROIS_TIERS],
			MERCREDI_26_AOUT,
		)

		expect(seaux[0]?.rapport.totalMs).toBe(3 * HEURE_MS)
		expect(seaux[0]?.segments).toEqual([
			{ categorie: 'production', pourcentage: 34 },
			{ categorie: 'autre', pourcentage: 33 },
			{ categorie: 'marche', pourcentage: 33 },
			{ categorie: 'boutique', pourcentage: 0 },
		])
	})

	it('le point de reliquat va au plus fort RESTE, pas a la plus longue duree', () => {
		// 50,4 % de production et 49,6 % d'« Autre » : les bases entières font 99, et
		// le point qui manque revient à l'« Autre », dont le reste (0,6) est le plus
		// fort bien qu'elle soit la plus COURTE des deux. Un reste calculé de travers
		// — ou un classement sur la durée — donnerait 51 / 49 : même somme de 100,
		// une barre fausse, et aucun test de forme ne rougirait.
		const seaux = agregerSeaux(
			{
				debut: '2026-08-17',
				fin: '2026-08-23',
				seaux: [semaine('2026-08-17', '2026-08-23')],
			},
			[JOURNEE_AU_RESTE_INVERSE],
			MERCREDI_26_AOUT,
		)

		expect(seaux[0]?.rapport.totalMs).toBe(100 * MINUTE_MS)
		expect(seaux[0]?.segments).toEqual([
			{ categorie: 'production', pourcentage: 50 },
			{ categorie: 'autre', pourcentage: 50 },
			{ categorie: 'marche', pourcentage: 0 },
			{ categorie: 'boutique', pourcentage: 0 },
		])
	})

	it('seau vide — quatre pans a zero, jamais NaN', () => {
		const seaux = agregerSeaux(
			decouperEtendue('annee', MERCREDI_26_AOUT),
			JOURS_DE_2026,
			MERCREDI_26_AOUT,
		)
		const fevrier = seaux[1]

		expect(fevrier?.bornes).toEqual(mois('2026-02-01', '2026-02-28'))
		expect(fevrier?.rapport.totalMs).toBe(0)
		expect(fevrier?.segments).toEqual(
			CATEGORIES_DU_RAPPORT.map((categorie) => ({ categorie, pourcentage: 0 })),
		)
	})
})

describe('agregerSeaux — horloge injectee', () => {
	it('l instant recu entre dans le calcul du chronometre en cours', () => {
		// KR-002 : le seul intervalle encore ouvert du jeu a démarré à 13 h. Lu à
		// 14 h il vaut une heure, lu à 15 h deux — et rien d'autre ne bouge.
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)
		const aQuatorzeHeures = agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)
		const aQuinzeHeures = agregerSeaux(
			decoupage,
			JOURS_DANS_L_ETENDUE,
			instantLocal(2026, 7, 26, 15),
		)

		expect(sommeDesTotaux(aQuinzeHeures) - sommeDesTotaux(aQuatorzeHeures)).toBe(HEURE_MS)
	})

	it('ne lit aucune horloge ambiante — l horloge systeme ne change rien', () => {
		const decoupage = decouperEtendue('troisMois', MERCREDI_26_AOUT)
		const attendu = agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)

		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2030, 0, 1))
			expect(agregerSeaux(decoupage, JOURS_DANS_L_ETENDUE, MERCREDI_26_AOUT)).toEqual(attendu)
		} finally {
			jest.useRealTimers()
		}
	})
})
