import { cleJour, type JourISO } from './temps'

/**
 * Ordre d'affichage de la liste Production — antichronologique (CA-LST-1).
 *
 * Fonction **pure** : deux objets injectés, aucune horloge, aucun accès au
 * stockage, aucune clé de persistance. C'est ce qui la garde ici plutôt qu'en
 * ligne dans `listerSeancesImpl`, qui fait de l'I/O et reste hors du périmètre du
 * score de mutation (docs/WORKFLOW.md § Score de mutation) : un comparateur laissé
 * dans le service ne serait tenu par rien, et « la plus récemment travaillée en
 * premier » est exactement le genre de règle qu'un test de forme laisse passer —
 * même motif que `frequences.ts`, inclus volontairement pour la même raison.
 */

/**
 * Ce qu'il faut pour classer une séance, en **primitives** : jamais la séance
 * entière, jamais une entrée de `JournéeTravail`, jamais un type de service.
 *
 * `dernierJour` est le jour civil de la dernière journée travaillée — `null` quand
 * la séance n'a jamais été travaillée (créée « sans démarrer », ou créée puis
 * jamais mise en pause avant que son intervalle ne soit lu). Ce `null` est un cas
 * **nominal**, pas une donnée manquante : c'est le seul champ qui distingue une
 * séance encore vierge d'une séance dont le temps est déjà versé.
 */
export type CleTriSeance = {
	readonly dernierJour: JourISO | null
	/** Horodatage absolu de création, en millisecondes. */
	readonly creeeLe: number
}

/**
 * Jour sur lequel la séance se range : sa dernière journée travaillée, à défaut
 * le jour de sa création.
 *
 * Ce repli vit **ici et nulle part ailleurs** — surtout pas dans la charge utile de
 * `listerSeances`, où il ferait passer « jamais travaillée » pour « travaillée le
 * jour de sa création ». La liste doit ranger une séance vierge quelque part ; la
 * fiche, elle, doit pouvoir dire qu'elle n'a pas de journée. Deux besoins, un seul
 * endroit où le second se dégrade en premier.
 */
function jourDeRangement(cle: CleTriSeance): JourISO {
	return cle.dernierJour ?? cleJour(cle.creeeLe)
}

/**
 * Ordre **total** : jour de rangement décroissant, puis `creeeLe` décroissant.
 *
 * La comparaison de jours est lexicographique — c'est ce que garantit la forme
 * `AAAA-MM-JJ` de `cleJour`, année complétée sur quatre chiffres, et c'est ce qui
 * fait que le passage d'année se range tout seul (« 2026-01-01 » > « 2025-12-31 »)
 * sans arithmétique de calendrier.
 *
 * Le second critère n'est pas décoratif : deux séances travaillées le même jour
 * sont le cas nominal d'une liste, pas un cas limite. Sans lui, leur ordre
 * dépendrait de l'ordre d'énumération de `keys()` — c'est-à-dire du suffixe
 * aléatoire des identifiants (`genererIdSeance`), donc vert par chance un jour et
 * rouge le lendemain (même défaut que `frequences.ts` a fermé).
 *
 * La retombée `0` (même jour de rangement **et** même milliseconde de création)
 * reste possible : deux séances peuvent naître dans la même milliseconde. L'appelant
 * trie une liste déjà ordonnée par clé de persistance et `Array.prototype.sort` est
 * stable depuis ES2019 — l'ordre livré reste donc déterministe. Départager plus loin
 * demanderait l'identifiant de séance, que ce type ne porte pas exprès : un
 * comparateur qui connaîtrait les identifiants ne serait plus une règle d'affichage.
 *
 * Deux comparaisons franches (`<` puis `>`) plutôt qu'un `!==` suivi d'un ternaire :
 * sous le second, `jourA < jourB` et `jourA <= jourB` sont **équivalents** (le bloc
 * n'est atteint que si les deux jours diffèrent), donc le mutant `<=` survivrait à
 * n'importe quel test — un survivant que rien ne peut tuer, dans un fichier que le
 * score de mutation sonde exprès. Sous cette forme-ci, chacun des deux `<=`/`>=`
 * change le sort du cas « même jour » et se fait tuer par le test de départage.
 */
export function comparerParDernierTravail(a: CleTriSeance, b: CleTriSeance): number {
	const jourA = jourDeRangement(a)
	const jourB = jourDeRangement(b)
	if (jourA < jourB) {
		// `a` a travaillé plus tôt : il passe APRÈS. L'ordre est antichronologique,
		// donc l'inverse de la comparaison naturelle.
		return 1
	}
	if (jourA > jourB) {
		return -1
	}
	return b.creeeLe - a.creeeLe
}
