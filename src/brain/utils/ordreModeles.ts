/**
 * Ordre d'affichage du catalogue — dernière mise à jour de prix en premier
 * (CA-CAT-2, contrat de design `catalogue-it1.plan.md` §3).
 *
 * Fonction **pure** : deux objets injectés, aucune horloge, aucun accès au
 * stockage, aucune clé de persistance. C'est ce qui la garde ici plutôt qu'en
 * ligne dans `ModeleService.lister`, qui fait de l'I/O et reste hors du
 * périmètre du score de mutation (docs/WORKFLOW.md § Score de mutation) : un
 * comparateur laissé dans le service ne serait tenu par rien, et « le prix
 * modifié en dernier en premier » est exactement le genre de règle qu'un test de
 * forme laisse passer — une liste triée par hasard a l'air triée. Même motif que
 * `ordreSeances.ts` et `frequences.ts`, inclus volontairement pour la même
 * raison.
 */

/**
 * Ce qu'il faut pour classer un modèle, en **primitives** : jamais le modèle
 * entier, jamais un type de service. Un comparateur qui connaîtrait
 * l'identifiant ou l'archivage ne serait plus une règle d'affichage.
 */
export type CleTriModele = {
	/** Horodatage absolu de la dernière écriture de prix, en millisecondes. */
	readonly prixMajLe: number
	/** Graphie affichée du modèle. */
	readonly libelle: string
}

/**
 * Ordre **total** : `prixMajLe` décroissant, puis libellé croissant
 * (`localeCompare('fr')`, qui range « éléphant » avant « mobile » là où une
 * comparaison de points de code le rangerait après « vache »).
 *
 * Le second critère n'est pas décoratif : deux modèles créés dans la même
 * milliseconde sont un cas réel — l'horloge injectée des tests, et l'amorçage du
 * catalogue depuis l'historique (it2) qui écrira plusieurs modèles d'affilée.
 * Sans lui, leur ordre dépendrait de l'ordre d'énumération de `keys()`,
 * c'est-à-dire du suffixe aléatoire de leurs identifiants : vert par chance un
 * jour, rouge le lendemain (même défaut que `frequences.ts` a fermé).
 *
 * Deux comparaisons franches (`<` puis `>`) plutôt qu'un `!==` suivi d'un
 * ternaire : sous le second, `a < b` et `a <= b` sont **équivalents** (le bloc
 * n'est atteint que si les deux instants diffèrent), donc le mutant `<=`
 * survivrait à n'importe quel test — un survivant que rien ne peut tuer, dans un
 * fichier que le score de mutation sonde exprès. Sous cette forme-ci, chacun des
 * deux `<=`/`>=` change le sort du cas « même instant » et se fait tuer par le
 * test de départage (précédent `ordreSeances.ts`, `mutate_comment` de
 * `stryker.config.json`).
 */
export function comparerModeles(a: CleTriModele, b: CleTriModele): number {
	if (a.prixMajLe < b.prixMajLe) {
		// `a` a vu son prix mis à jour plus tôt : il passe APRÈS. L'ordre est
		// antichronologique, donc l'inverse de la comparaison naturelle.
		return 1
	}
	if (a.prixMajLe > b.prixMajLe) {
		return -1
	}
	return a.libelle.localeCompare(b.libelle, 'fr')
}
