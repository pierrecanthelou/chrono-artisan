import fs from 'node:fs'
import path from 'node:path'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Creneau } from '../../../brain/CreneauService'
import { LigneCreneau } from '../components/LigneCreneau'

/**
 * Contrat de `LigneCreneau` (CA-LST-1, CA-LST-2, CA-LST-7, volet
 * « étiquette » de CA-FRM-4) -- `.claude/raffinage/creneaux-it1.plan.md` §5
 * lot 2, §7, étendu `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2, §7
 * (la ligne s'ouvre).
 */

/** Tiret demi-cadratin (U+2013), format de ligne canonique l.912. */
const SEPARATEUR = '–'
const HEURES_ATTENDUES = `09 h 00 ${SEPARATEUR} 19 h 00`

const CRENEAU_BOUTIQUE: Creneau = {
	id: 'c1',
	type: 'boutique',
	lieu: 'Atelier de l’artisane',
	jour: '2026-08-08',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('LigneCreneau', () => {
	it('porte le quantieme le mois le lieu les heures l etiquette de type et la duree', () => {
		render(<LigneCreneau creneau={CRENEAU_BOUTIQUE} onOuvrir={jest.fn()} />)

		expect(screen.getByText('8')).toBeInTheDocument()
		expect(screen.getByText('AOÛ')).toBeInTheDocument()
		expect(screen.getByText('Atelier de l’artisane')).toBeInTheDocument()
		expect(screen.getByText(HEURES_ATTENDUES)).toBeInTheDocument()
		expect(screen.getByText('Boutique')).toBeInTheDocument()
		expect(screen.getByText('10 h 00')).toBeInTheDocument()
	})

	it('rend le type Marche avec son etiquette propre', () => {
		render(
			<LigneCreneau
				creneau={{ ...CRENEAU_BOUTIQUE, id: 'c2', type: 'marche' }}
				onOuvrir={jest.fn()}
			/>,
		)

		expect(screen.getByText('Marché')).toBeInTheDocument()
	})

	it('est un bouton qui transmet son identifiant, plancher 56px conserve', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(<LigneCreneau creneau={CRENEAU_BOUTIQUE} onOuvrir={onOuvrir} />)

		const ligne = screen.getByRole('button')

		await utilisateur.click(ligne)
		expect(onOuvrir).toHaveBeenCalledWith('c1')

		// La ligne s'ouvre (CA-LST-2), elle ne devient pas balayable (it3) :
		// un seul bouton dans le sous-arbre de la ligne, jamais un second
		// contrôle de balayage.
		expect(screen.getAllByRole('button')).toHaveLength(1)

		// Plancher 56px déclaré EXPLICITEMENT sur la racine (CA-LST-7) -- même
		// motif que `LigneSeance.test.tsx` : jsdom ne charge aucun CSS, on lit
		// le module comme du texte.
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneCreneau.module.css'),
			'utf8',
		)
		const blocLigne = /\.ligne\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)
	})

	it('s ouvre aussi au clavier avec son identifiant (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(<LigneCreneau creneau={CRENEAU_BOUTIQUE} onOuvrir={onOuvrir} />)

		const ligne = screen.getByRole('button')
		ligne.focus()
		await utilisateur.keyboard('{Enter}')

		expect(onOuvrir).toHaveBeenCalledWith('c1')
	})
})
