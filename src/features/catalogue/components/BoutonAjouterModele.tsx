import styles from './BoutonAjouterModele.module.css'

/**
 * Bouton « + » d'en-tête du Catalogue (CA-CAT-2) — posé dans `finEnTete` de
 * `CoquilleEcran` (contrat de design `catalogue-it1.plan.md` §3) : 44×44
 * (`--size-touch-min`), fond `--color-surface`, bordure `--color-border`,
 * icône `+` `--color-primary-strong`.
 *
 * Feature-locale, même patron que `BoutonCreerSeance`
 * (`features/production/components/EcranProduction.tsx`) — recopié plutôt
 * qu'importé : un seul consommateur ici, importer depuis `production` serait
 * une violation d'isolation (aucun import inter-features), et promouvoir un
 * composant à un seul appelant réel serait une abstraction prématurée.
 */

const LIBELLE = 'Ajouter un modèle'

export type ProprietesBoutonAjouterModele = {
	readonly onDeclencher: () => void
}

export function BoutonAjouterModele({ onDeclencher }: ProprietesBoutonAjouterModele) {
	return (
		<button type="button" className={styles.bouton} aria-label={LIBELLE} onClick={onDeclencher}>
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
