import type { JourISO } from './temps'

/**
 * Ordre d'affichage de la liste « Vacances » — antichronologique sur la date de
 * **début** de période (CA-LST-1), départagé par instant de création décroissant
 * (CA-FRM-6 : la nouvelle entrée est visible, donc en tête même quand une période
 * commençant le même jour existe déjà).
 *
 * Le tri porte sur `date_debut` et non sur `date_fin` (spec consolidée § 3,
 * l.161-165, où les deux bornes sont deux champs distincts) : c'est la borne par
 * laquelle l’artisane désigne une période — « les vacances d'août » commencent en
 * août, quelle que soit leur fin — et c'est la seule des deux qui range une
 * période à cheval sur deux mois d'une manière stable.
 *
 * Fonction **pure** : deux objets injectés, aucune horloge, aucun accès au
 * stockage, aucune clé de persistance. C'est ce qui la garde ici plutôt qu'en
 * ligne dans `VacancesService.lister`, qui fait de l'I/O et reste hors du
 * périmètre du score de mutation (docs/WORKFLOW.md § Score de mutation) : un
 * comparateur laissé dans le service ne serait tenu par rien, et « le plus récent
 * en premier » est exactement le genre de règle qu'un test de forme laisse passer
 * — une liste triée par hasard a l'air triée. Même motif qu'`ordreCreneaux.ts`,
 * `ordreSeances.ts` et `ordreModeles.ts`, inclus volontairement pour la même
 * raison.
 */

/**
 * Ce qu'il faut pour classer une période, en **primitives** : jamais la
 * `PeriodeVacances` entière, jamais un type de service.
 *
 * Ce n'est pas un goût de signature — c'est ce qui supprime le cycle qui naîtrait
 * entre ce fichier et `VacancesService.ts`, lequel l'importe (précédents
 * `CleTriCreneau` et `CleTriModele`). Un comparateur qui connaîtrait le motif, la
 * date de fin ou l'identifiant ne serait déjà plus une règle d'affichage.
 *
 * `dateDebut` est la borne **saisie** de la période, celle qui vit dans la valeur
 * persistée avec sa jumelle `dateFin` — jamais un jour lu dans la clé, qui ne
 * porte que l'identifiant (KR-067).
 */
export type CleTriPeriode = {
	readonly dateDebut: JourISO
	/** Horodatage absolu de création, en millisecondes. */
	readonly creeLe: number
}

/**
 * Ordre **total** : date de début décroissante, puis `creeLe` décroissant.
 *
 * La comparaison de dates est lexicographique — c'est ce que garantit la forme
 * `AAAA-MM-JJ`, année complétée sur quatre chiffres, et c'est ce qui fait que le
 * passage d'année se range tout seul (« 2027-01-05 » > « 2026-12-20 ») sans
 * arithmétique de calendrier. Une période à cheval sur deux années se range donc
 * par sa borne de début, exactement comme les autres.
 *
 * Le second critère n'est pas décoratif : deux périodes déclarées le même jour de
 * début sont possibles (aucune garde de chevauchement n'existe en itération 1, et
 * une saisie corrigée par une seconde saisie est le cas courant). Sans lui, leur
 * ordre dépendrait de l'ordre d'énumération de `keys()` — donc du suffixe
 * aléatoire de leurs identifiants : vert par chance un jour, rouge le lendemain.
 *
 * **Quatre `if` francs, zéro arithmétique**, et c'est une contrainte de mesure,
 * pas un goût :
 *  · sous un `!==` suivi d'un ternaire, le mutant `<=` est **équivalent** (le bloc
 *    n'est atteint que si les deux valeurs diffèrent) — un survivant que rien ne
 *    peut tuer, dans un fichier que le score de mutation sonde exprès ;
 *  · une soustraction finale (`b.creeLe - a.creeLe`) sortirait le départage du jeu
 *    des `RelationalOperator` et ne dirait plus rien du cas « même instant ».
 *
 * Sous cette forme-ci, chacun des quatre `<`/`>` change le sort d'un cas d'égalité
 * et se fait tuer par le test de départage ou par celui de stabilité.
 *
 * La retombée `0` (même début **et** même milliseconde de création) reste
 * possible : `Array.prototype.sort` est stable depuis ES2019, donc l'ordre livré
 * reste déterministe. Départager plus loin demanderait l'identifiant, que ce type
 * ne porte pas exprès.
 */
export function comparerPeriodes(a: CleTriPeriode, b: CleTriPeriode): number {
	if (a.dateDebut < b.dateDebut) {
		// `a` commence plus tôt : il passe APRÈS. L'ordre est antichronologique,
		// donc l'inverse de la comparaison naturelle des chaînes.
		return 1
	}
	if (a.dateDebut > b.dateDebut) {
		return -1
	}
	if (a.creeLe < b.creeLe) {
		// Même début : la dernière enregistrée passe en tête (CA-FRM-6).
		return 1
	}
	if (a.creeLe > b.creeLe) {
		return -1
	}
	return 0
}
