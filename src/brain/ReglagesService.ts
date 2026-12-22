import type { PersistenceService } from './PersistenceService'
import { cleSmicReference } from './persistenceKeys'
import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from './regles'
import { estMontantExploitable } from './utils/montant'
import { smicUtilisable } from './utils/smic'

/**
 * Préférences de l’artisane — source unique de vérité du SMIC horaire de référence
 * auquel la clôture compare la rentabilité d'une séance (CA-SET-1, CA-SET-3).
 *
 * Fichier **neuf**, jamais une méthode de plus sur un service existant (KR-015 :
 * `SeanceService.ts` a franchi 800 lignes une fois, la parade est de ne plus jamais
 * l'agrandir). Il n'importe ni `SeanceService` ni `ModeleService`, et aucun des deux
 * ne l'importe : une préférence n'a rien à faire d'une séance.
 *
 * **Aucune `Horloge`** : rien n'est horodaté ici. **Aucun `EventBus`** : rien n'est
 * émis, et cela n'est pas un oubli — « immédiatement » se lit, pour CA-SET-1, « au
 * prochain calcul », c'est-à-dire au prochain montage de l'écran de clôture (deux
 * écrans ne sont jamais visibles ensemble). Un bus pour un scalaire qu'un seul écran
 * lit au montage serait une souscription sans abonné.
 *
 * **Aucun cache, aucune mémoïsation** : voir `smicReference`.
 */

export type ReglagesService = {
	/**
	 * Le SMIC horaire de référence **en vigueur**, en euros par heure.
	 *
	 * **Sans mémoïsation**, et c'est une décision, pas un oubli. Trois motifs
	 * convergents : aucun cache n'existe ailleurs dans `brain/`, et le premier
	 * créerait une seconde doctrine de fraîcheur de lecture ; un mémo non invalidé
	 * ferait relire éternellement la valeur du premier appel, **vert dans tous les
	 * tests** puisque chacun fabrique un service neuf ; et le coût d'une lecture
	 * IndexedDB par montage d'écran est nul devant celui d'une préférence perdue.
	 * Le garde-fou anti-réintroduction est un test : deux appels sur la **même**
	 * instance, écriture entre les deux.
	 *
	 * **Ne rejette jamais sur une valeur absente ou corrompue** : `null`, `'abc'`,
	 * `0`, `-3`, `NaN` rendent tous le défaut (`smicUtilisable`, KR-045). Un écran
	 * n'a jamais à savoir qu'une donnée d'appareil était illisible pour afficher un
	 * nombre juste. Une panne du moteur de stockage, elle, se propage : c'est une
	 * panne, pas une donnée — et l'appelant (`useSmicReference`) la retombe sur le
	 * défaut plutôt que de rester bloqué.
	 *
	 * La lecture passe par `get<unknown>`, **jamais** `get<number>` : une assertion
	 * de type non vérifiée ferait passer la garde de `smicUtilisable` pour
	 * redondante alors qu'elle est la seule chose qui tienne.
	 */
	smicReference(): Promise<number>
	/**
	 * Écrit le SMIC horaire de référence et rend la valeur écrite.
	 *
	 * **Lève** sur une valeur non exploitable (`0`, négative, non finie —
	 * `estMontantExploitable`, la borne de CA-FIN-3, jamais un `> 0` réécrit ici) et
	 * **n'appelle alors pas `persistance.set`** : rien n'est écrit, la valeur en
	 * vigueur reste intacte (CA-FRM-1). C'est un refus par **exception** et non par
	 * valeur, contrairement à `ModeleService.creer` : l'écran porte son propre
	 * garde-fou de saisie, donc un appel refusé ici est un défaut d'appelant, pas un
	 * état d'interface.
	 *
	 * Une seule clé, un seul `set` : pas d'écriture transactionnelle, il n'y a rien
	 * à tenir ensemble. `ecrireAtomiquement` existe pour les gestes multi-clés
	 * (KR-003), l'employer ici ferait croire à une atomicité qui n'a pas d'objet.
	 *
	 * **Aucune borne haute, basse ni de pas** (KR-044) : la spec produit est muette.
	 */
	definirSmicReference(valeurEurParHeure: number): Promise<number>
}

export type DependancesReglagesService = {
	readonly persistance: PersistenceService
}

export function creerReglagesService({ persistance }: DependancesReglagesService): ReglagesService {
	async function smicReference(): Promise<number> {
		const valeurLue = await persistance.get<unknown>(cleSmicReference())
		// Le défaut est injecté depuis le registre, ici et à un seul endroit : la
		// règle de repli vit dans `smicUtilisable` (pure, sondée), la valeur dans
		// `regles.ts` (épinglée par la table dorée). Ni l'une ni l'autre n'est
		// recopiée dans ce fichier.
		return smicUtilisable(valeurLue, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
	}

	async function definirSmicReference(valeurEurParHeure: number): Promise<number> {
		if (!estMontantExploitable(valeurEurParHeure)) {
			throw new Error(
				`ReglagesService — SMIC de référence invalide « ${valeurEurParHeure} » : un taux horaire est fini et strictement positif (CA-FIN-3)`,
			)
		}
		await persistance.set(cleSmicReference(), valeurEurParHeure)
		return valeurEurParHeure
	}

	return { smicReference, definirSmicReference }
}
