import { ChampDureeHHMM } from '../../../brain/components'
import { formaterJourAbrege } from '../../../brain/utils/jourMois'
import type { FluxJournee, JourISO } from '../../../brain/utils/temps'

import styles from './BlocJournees.module.css'

/**
 * Bloc « Journées de travail » de l'écran de clôture (CA-FIN-7,
 * cloture-it3.plan.md §3.B) — composant PRÉSENTATIONNEL : reçoit les journées
 * déjà fusionnées (`appliquerAjustementsJournees(...).journees`, déjà triées
 * par jour croissant), ne calcule rien lui-même. L'appelant (`EcranCloture`)
 * possède l'état des ajustements ; ce composant ne fait que relayer le geste
 * de l’artisane via `onAjuster`.
 *
 * Distinction visuelle « aujourd'hui » retirée en arbitrage (plan §2, §8
 * désaccord 6) : format de label UNIFORME pour toutes les lignes, jamais de
 * lecture d'horloge ambiante ici (KR-002).
 *
 * Demande utilisatrice du 2026-08-28 : les deux boutons `−`/`+` par pas de
 * 5 minutes cèdent la place à un `<input type="time">`, qui ouvre la roulette
 * heure:minute native — le même contrôle que les heures d'un créneau
 * (`ChampsHoraires`, feature `creneaux`), d'où la demande « comme dans
 * boutique/marché ». Trois conséquences, toutes voulues :
 *
 *  · le champ **porte** la durée du jour au lieu de la commenter — il n'y a plus
 *    de `<span>` de lecture seule à côté, la valeur affichée EST la valeur
 *    éditable, donc plus aucun risque de les voir diverger ;
 *  · l'ajustement est **absolu** — l’artisane pose la durée totale du jour, elle
 *    n'ajoute ni ne retranche un pas. C'est déjà ce que le service enregistrait
 *    (KR-021 : un ajustement REMPLACE le cumul de son jour), donc le geste et la
 *    donnée disent enfin la même chose ;
 *  · le pas de 5 minutes disparaît (`step={60}`, la minute) et le plancher n'est
 *    plus un nombre passé en propriété : `00:00` est le plancher structurel du
 *    contrôle. `pas` et `plancher` quittent donc la signature.
 *
 * **Le repli hors barème, et pourquoi il existe** (revue tech-lead du 2026-08-28,
 * constat critique) : un `<input type="time">` ne représente pas plus de `23:59`,
 * et `dureeMsVersHHMM` **lève** au-delà comme en négatif. Or cette valeur vient de
 * la persistance et peut dépasser : `fusionnerEcouleEnCours` verse tout l'écoulé
 * d'un intervalle en vol dans son **jour de début**, sans plafond — une séance
 * laissée tourner un week-end donne une journée à plus de 24 h, et c'est le
 * comportement que CA-TEC-3 revendique. Sans repli, la levée tombait **en plein
 * rendu**, et faute d'`ErrorBoundary` dans ce dépôt elle démontait l'arbre entier
 * — y compris l'écran d'où l’artisane aurait corrigé la valeur. **Depuis l'itération 1
 * de `autre` (plan §5 lot 2), ce repli vit dans `ChampDureeHHMM`** (`brain/components/`),
 * qui l'interroge via `estDureeRepresentableEnHHMM` **avant** tout rendu de
 * contrôle et rend le texte via `formaterDureeHeuresMinutes` — jamais un
 * `Math.min` nulle part : borner réparerait en silence la seule chose qui rende
 * le défaut visible. `BlocJournees` ne fait plus que fournir la valeur et le
 * libellé de ligne ; le champ lui-même a **migré**.
 *
 * État vide : l'appelant garantit toujours au moins l'entrée du jour courant
 * (à « 0 min » si rien n'a encore été travaillé) — `detailSeance` fusionne
 * systématiquement l'écoulé de l'intervalle en cours dans la vue, donc
 * `journees` n'est jamais un tableau vide en pratique tant qu'une séance
 * existe. Ce composant n'a donc pas de branche « section absente » à part :
 * une liste vide rendrait simplement une liste vide, jamais testé comme cas
 * réel (règle des états vides posée côté service, pas ici).
 *
 * Formatage de date **promu en `brain/utils/jourMois.ts`** (`formaterJourAbrege`)
 * à l'itération 1 de `autre` (revue tech-lead, majeur nº 2) : ce calcul était
 * feature-local par un docbloc qui déclarait lui-même sa condition de promotion
 * — « tant qu'aucun second consommateur n'existe » — et l'écran « Temps « Autre » »
 * (feature `autre`) en est devenu le second, verbatim. Rendu **inchangé** : ce
 * fichier ne fait que changer l'origine de l'import.
 */

export type ProprietesBlocJournees = {
	/** Déjà triées par jour croissant, déjà fusionnées par l'appelant. */
	readonly journees: readonly FluxJournee[]
	readonly onAjuster: (jour: JourISO, nouvelleDureeMs: number) => void
}

const LIBELLE_SECTION = 'Journées de travail'

export function BlocJournees({ journees, onAjuster }: ProprietesBlocJournees): JSX.Element {
	return (
		<div className={styles.section}>
			<span className={styles.libelleSection}>{LIBELLE_SECTION}</span>
			<div className={styles.liste}>
				{journees.map((journee) => {
					const label = formaterJourAbrege(journee.jour)
					return (
						<div className={styles.ligne} key={journee.jour}>
							<span className={styles.labelJour}>{label}</span>
							<ChampDureeHHMM
								valeurMs={journee.dureeCumuleeMs}
								label={label}
								onValider={(dureeMs) => onAjuster(journee.jour, dureeMs)}
							/>
						</div>
					)
				})}
			</div>
		</div>
	)
}
