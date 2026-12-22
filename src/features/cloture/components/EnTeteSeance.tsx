import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'

import { BoutonValidationGuarde, ReferenceField } from '../../../brain/components'
import {
	DialogueConfirmation,
	LIBELLE_ANNULER,
} from '../../../brain/components/DialogueConfirmation'
import type { SeanceService } from '../../../brain/SeanceService'
import { useRenommerSeance } from '../hooks/useRenommerSeance'

import styles from './EnTeteSeance.module.css'

/**
 * Titre composé de l'écran Terminer la séance : nom de la création, sous-titre
 * de mode, et — pour une séance non terminée — le crayon qui ouvre le renommage
 * en place (cloture-it6.plan.md §3, CA-FIN-10). Logé dans `enTeteTitre` de
 * `CoquilleEcran`.
 *
 * `renommage` nul ⇒ aucun crayon, aucun état d'édition : la visibilité vient de
 * `RENOMMABLE_PAR_STATUT[statut]`, calculée par l'appelant (jamais du mode,
 * KR-024). Le sous-composant qui porte le hook n'est monté que si `renommage`
 * est non nul : si le statut passe à `terminé` pendant l'édition, le re-rendu
 * retire édition et dialogue ensemble.
 *
 * Le crayon est un `<button>` FRÈRE du bloc texte, dernier dans le DOM (ordre
 * sortie → titre → crayon), jamais dans un `<p>` ni dans un `<button>` (KR-062).
 */

export type RenommageEnTete = {
	readonly idSeance: string
	readonly seanceService: SeanceService
	readonly onRenommee: () => Promise<void>
}

export type ProprietesEnTeteSeance = {
	readonly reference: string
	readonly sousTitre: string
	readonly renommage: RenommageEnTete | null
}

const LIBELLE_CRAYON = 'Renommer la séance'
const LIBELLE_RENOMMER = 'Renommer'
const LIBELLE_CHAMP = 'Nom de la création'
const PLACEHOLDER_CHAMP = 'vache, mobile forêt…'
const TITRE_DIALOGUE = 'Renommer la séance ?'
const ID_CHAMP = 'renommer-seance-reference'

/** Tracé du crayon — glyphe d'édition, même traitement de trait que les icônes de la coquille. */
const TRACE_CRAYON = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'

function IconeCrayon() {
	return (
		<svg
			viewBox="0 0 24 24"
			width="22"
			height="22"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d={TRACE_CRAYON} />
		</svg>
	)
}

function TitreSeance({
	reference,
	sousTitre,
}: {
	readonly reference: string
	readonly sousTitre: string
}) {
	return (
		<div className={styles.texte}>
			<p className={styles.titreSeance}>{reference}</p>
			<p className={styles.sousTitre}>{sousTitre}</p>
		</div>
	)
}

function EnTeteRenommable({
	reference,
	sousTitre,
	renommage,
}: {
	readonly reference: string
	readonly sousTitre: string
	readonly renommage: RenommageEnTete
}) {
	const { idSeance, seanceService, onRenommee } = renommage
	const renommer = useRenommerSeance(seanceService, idSeance, reference, onRenommee)
	const { enEdition } = renommer
	const zoneChampRef = useRef<HTMLDivElement | null>(null)
	const crayonRef = useRef<HTMLButtonElement | null>(null)
	const etaitEnEditionRef = useRef(false)

	// Focus : dans le champ (valeur sélectionnée) à l'ouverture, sur le crayon à
	// la fermeture — impératif DOM, rien de dérivé.
	useEffect(() => {
		if (enEdition) {
			const champ = zoneChampRef.current?.querySelector('input')
			champ?.focus()
			champ?.select()
		} else if (etaitEnEditionRef.current) {
			crayonRef.current?.focus()
		}
		etaitEnEditionRef.current = enEdition
	}, [enEdition])

	function handleKeyDownChamp(evenement: KeyboardEvent<HTMLDivElement>): void {
		// Seulement depuis le champ — précaution : le dialogue, frère de cette zone,
		// n'y remonte pas ses touches, et son Échap ne ferme que lui.
		if (evenement.key === 'Escape' && evenement.target instanceof HTMLInputElement) {
			evenement.preventDefault()
			renommer.handleAnnulerEdition()
		}
	}

	if (!enEdition) {
		return (
			<div className={styles.ligne}>
				<TitreSeance reference={reference} sousTitre={sousTitre} />
				<button
					ref={crayonRef}
					type="button"
					className={styles.crayon}
					aria-label={LIBELLE_CRAYON}
					title={LIBELLE_CRAYON}
					onClick={renommer.handleOuvrir}
				>
					<IconeCrayon />
				</button>
			</div>
		)
	}

	return (
		<div className={styles.edition}>
			<div ref={zoneChampRef} onKeyDown={handleKeyDownChamp}>
				<ReferenceField
					id={ID_CHAMP}
					value={renommer.saisie}
					onChange={renommer.handleSaisie}
					onValiderEntree={renommer.handleValiderEntree}
					placeholder={PLACEHOLDER_CHAMP}
					variant="formulaire"
					ariaLabel={LIBELLE_CHAMP}
					messageErreur={renommer.champEnErreur ? renommer.manque : null}
				/>
			</div>
			<div className={styles.boutons}>
				<button
					type="button"
					className={styles.annuler}
					onClick={renommer.handleAnnulerEdition}
				>
					{LIBELLE_ANNULER}
				</button>
				<div className={styles.validation}>
					<BoutonValidationGuarde
						libellePret={LIBELLE_RENOMMER}
						manque={renommer.manque}
						avecIcone={false}
						onDeclencher={renommer.handleDeclencher}
						onTentativeBloquee={renommer.handleTentativeBloquee}
					/>
				</div>
			</div>
			<DialogueConfirmation
				ouvert={renommer.dialogueOuvert}
				titre={TITRE_DIALOGUE}
				corps={`« ${reference} » devient « ${renommer.nouveauNom} ». Le temps enregistré et le chronomètre ne sont pas touchés.`}
				libelleConfirmer={LIBELLE_RENOMMER}
				ton="primaire"
				onConfirmer={renommer.handleConfirmerDialogue}
				onAnnuler={renommer.handleAnnulerDialogue}
			/>
		</div>
	)
}

export function EnTeteSeance({ reference, sousTitre, renommage }: ProprietesEnTeteSeance) {
	if (renommage === null) {
		return <TitreSeance reference={reference} sousTitre={sousTitre} />
	}
	return <EnTeteRenommable reference={reference} sousTitre={sousTitre} renommage={renommage} />
}
