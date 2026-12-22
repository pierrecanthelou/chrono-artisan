import fs from 'node:fs'
import path from 'node:path'

import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { LigneBalayable } from '../components/LigneBalayable'

/**
 * Tests de composant de `LigneBalayable` (CA-LST-3, CA-LST-4, CA-A11Y-3).
 *
 * **Limite d'instrument**, à lire avant les assertions (patron CA-NAV-7,
 * `.claude/raffinage/production-it4.plan.md` §7) :
 *
 * Vérifié ici : décision de seuil sur des deltas `clientX`, non-déclenchement de
 * l'action, non-navigation, ordre DOM et bascules de focus. Non vérifié par cet
 * instrument : la transform réelle, la capture de pointeur, l'inertie tactile, le
 * geste retour physique de l'OS.
 *
 * Le shim `PointerEvent` de `jest.setup.ts` est ce qui rend ces deltas lisibles :
 * sans lui, jsdom 20 retomberait sur un `Event` nu et TOUS les `clientX` vaudraient
 * zéro — les tests de seuil passeraient au vert sans mesurer de seuil.
 */

const LIBELLE_ACTION = 'Suppr.'
const LIBELLE_CONTENU = 'mobile foret'
const LIBELLE_AVANT = 'avant la ligne'
const LIBELLE_APRES = 'apres la ligne'

/** Abscisse de départ des gestes — n'importe laquelle, seul le delta compte. */
const ORIGINE_X = 300
/** Au-delà du seuil interne (30 px, canonique l.919) — franchit. */
const DELTA_FRANCHI = -60
/** En deçà — ne franchit pas. Un pouce qui tremble n'est pas un balayage. */
const DELTA_SOUS_LE_SEUIL = -10
/** Exactement le seuil — borne INCLUSE ici (`<=`), le canonique l'excluait (`<`). */
const DELTA_AU_SEUIL = -30

type EspionsLigne = {
	readonly onRevelerChange: jest.Mock<void, [boolean]>
	readonly onDeclencherAction: jest.Mock<void, []>
	readonly onOuvrirContenu: jest.Mock<void, []>
}

/**
 * Monte la ligne entre deux boutons extérieurs : c'est ce qui permet d'asserter un
 * `blur` sortant (vers `apres`) et un `blur` interne (contenu → bouton révélé) sur
 * de vrais mouvements de focus, jamais sur un `relatedTarget` fabriqué à la main.
 */
function monter(revele = false): EspionsLigne {
	const espions: EspionsLigne = {
		onRevelerChange: jest.fn(),
		onDeclencherAction: jest.fn(),
		onOuvrirContenu: jest.fn(),
	}
	render(
		<>
			<button type="button">{LIBELLE_AVANT}</button>
			<LigneBalayable
				revele={revele}
				onRevelerChange={espions.onRevelerChange}
				libelleAction={LIBELLE_ACTION}
				onDeclencherAction={espions.onDeclencherAction}
			>
				<button type="button" onClick={espions.onOuvrirContenu}>
					{LIBELLE_CONTENU}
				</button>
			</LigneBalayable>
			<button type="button">{LIBELLE_APRES}</button>
		</>,
	)
	return espions
}

function contenu(): HTMLElement {
	return screen.getByRole('button', { name: LIBELLE_CONTENU })
}

function boutonAction(): HTMLElement {
	return screen.getByRole('button', { name: LIBELLE_ACTION })
}

/**
 * Un balayage complet : `pointerdown` → `pointermove` → `pointerup`, même
 * `pointerId`. Les événements sont tirés sur le contenu lui-même et remontent au
 * conteneur, comme un vrai doigt posé sur la ligne.
 */
function balayer(deltaX: number, pointerId = 1): void {
	const cible = contenu()
	fireEvent.pointerDown(cible, { pointerId, clientX: ORIGINE_X })
	fireEvent.pointerMove(cible, { pointerId, clientX: ORIGINE_X + deltaX })
	fireEvent.pointerUp(cible, { pointerId, clientX: ORIGINE_X + deltaX })
}

describe('LigneBalayable — geste de balayage (CA-LST-3)', () => {
	it('un balayage au-dela du seuil revele, sans declencher l action ni ouvrir la ligne', () => {
		const { onRevelerChange, onDeclencherAction, onOuvrirContenu } = monter()

		balayer(DELTA_FRANCHI)

		expect(onRevelerChange).toHaveBeenCalledTimes(1)
		expect(onRevelerChange).toHaveBeenCalledWith(true)
		// Révéler n'est pas supprimer : le bouton apparaît, il ne s'actionne pas.
		expect(onDeclencherAction).not.toHaveBeenCalled()
		expect(onOuvrirContenu).not.toHaveBeenCalled()
	})

	it('un balayage sous le seuil ne revele pas', () => {
		const { onRevelerChange } = monter()

		balayer(DELTA_SOUS_LE_SEUIL)

		expect(onRevelerChange).toHaveBeenCalledTimes(1)
		expect(onRevelerChange).toHaveBeenCalledWith(false)
		expect(onRevelerChange).not.toHaveBeenCalledWith(true)
	})

	it('un balayage exactement au seuil revele — borne incluse (revue tech-lead, F6)', () => {
		// Écart d'un pixel assumé au canonique (l.919, `dx < -30`) : documenté en
		// commentaire dans LigneBalayable.tsx, verrouillé ici pour qu'un futur
		// changement de `<=` en `<` fasse rougir un test plutôt que de se glisser
		// en silence derrière un commentaire que personne ne relit.
		const { onRevelerChange } = monter()

		balayer(DELTA_AU_SEUIL)

		expect(onRevelerChange).toHaveBeenCalledWith(true)
	})

	it('un balayage vers la droite ne revele jamais — le bouton sort par la droite', () => {
		const { onRevelerChange } = monter()

		balayer(-DELTA_FRANCHI)

		expect(onRevelerChange).toHaveBeenCalledWith(false)
		expect(onRevelerChange).not.toHaveBeenCalledWith(true)
	})

	it('un pointeur qui abandonne (pointercancel) ne decide rien', () => {
		const { onRevelerChange } = monter()
		const cible = contenu()

		fireEvent.pointerDown(cible, { pointerId: 1, clientX: ORIGINE_X })
		fireEvent.pointerMove(cible, { pointerId: 1, clientX: ORIGINE_X + DELTA_FRANCHI })
		fireEvent.pointerCancel(cible, { pointerId: 1, clientX: ORIGINE_X + DELTA_FRANCHI })

		// Abandon silencieux : ni révélation, ni fermeture. Et le `pointerup` qui
		// arriverait après, sans origine, n'a plus rien à décider non plus.
		fireEvent.pointerUp(cible, { pointerId: 1, clientX: ORIGINE_X + DELTA_FRANCHI })
		expect(onRevelerChange).not.toHaveBeenCalled()
	})

	it('un second doigt ne vole pas le geste du premier', () => {
		const { onRevelerChange } = monter()
		const cible = contenu()

		fireEvent.pointerDown(cible, { pointerId: 1, clientX: ORIGINE_X })
		// Un second contact, très à gauche : s'il écrasait l'origine, le delta du
		// premier doigt deviendrait énorme et franchirait tout seul.
		fireEvent.pointerDown(cible, { pointerId: 2, clientX: ORIGINE_X + DELTA_FRANCHI })
		fireEvent.pointerMove(cible, { pointerId: 2, clientX: ORIGINE_X + DELTA_FRANCHI })
		fireEvent.pointerUp(cible, { pointerId: 2, clientX: ORIGINE_X + DELTA_FRANCHI })

		// Le geste appartient au pointeur 1, qui n'a pas bougé : rien n'est décidé
		// tant que LUI n'a pas relâché.
		expect(onRevelerChange).not.toHaveBeenCalled()

		fireEvent.pointerUp(cible, { pointerId: 1, clientX: ORIGINE_X })
		expect(onRevelerChange).toHaveBeenCalledTimes(1)
		expect(onRevelerChange).toHaveBeenCalledWith(false)
	})

	it('n appelle jamais setPointerCapture ni releasePointerCapture', () => {
		// Les deux sont ABSENTES de jsdom : un composant qui les appellerait ferait
		// échouer tout ce fichier sur un `TypeError`, pas seulement ce test-ci
		// (plan §8, désaccord 12). On les pose donc nous-mêmes, uniquement pour
		// pouvoir prouver qu'elles restent muettes.
		const prototype = Element.prototype as unknown as Record<string, unknown>
		expect(prototype['setPointerCapture']).toBeUndefined()
		expect(prototype['releasePointerCapture']).toBeUndefined()

		const setPointerCapture = jest.fn()
		const releasePointerCapture = jest.fn()
		prototype['setPointerCapture'] = setPointerCapture
		prototype['releasePointerCapture'] = releasePointerCapture

		try {
			monter()
			balayer(DELTA_FRANCHI)

			expect(setPointerCapture).not.toHaveBeenCalled()
			expect(releasePointerCapture).not.toHaveBeenCalled()
		} finally {
			// Reposées comme trouvées : `restoreMocks` ne défait pas une écriture de
			// prototype, et une API fantôme qui traînerait ferait mentir le test
			// d'absence du fichier suivant.
			Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
			Reflect.deleteProperty(Element.prototype, 'releasePointerCapture')
		}
	})
})

describe('LigneBalayable — le geste ne navigue jamais (CA-LST-4, CA-LST-2)', () => {
	it('un balayage franchi n active jamais le clic des enfants', () => {
		const { onOuvrirContenu, onDeclencherAction } = monter()

		balayer(DELTA_FRANCHI)
		// Le clic que le navigateur émet à la fin du geste : mangé en capture, avant
		// d'atteindre le `onClick` de l'enfant. L'appelant n'écrit pas une ligne pour
		// s'en protéger — `LigneSeance` est passée telle quelle.
		fireEvent.click(contenu())

		expect(onOuvrirContenu).not.toHaveBeenCalled()
		expect(onDeclencherAction).not.toHaveBeenCalled()

		// Consommé UNE fois : le clic suivant, lui, ouvre. Sans cette assertion, un
		// verrou jamais relâché passerait pour une protection.
		fireEvent.click(contenu())
		expect(onOuvrirContenu).toHaveBeenCalledTimes(1)
	})

	it('un clic simple sous le seuil ouvre normalement la ligne', () => {
		const { onOuvrirContenu, onRevelerChange } = monter()

		balayer(DELTA_SOUS_LE_SEUIL)
		fireEvent.click(contenu())

		expect(onOuvrirContenu).toHaveBeenCalledTimes(1)
		expect(onRevelerChange).not.toHaveBeenCalledWith(true)
	})

	it('sur une ligne deja revelee, le geste referme au lieu d ouvrir', () => {
		const { onOuvrirContenu, onRevelerChange } = monter(true)

		// Une tape sans amplitude sur une ligne ouverte : elle range, elle ne navigue
		// pas — canonique l.920, `else if (s.swipe) { this.sup = true; … }`.
		balayer(DELTA_SOUS_LE_SEUIL)
		fireEvent.click(contenu())

		expect(onRevelerChange).toHaveBeenCalledWith(false)
		expect(onOuvrirContenu).not.toHaveBeenCalled()
	})

	it('le bouton revele appelle onDeclencherAction, et rien d autre', async () => {
		const utilisateur = userEvent.setup()
		const { onDeclencherAction, onOuvrirContenu } = monter(true)

		await utilisateur.click(boutonAction())

		expect(onDeclencherAction).toHaveBeenCalledTimes(1)
		expect(onOuvrirContenu).not.toHaveBeenCalled()
	})
})

describe('LigneBalayable — clavier et focus (CA-A11Y-3)', () => {
	it('le focus revele, le blur externe referme, le blur interne ne referme pas', async () => {
		const utilisateur = userEvent.setup()
		const { onRevelerChange } = monter()

		await utilisateur.tab()
		expect(screen.getByRole('button', { name: LIBELLE_AVANT })).toHaveFocus()
		expect(onRevelerChange).not.toHaveBeenCalled()

		// Entrée dans la ligne : la révélation se déclenche au focus, sans geste.
		await utilisateur.tab()
		expect(contenu()).toHaveFocus()
		expect(onRevelerChange).toHaveBeenLastCalledWith(true)

		// Contenu → bouton révélé : `blur` part bel et bien, mais son `relatedTarget`
		// est DANS l'enveloppe. Refermer ici rouvrirait aussitôt la ligne (désaccord 3).
		onRevelerChange.mockClear()
		await utilisateur.tab()
		expect(boutonAction()).toHaveFocus()
		expect(onRevelerChange).not.toHaveBeenCalledWith(false)

		// Sortie de la ligne : là, et seulement là, elle se referme.
		onRevelerChange.mockClear()
		await utilisateur.tab()
		expect(screen.getByRole('button', { name: LIBELLE_APRES })).toHaveFocus()
		expect(onRevelerChange).toHaveBeenCalledWith(false)
	})

	it('Escape referme et rend le focus au contenu, sans rouvrir la ligne', () => {
		const { onRevelerChange } = monter(true)
		const action = boutonAction()

		act(() => {
			action.focus()
		})
		expect(action).toHaveFocus()

		onRevelerChange.mockClear()
		fireEvent.keyDown(action, { key: 'Escape' })

		expect(contenu()).toHaveFocus()
		// Fermée, et fermée une seule fois : la remise du focus ne doit pas être lue
		// comme une entrée au clavier, sinon la ligne se rouvrirait dans la foulée.
		expect(onRevelerChange).toHaveBeenCalledTimes(1)
		expect(onRevelerChange).toHaveBeenCalledWith(false)
	})

	it('Escape sur une ligne fermee ne fait rien', () => {
		const { onRevelerChange } = monter(false)

		fireEvent.keyDown(contenu(), { key: 'Escape' })

		expect(onRevelerChange).not.toHaveBeenCalled()
	})

	it('ordre DOM : le contenu d abord, le bouton ensuite, toujours focalisable', () => {
		monter(false)
		const cible = contenu()
		const action = boutonAction()

		// Ordre canonique préservé — ni réordonné à l'envers, ni retiré de la
		// tabulation à l'état fermé (désaccord 5). `getByRole` l'a déjà trouvé : un
		// `aria-hidden` l'aurait sorti de l'arbre d'accessibilité.
		expect(
			cible.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(action).not.toHaveAttribute('tabindex')
		expect(action.tabIndex).toBe(0)
		expect(action).not.toHaveAttribute('aria-hidden')
	})
})

/**
 * jsdom ne charge aucun CSS : le module se relit comme du texte, même instrument
 * que celui posé par `ShortcutPill.test.tsx`, retiré le 2026-08-28 (« min-height 44px, jamais 38px »). Ce qui est épinglé
 * ici, ce sont des défauts que le rendu ne dirait pas de lui-même — entre
 * autres un aplat d'alerte sous le plancher de contraste (KR-020) et une
 * fuite de contexte d'empilement (BUG-048), invisibles sans la lecture
 * directe du texte du module.
 */
describe('LigneBalayable — garde structurelle du module CSS', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'LigneBalayable.module.css'),
		'utf8',
	)

	it('le bouton revele porte --color-alert-strong, jamais --color-alert brut', () => {
		const blocAction = /\.action\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocAction).toMatch(/background:\s*var\(--color-alert-strong\)\s*;/)
		expect(blocAction).toMatch(/color:\s*var\(--color-text-on-alert\)\s*;/)
		// `--color-alert` brut ne tient que 3,31:1 sous un texte blanc (KR-020).
		expect(blocAction).not.toMatch(/var\(--color-alert\)/)
	})

	it('la translation et la largeur du bouton viennent du MEME token', () => {
		// Deux valeurs indépendantes laisseraient un jour le bouton à moitié couvert.
		expect(css).toMatch(/width:\s*var\(--size-swipe-action\)\s*;/)
		expect(css).toMatch(
			/transform:\s*translateX\(calc\(-1 \* var\(--size-swipe-action\)\)\)\s*;/,
		)
		expect(css).toMatch(/transition:\s*transform var\(--duration-swipe\)\s*;/)
	})

	it('le contenu ne bloque pas le defilement vertical de sa liste (touch-action)', () => {
		// Revue tech-lead PR production-it4 (F5) : sans elle, un glissé à composante
		// verticale sur une liste en overflow-y:auto peut être interprété comme un
		// défilement de page, qui émet `pointercancel` en plein balayage horizontal.
		// Non vérifiable au rendu réel en jsdom (aucun moteur de geste) — c'est
		// exactement pourquoi la déclaration elle-même doit être épinglée ici.
		const blocContenu = /\.contenu\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocContenu).toMatch(/touch-action:\s*pan-y\s*;/)
	})

	it('l enveloppe pose son propre contexte d empilement (BUG-048)', () => {
		// Sans `z-index` explicite ici, le `z-index: 1` de `.contenu` n'est plus
		// local à la ligne et se compare a la racine du document contre TOUT le
		// reste de la page -- y compris la dialogue de confirmation portee sur
		// `document.body`, dont Radix ne pose aucun `z-index` propre (`auto` perd
		// toujours face a une valeur explicite, quel que soit l'ordre du DOM).
		// jsdom ne calcule aucun empilement reel : seule la lecture du texte peut
		// epingler ce defaut, comme les trois gardes ci-dessus.
		const blocEnveloppe = /\.enveloppe\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocEnveloppe).toMatch(/z-index:\s*0\s*;/)
	})
})
