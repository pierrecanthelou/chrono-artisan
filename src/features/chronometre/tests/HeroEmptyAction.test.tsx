import fs from 'node:fs'
import path from 'node:path'

import { fireEvent, render, screen } from '@testing-library/react'

import { HeroEmptyAction } from '../components/HeroEmptyAction'

/**
 * Tests de composant de `HeroEmptyAction`.
 *
 * Itération 2 (.claude/raffinage/chronometre-it2.plan.md §7) : trois tests
 * nommés pour les états `bloque`/`pret`/`enCours` — la référence et son
 * `trim()` n'entrent jamais ici, le composant ne connaît que `accroche`,
 * `libelle`, `etat`, `tone`, `icone` et `onDemarrer`, tels que figés par la
 * signature.
 *
 * Itération 5 (.claude/raffinage/chronometre-it5.plan.md §3/§7) : `tone`
 * (`'primary'|'gold-active'`) et `icone` (`'play'|'stop'`) rejoignent la
 * signature, et un 4e état `autreActif` apparaît — Autre en cours, sans séance
 * active. `bloque`/`pret`/`enCours` gardent `tone="primary"`/`icone="play"`
 * dans tous les tests hérités : rien ne change dans leur rendu.
 */

const ACCROCHE = 'Chaque création commence par une séance.'
const LIBELLE_BLOQUE = 'Choisis un nom de création'
const LIBELLE_PRET = 'Démarrer'
const ACCROCHE_AUTRE = "Le temps qui n'est pas de la fabrication."
const LIBELLE_ARRETER_AUTRE = 'Arrêter « Autre »'

describe('HeroEmptyAction', () => {
	it('rend les trois etats avec les tokens attendus', () => {
		const { rerender } = render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonBloque = screen.getByRole('button')
		expect(boutonBloque).toHaveClass('aplat', 'aplatVide')
		expect(boutonBloque).not.toHaveClass('aplatActif')
		expect(boutonBloque).toHaveAttribute('aria-disabled', 'true')
		expect(boutonBloque).not.toHaveAttribute('aria-busy')
		// Pastille pulsée (it10) : jamais hors `autreActif` — rien ne tourne ici.
		expect(boutonBloque.querySelector('.pastille')).toBeNull()

		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonPret = screen.getByRole('button')
		expect(boutonPret).toHaveClass('aplat', 'aplatActif')
		expect(boutonPret).not.toHaveClass('aplatVide')
		expect(boutonPret).not.toHaveAttribute('aria-disabled')
		expect(boutonPret).not.toHaveAttribute('aria-busy')
		expect(boutonPret.querySelector('.pastille')).toBeNull()

		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="enCours"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonEnCours = screen.getByRole('button')
		// Rendu visuellement identique à `pret` — mêmes classes de fond/texte.
		expect(boutonEnCours).toHaveClass('aplat', 'aplatActif')
		expect(boutonEnCours).not.toHaveClass('aplatVide')
		expect(boutonEnCours).toHaveAttribute('aria-disabled', 'true')
		expect(boutonEnCours).toHaveAttribute('aria-busy', 'true')
		// `enCours` ne représente qu'une garde de double-soumission, jamais un
		// chronomètre réellement actif — pas de pastille non plus.
		expect(boutonEnCours.querySelector('.pastille')).toBeNull()
	})

	it('le nom accessible est compose (accroche + libelle) pour bloque/pret/enCours', () => {
		const { rerender } = render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', {
				name: 'Chaque création commence par une séance. Choisis un nom de création.',
			}),
		).toBeInTheDocument()

		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', {
				name: 'Chaque création commence par une séance. Démarrer',
			}),
		).toBeInTheDocument()

		// Le libellé visible seul ne suffit jamais à nommer le bouton dans ces
		// trois états : l'accroche est concaténée, jamais remplacée ni tronquée.
		// Exception : `autreActif`, qui compose autrement (voir le test dédié
		// « gabarit ligne d etat + nom + pilule, accroche absente du rendu »).
		expect(screen.queryByRole('button', { name: 'Démarrer' })).not.toBeInTheDocument()
	})

	it('onDemarrer n est appele que si etat est pret', () => {
		const onDemarrerBloque = jest.fn()
		const { rerender } = render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				onDemarrer={onDemarrerBloque}
			/>,
		)
		fireEvent.click(screen.getByRole('button'))
		expect(onDemarrerBloque).not.toHaveBeenCalled()

		const onDemarrerEnCours = jest.fn()
		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="enCours"
				tone="primary"
				icone="play"
				onDemarrer={onDemarrerEnCours}
			/>,
		)
		fireEvent.click(screen.getByRole('button'))
		expect(onDemarrerEnCours).not.toHaveBeenCalled()

		const onDemarrerPret = jest.fn()
		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				onDemarrer={onDemarrerPret}
			/>,
		)
		fireEvent.click(screen.getByRole('button'))
		expect(onDemarrerPret).toHaveBeenCalledTimes(1)
	})

	/**
	 * Ce test répond à une lacune trouvée en vérification (mode B, it2) : le
	 * test `deux clics rapides` d'`EcranAccueil.test.tsx` ne prouve PAS que le
	 * verrou `useRef` est ce qui empêche la double soumission — dans ce
	 * harnais, `fireEvent.click` flushe le rendu entre les deux clics, donc
	 * `etat` est déjà retombé à `'enCours'` avant le second clic, et cette
	 * seule garde de présentation suffirait à faire passer ce test-là.
	 *
	 * Ici, `etat` reste délibérément figé à `'pret'` entre les deux clics
	 * (aucun parent ne le fait redescendre) : ça prouve que la garde de
	 * présentation, à elle seule, ne protège **que** si l'appelant met `etat`
	 * à jour à temps — rien dans ce composant ne l'impose. C'est précisément
	 * le cas que le verrou `useRef` d'`EcranAccueil` couvre sans dépendre du
	 * calendrier de rendu de React (non contractuel, pourrait changer sous le
	 * mode concurrent) : lu ensemble, ces deux tests montrent que la garantie
	 * réelle vient du verrou côté appelant, pas de cette garde de présentation.
	 */
	it('onDemarrer est appele a chaque clic tant que etat reste pret — la garde reelle vit chez l appelant', () => {
		const onDemarrer = jest.fn()
		render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				onDemarrer={onDemarrer}
			/>,
		)
		const bouton = screen.getByRole('button')

		fireEvent.click(bouton)
		fireEvent.click(bouton)

		expect(onDemarrer).toHaveBeenCalledTimes(2)
	})

	/**
	 * Test nommé itération 5 (.claude/raffinage/chronometre-it5.plan.md §7),
	 * étendu it10 (retour utilisateur 2026-08-18, gabarit distinct) : état
	 * `autreActif` — `tone:'gold-active'`, icône carré (stop), jamais
	 * `aria-disabled`, reste cliquable comme `pret`. Le gabarit visuel imite
	 * désormais `ActiveSessionCard` (ligne d'état + nom + pilule), `accroche`
	 * ne rend plus rien dans cet état.
	 */
	it('etat autreActif : tone gold-active, libelle Arreter Autre, icone carre, jamais inerte', () => {
		const onDemarrer = jest.fn()
		render(
			<HeroEmptyAction
				accroche={ACCROCHE_AUTRE}
				libelle={LIBELLE_ARRETER_AUTRE}
				etat="autreActif"
				tone="gold-active"
				icone="stop"
				onDemarrer={onDemarrer}
			/>,
		)

		const bouton = screen.getByRole('button')
		expect(bouton).toHaveClass('aplat', 'aplatGoldActive')
		expect(bouton).not.toHaveClass('aplatActif')
		expect(bouton).not.toHaveClass('aplatVide')
		expect(bouton).not.toHaveAttribute('aria-disabled')
		expect(bouton).not.toHaveAttribute('aria-busy')
		expect(
			screen.getByRole('button', {
				name: 'Arrêter « Autre » · Autre, en cours',
			}),
		).toBeInTheDocument()
		// Icône carré plein (stop) plutôt que le triangle « play » des autres états.
		expect(bouton.querySelector('rect')).not.toBeNull()
		expect(bouton.querySelector('path')).toBeNull()
		// Pastille pulsée (it10, retour utilisateur 2026-08-17) : seul état qui en
		// gagne une — Autre tourne réellement ici.
		expect(bouton.querySelector('.pastille')).not.toBeNull()

		fireEvent.click(bouton)
		expect(onDemarrer).toHaveBeenCalledTimes(1)
	})

	/**
	 * Retour utilisateur 2026-08-18 : « Autre » et « Création » doivent se
	 * ressembler structurellement, ne différer que par la couleur — même
	 * triplet que `ActiveSessionCard` (ligne d'état, nom, pilule d'action).
	 * `accroche`, affichée dans les trois autres états, disparaît ici.
	 *
	 * Itération 11 (.claude/raffinage/chronometre-it11.plan.md §7, retour
	 * utilisateur 2026-08-16) : la pilule remonte dans `.ligneHaut`, à droite de
	 * `.ligneEtat` — même parité qu'`ActiveSessionCard` (critère #3/#4).
	 */
	it('etat autreActif : gabarit ligne d etat + nom + pilule, accroche absente du rendu', () => {
		const { container } = render(
			<HeroEmptyAction
				accroche={ACCROCHE_AUTRE}
				libelle={LIBELLE_ARRETER_AUTRE}
				etat="autreActif"
				tone="gold-active"
				icone="stop"
				onDemarrer={jest.fn()}
			/>,
		)

		expect(screen.queryByText(ACCROCHE_AUTRE)).not.toBeInTheDocument()
		expect(screen.getByText('En cours')).toBeInTheDocument()
		expect(screen.getByText('Autre')).toBeInTheDocument()
		expect(screen.getByText(LIBELLE_ARRETER_AUTRE)).toBeInTheDocument()

		const aplat = screen.getByRole('button')
		// Ordre de fratrie de `.aplat` : 1er enfant `.ligneHaut`, 2e et dernier
		// `.nomAutre` (critère #3, même parité qu'ActiveSessionCard).
		expect(aplat.children).toHaveLength(2)
		expect(aplat.firstElementChild).toHaveClass('ligneHaut')
		expect(aplat.lastElementChild).toHaveClass('nomAutre')

		const ligneHaut = aplat.querySelector(':scope > .ligneHaut')
		if (!ligneHaut) {
			throw new Error('ligneHaut manquant')
		}

		// Dans `.ligneHaut`, `.ligneEtat` précède `.pilule` (critère #3).
		expect(ligneHaut.children).toHaveLength(2)
		expect(ligneHaut.firstElementChild).toHaveClass('ligneEtat')
		expect(ligneHaut.lastElementChild).toHaveClass('pilule')

		// Parenté, pas seule présence : `.pilule` est un enfant direct de
		// `.ligneHaut` (critère #3).
		expect(ligneHaut.querySelector(':scope > .pilule')).not.toBeNull()

		// Un seul <button> par composant, jamais un <button> imbriqué
		// (critère #4).
		expect(container.querySelectorAll('button')).toHaveLength(1)
	})
})

/**
 * CA-CHR-2 (structure) — critère #3 du plan. jsdom ne charge aucun CSS
 * (`identity-obj-proxy`), donc ce n'est pas une mesure de rendu (voir
 * critère #4, non testable ici) : c'est une lecture statique du texte des
 * deux modules CSS possédés par cette feature, au même principe que
 * `src/styles/tokens/tokens.garde.test.ts`.
 *
 * Ne couvre que les deux maillons de la chaîne flex que `chronometre`
 * possède (`.corps` et `.aplat`) — PAS la chaîne complète jusqu'à la racine
 * (`#racine`, `.ecran`, `.contenu` vivent dans `src/style.css` et
 * `src/brain/components/CoquilleEcran.module.css`, hors du périmètre de ce
 * lot). Une régression sur ces maillons amont effondrerait l'aplat sans
 * qu'aucun test ici ne le voie ; leur non-régression relève de leur propre
 * domaine (`brain/`, coquille globale), pas de cette feature.
 */
describe('CA-CHR-2 — les deux maillons flex possedes par la feature', () => {
	const cssEcranAccueil = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'EcranAccueil.module.css'),
		'utf8',
	)
	const cssHeroEmptyAction = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'HeroEmptyAction.module.css'),
		'utf8',
	)

	it('.corps porte flex:1 — sans lui aucun min-height de l aplat ne produit de remplissage', () => {
		const blocCorps = /\.corps\s*\{[^}]*\}/.exec(cssEcranAccueil)?.[0] ?? ''
		expect(blocCorps).toMatch(/(?<!-)\bflex:\s*1\s*;/)
	})

	it('.aplat porte flex:1 1 auto et min-height:var(--size-hero-min)', () => {
		const blocAplat = /\.aplat\s*\{[^}]*\}/.exec(cssHeroEmptyAction)?.[0] ?? ''
		expect(blocAplat).toMatch(/flex:\s*1\s+1\s+auto\s*;/)
		expect(blocAplat).toMatch(/min-height:\s*var\(--size-hero-min\)\s*;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/(?<!-)\bflex:\s*1\s*;/.test('.corps { display: flex; gap: 4px; }')).toBe(false)
		expect(/(?<!-)\bflex:\s*1\s*;/.test('.corps { flex: 1; }')).toBe(true)
		expect(/flex:\s*1\s+1\s+auto\s*;/.test('.aplat { flex: 1; }')).toBe(false)
		expect(/flex:\s*1\s+1\s+auto\s*;/.test('.aplat { flex: 1 1 auto; }')).toBe(true)
	})
})

/**
 * Critère #5 du plan it11 — garde anti-collision de la pilule remontée dans
 * `.ligneHaut` (« Arrêter « Autre » » ne doit jamais revenir à la ligne ni
 * pousser `.ligneEtat` hors cadre). jsdom ne charge aucun CSS (voir describe
 * ci-dessus) : lecture statique du texte du module CSS possédé par ce
 * fichier — jamais celui d'`ActiveSessionCard` (motif copié, jamais partagé
 * entre les deux `.module.css`, doctrine it10 ; toucher ce fichier ne doit
 * jamais faire rougir la suite `ActiveSessionCard`, et réciproquement —
 * trouvé en revue de PR tech-lead, corrigé avant présentation utilisateur).
 * Assertions miroir dans `ActiveSessionCard.test.tsx`, sur son propre CSS.
 */
describe('CA-CHR-2 — garde anti-collision de la pilule dans .ligneHaut', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'HeroEmptyAction.module.css'),
		'utf8',
	)

	it('.ligneHaut porte justify-content:space-between', () => {
		const blocLigneHaut = /\.ligneHaut\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigneHaut).toMatch(/justify-content:\s*space-between\s*;/)
	})

	it('.pilule porte min-width:0', () => {
		// Casse sensible : `.pilule` (minuscule) ne matche jamais `.libellePilule`
		// (« Pilule » avec P majuscule) — pas besoin de garde supplémentaire.
		const blocPilule = /\.pilule\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocPilule).toMatch(/min-width:\s*0\s*;/)
	})

	it('.libellePilule porte la garde anti-collision complete', () => {
		const blocLibellePilule = /\.libellePilule\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLibellePilule).toMatch(/min-width:\s*0\s*;/)
		expect(blocLibellePilule).toMatch(/overflow:\s*hidden\s*;/)
		expect(blocLibellePilule).toMatch(/text-overflow:\s*ellipsis\s*;/)
		expect(blocLibellePilule).toMatch(/white-space:\s*nowrap\s*;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/justify-content:\s*space-between\s*;/.test('.ligneHaut { display: flex; }')).toBe(
			false,
		)
		expect(/min-width:\s*0\s*;/.test('.pilule { display: flex; }')).toBe(false)
		expect(/overflow:\s*hidden\s*;/.test('.libellePilule { min-width: 0; }')).toBe(false)
	})
})

/**
 * Itération 16 (.claude/raffinage/chronometre-it16.plan.md §3.2/§5/§7, lot A) —
 * second gabarit `compact`, STRICTEMENT additif : aucun des sites `accroche`
 * ci-dessus n'est réécrit, aucun appelant n'est touché par ce lot. Le bouton
 * Démarrer descend dans le formulaire toujours affiché et prend la géométrie de
 * `SecondaryRowButton` (désaccord D1) ; `gabarit` a pour défaut `'plein'`, donc
 * les deux appelants existants (`FormulaireCreation`, `CarteSeanceActive`)
 * rendent exactement comme avant tant qu'ils ne passent rien.
 */
describe('HeroEmptyAction — gabarit compact (it16)', () => {
	it('le gabarit compact rend une ligne unique sans accroche', () => {
		// `accroche` DÉLIBÉRÉMENT passée : le gabarit compact ne la rend jamais,
		// quelle que soit sa valeur (plan §3.2). Un appelant qui la passerait
		// encore obtient la ligne unique, jamais une accroche orpheline.
		const { container, rerender } = render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				gabarit="compact"
				onDemarrer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button')
		expect(bouton).toHaveClass('aplat', 'aplatActif', 'aplatCompact')
		expect(container.querySelector('.accroche')).toBeNull()
		expect(screen.queryByText(ACCROCHE)).not.toBeInTheDocument()
		// Nom accessible = le libellé SEUL, jamais une phrase composée.
		expect(screen.getByRole('button', { name: 'Démarrer' })).toBeInTheDocument()

		// Un seul enfant : la ligne icône + libellé, à l'échelle `--text-15`
		// (`.ligneLabelCompact`). Jamais la branche riche `autreActif`.
		expect(bouton.children).toHaveLength(1)
		expect(bouton.firstElementChild).toHaveClass('ligneLabel', 'ligneLabelCompact')
		expect(bouton.querySelector('.ligneHaut')).toBeNull()
		expect(bouton.querySelector('.nomAutre')).toBeNull()
		expect(bouton.querySelector('.pastille')).toBeNull()
		expect(bouton.querySelector('svg')).not.toBeNull()
		expect(container.querySelectorAll('button')).toHaveLength(1)

		// Sans `accroche` du tout — le cas réel du lot B : même rendu, même nom.
		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				gabarit="compact"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonSansAccroche = screen.getByRole('button')
		expect(boutonSansAccroche).toHaveClass('aplat', 'aplatActif', 'aplatCompact')
		expect(container.querySelector('.accroche')).toBeNull()
		expect(boutonSansAccroche.children).toHaveLength(1)
		expect(screen.getByRole('button', { name: 'Démarrer' })).toBeInTheDocument()

		// « Jamais la branche riche `autreActif` » (plan §3.2) : le gabarit
		// compact reste une ligne unique même dans cet état — que le lot B ne
		// produit pas, mais que rien dans la signature n'interdit de passer.
		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_ARRETER_AUTRE}
				etat="autreActif"
				tone="gold-active"
				icone="stop"
				gabarit="compact"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonAutreCompact = screen.getByRole('button')
		expect(boutonAutreCompact.children).toHaveLength(1)
		expect(boutonAutreCompact.querySelector('.ligneHaut')).toBeNull()
		expect(boutonAutreCompact.querySelector('.nomAutre')).toBeNull()
		expect(boutonAutreCompact.querySelector('.pastille')).toBeNull()
		expect(screen.getByRole('button', { name: LIBELLE_ARRETER_AUTRE })).toBeInTheDocument()
	})

	/**
	 * KR-017 : `aria-disabled` reste CLIQUABLE en RTL — l'assertion est un clic
	 * réel, jamais la seule présence de l'attribut. KR-009 : `enCours` annonce
	 * `aria-busy`, jamais `disabled` natif (le bouton reste tabulable).
	 * CA-CHR-3 : les deux libellés sont cités mot pour mot.
	 */
	it('le gabarit compact garde aria-disabled a bloque et aria-busy a enCours', () => {
		const onDemarrerBloque = jest.fn()
		const { rerender } = render(
			<HeroEmptyAction
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				gabarit="compact"
				onDemarrer={onDemarrerBloque}
			/>,
		)

		const boutonBloque = screen.getByRole('button')
		expect(boutonBloque).toHaveClass('aplat', 'aplatVide', 'aplatCompact')
		expect(boutonBloque).not.toHaveClass('aplatActif')
		expect(boutonBloque).toHaveAttribute('aria-disabled', 'true')
		expect(boutonBloque).not.toHaveAttribute('aria-busy')
		expect(boutonBloque).not.toBeDisabled()
		expect(screen.getByText('Choisis un nom de création')).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Choisis un nom de création' }),
		).toBeInTheDocument()
		fireEvent.click(boutonBloque)
		expect(onDemarrerBloque).not.toHaveBeenCalled()

		const onDemarrerEnCours = jest.fn()
		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_PRET}
				etat="enCours"
				tone="primary"
				icone="play"
				gabarit="compact"
				onDemarrer={onDemarrerEnCours}
			/>,
		)

		const boutonEnCours = screen.getByRole('button')
		expect(boutonEnCours).toHaveClass('aplat', 'aplatActif', 'aplatCompact')
		expect(boutonEnCours).toHaveAttribute('aria-busy', 'true')
		expect(boutonEnCours).toHaveAttribute('aria-disabled', 'true')
		expect(boutonEnCours).not.toBeDisabled()
		fireEvent.click(boutonEnCours)
		expect(onDemarrerEnCours).not.toHaveBeenCalled()

		// Contrôle positif : sans lui, les deux « non appelé » ci-dessus
		// passeraient au vert sur un composant qui n'appelle JAMAIS `onDemarrer`.
		const onDemarrerPret = jest.fn()
		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				gabarit="compact"
				onDemarrer={onDemarrerPret}
			/>,
		)
		const boutonPret = screen.getByRole('button')
		expect(boutonPret).not.toHaveAttribute('aria-disabled')
		expect(boutonPret).not.toHaveAttribute('aria-busy')
		fireEvent.click(boutonPret)
		expect(onDemarrerPret).toHaveBeenCalledTimes(1)
	})

	it('le gabarit plein rend comme avant', () => {
		const { container, rerender } = render(
			<HeroEmptyAction
				accroche={ACCROCHE}
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonBloque = screen.getByRole('button')
		expect(boutonBloque).toHaveClass('aplat', 'aplatVide')
		expect(boutonBloque).not.toHaveClass('aplatCompact')
		// L'accroche reste rendue ET composée dans le nom accessible, avec sa
		// ponctuation de phrase — inchangé depuis it2.
		expect(container.querySelector('.accroche')).not.toBeNull()
		expect(screen.getByText(ACCROCHE)).toBeInTheDocument()
		expect(
			screen.getByRole('button', {
				name: 'Chaque création commence par une séance. Choisis un nom de création.',
			}),
		).toBeInTheDocument()
		expect(boutonBloque.children).toHaveLength(2)
		expect(boutonBloque.lastElementChild).toHaveClass('ligneLabel')
		expect(boutonBloque.lastElementChild).not.toHaveClass('ligneLabelCompact')

		rerender(
			<HeroEmptyAction
				accroche={ACCROCHE_AUTRE}
				libelle={LIBELLE_ARRETER_AUTRE}
				etat="autreActif"
				tone="gold-active"
				icone="stop"
				onDemarrer={jest.fn()}
			/>,
		)

		const boutonAutre = screen.getByRole('button')
		expect(boutonAutre).toHaveClass('aplat', 'aplatGoldActive')
		expect(boutonAutre).not.toHaveClass('aplatCompact')
		expect(boutonAutre.children).toHaveLength(2)
		expect(boutonAutre.firstElementChild).toHaveClass('ligneHaut')
		expect(boutonAutre.lastElementChild).toHaveClass('nomAutre')
		expect(boutonAutre.querySelector('.pastille')).not.toBeNull()
		expect(
			screen.getByRole('button', { name: 'Arrêter « Autre » · Autre, en cours' }),
		).toBeInTheDocument()
	})

	/**
	 * Règle de signature du plan §5 : `accroche` absente → nom accessible =
	 * `libelle` SEUL, quel que soit le gabarit. Ce que ce test épingle pour le
	 * lot B, qui supprime `ACCROCHE_APLAT` et `ACCROCHE_AUTRE_ACTIF` : le repli
	 * ne touche que la composition `accroche + libelle` (`bloque`/`pret`/
	 * `enCours`) ; `autreActif` n'a jamais lu `accroche`, son nom composé ne
	 * bouge donc pas quand la prop disparaît — la valeur y est morte, elle le
	 * reste (BUG-063).
	 */
	it('le gabarit plein sans accroche nomme le bouton par son libelle seul', () => {
		const { container, rerender } = render(
			<HeroEmptyAction
				libelle={LIBELLE_PRET}
				etat="pret"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)

		expect(container.querySelector('.accroche')).toBeNull()
		expect(screen.getByRole('button', { name: 'Démarrer' })).toBeInTheDocument()
		// La ligne icône + libellé garde l'échelle du gabarit plein.
		expect(screen.getByRole('button').firstElementChild).toHaveClass('ligneLabel')
		expect(screen.getByRole('button').firstElementChild).not.toHaveClass('ligneLabelCompact')

		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_BLOQUE}
				etat="bloque"
				tone="primary"
				icone="play"
				onDemarrer={jest.fn()}
			/>,
		)
		// Pas de phrase ponctuée non plus : le point final appartenait à la
		// composition, pas au libellé.
		expect(
			screen.getByRole('button', { name: 'Choisis un nom de création' }),
		).toBeInTheDocument()

		rerender(
			<HeroEmptyAction
				libelle={LIBELLE_ARRETER_AUTRE}
				etat="autreActif"
				tone="gold-active"
				icone="stop"
				onDemarrer={jest.fn()}
			/>,
		)
		expect(
			screen.getByRole('button', { name: 'Arrêter « Autre » · Autre, en cours' }),
		).toBeInTheDocument()
	})
})

/**
 * Géométrie du gabarit `compact` — même principe que les deux `describe`
 * ci-dessus : jsdom ne charge aucun CSS (`identity-obj-proxy`), donc la parité
 * avec `SecondaryRowButton` (désaccord D1, « se comporte dès lors comme tous
 * les autres boutons ») ne se lit que dans le texte du module CSS possédé par
 * cette feature — jamais dans celui de `SecondaryRowButton` (motif recopié,
 * jamais partagé entre modules CSS : toucher l'un ne doit pas faire rougir la
 * suite de l'autre).
 *
 * L'ORDRE DE SOURCE est ici une assertion à part entière : `.aplat` et
 * `.aplatCompact` coiffent le même élément avec la même spécificité, seul
 * l'ordre fait gagner les surcharges. Remonter le bloc au-dessus de `.aplat`
 * rendrait le gabarit inopérant sur l'appareil sans qu'aucune assertion de
 * rendu ne le voie (KR-060).
 */
describe('it16 — geometrie du gabarit compact, lue dans le module CSS', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'HeroEmptyAction.module.css'),
		'utf8',
	)

	it('.aplatCompact porte la geometrie du bouton secondaire, et vient apres .aplat', () => {
		const blocCompact = /\.aplatCompact\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocCompact).toMatch(/flex:\s*none\s*;/)
		expect(blocCompact).toMatch(/min-height:\s*var\(--size-secondary-button\)\s*;/)
		expect(blocCompact).toMatch(/flex-direction:\s*row\s*;/)
		expect(blocCompact).toMatch(/align-items:\s*center\s*;/)
		expect(blocCompact).toMatch(/padding:\s*0 var\(--inset-screen-side\)\s*;/)
		expect(blocCompact).toMatch(/border-radius:\s*var\(--radius-button\)\s*;/)

		expect(css.indexOf('.aplatCompact')).toBeGreaterThan(css.indexOf('.aplat {'))
		expect(css.indexOf('.ligneLabelCompact')).toBeGreaterThan(css.indexOf('.ligneLabel {'))
	})

	it('.ligneLabelCompact descend le libelle a --text-15', () => {
		const blocLigne = /\.ligneLabelCompact\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigne).toMatch(/font-size:\s*var\(--text-15\)\s*;/)
		// Le gabarit plein garde `--text-17` : la surcharge est bien une
		// surcharge, pas un changement d'échelle global.
		const blocLignePlein = /\.ligneLabel\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLignePlein).toMatch(/font-size:\s*var\(--text-17\)\s*;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/flex:\s*none\s*;/.test('.aplatCompact { flex: 1 1 auto; }')).toBe(false)
		expect(
			/min-height:\s*var\(--size-secondary-button\)\s*;/.test(
				'.aplatCompact { min-height: var(--size-hero-min); }',
			),
		).toBe(false)
		expect(
			/font-size:\s*var\(--text-15\)\s*;/.test('.ligneLabelCompact { font-size: 15px; }'),
		).toBe(false)
	})
})
