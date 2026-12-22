import { renderHook, waitFor } from '@testing-library/react'

import { creerReglagesService } from '../ReglagesService'
import { useSmicReference } from '../hooks/useSmicReference'
import { cleSmicReference } from '../persistenceKeys'
import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'
import { creerPersistanceFactice } from './persistanceFactice'
import { creerReglagesServiceFactice } from './reglagesServiceFactice'

/**
 * Contrat de `useSmicReference` — lecture au montage, KR-046, KR-018.
 *
 * Ce qui s'asserte ici : `null` **puis** la valeur (jamais un repli d'attente qui
 * ferait basculer le bandeau de clôture du vert au rouge sous les yeux de l’artisane), et
 * surtout qu'une lecture qui échoue ne laisse **jamais** le hook bloqué sur `null` —
 * le même défaut a été corrigé deux fois ailleurs (chronometre it4/it5), il n'est pas
 * à redécouvrir.
 */

const CLE = cleSmicReference()

describe('useSmicReference — montage', () => {
	it('rend null puis la valeur lue', async () => {
		const persistance = creerPersistanceFactice({ donneesInitiales: { [CLE]: 20 } })
		const service = creerReglagesService({ persistance })

		const { result } = renderHook(() => useSmicReference(service))

		// `null` ⇒ lecture non résolue. L'appelant rend une porte de chargement ; il ne
		// replie JAMAIS sur une valeur d'attente (`smicRef ?? 9.4`), qui déciderait le
		// défaut à un second endroit.
		expect(result.current).toBeNull()

		await waitFor(() => expect(result.current).toBe(20))
	})

	it('rend le defaut du produit quand l appareil ne porte aucune preference', async () => {
		const service = creerReglagesService({ persistance: creerPersistanceFactice() })

		const { result } = renderHook(() => useSmicReference(service))

		await waitFor(() => expect(result.current).toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE))
	})

	it('pose le defaut si la lecture echoue — jamais bloque sur null', async () => {
		const service = creerReglagesServiceFactice({
			smicReference: () => Promise.reject(new Error('stockage indisponible')),
		})

		const { result } = renderHook(() => useSmicReference(service))
		expect(result.current).toBeNull()

		await waitFor(() => expect(result.current).toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE))
	})

	it('rend un scalaire nu, jamais un objet neuf a chaque rendu (KR-018)', async () => {
		const service = creerReglagesServiceFactice()

		const { result, rerender } = renderHook(() => useSmicReference(service))
		await waitFor(() => expect(result.current).toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE))

		const premier = result.current
		rerender()
		// Un objet `{ chargement, valeur }` serait neuf à chaque rendu et ferait
		// retravailler tout appelant qui le met en dépendance. La signature suffit à
		// dire les deux états — `tsc` la tient, cette assertion l'illustre.
		expect(result.current).toBe(premier)
		expect(typeof result.current).toBe('number')
	})
})
