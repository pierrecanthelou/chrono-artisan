import type { VacancesService } from '../VacancesService'

/**
 * Bouchon de `VacancesService` — une fabrique, pas un littéral recopié.
 *
 * Même précédent que `modeleServiceFactice.ts`, `creneauServiceFactice.ts`,
 * `seanceServiceFactice.ts` et `persistanceFactice.ts` : un type de service
 * déclaré en objet littéral dans chaque fichier de test casse `tsc --noEmit`
 * partout à la fois dès qu'une méthode entre au contrat — de la chirurgie à
 * plombs, et le TS2322 tombe **hors** du lot qui a élargi l'interface (KR-068).
 * Le contrat n'a qu'un seul point de reprise, ici.
 *
 * Il naît au **deuxième appelant** du service, comme la parade de KR-068 le
 * demande : `statistiques` lit désormais les périodes de fermeture à côté de
 * `vacances`, qui les écrit.
 *
 * **Les trois fabriques locales de `src/features/vacances/tests/` restent en
 * place** (`EcranVacances.test.tsx`, `EcranPeriodeVacances.test.tsx`,
 * `DialogueSuppressionPeriode.test.tsx`) : elles ne sont dans aucun lot de
 * l'itération 6, et les réécrire depuis ce lot-ci serait une modification hors
 * périmètre. Leur migration se fera dans un lot qui les nomme — et il faudra alors
 * savoir que **ce bouchon-ci ne lève pas sur `lire`** (voir plus bas), là où les
 * trois locales lèvent.
 *
 * L'**écriture** lève par défaut : un composant qui déclencherait une création,
 * une correction ou une suppression qu'il n'a pas prévue doit rougir en le disant,
 * jamais résoudre en silence. `supprimer` lève ici alors même que le service, lui,
 * résout sur un identifiant inconnu : le service décrit ce que l'appareil doit
 * faire, le bouchon décrit ce que le TEST a prévu.
 *
 * La **lecture** rend la valeur vide de son type : la liste vide pour `lister` —
 * l'état de premier lancement, celui où aucune période n'a jamais été saisie, et
 * celui qu'un écran de statistiques doit savoir rendre sans chiffre inventé ;
 * `null` pour `lire`, l'état d'un identifiant qui ne désigne rien (précédent
 * `creneauServiceFactice.lire`). Pas de levée : un écran a le droit de lire sans
 * que le test l'ait prévu.
 *
 * **Conséquence à connaître d'avance** : `lire` rendant `null` par défaut, tout
 * test d'édition doit la surcharger — sans surcharge, un écran de fiche part droit
 * en « introuvable » et sort vers la liste ; il rend quelque chose, le test ne
 * rougit pas, et il n'observe pas ce qu'il croit observer.
 *
 * Toutes les méthodes sont `async`, comme l'interface : un bouchon qui rendrait
 * une valeur nue passerait le contrôle de types par chance de structure et
 * divergerait de la production au premier `await`.
 */

function nonPrevue(nom: string): () => Promise<never> {
	return async () => {
		throw new Error(
			`vacancesServiceFactice — « ${nom} » n'est pas prévue par ce bouchon : surcharge-la dans le test qui l'appelle`,
		)
	}
}

export function creerVacancesServiceFactice(
	surcharges?: Partial<VacancesService>,
): VacancesService {
	return {
		creer: nonPrevue('creer'),
		// Écriture sur un enregistrement EXISTANT : un écran qui corrigerait une
		// période sans que le test l'ait prévu doit rougir en le disant.
		modifier: nonPrevue('modifier'),
		// Écriture, donc levée par défaut — à surcharger dans tout test qui déclenche
		// le dialogue de suppression.
		supprimer: nonPrevue('supprimer'),
		// Lecture : l'état de premier lancement d'une liste est la liste vide — pas
		// `null`, pas une erreur. C'est l'état qu'un écran monté sans surcharge doit
		// rencontrer par défaut, et celui sur lequel le compte de jours de fermeture
		// vaut zéro, jamais rien.
		lister: async () => [],
		// Lecture : l'état par défaut d'un identifiant est l'absence. À surcharger
		// dans tout test de fiche — sinon l'écran part droit en « introuvable ».
		lire: async () => null,
		...surcharges,
	}
}
