import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Modele } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EcranCatalogue } from '../components/EcranCatalogue'

/**
 * Tests de composant d'`EcranCatalogue`, itération 1 de `catalogue`
 * (`.claude/raffinage/catalogue-it1.plan.md` §7) : état vide (texte + accès
 * « + », CA-CAT-1), état rempli (ordre rendu par `lister()`, jamais un re-tri
 * côté écran, troncature du nom en CSS, CA-CAT-2).
 *
 * Étendus itération 3 (`.claude/raffinage/catalogue-it3.plan.md` §5 lot 2,
 * §7, §8 désaccord 8) : `onOuvrirModele` requis sur chaque rendu (aucun
 * nouveau callback de rafraîchissement — QA Objection 3 rejetée, `catalogue-
 * it3.plan.md` §8) ; deux describe en fin de fichier exercent RÉELLEMENT le
 * chemin `useRafraichirAuRetour` existant (`auSommet` false→true simulé via
 * `rerender`, même patron que `EcranProduction.test.tsx`), pas seulement
 * `auSommet={true}` codé en dur comme les rendus ci-dessus.
 *
 * Étendus itération 8 (`.claude/raffinage/catalogue-it8.plan.md` §5 lot 1,
 * §7, CA-CAT-8, KR-041) : `seanceService`/`onDemarree` requis sur chaque
 * rendu (10 sites) — `seanceService` par défaut (`creerSeanceServiceFactice`
 * sans surcharge, `creerEtDemarrer` lève si appelé sans l'avoir prévu, aucun
 * test ci-dessous ne tape Démarrer).
 *
 * **2026-08-22** : le describe final n'exerce plus le CÂBLAGE du verrou — il
 * est devenu une **sentinelle négative**, plus aucune ligne ne portant de
 * bouton Démarrer. L'instrument de câblage KR-041 (seul à distinguer « une
 * instance de `useDemarrageModele` en tête » de « une instance par ligne »)
 * est retiré **avec sa cible** : sans déclencheur, il n'y a plus rien à
 * exercer. Le verrou lui-même reste vivant et épinglé ailleurs —
 * `useDemarrageModele.test.ts` et `EcranModele`. KR-041 n'est pas refermée,
 * elle est **inatteignable depuis cet écran**.
 */

const ECRAN_CATALOGUE: EcranCourant = { id: 'catalogue', titre: 'Catalogue', presentation: 'push' }

const TEXTE_ETAT_VIDE =
	"Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste."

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

/**
 * Bouchon partagé (itération 8) — aucun test de ce fichier hors le describe
 * de câblage ne tape Démarrer : `creerEtDemarrer` non surchargé lève par
 * construction (`creerSeanceServiceFactice`), donc un déclenchement non
 * prévu rougirait au lieu de résoudre en silence.
 */
const seanceService = creerSeanceServiceFactice()

describe('EcranCatalogue — etat vide (CA-CAT-1)', () => {
	it('affiche le titre Catalogue en tete, meme quand la liste est vide', async () => {
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })
		render(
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
		expect(await screen.findByRole('heading', { name: 'Catalogue' })).toBeInTheDocument()
	})

	it('etat vide n apparait pas avant resolution de la premiere lecture', async () => {
		let resoudre: (valeur: readonly Modele[]) => void = () => {}
		const attente = new Promise<readonly Modele[]>((resolve) => {
			resoudre = resolve
		})
		const modeleService = creerModeleServiceFactice({ lister: () => attente })

		render(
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

		expect(screen.queryByText(TEXTE_ETAT_VIDE)).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Ajouter un modèle' })).not.toBeInTheDocument()

		resoudre([])
		expect(await screen.findByText(TEXTE_ETAT_VIDE)).toBeInTheDocument()
	})

	it('affiche le texte d invite unique et le bouton d ajout est actif, sans aucune donnee d exemple', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrirCreation = jest.fn()
		const modeleService = creerModeleServiceFactice({ lister: async () => [] })

		render(
			<EcranCatalogue
				ecran={ECRAN_CATALOGUE}
				modeleService={modeleService}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirCreation={onOuvrirCreation}
				onOuvrirModele={jest.fn()}
				onDemarree={jest.fn()}
				auSommet
			/>,
		)

		expect(await screen.findByText(TEXTE_ETAT_VIDE)).toBeInTheDocument()
		expect(screen.queryByRole('listitem')).not.toBeInTheDocument()

		const bouton = screen.getByRole('button', { name: 'Ajouter un modèle' })
		expect(bouton).not.toHaveAttribute('aria-disabled')
		await utilisateur.click(bouton)
		expect(onOuvrirCreation).toHaveBeenCalledTimes(1)
	})
})

describe('EcranCatalogue — etat rempli (CA-CAT-2)', () => {
	it('respecte l ordre rendu par lister(), jamais un re-tri cote ecran, prix formates, nom long non casse (troncature CSS)', async () => {
		const NOM_LONG = 'Mobile en bois flotte et coton biologique avec pompons multicolores'
		// Ordre ASCENDANT de prixMajLe (100 puis 900) : si l'ecran re-triait par
		// prixMajLe decroissant (comme le fait deja ModeleService.lister()), l'ordre
		// DOM serait inverse. On verifie donc que l'ecran fait confiance a
		// l'ordre rendu, sans le recalculer lui-meme.
		const modeles: readonly Modele[] = [
			creerModele({ id: 'm1', libelle: 'Ancien', prixUnitaire: 12, prixMajLe: 100 }),
			creerModele({ id: 'm2', libelle: NOM_LONG, prixUnitaire: 42.5, prixMajLe: 900 }),
		]
		const modeleService = creerModeleServiceFactice({ lister: async () => modeles })

		const { container } = render(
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

		const lignes = await screen.findAllByRole('listitem')
		expect(lignes).toHaveLength(2)
		expect(lignes[0]).toHaveTextContent('Ancien')
		expect(lignes[0]).toHaveTextContent('12,00 €')
		expect(lignes[1]).toHaveTextContent(NOM_LONG)
		expect(lignes[1]).toHaveTextContent('42,50 €')

		// Troncature CSS : la classe qui porte white-space:nowrap/overflow:hidden/
		// text-overflow:ellipsis est bien appliquee au nom, meme long (identity-obj-
		// proxy mappe la classe CSS module a son nom litteral, jest.config.cjs).
		const nomLong = within(lignes[1] as HTMLElement).getByText(NOM_LONG)
		expect(nomLong.className).toContain('nom')
		expect(container.querySelectorAll('li')).toHaveLength(2)
	})

	it('n affiche pas le texte d etat vide quand la liste est remplie', async () => {
		const modeleService = creerModeleServiceFactice({ lister: async () => [creerModele()] })

		render(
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

		expect(await screen.findByText('Vache')).toBeInTheDocument()
		expect(screen.queryByText(TEXTE_ETAT_VIDE)).not.toBeInTheDocument()
	})
})

describe('EcranCatalogue — rafraichissement reel au retour (CA-CAT-6, catalogue-it3.plan.md §8 desaccord 8)', () => {
	it('retour simule (auSommet false->true) relit lister(), la ligne supprimee/archivee disparait', async () => {
		let appels = 0
		const modeleService = creerModeleServiceFactice({
			lister: () => {
				appels += 1
				// Premiere lecture (montage) : deux modeles. Deuxieme lecture
				// (rafraichissement au retour, apres suppression/archivage depuis la
				// fiche) : un seul reste -- la meme instance de service ne rend PAS
				// deux fois la meme chose, ce qui est ce que prouve ce test.
				if (appels === 1) {
					return Promise.resolve([
						creerModele({ id: 'm1', libelle: 'Vache' }),
						creerModele({ id: 'm2', libelle: 'Mobile' }),
					])
				}
				return Promise.resolve([creerModele({ id: 'm2', libelle: 'Mobile' })])
			},
		})

		const { rerender } = render(
			<EcranCatalogue
				ecran={ECRAN_CATALOGUE}
				modeleService={modeleService}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirCreation={jest.fn()}
				onOuvrirModele={jest.fn()}
				onDemarree={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByText('Vache')
		expect(screen.getByText('Mobile')).toBeInTheDocument()

		// Passage a auSommet:true -- simule le retour depuis la fiche du modele
		// (App.tsx ne demonte jamais Catalogue quand il pousse Modele d'objet
		// par-dessus, KR-026) : useRafraichirAuRetour declenche la seconde lecture.
		rerender(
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

		await waitFor(() => expect(screen.queryByText('Vache')).not.toBeInTheDocument())
		expect(screen.getByText('Mobile')).toBeInTheDocument()
		expect(appels).toBe(2)
	})
})

describe('EcranCatalogue — etat vide apres retrait du dernier modele (CA-CAT-1, CA-CAT-6)', () => {
	it('dernier modele supprime/archive : etat vide affiche apres le retour, jamais une liste blanche', async () => {
		let appels = 0
		const modeleService = creerModeleServiceFactice({
			lister: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([creerModele({ id: 'm1', libelle: 'Vache' })])
				}
				return Promise.resolve([])
			},
		})

		const { rerender } = render(
			<EcranCatalogue
				ecran={ECRAN_CATALOGUE}
				modeleService={modeleService}
				seanceService={seanceService}
				onSortir={jest.fn()}
				onOuvrirCreation={jest.fn()}
				onOuvrirModele={jest.fn()}
				onDemarree={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByText('Vache')
		expect(screen.queryByText(TEXTE_ETAT_VIDE)).not.toBeInTheDocument()

		rerender(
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

		expect(await screen.findByText(TEXTE_ETAT_VIDE)).toBeInTheDocument()
		expect(screen.queryByText('Vache')).not.toBeInTheDocument()
		expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
	})
})

/**
 * SENTINELLE NEGATIVE, posee le 2026-08-22 sur arbitrage de l utilisatrice —
 * plus aucune LIGNE du Catalogue ne porte de bouton Demarrer. Le geste reste
 * sur la fiche du modele (`EcranModele`), teste la-bas.
 *
 * Elle remplace le test de cablage du verrou d it8 (KR-041), qui tapait deux
 * lignes coup sur coup pour prouver qu UNE seule instance de
 * `useDemarrageModele` etait montee en tete de l ecran. Ce test n a plus de
 * cible : il ne reste aucun bouton a taper. **KR-041 n est pas refermee, elle
 * est devenue inatteignable depuis cet ecran** — le verrou reste monte, inerte,
 * et son cablage part avec le nettoyage reporte (voir `open_questions` de la
 * spec). Le jour ou un bouton reviendrait sur la ligne, ce test-ci rougirait
 * AVANT que le verrou ne redevienne un sujet, ce qui est l ordre voulu.
 */
describe('EcranCatalogue — plus aucun demarrage depuis une ligne (arbitrage 2026-08-22)', () => {
	it('la liste rendue ne porte aucun bouton Demarrer, quel que soit le nombre de lignes', async () => {
		const modeles: readonly Modele[] = [
			creerModele({ id: 'm1', libelle: 'Vache' }),
			creerModele({ id: 'm2', libelle: 'Mouton' }),
		]
		const modeleService = creerModeleServiceFactice({ lister: async () => modeles })
		const creerEtDemarrer = jest.fn()
		const seanceServiceLocal = creerSeanceServiceFactice({ creerEtDemarrer })

		render(
			<EcranCatalogue
				ecran={ECRAN_CATALOGUE}
				modeleService={modeleService}
				seanceService={seanceServiceLocal}
				onSortir={jest.fn()}
				onOuvrirCreation={jest.fn()}
				onOuvrirModele={jest.fn()}
				onDemarree={jest.fn()}
				auSommet
			/>,
		)

		// Les deux lignes sont bien rendues : la sentinelle porte sur l absence
		// du bouton, jamais sur une liste qui n aurait pas fini de charger.
		expect(await screen.findByText('Vache')).toBeInTheDocument()
		expect(screen.getByText('Mouton')).toBeInTheDocument()

		expect(screen.queryByRole('button', { name: /Démarrer/ })).toBeNull()

		// Le COMPTE, pas seulement le libelle : un controle reintroduit sous un
		// autre nom (« Lancer mouton ») passerait la requete ci-dessus. Chaque
		// ligne ne porte qu un bouton, celui qui ouvre la fiche.
		screen.getAllByRole('listitem').forEach((ligne) => {
			expect(within(ligne).getAllByRole('button')).toHaveLength(1)
		})

		expect(creerEtDemarrer).not.toHaveBeenCalled()
	})
})
