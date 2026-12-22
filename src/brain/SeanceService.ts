import type { EventBus } from './EventBus'
import type { PersistenceService } from './PersistenceService'
import { cleChronoIntervalleActif, cleSeance, cleSeanceCourante } from './persistenceKeys'
import { ajusterAutreDuJourImpl, listerJourneesAutreImpl } from './seance/ajustementAutre'
import {
	arreterAutreImpl,
	demarrerAutreImpl,
	modifierImpl,
	pauserImpl,
	terminerImpl,
} from './seance/bascules'
import type {
	CumulJour,
	DetailSeance,
	IntervalleActif,
	JourneeAutre,
	LecturePeriode,
	MoyenneGroupe,
	PointeurSeanceCourante,
	ResultatAjustementAutre,
	ResumeSeance,
	SaisieCloture,
	Seance,
} from './seance/contrats'
import {
	creerEtDemarrerImpl,
	creerSansDemarrerImpl,
	demarrerImpl,
	reprendreImpl,
} from './seance/demarrage'
import {
	cumulDuJourImpl,
	detailSeanceImpl,
	listerSeancesImpl,
	referencesFrequentesImpl,
} from './seance/lectures'
import { moyennesParReferenceImpl } from './seance/moyennes'
import { sourcesPeriodeImpl } from './seance/periode'
import { referencesClasseesImpl, type ReferenceClasseeSeance } from './seance/referencesClassees'
import { renommerImpl } from './seance/renommage'
import { archiverImpl, supprimerImpl } from './seance/retrait'
import type { SeanceService } from './seance/serviceContrat'
import type { Horloge, JourISO } from './utils/temps'

/**
 * Séances de création — source unique de vérité des données de séance.
 *
 * Une séance **n'a pas de date propre** : sa position dans le temps vient de ses
 * entrées de `JournéeTravail` (spec consolidée § 1.2). L'itération 1 ouvre
 * l'intervalle ; l'itération 3 le referme et verse l'écoulé dans la journée.
 *
 * L'horloge est injectée, **sans valeur par défaut**. C'est ce qui rend la durée
 * assertable et l'invariant « un seul chronomètre à la fois » vérifiable : mettre
 * un timer en pause et en démarrer un autre est une assertion sur deux intervalles,
 * pas sur du temps mural.
 *
 * Ce fichier porte la **file sérialisante** et la construction du service — la
 * façade, et elle seule.
 *
 * L'**interface** du contrat vit dans `seance/serviceContrat.ts` depuis l'itération 2
 * de `autre`, où ce fichier était à 800 lignes *exactement* : conforme au bloqueur
 * de fusion à zéro ligne près, au prix de trois docblocs comprimés que la revue de
 * PR d'it1 a datés pour restauration ici même. Les **types de données** vivent dans
 * `seance/contrats.ts` depuis le tour de correction de PR de `statistiques` it2, où
 * ce fichier était à 881 lignes ; les uns comme les autres sont re-exportés
 * ci-dessous, si bien qu'aucun appelant n'a changé de chemin d'import.
 * Le corps des écritures vit dans `seance/bascules.ts` et `seance/retrait.ts`
 * depuis les splits mécaniques de `cloture` (KR-015 : 821 lignes, au-dessus du
 * bloqueur de fusion de 800), et dans `seance/demarrage.ts` depuis l'itération 3
 * de `production`, où `creerSansDemarrer` et `demarrer` portaient `bascules.ts` à
 * 996 lignes — le même bloqueur, la même parade : un fichier neuf par contrat
 * majeur, jamais un agrandissement continu, jamais un redécoupage opportuniste
 * (BUG-108). Celui des **lectures pures** vit dans `seance/lectures.ts` depuis
 * l'itération 1 de `production`, où `listerSeances` en devenait la cinquième ; la
 * moyenne par référence dans `seance/moyennes.ts`, la période dans
 * `seance/periode.ts`, le classement des références dans
 * `seance/referencesClassees.ts`, et l'ajustement du temps « Autre » dans
 * `seance/ajustementAutre.ts` depuis l'itération 1 de `autre`. Aucun comportement
 * n'a changé à aucun de ces splits, aucun test existant n'a été modifié pour le
 * prouver, et le docbloc de chaque fichier porte sa propre histoire.
 */

/**
 * Les types de données du contrat vivent dans `seance/contrats.ts` depuis le split
 * mécanique de KR-019 (voir le docbloc de ce fichier-là). Ils sont **re-exportés
 * ici** : `brain/SeanceService` reste le seul chemin d'import du contrat pour ses
 * **quatre-vingt-trois** appelants, et le split n'a donc touché aucun d'entre eux.
 * Le nombre se relit, il ne se croit pas :
 * `grep -rlE "from '[^']*SeanceService'" src/` — 83 fichiers le 2026-09-04.
 * Un `grep "brain/SeanceService"` en manque **vingt-quatre** : les fichiers de
 * `brain/` importent par `'../SeanceService'`, sans le segment `brain/`.
 */
export type {
	AjustementAutre,
	CumulJour,
	DetailSeance,
	EntreeAutre,
	EntreeJournee,
	IntervalleActif,
	JourneeAutre,
	LecturePeriode,
	MoyenneGroupe,
	MoyenneReference,
	PointeurSeanceCourante,
	ResultatAjustementAutre,
	ResumeSeance,
	SaisieCloture,
	Seance,
} from './seance/contrats'

/**
 * Même règle pour l'**interface**, sortie dans `seance/serviceContrat.ts` par le
 * lot 1 d'`autre` it2 : re-exportée ici, elle laisse `brain/SeanceService` seul
 * chemin d'import du contrat. La liste de noms exportés par ce fichier est
 * **identique nom pour nom** à celle d'avant le split.
 */
export type { SeanceService } from './seance/serviceContrat'

export type DependancesSeanceService = {
	readonly persistance: PersistenceService
	readonly bus: EventBus
	readonly maintenant: Horloge
}

export function creerSeanceService(deps: DependancesSeanceService): SeanceService {
	const { persistance } = deps

	/**
	 * File sérialisante des écritures — la section critique du service.
	 *
	 * `ecrireAtomiquement` protège l'écriture, pas la **lecture qui la précède**.
	 * `pauser` est le premier lire-modifier-écrire du dépôt : deux déclenchements
	 * concurrents liraient le même cumul de journée et écriraient chacun
	 * `ancien + écoulé`, comptant le temps deux fois. La transaction n'y peut rien ;
	 * une garde côté composant non plus, puisque l'itération 5 ouvre un second point
	 * d'entrée (le bouton « Autre »). La sérialisation est donc ici, dans le service,
	 * et la précondition se relit **dans** la section critique.
	 */
	let file: Promise<unknown> = Promise.resolve()

	function enSerie<T>(operation: () => Promise<T>): Promise<T> {
		const resultat = file.then(operation)
		// La file elle-même ne garde jamais un état rejeté : un échec appartient à
		// son appelant, et une file bloquée en rejet paralyserait tout le reste.
		file = resultat.then(
			() => undefined,
			() => undefined,
		)
		return resultat
	}

	/**
	 * Les écritures passent toutes par la file ; les lectures n'en ont pas besoin.
	 *
	 * Les deux bascules « Autre » y entrent au même titre que les autres, et c'est
	 * le point : elles lisent et réécrivent `chrono/intervalle-actif`, la clé même
	 * dont l'unicité porte CA-CHR-6. Une file à part serait deux files, donc la
	 * course que KR-003 et KR-009 ont fermée.
	 *
	 * Leur corps vit dans `brain/seance/bascules.ts` depuis le split de l'itération 1
	 * de `cloture` (KR-015), et dans `brain/seance/retrait.ts` pour les deux
	 * dernières (itération 5, même contrainte de taille) — la file, elle, reste ici :
	 * elle est l'état d'UNE instance de service, pas une fonction libre.
	 */
	function creerEtDemarrer(reference: string): Promise<Seance> {
		return enSerie(() => creerEtDemarrerImpl(deps, reference))
	}

	// Dans la file au même titre que les autres écritures, bien qu'elle ne lise ni
	// n'écrive aucune clé `chrono/*` : elle génère un identifiant sur l'instant
	// injecté, et deux créations hors file lancées dans la même milliseconde
	// dépendraient du seul suffixe aléatoire pour ne pas s'écraser. La file est ce
	// qui rend cette question sans objet.
	function creerSansDemarrer(reference: string): Promise<Seance> {
		return enSerie(() => creerSansDemarrerImpl(deps, reference))
	}

	// Lire-modifier-écrire sur `seance/`, `chrono/seance-courante` et
	// `chrono/intervalle-actif` — donc dans la file comme les autres : deux
	// démarrages concurrents liraient tous deux `nouveau`, franchiraient la
	// transition deux fois et ouvriraient chacun leur intervalle, le second écrasant
	// la borne du premier (KR-001 / KR-003).
	function demarrer(idSeance: string): Promise<Seance> {
		return enSerie(() => demarrerImpl(deps, idSeance))
	}

	function pauser(idSeance: string): Promise<Seance> {
		return enSerie(() => pauserImpl(deps, idSeance))
	}

	function reprendre(idSeance: string): Promise<Seance> {
		return enSerie(() => reprendreImpl(deps, idSeance))
	}

	function demarrerAutre(): Promise<void> {
		return enSerie(() => demarrerAutreImpl(deps))
	}

	function arreterAutre(): Promise<void> {
		return enSerie(() => arreterAutreImpl(deps))
	}

	function terminer(idSeance: string, saisie: SaisieCloture): Promise<Seance> {
		return enSerie(() => terminerImpl(deps, idSeance, saisie))
	}

	// Dans la file au même titre que les six autres, bien qu'elle ne referme aucun
	// intervalle : c'est un lire-modifier-écrire sur `journee/` et sur `seance/`, et
	// deux éditions concurrentes hors file liraient la même séance pour écrire
	// chacune la sienne. Une file à part serait deux files, donc la course que
	// KR-003 et KR-009 ont fermée.
	function modifier(idSeance: string, saisie: SaisieCloture): Promise<Seance> {
		return enSerie(() => modifierImpl(deps, idSeance, saisie))
	}

	// Dans la file, bien qu'elle ne touche ni `chrono/*` ni `journee/` : c'est un
	// lire-modifier-écrire sur `seance/<id>`. Hors file, un renommage qui lirait la
	// séance pendant qu'une pause ou une clôture la réécrit reposerait l'ancien
	// statut par-dessus le nouveau. Sérialisé, il lit ce que la bascule précédente a
	// laissé — et se fait refuser si elle l'a terminée. Le corps vit dans
	// `seance/renommage.ts` (fichier neuf, KR-019).
	function renommer(idSeance: string, reference: string): Promise<void> {
		return enSerie(() => renommerImpl(deps, idSeance, reference))
	}

	// Dans la file comme les autres écritures, et pas par prudence de façade : les
	// deux relisent la séance avant de décider, donc ce sont des lire-modifier-écrire.
	// Deux déclenchements concurrents d'`archiver` liraient tous deux `termine` et
	// franchiraient la transition deux fois ; hors file, `supprimer` pourrait aussi
	// balayer `journee/` pendant qu'une autre bascule y verse du temps, et effacer
	// une journée qui vient d'être écrite. Sérialisées, la seconde lit ce que la
	// première a laissé — et se fait refuser.
	function archiver(idSeance: string): Promise<Seance> {
		return enSerie(() => archiverImpl(deps, idSeance))
	}

	function supprimer(idSeance: string): Promise<void> {
		return enSerie(() => supprimerImpl(deps, idSeance))
	}

	async function seance(id: string): Promise<Seance | null> {
		return await persistance.get<Seance>(cleSeance(id))
	}

	async function detailSeance(idSeance: string): Promise<DetailSeance | null> {
		return await detailSeanceImpl(deps, idSeance)
	}

	async function seanceCourante(): Promise<Seance | null> {
		const pointeur = await persistance.get<PointeurSeanceCourante>(cleSeanceCourante())
		if (pointeur === null || typeof pointeur.idSeance !== 'string') {
			return null
		}
		if (pointeur.idSeance.trim() === '') {
			// Pointeur corrompu : traité comme absent plutôt que relayé à `cleSeance`,
			// qui lèverait. C'est le tout premier appel de chaque lancement — le faire
			// échouer condamnerait l'Accueil au lieu de le ramener à son état vide.
			return null
		}
		// Pointeur orphelin (la séance n'existe plus) : `null` remonte tel quel. Rien
		// n'est effacé, rien n'est réécrit — la référence pendante reste visible pour
		// qui ira la chercher, au lieu d'être absorbée en silence.
		return await persistance.get<Seance>(cleSeance(pointeur.idSeance))
	}

	async function intervalleActif(): Promise<IntervalleActif | null> {
		return await persistance.get<IntervalleActif>(cleChronoIntervalleActif())
	}

	async function referencesFrequentes(limite: number): Promise<readonly string[]> {
		return await referencesFrequentesImpl(deps, limite)
	}

	async function referencesClassees(): Promise<readonly ReferenceClasseeSeance[]> {
		return await referencesClasseesImpl(deps)
	}

	async function listerSeances(): Promise<readonly ResumeSeance[]> {
		return await listerSeancesImpl(deps)
	}

	async function cumulDuJour(): Promise<CumulJour> {
		return await cumulDuJourImpl(deps)
	}

	// Dans la file : elle relit `chrono/intervalle-actif` avant de décider (CA-AUT-6).
	function ajusterAutreDuJour(
		jour: JourISO,
		dureeMs: number | null,
	): Promise<ResultatAjustementAutre> {
		return enSerie(() => ajusterAutreDuJourImpl(deps, jour, dureeMs))
	}

	async function listerJourneesAutre(maintenant: number): Promise<readonly JourneeAutre[]> {
		return await listerJourneesAutreImpl(deps, maintenant)
	}

	async function sourcesPeriode(debut: JourISO, fin: JourISO): Promise<LecturePeriode> {
		return await sourcesPeriodeImpl(deps, debut, fin)
	}

	async function moyennesParReference(): Promise<readonly MoyenneGroupe[]> {
		return await moyennesParReferenceImpl(deps)
	}

	return {
		// Rendue telle quelle : `deps.maintenant` EST l'horloge que toutes les
		// écritures du service utilisent. La réemballer dans une fonction neuve
		// n'ajouterait rien et ferait deux références là où l'intérêt est qu'il n'y
		// en ait qu'une.
		maintenant: deps.maintenant,
		creerEtDemarrer,
		creerSansDemarrer,
		demarrer,
		pauser,
		reprendre,
		demarrerAutre,
		arreterAutre,
		terminer,
		modifier,
		renommer,
		archiver,
		supprimer,
		seance,
		detailSeance,
		listerSeances,
		seanceCourante,
		intervalleActif,
		referencesFrequentes,
		referencesClassees,
		cumulDuJour,
		ajusterAutreDuJour,
		listerJourneesAutre,
		sourcesPeriode,
		moyennesParReference,
	}
}
