import { useRef, useState } from 'react'

import type { ReglagesService } from '../../../brain/ReglagesService'
import {
	analyserMontant,
	estMontantExploitable,
	formaterMontantSaisi,
} from '../../../brain/utils/montant'

/**
 * État de saisie + commit du champ « SMIC horaire de référence » — la MOITIÉ
 * feature du garde-fou décrit par KR-043 : la garde de LECTURE vit dans
 * `brain/utils/smic.ts` (mesurée par le score de mutation), celle-ci est la
 * garde d'ÉCRITURE de l'écran, hors de portée de la table dorée comme du score
 * de mutation (un hook de feature n'entre dans aucun des deux).
 *
 * `motifBlocageSmic` compose `analyserMontant` + `estMontantExploitable`
 * (`brain/utils/montant.ts`) — AUCUN `> 0` réécrit ici. Elle n'importe ni ne
 * recopie `motifBlocage` de `cloture/hooks/useFormulaireSeance.ts` : ce
 * dernier est privé (isolation des features), seuls les DEUX TEXTES diffèrent
 * (reglages-it1.plan.md §5 lot 2).
 *
 * Déclencheur : blur ET Entrée, tous deux relayés par `ChampMontant`
 * (`onValiderSortieChamp` / `onValiderEntree`) vers le MÊME `handleValider` —
 * un seul commit, jamais deux chemins. Contrairement à
 * `useFormulaireModele`/`useFormulaireSeance`, il n'existe ici AUCUN CTA
 * séparé qui rattraperait une Entrée jamais pressée : sans le blur, une
 * saisie abandonnée en touchant ailleurs (geste mobile courant) ne serait
 * jamais persistée, et CA-SET-1 serait vrai en apparence, faux en pratique.
 *
 * Corollaire de ces deux déclencheurs, relevé en revue de PR (BUG-069) : ils
 * tirent tous les deux pour un seul geste. Une garde de doublon sur la dernière
 * valeur écrite les ramène à une écriture — voir `derniereValeurCommiteeRef`.
 */

const GARDE_SMIC_VIDE = 'Renseigne un SMIC horaire'
const GARDE_SMIC_INVALIDE = 'Le SMIC doit être supérieur à 0'

function motifBlocageSmic(saisie: string): string | null {
	if (saisie.trim() === '') {
		return GARDE_SMIC_VIDE
	}
	if (!estMontantExploitable(analyserMontant(saisie))) {
		return GARDE_SMIC_INVALIDE
	}
	return null
}

export type ResultatUseSaisieSmic = {
	readonly saisie: string
	/** `null` ⇒ pas d'erreur affichée. Réévalué à chaque frappe une fois une tentative effectuée. */
	readonly messageErreur: string | null
	readonly onChangerSaisie: (valeur: string) => void
	/** Blur ET Entrée aboutissent ICI — un seul commit, jamais deux chemins. */
	readonly handleValider: () => void
	/**
	 * Résout quand l'écriture en vol (s'il y en a une) a abouti. NE REJETTE
	 * JAMAIS : un échec d'écriture ne doit pas piéger l’artisane sur l'écran. Sans
	 * commit en cours, résout immédiatement — c'est le cas nominal d'une
	 * sortie d'écran qui ne suit aucune saisie.
	 */
	readonly attendreCommit: () => Promise<void>
}

export function useSaisieSmic(
	reglagesService: ReglagesService,
	smicInitialEurParHeure: number,
): ResultatUseSaisieSmic {
	// Initialiseur PARESSEUX — jamais un `useEffect` de recopie (CLAUDE.md, état
	// dérivé). `smicInitialEurParHeure` ne change pas sous ce hook : l'appelant
	// (`CorpsReglages`) ne se monte qu'une fois `useSmicReference` résolu, et ne
	// remonte qu'au prochain montage de l'écran (KR-046).
	const [saisie, setSaisie] = useState(() => formaterMontantSaisi(smicInitialEurParHeure))
	// Posé au premier commit refusé, jamais avant (règle des états vides — un
	// champ jamais touché n'est pas « en erreur »). Motif `champPrixEnErreur`
	// (`useFormulaireSeance.ts`) : une fois vrai, l'erreur se réévalue à chaque
	// frappe.
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	// Écriture en vol — la sortie d'écran l'attend avant `onSortir` (CLAUDE.md :
	// naviguer après résolution de la persistance). Résolu par défaut : aucun
	// commit en cours au montage.
	const commitEnVolRef = useRef<Promise<void>>(Promise.resolve())
	// Dernière valeur pour laquelle une écriture est partie. Sans elle, les DEUX
	// déclencheurs tirent pour un seul geste : presser Entrée puis sortir du champ
	// écrirait deux fois la même valeur (le blur suit toujours l'Entrée dès que
	// L’artisane touche ailleurs), et un simple focus-puis-blur sans rien taper
	// écrirait la valeur déjà en vigueur. Posée AVANT l'attente, pas dans le
	// `.then` : le blur peut suivre l'Entrée avant que l'écriture ait résolu, et
	// une garde qui n'est armée qu'à la résolution laisserait passer ce cas-là,
	// précisément celui qu'on veut fermer. Sur échec d'écriture elle est
	// DÉSARMÉE (`NaN`), jamais restaurée à sa valeur d'avant — voir le `.catch`.
	const derniereValeurCommiteeRef = useRef<number>(smicInitialEurParHeure)

	// `valeur` ET `manque` dérivent tous deux de `saisie`, sans lien garanti par
	// le compilateur entre les deux : le second `null` narrow explicite dans
	// `handleValider` reste nécessaire (même motif que `prix`/`manque` dans
	// `useFormulaireSeance.ts`).
	const valeur = analyserMontant(saisie)
	const manque = motifBlocageSmic(saisie)
	const messageErreur = tentativeEffectuee && manque !== null ? manque : null

	function onChangerSaisie(valeurSaisie: string): void {
		setSaisie(valeurSaisie)
	}

	function handleValider(): void {
		if (manque !== null || valeur === null) {
			setTentativeEffectuee(true)
			return
		}
		if (valeur === derniereValeurCommiteeRef.current) {
			// Rien de neuf à écrire — mais le champ se reformate quand même. Sans
			// cette ligne, taper « 9.40 » sur une référence déjà à 9,4 laisserait le
			// point à l'écran : la garde de doublon supprimerait le retour visuel du
			// contrat de design (§3) en même temps que l'écriture inutile. Les deux
			// gestes sont distincts, seule l'écriture est conditionnelle.
			setSaisie(formaterMontantSaisi(valeur))
			return
		}
		derniereValeurCommiteeRef.current = valeur
		commitEnVolRef.current = reglagesService
			.definirSmicReference(valeur)
			.then((valeurEcrite) => {
				// Retour visuel du commit (contrat de design §3) : le champ réaffiche
				// la valeur écrite, reformatée — jamais un toast, jamais de confirmation.
				setSaisie(formaterMontantSaisi(valeurEcrite))
				setTentativeEffectuee(false)
			})
			.catch(() => {
				// Une panne d'écriture ne doit jamais piéger l’artisane sur l'écran : la
				// saisie fautive reste affichée telle quelle, ni effacée ni remplacée
				// par l'ancienne valeur (aucun état d'erreur dédié n'existe pour ce
				// cas, hors périmètre — la garde de saisie couvre déjà CA-FRM-1).
				// La garde de doublon est DÉSARMÉE — sans ça, réessayer la même valeur
				// après une panne serait pris pour un doublon et ne réécrirait jamais.
				//
				// Par `NaN`, et non en restaurant la valeur d'avant l'émission : cette
				// valeur-là est un instantané périmé dès que deux commits se
				// chevauchent (A émis, B émis, A rejette → la référence retomberait
				// sous celle que B vient d'écrire, et une saisie ultérieure serait
				// prise pour un doublon et jamais persistée, sans un signal). C'est la
				// classe de KR-038 : une résolution tardive qui pose une valeur
				// dérivée d'un état dépassé. `NaN` n'est égal à aucune valeur
				// analysée — c'est exactement la propriété voulue, et elle ne dépend
				// d'aucun ordre de résolution.
				derniereValeurCommiteeRef.current = Number.NaN
			})
	}

	function attendreCommit(): Promise<void> {
		return commitEnVolRef.current
	}

	return {
		saisie,
		messageErreur,
		onChangerSaisie,
		handleValider,
		attendreCommit,
	}
}
