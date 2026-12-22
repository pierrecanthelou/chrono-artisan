import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import { BoutonValidationGuarde } from '../../../brain/components'
import { BoutonActionDangereuse } from '../../../brain/components/BoutonActionDangereuse'
import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import type { EcranCourant } from '../../../brain/Router'
import { estFinValide, nombreJoursPeriode } from '../../../brain/utils/periodeVacances'
import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'
import { usePeriodeExistante } from '../hooks/usePeriodeExistante'
import {
	CTA_SUPPRESSION_PERIODE,
	LIBELLE_BOUTON_FICHE,
	TITRE_SUPPRESSION_PERIODE,
	corpsSuppressionPeriode,
} from '../utils/textesPeriode'

import styles from './EcranPeriodeVacances.module.css'

/**
 * Écran « Nouvelle période » / « Modifier la période » (deux routes, une
 * composante -- `src/routes.ts`) — CA-FRM-1, CA-FRM-2, CA-FRM-5, CA-FRM-6,
 * CA-NAV-5, KR-009. Contrat de design `.claude/raffinage/vacances-it1.plan.md`
 * §3, §5 lot 2, étendu `.claude/raffinage/vacances-it2.plan.md` §3/§5 lot 2,
 * étendu `.claude/raffinage/vacances-it3.plan.md` §3/§5 lot 3 : le bouton
 * « Supprimer cette période » (`BoutonActionDangereuse`), rendu APRÈS
 * `BoutonValidationGuarde`, SEULEMENT en édition (`periodeInitiale !== null`) --
 * jamais en création, où aucune période n'existe encore à supprimer (critère #5).
 *
 * Aiguillage au niveau du COMPOSANT PARENT selon `idPeriode` -- jamais dans
 * l'ordre des hooks d'un seul corps (calque `EcranFormulaireCreneau.tsx:
 * 108-135`) : `CorpsSaisiePeriode` (écriture) et `usePeriodeExistante`
 * (lecture, monté dans `CorpsPeriodeExistante`) ne sont JAMAIS montés
 * ensemble, chacun vit dans son propre sous-composant, un seul rendu à la
 * fois.
 *
 *  · `idPeriode === null` -> `CorpsSaisiePeriode` directement, `periodeInitiale={null}`.
 *  · sinon               -> `CorpsPeriodeExistante`, qui monte `usePeriodeExistante`
 *    et rend `CorpsSaisiePeriode` UNE FOIS la lecture résolue (`'pret'`), jamais
 *    avant -- `'chargement'`/`'introuvable'` partagent le même rendu vide.
 *
 * Le TITRE visible est un miroir de `ecran.titre` (contrat de design §3),
 * posé INCONDITIONNELLEMENT (y compris pendant `'chargement'`) pour éviter un
 * flash de style entre le `<h1>` par défaut et le titre en `--font-heading` --
 * `CoquilleEcran.tsx:226` pose `aria-label={titre}` sur la même valeur, donc
 * le titre affiché et le nom accessible de la région sont identiques PAR
 * CONSTRUCTION (CA-NAV-5).
 *
 * Tout l'état, le garde-fou et le verrou anti-double-soumission vivent DANS
 * `CorpsSaisiePeriode` (aucun dossier `hooks/` d'état à ce lot — seule la
 * LECTURE part en hook, `usePeriodeExistante`) : `soumettre` décide seul de
 * l'ordre des messages et du choix `creer`/`modifier`, câblé À LA FOIS sur
 * `onDeclencher` et `onTentativeBloquee` de `BoutonValidationGuarde`.
 *
 * Garde-fou calculé EN LIGNE à chaque rendu (`determinerGardeFou`), jamais
 * par un `useEffect` de dérivation. Ordre exact des TROIS messages (contrat
 * de design §3, jamais un quatrième) :
 *  1. début vide -> « Choisis une date de début »
 *  2. sinon fin vide -> « Choisis une date de fin »
 *  3. sinon fin qui ne suit pas le début, LUE INCLUSIVEMENT
 *     (`estFinValide`, KR-065 : fin = début acceptée) -> « La fin doit
 *     suivre le début »
 *  4. sinon -> prêt.
 *
 * `champDatesFautives` est un SEUL booléen pour les DEUX champs de date
 * (contrat de design §3 : « bordure d'erreur des DEUX champs de date,
 * signalés ENSEMBLE ») : les trois messages portent tous sur une date, jamais
 * sur le motif.
 *
 * `dureeLisible` délègue ENTIÈREMENT à `nombreJoursPeriode`
 * (`brain/utils/periodeVacances.ts`) : aucune arithmétique de jour n'est
 * écrite ici. Vaut `'—'` tant que la saisie n'est pas prête — jamais « 0 j ».
 *
 * Verrou anti-double-soumission (KR-009) : `useRef<boolean>`, posé
 * SYNCHRONIQUEMENT avant l'`await`, relâché dans le `finally`.
 */

const MESSAGE_DEBUT = 'Choisis une date de début'
const MESSAGE_FIN = 'Choisis une date de fin'
const MESSAGE_ORDRE = 'La fin doit suivre le début'
const LIBELLE_MOTIF = 'Motif'
const MENTION_FACULTATIF = '(facultatif)'
const LIBELLE_DEBUT = 'Début'
const LIBELLE_FIN = 'Fin'
const LIBELLE_DUREE = 'Durée'
const PLACEHOLDER_MOTIF = "Fermeture de l'atelier"
const LIBELLE_PRET_CREATION = 'Ajouter la période'
const LIBELLE_PRET_EDITION = 'Enregistrer la période'
const TIRET_DUREE = '—'

const ID_MOTIF = 'periode-motif'
const ID_DEBUT = 'periode-debut'
const ID_FIN = 'periode-fin'

export type ProprietesEcranPeriodeVacances = {
	readonly ecran: EcranCourant
	readonly vacancesService: VacancesService
	/** `null` -> création ; sinon -> édition de cette période (vacances-it2.plan.md §5 lot 2). */
	readonly idPeriode: string | null
	/** Croix de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Appelé après résolution de l'écriture — navigation après persistance
	 * (CLAUDE.md). **Requis**, pas optionnel : un défaut no-op laisserait
	 * L’artisane bloquée sur la modale après un enregistrement réussi,
	 * silencieusement.
	 */
	readonly onEcritureResolue: () => void
}

type CleManquePeriode = 'debut' | 'fin' | 'ordre'

type ResultatGardeFou =
	| { readonly cle: CleManquePeriode; readonly message: string }
	| { readonly cle: null; readonly message: null }

function determinerGardeFou(dateDebut: string, dateFin: string): ResultatGardeFou {
	if (dateDebut.trim() === '') {
		return { cle: 'debut', message: MESSAGE_DEBUT }
	}
	if (dateFin.trim() === '') {
		return { cle: 'fin', message: MESSAGE_FIN }
	}
	if (!estFinValide(dateDebut, dateFin)) {
		return { cle: 'ordre', message: MESSAGE_ORDRE }
	}
	return { cle: null, message: null }
}

function calculerDureeLisible(dateDebut: string, dateFin: string, pret: boolean): string {
	if (!pret) {
		return TIRET_DUREE
	}
	try {
		return `${nombreJoursPeriode(dateDebut, dateFin)} j`
	} catch {
		return TIRET_DUREE
	}
}

export function EcranPeriodeVacances({
	ecran,
	vacancesService,
	idPeriode,
	onSortir,
	onEcritureResolue,
}: ProprietesEcranPeriodeVacances) {
	if (idPeriode === null) {
		return (
			<CorpsSaisiePeriode
				ecran={ecran}
				vacancesService={vacancesService}
				periodeInitiale={null}
				onSortir={onSortir}
				onEcritureResolue={onEcritureResolue}
			/>
		)
	}
	return (
		<CorpsPeriodeExistante
			ecran={ecran}
			vacancesService={vacancesService}
			idPeriode={idPeriode}
			onSortir={onSortir}
			onEcritureResolue={onEcritureResolue}
		/>
	)
}

/**
 * Corps de saisie -- partagé par les deux modes. Tout l'état (saisie,
 * garde-fou, verrou anti-double-soumission KR-009) vit ICI, amorcé UNE FOIS
 * sur `periodeInitiale` (déjà résolue par l'appelant, jamais un `useEffect`
 * de synchronisation).
 */
function CorpsSaisiePeriode({
	ecran,
	vacancesService,
	periodeInitiale,
	onSortir,
	onEcritureResolue,
}: {
	readonly ecran: EcranCourant
	readonly vacancesService: VacancesService
	readonly periodeInitiale: PeriodeVacances | null
	readonly onSortir: () => void
	readonly onEcritureResolue: () => void
}) {
	const [motif, setMotif] = useState(periodeInitiale?.motif ?? '')
	const [dateDebut, setDateDebut] = useState(periodeInitiale?.dateDebut ?? '')
	const [dateFin, setDateFin] = useState(periodeInitiale?.dateFin ?? '')
	// Posé au premier geste de soumission (bloqué OU prêt), jamais avant --
	// règle des états vides : un champ jamais soumis n'est pas « en erreur ».
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	const soumissionEnCoursRef = useRef(false)

	const { message: messageGardeFou } = determinerGardeFou(dateDebut, dateFin)
	const pret = messageGardeFou === null
	const dureeLisible = calculerDureeLisible(dateDebut, dateFin, pret)
	const champsDatesFautifs = tentativeEffectuee && !pret
	const libellePret = periodeInitiale === null ? LIBELLE_PRET_CREATION : LIBELLE_PRET_EDITION

	function handleChangerDebut(evenement: ChangeEvent<HTMLInputElement>): void {
		setDateDebut(evenement.target.value)
	}

	function handleChangerFin(evenement: ChangeEvent<HTMLInputElement>): void {
		setDateFin(evenement.target.value)
	}

	function handleChangerMotif(evenement: ChangeEvent<HTMLInputElement>): void {
		setMotif(evenement.target.value)
	}

	async function soumettre(): Promise<void> {
		if (!pret) {
			setTentativeEffectuee(true)
			return
		}
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			if (periodeInitiale === null) {
				await vacancesService.creer({ dateDebut, dateFin, motif })
			} else {
				await vacancesService.modifier(periodeInitiale.id, { dateDebut, dateFin, motif })
			}
			// Navigation après résolution de la persistance (CLAUDE.md).
			onEcritureResolue()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	function handleSoumettre(): void {
		soumettre().catch(() => {
			// Écriture non gérée exceptionnellement : `.catch()` évite une
			// rejection non gérée côté React -- la saisie reste intacte, rien
			// d'autre à faire ici (même patron que `useSaisieCreneau`).
		})
	}

	const classeChampDate = [styles.champ, champsDatesFautifs ? styles.champEnErreur : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	return (
		<CoquilleEcran
			ecran={ecran}
			onSortir={onSortir}
			enTeteTitre={<p className={styles.titreFormulaire}>{ecran.titre}</p>}
		>
			<div className={styles.corps}>
				<div>
					<label htmlFor={ID_MOTIF} className={styles.libelleChamp}>
						{LIBELLE_MOTIF}{' '}
						<span className={styles.mentionFacultatif}>{MENTION_FACULTATIF}</span>
					</label>
					<input
						id={ID_MOTIF}
						type="text"
						className={styles.champ}
						value={motif}
						onChange={handleChangerMotif}
						placeholder={PLACEHOLDER_MOTIF}
					/>
				</div>
				<div>
					<label htmlFor={ID_DEBUT} className={styles.libelleChamp}>
						{LIBELLE_DEBUT}
					</label>
					<input
						id={ID_DEBUT}
						type="date"
						className={classeChampDate}
						value={dateDebut}
						onChange={handleChangerDebut}
						aria-invalid={champsDatesFautifs ? true : undefined}
					/>
				</div>
				<div>
					<label htmlFor={ID_FIN} className={styles.libelleChamp}>
						{LIBELLE_FIN}
					</label>
					<input
						id={ID_FIN}
						type="date"
						className={classeChampDate}
						value={dateFin}
						onChange={handleChangerFin}
						aria-invalid={champsDatesFautifs ? true : undefined}
					/>
				</div>
				<div className={styles.dureeComptee}>
					<span className={styles.libelleDuree}>{LIBELLE_DUREE}</span>
					<span className={styles.valeurDuree}>{dureeLisible}</span>
				</div>
				<BoutonValidationGuarde
					libellePret={libellePret}
					manque={messageGardeFou}
					onDeclencher={handleSoumettre}
					onTentativeBloquee={handleSoumettre}
					avecIcone={false}
				/>
				{periodeInitiale !== null ? (
					<BoutonActionDangereuse
						libelle={LIBELLE_BOUTON_FICHE}
						icone={null}
						ton="destructif"
						titreDialogue={TITRE_SUPPRESSION_PERIODE}
						corpsDialogue={corpsSuppressionPeriode(periodeInitiale)}
						libelleConfirmer={CTA_SUPPRESSION_PERIODE}
						onConfirmer={() => vacancesService.supprimer(periodeInitiale.id)}
						onResolu={onEcritureResolue}
					/>
				) : null}
			</div>
		</CoquilleEcran>
	)
}

/**
 * Corps lecture d'une période existante -- `usePeriodeExistante` charge la
 * période par identifiant (CA-FRM-6 volet écran).
 *
 * État `'introuvable'` : aucun formulaire à champs vides ne s'affiche jamais
 * -- sortie immédiate vers la liste. `useEffect` légitime ici (navigation,
 * pas un état dérivé affiché) : synchronise l'écran avec le routeur dès que
 * la lecture résout sur « introuvable », **au plus une fois** par montage --
 * le `useRef` de garde empêche un second `onSortir()` si sa référence change
 * entre deux rendus (`App.tsx` reconstruit `handleRetour` à chaque rendu),
 * qui dépilerait un écran de trop (calque `EcranFormulaireCreneau.tsx:
 * 277-324`).
 */
function CorpsPeriodeExistante({
	ecran,
	vacancesService,
	idPeriode,
	onSortir,
	onEcritureResolue,
}: {
	readonly ecran: EcranCourant
	readonly vacancesService: VacancesService
	readonly idPeriode: string
	readonly onSortir: () => void
	readonly onEcritureResolue: () => void
}) {
	const etat = usePeriodeExistante(vacancesService, idPeriode)
	const sortieDeclencheeRef = useRef(false)

	useEffect(() => {
		if (etat.statut === 'introuvable' && !sortieDeclencheeRef.current) {
			sortieDeclencheeRef.current = true
			onSortir()
		}
	}, [etat.statut, onSortir])

	if (etat.statut !== 'pret') {
		// Chargement (bref, pas de squelette dédié) ET introuvable (le temps que
		// l'effet ci-dessus déclenche la sortie) partagent le même rendu vide :
		// jamais de champs blancs, jamais un formulaire cassé.
		return (
			<CoquilleEcran
				ecran={ecran}
				onSortir={onSortir}
				enTeteTitre={<p className={styles.titreFormulaire}>{ecran.titre}</p>}
			>
				{null}
			</CoquilleEcran>
		)
	}

	return (
		<CorpsSaisiePeriode
			ecran={ecran}
			vacancesService={vacancesService}
			periodeInitiale={etat.periode}
			onSortir={onSortir}
			onEcritureResolue={onEcritureResolue}
		/>
	)
}
