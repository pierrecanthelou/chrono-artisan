import type { EventBus } from '../EventBus'
import type { ModeleService } from '../ModeleService'

/**
 * Câblage de la clôture d'une séance sur le catalogue — la seconde source
 * d'alimentation de CA-CAT-3, et il n'y en a que deux.
 *
 * Fonction de **câblage**, pas de calcul : elle ne décide rien du contenu du
 * catalogue, elle décide **quand** `ModeleService.enregistrerDepuisCloture` est
 * appelée. Toute la règle métier (nom inconnu, prix différent, prix identique)
 * vit dans le service, où elle est testable sans bus.
 *
 * Elle vit ici et pas dans `main.tsx` pour une seule raison, mais elle est
 * décisive : `main.tsx` est de la composition, il n'est couvert par aucun test.
 * Un filtre `apres === 'termine'` écrit là-bas serait un invariant que personne
 * ne vérifie — et une archivage (`termine → archive`) ou une reprise
 * (`pause → demarre`) alimenterait le catalogue sans que rien ne le dise. Pas
 * dans un `useEffect` non plus : `StrictMode` double-monte en développement, et
 * deux souscriptions écriraient deux fois.
 *
 * **`seance:statut-change` est réutilisé tel quel** — aucun événement nouveau
 * n'entre dans `AppEvents`. Un `catalogue:*` dédié n'aurait aucun second
 * consommateur, et scinderait en deux listes le fait unique « une séance a
 * franchi une transition ». La charge ne porte que des statuts : le nom et le
 * prix se relisent dans la séance (`enregistrerDepuisCloture`), ils ne voyagent
 * pas dans l'événement.
 *
 * Rien n'est jamais **levé** depuis le gestionnaire. `EventBus.emettre` appelle
 * ses auditeurs en synchrone, à l'intérieur de la séquence d'émission de
 * `terminerImpl` : une exception qui remonterait ferait sauter les événements
 * suivants (`chrono:arrete`) d'une clôture pourtant déjà persistée. Le traitement
 * est donc **asynchrone et enfilé**, jamais fait dans le corps de l'auditeur.
 */

export type DependancesBranchementCatalogue = {
	readonly bus: EventBus
	/**
	 * Le service de catalogue, réduit au **seul** verbe que ce câblage déclenche.
	 *
	 * `Pick` et non `ModeleService` entier : un câblage qui recevrait `creer` ou
	 * `lister` pourrait s'en servir, et la frontière entre « quand écrire » et
	 * « quoi écrire » se déplacerait ici sans que rien ne l'annonce.
	 */
	readonly modeleService: Pick<ModeleService, 'enregistrerDepuisCloture'>
	/**
	 * Prévenu si l'écriture du catalogue échoue. **Optionnel** : une clôture reste
	 * une clôture même si le catalogue n'a pas suivi, et il n'y a rien à annoncer à
	 * L’artisane à cet instant-là (§ 8, désaccord 5 du plan d'itération). Non fourni,
	 * l'échec est absorbé en silence — jamais relayé à l'appelant, qui est le bus.
	 */
	readonly signalerEchec?: (erreur: unknown) => void
}

export type BranchementCatalogue = {
	/** Désinscrit du bus. Ce qui est déjà enfilé continue jusqu'au bout. */
	readonly arreter: () => void
	/**
	 * Résout quand **toutes les clôtures déjà reçues** ont été traitées — le point
	 * d'observation déterministe du branchement.
	 *
	 * Il existe parce que l'auditeur d'un bus rend `void` : sans lui, un test qui
	 * vérifie l'état du catalogue après `terminer()` serait vert par ordonnancement
	 * de microtâches, pas par correction, et une attente sur horloge murale
	 * scintillerait (docs/WORKFLOW.md § Time and timers in tests). En production,
	 * personne ne l'appelle — c'est le prix, à six lignes, d'un invariant
	 * assertable.
	 *
	 * **Ne rejette jamais**, même quand le traitement a échoué : l'échec part par
	 * `signalerEchec`, et une promesse d'observation qui rejetterait ferait
	 * échouer le test *au point d'observation* plutôt qu'à la panne.
	 */
	readonly enAttente: () => Promise<void>
}

export function brancherCatalogueSurCloture(
	deps: DependancesBranchementCatalogue,
): BranchementCatalogue {
	const { bus, modeleService, signalerEchec } = deps

	/**
	 * File des traitements — même doctrine que la file sérialisante des services
	 * (KR-003 / KR-009), et pour la même raison : `enregistrerDepuisCloture` est un
	 * lire-modifier-écrire du catalogue. Deux clôtures rapprochées au même nom
	 * traitées en parallèle liraient toutes deux un catalogue sans cette ligne et
	 * écriraient chacune la leur.
	 *
	 * La file du service protégerait déjà l'unicité ; celle-ci ajoute l'**ordre** :
	 * sans elle, laquelle des deux clôtures pose le dernier prix dépendrait de
	 * l'ordonnancement des microtâches, alors que CA-CAT-3 dit « le dernier prix
	 * confirmé ».
	 */
	let file: Promise<void> = Promise.resolve()

	async function traiterCloture(idSeance: string): Promise<void> {
		try {
			await modeleService.enregistrerDepuisCloture(idSeance)
		} catch (erreur) {
			// Absorbé, jamais relayé : l'appelant est le bus, et il n'a rien à faire
			// d'une erreur de catalogue. La clôture, elle, est déjà écrite.
			signalerEchec?.(erreur)
		}
	}

	const desinscrire = bus.souscrire('seance:statut-change', (charge) => {
		// LE filtre de cette itération, et il est ici : `pause → demarre`,
		// `demarre → pause` et `termine → archive` passent par le même événement.
		// Seule une clôture alimente le catalogue.
		if (charge.apres !== 'termine') {
			return
		}

		const traitement = file.then(() => traiterCloture(charge.idSeance))
		// La file ne garde jamais un état rejeté — même parade que `enSerie` dans les
		// services. `traiterCloture` avale déjà l'échec du service ; ce qui resterait
		// est un `signalerEchec` qui lèverait lui-même, et une file bloquée en rejet
		// ferait taire **toutes** les clôtures suivantes, en silence.
		file = traitement.then(
			() => undefined,
			() => undefined,
		)
	})

	return {
		arreter: desinscrire,
		// Rend la file telle qu'elle est **à l'appel** : ce qui arriverait après
		// n'est pas ce que l'appelant attend, et une promesse qui se prolongerait
		// indéfiniment ne serait plus un point d'observation.
		enAttente: () => file,
	}
}
