import type { CibleChrono, StatutSeance } from './regles'
import type { JourISO } from './utils/temps'

/**
 * Bus d'événements — messagerie découplée entre features.
 *
 * `AppEvents` est la **liste qui fait foi** : un événement qui n'y figure pas
 * n'existe pas, et le contrôle de types le refuse à l'émission comme à l'écoute.
 * Elle ne porte que les événements réellement émis par le code livré : les trois
 * de la pause (`journee:maj`, `seance:statut-change`, `chrono:arrete`) entrent à
 * l'itération 3, celle qui les émet.
 *
 * Règle d'ordonnancement, non négociable : un événement se déclenche **après**
 * résolution de la persistance, dans l'ordre. Un auditeur qui relit le stockage
 * doit y trouver l'état que l'événement annonce — c'est pourquoi `journee:maj`
 * porte le **cumul** du jour et non le delta qui vient de s'y ajouter.
 *
 * Ordres d'émission arrêtés (raffinage it3, étendus au raffinage it5) — un seul
 * ordre pour toutes les bascules, `journee:maj` → `seance:statut-change` →
 * `chrono:arrete` → `chrono:demarre`, dont chaque geste ne tire que ce qui le
 * concerne :
 *  · pause                          → `journee:maj` → `seance:statut-change` → `chrono:arrete`
 *  · reprise                        → `seance:statut-change` → `chrono:demarre`
 *  · création                       → `seance:creee` → `chrono:demarre`
 *  · démarrer « Autre » (séance active) → `journee:maj` → `seance:statut-change` → `chrono:arrete` → `chrono:demarre`
 *  · démarrer « Autre » (rien d'actif)  → `chrono:demarre`
 *  · arrêter « Autre »              → `chrono:arrete`
 *  · reprise / création absorbant « Autre » → fait de séance → `chrono:arrete` → `chrono:demarre`
 * Les faits de séance passent devant, le fait chronomètre ferme la marche, et
 * `chrono:arrete` précède toujours `chrono:demarre` — l'exclusivité de CA-CHR-6
 * se lit donc telle quelle dans la suite des événements, sans avoir à relire le
 * stockage.
 *
 * L'itération 5 n'ajoute **aucun** événement : « Autre » réutilise
 * `chrono:demarre`/`chrono:arrete` avec `cible: { type: 'autre', … }`. Un
 * `autre:*` dédié n'aurait aucun consommateur, et scinderait en deux listes le
 * fait unique « un chronomètre a changé d'état » — celui-là même dont KR-001 tient
 * l'unicité.
 */
export type AppEvents = {
	/** Une séance vient d'être créée. `instant` est l'horodatage absolu de création. */
	'seance:creee': {
		readonly idSeance: string
		readonly reference: string
		readonly instant: number
	}
	/** Un intervalle de chronomètre vient de s'ouvrir sur `cible`, à l'instant `debut`. */
	'chrono:demarre': { readonly cible: CibleChrono; readonly debut: number }
	/**
	 * L'entrée de `JournéeTravail` d'une séance vient d'être réécrite.
	 * `dureeCumuleeMs` est l'état **après** écriture — le total du jour, jamais
	 * l'intervalle qui vient de s'y verser (celui-là est dans `chrono:arrete`).
	 */
	'journee:maj': {
		readonly idSeance: string
		readonly jour: JourISO
		readonly dureeCumuleeMs: number
	}
	/** Une séance a franchi une transition de la machine à états (spec § 1.3). */
	'seance:statut-change': {
		readonly idSeance: string
		readonly avant: StatutSeance
		readonly apres: StatutSeance
	}
	/**
	 * Un intervalle de chronomètre vient de se refermer. `dureeEcouleeMs` est le
	 * delta de CET intervalle — homonyme volontairement distinct du cumul de
	 * `journee:maj`, deux nombres de sens opposé que les rapports périodiques
	 * liront tous les deux.
	 */
	'chrono:arrete': {
		readonly cible: CibleChrono
		readonly debut: number
		readonly fin: number
		readonly jour: JourISO
		readonly dureeEcouleeMs: number
	}
}

export type NomEvenement = keyof AppEvents

export type Auditeur<N extends NomEvenement> = (charge: AppEvents[N]) => void

export type EventBus = {
	emettre<N extends NomEvenement>(nom: N, charge: AppEvents[N]): void
	/** Rend la fonction de désinscription — à appeler au nettoyage. */
	souscrire<N extends NomEvenement>(nom: N, auditeur: Auditeur<N>): () => void
}

export function creerEventBus(): EventBus {
	const auditeurs = new Map<NomEvenement, Set<Auditeur<never>>>()

	function emettre<N extends NomEvenement>(nom: N, charge: AppEvents[N]): void {
		const inscrits = auditeurs.get(nom)
		if (inscrits === undefined) {
			return
		}
		// Copie avant parcours : un auditeur qui se désinscrit pendant l'émission ne
		// doit pas décaler la liste et faire sauter le suivant.
		for (const auditeur of [...inscrits]) {
			;(auditeur as Auditeur<N>)(charge)
		}
	}

	function souscrire<N extends NomEvenement>(nom: N, auditeur: Auditeur<N>): () => void {
		const inscrits = auditeurs.get(nom) ?? new Set<Auditeur<never>>()
		inscrits.add(auditeur as Auditeur<never>)
		auditeurs.set(nom, inscrits)
		return () => {
			inscrits.delete(auditeur as Auditeur<never>)
		}
	}

	return { emettre, souscrire }
}
