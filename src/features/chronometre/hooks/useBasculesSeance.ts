import { useRef, useState } from 'react'

import type { StatutSeance } from '../../../brain/regles'
import type { SeanceService } from '../../../brain/SeanceService'

/**
 * Bascules de la séance courante (pause/reprendre) et de « Autre »
 * (démarrer/arrêter) — extrait d'`EcranAccueil.tsx` (KR-019, comportement nul,
 * .claude/raffinage/autocompletion-reference-it1.plan.md §5 lot B geste 1).
 *
 * Mêmes états, mêmes ordres d'appel, mêmes `catch` que l'implémentation
 * précédente, inline dans `EcranAccueil` : `enAttenteBascule` et
 * `messageEchecBascule` restent les deux seuls états rendus par l'appelant,
 * `autreEnAttenteRef` reste un `useRef` (KR-009 — retour visuel immédiat,
 * jamais une garantie d'intégrité, déjà tenue côté service par la file
 * sérialisante interne).
 *
 * `rafraichir` (celui d'`useSeanceCourante`) reste la seule source de vérité
 * relue après chaque écriture : ce hook ne reconstruit jamais l'état de la
 * séance localement.
 *
 * `basculer` (it12, zone d'action divisée) — la cible n'est plus forcément la
 * séance courante : `CarteSeanceActive` peut demander la reprise d'un occupant
 * quelconque de la zone (1 à 3 séances `demarre`/`pause`). `CibleBasculeSeance`
 * ne porte que `id`/`statut`, exactement ce que lit `basculerSeance` — une
 * `SeanceCourante` reste structurellement assignable, aucun appelant existant ne
 * change. Le corps ne change pas : `pauser` si `demarre`, `reprendre` sinon,
 * `reprendre` absorbant déjà l'intervalle actif quel qu'il soit, en une
 * transaction (.claude/raffinage/chronometre-it12.plan.md §5 lot 1).
 */

export type CibleBasculeSeance = {
	readonly id: string
	readonly statut: StatutSeance
}

// Réemploi verbatim du texte `echec_creation` arrêté à l'it2 (même nature
// d'échec : écriture atomique ratée) — chronometre-it3.plan.md §3. Sert aussi
// aux échecs de `demarrerAutre`/`arreterAutre`/`reprendre` pendant `attenteAutre`
// (chronometre-it5.plan.md §3 — même texte, même slot, sous la carte).
const ECHEC_BASCULE = "Échec de l'enregistrement. Réessaie."

export function useBasculesSeance(
	seanceService: SeanceService,
	autreEnCours: boolean,
	rafraichir: () => Promise<void>,
): {
	readonly enAttenteBascule: boolean
	readonly messageEchecBascule: string | null
	effacerEchec(): void
	basculer(cible: CibleBasculeSeance | null): void
	basculerAutre(): void
} {
	// Garde de présentation de la bascule pauser()/reprendre() (KR-009, côté UI) —
	// pas pour éviter un doublon de données (déjà garanti par la file sérialisante
	// interne de SeanceService), mais pour éviter un second appel inutile et
	// donner un retour visuel immédiat, même motif que le verrou anti-double-
	// soumission de la création.
	const [enAttenteBascule, setEnAttenteBascule] = useState(false)
	const [messageEchecBascule, setMessageEchecBascule] = useState<string | null>(null)

	async function basculerSeance(cible: CibleBasculeSeance): Promise<void> {
		if (cible.statut !== 'demarre' && cible.statut !== 'pause') {
			return
		}
		setEnAttenteBascule(true)
		setMessageEchecBascule(null)
		try {
			if (cible.statut === 'demarre') {
				await seanceService.pauser(cible.id)
			} else {
				// Reprend la séance — qu'elle ait été mise en pause à la main ou par
				// `demarrerAutre()` (état `attenteAutre`) : dans les deux cas
				// `seanceService.reprendre` absorbe un « Autre » actif s'il y en a un,
				// en une seule transaction (it5, KR-001). Aucune garde
				// supplémentaire ici : jamais bloqué (contrat de design §3).
				await seanceService.reprendre(cible.id)
			}
			// Relit la persistance : SeanceService reste la seule source de vérité
			// du statut et de l'intervalle après la bascule.
			await rafraichir()
		} catch {
			// L'écriture est atomique (ecrireAtomiquement) : un rejet ne laisse
			// aucun temps perdu ni doublé (KR-003). Le message s'affiche sous la
			// carte, jamais dans le bouton — la carte entière étant l'élément
			// interactif, un role="alert" imbriqué concurrencerait focus/activation.
			setMessageEchecBascule(ECHEC_BASCULE)
		} finally {
			setEnAttenteBascule(false)
		}
	}

	function basculer(cible: CibleBasculeSeance | null): void {
		if (cible === null || enAttenteBascule) {
			return
		}
		basculerSeance(cible).catch(() => {
			// basculerSeance ne rejette jamais (rattrapé en interne) : filet de
			// sécurité pour ne jamais laisser une rejection non gérée.
		})
	}

	// Verrou anti-double-tap de la bascule « Autre » (KR-009 étendu, it5) — même
	// motif que le verrou de création : `demarrerAutre`/`arreterAutre` sont
	// no-op idempotents côté service (rien n'y dépend de ce verrou pour
	// l'intégrité des données), il reste ici pour le retour visuel immédiat et
	// pour éviter un second appel réseau inutile.
	const autreEnAttenteRef = useRef(false)

	async function basculerAutreInterne(): Promise<void> {
		if (autreEnAttenteRef.current) {
			return
		}
		autreEnAttenteRef.current = true
		setMessageEchecBascule(null)
		try {
			if (autreEnCours) {
				await seanceService.arreterAutre()
			} else {
				await seanceService.demarrerAutre()
			}
			await rafraichir()
		} catch {
			// Branche B (carte visible, `attenteAutre`) : affichage sous la carte via
			// le message d'échec de bascule déjà en place (contrat de design §3).
			// Branche A n'a aucun slot d'erreur dédié — même arbitrage que
			// `handleSoumission` (it3) : rejet rattrapé ici, état intact (écriture
			// atomique, tout ou rien), rien n'est jeté sur le test-runner.
			setMessageEchecBascule(ECHEC_BASCULE)
		} finally {
			autreEnAttenteRef.current = false
		}
	}

	function basculerAutre(): void {
		basculerAutreInterne().catch(() => {
			// basculerAutreInterne ne rejette jamais (rattrapé en interne) : filet
			// de sécurité pour ne jamais laisser une rejection non gérée.
		})
	}

	function effacerEchec(): void {
		setMessageEchecBascule(null)
	}

	return { enAttenteBascule, messageEchecBascule, effacerEchec, basculer, basculerAutre }
}
