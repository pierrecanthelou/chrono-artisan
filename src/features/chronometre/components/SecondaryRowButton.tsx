import styles from './SecondaryRowButton.module.css'

/**
 * Bouton-rangée secondaire de l'Accueil (« Autre », itération 5, CA-CHR-6/7/8).
 *
 * Source : .claude/raffinage/chronometre-it5.plan.md §3. Le booléen `inerte`
 * fixe `color: var(--color-text-attenuated)` ET `aria-disabled="true"` ET garde
 * `onDeclencher` en no-op côté composant — jamais dupliqué chez l'appelant
 * (même motif que `HeroEmptyAction.handleClick`).
 *
 * `tone` (deux valeurs, `neutral`|`gold-active`) retiré à l'itération 10
 * (.claude/raffinage/chronometre-it10.plan.md §5, désaccord #7 tour 1) : le
 * slot-swap avec `HeroEmptyAction` (CA-CHR-8, décision utilisateur
 * 2026-08-17) a fait perdre à `gold-active` son dernier appelant — l'ancien
 * bouton « Autre » recoloré est désormais remplacé en bloc par
 * `HeroEmptyAction` quand Autre tourne (voir `CarteSeanceActive.tsx`). Ce
 * composant ne rend plus que le tone neutre, désormais inconditionnel
 * (`.toneNeutral` toujours appliqué, plus jamais piloté par une prop).
 *
 * Nom accessible = le texte du bouton lui-même : ce
 * composant ne compose aucune phrase (contrairement à `HeroEmptyAction` /
 * `ActiveSessionCard`, qui concatènent une accroche).
 *
 * Jamais `disabled` natif : le bouton reste dans l'ordre de tabulation et
 * annonçable au lecteur d'écran.
 */

/**
 * `coche` arrive à l'itération 1 de `cloture` : le bouton « Terminer la séance »
 * de l'Accueil réutilise cette rangée plutôt qu'une primitive de plus. Le composant
 * reste **local à `chronometre`** — aucune promotion vers `brain/components/` tant
 * qu'un second vrai consommateur n'existe pas (désaccord nº 1 du plan `cloture-it1`).
 */
export type IconeSecondaryRowButton = 'horloge' | 'play' | 'coche'

/** Tracé de la coche, relevé sur le design canonique (bouton de validation). */
const TRACE_COCHE = 'M5 13l4 4L19 7'

export type ProprietesSecondaryRowButton = {
	readonly libelle: string
	readonly icone: IconeSecondaryRowButton
	readonly inerte: boolean
	readonly onDeclencher: () => void
}

function IconeBouton({ icone }: { readonly icone: IconeSecondaryRowButton }) {
	return (
		<svg
			viewBox="0 0 24 24"
			width="19"
			height="19"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			// La coche a un angle : sans jointure arrondie, sa pointe se termine en
			// biseau et jure avec le reste du jeu d'icônes. Sans effet sur l'horloge
			// (aucun angle) ni sur la lecture (remplie, sans trait).
			strokeLinejoin="round"
			aria-hidden="true"
			className={styles.icone}
		>
			{icone === 'horloge' ? (
				<>
					<circle cx="12" cy="12" r="9" />
					<path d="M12 7v5l3 2" />
				</>
			) : icone === 'play' ? (
				<path d="M6 3l14 9-14 9z" fill="currentColor" stroke="none" />
			) : (
				<path d={TRACE_COCHE} />
			)}
		</svg>
	)
}

export function SecondaryRowButton({
	libelle,
	icone,
	inerte,
	onDeclencher,
}: ProprietesSecondaryRowButton) {
	function handleClick(): void {
		if (inerte) {
			return
		}
		onDeclencher()
	}

	// `styles.bouton`/`styles.toneNeutral`/`styles.inerte` sont `string |
	// undefined` sous `noUncheckedIndexedAccess` : filtrer avant de composer,
	// même traitement que HeroEmptyAction/ActiveSessionCard/ReferenceField.
	const classe = [styles.bouton, styles.toneNeutral, inerte ? styles.inerte : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	return (
		<button
			type="button"
			className={classe}
			aria-disabled={inerte ? true : undefined}
			onClick={handleClick}
		>
			<IconeBouton icone={icone} />
			<span className={styles.libelle}>{libelle}</span>
		</button>
	)
}
