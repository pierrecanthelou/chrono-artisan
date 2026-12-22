import type { MoyenneGroupe, MoyenneReference, Seance } from '../seance/contrats'
import { aEteFabriquee } from '../seance/referencesClassees'
import { cleReference } from './frequences'

/**
 * Temps de fabrication **moyen par unité** d'une référence, et sa jointure au
 * catalogue.
 *
 * Source, mot pour mot, `project/uploads/specifications-consolidees-app-artisan
 * (1).md` § 1.5 « Calculs et rapports », l.80-81 :
 *
 *   « **Moyennes par référence :**
 *     Pour chaque référence, temps de fabrication moyen par unité = moyenne de
 *     (temps de fabrication ÷ quantité) sur toutes les séances terminées de cette
 *     référence »
 *
 * Lire la formule dans cet ordre-là n'est pas un détail : c'est **la moyenne des
 * rapports**, `moyenne(fab_i ÷ q_i)`, et jamais le rapport des sommes,
 * `Σfab ÷ Σq`. Les deux coïncident quand toutes les quantités sont égales — donc
 * une fixture à quantités égales rend les deux formules vertes, et c'est ce qui
 * fait qu'un test de forme ne verrait pas l'erreur (plan d'itération § 8,
 * désaccord nº 7).
 *
 * Fonctions **pures** : aucune horloge (KR-002), aucun accès au stockage, aucune
 * clé de persistance, aucun type de service — `fabricationMs` arrive **déjà
 * totalisé** par `totaliserFabricationSeanceMs` (`brain/utils/temps.ts`), qui
 * reste la seule définition du temps de fabrication d'une séance (KR-071). Ce
 * fichier entre donc dans `stryker.config.json → mutate` au même commit que sa
 * création (KR-043) : un calcul né dans un hook ou un composant resterait hors du
 * score de mutation indéfiniment.
 *
 * Les deux imports de valeur sont **délibérés** et ne recopient aucune règle :
 *  · `cleReference` (`utils/frequences.ts`) est la normalisation de jointure du
 *    dépôt, celle du classement des références et du dédoublonnage du catalogue.
 *    Joindre par libellé brut, ou par `includes()`, ferait rendre « vache2 » sous
 *    « vache » (KR-033, même discipline que KR-012) ;
 *  · `aEteFabriquee` (`seance/referencesClassees.ts`) est la définition **déjà
 *    écrite** de « close » — `termine` ou `archive` —, tracée à CA-CAT-5 et à la
 *    machine à états de la spec consolidée § 1.3. Fonction pure, elle aussi dans
 *    le périmètre muté ; la réécrire ici ferait vivre deux listes de statuts pour
 *    la même question, qui divergeraient au premier état ajouté. L'import ne vise
 *    que la moitié pure de ce fichier-là, celle que son propre docbloc sépare de
 *    la lecture qui fait de l'I/O.
 */

/**
 * Ce qu'il faut d'une séance pour peser dans une moyenne : son statut, sa quantité
 * et son temps de fabrication **déjà totalisé**.
 *
 * Jamais la séance entière, jamais un type de service : la règle ne connaît ni
 * identifiant, ni journée, ni prix. `fabricationMs` n'est pas un champ de `Seance`
 * — c'est ce que la lecture a calculé pour elle, intervalle en cours compris s'il
 * la visait.
 */
export type SeanceMoyennable = Pick<Seance, 'statut' | 'quantite'> & {
	readonly fabricationMs: number
}

/**
 * Le temps de fabrication moyen par unité d'un groupe de séances de **même
 * référence**, en millisecondes — `null` quand aucune n'est exploitable.
 *
 * **La moyenne des rapports**, jamais le rapport des sommes : deux séances closes
 * à `(60 min, 1 unité)` et `(90 min, 3 unités)` rendent `moyenne(60, 30) = 45 min`,
 * et non `150 ÷ 4 = 37,5 min`.
 *
 * Deux filtres, et un non-filtre — chacun est une décision, pas un effet de bord :
 *
 *  · **close** = `termine` ou `archive` (`aEteFabriquee`). `nouveau`, `demarre` et
 *    `pause` sont écartées : la § 1.5 dit « sur toutes les séances terminées », et
 *    une séance en cours n'a pas fini de coûter du temps. Les **archivées comptent**
 *    (spec consolidée § 1.5, l.85 ; CA-CAT-6) — une séance archivée sort de la
 *    liste des séances terminées, jamais des agrégats par référence ;
 *
 *  · **quantité exploitable** = finie et strictement positive. Une quantité `null`,
 *    nulle, négative ou non finie ne contribue **pas** à la moyenne — c'est la
 *    division par la quantité qui a un cas à zéro, et il se **décide** ici plutôt
 *    que de se découvrir en production sous la forme d'un `Infinity` ou d'un `NaN`
 *    affiché tel quel. Même arbitrage que `tauxHoraireParObjet`. La séance écartée
 *    reste comptée dans `nombreSeances` (`MoyenneGroupe`) : la lecture la compte,
 *    ce calcul ne la pèse pas ;
 *
 *  · **`fabricationMs` n'est PAS un filtre.** Une séance close à `0 ms` a un
 *    rapport parfaitement défini, `0`, et elle entre dans la moyenne : l'exclure
 *    inventerait un filtre que la § 1.5 n'écrit nulle part (plan d'itération § 8,
 *    désaccord nº 5, rejeté sur ce point). Une durée négative n'est pas clippée non
 *    plus — même doctrine que `dureeEcoulee`, dont le docbloc refuse le
 *    `Math.max(0, …)` qui transformerait le symptôme en silence.
 *
 * `null` et non `0` quand rien n'est retenu : `0` est une durée **mesurée**, pas
 * une absence, et l'écran doit pouvoir afficher « — » plutôt qu'un « 0 h 00 » qui
 * se lirait comme une performance.
 */
export function moyenneParUnite(groupe: readonly SeanceMoyennable[]): number | null {
	const rapports: number[] = []
	for (const seance of groupe) {
		if (!aEteFabriquee([seance.statut])) {
			continue
		}
		const quantite = seance.quantite
		if (quantite === null || !Number.isFinite(quantite) || quantite <= 0) {
			continue
		}
		rapports.push(seance.fabricationMs / quantite)
	}
	if (rapports.length === 0) {
		return null
	}
	return rapports.reduce((total, rapport) => total + rapport, 0) / rapports.length
}

/**
 * La part d'une valeur dans un maximum, en pourcentage **non arrondi** — 0 à 100.
 *
 * L'arrondi appartient à l'écran qui affiche, comme pour `pourcentageDuSmic` :
 * arrondir ici perdrait la précision pour tous les appelants au profit d'un seul
 * format.
 *
 * `0` est une valeur **décidée**, pas un calcul, dans les cas où le rapport n'a pas
 * de sens : valeur absente (`null`), valeur **négative**, maximum nul ou négatif
 * (division par zéro, ou échelle inversée), et l'une ou l'autre non finie. Rendre
 * `Infinity`, `NaN` ou un pourcentage négatif ferait dessiner une jauge de largeur
 * `Infinity%`, `NaN%` ou `-50%` — le défaut, pas sa signalisation. Le cas négatif
 * est le pire des trois : `width: -50%` est une déclaration que le CSSOM **rejette**,
 * si bien que la piste retombe sur `width: auto` et que la référence la plus anormale
 * dessine la barre la plus **pleine**.
 *
 * Ce plancher porte sur une **échelle d'affichage**, jamais sur une durée : la
 * moyenne garde son signe (`moyenneParUnite` ne clippe rien, doctrine de
 * `dureeEcoulee`) et reste lue en toutes lettres à côté de la jauge. Effacer le
 * symptôme serait de le clipper là-bas ; ici, c'est refuser de le dessiner à
 * l'envers.
 *
 * L'échelle est **relative au maximum de la liste rendue** : c'est une décision de
 * design du 2026-09-01 (plan d'itération § 4 bis), pas une valeur métier — la spec
 * produit ne dessine aucune jauge, et le `435` codé en dur du prototype est une
 * donnée factice (KR-051).
 */
export function partRelative(valeurMs: number | null, maxMs: number): number {
	if (valeurMs === null || !Number.isFinite(valeurMs) || !Number.isFinite(maxMs) || maxMs <= 0) {
		return 0
	}
	// Le plancher est un `Math.max` et NON une garde `valeurMs < 0` en tête : sous
	// cette seconde forme, le mutant `<=` est ÉQUIVALENT — à zéro, garder ou écarter
	// la valeur rend `0` dans les deux cas — donc un survivant qu'aucun test ne peut
	// tuer, dans un fichier sondé exprès. Même geste que le comparateur
	// d'`ordreSeances.ts`. Ici `Math.min` rendrait `-50`, et le test le voit.
	return Math.max(0, (valeurMs / maxMs) * 100)
}

/** Une ligne fusionnée avant que sa jauge ne soit calculée — interne. */
type LigneFusionnee = MoyenneGroupe & { readonly idModele: string | null }

/**
 * Le catalogue et les groupes de séances, **joints par `cle`** — une ligne par
 * modèle, puis une par référence orpheline.
 *
 * Jointure **externe** : toute entrée de `modeles` est rendue, avec ou sans séance
 * close. Un modèle sans groupe rend `nombreSeances: 0` et `moyenneParUniteMs: null`
 * — « pas encore de séance terminée » est un état nominal du catalogue, pas un vide
 * (plan d'itération § 8, désaccord nº 1 : l'état vide de la variante « séances
 * closes seulement » mentait à l’artisane qui venait de créer une référence).
 *
 * Les groupes qu'aucun modèle ne réclame — les **orphelines** — viennent
 * **ensuite**, dans l'ordre de `groupes`, avec `idModele: null`. Elles ne sont ni
 * masquées ni réparées : une séance close dont le modèle a été supprimé garde son
 * temps, et une référence pendante se voit (CLAUDE.md § Architecture).
 *
 * La clé de jointure est `cleReference(modele.libelle)`, **jamais** le libellé brut
 * ni un `includes()` (KR-033) : « Vache » et « vache » sont la même référence, et
 * « vache » ne doit pas réclamer les séances de « vache2 ». Les accents, eux, ne
 * sont pas dépliés — « poupée » et « poupee » restent deux références distinctes,
 * parce que ce sont deux mots que l’artisane a écrits différemment (docbloc de
 * `cleReference`).
 *
 * Le `libelle` rendu est celui du **catalogue** quand le modèle existe, celui du
 * groupe sinon : la graphie de référence est celle que l’artisane a inscrite au
 * catalogue, pas celle qu'elle a tapée en démarrant une séance.
 *
 * `pourcentageJauge` se calcule sur le maximum des moyennes **de la liste rendue** —
 * donc sur les orphelines comme sur les modèles. Un maximum nul ou négatif rend `0`
 * partout, par `partRelative`.
 */
export function fusionnerMoyennes(
	modeles: readonly { readonly id: string; readonly libelle: string }[],
	groupes: readonly MoyenneGroupe[],
): readonly MoyenneReference[] {
	const parCle = new Map<string, MoyenneGroupe>()
	for (const groupe of groupes) {
		// Sans garde de doublon : `moyennesParReference` regroupe déjà par `cle`, donc
		// une seconde entrée de même clé est impossible par construction. Un `if` qui
		// la traiterait serait une branche que rien ne pourrait éprouver — donc un
		// survivant increvable dans un fichier que le score de mutation sonde exprès
		// (même motif que le repli `?? []` refusé dans `referencesClasseesImpl`).
		parCle.set(groupe.cle, groupe)
	}

	const clesCatalogue = new Set(modeles.map((modele) => cleReference(modele.libelle)))

	const lignes: LigneFusionnee[] = [
		...modeles.map((modele): LigneFusionnee => {
			const cle = cleReference(modele.libelle)
			const groupe = parCle.get(cle)
			return {
				cle,
				// La graphie du catalogue, jamais celle de la séance : c'est le catalogue
				// qui nomme la création.
				libelle: modele.libelle,
				nombreSeances: groupe?.nombreSeances ?? 0,
				moyenneParUniteMs: groupe?.moyenneParUniteMs ?? null,
				idModele: modele.id,
			}
		}),
		...groupes
			.filter((groupe) => !clesCatalogue.has(groupe.cle))
			.map((groupe): LigneFusionnee => ({ ...groupe, idModele: null })),
	]

	// Le maximum se prend sur la liste **déjà constituée**, orphelines comprises :
	// une échelle calculée sur les seuls modèles ferait dépasser 100 % une orpheline
	// plus longue que tout le catalogue. `?? 0` neutralise les moyennes absentes sans
	// jamais abaisser le maximum, et le plancher `0` tient le cas « aucune moyenne
	// rendue ».
	const maxMs = lignes.reduce((max, ligne) => Math.max(max, ligne.moyenneParUniteMs ?? 0), 0)

	return lignes.map((ligne) => ({
		...ligne,
		pourcentageJauge: partRelative(ligne.moyenneParUniteMs, maxMs),
	}))
}
