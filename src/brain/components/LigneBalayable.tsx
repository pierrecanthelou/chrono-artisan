import {
	useRef,
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
} from 'react'

import styles from './LigneBalayable.module.css'

/**
 * Geste de balayage d'une ligne de liste — révèle un bouton d'action unique
 * (CA-LST-3, CA-LST-4).
 *
 * Primitive de `brain/` **dès sa création**, en exception documentée au précédent
 * du dépôt (feature-local jusqu'au premier consommateur réel) : `docs/ROADMAP.md`
 * § 2 nomme déjà noir sur blanc ses futurs consommateurs — créneaux et vacances —
 * et le rendu du bouton révélé est du pixel-perfect qu'on ne réécrit pas trois
 * fois. La portée de l'exception s'arrête au **geste** : le contenu de la ligne
 * (`LigneSeance`, feature-local) reste chez sa feature, celui de Marché / Boutique
 * ne lui ressemblant déjà pas.
 *
 * **Entièrement contrôlé.** `revele` n'est jamais recopié dans un état interne ni
 * miroité par un `useEffect` : c'est l'appelant qui décide, et lui seul, ce qui
 * permet les deux propriétés qu'un état interne ne pourrait pas tenir — « une
 * seule ligne ouverte à la fois » et l'interception du geste retour tant qu'une
 * ligne est ouverte (CA-LST-4). Ce composant n'a donc aucun `useState`.
 * (`.claude/raffinage/production-it4.plan.md` § 8, désaccord 2.)
 *
 * **Il n'écrit rien.** Le bouton révélé ne supprime pas : il appelle
 * `onDeclencherAction`, à charge de l'appelant d'ouvrir sa confirmation. Le verrou
 * anti-double-soumission (KR-009) vit donc sur le bouton Confirmer de ce
 * dialogue-là, jamais ici — d'où l'absence de prop `desactive` (désaccord 6).
 *
 * **Aucune capture de pointeur.** `setPointerCapture` / `releasePointerCapture`
 * ne sont appelés nulle part : absents de jsdom, un seul appel ferait échouer tout
 * le fichier de test au lieu d'un test (désaccord 12). L'abandon d'un geste passe
 * par `pointercancel` / `pointerleave`, en silence.
 */

/**
 * Seuil de franchissement, en pixels de déplacement horizontal.
 *
 * Constante **interne**, jamais une prop : un seuil réglable par appelant ferait
 * de deux listes du même produit deux gestes différents, et rien ne le dirait à
 * l'écran. Valeur reprise du design canonique — `project/Atelier Artisan.dc.html`
 * l.919 et l.931, `if (dx < -30)`, les deux seules listes balayables du mock —
 * borne incluse ici (`<=`, voir `handlePointerUp`), le canonique l'excluait :
 * écart d'un pixel sur 30, assumé plutôt que reproduit à l'identique.
 */
const SEUIL_BALAYAGE_PX = 30

/**
 * Premier élément focalisable du contenu, pour la restitution du focus après
 * `Escape`. Liste volontairement courte : elle couvre ce que ce produit met
 * réellement dans une ligne (un bouton), sans prétendre reproduire l'algorithme
 * de tabulation du navigateur — `[tabindex="-1"]` en est exclu, il n'est pas dans
 * l'ordre de tabulation.
 */
const SELECTEUR_FOCALISABLE =
	'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Le pointeur qui a commencé le geste, et d'où il est parti. */
type OrigineGeste = {
	readonly pointerId: number
	readonly clientX: number
}

/**
 * Corbeille du bouton révélé — tracé repris pixel pour pixel du design canonique
 * (`project/Atelier Artisan.dc.html` l.418).
 *
 * Distincte d'`IconeSupprimer` (`features/cloture/BlocActionsSeance.tsx`), dont le
 * tracé est un autre dessin : deux corbeilles dans deux contextes, pas une
 * duplication à factoriser. L'épaisseur vient de `--stroke-icon` (1,8 px) posée
 * par le module CSS et non du `stroke-width="1.7"` écrit en dur sur ce seul SVG du
 * mock — incohérence interne du prototype, non reprise (plan it4 § 3).
 */
function IconeSuppressionLigne() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
			<path d="M3 6h18" strokeLinecap="round" />
			<path d="M8 6V4h8v2" strokeLinecap="round" strokeLinejoin="round" />
			<path d="M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	)
}

export type ProprietesLigneBalayable = {
	readonly children: ReactNode
	readonly revele: boolean
	readonly onRevelerChange: (revele: boolean) => void
	readonly libelleAction: string
	readonly onDeclencherAction: () => void
}

export function LigneBalayable({
	children,
	revele,
	onRevelerChange,
	libelleAction,
	onDeclencherAction,
}: ProprietesLigneBalayable) {
	const contenuRef = useRef<HTMLDivElement>(null)
	const origineRef = useRef<OrigineGeste | null>(null)
	const deltaRef = useRef(0)
	/** Le geste a décidé : le clic qui le suit lui appartient, pas au contenu. */
	const clicConsommeRef = useRef(false)
	/** Le focus qu'on vient de rendre à la main ne doit pas rouvrir la ligne. */
	const restitutionFocusRef = useRef(false)

	function handlePointerDown(evenement: PointerEvent<HTMLDivElement>): void {
		if (origineRef.current !== null) {
			// Un second doigt pendant un balayage : ignoré. Le geste appartient au
			// pointeur qui l'a commencé, sans quoi deux contacts se voleraient
			// l'origine et le delta n'aurait plus de sens.
			return
		}
		origineRef.current = { pointerId: evenement.pointerId, clientX: evenement.clientX }
		deltaRef.current = 0
		clicConsommeRef.current = false
	}

	/**
	 * Seul écrivain du delta. La décision, elle, se prend au relâchement : lire
	 * `clientX` sur le `pointerup` ferait dépendre le seuil d'un événement qui,
	 * synthétisé sans coordonnées, vaudrait « balayage de toute la largeur ».
	 */
	function handlePointerMove(evenement: PointerEvent<HTMLDivElement>): void {
		const origine = origineRef.current
		if (origine === null || origine.pointerId !== evenement.pointerId) {
			return
		}
		deltaRef.current = evenement.clientX - origine.clientX
	}

	function handlePointerUp(evenement: PointerEvent<HTMLDivElement>): void {
		const origine = origineRef.current
		if (origine === null || origine.pointerId !== evenement.pointerId) {
			return
		}
		origineRef.current = null

		// Vers la GAUCHE, et seulement elle : le bouton sort par la droite, un
		// balayage vers la droite n'a rien à révéler.
		const franchi = deltaRef.current <= -SEUIL_BALAYAGE_PX
		deltaRef.current = 0
		// Le clic qui suit est mangé dans deux cas : le balayage a franchi le seuil
		// (il ne doit pas aussi ouvrir la ligne), ou il vient de refermer une ligne
		// ouverte (le premier geste range, il ne navigue pas). Même règle que le
		// canonique, `this.sup` — l.919-920 : `if (dx < -30) … else if (s.swipe) …`.
		clicConsommeRef.current = franchi || revele

		onRevelerChange(franchi)
	}

	/** `pointercancel` / `pointerleave` : abandon silencieux, rien n'est décidé. */
	function handlePointerAbandon(evenement: PointerEvent<HTMLDivElement>): void {
		const origine = origineRef.current
		if (origine === null || origine.pointerId !== evenement.pointerId) {
			return
		}
		origineRef.current = null
		deltaRef.current = 0
	}

	/**
	 * En phase de **capture**, donc avant que le clic n'atteigne les `children` :
	 * c'est ce qui permet à l'appelant de passer une ligne cliquable telle quelle,
	 * sans une ligne de code pour se protéger du geste (CA-LST-4). En phase de
	 * bulle, le `onClick` de l'enfant aurait déjà navigué.
	 */
	function handleClickCapture(evenement: MouseEvent<HTMLDivElement>): void {
		if (!clicConsommeRef.current) {
			return
		}
		// Consommé une seule fois : le clic suivant, lui, ouvre normalement.
		clicConsommeRef.current = false
		evenement.stopPropagation()
	}

	function handleFocus(): void {
		if (restitutionFocusRef.current) {
			// Focus rendu par `Escape` : c'est la fermeture qui l'a déplacé, pas une
			// entrée au clavier. Sans ce garde-fou, la ligne se rouvrirait aussitôt.
			return
		}
		if (origineRef.current !== null) {
			// Focus arrivé au milieu d'un balayage : sur mobile, le `pointerdown`
			// focalise la ligne avant que le geste soit décidé. C'est le `pointerup`
			// qui tranche, deux événements plus loin — révéler ici ferait clignoter
			// la ligne à chaque simple tape.
			return
		}
		onRevelerChange(true)
	}

	/**
	 * `contains` inclut l'élément lui-même : passer du contenu au bouton révélé —
	 * ou l'inverse — ne referme donc pas la ligne qu'on vient d'ouvrir, alors que
	 * `onBlur` part bel et bien à chacun de ces sauts (désaccord 3).
	 */
	function handleBlur(evenement: FocusEvent<HTMLDivElement>): void {
		if (evenement.currentTarget.contains(evenement.relatedTarget)) {
			return
		}
		onRevelerChange(false)
	}

	function handleKeyDown(evenement: KeyboardEvent<HTMLDivElement>): void {
		if (evenement.key !== 'Escape' || !revele) {
			return
		}
		onRevelerChange(false)

		const premierFocalisable =
			contenuRef.current?.querySelector<HTMLElement>(SELECTEUR_FOCALISABLE) ?? null
		if (premierFocalisable === null) {
			return
		}
		// Drapeau posé puis relâché autour du seul appel qui le concerne : `focus()`
		// dispatche `focusin` de façon synchrone, donc `handleFocus` a déjà tourné
		// quand la ligne suivante s'exécute.
		restitutionFocusRef.current = true
		premierFocalisable.focus()
		restitutionFocusRef.current = false
	}

	// `styles.contenuRevele` est `string | undefined` sous `noUncheckedIndexedAccess`.
	const classeContenu = [styles.contenu, revele ? styles.contenuRevele : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	return (
		<div
			className={styles.enveloppe}
			onFocus={handleFocus}
			onBlur={handleBlur}
			onKeyDown={handleKeyDown}
		>
			{/*
			 * Contenu **d'abord** dans l'ordre du DOM, bouton ensuite : ordre canonique
			 * préservé, et c'est aussi l'ordre de lecture et de tabulation (désaccord 5).
			 * Le bouton passe visuellement dessous par `z-index`, jamais par une
			 * inversion du balisage.
			 */}
			<div
				ref={contenuRef}
				className={classeContenu}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				onPointerCancel={handlePointerAbandon}
				onPointerLeave={handlePointerAbandon}
				onClickCapture={handleClickCapture}
			>
				{children}
			</div>
			{/*
			 * **Toujours** dans le DOM et **toujours** focalisable — ni `tabIndex={-1}`
			 * ni `aria-hidden` à l'état fermé : c'est la tabulation qui le rend
			 * atteignable sans geste, et son focus qui révèle la ligne (CA-A11Y-3).
			 * Un bouton retiré de la tabulation à l'état fermé ne pourrait jamais
			 * recevoir le focus qui l'ouvre.
			 */}
			<button type="button" className={styles.action} onClick={onDeclencherAction}>
				<IconeSuppressionLigne />
				{libelleAction}
			</button>
		</div>
	)
}
