import { useId } from 'react'

import styles from './ControleSegmente.module.css'

/**
 * Contrôle segmenté — choisir **une** valeur parmi deux ou trois, sur des radios
 * natives et **zéro dépendance ajoutée**.
 *
 * Sémantique `radiogroup`, jamais `tablist` : ce contrôle choisit une VALEUR qui
 * filtre le panneau déjà affiché, il ne bascule pas entre des panneaux mutuellement
 * exclusifs. Les onglets « Rapport / Graphique / Moyennes » de CA-STA-1 demanderont
 * leur propre primitive — même fonction `seg()` au canonique, deux natures
 * (arbitrage de cadrage, `src/features/creneaux/specification.json`).
 *
 * **Radix a été rejeté** alors même que `docs/WORKFLOW.md` § Stack l'admettait
 * d'avance : le seul argument qui restait était la testabilité du clavier, et il
 * est tombé à la mesure — `@testing-library/user-event` implémente lui-même la
 * traversée d'un groupe de radios (`walkRadio`), appelée sur les quatre flèches.
 * En face, Radix n'apportait aucun comportement concret que les radios natives
 * n'aient déjà, et « use native form elements before rolling custom ones » est la
 * règle la plus forte.
 *
 * **Le `name` n'est PAS une prop — il est produit par `useId()` ICI** (KR-052). Un
 * groupe de radios se résout à l'échelle du DOCUMENT
 * (`ownerDocument.querySelectorAll('input[type=radio][name=…]')`), et `App.tsx`
 * garde toutes les couches de la pile MONTÉES (KR-026) : deux contrôles portant le
 * même `name` ne formeraient qu'un seul groupe, cocher ici décocherait un segment
 * dans une couche masquée, et les flèches y traverseraient. Silencieux, et
 * invisible à tout test qui monte un seul écran.
 *
 * **Libellé implicite** : chaque `<input>` est enveloppé dans son `<label>`, donc
 * aucun couple `for`/`id` — et donc aucune question d'échappement du « : » que
 * `useId()` met dans ses identifiants.
 *
 * **Pas de prop `ariaLabel`** : la `<legend>` porte à la fois le micro-libellé
 * visible et le nom accessible du groupe. Un `aria-label` le dédoublerait — y
 * compris en variante `filtre`, où la légende n'est que MASQUÉE VISUELLEMENT et
 * reste le nom accessible du `radiogroup`.
 *
 * **La prop `variante` est ADDITIVE** (itération 3 de `statistiques`, désaccords
 * nº 4 et nº 5) : son défaut `'formulaire'` rend exactement ce que rendait la
 * primitive avant elle, donc le formulaire de créneau ne bouge pas d'un pixel.
 * Elle ne porte que du STYLE — jamais du comportement (KR-048, sens inverse) :
 * les deux variantes ont le même DOM, les mêmes rôles, le même clavier, et ne
 * diffèrent que par deux classes CSS. Une variante qui changerait le balisage
 * ferait deux primitives sous un seul nom.
 *
 * Générique `V extends string` : sans lui, l'appelant élargirait à `string` puis
 * re-rétrécirait par une assertion, c'est-à-dire un cast déguisé sur une valeur que
 * le registre (`TYPES_CRENEAU`) type déjà.
 */

export type OptionSegment<V extends string> = {
	readonly valeur: V
	readonly libelle: string
}

export type ProprietesControleSegmente<V extends string> = {
	/** Micro-libellé visible ET nom accessible du groupe — un seul texte, une seule source. */
	readonly legende: string
	/**
	 * Habillage du contrôle :
	 *
	 *  · `'formulaire'` (défaut) — légende VISIBLE au-dessus des segments, pilules à
	 *    `--text-15`. C'est le champ « Type » du formulaire de créneau.
	 *  · `'filtre'` — légende masquée visuellement (elle reste le nom accessible du
	 *    `radiogroup`), pilules à `--text-13`, alignées sur la rangée d'onglets qui
	 *    la touche à l'écran des statistiques.
	 *
	 * Deux valeurs et pas un booléen `legendeMasquee` : la variante commande DEUX
	 * traits à la fois, et un second booléen les laisserait se combiner en quatre
	 * habillages dont deux ne sont dessinés nulle part.
	 */
	readonly variante?: 'formulaire' | 'filtre'
	readonly options: readonly OptionSegment<V>[]
	/** Valeur cochée. Contrôlé de bout en bout : l'état vit chez l'appelant. */
	readonly valeur: V
	readonly onChanger: (valeur: V) => void
}

export function ControleSegmente<V extends string>({
	legende,
	options,
	valeur,
	onChanger,
	variante = 'formulaire',
}: ProprietesControleSegmente<V>) {
	// Un `name` par INSTANCE, jamais par écran ni par prop (KR-052).
	const nom = useId()

	// Calcul EN LIGNE, jamais un `useEffect` qui recopierait la variante dans un
	// état (docs/WORKFLOW.md § Build Steps, étape 5) : il n'y a rien à synchroniser,
	// juste deux classes à choisir.
	const estFiltre = variante === 'filtre'
	const classesLegende = estFiltre ? `${styles.legende} ${styles.legendeMasquee}` : styles.legende
	const classesPastille = estFiltre
		? `${styles.pastille} ${styles.pastilleFiltre}`
		: styles.pastille

	return (
		// Le rôle implicite d'un `<fieldset>` est `group` : `radiogroup` est donc
		// explicite ici, jamais supposé (CA-FRM-4 « un seul actif » est porté par
		// l'ARIA natif des radios, mais le conteneur doit le déclarer).
		<fieldset className={styles.groupe} role="radiogroup">
			<legend className={classesLegende}>{legende}</legend>
			<div className={styles.segments}>
				{options.map((option) => (
					<label key={option.valeur} className={styles.segment}>
						{/*
						 * Masqué par CLIP, jamais `display:none` ni `visibility:hidden` :
						 * il doit rester focusable, sinon le groupe perd son arrêt de
						 * tabulation et ses flèches — c'est-à-dire tout ce que les radios
						 * natives apportaient.
						 */}
						<input
							className={styles.entree}
							type="radio"
							name={nom}
							value={option.valeur}
							checked={option.valeur === valeur}
							onChange={() => onChanger(option.valeur)}
						/>
						<span className={classesPastille}>{option.libelle}</span>
					</label>
				))}
			</div>
		</fieldset>
	)
}
