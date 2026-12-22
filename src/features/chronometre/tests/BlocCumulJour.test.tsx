import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { BlocCumulJour } from '../components/BlocCumulJour'

/**
 * Bloc date + cumul de l'en-tête de l'Accueil (CA-CHR-1, itération 6 ;
 * actionnable depuis l'itération 1 de `autre`, plan §3/§5 lot 3).
 *
 * Présentation pure : les valeurs viennent en props, aucun service, aucune
 * horloge, aucun état. Les textes sont assertés **verbatim** — c'est le contrat
 * de design §3, pas « un nombre s'affiche ».
 *
 * La position réelle dans l'en-tête (alignement gauche, hauteur, tailles) n'est
 * pas assertable sous jsdom, qui ne charge aucun CSS : vérifiée par calcul et par
 * revue de design, comme aux itérations précédentes.
 */

const LIBELLE_OUVRIR = 'Temps « Autre » par jour'

describe('BlocCumulJour', () => {
	it('rend la date en toutes lettres puis le cumul au format « X h YY »', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={2 * 3_600_000 + 17 * 60_000}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)

		expect(screen.getByText('Mardi 4 août')).toBeInTheDocument()
		expect(screen.getByText('2 h 17')).toBeInTheDocument()
	})

	it('une journee sans aucun temps rend « 0 min », jamais « 0 h 00 »', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={0}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)

		expect(screen.getByText('0 min')).toBeInTheDocument()
		expect(screen.queryByText('0 h 00')).not.toBeInTheDocument()
	})

	it('sous une heure, le cumul s ecrit en minutes seules', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={45 * 60_000}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)

		expect(screen.getByText('45 min')).toBeInTheDocument()
	})

	it('le meme jour et le meme total rendent exactement le meme texte a chaque rendu', () => {
		// Aucun ticker, aucune horloge : deux rendus successifs du même couple de
		// props ne peuvent pas diverger (CA-CHR-1, « Pas de temps réel »).
		const { rerender } = render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={3_600_000}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)
		expect(screen.getByText('1 h 00')).toBeInTheDocument()

		rerender(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={3_600_000}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)
		expect(screen.getByText('1 h 00')).toBeInTheDocument()
	})

	it('est un bouton unique nomme Temps Autre par jour, ouvre au clic et au clavier (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={0}
				autreImposeMs={null}
				onOuvrir={onOuvrir}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_OUVRIR })
		await utilisateur.click(bouton)
		expect(onOuvrir).toHaveBeenCalledTimes(1)

		bouton.focus()
		await utilisateur.keyboard('{Enter}')
		expect(onOuvrir).toHaveBeenCalledTimes(2)
	})

	it('decrit la date et le cumul via aria-describedby, jamais avales par le nom accessible (revue tech-lead, majeur 1)', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={2 * 3_600_000 + 17 * 60_000}
				autreImposeMs={2_400_000}
				onOuvrir={() => {}}
			/>,
		)

		const bouton = screen.getByRole('button', { name: LIBELLE_OUVRIR })
		const idsDescription = (bouton.getAttribute('aria-describedby') ?? '').split(' ')
		expect(idsDescription.length).toBe(2)

		const description = idsDescription
			.map((id) => document.getElementById(id)?.textContent ?? '')
			.join(' ')
		expect(description).toContain('Mardi 4 août')
		expect(description).toContain('2 h 17')
		expect(description).toContain('Ajusté')
	})

	it('affiche la pastille Ajuste quand autreImposeMs n est pas null', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={3_600_000}
				autreImposeMs={2_400_000}
				onOuvrir={() => {}}
			/>,
		)

		expect(screen.getByText('Ajusté')).toBeInTheDocument()
	})

	it('n affiche aucune pastille quand autreImposeMs vaut null', () => {
		render(
			<BlocCumulJour
				jour="2026-08-04"
				totalMs={3_600_000}
				autreImposeMs={null}
				onOuvrir={() => {}}
			/>,
		)

		expect(screen.queryByText('Ajusté')).not.toBeInTheDocument()
	})
})
