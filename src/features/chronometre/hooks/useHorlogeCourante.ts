import { useEffect, useRef, useState } from 'react'

import type { Horloge } from '../../../brain/utils/temps'

/**
 * Une horloge qui avance toute seule — itération 15, demande utilisatrice du
 * 2026-08-24 : « le chrono d'une créa doit être mis à jour en direct, sans les
 * secondes ».
 *
 * Ce hook ne calcule aucune durée et ne lit aucune persistance. Il ne fait
 * qu'une chose : rendre l'instant courant, et provoquer un re-rendu de temps en
 * temps pour que cet instant avance. La durée affichée reste calculée par
 * `dureeFabricationVueMs` (`brain/utils/temps.ts`, périmètre du score de
 * mutation) à partir de deux bornes absolues — le temps enregistré ne dépend
 * donc **jamais** du nombre de tics, ni du fait qu'il y en ait eu un seul
 * (`CLAUDE.md` § Timer Safety, point 7).
 *
 * **Aucune lecture, aucun réseau, aucun `keys()`** : c'est ce qui le distingue
 * de `useRafraichirPeriodiquement`, dont chaque tic déclenche deux balayages de
 * préfixe complets (question ouverte CA-TEC-8). Relire la persistance à la
 * minute aurait multiplié cette charge par cinq pour afficher un nombre que
 * l'application sait déjà calculer.
 *
 * **Pourquoi une période plus fine que la minute alors que l'affichage est à la
 * minute** : la durée affichée est `total + (maintenant − instantLecture)`, elle
 * ne franchit donc pas ses minutes sur les minutes rondes de l'horloge, mais à
 * un décalage quelconque, propre à chaque séance. S'aligner sur la minute ronde
 * afficherait le bon nombre en retard de presque une minute, et pas du même
 * retard sur deux cartes. Un tic plus fin borne ce retard sans jamais montrer de
 * secondes.
 *
 * `actif` : le minuteur n'est armé que lorsque l'appelant le demande — écran au
 * sommet ET visible, et quelque chose qui tourne. Un écran masqué ou une zone
 * entièrement en pause n'a rien à faire avancer, et un minuteur qui survivrait à
 * l'un ou l'autre serait exactement la fuite que `CLAUDE.md` § Timer Safety
 * interdit sur ce produit-ci : ce n'est pas un tic gaspillé, c'est du temps de
 * travail affiché faux.
 *
 * `maintenant` est **injectée** (l'horloge du service, `seanceService.maintenant`)
 * et jamais lue en ambiant : KR-002 reste vrai sans exception dans cette feature.
 * Elle figure dans les dépendances de l'effet, elle doit donc être **stable** :
 * une lambda écrite en ligne à l'appel reconstruirait l'intervalle à chaque
 * rendu — et comme l'armement pose un état, cela bouclerait. La référence du
 * service en est une ; toute autre source doit l'être aussi.
 */
export function useHorlogeCourante(actif: boolean, periodeMs: number, maintenant: Horloge): number {
	const [instant, setInstant] = useState(() => maintenant())
	const minuteurRef = useRef<ReturnType<typeof setInterval> | null>(null)

	useEffect(() => {
		if (!actif) {
			return
		}
		// Relève immédiate à l'armement, et pas seulement au premier tic : l'écran
		// qui redevient actif après une minute passée en arrière-plan doit montrer
		// la bonne durée tout de suite, pas au prochain tic. Synchronisation avec
		// une source externe (l'horloge), le seul usage de `useEffect` que
		// `docs/WORKFLOW.md` admet — jamais un état dérivé, qui se calculerait au
		// rendu.
		setInstant(maintenant())
		minuteurRef.current = setInterval(() => {
			setInstant(maintenant())
		}, periodeMs)
		return () => {
			if (minuteurRef.current !== null) {
				clearInterval(minuteurRef.current)
				minuteurRef.current = null
			}
		}
	}, [actif, periodeMs, maintenant])

	return instant
}
