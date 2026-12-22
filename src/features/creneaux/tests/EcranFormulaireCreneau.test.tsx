import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Creneau, SaisieCreneau } from '../../../brain/CreneauService'
import type { EcranCourant } from '../../../brain/Router'
import { creerCreneauServiceFactice } from '../../../brain/tests/creneauServiceFactice'
import { EcranFormulaireCreneau } from '../components/EcranFormulaireCreneau'

/**
 * Contrat de `EcranFormulaireCreneau` (CA-FRM-1, CA-FRM-3, CA-FRM-4, CA-FRM-6,
 * CA-NAV-5, KR-034, KR-009) -- `.claude/raffinage/creneaux-it1.plan.md` §5
 * lot 2, §7, étendu `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2, §7
 * (édition : préremplissage, titre, CTA, `modifier`, double-soumission,
 * lecture en échec).
 *
 * Le service est un bouchon (`creerCreneauServiceFactice`) : ce fichier porte
 * sur le contrat du COMPOSANT, pas sur celui de `CreneauService.creer`/
 * `modifier`, déjà éprouvé dans `src/brain/tests/CreneauService.test.ts` (lot
 * `contrat`).
 */

const ECRAN_NOUVEAU_CRENEAU: EcranCourant = {
	id: 'nouveau-creneau',
	titre: 'Nouveau créneau',
	presentation: 'modale',
}

const ECRAN_MODIFIER_CRENEAU: EcranCourant = {
	id: 'modifier-creneau',
	titre: 'Modifier le créneau',
	presentation: 'modale',
}

const CRENEAU_CREE: Creneau = {
	id: 'c1',
	type: 'boutique',
	lieu: 'Marché de Cluny',
	jour: '2026-08-08',
	heureDebut: '09:00',
	heureFin: '19:00',
	creeLe: 0,
}

describe('EcranFormulaireCreneau -- creation', () => {
	it('Marche est actif par defaut et Boutique le remplace', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		const radioMarche = screen.getByRole('radio', { name: 'Marché' })
		const radioBoutique = screen.getByRole('radio', { name: 'Boutique' })
		expect(radioMarche).toBeChecked()
		expect(radioBoutique).not.toBeChecked()

		await utilisateur.click(radioBoutique)

		expect(radioBoutique).toBeChecked()
		expect(radioMarche).not.toBeChecked()
	})

	it('le champ Lieu porte le nom accessible Lieu du creneau, jamais le defaut de ReferenceField', () => {
		const service = creerCreneauServiceFactice()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		expect(screen.getByRole('textbox', { name: 'Lieu du créneau' })).toBeInTheDocument()
		expect(
			screen.queryByRole('textbox', { name: 'Référence de la création' }),
		).not.toBeInTheDocument()
	})

	it('une saisie valide appelle creer puis onEcritureResolue, dans cet ordre', async () => {
		const utilisateur = userEvent.setup()
		const appels: string[] = []
		const creer = jest.fn(async (_saisie: SaisieCreneau) => {
			appels.push('creer')
			return CRENEAU_CREE
		})
		const service = creerCreneauServiceFactice({ creer })
		const onEcritureResolue = jest.fn(() => {
			appels.push('onEcritureResolue')
		})

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		// <input type="date"> : `fireEvent.change` pose la valeur telle qu'un
		// navigateur réel la produirait, sans le clavier virtuel de userEvent.
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-08' } })

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le créneau' }))

		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
		expect(creer).toHaveBeenCalledTimes(1)
		expect(creer).toHaveBeenCalledWith({
			type: 'marche',
			lieu: 'Marché de Cluny',
			jour: '2026-08-08',
			heureDebut: '09:00',
			heureFin: '19:00',
		})
		// Navigation après résolution de la persistance (CLAUDE.md).
		expect(appels).toEqual(['creer', 'onEcritureResolue'])
	})

	it('un clic sur le CTA bloque signale le champ Lieu en erreur (CA-FRM-1)', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn()
		const service = creerCreneauServiceFactice({ creer })

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		const champLieu = screen.getByRole('textbox', { name: 'Lieu du créneau' })
		const bouton = screen.getByRole('button', { name: 'Indique un lieu' })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		expect(champLieu).not.toHaveAttribute('aria-invalid')

		await utilisateur.click(bouton)

		expect(champLieu).toHaveAttribute('aria-invalid', 'true')
		expect(creer).not.toHaveBeenCalled()
	})

	it('signale la Date en erreur au meme titre que le Lieu, apres tentative (CA-FRM-1)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		const champDate = screen.getByLabelText('Date')
		expect(champDate).not.toHaveAttribute('aria-invalid')

		await utilisateur.click(screen.getByRole('button', { name: 'Choisis une date' }))

		expect(champDate).toHaveAttribute('aria-invalid', 'true')
		expect(champDate).toHaveClass('champEnErreur')
	})

	it('signale les DEUX champs d heure en erreur, avec leurs propres onChange', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-08' } })

		const champDebut = screen.getByLabelText('Début')
		const champFin = screen.getByLabelText('Fin')
		fireEvent.change(champDebut, { target: { value: '20:00' } })
		fireEvent.change(champFin, { target: { value: '09:00' } })
		expect(champDebut).toHaveValue('20:00')
		expect(champFin).toHaveValue('09:00')

		await utilisateur.click(screen.getByRole('button', { name: 'La fin doit suivre le début' }))

		expect(champDebut).toHaveAttribute('aria-invalid', 'true')
		expect(champFin).toHaveAttribute('aria-invalid', 'true')
		expect(champDebut).toHaveClass('champEnErreur')
		expect(champFin).toHaveClass('champEnErreur')
	})
})

describe('EcranFormulaireCreneau -- edition (CA-FRM-4, CA-NAV-5)', () => {
	const CRENEAU_EXISTANT: Creneau = {
		id: 'c1',
		type: 'boutique',
		lieu: 'Marché de Cluny',
		jour: '2026-08-08',
		heureDebut: '09:00',
		heureFin: '19:00',
		creeLe: 0,
	}

	it('le formulaire ouvert sur un identifiant est pre-rempli et titre Modifier le creneau', async () => {
		const service = creerCreneauServiceFactice({ lire: async () => CRENEAU_EXISTANT })

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		// `findByRole('textbox', …)` D'ABORD : ce champ n'existe QUE dans l'état
		// `'pret'` (`CorpsSaisieCreneau`), jamais pendant `'chargement'` -- le
		// premier essai synchrone échoue donc à coup sûr et force `findBy` à
		// réessayer jusqu'à la résolution de `lire`. `CorpsCreneauExistant`
		// bascule de `<CoquilleEcran>` (rendu directement) à `<CorpsSaisieCreneau>`
		// (qui rend SA PROPRE `<CoquilleEcran>`) : deux TYPES de composant
		// différents à la même position, donc React démonte puis remonte tout le
		// sous-arbre au lieu de le mettre à jour. Chercher le titre par
		// `findByText`/`getByRole('region', …)` AVANT cette bascule capturerait le
		// nœud de l'état `'chargement'`, qui devient obsolète une fois démonté --
		// c'est ce nœud périmé que `toBeInTheDocument()` verrait manquer.
		const champLieu = await screen.findByRole('textbox', { name: 'Lieu du créneau' })
		expect(screen.getByText('Modifier le créneau')).toBeInTheDocument()
		expect(screen.getByRole('region', { name: 'Modifier le créneau' })).toBeInTheDocument()
		expect(champLieu).toHaveValue('Marché de Cluny')
		expect(screen.getByRole('radio', { name: 'Boutique' })).toBeChecked()
		expect(screen.getByLabelText('Date')).toHaveValue('2026-08-08')
		expect(screen.getByLabelText('Début')).toHaveValue('09:00')
		expect(screen.getByLabelText('Fin')).toHaveValue('19:00')
	})

	it('le CTA porte Enregistrer le creneau en edition et Ajouter le creneau en creation', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice({ lire: async () => CRENEAU_EXISTANT })

		const { unmount } = render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)
		// CTA actif DÈS L'OUVERTURE (§3.E) : un créneau existant a forcément
		// passé le garde-fou à sa création.
		expect(
			await screen.findByRole('button', { name: 'Enregistrer le créneau' }),
		).toBeInTheDocument()
		unmount()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={creerCreneauServiceFactice()}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)
		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-08' } })
		expect(screen.getByRole('button', { name: 'Ajouter le créneau' })).toBeInTheDocument()
	})

	it('une edition valide appelle modifier puis onEcritureResolue dans cet ordre', async () => {
		const utilisateur = userEvent.setup()
		const appels: string[] = []
		const modifier = jest.fn(async (_id: string, _saisie: SaisieCreneau) => {
			appels.push('modifier')
			return CRENEAU_EXISTANT
		})
		const service = creerCreneauServiceFactice({ lire: async () => CRENEAU_EXISTANT, modifier })
		const onEcritureResolue = jest.fn(() => {
			appels.push('onEcritureResolue')
		})

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Enregistrer le créneau' })
		await utilisateur.click(bouton)

		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
		expect(modifier).toHaveBeenCalledTimes(1)
		expect(modifier).toHaveBeenCalledWith('c1', {
			type: 'boutique',
			lieu: 'Marché de Cluny',
			jour: '2026-08-08',
			heureDebut: '09:00',
			heureFin: '19:00',
		})
		// Navigation après résolution de la persistance (CLAUDE.md).
		expect(appels).toEqual(['modifier', 'onEcritureResolue'])
	})

	it('deux declenchements rapides du CTA n emettent qu un seul modifier', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const modifier = jest.fn(
			() =>
				new Promise<Creneau>((resolve) => {
					resoudre = () => resolve(CRENEAU_EXISTANT)
				}),
		)
		const service = creerCreneauServiceFactice({ lire: async () => CRENEAU_EXISTANT, modifier })
		const onEcritureResolue = jest.fn()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Enregistrer le créneau' })
		// Deux clics avant résolution du premier -- le verrou `useRef` est posé
		// SYNCHRONIQUEMENT avant l'`await` de `soumettre` (KR-009).
		await utilisateur.click(bouton)
		await utilisateur.click(bouton)

		expect(modifier).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
	})

	it('une lecture qui echoue sort une seule fois au lieu de rendre un formulaire vide', async () => {
		const service = creerCreneauServiceFactice({
			lire: () => Promise.reject(new Error('lecture indisponible')),
		})
		const onSortir = jest.fn()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={onSortir}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('textbox', { name: 'Lieu du créneau' })).not.toBeInTheDocument()
	})
})

/**
 * Lot 3 de `creneaux-it3.plan.md` (§5, §7, critères #4/#5) : bouton
 * « Supprimer ce créneau » au pied de la fiche, EN ÉDITION SEULEMENT --
 * `BoutonActionDangereuse` (`brain/components`), dont le titre, le corps et le
 * CTA du dialogue viennent de `utils/textesCreneau.ts`, jamais recomposés ici
 * (même source que le chemin par balayage, `DialogueSuppressionCreneau.test.tsx`,
 * lot 2 -- les deux dialogues sont donc identiques au caractère près).
 */
describe('EcranFormulaireCreneau -- suppression depuis la fiche', () => {
	const CRENEAU_EXISTANT: Creneau = {
		id: 'c1',
		type: 'boutique',
		lieu: 'Marché de Cluny',
		jour: '2026-08-04',
		heureDebut: '09:00',
		heureFin: '19:00',
		creeLe: 0,
	}

	it('clic sur Supprimer ce creneau ouvre le dialogue, confirmer appelle supprimer(id) puis onEcritureResolue', async () => {
		const utilisateur = userEvent.setup()
		const appels: string[] = []
		const supprimer = jest.fn(async (_id: string) => {
			appels.push('supprimer')
		})
		const service = creerCreneauServiceFactice({
			lire: async () => CRENEAU_EXISTANT,
			supprimer,
		})
		const onEcritureResolue = jest.fn(() => {
			appels.push('onEcritureResolue')
		})

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_MODIFIER_CRENEAU}
				creneauService={service}
				idCreneau="c1"
				onSortir={jest.fn()}
				onEcritureResolue={onEcritureResolue}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Supprimer ce créneau' })
		await utilisateur.click(bouton)

		// Même titre, même corps, même CTA que le dialogue du balayage (lot 2,
		// `DialogueSuppressionCreneau.test.tsx`) -- importés de `textesCreneau.ts`,
		// jamais recomposés ici.
		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer ce créneau ?')
		expect(
			within(dialogue).getByText(
				'Marché de Cluny du 4 août, 09 h 00 – 19 h 00 (10 h 00) sera retiré du temps de travail compté.',
			),
		).toBeInTheDocument()

		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		await waitFor(() => expect(onEcritureResolue).toHaveBeenCalledTimes(1))
		expect(supprimer).toHaveBeenCalledTimes(1)
		expect(supprimer).toHaveBeenCalledWith('c1')
		// `onEcritureResolue` tire APRES la resolution de `supprimer`, jamais avant.
		expect(appels).toEqual(['supprimer', 'onEcritureResolue'])
	})

	it('en creation aucun bouton Supprimer ce creneau n est rendu', () => {
		const service = creerCreneauServiceFactice()

		render(
			<EcranFormulaireCreneau
				ecran={ECRAN_NOUVEAU_CRENEAU}
				creneauService={service}
				idCreneau={null}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		expect(
			screen.queryByRole('button', { name: 'Supprimer ce créneau' }),
		).not.toBeInTheDocument()
	})
})
