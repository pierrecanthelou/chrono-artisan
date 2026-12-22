/**
 * Convention de RENDU d'un montant en euros — feature-local (`LigneCatalogue`,
 * `FicheModele`, deux consommateurs depuis l'itération 3 : extrait de
 * `LigneCatalogue.tsx` où il vivait seul jusque-là, catalogue-it3.plan.md, revue
 * tech-lead). Volontairement **hors `brain/utils/`** : un seul consommateur
 * possible en dehors de `catalogue` n'existe pas aujourd'hui, promouvoir un
 * utilitaire à deux appelants de la MÊME feature serait la dette inverse de
 * l'abstraction précoce.
 *
 * Pas `formaterMontantSaisi` (`brain/utils/montant.ts`) : celui-là parse une
 * saisie utilisateur, celui-ci formate une valeur déjà validée pour l'affichage
 * — même distinction que `num(x,2)` du bandeau de taux de `cloture`.
 */

const FORMATEUR_PRIX = new Intl.NumberFormat('fr-FR', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})
const ESPACE_INSECABLE = ' '

export function texteMontant(prixUnitaire: number): string {
	return `${FORMATEUR_PRIX.format(prixUnitaire)}${ESPACE_INSECABLE}€`
}
