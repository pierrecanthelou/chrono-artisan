import { fireEvent, render, screen } from '@testing-library/react'

import { BoutonValidationGuarde } from '../components'

/**
 * Tests de composant de `BoutonValidationGuarde` — écrits à l'itération 2 de
 * `cloture` (motif CA-FRM-1 complet, `manque: string | null` unique source de
 * l'état), déplacés ici avec le composant à l'itération 1 de `catalogue`.
 *
 * Les trois premiers `describe` sont ceux de `cloture`, **inchangés** à
 * l'exception du chemin d'import : c'est la preuve que la promotion n'a rien
 * changé au comportement. Le quatrième est neuf — la prop `avecIcone`.
 *
 * KR-017 : un bouton `aria-disabled` reste un élément DOM cliquable — chaque
 * test de l'état bloqué clique réellement et vérifie l'absence de
 * déclenchement, jamais seulement la présentation.
 */

const LIBELLE_PRET = 'Enregistrer et terminer'

describe('BoutonValidationGuarde — etat pret (manque=null)', () => {
	it('aucun aria-disabled, le clic declenche onDeclencher une fois, jamais onTentativeBloquee', () => {
		const onDeclencher = jest.fn()
		const onTentativeBloquee = jest.fn()
		render(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque={null}
				onDeclencher={onDeclencher}
				onTentativeBloquee={onTentativeBloquee}
			/>,
		)
		const bouton = screen.getByRole('button', { name: LIBELLE_PRET })
		expect(bouton).not.toHaveAttribute('aria-disabled')

		fireEvent.click(bouton)
		expect(onDeclencher).toHaveBeenCalledTimes(1)
		expect(onTentativeBloquee).not.toHaveBeenCalled()
	})
})

describe('BoutonValidationGuarde — etat bloque (manque non-null), 3 cas (KR-017, CA-FRM-1)', () => {
	it.each([
		'Renseigne un prix de vente',
		'Le prix doit être supérieur à 0',
		'Un troisieme manque quelconque',
	])(
		'manque=%s : aria-disabled, jamais disabled natif, clic declenche onTentativeBloquee seul, jamais onDeclencher, aucune navigation',
		(manque) => {
			const onDeclencher = jest.fn()
			const onTentativeBloquee = jest.fn()
			render(
				<BoutonValidationGuarde
					libellePret={LIBELLE_PRET}
					manque={manque}
					onDeclencher={onDeclencher}
					onTentativeBloquee={onTentativeBloquee}
				/>,
			)
			const bouton = screen.getByRole('button', { name: manque })
			expect(bouton).toHaveAttribute('aria-disabled', 'true')
			expect(bouton).not.toBeDisabled()

			fireEvent.click(bouton)
			fireEvent.click(bouton)
			expect(onDeclencher).not.toHaveBeenCalled()
			expect(onTentativeBloquee).toHaveBeenCalledTimes(2)
		},
	)
})

describe('BoutonValidationGuarde — le libelle affiche precisement manque, sans logique interne (CA-FIN-4)', () => {
	it('le texte affiche est EXACTEMENT manque en etat bloque, EXACTEMENT libellePret en etat pret', () => {
		const { rerender } = render(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque="Renseigne un prix de vente"
				onDeclencher={() => {}}
				onTentativeBloquee={() => {}}
			/>,
		)
		expect(screen.getByText('Renseigne un prix de vente')).toBeInTheDocument()
		expect(screen.queryByText(LIBELLE_PRET)).not.toBeInTheDocument()

		rerender(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque={null}
				onDeclencher={() => {}}
				onTentativeBloquee={() => {}}
			/>,
		)
		expect(screen.getByText(LIBELLE_PRET)).toBeInTheDocument()
		expect(screen.queryByText('Renseigne un prix de vente')).not.toBeInTheDocument()
	})
})

describe('BoutonValidationGuarde — avecIcone (catalogue it1, ecart canonique tranche)', () => {
	it('prop omise : la coche est rendue, aria-hidden — le CTA de cloture est inchange', () => {
		// Le défaut `true` EST la preuve d'iso-comportement de la promotion : le site
		// d'appel de `cloture` ne passe pas la prop et doit continuer de dessiner sa
		// coche (canonique l.271).
		const { container } = render(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque={null}
				onDeclencher={() => {}}
				onTentativeBloquee={() => {}}
			/>,
		)
		const icone = container.querySelector('svg')
		expect(icone).not.toBeNull()
		// `aria-hidden` : la coche est un ornement, le libellé porte déjà le sens —
		// sans quoi le nom accessible du bouton changerait entre les deux appelants.
		expect(icone).toHaveAttribute('aria-hidden', 'true')
		expect(screen.getByRole('button', { name: LIBELLE_PRET })).toBeInTheDocument()
	})

	it('avecIcone=false : aucune coche, libelle et nom accessible strictement identiques', () => {
		// Modèle d'objet (canonique l.537) n'en dessine aucune. Le libellé, lui, ne
		// bouge pas : c'est le seul endroit où l'utilisatrice lit ce qui manque.
		const { container } = render(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque={null}
				onDeclencher={() => {}}
				onTentativeBloquee={() => {}}
				avecIcone={false}
			/>,
		)
		expect(container.querySelector('svg')).toBeNull()
		expect(screen.getByRole('button', { name: LIBELLE_PRET })).toBeInTheDocument()
	})

	it('avecIcone=false ne change rien a la garde : clic bloque, onTentativeBloquee seul (KR-017)', () => {
		const onDeclencher = jest.fn()
		const onTentativeBloquee = jest.fn()
		render(
			<BoutonValidationGuarde
				libellePret={LIBELLE_PRET}
				manque="Indique un nom de création"
				onDeclencher={onDeclencher}
				onTentativeBloquee={onTentativeBloquee}
				avecIcone={false}
			/>,
		)

		const bouton = screen.getByRole('button', { name: 'Indique un nom de création' })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		fireEvent.click(bouton)
		expect(onDeclencher).not.toHaveBeenCalled()
		expect(onTentativeBloquee).toHaveBeenCalledTimes(1)
	})
})
