import { fireEvent, render, screen } from '@testing-library/react'

import { PaireBoutonsPas } from '../components/PaireBoutonsPas'

/**
 * Tests de composant de `PaireBoutonsPas`, itération 3 de `cloture`
 * (cloture-it3.plan.md §7, §3.C, KR-022).
 *
 * Le clamp est POST-calcul, jamais un refus pré-calcul : au pas de 5 minutes,
 * un appui sur « − » depuis une valeur inférieure au pas doit atterrir
 * exactement sur le plancher, jamais en dessous ni bloqué avant (#8).
 */

describe('PaireBoutonsPas', () => {
	it('diminuer clampe exactement au plancher quand le pas depasse l ecart restant (KR-022, #8)', () => {
		const onChange = jest.fn()
		const DEUX_MINUTES_MS = 2 * 60_000
		const CINQ_MINUTES_MS = 5 * 60_000

		render(
			<PaireBoutonsPas
				valeur={DEUX_MINUTES_MS}
				plancher={0}
				pas={CINQ_MINUTES_MS}
				libelle="le temps du jour"
				onChange={onChange}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Diminuer le temps du jour' }))

		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith(0)
	})

	it('diminuer au-dessus du plancher retire exactement le pas', () => {
		const onChange = jest.fn()
		render(<PaireBoutonsPas valeur={20} plancher={0} pas={5} libelle="X" onChange={onChange} />)

		fireEvent.click(screen.getByRole('button', { name: 'Diminuer X' }))

		expect(onChange).toHaveBeenCalledWith(15)
	})

	it('augmenter sans plafond ajoute simplement le pas', () => {
		const onChange = jest.fn()
		render(<PaireBoutonsPas valeur={20} plancher={0} pas={5} libelle="X" onChange={onChange} />)

		fireEvent.click(screen.getByRole('button', { name: 'Augmenter X' }))

		expect(onChange).toHaveBeenCalledWith(25)
	})

	it('augmenter clampe au plafond quand il est fourni', () => {
		const onChange = jest.fn()
		render(
			<PaireBoutonsPas
				valeur={8}
				plancher={0}
				plafond={10}
				pas={5}
				libelle="X"
				onChange={onChange}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Augmenter X' }))

		expect(onChange).toHaveBeenCalledWith(10)
	})

	it('les deux boutons sont des cibles nommees, jamais desactivees', () => {
		render(<PaireBoutonsPas valeur={5} plancher={0} pas={1} libelle="Y" onChange={() => {}} />)

		const moins = screen.getByRole('button', { name: 'Diminuer Y' })
		const plus = screen.getByRole('button', { name: 'Augmenter Y' })

		expect(moins).not.toBeDisabled()
		expect(plus).not.toBeDisabled()
	})
})
