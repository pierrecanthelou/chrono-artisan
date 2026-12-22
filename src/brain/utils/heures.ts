/**
 * Heures civiles `HH:MM` — l'arithmétique d'une plage horaire saisie.
 *
 * **Ce fichier ne porte AUCUNE ligne `import`, aucune `Date`, aucune horloge.**
 * C'est un invariant greppable, et c'est la mitigation de KR-050 : une plage
 * horaire construite via `new Date(jour + 'T' + heure)` importerait le fuseau et
 * l'heure d'été dans un calcul qui n'en a aucun besoin, et rouvrirait KR-002. Ici
 * il n'y a que des entiers de minutes depuis minuit — rien qui puisse dériver
 * d'un jour à l'autre.
 *
 * Fichier **neuf** et non un ajout à `temps.ts`, qui manipule des instants
 * absolus avec horloge injectée : les mélanger inviterait précisément à
 * construire un instant depuis une date et une heure. Les séparer garde aussi
 * lisible le garde-fou « aucun fichier ne recule » du score de mutation, par
 * fichier (`stryker.config.json`, `mutate`).
 *
 * Ajout du 2026-08-28 (demande utilisatrice) : `dureeMsVersHHMM` /
 * `hhmmVersDureeMs`, le couple qui fait tenir une **durée** dans un
 * `<input type="time">`. Ce sont les mêmes minutes-depuis-minuit que ci-dessus,
 * lues comme une durée et non comme une heure de la journée — d'où le
 * placement ici plutôt que dans `temps.ts`, dont les instants sont absolus. La
 * borne haute est donc la même (`23:59`), et c'est une limite RÉELLE : un jour
 * civil ne porte pas plus de 24 h de travail.
 *
 * Ce qui n'est **pas** ici, délibérément : `dureeCreneauMinutes`. La conversion en
 * millisecondes vit dans ce fichier-ci parce que `formaterDureeHeuresMinutes`
 * (`brain/utils/temps.ts`, l.288) prend des **millisecondes** — une fonction
 * rendant des minutes laisserait le `× 60 000` de raccord dans un hook ou un
 * composant, c'est-à-dire hors du score de mutation ET hors de la table dorée,
 * exactement le trou que KR-050 nomme et que KR-043 avait déjà vu.
 */

/**
 * Heure civile locale au format `HH:MM`, deux chiffres de chaque côté — la forme
 * exacte que produit et que consomme un `<input type="time">`.
 *
 * Alias de `string` et non un type opaque : la garde de forme est portée par
 * `minutesDepuisMinuit`, qui **lève**, et une garde à l'exécution vaut plus ici
 * qu'un cast que n'importe quel appelant pourrait écrire.
 */
export type HeureHHMM = string

/**
 * Forme d'une heure civile : `HH:MM`, deux chiffres de chaque côté. Une heure de
 * longueur variable (`9:30`) n'est pas ce que rend un `<input type="time">`, et
 * l'accepter ferait entrer deux graphies pour la même heure dans la persistance.
 */
const FORME_HEURE_HHMM = /^(\d{2}):(\d{2})$/

const MINUTES_PAR_HEURE = 60
const MS_PAR_MINUTE = 60_000

/** Bornes d'un jour civil : `00:00` à `23:59`. Minuit de fin n'existe pas ici. */
const HEURE_MAX = 23
const MINUTE_MAX = 59

/**
 * Minutes écoulées depuis minuit — `09:30` vaut 570.
 *
 * **Lève** deux fois : sur une forme qui n'est pas `HH:MM`, et sur une heure hors
 * des bornes `00:00`–`23:59`. Deux messages distincts, jamais un seul : `24:00` et
 * `9:30` sont deux défauts de saisie différents, et un message unique rendrait le
 * second indiscernable du premier dans un journal.
 *
 * Jamais `null` : un repli laisserait un appelant écrire `?? 0`, c'est-à-dire
 * lire minuit là où la saisie était illisible.
 */
export function minutesDepuisMinuit(heure: HeureHHMM): number {
	const trouve = FORME_HEURE_HHMM.exec(heure)
	if (trouve === null) {
		throw new Error(`heures — heure mal formée « ${heure} » (attendu HH:MM)`)
	}

	const heures = Number(trouve[1])
	const minutes = Number(trouve[2])

	if (heures > HEURE_MAX) {
		throw new Error(`heures — heure hors bornes « ${heure} » (attendu 00:00 à 23:59)`)
	}
	if (minutes > MINUTE_MAX) {
		throw new Error(`heures — heure hors bornes « ${heure} » (attendu 00:00 à 23:59)`)
	}

	return heures * MINUTES_PAR_HEURE + minutes
}

/**
 * La fin suit-elle **strictement** le début ?
 *
 * Strict, et c'est la frontière à un caractère (`>` contre `>=`) que le score de
 * mutation existe pour tuer : `estFinApresDebut('09:00', '09:00')` vaut `false`.
 * Un créneau à durée nulle ne représente aucun temps de vente réel, il est
 * indistinguable d'un champ pas encore renseigné, et il polluerait « temps de
 * travail compté » sans valeur. Source : doc de critères **CA-FRM-3, l.134** —
 * « l'heure de fin doit **suivre** l'heure de début », lu strictement (arbitrage
 * de cadrage, `src/features/creneaux/specification.json`, resolved_decisions).
 *
 * Un créneau à cheval sur minuit (`22:00` → `02:00`) échoue ici, et c'est le
 * comportement voulu : le produit ne représente pas la traversée de minuit (une
 * date + des heures de jour), donc le garde-fou générique dit le vrai.
 */
export function estFinApresDebut(debut: HeureHHMM, fin: HeureHHMM): boolean {
	return minutesDepuisMinuit(fin) > minutesDepuisMinuit(debut)
}

/**
 * Durée d'une plage horaire, en **millisecondes** — de quoi alimenter directement
 * `formaterDureeHeuresMinutes` sans conversion de raccord chez l'appelant.
 *
 * **Lève** quand la fin ne suit pas le début, et ne rend jamais `null` : un repli
 * inviterait un `?? 0` chez l'appelant, donc « 0 min » affiché là où le contrat de
 * design impose « — » (canonique l.877). Une durée nulle lue comme une durée
 * mesurée est exactement le faux vert que ce fichier existe pour empêcher.
 */
export function dureeCreneauMs(debut: HeureHHMM, fin: HeureHHMM): number {
	if (!estFinApresDebut(debut, fin)) {
		throw new Error(
			`heures — la fin « ${fin} » ne suit pas le début « ${debut} », aucune durée n'est calculable`,
		)
	}
	return (minutesDepuisMinuit(fin) - minutesDepuisMinuit(debut)) * MS_PAR_MINUTE
}

/**
 * Minutes représentables par une durée au format `HH:MM` : `23:59` en vaut 1 439.
 * Borné par les mêmes constantes que l'heure civile, et pour cause — c'est le
 * même format à lire autrement.
 */
const MINUTES_MAX_DUREE = HEURE_MAX * MINUTES_PAR_HEURE + MINUTE_MAX

/**
 * Cette durée tient-elle dans un `HH:MM` ?
 *
 * **À appeler AVANT `dureeMsVersHHMM` sur toute donnée venue de la persistance.**
 * La conversion, elle, lève — c'est le bon régime pour une **écriture**, où une
 * valeur illisible doit crier. Ce n'est pas le bon régime en **rendu** : ce dépôt
 * n'a aucun `ErrorBoundary`, une levée pendant un rendu démonte donc l'arbre
 * entier, et la donnée concernée est **atteignable** — `fusionnerEcouleEnCours`
 * (`brain/seance/lectures.ts`) verse tout l'écoulé d'un intervalle en vol dans son
 * jour de début, sans plafond, donc une séance laissée tourner un week-end donne
 * une journée à plus de 24 h. `formaterDureeHeuresMinutes` (`temps.ts`) sait
 * l'afficher, et refuse délibérément de la clipper : un appelant de rendu se
 * replie donc sur elle plutôt que de faire tomber l'écran où l’artisane corrigerait.
 *
 * Un prédicat, jamais un `Math.min` : borner la valeur ici la **réparerait en
 * silence**, exactement ce que les deux fichiers refusent chacun de leur côté.
 */
export function estDureeRepresentableEnHHMM(dureeMs: number): boolean {
	if (dureeMs < 0) {
		return false
	}
	if (Math.floor(dureeMs / MS_PAR_MINUTE) > MINUTES_MAX_DUREE) {
		return false
	}
	return true
}

/**
 * Durée en millisecondes → `HH:MM`, la forme qu'un `<input type="time">` affiche
 * et rend. `9 300 000` (2 h 35) vaut `'02:35'`.
 *
 * Les secondes sont **tronquées**, jamais arrondies : le produit ne saisit ni
 * n'affiche de seconde, et arrondir ferait grandir une durée que personne n'a
 * modifiée au simple fait de la relire.
 *
 * **Lève** deux fois, jamais de repli — et c'est pourquoi un appelant de RENDU
 * demande d'abord à `estDureeRepresentableEnHHMM`. Sur une durée négative — qui n'est pas une
 * durée, et qu'un `Math.max(0, …)` afficherait comme « 00:00 », c'est-à-dire une
 * donnée corrompue déguisée en journée sans travail. Et au-delà de `23:59` — un
 * jour civil ne contient pas plus, la donnée est corrompue, et la tronquer la
 * ferait rentrer dans le champ en silence. Deux messages distincts : ce sont deux
 * défauts différents.
 */
export function dureeMsVersHHMM(dureeMs: number): HeureHHMM {
	if (dureeMs < 0) {
		throw new Error(`heures — durée négative « ${dureeMs} », aucune heure n'est représentable`)
	}

	const minutesTotales = Math.floor(dureeMs / MS_PAR_MINUTE)
	const heures = Math.floor(minutesTotales / MINUTES_PAR_HEURE)
	const minutes = minutesTotales - heures * MINUTES_PAR_HEURE

	if (heures > HEURE_MAX) {
		throw new Error(`heures — durée hors bornes « ${dureeMs} » (au plus 23:59 dans un jour)`)
	}

	return `${String(heures).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * `HH:MM` → durée en millisecondes. `'02:35'` vaut `9 300 000`.
 *
 * Réciproque exacte de `dureeMsVersHHMM` sur les durées à la minute près, et
 * **c'est la même garde de forme** qui s'applique : `minutesDepuisMinuit` lève sur
 * `9:30` comme sur `24:00`. Écrire une seconde garde ici la ferait diverger de la
 * première au premier changement.
 */
export function hhmmVersDureeMs(heure: HeureHHMM): number {
	return minutesDepuisMinuit(heure) * MS_PAR_MINUTE
}
