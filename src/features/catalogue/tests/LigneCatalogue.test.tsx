import fs from 'node:fs'
import path from 'node:path'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Modele } from '../../../brain/ModeleService'
import { LigneCatalogue } from '../components/LigneCatalogue'

/**
 * Tests de composant de `LigneCatalogue`, itération 3 de `catalogue`
 * (`.claude/raffinage/catalogue-it3.plan.md` §3/§5 lot 2, §7, CA-CAT-5) :
 * activation au clic et au clavier (Entrée/Espace), retrait de `disabled`,
 * `:focus-visible` — même patron que `production/LigneSeance.test.tsx`
 * (CA-LST-2). Fichier ajouté au lot 2 en complétion mécanique d'une omission
 * de la liste (le plan §7 nomme ce fichier, la liste du lot ne le cite pas —
 * même précédent que `src/tests/App.test.tsx` en it2, `specification.json`
 * → `implementation.iterations_log[1].deviations_from_plan`).
 *
 * **Étendu itération 8** (`.claude/raffinage/catalogue-it8.plan.md` §3/§5/§7,
 * CA-CAT-8) : la racine devient un `<div>` conteneur de DEUX `<button>`
 * frères — `.boutonOuvrir` (nom + prix, reprend le rôle de l'ancien
 * `<button>` racine) et `.boutonDemarrer` (icône seule, `aria-label`). Les
 * requêtes `getByRole('button', { name: /Vache/ })` ANCRÉES en `/^Vache/`
 * (le nom accessible de `.boutonDemarrer` — « Démarrer Vache » — matcherait
 * sinon aussi) ; les deux assertions CSS qui portaient sur `.ligne`
 * (`cursor:pointer`, `:focus-visible`) redirigées vers `.boutonOuvrir`, les
 * deux règles ayant quitté `.ligne`. La sentinelle négative posée par it7
 * (« ne porte aucun contrôle Demarrer ») est ICI RETOURNÉE en assertion
 * positive — procédure rouge/verte tracée dans `.claude/raffinage/
 * catalogue-it8.revue.md`.
 */

function creerModele(partiel?: Partial<Modele>): Modele {
	return {
		id: 'm1',
		libelle: 'Vache',
		prixUnitaire: 28,
		prixMajLe: 0,
		creeLe: 0,
		archiveLe: null,
		...partiel,
	}
}

describe('LigneCatalogue', () => {
	it('affiche le nom et le prix formate', () => {
		render(
			<LigneCatalogue modele={creerModele()} onOuvrir={jest.fn()} onDemarrer={jest.fn()} />,
		)

		expect(screen.getByText('Vache')).toBeInTheDocument()
		expect(screen.getByText('28,00 €')).toBeInTheDocument()
	})

	it('n est plus disabled, cursor:pointer declare sur boutonOuvrir (catalogue-it3, retrait BUG-047 ; redirige it8)', () => {
		render(
			<LigneCatalogue modele={creerModele()} onOuvrir={jest.fn()} onDemarrer={jest.fn()} />,
		)

		const bouton = screen.getByRole('button', { name: /^Vache/ })
		expect(bouton).not.toBeDisabled()
		expect(bouton).not.toHaveAttribute('disabled')

		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneCatalogue.module.css'),
			'utf8',
		)
		const blocBoutonOuvrir = /\.boutonOuvrir\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocBoutonOuvrir).toMatch(/cursor:\s*pointer\s*;/)
		expect(blocBoutonOuvrir).toMatch(/align-self:\s*stretch\s*;/)
		// Le retrait gauche vit dans le BOUTON, pas dans .ligne : sinon la bande de
		// 14 px a gauche de la carte est morte au doigt (revue de PR it8). Le retrait
		// droit reste sur .ligne, non plus comme marge de securite contre un
		// Demarrer -- il n y en a plus depuis le 2026-08-22 -- mais par symetrie :
		// le prix se tient a 14 px du bord comme le nom.
		expect(blocBoutonOuvrir).toMatch(/padding:\s*0 0 0 var\(--gap-14\)\s*;/)
	})

	/*
	 * Contre-test des assertions de chaine CSS ci-dessus — mitigation de BUG-066,
	 * meme patron qu'EcranModele.test.tsx. Un vert obtenu par une regex qui ne
	 * matcherait jamais rien ne prouve rien ; le `?? ''` couvre la disparition du
	 * bloc, pas une regex ecrite de travers.
	 */
	it('le detecteur de chaines CSS mord vraiment', () => {
		expect(/align-self:\s*stretch\s*;/.test('.boutonOuvrir { cursor: pointer; }')).toBe(false)
		expect(/cursor:\s*pointer\s*;/.test('.boutonOuvrir { align-self: stretch; }')).toBe(false)
		expect(/padding:\s*0 0 0 var\(--gap-14\)\s*;/.test('.boutonOuvrir { padding: 0; }')).toBe(
			false,
		)
	})

	/*
	 * ATTENTION, ce test epingle du CSS devenu MORT. Depuis le 2026-08-22 la
	 * ligne ne rend plus qu un bouton : `.boutonDemarrer` n apparait dans aucun
	 * DOM, mais la classe reste au module (les classes inutilisees d un module
	 * CSS ne sont pas elaguees, ~26 lignes partent quand meme au bundle).
	 *
	 * L assertion est CONSERVEE volontairement, pas par oubli : la retirer
	 * maintenant sortirait du retrait minimal demande. Elle doit partir DANS LE
	 * MEME GESTE que la classe, au nettoyage reporte -- c est ecrit dans
	 * `open_questions` de la spec `catalogue`, pour qu un agent de nettoyage ne
	 * tombe pas sur un test rouge sans savoir s il a le droit de le defaire.
	 */
	it('anneau --color-primary sur boutonOuvrir et sur boutonDemarrer (classe morte, conservee), jamais sur .ligne (CA-A11Y-4)', () => {
		const css = fs.readFileSync(
			path.resolve(__dirname, '..', 'components', 'LigneCatalogue.module.css'),
			'utf8',
		)
		expect(css).toMatch(
			/\.boutonOuvrir:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-primary\)/,
		)
		expect(css).toMatch(
			/\.boutonDemarrer:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-primary\)/,
		)
		expect(css).not.toMatch(/\.ligne:focus-visible/)
	})

	it('clic sur la zone nom/prix appelle onOuvrir avec l id du modele (CA-CAT-5)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneCatalogue
				modele={creerModele({ id: 'm7' })}
				onOuvrir={onOuvrir}
				onDemarrer={jest.fn()}
			/>,
		)

		await utilisateur.click(screen.getByRole('button', { name: /^Vache/ }))

		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('m7')
	})

	it('Entree sur la zone nom/prix focus appelle onOuvrir (CA-CAT-5, critere 7)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneCatalogue
				modele={creerModele({ id: 'm7' })}
				onOuvrir={onOuvrir}
				onDemarrer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', { name: /^Vache/ })
		bouton.focus()
		expect(bouton).toHaveFocus()

		await utilisateur.keyboard('{Enter}')
		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('m7')
	})

	it('Espace sur la zone nom/prix focus appelle onOuvrir (CA-CAT-5, critere 7)', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrir = jest.fn()
		render(
			<LigneCatalogue
				modele={creerModele({ id: 'm7' })}
				onOuvrir={onOuvrir}
				onDemarrer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', { name: /^Vache/ })
		bouton.focus()
		expect(bouton).toHaveFocus()

		await utilisateur.keyboard(' ')
		expect(onOuvrir).toHaveBeenCalledTimes(1)
		expect(onOuvrir).toHaveBeenCalledWith('m7')
	})

	/**
	 * SENTINELLE NEGATIVE, posee le 2026-08-22 sur arbitrage de l utilisatrice :
	 * demarrer une seance depuis une LIGNE de liste ne lui convient pas. Le
	 * geste reste sur la FICHE du modele (`EcranModele`), teste la-bas.
	 *
	 * Elle remplace les quatre tests positifs d it8 (nom accessible, separation
	 * des cibles, clavier, ordre de tabulation), qui epinglaient un bouton qui
	 * n existe plus. Ce n est PAS une couverture perdue : c est la meme
	 * sentinelle qu it7 portait avant it8, remise a l endroit. Elle interroge le
	 * DOCUMENT et compte les boutons, de sorte qu un bouton reintroduit sous un
	 * autre libelle la ferait rougir aussi.
	 *
	 * `onDemarrer` est encore passee ici parce que la prop existe toujours,
	 * inerte : le nettoyage du cablage est REPORTE (voir `open_questions` de la
	 * spec). Le `not.toHaveBeenCalled()` verrouille precisement ca -- la ligne
	 * ne doit appeler ce callback par AUCUN chemin, pas meme un clic sur la
	 * zone nom/prix.
	 */
	it('la ligne ne porte plus aucun controle Demarrer, et n appelle jamais onDemarrer', async () => {
		const utilisateur = userEvent.setup()
		const onDemarrer = jest.fn()
		render(
			<LigneCatalogue modele={creerModele()} onOuvrir={jest.fn()} onDemarrer={onDemarrer} />,
		)

		expect(screen.queryByRole('button', { name: /Démarrer/ })).toBeNull()

		// `getAllByRole` puis `getByRole` : le compte d abord (un bouton
		// reintroduit sous un autre libelle rougirait ici, pas seulement un
		// bouton nomme « Demarrer »), le seul survivant ensuite.
		expect(screen.getAllByRole('button')).toHaveLength(1)
		const boutonOuvrir = screen.getByRole('button', { name: /^Vache/ })

		await utilisateur.click(boutonOuvrir)
		expect(onDemarrer).not.toHaveBeenCalled()
	})
})
