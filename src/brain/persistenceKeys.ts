import type { JourISO } from './utils/temps'

/**
 * Registre des clés de persistance — un endroit unique et auditable.
 *
 * Toute clé du produit se construit ici. Une clé qui porte un identifiant sensible
 * (le code de synchronisation Cloudflare, une clé d'API) se déclare avec un
 * marqueur `/* SENSITIVE *\/` : l'audit de ce qui vit sur l'appareil se fait alors
 * en lisant ce seul fichier. Aucune clé sensible n'existe à ce stade — la feature
 * `sauvegarde` en posera une.
 */

/** Préfixe des séances. `keys(PREFIXE_SEANCE)` énumère toutes les séances. */
export const PREFIXE_SEANCE = 'seance/'

/**
 * Préfixe des entrées de `JournéeTravail`, **axe jour d'abord**.
 *
 * Le tri lexicographique du jour ISO est ce qui rend la requête de plage utile :
 * `keys('journee/2026-08')` énumère un mois entier sans lire une seule valeur.
 * C'est le chemin chaud (l'Accueil relit le jour courant à chaque lancement) et
 * celui des rapports périodiques. Le besoin inverse — sommer les journées d'UNE
 * séance, une seule fois à la clôture — se replie sur un balayage de clés.
 */
export const PREFIXE_JOURNEE = 'journee/'

/**
 * Préfixe des entrées « Autre » (interruption, comptabilité, publicité…), **axe
 * jour d'abord**, exactement comme `journee/` et pour la même raison : les
 * rapports périodiques lisent une plage de jours (spec consolidée § 1.5).
 *
 * Espace de clés **strictement séparé** de `journee/`, et ce n'est pas un détail
 * de rangement : les deux temps entrent différemment dans les agrégats — la
 * fabrication compte **toujours intégralement** dans le temps d'un objet, l'« Autre »
 * jamais (doc de critères § 14 point 14, distinction (a) / (b)). Loger une entrée
 * « Autre » sous `journee/<jour>/<id>` la ferait compter comme de la fabrication
 * par tout balayage de ce préfixe : un objet artificiellement rentable, sans
 * personne pour le voir.
 *
 * Le motif d'origine — « quatre catégories distinctes qui s'additionnent » — est
 * **abrogé** depuis la règle de l'enveloppe (§ 14 point 14, 2026-08-27) : marché et
 * boutique *contiennent* les deux autres au lieu de s'y ajouter. La séparation des
 * espaces de clés, elle, reste juste ; seule sa justification change.
 */
export const PREFIXE_AUTRE = 'autre/'

/**
 * Préfixe des **ajustements** de temps « Autre », un par jour au plus — l'axe jour,
 * comme les quatre espaces de temps, et pour la même raison (spec consolidée
 * § 1.5 : les rapports lisent une plage de jours).
 *
 * Espace de clés **strictement distinct** de `autre/`, et ce n'est pas un
 * rangement : les deux portent deux données de nature différente, tranchées au
 * cadrage de la feature `autre` (doc de critères § 14 point 13, décision du
 * 2026-09-02, alinéa *(ii)*). `autre/<jour>/<id>` porte des intervalles
 * **mesurés** ; `ajustement-autre/<jour>` porte la **durée totale du jour** que
 * L’artisane a posée après coup. Une entrée synthétique de plus sous `autre/` saurait
 * ajouter, pas remplacer : poser `01:00` sur un jour mesuré à 1 h 40 exigerait de
 * **détruire** des intervalles mesurés, ce que CA-AUT-3 interdit.
 *
 * La séparation est aussi ce qui rend `keys()` sûr des deux côtés :
 * `'ajustement-autre/…'` ne commence pas par `'autre/'`, donc aucun balayage
 * d'intervalles ne ramasse un ajustement, et aucune durée posée à la main ne se
 * fait compter comme du temps chronométré.
 *
 * **Deux segments, pas trois** : le jour EST l'identité de l'entrée. Il y a au plus
 * un ajustement par jour — deux vaudraient deux totaux concurrents, et lequel fait
 * foi n'est pas une question qui se tranche en silence (même refus que les deux
 * ajustements d'un même jour à la clôture, `exigerSaisieValide`).
 */
export const PREFIXE_AJUSTEMENT_AUTRE = 'ajustement-autre/'

/**
 * Préfixe des créneaux de vente (marché / boutique), **axe jour d'abord**,
 * exactement comme `journee/` et `autre/` et pour la même raison : les rapports
 * périodiques lisent une plage de jours (spec consolidée § 1.5).
 *
 * Espace de clés **strictement séparé** des trois autres, et c'est la règle de
 * l'**enveloppe** qui l'exige désormais (doc de critères § 14 point 14, 2026-08-27,
 * relue avec l’artisane le 2026-08-28) : un créneau n'est pas un terme qui s'ajoute,
 * c'est une plage horaire que la fabrication et l'« Autre » ventilent, et le temps
 * du jour vaut `max(union des plages, fabrication + Autre)`. Un créneau logé sous
 * `journee/` serait compté comme de la fabrication par tout balayage de ce préfixe
 * — donc **additionné** au lieu d'envelopper, ce qui compterait deux fois chaque
 * minute travaillée pendant un marché. Le motif d'origine — « quatre catégories
 * distinctes qui s'additionnent » — est abrogé ; la séparation reste juste.
 *
 * Coût assumé et nommé (KR-049) : contrairement à `journee/` et `autre/`, dont le
 * jour est **dérivé** d'une borne d'intervalle figée, le jour d'un créneau est
 * **saisi** et modifiable — l'éditer déplace donc la clé, et ce déplacement devra
 * tenir en un seul `ecrireAtomiquement([remove, set])` (itération 2). C'est
 * exactement ce que rend possible le fait que le jour ne vive que d'un côté.
 */
export const PREFIXE_CRENEAU = 'creneau/'

/**
 * Préfixe des modèles du catalogue. `keys(PREFIXE_MODELE)` énumère tout le
 * catalogue — c'est la seule requête dont `ModeleService.lister` a besoin, et
 * c'est aussi celle qui sert au dédoublonnage par nom normalisé (CA-CAT-3).
 *
 * Axe **identifiant**, comme `seance/` et pour la même raison : un modèle n'a pas
 * de jour. Le nom, lui, n'entre jamais dans la clé bien qu'il porte l'unicité du
 * registre (`cleReference`, insensible à la casse) — une clé par nom se
 * réécrirait à chaque changement de graphie, et les références du produit sont
 * par identifiant stable, toujours.
 */
export const PREFIXE_MODELE = 'modele/'

/**
 * Préfixe des périodes de vacances, **axe identifiant** — jamais l'axe jour.
 *
 * C'est la seule des cinq catégories de temps dont la date est un **intervalle**
 * et non un jour (spec consolidée § 3, l.161-165 : `date_debut` et `date_fin`).
 * `vacances/<debut>/<id>` ferait que `keys('vacances/2026-08')` **omettrait en
 * silence** toute période à cheval sur le mois — la fermeture du 20 décembre au
 * 5 janvier ne serait ni dans décembre ni dans janvier — et aucune migration de
 * schéma n'existe dans ce dépôt pour rattraper des clés déjà écrites (KR-067).
 * Les deux bornes vivent donc dans la **valeur**, ensemble, et la clé ne porte
 * que l'identifiant.
 *
 * Cette catégorie ne compte pas dans le temps de travail (spec consolidée § 1.4,
 * l.68 : fabrication + Autre + marché + boutique) — elle existe pour que les
 * graphiques ne montrent pas de vide. Espace de clés strictement séparé des
 * quatre autres, comme eux le sont entre eux.
 */
export const PREFIXE_VACANCES = 'vacances/'

/**
 * Clé UNIQUE de l'intervalle en cours, tous types de chronomètre confondus.
 *
 * C'est la mitigation de KR-001, et elle est **structurelle** : un seul intervalle
 * actif est représentable, donc « deux compteurs qui tournent » n'est pas un état
 * que le schéma sait décrire. L'exclusivité de CA-CHR-6 ne sera jamais une règle
 * applicative vérifiée après coup — et c'est pourquoi cette clé n'est pas
 * paramétrée par la cible : elle n'a ni argument ni variante.
 */
const CLE_CHRONO_INTERVALLE_ACTIF = 'chrono/intervalle-actif'

/**
 * Pointeur vers la séance que l'Accueil montre — démarrée **ou en pause**.
 *
 * Strictement distinct de `chrono/intervalle-actif`, qui garde son seul sens :
 * « un chrono tourne » (KR-001). Une séance en pause n'a plus d'intervalle par
 * construction ; sans ce pointeur, la carte n'existerait pas dans l'état même
 * qu'elle doit prouver (CA-CHR-5), et la retrouver par balayage de `seance/`
 * deviendrait ambigu dès que plusieurs séances peuvent être en pause (feature
 * `production`).
 */
const CLE_CHRONO_SEANCE_COURANTE = 'chrono/seance-courante'

/**
 * Marqueur d'amorçage du catalogue — écrit **une fois**, jamais effacé.
 *
 * Clé **constante**, hors de tout préfixe d'énumération (`modele/`, `seance/`,
 * `journee/`, `autre/`) : c'est un fait unique de l'appareil, pas un
 * enregistrement d'un registre. La loger sous `modele/` la ferait lire comme un
 * modèle par `keys(PREFIXE_MODELE)`, c'est-à-dire par la requête même dont vit le
 * dédoublonnage du catalogue (CA-CAT-3) — une ligne fantôme, sans nom ni prix, au
 * milieu des créations de l’artisane. Même doctrine que `chrono/intervalle-actif`.
 *
 * Sa présence, et elle seule, dit « l'historique a déjà été balayé » : c'est ce
 * qui empêche un second passage de ressusciter une ligne que l’artisane a depuis
 * archivée ou supprimée (KR-040).
 */
const CLE_AMORCAGE_CATALOGUE = 'catalogue/amorcage'

/**
 * SMIC horaire de référence réglé par l’artisane (CA-SET-1).
 *
 * Clé **constante**, hors de tout préfixe d'énumération (`seance/`, `journee/`,
 * `autre/`, `modele/`) : c'est une préférence unique de l'appareil, pas un
 * enregistrement d'un registre. Même doctrine que `chrono/intervalle-actif` et
 * `catalogue/amorcage`.
 *
 * **Une clé par préférence** (KR-047), jamais un enregistrement `reglages` unique
 * qui porterait toutes les préférences ensemble : la feature `sauvegarde` (9) y
 * logerait le code de synchronisation, donnée sensible qui doit porter son marqueur
 * `/* SENSITIVE *\/`. Les faire cohabiter dans une même valeur rendrait l'audit de
 * ce fichier illisible — on ne saurait plus dire, en le lisant, quelle clé porte un
 * secret.
 *
 * La valeur écrite est un nombre nu (euros par heure). Elle est relue en `unknown`
 * et passée par `smicUtilisable` (`brain/utils/smic.ts`) : une valeur corrompue sur
 * l'appareil ne doit jamais devenir le diviseur du rapport unitaire (KR-045).
 */
const CLE_REGLAGE_SMIC_REFERENCE = 'reglages/smic-reference'

/**
 * Forme d'un jour civil, exactement celle que produit `cleJour` : `AAAA-MM-JJ`,
 * année sur quatre chiffres comprise. Une clé de jour de longueur variable
 * casserait le tri lexicographique dont vit la requête de plage.
 */
const FORME_JOUR_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Clé d'une séance, par identifiant stable — jamais par nom de référence.
 *
 * Un identifiant vide produirait `seance/`, c'est-à-dire le préfixe lui-même :
 * la séance écraserait l'énumération et la référence deviendrait indistinguable.
 * L'entrée invalide est donc refusée à voix haute, pas silencieusement acceptée.
 */
export function cleSeance(idSeance: string): string {
	if (idSeance.trim() === '') {
		throw new Error('persistenceKeys — cleSeance appelée sans identifiant de séance')
	}
	return `${PREFIXE_SEANCE}${idSeance}`
}

/**
 * Clé d'un modèle du catalogue, par identifiant stable — jamais par nom, même
 * normalisé.
 *
 * Même garde que `cleSeance`, et pour la même raison : un identifiant vide
 * produirait `modele/`, c'est-à-dire le préfixe d'énumération lui-même. Le
 * modèle écraserait la requête de plage qui devait l'énumérer, et le catalogue
 * entier deviendrait indistinguable d'une de ses lignes. L'entrée invalide est
 * donc refusée à voix haute, pas silencieusement acceptée.
 */
export function cleModele(idModele: string): string {
	if (idModele.trim() === '') {
		throw new Error('persistenceKeys — cleModele appelée sans identifiant de modèle')
	}
	return `${PREFIXE_MODELE}${idModele}`
}

/**
 * Clé d'une période de vacances, par identifiant stable — **calque exact de
 * `cleModele`**, et pour les mêmes raisons.
 *
 * Un identifiant vide produirait `vacances/`, c'est-à-dire le préfixe
 * d'énumération lui-même : la période écraserait la requête qui devait
 * l'énumérer, et la liste entière deviendrait indistinguable d'une de ses lignes.
 * L'entrée invalide est donc refusée à voix haute, pas silencieusement acceptée.
 *
 * **Aucun `decomposerCleVacances` en regard** : sous l'axe identifiant, la clé ne
 * porte rien qu'il faille recomposer — les deux bornes sont dans la valeur (spec
 * consolidée § 3, l.161-165). L'inverse d'une clé de créneau existe parce que le
 * jour n'y vit QUE dans la clé ; ici il n'y a rien à rendre.
 */
export function cleVacances(id: string): string {
	if (id.trim() === '') {
		throw new Error('persistenceKeys — cleVacances appelée sans identifiant de période')
	}
	return `${PREFIXE_VACANCES}${id}`
}

/**
 * Clé de l'entrée de `JournéeTravail` d'une séance, pour un jour donné.
 *
 * `journee/<jour>/<idSeance>` — trois segments, jamais deux : un segment vide
 * produirait `journee//<id>` ou `journee/<jour>/`, deux clés qui se confondent
 * avec le préfixe d'énumération du niveau supérieur et corrompent la requête de
 * plage. Les deux entrées invalides sont donc refusées à voix haute.
 */
export function cleJournee(jour: JourISO, idSeance: string): string {
	if (!FORME_JOUR_ISO.test(jour)) {
		throw new Error(
			`persistenceKeys — cleJournee appelée avec un jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`,
		)
	}
	if (idSeance.trim() === '') {
		throw new Error('persistenceKeys — cleJournee appelée sans identifiant de séance')
	}
	return `${PREFIXE_JOURNEE}${jour}/${idSeance}`
}

/**
 * Identifiant de séance porté par une clé `journee/<jour>/<idSeance>` — le
 * **dernier segment**, jamais une sous-chaîne (KR-012).
 *
 * L'inverse de `cleJournee`, et elle vit ici pour la même raison qu'elle : la
 * forme de la clé se décide dans ce fichier, la relire ailleurs ferait vivre la
 * même grammaire à deux endroits. Elle était privée à `SeanceService.ts` jusqu'à
 * l'itération 5 de `cloture`, où `supprimer()` en devient le second appelant.
 *
 * `cle.includes(idSeance)` compterait — ou effacerait — les journées d'une séance
 * voisine dont l'identifiant contient celui qu'on cherche : `a1` trouverait `a12`.
 * Les identifiants sont générés sur un instant en base 36 plus un suffixe
 * aléatoire, donc rien n'interdit ce préfixe — et le rapport serait faux, ou la
 * journée perdue, sans une ligne d'erreur nulle part.
 *
 * Aucune garde de forme : la fonction se lit sur ce que `keys(PREFIXE_JOURNEE)` a
 * énuméré, pas sur une saisie. Une clé sans barre oblique rend la clé entière, ce
 * qui ne peut égaler aucun identifiant de séance réel — donc n'entre dans aucun
 * filtre. Refuser à voix haute ici ferait échouer un balayage entier sur une seule
 * clé étrangère.
 */
export function idSeanceDeLaCleJournee(cle: string): string {
	return cle.slice(cle.lastIndexOf('/') + 1)
}

/**
 * Clé d'une entrée « Autre » close, pour un jour donné.
 *
 * `autre/<jour>/<id>` — trois segments, même forme et mêmes gardes que
 * `cleJournee` : un segment vide produirait `autre//<id>` ou `autre/<jour>/`, qui
 * se confondent avec le préfixe d'énumération du niveau supérieur et corrompent
 * la requête de plage.
 *
 * `id` est celui de l'entrée « Autre » elle-même (spec consolidée § 3, l.147-151),
 * jamais celui d'une séance : une entrée « Autre » peut être rattachée à une
 * séance comme elle peut être autonome, et deux entrées d'une même séance dans une
 * même journée doivent rester deux entrées.
 *
 * Le jour n'est pas dans la valeur — il est ici. Un jour porté des deux côtés
 * finirait par diverger, et c'est la clé qui gouverne la lecture par plage.
 */
export function cleAutre(jour: JourISO, id: string): string {
	if (!FORME_JOUR_ISO.test(jour)) {
		throw new Error(
			`persistenceKeys — cleAutre appelée avec un jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`,
		)
	}
	if (id.trim() === '') {
		throw new Error("persistenceKeys — cleAutre appelée sans identifiant d'entrée Autre")
	}
	return `${PREFIXE_AUTRE}${jour}/${id}`
}

/**
 * Clé de l'**ajustement** de temps « Autre » d'un jour — la durée totale que
 * L’artisane a posée pour cette journée-là (CA-AUT-1).
 *
 * `ajustement-autre/<jour>` — **deux** segments, jamais trois : le jour est
 * l'identité de l'entrée, il y en a au plus une par jour. Mêmes gardes que
 * `cleAutre` sur le jour, mot pour mot : un jour mal formé produirait une clé qui
 * ne se range pas dans l'ordre lexicographique dont vit la requête de plage, et un
 * jour vide produirait `ajustement-autre/`, c'est-à-dire le préfixe d'énumération
 * lui-même — l'ajustement écraserait la requête qui devait l'énumérer. L'entrée
 * invalide est refusée à voix haute, pas silencieusement acceptée.
 *
 * **Ce jour ne se saisit jamais** : il vient de la ligne d'où l'écran est ouvert.
 * C'est ce qui garde KR-049 fermé — une clé portant une donnée éditable se déplace
 * à l'édition, et il faudrait alors un `[remove, set]` atomique. Une itération qui
 * rendrait ce jour modifiable rouvrirait ce risque et devrait en reprendre la
 * parade.
 *
 * Le jour n'est pas dans la valeur — il est ici, comme pour `autre/` et
 * `creneau/`. Un jour porté des deux côtés finirait par diverger, et c'est la clé
 * qui gouverne la lecture par plage.
 */
export function cleAjustementAutre(jour: JourISO): string {
	if (!FORME_JOUR_ISO.test(jour)) {
		throw new Error(
			`persistenceKeys — cleAjustementAutre appelée avec un jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`,
		)
	}
	return `${PREFIXE_AJUSTEMENT_AUTRE}${jour}`
}

/**
 * Le jour porté par une clé `ajustement-autre/<jour>` — l'inverse de
 * `cleAjustementAutre`, et il vit ici pour la même raison que
 * `decomposerCleCreneau` : la forme de la clé se décide dans ce fichier, la relire
 * ailleurs ferait vivre la même grammaire à deux endroits.
 *
 * C'est elle qui **recompose** le jour à la lecture — la valeur persistée ne le
 * porte pas, donc `sourcesPeriode` et `listerJourneesAutre` n'ont aucun jour à
 * trouver dedans.
 *
 * **Rend `null` sur une clé étrangère, ne lève jamais** — même doctrine
 * qu'`idSeanceDeLaCleJournee` et `decomposerCleCreneau` : la fonction se lit sur ce
 * que `keys()` a énuméré, pas sur une saisie. Refuser à voix haute ici ferait
 * échouer un balayage entier — donc un écran — sur une seule clé qui n'était même
 * pas la sienne. Le `null` est une référence pendante **exposée**, jamais absorbée :
 * l'appelant écarte l'entrée plutôt que d'inventer un jour pour elle.
 *
 * Découpage par segments exacts : un segment supplémentaire
 * (`ajustement-autre/<jour>/<x>`) n'est pas une clé d'ajustement — elle est
 * refusée par `null`, pas devinée.
 */
export function jourDeLaCleAjustementAutre(cle: string): JourISO | null {
	if (!cle.startsWith(PREFIXE_AJUSTEMENT_AUTRE)) {
		return null
	}
	const jour = cle.slice(PREFIXE_AJUSTEMENT_AUTRE.length)
	if (!FORME_JOUR_ISO.test(jour)) {
		return null
	}
	return jour
}

/**
 * Clé d'un créneau de vente (marché / boutique), pour un jour donné.
 *
 * `creneau/<jour>/<id>` — trois segments, même forme et **mêmes gardes** que
 * `cleAutre` : un segment vide produirait `creneau//<id>` ou `creneau/<jour>/`,
 * qui se confondent avec le préfixe d'énumération du niveau supérieur et
 * corrompent la requête de plage. Les deux entrées invalides sont refusées à voix
 * haute.
 *
 * `id` est celui du créneau lui-même (spec consolidée § 3, l.153-158), jamais
 * celui d'une séance : un créneau est une entité indépendante, non rattachée à une
 * séance (spec consolidée § 1.4, l.65).
 *
 * **Le jour n'est pas dans la valeur — il est ici.** Un jour porté des deux côtés
 * finirait par diverger, et c'est la clé qui gouverne la lecture par plage ; c'est
 * aussi ce qui rendra le déplacement de clé de l'itération 2 atomique sur une
 * seule vérité (KR-049).
 */
export function cleCreneau(jour: JourISO, id: string): string {
	if (!FORME_JOUR_ISO.test(jour)) {
		throw new Error(
			`persistenceKeys — cleCreneau appelée avec un jour mal formé « ${jour} » (attendu AAAA-MM-JJ)`,
		)
	}
	if (id.trim() === '') {
		throw new Error('persistenceKeys — cleCreneau appelée sans identifiant de créneau')
	}
	return `${PREFIXE_CRENEAU}${jour}/${id}`
}

/**
 * Le jour et l'identifiant portés par une clé `creneau/<jour>/<id>` — l'inverse de
 * `cleCreneau`. Identifiant = **dernier** segment, jour = segment **médian**,
 * jamais `cle.includes(id)` (KR-012).
 *
 * Elle vit ici pour la même raison que `cleCreneau` : la forme de la clé se décide
 * dans ce fichier, la relire ailleurs ferait vivre la même grammaire à deux
 * endroits. C'est elle qui **recompose** le jour à la lecture — `CreneauService.lister`
 * n'a donc aucun jour à trouver dans la valeur persistée.
 *
 * **Rend `null` sur une clé étrangère, ne lève jamais** — même doctrine
 * qu'`idSeanceDeLaCleJournee` : la fonction se lit sur ce que `keys()` a énuméré,
 * pas sur une saisie. Refuser à voix haute ici ferait échouer un balayage entier —
 * donc un écran — sur une seule clé qui n'était même pas la sienne. Le `null` est
 * une référence pendante **exposée**, jamais absorbée : l'appelant écarte l'entrée
 * plutôt que d'inventer un jour pour elle.
 *
 * Découpage par segments exacts, et non par `lastIndexOf` seul : `a1` ne doit pas
 * ramasser `a12`, et un quatrième segment (`creneau/<jour>/<a>/<b>`) n'est pas une
 * clé de créneau — elle est refusée par `null`, pas devinée.
 */
export function decomposerCleCreneau(cle: string): { jour: JourISO; id: string } | null {
	if (!cle.startsWith(PREFIXE_CRENEAU)) {
		return null
	}
	const segments = cle.slice(PREFIXE_CRENEAU.length).split('/')
	if (segments.length !== 2) {
		return null
	}
	const [jour, id] = segments
	if (jour === undefined || id === undefined) {
		return null
	}
	if (!FORME_JOUR_ISO.test(jour) || id === '') {
		return null
	}
	return { jour, id }
}

/** Clé de l'intervalle actif. Constante : aucun paramètre, aucune variante. */
export function cleChronoIntervalleActif(): string {
	return CLE_CHRONO_INTERVALLE_ACTIF
}

/**
 * Clé du pointeur de séance courante. Constante, comme l'intervalle actif : une
 * seule séance est « celle de l'Accueil » à un instant donné.
 */
export function cleSeanceCourante(): string {
	return CLE_CHRONO_SEANCE_COURANTE
}

/**
 * Clé du marqueur d'amorçage du catalogue. Constante, comme l'intervalle actif et
 * la séance courante : l'amorçage est un fait unique de l'appareil, il n'a ni
 * argument ni variante.
 */
export function cleAmorcageCatalogue(): string {
	return CLE_AMORCAGE_CATALOGUE
}

/**
 * Clé du SMIC horaire de référence. Constante, comme l'intervalle actif, la séance
 * courante et le marqueur d'amorçage : une préférence n'a ni argument ni variante,
 * et il n'y en a qu'une sur l'appareil.
 */
export function cleSmicReference(): string {
	return CLE_REGLAGE_SMIC_REFERENCE
}
