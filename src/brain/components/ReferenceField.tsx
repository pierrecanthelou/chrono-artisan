import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'

import { PanneauPropositions, composerClasses, idListeDe, idOptionDe } from './PanneauPropositions'
import type { AncrePanneau } from './PanneauPropositions'
import styles from './ReferenceField.module.css'

/**
 * Champ Référence — saisie du nom de création.
 *
 * Primitive de `brain/` depuis l'itération 3 de `production` : promue depuis
 * `features/chronometre/components/` le jour où elle a eu un **second consommateur
 * réel** (l'écran « Nouvelle séance »), jamais avant. Une primitive qui vit dans une
 * feature et qu'une autre importe est une violation d'isolation ; la déplacer par
 * anticipation aurait été une abstraction à un seul appelant.
 *
 * `variant` porte la seule différence entre les deux consommateurs — la boîte du
 * champ. `CLASSES_VARIANTE` en est le point d'extension : ajouter une variante ne
 * change pas la signature du composant.
 *
 *  · `hero`       → l'aplat de l'Accueil (56 px, rayon `--radius-hero-field`) ;
 *  · `formulaire` → le champ d'un formulaire d'écran (52 px, rayon
 *    `--radius-field`), relevé sur le design canonique
 *    (`project/Atelier Artisan.dc.html` l.302, écran « Nouvelle séance »).
 *
 * Bordure `--color-border` au repos, `--color-primary` dès que la valeur (après
 * `trim()`) n'est plus vide — c'est l'appelant qui possède le texte du contrat
 * (titre, sous-titre, placeholder) : ce composant ne connaît aucun texte figé.
 *
 * Itération 1 de `catalogue` : deux props **optionnelles** s'ajoutent pour le
 * quatrième consommateur (le champ « Nom de la création » de Modèle d'objet).
 * Toutes deux absentes, le DOM rendu est strictement celui des trois appelants
 * d'avant — c'est ce qu'un test asserte explicitement.
 *
 * Itération 1 d'`autocompletion-reference` : `propositions` et
 * `texteAucuneProposition` ouvrent un **menu ancré** — le listbox ARIA de
 * l'application, jamais un `datalist` natif (KR-055 : le navigateur re-filtre les
 * options d'un `datalist`, en préfixe sur WebKit, et jsdom ne le simule pas — test
 * vert, menu vide sur l'appareil). Quatre invariants le portent :
 *
 *  · **Elle ne filtre ni ne tronque** (KR-043) : les propositions reçues, dans
 *    l'ordre reçu. Site unique de troncature = l'argument `limite` de
 *    `resserrerParSaisie`, chez l'appelant.
 *  · **Panneau monté en portail sur `document.body`**, `position: fixed` (KR-060) :
 *    aucun `z-index` ne fait sortir un enfant de l'`overflow: hidden` de
 *    `CoquilleEcran`. Et **aucune enveloppe** autour de l'`<input>` —
 *    conditionnelle, elle changerait le type d'élément à la position du champ,
 *    React le remonterait à la première frappe, focus perdu.
 *  · **Il s'ouvre sur la FRAPPE, jamais sur la présence d'une valeur** : une valeur
 *    écrite par l'appelant (pastille, valeur conservée au retour de navigation)
 *    laisse le menu fermé.
 *  · **`propositions` absente ⇒ DOM strictement inchangé** (KR-034, test dédié).
 */

export type VarianteReferenceField = 'hero' | 'formulaire'

/** Nom accessible par défaut — celui des trois appelants d'avant `catalogue` (KR-034). */
const ARIA_LABEL_DEFAUT = 'Référence de la création'

/**
 * Ligne « aucune correspondance » — verbatim de `catalogue` it9, repris sans
 * reformulation : une seule phrase sert CA-CAT-4 sur les deux écrans. La primitive
 * la **publie**, elle ne la **choisit** pas : l'appelant la passe.
 */
export const TEXTE_AUCUNE_PROPOSITION =
	'Aucune proposition pour cette saisie — tu peux continuer à la valider.'

export type ProprietesReferenceField = {
	readonly id: string
	readonly value: string
	readonly onChange: (valeur: string) => void
	/** Appelé quand Entrée est pressée dans le champ — le guard de vide reste chez l'appelant. */
	readonly onValiderEntree?: () => void
	readonly placeholder: string
	readonly variant: VarianteReferenceField
	/**
	 * Nom accessible du champ. Défaut `'Référence de la création'` — littéral
	 * inchangé, les trois appelants existants restent intacts (KR-034). Un
	 * quatrième consommateur qui nomme autre chose (« Nom de la création »)
	 * hériterait sinon d'un nom accessible faux. Quand l'appelant pose aussi un
	 * `<label>` visible, son texte doit être **contenu** dans celui-ci
	 * (WCAG 2.5.3).
	 */
	readonly ariaLabel?: string
	/**
	 * `null`/absent ⇒ repos, DOM strictement inchangé. Sinon : bordure d'alerte,
	 * `aria-invalid`, `aria-describedby={`${id}-erreur`}` et le message rendu
	 * après le champ — **tous les quatre ensemble**, même convention que
	 * `ChampMontant`. L'appelant ne rend ni le paragraphe ni les attributs : les
	 * poser à deux endroits laisserait compiler un `aria-describedby` pendant,
	 * c'est-à-dire un défaut d'accessibilité vert (`catalogue-it1.plan.md` §8
	 * désaccord 3).
	 */
	readonly messageErreur?: string | null
	/**
	 * Absente ou `undefined` ⇒ DOM STRICTEMENT inchangé pour les 2 appelants qui
	 * ne la passent pas (catalogue/EcranModele, creneaux/EcranFormulaireCreneau) :
	 * aucun nœud de portail, aucun `role`, aucun `aria-*` de combobox (KR-034,
	 * test dédié).
	 * Déjà FILTRÉE ET TRONQUÉE par l'appelant — la primitive ne filtre ni ne
	 * tronque (KR-043 : site unique de troncature = l'argument `limite` de
	 * `resserrerParSaisie`).
	 */
	readonly propositions?: readonly string[]
	/**
	 * Rendu seulement si `propositions` est fournie ET vide ET `value.trim() !== ''`
	 * ET le menu est ouvert par la frappe. Absent ⇒ panneau fermé.
	 */
	readonly texteAucuneProposition?: string
}

// `styles.champHero` est `string | undefined` sous `noUncheckedIndexedAccess` (le
// module CSS n'est typé que par une signature d'index) : la table le porte tel
// quel, et le filtre plus bas retire l'`undefined` avant de composer la classe.
const CLASSES_VARIANTE: Readonly<Record<VarianteReferenceField, string | undefined>> = {
	hero: styles.champHero,
	formulaire: styles.champFormulaire,
}

export function ReferenceField({
	id,
	value,
	onChange,
	onValiderEntree,
	placeholder,
	variant,
	ariaLabel = ARIA_LABEL_DEFAUT,
	messageErreur = null,
	propositions,
	texteAucuneProposition,
}: ProprietesReferenceField) {
	const champRef = useRef<HTMLInputElement | null>(null)
	// Identifiants du menu par `useId()`, DANS la primitive (KR-052) : deux champs
	// montés en même temps se disputeraient sinon les mêmes `id`.
	const idBase = useId()
	const [indexActif, setIndexActif] = useState(-1)
	/*
	 * Loquet POSITIF : le menu s'ouvre sur un ÉVÉNEMENT (la frappe), jamais sur un
	 * ÉTAT (« il y a une valeur »). La primitive ne distingue pas une valeur TAPÉE
	 * d'une valeur ÉCRITE par l'appelant — pastille et `handleChange` passent par le
	 * même setter chez lui. Un loquet négatif lisait « il y a une valeur » comme
	 * « elle tape » : panneau ouvert sur un champ JAMAIS focalisé, donc sans blur
	 * pour le refermer, recouvrant les pastilles qu'il faut pouvoir retaper.
	 */
	const [ouvertParFrappe, setOuvertParFrappe] = useState(false)
	const [ancre, setAncre] = useState<AncrePanneau | null>(null)

	const nonVide = value.trim() !== ''
	const enErreur = messageErreur !== null
	// Dérivé de l'id du champ : un `aria-describedby` ne peut pas ne rien désigner.
	const idMessage = `${id}-erreur`
	// Fabriqué par le module qui rend le nœud, jamais recopié ici (§ Encapsulation).
	const idListe = idListeDe(idBase)

	// EN LIGNE, jamais par un `useEffect` : la seule mémoire du menu est le loquet.
	const menuOuvert = propositions !== undefined && nonVide && ouvertParFrappe
	const options: readonly string[] = menuOuvert ? (propositions ?? []) : []
	const aDesOptions = options.length > 0
	const afficheMessageVide = menuOuvert && !aDesOptions && texteAucuneProposition !== undefined
	const panneauVisible = aDesOptions || afficheMessageVide
	// Clampé en ligne : la liste rétrécit d'une frappe à l'autre.
	const indexEffectif = indexActif >= 0 && indexActif < options.length ? indexActif : -1

	/*
	 * Mesure à l'ouverture, avant peinture ; puis `resize` / `scroll` (en CAPTURE,
	 * pour un ancêtre) et `visualViewport.resize`, armés SEULEMENT menu ouvert. On
	 * repositionne, on ne ferme pas : le clavier virtuel émet `resize` à chaque
	 * frappe, et fermer là-dessus rendrait le menu inutilisable là où il sert.
	 */
	useLayoutEffect(() => {
		if (!panneauVisible) {
			return
		}

		function repositionner(): void {
			const champ = champRef.current
			if (champ === null) {
				return
			}
			const boite = champ.getBoundingClientRect()
			setAncre({ haut: boite.bottom, gauche: boite.left, largeur: boite.width })
		}

		repositionner()
		window.addEventListener('resize', repositionner)
		window.addEventListener('scroll', repositionner, true)
		window.visualViewport?.addEventListener('resize', repositionner)

		return () => {
			window.removeEventListener('resize', repositionner)
			window.removeEventListener('scroll', repositionner, true)
			window.visualViewport?.removeEventListener('resize', repositionner)
		}
	}, [panneauVisible])

	/** Sélection d'une option : `onChange` et RIEN d'autre — jamais un démarrage (CA-CHR-3, KR-009). */
	function selectionner(libelle: string): void {
		setOuvertParFrappe(false)
		setIndexActif(-1)
		onChange(libelle)
	}

	function handleChange(evenement: ChangeEvent<HTMLInputElement>): void {
		// LE seul endroit qui ouvre le menu — seul signal de « c'est elle qui tape ».
		if (propositions !== undefined) {
			setOuvertParFrappe(true)
			setIndexActif(-1)
		}
		onChange(evenement.target.value)
	}

	function handleBlur(): void {
		setOuvertParFrappe(false)
		setIndexActif(-1)
	}

	function handleKeyDown(evenement: KeyboardEvent<HTMLInputElement>): void {
		// Chemin des appelants sans `propositions`, mot pour mot celui d'avant
		// l'itération : rien d'autre n'est intercepté (KR-034).
		if (propositions === undefined) {
			if (evenement.key === 'Enter') {
				evenement.preventDefault()
				onValiderEntree?.()
			}
			return
		}

		if (evenement.key === 'Enter') {
			// TOUJOURS : dans un `<form>`, Entrée déclencherait une soumission native.
			evenement.preventDefault()
			const surlignee = indexEffectif >= 0 ? options[indexEffectif] : undefined
			if (surlignee !== undefined) {
				selectionner(surlignee)
				return
			}
			// Aucune option surlignée (dont zéro proposition) : validable comme avant.
			onValiderEntree?.()
			return
		}

		// Zéro option : flèches INERTES, pas même un `preventDefault()`.
		if (evenement.key === 'ArrowDown' || evenement.key === 'ArrowUp') {
			if (!aDesOptions) {
				return
			}
			evenement.preventDefault()
			const pas = evenement.key === 'ArrowDown' ? 1 : -1
			// Bornées, SANS bouclage : `-1` = retour à la saisie, `aria-activedescendant`
			// disparaît alors — « le focus DOM ne quitte jamais l'input ».
			setIndexActif(Math.min(Math.max(indexEffectif + pas, -1), options.length - 1))
			return
		}

		// `preventDefault()` SEULEMENT si le menu était ouvert : sinon Escape garde son
		// sens natif. La valeur, elle, n'est jamais vidée par la primitive.
		if (evenement.key === 'Escape' && panneauVisible) {
			evenement.preventDefault()
			setOuvertParFrappe(false)
			setIndexActif(-1)
		}
	}

	// Composition EXCLUSIVE : la bordure d'alerte et la bordure « saisie en
	// cours » ne cohabitent jamais. Deux classes de bordure en concurrence
	// laisseraient l'ordre source du module CSS décider laquelle gagne, et
	// l'ordre source d'un module CSS n'est pas un contrat.
	const classe = composerClasses([
		CLASSES_VARIANTE[variant],
		enErreur ? styles.champEnErreur : undefined,
		nonVide && !enErreur ? styles.champActif : undefined,
	])

	return (
		<>
			<input
				ref={champRef}
				id={id}
				type="text"
				className={classe}
				value={value}
				onChange={handleChange}
				onKeyDown={handleKeyDown}
				onBlur={propositions === undefined ? undefined : handleBlur}
				placeholder={placeholder}
				autoComplete="off"
				aria-label={ariaLabel}
				aria-invalid={enErreur ? true : undefined}
				aria-describedby={enErreur ? idMessage : undefined}
				role={propositions === undefined ? undefined : 'combobox'}
				// Dit au lecteur d'écran que la liste SE RESSERRE à la frappe plutôt que de
				// proposer un catalogue fixe — le comportement même de CA-CAT-4.
				aria-autocomplete={propositions === undefined ? undefined : 'list'}
				aria-expanded={propositions === undefined ? undefined : aDesOptions}
				aria-controls={aDesOptions ? idListe : undefined}
				aria-activedescendant={
					aDesOptions && indexEffectif >= 0
						? idOptionDe(idBase, indexEffectif)
						: undefined
				}
			/>
			{enErreur ? (
				<p id={idMessage} className={styles.messageErreur}>
					{messageErreur}
				</p>
			) : null}
			{panneauVisible ? (
				<PanneauPropositions
					idBase={idBase}
					options={options}
					indexActif={indexEffectif}
					saisie={value}
					texteAucuneProposition={texteAucuneProposition}
					ancre={ancre}
					onSelectionner={selectionner}
				/>
			) : null}
		</>
	)
}
