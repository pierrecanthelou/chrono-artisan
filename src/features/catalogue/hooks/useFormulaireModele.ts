import { useRef, useState } from 'react'

import type { ModeleService } from '../../../brain/ModeleService'
import { analyserMontant, estMontantExploitable } from '../../../brain/utils/montant'

/**
 * État et handlers du formulaire de création de `EcranModele.tsx` — extraction
 * dès la naissance du composant (KR-019 : garde l'écran sous 400 lignes,
 * plutôt que d'attendre le seuil comme `cloture` l'a fait).
 *
 * `manque` calculé EN LIGNE (jamais un `useEffect` de dérivation), priorité
 * figée par `catalogue-it1.plan.md` §3 (« nomme le premier manque ») :
 *  1. nom vide → `GUARDE_NOM_VIDE` ;
 *  2. sinon prix jamais saisi (chaîne vide) → `GUARDE_PRIX_VIDE` ;
 *  3. sinon prix saisi mais non exploitable → `GUARDE_PRIX_INVALIDE` ;
 *  4. sinon nom déjà actif (retour `refuse-nom-existant` de `creer()`, **après**
 *     une tentative de soumission — impossible à savoir avant) → `GUARDE_NOM_EXISTANT` ;
 *  5. sinon → prêt.
 *
 * `nomDejaExistant` est le SEUL état qui ne dérive pas de la saisie courante :
 * il mémorise le dernier refus métier reçu, et se réinitialise dès que le nom
 * est édité (`setNom`) — retenter un nom modifié n'a encore reçu aucun refus.
 *
 * Verrou anti-double-soumission (KR-009) : `useRef<boolean>`, posé AVANT
 * l'`await`, relâché dans le `finally` — protège un étage distinct du verrou
 * interne de `ModeleService.creer` (file sérialisante) : celui-ci empêche un
 * second appel de partir avant que le premier n'ait résolu.
 */

const GUARDE_NOM_VIDE = 'Indique un nom de création'
const GUARDE_PRIX_VIDE = 'Renseigne un prix unitaire'
const GUARDE_PRIX_INVALIDE = 'Le prix doit être supérieur à 0'
const GUARDE_NOM_EXISTANT = 'Ce nom existe déjà'

/**
 * Garde-fou nommé (CA-FRM-1) — priorité figée, une seule branche active à la
 * fois : `BoutonValidationGuarde` ne calcule rien, il affiche `manque` tel quel.
 */
function motifBlocage(nom: string, prixSaisi: string, nomDejaExistant: boolean): string | null {
	if (nom.trim() === '') {
		return GUARDE_NOM_VIDE
	}
	if (prixSaisi.trim() === '') {
		return GUARDE_PRIX_VIDE
	}
	if (!estMontantExploitable(analyserMontant(prixSaisi))) {
		return GUARDE_PRIX_INVALIDE
	}
	if (nomDejaExistant) {
		return GUARDE_NOM_EXISTANT
	}
	return null
}

export type ResultatUseFormulaireModele = {
	readonly nom: string
	readonly setNom: (valeur: string) => void
	readonly prixSaisi: string
	readonly setPrixSaisi: (valeur: string) => void
	/** `null` ⇒ prêt. Sinon, le libellé exact du manque (CA-FRM-1). */
	readonly manque: string | null
	/** `null` ⇒ champ Nom au repos. Sinon le message à lui relier (posé après tentative). */
	readonly messageErreurNom: string | null
	/** `null` ⇒ champ Prix au repos. Sinon le message à lui relier (posé après tentative). */
	readonly messageErreurPrix: string | null
	readonly handleDeclencher: () => void
	readonly handleTentativeBloquee: () => void
	/** Câblé sur `ChampMontant.onValiderEntree` — Entrée sur Prix se comporte comme un clic sur le CTA. */
	readonly handleValiderEntreePrix: () => void
}

export function useFormulaireModele(
	modeleService: ModeleService,
	onEnregistre: () => void,
): ResultatUseFormulaireModele {
	const [nom, setNomBrut] = useState('')
	const [prixSaisi, setPrixSaisi] = useState('')
	// Posé au premier geste de soumission (clic bloqué OU tentative prête qui se
	// heurte à un doublon), jamais avant — règle des états vides.
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	// Dernier refus métier reçu de `ModeleService.creer` — pas une dérivation de
	// la saisie courante, voir la doc du fichier.
	const [nomDejaExistant, setNomDejaExistant] = useState(false)

	const soumissionEnCoursRef = useRef(false)

	function setNom(valeur: string): void {
		setNomBrut(valeur)
		// Une correction du nom invalide le refus précédent : le nom édité n'a
		// encore reçu aucune réponse du service.
		setNomDejaExistant(false)
	}

	const manque = motifBlocage(nom, prixSaisi, nomDejaExistant)
	const champNomFautif = manque === GUARDE_NOM_VIDE || manque === GUARDE_NOM_EXISTANT
	const champPrixFautif = manque === GUARDE_PRIX_VIDE || manque === GUARDE_PRIX_INVALIDE
	const messageErreurNom = tentativeEffectuee && champNomFautif ? manque : null
	const messageErreurPrix = tentativeEffectuee && champPrixFautif ? manque : null

	async function soumettre(): Promise<void> {
		// `prix === null` est logiquement impliqué par `manque === null` (les deux
		// dérivent de la même saisie) — gardé pour resserrer le type à `number`,
		// jamais comme une seconde source de vérité sur la validité.
		const prix = analyserMontant(prixSaisi)
		if (manque !== null || prix === null || soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			const resultat = await modeleService.creer(nom.trim(), prix)
			if (resultat.statut === 'refuse-nom-existant') {
				// Refus métier : jamais avant une tentative, seulement après (CA-CAT-3
				// partiel) — le champ Nom se signale fautif à ce rendu-ci.
				setNomDejaExistant(true)
				setTentativeEffectuee(true)
				return
			}
			// Navigation après résolution de la persistance (CLAUDE.md).
			onEnregistre()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleDeclencher(): void {
		soumettre().catch(() => {
			// Écriture non gérée exceptionnellement : `.catch()` évite une rejection
			// non gérée côté React, rien de plus à faire ici — la saisie reste intacte.
		})
	}

	function handleTentativeBloquee(): void {
		setTentativeEffectuee(true)
	}

	function handleValiderEntreePrix(): void {
		// Prêt → même geste qu'un clic sur le CTA ; bloqué → même effet qu'un clic
		// sur le CTA bloqué (signale la tentative, ne soumet rien).
		if (manque === null) {
			handleDeclencher()
			return
		}
		setTentativeEffectuee(true)
	}

	return {
		nom,
		setNom,
		prixSaisi,
		setPrixSaisi,
		manque,
		messageErreurNom,
		messageErreurPrix,
		handleDeclencher,
		handleTentativeBloquee,
		handleValiderEntreePrix,
	}
}
