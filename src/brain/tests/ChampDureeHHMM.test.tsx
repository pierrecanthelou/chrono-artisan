import { fireEvent, render, screen } from '@testing-library/react'

import { ChampDureeHHMM } from '../components'

/**
 * Contrat propre de `ChampDureeHHMM`, primitive de `brain/` depuis
 * l'itération 1 de `autre` (plan §5 lot 2, promotion depuis
 * `features/cloture/components/BlocJournees.tsx`).
 *
 * Deux tests nommés par la QA (plan §7) : les bornes du contrôle (`step=60`,
 * `max="23:59"`), et le repli hors barème (KR-069) — jamais un `Math.min`,
 * jamais de levée en plein rendu. Le reste (garde du champ vidé, absolu vs
 * delta) reste couvert côté `cloture`, `BlocJournees.test.tsx`, puisque le
 * comportement est inchangé.
 *
 * Deux tests de plus, nommés par la QA d it2 (plan §7, lot 1) : le repli hors
 * barème repris à 30 h — la valeur que le contrat rend intacte, éprouvée du même
 * coup dans `SeanceService.ajustement-autre.test.ts` — et la restauration au blur
 * d un champ resté vide (critère 7).
 *
 * **Ce que jsdom ne peut pas jouer** : la saisie PARTIELLE d un `<input type="time">`
 * (l état `badInput` d un navigateur réel, où `value` vaut `''` alors que le
 * contrôle affiche `--:--`). jsdom n a pas ce contrôle natif, et le re-rendu
 * contrôlé de React y remet déjà `00:20` dès l événement `change`. Le test pose
 * donc le décalage à la main — nœud vide, valeur de référence intacte — puis
 * vérifie que le blur le referme. Il prouve la remise en phase, pas la mécanique
 * du contrôle natif qui la rend nécessaire.
 */

describe('ChampDureeHHMM', () => {
	it('step=60, max 23:59', () => {
		render(<ChampDureeHHMM valeurMs={20 * 60_000} label="lun. 3 août" onValider={jest.fn()} />)

		const champ = screen.getByLabelText('Temps du lun. 3 août')
		expect(champ).toHaveAttribute('type', 'time')
		expect(champ).toHaveAttribute('max', '23:59')
		expect(champ).toHaveAttribute('step', '60')
		expect(champ).toHaveValue('00:20')
	})

	it('jour persiste hors bareme (>23:59) affiche le repli texte, jamais Math.min, jamais de levee', () => {
		// Cas ATTEIGNABLE : `fusionnerEcouleEnCours` verse tout l'ecoule d'un
		// intervalle en vol dans son JOUR DE DEBUT, sans plafond -- une seance
		// laissee tourner un week-end donne cette valeur (CA-TEC-3).
		expect(() =>
			render(
				<ChampDureeHHMM
					valeurMs={66 * 60 * 60_000}
					label="ven. 7 août"
					onValider={jest.fn()}
				/>,
			),
		).not.toThrow()

		// La valeur reste LISIBLE, jamais clampee -- borner reparerait en
		// silence la seule chose qui rend le defaut visible.
		expect(screen.getByText('66 h 00')).toBeInTheDocument()
		expect(screen.getByText('non ajustable')).toBeInTheDocument()
		expect(screen.queryByLabelText('Temps du ven. 7 août')).not.toBeInTheDocument()
	})

	it('appeler onValider avec la duree ABSOLUE saisie, jamais un ecart', () => {
		const onValider = jest.fn()
		render(<ChampDureeHHMM valeurMs={20 * 60_000} label="lun. 3 août" onValider={onValider} />)

		fireEvent.change(screen.getByLabelText('Temps du lun. 3 août'), {
			target: { value: '02:35' },
		})

		expect(onValider).toHaveBeenCalledTimes(1)
		expect(onValider).toHaveBeenCalledWith(155 * 60_000)
	})

	it('vider le champ ne remonte rien -- garde silencieuse, jamais un message d erreur', () => {
		const onValider = jest.fn()
		render(<ChampDureeHHMM valeurMs={20 * 60_000} label="lun. 3 août" onValider={onValider} />)

		fireEvent.change(screen.getByLabelText('Temps du lun. 3 août'), {
			target: { value: '' },
		})

		expect(onValider).not.toHaveBeenCalled()
	})

	it('desactive affiche le message d empechement, aucun controle de saisie (revue tech-lead, mineur 5)', () => {
		const onValider = jest.fn()
		render(
			<ChampDureeHHMM
				valeurMs={20 * 60_000}
				label="lun. 3 août"
				desactive={{ message: "Arrête « Autre » avant d'ajuster ce jour." }}
				onValider={onValider}
			/>,
		)

		expect(screen.getByText("Arrête « Autre » avant d'ajuster ce jour.")).toBeInTheDocument()
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(document.querySelector('input[type="time"]')).not.toBeInTheDocument()
	})

	it('valeur hors bareme 30h se replie en texte non ajustable jamais un input', () => {
		// 30 h : au-dessus de `23:59`, donc hors du barème du contrôle, et ATTEIGNABLE
		// — une restauration ou une version antérieure a pu poser cette valeur, que
		// `dureeAjustementLisible` rend intacte (KR-069, `seance/lectures.ts`).
		const TRENTE_HEURES_MS = 30 * 3_600_000

		render(
			<ChampDureeHHMM
				valeurMs={TRENTE_HEURES_MS}
				label="sam. 8 août"
				onValider={jest.fn()}
			/>,
		)

		// Aucun contrôle de saisie, sous aucun rôle ni aucun sélecteur.
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(document.querySelector('input')).not.toBeInTheDocument()

		// La valeur reste celle du contrat, à la minute : 30 h, jamais écrêtée à 23:59.
		expect(screen.getByText('30 h 00')).toBeInTheDocument()
		expect(screen.queryByText('23:59')).not.toBeInTheDocument()
		expect(screen.queryByText('23 h 59')).not.toBeInTheDocument()
		expect(screen.getByText('non ajustable')).toBeInTheDocument()
	})

	it('un champ vide reaffiche sa derniere valeur au blur sans jamais appeler onValider', () => {
		const onValider = jest.fn()
		render(<ChampDureeHHMM valeurMs={20 * 60_000} label="lun. 3 août" onValider={onValider} />)
		const champ: HTMLInputElement = screen.getByLabelText('Temps du lun. 3 août')

		// Le vidage passe d abord par l événement, comme chez l’artisane : rien ne remonte.
		fireEvent.change(champ, { target: { value: '' } })
		expect(onValider).not.toHaveBeenCalled()

		// Puis on pose à la main le décalage que le contrôle natif laisse derrière lui
		// et que jsdom ne sait pas produire (voir le docbloc du fichier) : nœud vide,
		// valeur de référence intacte.
		champ.value = ''
		expect(champ.value).toBe('')

		fireEvent.blur(champ)

		// Aucun vide affiché : le champ retrouve sa valeur de référence.
		expect(champ.value).toBe('00:20')
		// Et rien n a été écrit : un renoncement de saisie n est pas un retrait.
		expect(onValider).not.toHaveBeenCalled()
	})

	it('desactive ne porte plus d aria-label -- le texte visible EST le message (revue tech-lead, mineur 5)', () => {
		render(
			<ChampDureeHHMM
				valeurMs={20 * 60_000}
				label="lun. 3 août"
				desactive={{ message: "Arrête « Autre » avant d'ajuster ce jour." }}
				onValider={jest.fn()}
			/>,
		)

		const message = screen.getByText("Arrête « Autre » avant d'ajuster ce jour.")
		expect(message).not.toHaveAttribute('aria-label')
	})
})
