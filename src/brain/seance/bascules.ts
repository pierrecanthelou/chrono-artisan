import type { AppEvents } from '../EventBus'
import type { OperationAtomique, PersistenceService } from '../PersistenceService'
import {
	cleAutre,
	cleChronoIntervalleActif,
	cleJournee,
	cleSeance,
	cleSeanceCourante,
} from '../persistenceKeys'
import { TRANSITIONS, type ActionSeance, type CibleChrono, type StatutSeance } from '../regles'
import type {
	DependancesSeanceService,
	EntreeAutre,
	EntreeJournee,
	IntervalleActif,
	PointeurSeanceCourante,
	SaisieCloture,
	Seance,
} from '../SeanceService'
import {
	appliquerAjustementsJournees,
	cleJour,
	cumulerIntervalle,
	dureeEcoulee,
	type JourISO,
} from '../utils/temps'

/**
 * Bascules d'état d'une séance — les **écritures** du `SeanceService` qui ferment
 * ou remplacent un intervalle, plus les primitives que toutes partagent.
 *
 * Ce fichier est né d'un split **mécanique** de `SeanceService.ts` (KR-015 : 821
 * lignes, au-dessus du bloqueur de fusion de 800). Rien n'y a changé de
 * comportement : les cinq implémentations d'écriture et leurs trois auxiliaires
 * privés ont été déplacés tels quels, la lecture de leurs dépendances passant d'une
 * fermeture lexicale à un paramètre `deps` explicite.
 *
 * Second split, même geste et même motif, à l'itération 3 de `production` : les
 * quatre bascules qui **ouvrent** un intervalle sur une séance (`creerEtDemarrer`,
 * `creerSansDemarrer`, `demarrer`, `reprendre`) vivent désormais dans
 * `seance/demarrage.ts`, l'ajout des deux nouvelles ayant porté ce fichier à 996
 * lignes. Là encore, aucun comportement n'a changé et aucun test existant n'a été
 * modifié pour le prouver.
 *
 * Quatre primitives sont **exportées** pour ce voisin — `franchir`, `fermerAutre`,
 * `preparerPause`, `genererId`. Le partage ne va que dans ce sens : `demarrage.ts`
 * importe d'ici, jamais l'inverse.
 *
 * Ce qui **n'est pas** ici, et délibérément :
 *  · la file sérialisante `enSerie` — elle est la section critique du service, donc
 *    l'état d'une instance, pas une fonction libre. Deux files seraient la course
 *    que KR-003 et KR-009 ont fermée ;
 *  · les lectures pures (`seanceCourante`, `cumulDuJour`, `detailSeance`…) — elles
 *    n'écrivent rien, n'émettent rien, et ne passent pas par la file.
 *
 * Chaque `…Impl` reçoit `deps` en premier paramètre : l'horloge y est **injectée**,
 * jamais lue ici (KR-002, CA-TEC-3).
 */

/** Cible « autre » de l'intervalle actif, extraite pour les signatures internes. */
type CibleAutre = Extract<CibleChrono, { type: 'autre' }>

/**
 * Identifiant stable d'un enregistrement — jamais un nom de référence, qui n'est
 * ni unique ni immuable.
 *
 * Construit sur l'instant injecté (donc lisible et trié chronologiquement) plus un
 * suffixe aléatoire, qui est ce qui garantit l'unicité de deux enregistrements
 * créés dans la même milliseconde. `crypto.randomUUID` serait plus canonique mais
 * est absent de jsdom : le remplacer par une rustine de test ferait diverger le
 * code testé du code livré, exactement là où on cherche une garantie.
 *
 * Sert aux séances comme aux entrées « Autre ». Les deux vivent dans des espaces
 * de clés séparés — aucune collision à craindre entre eux, et le tri
 * chronologique reste vrai à l'intérieur de chacun.
 */
export function genererId(instant: number): string {
	const suffixe = Math.random().toString(36).slice(2, 10)
	return `${instant.toString(36)}-${suffixe}`
}

/**
 * Ce que produit la fermeture d'un intervalle « Autre » : son écriture et le fait
 * à annoncer. Les deux d'un bloc parce qu'ils doivent rester cohérents — la
 * première entre dans la transaction de la bascule en cours, le second part après
 * elle.
 */
type FermetureAutre = {
	readonly ecriture: OperationAtomique
	readonly arret: AppEvents['chrono:arrete']
}

/**
 * Referme un intervalle « Autre » **sans rien écrire** : l'appelant place
 * `ecriture` dans SA transaction — un seul `ecrireAtomiquement` par bascule — et
 * émet `arret` une fois celle-ci résolue.
 *
 * `chrono/intervalle-actif` n'est pas touché ici, et c'est le point : `arreterAutre`
 * l'efface, `creerEtDemarrer`/`reprendre` le remplacent par le leur. L'unicité de
 * la clé fait que ces deux gestes sont le même geste, et qu'aucun chemin ne peut
 * laisser deux intervalles ouverts (KR-001).
 *
 * Le jour est celui du **début**, même règle que `cumulerIntervalle` : un
 * intervalle à cheval sur minuit appartient à son jour de début (doc de critères
 * § 14, point ouvert nº 4, tranché).
 */
export function fermerAutre(cible: CibleAutre, debut: number, fin: number): FermetureAutre {
	const jour = cleJour(debut)
	const entree: EntreeAutre = {
		// Sur la borne de DÉBUT : `autre/<jour>/<id>` se trie alors
		// chronologiquement à l'intérieur du jour, ce dont vivra le rapport
		// périodique (spec consolidée § 1.5).
		id: genererId(debut),
		debut,
		fin,
		idSeanceLiee: cible.idSeanceLiee,
	}
	return {
		ecriture: { operation: 'set', cle: cleAutre(jour, entree.id), valeur: entree },
		arret: { cible, debut, fin, jour, dureeEcouleeMs: dureeEcoulee(debut, fin) },
	}
}

/**
 * Franchissement d'une transition de la machine à états — **exporté** depuis
 * l'itération 5 de `cloture`, où `seance/retrait.ts` en devient le second appelant
 * (`archiver` franchit `terminé → archivé`).
 *
 * `regles.ts` est un fichier de **données** par contrat (sa contrepartie est la
 * table dorée) : la fonction qui les consomme n'y a pas sa place, et elle ne
 * remonte pas non plus dans `brain/utils/` — elle reste avec les bascules dont
 * elle est la garde, au plus près de ce qu'elle refuse.
 *
 * Ce qui n'est pas dans `TRANSITIONS` est interdit : mettre en pause une séance
 * terminée ou archivée est refusé ici, pas laissé passer pour être découvert plus
 * tard dans un rapport faux. C'est aussi ce qui évite qu'une bascule réécrive à la
 * main une précondition que le registre porte déjà — deux copies d'une machine à
 * états divergent, et la table dorée n'en épingle qu'une.
 */
export function franchir(depuis: StatutSeance, action: ActionSeance): StatutSeance {
	const transition = TRANSITIONS.find((t) => t.depuis === depuis && t.action === action)
	if (transition === undefined) {
		throw new Error(
			`SeanceService — transition interdite : « ${depuis} » ne connaît pas l'action « ${action} »`,
		)
	}
	return transition.vers
}

/**
 * Ce que coûte le versement d'un intervalle de fabrication dans sa journée :
 * l'écriture cumulée et les deux faits à annoncer.
 *
 * Extrait de `preparerPause` à l'itération 1 de `cloture` : `terminer` verse
 * exactement le même temps de la même façon, mais ne franchit pas la même
 * transition et ne réécrit pas la séance pareillement. Le flush est ce que les
 * deux partagent — et deux copies de cette addition divergeraient au premier
 * ajustement, sans que le double comptage se voie à l'œil nu.
 */
type FlushJournee = {
	readonly ecriture: OperationAtomique
	readonly journee: AppEvents['journee:maj']
	readonly arret: AppEvents['chrono:arrete']
}

async function preparerFlushJournee(
	persistance: PersistenceService,
	idSeance: string,
	debut: number,
	fin: number,
): Promise<FlushJournee> {
	// La lecture du cumul existant se fait hors transaction — c'est précisément
	// la brèche que la file sérialisante ferme.
	const entreeExistante = await persistance.get<EntreeJournee>(
		cleJournee(cleJour(debut), idSeance),
	)
	const { jour, dureeCumuleeMs } = cumulerIntervalle(
		debut,
		fin,
		// `?? 0` et non `|| 0` : une entrée à zéro milliseconde est une entrée
		// existante, pas une entrée absente.
		entreeExistante?.dureeCumuleeMs ?? 0,
	)
	const entreeMaj: EntreeJournee = { idSeance, jour, dureeCumuleeMs }

	return {
		ecriture: { operation: 'set', cle: cleJournee(jour, idSeance), valeur: entreeMaj },
		journee: { idSeance, jour, dureeCumuleeMs },
		arret: {
			cible: { type: 'seance', idSeance },
			debut,
			fin,
			jour,
			dureeEcouleeMs: dureeEcoulee(debut, fin),
		},
	}
}

/**
 * Tout ce que coûte la mise en pause d'une séance dont l'intervalle tourne : les
 * deux écritures (journée cumulée, statut) et les trois faits à annoncer.
 *
 * Extrait parce que `pauser` et `demarrerAutre` doivent produire **exactement**
 * le même effet : basculer sur « Autre » met la séance en pause au sens plein
 * (spec consolidée § 1.3, l.58), elle ne fait pas « à peu près » la même chose.
 * Deux copies de ce calcul divergeraient au premier ajustement — le double
 * comptage de temps ne se voit pas à l'œil nu.
 *
 * L'effacement de `chrono/intervalle-actif` n'en fait délibérément pas partie :
 * `pauser` l'efface, `demarrerAutre` le remplace, et c'est **la seule**
 * différence entre les deux gestes.
 */
export async function preparerPause(
	persistance: PersistenceService,
	seanceLue: Seance,
	debut: number,
	fin: number,
): Promise<{
	readonly seance: Seance
	readonly ecritures: readonly OperationAtomique[]
	readonly journee: AppEvents['journee:maj']
	readonly statut: AppEvents['seance:statut-change']
	readonly arret: AppEvents['chrono:arrete']
}> {
	const idSeance = seanceLue.id
	const flush = await preparerFlushJournee(persistance, idSeance, debut, fin)

	const avant = seanceLue.statut
	const apres = franchir(avant, 'pause')
	const seance: Seance = { ...seanceLue, statut: apres }

	return {
		seance,
		// KR-003, ordre arrêté au raffinage it3 : journée d'abord, séance ensuite.
		// L'intervalle vient après, chez l'appelant, et **en dernier**.
		ecritures: [flush.ecriture, { operation: 'set', cle: cleSeance(idSeance), valeur: seance }],
		journee: flush.journee,
		statut: { idSeance, avant, apres },
		arret: flush.arret,
	}
}

export async function pauserImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — pauser appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Précondition relue **dans** la section critique, jamais avant : c'est ce
	// qui rend le second déclenchement inoffensif. Un intervalle absent, ou qui
	// vise une autre cible, veut dire que la pause a déjà eu lieu (ou qu'elle ne
	// concerne pas cette séance) — no-op, aucune écriture, aucun événement.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	if (actif === null || actif.cible.type !== 'seance' || actif.cible.idSeance !== idSeance) {
		return seanceLue
	}

	const fin = maintenant()
	const pause = await preparerPause(persistance, seanceLue, actif.debut, fin)

	// KR-003, ordre arrêté au raffinage it3 : journée → séance → effacement de
	// l'intervalle, **en dernier**. Dexie rend l'ordre non observable de
	// l'extérieur (tout ou rien), mais il encode l'invariant lisiblement —
	// l'intervalle n'est relâché qu'une fois son temps posé — et il donne à
	// l'échec la seule sémantique acceptable : une pause ratée ne perd pas de
	// temps, elle n'a pas lieu. `chrono/seance-courante` n'est pas touché : la
	// carte doit survivre à la pause, c'est la raison d'être du pointeur.
	await persistance.ecrireAtomiquement([
		...pause.ecritures,
		{ operation: 'remove', cle: cleChronoIntervalleActif() },
	])

	bus.emettre('journee:maj', pause.journee)
	bus.emettre('seance:statut-change', pause.statut)
	bus.emettre('chrono:arrete', pause.arret)

	return pause.seance
}

export async function demarrerAutreImpl(deps: DependancesSeanceService): Promise<void> {
	const { persistance, bus, maintenant } = deps
	// Précondition relue **dans** la section critique, comme partout ailleurs :
	// c'est ce qui rend le second déclenchement inoffensif, et c'est aussi ce qui
	// permet à cette méthode de n'avoir aucun argument — ce qui tourne se lit
	// dans le stockage, l'appelant n'a rien à transmettre.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	if (actif !== null && actif.cible.type === 'autre') {
		// « Autre » tourne déjà : rouvrir l'intervalle écraserait sa borne de début
		// et effacerait du temps déjà chronométré (KR-009 étendu). No-op, aucune
		// écriture, aucun événement — un double-tap n'est pas une erreur.
		return
	}

	// Ce qui reste à traiter, ramené à deux cas : une séance à mettre en pause
	// (identifiant + borne d'ouverture), ou rien du tout.
	const seanceAPauser =
		actif !== null && actif.cible.type === 'seance'
			? { idSeance: actif.cible.idSeance, debut: actif.debut }
			: null

	const instant = maintenant()
	const intervalle: IntervalleActif = {
		// Autonome : aucun geste de l'itération 5 ne rattache « Autre » à une
		// séance. `null` est ici une valeur décidée, pas une valeur manquante.
		cible: { type: 'autre', idSeanceLiee: null },
		debut: instant,
	}

	if (seanceAPauser === null) {
		// Rien à absorber : une seule écriture, mais toujours par la transaction —
		// un `set` direct ferait de `chrono/intervalle-actif` une clé écrite par
		// deux chemins différents, et c'est cette unicité de chemin qui tient
		// KR-001.
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
		])
		bus.emettre('chrono:demarre', { cible: intervalle.cible, debut: instant })
		return
	}

	// Une séance tourne : elle passe en pause au sens plein — journée flushée,
	// statut `pause` — dans la MÊME transaction que l'ouverture d'« Autre » (spec
	// consolidée § 1.3, l.58). Deux transactions rouvriraient exactement la
	// fenêtre de double comptage que KR-003 a fermée.
	const seanceLue = await persistance.get<Seance>(cleSeance(seanceAPauser.idSeance))
	if (seanceLue === null) {
		// Référence pendante : l'intervalle vise une séance qui n'existe plus.
		// Exposée, jamais absorbée en silence — la basculer sur « Autre »
		// emporterait son temps avec elle.
		throw new Error(
			`SeanceService — l'intervalle actif vise une séance inconnue « ${seanceAPauser.idSeance} » : démarrer « Autre » perdrait son temps`,
		)
	}
	const pause = await preparerPause(persistance, seanceLue, seanceAPauser.debut, instant)

	// Même ordre que `pauser` (KR-003) : journée → séance → intervalle en dernier.
	// Seule la dernière opération diffère — un `set` qui remplace, là où `pauser`
	// efface. L'invariant est le même : l'intervalle n'est relâché qu'une fois son
	// temps posé.
	await persistance.ecrireAtomiquement([
		...pause.ecritures,
		{ operation: 'set', cle: cleChronoIntervalleActif(), valeur: intervalle },
	])

	bus.emettre('journee:maj', pause.journee)
	bus.emettre('seance:statut-change', pause.statut)
	bus.emettre('chrono:arrete', pause.arret)
	bus.emettre('chrono:demarre', { cible: intervalle.cible, debut: instant })
}

/**
 * Refuse une saisie de clôture impossible, à voix haute.
 *
 * La quantité est le **diviseur** du rapport unitaire (spec consolidée § 1.5,
 * l.74) : une quantité nulle, négative ou non finie écrite dans la persistance
 * figerait une rentabilité incalculable dans une séance close, que plus rien ne
 * viendrait corriger — `Seance.quantite` est nullable précisément pour ne jamais
 * laisser « pas encore su » se confondre avec « vaut zéro ».
 *
 * Le prix, lui, peut valoir zéro sans absurdité arithmétique (0 €/h est une
 * valeur juste), mais pas être négatif : une création ne rapporte pas moins que
 * rien. L'interface bloque déjà le champ vide, nul ou négatif (CA-FIN-3) ; cette
 * garde tient même si un appelant l'oublie, exactement comme le refus d'un nom de
 * création vide dans `creerEtDemarrer`.
 *
 * Les ajustements de journée (CA-FIN-7) obéissent à la même famille de garde. Une
 * durée négative ou non finie est refusée : le plancher à zéro est posé côté
 * interface par un clamp silencieux, mais l'écrire dans la persistance figerait un
 * temps de fabrication impossible dans une séance close, donc une rentabilité
 * fausse que plus rien ne viendrait corriger. Deux ajustements sur le **même jour**
 * sont refusés aussi : lequel des deux fait foi n'est pas une question que ce
 * service tranche en silence par un dernier-gagne — c'est un appelant qui s'est
 * trompé, et il doit l'apprendre.
 *
 * `verbe` n'entre dans aucune décision : il ne sert qu'à nommer, dans le message,
 * la bascule qui a refusé. La garde est partagée mot pour mot par `terminer` et
 * `modifier` (itération 4) — une seconde copie divergerait au premier ajustement
 * de règle — mais un message qui dirait « terminer » pendant qu'on édite une
 * séance close enverrait celui qui débogue lire le mauvais chemin.
 */
function exigerSaisieValide(saisie: SaisieCloture, verbe: 'terminer' | 'modifier'): void {
	const { quantite, prixUnitaire } = saisie
	if (!Number.isFinite(quantite) || quantite < 1) {
		throw new Error(
			`SeanceService — ${verbe} exige une quantité d'au moins 1 objet, reçue « ${quantite} » : c'est le diviseur du rapport unitaire`,
		)
	}
	if (!Number.isFinite(prixUnitaire) || prixUnitaire < 0) {
		throw new Error(
			`SeanceService — ${verbe} exige un prix unitaire positif ou nul, reçu « ${prixUnitaire} »`,
		)
	}

	const joursVus = new Set<JourISO>()
	for (const ajustement of saisie.ajustementsMs ?? []) {
		if (!Number.isFinite(ajustement.dureeCumuleeMs) || ajustement.dureeCumuleeMs < 0) {
			throw new Error(
				`SeanceService — ${verbe} exige un ajustement de journée positif ou nul, reçu « ${ajustement.dureeCumuleeMs} » pour le jour « ${ajustement.jour} »`,
			)
		}
		if (joursVus.has(ajustement.jour)) {
			throw new Error(
				`SeanceService — ${verbe} refuse deux ajustements pour le même jour « ${ajustement.jour} » : lequel des deux fait foi n'est pas une question qui se tranche en silence`,
			)
		}
		joursVus.add(ajustement.jour)
	}
}

export async function terminerImpl(
	deps: DependancesSeanceService,
	idSeance: string,
	saisie: SaisieCloture,
): Promise<Seance> {
	const { persistance, bus, maintenant } = deps
	exigerSaisieValide(saisie, 'terminer')

	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — terminer appelée sur une séance inconnue « ${idSeance} »`)
	}

	// Les trois préconditions se relisent **dans** la section critique, comme
	// partout ailleurs : c'est ce qui rend le second déclenchement inoffensif et
	// ce qui décide, à cet instant précis, de ce qui entre dans la transaction.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	// KR-011 — l'intervalle n'est flushé, ni effacé, QUE s'il vise cette séance.
	// Un « Autre » qui tourne pendant qu'on clôt une autre séance n'est pas touché :
	// l'effacer emporterait son temps sans erreur ni événement.
	const intervalleViseCetteSeance =
		actif !== null && actif.cible.type === 'seance' && actif.cible.idSeance === idSeance

	const fin = maintenant()
	const flush =
		actif !== null && intervalleViseCetteSeance
			? await preparerFlushJournee(persistance, idSeance, actif.debut, fin)
			: null

	// Le flush du jour en cours et les corrections manuelles de l’artisane composent UNE
	// liste de journées à écrire — une entrée par jour, par jour croissant. Un
	// ajustement **remplace** le cumul de son jour (KR-021) : celui qu'elle vient de
	// corriger à l'écran porte déjà l'écoulé de l'intervalle en cours, et
	// l'additionner compterait ce temps-là deux fois. Un jour qu'aucune entrée ne
	// portait est créé.
	const composition = appliquerAjustementsJournees(
		flush === null ? [] : [flush.journee],
		saisie.ajustementsMs ?? [],
	)
	// `idSeance` est recomposé ici, et pas dans `appliquerAjustementsJournees` : la
	// fonction pure travaille sur des primitives de temps, sans rien connaître des
	// séances ni des clés de persistance — c'est ce qui la garde testable seule et
	// dans le périmètre du score de mutation.
	const journeesAEcrire: readonly EntreeJournee[] = composition.journees.map((journee) => ({
		idSeance,
		jour: journee.jour,
		dureeCumuleeMs: journee.dureeCumuleeMs,
	}))

	const avant = seanceLue.statut
	// Transition « démarré | pause + terminer → terminé » (spec consolidée § 1.3).
	// Clôturer une séance déjà terminée ou archivée est refusé ici, pas laissé
	// passer pour être découvert plus tard dans un rapport faux.
	const apres = franchir(avant, 'terminer')
	const seanceTerminee: Seance = {
		...seanceLue,
		statut: apres,
		quantite: saisie.quantite,
		prixUnitaire: saisie.prixUnitaire,
	}

	// Le pointeur de l'Accueil ne s'efface que s'il vise CETTE séance : le jour où
	// la clôture s'ouvrira depuis une liste (CA-FIN-1, chemin liste), la séance
	// close ne sera pas forcément celle que la carte montre.
	const pointeur = await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())
	const pointeurViseCetteSeance = pointeur !== null && pointeur.idSeance === idSeance

	// Une seule transaction, ordre de KR-003 étendu par KR-011 : journées → séance →
	// pointeur → intervalle **en dernier**. L'invariant est le même qu'à la pause —
	// l'intervalle n'est relâché qu'une fois son temps posé, donc une clôture ratée
	// ne perd pas de temps : elle n'a pas lieu. Les journées ajustées entrent dans
	// CETTE transaction et pas dans une seconde : une correction écrite sans la
	// clôture qui la motive laisserait un temps que plus aucun écran ne justifie.
	await persistance.ecrireAtomiquement([
		...journeesAEcrire.map((entree) => ({
			operation: 'set' as const,
			cle: cleJournee(entree.jour, idSeance),
			valeur: entree,
		})),
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceTerminee },
		...(pointeurViseCetteSeance
			? [{ operation: 'remove' as const, cle: cleSeanceCourante() }]
			: []),
		...(intervalleViseCetteSeance
			? [{ operation: 'remove' as const, cle: cleChronoIntervalleActif() }]
			: []),
	])

	// Après résolution de la persistance, dans l'ordre arrêté au raffinage it3 :
	// `journee:maj` → `seance:statut-change` → `chrono:arrete`. UN `journee:maj` par
	// entrée écrite, dans l'ordre du tableau : un auditeur qui n'en recevrait qu'un
	// pour trois jours réécrits garderait deux journées périmées à l'écran. Sans
	// flush ni ajustement, il n'en part aucun — clôturer une séance déjà en pause
	// n'arrête aucun chronomètre et ne verse aucun temps.
	for (const entree of journeesAEcrire) {
		bus.emettre('journee:maj', entree)
	}
	bus.emettre('seance:statut-change', { idSeance, avant, apres })
	if (flush !== null) {
		bus.emettre('chrono:arrete', flush.arret)
	}

	return seanceTerminee
}

/**
 * Réécrit quantité, prix et journées d'une séance **déjà terminée** (CA-FRM-2).
 *
 * La seule écriture de séance du service qui ne franchit **aucune** transition :
 * pas d'appel à `franchir`, `TRANSITIONS` n'est pas consulté, le statut ressort
 * `termine` tel qu'il est entré. Les quatre autres statuts sont donc refusés ici,
 * à la main, et pas par la machine à états — « modifier » n'est pas une
 * `ActionSeance` de la spec consolidée § 1.3, et lui en inventer une ferait
 * apparaître dans le registre une transition que la spec ne porte pas.
 *
 * Aucune clé `chrono/*` n'est lue ni écrite — ni `intervalle-actif`, ni
 * `seance-courante` (KR-023, famille KR-011). Éditer une séance close pendant
 * qu'un « Autre » tourne ne doit ni verser son temps, ni l'effacer, ni faire
 * disparaître la carte de l'Accueil, qui montre une tout autre séance : rien de
 * ce que fait cette bascule ne concerne un chronomètre.
 *
 * Aucune horloge non plus, et c'est la même raison : il n'y a ici aucune durée à
 * calculer. Les ajustements sont des valeurs **absolues** décidées à l'écran
 * (KR-021) — un ajustement remplace le cumul de son jour, ne s'y ajoute jamais,
 * et un jour qu'aucune entrée ne portait est créé. Une journée absente des
 * ajustements n'est pas touchée : ne rien changer n'est pas la remettre à sa
 * valeur.
 *
 * Une seule transaction, ordre de KR-003 : journées par jour croissant, puis la
 * séance. Puis, après résolution de la persistance, **un `journee:maj` par entrée
 * écrite** dans l'ordre du tableau, et rien d'autre — pas de
 * `seance:statut-change`, dont le `avant === apres` serait un mensonge.
 *
 * Ré-appelable sans rejet, contrairement à `terminer` : deux appels sérialisés
 * par la file écrivent l'un après l'autre, le dernier gagne. La protection contre
 * la double soumission reste celle de l'interface (KR-009) — ici, il n'y a rien à
 * refuser.
 */
export async function modifierImpl(
	deps: DependancesSeanceService,
	idSeance: string,
	saisie: SaisieCloture,
): Promise<Seance> {
	const { persistance, bus } = deps
	exigerSaisieValide(saisie, 'modifier')

	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — modifier appelée sur une séance inconnue « ${idSeance} »`)
	}
	if (seanceLue.statut !== 'termine') {
		// Précondition relue **dans** la section critique, comme partout ailleurs.
		// Refus à voix haute : une séance en cours s'édite par son écran de clôture,
		// pas par ce chemin-ci, et une séance archivée est sortie de la liste.
		throw new Error(
			`SeanceService — modifier n'accepte qu'une séance terminée, « ${idSeance} » est « ${seanceLue.statut} »`,
		)
	}

	// Base **vide**, et non les journées déjà versées : cette bascule ne relit pas
	// `journee/`, elle n'écrit que les jours que l’artisane a corrigés. La composition
	// passe quand même par la fonction pure, qui porte le tri par jour croissant et
	// la règle « valeur absolue » (KR-021) — deux copies de cette règle
	// divergeraient, et celle-ci vit dans le périmètre du score de mutation.
	const composition = appliquerAjustementsJournees([], saisie.ajustementsMs ?? [])
	// `idSeance` est recomposé ici, comme dans `terminerImpl` : la fonction pure
	// travaille sur des primitives de temps, sans rien connaître des séances.
	const journeesAEcrire: readonly EntreeJournee[] = composition.journees.map((journee) => ({
		idSeance,
		jour: journee.jour,
		dureeCumuleeMs: journee.dureeCumuleeMs,
	}))

	// `statut` et `creeeLe` viennent de la séance lue, jamais de la saisie : une
	// édition ne réécrit que ce que l’artisane a sous les yeux.
	const seanceModifiee: Seance = {
		...seanceLue,
		quantite: saisie.quantite,
		prixUnitaire: saisie.prixUnitaire,
	}

	// Une seule transaction : une correction de journée écrite sans la séance qui la
	// motive laisserait un temps que plus aucun écran ne justifie — et une quantité
	// écrite sans sa journée donnerait une rentabilité fausse le temps d'une panne.
	await persistance.ecrireAtomiquement([
		...journeesAEcrire.map((entree) => ({
			operation: 'set' as const,
			cle: cleJournee(entree.jour, idSeance),
			valeur: entree,
		})),
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceModifiee },
	])

	// UN `journee:maj` par entrée écrite, dans l'ordre du tableau : un auditeur qui
	// n'en recevrait qu'un pour deux jours réécrits garderait une journée périmée à
	// l'écran. Sans ajustement, il n'en part aucun.
	for (const entree of journeesAEcrire) {
		bus.emettre('journee:maj', entree)
	}

	return seanceModifiee
}

export async function arreterAutreImpl(deps: DependancesSeanceService): Promise<void> {
	const { persistance, bus, maintenant } = deps
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	if (actif === null || actif.cible.type !== 'autre') {
		// Rien ne tourne, ou ce qui tourne est une séance : no-op idempotent.
		// Arrêter « Autre » n'arrête jamais autre chose qu'« Autre ».
		return
	}

	const fin = maintenant()
	const { ecriture, arret } = fermerAutre(actif.cible, actif.debut, fin)

	// Le temps est posé AVANT que l'intervalle ne soit relâché — même invariant
	// que la pause (KR-003) : un arrêt raté ne perd pas de temps, il n'a pas lieu.
	// `chrono/seance-courante` n'est pas touché et aucune séance n'est reprise :
	// reprendre est un geste que l’artisane fait, pas un effet de bord.
	await persistance.ecrireAtomiquement([
		ecriture,
		{ operation: 'remove', cle: cleChronoIntervalleActif() },
	])

	bus.emettre('chrono:arrete', arret)
}
