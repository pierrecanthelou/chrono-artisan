import type { ReactNode } from 'react'

import type { CreneauService } from './brain/CreneauService'
import type { ModeleService } from './brain/ModeleService'
import type { ReglagesService } from './brain/ReglagesService'
import type { EcranCourant } from './brain/Router'
import type { SeanceService } from './brain/SeanceService'
import type { VacancesService } from './brain/VacancesService'
import { EcranTempsAutre } from './features/autre'
import { EcranCatalogue, EcranModele } from './features/catalogue'
import { EcranAccueil } from './features/chronometre'
import { EcranCloture } from './features/cloture'
import { EcranCreneaux, EcranFormulaireCreneau } from './features/creneaux'
import { EcranNouvelleSeance, EcranProduction } from './features/production'
import { EcranReglages } from './features/reglages'
import { EcranStatistiques } from './features/statistiques'
import { EcranPeriodeVacances, EcranVacances } from './features/vacances'
import { ECRAN_ACCUEIL, routes } from './routes'

import styles from './App.module.css'

/**
 * Pile de couches d'écrans — extraite d'`App.tsx` à comportement NUL (lot
 * `cablage`, `.claude/raffinage/creneaux-it1.plan.md` §5 lot 3, désaccord §8-8) :
 * `rendreCouche` et le `<div>` racine de l'enveloppe d'écran (classe
 * `enveloppeEcran`, plus bas) sont repris caractère pour caractère depuis
 * `App.tsx`, qui garde pour lui `useSyncExternalStore`, ses trois états locaux
 * (`idSeanceCloture`, `idModeleOuvert`, `menuOuvert`) et `MenuPrincipal` — seuls
 * `pile`, `menuOuvert`, les deux états ci-dessus et les rappels de navigation
 * traversent la frontière, EN PROPS.
 *
 * Ce fichier ne construit ni service ni horloge : ils sont tous injectés par
 * `App`, qui les reçoit elle-même de `main.tsx`, seul point du dépôt qui fabrique
 * l'horloge réelle (KR-002).
 *
 * Itération 1 de `creneaux` (`.claude/raffinage/creneaux-it1.plan.md` §5 lot 3) :
 * deux branches de rendu de plus (`marches-boutiques`, `nouveau-creneau`), même
 * patron que `production`/`nouvelle-seance` — `onCreerCreneau` pousse
 * `'nouveau-creneau'` (modale) ; `onSortir` sert à la fois de croix de sortie et de
 * rappel `onCreee`, exactement comme `EcranNouvelleSeance.onCreee={handleRetour}`
 * ci-dessus (navigation après résolution de la persistance, CLAUDE.md).
 *
 * Itération 2 de `creneaux` (`.claude/raffinage/creneaux-it2.plan.md` §4/§5 lot 2,
 * CA-LST-2, CA-NAV-5) : une branche de rendu de plus, `'modifier-creneau'` —
 * DEUX routes pour un seul composant, `EcranFormulaireCreneau` (renommé
 * depuis `EcranNouveauCreneau` à it3, dette de nom remboursée — voir son
 * en-tête). `'nouveau-creneau'` passe
 * désormais `idCreneau={null}` EN DUR (jamais un état à remettre à `null`,
 * contrairement à `idModeleOuvert`) ; `'modifier-creneau'` lit `idCreneauOuvert`
 * et lève si atteinte sans lui, même calque que la branche `'cloture'`
 * ci-dessous. `EcranCreneaux` reçoit `onOuvrirCreneau`, câblée à `LigneCreneau`
 * (CA-LST-2, la ligne s'ouvre).
 *
 * Itération 1 de `vacances` (`.claude/raffinage/vacances-it1.plan.md` §5 lot 2) :
 * deux branches de rendu de plus (`vacances`, `nouvelle-periode`), même patron
 * que `marches-boutiques`/`nouveau-creneau` — `onCreerPeriode` pousse
 * `'nouvelle-periode'` (modale) ; `onSortir` sert à la fois de croix de sortie
 * et de rappel `onEcritureResolue` (navigation après résolution de la
 * persistance, CLAUDE.md).
 *
 * Itération 2 de `vacances` (`.claude/raffinage/vacances-it2.plan.md` §4/§5
 * lot 2, CA-LST-2, CA-NAV-5) : une branche de rendu de plus,
 * `'modifier-periode'` — DEUX routes pour un seul composant,
 * `EcranPeriodeVacances`, même calque que `nouveau-creneau`/`modifier-creneau` :
 * `'nouvelle-periode'` passe désormais `idPeriode={null}` EN DUR (jamais un
 * état à remettre à `null`) ; `'modifier-periode'` lit `idPeriodeOuverte` et
 * lève si atteinte sans elle, même calque que la branche `'modifier-creneau'`
 * ci-dessus. `EcranVacances` reçoit `onOuvrirPeriode`, câblée à `LignePeriode`
 * (CA-LST-2, la ligne s'ouvre).
 *
 * Itération 5 de `statistiques` (`.claude/raffinage/statistiques-it5.plan.md`
 * §5 lot 2) : `'statistiques'` reçoit désormais `modeleService`, en plus de
 * `seanceService` — `VueMoyennes` joint le catalogue aux séances closes pour
 * le temps moyen par unité. Aucune branche de rendu neuve, `modeleService`
 * est déjà un service composé plus haut.
 *
 * Itération 6 de `statistiques` (`.claude/raffinage/statistiques-it6.plan.md`
 * §5 lot 2) : `'statistiques'` reçoit désormais `vacancesService` -- déjà
 * présent dans les props de ce composant (l.84) et déjà câblé vers `'vacances'`
 * / `'nouvelle-periode'` / `'modifier-periode'` plus bas -- pour que
 * `PanneauRapport` compte les jours de fermeture qui recouvrent la période
 * affichée. Aucune instance neuve, aucun Contexte : deux sauts de props, même
 * patron que `modeleService`.
 *
 * Itération 1 de `autre` (`.claude/raffinage/autre-it1.plan.md` §5 lot 3) : une
 * branche de rendu de plus, `'temps-autre'` — `onOuvrirTempsAutre` pousse la
 * route, câblée sur `EcranAccueil.onOuvrirTempsAutre`
 * (`BlocCumulJour.onOuvrir`) ; `onSortir` sert de flèche de retour, même patron
 * que `'statistiques'` (une seule sortie, aucun état de composition à créer).
 */

export type ProprietesCompositionEcrans = {
	readonly pile: readonly string[]
	readonly menuOuvert: boolean
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
	readonly reglagesService: ReglagesService
	readonly creneauService: CreneauService
	readonly vacancesService: VacancesService
	readonly idSeanceCloture: string | null
	readonly idModeleOuvert: string | null
	readonly idCreneauOuvert: string | null
	readonly idPeriodeOuverte: string | null
	readonly onSortir: () => void
	readonly onOuvrirSeance: (idSeance: string) => void
	readonly onCreerSeance: () => void
	readonly onOuvrirCreationModele: () => void
	readonly onOuvrirModele: (idModele: string) => void
	readonly onDemarree: () => void
	readonly onOuvrirMenu: () => void
	readonly onCreerCreneau: () => void
	readonly onOuvrirCreneau: (idCreneau: string) => void
	/**
	 * Ouvre l'écran « Nouvelle période » (modale) — câblée sur le bouton « + »
	 * d'en-tête et le CTA de l'état vide d'`EcranVacances.onCreerPeriode`
	 * (vacances-it1.plan.md §5 lot 2, CA-LST-5/CA-LST-6), même patron que
	 * `onCreerCreneau`.
	 */
	readonly onCreerPeriode: () => void
	/**
	 * Ouvre l'édition d'une période existante (itération 2 de `vacances`,
	 * vacances-it2.plan.md §5 lot 2, CA-LST-2) — transmise telle quelle à
	 * `LignePeriode.onOuvrir`. **Requise**, pas optionnelle, même motif que
	 * `onOuvrirCreneau`.
	 */
	readonly onOuvrirPeriode: (idPeriode: string) => void
	/**
	 * Ouvre l'écran « Temps « Autre » » (itération 1 de `autre`,
	 * autre-it1.plan.md §5 lot 3, CA-AUT-5) — transmise telle quelle à
	 * `EcranAccueil.onOuvrirTempsAutre`. **Requise**, pas optionnelle, même motif
	 * que `onCreerPeriode` : un défaut no-op ferait d'un câblage oublié un
	 * bouton qui ne fait rien, silencieusement.
	 */
	readonly onOuvrirTempsAutre: () => void
}

export function CompositionEcrans({
	pile,
	menuOuvert,
	seanceService,
	modeleService,
	reglagesService,
	creneauService,
	vacancesService,
	idSeanceCloture,
	idModeleOuvert,
	idCreneauOuvert,
	idPeriodeOuverte,
	onSortir,
	onOuvrirSeance,
	onCreerSeance,
	onOuvrirCreationModele,
	onOuvrirModele,
	onDemarree,
	onOuvrirMenu,
	onCreerCreneau,
	onOuvrirCreneau,
	onCreerPeriode,
	onOuvrirPeriode,
	onOuvrirTempsAutre,
}: ProprietesCompositionEcrans) {
	function rendreCouche(id: string, estSommet: boolean): ReactNode {
		const route = routes[id]
		if (route === undefined) {
			// Référence pendante, exposée à voix haute plutôt que réparée en silence
			// (CLAUDE.md § Architecture) : `Router.pousser` valide déjà tout id
			// contre cette même table avant de l'empiler (Router.ts → exigerEcran) —
			// cette branche ne devrait donc jamais s'exécuter. Elle existe pour que
			// `noUncheckedIndexedAccess` ne puisse pas cacher un id orphelin
			// derrière une assertion, pas pour gérer un cas réel.
			throw new Error(`App — écran '${id}' absent de la table de routes.`)
		}
		const ecran: EcranCourant = { id, titre: route.titre, presentation: route.presentation }

		if (id === 'cloture') {
			if (idSeanceCloture === null) {
				// Référence pendante, exposée à voix haute plutôt que réparée en silence
				// (CLAUDE.md § Architecture) : `router.pousser('cloture')` n'est appelé
				// qu'à l'intérieur d'`ouvrirSeance`, qui pose toujours l'id avant — cet
				// état ne devrait jamais être atteignable. Le laisser retomber sur
				// `EcranAccueil` sous une présentation `push` sans `onSortir` câblé
				// laisserait un écran sans issue, silencieusement.
				throw new Error(
					"App — écran 'cloture' atteint sans idSeance : chemin non couvert par cette itération.",
				)
			}
			return (
				<EcranCloture
					ecran={ecran}
					idSeance={idSeanceCloture}
					seanceService={seanceService}
					reglagesService={reglagesService}
					onSortir={onSortir}
					onEnregistree={onSortir}
					onRetiree={onSortir}
				/>
			)
		}

		if (id === 'production') {
			return (
				<EcranProduction
					ecran={ecran}
					seanceService={seanceService}
					onSortir={onSortir}
					onOuvrirSeance={onOuvrirSeance}
					onCreerSeance={onCreerSeance}
					auSommet={estSommet}
				/>
			)
		}

		if (id === 'nouvelle-seance') {
			return (
				<EcranNouvelleSeance
					ecran={ecran}
					seanceService={seanceService}
					modeleService={modeleService}
					onSortir={onSortir}
					onCreee={onSortir}
				/>
			)
		}

		if (id === 'catalogue') {
			return (
				<EcranCatalogue
					ecran={ecran}
					modeleService={modeleService}
					seanceService={seanceService}
					onSortir={onSortir}
					onOuvrirCreation={onOuvrirCreationModele}
					onOuvrirModele={onOuvrirModele}
					onDemarree={onDemarree}
					auSommet={estSommet}
				/>
			)
		}

		if (id === 'modele') {
			return (
				<EcranModele
					ecran={ecran}
					modeleService={modeleService}
					seanceService={seanceService}
					idModele={idModeleOuvert}
					onSortir={onSortir}
					onEnregistre={onSortir}
					onDemarree={onDemarree}
				/>
			)
		}

		if (id === 'reglages') {
			return (
				<EcranReglages
					ecran={ecran}
					reglagesService={reglagesService}
					onSortir={onSortir}
				/>
			)
		}

		if (id === 'marches-boutiques') {
			return (
				<EcranCreneaux
					ecran={ecran}
					creneauService={creneauService}
					onSortir={onSortir}
					onCreerCreneau={onCreerCreneau}
					onOuvrirCreneau={onOuvrirCreneau}
					auSommet={estSommet}
				/>
			)
		}

		if (id === 'nouveau-creneau') {
			return (
				<EcranFormulaireCreneau
					ecran={ecran}
					creneauService={creneauService}
					idCreneau={null}
					onSortir={onSortir}
					onEcritureResolue={onSortir}
				/>
			)
		}

		if (id === 'modifier-creneau') {
			if (idCreneauOuvert === null) {
				// Référence pendante, exposée à voix haute plutôt que réparée en silence
				// (CLAUDE.md § Architecture) : `router.pousser('modifier-creneau')` n'est
				// appelé qu'à l'intérieur d'`App.handleOuvrirCreneau`, qui pose toujours
				// l'id avant — cet état ne devrait jamais être atteignable. Même calque
				// que la branche 'cloture' ci-dessus.
				throw new Error(
					"App — écran 'modifier-creneau' atteint sans idCreneau : chemin non couvert par cette itération.",
				)
			}
			return (
				<EcranFormulaireCreneau
					ecran={ecran}
					creneauService={creneauService}
					idCreneau={idCreneauOuvert}
					onSortir={onSortir}
					onEcritureResolue={onSortir}
				/>
			)
		}

		if (id === 'vacances') {
			return (
				<EcranVacances
					ecran={ecran}
					vacancesService={vacancesService}
					onSortir={onSortir}
					onCreerPeriode={onCreerPeriode}
					onOuvrirPeriode={onOuvrirPeriode}
					auSommet={estSommet}
				/>
			)
		}

		if (id === 'nouvelle-periode') {
			return (
				<EcranPeriodeVacances
					ecran={ecran}
					vacancesService={vacancesService}
					idPeriode={null}
					onSortir={onSortir}
					onEcritureResolue={onSortir}
				/>
			)
		}

		if (id === 'modifier-periode') {
			if (idPeriodeOuverte === null) {
				// Référence pendante, exposée à voix haute plutôt que réparée en
				// silence (CLAUDE.md § Architecture) : `router.pousser('modifier-
				// periode')` n'est appelé qu'à l'intérieur d'`App.handleOuvrirPeriode`,
				// qui pose toujours l'id avant — cet état ne devrait jamais être
				// atteignable. Même calque que la branche 'modifier-creneau' ci-dessus.
				throw new Error(
					"App — écran 'modifier-periode' atteint sans idPeriode : chemin non couvert par cette itération.",
				)
			}
			return (
				<EcranPeriodeVacances
					ecran={ecran}
					vacancesService={vacancesService}
					idPeriode={idPeriodeOuverte}
					onSortir={onSortir}
					onEcritureResolue={onSortir}
				/>
			)
		}

		if (id === 'statistiques') {
			return (
				<EcranStatistiques
					ecran={ecran}
					seanceService={seanceService}
					modeleService={modeleService}
					vacancesService={vacancesService}
					onSortir={onSortir}
				/>
			)
		}

		if (id === ECRAN_ACCUEIL) {
			return (
				<EcranAccueil
					ecran={ecran}
					seanceService={seanceService}
					modeleService={modeleService}
					onTerminerSeance={onOuvrirSeance}
					onOuvrirMenu={onOuvrirMenu}
					onOuvrirTempsAutre={onOuvrirTempsAutre}
					auSommet={estSommet}
				/>
			)
		}

		if (id === 'temps-autre') {
			return (
				<EcranTempsAutre ecran={ecran} seanceService={seanceService} onSortir={onSortir} />
			)
		}

		// Référence pendante, exposée à voix haute plutôt que réparée en silence
		// (CLAUDE.md § Architecture) : le menu peut désormais pousser les six
		// identifiants actifs (routes.ts → ENTREES_MENU), et cette fonction ne connaît
		// qu'une branche par écran câblé. Un id sans branche dédiée ne doit jamais
		// retomber silencieusement sur l'Accueil sous une présentation qui ne lui
		// correspond pas.
		throw new Error(`App — écran '${id}' atteint sans branche de rendu dédiée.`)
	}

	return (
		<div className={styles.enveloppeEcran} aria-hidden={menuOuvert ? true : undefined}>
			{pile.map((id, index) => {
				const estSommet = index === pile.length - 1
				return (
					<div
						// `${index}:${id}` et non `id` seul : `Router.pousser` ne
						// dédoublonne que le SOMMET (même id consécutif) — `presenter()`
						// peut légitimement faire réapparaître un id déjà présent plus
						// bas dans la pile (Router.test.ts, cas [alpha, beta, alpha]).
						// Sur une pile à doublon, une clé par id seul ferait fusionner
						// deux couches distinctes sous une même identité React, qui
						// perdrait ou mélangerait l'état DOM que CA-NAV-6 dépend de voir
						// stable. L'index reste un identifiant de position valide ici :
						// la pile ne grandit/rétrécit qu'en fin de tableau (push/pop).
						key={`${index}:${id}`}
						className={styles.coucheEcran}
						aria-hidden={estSommet ? undefined : true}
						// Valeur véritablement dynamique (dépend de la position dans la
						// pile courante) : `display: none`/l'attribut `hidden` retireraient
						// la couche du flux ou du DOM, perdant sa position de défilement et
						// son focus — exactement ce que CA-NAV-6 interdit (§3.B du plan).
						style={{ visibility: estSommet ? 'visible' : 'hidden' }}
					>
						{rendreCouche(id, estSommet)}
					</div>
				)
			})}
		</div>
	)
}
