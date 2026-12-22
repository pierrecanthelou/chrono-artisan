import { useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { DialogueConfirmation } from './DialogueConfirmation'

import styles from './BoutonActionDangereuse.module.css'

/**
 * Bouton pleine largeur d'une action dangereuse (CLAUDE.md § Dangerous Actions),
 * avec son `DialogueConfirmation` et son verrou anti-double-soumission.
 *
 * Primitive de `brain/` depuis l'itération 3 de `catalogue` : promue depuis
 * `features/cloture/components/BlocActionsSeance.tsx` le jour où elle a eu un
 * **second consommateur réel** (la fiche de modèle du Catalogue), jamais avant —
 * même précédent que `BoutonValidationGuarde`/`ChampMontant` promus à
 * l'itération 1 (`catalogue-it3.plan.md` §8 désaccord 4).
 *
 * **Ce qui a été promu, et ce qui ne l'a pas été.** Seule la part sans service :
 * le bouton, son dialogue, le verrou. Aucun service, aucun identifiant, aucun
 * texte en dur — `BlocActionsSeance` garde `SeanceService`, ses libellés et ses
 * icônes ; promouvoir le bloc entier aurait importé `SeanceService` dans un
 * composant `brain/` consommé par `catalogue`, couplage pire que la copie.
 *
 * **L'ouverture est possédée ici, à la différence de `DialogueConfirmation`.**
 * Le dialogue n'a de sens qu'attaché à ce bouton : c'est le bouton qui l'ouvre,
 * et seule la résolution d'`onConfirmer` le ferme. Rien de cet état n'intéresse
 * l'appelant, qui n'apprend que deux choses — ce qu'il doit écrire
 * (`onConfirmer`) et que c'est écrit (`onResolu`).
 *
 * **Verrou KR-009** : `useRef<boolean>` posé avant l'`await`, relâché dans le
 * `finally` — même patron que `useFormulaireSeance.soumettre`. Il est **par
 * instance**, jamais partagé : deux boutons montés côte à côte ont deux verrous
 * indépendants (test dédié). Il couvre aussi le chemin d'annulation : une
 * confirmation en vol ignore Annuler/Échap/voile, l'écriture va aboutir quoi
 * qu'il arrive.
 *
 * **Ordre des effets à la résolution** : dialogue fermé, PUIS `onResolu()` —
 * navigation après résolution de la persistance, dans l'ordre (CLAUDE.md), et
 * avant tout re-rendu (KR-024). Un `onConfirmer` rejeté ferme le dialogue sans
 * appeler `onResolu` : rien n'a été écrit, rien à annoncer.
 */

export type ProprietesBoutonActionDangereuse = {
	/** Texte du bouton — porte à lui seul son nom accessible (l'icône est ornementale). */
	readonly libelle: string
	/** Tracé SVG de l'appelant, `aria-hidden` de son côté ; dimensionné par le module CSS. */
	readonly icone: ReactNode
	/**
	 * Registre de couleur, mappé 1:1 sur le `ton` du dialogue : `primaire` ⇒
	 * réversible (contour vert doux, retour utilisateur 2026-08-16), `destructif`
	 * ⇒ irréversible (contour d'alerte). Le bouton et son dialogue ne peuvent
	 * donc jamais annoncer deux registres différents pour une même action.
	 */
	readonly ton: 'primaire' | 'destructif'
	readonly titreDialogue: string
	readonly corpsDialogue: string
	readonly libelleConfirmer: string
	/** Verrou KR-009 posé avant l'await, relâché en finally. Résolue ⇒ dialogue fermé, puis onResolu(). */
	readonly onConfirmer: () => Promise<void>
	readonly onResolu: () => void
}

/**
 * Classe du bouton par ton — une table plutôt qu'un ternaire, même patron que
 * `CLASSE_TITRE`/`CLASSE_CONFIRMER` dans `DialogueConfirmation` : ajouter un ton
 * sans lui donner sa classe devient une erreur de types, pas un bouton incolore.
 *
 * `string | undefined` et non `string` : `vite/client` déclare un module CSS
 * comme un index de chaînes, que `noUncheckedIndexedAccess` rend optionnel. Ce
 * qui compte ici est l'exhaustivité sur le ton, et le `Record` la tient.
 */
type TableDeClasses = Readonly<Record<ProprietesBoutonActionDangereuse['ton'], string | undefined>>

const CLASSE_TON: TableDeClasses = {
	primaire: styles.tonPrimaire,
	destructif: styles.tonDestructif,
}

export function BoutonActionDangereuse({
	libelle,
	icone,
	ton,
	titreDialogue,
	corpsDialogue,
	libelleConfirmer,
	onConfirmer,
	onResolu,
}: ProprietesBoutonActionDangereuse): JSX.Element {
	const [ouvert, setOuvert] = useState(false)
	const soumissionEnCoursRef = useRef(false)

	/**
	 * Ne rejette jamais : le rejet d'`onConfirmer` est absorbé ici exactement
	 * comme il l'était par le `.catch(() => {})` du site d'appel avant promotion —
	 * le dialogue se ferme, `onResolu` n'est pas appelé. Un appelant qui veut
	 * signaler l'échec le fait dans son propre `onConfirmer`, qui est le seul à
	 * savoir ce qu'il tentait d'écrire.
	 */
	async function soumettre(): Promise<void> {
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			await onConfirmer()
			setOuvert(false)
			onResolu()
		} catch {
			setOuvert(false)
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleConfirmer(): void {
		// `void` et non `.catch()` : `soumettre` ne rejette jamais (try/catch/finally
		// complet ci-dessus), il n'y aurait rien à rattraper.
		void soumettre()
	}

	function handleAnnuler(): void {
		// Les trois gestes d'annulation (Échap, voile, bouton Annuler) passent tous
		// par `onAnnuler` et aboutissent ici. Ignoré si une confirmation est déjà en
		// vol (verrou posé) : l'écriture va aboutir quoi qu'il arrive.
		if (soumissionEnCoursRef.current) {
			return
		}
		setOuvert(false)
	}

	return (
		<>
			<button
				type="button"
				className={[styles.bouton, CLASSE_TON[ton]].join(' ')}
				onClick={() => setOuvert(true)}
			>
				{icone}
				<span>{libelle}</span>
			</button>
			<DialogueConfirmation
				ouvert={ouvert}
				titre={titreDialogue}
				corps={corpsDialogue}
				libelleConfirmer={libelleConfirmer}
				ton={ton}
				onConfirmer={handleConfirmer}
				onAnnuler={handleAnnuler}
			/>
		</>
	)
}
