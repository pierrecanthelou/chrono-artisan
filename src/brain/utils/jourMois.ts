import type { JourISO } from './temps'

/**
 * Date courte de la colonne gauche d'une ligne de liste — « 4 » / « AOÛ ».
 * Source : `.claude/raffinage/production-it1.plan.md` §3.C.
 *
 * **Promue en `brain/utils/` à l'itération 1 de `creneaux`, corps inchangé** :
 * seuls ce chemin et cet en-tête ont bougé. Le fichier d'origine
 * (`features/production/utils/jourMois.ts`) déclarait lui-même sa condition de
 * promotion — « elle remontera au premier écran d'une AUTRE feature qui en aura
 * besoin, pas avant » — et cette autre feature est `creneaux`, dont la ligne de
 * liste porte la même colonne de 34 px (canonique l.421). Une règle dont le
 * déclencheur ne se déclenche jamais est un ornement.
 *
 * Preuve d'iso-comportement : `features/production/tests/LigneSeance.test.tsx`
 * reste vert **sans qu'une seule assertion bouge**, et `brain/tests/jourMois.test.ts`
 * reprend les assertions du fichier déplacé à l'identique.
 *
 * `chronometre/utils/dateCourte.ts` reste **strictement intact** : graphie
 * délibérément différente — celle-là rend une phrase complète (« Mardi 4 août »),
 * celle-ci rend deux fragments séparés (quantième, mois abrégé) pour une colonne à
 * deux lignes. Les fusionner ferait de l'une une réécriture de l'autre au premier
 * changement de format.
 *
 * Registre de **libellés**, pas d'arithmétique métier : hors du périmètre du score
 * de mutation (rentabilité, agrégation de temps, bornes de période —
 * docs/WORKFLOW.md § Score de mutation). Épinglé par ses tests unitaires nommés,
 * sans dispositif `Stryker disable` ni entrée de table dorée.
 *
 * **Cinq sorties depuis l'itération 3 de `statistiques`**, une garde commune :
 * `formaterJourMois` pour la colonne de 34 px (« 4 » / « AOÛ »),
 * `formaterJourMoisPhrase` pour la prose (« 4 août »),
 * `formaterJourMoisAnneePhrase` pour la prose **millésimée** (« 30 août 2026 »),
 * `formaterMoisAnneeCapitalise` pour l'intitulé d'un mois (« Août 2026 »),
 * `formaterIntervalleJoursPhrase` pour un intervalle de deux jours, mois **élidé**
 * quand il est le même (« 24 au 30 août 2026 » / « 31 août au 6 septembre 2026 »).
 * Deux tables de libellés distinctes, dont aucune ne dérive de l'autre, et **aucune
 * des quatre sorties suivantes n'en ajoute une** : elles rendent l'année que la
 * garde lisait déjà, et la capitale initiale est une casse, pas un registre.
 *
 * **Sixième sortie à l'itération 1 de `autre`** (revue tech-lead, majeur nº 2) :
 * `formaterJourAbrege` (« lun. 3 août »), promue depuis une quatrième rédaction
 * verbatim du même calcul dans `EcranTempsAutre.tsx` (feature `autre`) et
 * `BlocJournees.tsx` (feature `cloture`) — les deux important désormais d'ici.
 * Elle ajoute **deux** tables propres (jours de semaine abrégés, mois abrégés
 * bas de casse **avec point**) : ni l'une ni l'autre ne dérive de
 * `MOIS_ABREGES` (majuscules sans point, pour la colonne de 34 px) ni de
 * `MOIS_EN_TOUTES_LETTRES` (mois complets, pour la prose) — ce fichier tient
 * déjà deux tables de mois distinctes par doctrine, une troisième au même
 * régime n'est pas une fusion à faire.
 */

/**
 * Indexés sur le mois civil (`AAAA-MM-JJ`, mois 1 à 12) — trois lettres exactement,
 * majuscules, prises sur le nom complet du mois en français (« août » → « AOÛ »).
 * Deux entrées voisines partagent la même abréviation (juin/juillet → « JUI ») :
 * assumé, une colonne de 34px n'a la place que pour trois lettres, et rien dans ce
 * contrat ne demande de les départager visuellement.
 */
const MOIS_ABREGES: readonly string[] = [
	'JAN',
	'FÉV',
	'MAR',
	'AVR',
	'MAI',
	'JUI',
	'JUI',
	'AOÛ',
	'SEP',
	'OCT',
	'NOV',
	'DÉC',
]

/**
 * Les mêmes mois **en toutes lettres, bas de casse** — pour une phrase, pas pour
 * une colonne : « le 4 août », jamais « le 4 AOÛ », qui est une faute de registre
 * au milieu d'un texte (désaccord nº 4 du plan `creneaux-it3`).
 *
 * Table **propre**, jamais dérivée de `MOIS_ABREGES` : juin et juillet y partagent
 * « JUI » parce qu'une colonne de 34 px n'a la place que pour trois lettres, et
 * cette collision assumée n'a aucune raison d'exister dans une phrase, où elle
 * rendrait deux mois indistinguables. Deux tables, deux usages, aucun dérivé de
 * l'autre.
 *
 * Registre de **libellés** du calendrier civil français, pas une valeur métier :
 * hors du périmètre du score de mutation comme `MOIS_ABREGES`, sans dispositif
 * `Stryker disable` ni entrée de table dorée (plan `creneaux-it3` § 4 bis).
 * Épinglé mois par mois par `brain/tests/jourMois.test.ts`.
 */
const MOIS_EN_TOUTES_LETTRES: readonly string[] = [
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

export type JourMois = {
	/** Quantième du mois, sans zéro initial : « 4 », jamais « 04 ». */
	readonly jour: string
	/** Mois abrégé, trois lettres majuscules françaises : « AOÛ ». */
	readonly mois: string
}

/**
 * L'année, le quantième et le mois **numérique** d'un jour civil `AAAA-MM-JJ`, une
 * fois la garde passée — jamais un libellé, que les trois fonctions publiques
 * choisissent ensuite dans leur propre table.
 *
 * L'`annee` sort d'ici depuis l'itération 2 de `statistiques` : elle était déjà
 * lue et vérifiée par la garde, seule sa restitution manquait. C'est ce qui permet
 * à `formaterJourMoisAnneePhrase` de ne rien re-parser — et donc à l'intitulé de
 * période de ne jamais recoller un millésime pris ailleurs.
 *
 * Garde **unique** pour les trois sorties du registre : forme `AAAA-MM-JJ`,
 * construction en heure locale, rejet du 31 février. La dupliquer par sortie la
 * ferait diverger au premier correctif — c'est l'argument même qui garde
 * `formaterJourMoisPhrase` dans ce fichier plutôt que dans la feature qui
 * l'appelle (plan `creneaux-it3` § 4, désaccord nº 4).
 *
 * `appelante` n'est là que pour le message : une levée qui nommerait toujours
 * `formaterJourMois` enverrait chercher le défaut dans la mauvaise fonction. Les
 * deux messages historiques restent mot pour mot ceux d'avant l'extraction.
 *
 * `jourSemaine` (`Date.getDay()`, dimanche = 0) sort d'ici depuis
 * `formaterJourAbrege` (revue tech-lead `autre-it1`, majeur nº 2) — la même
 * construction de `date` que le reste de cette fonction porte déjà le jour de
 * semaine ; le recalculer à part aurait rouvert un second appel à `new Date`
 * sur la même clé.
 */
function decomposerJourCivil(
	jourIso: JourISO,
	appelante: string,
): {
	readonly annee: number
	readonly quantieme: number
	readonly mois: number
	readonly jourSemaine: number
} {
	const trouve = FORME_JOUR_ISO.exec(jourIso)
	if (trouve === null) {
		throw new Error(`${appelante} — jour mal formé « ${jourIso} » (attendu AAAA-MM-JJ)`)
	}
	const annee = Number(trouve[1])
	const mois = Number(trouve[2])
	const quantieme = Number(trouve[3])

	// Construction par composants numériques, en heure locale — jamais
	// `new Date('AAAA-MM-JJ')`, parsée en UTC par la spécification du langage, ce
	// qui décalerait l'affichage d'un jour entier dans tout fuseau à l'ouest de
	// Greenwich (même garde que `formaterDateCourte`).
	const date = new Date(annee, mois - 1, quantieme)
	// `new Date(aa, …)` mappe une année à deux chiffres sur 19xx : la remettre
	// explicitement rend la fonction juste sur toute la plage que `cleJour` écrit.
	date.setFullYear(annee)

	if (date.getMonth() !== mois - 1 || date.getDate() !== quantieme) {
		// Un « 2026-02-31 » se replierait sur le 3 mars sans un mot.
		throw new Error(`${appelante} — jour inexistant au calendrier « ${jourIso} »`)
	}

	return { annee, quantieme, mois, jourSemaine: date.getDay() }
}

/**
 * « 4 » / « AOÛ » à partir d'un jour civil `AAAA-MM-JJ`.
 *
 * Même garde que `formaterDateCourte` (chronometre) : une clé mal formée ou hors
 * calendrier lève — une donnée corrompue, jamais une valeur affichée de travers.
 * La référence pendante se voit, elle ne s'absorbe pas en silence.
 */
export function formaterJourMois(jourIso: JourISO): JourMois {
	const { quantieme, mois } = decomposerJourCivil(jourIso, 'formaterJourMois')

	const nomMois = MOIS_ABREGES[mois - 1]
	if (nomMois === undefined) {
		throw new Error(`formaterJourMois — mois hors barème « ${jourIso} »`)
	}

	return { jour: String(quantieme), mois: nomMois }
}

/**
 * « 4 août » à partir d'un jour civil `AAAA-MM-JJ` — la même date **en prose**, à
 * poser au milieu d'une phrase (corps du dialogue de suppression d'un créneau,
 * plan `creneaux-it3` § 3).
 *
 * **Ajout d'export**, jamais un paramètre `casse` sur `formaterJourMois` : celle-ci
 * a deux appelants hors de ce périmètre (`LigneSeance`, `LigneCreneau`), et un type
 * de retour qui dépendrait d'un argument ferait payer la prose à des colonnes qui
 * n'en veulent pas.
 *
 * Rend une **chaîne**, et non deux fragments comme `formaterJourMois` : ici la
 * composition est le contrat — un appelant qui recollerait lui-même quantième et
 * mois choisirait sa propre espace et sa propre ponctuation, et la phrase du
 * dialogue cesserait d'être figée au caractère près.
 *
 * Même garde, littéralement la même fonction : forme `AAAA-MM-JJ`, heure locale,
 * rejet du 31 février.
 */
export function formaterJourMoisPhrase(jourIso: JourISO): string {
	const { quantieme, mois } = decomposerJourCivil(jourIso, 'formaterJourMoisPhrase')

	const nomMois = MOIS_EN_TOUTES_LETTRES[mois - 1]
	if (nomMois === undefined) {
		throw new Error(`formaterJourMoisPhrase — mois hors barème « ${jourIso} »`)
	}

	return `${quantieme} ${nomMois}`
}

/**
 * « 30 août 2026 » à partir d'un jour civil `AAAA-MM-JJ` — la même prose que
 * `formaterJourMoisPhrase`, **millésimée**.
 *
 * Elle existe pour l'intitulé de période des statistiques (« Semaine du 24 août au
 * 30 août 2026 »), qui porte l'année une seule fois, sur sa borne de fin. Deux
 * refus tenus ici, tous deux tracés au désaccord nº 14 du plan `statistiques-it2` :
 *
 *  · **jamais un découpage** de ce que `formaterJourMoisPhrase` rend — recoller
 *    « 2026 » derrière une chaîne déjà composée ferait dépendre l'intitulé de
 *    l'espace et de la ponctuation de l'autre fonction ;
 *  · **jamais une table de mois neuve** — le millésime est un *nouvel export* sur
 *    la même garde et la même table `MOIS_EN_TOUTES_LETTRES`, sans quoi deux
 *    registres de mois cohabiteraient et divergeraient au premier correctif.
 *
 * L'année vient de `decomposerJourCivil`, donc de la clé elle-même : aucune
 * horloge n'est lue ici (KR-002), et un intitulé ne peut pas afficher l'année
 * courante sur une période passée.
 *
 * Même garde, littéralement la même fonction : forme `AAAA-MM-JJ`, heure locale,
 * rejet du 31 février. L'année est rendue telle qu'elle est écrite dans la clé,
 * sans remplissage ni séparateur de milliers — « 2026 », jamais « 2 026 ».
 */
export function formaterJourMoisAnneePhrase(jourIso: JourISO): string {
	const { annee, quantieme, mois } = decomposerJourCivil(jourIso, 'formaterJourMoisAnneePhrase')

	const nomMois = MOIS_EN_TOUTES_LETTRES[mois - 1]
	if (nomMois === undefined) {
		throw new Error(`formaterJourMoisAnneePhrase — mois hors barème « ${jourIso} »`)
	}

	return `${quantieme} ${nomMois} ${annee}`
}

/**
 * « Août 2026 » à partir d'un jour civil `AAAA-MM-JJ` — le mois **capitalisé**,
 * suivi de son millésime, tel que s'intitule la période Mois des statistiques.
 *
 * Source de la règle : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — le "mois" et l'"année" sont CIVILS, et l'intitulé élide le mois
 * répété », point *(c)*, tranchée avec l'utilisatrice le 2026-08-29. Le canonique
 * affiche « Juillet 2026 » en **donnée factice** (KR-013) : il fait foi sur le
 * rendu, jamais sur la valeur.
 *
 * **Quatrième sortie du même registre**, jamais une table de mois capitalisés de
 * plus : la capitale initiale est une transformation de casse sur
 * `MOIS_EN_TOUTES_LETTRES`, pas un second registre. Un registre de capitales
 * divergerait du premier au premier correctif — c'est l'argument du désaccord nº 14
 * de `statistiques-it2`, tenu à l'identique ici.
 *
 * L'année vient de `decomposerJourCivil`, donc de la clé : aucune horloge n'est lue
 * (KR-002), et un intitulé ne peut pas afficher l'année courante sur un mois passé.
 * Même garde que les trois autres sorties : forme `AAAA-MM-JJ`, heure locale, rejet
 * du 31 février.
 */
export function formaterMoisAnneeCapitalise(jourIso: JourISO): string {
	const { annee, mois } = decomposerJourCivil(jourIso, 'formaterMoisAnneeCapitalise')

	const nomMois = MOIS_EN_TOUTES_LETTRES[mois - 1]
	if (nomMois === undefined) {
		throw new Error(`formaterMoisAnneeCapitalise — mois hors barème « ${jourIso} »`)
	}

	return `${nomMois.charAt(0).toUpperCase()}${nomMois.slice(1)} ${annee}`
}

/**
 * « 24 au 30 août 2026 » — l'intervalle de deux jours civils **en une phrase**, le
 * mois **élidé** quand les deux bornes tombent dans le même mois civil, et écrit
 * des deux côtés sinon : « 31 août au 6 septembre 2026 ».
 *
 * Source de la règle : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — le "mois" et l'"année" sont CIVILS, et l'intitulé élide le mois
 * répété », point *(c)*, tranchée avec l'utilisatrice le 2026-08-29. Elle
 * **remplace** la forme unique de l'itération 2, où les deux mois s'écrivaient
 * toujours et où l'élision était explicitement reportée ici (désaccord nº 14).
 *
 * **Même mois civil = même millésime ET même rang de mois.** Comparer les seuls
 * rangs suffirait pour une semaine, qui ne peut pas enjamber douze mois — mais ce
 * contrat prend deux jours quelconques, et « du 24 août 2025 au 30 août 2026 » se
 * lirait alors « 24 au 30 août 2026 », c'est-à-dire une période fausse et
 * plausible. La comparaison porte donc sur le couple.
 *
 * Le millésime n'est écrit **qu'une fois**, sur la borne de fin, par
 * `formaterJourMoisAnneePhrase` : un intervalle à cheval sur deux années porte donc
 * l'année de sa borne de fin, comme toute période de ce module.
 *
 * Deux bornes plutôt qu'un objet, contrairement à `formaterPlage`
 * (`features/vacances`) : ici l'appelant est `intitulePeriode`, qui tient un
 * `BornesPeriode` dont les deux champs sont déjà nommés et ordonnés — les
 * intervertir demanderait de les nommer à l'envers à la source.
 *
 * Aucun découpage de chaîne : le quantième nu vient de la décomposition, jamais
 * d'un `slice` sur ce que rend `formaterJourMoisPhrase`.
 */
export function formaterIntervalleJoursPhrase(debut: JourISO, fin: JourISO): string {
	const bornesDebut = decomposerJourCivil(debut, 'formaterIntervalleJoursPhrase')
	const bornesFin = decomposerJourCivil(fin, 'formaterIntervalleJoursPhrase')

	const memeMoisCivil =
		bornesDebut.annee === bornesFin.annee && bornesDebut.mois === bornesFin.mois
	const debutEcrit = memeMoisCivil ? String(bornesDebut.quantieme) : formaterJourMoisPhrase(debut)

	return `${debutEcrit} au ${formaterJourMoisAnneePhrase(fin)}`
}

/**
 * Deux chiffres, zéro devant si besoin — `2` → « 02 ».
 *
 * Local aux deux formateurs d'axe ci-dessous, et pas une entrée de `utils/` :
 * une abstraction à un seul usage est une dette, et `padStart` dit déjà tout.
 */
function surDeuxChiffres(valeur: number): string {
	return String(valeur).padStart(2, '0')
}

/**
 * « 15/06 » à partir d'un jour civil `AAAA-MM-JJ` — le libellé d'axe de l'étendue
 * « 3 mois » du graphique.
 *
 * **Pourquoi entièrement chiffré**, et pourquoi c'est une valeur arbitrée et non
 * un choix de style : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — les DEUX étendues du GRAPHIQUE », point *(d)*, tranchée avec
 * l'utilisatrice le 2026-08-31. Treize colonnes dans 362 px de contenu laissent
 * **25,1 px** chacune ; « 15 juin » en demande ~33 px et **se chevauchait à
 * l'écran**. Cinq signes en tiennent ~25. Le prix est écrit dans la clause : les
 * libellés se touchent bord à bord, et la reprise connue est d'étiqueter une
 * colonne sur deux — jamais de rallonger le format.
 *
 * Même garde unique que les formateurs en toutes lettres (`decomposerJourCivil`)
 * : un jour mal formé ou inexistant **lève**, il ne s'affiche pas de travers.
 */
export function formaterJourMoisNumerique(jourIso: JourISO): string {
	const { quantieme, mois } = decomposerJourCivil(jourIso, 'formaterJourMoisNumerique')

	return `${surDeuxChiffres(quantieme)}/${surDeuxChiffres(mois)}`
}

/**
 * « 06/26 » à partir d'un jour civil `AAAA-MM-JJ` — le libellé d'axe de l'étendue
 * « Année » du graphique. Millésime sur **deux** chiffres, comme le mois.
 *
 * **Pas `JJ/MM` ici**, et la clause *(d)* le dit : une barre de cette étendue est
 * un **mois entier**, si bien qu'un quantième y vaudrait `01/` douze fois — aucune
 * information, et lu comme une date alors que la barre couvre le mois.
 */
export function formaterMoisAnneeNumerique(jourIso: JourISO): string {
	const { annee, mois } = decomposerJourCivil(jourIso, 'formaterMoisAnneeNumerique')

	return `${surDeuxChiffres(mois)}/${surDeuxChiffres(annee % 100)}`
}

/**
 * Indexés sur `Date.getDay()` — dimanche en tête, convention JavaScript. Trois
 * lettres + point, minuscules. Registre de **libellés** du calendrier civil
 * français, hors du périmètre du score de mutation (comme les tables voisines
 * de ce fichier), épinglé par `brain/tests/jourMois.test.ts`.
 */
const JOURS_SEMAINE_ABREGES: readonly string[] = [
	'dim.',
	'lun.',
	'mar.',
	'mer.',
	'jeu.',
	'ven.',
	'sam.',
]

/**
 * Les mêmes douze mois que `MOIS_ABREGES` et `MOIS_EN_TOUTES_LETTRES`, dans une
 * **troisième** graphie : bas de casse, abrégée, **avec point** (« janv. »,
 * « août » sans point car déjà court). Table **propre**, jamais dérivée des deux
 * autres — ce fichier tient sa doctrine de tables de mois distinctes par usage :
 * `MOIS_ABREGES` sert une colonne de 34 px en majuscules sans point,
 * `MOIS_EN_TOUTES_LETTRES` sert une prose en toutes lettres, celle-ci sert une
 * ligne de liste étroite qui a besoin d'un abrégé mais pas d'une majuscule.
 */
const MOIS_ABREGES_POINTES: readonly string[] = [
	'janv.',
	'févr.',
	'mars',
	'avr.',
	'mai',
	'juin',
	'juil.',
	'août',
	'sept.',
	'oct.',
	'nov.',
	'déc.',
]

/**
 * « lun. 3 août » à partir d'un jour civil `AAAA-MM-JJ` — jour de semaine
 * abrégé, quantième sans zéro initial, mois abrégé bas de casse, calendrier
 * français, minuscules.
 *
 * **Sixième sortie de ce registre** (revue tech-lead `autre-it1`, majeur nº 2) :
 * promue depuis une quatrième rédaction verbatim du même calcul, recopiée sans
 * import entre `EcranTempsAutre.tsx` (feature `autre`) et `BlocJournees.tsx`
 * (feature `cloture`, où le calcul était lui-même feature-local par un docbloc
 * qui déclarait sa propre condition de promotion — « tant qu'aucun second
 * consommateur n'existe »). Les deux features importent désormais d'ici ;
 * aucune des deux n'en garde de copie.
 *
 * Même garde que le reste du fichier (`decomposerJourCivil`) : une clé mal
 * formée ou hors calendrier lève, une donnée corrompue ne s'affiche pas de
 * travers.
 */
export function formaterJourAbrege(jourIso: JourISO): string {
	const { quantieme, mois, jourSemaine } = decomposerJourCivil(jourIso, 'formaterJourAbrege')

	const nomJour = JOURS_SEMAINE_ABREGES[jourSemaine]
	const nomMois = MOIS_ABREGES_POINTES[mois - 1]
	if (nomJour === undefined || nomMois === undefined) {
		throw new Error(`formaterJourAbrege — mois hors barème « ${jourIso} »`)
	}

	return `${nomJour} ${quantieme} ${nomMois}`
}
