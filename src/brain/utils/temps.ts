/**
 * Primitives de temps du produit.
 *
 * Le domaine est un chronomètre : aucune unité qui calcule une durée ne lit
 * l'horloge ambiante. L'horloge est un paramètre, sans valeur par défaut, et la
 * règle ESLint `no-restricted-syntax` la rend non contournable dans tout `src/`
 * (KR-002). Seul `src/main.tsx` construit l'horloge réelle.
 *
 * Deux imports, dont un seul est exécutable, et aucun ne peut boucler :
 * `heures.ts` n'en porte aucun, par invariant greppable asserté
 * (`heures.test.ts`), et `regles.ts` n'importe que `heures.ts`. Les deux premiers
 * fichiers restent séparés — instants absolus ici, minutes depuis minuit là-bas —
 * et c'est `unionPlagesMs` qui fait le pont, dans ce sens-là seulement. Le second
 * est un `import type` **effacé au build** : il dit à quelle catégorie de temps
 * verse l'intervalle qui tourne, information sans laquelle « le gel porte sur
 * « Autre », jamais sur le cumul entier » (CA-AUT-4) ne serait pas exprimable ici.
 */
import type { CategorieTemps } from '../regles'

import { minutesDepuisMinuit, type HeureHHMM } from './heures'

/** Une horloge rend un instant absolu, en millisecondes depuis l'époque Unix. */
export type Horloge = () => number

/** Jour civil au format `AAAA-MM-JJ`. Sert de clé d'entrée de `JournéeTravail`. */
export type JourISO = string

/**
 * Durée écoulée entre deux instants absolus, en millisecondes.
 *
 * CA-TEC-3 : la durée est **recalculée** depuis les bornes d'intervalle stockées,
 * jamais accumulée tick par tick. Un onglet en arrière-plan, un téléphone qui
 * dort ou un re-rendu ne changent donc rien au temps enregistré.
 *
 * Soustraction pure, délibérément : elle rend une valeur négative si l'horloge
 * recule (correction NTP, changement d'heure système). Que faire d'un intervalle
 * à horloge régressive est une décision produit que la spec ne porte pas — elle
 * n'est donc pas prise ici, et surtout pas masquée par un `Math.max(0, …)` qui
 * transformerait le symptôme en silence.
 */
export function dureeEcoulee(debut: number, instant: number): number {
	return instant - debut
}

/**
 * Jour civil **local** d'un instant absolu.
 *
 * Local et non UTC : le rattachement d'une séance se fait au jour tel que l’artisane
 * le vit dans son atelier. Une séance qui traverse minuit est rattachée à son jour
 * de début — doc de critères § 14, point ouvert nº 4, tranché.
 *
 * `new Date(instant)` est une conversion pure d'un horodatage déjà injecté, pas une
 * lecture d'horloge : c'est exactement pourquoi la règle ESLint ne vise que la
 * forme sans argument, `new Date()`.
 */
export function cleJour(instant: number): JourISO {
	const date = new Date(instant)
	const annee = date.getFullYear().toString().padStart(4, '0')
	const mois = (date.getMonth() + 1).toString().padStart(2, '0')
	const jour = date.getDate().toString().padStart(2, '0')
	return `${annee}-${mois}-${jour}`
}

/** Ce qu'une entrée de `JournéeTravail` vaut après fermeture d'un intervalle. */
export type FluxJournee = {
	readonly jour: JourISO
	readonly dureeCumuleeMs: number
}

/**
 * Cumul du jour après fermeture d'un intervalle.
 *
 * Fonction **pure** : trois nombres injectés, aucune horloge, aucun accès au
 * stockage. Elle vit ici et non dans `SeanceService` pour une raison précise :
 * c'est le seul calcul métier de l'itération, et le score de mutation ne sonde
 * que les fichiers de calcul de `brain/` (docs/WORKFLOW.md § Score de mutation).
 * Laissée en ligne dans le service, l'addition ne serait tenue par rien.
 *
 * `cumuleMs` vaut 0 quand l'entrée du jour n'existe pas encore — ce défaut est
 * posé par l'appelant, qui seul sait distinguer « pas d'entrée » de « entrée à
 * zéro ». Le jour est celui du **début** de l'intervalle : une séance à cheval
 * sur minuit est rattachée à son jour de début (doc de critères § 14, point
 * ouvert nº 4, tranché — même règle que `cleJour`).
 */
export function cumulerIntervalle(debut: number, fin: number, cumuleMs: number): FluxJournee {
	return { jour: cleJour(debut), dureeCumuleeMs: cumuleMs + dureeEcoulee(debut, fin) }
}

/** Un intervalle déjà refermé — deux bornes absolues, jamais une durée. */
export type IntervalleClos = {
	readonly debut: number
	readonly fin: number
}

/**
 * Une plage horaire occupée dans la journée — les deux bornes d'un créneau de
 * vente, telles qu'elles ont été saisies.
 *
 * `HeureHHMM` et non deux instants absolus, délibérément : un créneau est saisi
 * en heures civiles (`<input type="time">`) et n'a aucune borne d'intervalle
 * figée. Reconstruire un instant depuis `jour + heure` importerait fuseau et
 * heure d'été dans un calcul qui n'en a aucun besoin (KR-050) — d'où le passage
 * par `minutesDepuisMinuit`, et par lui seul.
 *
 * `debut` / `fin` et non `heureDebut` / `heureFin` : c'est une plage de la
 * journée, pas un `Creneau`. Ce fichier ne connaît ni les types de créneau, ni
 * les lieux, ni les clés de persistance — l'appelant projette.
 */
export type PlageJour = {
	readonly debut: HeureHHMM
	readonly fin: HeureHHMM
}

/**
 * Durée **couverte** par un ensemble de plages, en millisecondes — l'union, jamais
 * la somme.
 *
 * Doc de critères § 14 point 14, cas 8 : deux créneaux disjoints s'additionnent
 * (marché 9 h–12 h puis boutique 12 h–19 h font dix heures), mais deux créneaux
 * qui se **recouvrent** ne comptent leur intersection qu'une fois (9 h–14 h et
 * 12 h–19 h font dix heures, pas douze). Sous l'enveloppe, chaque plage est du
 * temps occupé : additionner les recouvrements gonflerait le temps de travail
 * d'un jour sans qu'une ligne d'erreur ne le dise.
 *
 * Le résultat ne dépend **pas de l'ordre d'entrée** : les plages viennent d'un
 * `keys()` dont l'ordre d'énumération n'est pas un contrat, et rien n'ordonne les
 * créneaux d'un même jour. Le tri est donc fait ici, sur la borne de début.
 *
 * Une plage **dégénérée** (`fin` au plus tôt que `debut`) compte pour zéro et ne
 * retranche jamais rien : `CreneauService.creer` la refuse déjà à la saisie
 * (CA-FRM-3, lu strictement), donc elle ne peut venir que d'une donnée corrompue.
 * Elle ne lève pas — l'Accueil n'a pas d'`ErrorBoundary` derrière lui (KR-069) et
 * une plage illisible ne doit pas démonter l'écran ; elle ne se soustrait pas non
 * plus, ce qui ferait *disparaître* du temps réellement travaillé. Une heure mal
 * **formée**, elle, lève toujours : c'est `minutesDepuisMinuit` qui parle, et une
 * graphie que le produit n'écrit jamais n'est pas un cas de métier.
 */
export function unionPlagesMs(plages: readonly PlageJour[]): number {
	const bornes = plages
		.map((plage) => ({
			debut: minutesDepuisMinuit(plage.debut),
			fin: minutesDepuisMinuit(plage.fin),
		}))
		.sort((a, b) => a.debut - b.debut)

	// Balayage en une passe, sans aucune comparaison de chevauchement : `<` contre
	// `<=` sur deux plages jointives (12 h–12 h) donnerait le MÊME total, donc un
	// mutant équivalent — un survivant increvable dans un fichier sondé exprès
	// (même discipline que les comparateurs en deux `if` francs d'`ordreSeances`).
	// Ici il n'y a que deux maxima : la part utile d'une plage commence après ce qui
	// est déjà couvert, et une plage entièrement couverte — ou dégénérée — ajoute
	// exactement zéro sans qu'aucune branche ne l'écrive.
	let couvertesMinutes = 0
	let couvertJusqua = 0
	for (const borne of bornes) {
		const debutUtile = Math.max(borne.debut, couvertJusqua)
		const finUtile = Math.max(borne.fin, debutUtile)
		couvertesMinutes += finUtile - debutUtile
		couvertJusqua = finUtile
	}

	return couvertesMinutes * MS_PAR_MINUTE
}

/**
 * Tout ce qu'il faut pour totaliser un jour, en **primitives** : aucune clé de
 * persistance, aucun type de service.
 *
 * C'est ce qui garde `temps.ts` sans dépendance vers `SeanceService.ts` ou
 * `persistenceKeys.ts` (le cycle serait immédiat, `SeanceService` important déjà
 * ce fichier) : l'appelant lit les clés du jour et n'en passe ici que des nombres.
 *
 * `cumulesFabricationMs` porte des cumuls déjà agrégés par séance (`journee/<jour>/
 * <idSeance>.dureeCumuleeMs`), `autresClos` des couples de bornes (`autre/<jour>/
 * <id>`), et `intervalleEnCours` l'unique intervalle qui tourne — tous types
 * confondus (KR-001), `null` quand rien ne tourne.
 *
 * `plages` porte les créneaux de vente du jour (`creneau/<jour>/<id>`), projetés
 * en deux bornes horaires. Champ **requis, jamais optionnel à défaut `[]`** : un
 * appelant câblé sans créneaux rendrait un total faux **en silence**, et il n'y a
 * que deux sites de construction dans tout le dépôt — les deux doivent rougir
 * plutôt que de se replier sur un tableau vide plausible.
 */
export type SourcesJour = {
	readonly jour: JourISO
	readonly cumulesFabricationMs: readonly number[]
	readonly autresClos: readonly IntervalleClos[]
	readonly plages: readonly PlageJour[]
	/**
	 * La durée « Autre » **imposée** au jour par l’artisane (`ajustement-autre/<jour>`),
	 * ou `null` quand elle n'a rien posé — CA-AUT-1.
	 *
	 * Valeur **absolue** : elle REMPLACE la somme mesurée du jour, elle ne s'y
	 * ajoute jamais (KR-021, règle étendue ici au-delà de la fabrication). C'est
	 * `autreDuJourMs` qui l'applique, et lui seul.
	 *
	 * Champ **requis, jamais optionnel à défaut `null`**, exactement comme
	 * `plages` : un appelant câblé sans ajustement rendrait un total faux **en
	 * silence** — les deux sites de construction du dépôt doivent rougir plutôt que
	 * de se replier sur une absence plausible.
	 */
	readonly autreImposeMs: number | null
	/**
	 * L'unique intervalle qui tourne (KR-001), `null` quand rien ne tourne, avec
	 * **la catégorie à laquelle il verse son écoulé**.
	 *
	 * La catégorie descend jusqu'ici — elle ne vivait que dans
	 * `SourcesJourVentilables` avant l'itération 1 de `autre` — parce que KR-076 a
	 * besoin d'un site de vérité unique : sans elle, `totaliserJourMs` ne saurait
	 * pas distinguer l'« Autre » en cours (gelé par un ajustement) de la
	 * fabrication en cours (qui continue de courir, CA-AUT-4). La décision de
	 * catégorie appartient à l'appelant, qui seul lit la cible du chronomètre.
	 */
	readonly intervalleEnCours: {
		readonly debut: number
		readonly categorie: CategorieTemps
	} | null
}

/**
 * Le temps « Autre » d'un jour, en millisecondes — **le site unique** de la règle
 * de substitution (CA-AUT-1, CA-AUT-4, KR-076).
 *
 * Deux régimes, et un seul endroit où ils se décident :
 *
 *  · `autreImposeMs === null` — le jour vaut sa **mesure** : la somme de ses
 *    intervalles « Autre » clos, plus l'écoulé de l'« Autre » qui tourne s'il a
 *    commencé ce jour-là ;
 *  · `autreImposeMs !== null` — le jour vaut **exactement** la durée posée. La
 *    somme mesurée n'est pas augmentée, elle est **remplacée** (doc de critères
 *    § 3 bis, CA-AUT-1 : « La valeur saisie est la durée totale du jour
 *    (absolue) […] Elle remplace le cumul mesuré du jour »), et l'intervalle
 *    « Autre » en cours est **ignoré** — c'est la dérogation nommée à CA-CHR-1
 *    du critère CA-AUT-4, et elle est **bornée à « Autre »** : la fabrication en
 *    cours, elle, continue de courir (`totaliserJourMs` l'ajoute à part).
 *
 * KR-076 en une ligne : une implémentation qui **additionnerait** l'en-cours à la
 * valeur imposée ferait retomber un jour de 2 h 05 à 2 h 00 au moment où « Autre »
 * s'arrête — du temps mesuré avalé en silence, sans qu'une seule ligne d'erreur ne
 * le dise. D'où l'unicité de ce site : `totaliserJourMs` et `ventilerJourMs`
 * l'appellent tous les deux, aucun ne réécrit la règle.
 *
 * L'intervalle n'est compté que s'il a **commencé** ce jour-là, même règle que
 * `cleJour` et `cumulerIntervalle` — un chronomètre ouvert la veille et toujours
 * actif appartient à la veille (doc de critères § 14, point ouvert nº 4, tranché).
 *
 * `categorie !== 'autre'` plutôt qu'un aiguillage exhaustif : ce n'est pas un
 * dispatch sur l'union mais **une garde de catégorie**, et une cinquième catégorie
 * de temps ne changerait rien ici — seul l'« Autre » compte dans ce terme-là.
 *
 * Une durée imposée **négative** ou non finie n'est pas rattrapée ici : la garde
 * vit à l'écriture (`SeanceService.ajusterAutreDuJour`, qui lève) et à la lecture
 * de la persistance (qui écarte l'entrée corrompue comme une entrée absente). Un
 * `Math.max(0, …)` posé ici masquerait le seul symptôme visible, comme partout
 * ailleurs dans ce fichier.
 */
export function autreDuJourMs(sources: SourcesJour, instant: number): number {
	if (sources.autreImposeMs !== null) {
		return sources.autreImposeMs
	}

	const closMs = sources.autresClos.reduce(
		(total, intervalle) => total + dureeEcoulee(intervalle.debut, intervalle.fin),
		0,
	)
	const enCours = sources.intervalleEnCours
	if (
		enCours === null ||
		enCours.categorie !== 'autre' ||
		cleJour(enCours.debut) !== sources.jour
	) {
		return closMs
	}
	return closMs + dureeEcoulee(enCours.debut, instant)
}

/**
 * Temps de travail total d'un jour, en millisecondes — « exactement ce que la
 * persistance écrirait si tout s'arrêtait à cet instant ».
 *
 * Fonction **pure**, horloge en paramètre : c'est elle qui rend CA-CHR-1
 * assertable sans attendre une seconde de temps mural, et qui interdit tout
 * ticker — le nombre est une vue recalculée, jamais un compteur accumulé.
 *
 * L'intervalle en cours n'est compté que s'il a **commencé** ce jour-là : un
 * chronomètre ouvert la veille et toujours actif appartient à la veille (doc de
 * critères § 14, point ouvert nº 4, tranché — même règle que `cleJour` et
 * `cumulerIntervalle`, jamais une seconde règle qui divergerait).
 *
 * **Le terme « Autre » n'est pas calculé ici** : il est demandé à `autreDuJourMs`,
 * site unique de la substitution (CA-AUT-1) et de son corollaire, le gel de la
 * seule part « Autre » sous ajustement (CA-AUT-4, KR-076). Le total du jour reste
 * donc `max(union des plages, fabrication + en-cours de fabrication + « Autre » du
 * jour)` : un ajustement posé pendant qu'une séance tourne ne gèle que sa moitié,
 * et la fabrication continue d'avancer comme l'exige CA-CHR-1.
 *
 * **La règle de l'enveloppe** (doc de critères § 14 point 14, décision du
 * 2026-08-27 relue avec l’artisane le 2026-08-28) : un créneau marché/boutique est une
 * plage horaire que la fabrication et l'« Autre » **ventilent**, jamais un terme
 * qui s'ajoute. D'où `max` et non `+` — une journée de dix heures en boutique dont
 * six de fabrication compte dix heures (cas 4, 5, 6), et non seize. Le `max` ne
 * plafonne pas pour autant : douze heures de fabrication dans une plage de dix en
 * comptent douze (cas 9), l'enveloppe s'étire. Additionner ferait compter deux fois
 * la même minute ; plafonner ferait *disparaître* du temps réellement travaillé.
 *
 * Les vacances n'entrent dans aucun terme, et ce n'est pas un oubli : une période
 * de vacances est un **marqueur**, pas une enveloppe — elle n'interdit ni de
 * chronométrer ni de saisir un créneau, elle n'explique que les creux (cas 7).
 * `vacances/` n'est donc lu par personne ici.
 *
 * Conséquence à connaître du `max` : sans aucune plage, `unionPlagesMs([])` vaut 0,
 * donc une somme **négative** (horloge qui recule) ressort à zéro. Ce n'est pas un
 * `Math.max(0, …)` posé pour masquer le symptôme — c'est la même comparaison que
 * le cas 9, et `dureeEcoulee` continue, elle, de rendre sa valeur négative telle
 * quelle à qui la lit directement.
 */
export function totaliserJourMs(sources: SourcesJour, instant: number): number {
	const fabricationMs = sources.cumulesFabricationMs.reduce((total, cumule) => total + cumule, 0)
	// L'écoulé de l'intervalle en cours est versé ICI **sauf** quand il vise
	// « Autre » : ce cas-là appartient entièrement à `autreDuJourMs`, qui décide
	// s'il compte ou s'il est gelé par un ajustement (KR-076). Le compter des deux
	// côtés le doublerait ; ne le compter d'aucun ferait disparaître le temps d'une
	// séance en cours.
	const enCours = sources.intervalleEnCours
	const enCoursHorsAutreMs =
		enCours !== null && enCours.categorie !== 'autre' && cleJour(enCours.debut) === sources.jour
			? dureeEcoulee(enCours.debut, instant)
			: 0
	return Math.max(
		unionPlagesMs(sources.plages),
		fabricationMs + enCoursHorsAutreMs + autreDuJourMs(sources, instant),
	)
}

/**
 * Temps de fabrication total d'UNE séance, en millisecondes — « exactement ce que
 * la persistance écrirait si tout s'arrêtait à cet instant » (spec consolidée
 * § 1.5, l.73 : « Temps de fabrication = somme des durées des journées de travail
 * de la séance »).
 *
 * Fonction **pure**, horloge en paramètre, même patron que `totaliserJourMs` — et
 * pour la même raison : c'est le dénominateur du rapport unitaire, donc le nombre
 * dont dépend la seule question du produit. Laissée en ligne dans `SeanceService`,
 * cette addition ne serait tenue par rien (le service mélange persistance et
 * machine à états, il est hors du périmètre muté).
 *
 * Deux différences avec `totaliserJourMs`, toutes deux voulues :
 *  · **aucun filtre de jour** — une séance n'a pas de date propre, son temps est
 *    la somme de TOUTES ses journées (spec consolidée § 1.2) ;
 *  · `intervalleEnCours` est **déjà filtré par l'appelant** : il ne vaut non-`null`
 *    que si l'intervalle actif vise cette séance-là. Rendre ce filtrage à cette
 *    fonction lui ferait connaître les cibles de chronomètre, donc `regles.ts`,
 *    pour un test de plus qui vit déjà dans `SeanceService` (KR-001 / KR-011).
 */
export function totaliserFabricationSeanceMs(
	cumulesJournaliers: readonly number[],
	intervalleEnCours: { readonly debut: number } | null,
	instant: number,
): number {
	const versesMs = cumulesJournaliers.reduce((total, cumule) => total + cumule, 0)
	const enCoursMs =
		intervalleEnCours === null ? 0 : dureeEcoulee(intervalleEnCours.debut, instant)
	return versesMs + enCoursMs
}

/**
 * Le temps de fabrication d'une séance **tel qu'il s'affiche** à un instant
 * donné, à partir d'une lecture déjà faite — itération 15, demande utilisatrice
 * du 2026-08-24 (« un chrono pour connaître le temps qu'elle met dans une
 * création », mis à jour en direct, à la minute).
 *
 * `totalALaLectureMs` est ce que `listerSeances()` a rendu, dont le contrat dit
 * déjà « exactement ce que la persistance écrirait si tout s'arrêtait à cet
 * instant » : l'écoulé de l'intervalle en cours y est **déjà compté**
 * (`ResumeSeance`). Cette fonction n'ajoute donc que ce qui s'est écoulé
 * **depuis la lecture**, et seulement si le chronomètre de cette séance-là
 * tournait au moment où elle a été faite.
 *
 * Ce n'est pas une accumulation tic par tic : les deux bornes sont des instants
 * absolus, et la valeur ne dépend ni du nombre de re-rendus, ni du fait qu'un
 * onglet ait dormi entre les deux. Un téléphone verrouillé une heure rend la
 * bonne durée au réveil, sans avoir tiqué une seule fois — c'est la même
 * propriété que `dureeEcoulee`, dont elle se sert.
 *
 * `enCours` vient de l'intervalle actif, JAMAIS du statut affiché de la séance :
 * c'est l'intervalle qui a décidé si `listerSeances()` comptait un écoulé, donc
 * lui seul qui dit si ce total continue de croître. Les deux lectures peuvent
 * diverger le temps d'une course (`chronometre/specification.json`,
 * `open_questions`) ; s'aligner sur le statut ferait alors sauter le nombre.
 *
 * `instant < instantLecture` (horloge qui recule) rend une valeur **plus
 * petite** que le total lu, sans garde : même arbitrage que `dureeEcoulee`, dont
 * le docblock refuse le `Math.max(0, …)` qui transformerait le symptôme en
 * silence.
 */
export function dureeFabricationVueMs(
	totalALaLectureMs: number,
	instantLecture: number,
	instant: number,
	enCours: boolean,
): number {
	if (!enCours) {
		return totalALaLectureMs
	}
	return totalALaLectureMs + dureeEcoulee(instantLecture, instant)
}

/**
 * Une correction manuelle du temps de fabrication d'UNE journée (CA-FIN-7, spec
 * consolidée § 1.2, l.42 : « Le temps de fabrication peut aussi être ajusté
 * manuellement (ajout ou retrait) sur une journée donnée, en plus du chronomètre,
 * par pas de 5 minutes »).
 *
 * `dureeCumuleeMs` est une valeur **absolue** — le cumul que la journée doit valoir
 * après correction — et jamais le delta que l’artisane vient d'ajouter ou de retirer.
 * Le geste à l'écran est bien un « + » / « − » ; ce qui traverse le contrat est son
 * résultat. C'est ce qui ferme KR-021 : le cumul affiché à l'écran contient déjà
 * l'écoulé de l'intervalle en cours, et un delta additionné à ce même cumul
 * compterait ce temps-là deux fois, sans qu'aucune ligne d'erreur ne le dise.
 *
 * Même forme que `FluxJournee`, type distinct exprès : l'un est ce qu'une journée
 * **vaut**, l'autre ce que quelqu'un **décide** qu'elle vaut. Les confondre ferait
 * accepter une sortie de calcul comme une saisie, et inversement.
 */
export type AjustementJournee = {
	readonly jour: JourISO
	readonly dureeCumuleeMs: number
}

/**
 * Ce que rend la composition des journées et de leurs corrections : la liste
 * fusionnée et son total, **cohérents entre eux par construction**.
 *
 * Les deux d'un bloc, jamais deux appels : le total et la liste se lisent côte à
 * côte à l'écran de clôture (carte « Fabrication » et lignes de journées), et un
 * total qui ne serait pas la somme de ce qui est affiché est un défaut que rien
 * d'autre ne rattrape.
 */
export type JourneesAjustees = {
	readonly journees: readonly FluxJournee[]
	readonly totalMs: number
}

/**
 * Les journées d'une séance une fois les corrections manuelles appliquées, triées
 * par jour croissant, une entrée par jour, plus leur total.
 *
 * Fonction **pure** : deux listes injectées, aucune horloge, aucun accès au
 * stockage, aucune connaissance des clés de persistance ni des identifiants de
 * séance — c'est ce qui la garde ici, dans le périmètre du score de mutation
 * (docs/WORKFLOW.md § Score de mutation), plutôt qu'en ligne dans `terminerImpl`
 * où l'arithmétique ne serait tenue par rien. L'appelant recompose l'`idSeance`
 * de ses entrées persistées à partir de cette sortie.
 *
 * Trois règles, toutes tranchées au raffinage it3 (§ 8 désaccord 4) :
 *  · un ajustement **remplace** le cumul de son jour, il ne s'y ajoute jamais
 *    (KR-021) — y compris quand ce jour est celui du flush de l'intervalle en
 *    cours, cas où additionner double-compterait le temps déjà affiché ;
 *  · un jour qu'aucune entrée ne portait est **créé** — l’artisane peut poser du temps
 *    sur une journée où le chronomètre n'a jamais tourné ;
 *  · un ajustement à zéro reste une entrée à zéro, il n'efface pas la journée : une
 *    journée remise à zéro est une valeur mesurée, pas une journée qui n'existe pas.
 *
 * Ce que cette fonction ne fait **pas** : refuser une durée négative ou non finie.
 * Le refus appartient à la garde de saisie du service (`exigerSaisieValide`), qui
 * lève à voix haute au lieu d'écrire — ici, un `Math.max(0, …)` masquerait la
 * saisie fautive en la rendant plausible.
 *
 * Précondition sur `journees` : au plus une entrée par jour. Elle est garantie par
 * construction chez les deux appelants — la clé `journee/<jour>/<idSeance>` est
 * unique pour un couple donné, et la vue de clôture fusionne déjà l'écoulé en cours
 * dans l'entrée de son jour. Un doublon en entrée serait donc un défaut d'appelant,
 * pas un cas de métier à arbitrer ici.
 */
export function appliquerAjustementsJournees(
	journees: readonly FluxJournee[],
	ajustements: readonly AjustementJournee[],
): JourneesAjustees {
	const cumulParJour = new Map<JourISO, number>()
	for (const journee of journees) {
		cumulParJour.set(journee.jour, journee.dureeCumuleeMs)
	}
	for (const ajustement of ajustements) {
		// `set` et non `+=` : c'est ici, en une ligne, que KR-021 se joue.
		cumulParJour.set(ajustement.jour, ajustement.dureeCumuleeMs)
	}

	// Tri sur les **clés**, qui sont des chaînes `AAAA-MM-JJ` : l'ordre
	// lexicographique par défaut de `sort()` EST l'ordre chronologique, c'est ce que
	// garantit le remplissage sur quatre chiffres de `cleJour`. Pas de comparateur
	// écrit à la main — il n'y en a donc aucun à faire diverger d'une copie à
	// l'autre. Le `?? 0` est inatteignable (la clé sort de la carte elle-même) et
	// n'existe que pour le typage, comme le `?? racine` d'`ecranCourant`.
	const fusionnees: readonly FluxJournee[] = [...cumulParJour.keys()].sort().map((jour) => ({
		jour,
		dureeCumuleeMs: cumulParJour.get(jour) ?? 0,
	}))

	return {
		journees: fusionnees,
		totalMs: fusionnees.reduce((total, journee) => total + journee.dureeCumuleeMs, 0),
	}
}

/** 60 000 ms dans une minute, 60 minutes dans une heure — nommées, jamais nues. */
const MS_PAR_MINUTE = 60_000
const MINUTES_PAR_HEURE = 60

/**
 * Durée rendue lisible, **à la minute** : « 2 h 17 » au-dessus de l'heure,
 * « 45 min » en dessous.
 *
 * Format relu dans `docs/Atelier - critères d'acceptance.md`, CA-CHR-1 (« le
 * cumul de la journée au format « 2 h 17 » […] Pas de temps réel »), jamais dans
 * le prototype ni dans le code. Jamais de secondes, jamais de zéro devant les
 * heures, jamais de pluriel sur « h », minutes toujours sur deux chiffres.
 *
 * Un cumul nul rend **« 0 min »**, jamais « 0 h 00 » : zéro minute est une valeur
 * mesurée légitime, et l'écrire en heures ferait passer une journée vide pour une
 * journée pleine à zéro.
 *
 * Troncature, et pas d'arrondi : une minute entamée n'est pas une minute faite —
 * même arithmétique que le reste du domaine, où la seconde ne s'affiche jamais.
 *
 * Une durée **négative** n'est pas clippée à zéro (même invariant que
 * `dureeEcoulee`) : « -1 h 30 » sort tel quel. Que faire d'une horloge régressive
 * est une décision produit que la spec ne porte pas — un `Math.max(0, …)` la
 * prendrait en douce et effacerait le seul symptôme visible.
 */
export function formaterDureeHeuresMinutes(ms: number): string {
	const minutesTotales = Math.trunc(ms / MS_PAR_MINUTE)
	const heures = Math.trunc(minutesTotales / MINUTES_PAR_HEURE)
	if (heures === 0) {
		return `${minutesTotales} min`
	}
	// Le signe est porté par les heures : `Math.abs` évite « -1 h -30 ».
	const minutes = Math.abs(minutesTotales % MINUTES_PAR_HEURE)
	return `${heures} h ${minutes.toString().padStart(2, '0')}`
}
