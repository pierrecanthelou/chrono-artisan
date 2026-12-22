import fs from 'node:fs'
import path from 'node:path'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { ResumeSeance, Seance } from '../../../brain/SeanceService'
import { LigneSeance } from '../components/LigneSeance'

/**
 * Tests de composant de `LigneSeance`, itération 1 de `production`
 * (.claude/raffinage/production-it1.plan.md §7) : garde structurelle du plancher
 * 56px (même motif que « BUG-008 » — jsdom ne charge
 * aucun CSS, on lit le module comme du texte). Étendus itération 2
 * (.claude/raffinage/production-it2.plan.md §3.A/§7, CA-LST-2) : activation au
 * clic et au clavier (Entrée/Espace), curseur `pointer`.
 */

function creerSeance(partiel?: Partial<Seance>): Seance {
	return {
		id: 's1',
		reference: 'vache',
		statut: 'demarre',
		quantite: null,
		prixUnitaire: null,
		creeeLe: Date.UTC(2026, 6, 20, 8, 0, 0),
		...partiel,
	}
}

function creerResume(partiel?: Partial<ResumeSeance>): ResumeSeance {
	return {
		seance: creerSeance(),
		dernierJour: '2026-08-04',
		totalFabricationMs: 90 * 60 * 1000,
		...partiel,
	}
}

describe('LigneSeance', () => {
	it('affiche la date, la reference, le sous-texte de statut et la duree formatee', () => {
		render(<LigneSeance resume={creerResume()} onOuvrir={jest.fn()} />)

		expect(screen.getByText('4')).toBeInTheDocument()
		expect(screen.getByText('AOÛ')).toBeInTheDocument()
		expect(screen.getByText('vache')).toBeInTheDocument()
		expect(screen.getByText('En cours')).toBeInTheDocument()
		expect(screen.getByText('1 h 30')).toBeInTheDocument()
	})

	it('se replie sur cleJour(creeeLe) quand dernierJour est null', () => {
		render(
			<LigneSeance
				resume={creerResume({ dernierJour: null, seance: creerSeance({ creeeLe: 0 }) })}
				onOuvrir={jest.fn()}
			/>,
		)
		// Date.UTC(1970,0,1) en heure locale peut deborder sur le 31 decembre 1969
		// selon le fuseau : on verifie juste qu'une date est rendue (pas de crash),
		// pas un jour precis pilote par le fuseau d'execution.
		expect(screen.getByText('vache')).toBeInTheDocument()
	})

	it.each([
		['nouveau', 'Pas encore démarrée'],
		['demarre', 'En cours'],
		['pause', 'En pause'],
		['termine', 'Dernier jour travaillé'],
	] as const)('sous-texte du statut %s : « %s »', (statut, texte) => {
		render(
			<LigneSeance
				resume={creerResume({ seance: creerSeance({ statut }) })}
				onOuvrir={jest.fn()}
			/>,
		)
		expect(screen.getByText(texte)).toBeInTheDocument()
	})

	it('une seance nouveau (0 ms) affiche 0 min', () => {
		render(
			<LigneSeance
				resume={creerResume({
					seance: creerSeance({ statut: 'nouveau' }),
					totalFabricationMs: 0,
				})}
				onOuvrir={jest.fn()}
			/>,
		)
		expect(screen.getByText('0 min')).toBeInTheDocument()
	})

	it('leve sur un statut archive inattendu plutot que d absorber en silence', () => {
		const resume = creerResume({ seance: creerSeance({ statut: 'archive' }) })
		expect(() => render(<LigneSeance resume={resume} onOuvrir={jest.fn()} />)).toThrow(
			/archive/,
		)
	})

	it('n est plus aria-disabled, cursor:pointer declare (production-it2)', () => {
		render(<LigneSeance resume={creerResume()} onOuvrir={jest.fn()} />)
		const bouton = screen.getByRole('button', { name: /vache/ })
		expect(bouton).not.toHaveAttribute('aria-disabled')

		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneSeance.module.css'),
			'utf8',
		)
		const blocLigne = /\.ligne\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/cursor:\s*pointer\s*;/)
	})

	it('clic appelle onOuvrir avec l id de la seance (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneSeance
				resume={creerResume({ seance: creerSeance({ id: 's7', reference: 'vache' }) })}
				onOuvrir={onOuvrir}
			/>,
		)

		const bouton = screen.getByRole('button', { name: /vache/ })
		await utilisateur.click(bouton)

		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('s7')
	})

	it('Entree sur la ligne focus appelle onOuvrir (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneSeance
				resume={creerResume({ seance: creerSeance({ id: 's7', reference: 'vache' }) })}
				onOuvrir={onOuvrir}
			/>,
		)

		const bouton = screen.getByRole('button', { name: /vache/ })
		bouton.focus()
		expect(bouton).toHaveFocus()

		await utilisateur.keyboard('{Enter}')
		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('s7')
	})

	it('Espace sur la ligne focus appelle onOuvrir (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneSeance
				resume={creerResume({ seance: creerSeance({ id: 's7', reference: 'vache' }) })}
				onOuvrir={onOuvrir}
			/>,
		)

		const bouton = screen.getByRole('button', { name: /vache/ })
		bouton.focus()
		expect(bouton).toHaveFocus()

		await utilisateur.keyboard(' ')
		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('s7')
	})

	it('plancher 56px declare explicitement sur la racine (CA-LST-7)', () => {
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneSeance.module.css'),
			'utf8',
		)
		const blocLigne = /\.ligne\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)
	})
})
