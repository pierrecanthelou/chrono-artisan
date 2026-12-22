import { useMemo, useRef, useState } from 'react'

import { ReferenceField, TEXTE_AUCUNE_PROPOSITION } from '../../../brain/components'
import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { resserrerParSaisie } from '../../../brain/modele/raccourcis'
import type { ModeleService } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import { useSuggestionsReference } from '../hooks/useSuggestionsReference'

import styles from './EcranNouvelleSeance.module.css'

/**
 * Écran « Nouvelle séance » (modale, `src/routes.ts`) — CA-LST-5, CA-NAV-3,
 * CA-NAV-4, CA-NAV-5, CA-NAV-7, CA-FRM-6. Contrat de design
 * `.claude/raffinage/production-it3.plan.md` §3, ordre vertical relevé sur
 * `project/Atelier Artisan.dc.html` l.295-313 : libellé « Référence » → champ
 * (`ReferenceField` promu, variant `formulaire`, menu d'autocomplétion câblé à
 * l'itération 2 d'`autocompletion-reference` — branche A,
 * `.claude/raffinage/autocompletion-reference-it2.plan.md` §3 : le message
 * « Aucune proposition… » est porté par le panneau du menu)
 * → CTA primaire « Créer et démarrer » → CTA secondaire outline « Créer sans
 * démarrer ».
 *
 * Demande utilisatrice du 2026-08-28 : la rangée de pastilles est RETIRÉE, avec
 * son texte d'invitation et son plafond `LIMITE_RACCOURCIS`. Elle proposait
 * l'intersection stricte du catalogue et du classement de fréquence AVANT toute
 * frappe, et l’artisane ne s'en servait pas. Ce qui RESTE : le menu
 * d'autocomplétion, sur le vivier complet, filtré et tronqué à la frappe par
 * `resserrerParSaisie(vivier, reference, LIMITE_PROPOSITIONS)` — l'affordance
 * demandée le 2026-08-21 (doc de critères § 14, points 10 et 11). CA-CAT-4 est
 * amendé en conséquence, CA-CHR-4 abrogé.
 *
 * Porte de chargement unique (même patron qu'`EcranAccueil`/`EcranProduction`) :
 * un seul retour anticipé le temps que `useSuggestionsReference` résolve, pour
 * ne jamais afficher le champ avant de savoir quoi proposer.
 *
 * Verrou anti-double-tap **partagé** par les deux CTA (KR-009, contrat de design
 * §3) : `useRef<boolean>`, posé avant l'`await`, relâché dans le `finally` — deux
 * verrous distincts laisseraient un tap sur chacun créer deux séances. Les deux
 * CTA restent bloqués (`aria-disabled`, atténués) tant que la référence est vide,
 * même motif que l'aplat de l'Accueil (CA-CHR-3, comportement répliqué).
 *
 * `onCreee()` est appelé après résolution de l'écriture (CLAUDE.md), les deux CTA
 * confondus — câblé par `App.tsx` sur le même `router.retour()` que `onSortir`
 * (croix), exactement comme `EcranCloture.onSortir`/`onEnregistree`.
 */

const LIBELLE_REFERENCE = 'Référence'
const PLACEHOLDER_REFERENCE = 'vache, mobile forêt…'
const LIBELLE_CREER_DEMARRER = 'Créer et démarrer'
const LIBELLE_CREER_SANS_DEMARRER = 'Créer sans démarrer'
// Plafond du menu d'autocomplétion (CA-CAT-4) — mise en page, valeur héritée
// de l'ancien LIMITE_SUGGESTIONS. Seul plafond de l'écran depuis le retrait de
// la rangée de pastilles (2026-08-28) et de son `LIMITE_RACCOURCIS`.
const LIMITE_PROPOSITIONS = 4

/** Tracé de lecture — identique à celui de l'aplat d'action de l'Accueil et du
 * CTA « Enregistrer et démarrer » de `BlocDemarrageSeance` (feature `cloture`,
 * dupliqué ici : aucun import inter-features, KR-008). */
const TRACE_LECTURE = 'M6 3l14 9-14 9z'

function IconeLecture() {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d={TRACE_LECTURE} />
		</svg>
	)
}

export type ProprietesEcranNouvelleSeance = {
	readonly ecran: EcranCourant
	readonly seanceService: SeanceService
	/**
	 * Source des suggestions (`useSuggestionsReference`, itération 6 de
	 * `catalogue`) — **requise**, jamais optionnelle : un défaut silencieux
	 * retomberait sur des suggestions non filtrées par le catalogue actif.
	 */
	readonly modeleService: ModeleService
	/** Croix de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Appelé après résolution de l'écriture, les deux CTA confondus (CA-FRM-6) —
	 * navigation après persistance (CLAUDE.md). **Requis**, pas optionnel, comme
	 * les autres callbacks de navigation du produit : un défaut no-op laisserait
	 * L’artisane bloquée sur la modale après une création réussie, silencieusement.
	 */
	readonly onCreee: () => void
}

export function EcranNouvelleSeance({
	ecran,
	seanceService,
	modeleService,
	onSortir,
	onCreee,
}: ProprietesEcranNouvelleSeance) {
	const { chargement, vivier } = useSuggestionsReference(modeleService)
	const [reference, setReference] = useState('')
	const referenceVide = reference.trim() === ''
	const suggestions = useMemo(
		() => resserrerParSaisie(vivier, reference, LIMITE_PROPOSITIONS),
		[vivier, reference],
	)

	// Verrou anti-double-tap PARTAGE par les deux CTA (KR-009, contrat de design
	// §3) — jamais deux `useRef` distincts, qui laisseraient un tap sur chacun
	// créer deux séances.
	const soumissionEnCoursRef = useRef(false)

	async function soumettre(demarrer: boolean): Promise<void> {
		if (referenceVide || soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			if (demarrer) {
				await seanceService.creerEtDemarrer(reference)
			} else {
				await seanceService.creerSansDemarrer(reference)
			}
			onCreee()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleCreerEtDemarrer(): void {
		soumettre(true).catch(() => {
			// L'écriture est atomique (`ecrireAtomiquement`) : un rejet ne laisse rien
			// à moitié posé, la référence reste dans le champ (même arbitrage que
			// `handleSoumission` d'`EcranAccueil`). Le `.catch()` évite une rejection
			// non gérée.
		})
	}

	function handleCreerSansDemarrer(): void {
		soumettre(false).catch(() => {
			// Même arbitrage que ci-dessus.
		})
	}

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	return (
		<CoquilleEcran ecran={ecran} onSortir={onSortir}>
			<div className={styles.corps}>
				<p className={styles.libelleReference}>{LIBELLE_REFERENCE}</p>
				<ReferenceField
					id="reference-nouvelle-seance"
					variant="formulaire"
					value={reference}
					onChange={setReference}
					onValiderEntree={handleCreerEtDemarrer}
					placeholder={PLACEHOLDER_REFERENCE}
					propositions={suggestions}
					texteAucuneProposition={TEXTE_AUCUNE_PROPOSITION}
				/>
				<button
					type="button"
					className={styles.boutonPrimaire}
					aria-disabled={referenceVide ? 'true' : undefined}
					onClick={handleCreerEtDemarrer}
				>
					<IconeLecture />
					<span>{LIBELLE_CREER_DEMARRER}</span>
				</button>
				<button
					type="button"
					className={styles.boutonSecondaire}
					aria-disabled={referenceVide ? 'true' : undefined}
					onClick={handleCreerSansDemarrer}
				>
					{LIBELLE_CREER_SANS_DEMARRER}
				</button>
			</div>
		</CoquilleEcran>
	)
}
