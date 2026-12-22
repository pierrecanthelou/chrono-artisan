import { act, renderHook } from '@testing-library/react'

import { creerReglagesServiceFactice } from '../../../brain/tests/reglagesServiceFactice'
import { useSaisieSmic } from '../hooks/useSaisieSmic'

/**
 * Contrat de `useSaisieSmic` — état de saisie + commit du champ SMIC (lot
 * `ecran-et-bascule`, reglages-it1.plan.md §5 lot 2, §7).
 *
 * Ce qui s'asserte ici : l'initialiseur paresseux (`formaterMontantSaisi` du
 * `smicInitialEurParHeure` reçu), la garde de saisie (CA-FRM-1, les deux
 * libellés au caractère près, jamais un appel au service tant qu'elle bloque),
 * le commit unique vers `definirSmicReference`, et `attendreCommit` qui ne
 * rejette jamais — même sur un échec d'écriture.
 *
 * `creerReglagesServiceFactice` (motif `seanceServiceFactice`) : ce fichier
 * porte sur le contrat du HOOK, pas sur celui de `ReglagesService`, déjà
 * éprouvé dans `src/brain/tests/ReglagesService.test.ts` (lot `contrat`).
 */

const GARDE_SMIC_VIDE = 'Renseigne un SMIC horaire'
const GARDE_SMIC_INVALIDE = 'Le SMIC doit être supérieur à 0'

describe('useSaisieSmic — etat initial', () => {
	it('saisie initiale = formaterMontantSaisi(smicInitial), aucun message d erreur', () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		expect(result.current.saisie).toBe('9,4')
		expect(result.current.messageErreur).toBeNull()
	})

	it('un smic initial entier ne porte aucun zero force (formaterMontantSaisi)', () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 20))

		expect(result.current.saisie).toBe('20')
	})
})

describe('useSaisieSmic — garde (CA-FRM-1), motif exact selon vide ou non exploitable', () => {
	it('vide -> Renseigne un SMIC horaire, seulement apres une tentative de commit', () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie(''))
		// Règle des états vides : une saisie jamais soumise n'est pas « en erreur ».
		expect(result.current.messageErreur).toBeNull()

		act(() => result.current.handleValider())
		expect(result.current.messageErreur).toBe(GARDE_SMIC_VIDE)
	})

	it('0 -> Le SMIC doit etre superieur a 0, apres une tentative de commit', () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('0'))
		act(() => result.current.handleValider())

		expect(result.current.messageErreur).toBe(GARDE_SMIC_INVALIDE)
	})

	it('une saisie negative ou non numerique bloque aussi sur le motif invalide', () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		for (const saisie of ['-5', 'abc']) {
			act(() => result.current.onChangerSaisie(saisie))
			act(() => result.current.handleValider())
			expect(result.current.messageErreur).toBe(GARDE_SMIC_INVALIDE)
		}
	})

	it('une saisie bloquee n appelle jamais definirSmicReference (aucune ecriture)', () => {
		const definirSmicReference = jest.fn()
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie(''))
		act(() => result.current.handleValider())
		act(() => result.current.onChangerSaisie('0'))
		act(() => result.current.handleValider())

		expect(definirSmicReference).not.toHaveBeenCalled()
	})

	it('reprendre une saisie exploitable apres une tentative bloquee efface le message', () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('0'))
		act(() => result.current.handleValider())
		expect(result.current.messageErreur).toBe(GARDE_SMIC_INVALIDE)

		act(() => result.current.onChangerSaisie('20'))
		expect(result.current.messageErreur).toBeNull()
	})
})

describe('useSaisieSmic — commit valide', () => {
	// Valeur tapee VOLONTAIREMENT differente de l'initiale : depuis BUG-069
	// l'ecriture est conditionnee a un changement reel. « 20.50 » -> « 20,5 »
	// demontre la meme propriete que l'ancien « 9.40 » -> « 9,4 » (le zero final
	// tombe) tout en exercant un vrai commit.
	it('handleValider appelle definirSmicReference une seule fois avec la valeur analysee, reformate la saisie', async () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('20.50'))
		act(() => result.current.handleValider())

		expect(definirSmicReference).toHaveBeenCalledTimes(1)
		expect(definirSmicReference).toHaveBeenCalledWith(20.5)

		await act(async () => {
			await result.current.attendreCommit()
		})

		expect(result.current.saisie).toBe('20,5')
		expect(result.current.messageErreur).toBeNull()
	})
})

describe('useSaisieSmic — garde de doublon (BUG-069)', () => {
	it('Entree puis sortie du champ pour un seul geste n ecrit qu une fois', () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('20'))
		// Les deux declencheurs reels : Entree (onValiderEntree), puis le blur qui
		// suit des que l’artisane touche ailleurs (onValiderSortieChamp). La garde est
		// armee AVANT la resolution, donc le second appel ne peut pas passer.
		act(() => result.current.handleValider())
		act(() => result.current.handleValider())

		expect(definirSmicReference).toHaveBeenCalledTimes(1)
		expect(definirSmicReference).toHaveBeenCalledWith(20)
	})

	it('une valeur qui reparse a l identique se reformate quand meme, sans ecrire', () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('9.40'))
		act(() => result.current.handleValider())

		// La garde de doublon supprime l'ECRITURE, jamais le retour visuel : sans
		// ce reformatage, le point saisi resterait a l'ecran (contrat de design §3).
		expect(result.current.saisie).toBe('9,4')
		expect(definirSmicReference).not.toHaveBeenCalled()
	})

	it('entrer puis sortir du champ sans rien taper n ecrit rien', () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.handleValider())

		expect(definirSmicReference).not.toHaveBeenCalled()
	})

	it('une valeur reellement changee apres un premier commit passe bien', async () => {
		const definirSmicReference = jest.fn(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('20'))
		act(() => result.current.handleValider())
		await act(async () => {
			await result.current.attendreCommit()
		})

		act(() => result.current.onChangerSaisie('25'))
		act(() => result.current.handleValider())

		expect(definirSmicReference).toHaveBeenCalledTimes(2)
		expect(definirSmicReference).toHaveBeenLastCalledWith(25)
	})

	it('apres un echec d ecriture, reessayer la MEME valeur reecrit (garde desarmee)', async () => {
		const definirSmicReference = jest
			.fn<Promise<number>, [number]>()
			.mockRejectedValueOnce(new Error('stockage indisponible'))
			.mockImplementation(async (v: number) => v)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('20'))
		act(() => result.current.handleValider())
		await act(async () => {
			await result.current.attendreCommit()
		})

		// Meme valeur, apres panne : si la garde restait armee, cette saisie ne
		// serait jamais persistee et rien ne le dirait.
		act(() => result.current.handleValider())

		expect(definirSmicReference).toHaveBeenCalledTimes(2)
		expect(definirSmicReference).toHaveBeenLastCalledWith(20)
	})
})

describe('useSaisieSmic — attendreCommit ne rejette jamais', () => {
	it('sans commit en vol, attendreCommit resout immediatement', async () => {
		const service = creerReglagesServiceFactice()
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		await expect(result.current.attendreCommit()).resolves.toBeUndefined()
	})

	it('un echec d ecriture ne fait jamais rejeter attendreCommit, la saisie fautive reste affichee', async () => {
		const definirSmicReference = jest.fn(() =>
			Promise.reject(new Error('stockage indisponible')),
		)
		const service = creerReglagesServiceFactice({ definirSmicReference })
		const { result } = renderHook(() => useSaisieSmic(service, 9.4))

		act(() => result.current.onChangerSaisie('20'))
		act(() => result.current.handleValider())

		await act(async () => {
			await expect(result.current.attendreCommit()).resolves.toBeUndefined()
		})

		// La panne d'ecriture ne reformate rien : la saisie de l’artisane reste visible.
		expect(result.current.saisie).toBe('20')
	})
})
