import type { ReactNode } from 'react'

import type { Presentation } from '../Router'

import styles from './CoquilleEcran.module.css'

/**
 * Coquille d'écran — chrome de navigation, seule primitive visuelle de `brain/`.
 *
 * Un écran, **une** sortie, pas deux : l'affordance se dérive de `presentation`, et
 * comme elle s'en dérive, elle ne peut pas se désaccorder de la façon dont l'écran
 * est présenté.
 *
 *  · `racine`  → aucune sortie ; le burger, ouverture du menu ;
 *  · `push`    → flèche de retour ;
 *  · `modale`  → croix de fermeture.
 *
 * Sans `onSortir`, le contrôle est rendu **inerte, pas omis** — `aria-disabled`
 * plutôt que `disabled`, pour rester annonçable au lecteur d'écran et garder
 * l'ordre de tabulation du design. C'était l'état de tous les écrans tant qu'aucune
 * destination n'existait ; il reste celui de l'Accueil, dont le burger n'ouvre
 * encore aucun menu.
 *
 * Toutes les valeurs visuelles viennent de `src/styles/tokens/*.css`. Une couleur
 * littérale ici serait un défaut, et la règle ESLint la refuse.
 */

export type ProprietesCoquilleEcran = {
	readonly ecran: {
		readonly titre: string
		readonly presentation: Presentation
	}
	/**
	 * Contenu logé au **début de l'en-tête**, avant l'affordance de sortie — miroir
	 * exact du `titre`, qui n'est rendu qu'en dehors de la présentation `racine`.
	 * Rendu uniquement sur `racine`, où le titre laisse justement la place libre.
	 *
	 * `brain/` porte le **logement** (position, largeur, espacement), jamais ce
	 * qu'on y met : le nom ne présume ni d'une date, ni d'un cumul, ni d'une
	 * feature. `chronometre` y pose son bloc date + cumul du jour (CA-CHR-1), un
	 * autre écran racine y posera autre chose.
	 */
	readonly debutEnTete?: ReactNode
	/**
	 * Contenu rendu **à la place du `<h1>`** dérivé de la route — donc hors
	 * présentation `racine` uniquement, exactement là où `debutEnTete` ne l'est pas.
	 * Les deux sont mutuellement exclusifs par construction : ils occupent le même
	 * espace, de part et d'autre de l'affordance de sortie.
	 *
	 * Sert quand le titre de l'écran ne suffit pas à dire de QUOI on parle : l'écran
	 * de clôture y pose la référence de la séance en titre et « Terminer la séance »
	 * en sous-titre. `ecran.titre` reste l'`aria-label` de la région — le nom
	 * accessible ne se perd pas, il est simplement doublé par un contenu plus précis.
	 *
	 * Nommé `enTeteTitre` et non `enTete` : `debutEnTete` existe déjà, et deux props
	 * confusables sur une primitive de `brain/` finissent par être interverties
	 * (désaccord nº 4 du plan `cloture-it1`).
	 *
	 * `brain/` porte le **logement** (largeur, troncature), jamais ce qu'on y met.
	 */
	readonly enTeteTitre?: ReactNode
	/**
	 * Contenu logé à la **fin de l'en-tête**, après le titre (`<h1>` dérivé de la
	 * route ou `enTeteTitre`) — donc hors présentation `racine` uniquement, comme
	 * le titre dont il suit la place. En racine, la fin de l'en-tête est occupée par
	 * le burger, qui est déjà la seule affordance de ce bord.
	 *
	 * Ordre DOM figé : sortie → titre → `finEnTete`, celui du design canonique
	 * (`project/Atelier Artisan.dc.html`, en-tête Marché / Boutique l.413). Un `order`
	 * CSS produirait le même rendu et une navigation clavier différente de ce qui est
	 * lu — la position se pose dans le DOM, jamais dans la feuille de style.
	 *
	 * `brain/` porte le **logement** (position, non-rétrécissement), jamais ce qu'on
	 * y met : le nom ne présume ni d'un bouton d'ajout, ni d'un compteur, ni d'une
	 * feature. `production` y pose son « + » de création (CA-LST-5), un autre écran
	 * de liste y posera le sien.
	 */
	readonly finEnTete?: ReactNode
	/**
	 * Gestionnaire de l'affordance de sortie. Fourni → le contrôle est actif ; absent
	 * → il reste inerte (`aria-disabled`, no-op), le comportement d'origine.
	 *
	 * Optionnel et non requis, délibérément : un écran racine dont le burger n'ouvre
	 * encore aucun menu n'a rien à passer, et lui faire fournir un no-op déplacerait
	 * la fiction chez chaque appelant au lieu de la garder ici, à un seul endroit.
	 */
	readonly onSortir?: () => void
	/**
	 * Pied d'écran fixe — hors du flux défilant de `.contenu`, dernier enfant de
	 * la coquille, présent quel que soit `presentation` (contrairement aux
	 * logements d'en-tête, qui sont tous conditionnés à la présentation). Rendu
	 * seulement quand fourni, jamais un conteneur vide.
	 *
	 * Posé à l'itération 5 de `cloture`, écart assumé retiré de la fidélité au
	 * rendu canonique (retour utilisateur, 2026-08-16) : le canonique empile
	 * Archiver/Supprimer dans le corps défilable, à la suite de « Journées de
	 * travail », sans séparation visible ni espacement régulier une fois
	 * `Reprendre` composé à côté. Un pied fixe règle les deux d'un coup — une
	 * bordure le sépare structurellement du contenu qui défile derrière lui,
	 * et son propre `gap` uniforme régularise l'espacement entre les actions
	 * qu'il porte, là où deux blocs frères dans `.corps` héritaient deux `gap`
	 * différents (14px entre blocs, 6px à l'intérieur d'un bloc).
	 *
	 * `brain/` porte le **logement** (position, séparation, espacement entre
	 * enfants), jamais ce qu'on y met — même doctrine que `finEnTete`.
	 */
	readonly piedEcran?: ReactNode
	readonly children: ReactNode
}

/**
 * Nom accessible de l'affordance de sortie, par présentation. Le design canonique
 * n'affiche que des icônes : sans ce nom, le contrôle est muet au lecteur d'écran.
 */
export const LIBELLE_SORTIE: Readonly<Record<Presentation, string>> = {
	racine: 'Ouvrir le menu',
	push: 'Retour',
	modale: 'Fermer',
}

/**
 * Pose le focus sur l'affordance de sortie **réellement accessible** de l'écran au
 * sommet, s'il y en a une — à appeler quand le nœud qui portait le focus vient de
 * se démonter (une ligne supprimée), pour ne pas le laisser retomber sur `<body>`
 * (CA-A11Y-3).
 *
 * Elle vit **ici** parce que le bouton qu'elle vise est celui que ce fichier rend :
 * son `aria-label` est `LIBELLE_SORTIE[presentation]`, juste au-dessus. Un appelant
 * qui referait la requête chez lui recopierait le libellé, et une chaîne dupliquée
 * diverge en silence le jour où le libellé change (revue tech-lead PR
 * production-it2). B expose, A appelle : `production` et `creneaux` l'importent,
 * aucun des deux n'en garde de copie (plan `creneaux-it3` § 4, désaccord nº 10).
 *
 * Requête DOM directe, et non un `ref` transmis : `CoquilleEcran` n'en expose
 * aucun, et les couches d'écrans restent **montées** sous celle du sommet
 * (`Router.pile()`, KR-026) — plusieurs sorties coexistent donc dans le document.
 * Le filtre sur l'absence d'ancêtre `aria-hidden="true"` est ce qui garantit
 * qu'une seule est visée, la même garantie que CA-NAV-4.
 *
 * Fonction de module plutôt que fermeture sur une présentation : elle reste une
 * référence stable entre deux rendus, donc absente des dépendances des effets qui y
 * replient le focus (revue tech-lead PR production-it4).
 *
 * Ne fait **rien** quand aucune sortie accessible n'existe — jamais une levée : un
 * écran sans affordance de sortie (racine sans destination) est un état légitime,
 * et faire tomber l'écran pour un focus manqué serait bien pire que le focus
 * manqué lui-même.
 */
export function focaliserSortieAccessible(presentation: Presentation): void {
	const sorties = [
		...document.querySelectorAll<HTMLButtonElement>(
			`button[aria-label="${LIBELLE_SORTIE[presentation]}"]`,
		),
	]
	const sortieAccessible = sorties.find(
		(bouton) => bouton.closest('[aria-hidden="true"]') === null,
	)
	sortieAccessible?.focus()
}

/**
 * Tracé de l'icône de sortie, par présentation — relevé sur les en-têtes du design
 * canonique. Une table, comme les libellés : les deux se lisent côte à côte, et
 * ajouter une présentation sans son glyphe devient une erreur de types.
 */
const TRACE_SORTIE: Readonly<Record<Presentation, string>> = {
	racine: 'M4 7h16M4 12h16M4 17h16',
	push: 'M15 18l-6-6 6-6',
	modale: 'M6 6l12 12M18 6L6 18',
}

function IconeSortie({ presentation }: { readonly presentation: Presentation }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<path d={TRACE_SORTIE[presentation]} />
		</svg>
	)
}

/**
 * Premier enfant du `<header>`, avant l'affordance de sortie : c'est le
 * conteneur qui porte `flex: 1`, jamais un `justify-content` changeant — un
 * en-tête racine sans contenu de début (porte de chargement, futur écran)
 * doit garder son burger à droite.
 */
function ZoneDebutEnTete({
	estRacine,
	debutEnTete,
}: {
	readonly estRacine: boolean
	readonly debutEnTete: ReactNode | undefined
}) {
	if (!estRacine || debutEnTete === undefined) {
		return null
	}
	return <div className={styles.debutEnTete}>{debutEnTete}</div>
}

/**
 * L'écran racine ne porte pas son titre à l'écran — le design canonique y met
 * la date et le cumul du jour (CA-CHR-1, itération 6). Le titre reste le nom
 * accessible de la région, il n'est pas perdu.
 *
 * Hors racine, `enTeteTitre` REMPLACE le `<h1>` dérivé de la route : les deux
 * au même endroit se disputeraient la largeur, et l'écran annoncerait deux
 * titres au lecteur d'écran. Le nom accessible de la région reste
 * `ecran.titre` dans les deux cas.
 */
function ZoneTitre({
	estRacine,
	enTeteTitre,
	titre,
}: {
	readonly estRacine: boolean
	readonly enTeteTitre: ReactNode | undefined
	readonly titre: string
}) {
	if (estRacine) {
		return null
	}
	if (enTeteTitre !== undefined) {
		return <div className={styles.enTeteTitre}>{enTeteTitre}</div>
	}
	return <h1 className={styles.titre}>{titre}</h1>
}

/**
 * Dernier enfant du `<header>`, après le titre : c'est cet ordre-là qui pose
 * le contenu au bord opposé de l'affordance de sortie, jamais un `order`
 * CSS. Hors racine seulement, comme le titre qu'il suit — en racine, ce bord
 * est celui du burger.
 */
function ZoneFinEnTete({
	estRacine,
	finEnTete,
}: {
	readonly estRacine: boolean
	readonly finEnTete: ReactNode | undefined
}) {
	if (estRacine || finEnTete === undefined) {
		return null
	}
	return <div className={styles.finEnTete}>{finEnTete}</div>
}

export function CoquilleEcran({
	ecran,
	debutEnTete,
	enTeteTitre,
	finEnTete,
	onSortir,
	piedEcran,
	children,
}: ProprietesCoquilleEcran) {
	const { titre, presentation } = ecran
	const estRacine = presentation === 'racine'
	const sortieActive = onSortir !== undefined

	return (
		<section className={styles.ecran} aria-label={titre}>
			<header className={estRacine ? styles.enTeteRacine : styles.enTete}>
				<ZoneDebutEnTete estRacine={estRacine} debutEnTete={debutEnTete} />
				<button
					type="button"
					className={estRacine ? styles.burger : styles.sortie}
					aria-label={LIBELLE_SORTIE[presentation]}
					// Inerte tant qu'aucune destination n'est fournie : jamais `disabled`,
					// qui le retirerait de l'ordre de tabulation et du lecteur d'écran.
					aria-disabled={sortieActive ? undefined : 'true'}
					onClick={onSortir ?? (() => {})}
				>
					<IconeSortie presentation={presentation} />
				</button>
				<ZoneTitre estRacine={estRacine} enTeteTitre={enTeteTitre} titre={titre} />
				<ZoneFinEnTete estRacine={estRacine} finEnTete={finEnTete} />
			</header>
			<div className={styles.contenu}>{children}</div>
			{piedEcran !== undefined ? <footer className={styles.pied}>{piedEcran}</footer> : null}
		</section>
	)
}
