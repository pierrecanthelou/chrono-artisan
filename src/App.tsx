import { useState, useSyncExternalStore } from 'react'

import { MenuPrincipal } from './brain/components'
import type { CreneauService } from './brain/CreneauService'
import type { ModeleService } from './brain/ModeleService'
import type { ReglagesService } from './brain/ReglagesService'
import type { Router } from './brain/Router'
import type { SeanceService } from './brain/SeanceService'
import type { VacancesService } from './brain/VacancesService'
import { CompositionEcrans } from './CompositionEcrans'
import { ECRAN_ACCUEIL, ENTREES_MENU } from './routes'

/**
 * Racine de composition — remplace le rendu statique de `main.tsx` (lot
 * `cloture-ecran`, cloture-it1.plan.md §5). Seul fichier du dépôt, avec
 * `src/routes.ts` et `src/CompositionEcrans.tsx`, qui nomme des écrans de
 * plusieurs features à la fois : c'est du câblage, pas du couplage (KR-008) —
 * aucune feature n'importe l'autre, elles ne se parlent qu'à travers les
 * contrats `brain/` qu'`App` leur transmet en props.
 *
 * `router`/`seanceService`/`modeleService`/`reglagesService`/`creneauService`
 * sont INJECTÉS, jamais construits ici : seul `main.tsx` fabrique l'horloge
 * réelle et les services qui en dépendent (KR-002) — `App` reste testable de
 * bout en bout sans jamais toucher à `Date.now()` (voir src/tests/App.test.tsx).
 *
 * Itération 1 de `reglages` (`.claude/raffinage/reglages-it1.plan.md` §5 lot
 * 2) : une branche de rendu de plus (`reglages`), et `reglagesService`
 * transmis TEL QUEL à `EcranCloture` — jamais `useSmicReference` appelé ici,
 * `App` ne se remonte pas (voir la doc de `ProprietesApp.reglagesService`).
 *
 * Itération 1 de `catalogue` (`.claude/raffinage/catalogue-it1.plan.md` §5 lot
 * 2) : deux branches de rendu de plus (`catalogue`, `modele`), même patron que
 * `production`/`nouvelle-seance` — `handleOuvrirCreationModele` pousse
 * `'modele'` (modale) ; `onEnregistre` d'`EcranModele` et `onSortir` des deux
 * écrans partagent le même `handleRetour`.
 *
 * Itération 1 de `creneaux` (`.claude/raffinage/creneaux-it1.plan.md` §5 lot 3) :
 * la pile de couches d'écrans (`rendreCouche` et son sous-arbre) est désormais
 * portée par `CompositionEcrans` — extraction à comportement NUL (§5 lot 3,
 * désaccord §8-8) : `App` garde `useSyncExternalStore`, ses trois états locaux
 * et `MenuPrincipal`, et transmet `pile`/`menuOuvert`/les services/les rappels
 * en props. `handleCreerCreneau` pousse `'nouveau-creneau'` (modale), même
 * patron que `handleCreerSeance`/`handleOuvrirCreationModele`.
 *
 * Itération 2 de `creneaux` (`.claude/raffinage/creneaux-it2.plan.md` §5 lot 2,
 * CA-LST-2) : un quatrième état local, `idCreneauOuvert`, et
 * `handleOuvrirCreneau` — calque exact d'`ouvrirSeance`/`handleOuvrirModele` :
 * pose l'id PUIS pousse `'modifier-creneau'` (modale, distincte de
 * `'nouveau-creneau'` — deux routes, une composante, plan §4). Aucun reset à
 * `null` avant `handleCreerCreneau` : `CompositionEcrans` passe `idCreneau={null}`
 * EN DUR sur la branche `'nouveau-creneau'`, ce qui rend l'oubli non
 * représentable — contrairement à `idModeleOuvert`, qui doit être remis à
 * `null` à la main avant chaque création (plan it2 §4).
 *
 * Abonnement au routeur : `useSyncExternalStore(router.souscrire, router.pile)`
 * — projette la pile d'identifiants d'écran (tableau stable, même référence
 * tant que rien n'a changé, KR-018), JAMAIS un objet reconstruit à chaque appel
 * comme `ecranCourant()`, qui ferait boucler React à l'infini. Depuis
 * l'itération 2 (`.claude/raffinage/production-it2.plan.md` §3.B), `CompositionEcrans`
 * rend **une couche par entrée de la pile** — sommet visible et interactif,
 * couches du dessous montées mais masquées (`visibility: hidden` + `aria-hidden`,
 * jamais démontées tant qu'elles restent dans `router.pile()`) — au lieu d'un
 * seul écran choisi par `if`/`else if`, qui démontait tout ce qui n'était pas
 * le sommet et cassait CA-NAV-6 sur une liste défilante (KR-026).
 *
 * `idSeanceCloture` est un état LOCAL de composition, pas un contrat `brain/` :
 * le `Router` reste sans paramètre (un paramètre opaque en ferait un porteur
 * de donnée métier non typée, cloture-cadrage/tour1-tech-lead.md).
 *
 * `idModeleOuvert` (itération 3 de `catalogue`, catalogue-it3.plan.md §5 lot
 * 2) : miroir EXACT du même patron — état local, `null` tant qu'aucune fiche
 * de modèle n'est ouverte. `handleOuvrirCreationModele` le remet à `null`
 * AVANT de pousser l'écran : sans ce reset, le « + » d'en-tête rouvrirait la
 * fiche du dernier modèle consulté au lieu du formulaire de création vide.
 *
 * `menuOuvert` (lot `ecran-production`, production-it1.plan.md §3.A/§8-4) : état
 * LOCAL lui aussi, au même titre. `MenuPrincipal` reste un FRÈRE de la pile de
 * couches, inchangé dans son principe depuis it1 — il se pose par-dessus TOUTE
 * la pile, pas par écran, `App` étant le seul point qui voit la pile entière ET
 * le menu comme deux frères, donc le seul qui peut rendre la première inerte
 * (`aria-hidden`) pendant que le second est ouvert : ni `MenuPrincipal` (ne
 * possède pas l'arbre du dessous), ni `CoquilleEcran` (son `aria-disabled` porte
 * un sens différent — « aucune destination câblée », pas « temporairement
 * recouvert »).
 *
 * Itération 1 de `autre` (`.claude/raffinage/autre-it1.plan.md` §5 lot 3) :
 * `handleOuvrirTempsAutre` pousse `'temps-autre'`, même patron sans état que
 * `handleDemarree`/la route `'statistiques'` — aucun id à porter. Câblage
 * mécanique, symétrique de `CompositionEcrans.tsx` et `routes.ts` (même lot) :
 * ce fichier n'était pas nommé par la liste de fichiers du lot, mais
 * `ProprietesCompositionEcrans.onOuvrirTempsAutre` est **requise** — sans ce
 * geste ici, `tsc --noEmit` ne compile pas et la route posée par ce lot reste
 * inatteignable depuis l'Accueil.
 */

export type ProprietesApp = {
	readonly router: Router
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
	/**
	 * Itération 1 de `reglages` — transmis tel quel à `EcranCloture` (qui lit le
	 * SMIC de référence via `useSmicReference`) et à `EcranReglages`.
	 * `useSmicReference` n'est JAMAIS appelé ICI : `App` ne se remonte pas, la
	 * valeur y serait figée pour la vie de l'application (CA-SET-1 vert en test,
	 * faux en usage).
	 */
	readonly reglagesService: ReglagesService
	/** Itération 1 de `creneaux` — transmis tel quel à `EcranCreneaux` et à `EcranFormulaireCreneau`. */
	readonly creneauService: CreneauService
	/** Itération 1 de `vacances` (lot 2) — transmis tel quel à `EcranVacances` et à `EcranPeriodeVacances`. */
	readonly vacancesService: VacancesService
}

export function App({
	router,
	seanceService,
	modeleService,
	reglagesService,
	creneauService,
	vacancesService,
}: ProprietesApp) {
	const pile = useSyncExternalStore(router.souscrire, router.pile)
	const [idSeanceCloture, setIdSeanceCloture] = useState<string | null>(null)
	const [idModeleOuvert, setIdModeleOuvert] = useState<string | null>(null)
	const [idCreneauOuvert, setIdCreneauOuvert] = useState<string | null>(null)
	const [idPeriodeOuverte, setIdPeriodeOuverte] = useState<string | null>(null)
	const [menuOuvert, setMenuOuvert] = useState(false)

	/**
	 * Ouvre la clôture pour une séance donnée — remplace `handleTerminerSeance`
	 * (production-it2, `production/specification.json` → `brain_contracts`) :
	 * son corps n'avait rien de propre à « terminer » ni à la carte active, et le
	 * nom mentirait désormais qu'une ligne de n'importe quel statut peut
	 * l'appeler (`EcranProduction.onOuvrirSeance`, en plus d'`EcranAccueil.
	 * onTerminerSeance`, inchangé côté signature).
	 */
	function ouvrirSeance(idSeance: string): void {
		setIdSeanceCloture(idSeance)
		router.pousser('cloture')
	}

	function handleRetour(): void {
		router.retour()
	}

	/**
	 * Ouvre l'écran « Nouvelle séance » (modale) — câblée sur le bouton « + »
	 * d'en-tête et le CTA de l'état vide d'`EcranProduction.onCreerSeance`
	 * (production-it3.plan.md §3/§5 lot 2, CA-LST-5/CA-LST-6).
	 */
	function handleCreerSeance(): void {
		router.pousser('nouvelle-seance')
	}

	/**
	 * Ouvre l'écran « Modèle d'objet » (modale) — câblée sur le bouton « + »
	 * d'en-tête d'`EcranCatalogue.onOuvrirCreation`
	 * (catalogue-it1.plan.md §3/§5 lot 2, CA-CAT-2).
	 *
	 * `idModeleOuvert` remis à `null` AVANT de pousser l'écran (catalogue-it3.
	 * plan.md §5 lot 2) : sans ce reset, `EcranModele` aiguillerait vers la
	 * fiche du dernier modèle consulté au lieu du formulaire de création vide.
	 */
	function handleOuvrirCreationModele(): void {
		setIdModeleOuvert(null)
		router.pousser('modele')
	}

	/**
	 * Ouvre la fiche d'un modèle existant (itération 3 de `catalogue`,
	 * catalogue-it3.plan.md §5 lot 2, CA-CAT-5) — câblée sur
	 * `EcranCatalogue.onOuvrirModele`, transmis à `LigneCatalogue`. Même
	 * patron qu'`ouvrirSeance` ci-dessus.
	 */
	function handleOuvrirModele(idModele: string): void {
		setIdModeleOuvert(idModele)
		router.pousser('modele')
	}

	/**
	 * Démarre une séance depuis le Catalogue — appelée une fois
	 * `SeanceService.creerEtDemarrer` résolu, que ce soit depuis la fiche d'un
	 * modèle (itération 7, catalogue-it7.plan.md §5 lot 2, KR-042) ou depuis
	 * une ligne du Catalogue (itération 8, catalogue-it8.plan.md §5 lot 1) —
	 * un seul rappel à DEUX sites d'appel plutôt que deux fonctions de corps
	 * identique (plan §8 désaccord 13, renommé depuis `handleDemarreDepuisModele`).
	 * `router.presenter` et non `router.retour()` : l’artisane peut être à deux
	 * profondeurs (`accueil → catalogue → modele`), et `presenter` remplace la
	 * pile en un seul geste, jamais une boucle de `retour()`. `idModeleOuvert`
	 * et `idSeanceCloture` ne sont PAS remis à `null` — la pile reste la seule
	 * source de vérité de « quelle fiche est ouverte » (plan §5 lot 2).
	 */
	function handleDemarree(): void {
		router.presenter(ECRAN_ACCUEIL)
	}

	function handleOuvrirMenu(): void {
		setMenuOuvert(true)
	}

	function handleFermerMenu(): void {
		setMenuOuvert(false)
	}

	function handleChoisirMenu(id: string): void {
		router.pousser(id)
	}

	/**
	 * Ouvre l'écran « Nouveau créneau » (modale) — câblée sur le bouton « + »
	 * d'en-tête et le CTA de l'état vide d'`EcranCreneaux.onCreerCreneau`
	 * (creneaux-it1.plan.md §3/§5 lot 3, CA-LST-5/CA-LST-6), même patron que
	 * `handleCreerSeance`.
	 */
	function handleCreerCreneau(): void {
		router.pousser('nouveau-creneau')
	}

	/**
	 * Ouvre l'édition d'un créneau existant (itération 2 de `creneaux`,
	 * creneaux-it2.plan.md §5 lot 2, CA-LST-2) — câblée sur
	 * `EcranCreneaux.onOuvrirCreneau`, transmise à `LigneCreneau`. Même patron
	 * qu'`ouvrirSeance`/`handleOuvrirModele` ci-dessus.
	 */
	function handleOuvrirCreneau(idCreneau: string): void {
		setIdCreneauOuvert(idCreneau)
		router.pousser('modifier-creneau')
	}

	/**
	 * Ouvre l'écran « Nouvelle période » (modale) — câblée sur le bouton « + »
	 * d'en-tête et le CTA de l'état vide d'`EcranVacances.onCreerPeriode`
	 * (vacances-it1.plan.md §5 lot 2, CA-LST-5/CA-LST-6), même patron que
	 * `handleCreerCreneau`.
	 */
	function handleCreerPeriode(): void {
		router.pousser('nouvelle-periode')
	}

	/**
	 * Ouvre l'édition d'une période existante (itération 2 de `vacances`,
	 * vacances-it2.plan.md §5 lot 2, CA-LST-2) — câblée sur
	 * `EcranVacances.onOuvrirPeriode`, transmise à `LignePeriode`. Même patron
	 * qu'`handleOuvrirCreneau` ci-dessus.
	 */
	function handleOuvrirPeriode(idPeriode: string): void {
		setIdPeriodeOuverte(idPeriode)
		router.pousser('modifier-periode')
	}

	/**
	 * Ouvre l'écran « Temps « Autre » » (itération 1 de `autre`,
	 * autre-it1.plan.md §5 lot 3, CA-AUT-5) — câblée sur le bloc cumul de
	 * l'en-tête de l'Accueil (`EcranAccueil.onOuvrirTempsAutre`,
	 * `BlocCumulJour.onOuvrir`). Aucun état de composition à poser : la route
	 * `'temps-autre'` ne dépend d'aucun id, même patron que `'statistiques'`.
	 */
	function handleOuvrirTempsAutre(): void {
		router.pousser('temps-autre')
	}

	return (
		<>
			<CompositionEcrans
				pile={pile}
				menuOuvert={menuOuvert}
				seanceService={seanceService}
				modeleService={modeleService}
				reglagesService={reglagesService}
				creneauService={creneauService}
				vacancesService={vacancesService}
				idSeanceCloture={idSeanceCloture}
				idModeleOuvert={idModeleOuvert}
				idCreneauOuvert={idCreneauOuvert}
				idPeriodeOuverte={idPeriodeOuverte}
				onSortir={handleRetour}
				onOuvrirSeance={ouvrirSeance}
				onCreerSeance={handleCreerSeance}
				onOuvrirCreationModele={handleOuvrirCreationModele}
				onOuvrirModele={handleOuvrirModele}
				onDemarree={handleDemarree}
				onOuvrirMenu={handleOuvrirMenu}
				onCreerCreneau={handleCreerCreneau}
				onOuvrirCreneau={handleOuvrirCreneau}
				onCreerPeriode={handleCreerPeriode}
				onOuvrirPeriode={handleOuvrirPeriode}
				onOuvrirTempsAutre={handleOuvrirTempsAutre}
			/>
			<MenuPrincipal
				entrees={ENTREES_MENU}
				ouvert={menuOuvert}
				onFermer={handleFermerMenu}
				onChoisir={handleChoisirMenu}
			/>
		</>
	)
}
