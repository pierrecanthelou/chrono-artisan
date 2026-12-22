import { act, fireEvent, render, screen } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { useState } from 'react'

import {
	DialogueConfirmation,
	LIBELLE_ANNULER,
	type ProprietesDialogueConfirmation,
	type TonDialogue,
} from '../components/DialogueConfirmation'

/**
 * Contrat de `brain/components/DialogueConfirmation` — la primitive que TOUTE
 * action dangereuse du produit traversera (terminer, modifier, archiver,
 * supprimer). Ce qui se prouve ici est la forme du contrat lui-même, pas un
 * parcours de feature : la structure ARIA, le point d'entrée du focus, les trois
 * gestes d'annulation, et le lien entre `ton` et les tokens de couleur.
 *
 * Deux instruments, comme partout dans ce dépôt :
 *  · le rendu, pour le comportement (jsdom ne charge aucun CSS) ;
 *  · le texte du module CSS, pour les couleurs — assertion structurelle sur la
 *    règle, jamais sur un style calculé, même patron que `CoquilleEcran.test.tsx`.
 */

const PROPRIETES: ProprietesDialogueConfirmation = {
	ouvert: true,
	titre: 'Terminer la séance ?',
	corps: "Le chronomètre s'arrête et la rentabilité est calculée. La séance reste modifiable ensuite.",
	libelleConfirmer: 'Terminer',
	ton: 'primaire',
	onConfirmer: () => {},
	onAnnuler: () => {},
}

const TOUS_LES_TONS: readonly TonDialogue[] = ['primaire', 'destructif']

function rendre(surcharges: Partial<ProprietesDialogueConfirmation> = {}) {
	return render(<DialogueConfirmation {...PROPRIETES} {...surcharges} />)
}

/**
 * Radix arme l'écouteur de fermeture par pointeur dans un `setTimeout(…, 0)` —
 * sans ce vidage, le clic sur le voile serait tiré avant que quiconque écoute,
 * et le test passerait au vert en ne mesurant rien.
 */
function armerLesEcouteurs(): void {
	act(() => {
		jest.runOnlyPendingTimers()
	})
}

beforeEach(() => {
	jest.useFakeTimers()
})

afterEach(() => {
	jest.useRealTimers()
})

describe('DialogueConfirmation — rendu de base', () => {
	it('le titre nomme le dialogue et le corps le decrit, par Dialog.Title et Dialog.Description', () => {
		rendre()

		const dialogue = screen.getByRole('dialog')
		// `Dialog.Title` : le titre EST le nom accessible du dialogue. Rendu
		// ailleurs, le dialogue s'annoncerait sans nom.
		expect(dialogue).toHaveAccessibleName(PROPRIETES.titre)
		// `Dialog.Description` : le corps est relié par `aria-describedby`. Hors de
		// `Dialog.Description`, Radix avertit et le lien se perd en silence.
		expect(dialogue).toHaveAccessibleDescription(PROPRIETES.corps)

		const idDescription = dialogue.getAttribute('aria-describedby')
		expect(idDescription).not.toBeNull()
		expect(document.getElementById(idDescription ?? '')).toHaveTextContent(PROPRIETES.corps)

		// Les deux textes sont visibles, pas seulement annoncés.
		expect(screen.getByText(PROPRIETES.titre)).toBeVisible()
		expect(screen.getByText(PROPRIETES.corps)).toBeVisible()
	})

	it('les deux boutons sont rendus, confirmation D ABORD, annulation ensuite', () => {
		rendre()

		const boutons = screen.getAllByRole('button')
		expect(boutons.map((bouton) => bouton.textContent)).toEqual([
			PROPRIETES.libelleConfirmer,
			LIBELLE_ANNULER,
		])
		// `LIBELLE_ANNULER` est un texte de produit figé, jamais une prop : le
		// contrat l'exporte pour que l'appelant puisse le cibler, pas le changer.
		expect(LIBELLE_ANNULER).toBe('Annuler')
	})

	it('ferme, il ne rend rien du tout — l ouverture appartient a l appelant', () => {
		rendre({ ouvert: false })

		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(screen.queryByText(PROPRIETES.titre)).not.toBeInTheDocument()
		expect(screen.queryByRole('button')).not.toBeInTheDocument()
	})
})

describe('DialogueConfirmation — focus initial et piege de tabulation', () => {
	it.each(TOUS_LES_TONS)('ton %s — le focus se pose sur Annuler a l ouverture', (ton) => {
		rendre({ ton })

		// Toujours Annuler, sans branche conditionnelle (plan cloture-it2 § 8,
		// désaccord 8) : une touche encore enfoncée pendant le déplacement du focus
		// se relâcherait sur le bouton de confirmation et déclencherait l'action
		// sans confirmation. Le risque ne dépend pas du ton, l'arbitrage non plus.
		expect(screen.getByRole('button', { name: LIBELLE_ANNULER })).toHaveFocus()
	})

	it('le focus initial ne suit PAS l ordre du DOM — la confirmation y est pourtant premiere', () => {
		rendre()

		// Sans cette assertion, un focus posé « par défaut sur le premier tabulable »
		// passerait le test précédent le jour où quelqu'un inverserait les boutons.
		const boutons = screen.getAllByRole('button')
		expect(boutons[0]).toHaveTextContent(PROPRIETES.libelleConfirmer)
		expect(boutons[0]).not.toHaveFocus()
	})

	it('Tab et Shift+Tab restent piegés dans le dialogue', () => {
		render(
			<>
				<button type="button">dehors</button>
				<DialogueConfirmation {...PROPRIETES} />
			</>,
		)

		const confirmer = screen.getByRole('button', { name: PROPRIETES.libelleConfirmer })
		const annuler = screen.getByRole('button', { name: LIBELLE_ANNULER })
		// `getByText` et non `getByRole` : tant que le dialogue est ouvert, le reste
		// de la page est `aria-hidden`, donc hors de l'arbre d'accessibilité — ce
		// qui est déjà la moitié du piège, et se vérifie ici plutôt que de se
		// deviner à travers une requête qui échoue.
		const dehors = screen.getByText('dehors')
		expect(dehors.closest('[aria-hidden="true"]')).not.toBeNull()
		expect(annuler).toHaveFocus()

		// Depuis le dernier tabulable du dialogue, Tab reboucle sur le premier —
		// il ne sort pas vers le bouton resté derrière le voile.
		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab' })
		expect(confirmer).toHaveFocus()
		expect(dehors).not.toHaveFocus()

		// Et Shift+Tab reboucle dans l'autre sens, sans sortir davantage.
		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey: true })
		expect(annuler).toHaveFocus()
		expect(dehors).not.toHaveFocus()
	})
})

describe('DialogueConfirmation — les trois chemins d annulation, et le seul chemin de confirmation', () => {
	it('Echap appelle onAnnuler, jamais onConfirmer', () => {
		const onAnnuler = jest.fn()
		const onConfirmer = jest.fn()
		rendre({ onAnnuler, onConfirmer })

		fireEvent.keyDown(document, { key: 'Escape' })

		expect(onAnnuler).toHaveBeenCalledTimes(1)
		expect(onConfirmer).not.toHaveBeenCalled()
	})

	it('un clic sur le voile appelle onAnnuler, jamais onConfirmer', () => {
		const onAnnuler = jest.fn()
		const onConfirmer = jest.fn()
		const { container } = rendre({ onAnnuler, onConfirmer })
		armerLesEcouteurs()

		// Le voile n'a ni rôle ni nom accessible — c'est une surface, pas un
		// contrôle. On le cible par sa classe, comme le ferait un doigt par sa
		// position.
		const voile = container.ownerDocument.querySelector('.voile')
		expect(voile).not.toBeNull()
		// Les DEUX événements, et pas seulement le `pointerdown` : Radix monte le
		// dialogue avec `deferPointerDownOutside`, donc un appui du bouton principal
		// (`button === 0`) ne ferme rien tant que le `click` qui l'achève n'est pas
		// arrivé — c'est ce qui distingue un clic d'un début de glisser. Le
		// `pointerdown` seul suffisait tant que jsdom n'avait pas de `PointerEvent` :
		// l'événement retombait sur un `Event` nu, `button` valait `undefined`, et le
		// test empruntait la branche « bouton secondaire ». Le shim de `jest.setup.ts`
		// (production it4) a rendu `button` fidèle, et avec lui ce chemin-ci.
		fireEvent.pointerDown(voile as Element)
		fireEvent.click(voile as Element)

		expect(onAnnuler).toHaveBeenCalledTimes(1)
		expect(onConfirmer).not.toHaveBeenCalled()
	})

	it('le bouton Annuler appelle onAnnuler UNE seule fois, jamais onConfirmer', () => {
		const onAnnuler = jest.fn()
		const onConfirmer = jest.fn()
		rendre({ onAnnuler, onConfirmer })

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_ANNULER }))

		// Une fois, pas deux : le bouton n'est délibérément pas un `Dialog.Close`,
		// qui déclencherait en plus la fermeture — donc `onOpenChange`, donc un
		// second `onAnnuler`. Un appelant qui compte les annulations le verrait.
		expect(onAnnuler).toHaveBeenCalledTimes(1)
		expect(onConfirmer).not.toHaveBeenCalled()
	})

	it('le bouton de confirmation appelle onConfirmer, et ne ferme rien de lui-meme', () => {
		const onAnnuler = jest.fn()
		const onConfirmer = jest.fn()
		rendre({ onAnnuler, onConfirmer })

		fireEvent.click(screen.getByRole('button', { name: PROPRIETES.libelleConfirmer }))

		expect(onConfirmer).toHaveBeenCalledTimes(1)
		expect(onAnnuler).not.toHaveBeenCalled()
		// Aucun état d'ouverture interne : `ouvert` reste la prop de l'appelant, donc
		// le dialogue est toujours là tant qu'il ne l'a pas refermé lui-même. C'est
		// ce qui laisse le verrou anti-double-soumission (KR-009) chez lui.
		expect(screen.getByRole('dialog')).toBeInTheDocument()
	})
})

describe('DialogueConfirmation — retour du focus au declencheur a la fermeture (contrat §3.A)', () => {
	/**
	 * Aucun `Dialog.Trigger` n'est jamais rendu (l'ouverture appartient à
	 * l'appelant, §3.A) : cette enveloppe simule un déclencheur externe pour
	 * prouver que le focus lui revient malgré tout — la garantie que le PR de
	 * l'itération cloture-it2 a fait remonter du contrat vers la feature, à tort.
	 */
	function EnveloppeAvecDeclencheur() {
		const [ouvert, setOuvert] = useState(false)
		return (
			<>
				<button type="button" onClick={() => setOuvert(true)}>
					declencheur
				</button>
				<DialogueConfirmation
					{...PROPRIETES}
					ouvert={ouvert}
					onAnnuler={() => setOuvert(false)}
				/>
			</>
		)
	}

	it('ferme par Annuler, le focus revient au bouton qui a ouvert le dialogue', () => {
		render(<EnveloppeAvecDeclencheur />)
		const declencheur = screen.getByRole('button', { name: 'declencheur' })

		declencheur.focus()
		fireEvent.click(declencheur)
		expect(screen.getByRole('button', { name: LIBELLE_ANNULER })).toHaveFocus()

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_ANNULER }))
		// `onCloseAutoFocus` de Radix n'appelle `.focus()` qu'après le
		// démontage du contenu -- même vidage que le clic sur le voile
		// (armerLesEcouteurs), sinon l'assertion mesure `document.body`.
		armerLesEcouteurs()

		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(declencheur).toHaveFocus()
	})

	it('ferme par Echap, le focus revient au bouton qui a ouvert le dialogue', () => {
		render(<EnveloppeAvecDeclencheur />)
		const declencheur = screen.getByRole('button', { name: 'declencheur' })

		declencheur.focus()
		fireEvent.click(declencheur)

		fireEvent.keyDown(document, { key: 'Escape' })
		armerLesEcouteurs()

		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(declencheur).toHaveFocus()
	})
})

/**
 * Lien entre `ton` et les tokens. Deux moitiés, chacune inutile seule : le rendu
 * dit quelle classe est posée, le module CSS dit quelle couleur cette classe
 * porte. Asserter la classe seule laisserait passer un token faux ; asserter le
 * CSS seul laisserait passer une classe jamais posée.
 */
const CSS_MODULE = fs
	.readFileSync(
		path.join(__dirname, '..', 'components', 'DialogueConfirmation.module.css'),
		'utf8',
	)
	// Les commentaires ne peignent rien — et ils nomment justement les tokens.
	.replace(/\/\*[\s\S]*?\*\//g, '')

/** Toutes les paires « liste de sélecteurs / corps » du module, dans l'ordre. */
const BLOCS = [...CSS_MODULE.matchAll(/([^{}]+)\{([^{}]*)\}/g)]

/**
 * Corps de TOUTES les règles qui nomment cette classe, concaténés — pas
 * seulement de la première. Une classe vit couramment dans deux blocs (un
 * sélecteur groupé pour ce qu'elle partage, un bloc propre pour ce qui la
 * distingue), et ne lire que le premier ferait lire le mauvais.
 */
function regle(classe: string): string {
	const nomme = new RegExp(`\\.${classe}(?![\\w-])`)
	const corps = BLOCS.filter(([, selecteurs]) => nomme.test(selecteurs ?? '')).map(
		([, , contenu]) => contenu ?? '',
	)
	if (corps.length === 0) {
		throw new Error(`classe .${classe} absente de DialogueConfirmation.module.css`)
	}
	return corps.join('\n')
}

describe('DialogueConfirmation — le ton pilote le titre ET la confirmation, par token', () => {
	it('ton primaire — titre en --color-ink, confirmation en --color-primary', () => {
		rendre({ ton: 'primaire' })

		expect(screen.getByText(PROPRIETES.titre)).toHaveClass('titrePrimaire')
		expect(screen.getByRole('button', { name: PROPRIETES.libelleConfirmer })).toHaveClass(
			'confirmerPrimaire',
		)

		expect(regle('titrePrimaire')).toMatch(/color:\s*var\(--color-ink\)/)
		expect(regle('confirmerPrimaire')).toMatch(/background:\s*var\(--color-primary\)/)
		expect(regle('confirmerPrimaire')).toMatch(/color:\s*var\(--color-text-on-primary\)/)
	})

	it('ton destructif — titre en --color-alert, confirmation en --color-alert-strong', () => {
		rendre({ ton: 'destructif' })

		expect(screen.getByText(PROPRIETES.titre)).toHaveClass('titreDestructif')
		expect(screen.getByRole('button', { name: PROPRIETES.libelleConfirmer })).toHaveClass(
			'confirmerDestructif',
		)

		// Le titre garde l'alerte brute : 26 px semibold est du grand texte, plancher
		// 3:1 (CA-A11Y-1). Le CTA, lui, porte du texte courant sur un aplat plein —
		// 3,31:1 sur l'alerte brute était sous le plancher 4,5:1 (KR-020, doc de
		// critères § 14, point ouvert nº 8). Les deux ratios sont **calculés** par
		// src/styles/tokens/tokens.garde.test.ts ; ici, on épingle seulement quel
		// token porte quelle surface — les confondre à nouveau ferait rougir les deux.
		expect(regle('titreDestructif')).toMatch(/color:\s*var\(--color-alert\)/)
		expect(regle('confirmerDestructif')).toMatch(/background:\s*var\(--color-alert-strong\)/)
		expect(regle('confirmerDestructif')).toMatch(/color:\s*var\(--color-text-on-alert\)/)
	})

	it('le ton ne touche PAS le bouton Annuler — meme sortie, quel que soit l enjeu', () => {
		for (const ton of TOUS_LES_TONS) {
			const rendu = rendre({ ton })
			expect(screen.getByRole('button', { name: LIBELLE_ANNULER })).toHaveClass('annuler')
			rendu.unmount()
		}

		expect(regle('annuler')).toMatch(/background:\s*var\(--color-surface\)/)
		expect(regle('annuler')).toMatch(/border:\s*1px solid var\(--color-border\)/)
		expect(regle('annuler')).toMatch(/color:\s*var\(--color-ink\)/)
	})

	it('le voile consomme --color-scrim, et les deux boutons la meme hauteur d action', () => {
		// Le token de voile n'a qu'un consommateur : sans cette ligne, le renommer
		// laisserait un dialogue sans voile et tous les tests ci-dessus au vert.
		expect(regle('voile')).toMatch(/background:\s*var\(--color-scrim\)/)
		// Aucun des deux boutons n'est visuellement « plus petit » : une sortie qui
		// paraît secondaire pousse au clic rapide, ce qu'une confirmation existe
		// précisément pour empêcher.
		expect(regle('action')).toMatch(/min-height:\s*var\(--size-action\)/)
		expect(regle('action')).toMatch(/border-radius:\s*var\(--radius-button\)/)
		expect(regle('panneau')).toMatch(/border-radius:\s*var\(--radius-field\)/)
	})
})
