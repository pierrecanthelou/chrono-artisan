/**
 * Découpage d'une étendue de graphique en **seaux**, et agrégat de chaque seau —
 * le calcul de l'histogramme empilé de l'onglet Graphique (CA-STA-2, moitié
 * « graphique »).
 *
 * Fonctions **pures**, horloge en paramètre (KR-002, règle ESLint
 * `REGLES_HORLOGE_AMBIANTE`) : aucune lecture d'horloge, aucun accès au stockage,
 * aucune clé de persistance. L'appelant lit une fois, puis repasse **son** instant
 * — celui de sa lecture — au calcul ; ce fichier ne fait que découper et compter.
 *
 * Fichier de **calcul** au sens de `docs/WORKFLOW.md` § Score de mutation : il
 * porte deux des trois catégories nommées à la fois — les bornes de semaine et de
 * mois, par seau, et la somme des temps par catégorie et par période. Il entre dans
 * `mutate` au **même commit** que sa création (KR-043) ; sans quoi tout ce qui suit
 * resterait hors mesure indéfiniment.
 *
 * **Il ne redéfinit aucun nombre déjà défini ailleurs** (KR-071) : le total et les
 * lignes d'un seau sont **demandés** à `agregerPeriode`, ses bornes à
 * `bornesSemaine`, `bornesMois` et `bornesAnnee`. Aucune journée n'est resommée
 * ici. Deux définitions du même nombre seraient vertes chacune dans son fichier,
 * sans qu'un seul test rougisse — c'est le mode de panne que ce choix ferme.
 *
 * **Aucun registre de données ici**, donc aucun `Stryker disable` et aucune entrée
 * de table dorée : la clause qui fonde ce fichier le dit elle-même — « c'est un
 * calcul, pas un registre de littéraux ; les bornes et le nombre de seaux
 * s'épinglent par un test unitaire de valeurs exactes, et le recouvrement par un
 * invariant dédié ». Les catégories et leur ordre vivent dans `regles.ts`, épinglés
 * par la table dorée ; ce fichier les **lit**.
 */
import { CATEGORIES_RAPPORT, type CategorieTemps } from '../regles'

import { bornesAnnee, bornesMois, bornesSemaine, type BornesPeriode } from './periodes'
import { agregerPeriode, type RapportPeriode, type SourcesJourVentilables } from './rapport'
import type { JourISO } from './temps'

/**
 * Les deux étendues que le **graphique** sait tracer — CA-STA-2, moitié
 * « graphique » : « le graphique par étendue 3 mois ou Année ».
 *
 * **Deux, et pas trois** : le semestre a été écarté au cadrage, et le rapport, lui,
 * garde ses trois filtres (`TypePeriode`). Les deux unions restent distinctes parce
 * qu'elles ne nomment pas la même chose — une étendue se **découpe** en seaux, une
 * période se lit d'un bloc.
 *
 * Un **type**, pas un registre : ces deux valeurs nomment les deux branches de
 * `decouperEtendue`, elles ne portent ni barème ni libellé. Rien n'entre donc en
 * table dorée ; l'exhaustivité est tenue par le compilateur, ici et chez tout
 * appelant qui consomme l'union sous une forme fermée (`Record<EtendueGraphique,
 * …>` ou `switch` sans `default`).
 */
export type EtendueGraphique = 'troisMois' | 'annee'

/**
 * Une étendue **découpée** : ses deux jours civils extrêmes — bornes incluses,
 * même contrat que `BornesPeriode` — et la suite de ses seaux.
 *
 * Trois propriétés valent **contrat**, et l'invariant de recouvrement les asserte
 * une à une (critère #1 du plan `statistiques-it4`) :
 *
 *  · les seaux sont **contigus** — le lendemain de `seaux[i].fin` est
 *    `seaux[i + 1].debut`, sans trou ;
 *  · ils sont **sans recouvrement** — un jour de l'étendue tombe dans un seau et
 *    un seul, jamais dans deux ;
 *  · ils **couvrent exactement** l'étendue — `seaux[0].debut === debut` et
 *    `seaux[n − 1].fin === fin`.
 *
 * C'est ce qui fait de la somme des barres le total de l'étendue : sans elles, un
 * jour compterait deux fois ou disparaîtrait, et l'écart resterait **plausible** à
 * l'écran.
 *
 * `debut` et `fin` ne sont pas redondants avec les seaux : ce sont eux, et eux
 * seuls, qui partent en argument de `SeanceService.sourcesPeriode` — **une seule
 * lecture pour toute l'étendue**, jamais une par seau.
 */
export type DecoupageEtendue = {
	readonly debut: JourISO
	readonly fin: JourISO
	readonly seaux: readonly BornesPeriode[]
}

/**
 * Un pan de barre : une catégorie, et la **part entière du seau** qu'elle occupe,
 * en points de pourcentage.
 *
 * Un **entier de 0 à 100**, jamais une fraction de 0 à 1 — à la différence de
 * `LigneRapport.part`, qui reste un rapport. La vue empile des hauteurs CSS
 * (`height: 34%`) et n'arrondit rien : l'arrondi est un calcul, il vit ici, sous
 * mutation (KR-043).
 */
export type SegmentSeau = {
	readonly categorie: CategorieTemps
	readonly pourcentage: number
}

/**
 * Un seau **agrégé** : ses bornes, son rapport, sa hauteur relative et ses pans.
 *
 * Le rapport voyage entier — la vue y lit un total et quatre durées pour sa légende
 * sans jamais resommer (CA-STA-4 : la légende est la même que celle du rapport).
 */
export type SeauAgrege = {
	readonly bornes: BornesPeriode
	readonly rapport: RapportPeriode
	readonly hauteurRelative: number
	readonly segments: readonly SegmentSeau[]
}

/** Sept jours dans une semaine — nommé, jamais nu. */
const JOURS_PAR_SEMAINE = 7

/**
 * **Treize** seaux d'une semaine civile pour l'étendue « 3 mois ».
 *
 * Source : `docs/Atelier - critères d'acceptance.md` § 7, clause « CA-STA-2 — les
 * DEUX étendues du GRAPHIQUE », point *(a)*, tranchée avec l'utilisatrice le
 * 2026-08-31.
 */
const NOMBRE_DE_SEMAINES = 13

/** **Douze** seaux d'un mois civil pour l'étendue « Année » — même clause, point *(b)*. */
const NOMBRE_DE_MOIS = 12

/** Rang du seau le plus ancien : le premier de la suite. */
const RANG_DU_PREMIER_SEAU = 0

/**
 * Rang du seau le plus récent — celui de l'instant reçu, donc **la semaine en
 * cours** : la clause dit « les treize dernières, la dernière étant la semaine en
 * cours ».
 */
const RANG_DU_SEAU_COURANT = NOMBRE_DE_SEMAINES - 1

/** Quantième du premier jour de tout mois civil — le 1er. */
const PREMIER_QUANTIEME_DU_MOIS = 1

/** Le tout d'un seau, en points de pourcentage. */
const POURCENTAGE_PLEIN = 100

/** Un seau sans une milliseconde de travail — le total qui interdit toute division. */
const TOTAL_VIDE_MS = 0

/**
 * Les treize semaines civiles de l'étendue « 3 mois », de la plus ancienne à la
 * semaine en cours.
 *
 * Source de la règle : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — les DEUX étendues du GRAPHIQUE », point *(a)*, tranchée avec
 * l'utilisatrice le 2026-08-31 — « 13 seaux d'une semaine civile (lundi →
 * dimanche, bornes comprises — même semaine que celle du rapport), les treize
 * dernières, la dernière étant la semaine en cours ». Ce fichier la **lit** ; il ne
 * la déduit pas et ne la réécrit pas. L'alternative écartée y est écrite : une
 * barre par **jour** (spec consolidée § 1.5) ferait ~91 barres d'environ un pixel
 * dans un cadre de 402 px, sous le seuil où une teinte de la palette de données se
 * distingue d'une autre — CA-STA-3 mis en cause pour une finesse que personne ne
 * peut lire.
 *
 * La fenêtre **glisse d'une semaine à la fois**, et c'est une conséquence du
 * découpage, pas un second choix : des semaines ne pavent pas trois mois
 * calendaires, donc un « 3 mois civils » découpé en semaines aurait une semaine à
 * cheval sur le 1er, dont les jours appartiendraient à deux seaux ou à aucun.
 *
 * **La semaine d'un seau est celle du rapport** : `bornesSemaine`, appelée treize
 * fois, jamais une seconde règle de lundi écrite ici. Un décalage entre les deux
 * ferait lire à l’artisane deux « semaines » différentes sur deux écrans voisins.
 *
 * **Arithmétique de calendrier, jamais d'arithmétique de millisecondes** : le recul
 * se fait sur le *quantième*, et `new Date(annee, mois, quantieme − 7k)` normalise
 * le débordement de mois et d'année. Retrancher `n × 86 400 000` ms donnerait un
 * jour faux à chaque changement d'heure — au 00 h 30 d'un lundi d'avril, les seaux
 * antérieurs au dernier dimanche de mars reculeraient tous d'une semaine, et le
 * graphique serait décalé deux fois l'an sous des totaux qui restent plausibles.
 *
 * `new Date(instant)` est une conversion pure d'un horodatage déjà injecté, pas une
 * lecture d'horloge — même argument que `cleJour` et `bornesSemaine`.
 */
function decouperEnSemaines(instant: number): DecoupageEtendue {
	const date = new Date(instant)
	const annee = date.getFullYear()
	const moisIndexeZero = date.getMonth()
	const quantieme = date.getDate()

	const semaineDuRang = (rang: number): BornesPeriode =>
		bornesSemaine(
			new Date(
				annee,
				moisIndexeZero,
				quantieme - JOURS_PAR_SEMAINE * (RANG_DU_SEAU_COURANT - rang),
			).getTime(),
		)

	return {
		debut: semaineDuRang(RANG_DU_PREMIER_SEAU).debut,
		fin: semaineDuRang(RANG_DU_SEAU_COURANT).fin,
		seaux: Array.from({ length: NOMBRE_DE_SEMAINES }, (_, rang) => semaineDuRang(rang)),
	}
}

/**
 * Les douze mois civils de l'étendue « Année », de janvier à décembre.
 *
 * Source de la règle : même clause du § 7, point *(b)* — « 12 seaux d'un mois
 * civil, du 1er janvier au 31 décembre — la même année civile que le rapport ».
 * L'alternative écartée y est écrite, et son motif est propre à l'année : « 12
 * **derniers** mois » glissants (spec consolidée § 1.5 et prototype) ferait dire
 * **deux choses différentes au même mot « Année »** selon l'onglet regardé, sur
 * deux écrans voisins qui affichent le même temps. Le prix est assumé et connu :
 * **en janvier, un seul mois rempli**.
 *
 * `debut` et `fin` viennent de `bornesAnnee`, donc de la même fonction que le
 * filtre Année du rapport : les deux écrans lisent la même année, par construction
 * et non par recopie. Que ces deux jours soient aussi ceux du premier et du dernier
 * seau n'est pas posé ici — c'est l'invariant de recouvrement qui l'asserte.
 *
 * **Aucune longueur de mois n'est écrite ici** — ni 28, ni 29, ni 30, ni 31, ni une
 * règle d'année bissextile : chaque seau est `bornesMois` du 1er de son mois, et
 * c'est elle qui prend la veille du premier du mois suivant. Le rang du mois va de
 * janvier à décembre sans aucune arithmétique : `Array.from` le donne déjà indexé à
 * zéro, comme `Date`.
 */
function decouperEnMois(instant: number): DecoupageEtendue {
	const annee = new Date(instant).getFullYear()
	const { debut, fin } = bornesAnnee(instant)

	return {
		debut,
		fin,
		seaux: Array.from({ length: NOMBRE_DE_MOIS }, (_, moisIndexeZero) =>
			bornesMois(new Date(annee, moisIndexeZero, PREMIER_QUANTIEME_DU_MOIS).getTime()),
		),
	}
}

/**
 * L'étendue demandée, découpée en seaux, autour de cet instant.
 *
 * **C'est ici, et nulle part ailleurs, que l'étendue se traduit en découpage** : un
 * appelant qui referait la correspondance chez lui — un `switch` dans un hook, une
 * table dans un composant — poserait un second aiguillage, qui divergerait du
 * premier le jour où une troisième étendue arriverait, et qui serait hors du
 * périmètre muté (KR-043).
 *
 * L'exhaustivité est tenue par le compilateur : le `switch` couvre
 * `EtendueGraphique` en entier et n'a **pas de `default`**, si bien qu'il suffit
 * d'ajouter une valeur à l'union pour que TypeScript refuse la fonction, faute de
 * `return` final (TS2366). Un `default:` compilerait et rendrait l'étendue neuve
 * comme la première, sans un mot.
 */
export function decouperEtendue(etendue: EtendueGraphique, instant: number): DecoupageEtendue {
	switch (etendue) {
		case 'troisMois':
			return decouperEnSemaines(instant)
		case 'annee':
			return decouperEnMois(instant)
	}
}

/**
 * Les jours qui tombent dans ce seau, **bornes incluses**.
 *
 * `>=` et `<=`, jamais des comparaisons strictes : « bornes incluses » est le
 * contrat de `BornesPeriode`, et un filtre strict perdrait le lundi et le dimanche
 * de chaque semaine — deux septièmes du graphique, sous un total qui reste
 * plausible. C'est la même comparaison que `estDansBornes`, côté lecture
 * (`brain/seance/lectures.ts`).
 *
 * Comparaison **lexicographique** de deux `JourISO` : c'est ce que garantit la
 * forme `AAAA-MM-JJ` de `cleJour`, année complétée sur quatre chiffres. Aucune date
 * n'est reconstruite pour comparer deux jours.
 *
 * Un jour **hors de l'étendue** ne tombe dans aucun seau et disparaît donc du
 * graphique, sans qu'aucune garde ne soit écrite pour lui : la lecture en amont
 * borne déjà la période, ce filtre-ci est celui du seau.
 */
function joursDuSeau(
	jours: readonly SourcesJourVentilables[],
	bornes: BornesPeriode,
): readonly SourcesJourVentilables[] {
	return jours.filter((jour) => jour.jour >= bornes.debut && jour.jour <= bornes.fin)
}

/** Une part du reliquat de pourcentage : sa base entière, et le reste qui l'accompagne. */
type PartDePourcentage = {
	readonly categorie: CategorieTemps
	/** Rang dans `CATEGORIES_RAPPORT` — l'ordre déclaré qui tranche les égalités. */
	readonly rang: number
	readonly base: number
	/** `100 × dureeMs − base × totalMs` — entre 0 (inclus) et `totalMs` (exclu). */
	readonly reste: number
}

/**
 * « a est-elle mieux placée que b » pour recevoir un point de reliquat : plus grand
 * reste d'abord, **égalité tranchée par l'index dans `CATEGORIES_RAPPORT`**
 * (KR-073).
 *
 * Ordre **total et strict** — deux parts distinctes ne sont jamais à égalité,
 * puisque leurs rangs diffèrent toujours. C'est ce qui permet de choisir les
 * bénéficiaires par **comptage** plutôt que par un tri : le résultat ne dépend
 * alors d'aucune propriété de l'algorithme de tri du moteur.
 *
 * Écrite en trois retours francs, sans arithmétique ni ternaire : sous la forme
 * « soustraction puis ternaire », les mutants `<=` seraient équivalents et
 * survivraient dans un fichier sondé exprès — même discipline que le comparateur
 * homonyme de `rapport.ts`, qui tranche, lui, le reliquat en millisecondes.
 */
function estMieuxPlacee(a: PartDePourcentage, b: PartDePourcentage): boolean {
	if (a.reste > b.reste) {
		return true
	}
	if (a.reste < b.reste) {
		return false
	}
	return a.rang < b.rang
}

/**
 * Les pans d'un seau : une part **entière** par catégorie, dans l'ordre du
 * registre, **sommant exactement à 100** dès que le seau porte du temps.
 *
 * Quatre pans **toujours**, y compris à zéro : ils viennent des lignes du rapport,
 * qui sont elles-mêmes les quatre catégories de temps rendues même vides. Une
 * catégorie qui disparaîtrait de la liste ferait sauter un pan d'une barre à
 * l'autre, et l'empilement cesserait d'être comparable d'un seau au suivant.
 *
 * **Un seau vide rend quatre zéros, jamais `NaN`** : le total nul est écarté avant
 * toute division. Une période sans une minute travaillée existe — semaine de
 * vacances, mois à venir de l'étendue Année — et c'est le cas nominal, pas une
 * corruption.
 *
 * **Exactitude à l'unité garantie** (KR-073) : `base = ⌊100 × dureeMs / totalMs⌋`,
 * puis le reliquat `100 − Σ base` distribué **un point à la fois** aux plus grands
 * restes. Sans cette dernière étape, `Σ pourcentage` vaudrait 97, 98 ou 99 selon la
 * journée, et la barre serait tronquée d'un liseré que personne ne relierait jamais
 * à un arrondi.
 *
 * Le reliquat est **strictement inférieur au nombre de pans**, donc chaque
 * catégorie reçoit au plus un point : c'est une conséquence de CA-STA-5 —
 * `Σ lignes.dureeMs = totalMs`, exact à la milliseconde, propriété que
 * `rapport.invariant-total.test.ts` tient. Si cette égalité tombait, le reliquat
 * pourrait dépasser quatre et la somme des pans cesserait de valoir 100 : ce
 * fichier en **dépend**, il ne la reproduit pas.
 *
 * Le produit `100 × dureeMs` reste des ordres de grandeur sous `2⁵³` : un seau
 * couvre au plus 31 jours, soit 2,7e9 ms de temps d'horloge, donc 2,7e11 une fois
 * centuplé, contre 9,0e15 pour la borne des entiers exacts. Le temps *saisi* d'un
 * seau n'est pas borné par son temps d'horloge — une fabrication cumulée peut
 * dépasser la journée (cas 9 de la règle d'enveloppe) —, mais il faudrait quatre
 * ordres de grandeur d'écart pour approcher la borne.
 */
function segmenter(rapport: RapportPeriode): readonly SegmentSeau[] {
	if (rapport.totalMs === TOTAL_VIDE_MS) {
		return rapport.lignes.map((ligne) => ({ categorie: ligne.categorie, pourcentage: 0 }))
	}

	const parts: readonly PartDePourcentage[] = rapport.lignes.map((ligne) => {
		const numerateur = POURCENTAGE_PLEIN * ligne.dureeMs
		const base = Math.floor(numerateur / rapport.totalMs)
		return {
			categorie: ligne.categorie,
			rang: CATEGORIES_RAPPORT.indexOf(ligne.categorie),
			base,
			reste: numerateur - base * rapport.totalMs,
		}
	})

	const reliquat = POURCENTAGE_PLEIN - parts.reduce((total, part) => total + part.base, 0)

	return parts.map((part) => {
		// Une part reçoit son point de reliquat quand strictement moins de
		// `reliquat` parts la précèdent dans l'ordre total ci-dessus. Comptage et
		// non tri : le résultat ne dépend d'aucun détail d'implémentation du `sort`
		// du moteur, et chaque catégorie reçoit au plus un point.
		const mieuxPlacees = parts.filter((autre) => estMieuxPlacee(autre, part)).length
		return {
			categorie: part.categorie,
			pourcentage: part.base + (mieuxPlacees < reliquat ? 1 : 0),
		}
	})
}

/**
 * Chaque seau du découpage, agrégé : son rapport, sa hauteur relative et ses pans.
 *
 * **Un seul appel de lecture en amont, un seul instant** : `jours` porte toute
 * l'étendue, lue une fois par `SeanceService.sourcesPeriode(decoupage.debut,
 * decoupage.fin)`, et `instant` est celui de cette lecture-là. Treize lectures
 * donneraient treize instants, donc un écart d'une seconde entre la somme des
 * barres et le total du rapport — invisible à l'écran, et qu'aucun test de forme ne
 * verrait.
 *
 * **Le total d'un seau est demandé à `agregerPeriode`** (KR-071), avec exactement
 * les jours qui tombent dans ses bornes. Aucune journée n'est resommée ici, et la
 * somme des seaux vaut donc le total non bucketé de l'étendue — exactement, en
 * millisecondes entières —, parce que les seaux la partitionnent (contrat de
 * `DecoupageEtendue`) et que `agregerPeriode` est additive jour par jour. C'est le
 * critère #2 du plan, et il n'est pas tautologique : les deux chemins sont
 * indépendants.
 *
 * **`hauteurRelative` ∈ [0, 1]**, part du seau le plus haut : c'est ce qui laisse
 * la vue empiler des hauteurs sans jamais chercher un maximum, donc sans qu'un
 * second maximum existe quelque part. **Zéro quand tous les seaux sont vides**,
 * jamais `NaN` : une étendue sans une minute travaillée est le premier écran que
 * verra une nouvelle utilisatrice, et `0 / 0` y peindrait des barres de hauteur
 * indéfinie. Un maximum négatif n'existe pas — `totaliserJourMs` rend `max(union
 * des plages, …)`, donc jamais moins que zéro —, et c'est pourquoi la garde teste
 * l'égalité à zéro plutôt qu'un signe : une branche qu'aucun test ne pourrait
 * prendre serait un survivant increvable dans un fichier sondé exprès.
 *
 * Un découpage **vide** rend une liste vide, sans division ni cas particulier — la
 * vue bascule alors sur son état vide, qui n'est pas un histogramme plat.
 */
export function agregerSeaux(
	decoupage: DecoupageEtendue,
	jours: readonly SourcesJourVentilables[],
	instant: number,
): readonly SeauAgrege[] {
	const rapports = decoupage.seaux.map((bornes) => ({
		bornes,
		rapport: agregerPeriode(joursDuSeau(jours, bornes), instant),
	}))

	const totalLePlusHautMs = rapports.reduce(
		(plusHaut, seau) => Math.max(plusHaut, seau.rapport.totalMs),
		TOTAL_VIDE_MS,
	)

	return rapports.map((seau) => ({
		bornes: seau.bornes,
		rapport: seau.rapport,
		hauteurRelative:
			totalLePlusHautMs === TOTAL_VIDE_MS ? 0 : seau.rapport.totalMs / totalLePlusHautMs,
		segments: segmenter(seau.rapport),
	}))
}
