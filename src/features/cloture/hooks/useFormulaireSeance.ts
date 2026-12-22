import { useRef, useState } from 'react'

import type { DetailSeance, SaisieCloture, SeanceService } from '../../../brain/SeanceService'
import {
	analyserMontant,
	estMontantExploitable,
	formaterMontantSaisi,
} from '../../../brain/utils/montant'
import {
	atteintLeSmic,
	pourcentageDuSmic,
	tauxHoraireParObjet,
} from '../../../brain/utils/rentabilite'
import {
	appliquerAjustementsJournees,
	type AjustementJournee,
	type JourISO,
	type JourneesAjustees,
} from '../../../brain/utils/temps'
import type { ModeSaisieSeance } from '../components/FormulaireSeance'

/**
 * État et handlers de `FormulaireSeance.tsx` — extraction MÉCANIQUE (dette de
 * découpe actée it3/it4, KR-015/KR-019, échue à l'itération 5 : signal 400
 * lignes franchi, cloture-it5.plan.md §5 lot `ecran-retrait`). Comportement
 * INCHANGÉ à l'octet près, aucun test existant de `FormulaireSeance.test.tsx`
 * n'a bougé pour le prouver — même doctrine que le split de `SeanceService.ts`
 * en lot contrat de l'itération 1.
 *
 * Ce fichier porte TOUT ce qui n'est pas rendu JSX : saisie (quantité, prix),
 * ajustements manuels des journées (CA-FIN-7), ouverture/confirmation/
 * annulation du dialogue, verrou anti-double-soumission (KR-009), et les
 * dérivations qui en découlent (garde CA-FRM-1, taux horaire CA-FIN-5/6).
 * `FormulaireSeance.tsx` garde le rendu et les constantes purement visuelles
 * (libellés de colonne, formatage d'affichage, classes CSS).
 */

const QUANTITE_INITIALE = 1

// Textes du garde-fou nommé — déjà figés it1 (specification.json §
// design_contract.textes_exacts : garde_prix_vide / garde_prix_invalide),
// consommés ici par `motifBlocage`, jamais recalculés ailleurs.
const GARDE_PRIX_VIDE = 'Renseigne un prix de vente'
const GARDE_PRIX_INVALIDE = 'Le prix doit être supérieur à 0'

/**
 * Textes qui varient par mode (contrat de design it4 §3) — CTA principal et
 * dialogue de confirmation. Les textes `cloture` sont ceux figés it2,
 * inchangés (`dialogue_terminer_titre/_corps/_cta`). Les trois textes
 * `edition` sont ceux du dialogue orphelin `askEdit` du canonique
 * (`project/Atelier Artisan.dc.html` l.1222, cloture-it4.plan.md §3/§8
 * désaccord 8) — déjà au registre impersonnel, rien à recomposer.
 */
const TEXTES_PAR_MODE: Readonly<
	Record<
		ModeSaisieSeance,
		{
			readonly libelleValider: string
			readonly dialogueTitre: string
			readonly dialogueCorps: string
			readonly dialogueCta: string
		}
	>
> = {
	cloture: {
		libelleValider: 'Enregistrer et terminer',
		dialogueTitre: 'Terminer la séance ?',
		dialogueCorps:
			"Le chronomètre s'arrête et la rentabilité est calculée. La séance reste modifiable ensuite.",
		dialogueCta: 'Terminer',
	},
	edition: {
		libelleValider: 'Enregistrer',
		dialogueTitre: 'Modifier la séance ?',
		dialogueCorps:
			'Changer la quantité ou le prix unitaire recalcule la rentabilité de la séance.',
		dialogueCta: 'Modifier',
	},
}

export type TextesFormulaireSeance = (typeof TEXTES_PAR_MODE)[ModeSaisieSeance]

/**
 * Garde-fou nommé (CA-FRM-1, CA-FIN-4, cloture-it2.plan.md §3.B) — constante
 * de module, DEUX branches EXCLUSIVES (pas une table ordonnée : un seul champ
 * observable cette itération, la quantité est planchée à 1 par construction,
 * CA-FIN-2). `BoutonValidationGuarde` ne calcule plus rien : il affiche
 * `manque` tel quel.
 *
 * La seconde branche délègue à `estMontantExploitable`
 * (`brain/utils/montant.ts`, itération 1 de `catalogue`) : équivalence stricte
 * avec l'ancien `prix === null || prix <= 0`, prouvée par les tests existants de
 * cet écran, qu'aucune assertion n'a eu à changer.
 */
function motifBlocage(prixSaisi: string): string | null {
	if (prixSaisi.trim() === '') {
		return GARDE_PRIX_VIDE
	}
	if (!estMontantExploitable(analyserMontant(prixSaisi))) {
		return GARDE_PRIX_INVALIDE
	}
	return null
}

export type ResultatUseFormulaireSeance = {
	readonly quantite: number
	readonly setQuantite: (quantite: number) => void
	readonly prixSaisi: string
	readonly setPrixSaisi: (prixSaisi: string) => void
	/** `null` ⇒ prêt. Sinon, le libellé exact du manque (CA-FRM-1). */
	readonly manque: string | null
	readonly champPrixEnErreur: boolean
	readonly textes: TextesFormulaireSeance
	readonly dialogueOuvert: boolean
	readonly journeesAjustees: JourneesAjustees
	readonly taux: number | null
	readonly pourcentage: number | null
	readonly auDessusDuSmic: boolean
	readonly handleAjusterJournee: (jour: JourISO, nouvelleDureeMs: number) => void
	readonly handleDeclencher: () => void
	readonly handleTentativeBloquee: () => void
	readonly handleConfirmerDialogue: () => void
	readonly handleAnnulerDialogue: () => void
}

export function useFormulaireSeance(
	detail: DetailSeance,
	mode: ModeSaisieSeance,
	seanceService: SeanceService,
	onEnregistree: () => void,
	smicRefEurParHeure: number,
): ResultatUseFormulaireSeance {
	// Préremplissage : initialiseur paresseux simple, jamais un `useEffect` de
	// recopie — `detail` ne change pas sous ce composant (il ne se monte qu'une
	// fois la séance chargée).
	//
	// Le mode ne change RIEN à ces deux expressions, et c'est ce qui les rend
	// justes. Elles portaient jusqu'à l'itération 5 de `production` une
	// précondition explicite — « en mode `cloture`, `quantite`/`prixUnitaire`
	// valent toujours `null` » — qui n'est plus vraie : une séance reprise depuis
	// `termine` (CA-LST-8, 7e transition de la § 1.3) garde la saisie de sa
	// clôture précédente, et sa re-clôture doit la retrouver pré-remplie et
	// modifiable, jamais réinitialisée (CA-LST-9). Aucune ligne de logique n'a eu
	// à bouger pour ça : ces initialiseurs traitaient déjà des valeurs non nulles
	// pour le mode `edition`, et une séance jamais clôturée retombe toujours sur
	// les valeurs d'origine it1/it2/it3 (1, champ vide).
	// Le cas limite `quantite: 0` / `prixUnitaire: 0` reste couvert par le `??` et
	// le `=== null` : un zéro enregistré se réaffiche zéro, il ne retombe pas sur
	// le défaut — c'est bien `null` qui signifie « rien saisi », pas la falsité.
	const [quantite, setQuantite] = useState(() => detail.seance.quantite ?? QUANTITE_INITIALE)
	const [prixSaisi, setPrixSaisi] = useState(() =>
		detail.seance.prixUnitaire === null ? '' : formaterMontantSaisi(detail.seance.prixUnitaire),
	)
	// Posé au premier clic sur le bouton bloqué, jamais avant (règle des états
	// vides — un champ vide au chargement n'est pas « en erreur »). Pilote
	// l'affichage du signalement du champ fautif (aria-invalid/aria-describedby).
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	// Ouverture possédée ICI, jamais par `DialogueConfirmation` (contrat §3.A) :
	// un clic sur le bouton prêt ouvre le dialogue, aucune écriture avant
	// confirmation (spec consolidée §1.7).
	const [dialogueOuvert, setDialogueOuvert] = useState(false)

	// Corrections manuelles du temps de journée (CA-FIN-7) — ne contient QUE les
	// jours réellement modifiés par l’artisane, jamais une copie initialisée depuis
	// `detail.journees` : ce serait un état dérivé miroité, interdit
	// (CLAUDE.md). L'affichage et le total passent TOUJOURS par
	// `appliquerAjustementsJournees(detail.journees, ajustementsArray)`
	// ci-dessous, jamais par une addition en ligne (précédent BUG-017).
	const [ajustements, setAjustements] = useState<ReadonlyMap<JourISO, number>>(new Map())

	// Verrou anti-double-soumission (KR-009) — relocalisé sur le CTA du
	// dialogue de confirmation (cloture-it2.plan.md §8 désaccord 9). `useRef`,
	// jamais `useState`, posé AVANT l'`await`, relâché dans le `finally`. Dans
	// les DEUX modes, le verrou protège contre une DOUBLE ÉCRITURE SILENCIEUSE
	// (persistance dupliquée par deux clics rapprochés), pas contre un rejet
	// visible : en mode `cloture`, `SeanceService.terminer` rejette un second
	// appel sur une séance déjà `termine`, mais en mode `edition`,
	// `SeanceService.modifier` ne rejette JAMAIS un second appel — sans ce
	// verrou, un double-clic en mode édition écrirait deux fois en silence.
	const soumissionEnCoursRef = useRef(false)

	// Reconstruite à chaque rendu depuis `ajustements` — ne dépend PAS de
	// `detail` : peut donc se calculer avant tout retour anticipé, et c'est
	// exactement le tableau transmis à `terminer()`/`modifier()` — UNIQUEMENT
	// les jours modifiés, jamais une copie de toutes les journées.
	const ajustementsArray: readonly AjustementJournee[] = [...ajustements].map(
		([jour, dureeCumuleeMs]) => ({ jour, dureeCumuleeMs }),
	)

	const prix = analyserMontant(prixSaisi)
	const manque = motifBlocage(prixSaisi)
	const champPrixEnErreur = tentativeEffectuee && manque !== null
	const textes = TEXTES_PAR_MODE[mode]

	function handleAjusterJournee(jour: JourISO, nouvelleDureeMs: number): void {
		setAjustements((precedent) => {
			const suivant = new Map(precedent)
			suivant.set(jour, nouvelleDureeMs)
			return suivant
		})
	}

	async function soumettre(): Promise<void> {
		// `prix === null` est logiquement impliqué par `manque !== null` (les deux
		// dérivent de `motifBlocage`/`analyserMontant` sur la même saisie) — gardé
		// explicitement pour que TypeScript resserre `prix` à `number` ci-dessous,
		// jamais comme une seconde source de vérité sur la validité.
		if (manque !== null || prix === null || soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			const saisie: SaisieCloture = {
				quantite,
				prixUnitaire: prix,
				ajustementsMs: ajustementsArray,
			}
			if (mode === 'edition') {
				await seanceService.modifier(detail.seance.id, saisie)
			} else {
				await seanceService.terminer(detail.seance.id, saisie)
			}
			// Ferme le dialogue AVANT `onEnregistree()` — navigation après résolution
			// de la persistance, dans l'ordre (CLAUDE.md).
			setDialogueOuvert(false)
			onEnregistree()
		} catch (erreur) {
			// Écriture atomique (`terminer`/`modifier`) : un rejet ne laisse rien à
			// moitié posé, la saisie reste intacte à l'écran — rien n'est perdu.
			// Le dialogue se ferme aussi : rien à y montrer sans état d'erreur dédié,
			// l’artisane peut relancer normalement.
			setDialogueOuvert(false)
			throw erreur
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleDeclencher(): void {
		// Appelé par `BoutonValidationGuarde` UNIQUEMENT quand `manque === null`
		// (contrat §3.B) — ouverture du dialogue seule, AUCUNE écriture avant
		// confirmation (spec consolidée §1.7). Le retour du focus à la fermeture
		// est une garantie du contrat `DialogueConfirmation` lui-même, rien à
		// faire ici.
		setDialogueOuvert(true)
	}

	function handleTentativeBloquee(): void {
		setTentativeEffectuee(true)
	}

	function handleConfirmerDialogue(): void {
		soumettre().catch(() => {
			// Rejet déjà géré dans `soumettre` (dialogue fermé, verrou relâché) —
			// seul le `.catch()` d'appel reste nécessaire pour éviter une rejection
			// non gérée côté React.
		})
	}

	function handleAnnulerDialogue(): void {
		// Les trois gestes d'annulation (Échap, voile, bouton Annuler) passent
		// tous par `onAnnuler` (contrat §3.A) et aboutissent ici : dialogue fermé,
		// `terminer`/`modifier` jamais appelé, saisie intacte, focus rendu au
		// bouton qui a ouvert le dialogue (géré par `DialogueConfirmation`
		// lui-même). Ignoré si une confirmation est déjà en vol (verrou posé) :
		// l'écriture va aboutir quoi qu'il arrive (atomique), un geste
		// d'annulation qui n'annule rien ne doit pas prétendre l'avoir fait.
		if (soumissionEnCoursRef.current) {
			return
		}
		setDialogueOuvert(false)
	}

	// Seule source d'affichage et de total pour le temps de fabrication — TOUTE
	// composition passe par ici, jamais une addition en ligne (précédent
	// BUG-017). `detail.journees` porte déjà l'écoulé de l'intervalle en cours
	// fusionné dans la vue (SeanceService.detailSeance) ; les ajustements de
	// L’artisane REMPLACENT le cumul du jour visé, jamais ne s'y ajoutent (KR-021).
	const journeesAjustees = appliquerAjustementsJournees(detail.journees, ajustementsArray)

	// Le prix saisi entre dans le calcul dès qu'il est un nombre fini — MÊME
	// invalide pour la soumission (0, négatif) : le bandeau recalcule à chaque
	// frappe (CA-FIN-5), le garde du bouton est une question séparée (CA-FIN-3).
	// Tant que rien n'est saisi (`prix === null`), le taux reste INCONNU : ce
	// n'est pas la même chose qu'un prix à zéro.
	const taux =
		prix === null ? null : tauxHoraireParObjet(journeesAjustees.totalMs, quantite, prix)
	const pourcentage = taux === null ? null : pourcentageDuSmic(taux, smicRefEurParHeure)
	// Comparaison au SMIC déléguée à brain/utils/rentabilite.ts : c'est le
	// calcul, pas son rendu — voir la documentation d'`atteintLeSmic` pour le
	// cas `taux === null` (bandeau neutre, jamais l'aplat d'alerte pour
	// affirmer un « en dessous du SMIC » que rien ne permet de calculer).
	// `smicRefEurParHeure` est REÇU, jamais lu du registre ici (itération 1 de
	// `reglages`) : le SMIC de référence est désormais une préférence de
	// L’artisane, résolue une fois par `useSmicReference` côté `EcranCloture`.
	const auDessusDuSmic = atteintLeSmic(taux, smicRefEurParHeure)

	return {
		quantite,
		setQuantite,
		prixSaisi,
		setPrixSaisi,
		manque,
		champPrixEnErreur,
		textes,
		dialogueOuvert,
		journeesAjustees,
		taux,
		pourcentage,
		auDessusDuSmic,
		handleAjusterJournee,
		handleDeclencher,
		handleTentativeBloquee,
		handleConfirmerDialogue,
		handleAnnulerDialogue,
	}
}
