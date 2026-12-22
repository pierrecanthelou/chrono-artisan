import { render, screen, waitFor, within } from '@testing-library/react'

import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import type { Modele } from '../../../brain/ModeleService'
import type { MoyenneGroupe } from '../../../brain/SeanceService'
import { VueMoyennes } from '../components/VueMoyennes'

/**
 * Les quatre classes de `CategoriesData.module.css` (`production`, `autre`,
 * `marche`, `boutique`) -- comparées ici en dur plutôt qu'importées : sous
 * `identity-obj-proxy`, un module CSS est un `Proxy` sans `ownKeys`, donc
 * `Object.values(...)` dessus ne recenserait rien. `VueMoyennes` ne composant
 * jamais depuis ce fichier (§ 3, nº 10), aucune de ces quatre classes ne doit
 * apparaître sur un noeud rendu.
 */
const CLASSES_CATEGORIE = ['production', 'autre', 'marche', 'boutique']

/**
 * Contrat de `VueMoyennes` (§ 3, critères 6/7/8, plan `statistiques-it5.plan.md`
 * § 5 lot 2, § 7) : carte renseignée / carte sans séance, état vide DISTINCT de
 * l'état indisponible (BUG-107), et jamais une teinte de la palette de
 * catégories (CA-STA-4 sans objet, cadrage nº 11).
 *
 * `useMoyennesReferences` fait le calcul (`fusionnerMoyennes`) -- ces tests ne
 * couvrent que le RENDU d'un `EtatMoyennes` déjà résolu, jamais l'arithmétique
 * (couverte par `brain/tests/moyennes.test.ts`, lot 1).
 */

function creerModele(id: string, libelle: string): Modele {
	return { id, libelle, prixUnitaire: 10, prixMajLe: 0, creeLe: 0, archiveLe: null }
}

const MODELE_VACHE = creerModele('m-vache', 'Vache')
const MODELE_MOBILE = creerModele('m-mobile', 'Mobile forêt')

const GROUPE_VACHE: MoyenneGroupe = {
	cle: 'vache',
	libelle: 'vache',
	nombreSeances: 2,
	// 2 h 15 = 135 min = 8 100 000 ms.
	moyenneParUniteMs: 135 * 60 * 1000,
}

describe('VueMoyennes', () => {
	it('carte renseignee et carte sans seance (critere 6)', async () => {
		const seanceService = creerSeanceServiceFactice({
			moyennesParReference: async () => [GROUPE_VACHE],
		})
		const modeleService = creerModeleServiceFactice({
			lister: async () => [MODELE_VACHE, MODELE_MOBILE],
		})

		render(<VueMoyennes seanceService={seanceService} modeleService={modeleService} />)

		const carteVache = (await screen.findByText('Vache')).closest('li')
		if (carteVache === null) {
			throw new Error('test setup: <li> introuvable autour de la carte Vache')
		}
		expect(within(carteVache).getByText('2 h 15')).toBeInTheDocument()
		expect(within(carteVache).getByText('2 séances')).toBeInTheDocument()

		const carteMobile = screen.getByText('Mobile forêt').closest('li')
		if (carteMobile === null) {
			throw new Error('test setup: <li> introuvable autour de la carte Mobile foret')
		}
		expect(within(carteMobile).getByText('—')).toBeInTheDocument()
		expect(within(carteMobile).getByText('Pas encore de séance terminée')).toBeInTheDocument()
	})

	it('etat vide distinct de l etat indisponible (BUG-107)', async () => {
		const seanceServiceVide = creerSeanceServiceFactice({
			moyennesParReference: async () => [],
		})
		const modeleServiceVide = creerModeleServiceFactice({ lister: async () => [] })

		const { unmount } = render(
			<VueMoyennes seanceService={seanceServiceVide} modeleService={modeleServiceVide} />,
		)
		expect(await screen.findByText("Aucune référence pour l'instant")).toBeInTheDocument()
		unmount()

		const seanceServiceEchec = creerSeanceServiceFactice({
			moyennesParReference: async () => {
				throw new Error('lecture en echec')
			},
		})
		const modeleServiceEchec = creerModeleServiceFactice({ lister: async () => [] })

		render(
			<VueMoyennes seanceService={seanceServiceEchec} modeleService={modeleServiceEchec} />,
		)
		expect(await screen.findByText('Moyennes indisponibles')).toBeInTheDocument()
		expect(screen.queryByText("Aucune référence pour l'instant")).not.toBeInTheDocument()
	})

	it('aucune teinte de categorie (CA-STA-4 sans objet)', async () => {
		const seanceService = creerSeanceServiceFactice({
			moyennesParReference: async () => [GROUPE_VACHE],
		})
		const modeleService = creerModeleServiceFactice({ lister: async () => [MODELE_VACHE] })

		const { container } = render(
			<VueMoyennes seanceService={seanceService} modeleService={modeleService} />,
		)

		await waitFor(() => expect(screen.getByText('Vache')).toBeInTheDocument())

		for (const classe of CLASSES_CATEGORIE) {
			expect(container.querySelector(`.${classe}`)).toBeNull()
		}
	})
})
