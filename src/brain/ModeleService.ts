import { amorcerDepuisHistoriqueImpl } from './modele/amorcage'
import { composerCandidats } from './modele/raccourcis'
import type { PersistenceService } from './PersistenceService'
import { cleModele, PREFIXE_MODELE } from './persistenceKeys'
import type { SeanceService } from './SeanceService'
import { cleReference } from './utils/frequences'
import { estMontantExploitable } from './utils/montant'
import { comparerModeles } from './utils/ordreModeles'
import type { Horloge } from './utils/temps'

/**
 * Catalogue des modèles de création — source unique de vérité du registre
 * « nom + prix unitaire » (CA-CAT-2).
 *
 * Fichier **neuf**, jamais une méthode de plus sur `SeanceService` : un contrat
 * majeur s'écrit dans son propre fichier (KR-015 — `SeanceService.ts` a franchi
 * 800 lignes une fois, la parade est de ne plus jamais l'agrandir). Ce fichier
 * n'importe rien de `seance/`, et rien de `seance/` ne l'importe : la **seule**
 * flèche entre les deux registres est posée à l'itération 2 et ne va que dans ce
 * sens — `ModeleService → SeanceService`, réduite à
 * `Pick<SeanceService, 'detailSeance' | 'referencesClassees'>` dans les
 * dépendances (la seconde lecture arrive à l'itération 3, CA-CAT-5). Elle
 * n'existe qu'au type et au point de composition (`main.tsx`) : aucun fichier
 * d'abstraction intermédiaire, et aucune inversion possible.
 *
 * L'horloge est injectée, **sans valeur par défaut** (KR-002, CA-TEC-3) : c'est
 * ce qui rend `prixMajLe` assertable, donc l'ordre de la liste vérifiable sans
 * dépendre du temps mural. Une seule lecture par opération — `creeLe` et
 * `prixMajLe` valent le MÊME instant à la création, et deux lectures pourraient
 * les faire diverger d'une milliseconde sans que rien ne le dise.
 *
 * **Aucun `EventBus` ici**, itération 2 comprise : rien n'est émis, rien n'est
 * consulté. Le catalogue réagit pourtant bien à la clôture d'une séance — mais la
 * souscription à `seance:statut-change` vit dans
 * `brain/modele/brancherCatalogueSurCloture.ts`. Ce service expose un **verbe**
 * (`enregistrerDepuisCloture`), le câblage décide **quand** l'appeler : un service
 * qui s'abonnerait lui-même ne pourrait plus ni être appelé sans bus, ni être
 * testé sans en fabriquer un.
 */

/**
 * Un modèle du catalogue.
 *
 * `libelle` est la **graphie affichée**, telle que l’artisane l'a écrite (rognée).
 * La clé d'unicité, elle, est **dérivée** (`cleReference` : `trim` +
 * minuscule locale) et n'est jamais stockée : deux sources de vérité pour le
 * même nom finiraient par diverger à la première correction de casse.
 *
 * `prixMajLe` est l'horodatage de la dernière écriture de prix, `creeLe` celui
 * de la création. Ils sont égaux à la création et divergent dès qu'une clôture de
 * séance réécrit le prix **en place** (`enregistrerDepuisCloture`, KR-031) :
 * c'est ce champ, et non un tri sur `creeLe`, qui porte le « dernier prix
 * confirmé » de CA-CAT-3.
 *
 * `archiveLe` est l'horodatage d'archivage, `null` tant que le modèle est actif.
 * Son premier et **seul** producteur est `archiver` (itération 3) : un modèle
 * déjà fabriqué ne se supprime pas, il sort de la liste sans que ses séances
 * cessent d'être comptées (CA-CAT-5, CA-CAT-6).
 */
export type Modele = {
	readonly id: string
	readonly libelle: string
	readonly prixUnitaire: number
	/** Horodatage absolu de la dernière écriture de prix, en millisecondes. */
	readonly prixMajLe: number
	/** Horodatage absolu de création, en millisecondes. */
	readonly creeLe: number
	/** Toujours `null` à l'itération 1 — l'archivage est l'itération 3. */
	readonly archiveLe: number | null
}

/**
 * Ce que rend `creer` : une création, ou un **refus métier**.
 *
 * Le refus est une **valeur de retour**, jamais une exception : « ce nom existe
 * déjà » est un état de l'interface (motif de garde-fou CA-FRM-1, champ Nom
 * signalé fautif après tentative), pas une panne. Les deux variantes portent le
 * modèle concerné — celui qui vient de naître, ou celui qui occupait déjà le
 * nom — pour que l'écran n'ait jamais à relire la liste pour savoir de quoi il
 * parle.
 *
 * L'unicité se tranche **ici**, dans le service, jamais sur un instantané de
 * liste détenu par un écran : un instantané est périmé dès qu'il est lu, et deux
 * écrans le seraient chacun de leur côté.
 */
export type ResultatCreation =
	| { readonly statut: 'cree'; readonly modele: Modele }
	| { readonly statut: 'reactive'; readonly modele: Modele }
	| { readonly statut: 'refuse-nom-existant'; readonly modele: Modele }

/**
 * L'action de retrait qu'un modèle **autorise** — au plus une, jamais deux
 * (CA-CAT-5).
 *
 * Une union de trois valeurs plutôt qu'un booléen « jamais fabriqué » : l'écran
 * a trois états à rendre, pas deux — supprimable, archivable, et *rien* (un
 * modèle déjà archivé atteint par un identifiant direct). Un booléen forcerait
 * l'appelant à recomposer la troisième branche depuis `archiveLe`, c'est-à-dire à
 * réécrire ailleurs la règle que ce service porte.
 *
 * C'est cette lecture, et elle seule, qui décide du bouton offert : l'écran ne
 * dérive jamais l'action d'un statut de séance ni d'un nom.
 */
export type ActionModele = 'supprimer' | 'archiver' | 'aucune'

/**
 * Ce que rend `enregistrerDepuisCloture` : l'effet réellement produit sur le
 * catalogue — ou l'absence d'effet, et pourquoi.
 *
 * Quatre statuts et non trois : « rien n'a changé » (`inchange`) et « il n'y
 * avait pas de quoi décider » (`ignore`) sont deux faits distincts. Les
 * confondre ferait passer une séance sans prix exploitable pour une clôture
 * correctement enregistrée, et il n'y aurait plus aucun endroit d'où le voir.
 * `ignore` ne porte **aucun** modèle : il n'y en a aucun à désigner.
 *
 * Comme `ResultatCreation`, c'est une **valeur de retour**, jamais une
 * exception. Une clôture dont le catalogue ne veut rien faire n'est pas une
 * panne : la clôture, elle, a déjà eu lieu et est déjà persistée.
 */
export type ResultatEnregistrement =
	| {
			readonly statut: 'cree' | 'prix-mis-a-jour' | 'inchange'
			readonly modele: Modele
	  }
	| { readonly statut: 'reactive'; readonly modele: Modele }
	| { readonly statut: 'ignore' }

/**
 * Ce que rend `amorcerDepuisHistorique` : l'amorçage a eu lieu **maintenant** (et
 * voici les lignes nées de ce geste, éventuellement aucune), ou il avait déjà eu
 * lieu et rien n'a été relu.
 *
 * Deux variantes et pas un booléen : `deja-amorce` ne porte **aucune** ligne, et
 * ce n'est pas la même chose qu'un amorçage à zéro ligne. Les confondre ferait
 * passer un appareil déjà amorcé pour un appareil sans historique, et il n'y
 * aurait plus aucun endroit d'où le voir.
 *
 * Comme les autres résultats de ce service, c'est une **valeur de retour** : un
 * amorçage déjà fait n'est pas une panne, c'est le cas nominal de tous les
 * lancements sauf le premier.
 */
export type ResultatAmorcage =
	| { readonly statut: 'amorce'; readonly crees: readonly Modele[] }
	| { readonly statut: 'deja-amorce' }

export type ModeleService = {
	/**
	 * Ajoute un modèle au catalogue (CA-CAT-2).
	 *
	 * Le dédoublonnage est **insensible à la casse et aux espaces de bord**
	 * (CA-CAT-3, partiel à l'itération 1 : saisie manuelle contre saisie
	 * manuelle) — « Vache » et « vache » sont la même création. La comparaison
	 * passe par `cleReference` (`brain/utils/frequences.ts`), la même règle que
	 * le classement des références de séance : deux normalisations pour un même
	 * nom seraient deux catalogues.
	 *
	 * Un nom déjà pris par un modèle **actif** rend
	 * `{ statut: 'refuse-nom-existant' }` **sans rien écrire** : aucune clé
	 * touchée, aucun identifiant consommé.
	 *
	 * Un nom déjà pris par un modèle **archivé** le **réactive en place**
	 * (`{ statut: 'reactive' }`, itération 3) : `archiveLe` retombe à `null`, le
	 * prix et `prixMajLe` prennent les valeurs de cette saisie, `id`, `creeLe` et
	 * `libelle` restent intacts (KR-030/KR-031). Ni refus, ni doublon, ni
	 * dialogue : ré-enregistrer un nom archivé n'est pas une action destructive, et
	 * l'invariant du registre est « un seul `cleReference` dans tout le catalogue,
	 * archivé ou non » (`specification.json`, resolved_decisions « Cadrage, tour
	 * 3 »). Créer une seconde ligne ferait deux modèles pour la même création, dont
	 * un invisible.
	 *
	 * **Lève** — donc jamais un chemin d'interface, toujours un défaut d'appelant
	 * — sur un libellé vide après rognage et sur un prix non exploitable (0,
	 * négatif, non fini : CA-FIN-3, `estMontantExploitable`). L'interface a son
	 * propre garde-fou ; celui-ci tient même si un appelant l'oublie, et c'est le
	 * diviseur du rapport unitaire qui est en jeu (spec consolidée § 1.5).
	 */
	creer(libelle: string, prixUnitaire: number): Promise<ResultatCreation>
	/**
	 * Alimente le catalogue depuis une séance **clôturée** — la seconde des deux
	 * sources de CA-CAT-3, et il n'y en a que deux (la première est `creer`, la
	 * saisie manuelle depuis l'écran Catalogue).
	 *
	 * Ne reçoit qu'un **identifiant** et relit la séance elle-même
	 * (`SeanceService.detailSeance`) : la charge de `seance:statut-change` ne porte
	 * que des statuts, et y recopier nom et prix ferait vivre la même donnée à deux
	 * endroits, qui divergeraient à la première correction (CA-FRM-2).
	 *
	 * Quatre effets possibles, un seul geste, dédoublonnage insensible à la casse et
	 * aux espaces de bord (`cleReference`, la même règle que `creer`) :
	 *  · nom inconnu du catalogue → une ligne naît au nom et au prix de la séance
	 *    (`cree`) ;
	 *  · nom déjà connu mais **archivé** → la ligne est **réactivée en place**
	 *    (`reactive`) : `archiveLe` à `null`, prix et `prixMajLe` à ceux de cette
	 *    clôture, `id`/`creeLe`/`libelle` intacts. Cette branche est testée
	 *    **avant** celle du prix identique — sans quoi clôturer « Vache » au même
	 *    prix qu'une « Vache » archivée n'inscrirait rien et la création resterait
	 *    invisible, sans erreur (plan `catalogue-it3.plan.md` § 8, désaccord 6) ;
	 *  · nom déjà connu, actif, et prix **différent** → le prix est réécrit **en place**,
	 *    `prixMajLe` à l'instant de cette clôture, identifiant, `creeLe` et libellé
	 *    inchangés (`prix-mis-a-jour`) ;
	 *  · nom déjà connu, actif, et **même** prix → aucune écriture, `prixMajLe`
	 *    intact (`inchange`). CA-CAT-3 parle d'une mise à jour « s'il est différent » :
	 *    réécrire à l'identique ferait remonter la ligne en tête de `lister()` sans
	 *    qu'aucun prix n'ait bougé.
	 *
	 * Le **libellé n'est jamais réécrit** : clôturer « vache » quand le catalogue
	 * porte « Vache » met le prix à jour, pas la graphie. Renommer un modèle déjà
	 * fabriqué n'est au contrat d'aucune méthode (KR-030) — le nom normalisé est le
	 * seul lien entre une séance close et sa ligne de catalogue, et le déplacer
	 * sous les pieds des séances déjà closes romprait ce lien sans une ligne
	 * d'erreur nulle part.
	 *
	 * Rend `{ statut: 'ignore' }`, **sans lever et sans rien écrire**, dans quatre
	 * cas : séance inconnue, séance qui n'est pas `termine`, nom vide après
	 * rognage, prix non exploitable (`null`, 0, négatif, non fini — CA-FIN-3). Le
	 * dernier n'est pas décoratif : `SeanceService.terminer` accepte un prix **nul**
	 * (0 €/h est une valeur juste pour une séance) là où un modèle du catalogue le
	 * refuse (CA-CAT-2), donc les deux bornes ne coïncident pas. Lever ici ferait
	 * échouer un gestionnaire d'événement pour une clôture, elle, déjà persistée —
	 * d'où un refus par valeur, comme partout ailleurs dans ce service.
	 */
	enregistrerDepuisCloture(idSeance: string): Promise<ResultatEnregistrement>
	/**
	 * Amorce le catalogue depuis l'historique de séances closes — **une fois dans
	 * la vie de l'appareil** (KR-032, KR-040).
	 *
	 * Une ligne par référence distincte dont au moins une séance `termine` ou
	 * `archive` porte un prix exploitable, au libellé et au prix de la plus récente
	 * de ces séances (`seance/referencesClassees.ts::prixDerniereClose`). Toute
	 * référence **déjà présente** au catalogue — active ou archivée — est laissée
	 * strictement intacte : ni doublon, ni prix réécrit, ni réactivation.
	 *
	 * **N'est pas** une troisième source d'alimentation de CA-CAT-3 : il n'y en a
	 * que deux (saisie manuelle, clôture d'une séance), et celles-là écrivent en
	 * continu. Ceci est un geste unique, de rattrapage, sur des données que l’artisane
	 * a déjà produites — d'où le marqueur `catalogue/amorcage`, lu **avant** tout
	 * balayage et jamais effacé en production.
	 *
	 * Ne passe **jamais** par `creer` ni `enregistrerDepuisCloture` : ces deux-là
	 * réactivent un homonyme archivé (leur contrat depuis l'itération 3), ce qui
	 * annulerait en silence un archivage décidé par l’artisane (KR-040).
	 *
	 * Sa promesse est posée **synchroniquement** — avant tout `await` — et
	 * **mémoïsée** : deux appels rapprochés (double montage `StrictMode`, deux
	 * points de composition) rendent la même promesse, jamais un second balayage.
	 * C'est cette promesse-là que `lister` attend, et c'est ce qui garantit qu'aucun
	 * catalogue vide n'est rendu à l'écran pendant l'amorçage.
	 *
	 * Son **seul appelant de production est `main.tsx`**, avant le premier rendu.
	 * Aucun écran ne la déclenche : une lecture qui écrit n'est plus une lecture
	 * (veto Tech Lead, plan `catalogue-it4.plan.md` § 8 rangée 2).
	 */
	amorcerDepuisHistorique(): Promise<ResultatAmorcage>
	/**
	 * Archive un modèle **déjà fabriqué** : il sort de la liste du catalogue, il ne
	 * sort pas des comptes (CA-CAT-5, CA-CAT-6).
	 *
	 * Une seule écriture, `modele/<id>` : `archiveLe` prend l'instant injecté, tout
	 * le reste est intact. Les séances portant ce nom ne sont ni lues, ni touchées,
	 * ni déliées — elles continuent de compter dans les statistiques et les
	 * moyennes par référence (CA-CAT-6, spec consolidée § 1.5). C'est exactement ce
	 * qui distingue l'archivage de la suppression, et pourquoi son dialogue n'est
	 * pas destructif.
	 *
	 * **Lève** sur un identifiant inconnu et sur un modèle déjà archivé — refus par
	 * **exception**, jamais par valeur, contrairement à `creer` : l'écran interroge
	 * `actionDisponible` avant d'offrir le bouton, donc un appel refusé ici est un
	 * défaut d'appelant, pas un état d'interface (même doctrine que
	 * `SeanceService.archiver`).
	 *
	 * **Aucun événement** n'est émis : il n'a aucun consommateur — la liste se
	 * relit au retour sur l'écran Catalogue.
	 */
	archiver(idModele: string): Promise<Modele>
	/**
	 * Efface définitivement un modèle **jamais fabriqué** (CA-CAT-5).
	 *
	 * Une seule opération, `remove` sur `modele/<id>`, et **rien d'autre** : un
	 * modèle jamais fabriqué n'a par définition aucune séance à délier, aucune
	 * journée à effacer.
	 *
	 * **Lève** dans trois cas, tous des défauts d'appelant : identifiant inconnu,
	 * modèle archivé, modèle **déjà fabriqué**. Le troisième est la garde de
	 * CA-CAT-5 et il est vérifié **ici**, dans la section critique, jamais sur la
	 * foi de ce que l'écran croyait savoir : entre l'ouverture de la fiche et la
	 * confirmation, une séance à ce nom a pu être clôturée. Effacer alors le modèle
	 * serait la seule perte de données irréversible de la feature.
	 *
	 * Le fait de fabrication se calcule depuis `SeanceService.referencesClassees`,
	 * joint par `cleReference` — jamais par `includes()` sur un libellé (KR-033,
	 * même discipline que KR-012).
	 */
	supprimer(idModele: string): Promise<void>
	/**
	 * Un modèle par identifiant, **archivé compris**. `null` si l'identifiant ne
	 * désigne rien — la référence pendante est exposée, jamais réparée en silence.
	 *
	 * Ne filtre pas ce que `lister()` filtre, et c'est délibéré : une fiche
	 * atteinte par un identifiant encore en mémoire doit pouvoir s'afficher et dire
	 * qu'aucune action n'est possible (`actionDisponible` → `'aucune'`), plutôt que
	 * de se comporter comme si le modèle n'avait jamais existé.
	 */
	modele(id: string): Promise<Modele | null>
	/**
	 * L'action de retrait qu'un modèle autorise — au plus une (CA-CAT-5).
	 *
	 * `'supprimer'` s'il n'a jamais été fabriqué, `'archiver'` s'il l'a été,
	 * `'aucune'` si l'identifiant ne désigne rien **ou** si le modèle est déjà
	 * archivé. Les deux ne sont jamais offertes ensemble : c'est le contrat qui
	 * tranche, pas l'écran.
	 *
	 * « Déjà fabriqué » = au moins une séance `termine` ou `archive` portant le
	 * même nom normalisé (`cleReference`), lu depuis
	 * `SeanceService.referencesClassees` et jamais mémorisé sur le `Modele` :
	 * c'est une **vue**, elle se recalcule à chaque ouverture. Un champ miroir
	 * serait faux dès la clôture suivante.
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme `modele` et `lister`.
	 */
	actionDisponible(idModele: string): Promise<ActionModele>
	/**
	 * Le catalogue **actif**, du prix le plus récemment mis à jour au plus ancien
	 * (CA-CAT-2), départagé par libellé croissant.
	 *
	 * **Lecture pure** : aucune écriture, aucun événement, hors de la file
	 * sérialisante — faire attendre l'affichage de la liste derrière une création
	 * en cours n'aurait aucun sens.
	 *
	 * **Filtre `archiveLe === null`** depuis l'itération 3 : supprimer et archiver
	 * retirent tous deux le modèle de la liste (CA-CAT-6). Le filtre est ici et non
	 * dans l'écran — un écran qui filtrerait lui-même laisserait le suivant oublier
	 * de le faire. `modele(id)` rend toujours l'archivé, lui : sortir de la liste
	 * n'est pas cesser d'exister.
	 *
	 * **Attend l'amorçage en vol** depuis l'itération 4, et c'est tout ce qu'elle
	 * en fait : si `amorcerDepuisHistorique` a été déclenchée (par `main.tsx`),
	 * cette lecture attend sa promesse avant de lire le catalogue — sinon l'écran
	 * Catalogue rendrait une première fois la liste vide, puis la liste amorcée
	 * sous les yeux de l’artisane. Une lecture qui **attend** une promesse posée
	 * ailleurs reste une lecture ; une lecture qui **déclencherait** l'amorçage
	 * serait un écrivain déguisé, et c'est le veto du Tech Lead (§ 8 rangée 2).
	 * Un amorçage qui échoue ne fait **jamais** rejeter `lister` : le catalogue
	 * déjà sur l'appareil est rendu tel quel.
	 */
	lister(): Promise<readonly Modele[]>
	/**
	 * Le **vivier** des propositions de la saisie assistée : toutes les créations
	 * du catalogue actif qu'un écran a le droit de proposer, dans l'ordre où il
	 * doit les proposer, **sans aucun plafond** (itération 9 : CA-CAT-4, moitié
	 * « saisie assistée »).
	 *
	 * Elle avait une méthode **sœur**, `raccourcisCatalogue`, qui rendait
	 * l'INTERSECTION stricte pour les rangées de pastilles : retirée le
	 * 2026-08-28 avec ces rangées (demande utilisatrice). Il ne reste donc qu'un
	 * canal — `composerCandidats`, **union** ordonnée : les classées d'abord, puis
	 * le reste du catalogue en queue, CA-CAT-4 parlant d'une « création
	 * cataloguée » sans condition de fabrication.
	 *
	 * **Aucun plafond ici**, et c'est le point : le plafond d'affichage
	 * (`LIMITE_PROPOSITIONS`, une par écran) ne s'applique qu'**après** le filtre, donc
	 * dans `resserrerParSaisie`, en un seul site. Tronquer ici laisserait la
	 * frappe chercher dans un vivier déjà amputé, et une création cataloguée
	 * deviendrait introuvable en tapant son nom exact.
	 *
	 * Trois conséquences directes, toutes voulues :
	 *  · un modèle **archivé** en est absent — il a quitté `lister()` (CA-CAT-6) ;
	 *  · un modèle catalogué **jamais fabriqué** y est **présent**, en queue ;
	 *  · un **catalogue vide** ne rend aucun candidat, quel que soit l'historique
	 *    (CA-CAT-4) — l'état que l'écran doit savoir rendre sans se vider.
	 *
	 * **Lecture pure**, hors de la file sérialisante, comme `lister` : aucune
	 * écriture, aucun événement, aucune horloge.
	 * Appelée **une fois au montage** de l'écran ; la frappe ne la rappelle jamais
	 * (KR-038), elle resserre le vivier déjà en mémoire.
	 */
	suggestionsCatalogue(): Promise<readonly string[]>
}

export type DependancesModeleService = {
	readonly persistance: PersistenceService
	readonly maintenant: Horloge
	/**
	 * Le service de séances, réduit aux **seules** lectures dont le catalogue a
	 * besoin : `detailSeance` (itération 2, alimentation par la clôture) et
	 * `referencesClassees` (itération 3, « déjà fabriqué » de CA-CAT-5).
	 *
	 * `Pick` et non `SeanceService` entier : le port dit exactement ce que le
	 * catalogue a le droit de faire d'une séance — la lire. Rien ici ne peut
	 * clôturer, modifier ni supprimer quoi que ce soit côté séances, et le
	 * compilateur le tient sans qu'aucun fichier d'abstraction n'ait à exister.
	 * La flèche `ModeleService → SeanceService` ne s'inverse donc jamais :
	 * `SeanceService` ignore complètement l'existence du catalogue.
	 */
	readonly seances: Pick<SeanceService, 'detailSeance' | 'referencesClassees'>
}

/**
 * Identifiant stable d'un modèle — jamais son nom, qui n'est ni immuable ni
 * porteur d'identité (une correction de casse ne crée pas un autre modèle).
 *
 * Construit sur l'instant injecté (donc lisible et trié chronologiquement) plus
 * un suffixe aléatoire, qui est ce qui garantit l'unicité de deux modèles créés
 * dans la même milliseconde. `crypto.randomUUID` serait plus canonique mais est
 * absent de jsdom : le remplacer par une rustine de test ferait diverger le code
 * testé du code livré, exactement là où on cherche une garantie.
 *
 * Trois lignes recopiées de `seance/bascules.ts::genererId` plutôt qu'une
 * promotion en `brain/utils/` : la promouvoir rouvrirait `SeanceService.ts` et
 * ses quatre fichiers (KR-015) pour une abstraction à deux appelants triviaux,
 * dans le seul lot de l'itération qui touche déjà du code livré
 * (`catalogue-it1.plan.md`, annexe tour 1). Les deux espaces de clés sont
 * séparés : aucune collision n'est possible entre eux.
 */
function genererIdModele(instant: number): string {
	const suffixe = Math.random().toString(36).slice(2, 10)
	return `${instant.toString(36)}-${suffixe}`
}

/**
 * Tout le catalogue, non trié, dans l'ordre d'énumération des clés.
 *
 * Une clé énumérée dont la valeur a disparu entre les deux appels est **ignorée**
 * plutôt que rendue en trou : la liste ne peut rien afficher d'un enregistrement
 * qui n'existe plus, et lever ici ferait échouer l'écran entier sur une course
 * que l'appelant ne peut ni prévoir ni réparer.
 */
async function lireCatalogue(persistance: PersistenceService): Promise<Modele[]> {
	const cles = await persistance.keys(PREFIXE_MODELE)
	const lus = await Promise.all(cles.map((cle) => persistance.get<Modele>(cle)))
	return lus.filter((modele): modele is Modele => modele !== null)
}

export function creerModeleService(deps: DependancesModeleService): ModeleService {
	const { persistance, maintenant, seances } = deps

	/**
	 * File sérialisante des écritures — la section critique du service, même
	 * doctrine que `SeanceService` (KR-003 / KR-009).
	 *
	 * `ecrireAtomiquement` protège l'écriture, pas la **lecture qui la précède**,
	 * et `creer` est un lire-modifier-écrire : deux créations concurrentes du même
	 * nom liraient toutes deux un catalogue sans doublon et écriraient chacune le
	 * leur. L'unicité de CA-CAT-3 tomberait sans qu'aucune exception ne parte.
	 *
	 * Le verrou d'interface (KR-009) ne pourrait pas y suppléer : il ne couvre
	 * qu'un seul point d'entrée, et il y en a **deux** depuis l'itération 2 —
	 * `creer` (saisie manuelle depuis le catalogue) et `enregistrerDepuisCloture`
	 * (clôture d'une séance), qui n'ont ni le même appelant ni le même écran. Les
	 * deux passent par cette file, et par elle seule.
	 */
	let file: Promise<unknown> = Promise.resolve()

	/**
	 * L'amorçage **en vol**, ou `null` tant que personne ne l'a déclenché.
	 *
	 * Mémoïsation : la promesse est posée synchroniquement par
	 * `amorcerDepuisHistorique` et rendue telle quelle à tout appel suivant. Deux
	 * déclenchements rapprochés (double montage `StrictMode`, deux points de
	 * composition) ne produisent donc qu'un seul balayage et qu'une seule
	 * transaction — le marqueur, lu dans la transaction, ne protège que les
	 * lancements *suivants*, pas deux appels du même lancement.
	 *
	 * C'est aussi ce que `lister` attend. La variable n'est jamais remise à `null` :
	 * un amorçage qui a échoué ne se rejoue pas dans la même session, et le
	 * marqueur reste absent pour le lancement suivant.
	 */
	let amorcage: Promise<ResultatAmorcage> | null = null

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
	 * Réactive un modèle archivé **en place** — le geste commun aux deux
	 * producteurs du catalogue (`creer` et `enregistrerDepuisCloture`).
	 *
	 * Écrit un seul enregistrement, sur la seule clé qui le portait déjà :
	 * `archiveLe` retombe à `null`, prix et `prixMajLe` prennent les valeurs de ce
	 * geste-ci, `id`, `creeLe` et `libelle` sont intacts (KR-030/KR-031). Le
	 * libellé n'est **jamais** réécrit, pas même sur une graphie différente :
	 * c'est le seul lien entre les séances déjà closes et cette ligne.
	 *
	 * Appelé **depuis** la section critique, jamais depuis la file : `enSerie`
	 * imbriqué dans `enSerie` s'attendrait lui-même.
	 */
	async function reactiver(archive: Modele, prixUnitaire: number): Promise<Modele> {
		const modele: Modele = {
			...archive,
			prixUnitaire,
			prixMajLe: maintenant(),
			archiveLe: null,
		}
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleModele(modele.id), valeur: modele },
		])
		return modele
	}

	/**
	 * Ce nom a-t-il **déjà été fabriqué** (CA-CAT-5) ?
	 *
	 * La jointure se fait sur `cleReference`, la même normalisation que le
	 * dédoublonnage du catalogue et que le classement des séances — jamais sur une
	 * sous-chaîne de libellé (KR-033, même discipline que KR-012) : « vach » ne
	 * doit pas rendre « vache » fabriquée, ni « vache » rendre « vache2 » telle.
	 *
	 * La règle de fabrication elle-même (quels statuts comptent) vit dans
	 * `brain/seance/referencesClassees.ts` — fonction pure, sondée par le score de
	 * mutation, là où ce service ne peut pas l'être.
	 */
	async function aDejaEteFabrique(modeleLu: Modele): Promise<boolean> {
		const cle = cleReference(modeleLu.libelle)
		const classees = await seances.referencesClassees()
		return classees.some((classee) => classee.cle === cle && classee.fabriquee)
	}

	async function creerImpl(libelle: string, prixUnitaire: number): Promise<ResultatCreation> {
		const libelleRogne = libelle.trim()
		if (libelleRogne === '') {
			throw new Error('ModeleService — un modèle exige un nom de création non vide')
		}
		if (!estMontantExploitable(prixUnitaire)) {
			throw new Error(
				`ModeleService — prix unitaire invalide « ${prixUnitaire} » : un prix est fini et strictement positif (CA-FIN-3)`,
			)
		}

		// Relu DANS la section critique, jamais avant : c'est la précondition du
		// geste, et une précondition lue hors de la file est une précondition
		// périmée.
		const catalogue = await lireCatalogue(persistance)
		const cle = cleReference(libelleRogne)
		const existant = catalogue.find((modele) => cleReference(modele.libelle) === cle)
		if (existant !== undefined && existant.archiveLe !== null) {
			// Homonyme ARCHIVÉ : réactivation en place, jamais un doublon (un seul
			// `cleReference` dans tout le catalogue, archivé ou non). Le prix saisi
			// est le prix qui vaut désormais, donc `prixMajLe` bouge avec lui — la
			// ligne remonte en tête de `lister()`, ce qui est exactement ce que
			// l’artisane vient de faire.
			return { statut: 'reactive', modele: await reactiver(existant, prixUnitaire) }
		}
		if (existant !== undefined) {
			// Refus métier sur un homonyme ACTIF : aucune écriture, aucun identifiant
			// consommé.
			return { statut: 'refuse-nom-existant', modele: existant }
		}

		// UNE seule lecture d'horloge : `creeLe` et `prixMajLe` doivent valoir le
		// même instant, sinon la ligne se rangerait selon une milliseconde que rien
		// n'explique.
		const instant = maintenant()
		const modele: Modele = {
			id: genererIdModele(instant),
			libelle: libelleRogne,
			prixUnitaire,
			prixMajLe: instant,
			creeLe: instant,
			archiveLe: null,
		}

		// Une seule opération, mais toujours par la transaction : un `set` direct
		// ferait de `modele/<id>` une clé écrite par deux chemins différents, et
		// c'est l'unicité de chemin qui rend l'atomicité vérifiable (précédent
		// `creerSansDemarrerImpl`).
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleModele(modele.id), valeur: modele },
		])

		return { statut: 'cree', modele }
	}

	function creer(libelle: string, prixUnitaire: number): Promise<ResultatCreation> {
		return enSerie(() => creerImpl(libelle, prixUnitaire))
	}

	/**
	 * Corps de l'alimentation par la clôture — appelé **par la file**, jamais par
	 * `creer()`.
	 *
	 * `creer` passe elle-même par `enSerie`, et un `enSerie` imbriqué dans un
	 * `enSerie` s'attend lui-même : la file ne rendrait jamais la main. L'interblocage
	 * serait vert au contrôle de types et parfaitement muet à l'exécution — le
	 * catalogue cesserait simplement d'être alimenté, sans une ligne d'erreur. Les
	 * deux chemins d'écriture du catalogue partagent donc la **file**, jamais leur
	 * corps.
	 */
	async function enregistrerDepuisClotureImpl(idSeance: string): Promise<ResultatEnregistrement> {
		// La séance est relue DANS la section critique, comme le catalogue plus bas :
		// les deux sont des préconditions du geste, et une précondition lue hors de
		// la file est une précondition périmée.
		const detail = await seances.detailSeance(idSeance)
		if (detail === null || detail.seance.statut !== 'termine') {
			// Séance inconnue, ou transition qui n'est pas une clôture. Rien à
			// enregistrer, et surtout rien à lever : la clôture, elle, a déjà eu lieu
			// et est déjà persistée.
			return { statut: 'ignore' }
		}

		const libelle = detail.seance.reference.trim()
		const prixUnitaire = detail.seance.prixUnitaire
		if (libelle === '' || !estMontantExploitable(prixUnitaire)) {
			// Défense, pas un chemin d'interface : l'écran de clôture bloque déjà la
			// saisie (CA-FIN-3) et `creerEtDemarrer` refuse une référence vide. Ce qui
			// reste possible, c'est un prix **nul** — que `terminer` accepte et que
			// CA-CAT-2 refuse. Le catalogue n'en veut pas, et le dit par valeur.
			return { statut: 'ignore' }
		}

		const catalogue = await lireCatalogue(persistance)
		const cle = cleReference(libelle)
		const existant = catalogue.find((modele) => cleReference(modele.libelle) === cle)

		if (existant === undefined) {
			// UNE seule lecture d'horloge, même motif que `creerImpl` : `creeLe` et
			// `prixMajLe` doivent valoir le même instant à la création.
			const instant = maintenant()
			const modele: Modele = {
				id: genererIdModele(instant),
				libelle,
				prixUnitaire,
				prixMajLe: instant,
				creeLe: instant,
				archiveLe: null,
			}
			await persistance.ecrireAtomiquement([
				{ operation: 'set', cle: cleModele(modele.id), valeur: modele },
			])
			return { statut: 'cree', modele }
		}

		if (existant.archiveLe !== null) {
			// AVANT la comparaison de prix, et c'est la seule chose qui rende cette
			// branche utile : clôturer « Vache » au même prix qu'une « Vache »
			// archivée retomberait sinon dans `inchange`, sans rien écrire — la
			// création resterait invisible au catalogue, sans erreur nulle part.
			return { statut: 'reactive', modele: await reactiver(existant, prixUnitaire) }
		}

		if (existant.prixUnitaire === prixUnitaire) {
			// AUCUNE écriture : ni la clé, ni `prixMajLe`, ni un identifiant consommé.
			// Le modèle rendu est celui qui occupait déjà le nom, tel quel.
			return { statut: 'inchange', modele: existant }
		}

		const instant = maintenant()
		// Réécriture EN PLACE (KR-031) : même identifiant, même `creeLe`, même
		// libellé (KR-030). Seuls le prix et son horodatage bougent — c'est
		// `prixMajLe`, et pas un tri sur `creeLe`, qui porte le « dernier prix
		// confirmé » de CA-CAT-3.
		const modele: Modele = { ...existant, prixUnitaire, prixMajLe: instant }
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleModele(modele.id), valeur: modele },
		])
		return { statut: 'prix-mis-a-jour', modele }
	}

	function enregistrerDepuisCloture(idSeance: string): Promise<ResultatEnregistrement> {
		return enSerie(() => enregistrerDepuisClotureImpl(idSeance))
	}

	/**
	 * Amorçage unique — le corps vit dans `modele/amorcage.ts`, comme les bascules
	 * de séance vivent dans `seance/bascules.ts` (KR-015 : ce fichier ne grossit
	 * plus d'un contrat majeur).
	 *
	 * `enSerie` **et** mémoïsation, les deux : la file sérialise l'amorçage avec les
	 * clôtures concurrentes (une clôture déjà enfilée passe avant ou après, jamais
	 * pendant), la mémoïsation empêche deux déclenchements du même lancement de
	 * balayer deux fois. La promesse est posée **avant tout `await`** — `enSerie`
	 * rend sa promesse de façon synchrone — donc `lister` la voit même appelée dans
	 * le même tour de boucle.
	 */
	function amorcerDepuisHistorique(): Promise<ResultatAmorcage> {
		if (amorcage === null) {
			amorcage = enSerie(() =>
				amorcerDepuisHistoriqueImpl({
					persistance,
					maintenant,
					seances,
					lireCatalogue: () => lireCatalogue(persistance),
					genererId: genererIdModele,
				}),
			)
		}
		return amorcage
	}

	/**
	 * Corps de l'archivage — appelé **par la file**, comme les deux écritures qui
	 * le précèdent : c'est un lire-modifier-écrire, et deux déclenchements
	 * concurrents liraient tous deux `archiveLe === null`.
	 */
	async function archiverImpl(idModele: string): Promise<Modele> {
		// Relu DANS la section critique : la précondition du geste, pas ce que
		// l'écran croyait savoir quand il a affiché le bouton.
		const existant = await modele(idModele)
		if (existant === null) {
			throw new Error(`ModeleService — archiver : aucun modèle « ${idModele} » au catalogue`)
		}
		if (existant.archiveLe !== null) {
			throw new Error(`ModeleService — archiver : le modèle « ${idModele} » est déjà archivé`)
		}

		const archive: Modele = { ...existant, archiveLe: maintenant() }
		await persistance.ecrireAtomiquement([
			{ operation: 'set', cle: cleModele(archive.id), valeur: archive },
		])
		return archive
	}

	function archiver(idModele: string): Promise<Modele> {
		return enSerie(() => archiverImpl(idModele))
	}

	/**
	 * Corps de la suppression — dans la file, et la garde de fabrication est relue
	 * **dedans** : entre l'ouverture de la fiche et la confirmation, une séance à
	 * ce nom a pu être clôturée. C'est la seule écriture irréversible du service.
	 */
	async function supprimerImpl(idModele: string): Promise<void> {
		const existant = await modele(idModele)
		if (existant === null) {
			throw new Error(`ModeleService — supprimer : aucun modèle « ${idModele} » au catalogue`)
		}
		if (existant.archiveLe !== null) {
			throw new Error(
				`ModeleService — supprimer : le modèle « ${idModele} » est archivé, il ne se supprime pas`,
			)
		}
		if (await aDejaEteFabrique(existant)) {
			throw new Error(
				`ModeleService — supprimer : « ${existant.libelle} » a déjà été fabriquée, seul l'archivage est possible (CA-CAT-5)`,
			)
		}

		await persistance.ecrireAtomiquement([{ operation: 'remove', cle: cleModele(idModele) }])
	}

	function supprimer(idModele: string): Promise<void> {
		return enSerie(() => supprimerImpl(idModele))
	}

	async function modele(id: string): Promise<Modele | null> {
		return await persistance.get<Modele>(cleModele(id))
	}

	// Lecture pure, hors file : elle n'écrit rien, et faire attendre l'ouverture
	// d'une fiche derrière une création en cours n'aurait aucun sens. La course
	// qu'elle ne couvre pas — une clôture entre l'affichage et la confirmation —
	// est fermée par la relecture de `supprimerImpl`, jamais ici.
	async function actionDisponible(idModele: string): Promise<ActionModele> {
		const existant = await modele(idModele)
		if (existant === null || existant.archiveLe !== null) {
			// Identifiant périmé ou modèle déjà archivé : aucune des deux actions.
			// Aucun désarchivage n'est au contrat, et une référence pendante s'expose
			// plutôt que de se réparer en silence.
			return 'aucune'
		}
		return (await aDejaEteFabrique(existant)) ? 'archiver' : 'supprimer'
	}

	async function lister(): Promise<readonly Modele[]> {
		if (amorcage !== null) {
			// Attendue HORS file, et jamais déclenchée ici : cette lecture ne devient
			// pas un écrivain (§ 8 rangée 2). Le rejet est absorbé — un amorçage qui a
			// échoué laisse le catalogue tel qu'il est, il ne fait pas échouer l'écran
			// qui le lit.
			await amorcage.catch(() => undefined)
		}
		const catalogue = await lireCatalogue(persistance)
		// Les archivés sortent de la liste (CA-CAT-6) — et d'elle seule : ils
		// restent lisibles par `modele(id)` et comptés dans les statistiques.
		const actifs = catalogue.filter((modele) => modele.archiveLe === null)
		// L'ordre livré ne dépend JAMAIS de l'ordre d'énumération des clés : il est
		// total, et sa règle vit dans `brain/utils/ordreModeles.ts`, fonction pure
		// sondée par le score de mutation.
		return actifs.sort(comparerModeles)
	}

	/**
	 * Lecture pure, hors file, exactement comme `lister` — dont elle hérite, **par
	 * construction et non par recopie**, le filtre des archivés (CA-CAT-6) et
	 * l'attente de l'amorçage en vol (KR-032).
	 *
	 * Ses deux lectures partent **ensemble** : elles sont indépendantes, aucune ne
	 * conditionne l'autre, et les enchaîner ferait attendre l'écran deux fois pour
	 * rien. Aucune écriture n'est en jeu, donc aucun ordre à tenir.
	 */
	async function suggestionsCatalogue(): Promise<readonly string[]> {
		const [catalogueActif, classees] = await Promise.all([
			lister(),
			seances.referencesClassees(),
		])
		return composerCandidats(catalogueActif, classees)
	}

	return {
		creer,
		enregistrerDepuisCloture,
		amorcerDepuisHistorique,
		archiver,
		supprimer,
		modele,
		actionDisponible,
		lister,
		suggestionsCatalogue,
	}
}
