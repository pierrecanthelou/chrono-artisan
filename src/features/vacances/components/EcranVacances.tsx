import { useCallback, useEffect, useRef, useState } from 'react'

import { LigneBalayable } from '../../../brain/components'
import { CoquilleEcran, focaliserSortieAccessible } from '../../../brain/components/CoquilleEcran'
import { useRafraichirAuRetour } from '../../../brain/hooks/useRafraichirAuRetour'
import type { EcranCourant } from '../../../brain/Router'
import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'
import { LIBELLE_BALAYAGE_SUPPRIMER } from '../utils/textesPeriode'

import { DialogueSuppressionPeriode } from './DialogueSuppressionPeriode'
import styles from './EcranVacances.module.css'
import { LignePeriode } from './LignePeriode'

/**
 * Écran « Vacances » (CA-LST-1, CA-LST-5, CA-LST-6) — liste des périodes de
 * fermeture d'atelier, la plus récemment créée en tête (CA-FRM-6). Contrat de
 * design `.claude/raffinage/vacances-it1.plan.md` §3, §5 lot 2, canonique
 * `project/Atelier Artisan.dc.html` l.459-480.
 *
 * `useRafraichirAuRetour(auSommet, rafraichir)` (KR-053, primitive existante
 * de `brain/hooks/`) : le formulaire de création n'est jamais démonté sous
 * cette liste (`App.tsx` empile sans démonter) — une période créée
 * n'apparaîtrait pas à jour sans ce rafraîchissement.
 *
 * **Phrase permanente, puis état vide — jamais fusionnés** (§3, registre des
 * désaccords #4) : la phrase reste affichée y compris quand la liste est
 * vide, l'état vide de CA-LST-6 est un texte actionnable distinct, rendu
 * APRÈS elle.
 *
 * **La ligne s'ouvre depuis it2** (CA-LST-2, `.claude/raffinage/
 * vacances-it2.plan.md` §5 lot 2) : `LignePeriode` porte un `<button>`,
 * `onOuvrirPeriode` est transmis tel quel à chaque ligne — même patron que
 * `onOuvrirCreneau`/`EcranCreneaux`.
 *
 * Aucune logique extraite en hook séparé pour *cet* écran-ci — le dossier
 * `hooks/` de la feature ne porte que la lecture d'édition
 * (`usePeriodeExistante`, it2) : le chargement au montage est inline, même
 * mécanique que `useListeCreneaux` (`monteRef`, `.catch()` sur l'appel
 * initial pour ne jamais laisser `chargement` bloqué à `true`).
 *
 * **Balayage et suppression** (KR-039, BUG-070, calque d'`EcranCreneaux.tsx` --
 * mécanique imposée `.claude/raffinage/vacances-it3.plan.md` §5 lot 2) :
 * `idLigneRevelee` est l'UNIQUE état de révélation, partagé par toutes les
 * lignes -- en révéler une écrase la valeur, donc toute AUTRE ligne repasse
 * `revele=false` d'elle-même (« une seule ligne ouverte à la fois » découle de
 * cet état unique, jamais d'une garde explicite). `idRevele` est une vue
 * DÉRIVÉE, calculée EN LIGNE à chaque rendu (jamais un `useEffect`) : elle ne
 * vaut que tant que sa ligne existe encore dans `periodes`, sans quoi une
 * révélation portant sur une période déjà supprimée avalerait indéfiniment le
 * geste retour (CA-LST-4, parade KR-039 nº 1).
 *
 * `handleSortir` referme une ligne révélée au lieu de naviguer (CA-LST-4) : un
 * second déclenchement, une fois refermée, navigue normalement.
 *
 * `periodeASupprimer` porte la période visée par le dialogue de confirmation --
 * `null` quand aucune n'est en attente. `DialogueSuppressionPeriode` reste
 * monté en permanence (patron `DialogueConfirmation` : l'ouverture appartient
 * à l'appelant), ses props retombent sur des valeurs vides quand `ouvert` est
 * `false`, jamais lues par l'utilisatrice.
 *
 * **Ordre exact après résolution de `vacancesService.supprimer`** (parade
 * KR-039 nº 2, plan § 5) : 1) fermeture du dialogue
 * (`handlePeriodeSupprimee`), 2) `idLigneRevelee = null`, 3) `charger()`
 * lancé SANS l'attendre, 4) `focaliserSortieAccessible(ecran.presentation)`
 * SEULEMENT si le focus est tombé sur `<body>`, dans un `useEffect` réagissant
 * à `periodes` -- et non dans la continuation directe de `charger()` -- car
 * c'est le SEUL point où React garantit que le commit qui retire la ligne a
 * bien eu lieu : un contrôle de focus posé juste après un `await` sur une
 * promesse résolue manuellement peut s'exécuter avant que React n'ait commité
 * le retrait de la ligne -- exactement le défaut que ce `useEffect` ferme,
 * même mécanique que `creneaux` it3. Le même effet couvre aussi le retour au
 * sommet depuis la fiche (`revenuAuSommet`), effet de bord assumé (plan § 5).
 *
 * `LignePeriode` reste `children` de `LigneBalayable` (`brain/components`),
 * inchangée -- seul le geste et le rendu du bouton révélé lui sont ajoutés par
 * enveloppe.
 */

export type ProprietesEcranVacances = {
	readonly ecran: EcranCourant
	readonly vacancesService: VacancesService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Ouvre le formulaire de création — câblée à la fois sur le « + » de
	 * l'en-tête (CA-LST-5) et sur le CTA de l'état vide (CA-LST-6), un seul
	 * chemin pour les deux affordances. **Requise**, pas optionnelle : un
	 * défaut no-op ferait d'un câblage oublié un bouton qui ne fait rien,
	 * silencieusement.
	 */
	readonly onCreerPeriode: () => void
	/**
	 * Ouvre une période existante en édition (itération 2, CA-LST-2) —
	 * transmise telle quelle à `LignePeriode.onOuvrir`. **Requise**, pas
	 * optionnelle, même motif que `onCreerPeriode` : un défaut no-op ferait
	 * d'une ligne qui ne s'ouvre pas un bug silencieux.
	 */
	readonly onOuvrirPeriode: (idPeriode: string) => void
	/**
	 * `true` quand cet écran est le sommet de la pile de navigation — pilote le
	 * rafraîchissement au retour (KR-053). **Requise**, jamais optionnelle : un
	 * défaut à `true` ferait passer un câblage oublié pour un écran correct,
	 * silencieusement.
	 */
	readonly auSommet: boolean
}

const PHRASE_PERMANENTE =
	'Les vacances ne sont pas du temps de travail : elles servent à ce que les graphiques ne montrent pas de vide.'
const TITRE_VIDE = "Aucune période enregistrée pour l'instant."
const CTA_VIDE = '+ Ajouter une période de vacances'
const LIBELLE_CREER_PERIODE = 'Créer une période'

function BoutonCreerPeriode({ onDeclencher }: { readonly onDeclencher: () => void }) {
	return (
		<button
			type="button"
			className={styles.boutonCreer}
			aria-label={LIBELLE_CREER_PERIODE}
			onClick={onDeclencher}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				aria-hidden="true"
			>
				<path d="M12 5v14M5 12h14" />
			</svg>
		</button>
	)
}

function EtatVideVacances({ onCreerPeriode }: { readonly onCreerPeriode: () => void }) {
	return (
		<div className={styles.etatVide}>
			<p className={styles.titreVide}>{TITRE_VIDE}</p>
			<button type="button" className={styles.ctaVide} onClick={onCreerPeriode}>
				{CTA_VIDE}
			</button>
		</div>
	)
}

export function EcranVacances({
	ecran,
	vacancesService,
	onSortir,
	onCreerPeriode,
	onOuvrirPeriode,
	auSommet,
}: ProprietesEcranVacances) {
	const [chargement, setChargement] = useState(true)
	const [periodes, setPeriodes] = useState<readonly PeriodeVacances[]>([])
	const monteRef = useRef(false)

	// Balayage (CA-LST-3, CA-LST-4) : id de la seule ligne révélée, ou `null`. Un
	// état, pas une dérivée -- c'est l'appelant qui possède la révélation
	// (`brain/components/LigneBalayable` est entièrement contrôlé).
	const [idLigneRevelee, setIdLigneRevelee] = useState<string | null>(null)
	// Période visée par le dialogue de suppression, ou `null` quand aucune n'est
	// en attente -- `DialogueSuppressionPeriode` reste monté, `ouvert` en dérive.
	const [periodeASupprimer, setPeriodeASupprimer] = useState<PeriodeVacances | null>(null)

	const charger = useCallback(async (): Promise<void> => {
		const lues = await vacancesService.lister()
		if (!monteRef.current) {
			return
		}
		setChargement(false)
		setPeriodes(lues)
	}, [vacancesService])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` -- sans lui, un rejet de `lister()` laisserait `chargement`
		// bloqué à `true` pour de bon. Retombe sur une liste vide plutôt que de
		// propager : l'écran sait déjà se dégrader vers l'état vide.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setChargement(false)
			setPeriodes([])
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	useRafraichirAuRetour(auSommet, charger)

	// Vue dérivée d'`idLigneRevelee`, calculée EN LIGNE (jamais un `useEffect`,
	// parade KR-039 nº 1) : une révélation ne vaut que tant que sa ligne existe
	// encore dans `periodes`.
	const idRevele = periodes.some((periode) => periode.id === idLigneRevelee)
		? idLigneRevelee
		: null

	// Restitution de focus après suppression ET après un retour au sommet
	// (parade KR-039 nº 2, plan § 5 lot 2) -- effet unique, propriétaire unique,
	// calque littéral de la mécanique imposée par le plan.
	const auSommetPrecedentRef = useRef(auSommet)
	const idPeriodeSupprimeeRef = useRef<string | null>(null)

	useEffect(() => {
		const revenuAuSommet = auSommet && !auSommetPrecedentRef.current
		auSommetPrecedentRef.current = auSommet
		const idCible = idPeriodeSupprimeeRef.current
		const ligneRetiree = idCible !== null && !periodes.some((p) => p.id === idCible)
		if (ligneRetiree) {
			idPeriodeSupprimeeRef.current = null
		}
		if (!ligneRetiree && !revenuAuSommet) {
			return
		}
		if (document.activeElement === document.body) {
			focaliserSortieAccessible(ecran.presentation)
		}
	}, [periodes, auSommet, ecran.presentation])

	function handleSortir(): void {
		if (idRevele !== null) {
			// Geste retour intercepté (CA-LST-4) : referme la révélation au lieu de
			// naviguer. Un second déclenchement, une fois refermée, retrouve
			// `idRevele === null` et navigue normalement.
			setIdLigneRevelee(null)
			return
		}
		onSortir()
	}

	function handleDemanderSuppression(periode: PeriodeVacances): void {
		setPeriodeASupprimer(periode)
	}

	function handleFermerSuppression(): void {
		setPeriodeASupprimer(null)
	}

	function handlePeriodeSupprimee(): void {
		idPeriodeSupprimeeRef.current = periodeASupprimer?.id ?? null
		setPeriodeASupprimer(null)
		setIdLigneRevelee(null)
		// Rejet ignoré, même patron que `useRafraichirAuRetour` : une lecture
		// ratée laisse la liste affichée telle quelle plutôt que de casser
		// l'écran. Sans l'attendre -- forme racy interdite (plan § 5).
		void charger().catch(() => {})
	}

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={handleSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	const boutonCreerPeriode = <BoutonCreerPeriode onDeclencher={onCreerPeriode} />

	const corps =
		periodes.length === 0 ? (
			<EtatVideVacances onCreerPeriode={onCreerPeriode} />
		) : (
			<ul className={styles.liste}>
				{periodes.map((periode) => (
					<li key={periode.id} className={styles.element}>
						<LigneBalayable
							revele={idRevele === periode.id}
							onRevelerChange={(revele) =>
								setIdLigneRevelee(revele ? periode.id : null)
							}
							libelleAction={LIBELLE_BALAYAGE_SUPPRIMER}
							onDeclencherAction={() => handleDemanderSuppression(periode)}
						>
							<LignePeriode periode={periode} onOuvrir={onOuvrirPeriode} />
						</LigneBalayable>
					</li>
				))}
			</ul>
		)

	return (
		<CoquilleEcran ecran={ecran} onSortir={handleSortir} finEnTete={boutonCreerPeriode}>
			<p className={styles.phrasePermanente}>{PHRASE_PERMANENTE}</p>
			{corps}
			<DialogueSuppressionPeriode
				periode={periodeASupprimer}
				ouvert={periodeASupprimer !== null}
				vacancesService={vacancesService}
				onFermer={handleFermerSuppression}
				onSupprime={handlePeriodeSupprimee}
			/>
		</CoquilleEcran>
	)
}
