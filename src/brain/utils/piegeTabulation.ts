/**
 * Piège de tabulation d'une surface modale maison (hors Radix) — Tab et Shift+Tab
 * bouclent sur les contrôles du conteneur au lieu d'en sortir vers l'écran du
 * dessous, que `aria-modal` annonce pourtant comme inerte (CA-A11Y-3).
 *
 * Utilisé par le tiroir de menu (`MenuPrincipal`). L'appelant passe le sélecteur
 * de ce qu'il contient réellement.
 *
 * `preventDefault()` avant de déplacer le focus, sinon le navigateur applique SA
 * tabulation par-dessus et le focus sort d'un cran.
 */
export type ToucheTabulation = {
	readonly key: string
	readonly shiftKey: boolean
	preventDefault(): void
}

export function piegerTabulation(
	evenement: ToucheTabulation,
	conteneur: HTMLElement | null,
	selecteur: string,
): void {
	if (evenement.key !== 'Tab' || conteneur === null) {
		return
	}
	const tabulables = [...conteneur.querySelectorAll<HTMLElement>(selecteur)]
	const premier = tabulables[0]
	const dernier = tabulables[tabulables.length - 1]
	if (premier === undefined || dernier === undefined) {
		return
	}
	if (evenement.shiftKey) {
		if (document.activeElement === premier) {
			evenement.preventDefault()
			dernier.focus()
		}
		return
	}
	if (document.activeElement === dernier) {
		evenement.preventDefault()
		premier.focus()
	}
}
