import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import {
	LIBELLE_FERMER,
	LIBELLE_MARQUE,
	LIBELLE_NAVIGATION,
	MenuPrincipal,
	type EntreeMenu,
} from '../components/MenuPrincipal'

/**
 * Contrat du tiroir de menu (CA-NAV-1, châssis de CA-NAV-2).
 *
 * Les entrées sont **fictives** : `brain/` ne connaît aucune destination du
 * produit, donc ce fichier n'en nomme aucune non plus — il éprouve le logement,
 * pas le contenu. Une seule des entrées est active, exactement comme la table
 * réelle de cette itération, pour que l'inertie des autres soit testée sur la
 * forme qu'elle aura vraiment.
 *
 * `fireEvent.keyDown` plutôt que `userEvent.tab()` sur le piège de focus : le
 * composant intercepte `Tab` et déplace le focus lui-même, donc l'assertion porte
 * sur SON déplacement — pas sur la façon dont une bibliothèque simule la
 * tabulation native de jsdom.
 */

/** Tracé fictif : un `d` valide, sans rapport avec aucune icône du produit. */
const TRACE = 'M4 4h16'

function entree(id: string, libelle: string, actif: boolean): EntreeMenu {
	return { id, libelle, tracesIcone: [TRACE], actif }
}

const ENTREES: readonly EntreeMenu[] = [
	entree('alpha', 'Alpha', false),
	entree('beta', 'Beta', true),
	entree('gamma', 'Gamma', false),
	entree('delta', 'Delta', false),
	entree('epsilon', 'Epsilon', false),
	entree('zeta', 'Zeta', false),
]

function afficher(surcharges?: {
	readonly ouvert?: boolean
	readonly entrees?: readonly EntreeMenu[]
}) {
	const onFermer = jest.fn()
	const onChoisir = jest.fn()
	const rendu = render(
		<MenuPrincipal
			entrees={surcharges?.entrees ?? ENTREES}
			ouvert={surcharges?.ouvert ?? true}
			onFermer={onFermer}
			onChoisir={onChoisir}
		/>,
	)
	return { onFermer, onChoisir, rendu }
}

describe('MenuPrincipal — ouverture et contenu', () => {
	it('ferme, il ne rend rien du tout', () => {
		afficher({ ouvert: false })

		expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
		expect(screen.queryByRole('button')).not.toBeInTheDocument()
		expect(screen.queryByText(LIBELLE_MARQUE)).not.toBeInTheDocument()
	})

	it('les six entrees sont TOUJOURS rendues, jamais cinq', () => {
		afficher()

		// CA-NAV-2 nomme six destinations : en retirer celles dont la feature n'existe
		// pas encore mentirait sur ce que le produit deviendra, et ferait bouger la
		// mise en page à chaque livraison.
		ENTREES.forEach((attendue) => {
			expect(screen.getByRole('button', { name: attendue.libelle })).toBeInTheDocument()
		})
		// La croix en plus des six : sept boutons, pas un de plus — le voile n'en est
		// pas un (CA-NAV-4 compte les affordances de sortie actives).
		expect(screen.getAllByRole('button')).toHaveLength(ENTREES.length + 1)
	})

	it('le tiroir est une region de navigation nommee, avec le libelle de marque', () => {
		afficher()

		expect(screen.getByRole('navigation', { name: LIBELLE_NAVIGATION })).toBeInTheDocument()
		expect(screen.getByText(LIBELLE_MARQUE)).toBeInTheDocument()
	})

	it('les entrees sont rendues dans l ordre recu', () => {
		afficher()

		const libelles = screen
			.getAllByRole('button')
			.map((bouton) => bouton.textContent)
			.filter((texte) => texte !== '')

		expect(libelles).toEqual(ENTREES.map((attendue) => attendue.libelle))
	})
})

describe('MenuPrincipal — fermeture', () => {
	it('la croix ferme sans choisir', async () => {
		const utilisateur = userEvent.setup()
		const { onFermer, onChoisir } = afficher()

		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_FERMER }))

		expect(onFermer).toHaveBeenCalledTimes(1)
		expect(onChoisir).not.toHaveBeenCalled()
	})

	it('Echap ferme sans choisir', () => {
		const { onFermer, onChoisir } = afficher()

		fireEvent.keyDown(screen.getByRole('button', { name: LIBELLE_FERMER }), { key: 'Escape' })

		expect(onFermer).toHaveBeenCalledTimes(1)
		expect(onChoisir).not.toHaveBeenCalled()
	})

	it('un clic sur le voile ferme sans choisir, et ne declenche rien du dessous', async () => {
		const utilisateur = userEvent.setup()
		const { onFermer, onChoisir, rendu } = afficher()

		const voile = rendu.container.querySelector('.voile')
		expect(voile).not.toBeNull()
		await utilisateur.click(voile as Element)

		expect(onFermer).toHaveBeenCalledTimes(1)
		expect(onChoisir).not.toHaveBeenCalled()
	})

	it('le voile est hors de l arbre accessible — une seule sortie active (CA-NAV-4)', () => {
		const { rendu } = afficher()

		const voile = rendu.container.querySelector('.voile')
		expect(voile).toHaveAttribute('aria-hidden', 'true')
		// La croix est la seule affordance de sortie annonçable du tiroir.
		expect(screen.getAllByRole('button', { name: LIBELLE_FERMER })).toHaveLength(1)
	})
})

describe('MenuPrincipal — choix d une destination', () => {
	it('une entree active ferme le menu PUIS transmet son identifiant', async () => {
		const utilisateur = userEvent.setup()
		const ordre: string[] = []
		const onFermer = jest.fn(() => {
			ordre.push('fermer')
		})
		const onChoisir = jest.fn(() => {
			ordre.push('choisir')
		})
		render(<MenuPrincipal entrees={ENTREES} ouvert onFermer={onFermer} onChoisir={onChoisir} />)

		await utilisateur.click(screen.getByRole('button', { name: 'Beta' }))

		expect(onChoisir).toHaveBeenCalledTimes(1)
		expect(onChoisir).toHaveBeenCalledWith('beta')
		// L'ordre est le contrat : le tiroir se referme, PUIS l'écran s'empile. Dans
		// l'autre sens, le voile resterait posé sur l'écran d'arrivée le temps d'un
		// rendu.
		expect(ordre).toEqual(['fermer', 'choisir'])
	})

	it('une entree inactive ne choisit rien au clic (KR-017)', async () => {
		const utilisateur = userEvent.setup()
		const { onFermer, onChoisir } = afficher()

		// `aria-disabled` reste cliquable : un test de présentation seule ne prouve
		// pas la non-soumission, d'où ce clic réel.
		const inactive = screen.getByRole('button', { name: 'Alpha' })
		expect(inactive).toHaveAttribute('aria-disabled', 'true')
		await utilisateur.click(inactive)

		expect(onChoisir).not.toHaveBeenCalled()
		// Et le menu ne se referme pas non plus : rien ne s'est passé, plutôt qu'un
		// tiroir qui disparaît sans que rien n'arrive.
		expect(onFermer).not.toHaveBeenCalled()
	})

	it('les entrees inertes restent focusables et annoncables — jamais disabled', () => {
		afficher()

		const inactive = screen.getByRole('button', { name: 'Gamma' })
		expect(inactive).not.toBeDisabled()
		inactive.focus()
		expect(inactive).toHaveFocus()

		// L'entrée active, elle, ne porte aucun marqueur d'inertie.
		expect(screen.getByRole('button', { name: 'Beta' })).not.toHaveAttribute('aria-disabled')
	})
})

describe('MenuPrincipal — clavier', () => {
	it('le focus part sur la croix a l ouverture', () => {
		afficher()

		expect(screen.getByRole('button', { name: LIBELLE_FERMER })).toHaveFocus()
	})

	it('Tab en fin de liste reboucle sur le premier element tabulable', () => {
		afficher()

		const dernier = screen.getByRole('button', { name: 'Zeta' })
		dernier.focus()
		fireEvent.keyDown(dernier, { key: 'Tab' })

		expect(screen.getByRole('button', { name: LIBELLE_FERMER })).toHaveFocus()
	})

	it('Shift+Tab depuis le premier element reboucle sur le dernier', () => {
		afficher()

		const premier = screen.getByRole('button', { name: LIBELLE_FERMER })
		premier.focus()
		fireEvent.keyDown(premier, { key: 'Tab', shiftKey: true })

		expect(screen.getByRole('button', { name: 'Zeta' })).toHaveFocus()
	})

	it('Tab au milieu de la liste ne devie pas le focus — le piege ne se declenche qu aux bords', () => {
		afficher()

		const milieu = screen.getByRole('button', { name: 'Beta' })
		milieu.focus()
		fireEvent.keyDown(milieu, { key: 'Tab' })

		// Le navigateur fait son travail : le composant n'a rien préempté.
		expect(milieu).toHaveFocus()
	})

	it('a la fermeture, le focus revient au declencheur', () => {
		const declencheur = document.createElement('button')
		declencheur.textContent = 'Ouvrir le menu'
		document.body.append(declencheur)
		declencheur.focus()

		const rendu = render(
			<MenuPrincipal entrees={ENTREES} ouvert onFermer={() => {}} onChoisir={() => {}} />,
		)
		expect(screen.getByRole('button', { name: LIBELLE_FERMER })).toHaveFocus()

		rendu.rerender(
			<MenuPrincipal
				entrees={ENTREES}
				ouvert={false}
				onFermer={() => {}}
				onChoisir={() => {}}
			/>,
		)

		expect(declencheur).toHaveFocus()
		declencheur.remove()
	})

	it('si le declencheur a ete demonte avant la fermeture (navigation), la restauration ne l appelle pas (KR isConnected)', () => {
		// Revue tech-lead (PR, production-it1, 2e passage) : `.focus()` sur un
		// noeud detache est un no-op silencieux en jsdom COMME dans un vrai
		// navigateur (jsdom/living/helpers/focusing.js verifie isConnected en
		// interne) -- `expect(...).not.toThrow()` ou une assertion sur
		// document.activeElement ne peuvent donc JAMAIS distinguer le code gardé
		// du code non gardé, avec ou sans le correctif. Seul un espion sur la
		// methode elle-meme est discriminant : rouge sans la garde
		// `declencheur?.isConnected === true` de MenuPrincipal.tsx, vert avec.
		const declencheur = document.createElement('button')
		declencheur.textContent = 'Ouvrir le menu'
		document.body.append(declencheur)
		declencheur.focus()
		const espionFocus = jest.spyOn(declencheur, 'focus')

		const rendu = render(
			<MenuPrincipal entrees={ENTREES} ouvert onFermer={() => {}} onChoisir={() => {}} />,
		)
		expect(screen.getByRole('button', { name: LIBELLE_FERMER })).toHaveFocus()

		// `onChoisir` (une entree active) demonte l'ecran d'origine -- donc son
		// burger, le declencheur -- dans le MEME commit React que la fermeture du
		// tiroir. Simule ce chemin directement, sans passer par un ecran reel.
		declencheur.remove()

		rendu.rerender(
			<MenuPrincipal
				entrees={ENTREES}
				ouvert={false}
				onFermer={() => {}}
				onChoisir={() => {}}
			/>,
		)

		expect(espionFocus).not.toHaveBeenCalled()
	})
})
