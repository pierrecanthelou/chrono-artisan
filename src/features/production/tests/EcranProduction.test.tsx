import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EcranCourant } from '../../../brain/Router'
import type { ResumeSeance, Seance } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EcranProduction } from '../components/EcranProduction'

/**
 * Tests de composant d'`EcranProduction`, itération 1
 * (.claude/raffinage/production-it1.plan.md §7) : chargement sans flash
 * (CA-LST-6), CTA de l'état vide inerte (KR-017). Étendus itération 2
 * (.claude/raffinage/production-it2.plan.md §3/§7, CA-LST-2, KR-026) : ligne
 * activée (`onOuvrirSeance`), rafraîchissement au retour sans flash de
 * chargement. Étendus itération 3
 * (.claude/raffinage/production-it3.plan.md §3/§7, CA-LST-5/CA-LST-6) : bouton
 * « + » d'en-tête et CTA de l'état vide activés (même route, `onCreerSeance`),
 * restitution du focus au bouton « + » au retour de la modale. Étendus
 * itération 4 (.claude/raffinage/production-it4.plan.md §7, lot 2, CA-LST-3/-4) :
 * balayage câblé bout-en-bout (une seule ligne révélée à la fois, geste retour
 * intercepté) et suppression confirmée. Le geste de balayage lui-même est
 * couvert en isolation par `brain/tests/LigneBalayable.test.tsx` (limite
 * d'instrument jsdom déjà nommée là-bas) — ici, seul le câblage compte :
 * `container.querySelector('.contenuRevele')` (classe CSS mappée en identité
 * par `identity-obj-proxy`, `jest.config.cjs`) est le seul moyen d'observer la
 * révélation depuis l'extérieur de `LigneBalayable`, qui ne retire jamais rien
 * du DOM.
 */

/** Abscisse de départ des gestes — n'importe laquelle, seul le delta compte. */
const ORIGINE_X = 300
/** Au-delà du seuil interne de `LigneBalayable` (30 px) — franchit. */
const DELTA_FRANCHI = -60

/** Balayage complet `pointerdown → pointermove → pointerup` sur `cible`. */
function balayer(cible: HTMLElement, deltaX: number, pointerId = 1): void {
	fireEvent.pointerDown(cible, { pointerId, clientX: ORIGINE_X })
	fireEvent.pointerMove(cible, { pointerId, clientX: ORIGINE_X + deltaX })
	fireEvent.pointerUp(cible, { pointerId, clientX: ORIGINE_X + deltaX })
}

const ECRAN_PRODUCTION: EcranCourant = {
	id: 'production',
	titre: 'Production',
	presentation: 'push',
}

function creerSeance(partiel?: Partial<Seance>): Seance {
	return {
		id: 's1',
		reference: 'vache',
		statut: 'demarre',
		quantite: null,
		prixUnitaire: null,
		creeeLe: 0,
		...partiel,
	}
}

function creerResume(partiel?: Partial<ResumeSeance>): ResumeSeance {
	return {
		seance: creerSeance(),
		dernierJour: '2026-08-04',
		totalFabricationMs: 0,
		...partiel,
	}
}

describe('EcranProduction', () => {
	it('affiche le titre Production en tete, meme quand la liste est vide', async () => {
		const seanceService = creerSeanceServiceFactice({ listerSeances: async () => [] })
		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)
		expect(await screen.findByRole('heading', { name: 'Production' })).toBeInTheDocument()
	})

	it('etat vide n apparait pas avant resolution de la premiere lecture (CA-LST-6)', async () => {
		let resoudre: (valeur: readonly ResumeSeance[]) => void = () => {}
		const attente = new Promise<readonly ResumeSeance[]>((resolve) => {
			resoudre = resolve
		})
		const seanceService = creerSeanceServiceFactice({ listerSeances: () => attente })

		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		// Pendant le chargement : ni le message d'invite, ni une ligne, ni le
		// bouton « + » (rendu seulement sur les deux branches non-chargement,
		// contrat de design production-it3.plan.md §3).
		expect(screen.queryByText('Aucune création enregistrée')).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: '+ Nouvelle création' }),
		).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Créer une séance' })).not.toBeInTheDocument()

		resoudre([])
		expect(await screen.findByText('Aucune création enregistrée')).toBeInTheDocument()
		expect(
			screen.getByText('Commence une séance pour la voir apparaître ici.'),
		).toBeInTheDocument()
	})

	it('CTA de l etat vide est actif et pousse la meme route que le bouton + (CA-LST-5, CA-LST-6)', async () => {
		const utilisateur = userEvent.setup()
		const onCreerSeance = jest.fn()
		const seanceService = creerSeanceServiceFactice({ listerSeances: async () => [] })
		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={onCreerSeance}
				auSommet
			/>,
		)

		const cta = await screen.findByRole('button', { name: '+ Nouvelle création' })
		expect(cta).not.toHaveAttribute('aria-disabled')
		await utilisateur.click(cta)

		expect(onCreerSeance).toHaveBeenCalledTimes(1)
	})

	it('le bouton + pousse nouvelle-seance', async () => {
		const utilisateur = userEvent.setup()
		const onCreerSeance = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [creerResume()],
		})
		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={onCreerSeance}
				auSommet
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Créer une séance' })
		await utilisateur.click(bouton)

		expect(onCreerSeance).toHaveBeenCalledTimes(1)
	})

	it('rend une ligne par seance resolue', async () => {
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [
				creerResume({ seance: creerSeance({ id: 's1', reference: 'vache' }) }),
				creerResume({ seance: creerSeance({ id: 's2', reference: 'mobile foret' }) }),
			],
		})
		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		expect(await screen.findByText('vache')).toBeInTheDocument()
		expect(screen.getByText('mobile foret')).toBeInTheDocument()
	})

	it('seul le contenu defile : en-tete et sortie restent hors du conteneur overflow-y:auto (CA-NAV-8)', async () => {
		const onSortir = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [creerResume()],
		})
		const { container } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={onSortir}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		await screen.findByText('vache')

		const conteneurListe = container.querySelector('.liste')
		expect(conteneurListe).not.toBeNull()

		const boutonRetour = screen.getByRole('button', { name: 'Retour' })
		const titre = screen.getByRole('heading', { name: 'Production' })
		expect(conteneurListe?.contains(boutonRetour)).toBe(false)
		expect(conteneurListe?.contains(titre)).toBe(false)

		// La sortie reste active et cliquable pendant que le contenu peut defiler.
		expect(boutonRetour).not.toHaveAttribute('aria-disabled')
		await userEvent.setup().click(boutonRetour)
		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('clic sur une ligne appelle onOuvrirSeance avec l id de la seance (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrirSeance = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [
				creerResume({ seance: creerSeance({ id: 's1', reference: 'vache' }) }),
				creerResume({ seance: creerSeance({ id: 's2', reference: 'mobile foret' }) }),
			],
		})
		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={onOuvrirSeance}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /mobile foret/ })
		await utilisateur.click(ligne)

		expect(onOuvrirSeance).toHaveBeenCalledTimes(1)
		expect(onOuvrirSeance).toHaveBeenCalledWith('s2')
	})

	it('rafraichissement au retour (auSommet true) ne remet jamais l ecran en etat de chargement', async () => {
		let appels = 0
		let resoudreSecondeLecture: (valeur: readonly ResumeSeance[]) => void = () => {}
		const seanceService = creerSeanceServiceFactice({
			listerSeances: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([creerResume()])
				}
				return new Promise<readonly ResumeSeance[]>((resolve) => {
					resoudreSecondeLecture = resolve
				})
			},
		})

		const { rerender } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByText('vache')

		// Passage a auSommet:true -- useRafraichirAuRetour declenche une seconde
		// lecture, actuellement en vol (non resolue).
		rerender(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		// La ligne deja affichee reste a l ecran pendant le rafraichissement : la
		// coquille vide de l etat de chargement ne revient jamais (contrat
		// useListeSeances, corollaire KR-026 -- App.test.tsx prouve la meme chose
		// de bout en bout via l identite du noeud <ul>).
		expect(screen.getByText('vache')).toBeInTheDocument()

		resoudreSecondeLecture([creerResume()])
		await waitFor(() => expect(screen.getByText('vache')).toBeInTheDocument())
	})

	it('le focus revient au bouton + apres fermeture de la modale (pattern KR-026)', async () => {
		const utilisateur = userEvent.setup()
		const onCreerSeance = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [],
		})

		const { rerender } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={onCreerSeance}
				auSommet
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Créer une séance' })
		await utilisateur.click(bouton)
		expect(onCreerSeance).toHaveBeenCalledTimes(1)

		// Simule la navigation : la modale « Nouvelle séance » se pousse par-dessus
		// (auSommet passe a false), puis se ferme (auSommet revient a true).
		rerender(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={onCreerSeance}
				auSommet={false}
			/>,
		)
		rerender(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={onCreerSeance}
				auSommet
			/>,
		)

		await waitFor(() => {
			expect(screen.getByRole('button', { name: 'Créer une séance' })).toHaveFocus()
		})
	})
})

describe('EcranProduction -- balayage et suppression (CA-LST-3, CA-LST-4, itération 4)', () => {
	it('reveler une ligne referme la precedemment revelee (une seule a la fois)', async () => {
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [
				creerResume({ seance: creerSeance({ id: 's1', reference: 'vache' }) }),
				creerResume({ seance: creerSeance({ id: 's2', reference: 'mobile foret' }) }),
			],
		})
		const { container } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		const ligneA = await screen.findByRole('button', { name: /vache/ })
		const ligneB = screen.getByRole('button', { name: /mobile foret/ })

		balayer(ligneA, DELTA_FRANCHI)
		expect(container.querySelectorAll('.contenuRevele')).toHaveLength(1)
		expect(ligneA.closest('.contenu')).toHaveClass('contenuRevele')

		balayer(ligneB, DELTA_FRANCHI)
		// Une seule ligne révélée à la fois : révéler B écrase `idLigneRevelee`,
		// donc A repasse `revele=false` d'elle-même (aucune garde explicite).
		expect(container.querySelectorAll('.contenuRevele')).toHaveLength(1)
		expect(ligneB.closest('.contenu')).toHaveClass('contenuRevele')
		expect(ligneA.closest('.contenu')).not.toHaveClass('contenuRevele')
	})

	it('le geste retour referme une ligne revelee sans naviguer ; un second declenchement navigue', async () => {
		const onSortir = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerSeances: async () => [creerResume()],
		})
		const { container } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={onSortir}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /vache/ })
		balayer(ligne, DELTA_FRANCHI)
		expect(container.querySelector('.contenuRevele')).not.toBeNull()

		const boutonRetour = screen.getByRole('button', { name: 'Retour' })

		fireEvent.click(boutonRetour)
		// Refermée, jamais naviguée : le premier déclenchement du geste retour
		// appartient à la fermeture de la révélation (CA-LST-4).
		expect(container.querySelector('.contenuRevele')).toBeNull()
		expect(onSortir).not.toHaveBeenCalled()

		fireEvent.click(boutonRetour)
		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('suppression confirmee retire la ligne et rafraichit la liste', async () => {
		const utilisateur = userEvent.setup()
		let appels = 0
		const supprimerMock = jest.fn(async () => {})
		const seanceService = creerSeanceServiceFactice({
			listerSeances: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([
						creerResume({ seance: creerSeance({ id: 's1', reference: 'vache' }) }),
					])
				}
				return Promise.resolve([])
			},
			supprimer: supprimerMock,
		})

		render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /vache/ })
		balayer(ligne, DELTA_FRANCHI)

		const boutonSupprimerLigne = screen.getByRole('button', { name: 'Suppr.' })
		await utilisateur.click(boutonSupprimerLigne)

		const dialogue = await screen.findByRole('dialog')
		const boutonConfirmer = within(dialogue).getByRole('button', { name: 'Supprimer' })
		await utilisateur.click(boutonConfirmer)

		await waitFor(() => expect(supprimerMock).toHaveBeenCalledWith('s1'))
		await waitFor(() => expect(screen.queryByText('vache')).not.toBeInTheDocument())
		// Deux lectures : celle du montage, et celle de `rafraichir()` déclenchée
		// par `onSupprimee` une fois `supprimer()` résolu.
		expect(appels).toBe(2)
	})

	it('le geste retour navigue apres une suppression, sans etre avale par la ligne effacee', async () => {
		// Non-regression (revue tech-lead PR production-it4) : DialogueConfirmation
		// restitue le focus au bouton "Suppr." qui a ouvert le dialogue -- encore
		// monte a cet instant si `rafraichir()` n'a pas encore resolu. Sans le
		// filtre idRevele (EcranProduction.tsx), ce focus rouvrirait la revelation
		// sur un id desormais mort, et le premier retour suivant serait avale au
		// lieu de naviguer. `rafraichir()` est retenu manuellement pour forcer
		// cet ordre precis -- une resolution immediate (mock par defaut) laisse
		// le rafraichissement gagner la course et masque le defaut.
		const utilisateur = userEvent.setup()
		let resoudreRafraichissement: (valeur: readonly ResumeSeance[]) => void = () => {}
		let appels = 0
		const seanceService = creerSeanceServiceFactice({
			listerSeances: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([
						creerResume({ seance: creerSeance({ id: 's1', reference: 'vache' }) }),
					])
				}
				return new Promise<readonly ResumeSeance[]>((resolve) => {
					resoudreRafraichissement = resolve
				})
			},
			supprimer: jest.fn(async () => {}),
		})
		const onSortir = jest.fn()

		const { container } = render(
			<EcranProduction
				ecran={ECRAN_PRODUCTION}
				seanceService={seanceService}
				onSortir={onSortir}
				onOuvrirSeance={jest.fn()}
				onCreerSeance={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /vache/ })
		balayer(ligne, DELTA_FRANCHI)
		await utilisateur.click(screen.getByRole('button', { name: 'Suppr.' }))

		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// Le dialogue s'est ferme, `rafraichir()` est en vol (bloque) : la ligne
		// (et son bouton "Suppr.") est donc encore montee. C'est exactement la
		// fenetre ou Radix restituerait le focus au declencheur d'origine -- ce
		// que la ligne suivante verifie reellement (revue tech-lead, sonde M1) :
		// sans elle, un changement futur de DialogueConfirmation qui cesserait de
		// restituer le focus laisserait ce test vert sans plus rien exercer.
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.getByText('vache')).toBeInTheDocument()
		expect(container.querySelector('.contenuRevele')).not.toBeNull()

		// Laisse le rafraichissement resoudre : la ligne disparait, et le focus
		// perdu (le bouton "Suppr." demonte) retombe sur la sortie d'en-tete
		// (deuxieme volet du correctif -- `focaliserSortieAccessible`).
		resoudreRafraichissement([])
		await waitFor(() => expect(screen.queryByText('vache')).not.toBeInTheDocument())
		await waitFor(() => expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus())

		fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
		expect(onSortir).toHaveBeenCalledTimes(1)
	})
})
