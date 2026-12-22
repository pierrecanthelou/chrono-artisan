/**
 * Rentabilité d'une séance — « ce que rapporte 1 objet par heure ».
 *
 * Source, mot pour mot, `project/uploads/specifications-consolidees-app-artisan
 * (1).md` § 1.5 « Calculs et rapports », l.74-75 :
 *
 *   « Rentabilité de l'objet = Prix unitaire ÷ (Temps de fabrication ÷ Quantité)
 *     — présentée comme "ce que rapporte 1 objet par heure" »
 *   « Pourcentage vs SMIC = Rentabilité de l'objet ÷ SMIC horaire de référence
 *     (paramètre) × 100 »
 *
 * Fichier **pur** : aucune horloge, aucun stockage, aucun type de service. C'est
 * le seul calcul dont dépend la promesse entière du produit — « est-ce que cet
 * objet est rentable, oui ou non » — donc il entre dans `stryker.config.json →
 * mutate` (docs/WORKFLOW.md § Score de mutation). Un test vert sur cette
 * arithmétique-là fausse est le défaut le plus cher du dépôt : il fait prendre
 * une décision de métier à l'envers, et aucun test de forme (« la fiche affiche
 * un montant ») ne le voit.
 */

/** 3 600 000 ms dans une heure — nommée, jamais nue. */
const MS_PAR_HEURE = 3_600_000

/**
 * Ce que rapporte **1 objet par heure**, en euros par heure.
 *
 * `prixUnitaire ÷ (tempsDeFabricationEnHeures ÷ quantite)`, la formule de la
 * § 1.5 telle quelle — soit, arithmétiquement, `prixUnitaire × quantite ÷ heures`.
 *
 * **`null` plutôt qu'un nombre** quand la durée ou la quantité est nulle ou
 * négative. C'est la division par la quantité, et par le temps, qui a un cas à
 * zéro : il se **décide** ici, il ne se découvre pas en production. `Infinity`
 * s'afficherait tel quel dans le bandeau (« ∞ €/h », « Infinity % du SMIC ») et
 * `NaN` y afficherait « NaN » — deux façons d'annoncer une rentabilité qui n'a
 * pas de valeur au lieu de dire qu'elle n'en a pas.
 *
 * Une séance tout juste créée est exactement ce cas : zéro milliseconde de
 * fabrication, donc aucun taux horaire — l'écran affiche « — €/h », jamais un
 * nombre inventé.
 *
 * Une entrée non finie (`NaN`, `±Infinity`) rend `null` pour la même raison :
 * elle ne vaut pas zéro, elle ne vaut rien.
 */
export function tauxHoraireParObjet(
	dureeFabricationMs: number,
	quantite: number,
	prixUnitaire: number,
): number | null {
	if (
		!Number.isFinite(dureeFabricationMs) ||
		!Number.isFinite(quantite) ||
		!Number.isFinite(prixUnitaire)
	) {
		return null
	}
	if (dureeFabricationMs <= 0 || quantite <= 0) {
		return null
	}
	const heuresParObjet = dureeFabricationMs / MS_PAR_HEURE / quantite
	return prixUnitaire / heuresParObjet
}

/**
 * Pourcentage du SMIC de référence — `taux ÷ smic × 100`, **non arrondi**.
 *
 * L'arrondi appartient à l'écran qui affiche : arrondir ici perdrait la précision
 * pour tous les appelants au profit d'un seul format.
 *
 * Un SMIC de référence nul ou négatif n'est pas une référence : le rapport n'a
 * pas de valeur, et `0` est ici une valeur **décidée**, pas un calcul. La
 * signature rend un `number` (contrat figé au plan d'itération § 4) — rendre
 * `Infinity` afficherait « Infinity % du SMIC » dans le bandeau, ce qui est le
 * défaut, pas sa signalisation.
 *
 * Depuis l'itération 1 de `reglages`, le SMIC de référence est **modifiable**
 * (CA-SET-1) : cette branche cesse d'être « inatteignable parce que la valeur est en
 * dur » et devient « inatteignable parce que le contrat la ferme des deux côtés » —
 * `estMontantExploitable` à l'écriture (`ReglagesService.definirSmicReference` lève
 * et n'écrit rien) et `smicUtilisable` à la lecture (repli sur le défaut du
 * registre), KR-045. Elle reste donc une **défense**, prouvée par les tests des deux
 * gardes et jamais supposée : ce fichier ne fait aucune hypothèse sur son appelant,
 * et c'est bien le seul nombre dont dépend la promesse du produit.
 */
export function pourcentageDuSmic(tauxEurParHeure: number, smicRefEurParHeure: number): number {
	if (!Number.isFinite(tauxEurParHeure) || !Number.isFinite(smicRefEurParHeure)) {
		return 0
	}
	if (smicRefEurParHeure <= 0) {
		return 0
	}
	return (tauxEurParHeure / smicRefEurParHeure) * 100
}

/**
 * La comparaison au SMIC de référence (CA-FIN-6) — « vert au niveau ou
 * au-dessus, rouge en dessous » (spec consolidée § 1.5, l.77). Relocalisée ici
 * depuis `EcranCloture.tsx` (revue PR it1) : c'est le calcul lui-même, pas son
 * rendu, et `docs/WORKFLOW.md` § Score de mutation nomme explicitement « la
 * comparaison au SMIC de référence » dans le périmètre muté — un composant
 * React en est exclu par construction (« tout `src/features/**`, tout
 * composant React »). Sans cette fonction, la borne `>=` n'était éprouvée par
 * aucun instrument : un mutant qui la fait glisser vers `>` fait basculer une
 * séance exactement au SMIC dans le rouge, sur le seul nombre dont vit ce
 * produit, sans qu'aucun test ne rougisse.
 *
 * `taux === null` (calcul impossible — durée ou quantité ≤ 0, prix pas encore
 * saisi) rend `true` : le bandeau reste neutre plutôt que d'afficher « en
 * dessous du SMIC » sur une donnée qui n'existe pas encore.
 */
export function atteintLeSmic(tauxEurParHeure: number | null, smicRefEurParHeure: number): boolean {
	if (tauxEurParHeure === null) {
		return true
	}
	return tauxEurParHeure >= smicRefEurParHeure
}
