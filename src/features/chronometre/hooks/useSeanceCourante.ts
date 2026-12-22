import { useCallback, useEffect, useRef, useState } from 'react'

import type { StatutSeance } from '../../../brain/regles'
import type { CumulJour, Seance, SeanceService } from '../../../brain/SeanceService'

/**
 * Compose `SeanceService.seanceCourante()` et `SeanceService.intervalleActif()`
 * en une seule vue — remplace `useIntervalleActif` (it2), qui ne savait pas
 * représenter une séance **en pause** : `chrono/intervalle-actif` est effacé par
 * `pauser`, `chrono/seance-courante` non (.claude/raffinage/chronometre-it3.plan.md
 * §4).
 *
 * Lit au montage — jamais un état initialisé une fois et qui ne se resynchronise
 * plus : c'est ce qui rend CA-TEC-4 vrai après un démontage complet (« l'app est
 * tuée »), y compris pendant une pause.
 *
 * `rafraichir` relit **la persistance**, jamais une valeur locale reconstruite :
 * après `pauser`/`reprendre`, l'appelant connaît le nouveau statut mais pas
 * forcément la borne exacte de l'intervalle qu'`ecrireAtomiquement` a réellement
 * posée ou effacée — `SeanceService` reste la seule source de vérité.
 *
 * `autreEnCours` (it5, CA-CHR-6/7/8) — dérivé en ligne de `intervalleActif()`,
 * jamais une lecture séparée : `intervalle !== null && intervalle.cible.type ===
 * 'autre'`. `courante` et `autreEnCours` ne s'excluent pas : une séance mise en
 * pause par `demarrerAutre()` reste `courante` (statut `pause`, `debut: null`)
 * PENDANT qu'« Autre » tourne — c'est exactement la combinaison que l'Accueil lit
 * pour construire l'état `attenteAutre` (`brain/regles.ts`).
 *
 * `cumul` (it6, CA-CHR-1 ; it7 amendé) — troisième lecture du MÊME `Promise.all`,
 * jamais un second hook ni une seconde souscription : les gestionnaires de
 * l'Accueil (`soumettre`, `basculerSeance`, `basculerAutre`) ET le
 * rafraîchissement périodique (`useRafraichirPeriodiquement`, it7,
 * chronometre-it7.plan.md §5) appellent tous `rafraichir()`, et c'est là, et
 * nulle part ailleurs, que le nombre se recalcule. Toujours pas de compteur
 * seconde par seconde (CA-CHR-1 amendé exclut seulement ça) : un tic au plus
 * toutes les 5 minutes.
 *
 * Deux gardes propres à `charger()`, posées pour ce tic périodique (KR-038) :
 *  · **compteur de génération** — un tic lent qui résoudrait APRÈS un geste plus
 *    récent (pause, reprise, bascule Autre) ne doit jamais écraser l'état que ce
 *    geste a déjà posé. `generationRef` s'incrémente au début de chaque appel de
 *    `charger()` ; seul l'appel dont la génération est encore la plus récente au
 *    moment de son `await` a le droit d'écrire `setEtat`. Protège aussi bien le
 *    corps de `charger()` que le `.catch()` de l'effet de montage ci-dessous —
 *    deux points d'écriture, une seule garde ;
 *  · **non-effacement de `cumul`** — un tic dont la lecture de `cumulDuJour()`
 *    échoue ne doit jamais effacer une valeur déjà affichée : `setEtat` est une
 *    mise à jour FONCTIONNELLE, `cumul: cumul ?? precedent.cumul`, seul écrivain
 *    de ce champ. Un rafraîchissement que l’artisane n'a pas demandé ne signale pas
 *    son échec (contrat de design it7 §3).
 *
 * `nonTerminees` (it12, CA-CHR-2 amendé) — 4e entrée du MEME `Promise.all`,
 * jamais une lecture posee a cote : c'est ce qui lui fait heriter de la garde
 * de generation ci-dessus. Selection dans `assemblerNonTerminees` : filtre
 * {demarre, pause}, conserve l'ordre livre par `listerSeances()` (aucune
 * promotion, desaccord #4 du plan it12), puis force la presence de `courante`
 * si elle est absente des trois premiers -- en l'evincant du 3e rang, jamais
 * promue en tete. `courante` reste garantie presente meme si `listerSeances()`
 * ne la porte pas (deux lectures independantes, tests bouchonnes compris) :
 * une entree est alors synthetisee depuis la lecture directe de
 * `seanceCourante()`, deja en main dans `charger()` -- jamais un second appel
 * de service (.claude/raffinage/chronometre-it12.plan.md §5 lot 1).
 *
 * `OccupantZone` (revue tech-lead it12, minor accepte n1) -- la zone ne
 * consomme que { id, reference, statut } : `ResumeSeance` (brain/) porte en
 * plus `dernierJour`/`totalFabricationMs`, dont le contrat dit que
 * null/0 ont un sens MESURE (jamais travaillee / valeur mesuree, pas une
 * absence -- SeanceService.ts). Synthetiser ces deux champs pour `courante`
 * (repli ci-dessous) leur ferait dire le contraire dans un type PUBLIC
 * (`ResultatUseSeanceCourante.nonTerminees`) -- aucun lecteur actuel, mais un
 * futur lirait un temps de travail faux sans que rien ne le signale.
 * `listeSeances` (retour brut de `listerSeances()`) est mappe vers
 * `OccupantZone` AVANT `assemblerNonTerminees`, qui ne connait donc plus
 * `ResumeSeance` du tout.
 *
 * Garde de non-effacement de `nonTerminees` (MAJOR, revue tech-lead it12) --
 * PAS un simple `nonTerminees ?? precedent.nonTerminees` comme `cumul` : au
 * tout premier chargement, `precedent.nonTerminees` vaut [] (ETAT_INITIAL) --
 * si `listerSeances()` rejette DES LE MONTAGE, ce repli retomberait sur []
 * alors que `seance` peut etre demarre/pause, rendant une `.zoneOccupants`
 * VIDE (aplat de 196px sans carte ni pilule) PENDANT qu'un chronometre tourne
 * -- exactement le mode de panne que ce docblock declare ecarte plus haut.
 * `repliNonTerminees` : `nonTerminees` si la lecture a reussi ; sinon
 * `precedent` s'il n'est pas vide (non-effacement normal) ; sinon
 * `assemblerNonTerminees([], seance)`, qui synthetise `courante` seule --
 * jamais une zone vide tant que `seance` est demarre/pause.
 */

/**
 * Occupant de la zone d'action divisee (it12) -- exactement ce qu'elle
 * consomme, rien de ce que porte `ResumeSeance` en plus (revue tech-lead it12,
 * minor accepte n1, voir docblock du fichier).
 */
export type OccupantZone = {
	readonly id: string
	readonly reference: string
	readonly statut: StatutSeance
	/**
	 * Temps de fabrication de la séance **tel que `listerSeances()` l'a rendu** —
	 * l'écoulé de l'intervalle en cours y est déjà compté (`ResumeSeance`). C'est
	 * une valeur à un INSTANT, celui d'`instantLecture` ci-dessous : les deux ne
	 * se lisent jamais l'une sans l'autre, et elles sont prises dans la même
	 * portion synchrone (BUG-094) — sans quoi la latence de lecture se glisse
	 * entre elles et la durée affichée peut reculer.
	 *
	 * `null` = **non lu**, jamais « zéro mesuré » — c'est exactement la mise en
	 * garde du docblock de ce fichier. La zone synthétise un occupant pour
	 * `courante` quand la liste ne la porte pas, et quand `listerSeances()`
	 * rejette au tout premier chargement : dans ces deux cas le total est
	 * inconnu, et afficher « 0 min » sur une séance qui tourne depuis deux heures
	 * serait un mensonge qu'aucune porte ne verrait. La carte n'affiche alors
	 * aucune durée.
	 */
	readonly totalFabricationMs: number | null
	/**
	 * L'intervalle actif visait-il CETTE séance au moment de la lecture ? C'est ce
	 * qui décide si `totalFabricationMs` continue de croître — jamais `statut`,
	 * qui vient de l'autre lecture (`open_questions` : les deux peuvent diverger
	 * le temps d'une course, et s'aligner sur le statut ferait sauter le nombre).
	 * `promouvoirEnCours`, lui, se règle sur `statut` : l'ordre suit ce que la
	 * carte AFFICHE, l'arithmétique suit ce qui a été COMPTÉ.
	 */
	readonly enCours: boolean
}

/**
 * Promotion en tête de la séance qui TOURNE — it14, demande utilisatrice du
 * 2026-08-24 (« faire en sorte que la carte active en cours soit toujours la
 * première »). Renverse le désaccord #4 du plan it12, qui avait refusé la
 * promotion faute de source : la source existe maintenant, c'est la décision
 * elle-même, écrite au document de critères (point 18) avant d'être codée — la
 * question ouverte laissée par it12 nommait exactement cette condition de
 * réouverture.
 *
 * Le critère de promotion est le `statut` de l'OCCUPANT, jamais celui de
 * `courante` : c'est la même valeur que la carte affiche. Deux sources (la
 * liste et la séance courante) pourraient diverger le temps d'une course
 * (`open_questions`, lecture unique de la zone), et une carte annoncée « en
 * pause » qui serait promue parce qu'une AUTRE lecture la dit démarrée serait
 * un ordre que rien à l'écran n'explique.
 *
 * `rang <= 0` couvre les deux cas où il n'y a rien à faire — aucune séance ne
 * tourne (-1), ou elle est déjà en tête (0) — et rend alors le tableau
 * D'ORIGINE : pas de nouvelle référence, donc pas de re-rendu ni de remontage
 * de carte pour un ordre inchangé. CA-CHR-9 garantit au plus une séance
 * `demarre` : `findIndex` n'a jamais à départager deux candidates.
 */
function promouvoirEnCours(occupants: readonly OccupantZone[]): readonly OccupantZone[] {
	const rang = occupants.findIndex((occupant) => occupant.statut === 'demarre')
	const enCours = rang <= 0 ? undefined : occupants[rang]
	if (enCours === undefined) {
		return occupants
	}
	return [enCours, ...occupants.filter((_, index) => index !== rang)]
}

/**
 * Sélection de la zone d'action de l'Accueil (contrat de design it12 §3, 1 à 3
 * séances `demarre`/`pause`). Fonction pure, hors de `brain/` : c'est une règle
 * de présentation (quelles cartes l'Accueil montre), pas un calcul métier — la
 * machine à états et l'ordre antichronologique restent entièrement dans
 * `brain/regles.ts`/`comparerParDernierTravail`, consommés ici tels quels.
 *
 * QUI figure dans la zone (ici) et DANS QUEL ORDRE (`promouvoirEnCours`) sont
 * deux règles séparées, composées en un seul point de sortie ci-dessous : la
 * sélection garde ses trois retours, et aucun d'eux ne peut oublier la
 * promotion.
 */
function selectionnerNonTerminees(
	liste: readonly OccupantZone[],
	courante: Seance | null,
): readonly OccupantZone[] {
	const filtree = liste.filter(
		(occupant) => occupant.statut === 'demarre' || occupant.statut === 'pause',
	)
	if (courante === null || (courante.statut !== 'demarre' && courante.statut !== 'pause')) {
		return filtree.slice(0, 3)
	}
	// `courante` est garantie présente (contrat de `seanceCourante()` + CA-CHR-5) :
	// si `listerSeances()` ne la porte pas (lectures indépendantes désynchronisées),
	// une entrée est synthétisée depuis la séance déjà lue — jamais un second appel.
	const dejaPresente = filtree.some((occupant) => occupant.id === courante.id)
	const complete = dejaPresente
		? filtree
		: [
				...filtree,
				{
					id: courante.id,
					reference: courante.reference,
					statut: courante.statut,
					// Non lu, et surtout pas 0 : cette entrée est SYNTHÉTISÉE faute de
					// l'avoir trouvée dans `listerSeances()`, son temps de fabrication
					// n'a donc été mesuré nulle part. `enCours` suit : sans total, il n'a
					// rien à faire croître.
					totalFabricationMs: null,
					enCours: false,
				},
			]
	const troisPremiers = complete.slice(0, 3)
	if (troisPremiers.some((occupant) => occupant.id === courante.id)) {
		return troisPremiers
	}
	// `courante` hors des trois premiers : l'y force en évinçant le 3e, puis
	// réordonne selon l'ordre de la liste (`Array.filter` préserve l'ordre
	// d'origine). Sa position finale est décidée par `promouvoirEnCours`, en
	// aval : ici on choisit QUI figure, jamais dans quel ordre.
	const idsRetenus = new Set(
		[troisPremiers[0]?.id, troisPremiers[1]?.id, courante.id].filter(
			(id): id is string => id !== undefined,
		),
	)
	return complete.filter((occupant) => idsRetenus.has(occupant.id))
}

/**
 * Zone d'action de l'Accueil : la sélection, puis l'ordre. Point de sortie
 * unique — tout appelant passe par les deux règles, jamais par une seule.
 */
function assemblerNonTerminees(
	liste: readonly OccupantZone[],
	courante: Seance | null,
): readonly OccupantZone[] {
	return promouvoirEnCours(selectionnerNonTerminees(liste, courante))
}

/**
 * Garde de non-effacement de `nonTerminees` (MAJOR, revue tech-lead it12) --
 * voir docblock du fichier. `nonTerminees` (le resultat de cette lecture, deja
 * calcule par `assemblerNonTerminees`) si elle a reussi ; sinon `precedent`
 * s'il n'est pas vide ; sinon synthetise `courante` seule -- jamais une zone
 * vide tant que `courante` est demarre/pause.
 */
function repliNonTerminees(
	nonTerminees: readonly OccupantZone[] | null,
	precedent: readonly OccupantZone[],
	courante: Seance | null,
): readonly OccupantZone[] {
	if (nonTerminees !== null) {
		return nonTerminees
	}
	if (precedent.length > 0) {
		return precedent
	}
	return assemblerNonTerminees([], courante)
}

export type SeanceCourante = {
	readonly id: string
	readonly reference: string
	readonly statut: StatutSeance
	/** Borne de début de l'intervalle en cours, `null` exactement quand rien ne tourne. */
	readonly debut: number | null
}

type EtatSeanceCourante = {
	readonly chargement: boolean
	readonly courante: SeanceCourante | null
	readonly autreEnCours: boolean
	/** Jour courant et temps déjà travaillé, `null` tant que rien n'a été lu. */
	readonly cumul: CumulJour | null
	/** Zone d'action de l'Accueil (it12, CA-CHR-2 amendé) — 1 à 3 séances `demarre`/`pause`. */
	readonly nonTerminees: readonly OccupantZone[]
	/**
	 * Instant auquel `nonTerminees` a été lue (it15) — la seconde moitié de
	 * `OccupantZone.totalFabricationMs`, qui ne veut rien dire sans elle. `null`
	 * tant qu'aucune lecture n'a abouti.
	 *
	 * Pris sur l'horloge du SERVICE (`seanceService.maintenant()`), jamais sur
	 * une seconde horloge : c'est celle qui a servi à compter l'écoulé côté
	 * `listerSeances()`, et deux horloges feraient diverger le nombre affiché de
	 * celui qui sera persisté (KR-002).
	 */
	readonly instantLecture: number | null
}

export type ResultatUseSeanceCourante = EtatSeanceCourante & {
	rafraichir(): Promise<void>
}

const ETAT_INITIAL: EtatSeanceCourante = {
	chargement: true,
	courante: null,
	autreEnCours: false,
	cumul: null,
	nonTerminees: [],
	instantLecture: null,
}

export function useSeanceCourante(seanceService: SeanceService): ResultatUseSeanceCourante {
	const [etat, setEtat] = useState<EtatSeanceCourante>(ETAT_INITIAL)
	const monteRef = useRef(false)
	// KR-038 — un tic périodique lent peut résoudre après un geste plus récent
	// (pause, reprise, bascule Autre) qui a appelé `charger()` entre-temps :
	// seul l'appel encore le plus récent au moment de son `await` a le droit
	// d'écrire l'état.
	const generationRef = useRef(0)

	const charger = useCallback(async (): Promise<void> => {
		const generation = ++generationRef.current
		// Instant de CETTE lecture, pris AVANT le Promise.all (BUG-092… BUG-094,
		// revue de PR it15) et jamais après sa résolution. `listerSeancesImpl`
		// prend le sien AVANT ses quatre lectures ; le prendre après les nôtres
		// mettait toute la latence de lecture entre les deux moitiés de la paire
		// (`totalFabricationMs` et l'instant auquel il vaut). La durée affichée
		// sous-comptait de cette latence — et, l'écart étant re-tiré à chaque
		// `charger()`, un rafraîchissement plus lent que le précédent faisait
		// RECULER le chrono à l'écran. Ici, les deux horloges sont lues dans la
		// même portion synchrone : `listerSeances()` s'exécute jusqu'à son
		// premier `await` pendant l'évaluation des arguments ci-dessous, et sa
		// lecture d'horloge est la toute première chose qu'elle fait.
		const instantLecture = seanceService.maintenant()
		const [seance, intervalle, cumul, listeSeances] = await Promise.all([
			seanceService.seanceCourante(),
			seanceService.intervalleActif(),
			// Vue d'en-tête, seule des trois lectures dont la surface d'échec dépasse
			// un `get` sur une clé unique (2 × `keys()` + N × `get()`) : son rejet ne
			// doit ni effacer la séance courante (la carte disparaîtrait pendant
			// qu'un chronomètre tourne), ni faire rejeter le `Promise.all` et
			// remonter comme un « échec de l'enregistrement » après une bascule
			// pourtant réussie (tech-lead PR it6). `null` se lit comme `cumul` non
			// disponible, jamais comme une mesure à zéro.
			seanceService.cumulDuJour().catch(() => null),
			// Zone d'action de l'Accueil (it12) — même motif que `cumulDuJour` :
			// son rejet ne doit ni effacer la séance courante ni faire rejeter le
			// `Promise.all`. `null` se lit comme « non disponible », jamais comme
			// une liste vide mesurée.
			seanceService.listerSeances().catch(() => null),
		])
		if (!monteRef.current || generation !== generationRef.current) {
			return
		}
		const autreEnCours = intervalle !== null && intervalle.cible.type === 'autre'
		// Mappe vers `OccupantZone` AVANT `assemblerNonTerminees` : celle-ci ne
		// connaît plus `ResumeSeance` du tout (minor accepté n°1, voir docblock).
		// Une seule lecture d'horloge pour toute la liste (ci-dessus), comme
		// `listerSeancesImpl` le fait de son côté : une lecture par occupant ferait
		// diverger deux durées de la même zone (KR-002).
		const occupants =
			listeSeances === null
				? null
				: listeSeances.map((resume) => ({
						id: resume.seance.id,
						reference: resume.seance.reference,
						statut: resume.seance.statut,
						totalFabricationMs: resume.totalFabricationMs,
						// L'intervalle actif, jamais le statut : c'est lui qui a decide si
						// `listerSeances()` comptait un ecoule pour cette seance-la.
						enCours:
							intervalle !== null &&
							intervalle.cible.type === 'seance' &&
							intervalle.cible.idSeance === resume.seance.id,
					}))
		const nonTerminees = occupants === null ? null : assemblerNonTerminees(occupants, seance)
		if (seance === null) {
			const suite = { chargement: false, courante: null, autreEnCours }
			// Mise à jour fonctionnelle, seul écrivain de `cumul`/`nonTerminees` : un
			// tic en échec (cumul/nonTerminees === null ici) ne repose jamais sur une
			// valeur déjà affichée, il la conserve (`precedent.*`) — jamais effacée
			// en silence. `nonTerminees` passe par `repliNonTerminees` (MAJOR, voir
			// docblock) : jamais `[]` au tout premier chargement si `seance` tourne.
			setEtat((precedent) => ({
				...suite,
				cumul: cumul ?? precedent.cumul,
				nonTerminees: repliNonTerminees(nonTerminees, precedent.nonTerminees, seance),
				// Même garde de non-effacement : un tic dont la lecture rejette garde
				// l'instant de la dernière lecture RÉUSSIE, sans quoi la durée
				// affichée se remettrait à courir depuis une borne qui n'a rien lu.
				instantLecture: nonTerminees === null ? precedent.instantLecture : instantLecture,
			}))
			return
		}
		// `debut` ne vaut l'instant de l'intervalle actif que s'il vise VRAIMENT
		// cette séance : un intervalle « autre » ou orphelin ne doit jamais laisser
		// croire que cette séance tourne.
		const debut =
			intervalle !== null &&
			intervalle.cible.type === 'seance' &&
			intervalle.cible.idSeance === seance.id
				? intervalle.debut
				: null
		const suite = {
			chargement: false,
			courante: { id: seance.id, reference: seance.reference, statut: seance.statut, debut },
			autreEnCours,
		}
		setEtat((precedent) => ({
			...suite,
			cumul: cumul ?? precedent.cumul,
			nonTerminees: repliNonTerminees(nonTerminees, precedent.nonTerminees, seance),
			instantLecture: nonTerminees === null ? precedent.instantLecture : instantLecture,
		}))
	}, [seanceService])

	useEffect(() => {
		monteRef.current = true
		// Capture la génération de CET appel de `charger()` juste après l'avoir
		// déclenché : l'incrément vit dans la portion synchrone de `charger()`
		// (avant son premier `await`), donc `generationRef.current` porte déjà la
		// bonne valeur ici. Sans cette capture, un premier montage StrictMode qui
		// rejette APRÈS que le second ait déjà écrit son état écraserait cet état
		// plus récent avec la coquille vide (même défaut que KR-038, côté échec).
		const promesseChargement = charger()
		const generation = generationRef.current
		// `.catch()` — sans lui, un rejet de `seanceCourante()`/`intervalleActif()`
		// laisserait `chargement` bloqué à `true` pour de bon (report tech-lead PR
		// it4, .claude/raffinage/chronometre-it5.plan.md §5 lot 2). Retombe sur
		// l'état vide plutôt que de propager : l'Accueil sait déjà afficher « aucune
		// séance active », c'est la dégradation la moins surprenante.
		void promesseChargement.catch(() => {
			if (!monteRef.current) {
				return
			}
			if (generation !== generationRef.current) {
				// Génération périmée (KR-038) : une lecture plus récente est déjà en
				// vol, ou a déjà écrit un état plus réel — cet échec ne doit ni
				// l'effacer (`courante`/`cumul` intacts), ni laisser `chargement`
				// bloqué à `true` si cette lecture plus récente échoue elle aussi en
				// silence (son propre `charger()` n'écrit alors rien du tout, tech-lead
				// PR it7) : seul `chargement` peut changer ici.
				setEtat((precedent) => ({ ...precedent, chargement: false }))
				return
			}
			// `cumul`/`nonTerminees`: precedent.* — jamais effacés, même garde de
			// non-effacement que `charger()` : une lecture en échec se dégrade,
			// elle ne ment pas.
			setEtat((precedent) => ({
				chargement: false,
				courante: null,
				autreEnCours: false,
				cumul: precedent.cumul,
				nonTerminees: precedent.nonTerminees,
				instantLecture: precedent.instantLecture,
			}))
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	return { ...etat, rafraichir: charger }
}
