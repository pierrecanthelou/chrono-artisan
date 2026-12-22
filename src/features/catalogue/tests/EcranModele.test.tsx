import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fs from 'fs'
import path from 'path'

import type { Modele, ResultatCreation } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { Seance } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EcranModele } from '../components/EcranModele'

/**
 * Tests de composant d'`EcranModele`, itération 1 de `catalogue`
 * (`.claude/raffinage/catalogue-it1.plan.md` §7) : les 4 états de garde-fou
 * dans l'ordre de priorité exact (CA-FRM-1, CA-CAT-2, CA-CAT-3 partiel), et la
 * double soumission (KR-009).
 *
 * Étendus itération 3 (`.claude/raffinage/catalogue-it3.plan.md` §5 lot 2,
 * §7) : `idModele` aiguille désormais entre le corps de création (ci-dessus,
 * `idModele=null`, comportement INCHANGÉ — d'où `idModele={null}` ajouté à
 * `rendre()` sans toucher aux assertions existantes) et le corps lecture
 * seule (`FicheModele`, describe `aiguillage` en fin de fichier).
 *
 * Étendus itération 7 (`.claude/raffinage/catalogue-it7.plan.md` §5 lot 2,
 * §7, CA-CAT-8) : `seanceService`/`onDemarree` sont désormais REQUIS —
 * ajoutés aux 3 sites de montage existants (`rendre()`, aiguillage
 * `idModele` défini, aiguillage `idModele` périmé) sans toucher aux
 * assertions déjà en place, plus un describe dédié au bouton Démarrer.
 */

const ECRAN_MODELE: EcranCourant = { id: 'modele', titre: "Modèle d'objet", presentation: 'modale' }

const MODELE_EXISTANT: Modele = {
	id: 'm-existant',
	libelle: 'Vache',
	prixUnitaire: 28,
	prixMajLe: 0,
	creeLe: 0,
	archiveLe: null,
}

const MODELE_CREE: Modele = {
	id: 'm-nouveau',
	libelle: 'Vache',
	prixUnitaire: 28,
	prixMajLe: 1,
	creeLe: 1,
	archiveLe: null,
}

function rendre(
	modeleService: ReturnType<typeof creerModeleServiceFactice>,
	onEnregistre = jest.fn(),
) {
	const utils = render(
		<EcranModele
			ecran={ECRAN_MODELE}
			modeleService={modeleService}
			seanceService={creerSeanceServiceFactice()}
			idModele={null}
			onSortir={jest.fn()}
			onEnregistre={onEnregistre}
			onDemarree={jest.fn()}
		/>,
	)
	return { ...utils, onEnregistre }
}

function champNom(): HTMLElement {
	return screen.getByRole('textbox', { name: 'Nom de la création' })
}

function champPrix(): HTMLElement {
	return screen.getByLabelText('Prix unitaire')
}

describe('EcranModele — 4 etats de garde-fou dans l ordre de priorite (CA-FRM-1, CA-CAT-2, CA-CAT-3 partiel)', () => {
	it('nom vide -> "Indique un nom de creation", champ Nom signale apres tentative, aucune navigation', async () => {
		const utilisateur = userEvent.setup()
		const modeleService = creerModeleServiceFactice()
		const { onEnregistre } = rendre(modeleService)

		const cta = screen.getByRole('button', { name: 'Indique un nom de création' })
		expect(cta).toHaveAttribute('aria-disabled', 'true')
		expect(champNom()).not.toHaveAttribute('aria-invalid')

		await utilisateur.click(cta)

		expect(champNom()).toHaveAttribute('aria-invalid', 'true')
		// Le texte du manque apparait a deux endroits (le CTA bloque ET le message
		// relie au champ) : getAllByText, jamais getByText (RTL Query Safety,
		// docs/WORKFLOW.md).
		expect(screen.getAllByText('Indique un nom de création').length).toBeGreaterThan(0)
		expect(screen.queryByText('Renseigne un prix unitaire')).not.toBeInTheDocument()
		expect(onEnregistre).not.toHaveBeenCalled()
	})

	it('nom rempli, prix vide -> "Renseigne un prix unitaire", champ Prix signale apres tentative', async () => {
		const utilisateur = userEvent.setup()
		const modeleService = creerModeleServiceFactice()
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'Vache')
		const cta = screen.getByRole('button', { name: 'Renseigne un prix unitaire' })
		await utilisateur.click(cta)

		expect(champPrix()).toHaveAttribute('aria-invalid', 'true')
		expect(screen.getAllByText('Renseigne un prix unitaire').length).toBeGreaterThan(0)
		expect(champNom()).not.toHaveAttribute('aria-invalid')
		expect(onEnregistre).not.toHaveBeenCalled()
	})

	it('prix saisi a 0 -> "Le prix doit etre superieur a 0", champ Prix signale', async () => {
		const utilisateur = userEvent.setup()
		const modeleService = creerModeleServiceFactice()
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'Vache')
		await utilisateur.type(champPrix(), '0')
		const cta = screen.getByRole('button', { name: 'Le prix doit être supérieur à 0' })
		await utilisateur.click(cta)

		expect(champPrix()).toHaveAttribute('aria-invalid', 'true')
		expect(screen.getAllByText('Le prix doit être supérieur à 0').length).toBeGreaterThan(0)
		expect(onEnregistre).not.toHaveBeenCalled()
	})

	it('nom deja actif -> refuse APRES tentative de soumission, "Ce nom existe deja", champ Nom signale, aucune navigation', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn(async (): Promise<ResultatCreation> => ({
			statut: 'refuse-nom-existant',
			modele: MODELE_EXISTANT,
		}))
		const modeleService = creerModeleServiceFactice({ creer })
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'vache')
		await utilisateur.type(champPrix(), '35')

		// Avant toute tentative de soumission : aucun signalement, le CTA est pret.
		expect(screen.getByRole('button', { name: 'Ajouter le modèle' })).toBeInTheDocument()
		expect(champNom()).not.toHaveAttribute('aria-invalid')

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le modèle' }))

		expect(
			await screen.findByRole('button', { name: 'Ce nom existe déjà' }),
		).toBeInTheDocument()
		expect(champNom()).toHaveAttribute('aria-invalid', 'true')
		expect(creer).toHaveBeenCalledWith('vache', 35)
		expect(onEnregistre).not.toHaveBeenCalled()
	})
})

describe('EcranModele — double soumission (KR-009)', () => {
	it('deux clics rapides sur le CTA pret ne declenchent qu un seul appel a creer()', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (valeur: ResultatCreation) => void = () => {}
		const creer = jest.fn(
			() =>
				new Promise<ResultatCreation>((resolve) => {
					resoudre = resolve
				}),
		)
		const modeleService = creerModeleServiceFactice({ creer })
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'Vache')
		await utilisateur.type(champPrix(), '28')

		const cta = screen.getByRole('button', { name: 'Ajouter le modèle' })
		await utilisateur.click(cta)
		await utilisateur.click(cta)

		expect(creer).toHaveBeenCalledTimes(1)

		resoudre({ statut: 'cree', modele: MODELE_CREE })
		await waitFor(() => expect(onEnregistre).toHaveBeenCalledTimes(1))
	})
})

describe('EcranModele — CTA pret (CA-CAT-2)', () => {
	it('nom et prix strictement positif : le CTA est pret, appelle creer avec les valeurs exactes, navigue apres resolution', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn(async (): Promise<ResultatCreation> => ({
			statut: 'cree',
			modele: MODELE_CREE,
		}))
		const modeleService = creerModeleServiceFactice({ creer })
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), '  Vache  ')
		await utilisateur.type(champPrix(), '28')

		const cta = screen.getByRole('button', { name: 'Ajouter le modèle' })
		expect(cta).not.toHaveAttribute('aria-disabled')
		await utilisateur.click(cta)

		// Le nom transmis au service est rogne — la graphie affichee, jamais la
		// saisie brute avec ses espaces de bord.
		await waitFor(() => expect(creer).toHaveBeenCalledWith('Vache', 28))
		await waitFor(() => expect(onEnregistre).toHaveBeenCalledTimes(1))
	})
})

describe('EcranModele — Entree sur le champ Prix (contrat catalogue-it1.plan.md §3)', () => {
	it('pret : Entree sur Prix se comporte comme un clic sur le CTA', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn(async (): Promise<ResultatCreation> => ({
			statut: 'cree',
			modele: MODELE_CREE,
		}))
		const modeleService = creerModeleServiceFactice({ creer })
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'Vache')
		await utilisateur.type(champPrix(), '28{Enter}')

		await waitFor(() => expect(creer).toHaveBeenCalledWith('Vache', 28))
		await waitFor(() => expect(onEnregistre).toHaveBeenCalledTimes(1))
	})

	it('bloque : Entree sur Prix signale la tentative sans soumettre (meme effet qu un clic sur le CTA bloque)', async () => {
		const utilisateur = userEvent.setup()
		const creer = jest.fn()
		const modeleService = creerModeleServiceFactice({ creer })
		const { onEnregistre } = rendre(modeleService)

		await utilisateur.type(champNom(), 'Vache')
		// Prix jamais saisi : le champ recoit quand meme Entree.
		champPrix().focus()
		await utilisateur.keyboard('{Enter}')

		expect(champPrix()).toHaveAttribute('aria-invalid', 'true')
		expect(screen.getAllByText('Renseigne un prix unitaire').length).toBeGreaterThan(0)
		expect(creer).not.toHaveBeenCalled()
		expect(onEnregistre).not.toHaveBeenCalled()
	})
})

describe('EcranModele — aiguillage idModele (catalogue-it3.plan.md §5 lot 2)', () => {
	it('idModele=null : rend le formulaire de creation inchange (non-regression)', () => {
		rendre(creerModeleServiceFactice())

		expect(screen.getByText('Nouveau modèle')).toBeInTheDocument()
		expect(champNom()).toBeInTheDocument()
		expect(screen.queryByText('Fiche du modèle')).not.toBeInTheDocument()
	})

	it('idModele defini : rend FicheModele en lecture seule, jamais le formulaire de creation', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: async () => MODELE_EXISTANT,
			actionDisponible: async () => 'supprimer',
		})

		render(
			<EcranModele
				ecran={ECRAN_MODELE}
				modeleService={modeleService}
				seanceService={creerSeanceServiceFactice()}
				idModele="m-existant"
				onSortir={jest.fn()}
				onEnregistre={jest.fn()}
				onDemarree={jest.fn()}
			/>,
		)

		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()
		// La branche de creation n'est jamais montee : ni son titre, ni son CTA,
		// ni useFormulaireModele (regle des hooks -- verifiee ici par le rendu,
		// impossible a atteindre autrement depuis l'exterieur du composant).
		expect(screen.queryByText('Nouveau modèle')).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Ajouter le modèle' })).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Supprimer ce modèle' })).toBeInTheDocument()
		expect(champNom()).toHaveAttribute('aria-readonly', 'true')
	})

	it('id perime : aucune fiche a champs vides, retour immediat au Catalogue (critere 8)', async () => {
		const onSortir = jest.fn()
		const modeleService = creerModeleServiceFactice({
			modele: async () => null,
			actionDisponible: async () => 'aucune',
		})

		render(
			<EcranModele
				ecran={ECRAN_MODELE}
				modeleService={modeleService}
				seanceService={creerSeanceServiceFactice()}
				idModele="perime"
				onSortir={onSortir}
				onEnregistre={jest.fn()}
				onDemarree={jest.fn()}
			/>,
		)

		await waitFor(() => expect(onSortir).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(screen.queryByText('Fiche du modèle')).not.toBeInTheDocument()
	})
})

/**
 * Bouton « Démarrer » du pied d'écran — itération 7 de `catalogue`
 * (`.claude/raffinage/catalogue-it7.plan.md` §5 lot 2, §7, CA-CAT-8) : les 4
 * états du contrat de design (§3) — présent sur un modèle actif, absent sur
 * un modèle archivé, absent en branche création, absent pendant le
 * chargement — plus l'espion sur `creerEtDemarrer(modele.libelle)`. AUCUNE
 * ré-assertion de l'absorption d'un chronomètre déjà en cours (CA-CHR-6) :
 * déjà couverte par `SeanceService.test.ts` (plan §7).
 */
describe('EcranModele — bouton Demarrer du pied d ecran (catalogue-it7, CA-CAT-8)', () => {
	it('modele actif : bouton Demarrer present, appelle creerEtDemarrer avec le libelle exact, puis onDemarree', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest.fn(async (): Promise<Seance> => ({
			id: 's-1',
			reference: MODELE_EXISTANT.libelle,
			statut: 'demarre',
			quantite: null,
			prixUnitaire: null,
			creeeLe: 0,
		}))
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice({
			modele: async () => MODELE_EXISTANT,
			actionDisponible: async () => 'supprimer',
		})
		const onDemarree = jest.fn()

		const { container } = render(
			<EcranModele
				ecran={ECRAN_MODELE}
				modeleService={modeleService}
				seanceService={seanceService}
				idModele="m-existant"
				onSortir={jest.fn()}
				onEnregistre={jest.fn()}
				onDemarree={onDemarree}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Démarrer Vache' })
		// Assertion POSITIVE sur le <footer>, en regard de l'assertion negative du
		// test « modele archive » : sans elle, si `CoquilleEcran` remplacait un jour
		// <footer> par autre chose, la negative resterait verte en ne mesurant plus
		// rien (releve en revue de PR, meme classe que BUG-065).
		expect(container.querySelector('footer')).toBeInTheDocument()
		// Le <span> PORTE bien la garde de troncature (BUG-066) : le test CSS-regex
		// plus bas prouve que la regle existe dans le fichier, jamais qu'elle est
		// appliquee. Sans cette ligne, retirer className={styles.libelleDemarrer}
		// laisserait les deux tests verts -- et it8 recopie ce composant.
		// identity-obj-proxy mappe la classe du module CSS a son nom litteral
		// (jest.config.cjs), meme patron qu'EcranCatalogue.test.tsx l.139-143.
		expect(bouton.querySelector('span')?.className).toContain('libelleDemarrer')
		await utilisateur.click(bouton)

		await waitFor(() => expect(creerEtDemarrer).toHaveBeenCalledWith('Vache'))
		// « une fois » asserté explicitement, pas déduit du fait qu'un seul clic est
		// joué (relevé QA mode B, critere 6 du plan) : le critere dit « appelé une
		// fois », c'est donc ce que le test doit dire.
		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
		await waitFor(() => expect(onDemarree).toHaveBeenCalledTimes(1))
	})

	it('modele archive : aucun bouton Demarrer, aucun footer rendu', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: async () => ({ ...MODELE_EXISTANT, archiveLe: 1_785_000_000_000 }),
			actionDisponible: async () => 'aucune',
		})

		const { container } = render(
			<EcranModele
				ecran={ECRAN_MODELE}
				modeleService={modeleService}
				seanceService={creerSeanceServiceFactice()}
				idModele="m-existant"
				onSortir={jest.fn()}
				onEnregistre={jest.fn()}
				onDemarree={jest.fn()}
			/>,
		)

		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /Démarrer/ })).not.toBeInTheDocument()
		expect(container.querySelector('footer')).not.toBeInTheDocument()
	})

	it('branche creation (idModele=null) : aucun bouton Demarrer', () => {
		rendre(creerModeleServiceFactice())

		expect(screen.queryByRole('button', { name: /Démarrer/ })).not.toBeInTheDocument()
	})

	it('chargement : aucun bouton Demarrer tant que la lecture n a pas encore resolu', async () => {
		const modeleService = creerModeleServiceFactice({
			modele: async () => MODELE_EXISTANT,
			actionDisponible: async () => 'supprimer',
		})

		render(
			<EcranModele
				ecran={ECRAN_MODELE}
				modeleService={modeleService}
				seanceService={creerSeanceServiceFactice()}
				idModele="m-existant"
				onSortir={jest.fn()}
				onEnregistre={jest.fn()}
				onDemarree={jest.fn()}
			/>,
		)

		// Assertion synchrone, AVANT toute resolution de promesse (meme technique
		// que useModeleExistant.test.ts) : `etat.statut` vaut encore 'chargement'.
		expect(screen.queryByRole('button', { name: /Démarrer/ })).not.toBeInTheDocument()

		// Draine la resolution en attente dans CE test (evite l avertissement
		// act() sur une mise a jour differee qui resoudrait pendant le test
		// suivant).
		await screen.findByText('Fiche du modèle')
	})
})

/**
 * Garde anti-collision du libelle « Demarrer {nom} » — BUG-066, trouve en revue
 * de PR. Le nom d'une creation est de longueur libre (`ModeleService.creerImpl`
 * ne fait que rogner, `ReferenceField` n'impose aucun `maxLength`) ; sans
 * troncature le libelle passe a la ligne, le pied grandit et
 * `.ecran { overflow: hidden }` coupe le bas de `.contenu`, qui ne defile pas.
 *
 * Le dessin vient de `BlocReprendreSeance`, dont le libelle est une CONSTANTE
 * STATIQUE : la feuille de style a ete copiee, la difference de nature du
 * libelle ne l'etait pas. Ce test epingle la parade pour qu'it8, qui recopiera
 * ce meme dessin sur la ligne du Catalogue, ne la reperde pas.
 *
 * Meme patron que `ActiveSessionCard.test.tsx` (`.libellePilule`) : regex sur le
 * fichier CSS, PLUS le contre-test qui prouve que le detecteur mord — un vert
 * obtenu par une regex qui ne matche jamais ne prouve rien.
 */
describe('EcranModele — garde anti-collision du libelle Demarrer (BUG-066)', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', 'components', 'EcranModele.module.css'),
		'utf8',
	)

	it('.libelleDemarrer porte la garde anti-collision complete', () => {
		const bloc = /\.libelleDemarrer\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/min-width:\s*0\s*;/)
		expect(bloc).toMatch(/overflow:\s*hidden\s*;/)
		expect(bloc).toMatch(/text-overflow:\s*ellipsis\s*;/)
		expect(bloc).toMatch(/white-space:\s*nowrap\s*;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/min-width:\s*0\s*;/.test('.libelleDemarrer { overflow: hidden; }')).toBe(false)
		expect(/white-space:\s*nowrap\s*;/.test('.libelleDemarrer { min-width: 0; }')).toBe(false)
	})
})
