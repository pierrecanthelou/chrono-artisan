import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { cleSmicReference } from '../../../brain/persistenceKeys'
import { creerReglagesService } from '../../../brain/ReglagesService'
import type { EcranCourant } from '../../../brain/Router'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { EcranReglages } from '../components/EcranReglages'

/**
 * Tests de composant de l'écran Réglages (lot `ecran-et-bascule`,
 * reglages-it1.plan.md §5 lot 2, §7) — CA-SET-1, CA-SET-3, CA-FRM-1,
 * CA-NAV-4/5/6, critères #3 et #7 du plan.
 *
 * Service RÉEL (`creerReglagesService`) + persistance bouchon
 * (`creerPersistanceFactice`) plutôt qu'un `reglagesServiceFactice` : ces
 * tests portent sur ce que l’artisane observe ET sur ce qui est réellement écrit
 * (`persistance.espions.set`), motif transposé de `EcranCloture.test.tsx`.
 */

const ECRAN_REGLAGES: EcranCourant = {
	id: 'reglages',
	titre: 'Réglages',
	presentation: 'push',
}

const LIBELLE_CHAMP = 'SMIC horaire de référence'
const GARDE_SMIC_VIDE = 'Renseigne un SMIC horaire'
const GARDE_SMIC_INVALIDE = 'Le SMIC doit être supérieur à 0'
const CLE = cleSmicReference()

describe('EcranReglages — saisie, commit au blur et a Entree (critere #3)', () => {
	// La valeur tapee est VOLONTAIREMENT differente de celle en vigueur (9,4 par
	// defaut, persistance vierge) : depuis BUG-069 l'ecriture est conditionnee a un
	// changement reel, et taper « 9.40 » sur une reference deja a 9,4 ne serait
	// plus un commit mais un simple reformatage (teste a part, plus bas). « 20.50 »
	// -> « 20,5 » demontre exactement la meme propriete : le zero final TOMBE.
	it('commit au blur : persistance.set appele une fois avec 20.5, le champ affiche 20,5', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		await utilisateur.type(champ, '20.50')
		fireEvent.blur(champ)

		await waitFor(() => expect(champ).toHaveValue('20,5'))
		expect(persistance.espions.set).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).toHaveBeenCalledWith(CLE, 20.5)
	})

	it('commit a Entree : persistance.set appele une fois avec 20.5, le champ affiche 20,5', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		await utilisateur.type(champ, '20.50{enter}')

		await waitFor(() => expect(champ).toHaveValue('20,5'))
		expect(persistance.espions.set).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).toHaveBeenCalledWith(CLE, 20.5)
	})

	it('une valeur qui reparse a l identique se reformate SANS reecrire (BUG-069)', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		// 9,4 est deja la valeur en vigueur : rien a ecrire, mais le point saisi ne
		// doit pas rester a l'ecran.
		await utilisateur.type(champ, '9.40')
		fireEvent.blur(champ)

		await waitFor(() => expect(champ).toHaveValue('9,4'))
		expect(persistance.espions.set).not.toHaveBeenCalled()
	})
})

describe('EcranReglages — garde (CA-FRM-1, KR-045)', () => {
	it('saisie vide ou 0 n ecrit rien, message nomme, saisie fautive reste affichee', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		fireEvent.blur(champ)

		expect(await screen.findByText(GARDE_SMIC_VIDE)).toBeInTheDocument()
		expect(champ).toHaveValue('')
		expect(persistance.espions.set).not.toHaveBeenCalled()

		await utilisateur.type(champ, '0')
		fireEvent.blur(champ)

		expect(await screen.findByText(GARDE_SMIC_INVALIDE)).toBeInTheDocument()
		expect(champ).toHaveValue('0')
		expect(persistance.espions.set).not.toHaveBeenCalled()
	})
})

describe('EcranReglages — persistance entre deux montages (CA-SET-3)', () => {
	it('valeur reglee a 20 relue au remontage, jamais le defaut', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerReglagesService({ persistance })

		const { unmount } = render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		await utilisateur.type(champ, '20')
		fireEvent.blur(champ)
		await waitFor(() => expect(champ).toHaveValue('20'))

		unmount()

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		expect(await screen.findByLabelText(LIBELLE_CHAMP)).toHaveValue('20')
	})
})

describe('EcranReglages — sortie attend la resolution du commit en vol (critere #7)', () => {
	it('onSortir est appele seulement apres que persistance.set a resolu', async () => {
		const utilisateur = userEvent.setup()
		const persistanceBase = creerPersistanceFactice()
		let resoudreEcriture: (() => void) | undefined
		const setEspion = jest.fn(
			(_cle: string, _valeur: unknown) =>
				new Promise<void>((resolve) => {
					resoudreEcriture = resolve
				}),
		)
		const persistanceDifferee = Object.assign({}, persistanceBase, { set: setEspion })
		const service = creerReglagesService({ persistance: persistanceDifferee })
		const onSortir = jest.fn()

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={onSortir} />,
		)

		const champ = await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.clear(champ)
		await utilisateur.type(champ, '20')
		fireEvent.blur(champ)

		expect(setEspion).toHaveBeenCalledTimes(1)

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		// L'ecriture n'a pas encore resolu : onSortir n'a pas ete appele.
		expect(onSortir).not.toHaveBeenCalled()

		resoudreEcriture?.()
		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
	})

	it('sans commit en vol, la fleche de retour appelle onSortir normalement', async () => {
		const utilisateur = userEvent.setup()
		const service = creerReglagesService({ persistance: creerPersistanceFactice() })
		const onSortir = jest.fn()

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={onSortir} />,
		)

		await screen.findByLabelText(LIBELLE_CHAMP)
		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))

		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
	})
})

describe('EcranReglages — une seule affordance de sortie, titre en clair (CA-NAV-4/5/6)', () => {
	it('une seule sortie accessible, le titre Reglages nomme la region', async () => {
		const service = creerReglagesService({ persistance: creerPersistanceFactice() })

		render(
			<EcranReglages ecran={ECRAN_REGLAGES} reglagesService={service} onSortir={() => {}} />,
		)

		await screen.findByLabelText(LIBELLE_CHAMP)
		expect(
			screen.getAllByRole('button', { name: /^(Ouvrir le menu|Retour|Fermer)$/ }),
		).toHaveLength(1)
		expect(screen.getByRole('button', { name: 'Retour' })).toBeInTheDocument()
		expect(screen.getByRole('region', { name: 'Réglages' })).toBeInTheDocument()
	})
})
