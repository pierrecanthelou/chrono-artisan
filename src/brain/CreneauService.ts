import type { PersistenceService } from './PersistenceService'
import { cleCreneau, decomposerCleCreneau, PREFIXE_CRENEAU } from './persistenceKeys'
import type { TypeCreneau } from './regles'
import { dureeCreneauMs, type HeureHHMM } from './utils/heures'
import { comparerCreneaux } from './utils/ordreCreneaux'
import type { Horloge, JourISO } from './utils/temps'

/**
 * Créneaux de vente — marchés et boutiques (spec consolidée § 1.4, l.65 :
 * « Entité indépendante, non rattachée à une séance »).
 *
 * Fichier **neuf**, jamais une méthode de plus sur un service existant (KR-015 —
 * `SeanceService.ts` a franchi 800 lignes une fois, la parade est de ne plus
 * jamais l'agrandir). Il n'importe rien de `seance/` ni de `modele/`, et rien
 * d'eux ne l'importe : un créneau n'a ni machine à états, ni référence, ni prix.
 *
 * L'horloge est injectée, **sans valeur par défaut** (KR-002, CA-TEC-3) : c'est ce
 * qui rend `creeLe` assertable, donc le départage de la liste vérifiable sans
 * dépendre du temps mural.
 *
 * **Aucun `EventBus`** : rien n'est émis, rien n'est consulté — aucun abonné
 * n'existe. L'écran de rapport de `statistiques` lira au montage (précédent
 * `ReglagesService`).
 *
 * **File `enSerie` sur `modifier` ET `supprimer`** (itérations 2 et 3). La
 * condition d'absence posée à l'itération 1 ne tombe pas en bloc : elle tombe
 * **pour les méthodes qui lisent avant d'écrire**. `modifier` retrouve la clé
 * courante d'un identifiant, relit l'enregistrement pour en conserver `creeLe`,
 * puis émet sa transaction — un lire-modifier-écrire au sens plein, donc une vraie
 * section critique. Sans file, deux corrections concurrentes liraient la même clé
 * d'origine et laisseraient **deux** clés portant le même identifiant, que `lister`
 * compterait deux fois (KR-049).
 *
 * `supprimer` est dans la même file **pour la même raison, pas par symétrie** :
 * elle retrouve la clé avant de l'effacer, donc elle lit avant d'écrire. Hors
 * file, une suppression partie pendant une correction qui déplace le jour lirait
 * l'ancienne clé, effacerait une clé que la correction vient de retirer, et la
 * NOUVELLE clé survivrait à la suppression — un créneau que l’artisane croit supprimé
 * et qui revient à l'écran suivant (critère nº 7 du plan d'itération 3).
 *
 * `creer`, `lister` et `lire` restent **hors file**, et c'est délibéré. `creer` ne
 * lit rien et écrit une clé **neuve** d'un identifiant neuf : aucune unicité métier
 * ne se joue sur une lecture qui précède (deux marchés du même jour au même lieu
 * sont deux créneaux légitimes), et l'y mettre ferait attendre toute création
 * derrière une modification en vol — une file sans section critique est la même
 * dette qu'une abstraction sans appelant. `lister` et `lire` sont des lectures
 * pures : les sérialiser bloquerait la liste derrière une écriture.
 *
 * Le lookup de clé se fait **dans** la section critique, par `trouverCleCreneau`
 * (privé, partagé avec `lire`), et jamais en appelant la méthode publique `lire`
 * depuis `modifier` : un `enSerie` imbriqué dans un `enSerie` s'attend lui-même,
 * interblocage vert au contrôle de types et parfaitement muet à l'exécution
 * (précédent `ModeleService.ts:493-494` et `:590-591`).
 *
 * **Contrat de l'itération 3 : `creer`, `lister`, `lire`, `modifier`,
 * `supprimer`.** `supprimer` naît ici, avec le dialogue de confirmation qui la
 * déclenche — jamais avant : zéro appelant est une dette, et une méthode sans
 * appelant fait déjà écrire des tests pour un geste que personne ne déclenche
 * (même doctrine que le refus de `listerPlage` au cadrage, toujours en vigueur).
 */

/**
 * Un créneau de vente, tel qu'un écran le lit.
 *
 * `jour` est ici **recomposé depuis la clé** (`creneau/<jour>/<id>`), jamais lu
 * dans la valeur persistée : le jour ne vit que d'un côté. Un jour porté des deux
 * côtés finirait par diverger, et deux lignes identiques apparaîtraient dans la
 * liste sans que rien ne le dise. C'est aussi ce qui rendra le déplacement de clé
 * de l'itération 2 atomique sur une seule vérité (KR-049).
 *
 * `lieu` est **rogné** à l'écriture. Aucune borne de longueur : rien dans la spec
 * consolidée ni dans le doc de critères n'en porte une, et un chiffre inventé ici
 * serait une règle métier sortie du code (arbitrage de cadrage). La troncature
 * éventuelle est une robustesse d'affichage, locale à la ligne de liste.
 *
 * La **durée n'est pas un champ** : c'est une vue, recalculée depuis les deux
 * bornes par `dureeCreneauMs`. La persister la ferait diverger de ses bornes à la
 * première correction d'heure.
 */
export type Creneau = {
	readonly id: string
	readonly type: TypeCreneau
	readonly lieu: string
	readonly jour: JourISO
	readonly heureDebut: HeureHHMM
	readonly heureFin: HeureHHMM
	/** Horodatage absolu de création, en millisecondes — départage la liste. */
	readonly creeLe: number
}

/**
 * Ce qu'un écran soumet pour créer un créneau — le `Creneau` moins ce que le
 * service produit lui-même (`id`, `creeLe`).
 *
 * Type distinct et non un `Omit<Creneau, …>` : l'un est une **saisie**, l'autre un
 * **enregistrement**, et les confondre ferait accepter une sortie de lecture comme
 * une entrée d'écriture (même motif que `AjustementJournee` contre `FluxJournee`).
 */
export type SaisieCreneau = {
	readonly type: TypeCreneau
	readonly lieu: string
	readonly jour: JourISO
	readonly heureDebut: HeureHHMM
	readonly heureFin: HeureHHMM
}

/**
 * La valeur réellement écrite sur l'appareil — le créneau **sans son jour**, qui
 * vit dans la clé et nulle part ailleurs.
 *
 * Interne au fichier : aucun appelant n'a de raison de connaître la forme
 * persistée, et l'exporter inviterait un écran à la reconstruire à la main.
 */
type CreneauPersiste = Omit<Creneau, 'jour'>

export type CreneauService = {
	/**
	 * Enregistre un créneau (CA-FRM-6).
	 *
	 * **Lève** — donc jamais un chemin d'interface, toujours un défaut d'appelant —
	 * dans quatre cas : lieu vide après rognage, jour mal formé, heures mal formées,
	 * et fin qui ne suit pas **strictement** le début (CA-FRM-3, l.134, lu
	 * strictement : `09:00 → 09:00` est refusé). Aucun refus ne porte de donnée,
	 * contrairement au nom dupliqué du catalogue — il n'y a donc aucune union à
	 * inventer, et pas de `ResultatCreation` ici.
	 *
	 * L'écran a son propre garde-fou (CA-FRM-1, quatre messages dans l'ordre) ;
	 * celui-ci tient même si un appelant l'oublie. Une seule chose est en jeu et
	 * elle suffit : un créneau dont la fin précède le début est de la donnée
	 * corrompue dans le temps de travail compté.
	 *
	 * Aucune écriture n'a lieu quand elle lève : ni `set`, ni `remove`, ni
	 * `ecrireAtomiquement`.
	 */
	creer(saisie: SaisieCreneau): Promise<Creneau>
	/**
	 * Tous les créneaux, du plus récent au plus ancien (CA-LST-1), départagés par
	 * instant de création décroissant — la dernière entrée passe en tête même sur
	 * un jour déjà peuplé (CA-FRM-6).
	 *
	 * **Lecture pure** : aucune écriture, aucun événement, aucune horloge. L'ordre
	 * livré ne dépend jamais de l'ordre d'énumération des clés : sa règle vit dans
	 * `brain/utils/ordreCreneaux.ts`, fonction pure sondée par le score de mutation
	 * là où ce service, qui fait de l'I/O, ne peut pas l'être.
	 *
	 * Une clé énumérée dont la valeur a disparu entre les deux appels est
	 * **ignorée** plutôt que rendue en trou, et une clé qui n'est pas une clé de
	 * créneau l'est aussi (`decomposerCleCreneau` rend `null`) : la liste ne peut
	 * rien afficher d'un enregistrement qui n'existe plus, et lever ferait échouer
	 * l'écran entier sur une course que l'appelant ne peut ni prévoir ni réparer.
	 */
	lister(): Promise<readonly Creneau[]>
	/**
	 * Le créneau que porte un identifiant, ou `null` s'il n'en existe aucun
	 * (CA-FRM-4, volet persistance).
	 *
	 * **Ne lève jamais**, pas même sur un identifiant inconnu — même doctrine que
	 * `decomposerCleCreneau` : la référence pendante est **exposée** par le `null`,
	 * jamais réparée et jamais absorbée. L'écran d'édition en fait un état
	 * « introuvable » et sort vers la liste ; lever ferait tomber l'écran entier sur
	 * un identifiant que l'appelant ne peut ni prévoir ni réparer.
	 *
	 * **Lecture pure** : aucune écriture, aucun événement, aucune horloge — et hors
	 * file (§ en-tête). Le `jour` rendu est recomposé depuis la **clé**, exactement
	 * comme dans `lister` : la valeur persistée ne le porte pas.
	 *
	 * L'identifiant est cherché sur le **dernier segment** de la clé, jamais par
	 * sous-chaîne (KR-012) : `c1` ne doit pas répondre pour `c12`.
	 */
	lire(id: string): Promise<Creneau | null>
	/**
	 * Corrige un créneau déjà enregistré (CA-FRM-4, CA-FRM-6).
	 *
	 * **Lève** dans cinq cas, et n'écrit alors rien du tout — ni `set`, ni `remove`,
	 * ni `ecrireAtomiquement` : identifiant inconnu, plus les quatre refus de
	 * `creer` (lieu vide après rognage, jour mal formé, heures mal formées, fin qui
	 * ne suit pas **strictement** le début, CA-FRM-3 l.134). Contrairement à `lire`,
	 * un identifiant inconnu est ici un **défaut d'appelant** : on ne corrige pas ce
	 * qui n'existe pas, et écrire quand même ressusciterait sous une clé neuve un
	 * enregistrement disparu.
	 *
	 * `id` et `creeLe` sont **conservés**, et cette méthode **n'appelle aucune
	 * horloge**. `creeLe` est l'« horodatage absolu de création » : lui faire dire
	 * « dernière touche » en ferait un nom qui ment. CA-LST-1 trie sur le **jour** du
	 * créneau et ne se sert de `creeLe` que comme départage intra-jour — le mettre à
	 * jour ferait sauter une ligne en tête de son jour sans que sa date ait bougé.
	 * Aucun champ `modifieLe` n'est ajouté : aucune source produit n'en porte un.
	 *
	 * **Une seule transaction, toujours** (KR-049) :
	 *  · jour **changé** → `[remove ancienne clé, set nouvelle clé]`, le déplacement
	 *    de clé en un seul geste indivisible ;
	 *  · jour **inchangé** → `[set]` seul, **sans `remove`**. `[remove, set]` sur la
	 *    *même* clé serait un chemin d'auto-effacement : une transaction interrompue
	 *    entre les deux opérations laisserait le créneau nulle part.
	 */
	modifier(id: string, saisie: SaisieCreneau): Promise<Creneau>
	/**
	 * Retire définitivement un créneau (itération 3, CA-LST-3) — le geste que le
	 * dialogue de confirmation déclenche, par balayage sur la liste comme par le
	 * bouton au pied de la fiche.
	 *
	 * **Ne lève jamais, pas même sur un identifiant inconnu** : elle résout, et
	 * n'écrit alors rien du tout — ni `remove`, ni `set`, ni `ecrireAtomiquement`.
	 * C'est la doctrine de `lire`, et l'inverse exact de celle de `modifier`, pour
	 * une raison de fond : la suppression est **idempotente**. Un identifiant qui ne
	 * désigne plus rien est déjà dans l'état demandé, et faire tomber l'écran de
	 * L’artisane sur un double clic, ou sur une ligne effacée depuis un autre onglet,
	 * transformerait un succès en panne. La référence pendante reste **exposée** —
	 * la liste rafraîchie ne montre rien — jamais réparée en silence.
	 *
	 * La clé effacée est celle que `keys()` porte réellement, retrouvée par le
	 * lookup privé sur le **dernier segment** (KR-012), **jamais** une
	 * `cleCreneau(jour, id)` recomposée à partir d'un jour lu ailleurs : le jour ne
	 * vit que dans la clé, et le recomposer ferait effacer une clé qui n'existe pas
	 * pendant que la vraie survit.
	 *
	 * **Une transaction, une opération** : `[remove]`, par le même chemin d'écriture
	 * unique que `creer` et `modifier` — c'est l'unicité de ce chemin qui rend
	 * l'atomicité vérifiable.
	 *
	 * Aucun effet de bord au-delà de la clé du créneau : pas de cascade, pas
	 * d'événement, pas d'horloge. Un créneau n'est rattaché à rien (spec consolidée
	 * § 1.4, l.65) — il n'y a donc rien à détacher.
	 */
	supprimer(id: string): Promise<void>
}

export type DependancesCreneauService = {
	readonly persistance: PersistenceService
	readonly maintenant: Horloge
}

/**
 * Identifiant stable d'un créneau — jamais son lieu, qui n'est ni unique ni
 * immuable (deux marchés au même endroit sont deux créneaux).
 *
 * Construit sur l'instant injecté (donc lisible et trié chronologiquement) plus un
 * suffixe aléatoire, qui garantit l'unicité de deux créneaux nés dans la même
 * milliseconde. `crypto.randomUUID` serait plus canonique mais est absent de
 * jsdom : le remplacer par une rustine de test ferait diverger le code testé du
 * code livré, exactement là où on cherche une garantie.
 *
 * Trois lignes recopiées de `seance/bascules.ts::genererId` et de
 * `ModeleService.ts::genererIdModele` plutôt qu'une promotion en `brain/utils/` :
 * même arbitrage qu'à l'itération 1 de `catalogue` — promouvoir rouvrirait
 * `SeanceService.ts` et ses quatre fichiers (KR-015) pour une abstraction à trois
 * appelants triviaux. Les espaces de clés sont séparés : aucune collision n'est
 * possible entre eux.
 */
function genererIdCreneau(instant: number): string {
	const suffixe = Math.random().toString(36).slice(2, 10)
	return `${instant.toString(36)}-${suffixe}`
}

export function creerCreneauService(deps: DependancesCreneauService): CreneauService {
	const { persistance, maintenant } = deps

	/**
	 * File sérialisante — **`modifier` et elle seule** (voir l'en-tête du fichier).
	 *
	 * Recopiée de `ModeleService.ts:472-481` : la file elle-même ne garde jamais un
	 * état rejeté, un échec appartient à son appelant et une file bloquée en rejet
	 * paralyserait tout le reste.
	 */
	let file: Promise<unknown> = Promise.resolve()

	function enSerie<T>(operation: () => Promise<T>): Promise<T> {
		const resultat = file.then(operation)
		file = resultat.then(
			() => undefined,
			() => undefined,
		)
		return resultat
	}

	/**
	 * Où vit l'identifiant `id` aujourd'hui : sa clé et le jour qu'elle porte, ou
	 * `null` si aucune clé ne le porte.
	 *
	 * Lookup inverse sur le **dernier segment**, par `decomposerCleCreneau`, et
	 * **jamais** `cle.includes(id)` (KR-012) : les identifiants sont un instant en
	 * base 36 plus un suffixe aléatoire, rien n'interdit que `c1` soit le préfixe de
	 * `c12`. Une sous-chaîne ferait déplacer — ou effacer — le créneau du voisin,
	 * sans une ligne d'erreur nulle part.
	 *
	 * Privée et **non exportée** : c'est le seul chemin qui traduit un identifiant en
	 * clé, partagé par `lire` et par les corps internes de `modifier` et de
	 * `supprimer`. Les deux l'appellent **dans** leur section critique ; aucune
	 * n'appelle `lire`, dont le `enSerie` s'attendrait lui-même.
	 */
	async function trouverCleCreneau(
		id: string,
	): Promise<{ readonly cle: string; readonly jour: JourISO } | null> {
		const cles = await persistance.keys(PREFIXE_CRENEAU)
		for (const cle of cles) {
			const decomposee = decomposerCleCreneau(cle)
			if (decomposee !== null && decomposee.id === id) {
				return { cle, jour: decomposee.jour }
			}
		}
		return null
	}

	async function creer(saisie: SaisieCreneau): Promise<Creneau> {
		const lieu = saisie.lieu.trim()
		if (lieu === '') {
			throw new Error('CreneauService — un créneau exige un lieu non vide (CA-FRM-3)')
		}

		// UNE seule lecture d'horloge : `id` et `creeLe` doivent porter le même
		// instant, sinon la ligne se rangerait selon une milliseconde que rien
		// n'explique.
		const instant = maintenant()
		const id = genererIdCreneau(instant)

		// Garde du JOUR, déléguée à `persistenceKeys` : la grammaire de la clé se
		// décide là-bas, et la redoubler ici en ferait deux règles qui divergeraient.
		// Elle lève AVANT toute écriture — aucun identifiant n'est consommé, aucune
		// clé n'est touchée.
		const cle = cleCreneau(saisie.jour, id)

		// Garde des HEURES : `dureeCreneauMs` lève à la fois sur une forme qui n'est
		// pas `HH:MM` et sur une fin qui ne suit pas le début (CA-FRM-3). Sa valeur
		// n'est pas gardée, et c'est le point : la durée est une VUE, recalculée à
		// l'affichage depuis les deux bornes — la persister la ferait diverger d'elles
		// à la première correction d'heure.
		dureeCreneauMs(saisie.heureDebut, saisie.heureFin)

		const valeur: CreneauPersiste = {
			id,
			type: saisie.type,
			lieu,
			heureDebut: saisie.heureDebut,
			heureFin: saisie.heureFin,
			creeLe: instant,
		}

		// Une seule opération, mais toujours par la transaction : un `set` direct
		// ferait de `creneau/<jour>/<id>` une clé écrite par deux chemins différents,
		// et c'est l'unicité de chemin qui rend l'atomicité vérifiable — celle dont
		// l'itération 2 aura besoin pour déplacer la clé en `[remove, set]` (KR-049).
		await persistance.ecrireAtomiquement([{ operation: 'set', cle, valeur }])

		return { ...valeur, jour: saisie.jour }
	}

	async function lister(): Promise<readonly Creneau[]> {
		const cles = await persistance.keys(PREFIXE_CRENEAU)
		const lus = await Promise.all(
			cles.map(async (cle): Promise<Creneau | null> => {
				const decomposee = decomposerCleCreneau(cle)
				if (decomposee === null) {
					// Clé étrangère énumérée par le préfixe : écartée sans un mot de plus,
					// jamais devinée. La référence pendante est exposée par son absence de
					// la liste, elle n'est pas réparée en silence.
					return null
				}
				const valeur = await persistance.get<CreneauPersiste>(cle)
				if (valeur === null) {
					return null
				}
				// Le jour vient de la CLÉ, et de nulle part ailleurs.
				return { ...valeur, jour: decomposee.jour }
			}),
		)
		return lus.filter((creneau): creneau is Creneau => creneau !== null).sort(comparerCreneaux)
	}

	async function lire(id: string): Promise<Creneau | null> {
		const emplacement = await trouverCleCreneau(id)
		if (emplacement === null) {
			// Référence pendante EXPOSÉE, jamais réparée et jamais levée : l'appelant
			// décide quoi en faire, il ne se retrouve pas avec un écran tombé.
			return null
		}
		const valeur = await persistance.get<CreneauPersiste>(emplacement.cle)
		if (valeur === null) {
			// La clé a disparu entre `keys()` et `get()` — même course, même traitement
			// que dans `lister` : rien, plutôt qu'un trou ou une levée.
			return null
		}
		// Le jour vient de la CLÉ, et de nulle part ailleurs.
		return { ...valeur, jour: emplacement.jour }
	}

	async function modifierImpl(id: string, saisie: SaisieCreneau): Promise<Creneau> {
		const lieu = saisie.lieu.trim()
		if (lieu === '') {
			throw new Error('CreneauService — un créneau exige un lieu non vide (CA-FRM-3)')
		}

		// Gardes de FORME d'abord, avant la moindre lecture : même garde du jour que
		// `creer` (déléguée à `persistenceKeys`, une seule grammaire de clé pour tout
		// le produit) et même garde des heures (`dureeCreneauMs` lève sur une forme
		// qui n'est pas `HH:MM` comme sur une fin qui ne suit pas STRICTEMENT le
		// début, CA-FRM-3). Elles lèvent avant toute écriture — et avant même que la
		// clé d'origine soit cherchée.
		const nouvelleCle = cleCreneau(saisie.jour, id)
		dureeCreneauMs(saisie.heureDebut, saisie.heureFin)

		// Précondition relue DANS la section critique, jamais devant : une
		// précondition lue hors de la file est une précondition périmée.
		const emplacement = await trouverCleCreneau(id)
		const existant =
			emplacement === null ? null : await persistance.get<CreneauPersiste>(emplacement.cle)
		if (emplacement === null || existant === null) {
			// Défaut d'appelant, à voix haute : on ne corrige pas ce qui n'existe pas,
			// et écrire quand même ressusciterait sous une clé neuve un enregistrement
			// disparu. C'est l'inverse exact de `lire`, qui expose la même situation
			// par un `null` parce que son appelant, lui, peut en faire un écran.
			throw new Error(`CreneauService — modifier appelée sur un créneau inconnu « ${id} »`)
		}

		// `id` vient de la clé retrouvée (`trouverCleCreneau` filtre là-dessus, donc
		// clé et valeur ne peuvent pas diverger) ; `creeLe` vient de l'enregistrement
		// lu et de NULLE PART ailleurs — aucune horloge n'est appelée ici (CA-LST-1 :
		// `creeLe` départage à l'intérieur d'un jour, il ne date pas la dernière
		// touche). Champs énumérés un par un, comme dans `creer` : le `jour` ne peut
		// pas se glisser dans la valeur par un `...existant` distrait.
		const valeur: CreneauPersiste = {
			id,
			type: saisie.type,
			lieu,
			heureDebut: saisie.heureDebut,
			heureFin: saisie.heureFin,
			creeLe: existant.creeLe,
		}

		// UNE transaction, deux formes — et la comparaison porte sur les CLÉS, ce qui
		// est exactement ce qui est en jeu (KR-049).
		const operations =
			emplacement.cle === nouvelleCle
				? // Jour inchangé, le cas fréquent : `set` seul. Un `[remove, set]` sur la
					// MÊME clé serait un chemin d'auto-effacement — interrompu entre les deux
					// opérations, il laisserait le créneau nulle part.
					[{ operation: 'set', cle: nouvelleCle, valeur } as const]
				: // Jour changé : le déplacement de clé en un seul geste indivisible.
					[
						{ operation: 'remove', cle: emplacement.cle } as const,
						{ operation: 'set', cle: nouvelleCle, valeur } as const,
					]
		await persistance.ecrireAtomiquement(operations)

		return { ...valeur, jour: saisie.jour }
	}

	async function supprimerImpl(id: string): Promise<void> {
		// Précondition relue DANS la section critique, jamais devant, et par le même
		// lookup privé que `modifier` : une clé lue hors de la file est une clé
		// périmée, et c'est exactement ce que la correction concurrente déplace.
		const emplacement = await trouverCleCreneau(id)
		if (emplacement === null) {
			// Identifiant qui ne désigne aucune clé : on résout, et on n'écrit RIEN.
			// Supprimer est idempotent — l'état demandé est déjà celui de l'appareil.
			// Lever ici ferait tomber l'écran de l’artisane sur un double clic ou sur une
			// ligne effacée ailleurs, alors qu'il n'y a rien à réparer.
			return
		}

		// La clé EFFACÉE est celle que `keys()` porte réellement (`emplacement.cle`),
		// jamais une `cleCreneau(emplacement.jour, id)` recomposée : recomposer ferait
		// vivre la grammaire de la clé à un endroit de plus, et le jour n'existe que
		// dans la clé. Une transaction, une opération — même chemin d'écriture unique
		// que `creer` et `modifier`, celui qui rend l'atomicité vérifiable.
		await persistance.ecrireAtomiquement([
			{ operation: 'remove', cle: emplacement.cle } as const,
		])
	}

	/**
	 * Les deux seuls points d'entrée en file du service — les corps sont appelés
	 * **par elle**, jamais par une méthode publique (interblocage d'un `enSerie`
	 * imbriqué).
	 */
	function modifier(id: string, saisie: SaisieCreneau): Promise<Creneau> {
		return enSerie(() => modifierImpl(id, saisie))
	}

	function supprimer(id: string): Promise<void> {
		return enSerie(() => supprimerImpl(id))
	}

	return { creer, lister, lire, modifier, supprimer }
}
