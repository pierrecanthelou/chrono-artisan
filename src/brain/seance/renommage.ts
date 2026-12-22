import { cleSeance } from '../persistenceKeys'
import { RENOMMABLE_PAR_STATUT } from '../regles'
import type { DependancesSeanceService, Seance } from '../SeanceService'

/**
 * Renommage d'une séance non terminée — itération 6 de `cloture` (CA-FIN-10).
 *
 * Fichier neuf plutôt qu'un agrandissement de `bascules.ts`, même parade que
 * `retrait.ts` et `demarrage.ts` avant lui (KR-019) : un contrat qui s'ajoute
 * s'écrit à côté, jamais en poussant le voisin vers le bloqueur de 800 lignes.
 *
 * Ce n'est pas une bascule : aucune transition de la machine à états n'est
 * franchie, aucun intervalle n'est ouvert ni refermé. D'où ce que ce fichier
 * n'importe PAS — ni `franchir`, ni le bus, ni l'horloge : le contrat
 * (`serviceContrat.ts`) interdit d'émettre, de lire le temps et de toucher une clé
 * `chrono/*` ou `journee/*`, et l'absence d'import le rend visible à la lecture.
 *
 * Seule la persistance est extraite de `deps`. L'horloge y est pourtant
 * injectée (KR-002) : la laisser de côté est le contrat, pas un oubli — un
 * renommage pendant que le chronomètre court ne doit rien verser ni rien recaler.
 */
export async function renommerImpl(
	deps: DependancesSeanceService,
	idSeance: string,
	reference: string,
): Promise<void> {
	const { persistance } = deps

	// Refusé AVANT toute lecture (CA-FRM-1) : un nom vide n'a besoin de rien savoir
	// de la séance pour être faux, et une séance sans nom serait indistinguable
	// dans la liste comme dans les moyennes par référence. L'interface a sa propre
	// garde ; celle-ci tient même si un appelant l'oublie.
	const referenceNettoyee = reference.trim()
	if (referenceNettoyee === '') {
		throw new Error('SeanceService — renommer exige un nom non vide')
	}

	// Précondition relue **dans** la section critique (la file de la façade),
	// comme partout ailleurs : un statut lu hors de la file serait périmé.
	const seanceLue = await persistance.get<Seance>(cleSeance(idSeance))
	if (seanceLue === null) {
		throw new Error(`SeanceService — renommer appelée sur une séance inconnue « ${idSeance} »`)
	}
	if (!RENOMMABLE_PAR_STATUT[seanceLue.statut]) {
		// Refus à voix haute, lu dans le registre et jamais recopié ici : renommer
		// une séance close déplacerait ses chiffres d'une création à l'autre et
		// laisserait au catalogue un modèle mal nommé (KR-030 / KR-080).
		throw new Error(
			`SeanceService — renommer refusée, « ${idSeance} » est « ${seanceLue.statut} »`,
		)
	}

	// Une écriture, une opération. Tout le reste de la séance est repris tel quel
	// de la lecture : statut, quantité, prix et date de création ne bougent pas.
	// Aucun cas particulier pour un nom inchangé : l'écriture est idempotente.
	const seanceRenommee: Seance = { ...seanceLue, reference: referenceNettoyee }
	await persistance.ecrireAtomiquement([
		{ operation: 'set', cle: cleSeance(idSeance), valeur: seanceRenommee },
	])
}
