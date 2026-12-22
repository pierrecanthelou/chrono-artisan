import fs from 'node:fs'
import path from 'node:path'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { PeriodeVacances } from '../../../brain/VacancesService'
import { LignePeriode } from '../components/LignePeriode'

/**
 * Contrat de `LignePeriode` (CA-LST-1, CA-LST-2, CA-LST-7) -- `.claude/
 * raffinage/vacances-it1.plan.md` §5 lot 2, étendu `.claude/raffinage/
 * vacances-it2.plan.md` §3/§7. Précédent littéral : `LigneCreneau.test.tsx`.
 *
 * Clause de ciblage du plan §3 : seul CE fichier cite les textes de plage
 * littéralement — les autres tests d'it2 ciblent par motif ou par rang.
 */

const PERIODE: PeriodeVacances = {
	id: 'p1',
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: "Fermeture de l'atelier",
	creeLe: 0,
}

describe('LignePeriode', () => {
	it('porte la plage de dates, le motif et le nombre de jours calcule a l affichage', () => {
		render(<LignePeriode periode={PERIODE} onOuvrir={jest.fn()} />)

		expect(screen.getByText('10 → 24 août 2026')).toBeInTheDocument()
		expect(screen.getByText("Fermeture de l'atelier")).toBeInTheDocument()
		// 15 j calcules a l'affichage (nombreJoursPeriode), jamais lus d'un champ
		// -- PeriodeVacances n'en porte aucun.
		expect(screen.getByText('15 j')).toBeInTheDocument()
	})

	it('rend toujours sa pastille de categorie apres la promotion en brain/components', () => {
		// Non-regression de la promotion (plan `statistiques-it2` § 5 lot 2, § 7) :
		// le composant a quitte cette feature pour `brain/components/`, la ligne le
		// recoit par le baril et lui passe sa categorie. Le rendu ne doit pas avoir
		// bouge d'un caractere.
		const { container } = render(<LignePeriode periode={PERIODE} onOuvrir={jest.fn()} />)

		// La pastille REDOUBLE un libelle deja lisible : `aria-hidden`, donc hors de
		// portee des requetes de role et de texte. Elle se vise par sa classe --
		// precedent `.voile` (MenuPrincipal.test.tsx:126) ; sous identity-obj-proxy,
		// la classe rendue est le NOM du module, donc la categorie passee en prop.
		const pastille = container.querySelector('.pastille')
		expect(pastille).not.toBeNull()
		expect(pastille).toHaveClass('vacances')
		expect(pastille).toHaveAttribute('aria-hidden', 'true')

		// Sonde de SOURCE, jamais de runtime (KR-060) : jsdom ne resout aucune
		// variable CSS. La teinte de la categorie a suivi la promotion et reste le
		// token du § 9, jamais une couleur ecrite en dur.
		const css = fs.readFileSync(
			path.resolve(
				__dirname,
				'..',
				'..',
				'..',
				'brain',
				'components',
				'PastilleCategorie.module.css',
			),
			'utf8',
		)
		const blocVacances = /\.vacances\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocVacances).toMatch(/background:\s*var\(--color-data-vacances\)\s*;/)
	})

	it('n affiche aucune seconde ligne quand le motif est vide', () => {
		render(<LignePeriode periode={{ ...PERIODE, motif: '' }} onOuvrir={jest.fn()} />)

		expect(screen.queryByText("Fermeture de l'atelier")).not.toBeInTheDocument()
	})

	it('ouvre au clic avec son identifiant', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(<LignePeriode periode={PERIODE} onOuvrir={onOuvrir} />)

		await utilisateur.click(screen.getByRole('button'))

		expect(onOuvrir).toHaveBeenCalledWith('p1')
	})

	it('s ouvre aussi au clavier (Tab puis Entree)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(<LignePeriode periode={PERIODE} onOuvrir={onOuvrir} />)

		await utilisateur.tab()
		expect(screen.getByRole('button')).toHaveFocus()
		await utilisateur.keyboard('{Enter}')

		expect(onOuvrir).toHaveBeenCalledWith('p1')
	})

	it('declare le plancher 56px, le curseur et le focus visible dans son module CSS', () => {
		// jsdom ne charge aucun CSS, on lit le module comme du texte -- reprend
		// l'assertion CA-LST-7 d'it1 (LignePeriode.test.tsx:40 scinde, plan §7).
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LignePeriode.module.css'),
			'utf8',
		)
		const blocLigne = /\.ligne\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)
		expect(blocLigne).toMatch(/cursor:\s*pointer\s*;/)

		const blocFocus = /\.ligne:focus-visible\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocFocus).toMatch(/outline:\s*2px solid var\(--color-primary\)\s*;/)
	})

	it('la ligne n est pas elle-meme balayable -- le balayage appartient a l ecran', () => {
		// Retitre a it3 (plan §5 lot 1, §8 desaccord nº 9) : l'invariant SURVIT a
		// l'arrivee du balayage, seul le libelle « en it2 » etait perime. Le geste
		// vit dans `LigneBalayable`, monte par `EcranVacances`, qui recoit cette
		// ligne en `children` -- elle-meme n'en porte rien.
		render(<LignePeriode periode={PERIODE} onOuvrir={jest.fn()} />)

		// UN SEUL bouton dans le sous-arbre de la ligne, jamais un second controle
		// de balayage (calque `LigneCreneau.test.tsx:54`).
		expect(screen.getAllByRole('button')).toHaveLength(1)

		// Sonde de SOURCE, jamais de runtime (KR-060) : jsdom n'expose pas
		// PointerEvent et n'applique aucun CSS.
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LignePeriode.module.css'),
			'utf8',
		)
		expect(css).not.toMatch(/transform/)
	})

	it('formate la plage : meme mois et meme annee / mois differents / annees differentes', () => {
		render(<LignePeriode periode={PERIODE} onOuvrir={jest.fn()} />)
		expect(screen.getByText('10 → 24 août 2026')).toBeInTheDocument()

		const { unmount } = render(
			<LignePeriode
				periode={{ ...PERIODE, id: 'p2', dateDebut: '2026-12-28', dateFin: '2027-01-04' }}
				onOuvrir={jest.fn()}
			/>,
		)
		expect(screen.getByText('28 décembre → 4 janvier 2027')).toBeInTheDocument()
		unmount()

		render(
			<LignePeriode
				periode={{ ...PERIODE, id: 'p3', dateDebut: '2026-07-30', dateFin: '2026-08-02' }}
				onOuvrir={jest.fn()}
			/>,
		)
		expect(screen.getByText('30 juillet → 2 août 2026')).toBeInTheDocument()
	})
})
