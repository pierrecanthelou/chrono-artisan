import styles from './BoutonValidationGuarde.module.css'

/**
 * Bouton de validation en garde NOMMÉE — motif CA-FRM-1 complet : bouton
 * atténué, libellé qui nomme précisément ce qui manque, jamais un texte
 * générique. `manque` est l'UNIQUE source de l'état — `null` ⇒ prêt, une chaîne
 * ⇒ bloqué et affichée telle quelle. Le composant ne calcule rien (le calcul du
 * manque vit chez l'appelant), il affiche.
 *
 * Primitive de `brain/` depuis l'itération 1 de `catalogue` : promue depuis
 * `features/cloture/components/` le jour où elle a eu un **second consommateur
 * réel** (le CTA de l'écran Modèle d'objet), jamais avant. `cloture` prévoyait
 * cette promotion « au premier vrai second consommateur (créneau) » — c'est
 * `catalogue` qui arrive en premier dans l'ordre du roadmap : la prédiction est
 * amendée, pas rejouée. Comportement inchangé à l'octet près pour `cloture`,
 * dont le site d'appel ne change que de chemin d'import.
 *
 * `aria-disabled`, jamais `disabled` natif (reste annonçable et dans l'ordre de
 * tabulation) — même patron que `SecondaryRowButton`/`HeroEmptyAction`
 * (chronometre). KR-017 : un bouton `aria-disabled` reste cliquable en RTL,
 * chaque test de garde clique réellement.
 *
 * Clic en état bloqué → `onTentativeBloquee()` **seul**, jamais `onDeclencher`
 * (aucune navigation, aucune écriture). C'est ce clic qui signale à l'appelant
 * qu'une première tentative a eu lieu, déclenchant à son tour le signalement du
 * champ fautif (`aria-invalid`).
 *
 * KR-009 (double-soumission) n'est **pas** géré ici : ce qu'un clic à l'état
 * prêt déclenche appartient à l'appelant — un dialogue de confirmation à la
 * clôture, une écriture verrouillée par `useRef` au catalogue.
 */

export type ProprietesBoutonValidationGuarde = {
	readonly libellePret: string
	/** `null` ⇒ prêt. Sinon, le libellé exact à afficher en état bloqué. */
	readonly manque: string | null
	readonly onDeclencher: () => void
	readonly onTentativeBloquee: () => void
	/**
	 * Coche à gauche du libellé. Défaut `true` — le CTA de clôture en porte une
	 * (canonique l.271) ; `false` rend le libellé nu, comme le CTA de Modèle
	 * d'objet (canonique l.537) — `catalogue-it1.plan.md` §8 désaccord 4.
	 */
	readonly avecIcone?: boolean
}

/** Tracé de la coche — identique à celui de `SecondaryRowButton` (cohérence visuelle du produit). */
const TRACE_COCHE = 'M5 13l4 4L19 7'

function IconeCoche() {
	return (
		<svg
			viewBox="0 0 24 24"
			width="19"
			height="19"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d={TRACE_COCHE} />
		</svg>
	)
}

export function BoutonValidationGuarde({
	libellePret,
	manque,
	onDeclencher,
	onTentativeBloquee,
	avecIcone = true,
}: ProprietesBoutonValidationGuarde) {
	const pret = manque === null

	function handleClick(): void {
		if (!pret) {
			onTentativeBloquee()
			return
		}
		onDeclencher()
	}

	const classe = [styles.bouton, pret ? styles.pret : styles.bloque].join(' ')

	return (
		<button
			type="button"
			className={classe}
			aria-disabled={pret ? undefined : true}
			onClick={handleClick}
		>
			{avecIcone ? <IconeCoche /> : null}
			<span>{pret ? libellePret : manque}</span>
		</button>
	)
}
