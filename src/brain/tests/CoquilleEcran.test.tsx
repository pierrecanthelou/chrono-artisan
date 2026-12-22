import { fireEvent, render, screen } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'

import { CoquilleEcran } from '../components/CoquilleEcran'
import type { Presentation } from '../Router'

/**
 * Contrat propre de `CoquilleEcran` — le logement d'en-tête (`debutEnTete`,
 * itération 6).
 *
 * La primitive n'avait jusqu'ici aucun test dédié : les trois présentations et
 * leur affordance de sortie sont couvertes par `Router.test.ts` (elles s'en
 * dérivent), et le reste l'était indirectement par `EcranAccueil.test.tsx`. Le
 * slot d'en-tête, lui, est un contrat de `brain/` consommé par une feature : il a
 * son test ici, du côté qui le publie.
 *
 * La position réelle du bloc dans l'en-tête (alignement, largeur au pixel) n'est
 * pas assertable sous jsdom, qui ne charge aucun CSS — même limitation qu'aux
 * itérations précédentes. Ce qui s'asserte : l'ORDRE dans le DOM, la condition de
 * rendu, et le texte du module CSS pour la seule règle dont dépend la place du
 * burger.
 */

const RACINE: { readonly titre: string; readonly presentation: Presentation } = {
	titre: 'Accueil',
	presentation: 'racine',
}

function ecranDe(presentation: Presentation) {
	return { titre: 'Accueil', presentation }
}

describe('CoquilleEcran — logement de debut d en-tete', () => {
	it('debutEnTete se rend en premier enfant du header uniquement en presentation racine', () => {
		const { unmount } = render(
			<CoquilleEcran ecran={RACINE} debutEnTete={<p>Mardi 4 août</p>}>
				{null}
			</CoquilleEcran>,
		)

		const contenu = screen.getByText('Mardi 4 août')
		const entete = contenu.closest('header')
		expect(entete).not.toBeNull()
		// Premier enfant, AVANT l'affordance de sortie : c'est cet ordre-là qui pose
		// le contenu à gauche du burger, jamais un `order` CSS.
		expect(entete?.firstElementChild?.contains(contenu)).toBe(true)
		expect(entete?.firstElementChild?.tagName).not.toBe('BUTTON')
		// Le burger reste présent et reste le dernier élément de l'en-tête.
		expect(entete?.lastElementChild).toBe(
			screen.getByRole('button', { name: 'Ouvrir le menu' }),
		)

		unmount()

		// Hors racine, le titre occupe le même en-tête : le slot n'y a pas sa place,
		// et un contenu passé quand même n'est PAS rendu — miroir exact du titre,
		// qui n'est rendu qu'en dehors de la racine.
		for (const presentation of ['push', 'modale'] as const) {
			const rendu = render(
				<CoquilleEcran ecran={ecranDe(presentation)} debutEnTete={<p>Mardi 4 août</p>}>
					{null}
				</CoquilleEcran>,
			)
			expect(screen.queryByText('Mardi 4 août')).not.toBeInTheDocument()
			expect(screen.getByRole('heading', { name: 'Accueil' })).toBeInTheDocument()
			rendu.unmount()
		}
	})

	it('sans debutEnTete, l en-tete racine ne rend aucun logement et garde justify-content flex-end', () => {
		render(<CoquilleEcran ecran={RACINE}>{null}</CoquilleEcran>)

		// Aucun conteneur vide : le seul enfant de l'en-tête est le burger lui-même.
		const burger = screen.getByRole('button', { name: 'Ouvrir le menu' })
		const entete = burger.closest('header')
		expect(entete?.children).toHaveLength(1)
		expect(entete?.firstElementChild).toBe(burger)

		// Assertion structurelle sur le module CSS, jamais sur un style calculé :
		// jsdom ne charge pas les modules CSS (`identity-obj-proxy`). Avec un seul
		// enfant, `space-between` alignerait le burger à GAUCHE — d'où `flex-end`
		// conservé, la largeur étant prise par `.debutEnTete { flex: 1 }`.
		const css = fs
			.readFileSync(
				path.join(__dirname, '..', 'components', 'CoquilleEcran.module.css'),
				'utf8',
			)
			// Les commentaires n'alignent rien : ils parlent justement de `flex-end` et
			// de `space-between`, et fausseraient le relevé.
			.replace(/\/\*[\s\S]*?\*\//g, '')

		// UNE seule justification dans tout le module, et c'est `flex-end`. Le relevé
		// exhaustif plutôt qu'un bloc nommé : `.enTeteRacine` apparaît dans deux
		// sélecteurs (la base partagée avec `.enTete`, puis sa surcharge), et une
		// `space-between` glissée dans l'une ou l'autre produit la même régression.
		expect(
			[...css.matchAll(/justify-content:\s*([a-z-]+)/g)].map(([, valeur]) => valeur),
		).toEqual(['flex-end'])

		// La largeur est prise par le logement, pas par la justification.
		const regleSlot = /\.debutEnTete\s*\{([^}]*)\}/.exec(css)
		expect(regleSlot?.[1]).toMatch(/flex:\s*1/)
		expect(regleSlot?.[1]).toMatch(/min-width:\s*0/)
	})
})

/**
 * `enTeteTitre` et `onSortir` — contrat de l'itération 1 de `cloture`.
 *
 * Deux props que le lot suivant consomme sans pouvoir les questionner : leur
 * exclusion mutuelle avec `debutEnTete` et le `<h1>` dérivé de la route est ce qui
 * garantit qu'un écran n'annonce jamais deux titres.
 */
describe('CoquilleEcran — enTeteTitre et onSortir', () => {
	it('enTeteTitre remplace le titre hors racine, est ignore en racine, et debutEnTete fait l inverse', () => {
		// Hors racine : le contenu composé prend la place du `<h1>` de la route. Le
		// titre de la route reste le nom accessible de la région — il n'est pas perdu,
		// il n'est simplement plus le seul à parler.
		const { unmount } = render(
			<CoquilleEcran
				ecran={ecranDe('push')}
				enTeteTitre={
					<>
						<p>vache</p>
						<p>Terminer la séance</p>
					</>
				}
			>
				{null}
			</CoquilleEcran>,
		)

		expect(screen.getByText('vache')).toBeInTheDocument()
		// Les deux lignes sont dans l'arbre d'accessibilité, pas seulement la première.
		expect(screen.getByText('Terminer la séance')).toBeInTheDocument()
		// Plus AUCUN heading : deux titres au même endroit se disputeraient la largeur
		// et l'écran s'annoncerait deux fois.
		expect(screen.queryByRole('heading')).not.toBeInTheDocument()
		expect(screen.getByRole('region', { name: 'Accueil' })).toBeInTheDocument()
		// L'ordre du DOM reste celui du design : la sortie d'abord, le titre ensuite.
		const enTete = screen.getByText('vache').closest('header')
		expect(enTete?.firstElementChild).toBe(screen.getByRole('button', { name: 'Retour' }))

		unmount()

		// En racine, `enTeteTitre` n'a pas de place — le titre n'y est pas rendu du
		// tout — et un contenu passé quand même n'est PAS rendu, miroir exact de
		// `debutEnTete` hors racine.
		const racine = render(
			<CoquilleEcran ecran={RACINE} enTeteTitre={<p>vache</p>}>
				{null}
			</CoquilleEcran>,
		)
		expect(screen.queryByText('vache')).not.toBeInTheDocument()
		racine.unmount()

		// Et les deux ensemble hors racine : seul `enTeteTitre` sort, `debutEnTete`
		// reste réservé à la racine.
		render(
			<CoquilleEcran
				ecran={ecranDe('push')}
				debutEnTete={<p>Mardi 4 août</p>}
				enTeteTitre={<p>vache</p>}
			>
				{null}
			</CoquilleEcran>,
		)
		expect(screen.getByText('vache')).toBeInTheDocument()
		expect(screen.queryByText('Mardi 4 août')).not.toBeInTheDocument()
	})

	it('sans onSortir la sortie reste inerte et ne declenche rien, avec onSortir elle appelle au clic', () => {
		// Sans gestionnaire : `aria-disabled`, jamais `disabled` — le contrôle reste
		// annonçable et dans l'ordre de tabulation. Le cliquer ne fait rien, et c'est
		// exactement ce qu'il faut prouver : un bouton `aria-disabled` reste un
		// élément DOM cliquable, et RTL déclenche l'événement quel qu'en soit l'ARIA
		// (KR-017).
		const { unmount } = render(<CoquilleEcran ecran={ecranDe('push')}>{null}</CoquilleEcran>)
		const inerte = screen.getByRole('button', { name: 'Retour' })
		expect(inerte).toHaveAttribute('aria-disabled', 'true')
		expect(inerte).not.toBeDisabled()
		fireEvent.click(inerte)

		unmount()

		const onSortir = jest.fn()
		render(
			<CoquilleEcran ecran={ecranDe('push')} onSortir={onSortir}>
				{null}
			</CoquilleEcran>,
		)
		const active = screen.getByRole('button', { name: 'Retour' })
		expect(active).not.toHaveAttribute('aria-disabled')
		fireEvent.click(active)
		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('finEnTete se rend apres le titre, uniquement hors racine', () => {
		// Hors racine, deux fois : avec le `<h1>` dérivé de la route, puis avec un
		// `enTeteTitre` composé. Le logement suit le titre dans les deux cas — c'est
		// la place qui est le contrat, pas la nature de ce qui la précède.
		for (const enTeteTitre of [undefined, <p key="compose">vache</p>]) {
			const rendu = render(
				<CoquilleEcran
					ecran={ecranDe('push')}
					enTeteTitre={enTeteTitre}
					finEnTete={<button type="button">Créer une séance</button>}
				>
					{null}
				</CoquilleEcran>,
			)

			const action = screen.getByRole('button', { name: 'Créer une séance' })
			const entete = action.closest('header')
			expect(entete).not.toBeNull()

			// DERNIER enfant de l'en-tête, et le titre juste avant lui : l'ordre est
			// dans le DOM, jamais dans un `order` CSS — sans quoi la navigation clavier
			// ne suivrait pas ce qui est lu.
			expect(entete?.lastElementChild?.contains(action)).toBe(true)
			const enfants = [...(entete?.children ?? [])]
			expect(enfants).toHaveLength(3)
			expect(enfants[0]).toBe(screen.getByRole('button', { name: 'Retour' }))
			const titre = enfants[1]
			expect(titre?.textContent).toBe(enTeteTitre === undefined ? 'Accueil' : 'vache')

			rendu.unmount()
		}

		// En racine, la fin de l'en-tête est celle du burger : un contenu passé quand
		// même n'est PAS rendu, miroir exact du titre qu'il suit.
		render(
			<CoquilleEcran
				ecran={RACINE}
				finEnTete={<button type="button">Créer une séance</button>}
			>
				{null}
			</CoquilleEcran>,
		)
		expect(screen.queryByRole('button', { name: 'Créer une séance' })).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})

	it('sans finEnTete, aucun logement vide ne se rend hors racine', () => {
		// Un conteneur vide en fin d'en-tête consommerait de la largeur et décalerait
		// le titre sur tous les écrans qui n'ont pas d'action d'en-tête — c'est-à-dire
		// la quasi-totalité d'entre eux.
		render(<CoquilleEcran ecran={ecranDe('push')}>{null}</CoquilleEcran>)
		const entete = screen.getByRole('heading', { name: 'Accueil' }).closest('header')
		expect(entete?.children).toHaveLength(2)

		// Assertion structurelle sur le module CSS, jamais sur un style calculé :
		// jsdom ne charge pas les modules CSS. `flex: none` et non `flex: 1` — c'est
		// `.titre` qui absorbe l'espace ; un logement extensible écraserait le bouton
		// d'action derrière un titre long, exactement l'inverse de ce qu'il faut.
		const css = fs
			.readFileSync(
				path.join(__dirname, '..', 'components', 'CoquilleEcran.module.css'),
				'utf8',
			)
			.replace(/\/\*[\s\S]*?\*\//g, '')
		const regleSlot = /\.finEnTete\s*\{([^}]*)\}/.exec(css)
		expect(regleSlot?.[1]).toMatch(/flex:\s*none/)
	})

	it('piedEcran se rend en dernier enfant de la section, hors du header et de .contenu', () => {
		const rendu = render(
			<CoquilleEcran
				ecran={ecranDe('push')}
				piedEcran={<button type="button">Archiver</button>}
			>
				<p>corps</p>
			</CoquilleEcran>,
		)

		const pied = screen.getByRole('button', { name: 'Archiver' })
		const section = screen.getByRole('region', { name: 'Accueil' })
		// Dernier enfant de la section : après le header ET après .contenu, jamais
		// mélangé au contenu défilant qu'il complète.
		expect(section.lastElementChild?.contains(pied)).toBe(true)
		expect(section.lastElementChild?.tagName).toBe('FOOTER')
		expect(screen.getByText('corps')).toBeInTheDocument()

		rendu.unmount()
	})

	it('sans piedEcran, aucun pied vide ne se rend', () => {
		render(
			<CoquilleEcran ecran={ecranDe('push')}>
				<p>corps</p>
			</CoquilleEcran>,
		)

		const section = screen.getByRole('region', { name: 'Accueil' })
		// Deux enfants seulement : le header et .contenu, jamais un pied vide.
		expect(section.children).toHaveLength(2)
	})

	it('le pied ne recouvre jamais .contenu et se separe par une bordure', () => {
		// Assertion structurelle sur le module CSS, jamais sur un style calculé :
		// jsdom ne charge pas les modules CSS. `flex: none` est ce qui garde le
		// pied hors du partage d'espace de `.contenu` (flex: 1) — sans lui, un
		// pied qui grandirait (plus d'actions composées) recouvrirait le contenu
		// qui défile derrière au lieu de le repousser. `border-top` est ce qui le
		// sépare visuellement, le défaut signalé par l'utilisatrice avant ce lot.
		const css = fs
			.readFileSync(
				path.join(__dirname, '..', 'components', 'CoquilleEcran.module.css'),
				'utf8',
			)
			.replace(/\/\*[\s\S]*?\*\//g, '')
		const regleSlot = /\.pied\s*\{([^}]*)\}/.exec(css)
		expect(regleSlot?.[1]).toMatch(/flex:\s*none/)
		expect(regleSlot?.[1]).toMatch(/border-top:\s*1px solid var\(--color-divider\)/)
	})

	it('piedEcran se rend quelle que soit la presentation, contrairement aux logements d en-tete', () => {
		for (const presentation of ['racine', 'push', 'modale'] as const) {
			const rendu = render(
				<CoquilleEcran
					ecran={ecranDe(presentation)}
					piedEcran={<button type="button">Supprimer</button>}
				>
					{null}
				</CoquilleEcran>,
			)
			expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
			rendu.unmount()
		}
	})

	it('onSortir vaut pour les trois presentations, avec le nom accessible de chacune', () => {
		// L'affordance se dérive de `presentation` (un écran, une sortie) : le
		// gestionnaire, lui, est le même contrat pour les trois. Sans ce balayage, le
		// burger de la racine pourrait rester inerte sans que rien ne le dise.
		for (const [presentation, nom] of [
			['racine', 'Ouvrir le menu'],
			['push', 'Retour'],
			['modale', 'Fermer'],
		] as const) {
			const onSortir = jest.fn()
			const rendu = render(
				<CoquilleEcran ecran={ecranDe(presentation)} onSortir={onSortir}>
					{null}
				</CoquilleEcran>,
			)
			fireEvent.click(screen.getByRole('button', { name: nom }))
			expect(onSortir).toHaveBeenCalledTimes(1)
			rendu.unmount()
		}
	})
})
