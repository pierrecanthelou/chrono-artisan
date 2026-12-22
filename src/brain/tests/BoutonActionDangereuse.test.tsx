import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fs from 'node:fs'
import path from 'node:path'

import {
	BoutonActionDangereuse,
	type ProprietesBoutonActionDangereuse,
} from '../components/BoutonActionDangereuse'
import { LIBELLE_ANNULER } from '../components/DialogueConfirmation'

/**
 * Contrat de `brain/components/BoutonActionDangereuse` — la coquille
 * bouton + confirmation + verrou promue depuis `features/cloture` à l'itération 3
 * de `catalogue` (lot 1bis). Ce qui se prouve ici est la forme du contrat
 * lui-même : l'ordre des effets (rien n'est écrit avant confirmation, rien n'est
 * annoncé avant résolution), le verrou anti-double-soumission (KR-009) et son
 * **périmètre par instance**, et le fait que tous les textes viennent de
 * l'appelant.
 *
 * Le parcours de feature, lui, se prouve chez ses deux consommateurs
 * (`BlocActionsSeance.test.tsx`, `FicheModele.test.tsx`).
 *
 * Deux instruments, comme pour `DialogueConfirmation` : le rendu pour le
 * comportement (jsdom ne charge aucun CSS), le texte du module CSS pour les
 * couleurs.
 */

const LIBELLE = 'Archiver'
const TITRE = 'Archiver cette séance ?'
const CORPS = '« vache » disparaît de la liste mais reste comptée dans les rapports.'
const CTA = 'Archiver'

function IconeFactice() {
	return <svg data-testid="icone-appelant" viewBox="0 0 24 24" aria-hidden="true" />
}

const PROPRIETES: ProprietesBoutonActionDangereuse = {
	libelle: LIBELLE,
	icone: <IconeFactice />,
	ton: 'primaire',
	titreDialogue: TITRE,
	corpsDialogue: CORPS,
	libelleConfirmer: CTA,
	onConfirmer: async () => {},
	onResolu: () => {},
}

function rendre(surcharges: Partial<ProprietesBoutonActionDangereuse> = {}) {
	return render(<BoutonActionDangereuse {...PROPRIETES} {...surcharges} />)
}

/** Ouvre le dialogue par un vrai clic utilisateur et le rend. */
async function ouvrirDialogue(utilisateur: ReturnType<typeof userEvent.setup>) {
	await utilisateur.click(screen.getByRole('button', { name: LIBELLE }))
	return screen.findByRole('dialog')
}

describe('BoutonActionDangereuse -- rendu et textes injectes', () => {
	it('le bouton porte le libelle de l appelant, aucun dialogue avant le clic', () => {
		rendre()

		expect(screen.getByRole('button', { name: LIBELLE })).toBeInTheDocument()
		// L'ouverture est possédée par la primitive : fermée, elle ne rend rien du
		// dialogue — pas de titre caché, pas de bouton de confirmation atteignable.
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(screen.queryByText(TITRE)).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: LIBELLE_ANNULER })).not.toBeInTheDocument()
	})

	it('le dialogue ouvert n affiche QUE les textes recus en props, plus Annuler', async () => {
		const utilisateur = userEvent.setup()
		rendre()

		const dialogue = await ouvrirDialogue(utilisateur)

		expect(dialogue).toHaveAccessibleName(TITRE)
		expect(dialogue).toHaveAccessibleDescription(CORPS)
		// Aucun texte en dur dans la primitive : les deux seuls boutons du dialogue
		// sont le libellé de confirmation reçu et « Annuler », qui appartient au
		// contrat de `DialogueConfirmation` (texte de produit figé, jamais une prop).
		expect(
			within(dialogue)
				.getAllByRole('button')
				.map((bouton) => bouton.textContent),
		).toEqual([CTA, LIBELLE_ANNULER])
	})

	it('l icone est celle de l appelant — la primitive n en dessine aucune', () => {
		const { container, rerender } = rendre()

		expect(screen.getByTestId('icone-appelant')).toBeInTheDocument()
		expect(container.querySelectorAll('svg')).toHaveLength(1)

		rerender(<BoutonActionDangereuse {...PROPRIETES} icone={null} />)

		// Sans icône, le bouton reste un bouton et garde son nom accessible : le
		// libellé porte le sens à lui seul, l'icône est un ornement.
		expect(container.querySelectorAll('svg')).toHaveLength(0)
		expect(screen.getByRole('button', { name: LIBELLE })).toBeInTheDocument()
	})
})

describe('BoutonActionDangereuse -- onConfirmer seulement apres confirmation dans le dialogue', () => {
	it('le clic sur le bouton ouvre le dialogue et n ecrit rien', async () => {
		const utilisateur = userEvent.setup()
		const onConfirmer = jest.fn(async () => {})
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		await ouvrirDialogue(utilisateur)

		// La garantie même de la confirmation : le clic qui ouvre n'écrit jamais.
		expect(onConfirmer).not.toHaveBeenCalled()
		expect(onResolu).not.toHaveBeenCalled()
	})

	it('Annuler ferme le dialogue sans appeler onConfirmer ni onResolu', async () => {
		const utilisateur = userEvent.setup()
		const onConfirmer = jest.fn(async () => {})
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		await ouvrirDialogue(utilisateur)
		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_ANNULER }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(onConfirmer).not.toHaveBeenCalled()
		expect(onResolu).not.toHaveBeenCalled()
		// Le bouton reste disponible : annuler n'est pas un cul-de-sac.
		expect(screen.getByRole('button', { name: LIBELLE })).toBeInTheDocument()
	})

	it('confirmer appelle onConfirmer une fois, puis onResolu APRES resolution, dialogue ferme', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const onConfirmer = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		const dialogue = await ouvrirDialogue(utilisateur)
		await utilisateur.click(within(dialogue).getByRole('button', { name: CTA }))

		expect(onConfirmer).toHaveBeenCalledTimes(1)
		// Écriture en vol : rien n'est annoncé, et le dialogue ne se ferme pas —
		// « le dialogue ne se ferme qu'après résolution » (catalogue-it3.plan.md §3,
		// état « soumission en vol »).
		expect(onResolu).not.toHaveBeenCalled()
		expect(screen.getByRole('dialog')).toBeInTheDocument()

		resoudre?.()

		await waitFor(() => expect(onResolu).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(onConfirmer).toHaveBeenCalledTimes(1)
	})

	it('onConfirmer rejete : dialogue ferme, onResolu JAMAIS appele', async () => {
		const utilisateur = userEvent.setup()
		const onConfirmer = jest.fn(async () => {
			throw new Error('ecriture refusee')
		})
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		const dialogue = await ouvrirDialogue(utilisateur)
		await utilisateur.click(within(dialogue).getByRole('button', { name: CTA }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		// Rien n'a été écrit : il n'y a rien à annoncer, et surtout aucune
		// navigation à déclencher chez l'appelant.
		expect(onResolu).not.toHaveBeenCalled()
	})
})

describe('BoutonActionDangereuse -- verrou anti-double-soumission (KR-009)', () => {
	it('deux clics rapides sur Confirmer ne declenchent qu un seul appel', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const onConfirmer = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		const dialogue = await ouvrirDialogue(utilisateur)
		const boutonConfirmer = within(dialogue).getByRole('button', { name: CTA })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que BlocActionsSeance.test.tsx / FormulaireSeance.test.tsx).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(onConfirmer).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onResolu).toHaveBeenCalledTimes(1))
		expect(onConfirmer).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('une confirmation en vol ignore Annuler — l ecriture va aboutir quoi qu il arrive', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const onConfirmer = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudre = resolve
				}),
		)
		const onResolu = jest.fn()
		rendre({ onConfirmer, onResolu })

		const dialogue = await ouvrirDialogue(utilisateur)
		fireEvent.click(within(dialogue).getByRole('button', { name: CTA }))
		fireEvent.click(within(dialogue).getByRole('button', { name: LIBELLE_ANNULER }))

		// Fermer le dialogue ici mentirait : l'écriture est partie et aboutira.
		expect(screen.getByRole('dialog')).toBeInTheDocument()

		resoudre?.()
		await waitFor(() => expect(onResolu).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})

	it('le verrou est PAR INSTANCE : une ecriture en vol sur l une laisse l autre entierement disponible', async () => {
		let resoudreA: (() => void) | undefined
		const onConfirmerA = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					resoudreA = resolve
				}),
		)
		const onConfirmerB = jest.fn(async () => {})
		const onResoluB = jest.fn()

		render(
			<>
				<BoutonActionDangereuse
					{...PROPRIETES}
					libelle="Action A"
					libelleConfirmer="Confirmer A"
					onConfirmer={onConfirmerA}
					onResolu={() => {}}
				/>
				<BoutonActionDangereuse
					{...PROPRIETES}
					libelle="Action B"
					libelleConfirmer="Confirmer B"
					onConfirmer={onConfirmerB}
					onResolu={onResoluB}
				/>
			</>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Action A' }))
		fireEvent.click(await screen.findByRole('button', { name: 'Confirmer A' }))
		expect(onConfirmerA).toHaveBeenCalledTimes(1)

		// A tient son verrou. `fireEvent` et `hidden: true` plutôt que `userEvent` :
		// le dialogue de A est modal, Radix `aria-hidden` le reste du document et y
		// coupe les évènements de pointeur. Ce que ce test mesure est une propriété
		// de la PRIMITIVE — un verrou par instance, jamais un verrou de module —
		// et non un geste que l'écran appelant autorise : chez `BlocActionsSeance`,
		// la modalité rend justement ce chemin inatteignable (delta assumé du lot,
		// catalogue-it3.plan.md §5 lot 1bis).
		fireEvent.click(screen.getByRole('button', { name: 'Action B', hidden: true }))
		fireEvent.click(await screen.findByRole('button', { name: 'Confirmer B', hidden: true }))

		await waitFor(() => expect(onResoluB).toHaveBeenCalledTimes(1))
		expect(onConfirmerB).toHaveBeenCalledTimes(1)
		// L'écriture de A n'a pas été emportée par celle de B, et réciproquement.
		expect(onConfirmerA).toHaveBeenCalledTimes(1)

		// Libère A : sans ça, sa fermeture de dialogue tomberait après la fin du
		// test, hors de tout `act` — une mise à jour d'état sur un arbre démonté,
		// que React signale et qu'aucune assertion ne couvre.
		await act(async () => {
			resoudreA?.()
		})
		expect(screen.queryAllByRole('dialog', { hidden: true })).toHaveLength(0)
	})
})

/**
 * Lien entre `ton` et les tokens — même dispositif que
 * `DialogueConfirmation.test.tsx` : le rendu dit quelle classe est posée, le
 * module CSS dit quelle couleur cette classe porte. Asserter la classe seule
 * laisserait passer un token faux ; asserter le CSS seul laisserait passer une
 * classe jamais posée.
 *
 * Ici, ces assertions font en plus office de preuve de non-régression visuelle de
 * la promotion : les deux règles viennent, à la valeur près, de
 * `features/cloture/BlocActionsSeance.module.css` (`.archiver`/`.supprimer`).
 */
const CSS_MODULE = fs
	.readFileSync(
		path.join(__dirname, '..', 'components', 'BoutonActionDangereuse.module.css'),
		'utf8',
	)
	// Les commentaires ne peignent rien — et ils nomment justement les tokens.
	.replace(/\/\*[\s\S]*?\*\//g, '')

/** Toutes les paires « liste de sélecteurs / corps » du module, dans l'ordre. */
const BLOCS = [...CSS_MODULE.matchAll(/([^{}]+)\{([^{}]*)\}/g)]

/** Corps de TOUTES les règles qui nomment cette classe, concaténés. */
function regle(classe: string): string {
	const nomme = new RegExp(`\\.${classe}(?![\\w-])`)
	const corps = BLOCS.filter(([, selecteurs]) => nomme.test(selecteurs ?? '')).map(
		([, , contenu]) => contenu ?? '',
	)
	if (corps.length === 0) {
		throw new Error(`classe .${classe} absente de BoutonActionDangereuse.module.css`)
	}
	return corps.join('\n')
}

describe('BoutonActionDangereuse -- le ton pilote le bouton ET son dialogue, par token', () => {
	it('ton primaire — contour vert doux, dialogue en ton primaire (reversible)', async () => {
		const utilisateur = userEvent.setup()
		rendre({ ton: 'primaire' })

		const bouton = screen.getByRole('button', { name: LIBELLE })
		expect(bouton).toHaveClass('bouton', 'tonPrimaire')
		// --color-primary, pas --color-border : retour utilisateur 2026-08-16,
		// aligne le bouton de ligne sur le CTA déjà vert de son propre dialogue
		// (.confirmerPrimaire ci-dessous). Ratio épinglé par tokens.garde.test.ts.
		expect(regle('tonPrimaire')).toMatch(/border:\s*1px solid var\(--color-primary\)/)
		expect(regle('tonPrimaire')).toMatch(/color:\s*var\(--color-primary\)/)

		// Le ton ne se sépare jamais entre le bouton et sa confirmation : c'est ce
		// qui interdit d'annoncer une chose et d'en colorer une autre.
		const dialogue = await ouvrirDialogue(utilisateur)
		expect(within(dialogue).getByText(TITRE)).toHaveClass('titrePrimaire')
		expect(within(dialogue).getByRole('button', { name: CTA })).toHaveClass('confirmerPrimaire')
	})

	it('ton destructif — contour --color-alert-strong, dialogue en ton destructif (KR-020)', async () => {
		const utilisateur = userEvent.setup()
		rendre({ ton: 'destructif' })

		const bouton = screen.getByRole('button', { name: LIBELLE })
		expect(bouton).toHaveClass('bouton', 'tonDestructif')
		// Jamais `--color-alert` brut : 3,31:1 sur `--color-surface`, sous le
		// plancher 4,5:1 de CA-A11Y-1. Le ratio lui-même est épinglé par
		// tokens.garde.test.ts, qui ne sait pas quelle classe le porte — d'où cette
		// moitié-ci.
		expect(regle('tonDestructif')).toMatch(/border:\s*1px solid var\(--color-alert-strong\)/)
		expect(regle('tonDestructif')).toMatch(/color:\s*var\(--color-alert-strong\)/)
		expect(regle('tonDestructif')).not.toMatch(/var\(--color-alert\)/)

		const dialogue = await ouvrirDialogue(utilisateur)
		expect(within(dialogue).getByText(TITRE)).toHaveClass('titreDestructif')
		expect(within(dialogue).getByRole('button', { name: CTA })).toHaveClass(
			'confirmerDestructif',
		)
	})

	it('la cible tactile tient le plancher de 44px et le rayon du champ', () => {
		// `--size-input` vaut 52px (§ 9 du doc de critères), au-dessus du plancher
		// `--size-touch-min` de CA-A11Y-1 : la promotion ne l'a pas rétréci.
		expect(regle('bouton')).toMatch(/min-height:\s*var\(--size-input\)/)
		expect(regle('bouton')).toMatch(/border-radius:\s*var\(--radius-field\)/)
		expect(regle('bouton')).toMatch(/width:\s*100%/)
	})
})
