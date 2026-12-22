import { useState, type ReactElement } from 'react'

import { ControleSegmente, type OptionSegment } from '../../../brain/components/ControleSegmente'
import type { SeanceService } from '../../../brain/SeanceService'
import type { VacancesService } from '../../../brain/VacancesService'
import type { TypePeriode } from '../../../brain/utils/periodes'
import { useRapportPeriode, type EtatRapportPeriode } from '../hooks/useRapportPeriode'

import styles from './PanneauRapport.module.css'
import { VueRapport } from './VueRapport'

/**
 * Panneau « Rapport » de l'écran Statistiques (CA-STA-2) — possède le filtre
 * de période et le fait suivre du rapport correspondant.
 *
 * Contrat de design `.claude/raffinage/statistiques-it3.plan.md` § 3/§ 7 :
 * la rangée de pilules est le **premier enfant** de ce panneau, donc en tête
 * de la zone défilante d'`EcranStatistiques` — c'est cette frontière
 * structurelle (`flex:none` ici, `flex:1;overflow-y:auto` côté onglets) qui
 * distingue les deux rangées de pilules, pas une couleur (désaccord nº 12,
 * retiré).
 *
 * `periodeActive` vit ICI, pas dans `EcranStatistiques` : le filtre
 * n'appartient qu'à la vue Rapport (désaccord nº 8) — l'itération 4
 * (Graphique) ne doit pas hériter d'un contrôle qu'elle ne possède pas.
 *
 * `ControleSegmente` est réutilisée en variante `filtre` (`brain/components`,
 * jamais dupliquée) : sémantique `radiogroup`, distincte du `tablist` des
 * onglets voisins.
 *
 * **BUG-115 (arbitrage utilisateur du 2026-08-30)** : bornes corrompues
 * (`useRapportPeriode` rend `'indisponible'`) rendent le libellé seul, suivi
 * d'une phrase, **plus aucun chiffre** — jamais le rapport à zéro de BUG-107,
 * dont les zéros sont une vraie mesure d'une vraie période. Le rendu vit ICI,
 * pas dans `VueRapport` (retouchée par la revue de PR sur son seul docbloc,
 * hors périmètre de ce lot) : `VueRapport` ne sait afficher qu'un
 * `RapportPeriode` chiffré, et cet état n'en est justement pas un.
 *
 * Iteration 6 (statistiques-it6.plan.md, section 5 lot 2, desaccord no 9,
 * question REPORTEE fermee) : vacancesService rejoint seanceService en prop,
 * transmis tel quel a useRapportPeriode. La chaine if / else if sur
 * etatRapport.statut devient CONTENU_PAR_STATUT, un
 * Record<EtatRapportPeriode['statut'], ReactElement | null> construit a
 * chaque rendu : une variante neuve de ce statut refuse la compilation ICI
 * (TS2741, propriete manquante), au lieu de router silencieusement vers null.
 */

const OPTIONS_PERIODE: readonly OptionSegment<TypePeriode>[] = [
	{ valeur: 'semaine', libelle: 'Semaine' },
	{ valeur: 'mois', libelle: 'Mois' },
	{ valeur: 'annee', libelle: 'Année' },
]

/** Copie validée par l'utilisatrice le 2026-08-30 (BUG-115) — recopiée mot pour mot. */
const INTITULE_INDISPONIBLE = 'Période indisponible'
const PHRASE_INDISPONIBLE = "Aucune donnée n'a pu être lue pour cette période."

/**
 * État « bornes corrompues » — le libellé seul, puis la phrase, sans aucun
 * chiffre. Sous-composant colocalisé (docs/WORKFLOW.md, patron
 * « branche JSX commentée ») : la branche avait besoin d'un commentaire, donc
 * un nom.
 */
function PeriodeIndisponible() {
	return (
		<div className={styles.indisponible}>
			<p className={styles.intitule}>{INTITULE_INDISPONIBLE}</p>
			<p className={styles.phraseIndisponible}>{PHRASE_INDISPONIBLE}</p>
		</div>
	)
}

export type ProprietesPanneauRapport = {
	readonly seanceService: SeanceService
	readonly vacancesService: VacancesService
}

export function PanneauRapport({ seanceService, vacancesService }: ProprietesPanneauRapport) {
	const [periodeActive, setPeriodeActive] = useState<TypePeriode>('semaine')
	const etatRapport = useRapportPeriode(seanceService, vacancesService, periodeActive)

	// Narrowage isolé de la seule branche qui porte des données : le Record
	// ci-dessous n'a besoin que de cette valeur pour son entrée 'pret', jamais
	// d'un accès direct à `etatRapport.rapport` hors de cette garde.
	let contenuPret: ReactElement | null = null
	if (etatRapport.statut === 'pret') {
		contenuPret = (
			<VueRapport
				intitule={etatRapport.intitule}
				rapport={etatRapport.rapport}
				joursVacances={etatRapport.joursVacances}
			/>
		)
	}

	// Table de cas exhaustive (désaccord nº 9 du plan d'it6, fermé) : une
	// variante neuve de `EtatRapportPeriode['statut']` refuse la compilation ICI
	// (TS2741, propriété manquante) plutôt que de retomber en silence sur `null`.
	// Aucun `default` possible sur un littéral d'objet -- la garantie tient par
	// construction.
	const CONTENU_PAR_STATUT: Record<EtatRapportPeriode['statut'], ReactElement | null> = {
		chargement: null,
		indisponible: <PeriodeIndisponible />,
		pret: contenuPret,
	}

	return (
		<div className={styles.panneau}>
			<ControleSegmente
				legende="Période"
				variante="filtre"
				options={OPTIONS_PERIODE}
				valeur={periodeActive}
				onChanger={setPeriodeActive}
			/>
			{CONTENU_PAR_STATUT[etatRapport.statut]}
		</div>
	)
}
