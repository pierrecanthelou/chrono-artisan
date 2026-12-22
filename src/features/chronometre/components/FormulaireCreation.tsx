import { useMemo } from 'react'

import { ReferenceField, TEXTE_AUCUNE_PROPOSITION } from '../../../brain/components'
import { resserrerParSaisie } from '../../../brain/modele/raccourcis'

import styles from './EcranAccueil.module.css'
import {
	HeroEmptyAction,
	type EtatHeroEmptyAction,
	type IconeHeroEmptyAction,
	type ToneHeroEmptyAction,
} from './HeroEmptyAction'

/**
 * Contenu de la région « Nouvelle création » (it16, .claude/raffinage/chronometre-it16.plan.md
 * §3.1/§3.2) — toujours affiché, quel que soit le nombre de séances en cours.
 * Retourne un Fragment : la mise en page (flex, `--gap-14`) vit sur la
 * `<section>` qui l'enveloppe (`EcranAccueil.tsx`, `.sectionFormulaire`), pas
 * ici — aucun conteneur superflu.
 *
 * Perd `autreEnCours`/`onBasculerAutre` à cette itération : le contrôle
 * « Autre » vit désormais entièrement dans la région « Séances en cours »
 * (`CarteSeanceActive`, D4 du plan). Le sous-bouton « Démarrer {référence} »
 * qui absorbait Autre depuis ce formulaire tombe avec lui (D14) — taper une
 * référence puis activer le bouton Démarrer compact ci-dessous fait
 * exactement la même chose : `SeanceService.creerEtDemarrer` absorbe déjà un
 * « Autre » en cours, quel que soit l'écran qui l'appelle.
 *
 * Bouton Démarrer en gabarit `compact` (lot A, `HeroEmptyAction`) : géométrie
 * de `SecondaryRowButton`, jamais d'`accroche`.
 *
 * Demande utilisatrice du 2026-08-28 : la rangée de pastilles « Les créations
 * les plus courantes » est RETIRÉE — elle proposait les créations les plus
 * fréquentes avant toute frappe, et l’artisane ne s'en servait pas. Ce qui RESTE,
 * et qu'il ne faut pas confondre avec elle : le menu d'autocomplétion de
 * `ReferenceField`, qui se resserre sur ce qui est tapé (`propositions`
 * ci-dessous). C'est l'affordance qu'elle avait elle-même demandée le
 * 2026-08-21 (doc de critères § 14, points 10 et 11), livrée par
 * `autocompletion-reference` — deux rangées se ressemblaient à l'écran, une
 * seule répondait à une frappe. CA-CHR-4 est abrogé en conséquence.
 */

const TITRE_SANS_REFERENCE = 'Quelle création ?'
const SOUS_TITRE_SANS_REFERENCE = "Un petit pas aujourd'hui, un métier demain."
const PLACEHOLDER_REFERENCE = 'vache, mobile forêt…'
const LIBELLE_BOUTON_ATTENUE = 'Choisis un nom de création'
const LIBELLE_BOUTON_ACTIF = 'Démarrer'
// Plafond du menu d'autocomplétion (CA-CAT-4, point 22 du doc de critères) —
// contrainte de mise en page, pas une valeur métier : resserré de 5 à 4 à
// l'itération 16 (.claude/raffinage/chronometre-it16.plan.md §5 lot B), le
// bouton Démarrer compact ayant repris de la hauteur au menu déroulant.
export const LIMITE_PROPOSITIONS = 4

export type ProprietesFormulaireCreation = {
	readonly reference: string
	readonly onChangeReference: (valeur: string) => void
	readonly referenceVide: boolean
	readonly enSoumission: boolean
	/** Vivier complet du catalogue (`useVivierCatalogue.vivier`), NON tronqué — CA-CAT-4. */
	readonly vivier: readonly string[]
	readonly onSoumettre: () => void
}

export function FormulaireCreation({
	reference,
	onChangeReference,
	referenceVide,
	enSoumission,
	vivier,
	onSoumettre,
}: ProprietesFormulaireCreation) {
	// Calculé EN LIGNE, jamais par `useEffect` (CA-CAT-4) : la primitive ne
	// filtre ni ne tronque (KR-043) — c'est ici, et nulle part ailleurs, que le
	// vivier se resserre à la frappe et se plafonne à `LIMITE_PROPOSITIONS`.
	const propositions = useMemo(
		() => resserrerParSaisie(vivier, reference, LIMITE_PROPOSITIONS),
		[vivier, reference],
	)
	// État du bouton Démarrer, dérivé en ligne à chaque rendu — jamais via
	// `useEffect` : indépendant d'« Autre » depuis cette itération (D4/D14).
	const etatAplat: EtatHeroEmptyAction = referenceVide
		? 'bloque'
		: enSoumission
			? 'enCours'
			: 'pret'
	const toneAplat: ToneHeroEmptyAction = 'primary'
	const iconeAplat: IconeHeroEmptyAction = 'play'
	const libelleAplat = referenceVide ? LIBELLE_BOUTON_ATTENUE : LIBELLE_BOUTON_ACTIF

	return (
		<>
			<div className={styles.enTete}>
				<h1 className={styles.titre}>{TITRE_SANS_REFERENCE}</h1>
				<p className={styles.sousTitre}>{SOUS_TITRE_SANS_REFERENCE}</p>
			</div>
			<ReferenceField
				id="reference-creation"
				variant="hero"
				value={reference}
				onChange={onChangeReference}
				onValiderEntree={onSoumettre}
				placeholder={PLACEHOLDER_REFERENCE}
				propositions={propositions}
				texteAucuneProposition={TEXTE_AUCUNE_PROPOSITION}
			/>
			<HeroEmptyAction
				libelle={libelleAplat}
				etat={etatAplat}
				tone={toneAplat}
				icone={iconeAplat}
				gabarit="compact"
				onDemarrer={onSoumettre}
			/>
		</>
	)
}
