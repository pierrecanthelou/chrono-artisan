import type { ChangeEvent, KeyboardEvent } from 'react'

import styles from './ChampMontant.module.css'

/**
 * Champ de saisie d'un montant en euros — le nombre à gauche, la case « € » à
 * droite, et le motif d'erreur de CA-FRM-1 attaché au contrôle lui-même.
 *
 * Primitive de `brain/` depuis l'itération 1 de `catalogue` : promue depuis
 * `features/cloture/components/FormulaireSeance.tsx` (l.170-198 avant
 * déplacement) le jour où elle a eu un **second consommateur réel** (le champ
 * « Prix unitaire » de l'écran Modèle d'objet), jamais avant. Rendu inchangé à
 * l'octet près — aucun test existant de `cloture` n'a bougé pour le prouver.
 *
 * `messageErreur` est **requis**, contrairement à son homologue de
 * `ReferenceField` : le composant naît avec deux appelants, et les deux
 * déclarent leur intention plutôt que d'hériter d'un défaut. `null` ⇒ repos ;
 * une chaîne ⇒ bordure d'alerte, `aria-invalid`, `aria-describedby` et le
 * message rendu, **tous les quatre ensemble**. L'appelant ne rend ni le
 * paragraphe ni les attributs : les poser à deux endroits laisserait compiler un
 * `aria-describedby` pendant, c'est-à-dire un défaut d'accessibilité vert
 * (`catalogue-it1.plan.md` §8 désaccord 3).
 *
 * Le `<label htmlFor={id}>` reste chez l'appelant, et c'est délibéré : les deux
 * consommateurs ne nomment pas la même chose (« Prix / objet » à la clôture,
 * « Prix unitaire » au catalogue), et le libellé visible appartient à l'écran
 * qui le pose.
 *
 * Le suffixe était **en dur** jusqu'à l'itération 1 de `reglages`, au motif que le
 * produit n'avait pas de second suffixe : cette condition est levée le jour où
 * « €/h » existe (écran Réglages, SMIC horaire de référence). C'est donc une prop
 * **optionnelle** de défaut `'€'` — les deux appelants d'avant ne la passent pas et
 * rendent exactement le même DOM. Il reste `aria-hidden` dans les deux cas :
 * l'unité se lit dans le libellé, la répéter ferait annoncer « euro » à chaque
 * parcours du champ.
 *
 * Itération 1 de `reglages` : **deux** props optionnelles s'ajoutent pour le
 * troisième consommateur (le champ « SMIC horaire de référence ») — `suffixe` et
 * `onValiderSortieChamp`, toutes deux de comportement, **aucune de style**. Le
 * fichier CSS de cette primitive n'a donc pas bougé d'une ligne, et les trois
 * appelants rendent la même boîte.
 *
 * Une variante `'reference'` (valeur nue de 44 px, sans boîte au repos, fidèle au
 * canonique) a été livrée puis **retirée sur décision utilisatrice** (2026-08-20) :
 * l'écran Réglages porte le même champ que « Terminer la séance » et « Modèle
 * d'objet ». C'était l'objection que l'UX avait posée au tour 1 du raffinage — « ni
 * ChampMontant, ni ReferenceField n'ont de variante sans boîte, c'est un patron
 * neuf » — puis retirée au tour 2 pour un motif qui répondait à une autre question
 * (la sûreté technique de l'extension, pas la cohérence visuelle). Ne pas la
 * réintroduire sans arbitrage écrit : le canonique dessine bien un nombre nu, mais
 * il ne dessine aucune affordance d'édition, et c'est CA-SET-1 qui impose d'en
 * inventer une.
 */

/** Suffixe des deux appelants d'avant `reglages` — littéral inchangé. */
const SUFFIXE_DEFAUT = '€'

export type ProprietesChampMontant = {
	readonly id: string
	readonly value: string
	readonly onChange: (valeur: string) => void
	readonly placeholder: string
	/**
	 * `null` ⇒ repos. Sinon le message exact à afficher, relié au champ par
	 * `aria-describedby={`${id}-erreur`}`.
	 */
	readonly messageErreur: string | null
	/** Appelé quand Entrée est pressée dans le champ — le garde de validité reste chez l'appelant. */
	readonly onValiderEntree?: () => void
	/** Unité affichée à droite, `aria-hidden`. Défaut `'€'` — littéral inchangé. */
	readonly suffixe?: string
	/**
	 * Appelé quand le champ **perd le focus** — même contrat que `onValiderEntree` :
	 * la primitive relaie, le garde de validité reste chez l'appelant.
	 *
	 * Câblée sur l'`<input>`, **jamais** sur le `<div>` de boîte (motif
	 * `AjusteurPas.tsx` l.104). Un `onBlur` posé sur l'enveloppe supposerait
	 * « un seul `focusout` ⇒ fin de saisie », c'est-à-dire la topologie de focus
	 * interne de ce composant : le jour où il gagnerait un second focalisable, une
	 * saisie **en cours** partirait en commit, tous tests verts.
	 */
	readonly onValiderSortieChamp?: () => void
}

export function ChampMontant({
	id,
	value,
	onChange,
	placeholder,
	messageErreur,
	onValiderEntree,
	suffixe = SUFFIXE_DEFAUT,
	onValiderSortieChamp,
}: ProprietesChampMontant) {
	const enErreur = messageErreur !== null
	// Dérivé de l'id du champ, jamais transmis par l'appelant : c'est ce qui rend
	// impossible un `aria-describedby` qui ne désigne rien.
	const idMessage = `${id}-erreur`

	function handleChange(evenement: ChangeEvent<HTMLInputElement>): void {
		onChange(evenement.target.value)
	}

	function handleKeyDown(evenement: KeyboardEvent<HTMLInputElement>): void {
		if (evenement.key === 'Enter') {
			// Dans un `<form>`, Entrée déclencherait une soumission native EN PLUS du
			// rappel, donc deux gestes pour une frappe (même patron que
			// `ReferenceField`).
			evenement.preventDefault()
			onValiderEntree?.()
		}
	}

	function handleBlur(): void {
		onValiderSortieChamp?.()
	}

	return (
		<>
			<div
				className={enErreur ? [styles.boite, styles.boiteEnErreur].join(' ') : styles.boite}
			>
				<input
					id={id}
					type="text"
					inputMode="decimal"
					placeholder={placeholder}
					value={value}
					onChange={handleChange}
					onKeyDown={handleKeyDown}
					onBlur={handleBlur}
					className={styles.saisie}
					aria-invalid={enErreur ? true : undefined}
					aria-describedby={enErreur ? idMessage : undefined}
				/>
				<span className={styles.suffixe} aria-hidden="true">
					{suffixe}
				</span>
			</div>
			{enErreur ? (
				<p id={idMessage} className={styles.message}>
					{messageErreur}
				</p>
			) : null}
		</>
	)
}
