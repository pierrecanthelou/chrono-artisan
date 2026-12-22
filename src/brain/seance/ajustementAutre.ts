import {
	cleAjustementAutre,
	cleChronoIntervalleActif,
	decomposerCleCreneau,
	jourDeLaCleAjustementAutre,
	PREFIXE_AJUSTEMENT_AUTRE,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import type {
	AjustementAutre,
	DependancesSeanceService,
	EntreeAutre,
	EntreeJournee,
	IntervalleActif,
	JourneeAutre,
	ResultatAjustementAutre,
} from '../SeanceService'
import { estDureeRepresentableEnHHMM } from '../utils/heures'
import { autreDuJourMs, cleJour, type IntervalleClos, type JourISO } from '../utils/temps'

import { autreTourneCeJour, dureeAjustementLisible, parJourCroissant } from './lectures'

/**
 * L'**ajustement** du temps « Autre » d'une journée — sa pose, son retrait, et la
 * lecture des journées qui le portent (doc de critères § 3 bis, CA-AUT-1 à
 * CA-AUT-6).
 *
 * Fichier neuf, **septième split mécanique** du même contrat après `bascules`,
 * `demarrage`, `lectures`, `retrait`, `referencesClassees`, `contrats` et
 * `periode` : `SeanceService.ts` tenait 760 lignes sur un bloqueur de fusion à 800
 * (KR-015 / KR-019), et les deux corps ci-dessous l'auraient porté au-delà. La
 * façade ne garde que l'interface, la file sérialisante et la fabrique.
 *
 * L'écriture et la lecture vivent **ensemble** ici, contrairement à la coupure
 * habituelle `bascules` / `lectures`, et pour une raison précise : elles portent
 * la grammaire du même espace de clés neuf. Les séparer ferait décider « quel jour
 * est ajusté » à deux endroits, pour un fichier de plus.
 *
 * Deux helpers s'importent de `lectures.ts` plutôt que d'être recopiés ici —
 * `parJourCroissant` (l'ordre des jours) et `dureeAjustementLisible` (la garde de
 * frontière de persistance, sœur d'`estPlageLisible`) : c'est exactement ce que
 * fait déjà `periode.ts`, et l'import ne va que dans ce sens-là, donc aucun cycle.
 * Deux copies d'un comparateur ou d'un prédicat de lisibilité finissent par
 * diverger (précédent BUG-108).
 *
 * **Aucune arithmétique de durée n'est écrite ici.** Les deux nombres rendus
 * (`mesureMs`, `retenuMs`) sortent d'`autreDuJourMs` (`brain/utils/temps.ts`),
 * fichier pur sondé par le score de mutation : une seconde règle de substitution
 * née dans un fichier qui fait de l'I/O serait verte sans qu'un test rougisse
 * (KR-071, KR-043).
 */

/**
 * Garde de **saisie** : une durée d'ajustement qui n'est pas représentable dans un
 * jour civil ne s'écrit pas, elle lève.
 *
 * Trois refus, et le message nomme lequel : une valeur non finie, une durée
 * négative, une durée au-delà de `23:59` (doc de critères § 3 bis, CA-AUT-1 :
 * « Le contrôle borne à la minute (`step=60`) et à `23:59` » — un jour civil n'en
 * porte pas plus). Même régime que la saisie de clôture (`exigerSaisieValide`) :
 * l'interface a son propre garde-fou, celui-ci tient même si un appelant l'oublie.
 *
 * **Lève plutôt que de rendre un refus en donnée**, et la distinction est nette :
 * le refus en donnée (`ResultatAjustementAutre`) décrit un état du produit que
 * L’artisane peut atteindre — un « Autre » qui tourne — et qu'un libellé doit nommer à
 * l'écran (CA-AUT-6). Une durée hors barème n'est pas un état atteignable : le
 * contrôle h:mm ne sait pas la produire, donc c'est une erreur d'appelant.
 *
 * `Number.isFinite` **avant** `estDureeRepresentableEnHHMM`, et l'ordre compte :
 * `NaN < 0` est faux et `Math.floor(NaN / 60000) > 1439` est faux aussi, donc
 * `NaN` traverserait la seconde garde sans être vu.
 */
function exigerDureeAjustementValide(dureeMs: number): void {
	if (!Number.isFinite(dureeMs)) {
		throw new Error(
			`SeanceService — ajusterAutreDuJour exige une durée finie, reçue « ${dureeMs} »`,
		)
	}
	if (!estDureeRepresentableEnHHMM(dureeMs)) {
		throw new Error(
			`SeanceService — ajusterAutreDuJour exige une durée entre 00:00 et 23:59, reçue « ${dureeMs} » ms`,
		)
	}
}

// `autreTourneCeJour` vit maintenant dans `./lectures` (site unique, revue
// tech-lead `autre-it1`, majeur nº 3) — importée ci-dessus.

/**
 * Pose ou retire la durée « Autre » **totale** d'une journée (CA-AUT-1, CA-AUT-3).
 *
 * `dureeMs` est **absolue** : elle remplace le cumul mesuré du jour à la lecture,
 * elle ne s'y ajoute pas (KR-021). `null` retire l'ajustement, et le jour redevient
 * exactement sa mesure — aucune clé `autre/<jour>/*` n'est lue, ni écrite, ni
 * effacée à aucun des deux gestes (CA-AUT-3).
 *
 * **Refuse sans rien écrire** quand un « Autre » tourne sur ce jour (CA-AUT-6) : le
 * refus est rendu en donnée, jamais levé. La précondition se relit **dans** la
 * section critique — l'appel passe par `enSerie` —, si bien qu'un « Autre »
 * démarré entre le rendu de l'écran et le geste de l’artisane est vu ici, et non
 * ignoré parce qu'un état plus ancien disait le contraire.
 *
 * **Aucune clé `chrono/*` n'est écrite** (KR-001 / KR-023) : `intervalle-actif`
 * est **lu** pour décider du refus, jamais touché. Ajuster une journée n'arrête
 * aucun chronomètre et ne fait disparaître aucune carte.
 *
 * Une seule opération, mais par `ecrireAtomiquement` quand même — même motif
 * qu'`archiver` : un `set` direct serait un chemin d'écriture de plus, hors de
 * l'atomicité que toutes les autres bascules partagent.
 *
 * **Aucun événement n'est émis** : il n'aurait aucun auditeur (décision de cadrage,
 * plan § 4), et un événement sans auditeur est un contrat qu'on maintient pour
 * rien — même doctrine que `modifier` et `supprimer`.
 */
export async function ajusterAutreDuJourImpl(
	deps: DependancesSeanceService,
	jour: JourISO,
	dureeMs: number | null,
): Promise<ResultatAjustementAutre> {
	const { persistance } = deps

	if (dureeMs !== null) {
		exigerDureeAjustementValide(dureeMs)
	}

	// La clé se construit avant toute lecture : un jour mal formé lève ici, sans
	// avoir touché au stockage (garde de `cleAjustementAutre`, calquée sur
	// `cleAutre`).
	const cle = cleAjustementAutre(jour)

	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	if (autreTourneCeJour(actif, jour)) {
		return { ok: false, motif: 'autre-en-cours' }
	}

	await persistance.ecrireAtomiquement([
		dureeMs === null
			? { operation: 'remove', cle }
			: { operation: 'set', cle, valeur: { dureeMs } satisfies AjustementAutre },
	])

	return { ok: true }
}

/** Ce qu'un balayage a trouvé pour UN jour, avant résolution — aucune durée encore. */
type BrouillonJourneeAutre = {
	readonly jour: JourISO
	readonly autresClos: IntervalleClos[]
	autreImposeMs: number | null
}

/** L'accumulateur de ce jour, créé à vide s'il n'existe pas encore. */
function journeeDuJour(
	brouillons: Map<JourISO, BrouillonJourneeAutre>,
	jour: JourISO,
): BrouillonJourneeAutre {
	const existant = brouillons.get(jour)
	if (existant !== undefined) {
		return existant
	}
	const neuf: BrouillonJourneeAutre = { jour, autresClos: [], autreImposeMs: null }
	brouillons.set(jour, neuf)
	return neuf
}

/**
 * Toutes les journées connues de l'appareil, **de la plus récente à la plus
 * ancienne** et sans borne de profondeur — l'écran « Temps « Autre » ».
 *
 * **Quel jour figure dans la liste** : tout jour porté par l'un des quatre espaces
 * de temps (`journee/`, `autre/`, `creneau/`, `ajustement-autre/`), plus le jour de
 * l'intervalle qui tourne. Pas seulement les jours portant déjà de l'« Autre » :
 * CA-AUT-1 exige que poser une durée « là où il n'existait pas » soit **le même
 * geste**, et CA-AUT-2 se joue précisément sur une journée de boutique — un jour
 * absent de la liste serait un jour que l’artisane ne peut pas ajuster. `vacances/`
 * n'est pas lu : une période de vacances est un marqueur, pas une journée de
 * travail (doc de critères § 14 point 14, cas 7).
 *
 * **Le tri est fait ici**, pas à l'écran : l'ordre d'énumération de `keys()` n'est
 * pas un contrat, et une liste triée par hasard a l'air triée. `parJourCroissant`
 * est **réutilisé à l'envers** plutôt que recopié en descendant — deux comparateurs
 * de jour finiraient par diverger (précédent BUG-108).
 *
 * **`retenuMs` est résolu ici**, par `autreDuJourMs` et par lui seul : la feature
 * rend le nombre tel quel et n'apprend jamais la règle de substitution.
 *
 * `maintenant` est **injecté par l'appelant** et non lu sur `deps` : l'écran passe
 * l'instant qui sert déjà ses autres lectures, si bien que deux nombres affichés
 * côte à côte ne peuvent pas tomber de part et d'autre de minuit (KR-002).
 *
 * **Lecture pure**, hors de la file sérialisante : aucune écriture, aucun
 * événement. `chrono/intervalle-actif` est lu **en dernier**, après les quatre
 * balayages (KR-003) : dans cet ordre le pire cas est un sous-comptage transitoire,
 * dans l'ordre inverse ce serait un double comptage. Une clé énumérée dont la
 * valeur a disparu entre `keys()` et `get()` ne compte pas et ne fait pas échouer
 * l'écran.
 */
export async function listerJourneesAutreImpl(
	deps: DependancesSeanceService,
	maintenant: number,
): Promise<readonly JourneeAutre[]> {
	const { persistance } = deps

	const [clesJournee, clesAutre, clesCreneau, clesAjustement] = await Promise.all([
		persistance.keys(PREFIXE_JOURNEE),
		persistance.keys(PREFIXE_AUTRE),
		persistance.keys(PREFIXE_CRENEAU),
		persistance.keys(PREFIXE_AJUSTEMENT_AUTRE),
	])
	const [luesJournee, luesAutre, luesAjustement] = await Promise.all([
		Promise.all(clesJournee.map((cle) => persistance.get<EntreeJournee>(cle))),
		Promise.all(clesAutre.map((cle) => persistance.get<EntreeAutre>(cle))),
		Promise.all(
			clesAjustement.map(async (cle) => ({
				// Le jour sort de la CLÉ, seule à le porter, et par l'inverse déjà écrit
				// de `cleAjustementAutre` — jamais par un découpage improvisé ici.
				jour: jourDeLaCleAjustementAutre(cle),
				ajustement: await persistance.get<AjustementAutre>(cle),
			})),
		),
	])

	const brouillons = new Map<JourISO, BrouillonJourneeAutre>()

	for (const lue of luesJournee) {
		if (lue !== null) {
			// Le jour vient de l'entrée elle-même, comme dans `sourcesPeriode` : la
			// journée de fabrication le porte dans sa valeur. Aucune durée n'est
			// retenue — une journée de fabrication ouvre une ligne, elle ne pèse pas
			// dans son temps « Autre ».
			journeeDuJour(brouillons, lue.jour)
		}
	}

	for (const lue of luesAutre) {
		if (lue !== null) {
			// Le jour du DÉBUT, comme `fermerAutre` quand elle a construit la clé.
			journeeDuJour(brouillons, cleJour(lue.debut)).autresClos.push({
				debut: lue.debut,
				fin: lue.fin,
			})
		}
	}

	for (const cle of clesCreneau) {
		// Aucun `get` : le jour d'un créneau vit dans sa clé, et c'est tout ce dont
		// cette liste a besoin de lui. Une clé étrangère rend `null` et est écartée.
		const decomposee = decomposerCleCreneau(cle)
		if (decomposee !== null) {
			journeeDuJour(brouillons, decomposee.jour)
		}
	}

	for (const { jour, ajustement } of luesAjustement) {
		if (jour === null) {
			continue
		}
		// Une clé d'ajustement CRÉE son jour même quand rien d'autre ne le porte : un
		// jour connu du seul espace de clés neuf disparaîtrait sinon de la liste,
		// donc de l'écran qui doit permettre de le retirer (KR-074).
		journeeDuJour(brouillons, jour).autreImposeMs = dureeAjustementLisible(ajustement)
	}

	// L'intervalle actif en dernier (KR-003). Il **crée** son jour : un « Autre »
	// démarré ce matin sur une journée vierge n'a encore aucune clé versée.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	if (actif !== null) {
		journeeDuJour(brouillons, cleJour(actif.debut))
	}

	const journees = [...brouillons.values()].map((brouillon): JourneeAutre => {
		const autreEnCours = autreTourneCeJour(actif, brouillon.jour)
		// Les deux nombres sortent du MÊME site de calcul, à un champ près : c'est ce
		// qui garantit `retenuMs === autreImposeMs ?? mesureMs` sans que personne ne
		// l'écrive une seconde fois.
		const sources = {
			jour: brouillon.jour,
			cumulesFabricationMs: [],
			autresClos: brouillon.autresClos,
			plages: [],
			autreImposeMs: brouillon.autreImposeMs,
			// Seul un « Autre » en cours entre dans ce calcul : un chronomètre de
			// séance n'y verse rien, `autreDuJourMs` l'écartant par sa catégorie. On
			// ne le projette donc pas — la projection cible → catégorie appartient à
			// `sourcesPeriode`, qui en a besoin pour les quatre lignes du rapport.
			intervalleEnCours:
				actif !== null && autreEnCours
					? { debut: actif.debut, categorie: 'autre' as const }
					: null,
		}

		return {
			jour: brouillon.jour,
			mesureMs: autreDuJourMs({ ...sources, autreImposeMs: null }, maintenant),
			autreImposeMs: brouillon.autreImposeMs,
			retenuMs: autreDuJourMs(sources, maintenant),
			autreEnCours,
		}
	})

	// Antichronologique : le comparateur croissant, pris à l'envers. Une seconde
	// définition de « quel jour vient avant » n'existe donc pas.
	return journees.sort((a, b) => parJourCroissant(b, a))
}
