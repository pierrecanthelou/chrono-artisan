import { useState, type ChangeEvent } from 'react'

import { PaireBoutonsPas } from './PaireBoutonsPas'
import styles from './AjusteurPas.module.css'

/**
 * Stepper −/+ générique — quantité (CA-FIN-2, itération 1). Réutilisé plus
 * tard pour les journées de travail et le temps « Autre » de l'écran de
 * clôture (itération 3, hors périmètre ici — voir specification.json). Reste
 * feature-local à `cloture` : aucune promotion vers `brain/components/` tant
 * qu'un second vrai consommateur n'existe pas (même précédent que
 * `SecondaryRowButton`, chronometre).
 *
 * Plancher **jamais désactivé** (contrat de design §3,
 * cloture-it1.plan.md) : en dessous, le bouton « − » reste un élément DOM
 * actif — la garde est silencieuse, `onChange` n'est simplement pas appelé.
 * Un `disabled` le sortirait de l'ordre de tabulation pour un état qui n'a
 * rien d'une erreur (CA-FIN-2 : dix appuis depuis 1 laissent la valeur à 1).
 *
 * Aucun plafond : rien dans la spec n'en pose un pour la quantité d'objets.
 *
 * Itération 3 (cloture-it3.plan.md §3.C, KR-022) : les deux boutons délèguent
 * désormais à `PaireBoutonsPas` (clamp post-calcul, jamais un refus
 * pré-calcul) — `onChange` n'est appelé QUE si la valeur clampée diffère de la
 * valeur courante (revue PR tech-lead), donc « la garde est silencieuse »
 * reste vrai : au plancher, `onChange` n'est simplement pas appelé, même
 * mécanique observable qu'avant KR-022 (voir AjusteurPas.test.tsx). La valeur
 * reste affichée ICI (`.valeur`), sandwichée entre les deux boutons par un
 * `order` CSS plutôt que par l'ordre du DOM — voir PaireBoutonsPas.tsx.
 *
 * Retour utilisateur (2026-08-16) : la valeur devient saisissable au clavier,
 * pas seulement par les boutons — l’artisane tape directement un nombre d'objets.
 * `saisieEnCours` est un tampon LOCAL (jamais un `useEffect` de
 * synchronisation) : tant qu'il est non nul, l'input affiche exactement ce qui
 * a été tapé, y compris un état transitoire invalide (vide, `0`, non
 * numérique) que `valeur` ne pourrait pas représenter. Un nombre entier valide
 * et ≥ plancher part immédiatement en `onChange` (même mécanique « live » que
 * les boutons) ; sinon rien ne part et le blur referme le tampon, ce qui
 * réaffiche `valeur` — même garde silencieuse que le plancher des boutons,
 * jamais un message d'erreur pour un champ qui n'en a jamais porté. Un clic
 * bouton passe par `appliquerDepuisBoutons`, qui referme aussi ce tampon :
 * sans ça, un reliquat de frappe abandonnée (ex. champ vidé pour retaper)
 * resterait affiché par-dessus la valeur que le bouton vient de poser.
 */

export type ProprietesAjusteurPas = {
	/** Id DOM du champ — permet à l'appelant d'associer un `<label htmlFor>` (ex. FormulaireSeance, même patron que ChampMontant). */
	readonly id: string
	readonly valeur: number
	readonly plancher: number
	readonly pas: number
	/** Nom de la grandeur ajustée (ex. « Objets ») — compose le nom accessible de chaque bouton et du champ (`aria-label`, prioritaire sur le `<label>` externe pour le nom accessible — celui-ci ne sert qu'à agrandir la zone de tap). */
	readonly libelle: string
	readonly onChange: (valeur: number) => void
}

/** Chiffres uniquement — refuse la notation scientifique, l'hexadécimal et les espaces qu'accepterait `Number(...)` seul (ex. `1e3`, `0x10`, ` 12 `). */
const MOTIF_ENTIER_POSITIF = /^\d+$/

export function AjusteurPas({
	id,
	valeur,
	plancher,
	pas,
	libelle,
	onChange,
}: ProprietesAjusteurPas) {
	const [saisieEnCours, setSaisieEnCours] = useState<string | null>(null)
	const texteAffiche = saisieEnCours ?? String(valeur)

	function appliquerDepuisBoutons(nouvelleValeur: number): void {
		setSaisieEnCours(null)
		onChange(nouvelleValeur)
	}

	function handleChange(evenement: ChangeEvent<HTMLInputElement>): void {
		const brut = evenement.target.value
		setSaisieEnCours(brut)
		if (MOTIF_ENTIER_POSITIF.test(brut) && Number(brut) >= plancher) {
			onChange(Number(brut))
		}
	}

	function handleBlur(): void {
		setSaisieEnCours(null)
	}

	return (
		<div className={styles.ajusteur}>
			<PaireBoutonsPas
				valeur={valeur}
				plancher={plancher}
				pas={pas}
				libelle={libelle}
				onChange={appliquerDepuisBoutons}
			/>
			<input
				id={id}
				type="text"
				inputMode="numeric"
				aria-label={libelle}
				value={texteAffiche}
				onChange={handleChange}
				onBlur={handleBlur}
				className={styles.valeur}
			/>
		</div>
	)
}
