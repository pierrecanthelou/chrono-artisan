/**
 * Ventilation du temps de travail par catégorie — le calcul du rapport de période.
 *
 * Fonctions **pures**, horloge en paramètre (KR-002) : aucune lecture d'horloge,
 * aucun accès au stockage, aucune clé de persistance. L'appelant lit et projette,
 * ce fichier ne fait que compter.
 *
 * Fichier de **calcul** au sens de `docs/WORKFLOW.md` § Score de mutation
 * (deuxième catégorie nommée : la somme des temps par catégorie et par période),
 * entré dans `mutate` au même commit que sa création (KR-043).
 *
 * **Il ne redéfinit jamais le total d'un jour** (KR-071) : `ventilerJourMs`
 * *demande* ce total à `totaliserJourMs`, seule définition de ce nombre dans le
 * produit, et se contente de le répartir. Deux définitions du même nombre livrées
 * ensemble seraient vertes chacune dans son fichier, sans qu'un seul test rougisse
 * — c'est le mode de panne que ce choix ferme, et `rapport.invariant-total.test.ts`
 * en est l'instrument (`Σ lignes` **`toBe`** `totalMs`, exact à la milliseconde).
 *
 * Aucun registre de données ici : les catégories, leurs libellés et la projection
 * d'un type de créneau vivent dans `regles.ts`, neutralisés par mutateur et
 * épinglés par la table dorée. Ce fichier les **lit**.
 */
import { CATEGORIES_RAPPORT, type CategorieTemps } from '../regles'

import { minutesDepuisMinuit } from './heures'
import {
	autreDuJourMs,
	cleJour,
	dureeEcoulee,
	totaliserJourMs,
	type PlageJour,
	type SourcesJour,
} from './temps'

/**
 * Les quatre catégories qui portent du temps de travail, **dans l'ordre du
 * registre** — dérivées de `CATEGORIES_RAPPORT`, jamais réécrites.
 *
 * L'ordre est un contrat à deux titres : c'est celui des lignes du rapport, et
 * c'est celui qui tranche les égalités du reliquat entier (KR-073, plus bas). Une
 * seconde liste écrite à la main ici divergerait du registre au premier ajout de
 * catégorie, et le rapport perdrait une ligne en silence.
 *
 * `vacances` en est exclue par la source elle-même : spec consolidée § 1.4, l.68
 * (« Le temps de travail total d'une période regroupe : fabrication + Autre +
 * marché + boutique. Les vacances en sont exclues. ») et doc de critères § 14
 * point 14 cas 7 — une période de vacances est un marqueur, jamais une enveloppe.
 */
const CATEGORIES_TEMPS: readonly CategorieTemps[] = CATEGORIES_RAPPORT.filter(
	(categorie): categorie is CategorieTemps => categorie !== 'vacances',
)

/**
 * Une plage de la journée **avec la catégorie à laquelle elle compte** — un
 * créneau de vente déjà projeté par `CATEGORIE_PAR_TYPE_CRENEAU`.
 *
 * Ce fichier ne connaît ni les types de créneau, ni les lieux, ni les clés de
 * persistance : c'est l'appelant qui projette, exactement comme `PlageJour` le
 * fait déjà pour `totaliserJourMs`.
 */
export type PlageCategorisee = PlageJour & { readonly categorie: CategorieTemps }

/**
 * Les sources d'un jour, catégorisées — `SourcesJour` dont les deux champs qui
 * portent une catégorie sont remplacés, et rien d'autre.
 *
 * `Omit<SourcesJour, …> & {…}` plutôt qu'un type neuf : la structure reste
 * **assignable** à `SourcesJour`, donc `totaliserJourMs` la consomme telle quelle,
 * sans re-projection ni copie. Un type recopié à la main divergerait au premier
 * champ ajouté à `SourcesJour`, et le total du jour cesserait d'être le même
 * nombre des deux côtés sans qu'un test le dise.
 *
 * **Un seul champ est remplacé** depuis l'itération 1 de `autre` : celui des
 * plages. `intervalleEnCours` portait ici sa `categorie` et ne la portait pas
 * là-bas — l'override a disparu parce que le champ est **descendu** dans
 * `SourcesJour` : KR-076 (l'« Autre » en cours ignoré sous ajustement) doit se
 * décider dans `totaliserJourMs` autant que dans la ventilation, donc à un seul
 * endroit, donc sur un seul type (plan d'itération § 8, désaccord 3).
 */
export type SourcesJourVentilables = Omit<SourcesJour, 'plages'> & {
	readonly plages: readonly PlageCategorisee[]
}

/**
 * Une ligne du rapport : une catégorie, sa durée, sa part du total.
 *
 * `part` est une **fraction de 0 à 1**, jamais un pourcentage déjà multiplié :
 * la vue formate (« 38 % »), le calcul rend un rapport. Un nombre qui vaudrait
 * tantôt 0,38 tantôt 38 selon l'appelant est exactement le genre de valeur qu'un
 * test de forme laisse passer.
 */
export type LigneRapport = {
	readonly categorie: CategorieTemps
	readonly dureeMs: number
	readonly part: number
}

/**
 * Le rapport d'une période : ses lignes et son total, **cohérents entre eux par
 * construction** (CA-STA-5, « le total affiché égale la somme des lignes »).
 *
 * Les deux d'un bloc, jamais deux appels : le total et les lignes se lisent l'un
 * au-dessus des autres à l'écran, et un total qui ne serait pas la somme de ce qui
 * est affiché est un défaut que rien d'autre ne rattrape.
 */
export type RapportPeriode = {
	readonly lignes: readonly LigneRapport[]
	readonly totalMs: number
}

/**
 * Le rang d'une catégorie dans `CATEGORIES_RAPPORT` — **l'ordre déclaré**, celui
 * qui tranche l'égalité du reliquat entier (KR-073), seule égalité qui reste à
 * trancher dans ce fichier depuis le cas 11.
 *
 * Lu dans le registre et non recompté sur `CATEGORIES_TEMPS` : les deux listes
 * coïncident aujourd'hui parce que `vacances` est en dernier, et cesseraient de
 * coïncider le jour où une catégorie de vacances serait insérée ailleurs. Un rang
 * qui se serait décalé en silence changerait un nombre affiché — le bénéficiaire
 * de la milliseconde de reliquat — sans jamais lever.
 */
function rangDeCategorie(categorie: CategorieTemps): number {
	return CATEGORIES_RAPPORT.indexOf(categorie)
}

/**
 * Un enregistrement à zéro pour chaque catégorie de temps, **dérivé du registre**
 * et non écrit à la main : une cinquième catégorie de travail y entrerait sans
 * qu'on touche à ce fichier.
 */
function cumulsVides(): Record<CategorieTemps, number> {
	const cumuls: Partial<Record<CategorieTemps, number>> = {}
	for (const categorie of CATEGORIES_TEMPS) {
		cumuls[categorie] = 0
	}
	return cumuls as Record<CategorieTemps, number>
}

/**
 * Le temps **couvert** par les plages du jour, réparti par catégorie, en minutes
 * — le **poids** `dᵢ` de chaque catégorie, jamais une durée affichée.
 *
 * Règle du **cas 11** du § 14 point 14 (doc de critères, tranché avec
 * l'utilisatrice le 2026-08-29) : « chaque minute couverte par plusieurs créneaux
 * pèse à parts égales pour chacun d'eux ». Le balayage découpe donc la journée en
 * **segments élémentaires** entre deux bornes consécutives — toutes les heures de
 * début et de fin, dédoublonnées et triées —, et un segment de longueur `L`
 * couvert par `k` créneaux verse `L / k` à la catégorie de **chacun** d'eux.
 *
 * Le partage est entre les **créneaux**, jamais entre les catégories, et la source
 * le pose explicitement : une minute couverte par deux marchés et une boutique
 * pèse **deux tiers** marché et **un tiers** boutique, pas la moitié chacun —
 * c'est le créneau qui est l'unité de saisie, et deux marchés déclarés sont deux
 * marchés.
 *
 * Il **généralise le cas 10 sans l'amender** : sur des plages disjointes, `k` vaut
 * 1 partout et `dᵢ` redevient la durée brute de la plage — la journée de marché
 * 9 h–12 h puis de boutique 12 h–19 h rend toujours 1 h 30 et 3 h 30. Et il ne
 * touche **que la ventilation par ligne** : le total du jour reste l'union des
 * plages (`totaliserJourMs`), donc le cas 8 n'est pas amendé non plus.
 *
 * **`Σ dᵢ` EST l'union des plages**, exactement : un segment couvert verse
 * `k × L / k = L`, une fois et une seule, quel que soit le nombre de créneaux qui
 * s'y superposent. C'est ce qui fait lire `dᵢ / D` comme « la part de la journée
 * couverte qui revient à cette catégorie », et c'est aussi pourquoi `D === 0`
 * équivaut à « aucune minute couverte », d'où le retour anticipé de
 * `ventilerJourMs`.
 *
 * Le résultat ne dépend **pas de l'ordre d'entrée**, et il n'en dépend plus par
 * **construction** : il n'y a plus d'attribution, donc plus de « premier servi ».
 * C'est ce que le cas 10 exige noir sur blanc (« le seul partage indépendant de
 * l'ordre de saisie, puisque rien n'ordonne les créneaux d'un même jour ») et ce
 * que le balayage avec attribution ne tenait pas : deux créneaux laissés aux
 * heures par défaut (`09:00`–`19:00`, `HEURE_DEBUT_DEFAUT` / `HEURE_FIN_DEFAUT`
 * valant cela pour TOUT créneau) donnaient dix heures à l'un et zéro à l'autre
 * selon l'ordre de saisie — BUG-106, refermé par un ordre total de balayage, puis
 * rendu **sans objet** par l'arbitrage du cas 11 (BUG-114). Seules les **bornes**
 * sont triées ici, et elles le sont pour découper le temps, jamais pour départager
 * qui reçoit quoi.
 *
 * **En minutes, pas en millisecondes**, et ce n'est pas une économie : ces durées
 * ne servent que de numérateur et de dénominateur d'un même rapport (`dᵢ / D`), où
 * l'unité se simplifie. Bornes du produit qui en dépend, dans `ventilerJourMs` :
 * `reste ≤ union ≤ 1 439` min (8,63e7 ms — le reste est plafonné par l'union, `T`
 * valant `max(union, versé)`) et `dᵢ ≤ D = union ≤ 1 439` min, donc
 * `reste × dᵢ ≤ 1,25e11`, **quatre à cinq ordres de grandeur sous `2⁵³`**
 * (9,01e15). Le même produit en millisecondes vaudrait 7,5e15 et raserait la borne.
 *
 * `dᵢ` n'est plus un entier de minutes : la division par `k` rend un rationnel (une
 * minute partagée entre trois créneaux pèse ⅓). L'exactitude **à la milliseconde**
 * du résultat n'en dépend pas — elle est portée par le reliquat aux plus forts
 * restes de `ventilerJourMs` (KR-073), qui somme au reste par construction.
 * L'écart de représentation binaire (≤ 1e-12 sur des valeurs bornées par 1 439)
 * reste des ordres de grandeur sous le plus petit écart capable de déplacer un
 * `⌊⌋` (`1 / (ppcm des k × D)`) : il faudrait une dizaine de créneaux se
 * recouvrant tous, à multiplicités toutes distinctes, pour l'approcher.
 *
 * Une plage dégénérée (`fin` avant `debut` — donnée corrompue, la saisie la refuse
 * par CA-FRM-3) ne couvre **aucun** segment, puisqu'il faudrait
 * `debut ≤ segment.debut < segment.fin ≤ fin`. Elle pèse zéro sans qu'aucune garde
 * ne soit écrite pour elle, et sans rien retrancher aux autres.
 *
 * Les deux comparaisons de couverture (`<=` et `>=`) sont ici **observables**, à la
 * différence du `<` contre `<=` de fusion qu'`unionPlagesMs` évite : chaque plage
 * commence et finit sur une borne, donc son premier et son dernier segment tiennent
 * exactement à ces deux égalités-là, et les déplacer change une durée qu'un test
 * épingle. Aucun `Math.max` n'est nécessaire non plus — le découpage par bornes
 * fait le travail que le balayage avec attribution demandait au recouvrement.
 */
function dureesDePlageParCategorie(
	plages: readonly PlageCategorisee[],
): Record<CategorieTemps, number> {
	const plagesEnMinutes = plages.map((plage) => ({
		debut: minutesDepuisMinuit(plage.debut),
		fin: minutesDepuisMinuit(plage.fin),
		categorie: plage.categorie,
	}))

	const bornes = [...new Set(plagesEnMinutes.flatMap((plage) => [plage.debut, plage.fin]))].sort(
		(gauche, droite) => gauche - droite,
	)

	const durees = cumulsVides()
	for (const [rang, fin] of bornes.entries()) {
		// La première borne n'ouvre aucun segment : elle n'a pas de précédente, et
		// `bornes[-1]` vaut `undefined`. La branche est PRISE à chaque appel — ce
		// n'est pas une garde défensive contre un cas qui n'arriverait jamais.
		const debut = bornes[rang - 1]
		if (debut === undefined) {
			continue
		}

		const couvrantes = plagesEnMinutes.filter(
			(plage) => plage.debut <= debut && plage.fin >= fin,
		)
		for (const couvrante of couvrantes) {
			durees[couvrante.categorie] += (fin - debut) / couvrantes.length
		}
	}

	return durees
}

/** Une part du reste : sa base entière, et le reste fractionnaire qui l'accompagne. */
type PartDuReste = {
	readonly categorie: CategorieTemps
	/** Rang dans `CATEGORIES_RAPPORT` — l'ordre déclaré qui tranche les égalités. */
	readonly rang: number
	readonly base: number
	/**
	 * `reste × dᵢ − baseᵢ × D` — entre 0 (inclus) et `D` (exclu). **Entier tant
	 * qu'aucun segment n'est partagé** ; rationnel dès qu'un recouvrement met un
	 * `1 / k` dans `dᵢ` (cas 11). Sa seule fonction est d'être COMPARÉ, et la somme
	 * des lignes reste exacte dans les deux régimes.
	 */
	readonly resteFractionnaire: number
}

/**
 * « a est-elle mieux placée que b » pour recevoir une milliseconde de reliquat :
 * plus grand reste fractionnaire d'abord, **égalité tranchée par l'index dans
 * `CATEGORIES_RAPPORT`** (KR-073).
 *
 * Ordre **total et strict** — deux parts distinctes ne sont jamais à égalité,
 * puisque leurs rangs diffèrent toujours. C'est ce qui permet de choisir les
 * bénéficiaires par comptage plutôt que par un tri : le résultat ne dépend alors
 * d'aucune propriété de l'algorithme de tri du moteur.
 *
 * Écrite en trois retours francs, sans arithmétique ni ternaire : sous la forme
 * « soustraction puis ternaire », les mutants `<=` seraient équivalents et
 * survivraient dans un fichier sondé exprès (même discipline que les comparateurs
 * d'`ordreCreneaux.ts` et `ordreVacances.ts`).
 */
function estMieuxPlacee(a: PartDuReste, b: PartDuReste): boolean {
	if (a.resteFractionnaire > b.resteFractionnaire) {
		return true
	}
	if (a.resteFractionnaire < b.resteFractionnaire) {
		return false
	}
	return a.rang < b.rang
}

/**
 * Le temps de travail d'un jour, **réparti** entre les quatre catégories.
 *
 * Règle de l'enveloppe, doc de critères § 14 point 14 (cas 4 à 11, tranchés les
 * 2026-08-27, 2026-08-28 — le cas 10 avec l’artisane — et 2026-08-29 pour le cas 11) :
 *
 *  · `T` — le total du jour — est **demandé** à `totaliserJourMs` ; il n'est jamais
 *    recalculé ici (KR-071) ;
 *  · `P` (fabrication) et `A` (« Autre ») comptent **intégralement**, l'intervalle
 *    en cours versant son écoulé à la catégorie qu'il vise — sauf « Autre », dont
 *    la ligne entière est demandée à `autreDuJourMs` (CA-AUT-1 / CA-AUT-4) ;
 *  · le **reste** `max(0, T − P − A)` est la part propre des créneaux — jamais une
 *    valeur garantie : douze heures de fabrication dans une plage de dix laissent
 *    zéro à la boutique (cas 9, l'enveloppe s'étire mais ne plafonne pas) ;
 *  · ce reste se répartit **au prorata du poids de plage** `dᵢ` de chaque catégorie
 *    (cas 10) : une journée de marché 9 h–12 h puis de boutique 12 h–19 h portant
 *    4 h de fabrication et 1 h d'« Autre » rend 1 h 30 au marché et 3 h 30 à la
 *    boutique, total dix heures ;
 *  · quand deux créneaux **se recouvrent**, chaque minute commune pèse à parts
 *    égales pour chacun d'eux (cas 11) — deux créneaux 9 h–19 h, un marché et une
 *    boutique, rendent cinq heures chacun. `dureesDePlageParCategorie` porte cette
 *    règle-là, seule et entière.
 *
 * L'intervalle en cours n'est compté **que s'il a commencé ce jour-là** : c'est
 * mot pour mot la condition de `totaliserJourMs`, et elle doit l'être — le total
 * et sa ventilation cesseraient sinon de porter sur les mêmes millisecondes.
 * `rapport.invariant-total.test.ts` est ce qui tient les deux alignés, sur un jeu
 * de fixtures partagé (KR-071).
 *
 * **`D === 0` ⟹ aucune division** : une journée sans créneau (ou dont toutes les
 * plages sont dégénérées) n'a rien à répartir, et le reste y vaut zéro par
 * construction — `T` valant alors `P + A`. La garde est écrite plutôt que
 * supposée : sans elle, `0 / 0` rendrait `NaN` et le rapport afficherait un total
 * plausible sur des lignes vides.
 *
 * **Exactitude à la milliseconde garantie** : `baseᵢ = ⌊reste × dᵢ / D⌋` puis un
 * reliquat `reste − Σ baseᵢ` distribué une milliseconde à la fois aux plus grands
 * restes fractionnaires (KR-073). Sans cette dernière étape, `Σ lignes ≠ T` d'une
 * ou deux millisecondes — écart invisible à l'affichage, qui est arrondi à la
 * minute, et qui ferait tomber CA-STA-5 sans qu'aucun test de forme ne rougisse.
 * La distribution somme au reste **quelle que soit** la nature de `dᵢ`, entier de
 * minutes sur des plages disjointes comme rationnel sur un recouvrement (cas 11).
 *
 * **Un régime, et un seul, échappe à cette exactitude** : une horloge qui recule
 * (correction NTP, heure système changée) **sur une journée sans aucun créneau**.
 * `dureeEcoulee` rend alors une durée négative — délibérément, pour ne pas effacer
 * le seul symptôme visible —, `verseMs` passe sous zéro, et les deux chemins
 * divergent : `totaliserJourMs` plancher son total à zéro (`max(unionPlagesMs([]),
 * verseMs)` = 0) là où le retour anticipé `D === 0` ci-dessous rend `Σ ventile =
 * verseMs < 0`. Ce n'est **pas** corrigé ici, et pas par omission : aligner
 * demanderait de décider À QUELLE ligne s'impute la milliseconde manquante quand
 * aucune plage n'existe pour la porter — un arbitrage produit que la source ne
 * porte pas. C'est l'`open_question` « plancher à zéro » de
 * `src/features/statistiques/specification.json` (BUG-104), dont la condition de
 * réouverture est la première itération qui rouvre la formule de
 * `totaliserJourMs` — ce que le § 2 du plan de cette itération-ci interdit
 * explicitement. Hors de ce régime, `Σ lignes = P + A + reste = T`, exactement.
 */
export function ventilerJourMs(
	sources: SourcesJourVentilables,
	instant: number,
): Readonly<Record<CategorieTemps, number>> {
	const totalMs = totaliserJourMs(sources, instant)

	const ventile = cumulsVides()
	ventile.production += sources.cumulesFabricationMs.reduce((total, cumule) => total + cumule, 0)
	// La ligne « Autre » n'est pas resommée ici : elle est DEMANDÉE au site unique,
	// qui seul sait si le jour vaut sa mesure ou la durée que l’artisane a imposée
	// (CA-AUT-1) et si l'« Autre » en cours compte ou reste gelé (CA-AUT-4,
	// KR-076). Une seconde somme écrite ici serait verte dans ce fichier et
	// divergerait du total au premier ajustement — le mode de panne de KR-071.
	ventile.autre += autreDuJourMs(sources, instant)

	const enCours = sources.intervalleEnCours
	if (
		enCours !== null &&
		enCours.categorie !== 'autre' &&
		cleJour(enCours.debut) === sources.jour
	) {
		// Même exclusion que dans `totaliserJourMs`, et pour la même raison : l'écoulé
		// d'un « Autre » en cours est déjà porté par `autreDuJourMs`. La garde porte
		// sur la catégorie, jamais sur un aiguillage exhaustif — une cinquième
		// catégorie de temps continuerait de verser ici sans qu'on y touche.
		ventile[enCours.categorie] += dureeEcoulee(enCours.debut, instant)
	}

	const verseMs = CATEGORIES_TEMPS.reduce((total, categorie) => total + ventile[categorie], 0)
	const resteMs = Math.max(0, totalMs - verseMs)

	const dureesPlage = dureesDePlageParCategorie(sources.plages)
	const dureeTotalePlages = CATEGORIES_TEMPS.reduce(
		(total, categorie) => total + dureesPlage[categorie],
		0,
	)
	if (dureeTotalePlages === 0) {
		return ventile
	}

	const parts: readonly PartDuReste[] = CATEGORIES_TEMPS.map((categorie) => {
		const numerateur = resteMs * dureesPlage[categorie]
		const base = Math.floor(numerateur / dureeTotalePlages)
		return {
			categorie,
			rang: rangDeCategorie(categorie),
			base,
			resteFractionnaire: numerateur - base * dureeTotalePlages,
		}
	})

	const residuMs = resteMs - parts.reduce((total, part) => total + part.base, 0)
	for (const part of parts) {
		// Une part reçoit sa milliseconde de reliquat quand strictement moins de
		// `residuMs` parts la précèdent dans l'ordre total ci-dessus. Comptage et
		// non tri : le résultat ne dépend d'aucun détail d'implémentation du `sort`
		// du moteur, et chaque catégorie reçoit au plus une milliseconde — ce qui
		// est exact, puisque `residuMs` est strictement inférieur au nombre de
		// catégories à reste fractionnaire non nul.
		const mieuxPlacees = parts.filter((autre) => estMieuxPlacee(autre, part)).length
		ventile[part.categorie] += part.base + (mieuxPlacees < residuMs ? 1 : 0)
	}

	return ventile
}

/**
 * Le rapport d'une période : une ligne par catégorie de temps, dans l'ordre du
 * registre, et le total de la période.
 *
 * `totalMs` est demandé **jour par jour** à `totaliserJourMs`, et non resommé
 * depuis les lignes : c'est ce qui fait de CA-STA-5 (`Σ lignes` = `totalMs`) une
 * assertion et non une tautologie. Les deux chemins sont indépendants ; leur
 * égalité est la propriété qu'on mesure.
 *
 * `part` vaut `dureeMs / totalMs`, et **0 quand le total est nul** — une période
 * sans une minute travaillée existe (semaine de vacances, semaine à venir), et une
 * division par zéro y rendrait `NaN` sur les quatre lignes.
 *
 * **Aucune ligne « Vacances »** : les vacances ne sont pas du temps de travail
 * (spec consolidée § 1.4, l.68), et l'unité de leur bande n'est pas tranchée
 * (KR-070). Le type l'interdit plutôt qu'une condition ne l'écarte.
 *
 * Les quatre lignes sont rendues **même à zéro** : une catégorie qui disparaîtrait
 * de la liste ferait sauter une ligne de l'écran d'une semaine à l'autre, et la
 * lecture cesserait d'être comparable.
 */
export function agregerPeriode(
	jours: readonly SourcesJourVentilables[],
	instant: number,
): RapportPeriode {
	const cumuls = cumulsVides()
	for (const jour of jours) {
		const ventile = ventilerJourMs(jour, instant)
		for (const categorie of CATEGORIES_TEMPS) {
			cumuls[categorie] += ventile[categorie]
		}
	}

	const totalMs = jours.reduce((total, jour) => total + totaliserJourMs(jour, instant), 0)

	const lignes: readonly LigneRapport[] = CATEGORIES_TEMPS.map((categorie) => ({
		categorie,
		dureeMs: cumuls[categorie],
		part: totalMs === 0 ? 0 : cumuls[categorie] / totalMs,
	}))

	return { lignes, totalMs }
}
