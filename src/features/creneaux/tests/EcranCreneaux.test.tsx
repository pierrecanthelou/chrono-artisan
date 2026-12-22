import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Creneau } from '../../../brain/CreneauService'
import type { EcranCourant } from '../../../brain/Router'
import { creerCreneauServiceFactice } from '../../../brain/tests/creneauServiceFactice'
import { EcranCreneaux } from '../components/EcranCreneaux'

/**
 * Contrat de `EcranCreneaux` (CA-LST-2, CA-LST-5, CA-LST-6, KR-053) --
 * `.claude/raffinage/creneaux-it1.plan.md` §5 lot 2, §7, étendu
 * `.claude/raffinage/creneaux-it2.plan.md` §5 lot 2, §7 (la ligne s'ouvre) et
 * `.claude/raffinage/creneaux-it3.plan.md` §5 lot 2, §7 (balayage et
 * suppression, CA-LST-3, CA-LST-4, KR-039, BUG-070).
 */

/** Abscisse de départ des gestes -- n'importe laquelle, seul le delta compte. */
const ORIGINE_X = 300
/** Au-delà du seuil interne de `LigneBalayable` (30 px) -- franchit. */
const DELTA_FRANCHI = -60

/** Balayage complet `pointerdown → pointermove → pointerup` sur `cible`. */
function balayer(cible: HTMLElement, deltaX: number, pointerId = 1): void {
	fireEvent.pointerDown(cible, { pointerId, clientX: ORIGINE_X })
	fireEvent.pointerMove(cible, { pointerId, clientX: ORIGINE_X + deltaX })
	fireEvent.pointerUp(cible, { pointerId, clientX: ORIGINE_X + deltaX })
}

const ECRAN_CRENEAUX: EcranCourant = {
	id: 'marches-boutiques',
	titre: 'Marchés / Boutiques',
	presentation: 'push',
}

function creerCreneau(id: string): Creneau {
	return {
		id,
		type: 'marche',
		lieu: `Marché ${id}`,
		jour: '2026-08-08',
		heureDebut: '09:00',
		heureFin: '19:00',
		creeLe: 0,
	}
}

describe('EcranCreneaux', () => {
	it('liste vide : titre, corps et CTA menant a la meme route que le plus d en tete', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice()
		const onCreerCreneau = jest.fn()

		render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={onCreerCreneau}
				onOuvrirCreneau={jest.fn()}
				auSommet
			/>,
		)

		await screen.findByText('Aucun créneau enregistré')
		expect(
			screen.getByText('Enregistre un marché ou une boutique pour le voir apparaître ici.'),
		).toBeInTheDocument()

		const boutonEnTete = screen.getByRole('button', { name: 'Créer un créneau' })
		const boutonEtatVide = screen.getByRole('button', { name: '+ Nouveau créneau' })

		await utilisateur.click(boutonEnTete)
		await utilisateur.click(boutonEtatVide)

		// Un seul chemin, deux affordances : le même rappel des deux côtés.
		expect(onCreerCreneau).toHaveBeenCalledTimes(2)
	})

	it('rafraichit au retour au sommet sans remontage', async () => {
		let creneaux: readonly Creneau[] = []
		const service = creerCreneauServiceFactice({ lister: async () => creneaux })

		const { rerender } = render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByText('Aucun créneau enregistré')

		// Nœud DOM de référence, présent dans les DEUX états (liste vide et liste
		// peuplée) : c'est lui qui départage « rafraîchi » de « remonté ». Sans cette
		// prise, le test ne prouverait que la seconde moitié de son nom — le bouchon
		// `lister` relit `creneaux` par fermeture, donc un remontage régressif
		// produirait EXACTEMENT le même texte final (relevé QA, mode B).
		const enTeteAvant = screen.getByRole('heading', { name: 'Marchés / Boutiques' })

		// Un créneau apparaît sur l'appareil pendant que cet écran est masqué
		// (ex. créé depuis le formulaire poussé par-dessus).
		creneaux = [creerCreneau('c1')]

		rerender(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={jest.fn()}
				auSommet
			/>,
		)

		await waitFor(() => expect(screen.getByText('Marché c1')).toBeInTheDocument())

		// KR-053 : l'écran a été RAFRAÎCHI, pas REMONTÉ. React réutilise le nœud
		// tant qu'il ne démonte pas le sous-arbre ; une régression qui remonterait
		// l'écran (une `key` malencontreuse, un démontage dans `CompositionEcrans`)
		// rendrait un nœud DIFFÉRENT tout en affichant le même texte.
		expect(screen.getByRole('heading', { name: 'Marchés / Boutiques' })).toBe(enTeteAvant)
	})

	it('une ligne s ouvre au clic et a la touche Entree et transmet son identifiant', async () => {
		const utilisateur = userEvent.setup()
		const service = creerCreneauServiceFactice({
			lister: async () => [creerCreneau('c1'), creerCreneau('c2')],
		})
		const onOuvrirCreneau = jest.fn()

		render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={onOuvrirCreneau}
				auSommet
			/>,
		)

		const premiereLigne = await screen.findByRole('button', { name: /Marché c1/ })
		await utilisateur.click(premiereLigne)
		expect(onOuvrirCreneau).toHaveBeenCalledTimes(1)
		expect(onOuvrirCreneau).toHaveBeenCalledWith('c1')

		const secondeLigne = screen.getByRole('button', { name: /Marché c2/ })
		secondeLigne.focus()
		await utilisateur.keyboard('{Enter}')
		expect(onOuvrirCreneau).toHaveBeenCalledTimes(2)
		expect(onOuvrirCreneau).toHaveBeenCalledWith('c2')
	})
})

describe('EcranCreneaux -- balayage et suppression (CA-LST-3, CA-LST-4)', () => {
	it('(i) suppression : le noeud de la ligne disparait apres rafraichissement', async () => {
		const utilisateur = userEvent.setup()
		const c1 = creerCreneau('c1')
		const c2 = creerCreneau('c2')
		// Compteur d'appels, jamais une fermeture sur un tableau muté (BUG-070) :
		// une implémentation qui relirait la même référence de tableau resterait
		// verte sur un test qui ne prouve rien.
		let appels = 0
		const supprimerMock = jest.fn(async () => {})
		const service = creerCreneauServiceFactice({
			lister: async () => (appels++ === 0 ? [c1, c2] : [c2]),
			supprimer: supprimerMock,
		})

		render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Marché c1/ })
		balayer(ligne, DELTA_FRANCHI)

		// Deux créneaux, donc deux boutons « Suppr. » dans le DOM (`LigneBalayable`
		// les rend tous, révélés ou non -- seul le CSS les cache) : scope sur la
		// ligne effectivement balayée.
		const elementLigne = ligne.closest('li')
		if (elementLigne === null) {
			throw new Error('ligne introuvable')
		}
		const boutonSupprimerLigne = within(elementLigne).getByRole('button', {
			name: 'Suppr.',
		})
		await utilisateur.click(boutonSupprimerLigne)

		const dialogue = await screen.findByRole('dialog')
		expect(within(dialogue).getByText('Supprimer ce créneau ?')).toBeInTheDocument()
		const boutonConfirmer = within(dialogue).getByRole('button', { name: 'Supprimer' })
		await utilisateur.click(boutonConfirmer)

		await waitFor(() => expect(supprimerMock).toHaveBeenCalledWith('c1'))
		await waitFor(() => expect(screen.queryByText('Marché c1')).not.toBeInTheDocument())
		expect(appels).toBe(2)
	})

	it('(ii) focus : le focus n est jamais laisse au body, restitue apres rafraichissement', async () => {
		const utilisateur = userEvent.setup()
		const c1 = creerCreneau('c1')
		let appels = 0
		let resoudreRafraichissement: (valeur: readonly Creneau[]) => void = () => {}
		const service = creerCreneauServiceFactice({
			lister: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([c1])
				}
				return new Promise<readonly Creneau[]>((resolve) => {
					resoudreRafraichissement = resolve
				})
			},
			supprimer: jest.fn(async () => {}),
		})

		const { container } = render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={jest.fn()}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Marché c1/ })
		balayer(ligne, DELTA_FRANCHI)
		await utilisateur.click(screen.getByRole('button', { name: 'Suppr.' }))

		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// Le dialogue s'est fermé, `rafraichir()` est en vol (bloqué) : la ligne
		// (et son bouton « Suppr. » qui a déclenché le dialogue) est donc encore
		// montée -- exactement la fenêtre où Radix restitue le focus au
		// déclencheur d'origine, avant que l'ordre 3 -> 4 n'ait eu la moindre
		// chance de s'exécuter.
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.getByText('Marché c1')).toBeInTheDocument()
		expect(container.querySelector('.contenuRevele')).not.toBeNull()
		expect(document.activeElement).not.toBe(document.body)

		// Laisse le rafraîchissement résoudre : la ligne disparaît, et le focus
		// perdu (le bouton « Suppr. » démonté) retombe sur la sortie
		// accessible -- jamais sur <body>.
		resoudreRafraichissement([])
		await waitFor(() => expect(screen.queryByText('Marché c1')).not.toBeInTheDocument())
		await waitFor(() => expect(document.activeElement).not.toBe(document.body))
		expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus()
	})

	it('(iii) geste retour : referme une ligne revelee sans naviguer ; un clic simple ouvre le creneau', async () => {
		const utilisateur = userEvent.setup()
		const onSortir = jest.fn()
		const onOuvrirCreneau = jest.fn()
		const service = creerCreneauServiceFactice({
			lister: async () => [creerCreneau('c1')],
		})
		const { container } = render(
			<EcranCreneaux
				ecran={ECRAN_CRENEAUX}
				creneauService={service}
				onSortir={onSortir}
				onCreerCreneau={jest.fn()}
				onOuvrirCreneau={onOuvrirCreneau}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Marché c1/ })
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

		// Puis un clic simple sur la ligne (fermée) ouvre bien le créneau.
		await utilisateur.click(ligne)
		expect(onOuvrirCreneau).toHaveBeenCalledTimes(1)
		expect(onOuvrirCreneau).toHaveBeenCalledWith('c1')
	})
})
