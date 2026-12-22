import { ChampDureeHHMM } from '../../../brain/components'
import { LIBELLE_ETAT_AJUSTE } from '../../../brain/regles'
import type { JourneeAutre } from '../../../brain/SeanceService'
import type { JourISO } from '../../../brain/utils/temps'

import styles from './LigneJourAutre.module.css'

/**
 * Une ligne de l'écran « Temps « Autre » » (CA-LST-1, CA-LST-2, CA-LST-7,
 * CA-AUT-5, CA-AUT-6) — plan §3/§5 lot 3.
 *
 * Présentation quasi pure : la seule décision qu'elle prend est le régime de
 * `ChampDureeHHMM` (CA-AUT-6) — `journee.autreEnCours` désactive le champ **avant
 * tout appel au service** (le service refuserait ensuite avec
 * `{ ok: false, motif: 'autre-en-cours' }`, mais l'écran n'a pas besoin d'essayer
 * pour le savoir : le fait est déjà dans la lecture). `journee.retenuMs` est
 * rendu **tel quel** — la substitution absolue et l'ignorance de l'en-cours sous
 * ajustement sont déjà résolues côté service (`autreDuJourMs`, `brain/utils/temps.ts`),
 * cette ligne ne recalcule rien.
 *
 * `journee.autreImposeMs !== null` pose la pastille `LIBELLE_ETAT_AJUSTE`
 * (`brain/regles`, jamais un texte recopié) à côté du champ — CA-AUT-5 : un jour
 * ajusté ne se rend jamais comme une mesure nue. Elle coexiste avec un champ
 * désactivé : ce sont deux faits indépendants (« un ajustement tient » et « on ne
 * peut pas y toucher maintenant »).
 *
 * Bouton « Retirer » (it2, lot 2, plan §3/§6 critère 1-3) — même condition
 * d'apparition que la pastille (`autreImposeMs !== null`), ils apparaissent et
 * disparaissent ensemble. Il notifie l'intention au clic (`onRetirer`) ; c'est
 * `EcranTempsAutre` qui possède le dialogue de confirmation et appelle le
 * service — cette ligne ne décide et n'écrit rien elle-même. Quand « Autre »
 * tourne ce jour (`autreEnCours`), le bouton reste rendu et atteignable au
 * clavier mais **atténué et `aria-disabled`** : le clic réel est absorbé ici
 * (garde avant `onRetirer`), même motif CA-AUT-6/CA-FRM-1 que le champ.
 *
 * Dans ce régime, le bouton **prend `LIBELLE_REFUS_AUTRE_EN_COURS` pour nom
 * accessible** (BUG-136, revue de PR d'it2) : le message du champ est rendu dans
 * un `<span>` qui ne lui est pas associé, donc un contrôle refusé qui garderait
 * son nom d'origine ne dirait rien du manque à qui l'atteint au clavier. Les
 * deux consomment la **même** constante — jamais un second littéral.
 */

const LIBELLE_REFUS_AUTRE_EN_COURS = "Arrête « Autre » avant d'ajuster ce jour."
/**
 * Nom accessible du bouton au repos. Quand « Autre » tourne, le bouton prend
 * `LIBELLE_REFUS_AUTRE_EN_COURS` À LA PLACE : CA-FRM-1 demande que le contrôle
 * refusé NOMME le manque, et le message rendu par `ChampDureeHHMM` n'est ni
 * associé à ce bouton ni lu à son focus. Même mécanique que
 * `BoutonValidationGuarde`, où le nom accessible DEVIENT le manque.
 */
const LIBELLE_RETIRER = "Retirer l'ajustement"

export type ProprietesLigneJourAutre = {
	readonly journee: JourneeAutre
	/** Libellé affiché ET repris dans l'`aria-label` de `ChampDureeHHMM` (« Temps du ${label} »). */
	readonly label: string
	readonly onAjuster: (jour: JourISO, dureeMs: number) => void
	/** Clic sur « Retirer » — ouvre la confirmation, possédée par l'appelant. */
	readonly onRetirer: (jour: JourISO) => void
}

export function LigneJourAutre({
	journee,
	label,
	onAjuster,
	onRetirer,
}: ProprietesLigneJourAutre): JSX.Element {
	const ajuste = journee.autreImposeMs !== null

	function handleRetirer(): void {
		if (journee.autreEnCours) {
			// Atténué et joignable au clavier, mais le clic réel n'a aucun effet —
			// même garde que `ChampDureeHHMM` : le fait est déjà connu de cette
			// ligne, aucun besoin d'appeler le service pour se le faire dire.
			return
		}
		onRetirer(journee.jour)
	}

	return (
		<div className={styles.ligne}>
			<span className={styles.labelJour}>{label}</span>
			{ajuste ? <span className={styles.pastilleAjuste}>{LIBELLE_ETAT_AJUSTE}</span> : null}
			{ajuste ? (
				<button
					type="button"
					className={styles.boutonRetirer}
					aria-label={
						journee.autreEnCours ? LIBELLE_REFUS_AUTRE_EN_COURS : LIBELLE_RETIRER
					}
					aria-disabled={journee.autreEnCours || undefined}
					onClick={handleRetirer}
				>
					<span aria-hidden="true">×</span>
				</button>
			) : null}
			<ChampDureeHHMM
				valeurMs={journee.retenuMs}
				label={label}
				desactive={
					journee.autreEnCours ? { message: LIBELLE_REFUS_AUTRE_EN_COURS } : undefined
				}
				onValider={(dureeMs) => onAjuster(journee.jour, dureeMs)}
			/>
		</div>
	)
}
