import { useRef, useState } from 'react'

import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { DialogueConfirmation } from '../../../brain/components/DialogueConfirmation'
import type { EcranCourant } from '../../../brain/Router'
import type { JourneeAutre, SeanceService } from '../../../brain/SeanceService'
import { formaterJourAbrege } from '../../../brain/utils/jourMois'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import type { JourISO } from '../../../brain/utils/temps'
import { useJourneesAutre } from '../hooks/useJourneesAutre'

import styles from './EcranTempsAutre.module.css'
import { LigneJourAutre } from './LigneJourAutre'

/**
 * Écran « Temps « Autre » » (itération 1 de `autre`, plan §3/§5 lot 3) —
 * liste antichronologique, sans borne (D6), des journées portant du temps
 * « Autre » (CA-AUT-1, CA-AUT-5, CA-AUT-6). Atteint depuis le bloc cumul de
 * l'Accueil rendu actionnable (`chronometre`, `BlocCumulJour.onOuvrir`), **absent
 * du menu** (CA-NAV-2 intact) — aucun `data-screen-label` « Autre » au canonique,
 * motif de liste emprunté à « Marché / Boutique » (l.409-431), écart assumé au
 * cadrage.
 *
 * `CoquilleEcran` standard : titre porté par la route (`routes.ts`), une seule
 * sortie par flèche de retour (CA-NAV-4). Écran-liste au sens de CA-NAV-8 : seul
 * le contenu défile, l'en-tête et sa sortie restent atteignables — jamais de
 * `overflow` sur `CoquilleEcran` lui-même, déjà porté par `.contenu`
 * (`CoquilleEcran.module.css`, inchangé par ce lot).
 *
 * `useJourneesAutre` lit `SeanceService.listerJourneesAutre` au montage — **déjà
 * triée, sans borne, par le service** (D6) : cet écran ne trie rien, ne
 * recalcule aucun cumul, ne lit ni n'écrit aucune clé de persistance en direct.
 *
 * `handleAjuster` appelle `SeanceService.ajusterAutreDuJour` puis ne rafraîchit
 * QUE si `{ ok: true }` : le refus CA-AUT-6 (`{ ok: false, motif:
 * 'autre-en-cours' }`) ne devrait jamais être atteint depuis cet écran —
 * `LigneJourAutre` désactive le champ AVANT tout appel dès que
 * `journee.autreEnCours` — mais la garde reste au bon endroit si jamais l'appel
 * survient quand même (double-clic entre deux lectures) : aucune navigation,
 * aucune écriture supplémentaire, la lecture se recale au prochain rafraîchissement.
 *
 * Formatage de date : `formaterJourAbrege` (`brain/utils/jourMois.ts`), **promue
 * depuis `brain/`** à cette itération (revue tech-lead, majeur nº 2) — c'était la
 * quatrième rédaction verbatim du même calcul (après `cloture`, qui l'a promue
 * avec elle) ; CLAUDE.md § Architecture interdit l'import entre deux features,
 * jamais l'utilitaire partagé de `brain/utils/` que docs/WORKFLOW.md § File
 * Organization demande dès un second consommateur.
 *
 * **Retrait d'un ajustement** (it2, lot 2, plan §3/§5) — `DialogueConfirmation`
 * monté ICI, une seule instance pour tout l'écran (§8 désaccord 6 : un
 * `DialogueRetraitAjustement` à un seul appelant serait une dette). Le jour ciblé
 * vit en état local (`journeeCiblee`, la journée entière plutôt que le seul
 * `JourISO` : le corps du dialogue a besoin de `mesureMs` sans relire la liste).
 * `handleConfirmerRetrait` appelle `ajusterAutreDuJour(jour, null)` — verrou
 * `useRef` posé AVANT l'`await`, relâché en `finally` (KR-009, patron
 * `creneaux/components/DialogueSuppressionCreneau.tsx`). Le rafraîchissement de
 * la liste suit la résolution de l'écriture, jamais avant ; le dialogue se ferme
 * dans tous les cas (résolution ou rejet), même patron que le refus du champ
 * ci-dessus.
 */

export type ProprietesEcranTempsAutre = {
	readonly ecran: EcranCourant
	readonly seanceService: SeanceService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
}

const TEXTE_VIDE = 'Pas encore de journée enregistrée — elle apparaît dès ta première séance.'
const TITRE_RETRAIT = "Retirer l'ajustement ?"
const CTA_RETRAIT = 'Retirer'

export function EcranTempsAutre({
	ecran,
	seanceService,
	onSortir,
}: ProprietesEcranTempsAutre): JSX.Element {
	const { chargement, journees, rafraichir } = useJourneesAutre(seanceService)
	const [journeeCiblee, setJourneeCiblee] = useState<JourneeAutre | null>(null)
	// KR-009 : posé avant l'`await`, relâché dans le `finally` — même patron que
	// `DialogueSuppressionCreneau.soumettreSupprimer`.
	const soumissionEnCoursRef = useRef(false)

	function handleAjuster(jour: JourISO, dureeMs: number): void {
		void seanceService
			.ajusterAutreDuJour(jour, dureeMs)
			.then((resultat) => {
				if (resultat.ok) {
					return rafraichir()
				}
				// Refus CA-AUT-6 : aucune écriture n'a eu lieu, aucune navigation. Ne
				// devrait pas survenir depuis cet écran (`LigneJourAutre` désactive le
				// champ avant tout appel) — voir docbloc du fichier.
				return undefined
			})
			.catch(() => {
				// Rejet (écriture en échec) ignoré, même patron que `useRafraichirAuRetour` :
				// la liste reste affichée telle quelle plutôt que de casser l'écran.
			})
	}

	function handleOuvrirRetrait(jour: JourISO): void {
		const journee = journees.find((candidate) => candidate.jour === jour) ?? null
		setJourneeCiblee(journee)
	}

	async function soumettreRetrait(): Promise<void> {
		// Retour anticipé SANS toucher `journeeCiblee` : un second clic pendant
		// l'`await` du premier ne doit ni relancer l'écriture (KR-009), ni fermer
		// le dialogue à sa place -- seul l'appel qui a vraiment posé le verrou
		// le referme, dans son propre `finally` ci-dessous.
		if (soumissionEnCoursRef.current || journeeCiblee === null) {
			return
		}
		soumissionEnCoursRef.current = true
		const jour = journeeCiblee.jour
		try {
			const resultat = await seanceService.ajusterAutreDuJour(jour, null)
			// Le refus se LIT, comme dans `handleAjuster` : le contrat le rend en
			// donnée pour ça, et rafraîchir sur un refus relirait une liste que rien
			// n'a changée (revue de PR d'it2). Branche inatteignable depuis cet écran,
			// qui désactive déjà le bouton quand « Autre » tourne — c'est une garde de
			// contrat, pas un chemin d'écran.
			if (!resultat.ok) {
				return
			}
			await rafraichir()
		} finally {
			soumissionEnCoursRef.current = false
			// Fermeture après résolution (succès ou rejet) -- jamais avant : même
			// patron que `handleAjuster`, qui ne rafraîchit qu'après la résolution
			// de l'écriture.
			setJourneeCiblee(null)
		}
	}

	function handleConfirmerRetrait(): void {
		soumettreRetrait().catch(() => {
			// Rejet (écriture en échec) ignoré — même patron que `handleAjuster` : la
			// liste reste affichée telle quelle plutôt que de casser l'écran.
		})
	}

	function handleAnnulerRetrait(): void {
		// Ignoré si une confirmation est déjà en vol — l'écriture va aboutir quoi
		// qu'il arrive, même garde que `DialogueSuppressionCreneau.handleAnnuler`.
		if (soumissionEnCoursRef.current) {
			return
		}
		setJourneeCiblee(null)
	}

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	const corps =
		journees.length === 0 ? (
			<div className={styles.liste}>
				<div className={styles.ligneVide}>{TEXTE_VIDE}</div>
			</div>
		) : (
			<ul className={styles.liste}>
				{journees.map((journee) => (
					<li key={journee.jour} className={styles.element}>
						<LigneJourAutre
							journee={journee}
							label={formaterJourAbrege(journee.jour)}
							onAjuster={handleAjuster}
							onRetirer={handleOuvrirRetrait}
						/>
					</li>
				))}
			</ul>
		)

	return (
		<CoquilleEcran ecran={ecran} onSortir={onSortir}>
			{corps}
			<DialogueConfirmation
				ouvert={journeeCiblee !== null}
				titre={TITRE_RETRAIT}
				corps={
					journeeCiblee !== null
						? `Ce jour retrouvera son temps mesuré (${formaterDureeHeuresMinutes(journeeCiblee.mesureMs)}). Aucun temps chronométré n'est effacé.`
						: ''
				}
				libelleConfirmer={CTA_RETRAIT}
				ton="destructif"
				onConfirmer={handleConfirmerRetrait}
				onAnnuler={handleAnnulerRetrait}
			/>
		</CoquilleEcran>
	)
}
