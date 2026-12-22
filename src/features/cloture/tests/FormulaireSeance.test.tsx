import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../../../brain/regles'
import type { DetailSeance, SaisieCloture, Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { FormulaireSeance } from '../components/FormulaireSeance'

/**
 * Tests de composant de `FormulaireSeance` — itération 4
 * (cloture-it4.plan.md §7, lot `ecran-edition`). Le mode `cloture` est déjà
 * couvert de bout en bout par `EcranCloture.test.tsx` (non-régression it1-3,
 * comportement inchangé après l'extraction) ; ce fichier ne porte QUE le mode
 * `edition` (préremplissage, textes, verbe de service, double-soumission,
 * garde du bouton), nommé au plan (§7, désaccord 7) pour que la définition de
 * fini soit exécutable sans improvisation de nommage.
 *
 * KR-017 : un bouton `aria-disabled` reste un élément DOM cliquable — le test
 * de garde clique réellement et vérifie l'absence de déclenchement.
 * KR-009 : le verrou anti-double-soumission protège en mode `edition` contre
 * une double écriture SILENCIEUSE (`modifier()` ne rejette jamais un second
 * appel), pas contre un rejet visible (plan §5/§8 désaccord 10).
 */

const SEANCE_TERMINEE: Seance = {
	id: 'seance-1',
	reference: 'vache',
	statut: 'termine',
	quantite: 3,
	prixUnitaire: 28.5,
	creeeLe: 1_785_000_000_000,
}

const TRENTE_MINUTES_MS = 30 * 60 * 1000

/**
 * Itération 1 de `reglages` — `smicRefEurParHeure` REQUIS depuis ce lot,
 * transmis par `EcranCloture` (`useSmicReference`), jamais relu ici ni dans
 * `useFormulaireSeance`. Le défaut du produit, sur tous les montages de ce
 * fichier : AUCUNE assertion héritée ne bouge (garantie transposée de
 * `catalogue` it1, reglages-it1.plan.md §5 lot 2).
 */
const SMIC_REF = SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE

function creerDetail(seance: Seance = SEANCE_TERMINEE): DetailSeance {
	return {
		seance,
		journees: [{ idSeance: seance.id, jour: '2026-08-08', dureeCumuleeMs: TRENTE_MINUTES_MS }],
		totalFabricationMs: TRENTE_MINUTES_MS,
	}
}

describe('FormulaireSeance -- mode edition, prerempli depuis la seance (CA-FIN-1, CA-FRM-2)', () => {
	it('quantite et prix affiches a l ouverture sont ceux de la seance, jamais la valeur par defaut', () => {
		const service = creerSeanceServiceFactice()

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		expect(screen.getByLabelText('Objets')).toHaveValue('3')
		expect(screen.getByLabelText('Prix / objet')).toHaveValue('28,5')
	})

	it('en mode edition, le CTA principal affiche Enregistrer', () => {
		const service = creerSeanceServiceFactice()

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Enregistrer et terminer' }),
		).not.toBeInTheDocument()
	})
})

describe('FormulaireSeance -- mode edition, dialogue de confirmation', () => {
	it('confirmer en mode edition affiche Modifier la seance ? / corps fige / CTA Modifier', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice()

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }))

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Modifier la séance ?')
		expect(
			screen.getByText(
				'Changer la quantité ou le prix unitaire recalcule la rentabilité de la séance.',
			),
		).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument()
		expect(screen.queryByText('Terminer la séance ?')).not.toBeInTheDocument()
	})

	it('confirmer en mode edition appelle seanceService.modifier, jamais terminer', async () => {
		const utilisateur = userEvent.setup()
		const modifierMock = jest.fn(async (_id: string, _saisie: SaisieCloture) => ({
			...SEANCE_TERMINEE,
		}))
		const terminerMock = jest.fn()
		const service = creerSeanceServiceFactice({
			modifier: modifierMock,
			terminer: terminerMock,
		})
		const onEnregistree = jest.fn()

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={onEnregistree}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }))
		await utilisateur.click(await screen.findByRole('button', { name: 'Modifier' }))

		await waitFor(() => expect(onEnregistree).toHaveBeenCalledTimes(1))
		expect(modifierMock).toHaveBeenCalledTimes(1)
		expect(modifierMock).toHaveBeenCalledWith(
			SEANCE_TERMINEE.id,
			expect.objectContaining({ quantite: 3, prixUnitaire: 28.5 }),
		)
		expect(terminerMock).not.toHaveBeenCalled()
	})

	it('double-clic sur le CTA de confirmation en mode edition n appelle modifier qu une seule fois (KR-009/017)', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const modifierMock = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = () => resolve({ ...SEANCE_TERMINEE })
				}),
		)
		const service = creerSeanceServiceFactice({ modifier: modifierMock })
		const onEnregistree = jest.fn()

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={onEnregistree}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }))
		const boutonConfirmer = await screen.findByRole('button', { name: 'Modifier' })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que EcranCloture.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(modifierMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onEnregistree).toHaveBeenCalledTimes(1))
		expect(modifierMock).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})

describe('FormulaireSeance -- mode cloture apres une reprise depuis termine (CA-LST-9)', () => {
	/**
	 * Non-régression de l'itération 5 de `production` (plan §7, lot `contrat`).
	 *
	 * `useFormulaireSeance` portait une précondition écrite : « en mode `cloture`,
	 * `quantite`/`prixUnitaire` valent toujours `null` ». La 7e transition de la
	 * § 1.3 (`termine → demarre`, CA-LST-8) la rend fausse — une séance reprise
	 * depuis `termine` est `demarre` ET porte déjà la saisie de sa clôture
	 * précédente. Le mode `cloture` doit donc la retrouver PRÉ-REMPLIE, jamais
	 * réinitialisée à 1 / champ vide (CA-LST-9).
	 *
	 * Aucune ligne de logique n'a été changée pour ce test : les initialiseurs
	 * paresseux traitaient déjà des valeurs non nulles. C'est exactement pourquoi
	 * il est écrit ici — sans lui, rien n'empêche une itération future de
	 * « simplifier » ces initialiseurs en s'appuyant sur la précondition périmée.
	 */
	const SEANCE_REPRISE_DEPUIS_TERMINE: Seance = {
		id: 'seance-reprise',
		reference: 'vache',
		// Statut d'après reprise : `demarre`, et non `termine` — c'est bien une
		// séance en cours qui porte une saisie, l'état que le contrat crée.
		statut: 'demarre',
		// Les valeurs exactes de la méthode QA de CA-LST-9 (doc de critères, l.106).
		quantite: 12,
		prixUnitaire: 28,
		creeeLe: 1_785_000_000_000,
	}

	it('mode cloture sur une seance reprise depuis termine pre-remplit quantite et prix', () => {
		const service = creerSeanceServiceFactice()

		render(
			<FormulaireSeance
				detail={creerDetail(SEANCE_REPRISE_DEPUIS_TERMINE)}
				mode="cloture"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		// 12, pas la quantité par défaut ; « 28 », pas un champ vide.
		expect(screen.getByLabelText('Objets')).toHaveValue('12')
		expect(screen.getByLabelText('Prix / objet')).toHaveValue('28')
		// Et le CTA reste celui du mode `cloture` : le préremplissage ne change pas
		// le verbe de l'écran, seulement ce que les champs affichent.
		expect(screen.getByRole('button', { name: 'Enregistrer et terminer' })).toBeInTheDocument()
	})

	it('mode cloture sur une seance jamais cloturee garde les valeurs d origine', () => {
		// Le contre-exemple, sans lequel le test ci-dessus ne prouverait pas que
		// c'est bien `detail.seance` qui pilote : une séance sans saisie retombe sur
		// 1 et le champ vide, comportement d'origine it1/it2/it3.
		const service = creerSeanceServiceFactice()

		render(
			<FormulaireSeance
				detail={creerDetail({
					...SEANCE_REPRISE_DEPUIS_TERMINE,
					quantite: null,
					prixUnitaire: null,
				})}
				mode="cloture"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		expect(screen.getByLabelText('Objets')).toHaveValue('1')
		expect(screen.getByLabelText('Prix / objet')).toHaveValue('')
	})
})

describe('FormulaireSeance -- mode edition, garde du bouton (KR-017)', () => {
	it('clic sur le bouton bloque (prix invalide) en mode edition n appelle jamais modifier', async () => {
		const utilisateur = userEvent.setup()
		const modifierMock = jest.fn()
		const service = creerSeanceServiceFactice({ modifier: modifierMock })

		render(
			<FormulaireSeance
				detail={creerDetail()}
				mode="edition"
				seanceService={service}
				onEnregistree={() => {}}
				smicRefEurParHeure={SMIC_REF}
			/>,
		)

		const champPrix = screen.getByLabelText('Prix / objet')
		await utilisateur.clear(champPrix)
		await utilisateur.type(champPrix, '0')

		const bouton = screen.getByRole('button', { name: 'Le prix doit être supérieur à 0' })
		fireEvent.click(bouton)

		expect(modifierMock).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})
