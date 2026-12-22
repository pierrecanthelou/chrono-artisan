import { cleSmicReference } from '../persistenceKeys'
import { creerReglagesService } from '../ReglagesService'
import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'
import { creerPersistanceFactice } from './persistanceFactice'

/**
 * Contrat de `ReglagesService` — CA-SET-1, CA-SET-3, KR-045.
 *
 * Ce qui s'asserte ici : le **repli** de lecture (une préférence absente ou corrompue
 * ne remonte jamais telle quelle), le **refus** d'écriture (une valeur non
 * exploitable lève ET n'écrit rien), et l'**absence de mémoïsation** — le seul
 * montage qui puisse l'observer est deux lectures sur la MÊME instance, avec une
 * écriture entre les deux. Chaque autre test du dépôt fabrique un service neuf, donc
 * un mémo réintroduit y passerait au vert.
 *
 * La **valeur** 9,4 €/h n'est pas recopiée ici : elle est épinglée une seule fois, par
 * `src/brain/regles.golden.test.ts`, contre la spec consolidée § 1.5 l.76. Ce fichier
 * asserte que le service lit le registre, pas ce que vaut le registre.
 */

const CLE = cleSmicReference()

describe('ReglagesService — lecture', () => {
	it('rend le defaut sur valeur absente ou corrompue, et ne rejette jamais', async () => {
		// KR-045 : une valeur à 0, négative ou non finie rendrait `pourcentageDuSmic`
		// muet (0 %) ET `atteintLeSmic` vrai sur toutes les séances — un bandeau vert
		// universel, sans une ligne d'erreur. Les cinq cas remontent le défaut.
		const corrompues: readonly unknown[] = [null, 'abc', 0, -3, Number.NaN]
		for (const valeur of corrompues) {
			const persistance = creerPersistanceFactice({ donneesInitiales: { [CLE]: valeur } })
			const service = creerReglagesService({ persistance })
			await expect(service.smicReference()).resolves.toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
		}

		// Sixième cas : la clé n'existe pas du tout — premier lancement de l'appareil.
		const vierge = creerReglagesService({ persistance: creerPersistanceFactice() })
		await expect(vierge.smicReference()).resolves.toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
	})

	it('rend la valeur persistee quand elle est exploitable, lue sur SA cle', async () => {
		// CA-SET-3, versant service : la préférence survit à toute relecture.
		const persistance = creerPersistanceFactice({ donneesInitiales: { [CLE]: 20 } })
		const service = creerReglagesService({ persistance })

		await expect(service.smicReference()).resolves.toBe(20)
		// Et rien d'autre que cette clé n'est consulté : une préférence rangée ailleurs
		// serait invisible à la restauration comme à l'audit de `persistenceKeys.ts`.
		expect(CLE).toBe('reglages/smic-reference')
	})

	it('propage une panne du moteur de stockage — une panne n est pas une donnee', async () => {
		// La distinction est le contrat : une valeur ABSENTE ou CORROMPUE se replie en
		// silence (au-dessus), une LECTURE QUI ÉCHOUE remonte. Sans elle, le hook
		// n'aurait aucun moyen de distinguer « pas de préférence » de « stockage en
		// panne », et son repli sur le défaut serait du code mort.
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({
			persistance: Object.assign({}, persistance, {
				get: async (): Promise<never> => {
					throw new Error('stockage indisponible')
				},
			}),
		})

		await expect(service.smicReference()).rejects.toThrow('stockage indisponible')
	})
})

describe('ReglagesService — definirSmicReference', () => {
	it('ecrit la valeur sur sa cle et la rend', async () => {
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		await expect(service.definirSmicReference(20)).resolves.toBe(20)
		expect(persistance.espions.set).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).toHaveBeenCalledWith(CLE, 20)
		expect(persistance.instantane()[CLE]).toBe(20)
	})

	it('rejette une valeur non exploitable, aucune ecriture', async () => {
		// CA-FRM-1 : une valeur refusée n'écrit RIEN, et la valeur en vigueur reste
		// intacte. Le refus est une exception et non une valeur de retour : l'écran
		// porte son propre garde-fou, donc un appel qui arrive ici est un défaut
		// d'appelant.
		const persistance = creerPersistanceFactice({ donneesInitiales: { [CLE]: 20 } })
		const service = creerReglagesService({ persistance })

		for (const refusee of [0, -9.4, Number.NaN, Number.POSITIVE_INFINITY]) {
			await expect(service.definirSmicReference(refusee)).rejects.toThrow(
				/SMIC de référence invalide/,
			)
		}

		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()[CLE]).toBe(20)
	})
})

describe('ReglagesService — coherence apres ecriture', () => {
	it('smicReference relu sur la MEME instance apres definirSmicReference rend la nouvelle valeur', async () => {
		// Garde-fou anti-réintroduction de mémoïsation. Un `charger()` mémoïsé ferait
		// relire éternellement la valeur du PREMIER appel — donc 9,4 pour toujours — et
		// resterait VERT dans tous les autres tests du dépôt, qui fabriquent chacun un
		// service neuf. Une seule instance, deux lectures, une écriture entre les deux :
		// c'est le seul montage qui l'observe.
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		await expect(service.smicReference()).resolves.toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
		await service.definirSmicReference(20)
		await expect(service.smicReference()).resolves.toBe(20)
	})
})
