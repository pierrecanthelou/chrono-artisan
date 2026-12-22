import type { DependancesModeleService, Modele, ResultatAmorcage } from '../ModeleService'
import { cleAmorcageCatalogue, cleModele } from '../persistenceKeys'
import type { OperationAtomique } from '../PersistenceService'
import { cleReference } from '../utils/frequences'

/**
 * Amorçage du catalogue depuis l'historique de séances — **une fois, jamais
 * deux** (itération 4 de `catalogue`, KR-032/KR-040).
 *
 * Pourquoi il existe : CA-CAT-4 lu strictement (« catalogue vide → aucun
 * raccourci ») ferait disparaître, chez une utilisatrice à l'historique déjà
 * riche, les raccourcis CA-CHR-4 qu'elle utilise depuis le premier jour. Les
 * séances closes de l'appareil sont ses **données réelles**, pas un jeu
 * d'exemple : les projeter une fois au catalogue ne viole pas CA-CAT-1
 * (`specification.json`, resolved_decisions « Cadrage, tour 2-3 »).
 *
 * Fichier neuf, patron de `seance/bascules.ts` : un corps `…Impl` qui reçoit ses
 * dépendances en paramètre, appelé **par la file** du service, jamais par un
 * verbe public de ce même service. Deux raisons, et la seconde est la plus dure :
 *  · `enSerie` imbriqué dans `enSerie` s'attend lui-même — l'interblocage serait
 *    vert au contrôle de types et parfaitement muet à l'exécution ;
 *  · passer par `creer()`/`enregistrerDepuisCloture()` **réactiverait** un
 *    homonyme archivé (les deux verbes le font, et c'est leur contrat depuis
 *    l'itération 3) : un archivage décidé par l’artisane serait annulé en silence par
 *    un simple redémarrage. C'est KR-040, et c'est pourquoi l'écriture est ici et
 *    pas là-bas.
 *
 * Ce fichier **orchestre**, il ne calcule rien : la seule valeur métier de
 * l'amorçage — quel prix porte la ligne créée — vit dans
 * `seance/referencesClassees.ts::prixDerniereClose`, fonction pure déjà sondée par
 * le score de mutation. C'est ce qui garde ce fichier-ci **hors** du périmètre
 * (`stryker.config.json`, plan `catalogue-it4.plan.md` § 8 rangée 5) : il fait de
 * l'I/O, aucune arithmétique, et un mutant sur son code d'écriture produirait un
 * `RuntimeError` sans rien prouver.
 *
 * L'horloge est **injectée** (KR-002) et lue **une seule fois** par appel.
 */

/**
 * Le marqueur écrit à la fin d'un amorçage — sa **présence** est tout ce qui
 * compte, son contenu n'est que de la traçabilité.
 *
 * `faitLe` est l'instant injecté de l'amorçage, `modelesCrees` le nombre de
 * lignes nées de ce geste — `0` compris, et c'est un cas normal : un appareil
 * sans aucune séance close exploitable est amorcé, il l'est simplement à vide.
 * Personne ne lit ces deux champs pour décider quoi que ce soit ; les lire pour
 * décider ferait dépendre l'idempotence d'un nombre plutôt que d'un fait.
 */
export type MarqueurAmorcage = {
	readonly faitLe: number
	readonly modelesCrees: number
}

/**
 * Corps de l'amorçage — appelé **par la file** du `ModeleService`, une seule fois
 * par lancement (la promesse est mémoïsée par son appelant).
 *
 * L'ordre des quatre temps n'est pas négociable :
 *  1. le **marqueur d'abord**, avant tout balayage : présent, on rend
 *     `{ statut: 'deja-amorce' }` sans avoir lu une seule séance. C'est ce qui
 *     empêche un second passage de ressusciter une ligne que l’artisane a depuis
 *     archivée — ou supprimée, si la séance qui la fabriquait a elle-même été
 *     supprimée côté `production` (KR-040) ;
 *  2. l'historique **et** le catalogue existant, lus ensuite : toute
 *     `cleReference` déjà présente — **active ou archivée** — est écartée. Le
 *     catalogue n'est jamais réécrit par l'amorçage, pas même son prix ;
 *  3. **une seule** lecture d'horloge : `creeLe` et `prixMajLe` valent le même
 *     instant sur toutes les lignes du geste. Le `creeeLe` d'une séance ne devient
 *     jamais le `prixMajLe` d'un modèle (KR-031) — l'ordre du catalogue dirait
 *     alors « dernier prix confirmé » sur une date de création de séance ;
 *  4. **une seule** `ecrireAtomiquement` : les N créations et le marqueur
 *     réussissent ou échouent ensemble. Un marqueur posé sans les lignes
 *     condamnerait le catalogue à rester vide pour toujours ; des lignes posées
 *     sans marqueur les feraient renaître à chaque lancement. Le marqueur est
 *     écrit **y compris quand N = 0** : c'est le seul moyen qu'un appareil sans
 *     historique exploitable ne rebalaye pas ses séances à chaque ouverture.
 */
export async function amorcerDepuisHistoriqueImpl(
	deps: DependancesModeleService & {
		readonly lireCatalogue: () => Promise<readonly Modele[]>
		readonly genererId: (instant: number) => string
	},
): Promise<ResultatAmorcage> {
	const { persistance, maintenant, seances, lireCatalogue, genererId } = deps

	const marqueur = await persistance.get<MarqueurAmorcage>(cleAmorcageCatalogue())
	if (marqueur !== null) {
		// Rien n'est lu, rien n'est écrit, rien n'est décidé : l'amorçage a déjà eu
		// lieu, et il n'a lieu qu'une fois dans la vie de l'appareil.
		return { statut: 'deja-amorce' }
	}

	const classees = await seances.referencesClassees()
	const catalogue = await lireCatalogue()
	// Les archivés comptent dans cet ensemble, exactement comme les actifs : le
	// registre porte un seul `cleReference`, archivé ou non (CA-CAT-3/CA-CAT-6), et
	// c'est ici que se ferme KR-040.
	const dejaAuCatalogue = new Set(catalogue.map((modele) => cleReference(modele.libelle)))

	const instant = maintenant()
	const crees: Modele[] = []
	for (const classee of classees) {
		if (classee.prixDerniereClose === null) {
			// Aucune séance close à prix exploitable sous ce nom : une référence connue
			// des raccourcis, mais rien à inscrire au catalogue (CA-FIN-3).
			continue
		}
		if (classee.libelle === '') {
			// Même garde que creerImpl/enregistrerDepuisClotureImpl : jamais atteignable
			// par l'interface (creerEtDemarrer/creerSansDemarrer refusent une référence
			// vide), mais un enregistrement restauré peut en porter une malgré tout.
			continue
		}
		if (dejaAuCatalogue.has(classee.cle)) {
			continue
		}
		crees.push({
			id: genererId(instant),
			// La graphie de la séance dominante du groupe, déjà rognée par
			// `classerReferences` : la ligne de catalogue et le raccourci CA-CHR-4
			// affichent le même nom, sinon l’artisane verrait deux orthographes de sa
			// propre création.
			libelle: classee.libelle,
			prixUnitaire: classee.prixDerniereClose,
			prixMajLe: instant,
			creeLe: instant,
			archiveLe: null,
		})
	}

	const operations: readonly OperationAtomique[] = [
		...crees.map((modele): OperationAtomique => ({
			operation: 'set',
			cle: cleModele(modele.id),
			valeur: modele,
		})),
		{
			operation: 'set',
			cle: cleAmorcageCatalogue(),
			valeur: { faitLe: instant, modelesCrees: crees.length } satisfies MarqueurAmorcage,
		},
	]
	await persistance.ecrireAtomiquement(operations)

	return { statut: 'amorce', crees }
}
