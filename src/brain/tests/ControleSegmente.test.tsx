import fs from 'node:fs'
import path from 'node:path'

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { ControleSegmente, type OptionSegment } from '../components/ControleSegmente'

import type { TypePeriode } from '../utils/periodes'

/**
 * Tests de composant de `ControleSegmente` (creneaux it1).
 *
 * Trois nommés au raffinage (§ 7 du plan) : les deux modes de KR-052 — deux
 * instances dans un même document ne forment qu'un seul groupe si elles partagent
 * un `name` — et le contrat ARIA + cible tactile de CA-FRM-4 / CA-A11Y-1/2.
 *
 * jsdom ne charge aucun CSS : le plancher de 44 px se lit dans le module CSS
 * comme du texte, même patron que `LigneBalayable.test.tsx` (« min-height 44px,
 * jamais 38px »).
 */

type TypeCreneau = 'marche' | 'boutique'

const OPTIONS: readonly OptionSegment<TypeCreneau>[] = [
	{ valeur: 'marche', libelle: 'Marché' },
	{ valeur: 'boutique', libelle: 'Boutique' },
]

/**
 * Harnais **contrôlé** : le composant ne détient pas son état, donc un `jest.fn()`
 * seul ne ferait jamais bouger le segment coché. Ce qui doit être prouvé — « la
 * sélection se déplace ET se coche » — n'est observable qu'avec un vrai détenteur
 * d'état au-dessus, c'est-à-dire dans les conditions de l'écran réel.
 */
function HarnaisControle({
	legende,
	initiale,
	onChangement,
}: {
	readonly legende: string
	readonly initiale: TypeCreneau
	readonly onChangement?: (valeur: TypeCreneau) => void
}) {
	const [valeur, setValeur] = useState<TypeCreneau>(initiale)
	return (
		<ControleSegmente
			legende={legende}
			options={OPTIONS}
			valeur={valeur}
			onChanger={(suivante) => {
				setValeur(suivante)
				onChangement?.(suivante)
			}}
		/>
	)
}

describe('ControleSegmente', () => {
	it('radiogroup, un seul actif, un seul arret de tabulation, 44px par segment', async () => {
		const utilisateur = userEvent.setup()
		render(<HarnaisControle legende="Type" initiale="marche" />)

		// Rôle EXPLICITE : celui d'un `<fieldset>` est `group`, pas `radiogroup`.
		// Le nom accessible vient de la `<legend>`, jamais d'un `aria-label` qui le
		// dédoublerait.
		const groupe = screen.getByRole('radiogroup', { name: 'Type' })
		expect(groupe.tagName).toBe('FIELDSET')

		// CA-FRM-4 : « un seul actif ». Porté par l'ARIA natif des radios.
		const marche = screen.getByRole('radio', { name: 'Marché' })
		const boutique = screen.getByRole('radio', { name: 'Boutique' })
		expect(marche).toBeChecked()
		expect(boutique).not.toBeChecked()

		// UN seul arrêt de tabulation pour le groupe entier : Tab entre sur le radio
		// coché, Tab en ressort. Sans ça, chaque segment serait un arrêt et le
		// formulaire deviendrait interminable au clavier.
		await utilisateur.tab()
		expect(marche).toHaveFocus()
		await utilisateur.tab()
		expect(marche).not.toHaveFocus()
		expect(boutique).not.toHaveFocus()

		// Cible tactile : 44 px par SEGMENT, jamais seulement pour le groupe
		// (CA-A11Y-2). Le geste est reçu par le `<label>`, donc c'est lui qui porte
		// le plancher.
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'ControleSegmente.module.css'),
			'utf8',
		)
		const blocSegment = /\.segment\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocSegment).toMatch(/min-height:\s*var\(--size-touch-min\)\s*;/)

		// Masqué par CLIP, jamais `display:none` : l'entrée doit rester focusable,
		// sinon le groupe perd son arrêt de tabulation et ses flèches — c'est-à-dire
		// tout ce pour quoi les radios natives ont été retenues contre Radix.
		const blocEntree = /\.entree\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocEntree).toMatch(/clip-path:\s*inset\(50%\)/)
		expect(blocEntree).not.toMatch(/display:\s*none/)
		expect(blocEntree).not.toMatch(/visibility:\s*hidden/)

		// Anneau de focus REPORTÉ sur le frère peint : posé sur une entrée de 1 px
		// clippée, il serait invisible.
		expect(css).toMatch(/\.entree:focus-visible\s*\+\s*\.pastille\s*\{[^}]*outline:/)
	})

	it('les fleches deplacent la selection et la cochent immediatement', async () => {
		// CA-FRM-4 au clavier. `@testing-library/user-event` implémente lui-même la
		// traversée d'un groupe de radios (`walkRadio`) : c'est la mesure qui a fait
		// tomber le dernier argument en faveur de Radix.
		const utilisateur = userEvent.setup()
		const onChangement = jest.fn()
		render(<HarnaisControle legende="Type" initiale="marche" onChangement={onChangement} />)

		const marche = screen.getByRole('radio', { name: 'Marché' })
		const boutique = screen.getByRole('radio', { name: 'Boutique' })

		await utilisateur.tab()
		expect(marche).toHaveFocus()

		await utilisateur.keyboard('{ArrowRight}')
		expect(boutique).toHaveFocus()
		expect(boutique).toBeChecked()
		expect(marche).not.toBeChecked()
		expect(onChangement).toHaveBeenNthCalledWith(1, 'boutique')

		// ↑/↓ autant que ←/→, et la boucle aux extrémités : deux options seulement,
		// donc ArrowLeft depuis le second revient au premier.
		await utilisateur.keyboard('{ArrowLeft}')
		expect(marche).toHaveFocus()
		expect(marche).toBeChecked()
		expect(onChangement).toHaveBeenNthCalledWith(2, 'marche')

		await utilisateur.keyboard('{ArrowDown}')
		expect(boutique).toBeChecked()
		expect(onChangement).toHaveBeenNthCalledWith(3, 'boutique')
	})

	it('le clic sur le libelle coche le segment et appelle onChanger une seule fois', async () => {
		const utilisateur = userEvent.setup()
		const onChanger = jest.fn()
		render(
			<ControleSegmente
				legende="Type"
				options={OPTIONS}
				valeur="marche"
				onChanger={onChanger}
			/>,
		)

		// Libellé IMPLICITE : l'`<input>` est enveloppé dans son `<label>`, donc le
		// clic sur le mot atteint bien l'entrée — aucun couple `for`/`id`, aucune
		// question d'échappement du « : » que produit `useId()`.
		await utilisateur.click(screen.getByRole('radio', { name: 'Boutique' }))
		expect(onChanger).toHaveBeenCalledTimes(1)
		expect(onChanger).toHaveBeenCalledWith('boutique')

		// Un second clic sur le segment DÉJÀ coché ne renvoie rien : `onChange` d'un
		// radio ne se déclenche que sur un vrai changement.
		await utilisateur.click(screen.getByRole('radio', { name: 'Marché' }))
		expect(onChanger).toHaveBeenCalledTimes(1)
	})

	it('deux instances montees, cocher l une ne touche pas l autre', async () => {
		// KR-052, mode 1. Un groupe de radios se résout à l'échelle du DOCUMENT
		// (`ownerDocument.querySelectorAll('input[type=radio][name=…]')`), et
		// `App.tsx` garde toutes les couches de la pile MONTÉES (KR-026) : deux
		// contrôles portant le même `name` ne formeraient qu'UN seul groupe, et
		// cocher ici décocherait un segment dans une couche masquée. Silencieux, et
		// invisible à tout test qui monte un seul écran.
		const utilisateur = userEvent.setup()
		render(
			<>
				<HarnaisControle legende="Type du haut" initiale="marche" />
				<HarnaisControle legende="Type du bas" initiale="marche" />
			</>,
		)

		const haut = screen.getByRole('radiogroup', { name: 'Type du haut' })
		const bas = screen.getByRole('radiogroup', { name: 'Type du bas' })

		const boutiqueHaut = within(haut).getByRole('radio', { name: 'Boutique' })
		const marcheBas = within(bas).getByRole('radio', { name: 'Marché' })
		const boutiqueBas = within(bas).getByRole('radio', { name: 'Boutique' })

		// Les deux `name` sont DISTINCTS — produits par `useId()` dans la primitive,
		// jamais reçus en prop.
		expect(boutiqueHaut.getAttribute('name')).not.toBe(boutiqueBas.getAttribute('name'))
		expect(boutiqueHaut.getAttribute('name')).not.toBe('')

		await utilisateur.click(boutiqueHaut)
		expect(boutiqueHaut).toBeChecked()
		// L'autre groupe est INTACT : ni décoché, ni déplacé.
		expect(marcheBas).toBeChecked()
		expect(boutiqueBas).not.toBeChecked()
	})

	it('deux instances montees, les fleches ne traversent pas d un groupe a l autre', async () => {
		// KR-052, mode 2. `walkRadio` cherche les radios de MÊME `name` dans tout le
		// document : sous un `name` partagé, ArrowRight depuis le dernier segment du
		// premier groupe atterrirait dans le second.
		const utilisateur = userEvent.setup()
		render(
			<>
				<HarnaisControle legende="Type du haut" initiale="marche" />
				<HarnaisControle legende="Type du bas" initiale="marche" />
			</>,
		)

		const haut = screen.getByRole('radiogroup', { name: 'Type du haut' })
		const bas = screen.getByRole('radiogroup', { name: 'Type du bas' })
		const marcheHaut = within(haut).getByRole('radio', { name: 'Marché' })
		const boutiqueHaut = within(haut).getByRole('radio', { name: 'Boutique' })
		const marcheBas = within(bas).getByRole('radio', { name: 'Marché' })
		const boutiqueBas = within(bas).getByRole('radio', { name: 'Boutique' })

		await utilisateur.tab()
		expect(marcheHaut).toHaveFocus()

		// Deux options : la traversée boucle DANS le groupe du haut, elle n'en sort
		// jamais, quel que soit le nombre de pressions.
		await utilisateur.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
		expect(
			document.activeElement === marcheHaut || document.activeElement === boutiqueHaut,
		).toBe(true)
		expect(marcheBas).not.toHaveFocus()
		expect(boutiqueBas).not.toHaveFocus()
		// Et l'état du groupe du bas n'a pas bougé d'un cran.
		expect(marcheBas).toBeChecked()
		expect(boutiqueBas).not.toBeChecked()
	})

	it('rend exactement les options recues, dans leur ordre, et rien de plus', () => {
		render(
			<ControleSegmente
				legende="Type"
				options={OPTIONS}
				valeur="boutique"
				onChanger={jest.fn()}
			/>,
		)
		const radios = screen.getAllByRole('radio')
		expect(radios).toHaveLength(2)
		expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['marche', 'boutique'])
		expect(screen.getByRole('radio', { name: 'Boutique' })).toBeChecked()
	})
})

/**
 * Variante `filtre` — itération 3 de `statistiques`, désaccords nº 4 et nº 5
 * tranchés à la porte humaine du 2026-08-29.
 *
 * `TypePeriode` est importé plutôt que redéclaré : c'est le paramètre générique que
 * le lot 2 passera (`ControleSegmente<TypePeriode>`), et le vérifier ici est la
 * seule preuve, avant que la feature existe, que le contrat se compose.
 *
 * jsdom n'applique aucun module CSS (KR-060) : ni le clip de la légende ni les
 * 13 px des pilules ne sont observables au rendu. Les deux se lisent donc en deux
 * temps — la CLASSE portée par l'élément côté DOM, la DÉCLARATION côté fichier CSS
 * lu comme du texte, même patron que le plancher de 44 px plus haut. Le pixel
 * lui-même reste vérifié par capture humaine (§ 7 du plan, « non vérifiable en
 * l'état »).
 */
describe('ControleSegmente — variante filtre', () => {
	const OPTIONS_PERIODE: readonly OptionSegment<TypePeriode>[] = [
		{ valeur: 'semaine', libelle: 'Semaine' },
		{ valeur: 'mois', libelle: 'Mois' },
		{ valeur: 'annee', libelle: 'Année' },
	]

	function lireCss(): string {
		return fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'ControleSegmente.module.css'),
			'utf8',
		)
	}

	it('variante filtre : legende accessible mais non visible', () => {
		render(
			<ControleSegmente
				legende="Période"
				variante="filtre"
				options={OPTIONS_PERIODE}
				valeur="semaine"
				onChanger={jest.fn()}
			/>,
		)

		// Critère #8 : le groupe reste trouvable PAR SON NOM. La légende masquée
		// n'est pas retirée du DOM — elle est le nom accessible du `radiogroup`, et
		// un contrôle sans nom ne s'annonce pas.
		const groupe = screen.getByRole('radiogroup', { name: 'Période' })
		expect(groupe.tagName).toBe('FIELDSET')
		expect(within(groupe).getAllByRole('radio')).toHaveLength(3)

		// La légende porte la classe de masquage — jsdom ne calcule pas le clip, donc
		// c'est la classe qui est observable ici.
		const legende = groupe.querySelector('legend')
		expect(legende).not.toBeNull()
		expect(legende).toHaveTextContent('Période')
		expect(legende).toHaveClass('legendeMasquee')

		// Et la déclaration, côté CSS : masquage par CLIP, jamais `display:none` ni
		// `visibility:hidden`, qui retireraient la légende de l'arbre
		// d'accessibilité et laisseraient un groupe sans nom.
		const blocLegendeMasquee = /\.legendeMasquee\s*\{[^}]*\}/.exec(lireCss())?.[0] ?? ''
		expect(blocLegendeMasquee).toMatch(/clip-path:\s*inset\(50%\)/)
		expect(blocLegendeMasquee).not.toMatch(/display:\s*none/)
		expect(blocLegendeMasquee).not.toMatch(/visibility:\s*hidden/)
	})

	it('variante filtre : les pilules descendent a 13px, par token', () => {
		render(
			<ControleSegmente
				legende="Période"
				variante="filtre"
				options={OPTIONS_PERIODE}
				valeur="mois"
				onChanger={jest.fn()}
			/>,
		)

		const pastilles = screen
			.getAllByRole('radio')
			.map((radio) => radio.nextElementSibling as HTMLElement)
		expect(pastilles).toHaveLength(3)
		for (const pastille of pastilles) {
			expect(pastille).toHaveClass('pastille')
			expect(pastille).toHaveClass('pastilleFiltre')
		}

		// Le token, jamais le pixel en dur (CA-TEC-1) — et la règle est posée APRÈS
		// `.pastille` dans le fichier : à spécificité égale, c'est l'ordre de source
		// qui la fait gagner sur les 15 px du formulaire.
		const css = lireCss()
		const blocFiltre = /\.pastilleFiltre\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocFiltre).toMatch(/font-size:\s*var\(--text-13\)\s*;/)
		expect(css.indexOf('.pastilleFiltre')).toBeGreaterThan(css.indexOf('.pastille {'))
	})

	it('sans variante, la legende reste visible', () => {
		// Non-régression de l'instance de `creneaux` : la prop est ADDITIVE, défaut
		// `formulaire`. Aucune des deux classes de la variante n'apparaît, et les
		// pilules gardent les 15 px du formulaire.
		render(
			<ControleSegmente
				legende="Type"
				options={OPTIONS}
				valeur="marche"
				onChanger={jest.fn()}
			/>,
		)

		const groupe = screen.getByRole('radiogroup', { name: 'Type' })
		const legende = groupe.querySelector('legend')
		expect(legende).toHaveTextContent('Type')
		expect(legende).toHaveClass('legende')
		expect(legende).not.toHaveClass('legendeMasquee')

		for (const radio of within(groupe).getAllByRole('radio')) {
			const pastille = radio.nextElementSibling as HTMLElement
			expect(pastille).toHaveClass('pastille')
			expect(pastille).not.toHaveClass('pastilleFiltre')
		}

		// La déclaration de la variante par défaut n'a pas bougé : 15 px, dans le
		// bloc `.pastille` lui-même.
		const blocPastille = /\.pastille\s*\{[^}]*\}/.exec(lireCss())?.[0] ?? ''
		expect(blocPastille).toMatch(/font-size:\s*var\(--text-15\)\s*;/)
	})
})
