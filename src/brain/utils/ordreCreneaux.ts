import type { JourISO } from './temps'

/**
 * Ordre d'affichage de la liste « Marchés / Boutiques » — antichronologique
 * (CA-LST-1), départagé par instant de création décroissant (CA-FRM-6 : « la
 * nouvelle entrée visible », donc en tête même sur un jour déjà peuplé).
 *
 * Fonction **pure** : deux objets injectés, aucune horloge, aucun accès au
 * stockage, aucune clé de persistance. C'est ce qui la garde ici plutôt qu'en
 * ligne dans `CreneauService.lister`, qui fait de l'I/O et reste hors du
 * périmètre du score de mutation (docs/WORKFLOW.md § Score de mutation) : un
 * comparateur laissé dans le service ne serait tenu par rien, et « le dernier
 * enregistré en premier » est exactement le genre de règle qu'un test de forme
 * laisse passer — une liste triée par hasard a l'air triée. Même motif
 * qu'`ordreSeances.ts` et `ordreModeles.ts`, inclus volontairement pour la même
 * raison.
 */

/**
 * Ce qu'il faut pour classer un créneau, en **primitives** : jamais le `Creneau`
 * entier, jamais un type de service. Un comparateur qui connaîtrait le lieu, le
 * type ou l'identifiant ne serait plus une règle d'affichage — et ce type
 * structurel supprime au passage le cycle qui naîtrait entre ce fichier et
 * `CreneauService.ts`, lequel l'importe (précédent `CleTriModele`).
 *
 * `jour` est le jour **saisi** du créneau, celui qui vit dans sa clé de
 * persistance (`creneau/<jour>/<id>`) et que `lister()` recompose par
 * `decomposerCleCreneau` — jamais un jour dérivé d'un horodatage.
 */
export type CleTriCreneau = {
	readonly jour: JourISO
	/** Horodatage absolu de création, en millisecondes. */
	readonly creeLe: number
}

/**
 * Ordre **total** : jour décroissant, puis `creeLe` décroissant.
 *
 * La comparaison de jours est lexicographique — c'est ce que garantit la forme
 * `AAAA-MM-JJ`, année complétée sur quatre chiffres, et c'est ce qui fait que le
 * passage d'année se range tout seul (« 2026-01-01 » > « 2025-12-31 ») sans
 * arithmétique de calendrier.
 *
 * Le second critère n'est pas décoratif : deux créneaux du même jour sont le cas
 * nominal (un marché le matin, une boutique l'après-midi), pas un cas limite.
 * Sans lui, leur ordre dépendrait de l'ordre d'énumération de `keys()` — donc du
 * suffixe aléatoire de leurs identifiants : vert par chance un jour, rouge le
 * lendemain (même défaut que `frequences.ts` a fermé).
 *
 * **Quatre `if` francs, zéro arithmétique**, et c'est une contrainte de mesure,
 * pas un goût :
 *  · sous un `!==` suivi d'un ternaire, le mutant `<=` est **équivalent** (le bloc
 *    n'est atteint que si les deux valeurs diffèrent) — un survivant que rien ne
 *    peut tuer, dans un fichier que le score de mutation sonde exprès ;
 *  · une soustraction finale (`b.creeLe - a.creeLe`) sortirait le départage du jeu
 *    des `RelationalOperator` et ne dirait plus rien du cas « même instant ».
 *
 * Sous cette forme-ci, chacun des quatre `<=`/`>=` change le sort d'un cas
 * d'égalité et se fait tuer par le test de départage ou par celui de stabilité.
 *
 * La retombée `0` (même jour **et** même milliseconde de création) reste possible :
 * `Array.prototype.sort` est stable depuis ES2019, donc l'ordre livré reste
 * déterministe. Départager plus loin demanderait l'identifiant, que ce type ne
 * porte pas exprès.
 */
export function comparerCreneaux(a: CleTriCreneau, b: CleTriCreneau): number {
	if (a.jour < b.jour) {
		// `a` est un jour plus ancien : il passe APRÈS. L'ordre est
		// antichronologique, donc l'inverse de la comparaison naturelle.
		return 1
	}
	if (a.jour > b.jour) {
		return -1
	}
	if (a.creeLe < b.creeLe) {
		// Même jour : le dernier enregistré passe en tête (CA-FRM-6).
		return 1
	}
	if (a.creeLe > b.creeLe) {
		return -1
	}
	return 0
}
