import type { OperationAtomique } from '../PersistenceService'
import {
	cleChronoIntervalleActif,
	cleSeance,
	cleSeanceCourante,
	idSeanceDeLaCleJournee,
	PREFIXE_AUTRE,
	PREFIXE_JOURNEE,
} from '../persistenceKeys'
import type {
	DependancesSeanceService,
	EntreeAutre,
	IntervalleActif,
	PointeurSeanceCourante,
	Seance,
} from '../SeanceService'

import { franchir } from './bascules'

/**
 * Retrait d'une séance — archivage et suppression (CA-FIN-8, CA-FIN-9).
 *
 * Fichier distinct de `bascules.ts` (765 lignes) : y loger ces deux
 * implémentations l'aurait poussé au-delà du bloqueur de fusion de 800 lignes
 * (docs/WORKFLOW.md, même dette et même parade que KR-015). Ce n'est pas un
 * découpage thématique, c'est la contrainte de taille appliquée avant de la
 * franchir plutôt qu'après.
 *
 * Trois propriétés, dont **une seule** vaut encore pour les deux bascules depuis
 * l'itération 4 de `production` :
 *
 *  · **aucune clé `chrono/*`** n'est lue ni écrite — ni `intervalle-actif`, ni
 *    `seance-courante` : c'est vrai d'`archiverImpl` **et de lui seul**. Archiver
 *    une séance close pendant qu'un « Autre » tourne ne verse rien, n'efface rien,
 *    et ne fait pas disparaître de l'Accueil la carte d'une tout autre séance
 *    (KR-011 / KR-023) ; une clé qu'on ne lit pas est une clé qu'on ne peut pas
 *    écraser, et c'est l'assertion sur les clés **lues** qui tient cette
 *    propriété, pas une intention. `supprimerImpl` a cessé de la partager le jour
 *    où CA-LST-3 lui a ouvert tous les statuts (KR-025) : supprimer une séance qui
 *    tourne DOIT arrêter son chronomètre, sans quoi l'intervalle resterait ouvert
 *    sur une séance qui n'existe plus. La règle n'a pas disparu, elle s'est
 *    inversée — et seulement pour la séance visée, jamais pour une autre ;
 *
 *  · **aucune horloge**, ni injectée ni ambiante : rien ici ne calcule de durée
 *    (CA-TEC-3). `deps.maintenant` n'est pas déstructuré, et c'est délibéré — y
 *    compris dans la suppression élargie, qui **abandonne** l'écoulé de
 *    l'intervalle purgé plutôt que de le verser (voir `supprimerImpl`) ;
 *
 *  · **une seule transaction** par bascule, l'ancre `seance/<id>` traitée en
 *    dernier. Même invariant qu'à la pause (KR-003), lu à l'envers : la séance est
 *    ce par quoi ses journées et ses entrées « Autre » se retrouvent, donc
 *    l'effacer en premier laisserait — sur un échec à mi-lot — des journées que
 *    plus rien ne peut atteindre. Une suppression ratée n'a pas lieu ; elle ne
 *    laisse pas de moitié.
 */

/** Une entrée « Autre » et la clé sous laquelle elle est rangée. */
type EntreeAutreSituee = {
	readonly cle: string
	readonly entree: EntreeAutre
}

/**
 * Archive une séance terminée (CA-FIN-8) : elle sort de la liste des séances
 * terminées mais reste comptée partout ailleurs.
 *
 * La précondition n'est **pas** réécrite à la main : c'est `TRANSITIONS` qui
 * refuse les quatre autres statuts, via `franchir`. La spec consolidée § 1.3
 * (l.53, « Terminé | Archiver | Archivé ») est la seule source de cette règle, et
 * elle est épinglée dans `regles.golden.test.ts` — une garde recopiée ici en
 * serait une seconde copie, qui divergerait sans que la table dorée le voie.
 *
 * Aucune donnée n'est perdue : les journées de travail restent, les entrées
 * « Autre » liées aussi, et les rapports périodiques comme les moyennes par
 * référence continuent de compter la séance (spec consolidée § 1.5, l.85). C'est
 * ce qui distingue archiver de supprimer, et pourquoi le dialogue d'archivage
 * n'est pas destructif.
 */
export async function archiverImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<Seance> {
	const { persistance, bus } = deps

	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		// Référence pendante : exposée à voix haute, jamais réparée en silence —
		// même contrat que `pauser`, `reprendre`, `terminer` et `modifier`.
		throw new Error(`SeanceService — archiver appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Précondition relue **dans** la section critique, comme partout ailleurs :
	// c'est ce qui décide, à cet instant précis, de ce qui entre dans la
	// transaction. Un second déclenchement lit alors une séance déjà `archive` et
	// se fait refuser par le registre.
	const avant = seanceLue.statut
	const apres = franchir(avant, 'archiver')
	const seanceArchivee: Seance = { ...seanceLue, statut: apres }

	// Une seule opération, mais par la transaction quand même : `seance/<id>`
	// s'écrit depuis plusieurs bascules, et un `set` direct en ferait un chemin
	// d'écriture de plus, hors de l'atomicité que toutes les autres partagent.
	await persistance.ecrireAtomiquement([
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceArchivee },
	])

	// Après résolution de la persistance : un auditeur qui relit le stockage doit y
	// trouver le statut que l'événement annonce. Aucun événement nouveau —
	// `seance:statut-change` porte déjà exactement ce fait (plan it5 § 4).
	bus.emettre('seance:statut-change', { idSeance, avant, apres })

	return seanceArchivee
}

/**
 * Efface définitivement une séance et ses journées de travail (CA-FIN-9, CA-LST-3).
 *
 * **Accepte tous les statuts** depuis l'itération 4 de `production`. La garde
 * `termine | archive` écrite ici jusque-là est retirée : le doc de critères § 5
 * (CA-LST-3/-4) fait du balayage d'une ligne de liste un geste ouvert à toute
 * séance, et l'interdire rendrait indélébile une séance créée par erreur — sans
 * la clôturer d'abord frauduleusement, ce que CA-FIN-3 empêche en exigeant un prix
 * strictement positif. Aucune garde de statut n'est reconstruite ailleurs :
 * « supprimer » n'est toujours pas une `ActionSeance` de la spec consolidée § 1.3,
 * donc `TRANSITIONS` n'a rien à en dire — la suppression n'est pas un état de la
 * vie d'une séance, c'est sa sortie de l'appareil.
 *
 * **Le chronomètre de la séance visée est arrêté dans la même transaction**
 * (KR-025) : `chrono/seance-courante` part si son pointeur vise cette séance,
 * `chrono/intervalle-actif` part si sa cible est `{ type: 'seance', idSeance }`.
 * C'est l'exact inverse de KR-011 / KR-023, et volontairement : ce que ces deux-là
 * protègent est le chronomètre d'**une autre** cible — un « Autre » qui tourne, la
 * carte d'une tout autre séance —, jamais celui de la séance qu'on est en train
 * d'effacer. Laisser l'intervalle ouvert le ferait pointer vers une séance qui
 * n'existe plus : une référence pendante écrite de notre propre main, alors que le
 * produit s'engage à les exposer, pas à les fabriquer. Les deux clés sont relues
 * **ici**, dans la section critique — jamais avant l'appel : c'est cet instant-là
 * qui décide de ce qui entre dans la transaction.
 *
 * **L'écoulé de l'intervalle purgé est abandonné**, jamais versé dans une journée
 * — seule bascule du service à faire ce choix, et il se lit à l'envers de KR-003
 * (plan it4 § 8, désaccord 1). Verser reviendrait à écrire une `journee/<jour>/
 * <idSeance>` que la même transaction efface deux opérations plus loin : personne
 * ne pourrait jamais la lire. Rien n'est perdu qui puisse être retrouvé — c'est ce
 * que « supprimer » veut dire, et c'est ce que le dialogue de confirmation annonce.
 *
 * **Les entrées « Autre » liées ne sont jamais effacées** (KR-014). Leur
 * `idSeanceLiee` retombe à `null` et elles restent, à la milliseconde près, là où
 * elles étaient : la spec consolidée § 1.4 (l.64) dit qu'une interruption
 * « compte dans les statistiques de la période dans tous les cas ». Effacer le
 * temps d'une pause-café parce que la séance qu'elle interrompait disparaît
 * retirerait à l’artisane du temps de travail réellement passé — et le total du jour
 * (`cumulDuJour`) est lu par préfixe de jour, jamais par `idSeanceLiee`, donc rien
 * en aval ne compenserait la perte.
 *
 * Ne rend rien et **n'émet rien** : aucun consommateur d'un `seance:supprimee`
 * n'existe (plan it5 § 8, désaccord 10 — même doctrine que `modifier`), et pas
 * davantage de `chrono:arrete` : cet événement porte un écoulé versé dans un jour,
 * et il n'y en a pas ici. Un appel répété lève sur « séance inconnue », la
 * référence orpheline étant exposée plutôt qu'absorbée.
 */
export async function supprimerImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<void> {
	const { persistance } = deps

	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — supprimer appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Les deux préconditions de chronomètre se relisent **dans** la section
	// critique, comme partout ailleurs : c'est ce qui décide, à cet instant précis,
	// de ce qui entre dans la transaction — et ce qui rend un second déclenchement
	// inoffensif (il ne trouve plus la séance et le dit).
	const pointeur = await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())
	const pointeurViseCetteSeance = pointeur !== null && pointeur.idSeance === idSeance

	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	// `cible.type === 'seance'` d'abord : un intervalle `{ type: 'autre' }` n'est
	// jamais touché, même quand son `idSeanceLiee` désigne la séance supprimée. Le
	// temps « Autre » en cours appartient à l’artisane, pas à la séance qu'il
	// interrompait — même règle que KR-014 pour les entrées « Autre » déjà closes.
	const intervalleViseCetteSeance =
		actif !== null && actif.cible.type === 'seance' && actif.cible.idSeance === idSeance

	// Balayage de `journee/` toutes journées confondues : l'axe de la clé est le
	// jour d'abord (`persistenceKeys.ts`), donc retrouver les journées d'UNE séance
	// se replie sur un balayage — accepté sans index tant que le volume reste local
	// et mono-utilisatrice (KR-012), exactement comme dans `detailSeance`.
	//
	// Le filtre porte sur le **dernier segment** de la clé, jamais sur une
	// sous-chaîne : `cle.includes('a1')` effacerait aussi les journées de `a12`, et
	// rien nulle part ne le dirait.
	const clesJournee = await persistance.keys(PREFIXE_JOURNEE)
	const journeesAEffacer = clesJournee
		.filter((cle) => idSeanceDeLaCleJournee(cle) === idSeance)
		// L'ordre rendu par `keys()` n'est pas un contrat de `PersistenceService` :
		// le tri est ici pour que la transaction soit la même d'un moteur à l'autre.
		.sort()

	// Les entrées « Autre » ne portent pas la séance dans leur clé (`autre/<jour>/
	// <id>`, où `<id>` est celui de l'entrée) : le lien vit dans la valeur. Il faut
	// donc les lire pour savoir lesquelles délier — même coût de balayage, même
	// justification.
	const clesAutre = await persistance.keys(PREFIXE_AUTRE)
	const luesAutre = await Promise.all(
		[...clesAutre].sort().map(async (cle) => ({
			cle,
			entree: await persistance.get<EntreeAutre>(cle),
		})),
	)
	// Une clé énumérée dont la valeur a disparu entre les deux lectures ne fait pas
	// échouer la suppression : elle n'a rien à délier — même parade que
	// `cumulDuJour` et `referencesFrequentes`.
	const aDelier = luesAutre.filter(
		(situee): situee is EntreeAutreSituee =>
			situee.entree !== null && situee.entree.idSeanceLiee === idSeance,
	)

	const operations: readonly OperationAtomique[] = [
		// KR-014 — délestage d'abord : l'entrée est réécrite, jamais retirée. Ses deux
		// bornes absolues sont recopiées telles quelles, donc sa durée ne bouge pas
		// d'une milliseconde.
		...aDelier.map(({ cle, entree }) => ({
			operation: 'set' as const,
			cle,
			valeur: { ...entree, idSeanceLiee: null } satisfies EntreeAutre,
		})),
		...journeesAEffacer.map((cle) => ({ operation: 'remove' as const, cle })),
		// KR-025 — les deux clés de chronomètre, chacune sous SA condition et jamais
		// sous celle de l'autre : une séance en `pause` est pointée par l'Accueil sans
		// qu'aucun intervalle ne la vise, et un « Autre » peut tourner pendant que la
		// carte montre encore cette séance-ci. Les lier ferait effacer l'un pour l'autre.
		...(pointeurViseCetteSeance
			? [{ operation: 'remove' as const, cle: cleSeanceCourante() }]
			: []),
		...(intervalleViseCetteSeance
			? [{ operation: 'remove' as const, cle: cleChronoIntervalleActif() }]
			: []),
		// L'ancre en dernier : tant qu'elle est là, ce qui l'entoure est atteignable.
		{ operation: 'remove' as const, cle: cleSeance(idSeance) },
	]

	await persistance.ecrireAtomiquement(operations)
}
