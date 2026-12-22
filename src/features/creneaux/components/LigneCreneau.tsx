import type { Creneau } from '../../../brain/CreneauService'
import { LIBELLES_TYPE_CRENEAU } from '../../../brain/regles'
import { dureeCreneauMs } from '../../../brain/utils/heures'
import { formaterJourMois } from '../../../brain/utils/jourMois'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import { formaterPlageHoraire } from '../utils/textesCreneau'

import styles from './LigneCreneau.module.css'

/**
 * Ligne de la liste « Marchés / Boutiques » (CA-LST-1, CA-LST-2, CA-LST-7,
 * volet « étiquette » de CA-FRM-4) — contrat de design
 * `.claude/raffinage/creneaux-it1.plan.md` §3.D, activée à l'itération 2
 * (`.claude/raffinage/creneaux-it2.plan.md` §3.D) : la racine n'est plus une
 * `<div>` mais un `<button>`, `onOuvrir` câblé au clic -- le clavier vient
 * gratuitement avec l'élément natif (CA-LST-2). Depuis l'itération 3
 * (`.claude/raffinage/creneaux-it3.plan.md` §5 lot 2), `EcranCreneaux` rend
 * cette ligne À L'INTÉRIEUR de `brain/components/LigneBalayable` : CA-LST-3
 * et CA-LST-4 sont livrés, et le geste appartient à la primitive -- ce
 * fichier n'en porte toujours rien.
 *
 * Encapsulation (veto tech-lead, plan §5 lot 2) : ce composant ne recompose
 * NI la durée, NI la date, NI la plage horaire -- `dureeCreneauMs` ->
 * `formaterDureeHeuresMinutes` (durée), `formaterJourMois` (date) et
 * `formaterPlageHoraire` (heures) sont les seules fonctions exportées qui y
 * touchent. `dureeCreneauMs` ne peut pas lever ici : `creneau.heureDebut` /
 * `heureFin` sont déjà validées par `CreneauService.creer`, qui refuse toute
 * plage invalide avant écriture (CA-FRM-3).
 *
 * Format des heures : « 09 h 00 – 19 h 00 » (canonique l.912). Sa graphie a
 * quitté ce fichier à l'itération 3 pour `utils/textesCreneau.ts`, qui la
 * partage avec le corps du dialogue de suppression -- une même donnée n'a pas
 * deux graphies à un écran d'intervalle (plan `creneaux-it3` § 3, désaccord
 * nº 3). Déplacement à comportement nul : ce fichier rend exactement la même
 * chaîne qu'avant.
 */

export type ProprietesLigneCreneau = {
	readonly creneau: Creneau
	/**
	 * Ouvre ce créneau en édition (CA-LST-2) -- appelée avec l'id du créneau
	 * (contrat de design §3.D, creneaux-it2.plan.md : `onClick={() =>
	 * onOuvrir(creneau.id)}`, calque littéral de `LigneSeance.tsx:55`), jamais
	 * un callback pré-lié par ligne : `EcranCreneaux` transmet le même
	 * `onOuvrir` à toutes les lignes, le créneau visé s'y lit en paramètre.
	 */
	readonly onOuvrir: (idCreneau: string) => void
}

export function LigneCreneau({ creneau, onOuvrir }: ProprietesLigneCreneau) {
	const { jour, mois } = formaterJourMois(creneau.jour)
	const duree = formaterDureeHeuresMinutes(dureeCreneauMs(creneau.heureDebut, creneau.heureFin))
	const heures = formaterPlageHoraire(creneau)

	return (
		<button type="button" className={styles.ligne} onClick={() => onOuvrir(creneau.id)}>
			<div className={styles.date}>
				<div className={styles.jour}>{jour}</div>
				<div className={styles.mois}>{mois}</div>
			</div>
			<div className={styles.corps}>
				<p className={styles.lieu}>{creneau.lieu}</p>
				<p className={styles.heures}>{heures}</p>
			</div>
			<span className={styles.pastille}>{LIBELLES_TYPE_CRENEAU[creneau.type]}</span>
			<div className={styles.duree}>{duree}</div>
		</button>
	)
}
