import styles from './EcranProduction.module.css'

/**
 * État vide de la liste (CA-LST-6) — actif depuis it3 : même route que le
 * bouton « + » d'en-tête, un seul chemin pour les deux affordances (contrat de
 * design §3, production-it1.plan.md).
 *
 * Sorti d'`EcranProduction.tsx` dans son propre fichier (KR-019, itération 5 —
 * l'hôte franchissait 400 lignes) : `styles` reste importé depuis
 * `EcranProduction.module.css`, pas un module CSS propre — même patron que
 * `BoutonCreerSeance.tsx`.
 */

const TITRE_VIDE = 'Aucune création enregistrée'
const CORPS_VIDE = 'Commence une séance pour la voir apparaître ici.'
const CTA_VIDE = '+ Nouvelle création'

export function EtatVideProduction({ onCreerSeance }: { readonly onCreerSeance: () => void }) {
	return (
		<div className={styles.etatVide}>
			<p className={styles.titreVide}>{TITRE_VIDE}</p>
			<p className={styles.corpsVide}>{CORPS_VIDE}</p>
			<button type="button" className={styles.ctaVide} onClick={onCreerSeance}>
				{CTA_VIDE}
			</button>
		</div>
	)
}
