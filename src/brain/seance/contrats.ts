/**
 * Les **types de données** du contrat `SeanceService` — la séance, ses entrées de
 * journée, ses lectures composées. Aucune fonction, aucun état, aucune clé de
 * persistance : des formes, et leurs docblocs.
 *
 * Sortis de `SeanceService.ts` au tour de correction de PR de l'itération 2 de
 * `statistiques` (KR-019 / KR-015) : le fichier hôte était à 881 lignes, au-delà
 * du **bloqueur de fusion** de 800 de `docs/WORKFLOW.md` § Component size limits.
 * **Split mécanique**, sixième du même contrat après `bascules`, `demarrage`,
 * `lectures`, `retrait` et `referencesClassees` — et le seul qui ne déplace aucun
 * comportement : rien d'exécutable n'a bougé, `SeanceService.ts` re-exporte chacun
 * de ces types, donc **aucun chemin d'import d'appelant ne change** (quarante-quatre
 * modules importent de `brain/SeanceService`). `tsc` et la suite entière le
 * vérifient, et aucun test n'a été modifié pour ça.
 *
 * L'interface `SeanceService` elle-même, sa file sérialisante et sa fabrique
 * restent dans le fichier hôte : c'est la FAÇADE, elle ne se re-découpe pas — la
 * couper en morceaux ferait perdre la seule vue d'ensemble du contrat.
 */
import type { CibleChrono, StatutSeance } from '../regles'
import type { SourcesJourVentilables } from '../utils/rapport'
import type { AjustementJournee, JourISO } from '../utils/temps'

/**
 * Une séance. `quantite` et `prixUnitaire` sont nullables : ils ne sont pas connus
 * au démarrage — ils se saisissent à la clôture (CA-FIN-2 / CA-FIN-3). Les laisser
 * à zéro par défaut ferait passer « pas encore su » pour « vaut zéro », et zéro est
 * précisément le diviseur qui casse le calcul de rentabilité.
 */
export type Seance = {
	readonly id: string
	readonly reference: string
	readonly statut: StatutSeance
	readonly quantite: number | null
	readonly prixUnitaire: number | null
	/** Horodatage absolu de création, en millisecondes. */
	readonly creeeLe: number
}

/**
 * L'intervalle en cours. Il n'y en a **jamais deux** : une seule clé de persistance
 * le porte, tous types de chronomètre confondus (KR-001).
 */
export type IntervalleActif = {
	readonly cible: CibleChrono
	/** Borne de début absolue. La durée s'en recalcule, elle ne s'accumule pas. */
	readonly debut: number
}

/**
 * Ce que porte `chrono/seance-courante` : un identifiant, jamais une copie de la
 * séance. Un doublon de séance divergerait de `seance/<id>` à la première
 * modification — les références sont par identifiant stable, toujours.
 */
export type PointeurSeanceCourante = {
	readonly idSeance: string
}

/**
 * Une entrée de `JournéeTravail` pour une séance et un jour donnés.
 *
 * `dureeCumuleeMs` est un **cumul**, pas un delta : c'est le total de fabrication
 * de cette séance pour ce jour-là, tel qu'il sera lu et ajusté à la main par la
 * feature `production`.
 */
export type EntreeJournee = {
	readonly idSeance: string
	readonly jour: JourISO
	readonly dureeCumuleeMs: number
}

/**
 * Une entrée « Autre » **close** — le temps qui n'est pas de la fabrication
 * (interruption, comptabilité, publicité…).
 *
 * Quatre champs, exactement ceux de la spec consolidée § 3 (l.147-151) :
 * `{ id, horodatage_debut, horodatage_fin, séance_liée (optionnel) }`. Le jour
 * n'y figure pas — il vit dans la clé (`autre/<jour>/<id>`) ; le porter des deux
 * côtés le ferait diverger.
 *
 * Deux bornes absolues, jamais une durée : la durée se **recalcule**
 * (`fin - debut`), comme partout ailleurs dans ce domaine (CA-TEC-3). Un cumul
 * par jour aurait été une agrégation irréversible — non écrite ici, elle serait
 * perdue, pas reportée.
 *
 * L'entrée n'existe qu'une fois l'intervalle refermé : tant qu'« Autre » tourne,
 * ce qui existe est `chrono/intervalle-actif`, et lui seul.
 */
export type EntreeAutre = {
	readonly id: string
	/** Horodatage absolu de début, en millisecondes. */
	readonly debut: number
	/** Horodatage absolu de fin, en millisecondes. */
	readonly fin: number
	/** Séance à laquelle cette interruption se rattache, `null` si autonome. */
	readonly idSeanceLiee: string | null
}

/**
 * Le temps de travail déjà accumulé aujourd'hui, et le jour auquel il se rapporte.
 *
 * Les deux d'un bloc, jamais deux lectures séparées : la date affichée et le
 * nombre affiché viennent de la **même** lecture d'horloge, sinon un montage à
 * cheval sur minuit montrerait le cumul d'hier sous la date d'aujourd'hui.
 */
export type CumulJour = {
	readonly jour: JourISO
	readonly totalMs: number
	/**
	 * La durée « Autre » **imposée** au jour, ou `null` quand l’artisane n'a rien posé.
	 *
	 * Elle est déjà comptée dans `totalMs` — ce champ n'est pas un terme à ajouter,
	 * c'est un **état à signaler** : l'Accueil pose la pastille `LIBELLE_ETAT_AJUSTE`
	 * à côté du cumul quand il n'est pas `null` (CA-AUT-5), plutôt que d'afficher
	 * une valeur nue indiscernable d'une mesure.
	 */
	readonly autreImposeMs: number | null
	/**
	 * Un chronomètre « Autre » **tourne sur ce jour**.
	 *
	 * Ce que l'Accueil en fait est un choix d'écran (la pastille d'activité pulsée
	 * et la pastille « Ajusté » ne se montrent jamais ensemble, plan § 3) ; ce que
	 * le contrat garantit est le fait, lu dans la même transaction de lecture que le
	 * total — deux lectures séparées pourraient se contredire.
	 */
	readonly autreEnCours: boolean
}

/**
 * Ce que porte `ajustement-autre/<jour>` : la **durée totale** de temps « Autre »
 * que l’artisane a posée pour cette journée-là (CA-AUT-1).
 *
 * Un objet et non un nombre nu, comme les trois autres espaces de temps
 * (`EntreeJournee`, `EntreeAutre`, `Creneau`) : une valeur étrangère ou corrompue
 * se distingue alors d'une valeur légitime par la seule lecture de son champ, et
 * la frontière de persistance l'écarte comme une entrée absente
 * (`dureeAjustementLisible`, `seance/ajustementAutre.ts`).
 *
 * Le jour n'y figure pas — il vit dans la clé. Le porter des deux côtés le ferait
 * diverger, et c'est la clé qui gouverne la lecture par plage.
 *
 * `dureeMs` est **absolue** : c'est ce que le jour vaut, jamais un écart à ajouter
 * au mesuré (KR-021). Les intervalles `autre/<jour>/*` ne sont jamais touchés par
 * son écriture (CA-AUT-3) — l'ajustement gouverne la **lecture**, il ne détruit
 * rien.
 */
export type AjustementAutre = {
	readonly dureeMs: number
}

/**
 * Une ligne de l'écran « Temps « Autre » » — une journée connue de l'appareil, et
 * tout ce qu'il faut pour la rendre **sans rien recalculer**.
 *
 * `retenuMs` est **déjà résolu** : c'est `autreImposeMs` quand il existe, la mesure
 * sinon. L'écran affiche ce nombre-là tel quel et n'a aucune règle de substitution
 * à connaître — la règle vit dans `autreDuJourMs` (`brain/utils/temps.ts`), fichier
 * pur sondé par le score de mutation. Une feature qui recomposerait `retenuMs`
 * depuis les deux autres champs en serait une seconde écriture, verte dans son
 * propre fichier (KR-071).
 *
 * `mesureMs` est ce que la journée **mesure** — ses intervalles « Autre » clos,
 * plus l'écoulé de l'« Autre » en cours s'il a commencé ce jour-là. Il reste
 * disponible sous un ajustement, et c'est le point de CA-AUT-3 : un ajustement
 * n'efface aucun intervalle, le retrait rend la valeur mesurée.
 *
 * `autreEnCours` dit qu'un chronomètre « Autre » tourne sur ce jour : c'est le
 * motif de refus de CA-AUT-6, connu de l'écran avant même qu'il tente d'écrire.
 */
export type JourneeAutre = {
	readonly jour: JourISO
	readonly mesureMs: number
	readonly autreImposeMs: number | null
	readonly retenuMs: number
	readonly autreEnCours: boolean
}

/**
 * Ce que rend `ajusterAutreDuJour` : la réussite, ou un **refus nommé**.
 *
 * Le refus est une **donnée**, jamais une levée, et c'est une décision
 * d'architecture, pas de confort : `src/` n'a aucun `ErrorBoundary` (BUG-100), et
 * une levée traversant un gestionnaire d'événement démonterait l'arbre entier au
 * lieu d'afficher le libellé de garde-fou que CA-AUT-6 demande. L'appelant
 * discrimine sur `ok` et n'a aucune chaîne à interpréter.
 *
 * Un seul motif à cette itération — l'union est **fermée**, jamais un `string` :
 * un motif ajouté demain fera rougir tout aiguillage exhaustif au lieu de tomber
 * dans un cas par défaut muet.
 *
 * Ce qui ne passe **pas** par ce type : une saisie invalide (durée négative, non
 * finie, au-delà de 23:59). Celle-là **lève**, comme la saisie de clôture, parce
 * que c'est une erreur d'appelant et non un état du produit que l’artisane peut
 * atteindre — le contrôle h:mm ne sait pas la produire.
 */
export type ResultatAjustementAutre =
	{ readonly ok: true } | { readonly ok: false; readonly motif: 'autre-en-cours' }

/**
 * Ce que l’artisane saisit à la clôture d'une séance (CA-FIN-2, CA-FIN-3).
 *
 * Les deux d'un bloc parce qu'ils sont les deux termes du même calcul : le rapport
 * unitaire est `prixUnitaire ÷ (tempsDeFabrication ÷ quantite)` (spec consolidée
 * § 1.5, l.74). Les passer séparément laisserait écrire une séance close avec un
 * seul des deux, donc une rentabilité incalculable et une fiche muette.
 *
 * `ajustementsMs` porte les corrections manuelles du temps de fabrication, une par
 * journée touchée (CA-FIN-7, spec consolidée § 1.2, l.42). Il est **optionnel** :
 * absent ou vide, la clôture écrit exactement ce qu'elle écrivait avant
 * l'itération 3 — l’artisane qui ne touche à rien ne déclenche rien.
 *
 * Ce que ce champ porte est une **valeur absolue par jour**, jamais un delta, et
 * il ne contient que les journées **réellement modifiées** : le service remplace
 * le cumul du jour visé, y compris quand c'est le jour du flush de l'intervalle en
 * cours (KR-021 — additionner double-compterait le temps déjà affiché à l'écran).
 * Un jour absent des journées existantes est créé.
 */
export type SaisieCloture = {
	readonly quantite: number
	readonly prixUnitaire: number
	readonly ajustementsMs?: readonly AjustementJournee[]
}

/**
 * Instantané complet d'une séance pour l'écran de clôture — la séance, ses
 * journées de travail et leur total, **cohérents entre eux à la milliseconde**.
 *
 * `journees` est triée par jour croissant et porte déjà, s'il y a lieu, l'écoulé
 * de l'intervalle en cours fusionné dans l'entrée de SON jour — sans que rien ne
 * soit versé côté persistance. C'est le point : au moment précis où l’artisane décide,
 * le taux affiché doit compter le temps qu'elle est en train de passer. Un détail
 * qui ne lirait que les journées déjà versées lui mentirait d'exactement la durée
 * de la séance en cours.
 *
 * Invariant tenu, et testé : `totalFabricationMs === Σ journees[].dureeCumuleeMs`.
 * Les deux se lisent côte à côte à l'écran — un total qui ne serait pas la somme
 * de ce qui est affiché est un défaut que rien d'autre ne rattrape.
 */
export type DetailSeance = {
	readonly seance: Seance
	readonly journees: readonly EntreeJournee[]
	readonly totalFabricationMs: number
}

/**
 * Une ligne de la liste Production — la séance, son dernier jour travaillé et son
 * temps de fabrication total (CA-LST-1).
 *
 * Volontairement **plus pauvre** que `DetailSeance` : la liste ne porte pas les
 * journées une par une. Elle en affiche deux projections (une date, une durée), et
 * livrer les entrées de chaque séance à un écran qui ne les lit pas ferait payer à
 * une liste de trente lignes ce que seule la fiche a besoin de savoir.
 *
 * `dernierJour` est le **jour civil de la dernière journée travaillée**, intervalle
 * en cours compris quand il vise cette séance, et `null` quand la séance n'a jamais
 * été travaillée — une séance créée sans démarrer, ou créée puis jamais mise en
 * pause avant que l'intervalle ne disparaisse. Ce `null` est un cas **nominal** et
 * il ne se dégrade pas ici : `?? cleJour(creeeLe)` dans cette charge utile ferait
 * passer « jamais travaillée » pour « travaillée le jour de sa création », et
 * l'écran ne pourrait plus faire la différence. Le repli vit dans
 * `comparerParDernierTravail` (`brain/utils/ordreSeances.ts`), qui range, et nulle
 * part ailleurs.
 *
 * `totalFabricationMs` est « exactement ce que la persistance écrirait si tout
 * s'arrêtait à cet instant » — l'écoulé de l'intervalle en cours est compté dans la
 * vue, jamais versé côté persistance. Une séance `nouveau` vaut donc 0, ce qui est
 * une valeur mesurée et non une absence.
 */
export type ResumeSeance = {
	readonly seance: Seance
	readonly dernierJour: JourISO | null
	readonly totalFabricationMs: number
}

/**
 * Ce qu'une période livre au calcul du rapport : **un instant** et **les jours qui
 * portent du temps**.
 *
 * Les deux d'un bloc, jamais deux appels, et c'est le même motif que `CumulJour` :
 * l'écoulé de l'intervalle en cours se calcule à partir de cet `instant`-là, et une
 * seconde lecture d'horloge côté écran pourrait tomber de part et d'autre de
 * minuit. `instant` n'est donc pas une commodité — c'est ce qui rend la période et
 * son total assertables sur une horloge injectée (KR-002), et l'appelant le
 * repasse tel quel à `agregerPeriode`.
 *
 * `jours` porte **un élément par jour ayant au moins une source lisible**, trié du
 * plus ancien au plus récent. Un jour sans rien n'y figure pas : une semaine
 * entièrement vide rend un tableau vide, jamais sept journées à zéro — les lignes
 * du rapport, elles, sont toujours les quatre mêmes, et c'est `agregerPeriode` qui
 * le garantit.
 *
 * Le type des éléments est `SourcesJourVentilables` (`brain/utils/rapport.ts`),
 * lui-même **assignable** à `SourcesJour` : le service livre exactement ce que le
 * calcul consomme, sans conversion intermédiaire. Une forme propre au service
 * obligerait chaque appelant à re-projeter, et cette projection-là finirait par
 * exister en deux exemplaires.
 */
export type LecturePeriode = {
	readonly instant: number
	readonly jours: readonly SourcesJourVentilables[]
}

/**
 * Ce qu'une **référence** de création pèse en temps de fabrication : sa clé de
 * regroupement, sa graphie, le nombre de séances closes comptées et le temps moyen
 * par unité (spec consolidée § 1.5, l.80-81 — « Moyennes par référence »).
 *
 * `cle` est `cleReference(seance.reference)` (`brain/utils/frequences.ts`), jamais
 * le libellé brut : c'est l'identité de la référence, et la seule clé par laquelle
 * le catalogue s'y joint (KR-033). `libelle` est la **graphie à afficher**, celle
 * de la séance close la plus récente du groupe — une graphie n'est pas une
 * identité, et deux séances « Vache » et « vache » sont la même création.
 *
 * `nombreSeances` compte les séances **closes** (`termine` ou `archive`) du
 * groupe, quantité exploitable ou non : une séance close dont la quantité manque
 * ne disparaît pas du compte, elle ne pèse simplement pas dans la moyenne. Les
 * séances `nouveau`, `demarre` et `pause` sont écartées — une moyenne « sur toutes
 * les séances terminées » ne les connaît pas —, si bien qu'une référence sans
 * aucune séance close ne produit **pas** de groupe.
 *
 * `moyenneParUniteMs` vaut `null` quand aucune séance du groupe n'est
 * exploitable — jamais `0`, qui est une durée mesurée et non une absence. La règle
 * de calcul vit dans `brain/utils/moyennes.ts`, fonction pure sondée par le score
 * de mutation ; ce type n'en porte que le résultat.
 */
export type MoyenneGroupe = {
	/** `cleReference(seance.reference)` — l'identité de la référence. */
	readonly cle: string
	readonly libelle: string
	readonly nombreSeances: number
	readonly moyenneParUniteMs: number | null
}

/**
 * Une ligne de l'onglet Moyennes : un groupe **joint au catalogue**, plus de quoi
 * dessiner sa jauge.
 *
 * `idModele` est `null` quand aucun modèle du catalogue ne porte cette `cle` — une
 * référence **orpheline**. Elle n'est ni réparée ni masquée : une référence
 * pendante se voit (CLAUDE.md § Architecture), et une séance close dont le modèle
 * a été supprimé garde son temps.
 *
 * `pourcentageJauge` est la part de la moyenne la plus longue **de la liste
 * rendue**, de 0 à 100 et **non arrondie** — l'arrondi appartient à l'écran, comme
 * pour `pourcentageDuSmic`. C'est une **décision de design** du 2026-09-01 et non
 * une valeur métier : la spec produit ne dessine aucune jauge, et le `435` du
 * prototype est factice (KR-051).
 */
export type MoyenneReference = MoyenneGroupe & {
	/** `null` = référence orpheline : aucun modèle du catalogue ne porte cette clé. */
	readonly idModele: string | null
	/** 0 à 100, relatif à la moyenne la plus longue de la liste rendue. */
	readonly pourcentageJauge: number
}
