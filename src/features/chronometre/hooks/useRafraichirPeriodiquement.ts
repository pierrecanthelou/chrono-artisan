import { useEffect, useRef } from 'react'

/**
 * Relit une donnée toutes les `periodeMs` millisecondes tant que `actif` reste
 * `true` — chronometre-it7.plan.md §5 lot 1, CA-CHR-1 amendé : le cumul de
 * l'Accueil se réactualise tout seul toutes les 5 minutes tant que l'écran reste
 * au sommet de la pile de navigation, jamais un compteur qui avance seconde par
 * seconde, jamais un nombre qui bouge quand rien ne tourne.
 *
 * Feature-locale (`src/features/chronometre/`), délibérément PAS `brain/` : un
 * seul appelant à ce jour (`EcranAccueil`), aucune autre feature du roadmap n'en
 * nomme un second (contrainte non négociable du lot 1). Symétrique dans sa forme
 * de `brain/hooks/useRafraichirAuRetour` — même patron `useRef` + `useEffect`,
 * aucun état accumulé — mais un déclencheur différent : celui-là relit à une
 * TRANSITION (`auSommet` passe de `false` à `true`), celui-ci relit à un
 * INTERVALLE tant que l'écran reste au sommet. Pas promu vers `brain/` avant un
 * vrai second consommateur, même arbitrage que le hook frère.
 *
 * Timer Safety règle 5 (docs/WORKFLOW.md) — forme imposée par le plan, StrictMode-
 * sûre par construction :
 *  · `rafraichirRef` porte toujours la DERNIÈRE fonction reçue (effet sans deps,
 *    exécuté à chaque rendu) : un appelant dont l'identité de `rafraichir` change
 *    d'un rendu à l'autre (fermeture différente à chaque rendu) ne fige jamais un
 *    `rafraichir` périmé dans l'intervalle ;
 *  · le `setInterval` lui-même vit dans un second effet dont les deps sont
 *    `[actif, periodeMs]` **seulement** — jamais `rafraichir` : un rendu qui ne
 *    change que l'identité de `rafraichir` ne réarme donc pas le minuteur, le
 *    prochain tic reste dû au même instant qu'avant ce rendu ;
 *  · `actif=false` ne pose aucun minuteur — un écran masqué sous un autre
 *    (Catalogue, Production…) ne doit relire ni `cumulDuJour` ni le reste
 *    (contrainte non négociable du lot 1 : `actif` doit valoir `auSommet`, pas
 *    « monté » seul) ;
 *  · un rejet de `rafraichir()` est absorbé sur place (`.catch(() => {})`) : ni
 *    `throw`, ni état d'erreur — la vue garde la valeur déjà affichée, exactement
 *    la garde de non-effacement posée côté `useSeanceCourante.charger()`
 *    (KR-038) ;
 *  · le nettoyage (`clearInterval`) tourne au démontage ET à chaque changement de
 *    dep : aucun tic après démontage, aucun double intervalle en StrictMode (le
 *    montage-démontage-remontage de développement pose puis efface un premier
 *    intervalle avant que le second, seul survivant, ne s'arme).
 *
 * Aucune lecture d'horloge ici (KR-002) : ce hook choisit un INSTANT de
 * déclenchement (`setInterval`), il ne calcule aucune durée — `cumulDuJourImpl`
 * reste la seule autorité, horloge déjà injectée.
 */
export function useRafraichirPeriodiquement(
	actif: boolean,
	periodeMs: number,
	rafraichir: () => Promise<void>,
): void {
	const rafraichirRef = useRef(rafraichir)
	useEffect(() => {
		rafraichirRef.current = rafraichir
	})

	useEffect(() => {
		if (!actif) {
			return
		}
		const id = setInterval(() => {
			void rafraichirRef.current().catch(() => {})
		}, periodeMs)
		return () => {
			clearInterval(id)
		}
	}, [actif, periodeMs])
}
