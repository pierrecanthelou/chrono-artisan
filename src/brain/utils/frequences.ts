/**
 * Fréquence d'usage des références de création.
 *
 * Fonction **pure** : aucune horloge, aucun accès au stockage, aucun événement.
 * Les instants lui sont injectés comme des nombres déjà lus — c'est ce qui rend
 * l'ordre assertable sans dépendre de l'horloge (KR-002), et c'est pourquoi ce
 * fichier entre dans le périmètre du score de mutation (`stryker.config.json`)
 * alors que `SeanceService`, qui fait de l'I/O, ne peut pas y entrer.
 *
 * Le classement est **total** : à aucun moment l'ordre livré ne dépend de l'ordre
 * d'arrivée des séances. `PersistenceService.keys` trie par clé, et une clé de
 * séance porte un suffixe aléatoire (`SeanceService.genererIdSeance`) : un
 * classement qui se reposerait sur cet ordre serait vert par chance un jour et
 * rouge le lendemain.
 */

/**
 * Un usage d'une référence : la graphie écrite ce jour-là, et l'instant de la
 * séance qui la porte. Interne — l'extérieur ne voit que `ReferenceClassee`.
 */
type UsageReference = {
	readonly libelle: string
	readonly instant: number
}

/** Une référence regroupée, avec de quoi la classer et de quoi l'afficher. */
export type ReferenceClassee = {
	/** Clé de regroupement, insensible à la casse et aux espaces de bord. */
	readonly cle: string
	/** Graphie à afficher : celle de la séance la plus récente du groupe. */
	readonly libelle: string
	readonly occurrences: number
	/** `creeeLe` de la séance la plus récente du groupe. */
	readonly dernierUsage: number
}

/**
 * Clé de regroupement d'une référence.
 *
 * `trim()` puis `toLocaleLowerCase('fr')`, et **rien d'autre** : ni `normalize()`,
 * ni dépliage d'accents. « Vache » et « vache » sont la même création ; « poupée »
 * et « poupee » sont deux références distinctes, parce que ce sont deux mots que
 * L’artisane a écrits différemment et que rien dans la spec produit ne dit de les
 * confondre. La minuscule est locale : le turc mis à part, c'est la forme qui ne
 * casse pas les caractères accentués.
 *
 * Consommée aussi côté écran pour dériver la surbrillance d'un raccourci
 * (« le texte tapé est ce raccourci ») — d'où son exposition.
 */
export function cleReference(reference: string): string {
	return reference.trim().toLocaleLowerCase('fr')
}

/**
 * Ordre total des usages **d'un même groupe** : instant décroissant, puis libellé
 * croissant.
 *
 * Le second critère n'est pas décoratif : deux séances créées dans la même
 * milliseconde sont un cas réel (l'horloge injectée des tests, et
 * `genererIdSeance` qui existe précisément pour ça). Sans lui, la graphie affichée
 * dépendrait de l'ordre de lecture des clés, donc du suffixe aléatoire des
 * identifiants. Les graphies d'un même groupe ne diffèrent, par construction, que
 * par la casse et les espaces de bord.
 */
function comparerUsages(a: UsageReference, b: UsageReference): number {
	return b.instant - a.instant || a.libelle.localeCompare(b.libelle, 'fr')
}

/**
 * Ordre total des références classées : occurrences décroissantes, puis dernier
 * usage décroissant, puis libellé croissant (`localeCompare('fr')`, qui range
 * « éléphant » avant « mobile » là où une comparaison de points de code le
 * rangerait après « vache »).
 */
function comparerReferences(a: ReferenceClassee, b: ReferenceClassee): number {
	return (
		b.occurrences - a.occurrences ||
		b.dernierUsage - a.dernierUsage ||
		a.libelle.localeCompare(b.libelle, 'fr')
	)
}

/**
 * Regroupe des séances par référence et rend le classement **complet**, sans
 * troncature — le plafond d'affichage est une décision d'écran, pas de contrat
 * (`SeanceService.referencesFrequentes` le pose, `EcranAccueil` le choisit).
 *
 * Aucun filtrage : le statut de la séance n'est même pas dans la forme d'entrée.
 * Les séances archivées comptent dans les agrégats par référence (règle produit,
 * CLAUDE.md § Domain rules) — les exclure ici les exclurait partout, en silence.
 *
 * Le libellé rendu est la graphie **rognée** de la séance la plus récente : les
 * séances nées de `creerEtDemarrer` le sont déjà (`reference.trim()`), donc ce
 * rognage est l'identité sur toute donnée du produit ; il existe pour qu'un
 * enregistrement restauré depuis une sauvegarde ne puisse pas faire afficher un
 * raccourci à espaces de bord ni fausser le départage par libellé.
 */
export function classerReferences(
	seances: readonly { readonly reference: string; readonly creeeLe: number }[],
): readonly ReferenceClassee[] {
	// Type de tuple non vide : une clé n'entre dans la table qu'avec son premier
	// usage, donc `usages[0]` existe toujours — dit au compilateur plutôt que
	// gardé par un `if` mort que rien ne pourrait éprouver.
	const usagesParCle = new Map<string, [UsageReference, ...UsageReference[]]>()

	for (const seance of seances) {
		const cle = cleReference(seance.reference)
		const usage: UsageReference = {
			libelle: seance.reference.trim(),
			instant: seance.creeeLe,
		}
		const dejaVus = usagesParCle.get(cle)
		if (dejaVus === undefined) {
			usagesParCle.set(cle, [usage])
		} else {
			dejaVus.push(usage)
		}
	}

	return [...usagesParCle]
		.map(([cle, usages]) => {
			const dominant = usages.sort(comparerUsages)[0]
			return {
				cle,
				libelle: dominant.libelle,
				occurrences: usages.length,
				dernierUsage: dominant.instant,
			}
		})
		.sort(comparerReferences)
}
