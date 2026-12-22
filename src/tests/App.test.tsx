import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { App } from '../App'
import { creerCreneauService } from '../brain/CreneauService'
import { creerEventBus } from '../brain/EventBus'
import { creerModeleService } from '../brain/ModeleService'
import { cleSeanceCourante, PREFIXE_CRENEAU } from '../brain/persistenceKeys'
import { creerReglagesService } from '../brain/ReglagesService'
import { creerRouter } from '../brain/Router'
import { creerSeanceService } from '../brain/SeanceService'
import { creerCreneauServiceFactice } from '../brain/tests/creneauServiceFactice'
import { creerPersistanceFactice } from '../brain/tests/persistanceFactice'
import { type Horloge } from '../brain/utils/temps'
import { creerVacancesService } from '../brain/VacancesService'
import { ECRAN_RACINE, ENTREES_MENU, routes } from '../routes'

/**
 * Test bout-en-bout du lot `cloture-ecran` (cloture-it1.plan.md §7, CA-FIN-1
 * moitié carte), étendu it2 (cloture-it2.plan.md §7) : la clôture passe
 * désormais par le dialogue de confirmation avant l'écriture. `App` est la
 * SEULE racine de composition qui relie `chronometre` et `cloture` — tap sur la
 * croix de clôture de la carte → écran de clôture poussé avec le bon `idSeance` →
 * saisie → clic sur le bouton prêt → dialogue de confirmation → confirmation
 * → enregistrement → retour Accueil, carte disparue. Service et routeur RÉELS
 * (`creerSeanceService`, `creerRouter` sur `src/routes.ts`) : seule la
 * persistance est un bouchon. Horloge injectée et pilotée à la main de bout
 * en bout — jamais l'horloge ambiante (KR-002).
 *
 * Étendu it3 (cloture-it3.plan.md §7, CA-FIN-7) : un ajustement de journée
 * s'intercale entre la saisie et la confirmation. +5 minutes REMPLACE le
 * cumul du jour affiché (30 min, flush de l'intervalle en cours fusionné
 * dans la vue), jamais ne s'y ajoute (KR-021) — le total versé vaut 35 min,
 * jamais 60.
 *
 * Étendu chronometre-it14 (demande utilisatrice 2026-08-24, point 16 *(b)*) :
 * le bouton-rangée unique « Terminer la séance » de l'Accueil est remplacé par
 * une croix PAR CARTE, dont le nom accessible porte la référence
 * (« Terminer la séance vache »). C'est ce nom-là que ce fichier tape désormais
 * — jamais « Terminer la séance » nu, qui ne nomme plus qu'un écran.
 *
 * Étendu production-it2 (§3.D du plan, CA-NAV-6/KR-026) : l'Accueil reste
 * monté, masqué, sous la clôture qu'il pousse — `getByText('vache')` et
 * `getByText('Terminer la séance')` matcheraient désormais deux nœuds (la
 * carte active masquée ET l'en-tête de clôture visible). Les requêtes visées
 * sont scopées à la région visible (`getByRole('region', { name: … })`,
 * `aria-hidden` exclu par défaut — même patron que `CoquilleEcran.test.tsx` /
 * `EcranAccueil.test.tsx`), jamais `getByText` nu sur ce passage.
 */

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
const TRENTE_MINUTES_MS = 30 * 60 * 1000
const CINQ_MINUTES_MS = 5 * 60 * 1000
const DIX_MINUTES_MS = 10 * 60 * 1000

function monter(instantInitial = T0) {
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(instantInitial)
	const seanceService = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	// `seances` est le port de lecture ajouté à l'itération 2 de `catalogue`
	// (`Pick<SeanceService, 'detailSeance'>`) : `App` ne branche pas le catalogue sur
	// la clôture — c'est `main.tsx` qui le fait — mais le service se construit avec.
	const modeleService = creerModeleService({
		persistance,
		maintenant: horloge.maintenant,
		seances: seanceService,
	})
	// Itération 1 de `reglages` — même `persistance` que les deux services
	// ci-dessus, aucune `Horloge` (ReglagesService.ts n'en a pas besoin).
	const reglagesService = creerReglagesService({ persistance })
	// Itération 1 de `vacances` (lot 2) — même `persistance`/`horloge` que
	// `seanceService` : `VacancesService.creer` lit l'horloge une seule fois
	// (CA-TEC-3), jamais l'horloge ambiante.
	const vacancesService = creerVacancesService({ persistance, maintenant: horloge.maintenant })
	const router = creerRouter(routes, ECRAN_RACINE)
	return {
		persistance,
		bus,
		horloge,
		seanceService,
		modeleService,
		reglagesService,
		vacancesService,
		router,
	}
}

/**
 * Navigue jusqu'à l'écran « Marchés / Boutiques » par le menu principal —
 * factorisée à l'itération 2 de `creneaux` (`.claude/raffinage/creneaux-it2.plan.md`
 * §5 lot 2) : partagée par les deux blocs bout-en-bout de `creneaux` ci-dessous,
 * jamais redéfinie deux fois dans ce fichier.
 */
async function allerSurMarchesBoutiques(
	utilisateur: ReturnType<typeof userEvent.setup>,
): Promise<void> {
	await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
	await utilisateur.click(screen.getByRole('button', { name: 'Marchés / Boutiques' }))
}

describe('App — cloture de bout en bout', () => {
	it('tap Terminer la seance pousse cloture avec le bon idSeance, saisie, enregistrement, retour Accueil sans la carte', async () => {
		const utilisateur = userEvent.setup()
		const { horloge, seanceService, router, modeleService, reglagesService, vacancesService } =
			monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		// Démarre une séance depuis l'Accueil (branche A, aucune séance active).
		const champReference = await screen.findByRole('combobox', {
			name: 'Référence de la création',
		})
		await utilisateur.type(champReference, 'vache')
		// Bouton Démarrer compact (chronometre-it16.plan.md §3.2) : le nom
		// accessible est le libellé seul depuis que ce bouton vit dans le
		// formulaire toujours affiché, plus jamais une phrase composée.
		await utilisateur.click(screen.getByRole('button', { name: 'Démarrer' }))

		const courante = await seanceService.seanceCourante()
		expect(courante).not.toBeNull()

		horloge.avancerDe(TRENTE_MINUTES_MS)

		// Tap sur la croix de clôture de la carte — écran de clôture poussé
		// (push, App.tsx). Le nom accessible porte la référence depuis it14 : c'est
		// ce qui distingue les croix de trois séances quand la zone est divisée.
		await utilisateur.click(
			await screen.findByRole('button', { name: 'Terminer la séance vache' }),
		)

		// La preuve que la navigation a réellement eu lieu : la flèche de retour
		// est désormais ACTIVE (onSortir câblé sur router.retour() par App), et
		// l'en-tête composé porte la référence + le sous-titre de l'écran.
		expect(await screen.findByRole('button', { name: 'Retour' })).not.toHaveAttribute(
			'aria-disabled',
		)
		// L'Accueil reste monté sous la clôture (KR-026) : sa carte active montre
		// aussi « vache » — on scope à la région de clôture visible.
		const ecranClotureVisible = await screen.findByRole('region', {
			name: 'Terminer la séance',
		})
		expect(within(ecranClotureVisible).getByText('vache')).toBeInTheDocument()

		// Saisie : prix décimal avec virgule, quantité laissée au plancher (1).
		const champPrix = screen.getByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '12,50')

		// Ajustement d'une journée avant confirmation (CA-FIN-7,
		// cloture-it3.plan.md §7 -- parcours bout-en-bout). Un seul jour de
		// travail existe à ce stade (la séance vient d'être créée). Depuis le
		// 2026-08-28 la saisie est ABSOLUE : l’artisane pose 00:35, ce qui REMPLACE le
		// cumul du jour (KR-021) au lieu de s'y ajouter -- exactement la même
		// écriture qu'auparavant, par un geste qui la dit enfin.
		const champJournee = await screen.findByLabelText(/^Temps du /)
		fireEvent.change(champJournee, { target: { value: '00:35' } })

		const boutonValider = screen.getByRole('button', { name: 'Enregistrer et terminer' })
		expect(boutonValider).not.toHaveAttribute('aria-disabled')
		await utilisateur.click(boutonValider)

		// Le clic ouvre le dialogue de confirmation — aucune écriture avant
		// confirmation explicite (spec consolidée §1.7, cloture-it2.plan.md §3.A).
		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Terminer la séance ?')

		await utilisateur.click(screen.getByRole('button', { name: 'Terminer' }))

		// Retour Accueil : la carte a disparu, le formulaire "Quelle création ?"
		// est de nouveau affiché (branche A) — la persistance a résolu AVANT la
		// navigation (CLAUDE.md § Cross-cutting engineering rules).
		expect(await screen.findByText('Quelle création ?')).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Terminer la séance vache' }),
		).not.toBeInTheDocument()

		const seanceTerminee = await seanceService.seance(courante?.id ?? '')
		expect(seanceTerminee?.statut).toBe('termine')
		expect(seanceTerminee?.quantite).toBe(1)
		expect(seanceTerminee?.prixUnitaire).toBe(12.5)

		expect(await seanceService.seanceCourante()).toBeNull()
		expect(await seanceService.intervalleActif()).toBeNull()

		// Le temps de fabrication versé est celui que l’artisane a POSÉ (00:35) --
		// jamais 30 flushées PUIS 35 reversées par-dessus (KR-021) : le total
		// attendu est bien 35 min, jamais 65.
		const detail = await seanceService.detailSeance(courante?.id ?? '')
		expect(detail?.totalFabricationMs).toBe(TRENTE_MINUTES_MS + CINQ_MINUTES_MS)
	})
})

/**
 * Tests du lot `ecran-production` (production-it1.plan.md §7, CA-NAV-4,
 * désaccord §8-4) : le fond de l'écran passe `aria-hidden` tant que
 * `MenuPrincipal` est ouvert par-dessus, et le burger de l'Accueil sort de
 * l'arbre accessible pendant ce temps — la seule sortie active du couple devient
 * la croix de fermeture du menu.
 */
describe('App — menu principal (CA-NAV-1, CA-NAV-4)', () => {
	it("menu ouvert : le conteneur d'ecran passe aria-hidden, un clic direct sur le burger cache ne navigue pas, fermeture restitue l'ecran interactif", async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		const burger = await screen.findByRole('button', { name: 'Ouvrir le menu' })
		await utilisateur.click(burger)

		// Le conteneur d'ecran est desormais aria-hidden : le burger reste un noeud
		// DOM reel (annoncable seulement au prix d'un contournement explicite de
		// l'arbre accessible), mais un ancetre porte bien aria-hidden="true".
		const burgerSousLeVoile = screen.getByRole('button', {
			name: 'Ouvrir le menu',
			hidden: true,
		})
		expect(burgerSousLeVoile.closest('[aria-hidden="true"]')).not.toBeNull()

		// Un clic direct dessus (en contournant l'exclusion d'accessibilite, comme
		// KR-017 le fait pour aria-disabled) ne navigue pas et n'ouvre pas un second
		// tiroir : une seule region de navigation reste montee, l'ecran ne bouge pas.
		fireEvent.click(burgerSousLeVoile)
		expect(router.ecranCourant().id).toBe('accueil')
		expect(
			screen.getAllByRole('navigation', { name: 'Menu principal', hidden: true }),
		).toHaveLength(1)

		// Fermeture du menu restitue l'ecran interactif : le burger redevient
		// trouvable sans contournement de l'arbre accessible.
		await utilisateur.click(screen.getByRole('button', { name: 'Fermer le menu' }))
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})

	it("le burger sort de l'arbre accessible tant que le menu est ouvert, et y revient a la fermeture", async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Ouvrir le menu' }))
		expect(screen.queryByRole('button', { name: 'Ouvrir le menu' })).not.toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Fermer le menu' }))
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})

	/**
	 * QA mode B (production-it1) : le test ci-dessus prouve le mécanisme
	 * `actif:false` sur des données fictives (`MenuPrincipal.test.tsx`), mais rien
	 * ne verrouillait les données RÉELLES de `src/routes.ts` — une régression sur
	 * `ENTREES_MENU` (ex. `actif:true` posé par erreur sur une destination pas
	 * encore enregistrée dans `routes`) romprait `Router — destination inconnue`
	 * au premier clic en production, sans qu'aucun test ne le voie avant.
	 *
	 * Étendu itération 1 de `catalogue` : une deuxième entrée active
	 * (`catalogue`, `ENTREES_MENU.catalogue.actif = true`) — la liste des
	 * entrées actives grandit, la garantie (chacune vise une route enregistrée)
	 * reste la même. Étendu itération 1 de `reglages` : une troisième
	 * (`reglages`, `ENTREES_MENU.reglages.actif = true`), même garantie.
	 *
	 * Étendu itération 1 de `creneaux` : une quatrième entrée active
	 * (`marches-boutiques`, `ENTREES_MENU['marches-boutiques'].actif = true`),
	 * même garantie. Étendu itération 1 de `vacances` (lot 2) : une cinquième
	 * (`vacances`, `ENTREES_MENU.vacances.actif = true`), même garantie.
	 * Étendu itération 2 de `statistiques` : une sixième et dernière
	 * (`statistiques`, `ENTREES_MENU.statistiques.actif = true`), même garantie
	 * — plus aucune entrée `actif:false` ne subsiste dans `ENTREES_MENU`.
	 */
	it('ENTREES_MENU (donnees reelles) — les entrees actives visent chacune une route enregistree', () => {
		const actives = ENTREES_MENU.filter((entree) => entree.actif)
		expect(actives.map((entree) => entree.id).sort()).toEqual([
			'catalogue',
			'marches-boutiques',
			'production',
			'reglages',
			'statistiques',
			'vacances',
		])
		for (const entree of actives) {
			expect(routes[entree.id]).toBeDefined()
		}
	})
})

/**
 * Revue tech-lead (PR, production-it1) : aucun test n'exercait jusqu'ici la
 * demo elle-meme -- burger reel -> entree ACTIVE reelle (Production) ->
 * l'ecran se pousse vraiment. `EcranProduction.test.tsx` fabrique son
 * `EcranCourant` a la main, `Router.test.ts` pousse sur une table fictive
 * (`alpha`/`beta`) : rien ne prouve que `ENTREES_MENU['production'].id`,
 * `routes.ts` et la branche dediee d'`App.tsx` coincident vraiment.
 */
describe('App — navigation reelle vers Production (demo production-it1, CA-NAV-3)', () => {
	it('burger, choisir Production : l ecran se pousse, le menu se referme, Retour restitue l Accueil', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Production' }))

		expect(router.ecranCourant().id).toBe('production')
		expect(await screen.findByRole('heading', { name: 'Production' })).toBeInTheDocument()
		// Menu referme par la navigation (onFermer PUIS onChoisir, contrat de
		// MenuPrincipal) : plus de region de navigation dans le DOM.
		expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})

	it('Router.pousser durci sonde sur la table REELLE (routes.ts) : pousser production deux fois n empile qu une fois', () => {
		const { router } = monter()

		router.pousser('production')
		router.pousser('production')
		expect(router.ecranCourant().id).toBe('production')

		router.retour()
		expect(router.ecranCourant().id).toBe('accueil')
	})
})

/**
 * Tests bout-en-bout du lot `ligne-ouvrante` (production-it2.plan.md §5 lot 2,
 * §7) : `App` rend une couche par entrée de `Router.pile()` (§3.B) au lieu d'un
 * seul écran choisi par `if`/`else if` — l'Accueil et Production restent montés,
 * masqués, sous la clôture qu'ils poussent (CA-NAV-6, KR-026). Service et
 * routeur RÉELS (mêmes `monter()` que les blocs ci-dessus) : seule la
 * persistance est un bouchon, l'horloge n'entre dans aucune de ces assertions.
 */
describe('App — ligne Production ouvrante, ecrans gardes montes (production-it2, CA-LST-2, CA-NAV-6)', () => {
	async function allerSurProduction(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Production' }))
	}

	it('clic sur une ligne de Production pousse cloture avec le bon idSeance (CA-LST-2)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.pauser(s1.id)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('cloture')
		const ecranCloture = within(
			await screen.findByRole('region', { name: 'Terminer la séance' }),
		)
		expect(ecranCloture.getByText('vache')).toBeInTheDocument()
	})

	it('retour de cloture vers Production : le noeud <ul> est identique avant/apres, scrollTop inchange (CA-NAV-6)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.pauser(s1.id)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		const listeAvant = ligne.closest('ul')
		if (listeAvant === null) {
			throw new Error('test setup: <ul> introuvable autour de la ligne')
		}
		listeAvant.scrollTop = 42

		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')

		await utilisateur.click(await screen.findByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('production')

		const ecranProductionApres = within(
			await screen.findByRole('region', { name: 'Production' }),
		)
		const ligneApres = await ecranProductionApres.findByRole('button', { name: /vache/ })
		const listeApres = ligneApres.closest('ul')

		expect(listeApres).toBe(listeAvant)
		expect(listeApres?.scrollTop).toBe(42)
	})

	it('retour de cloture vers Production apres suppression : la ligne disparait, meme noeud <ul> (CA-NAV-6, KR-026)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.terminer(s1.id, { quantite: 1, prixUnitaire: 10 })
		const s2 = await seanceService.creerEtDemarrer('mobile foret')
		await seanceService.pauser(s2.id)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		const listeAvant = ligne.closest('ul')
		expect(listeAvant).not.toBeNull()

		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')

		// Seance terminee : mode edition, BlocActionsSeance rendu (Archiver/Supprimer).
		await utilisateur.click(await screen.findByRole('button', { name: 'Supprimer' }))
		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer définitivement ?')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// onRetiree -> handleRetour() -> retour Production, sans re-cliquer Retour.
		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))

		const ecranProductionApres = within(
			await screen.findByRole('region', { name: 'Production' }),
		)
		await waitFor(() =>
			expect(
				ecranProductionApres.queryByRole('button', { name: /vache/ }),
			).not.toBeInTheDocument(),
		)
		const ligneRestante = ecranProductionApres.getByRole('button', { name: /mobile foret/ })
		expect(ligneRestante.closest('ul')).toBe(listeAvant)
	})

	it('saisie de reference conservee apres un aller-retour Production (CA-NAV-6)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		const champReference = await screen.findByRole('combobox', {
			name: 'Référence de la création',
		})
		await utilisateur.type(champReference, 'vache')

		await allerSurProduction(utilisateur)
		await utilisateur.click(await screen.findByRole('button', { name: 'Retour' }))

		expect(router.ecranCourant().id).toBe('accueil')
		expect(
			await screen.findByRole('combobox', { name: 'Référence de la création' }),
		).toHaveValue('vache')
	})

	it('focus restitue a la ligne tapee apres un retour de cloture, ligne encore presente (CA-NAV-6)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.pauser(s1.id)
		const s2 = await seanceService.creerEtDemarrer('mobile foret')
		await seanceService.pauser(s2.id)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /mobile foret/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')

		await utilisateur.click(await screen.findByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('production')

		await waitFor(() => {
			expect(
				within(screen.getByRole('region', { name: 'Production' })).getByRole('button', {
					name: /mobile foret/,
				}),
			).toHaveFocus()
		})
	})

	it('focus restitue a la sortie d en-tete si la ligne tapee a disparu (CA-NAV-6)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.terminer(s1.id, { quantite: 1, prixUnitaire: 10 })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')

		await utilisateur.click(await screen.findByRole('button', { name: 'Supprimer' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))
		await waitFor(() => {
			expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus()
		})
		expect(
			within(screen.getByRole('region', { name: 'Production' })).queryByRole('button', {
				name: /vache/,
			}),
		).not.toBeInTheDocument()
	})

	it('carte Accueil clôturée depuis Production disparaît sans remontage (CA-NAV-6, corollaire KR-026, critère #6)', async () => {
		// QA mode B : le test EcranAccueil.test.tsx (lot 1) simule `auSommet` à la
		// main, niveau composant -- ne prouve pas le chemin bout-en-bout à trois
		// couches (Accueil sous Production sous Cloture) que le mecanisme de pile
		// est cense garantir. Celui-ci le fait, service et routeur REELS.
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		await seanceService.creerEtDemarrer('vache')

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		// La carte active est affichee des le premier rendu -- on capture le noeud
		// DOM de la region Accueil AVANT toute navigation, pour prouver plus tard
		// que ce n'est jamais qu'un seul et meme noeud.
		expect(
			await screen.findByRole('button', { name: 'Terminer la séance vache' }),
		).toBeInTheDocument()
		const ecranAccueilAvant = screen.getByRole('region', { name: 'Accueil' })

		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')

		// Cloture de la MEME seance depuis Production, pas depuis la carte Accueil
		// (c'est tout le point du critere) -- meme sequence que le premier test du
		// fichier (saisie prix, valider, confirmer).
		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '10')
		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer et terminer' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Terminer' }))

		// onEnregistree -> handleRetour() -> retour Production (une seule pop),
		// puis l’artisane clique Retour pour rejoindre l'Accueil (deuxieme pop).
		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))
		await utilisateur.click(await screen.findByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')

		// La carte a disparu (branche A, formulaire "Quelle creation ?" affiche)...
		await waitFor(() => {
			expect(
				screen.queryByRole('button', { name: 'Terminer la séance vache' }),
			).not.toBeInTheDocument()
		})
		expect(await screen.findByText('Quelle création ?')).toBeInTheDocument()
		// ...sur le MEME noeud de region Accueil qu'au tout premier rendu : jamais
		// demonte, meme sous deux ecrans empiles par-dessus (KR-026).
		expect(screen.getByRole('region', { name: 'Accueil' })).toBe(ecranAccueilAvant)
		expect(await seanceService.seanceCourante()).toBeNull()
	})

	it('cloture par-dessus production : une seule sortie accessible (CA-NAV-4, regression architecture)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		await seanceService.pauser(s1.id)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('cloture')
		await screen.findByRole('region', { name: 'Terminer la séance' })

		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		expect(sorties[0]).toHaveAccessibleName('Retour')
	})
})

/**
 * Tests bout-en-bout du lot `ecran-nouvelle-seance` (production-it3.plan.md §5
 * lot 2, §7) : le bouton « + » d'en-tête pousse l'écran « Nouvelle séance » en
 * modale (CA-NAV-3), une seule sortie accessible — la croix (CA-NAV-4) — et la
 * croix ramène sur Production (CA-NAV-5). Service et routeur RÉELS (mêmes
 * `monter()` que les blocs ci-dessus) : seule la persistance est un bouchon.
 */
describe('App — nouvelle seance depuis Production (production-it3, CA-NAV-3/4/5)', () => {
	async function allerSurProduction(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Production' }))
	}

	it('nouvelle-seance rendu en modale, sortie croix ramene sur Production', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		await utilisateur.click(await screen.findByRole('button', { name: 'Créer une séance' }))

		expect(router.ecranCourant().id).toBe('nouvelle-seance')
		expect(router.ecranCourant().presentation).toBe('modale')
		expect(await screen.findByRole('region', { name: 'Nouvelle séance' })).toBeInTheDocument()

		// Une seule sortie accessible (CA-NAV-4) : la croix de la modale, jamais la
		// flèche de Production ni le burger de l'Accueil, tous deux masqués dessous.
		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		const sortie = sorties[0]
		if (sortie === undefined) {
			throw new Error('test setup: sortie introuvable')
		}
		expect(sortie).toHaveAccessibleName('Fermer')

		await utilisateur.click(sortie)
		expect(router.ecranCourant().id).toBe('production')
	})

	it('Creer sans demarrer depuis la modale : retour Production, nouvelle ligne visible', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		await utilisateur.click(await screen.findByRole('button', { name: 'Créer une séance' }))
		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(screen.getByRole('button', { name: 'Créer sans démarrer' }))

		// onCreee -> handleRetour() -> retour Production (CLAUDE.md, navigation
		// APRES resolution de la persistance).
		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))
		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		expect(ecranProduction.getByText('vache')).toBeInTheDocument()

		const courante = await seanceService.seanceCourante()
		expect(courante).toBeNull()
	})

	/**
	 * Itération 6 de `catalogue` (.claude/raffinage/catalogue-it6.plan.md §5
	 * lot 1, §7) : `App` doit câbler `modeleService` sur `EcranNouvelleSeance` —
	 * une suggestion catalogue apparaît dans la modale sans passer par
	 * `seanceService.referencesFrequentes`. `modeleService` de `monter()` est
	 * RÉEL (adossé au même `persistance`/`horloge` que `seanceService`) : une
	 * séance « vache » cataloguée suffit à la faire proposer.
	 *
	 * 2026-08-28 : la rangée de pastilles est retirée, la preuve du câblage passe
	 * donc par le MENU d'autocomplétion -- même service, même lecture, autre
	 * affordance.
	 */
	it('nouvelle-seance recoit modeleService : suggestion catalogue affichee (cablage it6)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()
		await seanceService.creerSansDemarrer('vache')
		await modeleService.creer('vache', 10)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		await utilisateur.click(await screen.findByRole('button', { name: 'Créer une séance' }))

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		fireEvent.change(champ, { target: { value: 'vac' } })

		const options = await screen.findAllByRole('option')
		expect(options).toHaveLength(1)
		expect(options[0]).toHaveTextContent('vache')
	})
})

/**
 * Tests bout-en-bout du lot `feature-catalogue`
 * (`.claude/raffinage/catalogue-it1.plan.md` §5 lot 2, §7, CA-CAT-1/-2/-7,
 * CA-NAV-4/5/6) : menu → Catalogue (état vide) → « + » → création → retour à
 * la liste rafraîchie, sans que Catalogue n'ait jamais été démonté (KR-026,
 * `useRafraichirAuRetour`). Service et routeur RÉELS (mêmes `monter()` que les
 * blocs ci-dessus, `modeleService` compris) : seule la persistance est un
 * bouchon.
 */
describe('App — catalogue de bout en bout (catalogue-it1, CA-CAT-1/-2/-7, CA-NAV-4/5/6)', () => {
	async function allerSurCatalogue(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Catalogue' }))
	}

	it('menu -> Catalogue vide -> + -> creation -> retour a la liste avec la nouvelle ligne', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		expect(router.ecranCourant().id).toBe('catalogue')
		expect(
			await screen.findByText(
				"Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste.",
			),
		).toBeInTheDocument()

		// Une seule sortie accessible (CA-NAV-4) : la flèche de Catalogue.
		expect(
			screen.getAllByRole('button', { name: /^(Ouvrir le menu|Retour|Fermer)$/ }),
		).toHaveLength(1)

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter un modèle' }))

		expect(router.ecranCourant().id).toBe('modele')
		expect(router.ecranCourant().presentation).toBe('modale')
		// Titre en clair de l'écran secondaire (CA-NAV-4/5) — pas de retour a la
		// liste tant qu'il ne s'affiche pas.
		expect(await screen.findByText('Nouveau modèle')).toBeInTheDocument()
		// Une seule sortie accessible : la croix de la modale, plus la flèche de
		// Catalogue masquée dessous.
		expect(
			screen.getAllByRole('button', { name: /^(Ouvrir le menu|Retour|Fermer)$/ }),
		).toHaveLength(1)

		await utilisateur.type(screen.getByRole('textbox', { name: 'Nom de la création' }), 'Vache')
		await utilisateur.type(screen.getByLabelText('Prix unitaire'), '28')
		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le modèle' }))

		// onEnregistre -> handleRetour() -> retour Catalogue (navigation APRES
		// resolution de la persistance, CLAUDE.md).
		await waitFor(() => expect(router.ecranCourant().id).toBe('catalogue'))
		const ecranCatalogue = within(await screen.findByRole('region', { name: 'Catalogue' }))
		expect(ecranCatalogue.getByText('Vache')).toBeInTheDocument()
		expect(ecranCatalogue.getByText('28,00 €')).toBeInTheDocument()

		const catalogue = await modeleService.lister()
		expect(catalogue).toHaveLength(1)
		expect(catalogue[0]?.libelle).toBe('Vache')
		expect(catalogue[0]?.prixUnitaire).toBe(28)
	})

	it('fermer Modele d objet sans creer restitue Catalogue a l identique (CA-NAV-6, KR-026)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()
		await modeleService.creer('Vache', 28)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		const ecranCatalogueAvant = await screen.findByRole('region', { name: 'Catalogue' })
		expect(within(ecranCatalogueAvant).getByText('Vache')).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter un modèle' }))
		expect(router.ecranCourant().id).toBe('modele')

		await utilisateur.click(screen.getByRole('button', { name: 'Fermer' }))

		expect(router.ecranCourant().id).toBe('catalogue')
		const ecranCatalogueApres = await screen.findByRole('region', { name: 'Catalogue' })
		expect(ecranCatalogueApres).toBe(ecranCatalogueAvant)
		expect(within(ecranCatalogueApres).getByText('Vache')).toBeInTheDocument()

		// Aucune ecriture n'a eu lieu : toujours un seul modele au catalogue.
		expect(await modeleService.lister()).toHaveLength(1)
	})

	it('Catalogue entre Vacances et Reglages dans le menu, sans doublon (CA-CAT-7, CA-NAV-2)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))

		const libelles = ENTREES_MENU.map((entree) => entree.libelle)
		const indexVacances = libelles.indexOf('Vacances')
		const indexCatalogue = libelles.indexOf('Catalogue')
		const indexReglages = libelles.indexOf('Réglages')
		expect(indexVacances).toBeLessThan(indexCatalogue)
		expect(indexCatalogue).toBeLessThan(indexReglages)

		expect(screen.getAllByRole('button', { name: 'Catalogue' })).toHaveLength(1)
	})
})

/**
 * Tests bout-en-bout du lot `ecran-modele-existant`
 * (`.claude/raffinage/catalogue-it3.plan.md` §5 lot 2, §7, CA-CAT-5/-6,
 * CA-NAV-4/5/6) : ligne de catalogue -> fiche en lecture seule -> dialogue de
 * confirmation -> `ModeleService` -> retour Catalogue rafraîchi. Service et
 * routeur RÉELS (mêmes `monter()` que les blocs ci-dessus) : seule la
 * persistance est un bouchon.
 */
describe('App — fiche de modele existant (catalogue-it3, CA-CAT-5/-6, CA-NAV-4/5/6)', () => {
	async function allerSurCatalogue(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Catalogue' }))
	}

	it('ouvrir un modele jamais fabrique, le supprimer : retour Catalogue, etat vide (dernier modele, CA-CAT-1/-6)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()
		await modeleService.creer('Vache', 28)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		// Ancre en `^Vache` (itération 8, catalogue-it8) : la ligne porte désormais
		// aussi un bouton « Démarrer Vache », que `/Vache/` non ancré matcherait
		// aussi -- `getMultipleElementsFoundError`.
		const ligne = await screen.findByRole('button', { name: /^Vache/ })
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('modele')
		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()
		// Jamais fabriquee (aucune seance a ce nom) : Supprimer seul, pas Archiver.
		expect(screen.getByRole('button', { name: 'Supprimer ce modèle' })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Archiver ce modèle' })).not.toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer ce modèle' }))
		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer ce modèle ?')
		expect(within(dialogue).getByText('Vache', { exact: false })).toBeInTheDocument()
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// onRetire -> onSortir -> handleRetour() -> retour Catalogue (navigation
		// APRES resolution de la persistance, CLAUDE.md).
		await waitFor(() => expect(router.ecranCourant().id).toBe('catalogue'))
		expect(
			await screen.findByText(
				"Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste.",
			),
		).toBeInTheDocument()
		expect(await modeleService.lister()).toHaveLength(0)
	})

	it('le + d en-tete ouvre la creation, jamais la derniere fiche consultee (idModeleOuvert reinitialise)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()
		await modeleService.creer('Vache', 28)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		// Ancre en `^Vache` (itération 8, catalogue-it8) : voir commentaire du test
		// precedent.
		const ligne = await screen.findByRole('button', { name: /^Vache/ })
		await utilisateur.click(ligne)
		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Fermer' }))
		expect(router.ecranCourant().id).toBe('catalogue')

		await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un modèle' }))
		expect(router.ecranCourant().id).toBe('modele')
		expect(await screen.findByText('Nouveau modèle')).toBeInTheDocument()
		expect(screen.queryByText('Fiche du modèle')).not.toBeInTheDocument()
	})
})

/**
 * Tests bout-en-bout du lot `it7-demarrer-fiche`
 * (`.claude/raffinage/catalogue-it7.plan.md` §5 lot 2, §7, CA-CAT-8, CA-NAV-6,
 * KR-042) : tap « Démarrer {modele.libelle} » sur la fiche d'un modèle actif
 * appelle `SeanceService.creerEtDemarrer`, puis `router.presenter(ECRAN_ACCUEIL)`
 * ramène l’artisane sur l'Accueil — la pile est REMPLACÉE (jamais un `retour()` en
 * boucle depuis deux profondeurs). Service et routeur RÉELS (mêmes `monter()`
 * que les blocs ci-dessus) : seule la persistance est un bouchon.
 */
describe('App — demarrer une seance depuis la fiche d un modele (catalogue-it7, CA-CAT-8, CA-NAV-6, KR-042)', () => {
	async function allerSurCatalogue(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Catalogue' }))
	}

	it('tap Demarrer sur la fiche d un modele actif : pile remplacee par [accueil], EcranModele demonte, la carte active montre le nouveau modele et plus l ancienne seance (criteres 2/3)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		// Seance active A ("vache"), DISTINCTE du modele M ("mouton") qu'on va
		// demarrer -- la carte doit prouver la NOUVELLE seance, jamais celle qui
		// vient d'etre absorbee (plan §8 desaccord 5).
		await seanceService.creerEtDemarrer('vache')
		await modeleService.creer('mouton', 15)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		// Ancre en `^mouton` (itération 8, catalogue-it8) : la ligne porte
		// `/^mouton/` reste ancre : la ligne du Catalogue n a plus de bouton
		// « Démarrer mouton » depuis le 2026-08-22, mais l ancrage protege aussi
		// de tout autre libelle contenant le nom du modele.
		// matcherait aussi -- `getMultipleElementsFoundError`.
		const ligne = await screen.findByRole('button', { name: /^mouton/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('modele')

		const boutonDemarrer = await screen.findByRole('button', { name: 'Démarrer mouton' })
		await utilisateur.click(boutonDemarrer)

		// La pile est REMPLACEE par router.presenter(ECRAN_ACCUEIL), jamais
		// depilee deux fois (KR-042).
		await waitFor(() => expect(router.pile()).toEqual(['accueil']))
		expect(screen.queryByRole('region', { name: "Modèle d'objet" })).not.toBeInTheDocument()

		// La carte active montre desormais "mouton" EN COURS (CA-CHR-6 cote vue :
		// l'absorption a bien mis A en pause au profit de M). Depuis it12
		// (CA-CHR-2 amende, critere #2 du plan chronometre-it12) la zone divisee
		// garde "vache" visible -- absorbee, donc EN PAUSE, jamais disparue de
		// l'ecran : l'assertion vise desormais l'ETAT de chaque occupant, pas la
		// seule presence/absence du texte (regression App.test.tsx trouvee par
		// l'integrateur, .claude/raffinage/chronometre-it12.plan.md §6 critere 2).
		expect(
			await screen.findByRole('button', {
				name: /^Pause · mouton, en cours(, \d+ sur \d+)?$/,
			}),
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: /^Reprendre vache, en pause(, \d+ sur \d+)?$/ }),
		).toBeInTheDocument()

		const courante = await seanceService.seanceCourante()
		expect(courante?.reference).toBe('mouton')
	})

	/**
	 * Test 4bis (plan §8 desaccord 4, QA vs Tech Lead) : preuve strictement
	 * OBSERVABLE que `idModeleOuvert` n'a pas ete remis a `null` par erreur ni
	 * laisse a une valeur perimee -- jamais d'assertion sur cet etat prive
	 * d'`App`, uniquement sur ce que l’artisane voit.
	 */
	it('apres Demarrer : rouvrir Catalogue puis + donne un formulaire de creation vide, rouvrir la fiche d un autre modele montre CE modele (test 4bis)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		await modeleService.creer('mouton', 15)
		await modeleService.creer('lapin', 20)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		// Ancre en `^mouton` (itération 8, catalogue-it8) : voir commentaire du test
		// precedent.
		const ligneMouton = await screen.findByRole('button', { name: /^mouton/ })
		await utilisateur.click(ligneMouton)
		const boutonDemarrer = await screen.findByRole('button', { name: 'Démarrer mouton' })
		await utilisateur.click(boutonDemarrer)

		await waitFor(() => expect(router.pile()).toEqual(['accueil']))

		// Rouvre Catalogue puis "+" -- formulaire de creation VIDE, jamais la
		// derniere fiche consultee (mouton).
		await allerSurCatalogue(utilisateur)
		await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un modèle' }))
		expect(await screen.findByText('Nouveau modèle')).toBeInTheDocument()
		expect(screen.getByRole('textbox', { name: 'Nom de la création' })).toHaveValue('')

		// Ferme, revient au Catalogue, ouvre la fiche d'un AUTRE modele -- c'est
		// bien CE modele-la qui s'affiche, jamais "mouton".
		await utilisateur.click(screen.getByRole('button', { name: 'Fermer' }))
		// Ancre en `^lapin` (itération 8, catalogue-it8) : voir commentaire plus haut.
		const ligneLapin = await screen.findByRole('button', { name: /^lapin/ })
		await utilisateur.click(ligneLapin)

		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()
		expect(screen.getByRole('textbox', { name: 'Nom de la création' })).toHaveValue('lapin')
	})
})

describe('App — reprise depuis le detail de la seance (production-it5, corrige apres retour utilisateur, CA-LST-8/-9)', () => {
	async function allerSurProduction(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Production' }))
	}

	it('reprendre une seance terminee depuis son detail, ajouter du temps, re-cloturer sans toucher aux champs conserve 12/28', async () => {
		const utilisateur = userEvent.setup()
		const { horloge, seanceService, router, modeleService, reglagesService, vacancesService } =
			monter()

		const s1 = await seanceService.creerEtDemarrer('vache')
		horloge.avancerDe(TRENTE_MINUTES_MS)
		await seanceService.terminer(s1.id, { quantite: 12, prixUnitaire: 28 })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		// Ligne d'une seance terminee : le tap ouvre directement la cloture
		// (CA-LST-2, inchange) -- aucune affordance sur la ligne elle-meme
		// (CA-LST-8, corrige : l'affordance vit dans le detail, pas sur la liste).
		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligne = await ecranProduction.findByRole('button', { name: /vache/ })
		expect(ecranProduction.queryByRole('button', { name: /Reprendre/ })).not.toBeInTheDocument()
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('cloture')
		const ecranCloture = within(
			await screen.findByRole('region', { name: 'Terminer la séance' }),
		)

		const boutonReprendre = ecranCloture.getByRole('button', { name: 'Reprendre cette séance' })
		await utilisateur.click(boutonReprendre)

		// Aucune navigation supplementaire : `onReprise` == `onEnregistree`,
		// meme rappel de sortie que le formulaire (production-it5.plan.md §8
		// desaccord #4, reporte sur ce nouvel emplacement).
		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))
		await waitFor(async () => {
			expect(await seanceService.seanceCourante()).toMatchObject({
				id: s1.id,
				statut: 'demarre',
			})
		})

		const ecranProductionApres = within(
			await screen.findByRole('region', { name: 'Production' }),
		)
		expect(ecranProductionApres.getByText('En cours')).toBeInTheDocument()

		// Du temps de fabrication s'accumule pendant que la seance reprise tourne.
		horloge.avancerDe(CINQ_MINUTES_MS)

		// Re-ouvre la MEME seance (mode `cloture` : statut n'est plus `termine`).
		const ligneApres = ecranProductionApres.getByRole('button', { name: /vache/ })
		await utilisateur.click(ligneApres)
		expect(router.ecranCourant().id).toBe('cloture')

		// Pre-rempli par la reprise (CA-LST-9) : quantite/prix ne sont JAMAIS
		// re-saisis dans ce test.
		expect(await screen.findByLabelText('Objets')).toHaveValue('12')
		expect(screen.getByLabelText('Prix / objet')).toHaveValue('28')

		const boutonValider = screen.getByRole('button', { name: 'Enregistrer et terminer' })
		expect(boutonValider).not.toHaveAttribute('aria-disabled')
		await utilisateur.click(boutonValider)

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Terminer la séance ?')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Terminer' }))

		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))

		// Quantite et prix restent 12 et 28 -- jamais touches par le parcours de
		// reprise (CA-LST-9).
		const seanceFinale = await seanceService.seance(s1.id)
		expect(seanceFinale?.statut).toBe('termine')
		expect(seanceFinale?.quantite).toBe(12)
		expect(seanceFinale?.prixUnitaire).toBe(28)
	})

	it('reprendre une seance en pause depuis son detail met toute autre seance active en pause (CA-LST-8, KR-001)', async () => {
		const utilisateur = userEvent.setup()
		const { seanceService, router, modeleService, reglagesService, vacancesService } = monter()

		const a = await seanceService.creerEtDemarrer('vache')
		await seanceService.pauser(a.id)
		const b = await seanceService.creerEtDemarrer('mobile foret')

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurProduction(utilisateur)

		const ecranProduction = within(await screen.findByRole('region', { name: 'Production' }))
		const ligneA = await ecranProduction.findByRole('button', { name: /vache/ })
		await utilisateur.click(ligneA)

		const ecranCloture = within(
			await screen.findByRole('region', { name: 'Terminer la séance' }),
		)
		await utilisateur.click(
			ecranCloture.getByRole('button', { name: 'Reprendre cette séance' }),
		)

		await waitFor(() => expect(router.ecranCourant().id).toBe('production'))
		await waitFor(async () => {
			expect(await seanceService.seance(a.id)).toMatchObject({ statut: 'demarre' })
		})
		expect(await seanceService.seance(b.id)).toMatchObject({ statut: 'pause' })
	})
})

/**
 * Test bout-en-bout du lot `raccourcis-accueil`
 * (.claude/raffinage/catalogue-it5.plan.md §5 lot 2, §7, CA-CAT-4, CA-CHR-4) :
 * `App` passe désormais `modeleService` au site d'appel d'`EcranAccueil`
 * (§5 lot 2, contrainte 4) — ce test le prouve à travers l'App RÉELLE plutôt
 * qu'au niveau du composant seul (`EcranAccueil.test.tsx`, lot 2, couvre déjà
 * le hook et KR-028) : une référence chronométrée mais jamais ajoutée au
 * catalogue ne doit jamais être proposée, même avec un historique de séances
 * qui la rendrait autrement la plus fréquente.
 *
 * 2026-08-28 : la rangée de pastilles est retirée ; la preuve passe par le MENU
 * d'autocomplétion, seule affordance restante -- même service, même lecture,
 * même invariant.
 */
describe('App — propositions Accueil filtrees par le catalogue (catalogue-it5, lot 2, critere #1)', () => {
	it('EcranAccueil recoit modeleService reel : seul un modele catalogue est propose', async () => {
		const {
			persistance,
			horloge,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
			router,
		} = monter()

		async function chronometrer(reference: string): Promise<void> {
			const seance = await seanceService.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await seanceService.pauser(seance.id)
			horloge.avancerDe(DIX_MINUTES_MS)
		}

		// « mobile foret » est chronométrée mais jamais ajoutée au catalogue : sous
		// l'ancien branchement (SeanceService.referencesFrequentes), elle aurait
		// été proposée au même titre que « Vache » — c'est exactement le défaut
		// que ce lot corrige.
		await chronometrer('Vache')
		await chronometrer('mobile foret')
		await persistance.remove(cleSeanceCourante())
		await modeleService.creer('Vache', 20)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		const champ = await screen.findByRole('combobox', { name: 'Référence de la création' })
		// « e » est contenu par « Vache » ET par « mobile foret » : la saisie ne
		// peut donc pas expliquer à elle seule l'absence de la seconde.
		fireEvent.change(champ, { target: { value: 'e' } })

		const options = await screen.findAllByRole('option')
		expect(options.map((option) => option.textContent)).toEqual(['Vache'])
	})
})

/**
 * Tests bout-en-bout du lot `it8-demarrer-ligne`
 * (`.claude/raffinage/catalogue-it8.plan.md` §5 lot 1, §7, CA-CAT-8, CA-NAV-6,
 * KR-042, criteres 3/4) : tap « Demarrer {modele.libelle} » depuis une LIGNE
 * du Catalogue appelait `SeanceService.creerEtDemarrer`. **Ce parcours a ete
 * RETIRE le 2026-08-22**, sur arbitrage de l'utilisatrice : la ligne ouvre la
 * fiche, et rien d'autre. Le bloc porte desormais la SENTINELLE NEGATIVE de
 * bout en bout qui l'en empeche, plus la non-regression de CA-CAT-5 (taper la
 * zone nom/prix ouvre bien la fiche). Le geste Demarrer, lui, reste sur la
 * FICHE du modele — bloc it7 ci-dessus, intact.
 *
 * Service et routeur REELS (memes `monter()` que les blocs ci-dessus) : seule
 * la persistance est un bouchon. C'est ce qui donne son prix a la sentinelle —
 * elle navigue vraiment jusqu'au Catalogue au lieu de rendre un composant.
 */
describe('App — la ligne du Catalogue ouvre la fiche, elle ne demarre plus rien (arbitrage 2026-08-22)', () => {
	async function allerSurCatalogue(
		utilisateur: ReturnType<typeof userEvent.setup>,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Catalogue' }))
	}

	/**
	 * SENTINELLE NEGATIVE de bout en bout, posee le 2026-08-22 sur arbitrage de
	 * l utilisatrice. Elle remplace le parcours d it8 « tap Demarrer sur une
	 * ligne du Catalogue » : ce bouton n existe plus, le geste reste sur la
	 * FICHE du modele (bloc it7 ci-dessus, intact et toujours vert).
	 *
	 * Elle vaut a l echelle de l App, la ou les tests de composant ne voient
	 * qu un rendu isole : elle NAVIGUE reellement jusqu au Catalogue avec le
	 * routeur et les services reels, exactement comme le parcours qu elle
	 * remplace, et n asserte l absence qu une fois la liste rendue -- sans quoi
	 * elle serait verte sur un ecran pas encore charge, ce qui est le seul
	 * moyen de rater ce genre de sentinelle.
	 */
	it('le Catalogue rendu ne porte aucun bouton Demarrer sur ses lignes, seance active ou non', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		// Meme mise en place que le parcours retire : une seance active DISTINCTE
		// du modele catalogue, pour que l absence ne tienne pas a un etat vide.
		await seanceService.creerEtDemarrer('vache')
		await modeleService.creer('mouton', 15)
		const creerEtDemarrerEspion = jest.spyOn(seanceService, 'creerEtDemarrer')

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		// La ligne est bien la -- l absence porte sur le bouton, pas sur l ecran.
		expect(await screen.findByRole('button', { name: /^mouton/ })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /Démarrer/ })).toBeNull()

		// Le COMPTE, pas seulement le libelle : un controle reintroduit sous un
		// autre nom passerait la requete ci-dessus. Borne a la region Catalogue,
		// les couches non-sommet etant deja masquees par aria-hidden.
		const catalogue = await screen.findByRole('region', { name: 'Catalogue' })
		within(catalogue)
			.getAllByRole('listitem')
			.forEach((ligne) => {
				expect(within(ligne).getAllByRole('button')).toHaveLength(1)
			})

		// Et la seance en cours n a pas bouge : rien n a pu la mettre en pause
		// depuis cet ecran.
		expect(creerEtDemarrerEspion).not.toHaveBeenCalled()
		const courante = await seanceService.seanceCourante()
		expect(courante?.reference).toBe('vache')
	})

	it('clic sur la zone nom/prix de la ligne ouvre la fiche, creerEtDemarrer jamais appele (CA-CAT-5 non-regression, critere 4)', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()
		const creerEtDemarrerEspion = jest.spyOn(seanceService, 'creerEtDemarrer')
		await modeleService.creer('mouton', 15)

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)
		await allerSurCatalogue(utilisateur)

		await utilisateur.click(await screen.findByRole('button', { name: /^mouton/ }))

		expect(router.ecranCourant().id).toBe('modele')
		expect(await screen.findByText('Fiche du modèle')).toBeInTheDocument()
		expect(creerEtDemarrerEspion).not.toHaveBeenCalled()
	})
})

/**
 * Test bout-en-bout du lot `ecran-et-bascule`
 * (`.claude/raffinage/reglages-it1.plan.md` §5 lot 2, §7, CA-NAV-6, CA-SET-1) :
 * l'entrée « Réglages » du menu principal est désormais ACTIVE
 * (`ENTREES_MENU`, `src/routes.ts`) — le burger réel, l'entrée réelle, l'écran
 * se pousse vraiment. Service et routeur RÉELS (mêmes `monter()` que les
 * blocs ci-dessus) : seule la persistance est un bouchon.
 */
describe('App — navigation reelle vers Reglages (reglages-it1, CA-NAV-6, CA-SET-1)', () => {
	it('entree Reglages ouvre l ecran Reglages, une seule sortie, retour restitue l Accueil', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Réglages' }))

		expect(router.ecranCourant().id).toBe('reglages')
		expect(await screen.findByRole('region', { name: 'Réglages' })).toBeInTheDocument()
		expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument()

		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		expect(sorties[0]).toHaveAccessibleName('Retour')

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})
})

/**
 * Test bout-en-bout du lot `vacances-ecrans-et-cablage`
 * (`.claude/raffinage/vacances-it1.plan.md` §5 lot 2, §6 critère #8, CA-NAV-2/3) :
 * l'entrée « Vacances » du menu principal est désormais ACTIVE (`ENTREES_MENU`,
 * `src/routes.ts`) — burger réel, entrée réelle, écran « Vacances » poussé.
 * Le parcours de création (critère #1) et le garde-fou (critère #2) sont
 * couverts au niveau composant (`EcranVacances.test.tsx`,
 * `EcranPeriodeVacances.test.tsx`) — ce test-ci ne prouve que le câblage.
 */
describe('App — navigation reelle vers Vacances (vacances-it1, CA-NAV-2/3)', () => {
	it('entree Vacances ouvre l ecran Vacances, une seule sortie, retour restitue l Accueil', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Vacances' }))

		expect(router.ecranCourant().id).toBe('vacances')
		expect(await screen.findByRole('region', { name: 'Vacances' })).toBeInTheDocument()
		expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument()

		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		expect(sorties[0]).toHaveAccessibleName('Retour')

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})
})

/**
 * Test bout-en-bout du critère #1 du §6 (CA-FRM-6, `.claude/raffinage/
 * vacances-it1.plan.md`) -- trou du §7 du plan releve par la QA en mode B :
 * le §7 n'outille que 7 des 8 criteres du §6, et le critere #1 est la DEMO de
 * l'iteration (fiche de validation du plan : « L’artisane peut declarer une
 * periode de fermeture d'atelier, qui apparait aussitot dans sa liste »).
 * Aucun test existant ne l'observait -- le test de double soumission
 * (EcranPeriodeVacances.test.tsx) prouve creer -> onEcritureResolue mais ne
 * rend jamais EcranVacances et n'affirme jamais la visibilite dans la liste.
 * Meme patron que le bloc `creneaux de bout en bout` juste en dessous :
 * service et routeur REELS (meme `monter()`), seule la persistance est un
 * bouchon.
 */
describe('App -- creation de vacances de bout en bout (vacances-it1, critere 1, CA-FRM-6)', () => {
	it('menu vers Vacances, le plus ouvre la modale, l enregistrement ramene a la liste avec la periode visible', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Vacances' }))
		expect(router.ecranCourant().id).toBe('vacances')
		expect(
			await screen.findByText("Aucune période enregistrée pour l'instant."),
		).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Créer une période' }))
		expect(router.ecranCourant().id).toBe('nouvelle-periode')
		expect(router.ecranCourant().presentation).toBe('modale')
		expect(await screen.findByRole('region', { name: 'Nouvelle période' })).toBeInTheDocument()

		// <input type="date"> : `fireEvent.change` pose la valeur telle qu'un
		// navigateur reel la produirait, meme patron que
		// `EcranPeriodeVacances.test.tsx` et les blocs `creneaux` ci-dessous.
		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-10' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter la période' }))

		// onEcritureResolue -> onSortir -> router.retour() : retour a la liste
		// APRES resolution de la persistance (CLAUDE.md), jamais avant.
		await waitFor(() => expect(router.ecranCourant().id).toBe('vacances'))
		const ecranListe = within(await screen.findByRole('region', { name: 'Vacances' }))

		// C'est ICI l'assertion qui manquait : la periode creee est VISIBLE dans
		// la liste apres le retour, pas seulement que `creer` a ete appelee.
		// Ciblage PAR RANG, jamais par le texte de plage : `formaterPlage` est
		// locale a `LignePeriode.tsx`, seul fichier qui decide ce format
		// (clause de ciblage, vacances-it2.plan.md §3). Recopier la plage ici
		// couplerait ce test a un detail d'implementation d'un composant qu'il
		// ne possede pas -- il casserait en silence a la premiere evolution du
		// format, sans qu'aucun test de `LignePeriode` ne rougisse.
		expect(ecranListe.getAllByRole('listitem')).toHaveLength(1)
		expect(
			ecranListe.queryByText("Aucune période enregistrée pour l'instant."),
		).not.toBeInTheDocument()

		const periodes = await vacancesService.lister()
		expect(periodes).toHaveLength(1)
		expect(periodes[0]?.dateDebut).toBe('2026-08-10')
		expect(periodes[0]?.dateFin).toBe('2026-08-24')
	})
})

/**
 * Tests bout-en-bout du lot `cablage` (`.claude/raffinage/creneaux-it1.plan.md`
 * §5 lot 3, §7, CA-NAV-2/3/4/5, CA-FRM-6, CA-LST-1) : l'entrée « Marchés /
 * Boutiques » du menu principal est désormais ACTIVE (`ENTREES_MENU`,
 * `src/routes.ts`) — burger réel, entrée réelle, écran « Marchés / Boutiques »
 * (état vide) -> « + » -> « Nouveau créneau » (modale) -> saisie -> confirmation
 * -> retour à la liste, jamais démontée (KR-053), entrée créée en tête.
 * Service et routeur RÉELS (mêmes `monter()` que les blocs ci-dessus) :
 * `creneauService` construit ICI, sur la même `persistance`/`horloge` pilotée
 * que les autres services de `monter()` — seule la persistance est un bouchon,
 * jamais l'horloge ambiante (KR-002).
 */
describe('App — creneaux de bout en bout (creneaux-it1, CA-NAV-2/3/4/5, CA-FRM-6, CA-LST-1)', () => {
	it('le menu ouvre Marches slash Boutiques, le plus ouvre la modale, l enregistrement ramene a la liste avec l entree en tete', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		await allerSurMarchesBoutiques(utilisateur)
		expect(router.ecranCourant().id).toBe('marches-boutiques')
		expect(await screen.findByText('Aucun créneau enregistré')).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Créer un créneau' }))
		expect(router.ecranCourant().id).toBe('nouveau-creneau')
		expect(router.ecranCourant().presentation).toBe('modale')
		expect(await screen.findByRole('region', { name: 'Nouveau créneau' })).toBeInTheDocument()

		await utilisateur.click(screen.getByRole('radio', { name: 'Boutique' }))
		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		// <input type="date"> : `fireEvent.change` pose la valeur telle qu'un
		// navigateur réel la produirait, meme patron que
		// `EcranFormulaireCreneau.test.tsx` (lot 2).
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-20' } })

		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le créneau' }))

		// onCreee -> onSortir -> router.retour() : retour à la liste APRES
		// résolution de la persistance (CLAUDE.md), jamais avant.
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))
		const ecranListe = within(
			await screen.findByRole('region', { name: 'Marchés / Boutiques' }),
		)
		expect(ecranListe.getByText('Marché de Cluny')).toBeInTheDocument()
		expect(ecranListe.getByText('Boutique')).toBeInTheDocument()

		const creneaux = await creneauService.lister()
		expect(creneaux).toHaveLength(1)
		expect(creneaux[0]?.type).toBe('boutique')
		expect(creneaux[0]?.lieu).toBe('Marché de Cluny')
	})

	it('un second creneau du meme jour se range en tete', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		async function creerCreneauViaFormulaire(lieu: string): Promise<void> {
			await utilisateur.click(await screen.findByRole('button', { name: 'Créer un créneau' }))
			await utilisateur.type(screen.getByRole('textbox', { name: 'Lieu du créneau' }), lieu)
			fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-20' } })
			await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le créneau' }))
			await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))
		}

		await allerSurMarchesBoutiques(utilisateur)
		await creerCreneauViaFormulaire('Marché de Cluny')

		// Second créneau du MEME jour, créé à un instant strictement postérieur --
		// horloge pilotée, jamais l'horloge ambiante (KR-002) -- pour departager
		// creeLe de facon deterministe (CA-LST-1).
		horloge.avancerDe(1000)
		await creerCreneauViaFormulaire('Marché du Vieux Port')

		const ecranListe = await screen.findByRole('region', { name: 'Marchés / Boutiques' })
		const lignes = within(ecranListe).getAllByRole('listitem')
		expect(lignes).toHaveLength(2)
		const [premiere, seconde] = lignes
		if (premiere === undefined || seconde === undefined) {
			throw new Error('test setup: lignes de la liste introuvables')
		}
		expect(within(premiere).getByText('Marché du Vieux Port')).toBeInTheDocument()
		expect(within(seconde).getByText('Marché de Cluny')).toBeInTheDocument()
	})
})

/**
 * Tests bout-en-bout du lot `edition-creneau` (`.claude/raffinage/creneaux-it2.plan.md`
 * §5 lot 2, §7, CA-LST-2, CA-NAV-5, CA-FRM-2/4/6, KR-049, KR-053) : la ligne de
 * la liste s'ouvre en édition (`modifier-creneau`, une route DISTINCTE de
 * `nouveau-creneau` — plan §4/§8 désaccord 1), le formulaire pré-rempli
 * corrige type ET date dans la même sauvegarde, et le « + » d'en-tête reste un
 * formulaire vide même après une consultation. Service et routeur RÉELS
 * (mêmes `monter()` que les blocs ci-dessus) : `creneauService` construit ICI,
 * jamais l'horloge ambiante (KR-002).
 */
describe('App — creneaux edition de bout en bout (creneaux-it2, CA-LST-2, CA-NAV-5, CA-FRM-2/4/6, KR-049/053)', () => {
	async function creerCreneauViaFormulaire(
		utilisateur: ReturnType<typeof userEvent.setup>,
		router: ReturnType<typeof creerRouter>,
		lieu: string,
		jour: string,
	): Promise<void> {
		await utilisateur.click(await screen.findByRole('button', { name: 'Créer un créneau' }))
		await utilisateur.type(screen.getByRole('textbox', { name: 'Lieu du créneau' }), lieu)
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: jour } })
		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le créneau' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))
	}

	it('le titre visible et le nom accessible de la region passent de Nouveau creneau a Modifier le creneau selon la route', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		await allerSurMarchesBoutiques(utilisateur)
		await creerCreneauViaFormulaire(utilisateur, router, 'Marché de Cluny', '2026-08-20')

		const ligne = await screen.findByRole('button', { name: /Marché de Cluny/ })
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('modifier-creneau')
		// `findByRole('textbox', …)` D'ABORD, jamais le titre en premier : la
		// région porte « Modifier le créneau » dans les DEUX états (chargement ET
		// prêt), mais `CorpsCreneauExistant` démonte tout son sous-arbre en
		// basculant de `<CoquilleEcran>` (rendu directement en chargement) à
		// `<CorpsSaisieCreneau>` (qui rend SA PROPRE `<CoquilleEcran>` une fois
		// prêt) -- interroger le titre avant cette bascule risquerait de capturer
		// le nœud de région périmé de l'état chargement (même raison que
		// `EcranFormulaireCreneau.test.tsx`).
		expect(await screen.findByRole('textbox', { name: 'Lieu du créneau' })).toBeInTheDocument()
		expect(screen.getByRole('region', { name: 'Modifier le créneau' })).toBeInTheDocument()
		expect(screen.getByText('Modifier le créneau')).toBeInTheDocument()
		expect(screen.queryByRole('region', { name: 'Nouveau créneau' })).not.toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: 'Fermer' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))

		await utilisateur.click(screen.getByRole('button', { name: 'Créer un créneau' }))
		expect(router.ecranCourant().id).toBe('nouveau-creneau')
		expect(await screen.findByRole('region', { name: 'Nouveau créneau' })).toBeInTheDocument()
		expect(screen.getByText('Nouveau créneau')).toBeInTheDocument()
		expect(
			screen.queryByRole('region', { name: 'Modifier le créneau' }),
		).not.toBeInTheDocument()
	})

	it('ouvrir une ligne pre-remplit la modale, corriger la date range la ligne au bon jour au retour', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		await allerSurMarchesBoutiques(utilisateur)
		await creerCreneauViaFormulaire(utilisateur, router, 'Marché de Cluny', '2026-08-20')

		const ligne = await screen.findByRole('button', { name: /Marché de Cluny/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('modifier-creneau')

		// Préremplissage (CA-FRM-4) : les quatre champs, segment Marché actif.
		expect(await screen.findByRole('textbox', { name: 'Lieu du créneau' })).toHaveValue(
			'Marché de Cluny',
		)
		expect(screen.getByRole('radio', { name: 'Marché' })).toBeChecked()
		expect(screen.getByLabelText('Date')).toHaveValue('2026-08-20')

		// Bascule de TYPE et changement de DATE dans la MÊME sauvegarde -- la
		// démo de clôture (plan §8 désaccord 8), un seul scénario qui ferme
		// CA-FRM-4 sans en ouvrir un second.
		await utilisateur.click(screen.getByRole('radio', { name: 'Boutique' }))
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-21' } })

		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer le créneau' }))

		// onEnregistre -> onSortir -> router.retour() : retour à la liste APRES
		// résolution de la persistance (CLAUDE.md), jamais avant.
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))
		const ecranListe = within(
			await screen.findByRole('region', { name: 'Marchés / Boutiques' }),
		)
		expect(ecranListe.getByText('Boutique')).toBeInTheDocument()
		expect(ecranListe.getByText('Marché de Cluny')).toBeInTheDocument()

		const creneaux = await creneauService.lister()
		expect(creneaux).toHaveLength(1)
		expect(creneaux[0]?.jour).toBe('2026-08-21')
		expect(creneaux[0]?.type).toBe('boutique')
		expect(creneaux[0]?.lieu).toBe('Marché de Cluny')

		// KR-049 : le déplacement de clé (jour A -> jour B) ne laisse qu'UNE
		// seule clé portant l'identifiant -- que `lister()` compterait deux fois
		// sinon.
		const cles = await persistance.keys(PREFIXE_CRENEAU)
		expect(cles).toHaveLength(1)
	})

	it('le plus d en tete ouvre un formulaire vide meme apres avoir consulte un creneau', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		await allerSurMarchesBoutiques(utilisateur)
		await creerCreneauViaFormulaire(utilisateur, router, 'Marché de Cluny', '2026-08-20')

		const ligne = await screen.findByRole('button', { name: /Marché de Cluny/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('modifier-creneau')
		expect(await screen.findByRole('textbox', { name: 'Lieu du créneau' })).toHaveValue(
			'Marché de Cluny',
		)

		await utilisateur.click(screen.getByRole('button', { name: 'Fermer' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))

		await utilisateur.click(screen.getByRole('button', { name: 'Créer un créneau' }))
		expect(router.ecranCourant().id).toBe('nouveau-creneau')

		// `idCreneau={null}` EN DUR sur la branche `'nouveau-creneau'`
		// (CompositionEcrans.tsx) : jamais le formulaire du dernier créneau
		// consulté, contrairement à `idModeleOuvert`, qui doit être remis à
		// `null` à la main (App.tsx).
		expect(await screen.findByRole('textbox', { name: 'Lieu du créneau' })).toHaveValue('')
		expect(screen.getByRole('radio', { name: 'Marché' })).toBeChecked()
	})
})

/**
 * Parcours nº 4 du lot `fiche-suppression` (`.claude/raffinage/creneaux-it3.plan.md`
 * §5 lot 3, §7, critère #8, CA-LST-6) : création d'un créneau Boutique,
 * réouverture, correction, puis suppression par balayage -- la liste retombe
 * sur son état vide habité. Service et routeur RÉELS (mêmes `monter()` que les
 * blocs ci-dessus) : `creneauService` construit ICI, jamais l'horloge ambiante
 * (KR-002). Geste de balayage rejoué à l'identique de
 * `EcranCreneaux.test.tsx` (lot 2) -- `pointerdown → pointermove → pointerup`,
 * jamais réinventé ici.
 */
describe('App — parcours de non-regression 4', () => {
	/** Abscisse de départ des gestes -- n'importe laquelle, seul le delta compte. */
	const ORIGINE_X = 300
	/** Au-delà du seuil interne de `LigneBalayable` (30 px) -- franchit. */
	const DELTA_FRANCHI = -60

	/** Balayage complet `pointerdown → pointermove → pointerup` sur `cible`. */
	function balayer(cible: HTMLElement, deltaX: number, pointerId = 1): void {
		fireEvent.pointerDown(cible, { pointerId, clientX: ORIGINE_X })
		fireEvent.pointerMove(cible, { pointerId, clientX: ORIGINE_X + deltaX })
		fireEvent.pointerUp(cible, { pointerId, clientX: ORIGINE_X + deltaX })
	}

	it('cree Boutique, rouvre, modifie, supprime par balayage, retour liste vide', async () => {
		const utilisateur = userEvent.setup()
		const {
			persistance,
			horloge,
			router,
			seanceService,
			modeleService,
			reglagesService,
			vacancesService,
		} = monter()
		const creneauService = creerCreneauService({ persistance, maintenant: horloge.maintenant })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
			/>,
		)

		await allerSurMarchesBoutiques(utilisateur)
		expect(await screen.findByText('Aucun créneau enregistré')).toBeInTheDocument()

		// Création d'un créneau Boutique.
		await utilisateur.click(screen.getByRole('button', { name: 'Créer un créneau' }))
		await utilisateur.click(screen.getByRole('radio', { name: 'Boutique' }))
		await utilisateur.type(
			screen.getByRole('textbox', { name: 'Lieu du créneau' }),
			'Marché de Cluny',
		)
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-20' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter le créneau' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))

		const ecranListe = await screen.findByRole('region', { name: 'Marchés / Boutiques' })
		expect(within(ecranListe).getByText('Marché de Cluny')).toBeInTheDocument()

		// Réouverture puis correction (changement de jour) -- la même sauvegarde
		// que le parcours d'édition d'it2, jusqu'au retour à la liste.
		const ligne = within(ecranListe).getByRole('button', { name: /Marché de Cluny/ })
		await utilisateur.click(ligne)
		expect(router.ecranCourant().id).toBe('modifier-creneau')

		expect(await screen.findByRole('textbox', { name: 'Lieu du créneau' })).toHaveValue(
			'Marché de Cluny',
		)
		fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-08-21' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer le créneau' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('marches-boutiques'))

		const creneauxApresModification = await creneauService.lister()
		expect(creneauxApresModification).toHaveLength(1)
		expect(creneauxApresModification[0]?.jour).toBe('2026-08-21')

		// Suppression par balayage (CA-LST-3, CA-LST-4) -- même geste que
		// `EcranCreneaux.test.tsx` (lot 2).
		const ecranListeApres = await screen.findByRole('region', { name: 'Marchés / Boutiques' })
		const ligneApres = within(ecranListeApres).getByRole('button', { name: /Marché de Cluny/ })
		balayer(ligneApres, DELTA_FRANCHI)

		const boutonSupprimer = within(ecranListeApres).getByRole('button', { name: 'Suppr.' })
		await utilisateur.click(boutonSupprimer)

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer ce créneau ?')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// Retour à l'état vide habité (CA-LST-6) -- plus aucun créneau.
		await waitFor(() => expect(screen.queryByText('Marché de Cluny')).not.toBeInTheDocument())
		expect(await screen.findByText('Aucun créneau enregistré')).toBeInTheDocument()
		expect(await creneauService.lister()).toHaveLength(0)
	})
})

/**
 * Test bout-en-bout du lot `vacances-edition-ecrans-et-cablage`
 * (`.claude/raffinage/vacances-it2.plan.md` §5 lot 2, §7, CA-FRM-6) : ouvrir
 * une periode depuis la liste, la corriger, revenir a la liste. Meme patron
 * que le bloc `creneaux edition de bout en bout` ci-dessus -- ligne ciblee
 * par `{ name: /<motif>/ }`, jamais par le texte de plage (clause de
 * ciblage, plan §3).
 */
describe('App -- edition de vacances de bout en bout (vacances-it2, CA-FRM-6)', () => {
	it('ouvre une periode depuis la liste, la corrige, revient a la liste', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Vacances' }))
		expect(router.ecranCourant().id).toBe('vacances')

		await utilisateur.click(screen.getByRole('button', { name: 'Créer une période' }))
		fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'Fermeture aout' } })
		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-10' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter la période' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('vacances'))

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('modifier-periode')
		expect(
			await screen.findByRole('region', { name: 'Modifier la période' }),
		).toBeInTheDocument()
		await waitFor(() => expect(screen.getByLabelText('Fin')).toHaveValue('2026-08-24'))

		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-09-01' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer la période' }))

		// onEcritureResolue -> onSortir -> router.retour() : retour à la liste
		// APRÈS résolution de la persistance (CLAUDE.md), jamais avant.
		await waitFor(() => expect(router.ecranCourant().id).toBe('vacances'))
		const ecranListe = within(await screen.findByRole('region', { name: 'Vacances' }))
		expect(ecranListe.getByText(/Fermeture aout/)).toBeInTheDocument()

		const periodes = await vacancesService.lister()
		expect(periodes).toHaveLength(1)
		expect(periodes[0]?.dateFin).toBe('2026-09-01')
		// id/creeLe conserves, rang inchange (CA-LST-1) : une seule periode, pas
		// de doublon ni de resurrection sous une cle neuve.
		expect(periodes[0]?.dateDebut).toBe('2026-08-10')
	})
})

/**
 * Test bout-en-bout du lot 3 (`.claude/raffinage/vacances-it3.plan.md` §5
 * lot 3, §7, criteres #4/#5) -- SEUL PROPRIETAIRE de ce fichier pour la
 * suppression : le balayage est hors de portee de jsdom (KR-060), le
 * parcours praticable est fiche -> suppression -> retour -> liste sans la
 * periode, jusqu'a l'etat vide habite (CA-LST-6). Service et routeur REELS
 * (meme `monter()` que les blocs ci-dessus) : seule la persistance est un
 * bouchon. N'AFFIRME AUCUN FOCUS -- propriete du lot 2
 * (`EcranVacances.test.tsx`).
 */
describe('App -- suppression d une periode de vacances (vacances-it3, criteres #4/#5)', () => {
	it('cree, rouvre, supprime depuis la fiche, retour a la liste vide habitee', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Vacances' }))
		expect(router.ecranCourant().id).toBe('vacances')

		await utilisateur.click(screen.getByRole('button', { name: 'Créer une période' }))
		fireEvent.change(screen.getByLabelText(/Motif/), {
			target: { value: "Fermeture de l'atelier" },
		})
		fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-08-10' } })
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-08-24' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Ajouter la période' }))
		await waitFor(() => expect(router.ecranCourant().id).toBe('vacances'))

		const ligne = await screen.findByRole('button', { name: /Fermeture de l.atelier/ })
		await utilisateur.click(ligne)

		expect(router.ecranCourant().id).toBe('modifier-periode')
		expect(
			await screen.findByRole('region', { name: 'Modifier la période' }),
		).toBeInTheDocument()
		await waitFor(() => expect(screen.getByLabelText('Fin')).toHaveValue('2026-08-24'))

		await utilisateur.click(screen.getByRole('button', { name: 'Supprimer cette période' }))
		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Supprimer cette période ?')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// onConfirmer -> onResolu (onEcritureResolue) -> onSortir -> router.retour() :
		// retour a la liste APRES resolution de la persistance (CLAUDE.md).
		await waitFor(() => expect(router.ecranCourant().id).toBe('vacances'))
		const ecranListe = within(await screen.findByRole('region', { name: 'Vacances' }))
		expect(
			await ecranListe.findByText("Aucune période enregistrée pour l'instant."),
		).toBeInTheDocument()
		expect(ecranListe.queryByText(/Fermeture de l.atelier/)).not.toBeInTheDocument()

		expect(await vacancesService.lister()).toHaveLength(0)
	})
})

/**
 * Test bout-en-bout du lot `ecran` (`.claude/raffinage/statistiques-it2.plan.md`
 * §5 lot 3, §7, CA-NAV-2/3) : l'entrée « Statistiques » du menu principal est
 * désormais ACTIVE (`ENTREES_MENU`, `src/routes.ts`) — burger réel, entrée
 * réelle, écran « Statistiques » poussé. Le contenu des trois onglets est
 * couvert au niveau composant (`EcranStatistiques.test.tsx`,
 * `VueRapport.test.tsx`) — ce test-ci ne prouve que le câblage (KR-017).
 */
describe('App — navigation reelle vers Statistiques (statistiques-it2, CA-NAV-2/3)', () => {
	it('entree Statistiques ouvre l ecran Statistiques, une seule sortie, retour restitue l Accueil', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Statistiques' }))

		expect(router.ecranCourant().id).toBe('statistiques')
		expect(await screen.findByRole('region', { name: 'Statistiques' })).toBeInTheDocument()
		expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument()

		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		expect(sorties[0]).toHaveAccessibleName('Retour')

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')
		expect(await screen.findByRole('button', { name: 'Ouvrir le menu' })).toBeInTheDocument()
	})
})

/**
 * Itération 5 de `statistiques` (`.claude/raffinage/statistiques-it5.plan.md`
 * §5 lot 2, §7) : `App` doit câbler `modeleService` (en plus de `seanceService`,
 * déjà branché depuis l'it2) sur `EcranStatistiques` -- une carte du catalogue
 * apparaît dans l'onglet Moyennes sans que rien ne l'y ait recopiée à la main.
 * Service et routeur RÉELS (même `monter()` que les blocs ci-dessus), preuve du
 * câblage seulement -- le contenu détaillé de la vue est couvert par
 * `VueMoyennes.test.tsx`.
 */
describe('App — Statistiques recoit modeleService : onglet Moyennes affiche le catalogue (statistiques-it5, cablage lot 2)', () => {
	it('une seance close de vache rend sa carte dans l onglet Moyennes', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService } = monter()

		await modeleService.creer('vache', 10)
		const seance = await seanceService.creerEtDemarrer('vache')
		await seanceService.terminer(seance.id, { quantite: 2, prixUnitaire: 10 })

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
		await utilisateur.click(screen.getByRole('button', { name: 'Statistiques' }))
		await utilisateur.click(await screen.findByRole('tab', { name: 'Moyennes' }))

		const carte = (await screen.findByText('vache')).closest('li')
		if (carte === null) {
			throw new Error('test setup: <li> introuvable autour de la carte vache')
		}
		// Horloge non avancee (monter() ne pilote rien ici) : fabricationMs vaut 0,
		// donc une moyenne DEFINIE a "0 min" -- pas le "-" d'une moyenne absente.
		expect(within(carte).getByText('1 séance')).toBeInTheDocument()
		expect(within(carte).getByText('0 min')).toBeInTheDocument()
	})
})

/**
 * Itération 1 de `autre` (`.claude/raffinage/autre-it1.plan.md` §5 lot 3, §7,
 * CA-AUT-1, CA-AUT-5, CA-NAV-4) : le bloc cumul de l'Accueil, rendu actionnable,
 * mène à l'écran « Temps « Autre » », absent du menu (CA-NAV-2 intact). Service
 * et routeur RÉELS, horloge injectée et pilotée à la main (KR-002) -- seule la
 * persistance est un bouchon.
 */
describe('App — navigation reelle vers Temps Autre depuis le bloc cumul de l Accueil (autre-it1, CA-AUT-1/5, CA-NAV-4)', () => {
	it('le bloc cumul ouvre Temps Autre, une seule sortie, et un ajustement pose se lit au retour sur l Accueil', async () => {
		const utilisateur = userEvent.setup()
		const { router, seanceService, modeleService, reglagesService, vacancesService, horloge } =
			monter()

		// 20 min de « Autre » mesure sur la journee courante, avant tout montage.
		await seanceService.demarrerAutre()
		horloge.avancerDe(20 * 60_000)
		await seanceService.arreterAutre()

		render(
			<App
				router={router}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creerCreneauServiceFactice()}
				vacancesService={vacancesService}
			/>,
		)

		const boutonCumul = await screen.findByRole('button', { name: 'Temps « Autre » par jour' })
		expect(within(boutonCumul).getByText('20 min')).toBeInTheDocument()
		await utilisateur.click(boutonCumul)

		expect(router.ecranCourant().id).toBe('temps-autre')
		expect(await screen.findByRole('region', { name: 'Temps « Autre »' })).toBeInTheDocument()
		expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument()

		const sorties = screen.getAllByRole('button', {
			name: /^(Ouvrir le menu|Retour|Fermer)$/,
		})
		expect(sorties).toHaveLength(1)
		expect(sorties[0]).toHaveAccessibleName('Retour')

		const champ = await screen.findByLabelText(/^Temps du /)
		fireEvent.change(champ, { target: { value: '02:35' } })
		await waitFor(() => expect(screen.getByText('Ajusté')).toBeInTheDocument())

		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(router.ecranCourant().id).toBe('accueil')

		const boutonCumulRetour = await screen.findByRole('button', {
			name: 'Temps « Autre » par jour',
		})
		expect(within(boutonCumulRetour).getByText('2 h 35')).toBeInTheDocument()
		expect(within(boutonCumulRetour).getByText('Ajusté')).toBeInTheDocument()
	})
})
