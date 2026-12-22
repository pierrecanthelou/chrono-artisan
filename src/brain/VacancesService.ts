import type { PersistenceService } from './PersistenceService'
import { cleVacances, PREFIXE_VACANCES } from './persistenceKeys'
import { estFinValide, nombreJoursPeriode } from './utils/periodeVacances'
import { comparerPeriodes } from './utils/ordreVacances'
import type { Horloge, JourISO } from './utils/temps'

/**
 * Périodes de fermeture d'atelier — la cinquième catégorie de temps du produit
 * (spec consolidée § 3, l.161-165 : `id`, `date_debut`, `date_fin`, `motif`).
 *
 * Les vacances ne comptent **pas** dans le temps de travail, qui additionne
 * fabrication + Autre + marché + boutique (spec consolidée § 1.4, l.68) : elles
 * existent pour que les graphiques de `statistiques` (8) ne montrent pas de vide.
 * Rien ici n'agrège quoi que ce soit, et rien n'est « préparé » pour cette
 * feature-là, qui n'est pas livrée.
 *
 * Fichier **neuf**, jamais une méthode de plus sur un service existant (KR-019 —
 * `SeanceService.ts` a franchi 800 lignes une fois, la parade est de ne plus
 * jamais l'agrandir). Il n'importe rien de `seance/`, `modele/` ni `creneau/`, et
 * rien d'eux ne l'importe : une période de vacances n'a ni machine à états, ni
 * référence, ni prix, ni rattachement.
 *
 * L'horloge est injectée, **sans valeur par défaut** (KR-002, CA-TEC-3) : c'est ce
 * qui rend `creeLe` assertable, donc le départage de la liste vérifiable sans
 * dépendre du temps mural. `creer` la lit **une seule fois**, pour `id` et
 * `creeLe` ensemble.
 *
 * **Aucun `EventBus`** : rien n'est émis, rien n'est consulté — aucun abonné
 * n'existe. Un événement sans consommateur est une dette, pas un contrat.
 * L'écran de rapport de `statistiques` lira au montage, précédent `ReglagesService`
 * et `CreneauService`.
 *
 * **File `enSerie` sur `modifier` ET `supprimer`** (itération 3). La condition
 * d'absence posée aux itérations 1 et 2 — que cet en-tête annonçait encore, et
 * qu'il cesse d'annoncer ici — **tombe**, et elle tombe sur un motif que les deux
 * premières itérations n'avaient pas sous les yeux : ce n'est pas un lookup de clé
 * qu'il faut protéger (`cleVacances(id)` reste **pure**, l'axe identifiant la rend
 * calculable sans rien lire, KR-067), c'est le **lire-modifier-écrire de
 * `modifier`**. Elle relit l'enregistrement pour en conserver `creeLe`, puis émet
 * sa transaction ; un `supprimer` intercalé entre ces deux temps efface une clé que
 * le `set` de `modifier` **RESSUSCITE** aussitôt — une période que l’artisane croit
 * supprimée et qui revient à l'écran suivant. Cette réouverture est exactement la
 * clause posée au cadrage d'it2 (« seulement si un écran déclenche `modifier`
 * **et** `supprimer` sans résolution intermédiaire ») : l'écran de fiche d'it3 les
 * déclenche tous les deux, la condition est atteinte.
 *
 * `supprimer` entre dans la file **pour être sérialisée avec `modifier`, pas pour
 * la symétrie** : elle ne lit rien elle-même. C'est l'autre moitié de la section
 * critique qui a besoin d'elle.
 *
 * `creer`, `lister` et `lire` restent **hors file**, et c'est délibéré. `creer`
 * écrit une clé **neuve** d'un identifiant neuf — aucune unicité métier ne se joue
 * sur une lecture qui précède (aucune garde de chevauchement n'existe, deux
 * périodes qui se recouvrent sont acceptées, question ouverte au cadrage de
 * `statistiques`) ; `lister` et `lire` sont des lectures pures, les sérialiser
 * bloquerait la liste derrière une écriture. Une file sans section critique est la
 * même dette qu'une abstraction sans appelant.
 *
 * Les corps internes (`modifierImpl`, `supprimerImpl`) sont appelés **par la
 * file**, jamais par une méthode publique : un `enSerie` imbriqué dans un
 * `enSerie` s'attend lui-même, interblocage vert au contrôle de types et
 * parfaitement muet à l'exécution (précédents `ModeleService.ts:493-494` et
 * `CreneauService.ts:51`).
 *
 * **Contrat de l'itération 3 : `creer`, `lister`, `lire`, `modifier` et
 * `supprimer`.** `supprimer` naît ici, avec les deux déclencheurs qui l'appellent
 * — le balayage de la liste et le bouton au pied de la fiche — jamais avant : zéro
 * appelant est une dette, et une méthode sans appelant fait déjà écrire des tests
 * pour un geste que personne ne déclenche.
 */

/**
 * Une période de vacances, telle qu'un écran la lit — et telle qu'elle est
 * persistée, au champ près.
 *
 * **Aucun type `…Persiste` en regard**, à la différence de `Creneau` : sous l'axe
 * identifiant, la clé (`vacances/<id>`) ne porte rien que la valeur n'ait déjà, et
 * les deux bornes vivent ensemble dans la valeur (KR-067). La valeur **est**
 * l'enregistrement — un second type ne dirait que « les mêmes champs ».
 *
 * **`nombreJours` n'est pas un champ, et ne le sera jamais** : la durée est une
 * **vue** de ses deux bornes, recalculée à l'affichage par `nombreJoursPeriode`.
 * La persister la ferait diverger de ses bornes à la première correction de date,
 * et deux vérités pour un même nombre en font une fausse. Le test de clés exactes
 * de `VacancesService.test.ts` l'épingle au runtime, là où le type seul ne dit
 * rien d'un objet venu de la persistance.
 *
 * `motif` est une **chaîne toujours présente**, `''` quand l’artisane n'en saisit pas
 * (spec consolidée § 3, l.165 : `motif (optionnel)`). Jamais `undefined` : un champ
 * facultatif qui disparaît de l'objet oblige chaque appelant à choisir son propre
 * repli, et `motif ?? ''` finirait recopié dans chaque écran.
 */
export type PeriodeVacances = {
	readonly id: string
	readonly dateDebut: JourISO
	readonly dateFin: JourISO
	/** Libellé libre, `''` quand il n'y en a pas — jamais `undefined`. */
	readonly motif: string
	/** Horodatage absolu de création, en millisecondes — départage la liste. */
	readonly creeLe: number
}

/**
 * Ce qu'un écran soumet pour créer une période — la `PeriodeVacances` moins ce que
 * le service produit lui-même (`id`, `creeLe`).
 *
 * Type distinct et non un `Omit<PeriodeVacances, …>` : l'un est une **saisie**,
 * l'autre un **enregistrement**, et les confondre ferait accepter une sortie de
 * lecture comme une entrée d'écriture (même motif que `SaisieCreneau`).
 */
export type SaisiePeriodeVacances = {
	readonly dateDebut: JourISO
	readonly dateFin: JourISO
	readonly motif: string
}

export type VacancesService = {
	/**
	 * Enregistre une période de fermeture (CA-FRM-6).
	 *
	 * **Lève** — donc jamais un chemin d'interface, toujours un défaut d'appelant —
	 * dans trois cas : date de début mal formée ou inexistante au calendrier, date
	 * de fin idem, et fin qui **précède** le début. Aucun refus ne porte de donnée :
	 * il n'y a donc aucune union à inventer, et pas de `ResultatCreation` ici.
	 *
	 * La fin **égale** au début est **acceptée** : c'est une fermeture d'un seul
	 * jour (spec consolidée § 3, l.173), et c'est le contraste assumé avec
	 * `CreneauService`, qui lit « suivre » strictement (KR-065).
	 *
	 * L'écran a son propre garde-fou (CA-FRM-1, trois messages dans l'ordre) ;
	 * celui-ci tient même si un appelant l'oublie. Aucune écriture n'a lieu quand
	 * elle lève : ni `set`, ni `remove`, ni `ecrireAtomiquement` — et l'horloge
	 * n'est même pas lue.
	 */
	creer(saisie: SaisiePeriodeVacances): Promise<PeriodeVacances>
	/**
	 * Toutes les périodes, de la plus récente à la plus ancienne par date de début
	 * (CA-LST-1), départagées par instant de création décroissant — la dernière
	 * enregistrée passe en tête même sur une date de début déjà prise (CA-FRM-6).
	 *
	 * **Lecture pure** : aucune écriture, aucun événement, aucune horloge. L'ordre
	 * livré ne dépend jamais de l'ordre d'énumération des clés : sa règle vit dans
	 * `brain/utils/ordreVacances.ts`, fonction pure sondée par le score de mutation
	 * là où ce service, qui fait de l'I/O, ne peut pas l'être.
	 *
	 * Une période à cheval sur deux mois **et** deux années y apparaît **une fois et
	 * une seule**, à son rang : c'est ce que garantit l'axe identifiant de la clé
	 * (KR-067) — sous un axe jour, `keys('vacances/2026-12')` l'aurait omise en
	 * silence.
	 *
	 * Une clé énumérée dont la valeur a disparu entre les deux appels est
	 * **ignorée** plutôt que rendue en trou : la liste ne peut rien afficher d'un
	 * enregistrement qui n'existe plus, et lever ferait échouer l'écran entier sur
	 * une course que l'appelant ne peut ni prévoir ni réparer.
	 */
	lister(): Promise<readonly PeriodeVacances[]>
	/**
	 * La période que porte un identifiant, ou `null` s'il n'en existe aucune.
	 *
	 * `get(cleVacances(id))` et **rien d'autre** : aucun lookup, aucune énumération.
	 * L'axe identifiant rend la clé **calculable** (KR-067), là où
	 * `CreneauService.lire` doit balayer `keys()` parce que le jour d'un créneau ne
	 * vit que dans sa clé. Un balayage pour retrouver une clé qu'on sait déjà écrire
	 * serait un coût qui croît avec la liste, pour rien.
	 *
	 * **Ne lève jamais sur un identifiant inconnu**, ni sur une valeur disparue entre
	 * deux lectures : les deux rendent `null`, et les confondre est délibéré — un
	 * appelant ne peut rien faire de la distinction. La référence pendante est
	 * **exposée**, jamais réparée et jamais absorbée : l'écran d'édition en fait un
	 * état « introuvable » et sort vers la liste, là où lever ferait tomber l'écran
	 * entier sur un identifiant que personne ne peut prévoir ni réparer. Seul refus à
	 * voix haute, et il vient de `cleVacances` : un identifiant **vide**, qui
	 * produirait `vacances/` — le préfixe d'énumération lui-même, pas une clé.
	 *
	 * **Lecture pure** : aucune écriture, aucun événement, aucune horloge.
	 */
	lire(id: string): Promise<PeriodeVacances | null>
	/**
	 * Corrige une période déjà enregistrée (CA-FRM-6).
	 *
	 * **Lève** dans quatre cas, et n'écrit alors rien du tout — ni `set`, ni
	 * `remove`, ni `ecrireAtomiquement` : les trois refus de `creer` (début mal
	 * formé ou inexistant au calendrier, fin idem, fin qui **précède** le début),
	 * plus l'identifiant inconnu. Les gardes de forme sont **exactement les mêmes que
	 * celles de `creer`, dans le même ordre**, et par construction : deux chemins
	 * d'écriture qui valideraient différemment feraient accepter à la correction ce
	 * que la création refuse. La fin **égale** au début reste donc **acceptée** ici
	 * aussi (spec consolidée § 3, l.173 ; contraste assumé avec `CreneauService`,
	 * KR-065).
	 *
	 * L'identifiant inconnu est, lui, un **défaut d'appelant** — inverse exact de
	 * `lire`, qui expose la même situation par un `null` parce que son appelant peut
	 * en faire un écran : on ne corrige pas ce qui n'existe pas, et écrire quand même
	 * **ressusciterait** un enregistrement disparu.
	 *
	 * `id` et `creeLe` sont **conservés**, et cette méthode **n'appelle aucune
	 * horloge**. `creeLe` est l'« horodatage absolu de création » : lui faire dire
	 * « dernière touche » en ferait un nom qui ment, et surtout ferait **remonter la
	 * période en tête** de la liste à chaque correction (CA-LST-1, où `creeLe`
	 * départage deux périodes de même début). Aucun champ `modifieLe` n'est ajouté :
	 * aucune source produit n'en porte un.
	 *
	 * **Une transaction, UNE opération : `[set]`**, jamais `[remove, set]`. La clé
	 * ne porte que l'identifiant, donc elle ne se **déplace** jamais à la correction
	 * — KR-049 est sans objet ici, contrairement à `CreneauService`, dont la clé
	 * porte le jour. Un `remove` sur la **même** clé serait un chemin
	 * d'auto-effacement : interrompue entre les deux opérations, la transaction
	 * laisserait la période nulle part.
	 */
	modifier(id: string, saisie: SaisiePeriodeVacances): Promise<PeriodeVacances>
	/**
	 * Efface la période que porte un identifiant (it3, plan § 4).
	 *
	 * **Résout sans lever sur un identifiant inconnu** — inverse exact de
	 * `modifier`, et le motif n'est pas la clémence : l'état demandé par l’artisane est
	 * déjà celui de l'appareil, il n'y a rien à réparer. La liste n'étant jamais
	 * démontée (KR-026), une ligne périmée rend ce chemin atteignable par un geste
	 * réel — lever ferait tomber l'écran entier sur un double clic ou sur une ligne
	 * effacée ailleurs. `modifier`, elle, lève : on ne corrige pas ce qui n'existe
	 * pas, et écrire quand même **ressusciterait** un enregistrement disparu.
	 *
	 * **Ne lit rien** : ni `get`, ni `keys`, ni l'horloge. La clé est **calculée**
	 * par `cleVacances(id)` (KR-067) ; un `remove` sur une clé absente est un
	 * no-op, donc vérifier l'existence avant d'effacer serait un aller-retour qui
	 * n'écarte aucun cas — et qui rouvrirait une lecture à sérialiser.
	 *
	 * **Une transaction, UNE opération : `[remove]`**, émise
	 * **inconditionnellement**, par le même chemin d'écriture unique que `creer` et
	 * `modifier` — c'est l'unicité de ce chemin qui rend l'atomicité vérifiable.
	 * Jamais un `persistance.remove` direct.
	 *
	 * **Aucun `AppEvents`** : aucun abonné n'existe, et un événement sans
	 * consommateur est une dette, pas un contrat. L'écran rafraîchit sa liste
	 * lui-même après résolution.
	 *
	 * Seul refus, **hérité de `cleVacances`** : un identifiant **vide**, qui
	 * produirait `vacances/` — le préfixe d'énumération lui-même, pas une clé.
	 */
	supprimer(id: string): Promise<void>
}

export type DependancesVacancesService = {
	readonly persistance: PersistenceService
	readonly maintenant: Horloge
}

/**
 * Identifiant stable d'une période — jamais son motif, qui n'est ni unique, ni
 * immuable, ni même obligatoire.
 *
 * Construit sur l'instant injecté (donc lisible et trié chronologiquement) plus un
 * suffixe aléatoire, qui garantit l'unicité de deux périodes nées dans la même
 * milliseconde. `crypto.randomUUID` serait plus canonique mais est absent de
 * jsdom : le remplacer par une rustine de test ferait diverger le code testé du
 * code livré, exactement là où on cherche une garantie.
 *
 * Trois lignes recopiées de `CreneauService.ts::genererIdCreneau` plutôt qu'une
 * promotion en `brain/utils/` : même arbitrage qu'aux itérations 1 de `catalogue`
 * et de `creneaux` — promouvoir rouvrirait `SeanceService.ts` et ses quatre
 * fichiers (KR-019) pour une abstraction à quatre appelants triviaux. Les espaces
 * de clés sont séparés : aucune collision n'est possible entre eux.
 */
function genererIdPeriode(instant: number): string {
	const suffixe = Math.random().toString(36).slice(2, 10)
	return `${instant.toString(36)}-${suffixe}`
}

/**
 * Les deux gardes que `creer` et `modifier` passent **toutes deux, dans cet
 * ordre** — forme d'abord, domaine ensuite.
 *
 * Une fonction, pas deux blocs recopiés : les deux chemins d'écriture doivent
 * refuser exactement la même chose, sinon la correction accepterait ce que la
 * création refuse, et le message du refus finirait par diverger entre les deux.
 * La **règle**, elle, reste dans le fichier pur qui la porte
 * (`brain/utils/periodeVacances.ts`, sondé par le score de mutation) : ce qui vit
 * ici, c'est l'ordre et le message.
 *
 * `nombreJoursPeriode` lève sur une forme qui n'est pas `AAAA-MM-JJ` comme sur un
 * jour inexistant au calendrier ; sa VALEUR n'est pas gardée, et c'est le point :
 * le nombre de jours est une VUE, recalculée à l'affichage depuis les deux bornes
 * — la persister la ferait diverger d'elles à la première correction de date.
 *
 * Puis la garde de DOMAINE, déléguée elle aussi : elle n'est pas symétrique de
 * celle des créneaux (fin **ÉGALE** au début acceptée, spec consolidée § 3, l.173,
 * KR-065).
 *
 * Elle ne lit **aucune horloge** et n'écrit **rien** : c'est ce qui permet aux deux
 * appelants de la placer avant leur première lecture comme avant leur première
 * écriture.
 */
function garderBornesRecevables(saisie: SaisiePeriodeVacances): void {
	nombreJoursPeriode(saisie.dateDebut, saisie.dateFin)

	if (!estFinValide(saisie.dateDebut, saisie.dateFin)) {
		throw new Error(
			`VacancesService — la fin « ${saisie.dateFin} » précède le début « ${saisie.dateDebut} »`,
		)
	}
}

export function creerVacancesService(deps: DependancesVacancesService): VacancesService {
	const { persistance, maintenant } = deps

	/**
	 * File sérialisante — **`modifier` et `supprimer`, elles seules** (voir
	 * l'en-tête du fichier).
	 *
	 * Recopiée de `CreneauService.ts:267-275`, elle-même recopiée de
	 * `ModeleService.ts` : la file ne garde **jamais** un état rejeté — un échec
	 * appartient à son appelant, et une file bloquée en rejet paralyserait tout le
	 * reste du service.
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

	async function creer(saisie: SaisiePeriodeVacances): Promise<PeriodeVacances> {
		// Gardes de forme puis de domaine, AVANT la lecture d'horloge et avant toute
		// écriture — les mêmes deux que `modifier`, et dans le même ordre, parce que
		// c'est la même fonction.
		garderBornesRecevables(saisie)

		// UNE seule lecture d'horloge : `id` et `creeLe` doivent porter le même
		// instant, sinon la ligne se rangerait selon une milliseconde que rien
		// n'explique (CA-TEC-3).
		const instant = maintenant()
		const id = genererIdPeriode(instant)

		// Grammaire de la clé déléguée à `persistenceKeys` : la redoubler ici en
		// ferait deux règles qui divergeraient.
		const cle = cleVacances(id)

		// Motif rogné, jamais refusé : il est facultatif (spec consolidée § 3,
		// l.165). Une saisie d'espaces seuls devient `''` plutôt qu'un libellé
		// invisible qui ferait apparaître une seconde ligne vide sous la plage de
		// dates. Aucune borne de longueur : rien dans la spec consolidée ni dans le
		// doc de critères n'en porte une, et un chiffre inventé ici serait une règle
		// métier sortie du code.
		const valeur: PeriodeVacances = {
			id,
			dateDebut: saisie.dateDebut,
			dateFin: saisie.dateFin,
			motif: saisie.motif.trim(),
			creeLe: instant,
		}

		// Une seule opération, mais toujours par la transaction : un `set` direct
		// ferait de `vacances/<id>` une clé écrite par deux chemins différents, et
		// c'est l'unicité de chemin qui rend l'atomicité vérifiable — celle dont
		// `modifier` se sert désormais, par ce même chemin et lui seul.
		await persistance.ecrireAtomiquement([{ operation: 'set', cle, valeur }])

		return valeur
	}

	async function lister(): Promise<readonly PeriodeVacances[]> {
		const cles = await persistance.keys(PREFIXE_VACANCES)
		const lus = await Promise.all(cles.map((cle) => persistance.get<PeriodeVacances>(cle)))
		return lus
			.filter((periode): periode is PeriodeVacances => periode !== null)
			.sort(comparerPeriodes)
	}

	async function lire(id: string): Promise<PeriodeVacances | null> {
		// La clé est CALCULÉE, jamais cherchée : aucun `keys()`, aucun lookup — c'est
		// ce que l'axe identifiant achète (KR-067). Le `null` de `get` couvre les
		// deux cas, volontairement confondus : identifiant inconnu et valeur disparue
		// entre deux lectures. La référence pendante ressort telle quelle, exposée à
		// l'appelant, jamais réparée et jamais levée.
		return persistance.get<PeriodeVacances>(cleVacances(id))
	}

	async function modifierImpl(
		id: string,
		saisie: SaisiePeriodeVacances,
	): Promise<PeriodeVacances> {
		// Gardes de FORME puis de DOMAINE d'abord, avant la moindre lecture et avant
		// toute écriture : exactement les mêmes deux que `creer`, dans le même ordre,
		// parce que c'est la même fonction (voir `garderBornesRecevables`).
		garderBornesRecevables(saisie)

		// Précondition relue EN DIRECT, jamais par `lire()` : appeler la méthode
		// publique ferait dépendre une garde d'écriture d'un contrat de lecture que
		// n'importe quel bouchon peut redéfinir, et un espion posé dessus ne verrait
		// de toute façon rien — la fabrique capture le corps, pas la méthode.
		const cle = cleVacances(id)
		const existant = await persistance.get<PeriodeVacances>(cle)
		if (existant === null) {
			// Défaut d'appelant, à voix haute — inverse exact de `lire` : on ne corrige
			// pas ce qui n'existe pas, et écrire quand même ressusciterait un
			// enregistrement disparu, sous une clé que plus rien ne rattache à l’artisane.
			throw new Error(`VacancesService — modifier appelée sur une période inconnue « ${id} »`)
		}

		// Champs énumérés UN PAR UN, jamais `...existant` : un champ étranger tombé
		// dans la persistance (une version antérieure, une restauration) se
		// réécrirait à chaque correction sans que rien ne le dise. `id` vient du
		// PARAMÈTRE — c'est lui qui a désigné la clé lue ; `creeLe` vient de
		// l'enregistrement relu et de NULLE PART ailleurs. Aucune horloge n'est
		// appelée ici : corriger ne fait pas remonter la période en tête (CA-LST-1).
		// Motif rogné, comme à la création, et pour la même raison : des espaces
		// seuls feraient une seconde ligne vide sous la plage de dates.
		const valeur: PeriodeVacances = {
			id,
			dateDebut: saisie.dateDebut,
			dateFin: saisie.dateFin,
			motif: saisie.motif.trim(),
			creeLe: existant.creeLe,
		}

		// UNE opération `set`, jamais `[remove, set]` : la clé ne porte que
		// l'identifiant, elle ne se DÉPLACE donc pas à la correction (KR-049 sans
		// objet ici). Et toujours par la transaction, jamais un `set` direct : c'est
		// l'unicité du chemin d'écriture qui rend l'atomicité vérifiable.
		await persistance.ecrireAtomiquement([{ operation: 'set', cle, valeur }])

		return valeur
	}

	async function supprimerImpl(id: string): Promise<void> {
		// AUCUNE lecture, d'aucune sorte : ni `get`, ni `keys`, ni l'horloge. La clé
		// est CALCULÉE (KR-067), là où `CreneauService.supprimer` doit d'abord la
		// retrouver parce que le jour d'un créneau ne vit que dans sa clé. Vérifier
		// l'existence avant d'effacer n'écarterait aucun cas — un `remove` sur une clé
		// absente est un no-op — et rouvrirait une lecture à sérialiser.
		//
		// D'où l'absence de tout `if` : la transaction part INCONDITIONNELLEMENT, et
		// un identifiant inconnu résout sans lever. Le seul refus vient de
		// `cleVacances`, sur un identifiant vide, qui produirait le préfixe
		// d'énumération lui-même.
		//
		// UNE transaction, UNE opération, et toujours par elle plutôt que par un
		// `persistance.remove` direct : c'est l'unicité du chemin d'écriture qui rend
		// l'atomicité vérifiable, la même que celle de `creer` et de `modifier`.
		await persistance.ecrireAtomiquement([
			{ operation: 'remove', cle: cleVacances(id) } as const,
		])
	}

	/**
	 * Les deux seuls points d'entrée en file du service — les corps sont appelés
	 * **par elle**, jamais par une méthode publique : un `enSerie` imbriqué dans un
	 * `enSerie` s'attend lui-même, et l'interblocage est muet à l'exécution.
	 */
	function modifier(id: string, saisie: SaisiePeriodeVacances): Promise<PeriodeVacances> {
		return enSerie(() => modifierImpl(id, saisie))
	}

	function supprimer(id: string): Promise<void> {
		return enSerie(() => supprimerImpl(id))
	}

	return { creer, lister, lire, modifier, supprimer }
}
