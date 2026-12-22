import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EcranCourant } from '../../../brain/Router'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { creerVacancesServiceFactice } from '../../../brain/tests/vacancesServiceFactice'
import { EcranStatistiques } from '../components/EcranStatistiques'

/**
 * Contrat d'`EcranStatistiques` (CA-STA-1, CA-NAV-4/5, plan `statistiques-it2`
 * §5 lot 3, §7) : une sortie, un titre, trois onglets dont un seul
 * `aria-selected`, un seul panneau rendu, roving tabindex (flèches + Home/End).
 *
 * `sourcesPeriode` résout sur une période vide par défaut (bouchon partagé) :
 * ces tests portent sur la STRUCTURE de l'écran, jamais sur le contenu du
 * rapport (couvert par `VueRapport.test.tsx`).
 *
 * **Itération 3** (`statistiques-it3.plan.md` § 5 lot 2) : la dégradation sur
 * échec de `sourcesPeriode` (BUG-107) a migré vers
 * `PanneauRapport.test.tsx` — c'est ce composant, et non plus cet écran, qui
 * possède `periodeActive` et la lecture du rapport. Le premier test de ce
 * fichier reste inchangé dans son assertion (§ 7, non-régression CA-STA-1) ;
 * un second test lui est ajouté pour la rangée de période, distincte de la
 * rangée d'onglets (critère #6, KR-061 : requêtes scopées par `within(...)`,
 * jamais au document nu).
 *
 * Itération 5 (`statistiques-it5.plan.md` § 5 lot 2) : `EcranStatistiques`
 * exige désormais `modeleService` (motif `CompositionEcrans.tsx` l.185-216) —
 * ce fichier n'était pas nommé dans la liste du lot, mais `tsc --noEmit` le
 * casse dès que la signature devient requise ; ajout mécanique du bouchon
 * (`modeleServiceFactice`, catalogue vide) à chaque rendu, aucune assertion
 * changée. Déviation déclarée dans le compte rendu du lot.
 *
 * Itération 6 (`statistiques-it6.plan.md` § 5 lot 2, KR-068) : `EcranStatistiques`
 * exige désormais `vacancesService`, même motif que `modeleService` -- ajout
 * mécanique du bouchon partagé (`vacancesServiceFactice`, liste vide) à chaque
 * rendu, aucune assertion changée.
 */

const ECRAN_STATISTIQUES: EcranCourant = {
	id: 'statistiques',
	titre: 'Statistiques',
	presentation: 'push',
}

describe('EcranStatistiques', () => {
	it('une seule sortie (fleche), le titre Statistiques, trois onglets dont un seul aria-selected, un seul panneau', async () => {
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		const vacancesService = creerVacancesServiceFactice()

		render(
			<EcranStatistiques
				ecran={ECRAN_STATISTIQUES}
				seanceService={seanceService}
				modeleService={modeleService}
				vacancesService={vacancesService}
				onSortir={() => {}}
			/>,
		)

		expect(screen.getByRole('region', { name: 'Statistiques' })).toBeInTheDocument()
		expect(
			screen.getAllByRole('button', { name: /^(Retour|Fermer|Ouvrir le menu)$/ }),
		).toHaveLength(1)

		const onglets = screen.getAllByRole('tab')
		expect(onglets.map((onglet) => onglet.textContent)).toEqual([
			'Rapport',
			'Graphique',
			'Moyennes',
		])

		const selectionnes = onglets.filter(
			(onglet) => onglet.getAttribute('aria-selected') === 'true',
		)
		expect(selectionnes).toHaveLength(1)
		expect(selectionnes[0]).toHaveTextContent('Rapport')

		expect(screen.getAllByRole('tabpanel')).toHaveLength(1)

		// Roving tabindex : le seul onglet selectionne porte tabIndex=0, les deux
		// autres -1.
		for (const onglet of onglets) {
			const attendu = onglet.getAttribute('aria-selected') === 'true' ? '0' : '-1'
			expect(onglet).toHaveAttribute('tabindex', attendu)
		}

		await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(3))
	})

	it('deux rangees distinctes : trois onglets et un radiogroup de periode separe', async () => {
		// Critere #6 (CA-STA-1, non-regression) : la rangee de periode ajoutee par
		// PanneauRapport (onglet Rapport, actif par defaut) est un role="radiogroup"
		// DISTINCT du role="tablist" des onglets. Requetes scopees par within(...),
		// jamais au document nu (KR-061) -- les deux rangees portent des libelles
		// qui pourraient sinon se confondre dans une requete non ancree.
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		const vacancesService = creerVacancesServiceFactice()

		render(
			<EcranStatistiques
				ecran={ECRAN_STATISTIQUES}
				seanceService={seanceService}
				modeleService={modeleService}
				vacancesService={vacancesService}
				onSortir={() => {}}
			/>,
		)

		const tablist = screen.getByRole('tablist')
		const onglets = within(tablist).getAllByRole('tab')
		expect(onglets).toHaveLength(3)
		const ongletsSelectionnes = onglets.filter(
			(onglet) => onglet.getAttribute('aria-selected') === 'true',
		)
		expect(ongletsSelectionnes).toHaveLength(1)

		const radiogroup = screen.getByRole('radiogroup', { name: 'Période' })
		expect(radiogroup).not.toBe(tablist)
		expect(within(radiogroup).getAllByRole('radio')).toHaveLength(3)
	})

	it('clic sur un onglet bascule le panneau, un seul reste selectionne et rendu', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		const vacancesService = creerVacancesServiceFactice()

		render(
			<EcranStatistiques
				ecran={ECRAN_STATISTIQUES}
				seanceService={seanceService}
				modeleService={modeleService}
				vacancesService={vacancesService}
				onSortir={() => {}}
			/>,
		)

		await utilisateur.click(screen.getByRole('tab', { name: 'Graphique' }))

		const onglets = screen.getAllByRole('tab')
		const selectionnes = onglets.filter(
			(onglet) => onglet.getAttribute('aria-selected') === 'true',
		)
		expect(selectionnes).toHaveLength(1)
		expect(selectionnes[0]).toHaveTextContent('Graphique')
		expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
		// PanneauGraphique lit sourcesPeriode de facon asynchrone (comme
		// PanneauRapport) : le bouchon par defaut rend une etendue entierement
		// vide, donc l'etat vide de VueGraphique.tsx (supprime) -- porte
		// desormais par PanneauGraphique.tsx.
		await waitFor(() =>
			expect(screen.getByText('Pas encore de quoi tracer un graphique')).toBeInTheDocument(),
		)
		// Le texte visé est celui que l'it5 a POSÉ dans VueMoyennes.tsx. L'ancien
		// (« Aucune moyenne pour l'instant ») n'existe plus nulle part depuis que
		// cette tranche a remplacé les textes de la vue : l'assertion serait vraie
		// quoi qu'il arrive, donc verte sans rien mesurer.
		expect(screen.queryByText("Aucune référence pour l'instant")).not.toBeInTheDocument()
	})

	it('fleche droite puis fleche gauche deplacent selection et focus, Home et End vont aux extremes', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		const vacancesService = creerVacancesServiceFactice()

		render(
			<EcranStatistiques
				ecran={ECRAN_STATISTIQUES}
				seanceService={seanceService}
				modeleService={modeleService}
				vacancesService={vacancesService}
				onSortir={() => {}}
			/>,
		)

		const rapport = screen.getByRole('tab', { name: 'Rapport' })
		const graphique = screen.getByRole('tab', { name: 'Graphique' })
		const moyennes = screen.getByRole('tab', { name: 'Moyennes' })

		rapport.focus()
		await utilisateur.keyboard('{ArrowRight}')
		expect(graphique).toHaveFocus()
		expect(graphique).toHaveAttribute('aria-selected', 'true')
		expect(rapport).toHaveAttribute('aria-selected', 'false')

		await utilisateur.keyboard('{ArrowLeft}')
		expect(rapport).toHaveFocus()
		expect(rapport).toHaveAttribute('aria-selected', 'true')

		await utilisateur.keyboard('{End}')
		expect(moyennes).toHaveFocus()
		expect(moyennes).toHaveAttribute('aria-selected', 'true')

		await utilisateur.keyboard('{Home}')
		expect(rapport).toHaveFocus()
		expect(rapport).toHaveAttribute('aria-selected', 'true')
	})

	it('fleche droite depuis le dernier onglet boucle sur le premier', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		const vacancesService = creerVacancesServiceFactice()

		render(
			<EcranStatistiques
				ecran={ECRAN_STATISTIQUES}
				seanceService={seanceService}
				modeleService={modeleService}
				vacancesService={vacancesService}
				onSortir={() => {}}
			/>,
		)

		const rapport = screen.getByRole('tab', { name: 'Rapport' })
		const moyennes = screen.getByRole('tab', { name: 'Moyennes' })

		moyennes.focus()
		await utilisateur.keyboard('{ArrowRight}')
		expect(rapport).toHaveFocus()
		expect(rapport).toHaveAttribute('aria-selected', 'true')
	})
})
