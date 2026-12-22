import type { JourISO } from './temps'

/**
 * Arithmétique d'une période de vacances — la validité de ses bornes et son
 * nombre de jours.
 *
 * Source des deux règles : **spec consolidée § 3, l.161-165** (modèle `Vacances`,
 * `date_debut` / `date_fin` / `motif`) et **l.173** — « la période court de
 * `date_debut` à `date_fin`, bornes comprises — du 10 au 24 août 2026 fait
 * 15 jours. Une période dont la fin est égale au début est valide : c'est une
 * fermeture d'un seul jour, et elle compte 1 jour. » Cette phrase a été écrite
 * dans la spec **avant** ce fichier (KR-013) : la section était muette, et une
 * valeur métier ne se décide jamais depuis le code ni depuis les données `VACS`
 * du prototype, non portables par déclaration du bundle.
 *
 * Fichier **pur** : aucune horloge, aucun stockage, aucune clé de persistance.
 * C'est ce qui le met dans `mutate` (`stryker.config.json`, **au même commit**,
 * KR-064) plutôt que dans un hook d'écran, où il serait à la fois hors du score de
 * mutation et hors de la table dorée (KR-043).
 *
 * Ce fichier ne porte **aucun total, aucune somme, aucune agrégation** : le compte
 * de jours d'UNE période n'est pas un cumul, et l'itération 1 de `vacances` ne
 * prépare rien pour `statistiques` (8).
 */

/**
 * Forme d'un jour civil, exactement celle que produit `cleJour` (`brain/utils/
 * temps.ts`) et celle que rend un `<input type="date">` : `AAAA-MM-JJ`, année sur
 * quatre chiffres comprise.
 */
const FORME_JOUR_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Millisecondes d'un jour civil **UTC**. En UTC il n'y a ni heure d'été ni
 * décalage : l'écart entre deux minuits UTC est toujours un multiple exact de
 * cette constante — c'est précisément ce qui permet de diviser sans arrondir.
 */
const MS_PAR_JOUR = 86_400_000

/**
 * La fin est-elle recevable pour ce début ?
 *
 * **Inclusif** : `estFinValide('2026-08-10', '2026-08-10')` vaut `true` — une
 * fermeture d'atelier d'un seul jour est une période légitime (spec consolidée
 * § 3, l.173). C'est la frontière à un caractère (`>=` contre `>`) que le score
 * de mutation existe pour tuer.
 *
 * **Contraste assumé et documenté avec `estFinApresDebut` (`brain/utils/heures.ts`)**,
 * qui lit « suivre » **strictement** (`09:00 → 09:00` refusé, CA-FRM-3, arbitrage
 * de cadrage de `creneaux`). Les deux features lisent le même verbe en sens
 * opposé, et ce n'est pas une incohérence (KR-065) : un créneau de vente à durée
 * nulle ne représente aucun temps de vente réel et polluerait le temps de travail
 * compté, tandis qu'une fermeture d'atelier d'un jour est un fait courant — et les
 * vacances ne comptent justement PAS dans le temps de travail (spec consolidée
 * § 1.4, l.68). Deux fonctions séparées, jamais un paramètre `strict` : un booléen
 * d'appelant ferait porter la règle par le site d'appel, où rien ne la sonde.
 *
 * Comparaison **lexicographique**, zéro `Date` : c'est ce que garantit la forme
 * `AAAA-MM-JJ` à longueur fixe, et c'est ce qui fait que le passage d'année se
 * range tout seul (« 2027-01-05 » > « 2026-12-20 ») sans arithmétique de
 * calendrier ni fuseau (KR-002).
 *
 * Aucune garde de forme, délibérément : la fonction est un **prédicat** d'écran,
 * appelée à chaque frappe sur un champ encore vide. Une chaîne vide n'est jamais
 * `>=` un jour bien formé, donc elle rend `false` — le garde-fou du formulaire dit
 * le vrai, et lever ici ferait tomber l'écran sur une saisie en cours. Le refus à
 * voix haute d'une forme illisible appartient à `nombreJoursPeriode`.
 */
export function estFinValide(dateDebut: JourISO, dateFin: JourISO): boolean {
	return dateFin >= dateDebut
}

/**
 * Le jour civil **UTC** que porte un instant, re-écrit en `AAAA-MM-JJ`.
 *
 * Sœur UTC de `cleJour` (`temps.ts`), qui lit les composantes **locales** et ne
 * peut donc pas servir ici : ce fichier ne manipule que des minuits UTC, et lire
 * un instant UTC avec des accesseurs locaux redécalerait tout d'un jour à l'ouest
 * de Greenwich — le défaut même que le choix d'UTC vient d'écarter.
 */
function jourUtcDe(date: Date): JourISO {
	const annee = date.getUTCFullYear().toString().padStart(4, '0')
	const mois = (date.getUTCMonth() + 1).toString().padStart(2, '0')
	const quantieme = date.getUTCDate().toString().padStart(2, '0')
	return `${annee}-${mois}-${quantieme}`
}

/**
 * Minuit **UTC** du jour civil `AAAA-MM-JJ`, une fois la garde passée.
 *
 * `Date.UTC(annee, mois - 1, quantieme)` explicitement, jamais
 * `new Date('AAAA-MM-JJ')` ni `new Date(annee, mois - 1, quantieme)` : la seconde
 * forme est construite en heure **locale**, donc deux minuits séparés par un
 * changement d'heure d'été n'y sont plus distants d'un multiple de 24 h — et le
 * `Math.round` qu'on ajouterait pour rattraper ce décalage masquerait ensuite
 * toute vraie erreur d'un demi-jour. En UTC il n'y a rien à arrondir.
 *
 * **La garde de calendrier compare le jour RE-ÉCRIT au jour reçu**, et non les
 * composantes une à une. Ce n'est pas un goût : la forme à deux jambes
 * (`getUTCMonth() !== mois - 1 || getUTCDate() !== quantieme`) a été écrite,
 * mesurée, et laisse un **survivant increvable** — remplacer la seconde jambe par
 * `false` ne change rien, parce qu'un quantième hors barème (`00`, `32`, le
 * 31 février) force TOUJOURS un changement de mois, et qu'aucune entrée ne peut
 * donc faire mentir le quantième sans faire mentir le mois d'abord. Un mutant
 * qu'aucun test ne peut tuer, dans un fichier que le score de mutation sonde
 * exprès. Une comparaison unique dit la même chose, sans jambe morte — même
 * discipline que les comparateurs en `if` francs d'`ordreVacances.ts`.
 *
 * Le message nomme `nombreJoursPeriode` en dur, sans paramètre `appelante` : cette
 * fonction-ci est privée et n'a qu'un seul appelant public — un paramètre à valeur
 * unique serait une abstraction sans appelant, et un mutant qui le viderait
 * survivrait à toute assertion portant sur le seul mot « mal formé ».
 */
function minuitUtc(jour: JourISO): number {
	const trouve = FORME_JOUR_ISO.exec(jour)
	if (trouve === null) {
		throw new Error(`nombreJoursPeriode — jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`)
	}

	const annee = Number(trouve[1])
	const mois = Number(trouve[2])
	const quantieme = Number(trouve[3])

	const date = new Date(Date.UTC(annee, mois - 1, quantieme))
	// `Date.UTC(aa, …)` mappe une année à deux chiffres sur 19xx : la remettre
	// explicitement rend la fonction juste sur toute la plage que la forme
	// `AAAA-MM-JJ` autorise (même parade que `decomposerJourCivil`, jourMois.ts).
	// Sans elle, « 0100-02-29 » passerait — l'an 2000 est bissextile, l'an 100 non.
	date.setUTCFullYear(annee)

	if (jourUtcDe(date) !== jour) {
		// Un « 2026-02-31 » se replierait sur le 3 mars sans un mot, et la période
		// compterait trois jours de trop — un nombre faux, affiché sans une ligne
		// d'erreur nulle part.
		throw new Error(`nombreJoursPeriode — jour inexistant au calendrier « ${jour} »`)
	}

	return date.getTime()
}

/**
 * Nombre de jours d'une période, **bornes comprises**.
 *
 * `nombreJoursPeriode('2026-08-10', '2026-08-24')` vaut **15**, et non 14 : la
 * valeur vient de la spec consolidée **§ 3, l.173**, écrite avant ce fichier. Une
 * fermeture d'un seul jour (`fin === début`) vaut **1**, jamais 0 — c'est le même
 * `+ 1`, et c'est lui que le score de mutation vient chercher.
 *
 * **Aucun `Math.round`, aucun `Math.abs`, aucun `Math.max`** : les deux bornes
 * sont des minuits UTC, donc leur écart est un multiple exact de `MS_PAR_JOUR`, et
 * la division tombe juste. Un arrondi ici absorberait silencieusement le jour de
 * décalage qu'une construction en heure locale introduirait — le rattrapage
 * masquerait exactement le défaut qu'il fait semblant de corriger.
 *
 * **Rend un nombre négatif** quand la fin précède le début, et c'est délibéré : ce
 * n'est pas à ce calcul de trancher la validité d'une période. `estFinValide` le
 * fait, `VacancesService.creer` s'en sert, et un `Math.max(0, …)` posé ici rendrait
 * « 0 j » pour une donnée corrompue, ce qui se lit comme une période vide au lieu
 * de se voir. Même doctrine que `dureeEcoulee` (`temps.ts`) sur l'horloge qui
 * recule.
 *
 * **Lève** sur une forme qui n'est pas `AAAA-MM-JJ` et sur un jour inexistant au
 * calendrier — deux messages distincts, jamais un seul : `2026-13-01` et `4/8/26`
 * sont deux défauts différents, et un message unique rendrait le second
 * indiscernable du premier dans un journal. Jamais `null` : un repli laisserait un
 * appelant écrire `?? 0`, c'est-à-dire afficher « 0 j » là où la saisie était
 * illisible.
 */
export function nombreJoursPeriode(dateDebut: JourISO, dateFin: JourISO): number {
	const debut = minuitUtc(dateDebut)
	const fin = minuitUtc(dateFin)
	return (fin - debut) / MS_PAR_JOUR + 1
}
