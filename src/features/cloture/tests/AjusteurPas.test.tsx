import { useState } from 'react'

import { fireEvent, render, screen } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'

import { AjusteurPas } from '../components/AjusteurPas'

/**
 * Tests de composant d'`AjusteurPas`, itération 1 de `cloture`
 * (cloture-it1.plan.md §7, CA-FIN-2), puis itération 3
 * (cloture-it3.plan.md §7, §3.C, non-régression) : les deux boutons délèguent
 * désormais à `PaireBoutonsPas` (KR-022) — clamp POST-calcul
 * (`Math.max(plancher, valeur - pas)`) plutôt qu'un refus PRÉ-calcul.
 *
 * Au pas de 1 (quantité), les deux mécanismes produisent la MÊME valeur
 * observable ET le même comportement de garde : `PaireBoutonsPas` n'appelle
 * `onChange` que si la valeur clampée diffère de la valeur courante (revue PR
 * tech-lead, cloture-it3 — sinon un appui sans effet visible sur une journée
 * déjà au plancher entrerait dans `ajustementsMs` comme un jour « modifié »
 * qui ne l'est pas, et gèlerait le flush de l'intervalle en cours, KR-021).
 * Le comportement pour l’artisane reste inchangé : la quantité ne descend jamais
 * sous le plancher, et `onChange` n'est simplement pas appelé en dessous.
 *
 * Retour utilisateur (2026-08-16) : la valeur est devenue un `<input>`
 * saisissable au clavier (elle n'est plus un `<span>` — les requêtes
 * `getByText` deviennent `getByRole('textbox', ...)`/`getByDisplayValue`), et
 * `id` (nouvelle prop requise, revue PR tech-lead) permet à l'appelant
 * d'associer un `<label htmlFor>` — sans effet sur le nom accessible du champ,
 * qui reste `aria-label={libelle}`, prioritaire. Les nouveaux tests couvrent
 * le tampon de saisie local (`saisieEnCours`) : un entier valide part en
 * direct, un état invalide ou sous le plancher n'appelle jamais `onChange` et
 * se referme au blur, et un clic bouton referme un tampon abandonné plutôt
 * que de laisser un reliquat affiché.
 */

describe('AjusteurPas', () => {
	it('dix appuis sur diminuer depuis le plancher ne appellent jamais onChange', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={1}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)

		const boutonMoins = screen.getByRole('button', { name: 'Diminuer Objets' })
		expect(boutonMoins).not.toHaveAttribute('aria-disabled')
		expect(boutonMoins).not.toBeDisabled()

		for (let i = 0; i < 10; i += 1) {
			fireEvent.click(boutonMoins)
		}

		expect(onChange).not.toHaveBeenCalled()
	})

	it('diminuer au-dessus du plancher appelle onChange avec valeur moins le pas', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={3}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)
		fireEvent.click(screen.getByRole('button', { name: 'Diminuer Objets' }))
		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith(2)
	})

	it('augmenter appelle onChange avec valeur plus le pas, sans plafond', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={3}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)
		fireEvent.click(screen.getByRole('button', { name: 'Augmenter Objets' }))
		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith(4)
	})

	it('affiche la valeur courante, deux boutons nommes selon le libelle fourni', () => {
		render(
			<AjusteurPas
				id="journees"
				valeur={7}
				plancher={1}
				pas={1}
				libelle="Journées"
				onChange={() => {}}
			/>,
		)
		expect(screen.getByRole('textbox', { name: 'Journées' })).toHaveValue('7')
		expect(screen.getByRole('button', { name: 'Diminuer Journées' })).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Augmenter Journées' })).toBeInTheDocument()
	})

	it('taper un entier valide et superieur ou egal au plancher appelle onChange immediatement', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={3}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)
		const champ = screen.getByRole('textbox', { name: 'Objets' })
		fireEvent.change(champ, { target: { value: '12' } })
		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith(12)
	})

	it('une saisie vide, non numerique ou sous le plancher n appelle jamais onChange et revient a la derniere valeur valide au blur', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={3}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)
		const champ = screen.getByRole('textbox', { name: 'Objets' })

		fireEvent.change(champ, { target: { value: '0' } })
		expect(champ).toHaveValue('0')
		expect(onChange).not.toHaveBeenCalled()

		fireEvent.change(champ, { target: { value: '' } })
		expect(champ).toHaveValue('')
		expect(onChange).not.toHaveBeenCalled()

		fireEvent.blur(champ)
		expect(champ).toHaveValue('3')
	})

	it('une notation non decimale (scientifique, hexadecimale, espaces) n appelle jamais onChange', () => {
		const onChange = jest.fn()
		render(
			<AjusteurPas
				id="objets"
				valeur={3}
				plancher={1}
				pas={1}
				libelle="Objets"
				onChange={onChange}
			/>,
		)
		const champ = screen.getByRole('textbox', { name: 'Objets' })

		fireEvent.change(champ, { target: { value: '1e3' } })
		expect(onChange).not.toHaveBeenCalled()

		fireEvent.change(champ, { target: { value: '0x10' } })
		expect(onChange).not.toHaveBeenCalled()

		fireEvent.change(champ, { target: { value: ' 12 ' } })
		expect(onChange).not.toHaveBeenCalled()
	})

	it('un clic sur un bouton referme une saisie abandonnee plutot que de laisser un reliquat affiche', () => {
		function Enveloppe() {
			const [valeur, setValeur] = useState(3)
			return (
				<AjusteurPas
					id="objets"
					valeur={valeur}
					plancher={1}
					pas={1}
					libelle="Objets"
					onChange={setValeur}
				/>
			)
		}
		render(<Enveloppe />)
		const champ = screen.getByRole('textbox', { name: 'Objets' })

		fireEvent.change(champ, { target: { value: '' } })
		expect(champ).toHaveValue('')

		fireEvent.click(screen.getByRole('button', { name: 'Augmenter Objets' }))
		expect(champ).toHaveValue('4')
	})

	it('.ajusteur ne porte aucune regle overflow (BUG-058, non-regression)', () => {
		// Assertion structurelle sur le module CSS, jamais sur un style calculé :
		// jsdom ne charge pas les modules CSS. `overflow: hidden` sur `.ajusteur`
		// avait clippé l'anneau de focus de `.valeur:focus-visible` dès que le
		// champ Objets est devenu un `<input>` (0.1.21) — retiré au retour
		// utilisateur du 2026-08-16, quand un padding a rendu le clipping des
		// boutons −/+ inutile pour sa raison d'être d'origine. Même patron que
		// CoquilleEcran.test.tsx et BoutonActionDangereuse.test.tsx.
		const css = fs
			.readFileSync(
				path.join(__dirname, '..', 'components', 'AjusteurPas.module.css'),
				'utf8',
			)
			.replace(/\/\*[\s\S]*?\*\//g, '')
		const regleSlot = /\.ajusteur\s*\{([^}]*)\}/.exec(css)
		expect(regleSlot?.[1]).not.toMatch(/overflow/)
	})
})
