import { useEffect, useRef } from 'react'

import { BoutonValidationGuarde, ChampMontant, ReferenceField } from '../../../brain/components'
import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import type { Modele, ModeleService } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import { useDemarrageModele } from '../hooks/useDemarrageModele'
import { useFormulaireModele } from '../hooks/useFormulaireModele'
import { useModeleExistant } from '../hooks/useModeleExistant'

import { FicheModele } from './FicheModele'
import styles from './EcranModele.module.css'

/**
 * Écran « Modèle d'objet » (modale, `src/routes.ts`) — aiguillage entre deux
 * corps disjoints selon `idModele` (catalogue-it3.plan.md §3/§5 lot 2) :
 * `null` → création (CA-CAT-2, CA-FRM-1, CA-CAT-3 partiel, INCHANGÉ depuis
 * it1) ; un identifiant → fiche en lecture seule d'un modèle existant
 * (CA-CAT-5).
 *
 * L'aiguillage est ici, au niveau du COMPOSANT PARENT — jamais dans l'ordre
 * des hooks d'un seul corps : `useFormulaireModele` (écriture) et
 * `useModeleExistant` (lecture) ne sont JAMAIS montés ensemble, chacun vit
 * dans son propre sous-composant (`CorpsCreationModele`/
 * `CorpsModeleExistant`), un seul rendu à la fois. Un hook d'écriture monté
 * sur la branche lecture seule romprait aussi bien la règle des hooks React
 * qu'une intention de conception : rien de la fiche lecture seule ne
 * mute quoi que ce soit sous le capot.
 *
 * `ecran.titre` (« Modèle d'objet », `src/routes.ts`) reste le nom accessible
 * de la région dans les deux branches — jamais affiché en clair
 * (spécification, `titre_route_modele`). Le titre VISIBLE se pose en
 * `enTeteTitre`, qui remplace le `<h1>` par défaut : même patron
 * qu'`EcranCloture.tsx` (`titreSeance`/`sousTitre`), ici réduit à un seul
 * `<p>` — « Nouveau modèle » en création, « Fiche du modèle »
 * (`titre_formulaire_vue`, nouveau à cette itération) en lecture seule.
 * Aucun mode édition n'existe (`titre_formulaire_edition` reste en réserve).
 *
 * Itération 7 (`.claude/raffinage/catalogue-it7.plan.md` §3/§5 lot 2,
 * CA-CAT-8) : `CorpsModeleExistant` alimente désormais `piedEcran` d'un
 * bouton « Démarrer {modele.libelle} » quand le modèle est actif
 * (`archiveLe === null`) — jamais depuis `CorpsCreationModele`, jamais pour
 * un modèle archivé. Écart de design ASSUMÉ : le canonique
 * `project/Atelier Artisan.dc.html` (écran « Modèle d'objet », l.523-548) ne
 * dessine aucun bouton Démarrer, CA-CAT-8 lui est postérieur.
 */

const TITRE_FORMULAIRE_CREATION = 'Nouveau modèle'
const LIBELLE_CHAMP_NOM = 'Nom de la création'
const PLACEHOLDER_NOM = 'Vache'
const LIBELLE_CHAMP_PRIX = 'Prix unitaire'
const PLACEHOLDER_PRIX = '28'
const CTA_PRET = 'Ajouter le modèle'

const ID_CHAMP_NOM = 'modele-nom'
const ID_CHAMP_PRIX = 'modele-prix'

/** `titre_formulaire_vue` (nouveau, catalogue-it3.plan.md §3) — titre fixe, valable pour les 3 branches d'action. */
const TITRE_FORMULAIRE_VUE = 'Fiche du modèle'

export type ProprietesEcranModele = {
	readonly ecran: EcranCourant
	readonly modeleService: ModeleService
	/**
	 * Itération 7 (plan §5 lot 2) — REQUIS, jamais optionnel : un défaut no-op
	 * laisserait le bouton Démarrer silencieusement inerte. Transmis
	 * UNIQUEMENT à `CorpsModeleExistant`, jamais à `CorpsCreationModele`.
	 */
	readonly seanceService: SeanceService
	/** `null` → corps de création ; sinon → fiche en lecture seule de ce modèle (catalogue-it3.plan.md §5 lot 2). */
	readonly idModele: string | null
	/** Croix de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Appelé une fois l'écriture résolue (`ModeleService.creer`, statut `cree`)
	 * — navigation après persistance (CLAUDE.md). **Requis**, pas optionnel,
	 * même motif que les autres callbacks de navigation du produit : un défaut
	 * no-op laisserait l’artisane bloquée sur la modale après une création réussie,
	 * silencieusement. Consommé UNIQUEMENT par la branche de création — la
	 * branche lecture seule sort par `onSortir` (voir `CorpsModeleExistant`).
	 */
	readonly onEnregistre: () => void
	/**
	 * Itération 7 (plan §5 lot 2, KR-042) — appelé après résolution de
	 * `SeanceService.creerEtDemarrer` (jamais sur rejet, KR-024). **Requis**,
	 * même motif qu'`onEnregistre`. Consommé UNIQUEMENT par
	 * `CorpsModeleExistant`, via `useDemarrageModele`.
	 */
	readonly onDemarree: () => void
}

export function EcranModele({
	ecran,
	modeleService,
	seanceService,
	idModele,
	onSortir,
	onEnregistre,
	onDemarree,
}: ProprietesEcranModele) {
	if (idModele === null) {
		return (
			<CorpsCreationModele
				ecran={ecran}
				modeleService={modeleService}
				onSortir={onSortir}
				onEnregistre={onEnregistre}
			/>
		)
	}
	return (
		<CorpsModeleExistant
			ecran={ecran}
			modeleService={modeleService}
			seanceService={seanceService}
			idModele={idModele}
			onSortir={onSortir}
			onDemarree={onDemarree}
		/>
	)
}

/**
 * Corps de création — extrait tel quel de l'ancien `EcranModele` (aucun
 * comportement changé, aucun test de création n'a besoin de bouger pour
 * autre chose que le nouveau prop `idModele` du parent). Tout l'état
 * (saisie, garde-fou, verrou anti-double-soumission KR-009) vit dans
 * `useFormulaireModele` — ce sous-composant ne porte que le rendu.
 */
function CorpsCreationModele({
	ecran,
	modeleService,
	onSortir,
	onEnregistre,
}: {
	readonly ecran: EcranCourant
	readonly modeleService: ModeleService
	readonly onSortir: () => void
	readonly onEnregistre: () => void
}) {
	const {
		nom,
		setNom,
		prixSaisi,
		setPrixSaisi,
		manque,
		messageErreurNom,
		messageErreurPrix,
		handleDeclencher,
		handleTentativeBloquee,
		handleValiderEntreePrix,
	} = useFormulaireModele(modeleService, onEnregistre)

	return (
		<CoquilleEcran
			ecran={ecran}
			onSortir={onSortir}
			enTeteTitre={<p className={styles.titreFormulaire}>{TITRE_FORMULAIRE_CREATION}</p>}
		>
			<div className={styles.corps}>
				<div>
					<p className={styles.libelleChampNom}>{LIBELLE_CHAMP_NOM}</p>
					<ReferenceField
						id={ID_CHAMP_NOM}
						variant="formulaire"
						value={nom}
						onChange={setNom}
						placeholder={PLACEHOLDER_NOM}
						ariaLabel={LIBELLE_CHAMP_NOM}
						messageErreur={messageErreurNom}
					/>
				</div>
				<div>
					<label htmlFor={ID_CHAMP_PRIX} className={styles.libelleChampPrix}>
						{LIBELLE_CHAMP_PRIX}
					</label>
					<ChampMontant
						id={ID_CHAMP_PRIX}
						value={prixSaisi}
						onChange={setPrixSaisi}
						placeholder={PLACEHOLDER_PRIX}
						messageErreur={messageErreurPrix}
						onValiderEntree={handleValiderEntreePrix}
					/>
				</div>
				<BoutonValidationGuarde
					libellePret={CTA_PRET}
					manque={manque}
					onDeclencher={handleDeclencher}
					onTentativeBloquee={handleTentativeBloquee}
					avecIcone={false}
				/>
			</div>
		</CoquilleEcran>
	)
}

/**
 * Corps lecture seule d'un modèle existant — `useModeleExistant` charge le
 * modèle ET l'action de retrait qu'il autorise (CA-CAT-5), en parallèle.
 *
 * État `'introuvable'` (identifiant périmé) : aucune fiche à champs vides ne
 * s'affiche jamais — retour immédiat au Catalogue (plan §3/§6 critère 8).
 * `useEffect` légitime ici (navigation, pas un état dérivé affiché) :
 * synchronise l'écran avec le routeur dès que la lecture résout sur
 * « introuvable », **au plus une fois** par montage — le ref empêche un
 * second `onSortir()` si sa référence change entre deux rendus (`App.tsx`
 * reconstruit `handleRetour` à chaque rendu), qui dépilerait un écran de
 * trop.
 *
 * `useDemarrageModele` monté ICI, inconditionnellement — jamais sous le
 * `if (etat.statut !== 'pret')` ci-dessous (règle des hooks). `piedEcran` ne
 * l'utilise qu'une fois `etat.statut === 'pret'` : condition **unique**
 * `etat.modele.archiveLe === null`, jamais `etat.action` (`ActionModele`
 * décrit le retrait, pas la démarrabilité — plan §8 désaccord 2, veto Tech
 * Lead).
 */
function CorpsModeleExistant({
	ecran,
	modeleService,
	idModele,
	seanceService,
	onSortir,
	onDemarree,
}: {
	readonly ecran: EcranCourant
	readonly modeleService: ModeleService
	readonly idModele: string
	readonly seanceService: SeanceService
	readonly onSortir: () => void
	readonly onDemarree: () => void
}) {
	const etat = useModeleExistant(modeleService, idModele)
	const sortieDeclencheeRef = useRef(false)
	const handleDemarrer = useDemarrageModele(seanceService, onDemarree)

	useEffect(() => {
		if (etat.statut === 'introuvable' && !sortieDeclencheeRef.current) {
			sortieDeclencheeRef.current = true
			onSortir()
		}
	}, [etat.statut, onSortir])

	if (etat.statut !== 'pret') {
		// Chargement (bref, pas de squelette dédié) ET introuvable (le temps que
		// l'effet ci-dessus déclenche la sortie) partagent le même rendu vide :
		// jamais de champs blancs, jamais une fiche cassée.
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	return (
		<CoquilleEcran
			ecran={ecran}
			onSortir={onSortir}
			enTeteTitre={<p className={styles.titreFormulaire}>{TITRE_FORMULAIRE_VUE}</p>}
			piedEcran={
				etat.modele.archiveLe === null ? (
					<BoutonDemarrer modele={etat.modele} onDemarrer={handleDemarrer} />
				) : undefined
			}
		>
			<FicheModele
				modele={etat.modele}
				action={etat.action}
				modeleService={modeleService}
				onRetire={onSortir}
			/>
		</CoquilleEcran>
	)
}

/**
 * Tracé de lecture — identique à `ActiveSessionCard`/`BlocDemarrageSeance`/
 * `BlocReprendreSeance` (motif « lecture/reprise » déjà établi). Redéfini
 * LOCALEMENT : l'importer de `features/cloture/` est un import inter-features,
 * refusé par `eslint-rules/isolation-modules.js` (plan §3, patron
 * `BlocReprendreSeance` — dessin dupliqué, jamais réimporté).
 */
const TRACE_LECTURE_DEMARRAGE = 'M6 3l14 9-14 9z'

function IconeLectureDemarrage() {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d={TRACE_LECTURE_DEMARRAGE} />
		</svg>
	)
}

/**
 * Bouton « Démarrer {modele.libelle} » du pied d'écran (CA-CAT-8, plan §3/§5
 * lot 2) — seul élément du pied, jamais accompagné d'un `<p>` (le geste n'est
 * pas destructif). Dessin dupliqué de `BlocReprendreSeance` (contour
 * `--color-primary`, jamais l'aplat plein réservé au CTA de garde-fou
 * CA-FRM-1) : `.pied` de `CoquilleEcran` porte déjà bordure haute et marges,
 * rien à ajouter de ce côté.
 *
 * Libellé visible et `aria-label` IDENTIQUES au caractère près (plan §3) :
 * redondant sur cette surface (le texte est déjà visible), posé quand même
 * pour que le libellé d'it8 — bouton icône seule sur la ligne du Catalogue,
 * où l'`aria-label` sera la SEULE source du nom accessible — soit déjà figé.
 */
function BoutonDemarrer({
	modele,
	onDemarrer,
}: {
	readonly modele: Modele
	readonly onDemarrer: (libelle: string) => void
}) {
	const libelle = `Démarrer ${modele.libelle}`

	function handleClick(): void {
		onDemarrer(modele.libelle)
	}

	return (
		<button
			type="button"
			className={styles.boutonDemarrer}
			aria-label={libelle}
			onClick={handleClick}
		>
			<IconeLectureDemarrage />
			<span className={styles.libelleDemarrer}>{libelle}</span>
		</button>
	)
}
