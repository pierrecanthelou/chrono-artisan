import { useEffect, useRef, type KeyboardEvent } from 'react'

import { piegerTabulation } from '../utils/piegeTabulation'

import styles from './MenuPrincipal.module.css'

/**
 * Tiroir de menu — le **logement**, jamais la liste des destinations.
 *
 * Source de rendu : `project/Atelier Artisan.dc.html` l.571-590 (voile plein écran
 * + tiroir de 284 px ancré à droite). Le prototype fait foi sur le rendu, jamais
 * sur un texte ni sur un nombre : les libellés d'entrée viennent de l'appelant,
 * les couleurs des tokens.
 *
 * **`brain/` ne connaît aucune destination du produit** — même doctrine que
 * `Router` (table de routes injectée) et que `CoquilleEcran.debutEnTete`. Ce
 * composant reçoit des entrées et rend ce qu'on lui donne : la liste réelle vit
 * dans `src/routes.ts`, et c'est `App` qui la lui passe. Sans ça, la moitié du
 * contrat de navigation deviendrait invérifiable sans livrer six features
 * d'avance.
 *
 * Ce qu'il porte, lui, et que personne d'autre ne peut porter :
 *  · le **piège de focus** — `Tab` ne sort pas du tiroir tant qu'il est ouvert ;
 *  · l'**échappement clavier** — `Échap` ferme et rend le focus au déclencheur ;
 *  · le **voile** — un clic dessus ferme sans jamais choisir.
 *
 * Ce qu'il ne porte **pas** : l'inertie de l'écran situé dessous. `aria-hidden`
 * sur le fond appartient à `App`, seul à voir l'écran courant et le menu comme
 * deux frères — un composant ne cache pas un arbre qu'il ne possède pas.
 *
 * Radix n'est **pas** réimporté ici (KR-016 / CA-TEC-2) : le point d'audit unique
 * de la dépendance reste `DialogueConfirmation`, et un tiroir de navigation n'est
 * pas un dialogue. Le piège de focus est écrit à la main, en une trentaine de
 * lignes, plutôt qu'en élargissant une dérogation de dépendance.
 */

/**
 * Une destination du menu, en **données pures** : aucune route, aucun composant,
 * aucun élément React. C'est ce qui permet à `src/routes.ts` (un `.ts`) de les
 * déclarer — et ce qui empêche `brain/` de connaître les six écrans du produit.
 *
 * `tracesIcone` porte les attributs `d` de l'icône, dans l'ordre du canonique :
 * chaque destination a la sienne, donc elle voyage avec l'entrée. Les faire vivre
 * ici ferait de ce fichier un index des écrans de l'application.
 *
 * `actif: false` est une inertie **structurelle** — la feature de cette
 * destination n'existe pas encore dans le build, et rien que fait l’artisane ne
 * l'activera. L'entrée est donc rendue **à l'identique** de l'entrée active,
 * `aria-disabled` plutôt que `disabled` : elle reste dans l'ordre de tabulation et
 * annonçable au lecteur d'écran, parce que CA-NAV-2 nomme les six destinations et
 * qu'en retirer cinq mentirait sur ce que le produit deviendra.
 */
export type EntreeMenu = {
	readonly id: string
	readonly libelle: string
	/** Attributs `d` des tracés SVG de l'icône, dans l'ordre du canonique. */
	readonly tracesIcone: readonly string[]
	/** `false` → rendue, annonçable, mais ne choisit rien (inertie structurelle). */
	readonly actif: boolean
}

export type ProprietesMenuPrincipal = {
	/**
	 * Les destinations, **dans l'ordre d'affichage**. La dernière est détachée en
	 * bas du tiroir (espace souple avant elle + filet de séparation) — c'est une
	 * règle de mise en page du tiroir, pas une propriété de la destination : elle
	 * ne demande donc pas à `brain/` de savoir laquelle est « Réglages ».
	 */
	readonly entrees: readonly EntreeMenu[]
	/** Ouverture possédée par l'appelant — le tiroir ne se ferme jamais tout seul. */
	readonly ouvert: boolean
	/**
	 * Chemin de fermeture. Appelé par le bouton croix, par `Échap`, par un clic sur
	 * le voile — **et** juste avant `onChoisir`, les quatre gestes valant la même
	 * chose du point de vue du tiroir.
	 */
	readonly onFermer: () => void
	/**
	 * Destination choisie. Appelé **après** `onFermer`, dans cet ordre et jamais
	 * l'inverse : le menu se referme, puis l'écran s'empile (contrat de design
	 * § 3.A). Naviguer d'abord laisserait le voile posé sur l'écran d'arrivée le
	 * temps d'un rendu.
	 *
	 * Une entrée `actif: false` ne l'appelle **jamais** — un `aria-disabled` reste
	 * cliquable, la garde est donc comportementale et non décorative (KR-017).
	 */
	readonly onChoisir: (id: string) => void
}

/**
 * Nom accessible du tiroir. Le canonique n'affiche qu'un micro-libellé de marque ;
 * sans nom de région, la navigation serait muette au lecteur d'écran.
 */
export const LIBELLE_NAVIGATION = 'Menu principal'

/**
 * Micro-libellé de marque en tête du tiroir — `project/Atelier Artisan.dc.html`
 * l.575. Texte de produit figé, jamais une prop : le même mot dans tout le produit.
 */
export const LIBELLE_MARQUE = 'Atelier Artisan'

/**
 * Nom accessible du bouton de fermeture. « Fermer le **menu** » et non « Fermer » :
 * `CoquilleEcran` pose déjà un « Fermer » sur les écrans modaux, et deux contrôles
 * homonymes dans le même arbre sont deux contrôles qu'on confond à l'oreille.
 */
export const LIBELLE_FERMER = 'Fermer le menu'

/** Croix de fermeture — même tracé que la sortie modale de `CoquilleEcran` (l.576). */
const TRACE_FERMER = 'M6 6l12 12M18 6L6 18'

/** Chevron de fin de ligne, purement décoratif (l.579-587, `opacity:.35`). */
const TRACE_CHEVRON = 'M9 6l6 6-6 6'

/**
 * Contrôles tabulables du tiroir, pour `piegerTabulation`.
 *
 * Le sélecteur ne retient que `button` : c'est tout ce que ce tiroir contient, et
 * une liste générique de sélecteurs (liens, champs, `[tabindex]`) décrirait des
 * cas qui n'existent pas ici. `:not([disabled])` reste là parce qu'un bouton
 * désactivé sortirait de l'ordre de tabulation — ce que ce composant ne fait
 * jamais (`aria-disabled`, jamais `disabled`), mais la boucle ne doit pas dépendre
 * de cette promesse.
 */
const SELECTEUR_TABULABLES = 'button:not([disabled])'

export function MenuPrincipal({
	entrees,
	ouvert,
	onFermer,
	onChoisir,
}: ProprietesMenuPrincipal): JSX.Element | null {
	const refTiroir = useRef<HTMLElement | null>(null)
	const refFermer = useRef<HTMLButtonElement | null>(null)
	/**
	 * Élément qui avait le focus à l'ouverture — le burger, en pratique. Restauré à
	 * la fermeture : « `Échap` ferme et rend le focus au déclencheur » est une
	 * clause du contrat, elle vit dans le contrat. Sans elle, fermer le menu
	 * renverrait le focus au `<body>` et la tabulation reprendrait du début de la
	 * page.
	 */
	const refDeclencheur = useRef<HTMLElement | null>(null)

	/**
	 * Déplacement impératif du focus — un des rares emplois légitimes d'un effet
	 * (docs/WORKFLOW.md § What to Avoid : jamais pour de l'état dérivé, toujours
	 * pour une API impérative du DOM).
	 *
	 * Le nettoyage rend le focus au déclencheur, et il couvre les deux sorties d'un
	 * seul geste : `ouvert` qui repasse à `false`, et le démontage du composant. Le
	 * déclencheur est capturé dans une variable locale avant le retour — lire le
	 * `ref` depuis la fermeture le lirait au moment du nettoyage, où il peut déjà
	 * avoir été réécrit par une réouverture.
	 */
	useEffect(() => {
		if (!ouvert) {
			return
		}
		refDeclencheur.current =
			document.activeElement instanceof HTMLElement ? document.activeElement : null
		const declencheur = refDeclencheur.current
		refFermer.current?.focus()
		return () => {
			// `onChoisir` (une entrée active) enchaîne `onFermer()` puis la
			// navigation dans le même commit React : l'écran d'origine — et son
			// déclencheur — peut avoir été démonté avant que ce nettoyage ne
			// s'exécute. Rendre le focus à un nœud détaché ne lève rien mais ne fait
			// rien non plus : la tabulation repartirait du `<body>` sur l'écran
			// d'arrivée, l'exact défaut que cette restauration doit éviter.
			//
			// Depuis production-it2 (écrans gardés montés, KR-026), un déclencheur
			// démonté n'est plus le seul cas : le burger de l'Accueil reste
			// CONNECTÉ mais masqué (`visibility: hidden` + `aria-hidden`) sous
			// l'écran poussé par-dessus. `isConnected` seul ne le détecte pas —
			// `.focus()` y est un no-op en navigateur réel (jsdom ne simule pas la
			// focusabilité par `visibility`), donc le focus retomberait au `<body>`,
			// même défaut que le nœud détaché. Revue tech-lead PR production-it2.
			if (
				declencheur?.isConnected === true &&
				declencheur.closest('[aria-hidden="true"]') === null
			) {
				declencheur.focus()
			}
		}
	}, [ouvert])

	/**
	 * Piège de focus et échappement, sur le conteneur : les deux touches remontent
	 * depuis l'élément focalisé, qui est toujours dans le tiroir tant qu'il est
	 * ouvert.
	 *
	 * `preventDefault()` avant de déplacer le focus, sinon le navigateur applique
	 * SA tabulation par-dessus la nôtre et le focus sort du tiroir d'un cran.
	 */
	function handleKeyDown(evenement: KeyboardEvent<HTMLElement>): void {
		if (evenement.key === 'Escape') {
			evenement.preventDefault()
			onFermer()
			return
		}
		piegerTabulation(evenement, refTiroir.current, SELECTEUR_TABULABLES)
	}

	function handleChoisir(entree: EntreeMenu): void {
		if (!entree.actif) {
			// KR-017 : `aria-disabled` reste cliquable. La garde est ici, dans le
			// gestionnaire — la présentation seule ne prouve jamais la non-soumission.
			return
		}
		// Fermer PUIS choisir, dans cet ordre (contrat de design § 3.A).
		onFermer()
		onChoisir(entree.id)
	}

	if (!ouvert) {
		return null
	}

	return (
		<>
			{/*
			 * Le voile ferme au clic et n'est PAS un bouton : CA-NAV-4 compte les
			 * affordances de sortie actives, et il doit y en avoir exactement une (la
			 * croix). `aria-hidden` le retire de l'arbre accessible — il reste une
			 * commodité de pointeur, doublée par un chemin clavier (`Échap`) et par un
			 * chemin annonçable (la croix).
			 */}
			<div className={styles.voile} aria-hidden="true" onClick={onFermer} />
			<nav
				className={styles.tiroir}
				aria-label={LIBELLE_NAVIGATION}
				ref={refTiroir}
				onKeyDown={handleKeyDown}
			>
				<div className={styles.enTete}>
					<span className={styles.marque}>{LIBELLE_MARQUE}</span>
					<button
						type="button"
						ref={refFermer}
						className={styles.fermer}
						aria-label={LIBELLE_FERMER}
						onClick={onFermer}
					>
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeLinecap="round"
							aria-hidden="true"
						>
							<path d={TRACE_FERMER} />
						</svg>
					</button>
				</div>
				<ul className={styles.liste}>
					{entrees.map((entree, rang) => (
						<li
							key={entree.id}
							className={
								rang === entrees.length - 1 ? styles.elementDetache : styles.element
							}
						>
							<button
								type="button"
								className={styles.entree}
								// Inerte, jamais omise ni `disabled` : rendue à l'identique de
								// l'entrée active, dans l'ordre de tabulation, annonçable.
								aria-disabled={entree.actif ? undefined : 'true'}
								onClick={() => {
									handleChoisir(entree)
								}}
							>
								<svg
									className={styles.icone}
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									{entree.tracesIcone.map((trace) => (
										<path key={trace} d={trace} />
									))}
								</svg>
								<span className={styles.libelle}>{entree.libelle}</span>
								<svg
									className={styles.chevron}
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									aria-hidden="true"
								>
									<path d={TRACE_CHEVRON} />
								</svg>
							</button>
						</li>
					))}
				</ul>
			</nav>
		</>
	)
}
