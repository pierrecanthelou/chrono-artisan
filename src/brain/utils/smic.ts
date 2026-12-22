import { estMontantExploitable } from './montant'

/**
 * Garde de **lecture** du SMIC horaire de référence — la valeur qui sort d'ici est
 * toujours utilisable comme diviseur du rapport unitaire (spec consolidée § 1.5).
 *
 * Fonction **pure** : une valeur et un défaut injectés, aucune horloge, aucun accès
 * au stockage, aucun registre lu. C'est ce qui la fait entrer dans le périmètre du
 * score de mutation (`stryker.config.json`) alors que `ReglagesService`, qui fait de
 * l'I/O, ne peut pas y entrer — et c'est tout l'intérêt de l'extraire : la garde
 * quitte le code non sondé (KR-043). Le motif de l'extraction est
 * l'**instrumentation**, pas la réutilisation.
 */

/**
 * La valeur lue sur l'appareil si elle est **exploitable**, sinon le défaut.
 *
 * `valeurLue: unknown` et jamais `number` : elle vient de la persistance, pas du
 * compilateur. Un `get<number>` serait une assertion non vérifiée qui ferait passer
 * la garde `typeof` pour redondante — et le jour où l'enregistrement est corrompu
 * (mise à jour interrompue, restauration d'une sauvegarde d'une autre version), le
 * type n'aurait rien tenu du tout.
 *
 * KR-045 est la raison d'être de cette fonction : un SMIC de référence à `0`,
 * négatif ou non fini rendrait `pourcentageDuSmic` muet (0 %) **et** `atteintLeSmic`
 * vrai sur toutes les séances — un bandeau vert universel, sans une ligne d'erreur
 * nulle part. C'est le pire des faux verts de ce produit : il ne casse rien, il fait
 * prendre une décision de métier à l'envers.
 *
 * La borne n'est **pas réécrite ici** : elle est déléguée à `estMontantExploitable`
 * (« fini ET strictement positif », CA-FIN-3 / CA-CAT-2), déjà sondée par le score de
 * mutation. Deux gardes pour une seule règle finissent toujours par diverger, et un
 * `> 0` recopié ici serait la seconde.
 *
 * Le défaut est un **paramètre**, jamais lu du registre depuis ce fichier : la table
 * dorée (`src/brain/regles.golden.test.ts`) reste l'unique épinglage de 9,4 €/h, et
 * cette fonction ne connaît aucune valeur métier.
 *
 * **Aucune borne haute, basse ni de pas** (KR-044) : `0,01` et `5000` sortent tels
 * quels. Le `data-props` du design canonique (l.666, `min:8 max:20 step:0.1`) est une
 * prop d'outil de design, pas une source ; la spec consolidée et le doc de critères
 * § 8 sont muets. Pour en vouloir une, on corrige la spec d'abord.
 */
export function smicUtilisable(valeurLue: unknown, defautEurParHeure: number): number {
	// Deux gardes en clauses franches plutôt qu'un `const valeurNumerique = typeof
	// … ? … : null` suivi d'un ternaire. Ce n'est pas un choix de style : sous cette
	// seconde forme, TOUS les mutants du fichier tombent en `CompileError` (mesuré —
	// le rétrécissement de la borne à `number` dépend entièrement de l'expression
	// mutée, donc chaque mutation casse `tsc`). Le fichier serait alors dans
	// `stryker mutate` en ne mesurant rien : un instrument muet, exactement ce que le
	// garde-fou « aucun fichier ne recule » de docs/WORKFLOW.md ne saurait pas voir.
	// Ici, la seconde garde produit des mutants qui COMPILENT et que les tests
	// tuent — même discipline que les comparateurs écrits en deux `if` francs
	// (`ordreSeances.ts`, `ordreModeles.ts`).
	if (typeof valeurLue !== 'number') {
		// Absente, chaîne, objet, booléen : ce n'est pas une valeur d'appareil qu'on
		// répare, c'est une valeur qu'on ignore.
		return defautEurParHeure
	}
	if (!estMontantExploitable(valeurLue)) {
		// `0`, négatif, `NaN`, `±Infinity` — la borne appartient à
		// `estMontantExploitable`, jamais réécrite ici.
		return defautEurParHeure
	}
	return valeurLue
}
