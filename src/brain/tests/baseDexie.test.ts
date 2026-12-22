import 'fake-indexeddb/auto'

import { creerPersistanceDexie, NOM_BASE, VERSION_SCHEMA } from '../persistance/baseDexie'
import type { PersistanceDexie } from '../persistance/baseDexie'

/**
 * Le moteur réel, sur un IndexedDB simulé — pas un bouchon.
 *
 * La fausse persistance de `persistanceFactice.ts` prouve le **contrat** ; ce
 * fichier prouve que le moteur l'honore vraiment, transaction comprise. Sans lui,
 * l'atomicité ne serait qu'une intention écrite dans une signature.
 */

let base: PersistanceDexie
let compteurBase = 0

beforeEach(() => {
	// Une base par test : aucun état ne fuit d'un test au suivant.
	compteurBase += 1
	base = creerPersistanceDexie({ nomBase: `${NOM_BASE}-test-${compteurBase}` })
})

afterEach(() => {
	base.fermer()
})

describe('baseDexie — CA-TEC-6, schema versionne', () => {
	it('declare exactement la version 1 avec le magasin kv', async () => {
		// L'ouverture force Dexie à matérialiser le schéma.
		await base.set('sonde', 1)
		expect(VERSION_SCHEMA).toBe(1)
		expect(base.versionSchema()).toBe(1)
	})

	it('le nom de base est stable — une mise a jour rouvre la meme base', () => {
		expect(NOM_BASE).toBe('chrono-artisan')
	})

	it('sans option, la base ouverte est bien NOM_BASE', async () => {
		// C'est la forme que le lot de composition appelle : `creerPersistanceDexie()`.
		const parDefaut = creerPersistanceDexie()
		await parDefaut.set('sonde-defaut', 'ecrit sans option')
		parDefaut.fermer()

		// Une seconde ouverture nommée explicitement doit retrouver la donnée : la
		// preuve que le défaut n'est pas un autre nom de base.
		const nommee = creerPersistanceDexie({ nomBase: NOM_BASE })
		expect(await nommee.get('sonde-defaut')).toBe('ecrit sans option')
		nommee.fermer()
	})
})

describe('baseDexie — get / set / remove / keys', () => {
	it('set puis get rend la valeur, get sur une cle absente rend null', async () => {
		expect(await base.get('seance/abc')).toBeNull()
		await base.set('seance/abc', { reference: 'vache' })
		expect(await base.get('seance/abc')).toEqual({ reference: 'vache' })
	})

	it('remove efface, et remove sur une cle absente ne leve pas', async () => {
		await base.set('seance/abc', 1)
		await base.remove('seance/abc')
		expect(await base.get('seance/abc')).toBeNull()
		await expect(base.remove('seance/inconnue')).resolves.toBeUndefined()
	})

	it('keys rend les cles du prefixe, et rien d autre', async () => {
		await base.set('seance/a', 1)
		await base.set('seance/b', 2)
		await base.set('chrono/intervalle-actif', 3)

		expect((await base.keys('seance/')).sort()).toEqual(['seance/a', 'seance/b'])
		expect(await base.keys('chrono/')).toEqual(['chrono/intervalle-actif'])
		expect(await base.keys('journee/')).toEqual([])
	})
})

describe('baseDexie — ecrireAtomiquement', () => {
	it('applique les operations dans l ordre du tableau', async () => {
		await base.ecrireAtomiquement([
			{ operation: 'set', cle: 'k', valeur: 'premier' },
			{ operation: 'set', cle: 'k', valeur: 'second' },
		])
		expect(await base.get('k')).toBe('second')
	})

	it('melange set et remove dans un meme lot', async () => {
		await base.set('a', 1)
		await base.ecrireAtomiquement([
			{ operation: 'remove', cle: 'a' },
			{ operation: 'set', cle: 'b', valeur: 2 },
		])
		expect(await base.get('a')).toBeNull()
		expect(await base.get('b')).toBe(2)
	})

	it('un lot vide ne leve pas', async () => {
		await expect(base.ecrireAtomiquement([])).resolves.toBeUndefined()
	})

	it('ecrireAtomiquement annule tout le lot quand la 2e operation echoue', async () => {
		await base.ecrireAtomiquement([{ operation: 'set', cle: 'temoin', valeur: 'intact' }])

		// Deuxième opération invalide : la clé primaire du magasin `kv` est `cle`, et
		// une clé absente fait échouer `put` côté IndexedDB. La première opération du
		// même lot a déjà été écrite dans la transaction — c'est tout l'enjeu.
		const lotFautif = [
			{ operation: 'set', cle: 'seance/abc', valeur: { reference: 'vache' } },
			{ operation: 'set', cle: undefined as unknown as string, valeur: 'inecrivable' },
		] as const

		await expect(base.ecrireAtomiquement(lotFautif)).rejects.toBeDefined()

		// Ni la 1re clé du lot fautif, ni un effet de bord sur ce qui précédait.
		expect(await base.get('seance/abc')).toBeNull()
		expect(await base.keys('seance/')).toEqual([])
		expect(await base.get('temoin')).toBe('intact')
	})
})
