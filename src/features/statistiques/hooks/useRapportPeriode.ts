import { useEffect, useState } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'
import type { VacancesService } from '../../../brain/VacancesService'
import { joursVacancesDansBornes } from '../../../brain/utils/joursVacances'
import {
	bornesPeriode,
	intitulePeriode,
	type BornesPeriode,
	type TypePeriode,
} from '../../../brain/utils/periodes'
import { agregerPeriode, type RapportPeriode } from '../../../brain/utils/rapport'

/**
 * Lecture + calcul du rapport de la période choisie (CA-STA-2) — successeur
 * d'`useRapportSemaine` (itération 2), qui ne connaissait que la semaine.
 *
 * **La seule lecture d'horloge de ce hook** est `seanceService.maintenant()`
 * (KR-002), utilisée uniquement pour situer `periode` autour de l'instant
 * courant (`bornesPeriode`). Le total affiché vient de `lecture.instant`, la
 * seule lecture d'horloge que rend `sourcesPeriode` — même discipline que
 * l'it2, reconduite ici sans changement.
 *
 * `periode` entre dans les dépendances de l'effet : changer de pilule relit
 * `sourcesPeriode` avec les nouvelles bornes. Un changement de pilule pendant
 * une lecture en cours laisse l'ancienne promesse résoudre dans le vide — la
 * garde `annule` de CHAQUE exécution de l'effet ferme la sienne au démontage
 * de cette exécution (le nettoyage React tourne avant le prochain effet),
 * donc seule la dernière période demandée peut encore écrire l'état.
 *
 * `annule` protège aussi contre un `setState` après démontage de l'écran
 * (CLAUDE.md § Timer Safety, même discipline appliquée à un effet asynchrone
 * plutôt qu'à un minuteur).
 *
 * `.catch()` **sous la même garde**, retombant sur `RAPPORT_VIDE` : sans lui,
 * un rejet de `sourcesPeriode` laisserait l'état bloqué à `'chargement'` pour
 * de bon (BUG-107). L'intitulé, lui, reste juste — il vient des bornes,
 * calculées avant l'appel.
 *
 * **Correction post-raffinage (mutation `temps.ts`, `RuntimeError` détecté par
 * l'intégrateur)** : `intitulePeriode` lève délibérément sur des bornes mal
 * formées ou hors calendrier (`jourMois.ts`/`periodes.ts`, hors périmètre de ce
 * lot). L'appeler une seconde fois DANS le `.catch()` terminal rouvrait la même
 * levée sur les mêmes bornes -- et un `.catch()` terminal n'a plus rien après
 * lui pour la rattraper : le rejet devient NON GÉRÉ et tue le worker Node
 * plutôt que de rougir un test (reproduit avec le mutant `temps.ts` l.53,
 * `getMonth() + 1` -> `- 1`, qui produit un jour illisible comme
 * `1970--1-04`). `intitulerSansLever` calcule l'intitulé UNE seule fois, avant
 * la chaîne de promesses, et le réutilise dans les deux branches -- il n'y a
 * donc plus de seconde occasion de lever.
 *
 * **BUG-115 (arbitrage utilisateur du 2026-08-30)** : des bornes corrompues ne
 * sont pas un échec de LECTURE (BUG-107, où l'entrée est saine et c'est
 * `sourcesPeriode` qui échoue) — ici c'est l'entrée elle-même (l'horloge
 * injectée) qui est corrompue, et aucune lecture ne réparerait un intitulé
 * illisible : `sourcesPeriode` n'est alors même pas appelée. Les deux cas ne
 * doivent pas se confondre à l'écran (rapport à zéro chiffré vs aucun chiffre
 * du tout) : la troisième variante `'indisponible'` de `EtatRapportPeriode`
 * les rend **impossibles à confondre au type**, pas seulement à l'exécution
 * — `PanneauRapport` choisit son rendu dessus, jamais sur une valeur
 * d'intitulé sentinelle.
 *
 * **Itération 6** (`statistiques-it6.plan.md` § 5 lot 2) : `vacancesService`
 * rejoint `seanceService` en paramètre — une **seule** lecture d'horloge reste
 * partagée par les deux sources (KR-002, `bornesPeriode` posée une fois avant le
 * `Promise.all`). `vacancesService.lister()` porte son propre `.catch(() =>
 * null)`, DANS le `Promise.all` : un rejet de la lecture des vacances ne
 * dégrade JAMAIS le rapport lui-même (contrat § 4 pt du plan d'it6) — il ne
 * change que `joursVacances`, qui passe à `null`. Le `.catch()` terminal
 * existant (BUG-107) reste inchangé dans sa portée : sur un rejet de
 * `sourcesPeriode`, il rend `RAPPORT_VIDE` **et** `joursVacances: null`, jamais
 * un compte inventé sur une lecture qui n'a pas eu lieu.
 */

export type EtatRapportPeriode =
	| { readonly statut: 'chargement' }
	| {
			readonly statut: 'pret'
			readonly intitule: string
			readonly rapport: RapportPeriode
			readonly joursVacances: number | null
	  }
	| { readonly statut: 'indisponible' }

/**
 * Le repli d'un échec de lecture : le rapport d'une période **sans aucun
 * jour** — quatre lignes à zéro et `totalMs: 0`. Demandé à `agregerPeriode`,
 * jamais écrit à la main (même motif qu'à l'it2).
 */
const RAPPORT_VIDE: RapportPeriode = agregerPeriode([], 0)

/**
 * L'intitulé de `bornes`, ou `null` si `intitulePeriode` a levé.
 *
 * Contenue à sa source, jamais recalculée plus loin dans la chaîne de
 * promesses -- voir le docbloc du hook.
 */
function intitulerSansLever(bornes: BornesPeriode): string | null {
	try {
		return intitulePeriode(bornes)
	} catch {
		return null
	}
}

export function useRapportPeriode(
	seanceService: SeanceService,
	vacancesService: VacancesService,
	periode: TypePeriode,
): EtatRapportPeriode {
	const [etat, setEtat] = useState<EtatRapportPeriode>({ statut: 'chargement' })

	useEffect(() => {
		let annule = false
		const bornes = bornesPeriode(periode, seanceService.maintenant())
		const intitule = intitulerSansLever(bornes)

		if (intitule === null) {
			// Bornes corrompues (BUG-115) : aucune lecture de `sourcesPeriode` ni de
			// `vacancesService.lister()` ne réparerait un intitulé illisible, et
			// retenter `intitulePeriode` lèverait de nouveau sur les mêmes bornes.
			// Dégradation immédiate et DISTINCTE de BUG-107 -- voir le docbloc du hook.
			setEtat({ statut: 'indisponible' })
			return
		}

		void Promise.all([
			seanceService.sourcesPeriode(bornes.debut, bornes.fin),
			// Rejet propre à CETTE source : ne dégrade jamais le rapport lui-même,
			// seulement `joursVacances` (contrat plan d'it6 § 4).
			vacancesService.lister().catch(() => null),
		])
			.then(([lecture, periodesVacances]) => {
				if (annule) {
					return
				}
				setEtat({
					statut: 'pret',
					intitule,
					rapport: agregerPeriode(lecture.jours, lecture.instant),
					joursVacances:
						periodesVacances === null
							? null
							: joursVacancesDansBornes(periodesVacances, bornes),
				})
			})
			.catch(() => {
				if (annule) {
					return
				}
				setEtat({
					statut: 'pret',
					intitule,
					rapport: RAPPORT_VIDE,
					joursVacances: null,
				})
			})

		return () => {
			annule = true
		}
	}, [seanceService, vacancesService, periode])

	return etat
}
