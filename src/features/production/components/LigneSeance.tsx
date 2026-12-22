import { LIBELLES_STATUT_LIGNE } from '../../../brain/regles'
import type { ResumeSeance, Seance } from '../../../brain/SeanceService'
import { formaterJourMois } from '../../../brain/utils/jourMois'
import { cleJour, formaterDureeHeuresMinutes } from '../../../brain/utils/temps'

import styles from './LigneSeance.module.css'

/**
 * Ligne de la liste Production (CA-LST-1, CA-LST-2, CA-LST-7) — contrat de design
 * `.claude/raffinage/production-it1.plan.md` §3.C, activée à l'itération 2
 * (`.claude/raffinage/production-it2.plan.md` §3.A) : la racine n'est plus
 * `aria-disabled`, `onOuvrir` est câblé au clic — le nœud DOM posé inerte à it1
 * est réutilisé tel quel, sans restructuration ni réécriture CSS.
 *
 * `dernierJour ?? cleJour(seance.creeeLe)` : même repli que celui rangé par
 * `comparerParDernierTravail` (`brain/utils/ordreSeances.ts`), recalculé ici côté
 * affichage — la charge utile de `ResumeSeance` ne le porte jamais elle-même
 * (§3.C du plan, doc dans `SeanceService.ts`).
 */

/**
 * Sous-texte de statut — `LIBELLES_STATUT_LIGNE` exclut `archive` PAR LE TYPE :
 * `listerSeances` (brain/) exclut déjà les séances archivées de son résultat, donc
 * ce cas ne devrait jamais être atteint. Une référence pendante s'expose, elle ne
 * s'absorbe pas en silence (CLAUDE.md § Architecture) — d'où le lever plutôt qu'un
 * repli muet.
 */
function sousTexteStatut(seance: Seance): string {
	if (seance.statut === 'archive') {
		throw new Error(
			`LigneSeance — statut « archive » inattendu pour la séance « ${seance.id} » (listerSeances l'exclut déjà)`,
		)
	}
	return LIBELLES_STATUT_LIGNE[seance.statut]
}

export type ProprietesLigneSeance = {
	readonly resume: ResumeSeance
	/**
	 * Ouvre la séance de cette ligne dans l'écran de clôture existant (CA-LST-2)
	 * — appelée avec l'id de la séance (contrat de design §3.A,
	 * production-it2.plan.md : `onClick={() => onOuvrir(seance.id)}`), jamais un
	 * callback pré-lié par ligne : `EcranProduction` transmet le même `onOuvrir`
	 * à toutes les lignes, la séance visée s'y lit en paramètre.
	 */
	readonly onOuvrir: (idSeance: string) => void
}

export function LigneSeance({ resume, onOuvrir }: ProprietesLigneSeance) {
	const { seance, dernierJour, totalFabricationMs } = resume
	const jourAffiche = dernierJour ?? cleJour(seance.creeeLe)
	const { jour, mois } = formaterJourMois(jourAffiche)

	return (
		<button type="button" className={styles.ligne} onClick={() => onOuvrir(seance.id)}>
			<div className={styles.date}>
				<div className={styles.jour}>{jour}</div>
				<div className={styles.mois}>{mois}</div>
			</div>
			<div className={styles.corps}>
				<p className={styles.reference}>{seance.reference}</p>
				<p className={styles.sousTexte}>{sousTexteStatut(seance)}</p>
			</div>
			<div className={styles.duree}>{formaterDureeHeuresMinutes(totalFabricationMs)}</div>
		</button>
	)
}
