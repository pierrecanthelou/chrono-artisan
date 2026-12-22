import type { Creneau } from '../CreneauService'
import {
	cleChronoIntervalleActif,
	decomposerCleCreneau,
	jourDeLaCleAjustementAutre,
	PREFIXE_AJUSTEMENT_AUTRE,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import { CATEGORIE_PAR_TYPE_CRENEAU, TYPES_CRENEAU, type CategorieTemps } from '../regles'
import type {
	AjustementAutre,
	DependancesSeanceService,
	EntreeAutre,
	EntreeJournee,
	IntervalleActif,
	LecturePeriode,
} from '../SeanceService'
import type { PlageCategorisee } from '../utils/rapport'
import { cleJour, type IntervalleClos, type JourISO } from '../utils/temps'
import {
	categorieDuChrono,
	dureeAjustementLisible,
	estPlageLisible,
	parJourCroissant,
} from './lectures'

/**
 * La lecture d'une **période** — `sourcesPeriodeImpl` et les trois helpers qu'elle
 * est seule à employer.
 *
 * Fichier neuf, **split mécanique** de `seance/lectures.ts` à l'itération 5 de
 * `statistiques` : l'hôte tenait 789 lignes sur un bloqueur de fusion à 800
 * (KR-019), et la lecture des moyennes en aurait fait la sixième. Le déplacement
 * est **verbatim** — aucun comportement n'a changé, aucun test existant n'a été
 * modifié pour le prouver (`SeanceService.periode.test.ts` intact), et un seul
 * chemin d'import a bougé, celui de `SeanceService.ts`. C'est le même remède
 * mécanique que `bascules`, `demarrage`, `lectures`, `retrait`,
 * `referencesClassees` et `contrats` avant lui : un fichier neuf par contrat
 * majeur, jamais un agrandissement continu, et jamais un redécoupage
 * opportuniste du service (précédent BUG-108).
 *
 * Les deux helpers **partagés** avec les autres lectures — `parJourCroissant` et
 * `estPlageLisible` — ne sont pas recopiés ici : ils s'importent de
 * `lectures.ts`, où `fusionnerEcouleEnCours` et `cumulDuJourImpl` les emploient
 * déjà. Deux copies d'un comparateur ou d'un prédicat de lisibilité finissent
 * par diverger, et un ordre — ou une garde — qui dépendrait du chemin pris
 * donnerait deux résultats pour la même donnée.
 *
 * Les quatre propriétés communes aux lectures pures du service valent ici comme
 * ailleurs, et le docbloc de `lectures.ts` les porte : aucune écriture, aucun
 * événement ; **une seule** lecture d'horloge par appel (KR-002) ;
 * `chrono/intervalle-actif` lu **en dernier** (KR-003) ; une clé dont la valeur a
 * disparu entre `keys()` et `get()` ne compte pas.
 */

/**
 * Ce que la lecture d'une période lit d'un créneau : ses deux bornes **et son
 * type**, rien d'autre.
 *
 * `Pick` distinct de `BornesCreneau` plutôt qu'un seul type élargi qui servirait
 * aux deux : `cumulDuJour` totalise une enveloppe sans jamais la répartir, il n'a
 * donc aucun besoin du type, et lui faire demander un champ qu'il n'utilise pas
 * ferait croire à la lecture que son total dépend de la catégorie. Chacune des
 * deux lectures nomme exactement ce qu'elle lit. `jour` n'y figure pas non plus —
 * il vit dans la clé (`creneau/<jour>/<id>`), et c'est `decomposerCleCreneau` qui
 * l'en ressort.
 *
 * `import type` **seul**, comme `BornesCreneau` : le type est effacé au build, il
 * n'existe donc aucune arête d'exécution `SeanceService → CreneauService`. Les
 * deux services ne se connaissent pas, ils partagent un espace de clés. La
 * projection d'un type de créneau vers une catégorie de temps passe par
 * `CATEGORIE_PAR_TYPE_CRENEAU` (`regles.ts`), registre épinglé valeur par valeur
 * par la table dorée — jamais par une table écrite ici.
 */
type CreneauCategorisable = Pick<Creneau, 'heureDebut' | 'heureFin' | 'type'>

/**
 * Les sources d'un jour **en cours de constitution** — la seule structure mutable
 * de ce fichier, et elle ne sort jamais de `sourcesPeriodeImpl`.
 *
 * Les trois espaces de clés sont énumérés séparément et se rejoignent par le jour :
 * un accumulateur par jour est ce qui permet **un seul** balayage par espace, là où
 * lire période-par-jour en demanderait trois par jour — vingt et un pour une
 * semaine.
 *
 * Structurellement identique à `SourcesJourVentilables`, à la mutabilité près :
 * c'est ce qui permet de le rendre tel quel, sans copie ni re-projection. Un type
 * de sortie recopié à la main divergerait au premier champ ajouté à l'un des deux.
 */
type BrouillonJour = {
	readonly jour: JourISO
	readonly cumulesFabricationMs: number[]
	readonly autresClos: IntervalleClos[]
	readonly plages: PlageCategorisee[]
	autreImposeMs: number | null
	intervalleEnCours: { readonly debut: number; readonly categorie: CategorieTemps } | null
}

/**
 * L'accumulateur de ce jour, créé à vide s'il n'existe pas encore.
 *
 * Créer à la demande, et non poser d'avance un accumulateur par jour de la
 * période : c'est ce qui tient « un élément par jour portant au moins une source »
 * sans qu'aucun filtre ne l'écrive, et c'est aussi ce qui dispense d'énumérer les
 * jours entre les deux bornes — une arithmétique de calendrier de plus, qui vivrait
 * hors du périmètre du score de mutation (KR-043).
 */
function sourcesDuJour(brouillons: Map<JourISO, BrouillonJour>, jour: JourISO): BrouillonJour {
	const existant = brouillons.get(jour)
	if (existant !== undefined) {
		return existant
	}
	const neuf: BrouillonJour = {
		jour,
		cumulesFabricationMs: [],
		autresClos: [],
		plages: [],
		autreImposeMs: null,
		intervalleEnCours: null,
	}
	brouillons.set(jour, neuf)
	return neuf
}

/**
 * Ce jour tombe-t-il dans la période, **bornes incluses** ?
 *
 * `<=` sur la borne de fin, jamais `<` : « bornes incluses » est le contrat de
 * `BornesPeriode` (`brain/utils/periodes.ts`), et un filtre strict perdrait le
 * dimanche entier — la moitié d'un week-end de marché.
 *
 * Comparaison lexicographique, comme `dernierJourDe` et `parJourCroissant` : c'est
 * ce que garantit la forme `AAAA-MM-JJ` de `cleJour`, année complétée sur quatre
 * chiffres. C'est aussi la **précondition** de `sourcesPeriode` — ses deux bornes
 * viennent de `bornesSemaine`, qui les construit avec `cleJour`. La grammaire du
 * jour vit dans `persistenceKeys.ts` et n'est pas relue ici : une seconde
 * expression régulière écrite dans ce fichier serait une seconde grammaire, qui
 * divergerait de la première au premier changement.
 *
 * Une période dont la fin précède le début ne retient aucun jour et ne lève pas :
 * elle n'est pas une entrée corrompue, elle est vide.
 */
function estDansBornes(jour: JourISO, debut: JourISO, fin: JourISO): boolean {
	return jour >= debut && jour <= fin
}

/**
 * Les sources de temps de la période, **un élément par jour portant au moins une
 * source lisible**, du plus ancien au plus récent — ce que le rapport de période
 * ventile (CA-STA-5).
 *
 * Ce que cette fonction fait, et rien de plus : elle **lit** et elle **projette**.
 * Aucune arithmétique de durée n'a lieu ici — ni total, ni ventilation, ni part.
 * Le calcul vit dans `brain/utils/rapport.ts` et `brain/utils/temps.ts`, fichiers
 * purs sondés par le score de mutation, là où ce service, qui fait de l'I/O, ne
 * peut pas l'être (KR-071 : une seconde définition du temps d'un jour serait verte
 * dans son propre fichier sans qu'un seul test rougisse).
 *
 * **Un seul balayage par espace de clés**, jamais un par jour : `journee/`,
 * `autre/`, `creneau/` et `ajustement-autre/` sont énumérés une fois chacun, puis
 * les entrées se rangent par jour dans un accumulateur. Sept jours × quatre
 * énumérations serait le même défaut que le N+1 de `listerSeances` (KR-012), à
 * l'échelle d'une période.
 *
 * La quatrième énumération **crée le jour absent** (KR-074) : une journée que seul
 * un ajustement « Autre » porte — aucune séance, aucun créneau, aucun « Autre »
 * chronométré — sortirait sinon des trois autres balayages et disparaîtrait du
 * rapport, sans erreur (CA-AUT-2, second cas de QA). C'est le seul espace de clés
 * dont l'absence ne se verrait nulle part ailleurs.
 *
 * **Le jour de chaque entrée vient de l'entrée elle-même**, jamais d'un parseur de
 * clé écrit ici (plan `statistiques-it2`, désaccord nº 4) : `journee/` le porte
 * dans sa valeur (`EntreeJournee.jour`), `autre/` le dérive de sa borne de début
 * par `cleJour` — exactement la fonction qui a construit sa clé —, et `creneau/`,
 * dont la valeur persistée ne le porte pas, le fait ressortir par
 * `decomposerCleCreneau`, l'inverse déjà écrit de `cleCreneau`. Une clé étrangère
 * y rend `null` : l'entrée est écartée, la référence pendante exposée et non
 * réparée.
 *
 * **`chrono/intervalle-actif` lu en dernier**, après les trois espaces déjà
 * versés, et c'est la même raison qu'ailleurs dans ce fichier : ces lectures ne
 * passent pas par la file sérialisante, donc une pause peut résoudre au milieu.
 * Dans cet ordre le pire cas est un sous-comptage transitoire ; dans l'ordre
 * inverse ce serait un DOUBLE comptage — le défaut de KR-003, affiché au lieu
 * d'être écrit. L'intervalle est rangé sous le jour de son **début** (même règle
 * que `cleJour`, `cumulerIntervalle` et `totaliserJourMs`), et il **crée** ce jour
 * s'il n'en existait pas : une séance démarrée ce matin et jamais mise en pause
 * n'a encore aucune entrée versée, et son temps doit quand même compter dans la
 * semaine.
 *
 * **Une seule lecture d'horloge pour tout l'appel**, rendue dans `instant` : c'est
 * elle qui sert l'écoulé de l'intervalle en cours, et c'est elle que l'appelant
 * repassera au calcul. Deux lectures — une ici, une dans l'écran — pourraient
 * tomber de part et d'autre de minuit, et la ventilation cesserait de porter sur
 * les mêmes millisecondes que le total (KR-002).
 *
 * **Aucun filtre de statut** : `seance/` n'est jamais lu, donc les séances
 * **archivées comptent** dans le rapport — par construction, et non par un filtre
 * qu'il faudrait penser à ne pas écrire (spec consolidée § 1.5, l.85 ; même
 * doctrine que `cumulDuJour`). `vacances/` n'est jamais lu non plus : une période
 * de vacances est un marqueur, pas une enveloppe, et elle n'explique que les creux
 * (doc de critères § 14 point 14, cas 7).
 *
 * **Deux corruptions sont traitées comme une entrée disparue** — écartées, jamais
 * levées, la journée se totalisant sur ce qui reste : une plage dont l'heure ne se
 * lit pas (`estPlageLisible`, dont le docbloc porte le coût assumé de ce choix) et
 * un type de créneau absent du registre. La seconde ne pourrait pas être laissée
 * au calcul sans conséquence : une plage rangée sous une catégorie inconnue
 * entrerait quand même dans l'enveloppe du jour et sortirait de la somme des
 * lignes, faisant tomber CA-STA-5 d'un montant plausible. Écartée ici, elle ne
 * compte dans aucun des deux — le total et ses lignes restent le même nombre.
 */
export async function sourcesPeriodeImpl(
	deps: DependancesSeanceService,
	debut: JourISO,
	fin: JourISO,
): Promise<LecturePeriode> {
	const { persistance, maintenant } = deps

	const instant = maintenant()

	const [clesJournee, clesAutre, clesCreneau, clesAjustement] = await Promise.all([
		persistance.keys(PREFIXE_JOURNEE),
		persistance.keys(PREFIXE_AUTRE),
		persistance.keys(PREFIXE_CRENEAU),
		persistance.keys(PREFIXE_AJUSTEMENT_AUTRE),
	])
	const [luesJournee, luesAutre, luesCreneau, luesAjustement] = await Promise.all([
		Promise.all(clesJournee.map((cle) => persistance.get<EntreeJournee>(cle))),
		Promise.all(clesAutre.map((cle) => persistance.get<EntreeAutre>(cle))),
		Promise.all(
			clesCreneau.map(async (cle) => ({
				// Le jour sort de la CLÉ, seule à le porter pour un créneau, et par
				// l'inverse déjà écrit de `cleCreneau` — jamais par un découpage
				// improvisé ici (KR-012).
				jour: decomposerCleCreneau(cle)?.jour ?? null,
				creneau: await persistance.get<CreneauCategorisable>(cle),
			})),
		),
		Promise.all(
			clesAjustement.map(async (cle) => ({
				// Même règle : le jour d'un ajustement vit dans sa clé, et se relit par
				// l'inverse déjà écrit de `cleAjustementAutre`.
				jour: jourDeLaCleAjustementAutre(cle),
				ajustement: await persistance.get<AjustementAutre>(cle),
			})),
		),
	])

	const brouillons = new Map<JourISO, BrouillonJour>()

	for (const lue of luesJournee) {
		// Une clé énumérée dont la valeur a disparu entre `keys()` et `get()` ne
		// compte pas et ne fait pas échouer l'écran — même parade que `cumulDuJour`
		// et `listerSeances`, sur les trois espaces de clés.
		if (lue !== null && estDansBornes(lue.jour, debut, fin)) {
			sourcesDuJour(brouillons, lue.jour).cumulesFabricationMs.push(lue.dureeCumuleeMs)
		}
	}

	for (const lue of luesAutre) {
		if (lue === null) {
			continue
		}
		// Le jour du DÉBUT, comme `fermerAutre` quand elle a construit la clé : une
		// entrée à cheval sur minuit appartient à son jour de début (doc de critères
		// § 14, point ouvert nº 4, tranché). Le relire par la même fonction que
		// l'écriture est ce qui interdit aux deux de diverger.
		const jour = cleJour(lue.debut)
		if (estDansBornes(jour, debut, fin)) {
			sourcesDuJour(brouillons, jour).autresClos.push({ debut: lue.debut, fin: lue.fin })
		}
	}

	for (const { jour, creneau } of luesCreneau) {
		if (jour === null || creneau === null || !estDansBornes(jour, debut, fin)) {
			continue
		}
		if (!TYPES_CRENEAU.includes(creneau.type)) {
			// Type absent du registre : de la donnée corrompue sur l'appareil, écartée
			// comme une plage illisible. La laisser passer donnerait
			// `CATEGORIE_PAR_TYPE_CRENEAU[type] === undefined`, donc une plage comptée
			// dans l'enveloppe du jour et absente de la somme des lignes.
			continue
		}
		const plage: PlageCategorisee = {
			debut: creneau.heureDebut,
			fin: creneau.heureFin,
			categorie: CATEGORIE_PAR_TYPE_CRENEAU[creneau.type],
		}
		if (estPlageLisible(plage)) {
			sourcesDuJour(brouillons, jour).plages.push(plage)
		}
	}

	for (const { jour, ajustement } of luesAjustement) {
		if (jour === null) {
			// Clé étrangère sous ce préfixe : référence pendante exposée, entrée
			// écartée, jamais un jour deviné.
			continue
		}
		if (!estDansBornes(jour, debut, fin)) {
			continue
		}
		// **Le jour est CRÉÉ s'il n'existe pas** (KR-074), et c'est tout l'objet de
		// cette quatrième énumération : une journée sans séance, sans créneau et sans
		// « Autre » chronométré, ne portant que l'ajustement, n'apparaîtrait dans
		// aucun des trois autres balayages — elle disparaîtrait du rapport sans une
		// ligne d'erreur (CA-AUT-2, second cas de QA du 2026-09-02).
		//
		// Une valeur corrompue est écartée comme une plage illisible : le jour reste
		// dans la période, sur son temps mesuré. C'est `dureeAjustementLisible` qui
		// tranche, la même garde qu'à l'Accueil — deux définitions de « lisible »
		// donneraient deux totaux pour la même donnée.
		sourcesDuJour(brouillons, jour).autreImposeMs = dureeAjustementLisible(ajustement)
	}

	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	if (actif !== null) {
		const jour = cleJour(actif.debut)
		if (estDansBornes(jour, debut, fin)) {
			sourcesDuJour(brouillons, jour).intervalleEnCours = {
				debut: actif.debut,
				// La cible décide de la catégorie, et rien d'autre : un chronomètre qui
				// vise une séance verse en fabrication, « Autre » verse en « Autre »
				// (spec consolidée § 1.4, l.68 — les deux sont du temps de travail).
				// La projection vit dans `lectures.ts`, à la frontière de persistance,
				// et s'importe plutôt que de se recopier : `cumulDuJour` pose la même
				// question depuis l'itération 1 de `autre`. `rapport.ts`, lui, n'a
				// jamais à connaître `CibleChrono`.
				categorie: categorieDuChrono(actif.cible),
			}
		}
	}

	// Tri sur le jour, jamais sur l'ordre d'insertion de la `Map` : celui-ci
	// dépendrait de l'ordre d'énumération de `keys()`, qui n'est pas un contrat, et
	// de quel espace de clés a nommé le jour en premier.
	return { instant, jours: [...brouillons.values()].sort(parJourCroissant) }
}
