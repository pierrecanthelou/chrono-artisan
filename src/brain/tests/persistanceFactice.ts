import type { OperationAtomique, PersistenceService } from '../PersistenceService'

/**
 * Fausse persistance de test — **réellement atomique**, et capable de tomber en
 * panne sur une clé précise.
 *
 * Pourquoi elle existe : une fausse persistance atomique « par construction »
 * rendrait vert un service qui ferait deux `set` séparés au lieu d'une écriture
 * transactionnelle. D'où les deux instruments complémentaires :
 *  · les espions `set` / `remove` — un test assert qu'ils ne sont **jamais** appelés
 *    quand le service est censé passer par `ecrireAtomiquement` ;
 *  · `armerPanne(cle)` — l'atomicité s'asserte alors sur un échec réel, à mi-lot.
 *
 * La vraie transaction Dexie a son test propre, sur `fake-indexeddb`
 * (`baseDexie.test.ts`) : ce bouchon prouve le contrat, pas le moteur.
 *
 * Toutes les méthodes sont `async`, comme l'interface. Un bouchon qui rendrait une
 * valeur nue passerait le contrôle de types par chance de structure et divergerait
 * de la production au premier `await`.
 */

export type PersistanceFactice = PersistenceService & {
	/** Vue en lecture de l'état **engagé** — jamais d'un brouillon en cours. */
	instantane(): Readonly<Record<string, unknown>>
	/**
	 * Arme une panne : le prochain `ecrireAtomiquement` lèvera au moment où il
	 * traite l'opération qui vise `cle`, **sans avoir appliqué** cette opération ni
	 * celles qui la précèdent dans le même appel. La panne est consommée à son
	 * premier déclenchement.
	 */
	armerPanne(cle: string, erreur?: Error): void
	espions: {
		set: jest.Mock<Promise<void>, [string, unknown]>
		remove: jest.Mock<Promise<void>, [string]>
		ecrireAtomiquement: jest.Mock<Promise<void>, [readonly OperationAtomique[]]>
	}
}

export function creerPersistanceFactice(options?: {
	readonly donneesInitiales?: Readonly<Record<string, unknown>>
}): PersistanceFactice {
	/** État engagé. Une écriture atomique ne la remplace qu'après sa dernière opération. */
	let engage = new Map<string, unknown>(Object.entries(options?.donneesInitiales ?? {}))

	let panne: { readonly cle: string; readonly erreur: Error } | null = null

	async function get<T>(cle: string): Promise<T | null> {
		const valeur = engage.get(cle)
		return valeur === undefined ? null : (valeur as T)
	}

	const espionSet = jest.fn(async (cle: string, valeur: unknown): Promise<void> => {
		engage.set(cle, valeur)
	})

	const espionRemove = jest.fn(async (cle: string): Promise<void> => {
		engage.delete(cle)
	})

	async function keys(prefixe: string): Promise<string[]> {
		return [...engage.keys()].filter((cle) => cle.startsWith(prefixe)).sort()
	}

	const espionEcrireAtomiquement = jest.fn(
		async (operations: readonly OperationAtomique[]): Promise<void> => {
			// Brouillon : rien n'est visible tant que le lot n'est pas allé au bout.
			const brouillon = new Map(engage)
			for (const operation of operations) {
				if (panne !== null && panne.cle === operation.cle) {
					const { erreur } = panne
					// Consommée au premier déclenchement, et le brouillon est jeté :
					// ni cette opération ni les précédentes n'ont eu lieu.
					panne = null
					throw erreur
				}
				if (operation.operation === 'set') {
					brouillon.set(operation.cle, operation.valeur)
				} else {
					brouillon.delete(operation.cle)
				}
			}
			engage = brouillon
		},
	)

	return {
		get,
		set: espionSet,
		remove: espionRemove,
		keys,
		ecrireAtomiquement: espionEcrireAtomiquement,
		instantane: () => Object.freeze(Object.fromEntries(engage)),
		armerPanne: (cle, erreur) => {
			panne = {
				cle,
				erreur:
					erreur ?? new Error(`persistanceFactice — panne armee sur la cle « ${cle} »`),
			}
		},
		espions: {
			set: espionSet,
			remove: espionRemove,
			ecrireAtomiquement: espionEcrireAtomiquement,
		},
	}
}
