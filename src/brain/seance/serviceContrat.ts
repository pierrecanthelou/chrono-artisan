import type { Horloge, JourISO } from '../utils/temps'

import type {
	CumulJour,
	DetailSeance,
	IntervalleActif,
	JourneeAutre,
	LecturePeriode,
	MoyenneGroupe,
	ResultatAjustementAutre,
	ResumeSeance,
	SaisieCloture,
	Seance,
} from './contrats'
import type { ReferenceClasseeSeance } from './referencesClassees'

/**
 * L'**interface** du service de séances — le contrat que consomment les features,
 * et rien d'autre : aucune implémentation, aucune donnée, aucun import de valeur.
 *
 * Huitième split mécanique de `brain/SeanceService.ts`, et le même que les sept
 * précédents (KR-015 / KR-019 : le bloqueur de fusion de 800 lignes). Celui-ci
 * était **engagé** : à l'itération 1 de `autre`, la façade est retombée à 800
 * lignes *exactement* — conforme à zéro ligne près — et trois docblocs avaient été
 * comprimés pour l'y tenir. Comprimer de la documentation pour tenir sous un
 * compteur est le signal, pas le remède ; la revue de PR d'it1 a donc daté la
 * découpe (lot 1 `contrat` d'it2, **avant** tout changement de comportement) et
 * les docblocs se restaurent avec elle.
 *
 * Le nom est délibérément distinct de `contrats.ts`, qui porte les **types de
 * données** (`Seance`, `JourneeAutre`, `CumulJour`…) et ne pouvait pas accueillir
 * celui-ci : 354 + 503 lignes auraient franchi le bloqueur que ce split existe
 * pour tenir. Deux contrats de natures différentes, deux fichiers.
 *
 * **Aucun appelant n'importe d'ici.** `SeanceService` est re-exporté par
 * `brain/SeanceService.ts`, qui reste le seul chemin d'import du contrat pour ses
 * quatre-vingt-trois appelants — le split n'en a donc touché aucun, exactement comme
 * les sept précédents. La façade garde ce qui est de l'**instance** : la file
 * sérialisante `enSerie`, `DependancesSeanceService` et `creerSeanceService`.
 */
export type SeanceService = {
	/**
	 * L'horloge injectée du service, telle quelle — itération 15 de `chronometre`.
	 *
	 * **Le seul membre synchrone du contrat**, et c'est voulu : lire une horloge
	 * n'a aucune entrée-sortie, là où tout le reste passe par Dexie. La rendre
	 * `async` la rendrait inappelable depuis un rendu, qui est précisément son
	 * unique usage — afficher une durée qui avance.
	 *
	 * Elle existe pour que KR-002 reste vrai **sans exception** : un écran qui
	 * affiche une durée qui court a besoin d'un « maintenant », et le seul
	 * légitime est celui que le service utilise déjà pour écrire. Une seconde
	 * horloge, fût-elle injectée par une prop, ferait diverger le nombre affiché
	 * de celui qui sera persisté. Ce n'est donc pas une porte ouverte à
	 * `Date.now()` dans les features : c'est ce qui la referme.
	 *
	 * Ce qu'elle n'est PAS : un moyen de calculer une durée dans un composant.
	 * Le calcul reste `brain/utils/temps.ts` (périmètre du score de mutation,
	 * KR-043) ; ce contrat ne rend que la borne.
	 *
	 * Déclarée en PROPRIÉTÉ et non en méthode (revue de PR it15) : ses appelants
	 * la passent non liée (`seanceService.maintenant`), ce qui est exactement son
	 * usage — une horloge se transmet. La déclarer `maintenant(): number`
	 * laisserait croire qu'une implémentation à `this` serait admissible, et
	 * celle-là casserait en silence au premier passage par référence.
	 */
	readonly maintenant: Horloge
	/**
	 * Crée une séance et ouvre son intervalle, **d'un seul geste atomique**.
	 *
	 * Relaie le rejet d'`ecrireAtomiquement` sans le rattraper : si l'écriture
	 * échoue, rien n'est persisté, aucun événement n'est émis, et l'appelant
	 * l'apprend. Avaler ce rejet laisserait l'interface afficher une séance qui
	 * n'existe pas sur l'appareil.
	 *
	 * L'intervalle actif est **absorbé**, quelle que soit sa cible (spec consolidée
	 * § 1.3, l.58 : « démarrer ou reprendre l'un met automatiquement en pause celui
	 * qui était actif ») : un « Autre » voit son écoulé versé dans
	 * `autre/<jour>/<id>`, une AUTRE séance passe en `pause` au sens plein — journée
	 * flushée, statut réécrit — et le nouvel intervalle s'ouvre à la même borne, dans
	 * la même transaction. Le cas séance→séance **levait** jusqu'à l'itération 3 de
	 * `production` (KR-010) : deux séances actives étaient hors périmètre tant
	 * qu'aucun écran n'y menait. Ce qui reste interdit est l'écrasement silencieux
	 * d'origine — le temps de l'intervalle absorbé est versé, jamais perdu.
	 */
	creerEtDemarrer(reference: string): Promise<Seance>
	/**
	 * Crée une séance **en attente**, sans ouvrir d'intervalle (CA-FRM-6) — « Créer
	 * sans démarrer ».
	 *
	 * Une seule écriture, `seance/<id>`, statut `nouveau`. **Aucune clé `chrono/*`**
	 * n'est lue ni écrite (KR-023, famille KR-011) : créer une séance en attente
	 * pendant qu'un chronomètre tourne ne l'arrête pas et ne fait pas disparaître la
	 * carte de l'Accueil, qui montre une tout autre séance.
	 *
	 * Émet `seance:creee` et **rien d'autre** : aucune transition n'a été franchie
	 * (la séance naît dans l'état initial de la machine à états) et aucun chronomètre
	 * n'a bougé.
	 *
	 * Lève sur une référence vide, exactement comme `creerEtDemarrer`.
	 */
	creerSansDemarrer(reference: string): Promise<Seance>
	/**
	 * Démarre une séance `nouveau` — transition « nouveau + démarrer → démarré »
	 * (spec consolidée § 1.3, épinglée dans `regles.golden.test.ts`), CA-FRM-6.
	 *
	 * Verbe **dédié**, jamais `reprendre` élargie : le registre distingue deux
	 * actions (`demarrer` depuis `nouveau`, `reprendre` depuis `pause`), et
	 * `franchir()` doit rester la seule autorité sur la machine à états.
	 *
	 * **No-op idempotent** si l'intervalle actif vise déjà cette séance : elle est
	 * rendue telle quelle, rien n'est écrit, aucun événement n'est émis (KR-009
	 * étendu). **Lève** sur une séance inconnue et sur tout autre statut que
	 * `nouveau` — y compris `demarre` sans intervalle qui la vise : cette
	 * incohérence-là est exposée, jamais absorbée.
	 *
	 * L'intervalle actif est absorbé comme dans `creerEtDemarrer`, même règle et même
	 * transaction.
	 *
	 * Une seule transaction, ordre de KR-003 : journée absorbée → séance absorbée →
	 * séance démarrée → `chrono/seance-courante` → `chrono/intervalle-actif`, **en
	 * dernier**. Le pointeur est réécrit **ici**, contrairement à `reprendre` : c'est
	 * le premier chemin du produit qui ouvre un intervalle sur une séance qui n'est
	 * pas celle que l'Accueil montre, et laisser le pointeur sur l'ancienne ferait
	 * pointer la carte vers la séance que l’artisane vient de mettre en pause.
	 *
	 * Puis, après résolution de la persistance : les faits de la séance absorbée
	 * (`journee:maj`, `seance:statut-change`), puis `seance:statut-change` de la
	 * séance démarrée, puis `chrono:arrete` (s'il y a eu absorption) et
	 * `chrono:demarre`.
	 */
	demarrer(idSeance: string): Promise<Seance>
	/**
	 * Referme l'intervalle en cours et verse son écoulé dans la journée du jour.
	 *
	 * **No-op idempotent** si aucun intervalle actif ne vise `idSeance` : la séance
	 * est rendue telle quelle, rien n'est écrit, aucun événement n'est émis. C'est
	 * la protection de service contre le double-déclenchement (KR-009 étendu) —
	 * elle tient même quand l'appel ne vient pas de la carte.
	 */
	pauser(idSeance: string): Promise<Seance>
	/**
	 * Rouvre un intervalle sur une séance **en pause ou terminée**, à l'instant
	 * courant (CA-LST-8).
	 *
	 * Les deux statuts depuis l'itération 5 de `production` : la spec consolidée
	 * § 1.3 porte une septième transition, « Terminé + Reprendre → Démarré » (l.54,
	 * amendement ADD-01 daté sous le tableau). Aucun verbe jumeau n'a été créé pour
	 * elle — un second verbe ferait deux règles d'absorption divergentes sur le même
	 * contrat produit, et `franchir(avant, 'reprendre')` reste sans branchement.
	 * **Lève** sur une séance inconnue, et sur `nouveau` (qui passe par `demarrer`)
	 * comme sur `archive` : c'est le registre qui refuse, jamais une garde recopiée.
	 *
	 * L'intervalle actif est **absorbé**, quelle que soit sa cible, exactement comme
	 * dans `creerEtDemarrer` et `demarrer` — un « Autre » en cours est le geste de
	 * L’artisane qui reprend sa séance depuis l'état `attenteAutre` (un seul tap, une
	 * seule transaction) ; une AUTRE séance active passe en `pause` au sens plein.
	 * Ce second cas **levait** jusqu'à l'itération 3 de `production` (KR-001).
	 *
	 * **No-op idempotent** à une seule condition : l'intervalle actif vise déjà
	 * cette séance **et** son statut est `demarre`. S'il la vise sans que le statut
	 * ait franchi vers `demarre`, c'est un stockage incohérent — **levé**, jamais
	 * réparé en silence (même classe d'anomalie et même refus que `demarrer`).
	 *
	 * `chrono/seance-courante` est **réécrit**, dans la même transaction, juste
	 * avant `chrono/intervalle-actif`. Il ne l'était pas avant l'itération 5 de
	 * `production`, sur la précondition explicite « cette bascule n'est appelée que
	 * sur la séance déjà pointée (carte de l'Accueil) » : la liste de Production,
	 * dont n'importe quelle ligne peut être reprise, l'a rendue fausse.
	 *
	 * **`quantite` et `prixUnitaire` ne sont jamais touchés** (CA-LST-9) : une
	 * séance reprise depuis `termine` garde la saisie de sa clôture précédente, que
	 * la clôture suivante pré-remplit.
	 */
	reprendre(idSeance: string): Promise<Seance>
	/**
	 * Ouvre un intervalle « Autre » — le temps qui n'est pas de la fabrication
	 * (spec consolidée § 1.4, l.64).
	 *
	 * **Sans argument** : ce qui tourne se relit dans la section critique, l'appelant
	 * ne transmet aucun identifiant. Si une séance tourne, elle est mise en pause au
	 * sens plein — journée flushée, statut `pause` — dans la MÊME transaction que
	 * l'ouverture de l'intervalle « Autre » (spec consolidée § 1.3, l.58 :
	 * « démarrer ou reprendre l'un met automatiquement en pause celui qui était
	 * actif »). Les deux bornes coïncident : aucune milliseconde ne tombe entre le
	 * chronomètre qui s'arrête et celui qui part.
	 *
	 * **No-op idempotent** si « Autre » tourne déjà : rouvrir l'intervalle écraserait
	 * sa borne de début, donc effacerait du temps déjà chronométré (KR-009 étendu,
	 * même motif que `reprendre`).
	 */
	demarrerAutre(): Promise<void>
	/**
	 * Referme l'intervalle « Autre » et verse son écoulé dans `autre/<jour>/<id>`.
	 *
	 * **Ne reprend pas la séance** : une séance qui attendait reste en `pause`.
	 * Reprendre est un geste que l’artisane fait (`reprendre`), pas un effet de bord de
	 * l'arrêt d'« Autre ».
	 *
	 * **No-op idempotent** si rien ne tourne, ou si ce qui tourne est une séance :
	 * arrêter « Autre » n'arrête jamais autre chose qu'« Autre ».
	 */
	arreterAutre(): Promise<void>
	/**
	 * Clôt une séance : dernier temps versé, statut `termine`, quantité et prix
	 * saisis — **d'un seul geste atomique** (CA-FIN-1, spec consolidée § 1.3).
	 *
	 * Une seule transaction, dans cet ordre (KR-003 / KR-011) :
	 *  1. `journee/<jour>/<idSeance>` — **une écriture par jour** de la composition du
	 *     flush de l'intervalle (uniquement s'il vise cette séance) et des
	 *     `saisie.ajustementsMs`, par jour croissant ;
	 *  2. `seance/<id>` — statut `franchir(avant, 'terminer')` + quantité + prix ;
	 *  3. effacement de `chrono/seance-courante`, **uniquement** si son pointeur vise
	 *     cette séance ;
	 *  4. effacement de `chrono/intervalle-actif`, **uniquement** s'il vaut
	 *     `{ type: 'seance', idSeance }`.
	 *
	 * Puis, après résolution de la persistance : un `journee:maj` par entrée écrite,
	 * dans l'ordre du tableau, avant `seance:statut-change` puis `chrono:arrete`
	 * (ce dernier n'existant que s'il y a eu flush).
	 *
	 * Les deux « uniquement si » de la fin ne sont pas de la prudence décorative :
	 * un chronomètre « Autre » qui tourne pendant qu'on clôt une AUTRE séance ne
	 * doit jamais être effacé — son temps disparaîtrait sans erreur ni événement
	 * (KR-011, famille KR-003/KR-010).
	 *
	 * Un ajustement **remplace** le cumul de son jour, il ne s'y ajoute pas (KR-021,
	 * voir `SaisieCloture`), et un jour qu'aucune entrée ne portait est créé. Sans
	 * `ajustementsMs`, la transaction est celle des itérations 1 et 2, à l'octet près.
	 *
	 * Une transition interdite par la spec (clôturer une séance déjà terminée ou
	 * archivée) **lève**, elle n'est pas silencieusement appliquée. Une saisie
	 * invalide lève aussi, avant toute lecture : quantité < 1, prix négatif, valeur
	 * non finie, durée d'ajustement négative ou non finie, deux ajustements sur le
	 * même jour (lequel des deux fait foi n'est pas une question qui se tranche en
	 * silence). C'est le diviseur du rapport unitaire et le temps de fabrication qui
	 * sont en jeu : les écrire figerait une rentabilité fausse dans la persistance.
	 * L'interface a son propre garde-fou (CA-FIN-3, CA-FIN-7) ; celui-ci tient même
	 * si un appelant l'oublie.
	 */
	terminer(idSeance: string, saisie: SaisieCloture): Promise<Seance>
	/**
	 * Réécrit quantité, prix et journées d'une séance **déjà terminée** (CA-FRM-2).
	 *
	 * **Aucune transition d'état** : `statut` reste `termine`, et aucune action de
	 * la machine à états n'est franchie — « modifier » n'est pas une transition de
	 * la spec consolidée § 1.3. C'est ce qui distingue cette bascule de `terminer`,
	 * dont elle partage la saisie (`SaisieCloture`) et la garde de validité.
	 *
	 * Lève, sans rien écrire ni annoncer, dans trois cas : séance inconnue, statut
	 * autre que `termine` (donc `nouveau`, `demarre`, `pause` **et** `archive` —
	 * une séance en cours se clôt par `terminer`, une séance archivée est sortie de
	 * la liste), saisie invalide (mêmes règles que `terminer` : quantité < 1, prix
	 * négatif, valeur non finie, ajustement négatif, deux ajustements le même jour).
	 *
	 * Une seule transaction, dans cet ordre (KR-003) :
	 *  1. `journee/<jour>/<idSeance>` — **une écriture par jour** de
	 *     `saisie.ajustementsMs`, par jour croissant, valeur **absolue** (KR-021) ;
	 *     un jour absent des journées existantes est créé, un jour absent des
	 *     ajustements n'est pas touché ;
	 *  2. `seance/<id>` — `{ ...séance lue, quantite, prixUnitaire }`.
	 *
	 * Puis, après résolution de la persistance : un `journee:maj` par entrée
	 * écrite, dans l'ordre du tableau, et **rien d'autre**. Pas de
	 * `seance:statut-change` : aucune transition n'a eu lieu, et un
	 * `avant === apres` serait un mensonge. Sans `ajustementsMs`, aucun événement
	 * ne part du tout.
	 *
	 * **Aucune clé `chrono/*` n'est lue ni écrite** — ni `intervalle-actif`, ni
	 * `seance-courante` (KR-023, famille KR-011). Éditer une séance close pendant
	 * qu'un chronomètre « Autre » tourne ne verse rien, n'efface rien et ne fait
	 * pas disparaître la carte de l'Accueil, qui montre une tout autre séance.
	 * Aucune horloge n'est lue non plus : rien ici ne calcule de durée.
	 *
	 * **Ré-appelable sans rejet**, contrairement à `terminer` : deux appels lancés
	 * sans attendre le premier sont sérialisés par la file, aucun n'est refusé, le
	 * dernier écrit gagne. Le verrou anti-double-soumission de l'interface (KR-009)
	 * y protège donc d'une double écriture silencieuse, pas d'un rejet visible.
	 */
	modifier(idSeance: string, saisie: SaisieCloture): Promise<Seance>
	/**
	 * Renomme une séance **non terminée** (CA-FIN-10) — itération 6 de `cloture`.
	 *
	 * Le nom reçu est **nettoyé** (`trim`) puis écrit tel quel dans
	 * `seance/<id>.reference` : c'est la valeur nettoyée qui est persistée, jamais
	 * la saisie brute. Tout le reste de la séance — `id`, `statut`, `quantite`,
	 * `prixUnitaire`, `creeeLe` — est réécrit à l'identique.
	 *
	 * Lève, **sans rien écrire**, dans trois cas, dans cet ordre :
	 *  1. nom vide après `trim` (CA-FRM-1) — refusé **avant toute lecture** ;
	 *  2. séance inconnue — la référence orpheline est exposée, pas absorbée ;
	 *  3. statut que `RENOMMABLE_PAR_STATUT` (`brain/regles.ts`) refuse, soit
	 *     aujourd'hui `termine` et `archive` (KR-030 / KR-080 : la jointure
	 *     séance↔modèle se fait par nom). La garde **lit le registre**, elle ne le
	 *     recopie pas. Une séance terminée puis reprise (CA-LST-8) est `demarre`,
	 *     donc renommable ; reclôturée, elle fait naître un second modèle au nouveau
	 *     nom et l'ancien reste au catalogue, inchangé.
	 *
	 * Sinon, **une** écriture atomique, **une** opération : `set` sur
	 * `seance/<id>`. Rien d'autre :
	 *  - **aucune clé `chrono/*` ni `journee/*`** n'est lue ni écrite (KR-011 /
	 *    KR-014 / KR-023) — le chronomètre continue de courir sur son intervalle,
	 *    sans pause ni reprise, et les journées sont indexées par identifiant, pas
	 *    par nom ;
	 *  - **aucun `keys`**, **aucune horloge** : rien ici ne calcule de durée ;
	 *  - **aucun événement** : aucune transition n'a lieu, donc pas de
	 *    `seance:statut-change` (un `avant === apres` serait un mensonge, comme pour
	 *    `modifier`), et aucun abonné n'attend un changement de nom. Les écrans
	 *    relisent la séance après résolution.
	 *
	 * **Nom identique** : écriture idempotente, aucun cas particulier ici — c'est
	 * à l'interface de ne pas proposer un renommage sans changement. Ré-appelable
	 * sans rejet : deux appels sont sérialisés par la file, le dernier gagne ; la
	 * protection contre la double soumission reste celle de l'interface (KR-009).
	 */
	renommer(idSeance: string, reference: string): Promise<void>
	/**
	 * Archive une séance terminée — elle sort de la liste des séances terminées,
	 * elle ne sort pas des comptes (CA-FIN-8).
	 *
	 * Franchit la transition « terminé + archiver → archivé » de la spec consolidée
	 * § 1.3 (l.53), épinglée dans `regles.golden.test.ts`. Les quatre autres statuts
	 * **lèvent**, refusés par le registre lui-même et non par une garde recopiée :
	 * archiver une séance en cours, ou une séance déjà archivée, n'est pas une
	 * transition que la spec porte. Une séance inconnue lève aussi.
	 *
	 * **Rien n'est perdu** : journées de travail, entrées « Autre » liées, quantité
	 * et prix restent tels quels, et la séance continue de compter dans les rapports
	 * périodiques comme dans les moyennes par référence (spec consolidée § 1.5,
	 * l.85). C'est pourquoi son dialogue de confirmation n'est pas destructif.
	 *
	 * Une seule transaction, une seule opération : `seance/<id>`. **Aucune clé
	 * `chrono/*`** n'est lue ni écrite (KR-011 / KR-023), aucune horloge non plus —
	 * il n'y a ici aucune durée à calculer. Puis, après résolution de la
	 * persistance, un `seance:statut-change` (`avant: 'termine'`,
	 * `apres: 'archive'`) et rien d'autre : aucun événement nouveau n'est né de
	 * cette bascule.
	 */
	archiver(idSeance: string): Promise<Seance>
	/**
	 * Efface définitivement une séance et ses journées de travail (CA-FIN-9,
	 * CA-LST-3).
	 *
	 * **Accepte tous les statuts** depuis l'itération 4 de `production` : la garde
	 * `termine | archive` d'origine est retirée, le balayage d'une ligne de liste
	 * étant ouvert à toute séance (doc de critères § 5). Seule une séance inconnue
	 * lève encore — un second appel sur la même séance ne trouve plus rien et le
	 * dit, la référence orpheline étant exposée plutôt qu'absorbée en silence.
	 *
	 * **Le chronomètre de la séance visée est arrêté dans la même transaction**
	 * (KR-025) : `chrono/seance-courante` est retiré si son pointeur vise cette
	 * séance, `chrono/intervalle-actif` s'il porte `{ type: 'seance', idSeance }`.
	 * Chacune sous SA condition — une séance en `pause` est pointée sans être
	 * chronométrée. Un intervalle `{ type: 'autre' }` n'est **jamais** touché, même
	 * lié à la séance supprimée, et les clés `chrono/*` d'une AUTRE séance restent
	 * intactes : c'est l'inverse de KR-011 / KR-023 pour la seule séance visée, pas
	 * leur abandon.
	 *
	 * **L'écoulé de l'intervalle purgé est abandonné**, jamais versé dans une
	 * journée : la journée qui le recevrait est effacée par la même transaction
	 * (plan it4 § 8, désaccord 1). Aucune horloge n'est donc lue non plus.
	 *
	 * **Les entrées « Autre » liées survivent** : leur `idSeanceLiee` retombe à
	 * `null`, elles ne sont jamais effacées (KR-014). La spec consolidée § 1.4
	 * (l.64) est explicite — une interruption « compte dans les statistiques de la
	 * période dans tous les cas ». Le temps d'une pause ne disparaît pas parce que
	 * la séance qu'elle interrompait disparaît.
	 *
	 * Les journées visées sont retrouvées par balayage de `journee/`, filtré sur le
	 * **dernier segment** de la clé et jamais sur une sous-chaîne : `a1` n'efface
	 * pas les journées de `a12` (KR-012).
	 *
	 * Une seule transaction, dans cet ordre : délestage des entrées « Autre » →
	 * effacement des journées, par clé croissante → `chrono/seance-courante` →
	 * `chrono/intervalle-actif` → effacement de `seance/<id>`, **en dernier**.
	 * L'ancre se relâche à la fin, comme l'intervalle à la pause (KR-003) : une
	 * suppression ratée n'a pas lieu, elle ne laisse pas d'orphelin.
	 *
	 * **Aucun événement n'est émis** : `seance:supprimee` n'aurait aucun
	 * consommateur, et un événement sans auditeur est un contrat qu'on maintient
	 * pour rien (même doctrine que `modifier`). Pas de `chrono:arrete` non plus —
	 * il porte un écoulé versé dans un jour, et il n'y en a pas ici.
	 */
	supprimer(idSeance: string): Promise<void>
	seance(id: string): Promise<Seance | null>
	/**
	 * Instantané complet d'une séance — la séance, ses journées et leur total.
	 *
	 * **Lecture pure**, hors de la file sérialisante, exactement comme
	 * `cumulDuJour` et `referencesFrequentes` : aucune écriture, aucun événement.
	 * L'écoulé de l'intervalle en cours est **fusionné dans la vue** quand il vise
	 * cette séance, jamais versé côté persistance — c'est `pauser`/`terminer` qui
	 * versent, et eux seuls.
	 *
	 * Rend `null` si la séance n'existe pas : une référence pendante est exposée,
	 * jamais réparée en silence.
	 */
	detailSeance(idSeance: string): Promise<DetailSeance | null>
	/**
	 * Toutes les séances de l'appareil **sauf les archivées**, de la plus récemment
	 * travaillée à la plus ancienne (CA-LST-1).
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme `detailSeance`,
	 * `cumulDuJour` et `referencesFrequentes` : aucune écriture, aucun événement,
	 * rien n'est versé côté persistance. La placer dans la file ferait attendre
	 * l'affichage de la liste derrière une pause en cours, pour rien.
	 *
	 * **Seul `archive` est exclu** : `nouveau`, `demarre`, `pause` et `termine` sont
	 * tous listés. Une séance archivée sort de la liste des séances terminées, elle
	 * ne sort ni des rapports périodiques ni des moyennes par référence (spec
	 * consolidée § 1.5, l.85) — ce que `cumulDuJour` et `referencesFrequentes`
	 * tiennent déjà, chacun par construction.
	 *
	 * L'ordre livré est un **ordre total** : jour de rangement décroissant
	 * (`dernierJour`, à défaut le jour de création), puis `creeeLe` décroissant. La
	 * règle vit dans `comparerParDernierTravail` (`brain/utils/ordreSeances.ts`),
	 * fonction pure sondée par le score de mutation. Sans le second critère, deux
	 * séances travaillées le même jour se rangeraient selon l'ordre d'énumération de
	 * `keys()`, c'est-à-dire selon le suffixe aléatoire de leurs identifiants.
	 *
	 * Deux balayages pour tout l'appel, jamais un par séance (`seance/` puis
	 * `journee/`), une seule lecture d'horloge, et `chrono/seance-courante` n'est
	 * jamais lu : la liste ne dépend pas de ce que l'Accueil montre.
	 */
	listerSeances(): Promise<readonly ResumeSeance[]>
	/**
	 * La séance que l'Accueil montre — démarrée **ou en pause**.
	 *
	 * Un pointeur orphelin (la séance visée n'existe plus) rend `null` et **ne
	 * répare rien** : ni effacement du pointeur, ni écriture de compensation. La
	 * référence pendante est exposée, jamais absorbée en silence.
	 */
	seanceCourante(): Promise<Seance | null>
	intervalleActif(): Promise<IntervalleActif | null>
	/**
	 * Les libellés de référence les plus utilisés, au plus `limite`, du plus
	 * fréquent au moins fréquent (CA-CHR-4).
	 *
	 * **Lecture pure** : hors de la file sérialisante, aucune écriture, aucun
	 * événement — la placer dans la file ferait attendre l'affichage de l'Accueil
	 * derrière une pause en cours, pour rien.
	 *
	 * L'ensemble compté est **toutes** les séances de l'appareil, tous statuts,
	 * archivées comprises (règle produit : les archivées comptent dans les
	 * agrégats par référence). La règle de regroupement, de départage et de
	 * graphie est celle de `brain/utils/frequences.ts`, jamais l'ordre livré par
	 * `keys()`. Une `limite` nulle ou négative rend un tableau vide.
	 *
	 * Source provisoire de l'itération 4 : l'historique des séances. CA-CAT-4 fera
	 * du catalogue la source de l'ensemble ; l'historique restera celle de l'ordre.
	 */
	referencesFrequentes(limite: number): Promise<readonly string[]>
	/**
	 * Toutes les références de séance classées, chacune sachant si elle a **déjà
	 * été fabriquée** (CA-CAT-5) — la lecture dont le catalogue a besoin pour
	 * savoir si un modèle est encore supprimable.
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme les cinq autres :
	 * aucune écriture, aucun événement, aucune horloge.
	 *
	 * L'ensemble compté est **toutes** les séances de l'appareil, tous statuts,
	 * archivées comprises — même doctrine que `referencesFrequentes`, et pas une
	 * précaution : une séance archivée a été clôturée, donc l'objet a bien été
	 * fabriqué (spec consolidée § 1.3). La règle de regroupement et l'ordre sont
	 * ceux de `classerReferences` ; le prédicat de fabrication vit dans
	 * `brain/seance/referencesClassees.ts`, fonction pure sondée par le score de
	 * mutation.
	 */
	referencesClassees(): Promise<readonly ReferenceClasseeSeance[]>
	/**
	 * Le temps de travail total du jour courant (CA-CHR-1), intervalle en cours
	 * compris — « exactement ce que la persistance écrirait si tout s'arrêtait à
	 * cet instant ».
	 *
	 * **Lecture pure**, hors de la file sérialisante, exactement comme
	 * `referencesFrequentes` : aucune écriture, aucun événement, et faire attendre
	 * l'affichage de l'Accueil derrière une pause en cours n'aurait aucun sens.
	 *
	 * Ne lit **jamais** `seance/` : le total ne dépend que de `journee/<jour>/`,
	 * `autre/<jour>/`, `creneau/<jour>/` et `ajustement-autre/<jour>`. C'est ce qui
	 * tient la règle produit « les séances archivées comptent dans les rapports »
	 * par construction, plutôt que par un filtre de statut qu'il faudrait penser à
	 * ne pas écrire.
	 *
	 * **Toutes catégories confondues**, sous la règle de l'enveloppe : un créneau
	 * marché/boutique est une plage que la fabrication et l'« Autre » ventilent, et
	 * le total vaut `max(union des plages, fabrication + Autre du jour + en cours)`
	 * — doc de critères § 14 point 14, table des cas de cumul, qui fait foi sur
	 * chaque cas. Les vacances n'y entrent pas et n'y entreront jamais comme un
	 * terme de plus : elles n'expliquent que les creux (cas 7).
	 *
	 * Le terme « Autre » est **gelé** sous ajustement (CA-AUT-4) ; `autreImposeMs`
	 * et `autreEnCours` sont rendus **avec** le total, dans la même lecture — voir
	 * `CumulJour` (`seance/contrats.ts`).
	 */
	cumulDuJour(): Promise<CumulJour>
	/**
	 * Pose (`dureeMs`) ou retire (`null`) la durée « Autre » **totale** d'une journée
	 * — CA-AUT-1, CA-AUT-3, CA-AUT-6. Docbloc complet : `seance/ajustementAutre.ts`.
	 *
	 * Valeur **absolue**, jamais un écart au mesuré (KR-021) : elle remplace le cumul
	 * mesuré **à la lecture**, sans qu'aucune clé `autre/<jour>/*` soit lue, écrite ni
	 * effacée. **Refuse sans rien écrire** quand un « Autre » tourne sur ce jour, refus
	 * rendu **en donnée** et jamais levé (BUG-100) ; la précondition se relit **dans**
	 * la file. **Lève** en revanche sur une saisie invalide (négative, non finie,
	 * au-delà de `23:59`) ou un jour mal formé — erreur d'appelant, même régime que
	 * `terminer`. **Aucune clé `chrono/*` écrite** (KR-001 / KR-023), **aucun événement
	 * émis** : il n'aurait aucun auditeur.
	 */
	ajusterAutreDuJour(jour: JourISO, dureeMs: number | null): Promise<ResultatAjustementAutre>
	/**
	 * Toutes les journées connues de l'appareil et leur temps « Autre », **de la plus
	 * récente à la plus ancienne**, sans borne de profondeur.
	 *
	 * Une ligne par jour porté par l'un des quatre espaces de temps (`journee/`,
	 * `autre/`, `creneau/`, `ajustement-autre/`), plus celui de l'intervalle qui tourne :
	 * poser une durée « là où il n'existait pas » est **le même geste** (CA-AUT-1), donc
	 * un jour sans « Autre » doit figurer ; `vacances/` n'est jamais lu (§ 14 point 14,
	 * cas 7). **Le tri et `retenuMs` sont résolus ici** — l'écran rend ce qu'il reçoit,
	 * sans ranger ni recalculer (KR-071). **Lecture pure**, hors de la file,
	 * `chrono/intervalle-actif` lu **en dernier** (KR-003), `maintenant` injecté par
	 * l'appelant (KR-002). Docbloc complet : `seance/ajustementAutre.ts`.
	 */
	listerJourneesAutre(maintenant: number): Promise<readonly JourneeAutre[]>
	/**
	 * Les sources de temps d'une période — **bornes incluses**, un élément par jour
	 * portant au moins une source lisible, du plus ancien au plus récent (CA-STA-5).
	 *
	 * Le service **lit** et **projette** ; il ne calcule rien. Aucune durée n'est
	 * totalisée ici : l'appelant passe `jours` et `instant` à `agregerPeriode`
	 * (`brain/utils/rapport.ts`), fichier pur sondé par le score de mutation. Une
	 * seconde définition du temps d'un jour, née dans un service qui fait de l'I/O,
	 * serait verte dans son propre fichier sans qu'un seul test rougisse (KR-071).
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme les cinq autres : aucune
	 * écriture, aucun événement, rien n'est versé côté persistance — l'écoulé de
	 * l'intervalle en cours est livré tel quel, avec sa borne de début et sa
	 * catégorie, à charge du calcul de le compter.
	 *
	 * Les deux bornes sont des jours civils `AAAA-MM-JJ` (`bornesSemaine`,
	 * `brain/utils/periodes.ts`), comparés lexicographiquement, **fin comprise** : un
	 * appelant qui filtrerait `< fin` perdrait le dimanche. Une fin antérieure au
	 * début rend une période vide, elle ne lève pas.
	 *
	 * Ne lit **jamais** `seance/` : les séances **archivées comptent** dans le
	 * rapport par construction, et non par un filtre de statut qu'il faudrait penser
	 * à ne pas écrire (spec consolidée § 1.5, l.85). Ne lit jamais `vacances/` non
	 * plus — une période de vacances est un marqueur, pas une enveloppe (doc de
	 * critères § 14 point 14, cas 7).
	 *
	 * Un seul balayage par espace de clés, `chrono/intervalle-actif` **en dernier**
	 * (KR-003 : dans l'ordre inverse, le pire cas serait un double comptage), et
	 * **une seule** lecture d'horloge pour tout l'appel, rendue dans `instant`.
	 */
	sourcesPeriode(debut: JourISO, fin: JourISO): Promise<LecturePeriode>
	/**
	 * Le temps de fabrication **moyen par unité** de chaque référence ayant au
	 * moins une séance close, du groupe le plus fourni au moins fourni (spec
	 * consolidée § 1.5, l.80-81 — « Moyennes par référence »).
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme les six autres : aucune
	 * écriture, aucun événement, rien n'est versé côté persistance.
	 *
	 * Le service **lit** et **projette** ; les deux calculs qu'il compose vivent
	 * dans des fichiers purs sondés par le score de mutation —
	 * `totaliserFabricationSeanceMs` (`brain/utils/temps.ts`) et `moyenneParUnite`
	 * (`brain/utils/moyennes.ts`). Une seconde somme née dans un service qui fait
	 * de l'I/O serait verte sans qu'un seul test rougisse (KR-071, KR-043).
	 *
	 * L'ensemble compté est celui des séances **closes** — `termine` ou `archive`.
	 * Les archivées **comptent** (spec consolidée § 1.5, l.85 ; CA-CAT-6) ; une
	 * référence dont aucune séance n'est close ne rend **aucun groupe**, et c'est
	 * le catalogue, joint côté écran par `fusionnerMoyennes`, qui garde sa ligne à
	 * `nombreSeances: 0`.
	 *
	 * `moyenneParUniteMs` vaut `null` quand aucune séance du groupe ne porte de
	 * quantité exploitable — jamais `0`, qui est une durée mesurée et non une
	 * absence. La graphie rendue est celle de la séance close la plus récente, et
	 * la clé de jointure `cleReference`, jamais le libellé brut (KR-033).
	 *
	 * Deux balayages pour tout l'appel (`seance/`, `journee/`),
	 * `chrono/intervalle-actif` **en dernier** (KR-003) et **une seule** lecture
	 * d'horloge (KR-002).
	 */
	moyennesParReference(): Promise<readonly MoyenneGroupe[]>
}
