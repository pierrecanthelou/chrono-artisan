import type { Modele } from '../ModeleService'
import type { ReferenceClasseeSeance } from '../seance/referencesClassees'
import { cleReference } from '../utils/frequences'

/**
 * Ce fichier portait **deux canaux de propositions** distincts. Le premier —
 * `composerRaccourcis`, l'**intersection** stricte du catalogue actif et du
 * classement de fréquence, qui alimentait les rangées de pastilles de l'Accueil
 * et de Nouvelle séance — a été RETIRÉ le 2026-08-28 : l'utilisatrice a demandé
 * le retrait des deux rangées, et une fonction pure à zéro appelant est une
 * dette, pas une réserve. Elle reste lisible dans l'historique.
 *
 * Il ne reste donc que la **saisie assistée** (Accueil et Nouvelle séance,
 * CA-CAT-4) — `composerCandidats` puis `resserrerParSaisie`, **union** ordonnée :
 * une création cataloguée mais jamais fabriquée est proposée, en queue.
 *
 * Conséquence à écrire pour le score de mutation : la base de mutants de ce
 * fichier RÉTRÉCIT de ce retrait. Ce n'est pas une perte de couverture — c'est du
 * code parti. Le garde-fou « aucun fichier ne recule » se lit sur le SCORE, pas
 * sur le compte de mutants, et la revue doit porter les deux.
 */

/**
 * Le **vivier** de la saisie assistée : toutes les créations du catalogue actif
 * qu'un écran a le droit de proposer, dans l'ordre où il doit les proposer, et
 * **sans aucune troncature** (itération 9 : CA-CAT-4, moitié « saisie assistée »).
 *
 * Union ordonnée, en deux temps :
 *
 *  1. les créations **classées** présentes au catalogue, dans l'ordre de
 *     `classees` (fréquence décroissante, `classerReferences`) ;
 *  2. **puis** le reste du catalogue actif, dans l'ordre reçu de `lister()`
 *     (`prixMajLe` décroissant, départagé par libellé).
 *
 * Ce qui la séparait de `composerRaccourcis` (retirée le 2026-08-28) et
 * pourquoi les deux ont coexisté :
 *
 *  · **Une création jamais fabriquée entre ici**, en queue. CA-CAT-4 parle d'une
 *    « création **cataloguée** », sans condition de fabrication : l’artisane vient de
 *    cataloguer une création, elle en tape le nom exact, elle doit la voir. Le
 *    canal raccourcis, lui, gardait l'intersection stricte — c'est par là que les
 *    deux divergeaient (`catalogue-it9.plan.md` § 8 désaccord 1).
 *
 *  · **Aucun plafond.** Le plafond d'affichage est une décision d'écran
 *    (`LIMITE_PROPOSITIONS`, une par écran) et il ne
 *    s'applique qu'**après** le filtre de saisie — il vit donc dans
 *    `resserrerParSaisie`, en un seul site, jamais ici.
 *
 *  · **Jointure par `cleReference`**, comme le faisait `composerRaccourcis` :
 *    `Map.get` sur une clé, jamais un `includes()` (KR-012, KR-030). Un
 *    historique écrit « VACHE » rejoint « Vache » et **pas** « Vache 2 » — sans
 *    quoi la création la plus fréquente déciderait de la place de ses homonymes.
 *
 *  · **La graphie rendue est celle du catalogue** (`Modele.libelle`), jamais
 *    celle de la séance : c'est le catalogue qui décide *quelles* créations sont
 *    proposées, donc aussi de leur orthographe.
 *
 * Chaque libellé n'est rendu **qu'une fois** : la première passe retire du
 * catalogue indexé la clé qu'elle vient de servir, et la seconde ne rend que ce
 * qui reste. Aucune garde de doublon n'est écrite en plus — ce serait une branche
 * que rien ne pourrait éprouver, donc un survivant increvable dans un fichier que
 * le score de mutation sonde exprès (même motif que l'absence de dédoublonnage
 * sur `classees` ci-dessus).
 */
export function composerCandidats(
	catalogueActif: readonly Pick<Modele, 'libelle'>[],
	classees: readonly Pick<ReferenceClasseeSeance, 'cle'>[],
): readonly string[] {
	// Table bâtie ici, et non partagée : elle l'était autrefois avec
	// `composerRaccourcis`, qu'il fallait garder inchangée au caractère près
	// (§ 8 désaccord 7). Cette fonction a été retirée le 2026-08-28, la table
	// n'a donc plus qu'un propriétaire.
	const libelleParCle = new Map(
		catalogueActif.map((modele): [string, string] => [
			cleReference(modele.libelle),
			modele.libelle,
		]),
	)

	const retenus: string[] = []
	for (const classee of classees) {
		const libelleCatalogue = libelleParCle.get(classee.cle)
		if (libelleCatalogue !== undefined) {
			retenus.push(libelleCatalogue)
			// Servie : elle ne repassera pas dans la queue. Retirer la clé est ce qui
			// rend l'unicité structurelle plutôt que gardée.
			libelleParCle.delete(classee.cle)
		}
	}

	// Le reste du catalogue actif, dans l'ordre d'insertion de la table, qui est
	// celui de `lister()` — une suppression dans une `Map` ne déplace pas ce qui
	// reste.
	retenus.push(...libelleParCle.values())

	return retenus
}

/**
 * Le **filtre d'affichage** de la saisie assistée : ce que la rangée montre
 * réellement pour une saisie donnée, au plus `limite` propositions (itération 9 :
 * CA-CAT-4, moitié « saisie assistée »).
 *
 * Source de la règle, relue dans le document d'autorité produit et jamais dans le
 * code : `docs/Atelier - critères d'acceptance.md` CA-CAT-4 (l.118), méthode de
 * QA — « taper les premières lettres d'une création cataloguée **resserre** les
 * propositions à celles qui **contiennent** la saisie, casse ignorée ; une saisie
 * sans correspondance n'en laisse aucune et reste librement validable ».
 *
 * Trois règles, et aucune n'est décorative :
 *
 *  · **Sous-chaîne, pas préfixe.** « contiennent la saisie » se lit strictement :
 *    « bascule » retient « Ourson à bascule ». Un `startsWith` satisferait
 *    l'exemple du critère (« les premières lettres ») et pas le critère.
 *
 *  · **Normalisation par `cleReference`** des deux côtés — `trim()` puis
 *    `toLocaleLowerCase('fr')`, et rien d'autre : ni `normalize()`, ni dépliage
 *    d'accents. « poupée » et « poupee » restent deux créations distinctes, comme
 *    partout ailleurs dans ce produit ; confondre les deux ici en ferait la seule
 *    surface où « Vache » et « vache » ne suivraient pas la même règle.
 *
 *  · **Troncature APRÈS le filtre, et un seul site de troncature.** `slice` est
 *    appliqué dans **tous** les cas, saisie vide comprise : la rangée montre au
 *    plus `limite` propositions à l'ouverture comme à la frappe. Tronquer avant
 *    le filtre rendrait une rangée à moitié vide alors que le vivier porte assez
 *    de correspondances ; poser un second `slice` dans l'écran ferait vivre la
 *    règle à deux endroits, dont un hors du périmètre du score de mutation
 *    (KR-043). `Math.max(0, limite)` traite une limite négative comme zéro, comme
 *    l'ancienne `composerRaccourcis` : `slice(0, -2)` amputerait la fin au lieu
 *    de ne rien rendre.
 *
 * **Aucune branche pour la saisie vide.** Une clé vide est contenue par toute
 * chaîne (`'abc'.includes('') === true`), donc le filtre y est l'identité : le
 * `if (saisie vide)` qu'on écrirait par réflexe serait inatteignable dans ses
 * conséquences, donc un mutant équivalent — increvable, dans un fichier sondé
 * exprès. La saisie vide rend les `limite` premiers du vivier **par construction**,
 * pas par un cas particulier.
 *
 * **Rend une liste vide** quand rien ne correspond, et c'est un état d'écran à
 * part entière, pas une erreur : l'appelant montre un message dans une rangée qui
 * ne quitte pas le DOM, et le champ reste librement validable.
 */
export function resserrerParSaisie(
	vivier: readonly string[],
	saisie: string,
	limite: number,
): readonly string[] {
	const cleSaisie = cleReference(saisie)
	const correspondants = vivier.filter((libelle) => cleReference(libelle).includes(cleSaisie))

	return correspondants.slice(0, Math.max(0, limite))
}
