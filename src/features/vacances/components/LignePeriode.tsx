import { PastilleCategorie } from '../../../brain/components'
import type { PeriodeVacances } from '../../../brain/VacancesService'
import { nombreJoursPeriode } from '../../../brain/utils/periodeVacances'
import { formaterPlage } from '../utils/textesPeriode'

import styles from './LignePeriode.module.css'

/**
 * Ligne de la liste « Vacances » (CA-LST-1, CA-LST-2, CA-LST-7) —
 * `.claude/raffinage/vacances-it1.plan.md` §3, §5 lot 2, étendue
 * `.claude/raffinage/vacances-it2.plan.md` §3/§5 lot 2, canonique
 * `project/Atelier Artisan.dc.html` l.469-476.
 *
 * **La ligne s'ouvre depuis it2** (CA-LST-2) : racine `<button type="button"
 * onClick={() => onOuvrir(periode.id)}>` — calque littéral de
 * `LigneCreneau.tsx:56`, qui désigne cette seule racine, jamais son fichier
 * (§2 hors périmètre du plan) : aucun geste de pointeur, aucun `transform`,
 * aucun `:hover`/`:active` neuf. Le clavier vient gratuitement avec l'élément
 * natif. Le balayage n'est jamais venu ici — voir plus bas.
 *
 * `nombreJoursPeriode` **calculé à l'affichage** depuis les deux bornes,
 * jamais lu d'un champ `nombreJours` — `PeriodeVacances` n'en porte aucun
 * (source de vérité unique, `VacancesService.ts`). Format court `{n} j`
 * (contrat de design §3) — jamais un intitulé long.
 *
 * `formaterPlage` a **quitté ce fichier** à it3 (`vacances-it3.plan.md` §5 lot
 * 1, §8 désaccord nº 3) : elle vit dans `../utils/textesPeriode.ts`, seul
 * propriétaire de la graphie, et la ligne l'**importe**. La prémisse du rejet
 * d'it2 — « abstraction à un seul appelant » — est tombée le jour où le corps du
 * dialogue de suppression est devenu un second appelant réel, et avec elle la
 * clause de ciblage d'it2, qui ne se déplace pas. Le rendu, lui, n'a pas bougé
 * d'un caractère : les assertions d'affichage de `LignePeriode.test.tsx` sont
 * les mêmes qu'à it2.
 *
 * `PastilleCategorie` a **quitté cette feature** à l'itération 2 de
 * `statistiques` : elle vit en `brain/components/`, où son second consommateur
 * réel — la ligne du rapport de période — l'a fait monter, exactement à la
 * condition que son docbloc annonçait. La ligne la reçoit désormais par le baril
 * et lui passe sa catégorie ; le rendu n'a pas bougé d'un caractère.
 *
 * **Le balayage n'appartient toujours pas à cette ligne** : `LigneBalayable`
 * l'enveloppe depuis `EcranVacances` et lui passe la ligne en `children`. La
 * ligne reste un seul `<button>`, sans geste de pointeur ni `transform`.
 */

export type ProprietesLignePeriode = {
	readonly periode: PeriodeVacances
	/**
	 * Ouvre cette période en édition (CA-LST-2) — appelée avec l'id de la
	 * période, jamais un callback pré-lié par ligne : `EcranVacances` transmet
	 * le même `onOuvrir` à toutes les lignes, la période visée s'y lit en
	 * paramètre (calque `LigneCreneau.onOuvrir`).
	 */
	readonly onOuvrir: (idPeriode: string) => void
}

export function LignePeriode({ periode, onOuvrir }: ProprietesLignePeriode) {
	const plage = formaterPlage(periode)
	const jours = nombreJoursPeriode(periode.dateDebut, periode.dateFin)

	return (
		<button type="button" className={styles.ligne} onClick={() => onOuvrir(periode.id)}>
			<PastilleCategorie categorie="vacances" />
			<div className={styles.corps}>
				<p className={styles.plage}>{plage}</p>
				{periode.motif !== '' ? <p className={styles.motif}>{periode.motif}</p> : null}
			</div>
			<div className={styles.duree}>{jours} j</div>
		</button>
	)
}
