import Dexie from 'dexie'

import type { OperationAtomique, PersistenceService } from '../PersistenceService'

/**
 * Moteur de persistance — **le seul fichier du dépôt qui importe `dexie`**.
 *
 * Tout le reste du produit ne voit que `PersistenceService`. C'est ce qui rend le
 * moteur remplaçable et, surtout, ce qui rend les features testables sans
 * IndexedDB.
 *
 * CA-TEC-6 — le schéma est versionné : `version(1)` ne se réécrit jamais. Une mise
 * à jour n'ouvre pas la base à l'aveugle, elle ajoute un `version(n+1)` avec sa
 * migration. Un seul magasin, `kv`, clé primaire `cle`, aucun index secondaire :
 * l'énumération se fait en requête de plage sur la clé primaire, ce que le magasin
 * sait faire sans index dédié.
 */

export const NOM_BASE = 'chrono-artisan'
export const VERSION_SCHEMA = 1

/** Le magasin `kv` ne stocke que ça : une clé, une valeur. */
type EntreeKv = {
	cle: string
	valeur: unknown
}

export type PersistanceDexie = PersistenceService & {
	/** Version de schéma réellement ouverte — l'assertion de CA-TEC-6. */
	versionSchema(): number
	/** Ferme la base. Utile en test, et au démontage d'un appareil de secours. */
	fermer(): void
}

export function creerPersistanceDexie(options?: { readonly nomBase?: string }): PersistanceDexie {
	const base = new Dexie(options?.nomBase ?? NOM_BASE)
	base.version(VERSION_SCHEMA).stores({ kv: 'cle' })
	const kv = base.table<EntreeKv, string>('kv')

	async function get<T>(cle: string): Promise<T | null> {
		const entree = await kv.get(cle)
		return entree === undefined ? null : (entree.valeur as T)
	}

	async function set(cle: string, valeur: unknown): Promise<void> {
		await kv.put({ cle, valeur })
	}

	async function remove(cle: string): Promise<void> {
		await kv.delete(cle)
	}

	/**
	 * Requête de plage sur la clé primaire, jamais un balayage complet filtré : le
	 * coût doit rester proportionnel au nombre de clés rendues, pas au volume de
	 * l'atelier — c'est l'énumération des séances de plusieurs années.
	 */
	async function keys(prefixe: string): Promise<string[]> {
		return await kv.where('cle').startsWith(prefixe).primaryKeys()
	}

	/**
	 * Une seule transaction `rw` : les opérations s'appliquent dans l'ordre du
	 * tableau et le premier échec fait avorter la transaction entière, y compris ce
	 * qui a déjà été écrit dans le même appel. C'est Dexie qui garantit l'annulation,
	 * pas une compensation écrite à la main — une compensation peut échouer à son tour.
	 */
	async function ecrireAtomiquement(operations: readonly OperationAtomique[]): Promise<void> {
		await base.transaction('rw', kv, async () => {
			for (const operation of operations) {
				if (operation.operation === 'set') {
					await kv.put({ cle: operation.cle, valeur: operation.valeur })
				} else {
					await kv.delete(operation.cle)
				}
			}
		})
	}

	return {
		get,
		set,
		remove,
		keys,
		ecrireAtomiquement,
		versionSchema: () => base.verno,
		fermer: () => {
			base.close()
		},
	}
}
