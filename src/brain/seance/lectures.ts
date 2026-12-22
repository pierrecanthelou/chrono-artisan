import type { Creneau } from '../CreneauService'
import {
	cleAjustementAutre,
	cleChronoIntervalleActif,
	cleSeance,
	idSeanceDeLaCleJournee,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import type {
	AjustementAutre,
	CumulJour,
	DependancesSeanceService,
	DetailSeance,
	EntreeAutre,
	EntreeJournee,
	IntervalleActif,
	ResumeSeance,
	Seance,
} from '../SeanceService'
import type { CategorieTemps, CibleChrono } from '../regles'
import { classerReferences } from '../utils/frequences'
import { comparerParDernierTravail } from '../utils/ordreSeances'
import {
	cleJour,
	dureeEcoulee,
	totaliserFabricationSeanceMs,
	totaliserJourMs,
	unionPlagesMs,
	type JourISO,
	type PlageJour,
} from '../utils/temps'

/**
 * Lectures pures du service de séances — **hors de la file sérialisante**.
 *
 * Quatre propriétés communes aux **quatre** lectures qu'il porte, et aucune n'est
 * décorative :
 *
 *  · **aucune écriture, aucun événement.** Ce sont des vues : l'écoulé de
 *    l'intervalle en cours est fusionné dans ce qui est rendu, jamais versé côté
 *    persistance — ce sont `pauser` et `terminer` qui versent, et eux seuls ;
 *
 *  · **une seule lecture d'horloge par appel.** Le jour affiché et les durées
 *    affichées en sortent tous ensemble : deux appels à `maintenant()` pourraient
 *    tomber de part et d'autre de minuit, et l'écran montrerait le cumul d'hier
 *    sous la date d'aujourd'hui (KR-002) ;
 *
 *  · **`chrono/intervalle-actif` lu en dernier**, après les entrées déjà versées.
 *    Ces lectures ne passent pas par la file, donc une pause peut résoudre au
 *    milieu : dans cet ordre le pire cas est un sous-comptage transitoire, dans
 *    l'ordre inverse ce serait un DOUBLE comptage — le défaut de KR-003, affiché
 *    au lieu d'être écrit ;
 *
 *  · **une clé énumérée dont la valeur a disparu entre `keys()` et `get()` ne
 *    compte pas.** Elle ne fait pas échouer l'écran : le stockage a le droit de
 *    bouger entre deux lectures qui ne sont pas dans la même transaction.
 *
 * Fichier distinct de `SeanceService.ts` depuis l'itération 1 de `production` :
 * le service tenait 771 lignes sur un bloqueur de fusion à 800 (KR-015), et
 * `listerSeances` en ajoutait une cinquième. Les trois lectures déjà écrites ont
 * été déplacées **verbatim** — aucun comportement n'y a changé, et aucun test
 * existant n'a été modifié pour le prouver (`SeanceService.test.ts` intact).
 *
 * La cinquième, `sourcesPeriodeImpl`, en est **repartie** à l'itération 5 de
 * `statistiques` vers `seance/periode.ts` — même remède mécanique, même bloqueur
 * (789/800), même déplacement verbatim. Deux helpers lui restent **partagés** et
 * sont donc **exportés** d'ici plutôt que recopiés là-bas (`parJourCroissant`,
 * `estPlageLisible`) : une seconde copie divergerait, et c'est exactement le
 * précédent BUG-108.
 */

/**
 * Ordre d'affichage des journées : jour civil croissant.
 *
 * Une seule définition pour les deux tris de `fusionnerEcouleEnCours` et pour
 * celui de `sourcesPeriodeImpl` (`seance/periode.ts`, d'où l'export) — deux
 * copies d'un comparateur finissent par
 * diverger, et un ordre qui dépendrait du chemin pris donnerait deux fiches
 * différentes pour la même séance. La comparaison est lexicographique : c'est ce
 * que garantit la forme `AAAA-MM-JJ` de `cleJour`, et c'est pourquoi l'année est
 * complétée sur quatre chiffres.
 *
 * Le paramètre est **structurel** (« ce qui porte un jour ») et non `EntreeJournee` :
 * une période range des sources de jour, pas des entrées de journée, et un second
 * comparateur écrit pour elles serait exactement la copie que ce docbloc refuse.
 *
 * La retombée `0` (deux éléments le même jour) est **inatteignable par
 * construction** — la clé `journee/<jour>/<idSeance>` est unique pour un couple
 * donné, et les sources d'une période sont indexées par jour dans une `Map` — et
 * c'est la seule branche non couverte du fichier, volontairement, comme le
 * `?? racine` d'`ecranCourant` dans `Router.ts`. Un comparateur qui ne rendrait
 * pas d'ordre total serait un tri instable selon le moteur.
 */
export function parJourCroissant(
	a: { readonly jour: JourISO },
	b: { readonly jour: JourISO },
): number {
	return a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0
}

/**
 * Les journées de la séance, triées par jour croissant, avec l'écoulé de
 * l'intervalle en cours **fusionné dans la vue** — jamais versé côté persistance.
 *
 * L'entrée du jour de l'intervalle est augmentée si elle existe, créée sinon :
 * une séance démarrée aujourd'hui et jamais mise en pause n'a encore aucune
 * entrée, et son temps doit quand même s'afficher.
 *
 * Le jour retenu est celui du **début** de l'intervalle, même règle que
 * `cumulerIntervalle` et `cleJour` — une séance à cheval sur minuit appartient à
 * son jour de début (doc de critères § 14, point ouvert nº 4, tranché). Une
 * seconde règle qui divergerait ferait apparaître le temps sous deux jours selon
 * l'écran qui le lit.
 *
 * Le tri se fait sur `jour` et non sur l'ordre rendu par `keys()` : l'ordre
 * d'énumération d'un moteur de stockage n'est pas un contrat, et l'entrée
 * fusionnée peut de toute façon ne venir d'aucune clé.
 */
function fusionnerEcouleEnCours(
	idSeance: string,
	versees: readonly EntreeJournee[],
	intervalleEnCours: { readonly debut: number } | null,
	instant: number,
): readonly EntreeJournee[] {
	const triees = [...versees].sort(parJourCroissant)
	if (intervalleEnCours === null) {
		return triees
	}

	const jourEnCours = cleJour(intervalleEnCours.debut)
	const ecouleMs = dureeEcoulee(intervalleEnCours.debut, instant)
	const rang = triees.findIndex((entree) => entree.jour === jourEnCours)
	if (rang === -1) {
		// L'entrée fusionnée ne vient d'aucune clé : elle ne peut pas être « à sa
		// place » par construction, d'où le second tri. Le jour en cours est
		// habituellement le dernier, mais pas toujours — un intervalle ouvert la
		// veille et toujours actif à minuit passé appartient à SON jour de début
		// (doc de critères § 14, point ouvert nº 4).
		return [...triees, { idSeance, jour: jourEnCours, dureeCumuleeMs: ecouleMs }].sort(
			parJourCroissant,
		)
	}

	return triees.map((entree, index) =>
		index === rang ? { ...entree, dureeCumuleeMs: entree.dureeCumuleeMs + ecouleMs } : entree,
	)
}

/**
 * L'intervalle en cours **de cette séance-là**, ou `null`.
 *
 * Le filtrage est ICI, jamais dans `totaliserFabricationSeanceMs` : un « Autre »
 * en cours, ou une autre séance qui tournerait, n'appartient pas au temps de
 * fabrication de celle-ci (KR-001). Rendre ce test à la fonction de calcul lui
 * ferait connaître les cibles de chronomètre, donc `regles.ts`.
 *
 * **Exportée** parce que `seance/moyennes.ts` totalise la fabrication des mêmes
 * séances et pose exactement la même question : deux copies de ce filtre-là
 * finiraient par diverger, et la seconde compterait un « Autre » en cours dans du
 * temps de fabrication sans qu'une ligne d'erreur ne le dise.
 */
export function intervalleDeLaSeance(
	actif: IntervalleActif | null,
	idSeance: string,
): { readonly debut: number } | null {
	return actif !== null && actif.cible.type === 'seance' && actif.cible.idSeance === idSeance
		? { debut: actif.debut }
		: null
}

/**
 * La catégorie de temps à laquelle un chronomètre verse son écoulé — `production`
 * quand il vise une séance, `autre` sinon.
 *
 * Source : spec consolidée § 1.4, l.68 — fabrication et « Autre » sont tous deux
 * du temps de travail, sous deux catégories distinctes. `rapport.ts` n'a jamais à
 * connaître `CibleChrono` ; c'est ici, à la frontière de persistance, que la cible
 * se projette.
 *
 * **Exportée plutôt que recopiée** : `cumulDuJourImpl` (ce fichier) et
 * `sourcesPeriodeImpl` (`seance/periode.ts`) posent exactement la même question
 * depuis l'itération 1 de `autre`, où la catégorie est descendue dans
 * `SourcesJour`. Deux ternaires jumeaux finiraient par diverger, et le total du
 * jour cesserait d'être le même nombre selon l'écran qui le lit.
 *
 * `switch` **sans `default`**, à retour excluant `undefined` : c'est la seule
 * forme que le compilateur sait appeler incomplète (TS2366). Un ternaire
 * `type === 'seance' ? … : …` compile encore le jour où une troisième cible entre
 * dans `CibleChrono`, et la range silencieusement en « Autre » — un temps de
 * fabrication compté comme une interruption, sans une ligne d'erreur (CLAUDE.md
 * § Cross-cutting engineering rules).
 */
export function categorieDuChrono(cible: CibleChrono): CategorieTemps {
	switch (cible.type) {
		case 'seance':
			return 'production'
		case 'autre':
			return 'autre'
	}
}

/**
 * Instantané complet d'une séance — la séance, ses journées et leur total.
 *
 * Rend `null` si la séance n'existe pas : une référence pendante est exposée,
 * jamais réparée en silence.
 */
export async function detailSeanceImpl(
	deps: DependancesSeanceService,
	idSeance: string,
): Promise<DetailSeance | null> {
	const { persistance, maintenant } = deps

	// UNE seule lecture d'horloge pour toute la fonction, même motif que
	// `cumulDuJour` : le jour de l'entrée fusionnée et son écoulé en sortent tous
	// les deux, et deux appels pourraient tomber de part et d'autre de minuit.
	const instant = maintenant()

	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		// Référence pendante : exposée telle quelle, jamais réparée en silence.
		return null
	}

	// Balayage de `journee/` toutes journées confondues : l'axe de la clé est le
	// jour d'abord (`persistenceKeys.ts`), donc sommer UNE séance se replie sur un
	// balayage — accepté sans index tant que le volume reste local et
	// mono-utilisatrice (KR-012).
	const clesJournee = await persistance.keys(PREFIXE_JOURNEE)
	const clesDeCetteSeance = clesJournee.filter((cle) => idSeanceDeLaCleJournee(cle) === idSeance)
	const lues = await Promise.all(
		clesDeCetteSeance.map((cle) => persistance.get<EntreeJournee>(cle)),
	)

	// L'intervalle actif **en dernier**, comme dans `cumulDuJour` et pour la même
	// raison : ces lectures ne passent pas par la file sérialisante, donc une
	// pause peut résoudre au milieu. Dans cet ordre, le pire cas est un
	// sous-comptage transitoire ; dans l'ordre inverse, ce serait un DOUBLE
	// comptage — le défaut de KR-003, affiché au lieu d'être écrit.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	// Une clé énumérée dont la valeur a disparu entre les deux lectures ne fait
	// pas échouer l'écran : elle ne compte simplement pas — même parade que
	// `referencesFrequentes` et `cumulDuJour`.
	const versees = lues.filter((lue): lue is EntreeJournee => lue !== null)

	const intervalleEnCours = intervalleDeLaSeance(actif, idSeance)

	return {
		seance: seanceLue,
		journees: fusionnerEcouleEnCours(idSeance, versees, intervalleEnCours, instant),
		// Calculé sur les cumuls **versés** plus l'intervalle, jamais sur les
		// journées fusionnées : les deux chemins doivent donner le même nombre, et
		// c'est exactement ce que l'invariant `total === Σ journees` vérifie. Les
		// dériver l'un de l'autre rendrait ce test tautologique.
		totalFabricationMs: totaliserFabricationSeanceMs(
			versees.map((entree) => entree.dureeCumuleeMs),
			intervalleEnCours,
			instant,
		),
	}
}

/**
 * Les libellés de référence les plus utilisés, au plus `limite`, du plus fréquent
 * au moins fréquent (CA-CHR-4).
 *
 * L'ensemble compté est **toutes** les séances de l'appareil, tous statuts,
 * archivées comprises (règle produit : les archivées comptent dans les agrégats
 * par référence).
 */
export async function referencesFrequentesImpl(
	deps: DependancesSeanceService,
	limite: number,
): Promise<readonly string[]> {
	const { persistance } = deps

	const cles = await persistance.keys(PREFIXE_SEANCE)
	const lues = await Promise.all(cles.map((cle) => persistance.get<Seance>(cle)))
	// Une clé énumérée dont la valeur a disparu entre les deux lectures ne fait
	// pas échouer l'Accueil : elle n'existe simplement pas dans le comptage. Le
	// filtre est ici et non dans `classerReferences`, qui n'a pas à connaître
	// les aléas d'un stockage.
	const connues = lues.filter((lue): lue is Seance => lue !== null)

	// La troncature est ici, pas dans `classerReferences` : le plafond
	// d'affichage appartient à l'écran qui appelle. `Math.max(0, …)` traite une
	// limite négative comme zéro — `slice(0, -2)` amputerait la fin de la liste
	// au lieu de ne rien rendre.
	return classerReferences(connues)
		.slice(0, Math.max(0, limite))
		.map((classee) => classee.libelle)
}

/**
 * Ce que le cumul du jour lit d'un créneau : ses **deux bornes**, rien d'autre.
 *
 * `Pick` sur `Creneau` et non une forme réécrite à la main : les deux noms de
 * champs sont ceux de la valeur persistée, et les faire vivre à deux endroits les
 * ferait diverger le jour où l'un bouge. `jour` n'y figure pas — il vit dans la
 * clé (`creneau/<jour>/<id>`), et c'est déjà par lui qu'on a énuméré.
 *
 * `import type` **seul** : le type est effacé au build, il n'existe donc aucune
 * arête d'exécution `SeanceService → CreneauService`. Les deux services ne se
 * connaissent pas, ils partagent un espace de clés.
 */
type BornesCreneau = Pick<Creneau, 'heureDebut' | 'heureFin'>

/**
 * Cette plage est-elle **lisible** par le calcul qui va la consommer ?
 *
 * La question se pose à la **frontière de persistance**, et là seulement :
 * `cumulDuJourImpl` et `sourcesPeriodeImpl` (`seance/periode.ts`, d'où l'export)
 * sont les seuls endroits où une donnée corrompue arrive légitimement.
 * `unionPlagesMs` (`brain/utils/temps.ts`) reste **stricte** et lève sur une heure
 * mal formée — c'est le bon régime pour un utilitaire pur, où une telle entrée est
 * une erreur de programmation qui doit rester bruyante (KR-069, même doctrine que
 * `estDureeRepresentableEnHHMM` en regard de `dureeMsVersHHMM`).
 *
 * Le prédicat **appelle la fonction elle-même** plutôt que de retester la forme
 * `HH:MM` : une seconde grammaire écrite ici divergerait de la première au premier
 * changement, et « lisible » n'a pas d'autre définition utile que « ne fait pas
 * lever le calcul qui la consommera ». Une plage **dégénérée** (`fin` au plus tôt
 * que `debut`) passe donc ce filtre : elle est lisible, elle compte pour zéro, et
 * ce comportement-là est épinglé côté `temps.ts`.
 *
 * **Le compromis, en toutes lettres.** Écarter la plage rend le total du jour
 * **silencieusement sous-évalué** : une journée de marché dont l'unique créneau
 * est corrompu affichera le seul temps d'atelier, sans qu'une ligne d'erreur ne le
 * dise, et l’artisane ne verra qu'un nombre plus petit que la réalité. Ce n'est pas
 * sans coût — ce dépôt refuse ailleurs les gardes qui effacent le symptôme
 * (`formaterDureeHeuresMinutes` ne clippe pas une durée négative, exprès). Ce qui
 * tranche ici est l'alternative : `cumulDuJourImpl` est appelée à **chaque rendu
 * de l'Accueil** et `src/` n'a aucun `ErrorBoundary` — une levée ne signalerait
 * rien à personne, elle démonterait l'écran entier, y compris les chemins par
 * lesquels l’artisane pourrait corriger le créneau fautif. Un nombre trop petit est le
 * moindre mal devant un écran perdu.
 *
 * C'est aussi ce qui rend cette fonction **cohérente avec sa jumelle**, deux
 * lignes plus bas : une clé dont la valeur a **disparu** entre `keys()` et `get()`
 * ne compte déjà pas. Une donnée illisible se comporte comme une donnée absente —
 * deux traitements opposés pour deux corruptions voisines seraient le vrai défaut.
 */
export function estPlageLisible(plage: PlageJour): boolean {
	try {
		unionPlagesMs([plage])
		return true
	} catch {
		return false
	}
}

/**
 * La durée d'un ajustement « Autre » **relue sur l'appareil**, ou `null` si rien
 * de lisible — la seconde garde de frontière de ce fichier, sœur exacte
 * d'`estPlageLisible` et exportée pour la même raison qu'elle (`cumulDuJourImpl`
 * ici, `sourcesPeriodeImpl` et l'écran « Temps « Autre » » ailleurs ; deux copies
 * divergeraient, précédent BUG-108).
 *
 * Régime de **lecture**, à l'opposé exact de la garde d'écriture du service
 * (`ajusterAutreDuJour`, qui lève) : c'est la doctrine de KR-069. Une valeur
 * corrompue sur l'appareil — champ manquant, chaîne, `NaN`, durée négative — ne
 * doit pas démonter l'écran (`src/` n'a aucun `ErrorBoundary`, BUG-100) ni entrer
 * dans un calcul (KR-045). Le jour retombe alors sur sa valeur **mesurée**, qui est
 * un nombre juste et non une invention.
 *
 * `typeof` avant tout le reste : la valeur vient de la persistance, donc son type
 * n'est pas garanti par le compilateur — `get<AjustementAutre>` est une promesse
 * d'appelant, pas une vérification.
 *
 * Une durée au-delà de `23:59` est acceptée **en lecture**, et ce n'est pas une
 * inattention : l'écriture la refuse déjà, donc elle ne peut venir que d'une
 * restauration ou d'une version antérieure, et l'écarter ferait *disparaître* du
 * temps que l’artisane a posé. C'est le rendu qui s'en accommode, en interrogeant
 * `estDureeRepresentableEnHHMM` avant d'afficher un champ h:mm (KR-069).
 */
export function dureeAjustementLisible(ajustement: AjustementAutre | null): number | null {
	if (ajustement === null) {
		return null
	}
	const { dureeMs } = ajustement
	if (typeof dureeMs !== 'number' || !Number.isFinite(dureeMs) || dureeMs < 0) {
		return null
	}
	return dureeMs
}

/**
 * Un chronomètre « Autre » tourne-t-il **sur ce jour-là** ?
 *
 * Deux conditions, jamais une : la cible est « Autre », **et** l'intervalle a
 * commencé ce jour-là (même règle de rattachement que `cleJour`,
 * `cumulerIntervalle` et `totaliserJourMs` — un intervalle ouvert la veille
 * appartient à la veille). Sans la seconde, ajuster mardi serait refusé parce
 * qu'un « Autre » tourne lundi soir ; sans la première, une séance en cours
 * bloquerait un ajustement qui ne la concerne pas.
 *
 * Site **unique** — exporté ici et importé par `ajustementAutre.ts` : deux
 * rédactions du même prédicat divergeraient sans qu'aucun test ne le voie
 * (revue tech-lead `autre-it1`, majeur nº 3).
 */
export function autreTourneCeJour(actif: IntervalleActif | null, jour: JourISO): boolean {
	return actif !== null && actif.cible.type === 'autre' && cleJour(actif.debut) === jour
}

/**
 * Le temps de travail total du jour courant (CA-CHR-1), intervalle en cours
 * compris — « exactement ce que la persistance écrirait si tout s'arrêtait à cet
 * instant ».
 *
 * Ne lit **jamais** `seance/` : le total ne dépend que de `journee/<jour>/`,
 * `autre/<jour>/` et `creneau/<jour>/`. C'est ce qui tient la règle produit « les
 * séances archivées comptent dans les rapports » par construction, plutôt que par
 * un filtre de statut qu'il faudrait penser à ne pas écrire.
 *
 * Ne lit **jamais** `vacances/` non plus, et pour une raison de métier : une
 * période de vacances est un marqueur, pas une enveloppe — elle n'interdit ni de
 * chronométrer ni de saisir un créneau, et le temps passé pendant est du vrai
 * temps de travail (doc de critères § 14 point 14, cas 7).
 *
 * L'arithmétique est entièrement dans `totaliserJourMs` (`brain/utils/temps.ts`,
 * périmètre du score de mutation) : ce qui se joue ici est ce que le service
 * **lit**, ce qu'il ne lit pas, et dans quel ordre.
 */
export async function cumulDuJourImpl(deps: DependancesSeanceService): Promise<CumulJour> {
	const { persistance, maintenant } = deps

	// UNE seule lecture d'horloge pour toute la fonction : le jour affiché et le
	// temps écoulé de l'intervalle en cours en sortent tous les deux. Deux appels
	// à `maintenant()` pourraient tomber de part et d'autre de minuit.
	const instant = maintenant()
	const jour = cleJour(instant)

	// Les entrées déjà versées d'abord, l'intervalle actif **en dernier**, et
	// c'est délibéré : ces lectures ne passent pas par la file sérialisante, donc
	// une pause peut résoudre au milieu. Dans cet ordre, le pire cas est un
	// sous-comptage transitoire (l'écoulé n'est plus dans l'intervalle, pas encore
	// dans la journée lue), corrigé au rafraîchissement suivant. Dans l'ordre
	// inverse, le pire cas serait un DOUBLE comptage — le même défaut que KR-003,
	// affiché au lieu d'être écrit.
	//
	// Les créneaux sont lus ICI, dans le même lot que les deux autres espaces de
	// clés, et surtout **avant** l'intervalle actif : les mettre après rouvrirait
	// exactement le double comptage que cet ordre-là existe pour fermer.
	const [clesJournee, clesAutre, clesCreneau] = await Promise.all([
		persistance.keys(`${PREFIXE_JOURNEE}${jour}/`),
		persistance.keys(`${PREFIXE_AUTRE}${jour}/`),
		persistance.keys(`${PREFIXE_CRENEAU}${jour}/`),
	])
	const [luesJournee, luesAutre, luesCreneau, ajustementLu] = await Promise.all([
		Promise.all(clesJournee.map((cle) => persistance.get<EntreeJournee>(cle))),
		Promise.all(clesAutre.map((cle) => persistance.get<EntreeAutre>(cle))),
		Promise.all(clesCreneau.map((cle) => persistance.get<BornesCreneau>(cle))),
		// L'ajustement du jour se lit **par sa clé**, sans balayage : il y en a au
		// plus un, et le jour EST son identité (`ajustement-autre/<jour>`). Dans le
		// même lot que les trois espaces de temps, donc **avant** l'intervalle
		// actif — l'y mettre après rouvrirait le double comptage que cet ordre-là
		// existe pour fermer (KR-003).
		persistance.get<AjustementAutre>(cleAjustementAutre(jour)),
	])
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	// Une clé énumérée dont la valeur a disparu entre les deux lectures ne fait
	// pas échouer l'Accueil : elle ne compte simplement pas — même parade que
	// `referencesFrequentes`.
	const entreesJournee = luesJournee.filter((lue): lue is EntreeJournee => lue !== null)
	const entreesAutre = luesAutre.filter((lue): lue is EntreeAutre => lue !== null)
	const entreesCreneau = luesCreneau.filter((lue): lue is BornesCreneau => lue !== null)

	// Une valeur d'ajustement corrompue est traitée comme une entrée absente : le
	// jour retombe sur son mesuré plutôt que de démonter l'Accueil, même arbitrage
	// et même coût assumé qu'une plage illisible.
	const autreImposeMs = dureeAjustementLisible(ajustementLu)
	// « Un Autre tourne sur ce jour » — voir `autreTourneCeJour`, site unique
	// partagé avec `ajustementAutre.ts` (revue tech-lead `autre-it1`, majeur nº 3).
	const autreEnCours = autreTourneCeJour(actif, jour)

	const totalMs = totaliserJourMs(
		{
			jour,
			cumulesFabricationMs: entreesJournee.map((entree) => entree.dureeCumuleeMs),
			autresClos: entreesAutre.map((entree) => ({
				debut: entree.debut,
				fin: entree.fin,
			})),
			// Projection `Creneau → PlageJour` : les deux bornes horaires, sans le
			// type de créneau ni le lieu. `temps.ts` ne connaît ni l'un ni l'autre —
			// la ventilation par catégorie, qui en aura besoin, vit ailleurs.
			//
			// Le filtre est le pendant exact du `lue !== null` ci-dessus : une plage
			// illisible est écartée comme une entrée disparue, et le reste de la
			// journée se totalise normalement. Le coût assumé — un total
			// silencieusement sous-évalué plutôt qu'un écran démonté — est nommé
			// au docbloc d'`estPlageLisible`.
			plages: entreesCreneau
				.map((entree): PlageJour => ({
					debut: entree.heureDebut,
					fin: entree.heureFin,
				}))
				.filter(estPlageLisible),
			autreImposeMs,
			// La cible décide désormais de la **catégorie**, et de rien d'autre : les
			// deux entrent dans le temps de travail (spec consolidée § 1.4, l.68), mais
			// seul « Autre » se fait geler par un ajustement (CA-AUT-4). Le jour du
			// DÉBUT décide du rattachement, et c'est `totaliserJourMs` qui l'applique.
			// La projection est celle de `sourcesPeriode` — la MÊME fonction, jamais
			// une seconde rédaction.
			intervalleEnCours:
				actif === null
					? null
					: {
							debut: actif.debut,
							categorie: categorieDuChrono(actif.cible),
						},
		},
		instant,
	)

	return { jour, totalMs, autreImposeMs, autreEnCours }
}

/** Ce qu'un balayage de `journee/` a trouvé pour UNE séance, en primitives. */
type JourneesGroupees = {
	/** Cumuls versés, dans l'ordre d'énumération — la somme ne dépend pas de l'ordre. */
	readonly cumulesMs: number[]
	/** Jours civils portés par ces entrées. */
	readonly jours: JourISO[]
}

/**
 * Le dernier jour d'un ensemble de jours civils, `null` si l'ensemble est vide.
 *
 * Comparaison lexicographique : c'est ce que garantit la forme `AAAA-MM-JJ` de
 * `cleJour`, année complétée sur quatre chiffres — le passage d'année se range
 * tout seul (« 2026-01-01 » > « 2025-12-31 ») sans arithmétique de calendrier.
 *
 * `null` est un cas **nominal** et il ne se dégrade pas ici : une séance jamais
 * travaillée n'a pas de dernier jour, et c'est cette absence-là que la liste doit
 * pouvoir lire. Le repli sur `creeeLe` vit dans `comparerParDernierTravail`, et
 * nulle part ailleurs.
 */
function dernierJourDe(jours: readonly JourISO[]): JourISO | null {
	let dernier: JourISO | null = null
	for (const jour of jours) {
		if (dernier === null || jour > dernier) {
			dernier = jour
		}
	}
	return dernier
}

/**
 * Toutes les séances de l'appareil **sauf les archivées**, chacune avec son
 * dernier jour travaillé et son temps de fabrication total, de la plus récemment
 * travaillée à la plus ancienne (CA-LST-1).
 *
 * **Deux balayages, jamais un par séance** : `keys(PREFIXE_SEANCE)` puis
 * `keys(PREFIXE_JOURNEE)`, une fois chacun pour tout l'appel. Réutiliser le
 * chemin de `detailSeance` séance par séance ferait N+1 balayages complets de
 * `journee/` — l'écran de liste est le premier appelant du produit à en ouvrir
 * plusieurs d'un coup.
 *
 * Le regroupement se fait par `idSeanceDeLaCleJournee(cle)`, c'est-à-dire le
 * **dernier segment** de la clé, jamais par `cle.includes(idSeance)` : `a1`
 * ramasserait les journées de `a12`, et la ligne afficherait un total faux sans
 * qu'une seule ligne d'erreur ne le dise (KR-012).
 *
 * `dernierJour` vaut `max(jours versés ∪ {cleJour(intervalle.debut)})` quand un
 * intervalle actif vise cette séance, `max(jours versés)` sinon, et `null` quand
 * la séance n'a jamais été travaillée. Le jour retenu pour l'intervalle est celui
 * de son **début** — une séance à cheval sur minuit appartient à son jour de
 * début (doc de critères § 14, point ouvert nº 4, tranché), même règle que
 * `cleJour`, `cumulerIntervalle` et `totaliserJourMs`.
 *
 * Le total réutilise `totaliserFabricationSeanceMs` (`brain/utils/temps.ts`) :
 * refaire la somme ici ferait vivre une seconde arithmétique **hors** du périmètre
 * du score de mutation, là où rien ne la tiendrait (désaccord nº 5 du plan
 * d'itération, RETENU).
 *
 * `chrono/seance-courante` n'est jamais lu : la liste ne dépend pas de ce que
 * l'Accueil montre. Rien n'est écrit, aucun événement n'est émis.
 */
export async function listerSeancesImpl(
	deps: DependancesSeanceService,
): Promise<readonly ResumeSeance[]> {
	const { persistance, maintenant } = deps

	// UNE seule lecture d'horloge pour tout l'appel : elle sert l'écoulé de
	// l'intervalle en cours de chaque séance concernée. Une lecture par séance
	// ferait diverger deux lignes de la même liste (KR-002).
	const instant = maintenant()

	const clesSeance = await persistance.keys(PREFIXE_SEANCE)
	const luesSeance = await Promise.all(clesSeance.map((cle) => persistance.get<Seance>(cle)))
	const seances = luesSeance.filter(
		(lue): lue is Seance =>
			// Une clé disparue entre `keys()` et `get()` ne compte pas, et **seul**
			// `archive` est exclu : `nouveau`, `demarre`, `pause` et `termine` sont
			// tous listés (CA-LST-1). Une séance archivée sort de la liste, jamais des
			// comptes (spec consolidée § 1.5, l.85).
			lue !== null && lue.statut !== 'archive',
	)

	// UN seul balayage de `journee/` pour toutes les séances — l'axe de la clé est
	// le jour d'abord (`persistenceKeys.ts`), donc regrouper par séance se replie
	// sur un balayage complet. O(n) accepté sans index tant que le volume reste
	// local et mono-utilisatrice (KR-012), comme dans `detailSeance` et
	// `supprimer` ; ce qui ne serait PAS acceptable est de le refaire par séance.
	const clesJournee = await persistance.keys(PREFIXE_JOURNEE)
	const luesJournee = await Promise.all(
		clesJournee.map(async (cle) => ({
			idSeance: idSeanceDeLaCleJournee(cle),
			entree: await persistance.get<EntreeJournee>(cle),
		})),
	)

	// L'intervalle actif **en dernier**, comme dans les trois lectures ci-dessus et
	// pour la même raison : sous-comptage transitoire plutôt que double comptage.
	const actif = await persistance.get<IntervalleActif>(cleChronoIntervalleActif())

	const parSeance = new Map<string, JourneesGroupees>()
	for (const { idSeance, entree } of luesJournee) {
		if (entree === null) {
			// Clé énumérée dont la valeur a disparu entre `keys()` et `get()` : elle ne
			// compte pas et ne fait pas échouer la liste.
			continue
		}
		const groupe = parSeance.get(idSeance) ?? { cumulesMs: [], jours: [] }
		groupe.cumulesMs.push(entree.dureeCumuleeMs)
		groupe.jours.push(entree.jour)
		parSeance.set(idSeance, groupe)
	}

	const resumes = seances.map((seance): ResumeSeance => {
		const groupe = parSeance.get(seance.id)
		const intervalleEnCours = intervalleDeLaSeance(actif, seance.id)
		const joursVerses = groupe?.jours ?? []
		const jours =
			intervalleEnCours === null
				? joursVerses
				: [...joursVerses, cleJour(intervalleEnCours.debut)]

		return {
			seance,
			dernierJour: dernierJourDe(jours),
			totalFabricationMs: totaliserFabricationSeanceMs(
				groupe?.cumulesMs ?? [],
				intervalleEnCours,
				instant,
			),
		}
	})

	// Le tri est une règle d'affichage pure, tenue par `brain/utils/ordreSeances.ts`
	// et sondée par le score de mutation : laissé en ligne ici, il ne serait tenu
	// par rien. `sort` est stable depuis ES2019 et l'entrée est déjà ordonnée par
	// clé de persistance — l'ordre livré reste donc déterministe même sur l'égalité
	// parfaite (même jour de rangement ET même milliseconde de création).
	return [...resumes].sort((a, b) =>
		comparerParDernierTravail(
			{ dernierJour: a.dernierJour, creeeLe: a.seance.creeeLe },
			{ dernierJour: b.dernierJour, creeeLe: b.seance.creeeLe },
		),
	)
}
