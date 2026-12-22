import type { ModeleService } from '../ModeleService'

/**
 * Bouchon de `ModeleService` — une fabrique, pas un littéral recopié.
 *
 * Même précédent que `seanceServiceFactice.ts` et `persistanceFactice.ts` : un
 * type de service déclaré en objet littéral dans chaque fichier de test casse
 * `tsc --noEmit` partout à la fois dès qu'une méthode entre au contrat — de la
 * chirurgie à plombs. Le contrat n'a qu'un seul point de reprise, ici.
 *
 * L'**écriture** lève par défaut : un test qui déclenche une création qu'il n'a
 * pas prévue doit rougir en le disant, jamais résoudre en silence. Les
 * **lectures** rendent la valeur vide de leur type — c'est l'état de premier
 * lancement, celui dont l'écran Catalogue doit toujours savoir sortir
 * (CA-CAT-1).
 *
 * Toutes les méthodes sont `async`, comme l'interface : un bouchon qui rendrait
 * une valeur nue passerait le contrôle de types par chance de structure et
 * divergerait de la production au premier `await`.
 */

function nonPrevue(nom: string): () => Promise<never> {
	return async () => {
		throw new Error(
			`modeleServiceFactice — « ${nom} » n'est pas prévue par ce bouchon : surcharge-la dans le test qui l'appelle`,
		)
	}
}

export function creerModeleServiceFactice(surcharges?: Partial<ModeleService>): ModeleService {
	return {
		creer: nonPrevue('creer'),
		// Écriture elle aussi (itération 2) : un composant qui la déclencherait sans
		// l'avoir prévue doit rougir. Aucun écran ne l'appelle — c'est
		// `brancherCatalogueSurCloture` qui la déclenche, depuis le bus.
		enregistrerDepuisCloture: nonPrevue('enregistrerDepuisCloture'),
		// Écriture elle aussi (itération 4), et son seul appelant de production est
		// `main.tsx` : aucun écran ne la déclenche. Un composant qui l'appellerait
		// doit rougir en le disant — l'amorçage n'écrit qu'une fois dans la vie de
		// l'appareil, le déclencher depuis un écran serait un défaut invisible.
		amorcerDepuisHistorique: nonPrevue('amorcerDepuisHistorique'),
		// Écritures de l'itération 3 : elles lèvent comme les deux précédentes. Un
		// écran qui archiverait ou supprimerait sans l'avoir prévu doit rougir en le
		// disant — c'est la seule opération irréversible du catalogue.
		archiver: nonPrevue('archiver'),
		supprimer: nonPrevue('supprimer'),
		// Lecture : l'état de premier lancement d'un modèle est son absence. `null`
		// et non un modèle vide — un modèle qui n'existe pas n'a pas un prix « à
		// zéro », il n'a rien du tout, et zéro est justement le prix que CA-FIN-3
		// refuse.
		modele: async () => null,
		// Lecture : le défaut est l'absence d'action, celui d'un identifiant qui ne
		// désigne rien (le `modele` par défaut est `null`). Un écran monté sans
		// surcharge ne doit jamais offrir un bouton de retrait par accident —
		// c'est l'affordance sans action de BUG-047.
		actionDisponible: async () => 'aucune',
		// Lecture : l'état de premier lancement d'une liste est la liste vide — pas
		// `null`, pas une erreur. C'est l'état vide de CA-CAT-1, celui qu'un écran
		// monté sans surcharge doit rencontrer par défaut.
		lister: async () => [],
		// Lecture : l'état de premier lancement du vivier de la saisie assistée est
		// le vivier vide — un catalogue vide ne propose rien (CA-CAT-4), et c'est
		// l'état que les deux écrans de saisie doivent savoir rendre sans se vider
		// (champ librement validable, menu fermé). Pas `nonPrevue` : un écran a le
		// droit de la demander sans que le test l'ait prévue, comme `lister`.
		// `raccourcisCatalogue` est partie le 2026-08-28 avec les rangées de
		// pastilles.
		suggestionsCatalogue: async () => [],
		...surcharges,
	}
}
