import type { JourISO } from '../../../brain/utils/temps'

/**
 * Libellé de date de l'en-tête de l'Accueil — « Mardi 4 août ».
 *
 * Feature-locale et non `brain/utils/` : un seul consommateur à ce jour
 * (`BlocCumulJour`). Elle remontera au premier écran d'une AUTRE feature qui en
 * aura besoin, pas avant (règle actée aux `resolved_decisions` de l'itération 1).
 *
 * Registre de **libellés**, pas d'arithmétique métier : hors du périmètre du
 * score de mutation (rentabilité, agrégation de temps, bornes de période —
 * docs/WORKFLOW.md § Score de mutation ; arbitrage nº 10 du plan d'itération 6).
 * Les noms français sont donc épinglés par leurs tests unitaires nommés, sans
 * dispositif `Stryker disable` ni entrée de table dorée.
 */

/**
 * Indexés sur `Date.getDay()` — **dimanche en tête**, c'est la convention de
 * JavaScript, pas un choix de présentation. Une seule majuscule initiale : le
 * libellé ouvre la ligne, il ne crie pas.
 */
const JOURS_SEMAINE: readonly string[] = [
	'Dimanche',
	'Lundi',
	'Mardi',
	'Mercredi',
	'Jeudi',
	'Vendredi',
	'Samedi',
]

/** Indexés sur `Date.getMonth()` — janvier vaut 0. En toutes lettres, minuscules. */
const MOIS: readonly string[] = [
	'janvier',
	'février',
	'mars',
	'avril',
	'mai',
	'juin',
	'juillet',
	'août',
	'septembre',
	'octobre',
	'novembre',
	'décembre',
]

/** Forme d'un jour civil, exactement celle que produit `cleJour` : `AAAA-MM-JJ`. */
const FORME_JOUR_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * « Mardi 4 août » — jour de semaine, quantième **sans zéro initial**, mois en
 * toutes lettres. Jamais d'année, jamais de virgule, jamais de « de » (contrat de
 * design, plan d'itération 6 § 3).
 *
 * La date se construit **par composants numériques** (`new Date(annee, mois - 1,
 * quantieme)`), donc en heure locale. Jamais `new Date('2026-08-04')` : la forme
 * ISO seule est parsée en **UTC** par la spécification du langage, ce qui décale
 * l'affichage d'un jour entier dans tout fuseau à l'ouest de Greenwich — la date
 * de l'en-tête montrerait alors la veille du cumul affiché juste en dessous.
 *
 * Une clé mal formée ou hors calendrier lève : c'est une donnée corrompue, pas une
 * valeur à afficher de travers. La référence pendante se voit, elle ne s'absorbe
 * pas en silence.
 */
export function formaterDateCourte(jour: JourISO): string {
	const trouve = FORME_JOUR_ISO.exec(jour)
	if (trouve === null) {
		throw new Error(`formaterDateCourte — jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`)
	}
	const annee = Number(trouve[1])
	const mois = Number(trouve[2])
	const quantieme = Number(trouve[3])

	const date = new Date(annee, mois - 1, quantieme)
	// `new Date(aa, …)` mappe une année à deux chiffres sur 19xx : la remettre
	// explicitement rend la fonction juste sur toute la plage que `cleJour` peut
	// écrire (année complétée sur quatre chiffres, `0999` compris).
	date.setFullYear(annee)

	if (date.getMonth() !== mois - 1 || date.getDate() !== quantieme) {
		// Un « 2026-02-31 » se replierait sur le 3 mars sans un mot : le libellé
		// dirait alors une date que personne n'a écrite.
		throw new Error(`formaterDateCourte — jour inexistant au calendrier « ${jour} »`)
	}

	const nomJour = JOURS_SEMAINE[date.getDay()]
	const nomMois = MOIS[mois - 1]
	if (nomJour === undefined || nomMois === undefined) {
		throw new Error(`formaterDateCourte — mois hors barème « ${jour} »`)
	}

	return `${nomJour} ${quantieme} ${nomMois}`
}
