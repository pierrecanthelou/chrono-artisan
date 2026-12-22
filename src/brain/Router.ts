/**
 * Navigation — primitive de transition, table de routes injectée.
 *
 * La table est un **paramètre**, jamais une constante de module : `brain/` ne
 * connaît aucun écran du produit, sinon la moitié du contrat de navigation
 * deviendrait invérifiable sans livrer douze destinations d'avance. Les tests de
 * ce fichier tournent sur des tables fictives ; les destinations réelles
 * s'enregistrent au fil des features (`src/routes.ts`).
 *
 * `presentation` décrit l'**affordance de sortie** d'un écran, pas la façon dont on
 * y est arrivé — un écran, une sortie, pas deux. `CoquilleEcran` en dérive la
 * croix, la flèche, le burger, ou rien.
 */

export type Presentation = 'racine' | 'push' | 'modale'

export type Ecran = {
	readonly titre: string
	readonly presentation: Presentation
}

export type TableRoutes = Readonly<Record<string, Ecran>>

export type EcranCourant = {
	readonly id: string
	readonly titre: string
	readonly presentation: Presentation
}

export type Router = {
	ecranCourant(): EcranCourant
	/**
	 * Rend la pile de navigation entière, **sommet en dernier** — l'ordre interne,
	 * jamais inversé au passage : le dernier élément est l'écran de
	 * `ecranCourant()`, le premier est l'écran de fond.
	 *
	 * **Même référence** entre deux notifications : tant que rien n'a bougé, deux
	 * appels rendent le même tableau (`toBe`), et une référence neuve n'apparaît
	 * qu'après un `pousser`/`retour`/`presenter` qui a réellement changé la pile —
	 * exactement quand un auditeur est notifié. Ce n'est pas une micro-optimisation :
	 * c'est ce qui rend ce contrat consommable tel quel par `useSyncExternalStore`,
	 * qui reboucle à l'infini sur un instantané reconstruit à chaque appel (KR-018,
	 * même piège que `ecranCourant()` — qui, lui, rend bien un objet neuf et ne doit
	 * donc jamais être projeté entier).
	 *
	 * `App` en rend **une couche par entrée** (production-it2 §3.B) : sommet visible,
	 * couches du dessous masquées mais toujours montées. Un écran démonté perdrait sa
	 * position de défilement et ses saisies en cours (CA-NAV-6, KR-026).
	 */
	pile(): readonly string[]
	/**
	 * Présente un écran de premier rang : la pile est **remplacée**. Aucun retour
	 * vers l'écran précédent.
	 *
	 * Ce n'est **pas** ce qu'attend une destination de menu, contrairement à ce que
	 * cette page disait jusqu'à l'itération 1 de `production` : CA-NAV-3 exige que
	 * les écrans du menu s'empilent depuis la droite et se referment par une flèche
	 * de retour. Le menu appelle donc `pousser`. `presenter` reste la primitive
	 * d'un changement de racine.
	 */
	presenter(id: string): void
	/**
	 * Empile un écran : l'écran précédent reste dessous, `retour()` y revient.
	 *
	 * **No-op si le sommet de pile est déjà `id`** : rien n'est empilé, aucun
	 * auditeur n'est notifié. C'est la parade au double-tap (KR-009) sur un chemin
	 * qui n'écrit rien — un doublon de pile ne corrompt aucune donnée, mais il
	 * demanderait deux retours pour sortir d'un écran où l’artisane n'est entrée
	 * qu'une fois, ce qu'aucun geste ne peut expliquer.
	 */
	pousser(id: string): void
	/** Dépile. Sans effet sur l'écran de fond, qui n'a pas de sortie. */
	retour(): void
	/** Rend la fonction de désinscription. */
	souscrire(auditeur: () => void): () => void
}

/**
 * Une destination inconnue est une **référence orpheline** : elle est exposée à
 * voix haute, jamais absorbée. Une navigation silencieusement ignorée laisse
 * l'utilisatrice devant un écran inchangé sans rien pour comprendre pourquoi.
 */
function exigerEcran(routes: TableRoutes, id: string): Ecran {
	const ecran = routes[id]
	if (ecran === undefined) {
		throw new Error(
			`Router — destination inconnue « ${id} ». Enregistre-la dans la table de routes avant de naviguer.`,
		)
	}
	return ecran
}

export function creerRouter(routes: TableRoutes, racine: string): Router {
	// Validée à la construction : un routeur dont l'écran de fond n'existe pas est
	// cassé dès le premier rendu, et c'est le pire moment pour l'apprendre.
	exigerEcran(routes, racine)

	let pile: readonly string[] = [racine]
	const auditeurs = new Set<() => void>()

	function notifier(): void {
		for (const auditeur of [...auditeurs]) {
			auditeur()
		}
	}

	function ecranCourant(): EcranCourant {
		// La pile n'est jamais vide : elle naît avec la racine, `retour()` refuse de
		// dépiler le dernier élément et `presenter()` en pose toujours un. Le `??` est
		// donc une retombée inatteignable — exigée par `noUncheckedIndexedAccess`, et
		// c'est la seule branche non couverte du fichier, volontairement.
		const id = pile[pile.length - 1] ?? racine
		const ecran = exigerEcran(routes, id)
		return { id, titre: ecran.titre, presentation: ecran.presentation }
	}

	/**
	 * Rend la variable interne **telle quelle**, jamais `[...pile]` : une copie
	 * défensive serait une référence neuve à chaque appel, et un consommateur
	 * `useSyncExternalStore` reboucle à l'infini sur un instantané qui change sans
	 * que rien n'ait changé (KR-018).
	 *
	 * L'immuabilité ne repose donc pas sur la copie mais sur deux choses : le type
	 * rendu (`readonly string[]`), et le fait que `pousser`/`retour`/`presenter`
	 * réassignent toujours un tableau **neuf** au lieu de muter celui-ci — un
	 * instantané déjà remis à un appelant ne change jamais sous ses pieds.
	 *
	 * Nommée `lirePile` faute de pouvoir s'appeler `pile` dans la portée de la
	 * variable qu'elle rend ; c'est bien `pile` que le contrat expose.
	 */
	function lirePile(): readonly string[] {
		return pile
	}

	function presenter(id: string): void {
		exigerEcran(routes, id)
		// No-op si la pile vaut déjà exactement [id] : même garde de principe que
		// pousser (KR-009), et surtout la seule façon de tenir la promesse de
		// pile() (« référence neuve SEULEMENT si la pile a réellement changé »)
		// — sans cette ligne, presenter réassignait et notifiait même à l'identique
		// (revue tech-lead PR production-it2, doc/comportement en désaccord).
		if (pile.length === 1 && pile[0] === id) {
			return
		}
		pile = [id]
		notifier()
	}

	function pousser(id: string): void {
		// La validation d'abord, **toujours** : une destination inconnue lève même
		// quand elle ressemblerait au sommet. Une référence orpheline s'expose, elle
		// ne se fait pas absorber par une garde d'idempotence.
		exigerEcran(routes, id)
		if (pile[pile.length - 1] === id) {
			// Double-tap : le second geste ne trouve rien à faire. Aucune notification
			// non plus — un auditeur qui se réveille pour un état inchangé est un
			// re-rendu gratuit, et sur `useSyncExternalStore` c'est le genre de bruit
			// qui finit par masquer un vrai changement.
			return
		}
		pile = [...pile, id]
		notifier()
	}

	function retour(): void {
		if (pile.length <= 1) {
			return
		}
		pile = pile.slice(0, -1)
		notifier()
	}

	function souscrire(auditeur: () => void): () => void {
		auditeurs.add(auditeur)
		return () => {
			auditeurs.delete(auditeur)
		}
	}

	return { ecranCourant, pile: lirePile, presenter, pousser, retour, souscrire }
}
