import type { CreneauService } from '../CreneauService'

/**
 * Bouchon de `CreneauService` — une fabrique, pas un littéral recopié.
 *
 * Même précédent que `modeleServiceFactice.ts`, `seanceServiceFactice.ts` et
 * `persistanceFactice.ts` : un type de service déclaré en objet littéral dans
 * chaque fichier de test casse `tsc --noEmit` partout à la fois dès qu'une méthode
 * entre au contrat — de la chirurgie à plombs. Le contrat n'a qu'un seul point de
 * reprise, ici. C'est aussi ce qui évite que deux lots d'un même essaim écrivent
 * chacun leur doublure du même service, et que la fusion produise deux bouchons
 * divergents.
 *
 * L'**écriture** lève par défaut : un composant qui déclencherait une création, une
 * correction ou une suppression qu'il n'a pas prévue doit rougir en le disant,
 * jamais résoudre en silence. `creer`, `modifier` et `supprimer` sont les trois
 * gestes qui touchent l'appareil.
 *
 * La **lecture** rend la valeur vide de son type : la liste vide pour `lister`,
 * c'est l'état de premier lancement que l'écran « Marchés / Boutiques » doit
 * toujours savoir rendre (CA-LST-6, état vide habité) ; `null` pour `lire`, l'état
 * d'un identifiant qui ne désigne rien (précédent `modeleServiceFactice.modele`).
 * Pas `nonPrevue` : un écran a le droit de lire sans que le test l'ait prévu.
 *
 * **Conséquence à connaître d'avance, et elle n'est pas anodine** : `lire` rendant
 * `null` par défaut, **tout test d'édition doit la surcharger**. Sans surcharge,
 * l'écran d'édition part droit en « introuvable » et sort vers la liste — il rend
 * quelque chose, le test ne rougit pas, et il n'observe pas ce qu'il croit
 * observer.
 *
 * Toutes les méthodes sont `async`, comme l'interface : un bouchon qui rendrait
 * une valeur nue passerait le contrôle de types par chance de structure et
 * divergerait de la production au premier `await`.
 *
 * `supprimer` entre au bouchon à l'itération 3, **le jour où elle entre au
 * contrat** — jamais avant : un bouchon qui devance le contrat fait écrire des
 * tests pour un geste que personne ne déclenche. Elle lève par défaut comme les
 * autres écritures, alors même que le service, lui, résout sur un identifiant
 * inconnu : le service décrit ce que l'appareil doit faire, le bouchon décrit ce
 * que le TEST a prévu — une suppression non prévue par un test est un défaut de
 * test, pas un état légitime de l'appareil.
 */

function nonPrevue(nom: string): () => Promise<never> {
	return async () => {
		throw new Error(
			`creneauServiceFactice — « ${nom} » n'est pas prévue par ce bouchon : surcharge-la dans le test qui l'appelle`,
		)
	}
}

export function creerCreneauServiceFactice(surcharges?: Partial<CreneauService>): CreneauService {
	return {
		creer: nonPrevue('creer'),
		// Écriture elle aussi (itération 2), et la seule qui touche un enregistrement
		// EXISTANT : un écran qui corrigerait un créneau sans que le test l'ait prévu
		// doit rougir en le disant.
		modifier: nonPrevue('modifier'),
		// Écriture, donc levée par défaut — à surcharger dans tout test qui déclenche
		// le dialogue de suppression (itération 3).
		supprimer: nonPrevue('supprimer'),
		lister: async () => [],
		// Lecture : l'état par défaut d'un identifiant est l'absence. À surcharger
		// dans tout test d'édition — sinon l'écran part droit en « introuvable ».
		lire: async () => null,
		...surcharges,
	}
}
