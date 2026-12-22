import { useEffect, useRef } from 'react'

/**
 * Relit la donnée d'un écran **au moment précis où il redevient le sommet de la
 * pile** de navigation — production-it2.plan.md §4, corollaire de KR-026.
 *
 * Depuis cette itération, `App` ne démonte plus un écran quand il en pousse un
 * autre par-dessus : les couches du dessous restent montées, masquées, pour garder
 * leur position de défilement et leurs saisies en cours (CA-NAV-6). Le prix de ce
 * choix est exactement celui-ci : un écran qui n'est plus démonté n'est plus
 * rechargé non plus, et la donnée qu'il affiche peut avoir été changée par l'écran
 * du dessus — une séance clôturée depuis Production, une ligne supprimée depuis la
 * clôture. Sans ce hook, la carte d'une séance close resterait à l'écran, tapable.
 *
 * Un hook plutôt qu'un événement (§8-1) : l'écran qui redevient visible sait seul
 * ce qu'il doit relire, et un `EventBus` obligerait chaque vue à s'abonner à toutes
 * les écritures possibles de toutes les features pour en déduire la même chose.
 *
 * Quatre comportements, et rien d'autre :
 *
 *  · **rien au montage** — l'appelant a déjà sa propre lecture initiale
 *    (`useSeanceCourante`, `useListeSeances` chargent au montage) ; un premier
 *    chargement de plus serait une lecture redondante, et sur le premier rendu de
 *    l'application, deux ;
 *  · **rien tant que `auSommet` reste `true`** sur des rendus successifs — le
 *    déclencheur est une TRANSITION, jamais une valeur, sinon la vue se
 *    rafraîchirait à chaque frappe au clavier de l'écran ;
 *  · **`rafraichir()` exactement au passage `false → true`** — l'instant où l'écran
 *    redevient sommet, donc visible et interactif ;
 *  · **un rejet est ignoré** — pas de `throw`, pas d'état d'erreur : la vue garde
 *    la donnée précédente. Elle ne se vide pas. Une lecture ratée au retour est un
 *    affichage périmé, jamais un écran cassé, et l'écran a déjà une porte de sortie.
 *
 * `rafraichir` est dans les dépendances de l'effet plutôt que gardé dans un `ref` :
 * la détection de transition rend l'effet idempotent (toute exécution où la valeur
 * précédente vaut déjà `auSommet` ne fait rien), donc un appelant qui passerait une
 * fonction non stabilisée ne provoque au pire qu'un tour d'effet vide — jamais un
 * rafraîchissement en trop, jamais une fermeture périmée.
 */
export function useRafraichirAuRetour(auSommet: boolean, rafraichir: () => Promise<void>): void {
	// Valeur de `auSommet` au rendu précédent. Un `ref` et non un état : la lire ne
	// doit provoquer aucun rendu, et l'initialiser à la valeur de montage est ce qui
	// fait qu'un écran monté DÉJÀ au sommet ne déclenche rien.
	const auSommetPrecedentRef = useRef(auSommet)

	useEffect(() => {
		const precedent = auSommetPrecedentRef.current
		auSommetPrecedentRef.current = auSommet
		if (precedent || !auSommet) {
			// Déjà au sommet (rendu successif), ou en train d'en sortir : dans les deux
			// cas il n'y a rien à relire — et l'écran qui passe DESSOUS n'a surtout pas
			// à recharger, il va être masqué.
			return
		}
		void rafraichir().catch(() => {
			// Rejet absorbé volontairement : la vue conserve la donnée qu'elle affichait
			// déjà, ce qui est la dégradation la moins surprenante pour un
			// rafraîchissement que personne n'a demandé explicitement. Le `catch` est
			// aussi ce qui empêche une rejection non gérée de remonter au runtime.
		})
	}, [auSommet, rafraichir])
}
