import styles from './EcranCreneaux.module.css'

/**
 * État vide de la liste (CA-LST-6) — le canonique ne le dessine jamais (SLOTS
 * porte toujours 8 entrées factices, non portables). Textes fixés au
 * raffinage (contrat de design §3.A), patron `EtatVideProduction` : titre,
 * corps, CTA vers la MÊME route que le « + » d'en-tête.
 *
 * `styles` importé depuis `EcranCreneaux.module.css`, pas un module propre —
 * même patron que `BoutonCreerCreneau` (KR-019).
 */

const TITRE_VIDE = 'Aucun créneau enregistré'
const CORPS_VIDE = 'Enregistre un marché ou une boutique pour le voir apparaître ici.'
const CTA_VIDE = '+ Nouveau créneau'

export function EtatVideCreneaux({ onCreerCreneau }: { readonly onCreerCreneau: () => void }) {
	return (
		<div className={styles.etatVide}>
			<p className={styles.titreVide}>{TITRE_VIDE}</p>
			<p className={styles.corpsVide}>{CORPS_VIDE}</p>
			<button type="button" className={styles.ctaVide} onClick={onCreerCreneau}>
				{CTA_VIDE}
			</button>
		</div>
	)
}
