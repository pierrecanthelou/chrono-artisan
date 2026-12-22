import type { AppEvents, EventBus } from '../EventBus'
import type { OperationAtomique, PersistenceService } from '../PersistenceService'
import { cleChronoIntervalleActif, cleSeance, cleSeanceCourante } from '../persistenceKeys'
import type {
	DependancesSeanceService,
	IntervalleActif,
	PointeurSeanceCourante,
	Seance,
} from '../SeanceService'

import { fermerAutre, franchir, genererId, preparerPause } from './bascules'

/**
 * Bascules qui **ouvrent** un intervalle sur une séance — les quatre points
 * d'entrée du chronomètre de fabrication.
 *
 * Fichier né à l'itération 3 de `production`, du même geste que `bascules.ts` et
 * `retrait.ts` avant lui : un contrat majeur s'écrit dans un fichier neuf, jamais
 * en agrandissant celui d'à côté (KR-015 — `bascules.ts` passait 996 lignes,
 * au-dessus du bloqueur de fusion de 800, avec l'ajout de `creerSansDemarrer` et
 * `demarrer`). Rien n'a changé de comportement au passage : `creerEtDemarrerImpl`
 * et `reprendreImpl` ont été déplacés tels quels, et aucun test existant n'a été
 * modifié pour le prouver.
 *
 * Le partage se fait dans un seul sens — ce fichier importe de `bascules.ts`
 * (`franchir`, `fermerAutre`, `preparerPause`, `genererId`), jamais l'inverse : un
 * cycle d'imports entre deux moitiés d'un même service est une dette qu'on ne voit
 * qu'au premier chargement paresseux.
 *
 * Ce qui reste dans `bascules.ts` : ce qui **ferme** ou **remplace** (pauser,
 * démarrer/arrêter « Autre », terminer, modifier) et les primitives partagées
 * ci-dessus.
 *
 * Chaque `…Impl` reçoit `deps` en premier paramètre : l'horloge y est **injectée**,
 * jamais lue ici (KR-002, CA-TEC-3).
 */

/**
 * Tout ce que coûte l'**absorption** de l'intervalle en cours par une bascule qui
 * en ouvre un autre : les écritures à placer dans SA transaction, et les faits à
 * annoncer une fois celle-ci résolue.
 *
 * Une seule fonction pour les deux cibles, et c'est le point : la spec consolidée
 * § 1.3 (l.58) ne distingue pas « Autre » d'une séance — « démarrer ou reprendre
 * l'un met automatiquement en pause celui qui était actif », quel que soit l'un.
 * Jusqu'à l'itération 3 de `production`, seul le cas « Autre » était absorbé et le
 * cas séance→séance **levait** (KR-010 / KR-001) : hors périmètre tant qu'aucun
 * écran n'y menait. L'écran « Nouvelle séance » et la liste de Production y mènent
 * désormais tous les deux, et refuser le geste y serait un cul-de-sac.
 *
 * `journee` et `statut` sont `null` quand la cible absorbée est « Autre » : rien
 * n'y est versé dans une journée de fabrication et aucune séance n'y change de
 * statut. `arret`, lui, existe toujours — un intervalle absorbé est un intervalle
 * refermé, dans les deux cas.
 *
 * `chrono/intervalle-actif` n'est **pas** touché ici : l'appelant le remplace par
 * le sien, dans la même transaction. L'unicité de la clé fait que l'arrêt et
 * l'ouverture sont le même geste, et qu'aucun chemin ne peut laisser deux
 * intervalles ouverts (KR-001).
 */
type AbsorptionIntervalle = {
	readonly ecritures: readonly OperationAtomique[]
	readonly journee: AppEvents['journee:maj'] | null
	readonly statut: AppEvents['seance:statut-change'] | null
	readonly arret: AppEvents['chrono:arrete']
}

async function preparerAbsorption(
	persistance: PersistenceService,
	actif: IntervalleActif,
	instant: number,
): Promise<AbsorptionIntervalle> {
	if (actif.cible.type === 'autre') {
		// L'écoulé d'« Autre » est versé, et le nouvel intervalle s'ouvre à la MÊME
		// borne — aucune milliseconde ne tombe entre les deux.
		const fermeture = fermerAutre(actif.cible, actif.debut, instant)
		return {
			ecritures: [fermeture.ecriture],
			journee: null,
			statut: null,
			arret: fermeture.arret,
		}
	}

	const idSeanceActive = actif.cible.idSeance
	const seanceActive = await persistance.get<Seance>(cleSeance(idSeanceActive))
	if (seanceActive === null) {
		// Référence pendante : l'intervalle vise une séance qui n'existe plus.
		// Exposée, jamais absorbée en silence — la basculer emporterait son temps
		// avec elle (même refus que `demarrerAutre`).
		throw new Error(
			`SeanceService — l'intervalle actif vise une séance inconnue « ${idSeanceActive} » : ouvrir un autre chronomètre perdrait son temps`,
		)
	}

	// Pause au sens PLEIN — journée flushée, statut `pause` — dans la MÊME
	// transaction que l'ouverture du nouvel intervalle. Deux transactions
	// rouvriraient exactement la fenêtre de double comptage que KR-003 a fermée.
	const pause = await preparerPause(persistance, seanceActive, actif.debut, instant)
	return {
		ecritures: pause.ecritures,
		journee: pause.journee,
		statut: pause.statut,
		arret: pause.arret,
	}
}

/**
 * Les faits de la séance **absorbée**, dans l'ordre arrêté (`journee:maj` →
 * `seance:statut-change`), émis avant le fait de la séance qui prend la main : ce
 * qui s'arrête passe devant ce qui commence, et `chrono:arrete` ferme la marche
 * chez l'appelant, juste avant `chrono:demarre` (`brain/EventBus.ts`).
 *
 * Aucun fait quand l'absorbé est « Autre » ou qu'il n'y a rien à absorber — l'ordre
 * d'émission des chemins d'origine est donc inchangé, à l'événement près.
 */
function annoncerSeanceAbsorbee(bus: EventBus, absorption: AbsorptionIntervalle | null): void {
	if (absorption === null) {
		return
	}
	if (absorption.journee !== null) {
		bus.emettre('journee:maj', absorption.journee)
	}
	if (absorption.statut !== null) {
		bus.emettre('seance:statut-change', absorption.statut)
	}
}

/**
 * Crée une séance **sans ouvrir d'intervalle** (CA-FRM-6, itération 3 de
 * `production`) — le pendant de `creerEtDemarrer` pour « Créer sans démarrer ».
 *
 * Une seule écriture, `seance/<id>`, et **aucune clé `chrono/*`** n'est lue ni
 * écrite : ni `intervalle-actif`, ni `seance-courante`. Créer une séance en attente
 * pendant qu'un chronomètre tourne ne l'arrête pas, ne le vole pas, et ne fait pas
 * disparaître la carte de l'Accueil — rien de ce geste ne concerne un chronomètre
 * (même doctrine que `modifier`, KR-023).
 *
 * La séance naît `nouveau`, l'état initial de la machine à états (spec consolidée
 * § 1.3) : aucune transition n'est franchie, donc pas de `seance:statut-change`
 * dont l'`avant` serait une fiction. Seul `seance:creee` part, après résolution de
 * la persistance.
 *
 * Une référence vide est refusée à voix haute, exactement comme dans
 * `creerEtDemarrer` : une séance sans nom serait indistinguable dans la liste de
 * production comme dans les moyennes par référence.
 */
export async function creerSansDemarrerImpl(
	deps: DependancesSeanceService,
	reference: string,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	const referenceNettoyee = reference.trim()
	if (referenceNettoyee === '') {
		throw new Error('SeanceService — une séance exige un nom de création non vide')
	}

	const instant = maintenant()
	const seanceCreee: Seance = {
		id: genererId(instant),
		reference: referenceNettoyee,
		statut: 'nouveau',
		quantite: null,
		prixUnitaire: null,
		creeeLe: instant,
	}

	// Une seule opération, mais toujours par la transaction : un `set` direct ferait
	// de `seance/<id>` une clé écrite par deux chemins différents, et c'est l'unicité
	// de chemin qui rend l'atomicité vérifiable (même motif que `demarrerAutre`).
	await persistance.ecrireAtomiquement([
		{ operation: 'set', cle: cleSeance(seanceCreee.id), valeur: seanceCreee },
	])

	bus.emettre('seance:creee', {
		idSeance: seanceCreee.id,
		reference: seanceCreee.reference,
		instant,
	})

	return seanceCreee
}

/**
 * Démarre une séance `nouveau` (CA-FRM-6, KR-027) — la transition « nouveau +
 * démarrer → démarré » de la spec consolidée § 1.3, la seule que le registre
 * portait sans qu'aucune bascule ne la franchisse.
 *
 * Verbe **dédié**, jamais `reprendre` élargie : `TRANSITIONS` distingue deux
 * `ActionSeance` (`demarrer` depuis `nouveau`, `reprendre` depuis `pause` puis,
 * depuis l'itération 5 de `production`, depuis `termine`), et les fusionner
 * déplacerait la machine à états hors du registre — `franchir()` doit rester la
 * seule autorité. Élargir `reprendre` à un statut de plus ne change rien à ça :
 * c'est le registre qui a gagné une ligne, pas la bascule un branchement.
 *
 * **Idempotent** si l'intervalle actif vise déjà cette séance : elle est rendue
 * telle quelle, rien n'est écrit, aucun événement n'est émis. Rouvrir l'intervalle
 * écraserait sa borne de début, donc effacerait du temps déjà chronométré (KR-009
 * étendu, même motif que `reprendre`).
 *
 * **Lève** sur une séance inconnue, et sur tout statut autre que `nouveau` —
 * y compris `demarre` quand aucun intervalle ne la vise : cette incohérence-là est
 * une anomalie, elle est exposée et non absorbée.
 *
 * Un intervalle actif est **absorbé**, qu'il vise « Autre » ou une AUTRE séance
 * (spec consolidée § 1.3, l.58) : son temps est versé et le nouvel intervalle
 * s'ouvre à la même borne, dans la même transaction.
 *
 * Une seule transaction, ordre de KR-003 : journée absorbée → séance absorbée →
 * séance démarrée → `chrono/seance-courante` → `chrono/intervalle-actif`, **en
 * dernier**. Le pointeur est réécrit ici — et, depuis l'itération 5 de
 * `production`, dans `reprendre` aussi, au même rang et pour la même raison : une
 * bascule qui ouvre un intervalle sur une séance que l'Accueil ne montre pas doit
 * emmener le pointeur avec elle, sans quoi la carte désigne la séance que l’artisane
 * vient justement de mettre en pause.
 */
export async function demarrerImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — demarrer appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Préconditions relues **dans** la section critique, comme partout ailleurs :
	// c'est ce qui rend le second déclenchement inoffensif.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	const intervalleViseCetteSeance =
		actif !== null && actif.cible.type === 'seance' && actif.cible.idSeance === idSeance

	if (intervalleViseCetteSeance && seanceLue.statut === 'demarre') {
		// Second déclenchement d'un démarrage déjà réussi : rien à faire.
		return seanceLue
	}
	if (intervalleViseCetteSeance) {
		// L'intervalle vise déjà cette séance, mais son statut n'a jamais franchi
		// nouveau→demarre : un stockage incohérent, pas une reprise. Le rendre tel
		// quel (comme le ferait une idempotence trop large) dissimulerait l'anomalie
		// indéfiniment — `demarrerImpl` résoudrait « avec succès » sans jamais avoir
		// écrit la transition, l'écran repartirait sur `nouveau` à chaque réouverture
		// (revue tech-lead PR, production-it3). Exposée, comme partout ailleurs.
		throw new Error(
			`SeanceService — demarrer trouve un intervalle actif visant déjà « ${idSeance} » dont le statut est resté « ${seanceLue.statut} » au lieu de « demarre » : stockage incohérent`,
		)
	}
	if (seanceLue.statut !== 'nouveau') {
		throw new Error(
			`SeanceService — demarrer n'accepte qu'une séance nouvelle, « ${idSeance} » est « ${seanceLue.statut} »`,
		)
	}

	const debut = maintenant()
	const absorption = actif === null ? null : await preparerAbsorption(persistance, actif, debut)

	const avant = seanceLue.statut
	const apres = franchir(avant, 'demarrer')
	const seanceDemarree: Seance = { ...seanceLue, statut: apres }
	const intervalle: IntervalleActif = {
		cible: { type: 'seance', idSeance },
		debut,
	}
	const pointeur: PointeurSeanceCourante = { idSeance }

	await persistance.ecrireAtomiquement([
		...(absorption === null ? [] : absorption.ecritures),
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceDemarree },
		{ operation: 'set', cle: cleSeanceCourante(), valeur: pointeur },
		{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
	])

	annoncerSeanceAbsorbee(bus, absorption)
	bus.emettre('seance:statut-change', { idSeance, avant, apres })
	if (absorption !== null) {
		bus.emettre('chrono:arrete', absorption.arret)
	}
	bus.emettre('chrono:demarre', { cible: intervalle.cible, debut })

	return seanceDemarree
}

export async function creerEtDemarrerImpl(
	deps: DependancesSeanceService,
	reference: string,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	const referenceNettoyee = reference.trim()
	if (referenceNettoyee === '') {
		// Refus explicite plutôt qu'une séance sans nom : elle serait
		// indistinguable dans la liste de production et dans les moyennes par
		// référence. L'interface a son propre garde-fou (bouton atténué,
		// CA-CHR-3) ; celui-ci tient même si un appelant l'oublie.
		throw new Error('SeanceService — une séance exige un nom de création non vide')
	}

	// Précondition relue **dans** la section critique. À l'itération 5 de
	// `chronometre`, un intervalle visant une AUTRE séance faisait **lever**
	// (KR-010) : deux séances actives étaient hors périmètre tant qu'aucun écran n'y
	// menait. L'itération 3 de `production` y mène — l'intervalle est désormais
	// absorbé comme l'est un « Autre », et pour la même raison (spec consolidée
	// § 1.3, l.58). Ce qui reste interdit est l'écrasement silencieux d'origine :
	// l'écoulé de l'intervalle absorbé est versé, jamais perdu.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	const instant = maintenant()
	const absorption = actif === null ? null : await preparerAbsorption(persistance, actif, instant)
	const seanceCreee: Seance = {
		id: genererId(instant),
		reference: referenceNettoyee,
		// Transition « nouveau + démarrer → démarré » (spec consolidée § 1.3,
		// épinglée dans `regles.golden.test.ts`). La séance naît déjà démarrée :
		// l'écran Accueil n'a pas d'état « créée mais pas lancée » à l'it1.
		statut: 'demarre',
		quantite: null,
		prixUnitaire: null,
		creeeLe: instant,
	}
	const intervalle: IntervalleActif = {
		cible: { type: 'seance', idSeance: seanceCreee.id },
		debut: instant,
	}
	const pointeur: PointeurSeanceCourante = { idSeance: seanceCreee.id }

	// Tout ou rien, sur les **trois** clés (jusqu'à cinq en cas d'absorption) : une
	// séance sans intervalle serait figée, un intervalle sans séance serait un
	// compteur orphelin qui tourne sur rien, et un pointeur manquant ferait
	// disparaître la carte de l'Accueil dès la première pause — l'intervalle, lui,
	// aura été effacé. Le temps absorbé est posé AVANT que son intervalle ne soit
	// remplacé, même invariant que la pause (KR-003).
	await persistance.ecrireAtomiquement([
		...(absorption === null ? [] : absorption.ecritures),
		{ operation: 'set', cle: cleSeance(seanceCreee.id), valeur: seanceCreee },
		{ operation: 'set', cle: cleSeanceCourante(), valeur: pointeur },
		{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
	])

	// Après résolution de la persistance, dans cet ordre : un auditeur de
	// `chrono:demarre` qui relit le stockage doit déjà y trouver la séance. Les
	// faits de la séance absorbée passent devant (ce qui s'arrête avant ce qui
	// commence), puis le fait de la séance créée, puis les faits chronomètre,
	// `chrono:arrete` avant `chrono:demarre` — l'exclusivité se lit dans la suite
	// des événements.
	annoncerSeanceAbsorbee(bus, absorption)
	bus.emettre('seance:creee', {
		idSeance: seanceCreee.id,
		reference: seanceCreee.reference,
		instant,
	})
	if (absorption !== null) {
		bus.emettre('chrono:arrete', absorption.arret)
	}
	bus.emettre('chrono:demarre', { cible: intervalle.cible, debut: intervalle.debut })

	return seanceCreee
}

/**
 * Rouvre un intervalle sur une séance **en pause ou terminée**, à l'instant courant.
 *
 * Les deux statuts, depuis l'itération 5 de `production` : la § 1.3 de la spec
 * consolidée porte désormais une septième transition, `Terminé + Reprendre →
 * Démarré` (l.54, amendement ADD-01 daté sous le tableau ; CA-LST-8). C'est le
 * registre qui l'autorise, jamais une garde écrite ici — `franchir(avant,
 * 'reprendre')` reste la seule autorité, et refuse toujours `nouveau` (qui passe
 * par `demarrer`) et `archive`.
 *
 * **No-op idempotent** — et à une seule condition : l'intervalle actif vise déjà
 * cette séance **et** son statut est `demarre`. Rouvrir l'intervalle écraserait sa
 * borne de début, donc effacerait du temps déjà chronométré (KR-009 étendu).
 *
 * **Lève** si l'intervalle vise déjà cette séance sans que son statut ait franchi
 * vers `demarre` : c'est un stockage incohérent, pas une reprise. Même classe
 * d'anomalie et même refus que `demarrerImpl` (production-it5.plan.md § 8,
 * désaccord 3) — la réparer en silence dissimulerait l'incohérence et émettrait
 * deux `seance:statut-change` contradictoires sur le même identifiant.
 *
 * L'intervalle actif est **absorbé** quelle que soit sa cible (spec consolidée
 * § 1.3 : « démarrer ou reprendre l'un met automatiquement en pause celui qui était
 * actif ») : un « Autre » voit son écoulé versé dans `autre/<jour>/<id>` — le geste
 * de l’artisane qui reprend depuis l'état `attenteAutre` — et une AUTRE séance passe en
 * `pause` au sens plein, journée flushée et statut réécrit, à la borne exacte de la
 * reprise.
 *
 * `chrono/seance-courante` est **réécrit**, comme dans `demarrerImpl`. Il ne
 * l'était pas jusqu'à cette itération, sur une précondition explicite : « cette
 * bascule n'est appelée que sur la séance déjà pointée (carte de l'Accueil) ». La
 * liste de Production la rend fausse — une ligne quelconque peut être reprise, et
 * laisser le pointeur en arrière ferait montrer par l'Accueil la séance que l’artisane
 * vient justement de mettre en pause.
 *
 * `{ ...seanceLue, statut: apres }` : `quantite` et `prixUnitaire` sont **repris
 * tels quels**, jamais réinitialisés (CA-LST-9). Ce n'est pas une conséquence
 * heureuse du spread, c'est le contrat — une séance reprise depuis `termine` porte
 * la saisie de sa clôture précédente, que la clôture suivante pré-remplit.
 *
 * Une seule transaction, ordre de KR-003 : écritures d'absorption → `seance/<id>` →
 * `chrono/seance-courante` → `chrono/intervalle-actif`, **en dernier**.
 */
export async function reprendreImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — reprendre appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Préconditions relues **dans** la section critique, comme partout ailleurs :
	// c'est ce qui rend le second déclenchement inoffensif.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	const intervalleViseCetteSeance =
		actif !== null && actif.cible.type === 'seance' && actif.cible.idSeance === idSeance

	if (intervalleViseCetteSeance && seanceLue.statut === 'demarre') {
		// Second déclenchement d'une reprise déjà faite : la séance est déjà
		// dans l'état demandé, et un nouvel intervalle écraserait la borne de
		// début du premier — donc effacerait du temps déjà chronométré.
		return seanceLue
	}
	if (intervalleViseCetteSeance) {
		// L'intervalle vise déjà cette séance, mais son statut n'a jamais franchi
		// vers `demarre` : un stockage incohérent, pas une reprise. Le rendre tel
		// quel (idempotence trop large) dissimulerait l'anomalie indéfiniment, et le
		// « réparer » en réécrivant la transition en émettrait une seconde,
		// contradictoire, sur le même identifiant. Exposé, comme dans `demarrerImpl`.
		throw new Error(
			`SeanceService — reprendre trouve un intervalle actif visant déjà « ${idSeance} » dont le statut est resté « ${seanceLue.statut} » au lieu de « demarre » : stockage incohérent`,
		)
	}

	const debut = maintenant()
	// L'intervalle en cours est absorbé, qu'il vise « Autre » ou une AUTRE séance —
	// une seule règle, celle de la spec consolidée § 1.3, jamais deux règles
	// divergentes sur le même contrat produit.
	const absorption = actif === null ? null : await preparerAbsorption(persistance, actif, debut)
	const avant = seanceLue.statut
	// `pause` et `termine` passent, `nouveau` et `archive` lèvent — c'est le
	// registre qui tranche, et lui seul (aucune précondition recopiée ici).
	const apres = franchir(avant, 'reprendre')
	// Spread : `quantite` et `prixUnitaire` traversent la reprise intacts (CA-LST-9).
	const seanceReprise: Seance = { ...seanceLue, statut: apres }
	const intervalle: IntervalleActif = {
		cible: { type: 'seance', idSeance },
		debut,
	}
	const pointeur: PointeurSeanceCourante = { idSeance }

	// Ordre de KR-003 : le temps absorbé est posé AVANT que l'intervalle ne soit
	// remplacé — une reprise ratée ne perd pas de temps, elle n'a pas lieu. Le
	// pointeur est écrit DANS cette transaction, jamais à côté : écrit dehors, il
	// pourrait survivre à une reprise qui n'a pas eu lieu.
	await persistance.ecrireAtomiquement([
		...(absorption === null ? [] : absorption.ecritures),
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceReprise },
		{ operation: 'set', cle: cleSeanceCourante(), valeur: pointeur },
		{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
	])

	annoncerSeanceAbsorbee(bus, absorption)
	bus.emettre('seance:statut-change', { idSeance, avant, apres })
	if (absorption !== null) {
		bus.emettre('chrono:arrete', absorption.arret)
	}
	bus.emettre('chrono:demarre', { cible: intervalle.cible, debut })

	return seanceReprise
}
