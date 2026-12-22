import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { TEXTE_AUCUNE_PROPOSITION } from '../../../brain/components'
import { creerEventBus } from '../../../brain/EventBus'
import { creerModeleService } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { Seance } from '../../../brain/SeanceService'
import { creerSeanceService } from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import type { Horloge } from '../../../brain/utils/temps'
import { EcranNouvelleSeance } from '../components/EcranNouvelleSeance'

/**
 * Tests de composant de l'écran « Nouvelle séance » (modale, `src/routes.ts`) —
 * production-it3.plan.md §7, lot `ecran-nouvelle-seance`. Le service de séance
 * est un bouchon (`creerSeanceServiceFactice`) : ce fichier porte sur le contrat
 * du COMPOSANT (ce qu'il rend, ce qu'il appelle, ce qu'il n'appelle pas deux
 * fois), pas sur celui de `SeanceService.creerEtDemarrer`/`creerSansDemarrer`,
 * éprouvés dans `src/brain/tests/demarrageSeance.test.ts` (lot `contrat`).
 *
 * Itération 9 de `catalogue` (.claude/raffinage/catalogue-it9.plan.md §5 lot 2,
 * §7, HISTORIQUE) : la rangée de suggestions basculait de `raccourcisCatalogue`
 * (vivier déjà tronqué à 4) à `ModeleService.suggestionsCatalogue()` (vivier
 * complet) + `resserrerParSaisie` câblé dans l'écran (filtre par saisie, puis
 * troncature à 4). La rangée ne quitte plus le DOM à zéro correspondance.
 *
 * Itération 2 d'`autocompletion-reference` (branche A,
 * `.claude/raffinage/autocompletion-reference-it2.plan.md` §3) : le champ
 * devient un `combobox` avec menu ancré (`propositions`/`texteAucuneProposition`
 * reliés au même `useMemo` que la rangée, KR-043) — c'est désormais le panneau
 * du menu, jamais la rangée, qui porte `TEXTE_AUCUNE_PROPOSITION`.
 */

const ECRAN_NOUVELLE_SEANCE: EcranCourant = {
	id: 'nouvelle-seance',
	titre: 'Nouvelle séance',
	presentation: 'modale',
}

const SEANCE_DEMARREE: Seance = {
	id: 's1',
	reference: 'vache',
	statut: 'demarre',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 0,
}

const SEANCE_NOUVEAU: Seance = {
	id: 's2',
	reference: 'vache',
	statut: 'nouveau',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 0,
}

function creerHorlogePilotee(instantInitial: number): {
	maintenant: Horloge
	avancerDe(ms: number): void
} {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

const T0 = 1_785_000_000_000
const DIX_MINUTES_MS = 10 * 60 * 1000

describe('EcranNouvelleSeance', () => {
	it('Creer et demarrer appelle creerEtDemarrer puis onCreee (CA-FRM-6)', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest.fn(async (_reference: string) => SEANCE_DEMARREE)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice()
		const onCreee = jest.fn()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(screen.getByRole('button', { name: 'Créer et démarrer' }))

		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(creerEtDemarrer).toHaveBeenCalledWith('vache')
	})

	it('Creer sans demarrer appelle creerSansDemarrer puis onCreee (CA-FRM-6)', async () => {
		const utilisateur = userEvent.setup()
		const creerSansDemarrer = jest.fn(async (_reference: string) => SEANCE_NOUVEAU)
		const seanceService = creerSeanceServiceFactice({ creerSansDemarrer })
		const modeleService = creerModeleServiceFactice()
		const onCreee = jest.fn()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(screen.getByRole('button', { name: 'Créer sans démarrer' }))

		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
		expect(creerSansDemarrer).toHaveBeenCalledTimes(1)
		expect(creerSansDemarrer).toHaveBeenCalledWith('vache')
	})

	it('un rejet de creerEtDemarrer ne navigue pas et laisse les CTA reutilisables', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest
			.fn<Promise<Seance>, [string]>()
			.mockRejectedValueOnce(new Error('panne'))
			.mockResolvedValueOnce(SEANCE_DEMARREE)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice()
		const onCreee = jest.fn()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		const bouton = screen.getByRole('button', { name: 'Créer et démarrer' })

		await utilisateur.click(bouton)
		await waitFor(() => expect(creerEtDemarrer).toHaveBeenCalledTimes(1))
		expect(onCreee).not.toHaveBeenCalled()

		// Le verrou est relâché dans le `finally`, y compris sur rejet : sans ça, un
		// échec réseau condamnerait les deux CTA jusqu'au remontage.
		await utilisateur.click(bouton)
		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
		expect(creerEtDemarrer).toHaveBeenCalledTimes(2)
	})

	it('les deux CTA sont bloques sans reference', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest.fn()
		const creerSansDemarrer = jest.fn()
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer, creerSansDemarrer })
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const boutonDemarrer = await screen.findByRole('button', { name: 'Créer et démarrer' })
		const boutonAttente = screen.getByRole('button', { name: 'Créer sans démarrer' })
		expect(boutonDemarrer).toHaveAttribute('aria-disabled', 'true')
		expect(boutonAttente).toHaveAttribute('aria-disabled', 'true')

		await utilisateur.click(boutonDemarrer)
		await utilisateur.click(boutonAttente)

		expect(creerEtDemarrer).not.toHaveBeenCalled()
		expect(creerSansDemarrer).not.toHaveBeenCalled()
	})

	it('une reference avec seulement des espaces reste bloquee (trim)', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest.fn()
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, '   ')
		const bouton = screen.getByRole('button', { name: 'Créer et démarrer' })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		await utilisateur.click(bouton)

		expect(creerEtDemarrer).not.toHaveBeenCalled()
	})

	it('verrou anti-double-tap partage : un clic sur chaque CTA ne cree qu une seule seance (KR-009)', async () => {
		let resoudre: (() => void) | undefined
		const creerEtDemarrer = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = () => resolve(SEANCE_DEMARREE)
				}),
		)
		const creerSansDemarrer = jest.fn(async () => SEANCE_NOUVEAU)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer, creerSansDemarrer })
		const modeleService = creerModeleServiceFactice()
		const onCreee = jest.fn()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'vache' } })

		const boutonDemarrer = screen.getByRole('button', { name: 'Créer et démarrer' })
		const boutonAttente = screen.getByRole('button', { name: 'Créer sans démarrer' })

		// Deux clics rapides sur les DEUX CTA, avant résolution du premier : le
		// verrou est PARTAGÉ (contrat de design §3, KR-009) — un tap sur chacun ne
		// doit pas créer deux séances.
		fireEvent.click(boutonDemarrer)
		fireEvent.click(boutonAttente)

		expect(creerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(creerSansDemarrer).not.toHaveBeenCalled()

		resoudre?.()
		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
	})

	/**
	 * Retrait des pastilles (2026-08-28, demande utilisatrice) : ce test
	 * mesurait la structure de la rangée à 0 et à 4 pastilles. Il mesure
	 * désormais l'assertion PLUS FORTE que le retrait rend possible — un
	 * catalogue peuplé ne pose RIEN à l'écran tant que l’artisane n'a pas tapé.
	 * Trois boutons dans les deux cas : les deux CTA et la croix de sortie.
	 *
	 * jsdom n'implemente aucun moteur de layout (KR-060) : la tenue en une
	 * hauteur reste une porte humaine, jamais assertee ici.
	 */
	it('rien ne s affiche avant la frappe, catalogue vide comme catalogue peuple', async () => {
		const seanceService = creerSeanceServiceFactice()
		const catalogueVide = creerModeleServiceFactice()
		const { unmount } = render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={catalogueVide}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)
		await screen.findByRole('combobox', { name: 'Référence de la création' })
		expect(screen.getAllByRole('button')).toHaveLength(3)
		unmount()

		const cataloguePeuple = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['vache', 'mobile foret', 'poupee', 'renard'],
		})
		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={cataloguePeuple}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)
		await screen.findByRole('combobox', { name: 'Référence de la création' })
		// Le menu est fermé à champ vide : quatre créations au vivier, zéro
		// bouton de plus. C'est exactement ce que le retrait des pastilles
		// change — avant, il y en aurait eu sept.
		expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
		expect(screen.getAllByRole('button')).toHaveLength(3)
	})

	it('garde le champ reference validable sans selection de pilule quand saisie ne correspond a rien', async () => {
		const utilisateur = userEvent.setup()
		const creerEtDemarrer = jest.fn(async (_reference: string) => SEANCE_DEMARREE)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['Vache a bascule'],
		})
		const onCreee = jest.fn()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'Mobile foret unique')

		await screen.findByText(TEXTE_AUCUNE_PROPOSITION)
		const bouton = screen.getByRole('button', { name: 'Créer et démarrer' })
		expect(bouton).not.toHaveAttribute('aria-disabled')

		await utilisateur.click(bouton)

		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
		expect(creerEtDemarrer).toHaveBeenCalledWith('Mobile foret unique')
	})

	/**
	 * Itération 5/6 de `catalogue` (§6 critères 1 et 3, §7) : preuve
	 * d'INTÉGRATION, pas de rendu — `ModeleService` et `SeanceService` RÉELS,
	 * adossés au même `persistance`/`horloge`, comme `EcranAccueil.test.tsx`
	 * (« selectionner un raccourci… », it5). Un mock de `suggestionsCatalogue`
	 * renvoyant une liste fixe ne prouverait rien sur le filtrage lui-même
	 * (CA-CAT-4/CA-CAT-6) — seul un catalogue et un historique réels le peuvent.
	 * Mis à jour à l'itération 9 (#41) : l'écran câble `resserrerParSaisie`, il ne
	 * recode pas le filtre — les fondations restent celles de `ModeleService.
	 * suggestionsCatalogue()` (union ordonnée, non tronquée).
	 */
	it('propositions du menu filtrees au catalogue actif, triees par frequence', async () => {
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)
		const seanceService = creerSeanceService({
			persistance,
			bus,
			maintenant: horloge.maintenant,
		})
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: seanceService,
		})

		async function chronometrer(reference: string): Promise<void> {
			const seance = await seanceService.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await seanceService.pauser(seance.id)
			horloge.avancerDe(DIX_MINUTES_MS)
		}

		// Frequence decroissante voulue : vache (3) > mobile foret (2) > lapin (1).
		await chronometrer('vache')
		await chronometrer('vache')
		await chronometrer('vache')
		await chronometrer('mobile foret')
		await chronometrer('mobile foret')
		await chronometrer('lapin')
		// « renard » est aussi fabrique et catalogue, mais ARCHIVE ensuite : il ne
		// doit plus apparaitre (CA-CAT-6), malgre une frequence non nulle.
		await chronometrer('renard')

		await modeleService.creer('vache', 10)
		await modeleService.creer('mobile foret', 12)
		await modeleService.creer('lapin', 8)
		const creationRenard = await modeleService.creer('renard', 9)
		await modeleService.archiver(creationRenard.modele.id)

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		// Le menu ne s'ouvre qu'à la frappe. « a » est contenu par « vache »,
		// « lapin » ET « renard » — c'est ce qui rend l'exclusion de l'archivée
		// observable : sans le filtre de CA-CAT-6, « renard » serait ici.
		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'a' } })

		const options = await screen.findAllByRole('option')
		const noms = options.map((option) => option.textContent)
		// L'ordre est celui du CLASSEMENT (vache 3 fabrications, lapin 1), jamais
		// celui du catalogue — où « lapin » a été créé après « vache » mais avec
		// un prix plus bas. « renard » est archivé : absent malgré sa fréquence.
		expect(noms).toEqual(['vache', 'lapin'])
	})

	/**
	 * Contrainte dure du plan (catalogue-it6.plan.md §5 lot 1, contrainte 3) : la
	 * simple disparition des anciennes surcharges ne prouverait rien, le bouchon
	 * `creerSeanceServiceFactice` rendant déjà `[]` par défaut pour
	 * `referencesFrequentes` — un espion explicite est la seule preuve. Mis à jour
	 * à l'itération 9 : la source est désormais `suggestionsCatalogue()`, sans
	 * argument.
	 */
	it('n appelle jamais seanceService.referencesFrequentes', async () => {
		const seanceService = creerSeanceServiceFactice()
		const espionReferencesFrequentes = jest.spyOn(seanceService, 'referencesFrequentes')
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['vache'],
		})
		const espionSuggestionsCatalogue = jest.spyOn(modeleService, 'suggestionsCatalogue')

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		await screen.findByRole('combobox', { name: 'Référence de la création' })

		expect(espionSuggestionsCatalogue).toHaveBeenCalledWith()
		expect(espionReferencesFrequentes).not.toHaveBeenCalled()
	})

	it('catalogue vide : aucune proposition, champ libre (non-regression)', async () => {
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		expect(champ).toHaveValue('')
		expect(champ).toHaveAttribute('placeholder', 'vache, mobile forêt…')
		// Aucun message (saisie vide) : seuls les deux CTA et la croix de sortie.
		expect(screen.getAllByRole('button')).toHaveLength(3)
	})

	/**
	 * Test de séquence de rendu (UX, tour 2, contrat de design §3) : avant
	 * résolution de `suggestionsCatalogue`, seule la coquille vide (formulaire
	 * absent du DOM) ; après un seul flush, le corps entier apparaît ensemble —
	 * jamais en deux rendus successifs.
	 */
	it('porte de chargement : coquille seule puis corps entier en un flush', async () => {
		let resoudre: (valeur: readonly string[]) => void = () => {}
		const promesseSuggestions = new Promise<readonly string[]>((resolve) => {
			resoudre = resolve
		})
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => promesseSuggestions,
		})

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		// Avant résolution : coquille seule, formulaire absent du DOM.
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(screen.queryByText('Référence')).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Créer et démarrer' })).not.toBeInTheDocument()

		await act(async () => {
			resoudre(['vache'])
			// Draine largement la file de micro-tâches, comme
			// `EcranAccueil.test.tsx` « porte de chargement unique » : le nombre
			// exact de sauts internes n'a pas à être compté à la main.
			for (let tour = 0; tour < 20; tour += 1) {
				await Promise.resolve()
			}
		})

		// Le corps entier apparaît dans le même rendu : libellé, champ et les deux
		// CTA, jamais l'un avant l'autre.
		expect(screen.getByText('Référence')).toBeInTheDocument()
		expect(
			screen.getByRole('combobox', { name: 'Référence de la création' }),
		).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Créer et démarrer' })).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Créer sans démarrer' })).toBeInTheDocument()
	})

	/**
	 * Menu d'autocomplétion câblé sur cet écran — itération 2 d'
	 * `autocompletion-reference`, `.claude/raffinage/autocompletion-reference-it2.plan.md`
	 * §7. La primitive elle-même est éprouvée dans
	 * `src/brain/tests/ReferenceField.test.tsx` (forme du contrat, clavier) : ce qui
	 * se prouve ICI est le câblage propre à « Nouvelle séance » — `propositions`
	 * relié au même `useMemo` que la rangée (KR-043), et la branche A (le message
	 * quitte la rangée pour le panneau).
	 */
	it('le menu propose une creation dont la saisie est une sous chaine', async () => {
		const utilisateur = userEvent.setup()
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['Ourson à bascule', 'Mouton'],
		})

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'bascule')

		const options = await screen.findAllByRole('option')
		expect(options).toHaveLength(1)
		expect(options[0]).toHaveTextContent('Ourson à bascule')
	})

	it('menu ferme a champ vide, ouvert au premier caractere', async () => {
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['vache'],
		})

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
		expect(champ).toHaveAttribute('aria-expanded', 'false')

		fireEvent.change(champ, { target: { value: 'v' } })

		expect(await screen.findByRole('listbox')).toBeInTheDocument()
		expect(champ).toHaveAttribute('aria-expanded', 'true')
	})

	it('fleches puis Entree remplissent le champ sans creer de seance', async () => {
		const creerEtDemarrer = jest.fn()
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['Vache a bascule', 'Vache noire', 'Mouton'],
		})

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'Vache' } })
		await screen.findAllByRole('option')

		fireEvent.keyDown(champ, { key: 'ArrowDown' })
		fireEvent.keyDown(champ, { key: 'ArrowDown' })
		fireEvent.keyDown(champ, { key: 'ArrowUp' })
		fireEvent.keyDown(champ, { key: 'Enter' })

		expect(champ).toHaveValue('Vache a bascule')
		expect(creerEtDemarrer).not.toHaveBeenCalled()
	})

	it('zero correspondance rend le message une seule fois', async () => {
		const seanceService = creerSeanceServiceFactice()
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['Vache a bascule'],
		})

		const { container } = render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'zzzzz' } })

		const statut = await screen.findByRole('status')
		expect(statut).toHaveTextContent(TEXTE_AUCUNE_PROPOSITION)
		expect(screen.getAllByText(TEXTE_AUCUNE_PROPOSITION)).toHaveLength(1)
		// Le panneau vit hors du sous-arbre de l'écran (portail). L'assertion visait
		// la rangée de pastilles, retirée le 2026-08-28 ; elle vise désormais le
		// corps entier — même invariant, portée plus large : le message ne s'insère
		// nulle part dans l'écran, il vit dans le portail.
		expect(container.contains(statut)).toBe(false)
	})

	it('zero correspondance laisse les deux CTA actionnables', async () => {
		const creerEtDemarrer = jest.fn(async (_reference: string) => SEANCE_DEMARREE)
		const seanceService = creerSeanceServiceFactice({ creerEtDemarrer })
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: async () => ['Vache a bascule'],
		})
		const onCreee = jest.fn()
		const utilisateur = userEvent.setup()

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={onCreee}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'Mobile foret unique' } })
		await screen.findByRole('status')

		const boutonPrimaire = screen.getByRole('button', { name: 'Créer et démarrer' })
		const boutonSecondaire = screen.getByRole('button', { name: 'Créer sans démarrer' })
		expect(boutonPrimaire).not.toHaveAttribute('aria-disabled')
		expect(boutonSecondaire).not.toHaveAttribute('aria-disabled')

		await utilisateur.click(boutonPrimaire)
		await waitFor(() => expect(onCreee).toHaveBeenCalledTimes(1))
		expect(creerEtDemarrer).toHaveBeenCalledWith('Mobile foret unique')
	})

	/**
	 * Test #1 du plan (.claude/raffinage/autocompletion-reference-it3.plan.md
	 * §7, KR-059) — services RÉELS (§ 8 nº 7) : un bouchon à liste fixe ne peut
	 * pas voir un vivier composé de travers. La moitié « absente de la rangée »
	 * est tombée avec la rangée (2026-08-28) ; ce qui reste, et qui compte, est
	 * qu'une création cataloguée SANS AUCUNE séance soit bien proposable au menu
	 * — c'est l'UNION, pas l'intersection.
	 */
	it('une creation cataloguee jamais fabriquee reste proposable au menu', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const bus = creerEventBus()
		const horloge = creerHorlogePilotee(T0)
		const seanceService = creerSeanceService({
			persistance,
			bus,
			maintenant: horloge.maintenant,
		})
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: seanceService,
		})

		async function chronometrer(reference: string): Promise<void> {
			const seance = await seanceService.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await seanceService.pauser(seance.id)
			horloge.avancerDe(DIX_MINUTES_MS)
		}

		await chronometrer('vache')
		await chronometrer('mobile foret')
		await chronometrer('lapin')

		await modeleService.creer('vache', 10)
		await modeleService.creer('mobile foret', 12)
		await modeleService.creer('lapin', 8)
		// Cataloguée, jamais fabriquée : proposable au menu, en queue d'union.
		await modeleService.creer('Ourson a bascule', 9)

		render(
			<EcranNouvelleSeance
				ecran={ECRAN_NOUVELLE_SEANCE}
				seanceService={seanceService}
				modeleService={modeleService}
				onSortir={jest.fn()}
				onCreee={jest.fn()}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'Ourson')

		const options = await screen.findAllByRole('option')
		expect(options).toHaveLength(1)
		expect(options[0]).toHaveTextContent('Ourson a bascule')
	})
})
