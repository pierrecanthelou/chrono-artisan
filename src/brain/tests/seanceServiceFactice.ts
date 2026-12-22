import type { SeanceService } from '../SeanceService'
import { cleJour } from '../utils/temps'

/**
 * Bouchon de `SeanceService` — une fabrique, pas un littéral recopié.
 *
 * Trois fichiers de test déclaraient jusqu'ici le type `SeanceService` en objet
 * littéral complet (`useSeanceCourante`, `useVivierCatalogue`,
 * `EcranAccueil`) : toute méthode ajoutée au contrat cassait `tsc --noEmit` dans
 * les trois d'un coup — de la chirurgie à plombs (docs/WORKFLOW.md). Le contrat
 * n'a plus qu'un seul point de reprise, ici. Même précédent que
 * `persistanceFactice.ts`.
 *
 * Les **écritures** lèvent par défaut : un test qui déclenche une écriture qu'il
 * n'a pas prévue doit rougir en le disant, jamais résoudre en silence sur `void`.
 * Les **lectures** rendent la valeur vide de leur type — c'est l'état de premier
 * lancement, celui dont un écran doit toujours savoir sortir.
 *
 * Toutes les méthodes sont `async`, comme l'interface — **sauf `maintenant`**,
 * seul membre synchrone du contrat (une lecture d'horloge n'a aucune
 * entrée-sortie, voir son docblock). Ailleurs, un bouchon qui rendrait une
 * valeur nue passerait le contrôle de types par chance de structure et
 * divergerait de la production au premier `await`.
 */

function nonPrevue(nom: string): () => Promise<never> {
	return async () => {
		throw new Error(
			`seanceServiceFactice — « ${nom} » n'est pas prévue par ce bouchon : surcharge-la dans le test qui l'appelle`,
		)
	}
}

export function creerSeanceServiceFactice(surcharges?: Partial<SeanceService>): SeanceService {
	return {
		// Époque Unix, comme `cumulDuJour` ci-dessous et pour la même raison :
		// aucune assertion ne doit dépendre de ce défaut. Tout test qui affiche une
		// durée qui court surcharge cette méthode avec son horloge pilotée.
		maintenant: () => 0,
		creerEtDemarrer: nonPrevue('creerEtDemarrer'),
		creerSansDemarrer: nonPrevue('creerSansDemarrer'),
		demarrer: nonPrevue('demarrer'),
		pauser: nonPrevue('pauser'),
		reprendre: nonPrevue('reprendre'),
		demarrerAutre: nonPrevue('demarrerAutre'),
		arreterAutre: nonPrevue('arreterAutre'),
		terminer: nonPrevue('terminer'),
		modifier: nonPrevue('modifier'),
		renommer: nonPrevue('renommer'),
		archiver: nonPrevue('archiver'),
		supprimer: nonPrevue('supprimer'),
		seance: async () => null,
		// Lecture : l'état de premier lancement d'un détail est l'absence de séance.
		// `null` et non un détail vide — une séance qui n'existe pas n'a pas de
		// journées « à zéro », elle n'a rien du tout, et un écran doit savoir sortir
		// de ce cas-là.
		detailSeance: async () => null,
		// Lecture : l'état de premier lancement d'une liste est la liste vide — pas
		// `null`, pas une erreur. C'est l'état dont l'écran Production doit toujours
		// savoir sortir (CA-LST-6), donc celui qu'un écran monté sans surcharge doit
		// rencontrer par défaut.
		listerSeances: async () => [],
		seanceCourante: async () => null,
		intervalleActif: async () => null,
		referencesFrequentes: async () => [],
		// Lecture : l'état de premier lancement d'un classement est le classement
		// vide — aucune séance sur l'appareil, donc aucune référence fabriquée. Un
		// écran qui en déduit une action (CA-CAT-5) doit rencontrer ce cas-là par
		// défaut, pas une liste posée d'avance.
		referencesClassees: async () => [],
		// Jour **dérivé** de l'époque Unix, jamais une date écrite à la main : aucune
		// assertion ne doit dépendre de ce défaut, et tout test qui affiche la date
		// surcharge cette méthode avec le jour de son horloge pilotée.
		cumulDuJour: async () => ({
			jour: cleJour(0),
			totalMs: 0,
			// Ni ajustement, ni « Autre » en cours : l'état de premier lancement d'une
			// journée. C'est celui dont l'Accueil doit toujours savoir sortir, donc
			// celui qu'un écran monté sans surcharge doit rencontrer.
			autreImposeMs: null,
			autreEnCours: false,
		}),
		// Écriture : lève par défaut, comme les douze autres — un test qui ajuste une
		// journée sans l'avoir prévu doit rougir en le disant.
		ajusterAutreDuJour: nonPrevue('ajusterAutreDuJour'),
		// Lecture : l'état de premier lancement de la liste des journées est la liste
		// vide — aucune journée sur l'appareil. C'est l'état vide que l'écran
		// « Temps « Autre » » doit toujours savoir rendre.
		listerJourneesAutre: async () => [],
		// Lecture : l'état de premier lancement d'une période est la période **vide**
		// — aucun jour porteur de temps, pas une semaine de sept journées à zéro.
		// C'est l'état dont l'écran Statistiques doit toujours savoir sortir, donc
		// celui qu'un écran monté sans surcharge doit rencontrer. `instant` reprend
		// l'époque Unix de `maintenant` ci-dessus, jamais une date écrite à la main :
		// aucune assertion ne doit dépendre de ce défaut.
		sourcesPeriode: async () => ({ instant: 0, jours: [] }),
		// Lecture : l'état de premier lancement des moyennes est la liste **vide** —
		// aucune séance close sur l'appareil, donc aucune référence à moyenner. C'est
		// l'état dont l'onglet Moyennes doit toujours savoir sortir, donc celui qu'un
		// écran monté sans surcharge doit rencontrer.
		moyennesParReference: async () => [],
		...surcharges,
	}
}
