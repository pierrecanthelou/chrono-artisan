import { render, screen } from '@testing-library/react'

import { creerEventBus } from '../../../brain/EventBus'
import { creerModeleService, type ModeleService } from '../../../brain/ModeleService'
import { cleSeance } from '../../../brain/persistenceKeys'
import type { EcranCourant } from '../../../brain/Router'
import { creerSeanceService, type Seance, type SeanceService } from '../../../brain/SeanceService'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { EcranCatalogue } from '../components/EcranCatalogue'

/**
 * Non-flash de l'état vide pendant l'amorçage — itération 4 de `catalogue`
 * (`.claude/raffinage/catalogue-it4.plan.md` § 3, § 6 critère 7).
 *
 * La garantie est **fonctionnelle, pas visuelle** : aucun écran, aucun texte,
 * aucun composant nouveau. La porte de chargement d'`EcranCatalogue` (itération 1)
 * absorbe déjà le délai, à une condition — que `ModeleService.lister()` attende la
 * promesse d'amorçage avant de résoudre. Cette condition-là est assertée côté
 * `brain/` (`ModeleService.test.ts`, « attend l amorcage en vol ») ; **ce
 * fichier-ci est sa moitié écran**, et les deux ne valent qu'ensemble : la
 * première sans la seconde ne dit rien de ce que l’artisane voit, la seconde sans la
 * première serait verte par ordonnancement de microtâches plutôt que par
 * construction.
 *
 * Services **réels** (`ModeleService` + `SeanceService` sur une même persistance
 * factice), jamais le bouchon `modeleServiceFactice` : c'est justement l'ordre des
 * promesses qu'on éprouve, et un bouchon le déciderait lui-même.
 *
 * Le déclenchement imite `main.tsx` — appelé avant le premier rendu, sans être
 * attendu.
 */

const ECRAN_CATALOGUE: EcranCourant = { id: 'catalogue', titre: 'Catalogue', presentation: 'push' }

/** Recopié d'`EcranCatalogue.tsx` — texte canonique CA-CAT-1, `textes_exacts`. */
const TEXTE_ETAT_VIDE =
	"Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste."

const MARDI_4_AOUT_9H = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()

function seanceSemee(options: {
	readonly id: string
	readonly reference: string
	readonly statut: Seance['statut']
	readonly prixUnitaire: number | null
}): Seance {
	return {
		id: options.id,
		reference: options.reference,
		statut: options.statut,
		quantite: 3,
		prixUnitaire: options.prixUnitaire,
		creeeLe: MARDI_4_AOUT_9H,
	}
}

/**
 * Monte les services comme `main.tsx` les monte — catalogue vide, marqueur absent,
 * horloge injectée (KR-002). Rend aussi `seanceService` (itération 8) : requis
 * par `EcranCatalogue` depuis `catalogue-it8.plan.md` §5 lot 1, KR-041 — déjà
 * construit ici, jamais un second bouchon distinct.
 */
function monterServices(seances: readonly Seance[]): {
	readonly modeleService: ModeleService
	readonly seanceService: SeanceService
} {
	const donneesInitiales: Record<string, unknown> = {}
	for (const seance of seances) {
		donneesInitiales[cleSeance(seance.id)] = seance
	}
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const maintenant = () => MARDI_4_AOUT_9H
	const seanceService = creerSeanceService({ persistance, bus: creerEventBus(), maintenant })
	const modeleService = creerModeleService({ persistance, maintenant, seances: seanceService })
	return { modeleService, seanceService }
}

function rendreEcran(modeleService: ModeleService, seanceService: SeanceService) {
	return render(
		<EcranCatalogue
			ecran={ECRAN_CATALOGUE}
			modeleService={modeleService}
			seanceService={seanceService}
			onSortir={jest.fn()}
			onOuvrirCreation={jest.fn()}
			onOuvrirModele={jest.fn()}
			onDemarree={jest.fn()}
			auSommet
		/>,
	)
}

describe('amorcage du catalogue — aucun flash de l etat vide (CA-CAT-1 non violee)', () => {
	it('historique riche et catalogue vide : l etat vide n apparait a aucune etape observable', async () => {
		const { modeleService, seanceService } = monterServices([
			seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			seanceSemee({ id: 's-2', reference: 'Mobile', statut: 'archive', prixUnitaire: 42 }),
		])

		// Toutes les étapes intermédiaires du DOM, pas seulement celles qu'une
		// assertion regarde : un flash dure un rendu, et un rendu ne s'observe pas
		// autrement qu'en enregistrant chaque mutation.
		const etatsObserves: string[] = []
		const observateur = new MutationObserver(() => {
			etatsObserves.push(document.body.textContent ?? '')
		})
		observateur.observe(document.body, { childList: true, subtree: true, characterData: true })

		// Déclenchement à l'identique de `main.tsx` : avant le premier rendu, sans être
		// attendu.
		const amorcage = modeleService.amorcerDepuisHistorique()
		rendreEcran(modeleService, seanceService)

		// Assertion SYNCHRONE, avant tout `findBy`/`waitFor` : à ce stade, l'écran est
		// dans sa porte de chargement (en-tête seul), pas dans l'état vide.
		expect(screen.queryByText(TEXTE_ETAT_VIDE)).not.toBeInTheDocument()
		expect(screen.queryByRole('listitem')).not.toBeInTheDocument()

		// Puis les lignes amorcées apparaissent — d'un seul coup, jamais après un
		// passage par la liste vide.
		expect(await screen.findByText('Vache')).toBeInTheDocument()
		expect(screen.getByText('Mobile')).toBeInTheDocument()
		expect(screen.queryByText(TEXTE_ETAT_VIDE)).not.toBeInTheDocument()

		await amorcage
		observateur.disconnect()
		expect(etatsObserves.some((etat) => etat.includes(TEXTE_ETAT_VIDE))).toBe(false)
	})

	it('sans aucune seance close exploitable, l etat vide s affiche normalement', async () => {
		// Contre-épreuve indispensable : sans elle, le test ci-dessus serait vert même
		// si l'état vide n'était plus rendu du tout. CA-CAT-1 reste entière — un
		// appareil sans historique exploitable voit toujours son invite.
		const { modeleService, seanceService } = monterServices([
			seanceSemee({ id: 's-1', reference: 'Vache', statut: 'demarre', prixUnitaire: 28 }),
		])

		const amorcage = modeleService.amorcerDepuisHistorique()
		rendreEcran(modeleService, seanceService)

		expect(await screen.findByText(TEXTE_ETAT_VIDE)).toBeInTheDocument()
		expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
		await amorcage
	})
})
