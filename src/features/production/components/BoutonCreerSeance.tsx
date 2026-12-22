import type { MutableRefObject } from 'react'

import styles from './EcranProduction.module.css'

/**
 * Bouton « + » d'en-tête (CA-LST-5) — posé dans `finEnTete` de `CoquilleEcran`,
 * rendu sur les deux branches non-chargement (liste et état vide), jamais
 * pendant la porte de chargement (contrat de design §3, production-it1.plan.md).
 * `boutonRef` reçue en prop plutôt que `forwardRef` : un seul appelant, une
 * seule ref, jamais partagée entre deux instances de ce composant.
 *
 * Sorti d'`EcranProduction.tsx` dans son propre fichier (KR-019, itération 5 —
 * l'hôte franchissait 400 lignes) : `styles` reste importé depuis
 * `EcranProduction.module.css`, pas un module CSS propre — `.boutonCreer` reste
 * la mise en page de l'écran (même patron que `CarteSeanceActive.tsx` →
 * `EcranAccueil.module.css`).
 */

const LIBELLE_CREER_SEANCE = 'Créer une séance'

export function BoutonCreerSeance({
	boutonRef,
	onDeclencher,
}: {
	readonly boutonRef: MutableRefObject<HTMLButtonElement | null>
	readonly onDeclencher: () => void
}) {
	return (
		<button
			ref={boutonRef}
			type="button"
			className={styles.boutonCreer}
			aria-label={LIBELLE_CREER_SEANCE}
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
