import { fireEvent, render, screen } from '@testing-library/react'

import type { FluxJournee } from '../../../brain/utils/temps'
import { BlocJournees } from '../components/BlocJournees'

/**
 * Tests de composant de `BlocJournees`, itération 3 de `cloture`
 * (cloture-it3.plan.md §7, CA-FIN-7). Composant purement présentationnel :
 * ces tests portent sur le rendu et le relais de `onAjuster`, jamais sur
 * l'arithmétique de composition (`appliquerAjustementsJournees`, déjà
 * couverte par `src/brain/tests/temps.test.ts`, lot 1).
 *
 * Réécrits le 2026-08-28 (demande utilisatrice) : les deux boutons `−`/`+` par
 * pas de 5 minutes ont cédé la place à un `<input type="time">`. Les assertions
 * passent donc du CLIC sur un bouton nommé au CHANGEMENT de valeur du champ,
 * et la durée n'est plus lue dans un `<span>` mais dans la valeur du contrôle.
 * La conversion durée ↔ `HH:MM` elle-même est éprouvée dans
 * `src/brain/tests/heures.test.ts`, jamais ici.
 *
 * Les champs sont visés par leur `aria-label` (« Temps du lun. 3 août »), et
 * non par `screen.getByRole('textbox')` : deux lignes rendent deux contrôles
 * identiques en tout sauf ce nom, et une requête au document nu les
 * confondrait en restant verte (KR-061).
 *
 * Trois tests de plus après la revue tech-lead du 2026-08-28 : une durée que
 * `HH:MM` ne représente pas (plus de 23:59, ou négative) se rend en TEXTE au
 * lieu de faire lever la conversion en plein rendu. Ils portent les deux côtés
 * de la frontière, `23:59` compris — sans le troisième, un repli posé un cran
 * trop tôt rendrait la journée la plus longue non modifiable sans que rien
 * ne rougisse.
 */

describe('BlocJournees', () => {
	it('rend une ligne par journee, chaque champ portant la duree du jour en HH:MM (#5)', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-03', dureeCumuleeMs: 20 * 60_000 },
			{ jour: '2026-08-04', dureeCumuleeMs: 45 * 60_000 },
		]

		render(<BlocJournees journees={journees} onAjuster={jest.fn()} />)

		expect(screen.getByText('Journées de travail')).toBeInTheDocument()
		expect(screen.getByText('lun. 3 août')).toBeInTheDocument()
		expect(screen.getByText('mar. 4 août')).toBeInTheDocument()
		expect(screen.getByLabelText('Temps du lun. 3 août')).toHaveValue('00:20')
		expect(screen.getByLabelText('Temps du mar. 4 août')).toHaveValue('00:45')
	})

	it('saisir une duree appelle onAjuster avec le jour et la duree ABSOLUE, jamais un ecart', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-03', dureeCumuleeMs: 20 * 60_000 },
			{ jour: '2026-08-04', dureeCumuleeMs: 45 * 60_000 },
		]
		const onAjuster = jest.fn()

		render(<BlocJournees journees={journees} onAjuster={onAjuster} />)

		fireEvent.change(screen.getByLabelText('Temps du lun. 3 août'), {
			target: { value: '02:35' },
		})

		expect(onAjuster).toHaveBeenCalledTimes(1)
		expect(onAjuster).toHaveBeenCalledWith('2026-08-03', 155 * 60_000)
	})

	it('le temps peut etre retire aussi bien qu ajoute -- une duree plus courte remonte telle quelle', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-03', dureeCumuleeMs: 3 * 60 * 60_000 },
		]
		const onAjuster = jest.fn()

		render(<BlocJournees journees={journees} onAjuster={onAjuster} />)

		fireEvent.change(screen.getByLabelText('Temps du lun. 3 août'), {
			target: { value: '00:30' },
		})

		expect(onAjuster).toHaveBeenCalledWith('2026-08-03', 30 * 60_000)
	})

	it('vider le champ ne remonte rien -- garde silencieuse, jamais un message d erreur', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-03', dureeCumuleeMs: 20 * 60_000 },
		]
		const onAjuster = jest.fn()

		render(<BlocJournees journees={journees} onAjuster={onAjuster} />)

		fireEvent.change(screen.getByLabelText('Temps du lun. 3 août'), {
			target: { value: '' },
		})

		expect(onAjuster).not.toHaveBeenCalled()
	})

	it('le champ borne la saisie a la minute et a 23:59 -- un jour ne porte pas plus', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-03', dureeCumuleeMs: 20 * 60_000 },
		]

		render(<BlocJournees journees={journees} onAjuster={jest.fn()} />)

		const champ = screen.getByLabelText('Temps du lun. 3 août')
		expect(champ).toHaveAttribute('type', 'time')
		expect(champ).toHaveAttribute('max', '23:59')
		expect(champ).toHaveAttribute('step', '60')
	})

	it('une journee de plus de 24 h se rend en TEXTE, sans champ, et ne fait jamais tomber l ecran', () => {
		// Cas ATTEIGNABLE et non theorique : `fusionnerEcouleEnCours` verse tout
		// l'ecoule d'un intervalle en vol dans son JOUR DE DEBUT, sans plafond --
		// une seance laissee tourner du vendredi soir au lundi donne cette valeur,
		// et c'est le comportement que CA-TEC-3 revendique. Avant la parade, la
		// levee de `dureeMsVersHHMM` tombait en plein rendu et, faute
		// d'ErrorBoundary, demontait l'arbre entier (revue tech-lead 2026-08-28).
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-07', dureeCumuleeMs: 66 * 60 * 60_000 },
		]

		expect(() =>
			render(<BlocJournees journees={journees} onAjuster={jest.fn()} />),
		).not.toThrow()

		// La valeur reste LISIBLE, jamais clampee : la borner reparerait en
		// silence la seule chose qui rende le defaut visible.
		expect(screen.getByText('66 h 00')).toBeInTheDocument()
		expect(screen.getByText('non ajustable')).toBeInTheDocument()
		expect(screen.queryByLabelText('Temps du ven. 7 août')).not.toBeInTheDocument()
	})

	it('une duree NEGATIVE se rend en texte elle aussi, sans clamper a zero', () => {
		// `dureeEcoulee` rend deliberement du negatif sur horloge regressive, et
		// `formaterDureeHeuresMinutes` l'affiche tel quel plutot que d'effacer le
		// symptome. Cette ligne suit la meme doctrine.
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-07', dureeCumuleeMs: -30 * 60_000 },
		]

		render(<BlocJournees journees={journees} onAjuster={jest.fn()} />)

		expect(screen.getByText('-30 min')).toBeInTheDocument()
		expect(screen.queryByLabelText('Temps du ven. 7 août')).not.toBeInTheDocument()
	})

	it('la borne exacte 23:59 reste AJUSTABLE -- le repli commence au pas d apres', () => {
		const journees: readonly FluxJournee[] = [
			{ jour: '2026-08-07', dureeCumuleeMs: (23 * 60 + 59) * 60_000 },
		]

		render(<BlocJournees journees={journees} onAjuster={jest.fn()} />)

		expect(screen.getByLabelText('Temps du ven. 7 août')).toHaveValue('23:59')
		expect(screen.queryByText('non ajustable')).not.toBeInTheDocument()
	})

	it('etat vide -- une seule journee (jour courant) rendue a 00:00, jamais de section absente', () => {
		const journees: readonly FluxJournee[] = [{ jour: '2026-08-09', dureeCumuleeMs: 0 }]

		render(<BlocJournees journees={journees} onAjuster={() => {}} />)

		expect(screen.getByText('Journées de travail')).toBeInTheDocument()
		expect(screen.getByLabelText('Temps du dim. 9 août')).toHaveValue('00:00')
	})

	it('jour malforme leve plutot que d afficher une date de travers', () => {
		const journees: readonly FluxJournee[] = [{ jour: 'pas-une-date', dureeCumuleeMs: 0 }]

		expect(() => render(<BlocJournees journees={journees} onAjuster={() => {}} />)).toThrow()
	})
})
