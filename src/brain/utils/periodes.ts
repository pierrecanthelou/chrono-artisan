/**
 * Bornes des trois périodes de statistiques — semaine, mois, année — et leur
 * intitulé.
 *
 * Fonctions **pures**, horloge en paramètre : chacune reçoit son instant, aucune ne
 * lit l'horloge ambiante (KR-002, règle ESLint `REGLES_HORLOGE_AMBIANTE`). C'est ce
 * qui rend une borne de mois assertable sans attendre le 1er — et sans quoi tout ce
 * qui s'appuie dessus serait intestable.
 *
 * Fichier de **calcul** au sens de `docs/WORKFLOW.md` § Score de mutation
 * (troisième catégorie nommée : les bornes de journée / semaine / mois), entré dans
 * `mutate` au commit de sa création (KR-043) ; l'itération 3 l'étend sans toucher
 * `stryker.config.json`, qui le nomme déjà.
 *
 * Il ne porte **aucun registre de données** — pas de `Stryker disable`, pas
 * d'entrée de table dorée. Les deux tables de mois qu'il faudrait pour écrire un
 * intitulé vivent dans `jourMois.ts` et lui sont demandées : en réécrire une ici
 * ferait deux registres de mois divergents, et le second serait muté sans que rien
 * n'y soit mesuré (plan `statistiques-it2` § 5, lot 1 ; frontière reconduite au
 * désaccord nº 6 du plan `statistiques-it3`).
 */
import { formaterIntervalleJoursPhrase, formaterMoisAnneeCapitalise } from './jourMois'
import { cleJour, type JourISO } from './temps'

/**
 * Les trois périodes que le rapport sait lire — CA-STA-2, « le rapport se filtre
 * par Semaine, Mois ou Année ».
 *
 * Un **type**, pas un registre : ces trois valeurs ne sont ni un barème ni une
 * table de libellés, elles nomment les trois branches de `bornesPeriode`. Rien
 * n'entre donc en table dorée (plan `statistiques-it3` § 2).
 */
export type TypePeriode = 'semaine' | 'mois' | 'annee'

/**
 * Une période, par ses deux jours civils extrêmes — **bornes incluses** — et par
 * son type.
 *
 * Deux `JourISO` et non deux instants : la période se compare à des clés de
 * persistance (`journee/<jour>/…`, `autre/<jour>/…`, `creneau/<jour>/…`), qui
 * portent toutes un jour civil. Passer par des instants obligerait chaque appelant
 * à refaire la conversion, donc à réintroduire fuseau et heure d'été dans une
 * comparaison qui n'en a aucun besoin.
 *
 * « Bornes incluses » est le contrat, pas une convention d'implémentation : le
 * jour `fin` appartient à la période. Un appelant qui filtrerait `< fin` perdrait
 * le dimanche entier.
 *
 * `periode` **voyage avec les bornes** depuis l'itération 3 : c'est ce qui garde
 * `intitulePeriode` à une seule arité et empêche l'appelant de remapper lui-même un
 * type vers une forme d'intitulé. Sans lui, « Août 2026 » et « Semaine du 1 au 31
 * août 2026 » seraient deux lectures indiscernables des mêmes deux jours.
 */
export type BornesPeriode = {
	readonly debut: JourISO
	readonly fin: JourISO
	readonly periode: TypePeriode
}

/** Sept jours dans une semaine — nommé, jamais nu. */
const JOURS_PAR_SEMAINE = 7

/**
 * Rang du lundi dans `Date.prototype.getDay()`, dont l'origine est le **dimanche**
 * (0 = dimanche, 1 = lundi, … 6 = samedi). C'est ce décalage-là, et lui seul, qui
 * sépare la convention du langage de la semaine civile française.
 */
const RANG_LUNDI_DANS_GET_DAY = 1

/** Quantième du premier jour de tout mois civil — le 1er. */
const PREMIER_QUANTIEME_DU_MOIS = 1

/** Rang de janvier dans `Date.prototype.getMonth()`, indexé à zéro. */
const RANG_JANVIER = 0

/** Rang de décembre dans `Date.prototype.getMonth()`, indexé à zéro. */
const RANG_DECEMBRE = 11

/**
 * Un cran d'avance dans l'index de mois de `Date`. Sert au seul idiome de fin de
 * mois retenu ici : **la veille du premier du mois suivant**. `new Date(annee, 12,
 * …)` se normalise en janvier de l'année suivante, ce qui rend le cas de décembre
 * gratuit, et le quantième `1 − 1 = 0` d'un mois désigne le dernier jour du mois
 * précédent — 28, 29, 30 ou 31 sans qu'aucune longueur de mois ne soit écrite ici.
 */
const UN_MOIS = 1

/** Un cran de recul dans le quantième — voir `UN_MOIS`. */
const UN_JOUR = 1

/** Nombre de chiffres du millésime en tête d'un jour civil `AAAA-MM-JJ`. */
const LONGUEUR_MILLESIME = 4

/**
 * Le lundi et le dimanche de la semaine **civile** de cet instant, bornes incluses.
 *
 * Source de la règle : `docs/Atelier - critères d'acceptance.md`, § 7
 * « Statistiques », clause sous la table CA-STA (paragraphe « CA-STA-2 — la
 * "semaine" est la semaine CIVILE, du lundi au dimanche, bornes comprises »),
 * tranchée avec l'utilisatrice le 2026-08-28. Ce fichier la **lit** ; il ne la
 * déduit pas et ne la réécrit pas.
 *
 * L'alternative écartée est écrite dans la même clause : une fenêtre **glissante**
 * de sept jours finissant aujourd'hui rendrait le total incomparable d'un jour à
 * l'autre, et « Semaine du … au … » cesserait de désigner une période stable. Une
 * journée n'appartient donc qu'à une seule semaine, et deux semaines consécutives
 * ne partagent aucun jour.
 *
 * **Arithmétique de calendrier, jamais d'arithmétique de millisecondes** : le lundi
 * se calcule en retirant des jours au *quantième*, et `new Date(annee, mois, jour)`
 * normalise le débordement de mois et d'année. Retrancher `n × 86 400 000` ms à un
 * instant donnerait un jour faux à chaque changement d'heure — l'écart d'une heure
 * suffit dès que l'instant tombe dans la première heure de la journée, et le
 * symptôme (un rapport décalé d'un jour, deux fois par an) est exactement le genre
 * de défaut qu'aucun test de forme ne voit.
 *
 * `new Date(instant)` est une conversion pure d'un horodatage déjà injecté, pas une
 * lecture d'horloge : c'est le même argument que `cleJour`, et c'est pourquoi la
 * règle ESLint ne vise que la forme sans argument, `new Date()`.
 */
export function bornesSemaine(instant: number): BornesPeriode {
	const date = new Date(instant)

	// `getDay()` compte à partir du dimanche : ramené au lundi, le reste modulo 7
	// donne le nombre de jours à remonter, 0 un lundi et 6 un dimanche. Le
	// `+ JOURS_PAR_SEMAINE` évite le reste négatif d'un dimanche (0 − 1).
	const reculJusquAuLundi =
		(date.getDay() - RANG_LUNDI_DANS_GET_DAY + JOURS_PAR_SEMAINE) % JOURS_PAR_SEMAINE

	const annee = date.getFullYear()
	const moisIndexeZero = date.getMonth()
	const quantiemeDuLundi = date.getDate() - reculJusquAuLundi

	return {
		debut: cleJour(new Date(annee, moisIndexeZero, quantiemeDuLundi).getTime()),
		fin: cleJour(
			new Date(annee, moisIndexeZero, quantiemeDuLundi + JOURS_PAR_SEMAINE - 1).getTime(),
		),
		periode: 'semaine',
	}
}

/**
 * Le premier et le dernier jour du mois **civil** de cet instant, bornes incluses.
 *
 * Source de la règle : `docs/Atelier - critères d'acceptance.md`, § 7
 * « Statistiques », clause « CA-STA-2 — le "mois" et l'"année" sont CIVILS, et
 * l'intitulé élide le mois répété », point *(a)* — « le **mois** court du **1er au
 * dernier jour du mois calendaire**, les deux bornes incluses » —, tranchée avec
 * l'utilisatrice le 2026-08-29. L'alternative écartée y est écrite : une fenêtre
 * **glissante** de trente jours rendrait le total incomparable d'une lecture à
 * l'autre, aucun mois ne se figerait jamais, et « Août 2026 » cesserait de désigner
 * une période stable.
 *
 * **Aucune longueur de mois n'est écrite ici** — ni 28, ni 29, ni 30, ni 31, ni une
 * règle d'année bissextile : le dernier jour est la **veille du premier du mois
 * suivant**, que `new Date` normalise. Une table de longueurs serait un registre de
 * plus à épingler, et la règle bissextile s'y écrirait faux une fois sur quatre
 * cents.
 */
export function bornesMois(instant: number): BornesPeriode {
	const date = new Date(instant)
	const annee = date.getFullYear()
	const moisIndexeZero = date.getMonth()

	return {
		debut: cleJour(new Date(annee, moisIndexeZero, PREMIER_QUANTIEME_DU_MOIS).getTime()),
		fin: cleJour(
			new Date(
				annee,
				moisIndexeZero + UN_MOIS,
				PREMIER_QUANTIEME_DU_MOIS - UN_JOUR,
			).getTime(),
		),
		periode: 'mois',
	}
}

/**
 * Le 1er janvier et le 31 décembre de l'année **civile** de cet instant, bornes
 * incluses.
 *
 * Source de la règle : même clause du § 7, point *(b)* — « l'**année** court du
 * **1er janvier au 31 décembre**, les deux bornes incluses ». L'alternative écartée
 * y est écrite, et son motif est propre à l'année : une fenêtre de douze mois
 * glissants rendrait le total incomparable d'une lecture à l'autre, et **l'année
 * civile est la seule qui corresponde à l'exercice sur lequel l’artisane compte**.
 *
 * Même idiome de fin que `bornesMois` — la veille du premier janvier de l'année
 * suivante, obtenue en passant le rang de décembre d'un cran. `new Date(annee, 12,
 * 0)` se normalise en 31 décembre de `annee` : le franchissement d'année est porté
 * par `Date`, jamais par une addition écrite ici.
 */
export function bornesAnnee(instant: number): BornesPeriode {
	const annee = new Date(instant).getFullYear()

	return {
		debut: cleJour(new Date(annee, RANG_JANVIER, PREMIER_QUANTIEME_DU_MOIS).getTime()),
		fin: cleJour(
			new Date(annee, RANG_DECEMBRE + UN_MOIS, PREMIER_QUANTIEME_DU_MOIS - UN_JOUR).getTime(),
		),
		periode: 'annee',
	}
}

/**
 * Les bornes de la période demandée, autour de cet instant.
 *
 * **C'est ici, et nulle part ailleurs, que le type de période se traduit en
 * fonction** : un appelant qui referait la correspondance chez lui — un `switch`
 * dans un hook, une table dans un composant — poserait un second aiguillage, qui
 * divergerait du premier le jour où une quatrième période arriverait et qui serait
 * hors du périmètre muté (KR-043).
 *
 * L'exhaustivité est tenue par le compilateur : le `switch` couvre `TypePeriode` en
 * entier, et il suffit d'y ajouter une valeur pour que TypeScript refuse la
 * fonction, faute de `return` final.
 */
export function bornesPeriode(periode: TypePeriode, instant: number): BornesPeriode {
	switch (periode) {
		case 'semaine':
			return bornesSemaine(instant)
		case 'mois':
			return bornesMois(instant)
		case 'annee':
			return bornesAnnee(instant)
	}
}

/**
 * Le millésime d'une borne — les quatre chiffres de tête de `AAAA-MM-JJ`, tels
 * qu'écrits dans la clé.
 *
 * **Le seul morceau de jour civil que ce fichier lit lui-même**, et c'est délibéré
 * (désaccord nº 6 du plan `statistiques-it3`) : la frontière défendue par
 * `jourMois.ts` est celle des **noms de mois**, pas celle des nombres, et un
 * quatrième export n'y serait qu'un préfixe de quatre chiffres à un seul appelant.
 *
 * La garde reste, elle : une borne mal formée **lève** plutôt que d'afficher
 * « Année 24-0 ». C'est la même exigence que sur les deux autres branches de
 * `intitulePeriode`, où elle vient de `decomposerJourCivil` — une référence pendante
 * se voit, elle ne s'absorbe pas en silence.
 */
function millesimeDeLaBorne(jourIso: JourISO): number {
	const prefixe = jourIso.slice(0, LONGUEUR_MILLESIME)
	const millesime = Number(prefixe)

	if (prefixe.length !== LONGUEUR_MILLESIME || !Number.isInteger(millesime)) {
		throw new Error(`intitulePeriode — jour mal formé « ${jourIso} » (attendu AAAA-MM-JJ)`)
	}

	return millesime
}

/**
 * L'intitulé de la période, tel qu'il s'écrit au-dessus du total — « Semaine du 24
 * au 30 août 2026 », « Août 2026 », « Année 2026 ».
 *
 * Source des trois formes : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — le "mois" et l'"année" sont CIVILS, et l'intitulé élide le mois
 * répété », point *(c)*, tranchée avec l'utilisatrice le 2026-08-29. Le canonique
 * affiche « Juillet 2026 » et « Année 2026 » en **donnée factice** (KR-013) : il
 * fait foi sur le rendu, jamais sur la valeur.
 *
 * **Arité inchangée** : la forme se choisit sur `bornes.periode`, que
 * `bornesPeriode` a posé. Prendre un second argument de type ferait deux sources
 * pour la même information, et un appelant pourrait alors intituler « Août 2026 »
 * une semaine.
 *
 * **L'élision du mois répété** appartient à `formaterIntervalleJoursPhrase`
 * (`jourMois.ts`) : elle remplace la forme unique de l'itération 2, où les deux mois
 * s'écrivaient toujours et où l'élision était explicitement reportée ici (désaccord
 * nº 14 de `statistiques-it2`).
 *
 * Le **millésime** ne vient d'aucune horloge : il est lu dans la clé de la borne de
 * **fin**, pour les trois formes. Une semaine à cheval sur deux années porte donc
 * l'année de son dimanche.
 */
export function intitulePeriode(bornes: BornesPeriode): string {
	switch (bornes.periode) {
		case 'semaine':
			return `Semaine du ${formaterIntervalleJoursPhrase(bornes.debut, bornes.fin)}`
		case 'mois':
			return formaterMoisAnneeCapitalise(bornes.fin)
		case 'annee':
			return `Année ${millesimeDeLaBorne(bornes.fin)}`
	}
}
