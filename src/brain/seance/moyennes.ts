import {
	cleChronoIntervalleActif,
	idSeanceDeLaCleJournee,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import type {
	DependancesSeanceService,
	EntreeJournee,
	IntervalleActif,
	MoyenneGroupe,
	Seance,
} from '../SeanceService'
import { classerReferences, cleReference } from '../utils/frequences'
import { moyenneParUnite, type SeanceMoyennable } from '../utils/moyennes'
import { totaliserFabricationSeanceMs } from '../utils/temps'
import { intervalleDeLaSeance } from './lectures'
import { aEteFabriquee } from './referencesClassees'

/**
 * La lecture des **moyennes par référence** — le temps de fabrication moyen par
 * unité de chaque référence ayant au moins une séance close (spec consolidée
 * § 1.5, l.80-81).
 *
 * **Lecture pure** au sens des cinq autres (`seance/lectures.ts`, dont le docbloc
 * porte les quatre propriétés communes) : hors de la file sérialisante, aucune
 * écriture, aucun événement, une seule lecture d'horloge par appel (KR-002), et
 * `chrono/intervalle-actif` lu **en dernier** (KR-003).
 *
 * Fichier neuf plutôt qu'une sixième lecture dans `lectures.ts` : l'hôte était
 * déjà à 789 lignes sur un bloqueur de fusion à 800 (KR-019), et c'est ce qui a
 * fait partir `sourcesPeriodeImpl` dans `seance/periode.ts` au même lot. Un
 * fichier neuf par contrat majeur, jamais un agrandissement continu.
 *
 * **Aucune arithmétique ici.** Ce fichier lit et projette ; les deux calculs qu'il
 * compose vivent dans des fichiers purs sondés par le score de mutation —
 * `totaliserFabricationSeanceMs` (`utils/temps.ts`, seule définition du temps de
 * fabrication d'une séance, KR-071) et `moyenneParUnite` (`utils/moyennes.ts`).
 * Une seconde somme écrite ici serait verte dans un service qui fait de l'I/O,
 * donc hors de tout instrument (KR-043).
 */

/** Ce qu'un balayage de `journee/` a trouvé pour UNE séance : ses cumuls versés. */
type CumulsParSeance = Map<string, number[]>

/**
 * Toutes les références portant au moins une séance **close**, chacune avec son
 * nombre de séances closes et son temps de fabrication moyen par unité.
 *
 * **Deux balayages, jamais un par séance** : `keys(PREFIXE_SEANCE)` puis
 * `keys(PREFIXE_JOURNEE)`, une fois chacun pour tout l'appel — même parade que
 * `listerSeancesImpl`, dont le N+1 serait ici multiplié par le nombre de
 * références.
 *
 * Le regroupement des journées se fait par `idSeanceDeLaCleJournee(cle)`, le
 * **dernier segment** de la clé, jamais par `cle.includes(idSeance)` : `a1`
 * ramasserait les journées de `a12` et la moyenne serait fausse sans qu'une seule
 * ligne d'erreur ne le dise (KR-012).
 *
 * Le regroupement des séances se fait par `cleReference`, la MÊME normalisation
 * que `classerReferences` et que le dédoublonnage du catalogue (KR-033) : « Vache »
 * et « vache » sont une seule référence.
 *
 * **Seules les séances closes** — `termine` ou `archive` — entrent dans l'ensemble
 * compté, `moyenneParUnite` rejouant le même filtre sur ce qu'on lui passe. Les
 * archivées **comptent** (spec consolidée § 1.5, l.85 ; CA-CAT-6) ; `nouveau`,
 * `demarre` et `pause` sont écartées, si bien qu'une référence dont aucune séance
 * n'est close ne produit **aucun groupe** — il n'y a rien à moyenner et rien à
 * compter. Le catalogue, lui, garde sa ligne : c'est `fusionnerMoyennes`
 * (`utils/moyennes.ts`) qui la rend avec `nombreSeances: 0`.
 *
 * L'ordre, la graphie affichée et le compte viennent de `classerReferences`
 * (`utils/frequences.ts`), appliqué aux seules séances closes : occurrences
 * décroissantes, puis dernier usage décroissant, puis libellé — un ordre **total**,
 * qui ne dépend jamais de l'ordre d'énumération de `keys()`. `occurrences` est donc
 * exactement le nombre de séances closes du groupe, quantité exploitable ou non :
 * la lecture compte la séance, le calcul ne la pèse pas.
 *
 * `chrono/intervalle-actif` est lu **en dernier** et passé à
 * `totaliserFabricationSeanceMs` séance par séance, via `intervalleDeLaSeance`
 * (`seance/lectures.ts`) qui vérifie qu'il vise bien celle-ci (KR-001). Une séance
 * close ne le porte jamais — mais le **supposer** ferait dépendre le total d'un
 * invariant tenu ailleurs, et c'est exactement le genre de raccourci qu'une reprise
 * (`terminé → démarré`, CA-LST-8) invaliderait en silence.
 */
export async function moyennesParReferenceImpl(
	deps: DependancesSeanceService,
): Promise<readonly MoyenneGroupe[]> {
	const { persistance, maintenant } = deps

	// UNE seule lecture d'horloge pour tout l'appel : elle sert l'écoulé de
	// l'intervalle en cours de la séance qu'il vise. Une lecture par séance ferait
	// diverger deux lignes de la même liste (KR-002).
	const instant = maintenant()

	const clesSeance = await persistance.keys(PREFIXE_SEANCE)
	const luesSeance = await Promise.all(clesSeance.map((cle) => persistance.get<Seance>(cle)))
	// Une clé énumérée dont la valeur a disparu entre `keys()` et `get()` ne compte
	// pas et ne fait pas échouer l'écran — même parade que les cinq autres lectures.
	const seances = luesSeance.filter((lue): lue is Seance => lue !== null)

	const clesJournee = await persistance.keys(PREFIXE_JOURNEE)
	const luesJournee = await Promise.all(
		clesJournee.map(async (cle) => ({
			idSeance: idSeanceDeLaCleJournee(cle),
			entree: await persistance.get<EntreeJournee>(cle),
		})),
	)

	// L'intervalle actif **en dernier**, comme dans toutes les lectures du service :
	// dans cet ordre le pire cas est un sous-comptage transitoire, dans l'ordre
	// inverse ce serait un DOUBLE comptage (KR-003).
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	const cumulsParSeance: CumulsParSeance = new Map()
	for (const { idSeance, entree } of luesJournee) {
		if (entree === null) {
			continue
		}
		const cumules = cumulsParSeance.get(idSeance)
		if (cumules === undefined) {
			cumulsParSeance.set(idSeance, [entree.dureeCumuleeMs])
		} else {
			cumules.push(entree.dureeCumuleeMs)
		}
	}

	// Les séances closes, et elles seules : c'est l'ensemble que la § 1.5 nomme
	// (« sur toutes les séances terminées de cette référence »), et c'est lui qui
	// donne l'ordre, la graphie et le compte via `classerReferences`. Le prédicat
	// est celui de CA-CAT-5 (`aEteFabriquee`), jamais une seconde liste de statuts
	// écrite ici — deux listes pour la même question finiraient par diverger.
	const closes = seances.filter((seance) => aEteFabriquee([seance.statut]))

	const moyennableParCle = new Map<string, SeanceMoyennable[]>()
	for (const seance of closes) {
		const cle = cleReference(seance.reference)
		const moyennable: SeanceMoyennable = {
			statut: seance.statut,
			quantite: seance.quantite,
			fabricationMs: totaliserFabricationSeanceMs(
				cumulsParSeance.get(seance.id) ?? [],
				intervalleDeLaSeance(actif, seance.id),
				instant,
			),
		}
		const dejaVues = moyennableParCle.get(cle)
		if (dejaVues === undefined) {
			moyennableParCle.set(cle, [moyennable])
		} else {
			dejaVues.push(moyennable)
		}
	}

	// La moyenne est calculée **par groupe** et une seule fois chacun, puis relue
	// par clé — même partage que `referencesClasseesImpl` : projeter depuis une table
	// déjà remplie évite un repli inatteignable au moment de la projection, et le
	// `?? null` restant, lui, est atteignable (un groupe sans séance exploitable).
	const moyenneParCle = new Map<string, number | null>()
	for (const [cle, groupe] of moyennableParCle) {
		moyenneParCle.set(cle, moyenneParUnite(groupe))
	}

	return classerReferences(closes).map((classee) => ({
		cle: classee.cle,
		libelle: classee.libelle,
		nombreSeances: classee.occurrences,
		moyenneParUniteMs: moyenneParCle.get(classee.cle) ?? null,
	}))
}
