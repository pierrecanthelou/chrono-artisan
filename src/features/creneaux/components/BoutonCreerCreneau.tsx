import styles from './EcranCreneaux.module.css'

/**
 * Bouton « + » d'en-tête (CA-LST-5) — posé dans `finEnTete` de `CoquilleEcran`,
 * même route que le CTA de l'état vide (CA-LST-6), un seul chemin pour les
 * deux affordances. Tracé pixel exact du canonique (`project/Atelier
 * L’artisane.dc.html` l.413, en-tête « Marché / Boutique ») : 44×44, fond
 * `--color-surface`, bordure `--color-border`, icône `--color-primary-strong`
 * — voir `EcranCreneaux.module.css` `.boutonCreer`.
 *
 * `styles` importé depuis `EcranCreneaux.module.css`, pas un module propre —
 * même patron que `BoutonCreerSeance` (production, KR-019) : la mise en page
 * de l'écran, pas un composant visuel séparé.
 */

const LIBELLE_CREER_CRENEAU = 'Créer un créneau'

export function BoutonCreerCreneau({ onDeclencher }: { readonly onDeclencher: () => void }) {
	return (
		<button
			type="button"
			className={styles.boutonCreer}
			aria-label={LIBELLE_CREER_CRENEAU}
			onClick={onDeclencher}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				aria-hidden="true"
			>
				<path d="M12 5v14M5 12h14" />
			</svg>
		</button>
	)
}
