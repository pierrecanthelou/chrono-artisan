import { useSyncExternalStore } from 'react'

/**
 * Expose `document.visibilityState === 'visible'` comme un booléen d'état —
 * chronometre-it9.plan.md §5 lot 1, CA-CHR-10 : ferme le retour d'arrière-plan
 * du système (téléphone verrouillé puis déverrouillé) laissé ouvert par it7
 * (open_question, .claude/raffinage/chronometre-it7.plan.md §8 désaccord 1).
 *
 * `useSyncExternalStore` seul (contrainte non négociable §5.1) — aucun
 * `useState`, aucun `useEffect`, aucun minuteur : `souscrireVisibilite` et
 * `lireVisibilite` vivent au NIVEAU MODULE, jamais recréées à chaque rendu,
 * ce qui donne à `useSyncExternalStore` des références stables (sinon il se
 * réabonnerait à chaque rendu). Un seul évènement écouté : `visibilitychange`
 * — ni `focus`, ni `pageshow`, ni `resume` (§5 contrainte 3).
 *
 * Aucune lecture d'horloge ici (KR-002, §5 contrainte 2) : ce hook ne calcule
 * aucune durée, il choisit un instantané booléen — `SeanceService.cumulDuJour()`
 * reste la seule autorité de calcul, horloge déjà injectée côté service.
 *
 * Feature-locale (`src/features/chronometre/`), délibérément PAS `brain/` : un
 * seul consommateur à ce jour (`EcranAccueil`) — promotion refusée tant qu'un
 * second écran hors `chronometre` ne le réclame pas (§2, condition de
 * réouverture écrite).
 */

function souscrireVisibilite(rappel: () => void): () => void {
	document.addEventListener('visibilitychange', rappel)
	return () => {
		document.removeEventListener('visibilitychange', rappel)
	}
}

function lireVisibilite(): boolean {
	return document.visibilityState === 'visible'
}

export function useVisibilitePage(): boolean {
	return useSyncExternalStore(souscrireVisibilite, lireVisibilite)
}
