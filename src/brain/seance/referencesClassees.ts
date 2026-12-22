import { PREFIXE_SEANCE } from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import type { DependancesSeanceService, Seance } from '../SeanceService'
import { classerReferences, cleReference, type ReferenceClassee } from '../utils/frequences'
import { estMontantExploitable } from '../utils/montant'

/**
 * Classement des références de séance **augmenté du fait de fabrication**
 * (CA-CAT-5).
 *
 * Fichier neuf plutôt qu'une fonction de plus dans `utils/frequences.ts` :
 * `code-knowledge.json` KR-033 nomme `referencesClassees` comme source du calcul
 * « déjà fabriqué », et `frequences.ts` reste **intouché** — l'ouvrir forcerait
 * une remesure de tout le périmètre du score de mutation pour zéro gain produit
 * (plan `catalogue-it3.plan.md` § 8, désaccord 5). Ce fichier **compose**
 * `classerReferences`, il ne l'étend pas.
 *
 * Deux niveaux, délibérément séparés :
 *  · `aEteFabriquee` et `prixDerniereClose` sont **pures** — aucune I/O, aucune
 *    horloge — et c'est ce qui les fait entrer au périmètre du score de mutation
 *    (`stryker.config.json`) ; elles portent les seules valeurs métier de ce
 *    fichier ;
 *  · `referencesClasseesImpl` est une **lecture pure** au sens des autres lectures
 *    du service (`seance/lectures.ts`) : hors de la file sérialisante, aucune
 *    écriture, aucun événement, aucune horloge — rien ici ne calcule de durée.
 *
 * L'ensemble compté est **toutes** les séances de l'appareil, tous statuts,
 * archivées comprises — même doctrine que `referencesFrequentesImpl` : une séance
 * archivée sort de la liste des séances terminées, jamais des agrégats par
 * référence (spec consolidée § 1.5, l.85).
 */

/**
 * Une référence classée, plus la réponse à la seule question que CA-CAT-5 pose au
 * catalogue : cette création a-t-elle **déjà été fabriquée** ?
 *
 * Intersection et non un type recopié : la règle de regroupement, de départage et
 * de graphie reste celle de `classerReferences`, et ce champ n'en est qu'une
 * projection supplémentaire. `cle` est la clé de jointure avec le catalogue
 * (`cleReference` du libellé d'un modèle), jamais `libelle` — la graphie affichée
 * n'est pas une identité.
 */
export type ReferenceClasseeSeance = ReferenceClassee & {
	readonly fabriquee: boolean
	/**
	 * Prix unitaire de la séance **close** la plus récente du groupe, `null`
	 * quand aucune n'en porte d'exploitable — le prix que l'amorçage du catalogue
	 * inscrit sur la ligne qu'il crée (itération 4, KR-032).
	 *
	 * Champ **dérivé**, comme `fabriquee` : il ne change ni la forme d'appel, ni
	 * le regroupement, ni l'ordre. Aucun consommateur n'a à le recalculer depuis
	 * les séances — le recalculer ailleurs ferait vivre la règle CA-FIN-3 à deux
	 * endroits, qui divergeraient.
	 */
	readonly prixDerniereClose: number | null
}

/**
 * Un groupe de séances de MÊME `cleReference` a-t-il déjà produit l'objet ?
 *
 * **Vrai si et seulement si au moins une** séance du groupe est `termine` ou
 * `archive`. `nouveau`, `demarre` et `pause` ne comptent pas : ce sont des
 * séances en cours, rien n'en est encore sorti.
 *
 * Source de la valeur, relue dans les documents d'autorité produit et jamais dans
 * le code :
 *  · `docs/Atelier - critères d'acceptance.md` CA-CAT-5 (l.118), méthode QA —
 *    « Modèle saisi à la main : Supprimer est offert. **Après clôture d'une séance
 *    à ce nom** : Supprimer a disparu, Archiver le remplace. » C'est la clôture,
 *    donc `termine`, qui fait basculer le prédicat ;
 *  · spec consolidée § 1.3 (l.53), machine à états : `Archivé` ne s'atteint que
 *    depuis `Terminé`. Une séance archivée a donc été clôturée — l'inclure n'est
 *    pas une seconde règle, c'est la même, lue sur l'état suivant.
 *
 * Compter `demarre`/`pause` avait un défenseur technique (une séance en cours à ce
 * nom rendrait la ligne « à retardement » après suppression) : **rejeté** au
 * raffinage, § 8 désaccord 3 — lecture littérale de CA-CAT-5, et le cas est déjà
 * couvert sans perte par la réactivation d'un homonyme archivé.
 *
 * Fonction **pure** : c'est ce qui permet de la sonder par le score de mutation là
 * où le service, qui fait de l'I/O, ne peut pas y entrer.
 */
export function aEteFabriquee(statuts: readonly StatutSeance[]): boolean {
	return statuts.some((statut) => statut === 'termine' || statut === 'archive')
}

/**
 * Ce qu'il faut d'une séance pour en retenir un prix — jamais la séance entière,
 * jamais un type de service : la règle ne connaît ni identifiant, ni journée, ni
 * quantité.
 */
type SeanceClassable = Pick<Seance, 'statut' | 'prixUnitaire' | 'reference' | 'creeeLe'>

/**
 * Ordre **total** des séances closes d'un même groupe : `creeeLe` décroissant,
 * puis `reference` croissante (`localeCompare('fr')`).
 *
 * `creeeLe` est un **proxy assumé** de la date de clôture, et il ne l'est que
 * pour cet amorçage-ci : `Seance` n'a pas de `termineLe` (KR-031), et l'ordre
 * *vivant* du prix se lit sur `Modele.prixMajLe`, jamais ici. Réutiliser ce proxy
 * ailleurs ferait passer une date de création pour une date de clôture.
 *
 * Le départage n'est pas décoratif : deux séances du même nom créées dans la même
 * milliseconde sont un cas réel (horloge injectée des tests, données restaurées),
 * et sans lui le prix retenu dépendrait de l'ordre d'énumération des clés,
 * c'est-à-dire du suffixe aléatoire des identifiants — vert par chance un jour,
 * rouge le lendemain.
 *
 * Deux comparaisons franches (`<` puis `>`) plutôt qu'un `!==` suivi d'un
 * ternaire, même motif que `ordreModeles.ts`/`ordreSeances.ts` : sous la seconde
 * forme, le mutant `<=` serait **équivalent** (le bloc n'est atteint que si les
 * deux instants diffèrent), donc un survivant que rien ne peut tuer dans un
 * fichier que le score de mutation sonde exprès.
 */
function comparerCloses(a: SeanceClassable, b: SeanceClassable): number {
	if (a.creeeLe < b.creeeLe) {
		// `a` est plus ancienne : elle passe APRÈS. L'ordre est antichronologique,
		// donc l'inverse de la comparaison naturelle.
		return 1
	}
	if (a.creeeLe > b.creeeLe) {
		return -1
	}
	return a.reference.localeCompare(b.reference, 'fr')
}

/**
 * Le prix unitaire de la séance **close la plus récente** d'un groupe de même
 * `cleReference` — `null` quand aucune séance du groupe n'en porte d'exploitable.
 *
 * C'est la seule valeur métier de l'amorçage du catalogue (itération 4, KR-032) :
 * la ligne créée porte ce prix-là, et un prix faux ici est un rapport unitaire
 * faux (spec consolidée § 1.5) que rien à l'écran ne pourrait démentir.
 *
 * Deux filtres, et ils se cumulent **avant** le classement — une séance écartée
 * n'engendre aucune ligne, mais elle ne masque pas non plus celles qui restent :
 *  · **close** = `termine` ou `archive`, lu par `aEteFabriquee` sur le seul statut
 *    de la séance. La règle n'est pas réécrite ici : deux listes de statuts pour
 *    la même question finiraient par diverger, et celle-ci est déjà tracée à
 *    CA-CAT-5 et à la machine à états (§ 1.3) ;
 *  · **prix exploitable** = fini et strictement positif (`estMontantExploitable`,
 *    CA-FIN-3/CA-CAT-2). `SeanceService.terminer` accepte un prix nul et `null`
 *    est l'état d'une séance jamais clôturée ; le catalogue, lui, n'en veut pas.
 *    Une séance close **sans** prix exploitable ne masque donc pas une séance
 *    close plus ancienne qui, elle, en a un — ce sont les candidates qui sont
 *    filtrées, pas le groupe.
 *
 * Fonction **pure** : c'est ce qui permet de la sonder par le score de mutation là
 * où l'amorçage, qui fait de l'I/O, ne peut pas y entrer.
 */
export function prixDerniereClose(
	groupe: readonly Pick<Seance, 'statut' | 'prixUnitaire' | 'reference' | 'creeeLe'>[],
): number | null {
	const closes = groupe.filter(
		(seance) => aEteFabriquee([seance.statut]) && estMontantExploitable(seance.prixUnitaire),
	)
	// `filter` rend un tableau neuf : le tri ne touche pas celui de l'appelant.
	const dominante = closes.sort(comparerCloses)[0]
	if (dominante === undefined) {
		return null
	}
	return dominante.prixUnitaire
}

/**
 * Toutes les références de séance de l'appareil, classées comme
 * `referencesFrequentes` les classe, chacune sachant si elle a déjà été fabriquée
 * et à quel prix elle a été close pour la dernière fois.
 *
 * **Lecture pure**, hors de la file sérialisante, exactement comme
 * `referencesFrequentesImpl` : aucune écriture, aucun événement, aucune horloge.
 * Un seul balayage de `seance/` pour tout l'appel — jamais un par référence.
 *
 * La jointure se fait par `cleReference`, la MÊME normalisation que
 * `classerReferences` et que le dédoublonnage du catalogue, jamais par
 * `includes()` sur un libellé (KR-033, même discipline que KR-012) : « vache »
 * ne doit pas rendre « vache2 » fabriquée, ni l'inverse.
 *
 * Une clé énumérée dont la valeur a disparu entre `keys()` et `get()` ne compte
 * pas et ne fait pas échouer l'écran — même parade que les quatre autres lectures.
 */
export async function referencesClasseesImpl(
	deps: DependancesSeanceService,
): Promise<readonly ReferenceClasseeSeance[]> {
	const { persistance } = deps

	const cles = await persistance.keys(PREFIXE_SEANCE)
	const lues = await Promise.all(cles.map((cle) => persistance.get<Seance>(cle)))
	// Le filtre est ici et non dans `classerReferences`, qui n'a pas à connaître
	// les aléas d'un stockage — même partage des rôles que `referencesFrequentesImpl`.
	const connues = lues.filter((lue): lue is Seance => lue !== null)

	// Un seul regroupement pour les deux projections : les séances entières, et non
	// leurs seuls statuts comme jusqu'à l'itération 3 — `prixDerniereClose` a besoin
	// du prix et de l'instant. Deux regroupements de la même liste par la même clé
	// seraient deux occasions de diverger.
	const seancesParCle = new Map<string, Seance[]>()
	for (const seance of connues) {
		const cle = cleReference(seance.reference)
		const dejaVues = seancesParCle.get(cle)
		if (dejaVues === undefined) {
			seancesParCle.set(cle, [seance])
		} else {
			dejaVues.push(seance)
		}
	}

	// Les deux projections, calculées **par groupe** et une seule fois chacun.
	// Un `Set`/une `Map` plutôt qu'un repli `?? []` au moment de la projection : ce
	// repli serait inatteignable par construction (les deux regroupements partagent
	// la même liste et la même fonction de clé), donc une branche que rien ne
	// pourrait éprouver — et un survivant que rien ne pourrait tuer dans un fichier
	// sondé. Le `?? null` du prix, lui, est atteignable : un groupe sans aucune
	// séance close n'entre pas dans la table.
	const fabriquees = new Set<string>()
	const prixParCle = new Map<string, number>()
	for (const [cle, groupe] of seancesParCle) {
		const statuts: readonly StatutSeance[] = groupe.map((seance) => seance.statut)
		if (aEteFabriquee(statuts)) {
			fabriquees.add(cle)
		}
		const prix = prixDerniereClose(groupe)
		if (prix !== null) {
			prixParCle.set(cle, prix)
		}
	}

	return classerReferences(connues).map((classee) => ({
		...classee,
		fabriquee: fabriquees.has(classee.cle),
		prixDerniereClose: prixParCle.get(classee.cle) ?? null,
	}))
}
