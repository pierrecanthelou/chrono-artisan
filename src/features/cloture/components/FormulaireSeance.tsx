import { BoutonValidationGuarde, ChampMontant } from '../../../brain/components'
import { DialogueConfirmation } from '../../../brain/components/DialogueConfirmation'
import type { DetailSeance, SeanceService } from '../../../brain/SeanceService'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import { useFormulaireSeance } from '../hooks/useFormulaireSeance'

import { AjusteurPas } from './AjusteurPas'
import { BlocJournees } from './BlocJournees'
import styles from './EcranCloture.module.css'

/**
 * Corps de l'écran de clôture/édition — extrait d'`EcranCloture.tsx` à
 * l'itération 4 (cloture-it4.plan.md §3/§5, lot `ecran-edition`, désaccord 3) :
 * la coquille (porte de chargement, dérivation du mode, en-tête) reste dans
 * `EcranCloture.tsx`, tout le reste vit ici — grille Objets/Prix (CA-FIN-2,
 * CA-FIN-3), bandeau de taux (CA-FIN-5, CA-FIN-6), carte « Fabrication »
 * (CA-FIN-7), bouton de validation en garde NOMMÉ (CA-FRM-1/CA-FIN-4) suivi
 * d'une confirmation explicite avant toute écriture (spec consolidée §1.7),
 * puis le bloc « Journées de travail » ajustable par pas de 5 minutes
 * (CA-FIN-7, `BlocJournees`). Absents du DOM, jamais grisés : « Par unité » et
 * le bloc/stepper « Temps « Autre » » (aucun `CA-XXX-n` ne les nomme,
 * it1/it2 plan §2). Comportement INCHANGÉ pour le mode `cloture` (it1/it2/it3)
 * — seul le mode `edition` (it4) est nouveau.
 *
 * Deux modes, jamais un flag séparé (plan §3/§8 désaccord 2) : `cloture` (une
 * séance jamais encore terminée, chemin historique) et `edition` (une séance
 * déjà `termine`, CA-FRM-2) — dérivé par l'appelant (`EcranCloture`) depuis
 * `detail.seance.statut`, transmis tel quel ici. Seuls les textes et le verbe
 * de service appelé (`terminer` vs `modifier`) changent ; le calcul, la garde
 * et le dialogue restent un seul mécanisme.
 *
 * `detail` est REÇU non nul : la porte de chargement reste entièrement dans
 * `EcranCloture.tsx`, ce composant ne se monte qu'une fois la séance chargée.
 *
 * Itération 5 (cloture-it5.plan.md §5 lot `ecran-retrait`) : tout l'état et
 * les handlers (quantité, prix, ajustements, dialogue, verrou anti-double-
 * soumission) sont extraits mécaniquement vers `hooks/useFormulaireSeance.ts`
 * (dette de découpe actée it3/it4, KR-015/KR-019, échue — signal 400 lignes
 * franchi) : ce fichier ne porte plus que le rendu et les constantes
 * purement visuelles.
 *
 * A porté `actions?: ReactNode` (Archiver/Supprimer/Reprendre, en fin de
 * `.corps`) jusqu'au retour utilisateur du 2026-08-16 : ce logement a migré
 * vers le `piedEcran` de `CoquilleEcran` (`EcranCloture.tsx`), fixe et séparé
 * du contenu défilant par une bordure — écart assumé retiré de la fidélité au
 * rendu canonique, qui empilait ces boutons dans le corps défilable sans
 * séparation ni espacement régulier. Ce composant ne porte donc plus aucune
 * connaissance d'Archiver/Supprimer/Reprendre.
 *
 * Itération 1 de `catalogue` : le champ de prix et le bouton de validation
 * deviennent des primitives de `brain/` (`ChampMontant`,
 * `BoutonValidationGuarde`), au jour de leur second consommateur réel — l'écran
 * Modèle d'objet. Rendu inchangé à l'octet près : le `<label htmlFor>` reste
 * ici, la boîte et le message d'erreur partent avec la primitive, et aucune
 * assertion des tests de cet écran n'a bougé pour le prouver.
 */

export type ModeSaisieSeance = 'cloture' | 'edition'

export type ProprietesFormulaireSeance = {
	readonly detail: DetailSeance
	readonly mode: ModeSaisieSeance
	readonly seanceService: SeanceService
	/** Appelé une fois l'écriture résolue (`terminer` OU `modifier`) — navigation après persistance (CLAUDE.md). */
	readonly onEnregistree: () => void
	/**
	 * SMIC horaire de référence EN VIGUEUR, résolu par `EcranCloture` via
	 * `useSmicReference` (itération 1 de `reglages`) — jamais relu ici ni dans
	 * `useFormulaireSeance` : un `number` déjà résolu, transmis tel quel.
	 */
	readonly smicRefEurParHeure: number
}

const LIBELLE_OBJETS = 'Objets'
const LIBELLE_PRIX = 'Prix / objet'
const LIBELLE_BANDEAU = 'Ce que rapporte 1 objet par heure'
const LIBELLE_FABRICATION = 'Fabrication'
const PLACEHOLDER_PRIX = '28'

const QUANTITE_PLANCHER = 1
const QUANTITE_PAS = 1

/*
 * Le pas et le plancher de l'ajustement manuel du temps de journée ont disparu
 * d'ici le 2026-08-28 (demande utilisatrice) : `BlocJournees` rend désormais un
 * `<input type="time">` dont la minute est le pas (`step`) et `00:00` le
 * plancher structurel. Deux constantes de moins, et surtout plus aucune valeur
 * de pas à tenir alignée avec la spec produit. CA-FIN-7 amendé en conséquence.
 */

/**
 * Identifiant du champ de prix — relie le `<label htmlFor>` ci-dessous à
 * l'`<input>` que rend `ChampMontant`. L'identifiant du message d'erreur, lui,
 * n'est plus une constante d'ici : la primitive le dérive (`${id}-erreur`),
 * ce qui rend impossible un `aria-describedby` qui ne désignerait rien.
 */
const ID_CHAMP_PRIX = 'cloture-prix-objet'

/** Id du champ Objets — même rôle que `ID_CHAMP_PRIX` (retour utilisateur 2026-08-16, saisie directe). */
const ID_CHAMP_OBJETS = 'cloture-quantite'

const ESPACE_INSECABLE = ' '
const FORMATEUR_TAUX = new Intl.NumberFormat('fr-FR', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})
const FORMATEUR_POURCENTAGE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/**
 * Chiffre du bandeau — « — » si le calcul est impossible (durée ou quantité
 * ≤ 0, ou prix pas encore saisi), sinon le taux formaté à la française
 * (virgule décimale, deux décimales). Deux décimales : convention de RENDU
 * relevée sur le design canonique (`num(x,2)`,
 * project/Atelier Artisan.dc.html l.683/1107) — une règle de FORMAT, jamais une
 * valeur métier tirée du prototype. L'unité (« €/h ») est un élément de
 * présentation distinct (`.suffixeTaux`), jamais concaténée ici : le contrat
 * de design lui donne sa propre taille de police (--text-15 vs --text-44).
 */
function chiffreTaux(taux: number | null): string {
	return taux === null ? '—' : FORMATEUR_TAUX.format(taux)
}

/**
 * Texte de la pastille — « — % du SMIC » si le calcul est impossible, sinon le
 * pourcentage arrondi. Espace insécable avant `%` dans les deux états
 * (contrat de design §3).
 */
function textePourcentage(pourcentage: number | null): string {
	const chiffre = pourcentage === null ? '—' : FORMATEUR_POURCENTAGE.format(pourcentage)
	return `${chiffre}${ESPACE_INSECABLE}% du SMIC`
}

export function FormulaireSeance({
	detail,
	mode,
	seanceService,
	onEnregistree,
	smicRefEurParHeure,
}: ProprietesFormulaireSeance) {
	const {
		quantite,
		setQuantite,
		prixSaisi,
		setPrixSaisi,
		manque,
		champPrixEnErreur,
		textes,
		dialogueOuvert,
		journeesAjustees,
		taux,
		pourcentage,
		auDessusDuSmic,
		handleAjusterJournee,
		handleDeclencher,
		handleTentativeBloquee,
		handleConfirmerDialogue,
		handleAnnulerDialogue,
	} = useFormulaireSeance(detail, mode, seanceService, onEnregistree, smicRefEurParHeure)

	const classeBandeau = [
		styles.bandeau,
		auDessusDuSmic ? styles.bandeauAuDessus : styles.bandeauEnDessous,
	].join(' ')

	return (
		<div className={styles.corps}>
			<div className={styles.grille}>
				<div className={styles.colonne}>
					<label htmlFor={ID_CHAMP_OBJETS} className={styles.libelleColonne}>
						{LIBELLE_OBJETS}
					</label>
					<AjusteurPas
						id={ID_CHAMP_OBJETS}
						valeur={quantite}
						plancher={QUANTITE_PLANCHER}
						pas={QUANTITE_PAS}
						libelle={LIBELLE_OBJETS}
						onChange={setQuantite}
					/>
				</div>
				<div className={styles.colonne}>
					<label htmlFor={ID_CHAMP_PRIX} className={styles.libelleColonne}>
						{LIBELLE_PRIX}
					</label>
					<ChampMontant
						id={ID_CHAMP_PRIX}
						value={prixSaisi}
						onChange={setPrixSaisi}
						placeholder={PLACEHOLDER_PRIX}
						messageErreur={champPrixEnErreur ? manque : null}
					/>
				</div>
			</div>
			<div className={classeBandeau}>
				<p className={styles.libelleBandeau}>{LIBELLE_BANDEAU}</p>
				<div className={styles.ligneTaux}>
					<span className={styles.ligneChiffre}>
						<span className={styles.valeurTaux}>{chiffreTaux(taux)}</span>{' '}
						<span className={styles.suffixeTaux}>€/h</span>
					</span>
					<span className={styles.pastille}>{textePourcentage(pourcentage)}</span>
				</div>
			</div>
			<div className={styles.carteFabrication}>
				<span className={styles.libelleColonne}>{LIBELLE_FABRICATION}</span>
				<span className={styles.valeurFabrication}>
					{formaterDureeHeuresMinutes(journeesAjustees.totalMs)}
				</span>
			</div>
			<BoutonValidationGuarde
				libellePret={textes.libelleValider}
				manque={manque}
				onDeclencher={handleDeclencher}
				onTentativeBloquee={handleTentativeBloquee}
			/>
			<BlocJournees journees={journeesAjustees.journees} onAjuster={handleAjusterJournee} />
			<DialogueConfirmation
				ouvert={dialogueOuvert}
				titre={textes.dialogueTitre}
				corps={textes.dialogueCorps}
				libelleConfirmer={textes.dialogueCta}
				ton="primaire"
				onConfirmer={handleConfirmerDialogue}
				onAnnuler={handleAnnulerDialogue}
			/>
		</div>
	)
}
