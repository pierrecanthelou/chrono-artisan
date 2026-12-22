import type { ReglagesService } from '../ReglagesService'
import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'

/**
 * Bouchon de `ReglagesService` — une fabrique, pas un littéral recopié.
 *
 * Même précédent que `seanceServiceFactice.ts`, `modeleServiceFactice.ts` et
 * `persistanceFactice.ts` : un type de service déclaré en objet littéral dans chaque
 * fichier de test casse `tsc --noEmit` partout à la fois dès qu'une méthode entre au
 * contrat — de la chirurgie à plombs. Le contrat n'a qu'un seul point de reprise,
 * ici.
 *
 * L'**écriture** lève par défaut : un test qui déclenche un enregistrement de
 * préférence qu'il n'a pas prévu doit rougir en le disant, jamais résoudre en
 * silence. La **lecture** rend le SMIC de référence par défaut du produit — l'état
 * de premier lancement, celui d'un appareil qui n'a jamais rien réglé.
 *
 * La valeur du défaut est **importée du registre**, jamais recopiée : c'est ce qui
 * garantit qu'un écran monté sur ce bouchon voit exactement ce que voit un appareil
 * neuf, et qu'aucune assertion existante de `cloture` ne bouge quand la prop entre à
 * son montage.
 *
 * Toutes les méthodes sont `async`, comme l'interface : un bouchon qui rendrait une
 * valeur nue passerait le contrôle de types par chance de structure et divergerait de
 * la production au premier `await`.
 */

function nonPrevue(nom: string): () => Promise<never> {
	return async () => {
		throw new Error(
			`reglagesServiceFactice — « ${nom} » n'est pas prévue par ce bouchon : surcharge-la dans le test qui l'appelle`,
		)
	}
}

export function creerReglagesServiceFactice(
	surcharges?: Partial<ReglagesService>,
): ReglagesService {
	return {
		// Lecture : le SMIC en vigueur d'un appareil neuf est le défaut du registre.
		// Un test qui règle une autre valeur la surcharge explicitement — jamais un
		// nombre posé d'avance ici, qui ferait mentir toutes les assertions de taux.
		smicReference: async () => SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
		// Écriture : elle lève, comme partout ailleurs. Un écran qui persisterait une
		// préférence sans que le test l'ait prévu doit rougir en le disant.
		definirSmicReference: nonPrevue('definirSmicReference'),
		...surcharges,
	}
}
