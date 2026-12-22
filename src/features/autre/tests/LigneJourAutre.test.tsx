import fs from 'node:fs'
import path from 'node:path'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { JourneeAutre } from '../../../brain/SeanceService'
import { LigneJourAutre } from '../components/LigneJourAutre'

/**
 * Contrat de `LigneJourAutre` (CA-AUT-5, CA-AUT-6) — itération 1 de `autre`
 * (`.claude/raffinage/autre-it1.plan.md` §3/§5 lot 3, §7). Fichier ajouté au lot
 * en complétion mécanique d'une omission de la liste (le plan §7 nomme ce
 * fichier, la liste du lot ne le cite pas — même précédent que
 * `useModeleExistant.test.ts`, catalogue-it3, et `src/tests/App.test.tsx` en
 * it2 de `autre`, cf. `specification.json` de la présente feature).
 *
 * Étendu it2 lot 2 (`.claude/raffinage/autre-it2.plan.md` §3/§6/§7) : bouton
 * « Retirer », son garde-fou CA-AUT-6/CA-FRM-1/KR-017, et les deux gardes de
 * style CA-LST-7/KR-016-020 lues comme du texte (jsdom ne charge aucun CSS).
 */

function creerJournee(surcharges: Partial<JourneeAutre> = {}): JourneeAutre {
	return {
		jour: '2026-08-03',
		mesureMs: 20 * 60_000,
		autreImposeMs: null,
		retenuMs: 20 * 60_000,
		autreEnCours: false,
		...surcharges,
	}
}

describe('LigneJourAutre', () => {
	it('affiche le libelle Ajuste sur un jour ajuste, jamais une valeur nue', () => {
		render(
			<LigneJourAutre
				journee={creerJournee({
					autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
					retenuMs: 2 * 3_600_000 + 35 * 60_000,
				})}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={() => {}}
			/>,
		)

		expect(screen.getByText('Ajusté')).toBeInTheDocument()
	})

	it('un jour jamais ajuste ne porte aucune pastille', () => {
		render(
			<LigneJourAutre
				journee={creerJournee({ autreImposeMs: null })}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={() => {}}
			/>,
		)

		expect(screen.queryByText('Ajusté')).not.toBeInTheDocument()
	})

	it('un Autre en cours desactive le champ AVANT tout appel et nomme le manque (CA-AUT-6)', () => {
		const onAjuster = jest.fn()
		render(
			<LigneJourAutre
				journee={creerJournee({ autreEnCours: true })}
				label="lun. 3 août"
				onAjuster={onAjuster}
				onRetirer={() => {}}
			/>,
		)

		expect(screen.getByText("Arrête « Autre » avant d'ajuster ce jour.")).toBeInTheDocument()
		// KR-060 : un `<input type="time">` n'a JAMAIS le rôle `textbox`, donc la
		// ligne ci-dessus ne peut pas rougir. C'est celle d'après qui prouve.
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(document.querySelector('input[type="time"]')).not.toBeInTheDocument()
		expect(onAjuster).not.toHaveBeenCalled()
	})

	it('libelle du jour rendu et repris dans l aria-label du champ', () => {
		render(
			<LigneJourAutre
				journee={creerJournee()}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={() => {}}
			/>,
		)

		expect(screen.getByText('lun. 3 août')).toBeInTheDocument()
		expect(screen.getByLabelText('Temps du lun. 3 août')).toBeInTheDocument()
	})

	it('le bouton retirer n existe que sur une ligne ajustee', () => {
		const { rerender } = render(
			<LigneJourAutre
				journee={creerJournee({ autreImposeMs: null })}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={() => {}}
			/>,
		)

		expect(
			screen.queryByRole('button', { name: "Retirer l'ajustement" }),
		).not.toBeInTheDocument()

		rerender(
			<LigneJourAutre
				journee={creerJournee({
					autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
					retenuMs: 2 * 3_600_000 + 35 * 60_000,
				})}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={() => {}}
			/>,
		)

		expect(screen.getByRole('button', { name: "Retirer l'ajustement" })).toBeInTheDocument()
	})

	it('le retrait est atteignable mais desactive quand Autre tourne ce jour, clic reel sans effet', async () => {
		const utilisateur = userEvent.setup()
		const onRetirer = jest.fn()
		render(
			<LigneJourAutre
				journee={creerJournee({
					autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
					retenuMs: 2 * 3_600_000 + 35 * 60_000,
					autreEnCours: true,
				})}
				label="lun. 3 août"
				onAjuster={() => {}}
				onRetirer={onRetirer}
			/>,
		)

		// Interrogé par le NOM DE REFUS, pas par « Retirer l'ajustement » : c'est ce
		// qui prouve CA-FRM-1 sur le BOUTON. Un `getByText` du message passerait
		// grâce au `<span>` de `ChampDureeHHMM` et resterait vert sans le bouton.
		const bouton = screen.getByRole('button', {
			name: "Arrête « Autre » avant d'ajuster ce jour.",
		})
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		expect(
			screen.queryByRole('button', { name: "Retirer l'ajustement" }),
		).not.toBeInTheDocument()

		await utilisateur.click(bouton)

		expect(onRetirer).not.toHaveBeenCalled()
	})

	it('declare un plancher de hauteur explicite --size-row-min, le retirer fait echouer le test', () => {
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneJourAutre.module.css'),
			'utf8',
		)
		const blocLigne = /\.ligne\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)
	})

	it('le bouton retirer porte color-alert-strong jamais color-alert brut', () => {
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneJourAutre.module.css'),
			'utf8',
		)
		const blocBouton = /\.boutonRetirer\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocBouton).toMatch(/--color-alert-strong/)
		expect(blocBouton).not.toMatch(/--color-alert\)/)
	})
})
