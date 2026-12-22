import { useRef, useState } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'

/**
 * État et handlers du renommage en place de l'en-tête (cloture-it6.plan.md §3,
 * CA-FIN-10) : édition, saisie, tentative, dialogue de confirmation, verrou
 * KR-009. `EnTeteSeance.tsx` garde le rendu.
 *
 * Garde CA-FRM-1 : le nom vide après `trim` est refusé ici (`manque`), en plus
 * de la garde du service — l'UI ne s'en remet pas à un rejet. Nom inchangé
 * (trim égal au nom actuel) : l'édition se ferme sans dialogue ni appel.
 *
 * Séquence de confirmation (KR-009, KR-024) : verrou posé AVANT tout `await` →
 * `renommer` → `onRenommee` (relecture) → fermeture. Sur rejet : dialogue
 * fermé, édition ouverte, saisie intacte, verrou relâché, relecture quand même
 * (la séance a pu changer de statut entre l'ouverture et la validation).
 */

/** Même texte que `FormulaireCreation` (CA-FRM-1) — un seul libellé de garde pour « nom de création ». */
const GARDE_NOM_VIDE = 'Choisis un nom de création'

export type ResultatUseRenommerSeance = {
	readonly enEdition: boolean
	readonly saisie: string
	/** `null` ⇒ prêt. Sinon, le libellé exact du manque (CA-FRM-1). */
	readonly manque: string | null
	readonly champEnErreur: boolean
	readonly dialogueOuvert: boolean
	/** Nom trimé qui sera écrit — celui que le dialogue cite. */
	readonly nouveauNom: string
	readonly handleOuvrir: () => void
	readonly handleSaisie: (saisie: string) => void
	readonly handleAnnulerEdition: () => void
	readonly handleDeclencher: () => void
	readonly handleTentativeBloquee: () => void
	readonly handleValiderEntree: () => void
	readonly handleConfirmerDialogue: () => void
	readonly handleAnnulerDialogue: () => void
}

export function useRenommerSeance(
	seanceService: SeanceService,
	idSeance: string,
	reference: string,
	onRenommee: () => Promise<void>,
): ResultatUseRenommerSeance {
	const [enEdition, setEnEdition] = useState(false)
	const [saisie, setSaisie] = useState(reference)
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	const [dialogueOuvert, setDialogueOuvert] = useState(false)
	// Verrou anti-double-soumission (KR-009) : `useRef`, posé avant l'`await`.
	const soumissionEnCoursRef = useRef(false)

	const nouveauNom = saisie.trim()
	const manque = nouveauNom === '' ? GARDE_NOM_VIDE : null
	const champEnErreur = tentativeEffectuee && manque !== null

	function handleOuvrir(): void {
		setSaisie(reference)
		setTentativeEffectuee(false)
		setEnEdition(true)
	}

	function handleSaisie(valeur: string): void {
		setSaisie(valeur)
	}

	function handleAnnulerEdition(): void {
		if (soumissionEnCoursRef.current) {
			return
		}
		setDialogueOuvert(false)
		setEnEdition(false)
	}

	function handleDeclencher(): void {
		if (nouveauNom === reference) {
			setEnEdition(false)
			return
		}
		setDialogueOuvert(true)
	}

	function handleTentativeBloquee(): void {
		setTentativeEffectuee(true)
	}

	function handleValiderEntree(): void {
		if (manque !== null) {
			handleTentativeBloquee()
			return
		}
		handleDeclencher()
	}

	async function soumettre(): Promise<void> {
		if (manque !== null || soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		let ecrit = false
		try {
			try {
				await seanceService.renommer(idSeance, nouveauNom)
				ecrit = true
			} catch {
				// Écriture atomique : un rejet ne laisse rien à moitié posé. Aucun
				// message (convention `useFormulaireSeance`) ; la relecture ci-dessous
				// montre l'état réel.
			}
			try {
				await onRenommee()
			} catch {
				// Une relecture qui échoue ne défait pas l'écriture ; rien à montrer.
			}
			setDialogueOuvert(false)
			if (ecrit) {
				setEnEdition(false)
			}
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleConfirmerDialogue(): void {
		void soumettre()
	}

	function handleAnnulerDialogue(): void {
		// Une confirmation en vol aboutira quoi qu'il arrive (écriture atomique) :
		// un geste d'annulation qui n'annule rien ne doit pas prétendre l'avoir fait.
		if (soumissionEnCoursRef.current) {
			return
		}
		setDialogueOuvert(false)
	}

	return {
		enEdition,
		saisie,
		manque,
		champEnErreur,
		dialogueOuvert,
		nouveauNom,
		handleOuvrir,
		handleSaisie,
		handleAnnulerEdition,
		handleDeclencher,
		handleTentativeBloquee,
		handleValiderEntree,
		handleConfirmerDialogue,
		handleAnnulerDialogue,
	}
}
