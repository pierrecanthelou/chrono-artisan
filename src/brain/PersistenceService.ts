/**
 * Contrat de persistance — la seule porte par laquelle les données de l'atelier
 * entrent et sortent de l'appareil.
 *
 * L'interface est **asynchrone de bout en bout** parce que le moteur retenu l'est
 * (IndexedDB via Dexie, docs/WORKFLOW.md § Stack). Un bouchon de test qui rendrait
 * une valeur nue passerait le contrôle de types par chance de structure, puis
 * divergerait de la production le jour où un appelant l'`await` : tout bouchon
 * reste `async`.
 *
 * Aucune feature ne voit Dexie, et aucun fichier de feature n'appelle
 * `localStorage` : les clés se construisent dans `src/brain/persistenceKeys.ts`.
 */

/**
 * Une opération d'un lot atomique. La clé est portée par l'opération elle-même —
 * c'est ce qui permet d'armer une panne sur une clé précise dans la fausse
 * persistance de test.
 */
export type OperationAtomique =
	| { readonly operation: 'set'; readonly cle: string; readonly valeur: unknown }
	| { readonly operation: 'remove'; readonly cle: string }

export type PersistenceService = {
	get<T>(cle: string): Promise<T | null>
	set(cle: string, valeur: unknown): Promise<void>
	remove(cle: string): Promise<void>
	/** Clés existantes commençant par `prefixe`, en requête de plage. */
	keys(prefixe: string): Promise<string[]>
	/**
	 * Écriture transactionnelle multi-clés — **tout ou rien**.
	 *
	 * Les opérations s'appliquent dans l'ordre du tableau ; le premier échec annule
	 * l'ensemble, y compris les opérations déjà appliquées dans le même appel, et
	 * la promesse rejette.
	 *
	 * Elle existe pour KR-003 : à la pause comme à l'arrêt, le versement de
	 * l'intervalle écoulé dans la journée de travail et l'effacement de
	 * `chrono/intervalle-actif` doivent réussir ou échouer ensemble — sinon le
	 * temps se compte deux fois. Son premier appelant est `creerEtDemarrer`, qui
	 * écrit `seance/<id>` et `chrono/intervalle-actif` d'un seul geste.
	 */
	ecrireAtomiquement(operations: readonly OperationAtomique[]): Promise<void>
}
