import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ChampMontant } from '../components'

/**
 * Contrat propre de `ChampMontant`, primitive de `brain/` depuis l'itération 1
 * de `catalogue` (promotion depuis le corps de
 * `features/cloture/components/FormulaireSeance.tsx`).
 *
 * Ce qui s'asserte ici : le libellé reste chez l'appelant (c'est ce qui garde
 * `getByLabelText('Prix / objet')` vert du côté de `cloture` sans qu'aucune de
 * ses assertions ne bouge), et surtout le **triplet d'erreur** — bordure,
 * `aria-invalid` et `aria-describedby` posés ENSEMBLE par la primitive. Deux
 * props séparées, ou un message rendu par l'appelant, laisseraient compiler un
 * `aria-describedby` qui ne désigne rien : un défaut d'accessibilité vert.
 */

const ID_CHAMP = 'prix-unitaire'
const LIBELLE = 'Prix unitaire'

/**
 * Rend le champ avec son `<label htmlFor>` — la composition réelle des deux
 * appelants. `onValiderEntree` n'est jamais transmis ici : les deux tests qui
 * s'en occupent rendent eux-mêmes, l'un avec, l'autre sans (la prop est
 * optionnelle, et `exactOptionalPropertyTypes` interdit de la passer à
 * `undefined`).
 */
function rendre(proprietes: {
	readonly messageErreur: string | null
	readonly value?: string
	readonly onChange?: (valeur: string) => void
}) {
	return render(
		<>
			<label htmlFor={ID_CHAMP}>{LIBELLE}</label>
			<ChampMontant
				id={ID_CHAMP}
				value={proprietes.value ?? ''}
				onChange={proprietes.onChange ?? (() => {})}
				placeholder="28"
				messageErreur={proprietes.messageErreur}
			/>
		</>,
	)
}

describe('ChampMontant — le champ et sa case euro', () => {
	it('porte l id fourni, son placeholder, et se laisse nommer par un label externe', () => {
		// Le `<label htmlFor>` appartient à l'appelant : les deux consommateurs ne
		// nomment pas la même chose (« Prix / objet » à la clôture, « Prix unitaire »
		// au catalogue). Un libellé figé dans la primitive aurait cassé l'un des deux.
		rendre({ messageErreur: null })

		const champ = screen.getByLabelText(LIBELLE)
		expect(champ).toHaveAttribute('id', ID_CHAMP)
		expect(champ).toHaveAttribute('placeholder', '28')
		// Clavier numérique sur mobile — le produit est mobile d'abord.
		expect(champ).toHaveAttribute('inputmode', 'decimal')
	})

	it('affiche le suffixe euro, masque aux technologies d assistance', () => {
		// L'unité se lit dans le libellé ; la répéter ferait annoncer « euro » à
		// chaque parcours du champ.
		const { container } = rendre({ messageErreur: null })

		const suffixe = container.querySelector('[aria-hidden="true"]')
		expect(suffixe).not.toBeNull()
		expect(suffixe).toHaveTextContent('€')
	})

	it('onChange rend la valeur brute de la frappe, jamais une valeur analysee', () => {
		// L'analyse (`analyserMontant`) appartient à l'appelant : rogner ou convertir
		// ici volerait à l’artisane la virgule qu'elle est en train de taper.
		const onChange = jest.fn()
		rendre({ messageErreur: null, onChange })

		fireEvent.change(screen.getByLabelText(LIBELLE), { target: { value: '12,' } })
		expect(onChange).toHaveBeenCalledWith('12,')
	})
})

describe('ChampMontant — messageErreur null : DOM au repos, aucun attribut aria surnumeraire', () => {
	it('ni aria-invalid, ni aria-describedby, ni paragraphe de message', () => {
		// Règle des états vides : un champ vide au chargement n'est PAS en erreur.
		const { container } = rendre({ messageErreur: null })

		const champ = screen.getByLabelText(LIBELLE)
		expect(champ).not.toHaveAttribute('aria-invalid')
		expect(champ).not.toHaveAttribute('aria-describedby')
		expect(container.querySelector('p')).toBeNull()
	})
})

describe('ChampMontant — messageErreur non nul : le triplet est pose ENSEMBLE (CA-FRM-1)', () => {
	it('aria-invalid, aria-describedby et le paragraphe relie, avec le texte exact', () => {
		rendre({ messageErreur: 'Le prix doit être supérieur à 0' })

		const champ = screen.getByLabelText(LIBELLE)
		expect(champ).toHaveAttribute('aria-invalid', 'true')

		// L'identifiant est DÉRIVÉ de celui du champ : l'appelant ne peut pas le
		// désynchroniser du paragraphe, puisqu'il ne le transmet pas.
		const idDescription = champ.getAttribute('aria-describedby')
		expect(idDescription).toBe(`${ID_CHAMP}-erreur`)
		const message = document.getElementById(idDescription ?? '')
		expect(message).not.toBeNull()
		expect(message?.tagName).toBe('P')
		expect(message).toHaveTextContent('Le prix doit être supérieur à 0')
	})

	it('affiche le message TEL QUEL — la primitive ne compose aucun texte', () => {
		rendre({ messageErreur: 'Renseigne un prix unitaire' })

		expect(screen.getByText('Renseigne un prix unitaire')).toBeInTheDocument()
	})

	it('revient au repos quand l erreur disparait — aucun attribut ni paragraphe residuel', () => {
		const { container, rerender } = render(
			<ChampMontant
				id={ID_CHAMP}
				value="0"
				onChange={() => {}}
				placeholder="28"
				messageErreur="Le prix doit être supérieur à 0"
			/>,
		)
		expect(container.querySelector('p')).not.toBeNull()

		rerender(
			<ChampMontant
				id={ID_CHAMP}
				value="28"
				onChange={() => {}}
				placeholder="28"
				messageErreur={null}
			/>,
		)

		const champ = document.getElementById(ID_CHAMP)
		expect(champ).not.toHaveAttribute('aria-invalid')
		expect(champ).not.toHaveAttribute('aria-describedby')
		expect(container.querySelector('p')).toBeNull()
	})
})

describe('ChampMontant — Entree', () => {
	it('relaie onValiderEntree sans aucune garde de validite, et sans soumettre de formulaire', async () => {
		// Le champ ne sait PAS si la saisie est exploitable : il relaie. C'est
		// exactement pourquoi l'appelant doit porter son propre verrou (KR-009).
		const onValiderEntree = jest.fn()
		render(
			<>
				<label htmlFor={ID_CHAMP}>{LIBELLE}</label>
				<ChampMontant
					id={ID_CHAMP}
					value=""
					onChange={() => {}}
					placeholder="28"
					messageErreur={null}
					onValiderEntree={onValiderEntree}
				/>
			</>,
		)

		const champ = screen.getByLabelText(LIBELLE)
		const evenement = fireEvent.keyDown(champ, { key: 'Enter' })
		// `preventDefault()` : dans un `<form>`, Entrée déclencherait une soumission
		// native en plus du rappel, donc deux gestes pour une frappe.
		expect(evenement).toBe(false)
		expect(onValiderEntree).toHaveBeenCalledTimes(1)

		// Une autre touche ne déclenche rien.
		const utilisateur = userEvent.setup()
		await utilisateur.type(champ, '2')
		expect(onValiderEntree).toHaveBeenCalledTimes(1)
	})

	it('sans onValiderEntree, Entree ne leve pas', () => {
		rendre({ messageErreur: null })

		expect(() =>
			fireEvent.keyDown(screen.getByLabelText(LIBELLE), { key: 'Enter' }),
		).not.toThrow()
	})
})

/**
 * Extension de l'itération 1 de `reglages` — trois props optionnelles.
 *
 * KR-048 : la primitive est rendue par `cloture` ET `catalogue`, et jsdom ne calcule
 * pas les CSS modules — l'iso-rendu des appelants existants ne peut être prouvé par
 * AUCUN test du dépôt. Seule la chaîne `className` l'approche, et c'est exactement ce
 * que ces assertions figent : sous `identity-obj-proxy` (jest.config.cjs), chaque
 * classe rend son propre nom, donc la chaîne lue ici est la **composition** telle
 * quelle. Le reste de la garantie est structurelle (CSS additif, sélecteurs doubles,
 * cinq règles de base intouchées), vérifiée au diff et à l'œil en revue — jamais au
 * vert de jest.
 */

const CHAINE_BOITE_AVANT = 'boite'
const CHAINE_BOITE_EN_ERREUR_AVANT = 'boite boiteEnErreur'

function boiteDe(champ: HTMLElement): HTMLElement {
	const boite = champ.parentElement
	if (boite === null) {
		throw new Error('ChampMontant.test — le champ devrait toujours vivre dans sa boîte')
	}
	return boite
}

describe('ChampMontant — une seule boite, la meme pour les trois appelants', () => {
	it('className de la boite identique a avant, au repos et en erreur', () => {
		// Les deux littéraux ci-dessous sont la chaîne d'AVANT l'itération 1 de
		// `reglages`, relevée sur le code livré : `styles.boite` seul au repos,
		// `[styles.boite, styles.boiteEnErreur].join(' ')` en erreur.
		//
		// Une variante de style a été livrée puis RETIRÉE sur décision utilisatrice
		// (2026-08-20) : l'écran Réglages porte le même champ que les deux autres.
		// Ce test garde la propriété qui en découle — la primitive n'a qu'un seul
		// habillage, et toute classe conditionnelle qui reviendrait s'y glisser
		// ferait rougir cette ligne.
		const { rerender } = rendre({ messageErreur: null })
		expect(boiteDe(screen.getByLabelText(LIBELLE)).className).toBe(CHAINE_BOITE_AVANT)

		rerender(
			<>
				<label htmlFor={ID_CHAMP}>{LIBELLE}</label>
				<ChampMontant
					id={ID_CHAMP}
					value="0"
					onChange={() => {}}
					placeholder="28"
					messageErreur="Le prix doit être supérieur à 0"
				/>
			</>,
		)
		expect(boiteDe(screen.getByLabelText(LIBELLE)).className).toBe(CHAINE_BOITE_EN_ERREUR_AVANT)
	})

	it('classes du champ et du suffixe, et le suffixe euro, identiques a avant', () => {
		const { container } = rendre({ messageErreur: null })

		const champ = screen.getByLabelText(LIBELLE)
		expect(champ.className).toBe('saisie')
		const suffixe = container.querySelector('[aria-hidden="true"]')
		expect(suffixe?.className).toBe('suffixe')
		// Le défaut de la prop `suffixe` est le littéral d'avant, à l'octet près.
		expect(suffixe).toHaveTextContent('€')
	})
})

describe('ChampMontant — onValiderSortieChamp', () => {
	function rendreAvecVoisin(onValiderSortieChamp?: () => void) {
		return render(
			<>
				<label htmlFor={ID_CHAMP}>{LIBELLE}</label>
				{onValiderSortieChamp === undefined ? (
					<ChampMontant
						id={ID_CHAMP}
						value="9,4"
						onChange={() => {}}
						placeholder=""
						messageErreur={null}
					/>
				) : (
					<ChampMontant
						id={ID_CHAMP}
						value="9,4"
						onChange={() => {}}
						placeholder=""
						messageErreur={null}
						onValiderSortieChamp={onValiderSortieChamp}
					/>
				)}
				<button type="button">Voisin</button>
			</>,
		)
	}

	it('part au blur du champ, pas au blur d un voisin', () => {
		// La prop est câblée sur l'`<input>`, jamais sur le `<div>` de boîte (motif
		// `AjusteurPas.tsx` l.104) : un `onBlur` posé sur l'enveloppe supposerait « un
		// seul focusout ⇒ fin de saisie », c'est-à-dire la topologie de focus interne
		// de cette primitive. Le jour où elle gagnerait un second focalisable, une
		// saisie EN COURS partirait en commit, tous tests verts.
		const onValiderSortieChamp = jest.fn()
		rendreAvecVoisin(onValiderSortieChamp)

		fireEvent.blur(screen.getByRole('button', { name: 'Voisin' }))
		expect(onValiderSortieChamp).not.toHaveBeenCalled()

		fireEvent.blur(screen.getByLabelText(LIBELLE))
		expect(onValiderSortieChamp).toHaveBeenCalledTimes(1)
	})

	it('sans la prop, le blur ne leve pas et n appelle rien', () => {
		rendreAvecVoisin()

		expect(() => fireEvent.blur(screen.getByLabelText(LIBELLE))).not.toThrow()
	})
})
