import fs from 'node:fs'
import path from 'node:path'

import { fireEvent, render, screen, within } from '@testing-library/react'

import { LIBELLES_ETAT } from '../../../brain/regles'
import { ActiveSessionCard } from '../components/ActiveSessionCard'

/**
 * Tests de composant d'`ActiveSessionCard`.
 *
 * Itération 3 (.claude/raffinage/chronometre-it3.plan.md §7) : rendu structurel
 * des deux états `enCours`/`enPause`, et la garde de présentation `enAttente`
 * (KR-009, côté UI — même motif que HeroEmptyAction.handleClick).
 *
 * Itération 5 (.claude/raffinage/chronometre-it5.plan.md §7) : `etat` devient le
 * registre brain `EtatCarteSeance` (`'enCours'|'enPause'|'attenteAutre'`, renommé
 * depuis l'ancien `'demarre'|'pause'` local) et gagne le rendu de `attenteAutre` —
 * `LIBELLES_ETAT.attenteAutre` affiché, jamais `aria-disabled` dans cet état
 * (seul `enAttente`, l'écriture en vol, le pose), pastille active.
 *
 * Itération 10 (.claude/raffinage/chronometre-it10.plan.md §7, décision
 * utilisateur 2026-08-17) : `attenteAutre` gagne une branche de rendu COMPACTE
 * (classe `carteAttenteAutre`, ligne unique pastille + référence) — le libellé
 * d'état textuel et la pilule d'action ne rendent plus, le nom accessible
 * composé reste inchangé.
 *
 * Itération 11 (.claude/raffinage/chronometre-it11.plan.md §7, retour
 * utilisateur 2026-08-16) : la pilule d'action des états `enCours`/`enPause`
 * remonte de bas de carte vers `.ligneHaut`, à droite de `.ligneEtat` — `.carte`
 * garde 2 enfants directs (`.ligneHaut` puis `.nomCreation`) au lieu de 3.
 *
 * Itération 13 (.claude/raffinage/chronometre-it13.plan.md §7, demande
 * utilisatrice 2026-08-23) : la densité compacte (2-3 occupants de la zone)
 * regagne le mot d'état et la pilule d'action — la pilule perd la référence à
 * tous les paliers (« Reprendre » seul, jamais « Reprendre {référence} »
 * visible). `attenteAutre` garde son rendu it10/it11 au caractère près.
 *
 * Itération 14 (demande utilisatrice 2026-08-24, point 16 *(b)*) : chaque carte
 * porte sa propre croix de clôture. Conséquence sur TOUTES les requêtes de ce
 * fichier — le composant rend désormais DEUX boutons frères, la carte et sa
 * croix : `getByRole('button')` sans nom devient ambigu, et chaque requête est
 * ancrée sur le nom accessible qu'elle vise. Ce n'est pas un détail de
 * réécriture : un `getByRole` nu qui se remettrait à passer voudrait dire que
 * la croix a disparu.
 */

const REFERENCE = 'vache'

describe('ActiveSessionCard', () => {
	it('l etat affiche correspond a la prop etat, jamais recalcule', () => {
		const { container, rerender } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		expect(screen.getByRole('button', { name: `Pause · ${REFERENCE}, en cours` })).toHaveClass(
			'carte',
		)
		// Pastille pulsée à l'état en cours.
		expect(container.querySelector('.pastilleActive')).not.toBeNull()
		expect(screen.getByText(LIBELLES_ETAT.enCours)).toBeInTheDocument()
		expect(screen.getByText('Pause')).toBeInTheDocument()
		expect(screen.getByText(REFERENCE)).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: `Pause · ${REFERENCE}, en cours` }),
		).toBeInTheDocument()

		rerender(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		// Pastille figée à l'état en pause : aucune classe d'animation.
		expect(container.querySelector('.pastilleActive')).toBeNull()
		expect(container.querySelector('.pastille')).not.toBeNull()
		expect(screen.getByText(LIBELLES_ETAT.enPause)).toBeInTheDocument()
		// it13 (point 16 (c)) : le libellé visible de la pilule perd la référence —
		// « Reprendre » seul, la référence reste seule dans `.nomCreation`.
		expect(screen.getByText('Reprendre')).toBeInTheDocument()
		expect(screen.queryByText(`Reprendre ${REFERENCE}`)).not.toBeInTheDocument()
		expect(screen.getByText(REFERENCE)).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: `Reprendre ${REFERENCE}, en pause` }),
		).toBeInTheDocument()
	})

	it('en attente, la carte est aria-busy et aria-disabled, onBasculer n est pas appele', () => {
		const onBasculer = jest.fn()
		render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={true}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={onBasculer}
				onTerminer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', { name: `Pause · ${REFERENCE}, en cours` })
		expect(bouton).toHaveAttribute('aria-busy', 'true')
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		// Jamais `disabled` natif : le bouton reste annonçable et dans l'ordre de
		// tabulation.
		expect(bouton).not.toBeDisabled()

		// Second déclenchement pendant l'attente : sans effet.
		fireEvent.click(bouton)
		fireEvent.click(bouton)

		expect(onBasculer).not.toHaveBeenCalled()
	})

	it('hors attente, un clic declenche onBasculer', () => {
		const onBasculer = jest.fn()
		render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={onBasculer}
				onTerminer={jest.fn()}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: `Reprendre ${REFERENCE}, en pause` }))

		expect(onBasculer).toHaveBeenCalledTimes(1)
	})

	it('rendu de l etat attenteAutre : gabarit compact, pastille figee, jamais aria-disabled', () => {
		const onBasculer = jest.fn()
		const { container } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="attenteAutre"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={onBasculer}
				onTerminer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', {
			name: `Reprendre ${REFERENCE}, arrête « Autre »`,
		})
		// it10 (contrat de design §3, décision utilisateur 2026-08-17) : gabarit
		// compact — ligne unique, jamais le gabarit plein (`.carte` seul) des
		// états enCours/enPause.
		expect(bouton).toHaveClass('carte', 'carteAttenteAutre')
		// Pastille FIGÉE en attenteAutre (it10, retour utilisateur 2026-08-17) :
		// c'est Autre qui tourne, pas cette séance — la pastille pulsée vit sur
		// `HeroEmptyAction` (voir HeroEmptyAction.test.tsx), pas ici. Avant it10
		// (désaccord #8 du plan it5), cette pastille pulsait ; faux depuis que la
		// carte se replie en ligne compacte.
		expect(container.querySelector('.pastilleActive')).toBeNull()
		expect(container.querySelector('.pastille')).not.toBeNull()
		// Jamais aria-disabled dans cet état : seul `enAttente` (écriture en vol)
		// le pose, jamais `etat` lui-même.
		expect(bouton).not.toHaveAttribute('aria-disabled')
		expect(bouton).not.toHaveAttribute('aria-busy')
		// Ligne compacte (it10) : pastille + référence seulement — ni le libellé
		// d'état textuel ni la pilule d'action, tous deux redondants avec le nom
		// accessible composé déjà arrêté.
		expect(container.querySelector('.ligneEtat')).toBeNull()
		expect(container.querySelector('.pilule')).toBeNull()
		expect(screen.getByText(REFERENCE)).toBeInTheDocument()
		expect(screen.queryByText(LIBELLES_ETAT.attenteAutre)).not.toBeInTheDocument()
		// Nom accessible composé : inchangé depuis it5 (contrat de design §3).
		expect(
			screen.getByRole('button', { name: `Reprendre ${REFERENCE}, arrête « Autre »` }),
		).toBeInTheDocument()

		// Reste cliquable : un tap reprend la séance ET arrête Autre en un geste,
		// jamais bloqué (contrat de design §3).
		fireEvent.click(bouton)
		expect(onBasculer).toHaveBeenCalledTimes(1)
	})

	// Critère #2/#4 du plan it11 : le CTA (pilule) est remonté dans `.ligneHaut`,
	// en tête de carte, à droite de `.ligneEtat` — jamais la classe/le gabarit
	// compact de attenteAutre, jamais un `<button>` imbriqué.
	it('non regression enCours/enPause : gabarit plein-carte inchange, structure JSX intacte', () => {
		const { container, rerender } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		function verifierStructure(): void {
			// `.carte` plutôt qu'un `getByRole` nu (it14) : la croix de fermeture est
			// un second bouton, frère de la carte dans `.enveloppe`.
			const carte = container.querySelector('.carte')
			if (!carte) {
				throw new Error('carte introuvable')
			}
			expect(carte).not.toHaveClass('carteAttenteAutre')
			expect(container.querySelector('.nomCreationCompact')).toBeNull()

			// Ordre de fratrie de `.carte` : 1er enfant `.ligneHaut`, 2e et dernier
			// `.nomCreation` (critère #2).
			expect(carte.children).toHaveLength(2)
			expect(carte.firstElementChild).toHaveClass('ligneHaut')
			expect(carte.lastElementChild).toHaveClass('nomCreation')

			const ligneHaut = carte.querySelector(':scope > .ligneHaut')
			if (!ligneHaut) {
				throw new Error('ligneHaut manquant')
			}

			// Dans `.ligneHaut`, `.ligneEtat` précède `.pilule` (critère #2).
			expect(ligneHaut.children).toHaveLength(2)
			expect(ligneHaut.firstElementChild).toHaveClass('ligneEtat')
			expect(ligneHaut.lastElementChild).toHaveClass('pilule')

			// Parenté, pas seule présence : `.pilule` est un enfant direct de
			// `.ligneHaut` (critère #2).
			expect(ligneHaut.querySelector(':scope > .pilule')).not.toBeNull()

			// it14 : DEUX contrôles, la carte et sa croix — frères dans
			// `.enveloppe`, jamais imbriqués. Un `<button>` dans un `<button>` n'est
			// ni du HTML valide ni un contrôle annonçable (critère #4).
			expect(container.querySelectorAll('button')).toHaveLength(2)
			expect(carte.querySelectorAll('button')).toHaveLength(0)
			expect(carte.parentElement).toHaveClass('enveloppe')
			// L'ORDRE des deux frères est porteur (revue de PR it14) : il ne décide
			// pas de la superposition — `position:absolute` s'en charge — mais de la
			// restitution de focus, qui refocalise le PREMIER `<button>` du
			// conteneur (`CarteSeanceActive`). Interverti, le focus retomberait sur
			// une croix de fermeture après chaque bascule, sans qu'aucun rendu ne
			// change et sans qu'aucune autre assertion ne rougisse.
			expect(carte.parentElement?.firstElementChild).toBe(carte)
		}

		verifierStructure()

		rerender(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		verifierStructure()
	})

	/**
	 * T1 — .claude/raffinage/chronometre-it13.plan.md §7. Remplace le test
	 * `densite compacte n affiche ni mot d etat ni pilule` d'it12 (§7 : « affirme
	 * l'inverse ») : depuis it13 (point 16 (a), demande utilisatrice
	 * 2026-08-23), la densité compacte regagne le mot d'état et la pilule
	 * d'action — pastille, mot d'état, référence, pilule, en une rangée.
	 */
	it('densite compacte affiche le mot d etat et la pilule', () => {
		const { container } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		const bouton = screen.getByRole('button', {
			name: `Pause · ${REFERENCE}, en cours, 1 sur 2`,
		})
		expect(bouton).toHaveClass('carte', 'carteCompacte')
		expect(bouton).not.toHaveClass('carteAttenteAutre')
		expect(container.querySelector('.ligneEtat')).not.toBeNull()
		expect(container.querySelector('.pilule')).not.toBeNull()
		expect(screen.getByText(REFERENCE)).toBeInTheDocument()
		expect(screen.getByText(LIBELLES_ETAT.enCours)).toBeInTheDocument()
		expect(screen.getByText('Pause')).toBeInTheDocument()
		// Suffixe `, {rang} sur {total}` — deux occupants homonymes restent
		// distinguables au nom accessible (risque UX, contrat de design §3).
		expect(
			screen.getByRole('button', { name: `Pause · ${REFERENCE}, en cours, 1 sur 2` }),
		).toBeInTheDocument()
	})

	// T2 — .claude/raffinage/chronometre-it13.plan.md §7, critère #3 : le geste
	// doit partir depuis l'endroit qui l'annonce (le défaut source de
	// l'itération). La pilule reste un `<span>` (§ 8 désaccord 8) : le clic
	// remonte au `<button>` porteur, il ne l'avale pas.
	it('un clic sur la pilule declenche onBasculer', () => {
		const onBasculer = jest.fn()
		const { container } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={onBasculer}
				onTerminer={jest.fn()}
			/>,
		)

		const pilule = container.querySelector('.pilule')
		if (!pilule) {
			throw new Error('pilule introuvable')
		}
		fireEvent.click(pilule)

		expect(onBasculer).toHaveBeenCalledTimes(1)
	})

	// T3 — .claude/raffinage/chronometre-it13.plan.md §7, CA-A11Y-2 + § 9 : la
	// pilule n'est jamais un contrôle propre, aucun `role="button"` imbriqué
	// dans le `<button>` porteur. `within(container)` (pas `within(carte)` :
	// les requêtes de rôle ne portent que sur les DESCENDANTS, jamais sur le
	// conteneur lui-même) — la carte compte pour son unique occurrence.
	it('la pilule ne porte aucun controle propre', () => {
		const { container } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		// it14 : deux boutons dans le composant — la carte et sa croix — et
		// toujours AUCUN dans la pilule, qui reste un `<span>`.
		const pilule = container.querySelector('.pilule')
		if (!pilule) {
			throw new Error('pilule introuvable')
		}
		expect(pilule.querySelectorAll('button')).toHaveLength(0)
		expect(within(container).getAllByRole('button')).toHaveLength(2)
	})

	// T4 — .claude/raffinage/chronometre-it13.plan.md §7, point 16 (c) : le
	// libellé visible de la pilule d'une séance en pause perd la référence —
	// elle reste seule dans le nom accessible.
	it('la pilule ne porte plus la reference', () => {
		render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		expect(screen.getByText('Reprendre')).toBeInTheDocument()
		expect(screen.queryByText(`Reprendre ${REFERENCE}`)).not.toBeInTheDocument()
		const bouton = screen.getByRole('button', {
			name: `Reprendre ${REFERENCE}, en pause, 1 sur 2`,
		})
		expect(bouton).toBeInTheDocument()
	})

	/**
	 * T5 — it14, demande utilisatrice 2026-08-24 (point 16 *(b)*). La croix de
	 * cloture existe sur les TROIS gabarits, `attenteAutre` compris : une seance
	 * qu'on ne pourrait plus fermer parce qu'un chronometre « Autre » tourne
	 * serait un piege, et c'est ce que garantissait l'ancien bouton unique
	 * qu'elle remplace.
	 */
	it('les trois gabarits portent une croix de cloture qui appelle onTerminer', () => {
		const cas = [
			{ etat: 'enCours', densite: 'pleine', nomCarte: `Pause · ${REFERENCE}, en cours` },
			{ etat: 'enPause', densite: 'compacte', nomCarte: `Reprendre ${REFERENCE}, en pause` },
			{
				etat: 'attenteAutre',
				densite: 'pleine',
				nomCarte: `Reprendre ${REFERENCE}, arrête « Autre »`,
			},
		] as const

		for (const { etat, densite, nomCarte } of cas) {
			const onTerminer = jest.fn()
			const onBasculer = jest.fn()
			const rendu = render(
				<ActiveSessionCard
					reference={REFERENCE}
					etat={etat}
					enAttente={false}
					densite={densite}
					rang={1}
					total={1}
					duree={null}
					onBasculer={onBasculer}
					onTerminer={onTerminer}
				/>,
			)

			const croix = screen.getByRole('button', { name: `Terminer la séance ${REFERENCE}` })
			// Soeur de la carte, jamais son enfant : c'est ce qui rend les deux
			// controles annoncables separement.
			const carte = screen.getByRole('button', { name: nomCarte })
			expect(carte.contains(croix)).toBe(false)
			expect(croix.parentElement).toBe(carte.parentElement)

			fireEvent.click(croix)
			expect(onTerminer).toHaveBeenCalledTimes(1)
			// Fermer n'est pas basculer : le clic ne remonte jamais a la carte.
			expect(onBasculer).not.toHaveBeenCalled()

			rendu.unmount()
		}
	})

	/**
	 * T6 — it14. `enAttente` (ecriture pauser/reprendre en vol) ne gele QUE la
	 * bascule. La cloture est une navigation pure vers l'ecran qui porte le
	 * dialogue de confirmation : elle reste ouverte, exactement comme l'ancien
	 * bouton-rangee, cable `inerte={false}` en dur.
	 */
	it('la croix reste active pendant qu une bascule est en vol', () => {
		const onTerminer = jest.fn()
		render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={true}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={onTerminer}
			/>,
		)

		const croix = screen.getByRole('button', { name: `Terminer la séance ${REFERENCE}` })
		expect(croix).not.toHaveAttribute('aria-disabled')
		expect(croix).not.toHaveAttribute('aria-busy')
		fireEvent.click(croix)
		expect(onTerminer).toHaveBeenCalledTimes(1)
	})

	/**
	 * T7 — it14. Trois seances peuvent porter la meme reference : sans suffixe de
	 * rang, leurs trois croix seraient rigoureusement indiscernables a l'audio —
	 * et une croix n'a meme pas de texte visible pour trancher. Meme regle que le
	 * nom accessible de la carte (it12), meme seuil (`total > 1`).
	 */
	it('le nom accessible de la croix porte le rang au-dela d un occupant', () => {
		const { rerender } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="compacte"
				rang={2}
				total={3}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: `Terminer la séance ${REFERENCE}, 2 sur 3` }),
		).toBeInTheDocument()

		// Occupant unique : aucun suffixe, rien a distinguer.
		rerender(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: `Terminer la séance ${REFERENCE}` }),
		).toBeInTheDocument()
	})

	/**
	 * T8 — it14. La croix est une icone seule : son `<svg>` reste decoratif
	 * (`aria-hidden`), tout le sens passe par l'`aria-label`. Le trace est
	 * epingle — un glyphe qui basculerait sur un autre ne se voit sur aucune
	 * assertion de texte (meme motif que `SecondaryRowButton`).
	 */
	it('la croix est une icone decorative sous un nom accessible', () => {
		render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)

		const croix = screen.getByRole('button', { name: `Terminer la séance ${REFERENCE}` })
		expect(croix).toHaveClass('croixFermeture')
		expect(croix).toHaveAttribute('type', 'button')
		const svg = croix.querySelector('svg')
		expect(svg).toHaveAttribute('aria-hidden', 'true')
		expect(svg?.querySelector('path')).toHaveAttribute('d', 'M6 6l12 12M18 6L6 18')
		// Aucun texte : le nom accessible est l'`aria-label`, jamais un contenu.
		expect(croix.textContent).toBe('')
	})

	/**
	 * T9 — it14, decision utilisatrice 2026-08-24 : « la croix X dans le coin
	 * superieur droit, comme n'importe quelle icone de fermeture ». UNE seule
	 * classe, sur les trois gabarits — aucun modificateur de placement derive
	 * d'`etat` ou de `densite`. jsdom ne mesure rien (KR-060) : c'est l'absence
	 * de variante qui s'epingle ici, et la garde CSS plus bas dit ce que la
	 * classe vaut.
	 */
	it('le placement de la croix ne varie avec aucun gabarit', () => {
		const nomCroix = `Terminer la séance ${REFERENCE}`
		const gabarits = [
			{ etat: 'enCours', densite: 'pleine' },
			{ etat: 'enPause', densite: 'compacte' },
			{ etat: 'attenteAutre', densite: 'pleine' },
		] as const

		for (const { etat, densite } of gabarits) {
			const rendu = render(
				<ActiveSessionCard
					reference={REFERENCE}
					etat={etat}
					enAttente={false}
					densite={densite}
					rang={1}
					total={1}
					duree={null}
					onBasculer={jest.fn()}
					onTerminer={jest.fn()}
				/>,
			)
			expect(screen.getByRole('button', { name: nomCroix }).className).toBe('croixFermeture')
			rendu.unmount()
		}
	})

	/**
	 * T10 — it14. `.enveloppeSurAttenue` recolore la croix pour les fonds
	 * attenues (`carteCompactePause`, `carteAttenteAutre`) : soeur de la carte,
	 * elle n'herite RIEN d'elle. Les deux classes se posent ensemble ou pas du
	 * tout — c'est la meme condition, et une seule verite (`surAttenue`).
	 */
	it('la croix suit la teinte du fond de sa carte, jamais celle de son rang', () => {
		const { container, rerender } = render(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enPause"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)
		expect(container.querySelector('.carte')).toHaveClass('carteCompactePause')
		expect(container.querySelector('.enveloppe')).toHaveClass('enveloppeSurAttenue')

		// Meme carte, meme rang, etat `enCours` : fond primaire des deux cotes.
		rerender(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="compacte"
				rang={1}
				total={2}
				duree={null}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)
		expect(container.querySelector('.carte')).not.toHaveClass('carteCompactePause')
		expect(container.querySelector('.enveloppe')).not.toHaveClass('enveloppeSurAttenue')
	})
})

/**
 * Chrono de la création et carte à deux lignes — itération 15, demande
 * utilisatrice du 2026-08-24.
 *
 * `duree` traverse ce composant comme un TEXTE déjà formaté : il ne connaît ni
 * horloge, ni règle de calcul, ni `null` à interpréter autrement que « ne rien
 * afficher ». Ce qui se garde ici est donc le RENDU, pas l'arithmétique — celle-ci
 * vit dans `brain/utils/temps.ts` et est mesurée par le score de mutation.
 */
describe('ActiveSessionCard — chrono et gabarit deux lignes (it15)', () => {
	function rendre(surcharges: {
		readonly etat?: 'enCours' | 'enPause'
		readonly densite?: 'pleine' | 'compacte'
		readonly duree?: string | null
		readonly reference?: string
	}) {
		return render(
			<ActiveSessionCard
				reference={surcharges.reference ?? REFERENCE}
				etat={surcharges.etat ?? 'enCours'}
				enAttente={false}
				densite={surcharges.densite ?? 'compacte'}
				rang={1}
				total={2}
				duree={surcharges.duree === undefined ? '1 h 20' : surcharges.duree}
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)
	}

	it('la duree s affiche sur la ligne d etat, aux deux densites', () => {
		const { container, rerender } = rendre({ densite: 'compacte' })
		const ligneEtat = container.querySelector('.ligneEtat')
		if (!(ligneEtat instanceof HTMLElement)) {
			throw new Error('ligneEtat introuvable')
		}
		// DANS la ligne d'état, jamais à côté : c'est « status - espace - chip » que
		// la demande décrit, et la durée fait partie du status.
		expect(within(ligneEtat).getByText('1 h 20')).toBeInTheDocument()
		expect(within(ligneEtat).getByText(LIBELLES_ETAT.enCours)).toBeInTheDocument()

		rerender(
			<ActiveSessionCard
				reference={REFERENCE}
				etat="enCours"
				enAttente={false}
				densite="pleine"
				rang={1}
				total={1}
				duree="1 h 20"
				onBasculer={jest.fn()}
				onTerminer={jest.fn()}
			/>,
		)
		const ligneEtatPleine = container.querySelector('.ligneEtat')
		if (!(ligneEtatPleine instanceof HTMLElement)) {
			throw new Error('ligneEtat introuvable')
		}
		expect(within(ligneEtatPleine).getByText('1 h 20')).toBeInTheDocument()
	})

	it('une duree non lue n affiche RIEN, jamais un zero', () => {
		// « 0 min » sur une séance qui tourne depuis deux heures serait un chiffre
		// faux qu'aucune porte ne verrait : l'absence se rend par l'absence.
		const { container } = rendre({ duree: null })
		expect(container.querySelector('.duree')).toBeNull()
		expect(screen.queryByText('0 min')).not.toBeInTheDocument()
		// Le reste de la ligne d'état, lui, est intact.
		expect(screen.getByText(LIBELLES_ETAT.enCours)).toBeInTheDocument()
	})

	it('la duree ne passe pas dans le nom accessible', () => {
		// Décision it15 : ce nom nomme l'ACTION du tap. Une durée qui court n'en
		// est pas une, et l'y coudre ferait changer le libellé du bouton tout seul.
		rendre({ duree: '1 h 20' })
		expect(
			screen.getByRole('button', { name: `Pause · ${REFERENCE}, en cours, 1 sur 2` }),
		).toBeInTheDocument()
	})

	it('la carte compacte porte DEUX enfants : la ligne haute puis le nom', () => {
		// La structure demandée le 2026-08-24 — et c'est exactement celle du palier
		// plein depuis it11, ce qui est ce qui autorise un seul composant.
		const { container } = rendre({ densite: 'compacte' })
		const carte = container.querySelector('.carte')
		if (!carte) {
			throw new Error('carte introuvable')
		}
		expect(carte).toHaveClass('carteCompacte')
		expect(carte.children).toHaveLength(2)
		expect(carte.firstElementChild).toHaveClass('ligneHaut')
		expect(carte.lastElementChild).toHaveClass('nomCreationCompact')

		const ligneHaut = carte.querySelector(':scope > .ligneHaut')
		if (!ligneHaut) {
			throw new Error('ligneHaut introuvable')
		}
		// Dans la ligne haute : l'état à gauche, la pilule poussée à droite.
		expect(ligneHaut.children).toHaveLength(2)
		expect(ligneHaut.firstElementChild).toHaveClass('ligneEtat')
		expect(ligneHaut.lastElementChild).toHaveClass('pilule')
	})

	it('les deux densites rendent la MEME structure, seule l echelle du nom change', () => {
		// La fusion de `CarteCompacte` et `CartePleine` tient à ça : si les deux
		// structures divergent un jour, ce test rougit avant que quelqu'un ne
		// réinvente un second composant.
		const { container, unmount } = rendre({ densite: 'compacte' })
		const compacte = container
			.querySelector('.carte')
			?.innerHTML.replace(/nomCreationCompact/g, 'NOM')
		unmount()

		const { container: autre } = rendre({ densite: 'pleine' })
		const pleine = autre.querySelector('.carte')?.innerHTML.replace(/nomCreation/g, 'NOM')

		expect(compacte).toBe(pleine)
	})
})

/**
 * Critère #5 du plan it11 — garde anti-collision de la pilule remontée dans
 * `.ligneHaut` (« Reprendre {référence longue} » ne doit jamais revenir à la
 * ligne ni pousser `.ligneEtat` hors cadre). jsdom ne charge aucun CSS :
 * lecture statique du texte du module CSS possédé par ce fichier — jamais
 * celui d'`HeroEmptyAction` (motif copié, jamais partagé entre les deux
 * `.module.css`, doctrine it10 ; toucher ce fichier ne doit jamais faire
 * rougir la suite `HeroEmptyAction`, et réciproquement — trouvé en revue de
 * PR tech-lead, corrigé avant présentation utilisateur).
 */
describe('CA-CHR-2 — garde anti-collision de la pilule dans .ligneHaut', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'ActiveSessionCard.module.css'),
		'utf8',
	)
	/** Les commentaires ne peignent rien — meme parade que `tokens.garde.test.ts`. */
	function sansCommentaires(texte: string): string {
		return texte.replace(/\/\*[\s\S]*?\*\//g, '')
	}
	const cssSansCommentaires = sansCommentaires(css)

	it('.ligneHaut porte justify-content:space-between', () => {
		// Ancre en tete de ligne (`^`, drapeau `m`) — meme piege qu'a it13 sur
		// `.pilule` : depuis BUG-092 le fichier porte AUSSI `.carteCompacte >
		// .ligneHaut`, qui precede, et un motif non ancre y mordrait d'abord.
		const blocLigneHaut = /^\.ligneHaut\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocLigneHaut).toMatch(/justify-content:\s*space-between\s*;/)
	})

	it('.pilule porte min-width:0', () => {
		// Casse sensible : `.pilule` (minuscule) ne matche jamais `.libellePilule`
		// (« Pilule » avec P majuscule) — pas besoin de garde supplémentaire.
		// Ancré en tête de ligne (`^`, `m`) — it13 ajoute `.carteCompacte >
		// .pilule { flex: none }` : sans l'ancrage, le premier `.pilule {`
		// rencontré dans le fichier serait ce sélecteur composé, pas la règle
		// `.pilule` autonome ci-dessous.
		const blocPilule = /^\.pilule\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocPilule).toMatch(/min-width:\s*0\s*;/)
	})

	it('.libellePilule porte la garde anti-collision complete', () => {
		const blocLibellePilule = /\.libellePilule\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLibellePilule).toMatch(/min-width:\s*0\s*;/)
		expect(blocLibellePilule).toMatch(/overflow:\s*hidden\s*;/)
		expect(blocLibellePilule).toMatch(/text-overflow:\s*ellipsis\s*;/)
		expect(blocLibellePilule).toMatch(/white-space:\s*nowrap\s*;/)
	})

	/*
	 * it14 — la croix est un controle tactile pose EN SUPERPOSITION sur la carte.
	 * jsdom ne mesure aucune hauteur ni aucun empilement (KR-060) : ces trois
	 * regles sont la seule chose du placement qui soit verifiable ici, et ce sont
	 * exactement celles dont la panne serait invisible autrement — une croix sous
	 * les 44px de CA-A11Y-2, une enveloppe non positionnee (la croix filerait au
	 * coin de l'ecran), une reserve de contenu absente (la pilule passerait sous
	 * la croix). Le rendu reste une porte humaine sur telephone.
	 */
	it('.croixFermeture tient le plancher tactile sur les deux axes', () => {
		const bloc = /^\.croixFermeture\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/position:\s*absolute\s*;/)
		expect(bloc).toMatch(/top:\s*0\s*;/)
		expect(bloc).toMatch(/right:\s*0\s*;/)
		expect(bloc).toMatch(/width:\s*var\(--size-touch-min\)\s*;/)
		expect(bloc).toMatch(/height:\s*var\(--size-touch-min\)\s*;/)
	})

	// BUG-090 (revue de PR it14) : l'anneau de focus tombe A L INTERIEUR de la
	// boite 44x44 (`outline-offset` negatif), donc SUR la carte — et la carte
	// porte `--color-primary` aux etats enCours/enPause pleins. Le lime sur le
	// lime, c'est 1:1 : l'anneau serait invisible sur l'etat le plus courant du
	// produit. `currentColor` suit la teinte deja posee par `.enveloppe`, dont
	// les deux contrastes sont epingles par `tokens.garde.test.ts`. Aucun test de
	// rendu ne peut le voir — jsdom ne peint pas —, d'ou cette garde statique.
	it('l anneau de focus de la croix suit la teinte de son fond, jamais le lime', () => {
		const bloc = /\.croixFermeture:focus-visible\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/outline:\s*2px solid currentColor\s*;/)
		expect(bloc).not.toMatch(/--color-primary/)
	})

	it('.enveloppe est positionnee — sans quoi la croix se referait au coin de l ecran', () => {
		const bloc = /^\.enveloppe\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/position:\s*relative\s*;/)
		// Aucun `z-index` : la croix se peint par ordre de fratrie. Un z-index
		// pose ici fuirait a la racine et passerait devant le dialogue de
		// confirmation (KR-036, BUG-048). Commentaires retires avant de mesurer —
		// ils ne peignent rien (meme parade que `tokens.garde.test.ts`), et ce
		// fichier en NOMME un pour dire qu'il n'y en a pas.
		expect(cssSansCommentaires).not.toMatch(/z-index/)
	})

	it('chaque gabarit reserve a droite la largeur de la croix', () => {
		// Gabarit plein : 22 (padding de `.carte`) + 22 (`--padding-hero-block`
		// ici) = les 44 de `--size-touch-min`, plus l ecart anti-adjacence.
		const blocLigneHaut = /^\.ligneHaut\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocLigneHaut).toMatch(
			/padding-right:\s*calc\(var\(--padding-hero-block\) \+ var\(--gap-8\)\)\s*;/,
		)
		// La SECONDE jambe de cette arithmetique (revue de PR it14, 2e tour) :
		// sans elle, changer le padding de `.carte` ferait glisser la pilule sous
		// la croix avec toutes les gardes de ce fichier VERTES — le defaut meme
		// que ce test dit prevenir.
		const blocCarte = /^\.carte\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocCarte).toMatch(/padding:\s*var\(--padding-hero-block\)\s*;/)
		// `.carteAttenteAutre` : rangee unique, la reserve est dans son propre
		// padding droit. C'est le seul gabarit ou elle vit encore sur la carte.
		const blocAttenteAutre = /^\.carteAttenteAutre\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocAttenteAutre).toMatch(
			/padding:\s*0\s+calc\(var\(--size-touch-min\) \+ var\(--gap-8\)\)\s+0\s+var\(--inset-screen-side\)\s*;/,
		)

		// BUG-092 (revue de PR it15) : sur `.carteCompacte`, la reserve vit sur
		// `.ligneHaut` SEULE. La garde epingle donc les DEUX jambes ENSEMBLE — la
		// carte a un padding SYMETRIQUE, `.ligneHaut` complete. Epingler une seule
		// jambe est ce qui a laisse passer 52 + 30 = 82 px au vert : chacune etait
		// juste, leur somme ne l'etait pas.
		const blocCompacte = /^\.carteCompacte\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocCompacte).toMatch(/padding:\s*var\(--gap-12\)\s+var\(--inset-screen-side\)\s*;/)
		// Aucune reserve PROPRE sur la carte : c'est l'addition des deux qui a
		// donne 82 px. `--size-touch-min` y reste par ailleurs, comme plancher
		// tactile (min-height) — ce n'est pas une reserve, d'ou l'assertion sur
		// `padding-right` et non sur le token.
		expect(blocCompacte).not.toMatch(/padding-right/)
		const blocLigneHautCompacte =
			/\.carteCompacte > \.ligneHaut\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(blocLigneHautCompacte).toMatch(
			/padding-right:\s*calc\(\s*var\(--size-touch-min\) \+ var\(--gap-8\) - var\(--inset-screen-side\)\s*\)\s*;/,
		)
	})

	// BUG-091 (revue de PR it14) : la reserve SEULE collait le contenu au bord
	// gauche exact de la croix. Un pouce qui vise la droite de la PILULE tape
	// alors la croix — donc ouvre la cloture au lieu de mettre en pause. Non
	// destructif (la cloture porte sa confirmation), et c'est bien pour ca que
	// rien n'aurait rougi. L'ecart est un token, jamais un litteral.
	//
	// « le contenu » et non « la pilule » (2e tour de revue) : `.carteAttenteAutre`
	// n'a PAS de pilule depuis it10 — l'ecart y separe la reference. Utile pour la
	// meme raison, mais ce n'est pas le meme element.
	it('un ecart separe le contenu de la croix sur les trois gabarits', () => {
		// Un porteur par gabarit, jamais deux (BUG-092) : `.ligneHaut` pour le
		// palier plein, `.carteCompacte > .ligneHaut` pour le compact,
		// `.carteAttenteAutre` pour la rangee gelee.
		for (const bloc of [
			/^\.ligneHaut\s*\{[^}]*\}/m.exec(css)?.[0] ?? '',
			/\.carteCompacte > \.ligneHaut\s*\{[^}]*\}/.exec(css)?.[0] ?? '',
			/^\.carteAttenteAutre\s*\{[^}]*\}/m.exec(css)?.[0] ?? '',
		]) {
			expect(bloc).toMatch(/\+ var\(--gap-8\)/)
		}
	})

	// it15 : le nom de la carte compacte se DÉPLIE. jsdom ne rend aucune ligne —
	// ces trois propriétés sont tout ce qui se vérifie ici, et ce sont exactement
	// celles dont la perte redonnerait le nom tronqué que l'itération répare.
	it('le nom de la carte compacte se deplie sur plusieurs lignes', () => {
		const bloc = /\.carteCompacte > \.nomCreationCompact\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/white-space:\s*normal\s*;/)
		expect(bloc).toMatch(/overflow-wrap:\s*anywhere\s*;/)
		expect(bloc).toMatch(/text-overflow:\s*clip\s*;/)
		// `.carteAttenteAutre` garde l'ellipse : une rangee de 68px n'a pas de
		// seconde ligne a offrir, son gabarit est gele depuis it13.
		const blocNom = /^\.nomCreationCompact\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocNom).toMatch(/white-space:\s*nowrap\s*;/)
	})

	// it15 : la carte compacte tient DEUX lignes, elle ne peut donc plus se
	// laisser comprimer sous sa hauteur de contenu — sinon le nom se recoupe,
	// exactement ce que l'iteration repare. Corollaire releve en revue de PR : le
	// garde arithmetique de CA-CHR-2 plus bas ((196 - (n-1)x10)/n >= 44) reste
	// VRAI sur les tokens, mais il ne modelise plus la mise en page — avec
	// `flex-shrink: 0`, ce n'est plus le plancher de la zone qui repartit la
	// hauteur, c'est le contenu de chaque carte qui la reclame.
	it('l enveloppe compacte grandit mais ne retrecit jamais', () => {
		const bloc = /\.enveloppeCompacte\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/flex:\s*1 0 auto\s*;/)
		expect(bloc).toMatch(/min-height:\s*var\(--size-touch-min\)\s*;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/justify-content:\s*space-between\s*;/.test('.ligneHaut { display: flex; }')).toBe(
			false,
		)
		expect(/outline:\s*2px solid currentColor\s*;/.test('.x { outline: 2px solid red; }')).toBe(
			false,
		)
		// MEME motif que l'assertion qu'elle valide (l'ecart, sans la parenthese
		// fermante) : une sonde qui exerce un autre detecteur que le sien n'exerce
		// rien du tout.
		expect(/\+ var\(--gap-8\)/.test('.x { padding: 0 var(--size-touch-min); }')).toBe(false)
		expect(/white-space:\s*normal\s*;/.test('.x { white-space: nowrap; }')).toBe(false)
		expect(/flex:\s*1 0 auto\s*;/.test('.x { flex: 1; }')).toBe(false)
		expect(/min-width:\s*0\s*;/.test('.pilule { display: flex; }')).toBe(false)
		// Le piege d'ancrage de BUG-092 : sans `^`, le motif mord la regle composee.
		expect(/^\.ligneHaut\s*\{/m.test('.carteCompacte > .ligneHaut { padding: 0; }')).toBe(false)
		expect(/padding-right/.test('.x { min-height: var(--size-touch-min); }')).toBe(false)
		expect(/overflow:\s*hidden\s*;/.test('.libellePilule { min-width: 0; }')).toBe(false)
		expect(/position:\s*absolute\s*;/.test('.croixFermeture { top: 0; }')).toBe(false)
		expect(
			/width:\s*var\(--size-touch-min\)\s*;/.test('.croixFermeture { width: 44px; }'),
		).toBe(false)
		expect(/z-index/.test('.enveloppe { position: relative; }')).toBe(false)
		expect(/z-index/.test(sansCommentaires('/* pas de z-index ici */'))).toBe(false)
	})
})
