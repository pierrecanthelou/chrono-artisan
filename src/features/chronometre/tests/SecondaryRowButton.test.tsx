import { fireEvent, render, screen } from '@testing-library/react'

import { SecondaryRowButton } from '../components/SecondaryRowButton'

/**
 * Tests de composant de `SecondaryRowButton`, itération 5
 * (.claude/raffinage/chronometre-it5.plan.md §7).
 *
 * `tone` (deux valeurs, `neutral`|`gold-active`) retiré à l'itération 10
 * (.claude/raffinage/chronometre-it10.plan.md §5, §7) : le slot-swap avec
 * `HeroEmptyAction` (CA-CHR-8, décision utilisateur 2026-08-17) a fait perdre
 * à `gold-active` son dernier appelant — `tone` a disparu de la signature du
 * composant, `.toneNeutral` reste seule, inconditionnelle. Les tests
 * `gold-active` sont retirés en conséquence ; le seul axe qui reste à prouver
 * est `inerte`, qui pilote `aria-disabled` et le garde de clic.
 */

describe('SecondaryRowButton', () => {
	it('inerte pilote aria-disabled et le garde de clic', () => {
		const onDeclencherA = jest.fn()
		const { rerender } = render(
			<SecondaryRowButton
				libelle="Autre"
				icone="horloge"
				inerte={false}
				onDeclencher={onDeclencherA}
			/>,
		)

		const boutonActif = screen.getByRole('button', { name: 'Autre' })
		expect(boutonActif).not.toHaveAttribute('aria-disabled')
		fireEvent.click(boutonActif)
		expect(onDeclencherA).toHaveBeenCalledTimes(1)

		// Inerte : aria-disabled apparaît, le clic ne déclenche plus rien — le
		// composant garde lui-même onDeclencher, jamais l'appelant.
		const onDeclencherB = jest.fn()
		rerender(
			<SecondaryRowButton
				libelle="Choisis un nom de création"
				icone="play"
				inerte={true}
				onDeclencher={onDeclencherB}
			/>,
		)
		const boutonInerte = screen.getByRole('button', {
			name: 'Choisis un nom de création',
		})
		expect(boutonInerte).toHaveAttribute('aria-disabled', 'true')
		fireEvent.click(boutonInerte)
		fireEvent.click(boutonInerte)
		expect(onDeclencherB).not.toHaveBeenCalled()
		// Jamais `disabled` natif : reste annonçable et dans l'ordre de tabulation.
		expect(boutonInerte).not.toBeDisabled()
	})

	// BUG-014 (revue de PR it5) : un nom de création est de longueur libre
	// (`ReferenceField` n'impose aucun `maxLength`) — un libellé très long ne
	// doit jamais faire déborder le bouton, seulement se tronquer visuellement.
	it('un libellé très long porte les classes de troncature, jamais de débordement', () => {
		const libelleTresLong =
			'Démarrer mobile forêt avec douze animaux en tissu suspendus et un cerf-volant supplémentaire'
		render(
			<SecondaryRowButton
				libelle={libelleTresLong}
				icone="play"
				inerte={false}
				onDeclencher={() => {}}
			/>,
		)
		const bouton = screen.getByRole('button', { name: libelleTresLong })
		const libelleAffiche = screen.getByText(libelleTresLong)
		expect(bouton.className).toMatch(/bouton/)
		expect(libelleAffiche.className).toMatch(/libelle/)
	})

	// `cloture` it1 : troisième valeur d'icône, pour le bouton « Terminer la
	// séance » de l'Accueil. Le composant reste local à `chronometre` — aucune
	// promotion vers `brain/components/` tant qu'un second vrai consommateur
	// n'existe pas (désaccord nº 1 du plan cloture-it1).
	it('les trois icones rendent chacune leur trace, et une seule a la fois', () => {
		const traces: Readonly<Record<string, string>> = {
			// Relevés dans le composant : ils sont le contrat visuel, et un glyphe qui
			// bascule sur un autre à l'insu de tous ne se voit sur aucune assertion de
			// texte — l'icône est `aria-hidden`, elle n'a pas de nom accessible.
			coche: 'M5 13l4 4L19 7',
			play: 'M6 3l14 9-14 9z',
			horloge: 'M12 7v5l3 2',
		}

		for (const [icone, trace] of Object.entries(traces)) {
			const rendu = render(
				<SecondaryRowButton
					libelle="Terminer la séance"
					icone={icone as 'coche' | 'play' | 'horloge'}
					inerte={false}
					onDeclencher={() => {}}
				/>,
			)
			const bouton = screen.getByRole('button', { name: 'Terminer la séance' })
			const traces_rendues = [...bouton.querySelectorAll('path')].map((chemin) =>
				chemin.getAttribute('d'),
			)
			expect(traces_rendues).toContain(trace)
			// Les autres glyphes ne sont pas rendus en même temps.
			for (const [autre, traceAutre] of Object.entries(traces)) {
				if (autre !== icone) {
					expect(traces_rendues).not.toContain(traceAutre)
				}
			}
			rendu.unmount()
		}
	})

	it('la coche a une jointure arrondie — sans elle, sa pointe se termine en biseau', () => {
		render(
			<SecondaryRowButton
				libelle="Terminer la séance"
				icone="coche"
				inerte={false}
				onDeclencher={() => {}}
			/>,
		)
		const svg = screen.getByRole('button', { name: 'Terminer la séance' }).querySelector('svg')
		expect(svg).toHaveAttribute('stroke-linejoin', 'round')
		expect(svg).toHaveAttribute('stroke-linecap', 'round')
		// L'icône reste décorative : le nom accessible du bouton est son texte.
		expect(svg).toHaveAttribute('aria-hidden', 'true')
	})
})
