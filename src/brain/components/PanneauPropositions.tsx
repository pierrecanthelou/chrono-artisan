import type { ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { cleReference } from '../utils/frequences'

import styles from './ReferenceField.module.css'

/**
 * Panneau ancré du menu d'autocomplétion : portail, listbox, ligne « aucune proposition ». Extrait
 * de `ReferenceField` (it2, marge KR-019), comportement STRICTEMENT nul. Colocalisé, JAMAIS au
 * baril : un seul consommateur, et il ne décide PAS de sa visibilité — une garde interne
 * dupliquerait le loquet `ouvertParFrappe` (BUG-080). Les ids se fabriquent ICI. Le CSS reste chez
 * l'hôte : patron du dépôt, et deux gardes le lisent PAR CHEMIN — voir `open_questions[7]`.
 */

/** Ancrage de l'`<input>` en coordonnées de FENÊTRE — ce que rend `getBoundingClientRect()`. */
export type AncrePanneau = {
	readonly haut: number
	readonly gauche: number
	readonly largeur: number
}

export type ProprietesPanneauPropositions = {
	readonly idBase: string
	/** Déjà filtrées ET tronquées en amont : ce module ne filtre ni ne tronque (KR-043). */
	readonly options: readonly string[]
	readonly indexActif: number
	readonly saisie: string
	/** `| undefined` EXPLICITE : sans lui, TS2375 sous `exactOptionalPropertyTypes: true`. */
	readonly texteAucuneProposition?: string | undefined
	readonly ancre: AncrePanneau | null
	readonly onSelectionner: (libelle: string) => void
}

export function idListeDe(base: string): string {
	return `${base}-listbox`
}

export function idOptionDe(base: string, index: number): string {
	return `${base}-option-${index}`
}

/** Sans rapport avec le panneau : `ReferenceField` s'en sert pour son `<input>`. */
export function composerClasses(classes: readonly (string | undefined)[]): string {
	return classes.filter((valeur): valeur is string => Boolean(valeur)).join(' ')
}

type ProprietesLibelle = { readonly libelle: string; readonly saisie: string }
/**
 * Sous-chaîne correspondante en `<strong>`, la graisse seule. Normalisation CELLE DU FILTRE
 * (`cleReference`) : surligner autrement montrerait une correspondance à côté. Si la minuscule
 * locale change la longueur, les index découperaient au mauvais endroit — libellé nu alors.
 */
function LibelleSurligne({ libelle, saisie }: ProprietesLibelle) {
	const aiguille = cleReference(saisie)
	const meule = libelle.toLocaleLowerCase('fr')
	const debut = aiguille === '' || meule.length !== libelle.length ? -1 : meule.indexOf(aiguille)

	if (debut < 0) {
		return <>{libelle}</>
	}

	const fin = debut + aiguille.length
	return (
		<>
			{libelle.slice(0, debut)}
			<strong className={styles.correspondance}>{libelle.slice(debut, fin)}</strong>
			{libelle.slice(fin)}
		</>
	)
}

export function PanneauPropositions({
	idBase,
	options,
	indexActif,
	saisie,
	texteAucuneProposition,
	ancre,
	onSelectionner,
}: ProprietesPanneauPropositions): ReactElement {
	// Sorties d'une mesure ; l'écart sous le champ est en CSS (`--gap-6`).
	const styleAncre = {
		top: `${ancre?.haut ?? 0}px`,
		left: `${ancre?.gauche ?? 0}px`,
		width: `${ancre?.largeur ?? 0}px`,
	}

	return createPortal(
		<div className={styles.panneau} style={styleAncre}>
			{options.length > 0 ? (
				<ul id={idListeDe(idBase)} role="listbox" className={styles.listeOptions}>
					{options.map((libelle, index) => (
						// Sans `preventDefault` le `mousedown` blurre l'input, le loquet retombe, le panneau se démonte — plus de cible pour le `onClick`.
						<li
							key={`${index}-${libelle}`}
							id={idOptionDe(idBase, index)}
							role="option"
							aria-selected={index === indexActif}
							className={composerClasses([
								styles.option,
								index === indexActif ? styles.optionActive : undefined,
							])}
							onMouseDown={(evenement) => evenement.preventDefault()}
							onClick={() => onSelectionner(libelle)}
						>
							<LibelleSurligne libelle={libelle} saisie={saisie} />
						</li>
					))}
				</ul>
			) : (
				// HORS du listbox, sans `role="option"` : ce n'est pas une proposition choisissable.
				<p role="status" className={styles.aucuneProposition}>
					{texteAucuneProposition}
				</p>
			)}
		</div>,
		document.body,
	)
}
