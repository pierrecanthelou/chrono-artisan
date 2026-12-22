import fs from 'node:fs'
import path from 'node:path'

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import {
	ReferenceField,
	TEXTE_AUCUNE_PROPOSITION,
	type VarianteReferenceField,
} from '../components'

/**
 * Contrat propre de `ReferenceField`, primitive de `brain/` depuis l'itération 3
 * de `production` (promotion depuis `features/chronometre/`).
 *
 * Le composant n'avait jusqu'ici aucun test dédié : son comportement était couvert
 * indirectement par `EcranAccueil.test.tsx`, du côté du consommateur. Il a
 * désormais deux consommateurs dans deux features différentes, et son contrat doit
 * tenir sans qu'aucun des deux ne le prouve pour l'autre.
 *
 * Ce qui s'asserte ici : la table des variantes (une classe par membre, aucun
 * membre muet), la bordure active dérivée de la valeur `trim()`ée, le relais de
 * `Entrée` sans aucune garde de vide — c'est le point où le verrou anti-double-
 * soumission de l'appelant est la SEULE protection (KR-009, précédent BUG-009) —
 * et le nom accessible du champ.
 *
 * jsdom ne charge pas les modules CSS (`identity-obj-proxy`) : la dimension réelle
 * de chaque variante se relève dans le fichier CSS lu comme du texte, même motif
 * que `LigneBalayable.test.tsx`.
 */

const VARIANTES: readonly VarianteReferenceField[] = ['hero', 'formulaire']

function lireCss(): string {
	return fs
		.readFileSync(
			path.resolve(__dirname, '..', 'components', 'ReferenceField.module.css'),
			'utf8',
		)
		.replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('ReferenceField — variantes', () => {
	it('chaque variante pose sa propre classe de boite, aucune ne rend un champ sans classe', () => {
		// `identity-obj-proxy` rend la classe du module CSS sous son propre nom : ce
		// qui s'asserte est donc bien « la table associe un membre à une règle », pas
		// une valeur visuelle. Un membre ajouté à l'union sans son entrée dans
		// `CLASSES_VARIANTE` produirait ici une chaîne vide.
		for (const variant of VARIANTES) {
			const rendu = render(
				<ReferenceField
					id={`champ-${variant}`}
					variant={variant}
					value=""
					onChange={() => {}}
					placeholder="vache, mobile forêt…"
				/>,
			)
			const champ = screen.getByLabelText('Référence de la création')
			expect(champ.className.trim()).not.toBe('')
			rendu.unmount()
		}
	})

	it('chaque variante a sa regle dans le module CSS, avec sa hauteur et son rayon', () => {
		const css = lireCss()

		// Variante `hero` (Accueil) : 56 px, rayon d'aplat.
		const hero = /\.champHero\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
		expect(hero).toMatch(/height:\s*var\(--size-action\)/)
		expect(hero).toMatch(/border-radius:\s*var\(--radius-hero-field\)/)

		// Variante `formulaire` (écran « Nouvelle séance », canonique l.302) : 52 px,
		// rayon de champ. Deux variantes qui retomberaient sur la même boîte n'en
		// feraient qu'une, et la promotion n'aurait servi à rien.
		const formulaire = /\.champFormulaire\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
		expect(formulaire).toMatch(/min-height:\s*var\(--size-input\)/)
		expect(formulaire).toMatch(/border-radius:\s*var\(--radius-field\)/)
		expect(formulaire).not.toMatch(/var\(--radius-hero-field\)/)
	})
})

describe('ReferenceField — saisie', () => {
	it('la bordure active suit la valeur trimee, jamais la valeur brute', () => {
		// Des espaces seuls ne sont pas une saisie : le champ reste au repos, comme le
		// bouton de l'appelant reste bloqué (`referenceVide` y fait le même `trim()`).
		const { rerender } = render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="   "
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)
		const champ = screen.getByLabelText('Référence de la création')
		expect(champ.className).not.toMatch(/champActif/)

		rerender(
			<ReferenceField
				id="champ"
				variant="hero"
				value=" vache "
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)
		expect(champ.className).toMatch(/champActif/)
	})

	it('onChange rend la valeur brute de la frappe, jamais une valeur rognee', async () => {
		// Rogner ici volerait à l’artisane l'espace qu'elle vient de taper au milieu d'un
		// nom composé. Le `trim()` appartient au service, à l'écriture.
		const utilisateur = userEvent.setup()
		const onChange = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value=""
				onChange={onChange}
				placeholder="vache, mobile forêt…"
			/>,
		)

		await utilisateur.type(screen.getByLabelText('Référence de la création'), 'v')
		expect(onChange).toHaveBeenCalledWith('v')
	})

	it('Entree relaie onValiderEntree sans aucune garde de vide, et sans soumettre de formulaire', () => {
		// Le champ ne sait PAS si la saisie est valide : il relaie. C'est exactement
		// pourquoi l'appelant doit porter son propre verrou (KR-009) — un garde-fou
		// ajouté ici ferait croire à une protection que le chemin clavier n'a pas.
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value=""
				onChange={() => {}}
				onValiderEntree={onValiderEntree}
				placeholder="vache, mobile forêt…"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		const evenement = fireEvent.keyDown(champ, { key: 'Enter' })
		// `preventDefault()` : dans un `<form>`, Entrée déclencherait une soumission
		// native en plus du rappel, donc deux gestes pour une frappe.
		expect(evenement).toBe(false)
		expect(onValiderEntree).toHaveBeenCalledTimes(1)

		// Une autre touche ne déclenche rien.
		fireEvent.keyDown(champ, { key: 'a' })
		expect(onValiderEntree).toHaveBeenCalledTimes(1)
	})

	it('sans onValiderEntree, Entree ne leve pas', () => {
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="vache"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)
		expect(() =>
			fireEvent.keyDown(screen.getByLabelText('Référence de la création'), { key: 'Enter' }),
		).not.toThrow()
	})

	it('porte l id fourni, son placeholder, et coupe l autocompletion (aria-label par defaut)', () => {
		render(
			<ReferenceField
				id="reference-nouvelle-seance"
				variant="formulaire"
				value=""
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)
		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).toHaveAttribute('id', 'reference-nouvelle-seance')
		expect(champ).toHaveAttribute('placeholder', 'vache, mobile forêt…')
		// Un historique de saisie du navigateur masquerait la rangée de raccourcis,
		// qui est la vraie mémoire du produit (CA-CHR-4).
		expect(champ).toHaveAttribute('autocomplete', 'off')
	})
})

describe('ReferenceField — ariaLabel, ajoute a l iteration 1 de catalogue (KR-034)', () => {
	it('sans la prop, le nom accessible reste EXACTEMENT celui des trois appelants existants', () => {
		// Le littéral est le contrat des appelants d'avant `catalogue` : le changer
		// casserait leurs `getByLabelText` sans qu'aucune ligne de leur code ne bouge.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value=""
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)

		expect(screen.getByLabelText('Référence de la création')).toBeInTheDocument()
	})

	it('avec la prop, le nom accessible est remplace — jamais ajoute au defaut', () => {
		// Le quatrième appelant (champ « Nom de la création » de Modèle d'objet)
		// hériterait sinon d'un nom accessible faux : deux écrans, deux questions
		// différentes posées à l’artisane.
		render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value=""
				onChange={() => {}}
				placeholder="Vache"
				ariaLabel="Nom de la création"
			/>,
		)

		expect(screen.getByLabelText('Nom de la création')).toBeInTheDocument()
		expect(screen.queryByLabelText('Référence de la création')).not.toBeInTheDocument()
	})
})

describe('ReferenceField — messageErreur, ajoute a l iteration 1 de catalogue (CA-FRM-1)', () => {
	it('absent : DOM strictement inchange — ni attribut aria neuf, ni paragraphe', () => {
		// C'est l'assertion qui protège les trois appelants existants : la prop
		// s'ajoute au contrat sans rien changer à ce qu'ils rendent aujourd'hui.
		const { container } = render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="vache"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).not.toHaveAttribute('aria-invalid')
		expect(champ).not.toHaveAttribute('aria-describedby')
		expect(container.querySelector('p')).toBeNull()
		// Et la bordure « saisie en cours » reste posée : le repos, c'est le repos.
		expect(champ.className).toMatch(/champActif/)
	})

	it('null explicite : meme DOM qu absent', () => {
		const { container } = render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value="vache"
				onChange={() => {}}
				placeholder="Vache"
				messageErreur={null}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).not.toHaveAttribute('aria-invalid')
		expect(container.querySelector('p')).toBeNull()
	})

	it('non nul : aria-invalid, aria-describedby et le paragraphe relie, poses ensemble', () => {
		render(
			<ReferenceField
				id="nom-modele"
				variant="formulaire"
				value="vache"
				onChange={() => {}}
				placeholder="Vache"
				messageErreur="Ce nom existe déjà"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).toHaveAttribute('aria-invalid', 'true')
		// Identifiant DÉRIVÉ de celui du champ : l'appelant ne le transmet pas, donc
		// il ne peut pas le désynchroniser du paragraphe (§8 désaccord 3).
		expect(champ).toHaveAttribute('aria-describedby', 'nom-modele-erreur')
		const message = document.getElementById('nom-modele-erreur')
		expect(message?.tagName).toBe('P')
		expect(message).toHaveTextContent('Ce nom existe déjà')
	})

	it('en erreur, la bordure d alerte EXCLUT la bordure de saisie en cours', () => {
		// Deux classes de bordure en concurrence laisseraient l'ordre source du
		// module CSS décider laquelle gagne — et l'ordre source d'un module CSS
		// n'est pas un contrat.
		render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value="vache"
				onChange={() => {}}
				placeholder="Vache"
				messageErreur="Ce nom existe déjà"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ.className).toMatch(/champEnErreur/)
		expect(champ.className).not.toMatch(/champActif/)
	})

	it('revient au repos quand l erreur disparait — aucun residu', () => {
		const { container, rerender } = render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value="vache"
				onChange={() => {}}
				placeholder="Vache"
				messageErreur="Ce nom existe déjà"
			/>,
		)
		expect(container.querySelector('p')).not.toBeNull()

		rerender(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value="vache bleue"
				onChange={() => {}}
				placeholder="Vache"
				messageErreur={null}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).not.toHaveAttribute('aria-invalid')
		expect(champ).not.toHaveAttribute('aria-describedby')
		expect(container.querySelector('p')).toBeNull()
		expect(champ.className).toMatch(/champActif/)
	})

	it('la classe d erreur a sa regle dans le module CSS, distincte de la bordure active', () => {
		const css = lireCss()

		const erreur = /\.champEnErreur\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
		expect(erreur).toMatch(/border-color:\s*var\(--color-alert\)/)

		// Le message a la sienne aussi : jsdom ne charge pas les modules CSS, une
		// classe posée sans règle passerait sinon inaperçue.
		const message = /\.messageErreur\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
		expect(message).toMatch(/color:\s*var\(--color-ink\)/)
	})
})

/**
 * Menu d'autocomplétion — itération 1 d'`autocompletion-reference` (CA-CAT-4).
 *
 * Ce que ces tests prouvent est la **forme du contrat**, pas un écran : la primitive
 * ne filtre ni ne tronque (KR-043), son panneau vit hors du sous-arbre de l'appelant
 * (KR-060), et son absence est strictement invisible aux appelants qui ne la passent
 * pas (KR-034).
 *
 * Ce qu'ils NE prouvent pas, et qu'aucun test de ce dépôt ne prouvera : le clip réel
 * (le panneau sort-il de l'`overflow: hidden` de `CoquilleEcran` ?), l'empilement
 * réel (le dialogue passe-t-il devant ?) et la tenue en une hauteur clavier levé.
 * jsdom ne calcule aucune mise en page. Ces trois-là sont une porte humaine sur
 * téléphone, et le vert d'ici ne les coche jamais.
 */

const PROPOSITIONS = ['Ourson à bascule', 'Mouton', 'Vache']

/**
 * Ouvre le menu comme l’artisane l'ouvre : **par une frappe**.
 *
 * Le menu ne s'ouvre plus sur la présence d'une valeur mais sur l'événement `change`
 * — une valeur écrite par l'appelant (pastille de raccourci, valeur conservée au
 * retour de navigation) le laisse fermé. Chaque test qui a besoin d'un menu ouvert
 * passe donc par ici, ce qui le rapproche du chemin réel de l'utilisatrice.
 *
 * Le caractère ajouté est arbitraire, et il DIFFÈRE forcément de la valeur courante :
 * le suivi de valeur de React ne dispatche aucun `change` quand la valeur écrite est
 * celle que le nœud porte déjà, et le test serait alors vert sans avoir rien frappé.
 * La `value` de ces appelants étant fixe, React réécrit aussitôt la valeur contrôlée
 * — c'est l'événement qui compte ici, pas la valeur qu'il transporte.
 */
function frapperPourOuvrir(champ: HTMLElement): void {
	fireEvent.change(champ, { target: { value: `${(champ as HTMLInputElement).value}z` } })
}

describe('ReferenceField — menu ancre, forme du contrat (KR-055, KR-060)', () => {
	it('ne rend ni attribut list ni balise datalist, le listbox est le role ARIA de l app', () => {
		// KR-055 : un `datalist` natif est RE-FILTRÉ par le navigateur (en préfixe sur
		// WebKit), et jsdom ne le simule pas — le test serait vert et le menu vide sur
		// l'appareil de l’artisane. Le veto se vérifie structurellement, jamais par
		// intention.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)

		expect(champ.getAttribute('list')).toBeNull()
		expect(document.querySelector('datalist')).toBeNull()
		expect(screen.getByRole('listbox')).toBeInTheDocument()
		// Le pendant ARIA de l'attribut `list` refusé juste au-dessus : c'est lui qui
		// dit au lecteur d'écran que la liste SE RESSERRE à la frappe, au lieu de
		// proposer un catalogue fixe — le comportement même de CA-CAT-4.
		expect(champ).toHaveAttribute('aria-autocomplete', 'list')
	})

	it('le listbox est present dans le document et absent du sous arbre de l appelant', () => {
		// KR-060 : le panneau est monté par `createPortal` sur `document.body`. Un
		// nœud portalé n'est PAS dans le `container` rendu — asserter sur `container`
		// est justement le test qui rougirait à tort, et asserter sur `document` est
		// ce qui prouve le portail.
		const { container } = render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))

		expect(screen.getByRole('listbox')).toBeInTheDocument()
		expect(container.querySelector('[role="listbox"]')).toBeNull()
	})

	it('la primitive rend toutes les propositions recues sans en tronquer', () => {
		// KR-043 : le SEUL site de troncature du produit est l'argument `limite` de
		// `resserrerParSaisie`, chez l'appelant. Une primitive qui `slice` aurait fait
		// vivre la règle à deux endroits, dont un hors du périmètre du score de
		// mutation. Neuf propositions entrent, neuf options sortent, dans l'ordre reçu.
		const vivier = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf']
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="e"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={vivier}
			/>,
		)

		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))

		const options = screen.getAllByRole('option')
		expect(options).toHaveLength(vivier.length)
		expect(options.map((option) => option.textContent)).toEqual(vivier)
	})

	it('chaque option declare la hauteur de ligne minimale', () => {
		// CA-A11Y-2 / CA-LST-7 : jsdom ne charge pas les modules CSS, la hauteur se
		// relève donc dans le fichier lu comme du texte — la classe côté DOM, la règle
		// côté CSS. Une classe posée sans règle passerait sinon inaperçue.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)
		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))
		for (const option of screen.getAllByRole('option')) {
			expect(option.className).toMatch(/option/)
		}

		const regle = /\.option\s*\{([^}]*)\}/.exec(lireCss())?.[1] ?? ''
		expect(regle).toMatch(/height:\s*var\(--size-row-min\)/)
		// Jamais de retour à la ligne : il romprait les 56 px, donc le plancher.
		expect(regle).toMatch(/white-space:\s*nowrap/)
		expect(regle).toMatch(/text-overflow:\s*ellipsis/)
	})

	it('les ids du listbox et des options viennent de useId', () => {
		// KR-052 : deux champs peuvent être montés en même temps (un écran resté monté
		// sous une couche est le cas ordinaire ici). Des ids dérivés de la prop `id`
		// se collisionneraient, et `aria-activedescendant` désignerait l'option de
		// l'autre champ. On monte donc DEUX champs portant le MÊME `id` : seuls des
		// ids issus de `useId()` restent disjoints.
		render(
			<>
				<ReferenceField
					id="champ"
					variant="hero"
					value="ba"
					onChange={() => {}}
					placeholder="vache, mobile forêt…"
					propositions={PROPOSITIONS}
				/>
				<ReferenceField
					id="champ"
					variant="hero"
					value="ba"
					onChange={() => {}}
					placeholder="vache, mobile forêt…"
					propositions={PROPOSITIONS}
				/>
			</>,
		)

		for (const champ of screen.getAllByLabelText('Référence de la création')) {
			frapperPourOuvrir(champ)
		}

		const listes = screen.getAllByRole('listbox').map((liste) => liste.id)
		expect(listes).toHaveLength(2)
		expect(listes[0]).not.toBe(listes[1])
		for (const identifiant of listes) {
			expect(identifiant).not.toContain('champ')
		}

		const idsOptions = screen.getAllByRole('option').map((option) => option.id)
		expect(new Set(idsOptions).size).toBe(idsOptions.length)
	})
})

describe('ReferenceField — menu ancre, ouverture et fermeture (CA-CAT-4)', () => {
	it('champ vide : aucun listbox dans le document', () => {
		// Critère 2 du plan d'itération. La rangée de raccourcis est ce qui sert au
		// repos ; le menu, lui, n'appartient qu'à la frappe.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="   "
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		expect(screen.queryByRole('listbox')).toBeNull()
		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).toHaveAttribute('aria-expanded', 'false')

		// Et même APRÈS une frappe : des espaces seuls ne sont pas une saisie. La
		// `value` de cet appelant est fixe, donc le préambule pose le loquet sans
		// jamais rendre la valeur non vide — `nonVide` redevient la SEULE chose qui
		// tienne le menu fermé, ce qu'il était avant l'inversion du loquet et ce que
		// plus aucun test du dépôt ne vérifiait. Sans lui, effacer le champ après
		// avoir tapé laisserait un panneau de propositions ARBITRAIRES ouvert sur la
		// rangée de pastilles : `resserrerParSaisie` rend les premiers du vivier sur
		// une saisie vide, la clé vide étant contenue dans toute chaîne.
		frapperPourOuvrir(champ)
		expect(screen.queryByRole('listbox')).toBeNull()
		expect(champ).toHaveAttribute('aria-expanded', 'false')
	})

	it('une valeur ecrite par l appelant n ouvre pas le menu, seule la frappe l ouvre', () => {
		// Le menu s'ouvre sur un ÉVÉNEMENT, jamais sur un ÉTAT. La primitive ne peut
		// pas distinguer une valeur TAPÉE d'une valeur ÉCRITE par l'appelant : les
		// deux arrivent par la même prop. Sur l'Accueil, choisir un raccourci
		// (l'ancienne `ShortcutPill.onSelectionner`, retirée) écrivait la référence sans que le champ ait
		// jamais reçu le focus — un menu ouvert là-dessus recouvrirait la rangée de
		// pastilles (`fixed`, `--z-popover`) et ne pourrait même pas se refermer au
		// blur, faute de focus à perdre. Même cas au retour de navigation, où la
		// valeur saisie est conservée.
		const { rerender } = render(
			<ReferenceField
				id="reference-creation"
				variant="hero"
				value=""
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)
		expect(screen.queryByRole('listbox')).toBeNull()

		// L'appelant écrit la valeur — c'est exactement ce que fait un raccourci.
		rerender(
			<ReferenceField
				id="reference-creation"
				variant="hero"
				value="Ourson à bascule"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)
		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).toHaveValue('Ourson à bascule')
		expect(screen.queryByRole('listbox')).toBeNull()
		expect(champ).toHaveAttribute('aria-expanded', 'false')

		// Et la frappe, elle, ouvre : le menu n'est pas mort, il attend son événement.
		frapperPourOuvrir(champ)
		expect(screen.getByRole('listbox')).toBeInTheDocument()
		expect(champ).toHaveAttribute('aria-expanded', 'true')
	})

	it('zero proposition : pas de listbox, le message est rendu en role status', () => {
		// Critère 3. Le message vit HORS du listbox : pas de `role="option"`, pas de
		// hauteur de ligne, aucun gestionnaire — il ne doit pas peser comme une
		// proposition qu'on pourrait choisir. Et la saisie reste librement validable.
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="zzz"
				onChange={() => {}}
				onValiderEntree={onValiderEntree}
				placeholder="vache, mobile forêt…"
				propositions={[]}
				texteAucuneProposition={TEXTE_AUCUNE_PROPOSITION}
			/>,
		)

		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))

		expect(screen.queryByRole('listbox')).toBeNull()
		expect(screen.queryAllByRole('option')).toHaveLength(0)
		expect(screen.getByRole('status')).toHaveTextContent(
			'Aucune proposition pour cette saisie — tu peux continuer à la valider.',
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ).toHaveAttribute('aria-expanded', 'false')
		expect(champ).not.toHaveAttribute('aria-activedescendant')
		// Flèches inertes : pas même un `preventDefault()`, le curseur du champ garde
		// son comportement natif.
		expect(fireEvent.keyDown(champ, { key: 'ArrowDown' })).toBe(true)
		// Et Entrée valide comme avant (KR-057).
		fireEvent.keyDown(champ, { key: 'Enter' })
		expect(onValiderEntree).toHaveBeenCalledTimes(1)
	})

	it('sans texteAucuneProposition, zero proposition ferme le panneau au lieu de le vider', () => {
		// La primitive PUBLIE le littéral, elle ne le CHOISIT pas : c'est l'appelant
		// qui le passe. Sans lui, aucun panneau — jamais une boîte vide.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="zzz"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={[]}
			/>,
		)

		// Frappe bien émise : ce qui ferme le panneau est l'absence du texte, pas
		// l'absence de frappe — sans ce préambule le test serait vide de sens.
		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))

		expect(screen.queryByRole('listbox')).toBeNull()
		expect(screen.queryByRole('status')).toBeNull()
	})

	it('Echap ferme le menu sans vider la valeur', () => {
		// Critère 8. `preventDefault()` SEULEMENT si le menu était ouvert : Escape
		// garde son sens natif là où aucun menu ne le recouvre.
		const onChange = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={onChange}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)
		expect(screen.getByRole('listbox')).toBeInTheDocument()
		// La frappe d'ouverture a relayé son `onChange` : on repart de zéro pour que
		// l'assertion porte sur Escape SEUL, sans rien relâcher de ce qu'elle prouve.
		onChange.mockClear()

		expect(fireEvent.keyDown(champ, { key: 'Escape' })).toBe(false)
		expect(screen.queryByRole('listbox')).toBeNull()
		// La valeur n'est jamais vidée par la primitive : aucun `onChange` émis.
		expect(onChange).not.toHaveBeenCalled()
		expect(champ).toHaveValue('ba')
		// Menu déjà fermé : Escape redevient inerte.
		expect(fireEvent.keyDown(champ, { key: 'Escape' })).toBe(true)
	})

	it('taper ailleurs ferme le menu, le blur est le seul chemin de sortie au doigt', () => {
		// Depuis que le menu s'ouvre sur la frappe, le blur est la SEULE fermeture
		// disponible quand l’artisane touche autre chose à l'écran : le focus DOM ne quitte
		// jamais l'input, donc sur mobile ni Escape (pas de clavier physique) ni une
		// sélection (elle n'en veut aucune) ne sont là pour refermer. Le panneau est
		// `fixed` à `--z-popover` : resté ouvert, il recouvre précisément ce qu'elle
		// vise. Ce chemin de fermeture n'avait aucun test.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)
		expect(screen.getByRole('listbox')).toBeInTheDocument()

		fireEvent.blur(champ)
		expect(screen.queryByRole('listbox')).toBeNull()
		// Le blur ferme le menu, il n'annule pas la saisie.
		expect(champ).toHaveValue('ba')
	})

	it('la frappe suivante rouvre un menu congedie', () => {
		// Le loquet est un état d'INTERACTION, reposé à la frappe : sans cette
		// remontée, un Escape fermerait le menu pour de bon jusqu'au démontage.
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)
		expect(screen.getByRole('listbox')).toBeInTheDocument()

		fireEvent.keyDown(champ, { key: 'Escape' })
		expect(screen.queryByRole('listbox')).toBeNull()

		fireEvent.change(champ, { target: { value: 'bas' } })
		expect(screen.getByRole('listbox')).toBeInTheDocument()
	})
})

describe('ReferenceField — menu ancre, clavier et selection (CA-A11Y-3, KR-057, KR-009)', () => {
	it('Entree avec une option surlignee la valide et n appelle pas onValiderEntree', () => {
		// KR-057 : `handleKeyDown` interceptait déjà Entrée pour `onValiderEntree`.
		// L'interception du menu passe EN AMONT — sinon la frappe ferait les deux, et
		// L’artisane démarrerait une séance en croyant choisir une proposition.
		const onChange = jest.fn()
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={onChange}
				onValiderEntree={onValiderEntree}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)
		// La frappe d'ouverture a relayé son `onChange` : le compte qui suit doit être
		// celui de la SÉLECTION seule.
		onChange.mockClear()
		expect(champ).not.toHaveAttribute('aria-activedescendant')

		fireEvent.keyDown(champ, { key: 'ArrowDown' })
		const premiere = screen.getAllByRole('option')[0]
		expect(champ).toHaveAttribute('aria-activedescendant', premiere?.id)
		expect(premiere).toHaveAttribute('aria-selected', 'true')

		fireEvent.keyDown(champ, { key: 'Enter' })
		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith('Ourson à bascule')
		expect(onValiderEntree).not.toHaveBeenCalled()
		expect(screen.queryByRole('listbox')).toBeNull()
	})

	it('Entree sans option surlignee appelle onValiderEntree comme avant', () => {
		const onChange = jest.fn()
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={onChange}
				onValiderEntree={onValiderEntree}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		// Menu OUVERT, mais aucune option surlignée : c'est le cas que le libellé
		// annonce, et il ne se produit pas sur un menu resté fermé.
		frapperPourOuvrir(champ)
		expect(screen.getByRole('listbox')).toBeInTheDocument()
		onChange.mockClear()

		expect(fireEvent.keyDown(champ, { key: 'Enter' })).toBe(false)
		expect(onValiderEntree).toHaveBeenCalledTimes(1)
		expect(onChange).not.toHaveBeenCalled()
	})

	it('les fleches sont bornees sans bouclage, et moins un rend la main a la saisie', () => {
		// § 8 désaccord 11 : bornées, jamais cycliques. `-1` est le retour à la
		// saisie, et `aria-activedescendant` disparaît alors — cohérent avec « le
		// focus DOM ne quitte jamais l input ».
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={() => {}}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		frapperPourOuvrir(champ)
		for (let frappe = 0; frappe < PROPOSITIONS.length + 3; frappe += 1) {
			fireEvent.keyDown(champ, { key: 'ArrowDown' })
		}
		const options = screen.getAllByRole('option')
		expect(champ).toHaveAttribute('aria-activedescendant', options.at(-1)?.id)

		for (let frappe = 0; frappe < PROPOSITIONS.length; frappe += 1) {
			fireEvent.keyDown(champ, { key: 'ArrowUp' })
		}
		expect(champ).not.toHaveAttribute('aria-activedescendant')
		// Une remontée de plus ne boucle pas vers le bas de la liste.
		fireEvent.keyDown(champ, { key: 'ArrowUp' })
		expect(champ).not.toHaveAttribute('aria-activedescendant')
	})

	it('selectionner une option a la souris remplit le champ et ne demarre rien', async () => {
		// CA-CHR-3 / KR-009 : choisir une proposition REMPLIT le champ, un point.
		// Un démarrage déclenché ici contournerait le verrou anti-double-soumission de
		// l'appelant, qui est la seule protection du chemin clavier.
		const utilisateur = userEvent.setup()
		const onChange = jest.fn()
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="hero"
				value="ba"
				onChange={onChange}
				onValiderEntree={onValiderEntree}
				placeholder="vache, mobile forêt…"
				propositions={PROPOSITIONS}
			/>,
		)

		frapperPourOuvrir(screen.getByLabelText('Référence de la création'))
		// La frappe d'ouverture a relayé son `onChange` : le compte qui suit est celui
		// de la SÉLECTION seule.
		onChange.mockClear()

		// Sélection par RANG et non par nom accessible : la sous-chaîne
		// correspondante est rendue en `<strong>`, et le calcul de nom accessible de
		// `dom-accessibility-api` recompose alors le libellé fragment par fragment.
		// C'est le TEXTE de l'option qui fait foi ici, et il est asserté juste avant
		// le clic.
		const premiere = screen.getAllByRole('option')[0]
		expect(premiere).toHaveTextContent('Ourson à bascule')
		await utilisateur.click(premiere as HTMLElement)

		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onChange).toHaveBeenCalledWith('Ourson à bascule')
		expect(onValiderEntree).not.toHaveBeenCalled()
		// Le `mousedown` est neutralisé : le champ n'a pas perdu le focus avant le
		// clic, sinon le panneau se serait démonté et le clic n'aurait plus eu de
		// cible.
		expect(screen.queryByRole('listbox')).toBeNull()
	})
})

describe('ReferenceField — propositions absente : DOM strictement inchange (KR-034)', () => {
	it('propositions absent : le DOM du champ reste strictement celui d avant', () => {
		// Critère 7, rebasé à l'it2 sur les DEUX appelants qui ne passent pas
		// `propositions` — catalogue/EcranModele et creneaux/EcranFormulaireCreneau.
		// FormulaireCreation (it1) et EcranNouvelleSeance (it2) en passent désormais
		// une : ce ne sont plus eux que cette assertion protège. Les deux restants
		// n'ont pas bougé d'une ligne, leur rendu ne doit pas bouger d'un attribut.
		// On épingle la LISTE des attributs, pas seulement l'absence de ceux qu'on
		// vient d'ajouter — un attribut de plus, quel qu'il soit, change le contrat.
		const { container } = render(
			<ReferenceField
				id="reference-creation"
				variant="hero"
				value="vache"
				onChange={() => {}}
				onValiderEntree={() => {}}
				placeholder="vache, mobile forêt…"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(champ.getAttributeNames().sort()).toEqual([
			'aria-label',
			'autocomplete',
			'class',
			'id',
			'placeholder',
			'type',
			'value',
		])
		for (const attribut of [
			'role',
			'aria-expanded',
			'aria-controls',
			'aria-activedescendant',
		]) {
			expect(champ).not.toHaveAttribute(attribut)
		}

		// Aucun nœud de portail : ni dans le sous-arbre de l'appelant, ni ailleurs
		// dans le document.
		expect(container.querySelectorAll('*')).toHaveLength(1)
		expect(document.querySelectorAll('[role="listbox"], [role="status"]')).toHaveLength(0)
	})

	it('propositions absent : Entree garde exactement le chemin d avant', () => {
		// Le chemin clavier des deux appelants sans `propositions` est reconduit mot
		// pour mot : Entrée relaie, et rien d autre n est intercepté.
		const onValiderEntree = jest.fn()
		render(
			<ReferenceField
				id="champ"
				variant="formulaire"
				value="vache"
				onChange={() => {}}
				onValiderEntree={onValiderEntree}
				placeholder="Vache"
			/>,
		)

		const champ = screen.getByLabelText('Référence de la création')
		expect(fireEvent.keyDown(champ, { key: 'Enter' })).toBe(false)
		expect(onValiderEntree).toHaveBeenCalledTimes(1)
		// Ni Escape ni les flèches ne sont interceptées quand la prop est absente.
		expect(fireEvent.keyDown(champ, { key: 'Escape' })).toBe(true)
		expect(fireEvent.keyDown(champ, { key: 'ArrowDown' })).toBe(true)
	})
})
