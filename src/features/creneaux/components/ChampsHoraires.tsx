import type { ChangeEvent } from 'react'

import styles from './ChampsHoraires.module.css'

/**
 * Rangée Début / Fin + bloc « Durée comptée » (contrat de design §3.A/§3.F,
 * canonique l.448-452) -- un seul composant : les deux heures et leur durée
 * calculée forment un même bloc de saisie, jamais recomposé ailleurs
 * (`EcranFormulaireCreneau` ne relit aucun champ pour la redériver).
 *
 * `enErreur` s'applique aux DEUX champs à la fois : CA-FRM-1 signale les deux
 * champs d'heure ensemble, aussi bien sur « heures absentes » que sur « fin
 * qui ne suit pas le début » (contrat de design §3.D).
 *
 * `dureeLisible` est REÇUE, jamais recalculée ici -- `useSaisieCreneau` est
 * la seule source (KR-050).
 */

const LIBELLE_DEBUT = 'Début'
const LIBELLE_FIN = 'Fin'
const LIBELLE_DUREE = 'Durée comptée'

const ID_HEURE_DEBUT = 'creneau-heure-debut'
const ID_HEURE_FIN = 'creneau-heure-fin'

export type ProprietesChampsHoraires = {
	readonly heureDebut: string
	readonly heureFin: string
	readonly onChangerHeureDebut: (heure: string) => void
	readonly onChangerHeureFin: (heure: string) => void
	readonly enErreur: boolean
	readonly dureeLisible: string
}

export function ChampsHoraires({
	heureDebut,
	heureFin,
	onChangerHeureDebut,
	onChangerHeureFin,
	enErreur,
	dureeLisible,
}: ProprietesChampsHoraires) {
	const classeChamp = [styles.champ, enErreur ? styles.champEnErreur : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	function handleChangerDebut(evenement: ChangeEvent<HTMLInputElement>): void {
		onChangerHeureDebut(evenement.target.value)
	}

	function handleChangerFin(evenement: ChangeEvent<HTMLInputElement>): void {
		onChangerHeureFin(evenement.target.value)
	}

	return (
		<div className={styles.groupe}>
			<div className={styles.grille}>
				<div className={styles.colonne}>
					<label htmlFor={ID_HEURE_DEBUT} className={styles.libelle}>
						{LIBELLE_DEBUT}
					</label>
					<input
						id={ID_HEURE_DEBUT}
						type="time"
						className={classeChamp}
						value={heureDebut}
						onChange={handleChangerDebut}
						aria-invalid={enErreur ? true : undefined}
					/>
				</div>
				<div className={styles.colonne}>
					<label htmlFor={ID_HEURE_FIN} className={styles.libelle}>
						{LIBELLE_FIN}
					</label>
					<input
						id={ID_HEURE_FIN}
						type="time"
						className={classeChamp}
						value={heureFin}
						onChange={handleChangerFin}
						aria-invalid={enErreur ? true : undefined}
					/>
				</div>
			</div>
			<div className={styles.dureeComptee}>
				<span className={styles.libelleDuree}>{LIBELLE_DUREE}</span>
				<span className={styles.valeurDuree}>{dureeLisible}</span>
			</div>
		</div>
	)
}
