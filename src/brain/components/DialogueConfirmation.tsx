import * as Dialog from '@radix-ui/react-dialog'
import { useRef } from 'react'

import styles from './DialogueConfirmation.module.css'

/**
 * Dialogue de confirmation — le patron unique de toute action dangereuse du
 * produit (CLAUDE.md § Dangerous Actions : supprimer, terminer, archiver,
 * modifier passent tous par ici, sur tous les écrans).
 *
 * **Point d'audit unique de Radix (KR-016).** C'est le premier et le seul
 * fichier du dépôt autorisé à importer `@radix-ui/*` : `eslint.config.js` pose
 * `no-restricted-imports` sur tout `src/` et n'en exempte que celui-ci — un
 * second import romprait CA-TEC-2 et échoue au lint (preuve :
 * `src/brain/tests/eslint-rules.test.ts`). Radix n'apporte ici QUE du
 * comportement — piège de focus, `Escape`, rôles ARIA — jamais une feuille de
 * style, un thème ni une police : tout le rendu vient de
 * `DialogueConfirmation.module.css` et des tokens de `src/styles/tokens/`.
 *
 * **L'appelant possède l'ouverture.** Aucun état interne, aucune async, aucun
 * service, aucune persistance : `ouvert` est une prop, et le verrou
 * anti-double-soumission (KR-009) reste chez l'appelant, exécuté après
 * `onConfirmer`. Une primitive de `brain/` qui `await` deviendrait une seconde
 * source de vérité sur une donnée qu'elle ne possède pas.
 */

/**
 * Registre de couleur du dialogue. Deux tons, pas trois : « ce que je fais est
 * réversible » et « ce que je fais ne l'est pas ». Le ton pilote le titre ET le
 * bouton de confirmation ensemble — jamais l'un sans l'autre, sinon un dialogue
 * pourrait annoncer une chose et en colorer une autre.
 */
export type TonDialogue = 'primaire' | 'destructif'

export type ProprietesDialogueConfirmation = {
	/** Ouverture possédée par l'appelant — le dialogue ne se ferme jamais tout seul. */
	readonly ouvert: boolean
	/** Nomme l'action, rendu dans `Dialog.Title` (nom accessible du dialogue). */
	readonly titre: string
	/**
	 * Décrit ce qui va se passer **et ce qui ne se passera pas**. Rendu dans
	 * `Dialog.Description` : hors de là, Radix avertit en développement et le
	 * dialogue perd son `aria-describedby`.
	 */
	readonly corps: string
	/** Libellé du bouton de confirmation — jamais « OK », il nomme l'action. */
	readonly libelleConfirmer: string
	/** Couleur du titre et du bouton de confirmation. Requis : pas de défaut implicite. */
	readonly ton: TonDialogue
	readonly onConfirmer: () => void
	/**
	 * Chemin d'annulation. Appelé par le bouton « Annuler », par `Escape` et par
	 * un clic sur le voile — les trois gestes valent la même chose, et aucun
	 * d'eux ne peut déclencher `onConfirmer`.
	 */
	readonly onAnnuler: () => void
}

/**
 * Libellé du chemin d'annulation — texte de produit figé, jamais une prop : le
 * même mot sur tous les écrans est ce qui fait de la confirmation un patron
 * reconnaissable plutôt qu'une phrase à relire à chaque fois.
 */
export const LIBELLE_ANNULER = 'Annuler'

/**
 * Classes du titre et du bouton de confirmation, par ton — deux tables plutôt
 * qu'un ternaire, même patron que `LIBELLE_SORTIE`/`TRACE_SORTIE` dans
 * `CoquilleEcran` : ajouter un ton sans lui donner ses deux classes devient une
 * erreur de types, pas un dialogue à moitié coloré.
 *
 * Les couleurs elles-mêmes vivent dans le module CSS, donc dans les tokens :
 * `ton` choisit un rôle, il ne transporte jamais une teinte.
 *
 * `string | undefined` et non `string` : `vite/client` déclare un module CSS
 * comme un index de chaînes, que `noUncheckedIndexedAccess` rend optionnel. Ce
 * qui compte ici n'est pas la nullabilité de la valeur — c'est l'exhaustivité
 * sur `TonDialogue`, et elle, le `Record` la tient.
 */
type TableDeClasses = Readonly<Record<TonDialogue, string | undefined>>

const CLASSE_TITRE: TableDeClasses = {
	primaire: styles.titrePrimaire,
	destructif: styles.titreDestructif,
}

const CLASSE_CONFIRMER: TableDeClasses = {
	primaire: styles.confirmerPrimaire,
	destructif: styles.confirmerDestructif,
}

export function DialogueConfirmation({
	ouvert,
	titre,
	corps,
	libelleConfirmer,
	ton,
	onConfirmer,
	onAnnuler,
}: ProprietesDialogueConfirmation): JSX.Element {
	const refAnnuler = useRef<HTMLButtonElement | null>(null)
	/**
	 * Élément qui avait le focus à l'ouverture — capturé dans
	 * `handleOpenAutoFocus`, restauré dans `handleCloseAutoFocus`. Radix pose un
	 * `onCloseAutoFocus` par défaut qui vise `Dialog.Trigger`, jamais rendu ici
	 * (l'ouverture reste possédée par l'appelant, ci-dessus) : sans cette
	 * capture, le focus ne reviendrait à personne à la fermeture. La clause « à
	 * la fermeture, le focus revient au contrôle qui a ouvert le dialogue » est
	 * une garantie du contrat, elle vit dans le contrat.
	 */
	const refDeclencheur = useRef<HTMLElement | null>(null)

	/**
	 * `Escape` et le clic sur le voile passent tous deux par là. Le bouton
	 * « Annuler », lui, appelle `onAnnuler` directement et n'est PAS un
	 * `Dialog.Close` : il le serait que chaque clic déclencherait `onAnnuler`
	 * deux fois — une par le gestionnaire, une par la fermeture.
	 */
	function handleOpenChange(prochainOuvert: boolean): void {
		if (!prochainOuvert) {
			onAnnuler()
		}
	}

	/**
	 * Focus initial **toujours** sur « Annuler », quel que soit `ton` (plan
	 * cloture-it2 § 8, désaccord 8). Sans branche conditionnelle : une touche
	 * encore enfoncée au moment où le focus se déplace se relâche sur le bouton
	 * nouvellement focalisé — sur le bouton de confirmation, l'action se
	 * déclencherait sans que personne ne l'ait confirmée, ce qui retirerait à la
	 * confirmation la garantie même qui la justifie. Le risque ne dépend pas du
	 * ton, l'arbitrage non plus.
	 *
	 * Le focus est posé explicitement plutôt que laissé au premier élément
	 * tabulable : l'ordre du DOM place le bouton de confirmation en premier
	 * (fidélité au design canonique), et les deux ne doivent pas se contredire.
	 */
	function handleOpenAutoFocus(evenement: Event): void {
		// Capturé AVANT `preventDefault()` : `FocusScope` (Radix) mémorise
		// `previouslyFocusedElement` puis dispatche cet évènement avant de
		// déplacer le focus lui-même — l'élément qui a ouvert le dialogue est
		// donc encore actif à cet instant précis.
		refDeclencheur.current =
			document.activeElement instanceof HTMLElement ? document.activeElement : null
		evenement.preventDefault()
		refAnnuler.current?.focus()
	}

	/**
	 * Rend le focus au contrôle qui a ouvert le dialogue, quel que soit le geste
	 * de fermeture (confirmation ou annulation) — la navigation déclenchée par
	 * `onConfirmer` démonte l'écran avant que ce focus ne compte, donc rien à
	 * distinguer ici. `preventDefault()` court-circuite le `Dialog.Trigger` par
	 * défaut de Radix, qui n'existe pas dans ce composant.
	 */
	function handleCloseAutoFocus(evenement: Event): void {
		evenement.preventDefault()
		refDeclencheur.current?.focus()
	}

	return (
		<Dialog.Root open={ouvert} onOpenChange={handleOpenChange}>
			<Dialog.Portal>
				<Dialog.Overlay className={styles.voile} />
				<Dialog.Content
					className={styles.panneau}
					onOpenAutoFocus={handleOpenAutoFocus}
					onCloseAutoFocus={handleCloseAutoFocus}
				>
					<Dialog.Title className={[styles.titre, CLASSE_TITRE[ton]].join(' ')}>
						{titre}
					</Dialog.Title>
					<Dialog.Description className={styles.corps}>{corps}</Dialog.Description>
					{/*
					 * Confirmation d'abord, annulation ensuite — l'ordre du design
					 * canonique, identique sur Archiver et Supprimer. Il ne s'inverse
					 * pas : deux dialogues du même produit qui rangent leurs boutons
					 * dans deux ordres différents finissent par faire cliquer le
					 * mauvais. Le focus, lui, part sur « Annuler » (ci-dessus).
					 */}
					<div className={styles.actions}>
						<button
							type="button"
							className={[styles.action, CLASSE_CONFIRMER[ton]].join(' ')}
							onClick={onConfirmer}
						>
							{libelleConfirmer}
						</button>
						<button
							type="button"
							ref={refAnnuler}
							className={[styles.action, styles.annuler].join(' ')}
							onClick={onAnnuler}
						>
							{LIBELLE_ANNULER}
						</button>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	)
}
