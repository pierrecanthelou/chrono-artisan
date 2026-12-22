import { useEffect, useRef } from 'react'
import type { ChangeEvent } from 'react'

import { BoutonValidationGuarde, ControleSegmente, ReferenceField } from '../../../brain/components'
import type { OptionSegment } from '../../../brain/components'
import { BoutonActionDangereuse } from '../../../brain/components/BoutonActionDangereuse'
import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import type { Creneau, CreneauService } from '../../../brain/CreneauService'
import { LIBELLES_TYPE_CRENEAU, TYPES_CRENEAU, type TypeCreneau } from '../../../brain/regles'
import type { EcranCourant } from '../../../brain/Router'
import { useCreneauExistant } from '../hooks/useCreneauExistant'
import { useSaisieCreneau } from '../hooks/useSaisieCreneau'
import {
	CTA_SUPPRESSION_CRENEAU,
	LIBELLE_BOUTON_FICHE,
	TITRE_SUPPRESSION_CRENEAU,
	corpsSuppressionCreneau,
} from '../utils/textesCreneau'

import { ChampsHoraires } from './ChampsHoraires'
import styles from './EcranFormulaireCreneau.module.css'

/**
 * Écran « Nouveau créneau » / « Modifier le créneau » (deux routes, une
 * composante -- `src/routes.ts`) -- CA-FRM-1, CA-FRM-3, CA-FRM-4, CA-FRM-6,
 * CA-NAV-5, KR-009. Contrat de design `.claude/raffinage/creneaux-it1.plan.md`
 * §3.A/§3.B/§3.F, étendu `.claude/raffinage/creneaux-it2.plan.md` §3/§5 lot 2,
 * canonique l.432-457 (texte), l.945 (CTA), l.1092 (titre).
 *
 * **Renommé à l'itération 3** (`EcranNouveauCreneau` → `EcranFormulaireCreneau`,
 * plan `creneaux-it3.plan.md` §5 lot 3, désaccord §8-9) -- dette assumée à it2
 * (§8 désaccord 2), remboursée ici : renommage MÉCANIQUE seul (fichier, import
 * du module CSS, libellés `describe`), zéro pixel changé, dans le même lot que
 * le bouton « Supprimer ce créneau » qui restructure le pied d'écran (raison de
 * l'attente).
 *
 * Aiguillage au niveau du COMPOSANT PARENT selon `idCreneau` -- jamais dans
 * l'ordre des hooks d'un seul corps (précédent textuel `EcranModele.tsx:22-29`) :
 * `useSaisieCreneau` (écriture) et `useCreneauExistant` (lecture) ne sont
 * JAMAIS montés ensemble, chacun vit dans son propre sous-composant
 * (`CorpsSaisieCreneau`/`CorpsCreneauExistant`), un seul rendu à la fois.
 *
 *  · `idCreneau === null` -> `CorpsSaisieCreneau` directement, `creneauInitial={null}`.
 *  · sinon                -> `CorpsCreneauExistant`, qui monte `useCreneauExistant`
 *    et rend `CorpsSaisieCreneau` UNE FOIS la lecture résolue (`'pret'`), jamais
 *    avant -- `'chargement'`/`'introuvable'` partagent le même rendu vide
 *    (précédent `EcranModele.tsx:249-253`).
 *
 * Le TITRE visible est un miroir de `ecran.titre` (contrat de design §3.B),
 * posé INCONDITIONNELLEMENT (y compris pendant `'chargement'`) pour éviter un
 * flash de style entre le `<h1>` par défaut et le titre en `--font-heading` --
 * `CoquilleEcran.tsx:226` pose `aria-label={titre}` sur la même valeur, donc
 * le titre affiché et le nom accessible de la région sont identiques PAR
 * CONSTRUCTION (CA-NAV-5). Le titre ne sort JAMAIS de `useSaisieCreneau` : un
 * hook d'état ne porte pas de copy. Seul le CTA reste calculé ici, sur
 * `creneauInitial === null`.
 *
 * Ordre vertical (canonique l.438-453) : Type (`ControleSegmente`, dont la
 * `<legend>` porte déjà le micro-libellé visible -- aucun `<p>` dupliqué
 * au-dessus) -> Lieu (`ReferenceField`, `ariaLabel` EXPLICITE « Lieu du
 * créneau », KR-034) -> Date (`<input type="date">` feature-local) -> Début /
 * Fin + Durée comptée (`ChampsHoraires`) -> CTA (`BoutonValidationGuarde`,
 * `avecIcone={false}` -- le canonique ne dessine aucune coche sur ce CTA,
 * l.453).
 *
 * Tout l'état, le garde-fou et le verrou anti-double-soumission vivent dans
 * `useSaisieCreneau` (KR-009) -- ce composant ne recalcule rien : `soumettre`
 * décide seul de l'ordre des messages ET du choix `creer`/`modifier`, câblé
 * À LA FOIS sur `onDeclencher` et `onTentativeBloquee` de
 * `BoutonValidationGuarde`.
 */

const LIBELLE_TYPE = 'Type'
const LIBELLE_LIEU = 'Lieu'
const LIBELLE_DATE = 'Date'
const PLACEHOLDER_LIEU = 'Marché de Cluny'
const ARIA_LABEL_LIEU = 'Lieu du créneau'
const LIBELLE_PRET_CREATION = 'Ajouter le créneau'
const LIBELLE_PRET_EDITION = 'Enregistrer le créneau'
const ID_LIEU = 'creneau-lieu'
const ID_DATE = 'creneau-date'

const OPTIONS_TYPE: readonly OptionSegment<TypeCreneau>[] = TYPES_CRENEAU.map((type) => ({
	valeur: type,
	libelle: LIBELLES_TYPE_CRENEAU[type],
}))

export type ProprietesEcranFormulaireCreneau = {
	readonly ecran: EcranCourant
	readonly creneauService: CreneauService
	/** `null` -> création ; sinon -> édition de ce créneau (creneaux-it2.plan.md §5 lot 2). */
	readonly idCreneau: string | null
	/** Croix de l'en-tête -- `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Appelé après résolution de l'écriture -- création (CA-FRM-6), correction
	 * **ou suppression** -- navigation après persistance (CLAUDE.md). **Requis**,
	 * pas optionnel, même motif que les autres callbacks de navigation du
	 * produit : un défaut no-op laisserait l’artisane bloquée sur la modale après une
	 * écriture réussie, silencieusement. Renommé depuis `onEnregistre` à
	 * l'itération 3 (`creneaux-it3.plan.md` §5 lot 3) : un rappel nommé
	 * « enregistré » qui tire après une suppression mentirait à son appelant --
	 * même motif que `onCreee` → `onEnregistre` à it2 (§8 désaccord 2).
	 */
	readonly onEcritureResolue: () => void
}

export function EcranFormulaireCreneau({
	ecran,
	creneauService,
	idCreneau,
	onSortir,
	onEcritureResolue,
}: ProprietesEcranFormulaireCreneau) {
	if (idCreneau === null) {
		return (
			<CorpsSaisieCreneau
				ecran={ecran}
				creneauService={creneauService}
				creneauInitial={null}
				onSortir={onSortir}
				onEcritureResolue={onEcritureResolue}
			/>
		)
	}
	return (
		<CorpsCreneauExistant
			ecran={ecran}
			creneauService={creneauService}
			idCreneau={idCreneau}
			onSortir={onSortir}
			onEcritureResolue={onEcritureResolue}
		/>
	)
}

/**
 * Corps de saisie -- partagé par les deux modes. Tout l'état (saisie,
 * garde-fou, verrou anti-double-soumission KR-009) vit dans
 * `useSaisieCreneau`, amorcé UNE FOIS sur `creneauInitial` (déjà résolu par
 * l'appelant) -- ce sous-composant ne porte que le rendu.
 */
function CorpsSaisieCreneau({
	ecran,
	creneauService,
	creneauInitial,
	onSortir,
	onEcritureResolue,
}: {
	readonly ecran: EcranCourant
	readonly creneauService: CreneauService
	readonly creneauInitial: Creneau | null
	readonly onSortir: () => void
	readonly onEcritureResolue: () => void
}) {
	const {
		type,
		setType,
		lieu,
		setLieu,
		jour,
		setJour,
		heureDebut,
		setHeureDebut,
		heureFin,
		setHeureFin,
		dureeLisible,
		messageGardeFou,
		champsFautifs,
		soumettre,
	} = useSaisieCreneau(creneauService, creneauInitial, onEcritureResolue)

	function handleSoumettre(): void {
		soumettre().catch(() => {
			// Écriture non gérée exceptionnellement : `.catch()` évite une
			// rejection non gérée côté React -- la saisie reste intacte, rien
			// d'autre à faire ici (même patron que `useFormulaireModele`).
		})
	}

	function handleChangerJour(evenement: ChangeEvent<HTMLInputElement>): void {
		setJour(evenement.target.value)
	}

	const classeDate = [styles.champDate, champsFautifs.jour ? styles.champEnErreur : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	const libellePret = creneauInitial === null ? LIBELLE_PRET_CREATION : LIBELLE_PRET_EDITION

	return (
		<CoquilleEcran
			ecran={ecran}
			onSortir={onSortir}
			enTeteTitre={<p className={styles.titreFormulaire}>{ecran.titre}</p>}
		>
			<div className={styles.corps}>
				<div>
					<ControleSegmente
						legende={LIBELLE_TYPE}
						options={OPTIONS_TYPE}
						valeur={type}
						onChanger={setType}
					/>
				</div>
				<div>
					<p className={styles.libelleChamp}>{LIBELLE_LIEU}</p>
					<ReferenceField
						id={ID_LIEU}
						variant="formulaire"
						value={lieu}
						onChange={setLieu}
						onValiderEntree={handleSoumettre}
						placeholder={PLACEHOLDER_LIEU}
						ariaLabel={ARIA_LABEL_LIEU}
						messageErreur={champsFautifs.lieu ? messageGardeFou : null}
					/>
				</div>
				<div>
					<label htmlFor={ID_DATE} className={styles.libelleChamp}>
						{LIBELLE_DATE}
					</label>
					<input
						id={ID_DATE}
						type="date"
						className={classeDate}
						value={jour}
						onChange={handleChangerJour}
						aria-invalid={champsFautifs.jour ? true : undefined}
					/>
				</div>
				<ChampsHoraires
					heureDebut={heureDebut}
					heureFin={heureFin}
					onChangerHeureDebut={setHeureDebut}
					onChangerHeureFin={setHeureFin}
					enErreur={champsFautifs.heures}
					dureeLisible={dureeLisible}
				/>
				<BoutonValidationGuarde
					libellePret={libellePret}
					manque={messageGardeFou}
					onDeclencher={handleSoumettre}
					onTentativeBloquee={handleSoumettre}
					avecIcone={false}
				/>
				{creneauInitial !== null ? (
					<BoutonActionDangereuse
						libelle={LIBELLE_BOUTON_FICHE}
						icone={null}
						ton="destructif"
						titreDialogue={TITRE_SUPPRESSION_CRENEAU}
						corpsDialogue={corpsSuppressionCreneau(creneauInitial)}
						libelleConfirmer={CTA_SUPPRESSION_CRENEAU}
						onConfirmer={() => creneauService.supprimer(creneauInitial.id)}
						onResolu={onEcritureResolue}
					/>
				) : null}
			</div>
		</CoquilleEcran>
	)
}

/**
 * Corps lecture d'un créneau existant -- `useCreneauExistant` charge le
 * créneau par identifiant (CA-FRM-4 volet écran).
 *
 * État `'introuvable'` : aucun formulaire à champs vides ne s'affiche jamais
 * -- sortie immédiate vers la liste (plan it2 §3.E/§8 désaccord 10).
 * `useEffect` légitime ici (navigation, pas un état dérivé affiché) :
 * synchronise l'écran avec le routeur dès que la lecture résout sur
 * « introuvable », **au plus une fois** par montage -- le `useRef` de garde
 * empêche un second `onSortir()` si sa référence change entre deux rendus
 * (`App.tsx:117-119` reconstruit `handleRetour` à CHAQUE rendu), qui
 * dépilerait un écran de trop (précédent `EcranModele.tsx:238-243`).
 */
function CorpsCreneauExistant({
	ecran,
	creneauService,
	idCreneau,
	onSortir,
	onEcritureResolue,
}: {
	readonly ecran: EcranCourant
	readonly creneauService: CreneauService
	readonly idCreneau: string
	readonly onSortir: () => void
	readonly onEcritureResolue: () => void
}) {
	const etat = useCreneauExistant(creneauService, idCreneau)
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
		<CorpsSaisieCreneau
			ecran={ecran}
			creneauService={creneauService}
			creneauInitial={etat.creneau}
			onSortir={onSortir}
			onEcritureResolue={onEcritureResolue}
		/>
	)
}
