/**
 * Saisie d'un montant en euros — analyse, formatage, et la borne de validité.
 *
 * Fonctions **pures** : une chaîne ou un nombre injectés, aucune horloge, aucun
 * accès au stockage. C'est ce qui les fait entrer dans le périmètre du score de
 * mutation (`stryker.config.json`) alors que `ModeleService`, qui fait de l'I/O,
 * ne peut pas y entrer — et c'est tout l'intérêt de les sortir d'ici : la borne
 * « strictement positif » de CA-FIN-3 quitte le code non sondé.
 *
 * Les deux premières viennent de `features/cloture/hooks/useFormulaireSeance.ts`
 * (l.85-102 avant déplacement), où elles étaient privées sous les noms
 * `analyserPrix`/`formaterPrixSaisi`. **Corps déplacés inchangés**, à l'octet
 * près : le second consommateur (`catalogue`, champ Prix unitaire de Modèle
 * d'objet) ne pouvait ni les importer — isolation des features — ni les recopier,
 * une règle CA-FIN-3 dupliquée étant une règle qui diverge. Aucun test existant
 * de `cloture` n'a été modifié pour prouver l'équivalence.
 *
 * « Montant » et non « prix » : le même couple sert au prix unitaire d'une séance
 * (CA-FIN-3), à celui d'un modèle du catalogue (CA-CAT-2) et, depuis l'itération 1
 * de `reglages`, au **taux horaire** du SMIC de référence (CA-SET-1). Un montant
 * **ou un taux** : rien ici ne connaît la nature ni l'unité de ce qui est saisi, et
 * c'est écrit pour qu'un futur lecteur ne croie pas le fichier réservé aux prix et
 * n'en redouble pas la borne ailleurs.
 */

/**
 * Analyse une saisie de montant — virgule décimale acceptée, convertie en
 * interne (contrat de design `cloture` §3). `null` si la saisie est vide ou
 * n'est pas un nombre fini : c'est ce qui pilote à la fois le bandeau de taux
 * (chiffre à `—`) et l'état du bouton de validation (CA-FIN-3).
 *
 * Rendre `null` plutôt que `NaN` n'est pas cosmétique : `NaN` se propage en
 * silence dans une multiplication et ressort en « — » à l'écran sans que rien
 * n'ait su qu'une saisie était invalide.
 */
export function analyserMontant(saisie: string): number | null {
	const normalisee = saisie.trim().replace(',', '.')
	if (normalisee === '') {
		return null
	}
	const valeur = Number(normalisee)
	return Number.isFinite(valeur) ? valeur : null
}

/**
 * Formate un montant déjà enregistré pour réapparaître dans un champ de saisie —
 * l'inverse d'`analyserMontant` : `String(28.5)` vaut « 28.5 », un POINT
 * incompatible avec `analyserMontant`, qui attend une virgule. Jamais un zéro
 * forcé : 28 → « 28 », pas « 28.00 » ni « 28,00 ».
 *
 * Ce n'est **pas** un format d'affichage. Le prix d'une ligne de liste se rend
 * avec deux décimales et son suffixe « € » — une convention de rendu, locale à
 * l'écran qui l'affiche, jamais cette fonction-ci : un aller-retour saisie →
 * enregistrement → saisie doit rendre exactement ce que l’artisane a tapé.
 */
export function formaterMontantSaisi(montant: number): string {
	return String(montant).replace('.', ',')
}

/**
 * Un montant est **exploitable** s'il est fini et strictement positif (CA-FIN-3,
 * CA-CAT-2 : « vide, 0 et valeur négative sont tous refusés »).
 *
 * Prédicat de type : il resserre `number | null` à `number` chez l'appelant, ce
 * qui évite la seconde garde `prix === null` que chaque site devait sinon
 * réécrire pour convaincre le compilateur — et deux gardes pour une seule règle
 * finissent toujours par diverger.
 *
 * `Number.isFinite` n'est pas redondant avec `analyserMontant` : les appelants
 * ne passent pas tous par le parseur. `ModeleService.creer` reçoit un `number`
 * de son appelant, qui peut valoir `NaN` ou `Infinity` — et c'est exactement le
 * diviseur du rapport unitaire (spec consolidée § 1.5) qu'on refuse d'écrire.
 *
 * Elle porte aussi la borne du **SMIC de référence** depuis l'itération 1 de
 * `reglages`, des deux côtés : à l'écriture (`ReglagesService.definirSmicReference`
 * lève) et à la lecture (`brain/utils/smic.ts::smicUtilisable` replie sur le
 * défaut). Une règle recopiée là-bas en `> 0` serait une seconde règle, qui
 * divergerait de celle-ci à la première correction — d'où la délégation.
 */
export function estMontantExploitable(montant: number | null): montant is number {
	return montant !== null && Number.isFinite(montant) && montant > 0
}
