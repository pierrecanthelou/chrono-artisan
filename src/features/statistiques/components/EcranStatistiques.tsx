import { useId, useState, type ReactNode } from 'react'

import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import type { ModeleService } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import type { VacancesService } from '../../../brain/VacancesService'

import { GroupeOnglets, type IdOnglet, type OngletStatistiques } from './GroupeOnglets'
import styles from './EcranStatistiques.module.css'
import { PanneauGraphique } from './PanneauGraphique'
import { PanneauRapport } from './PanneauRapport'
import { VueMoyennes } from './VueMoyennes'

/**
 * Écran « Statistiques » (CA-STA-1, CA-NAV-2/3/4/5, puis CA-NAV-7 pour Rapport et
 * Graphique et **CA-NAV-8 pour Moyennes**) — coquille à trois
 * onglets internes, jamais trois routes. Contrat de design
 * `.claude/raffinage/statistiques-it2.plan.md` § 3/§ 5 lot 3, canonique
 * `project/Atelier Artisan.dc.html` l.316-390 (rendu seulement — jamais les
 * nombres ni les textes, KR-051/013).
 *
 * **Une seule sortie** (CA-NAV-4) : `CoquilleEcran` présentation `push`,
 * `onSortir` reçu tel quel de `App.tsx` (`router.retour`).
 *
 * **Un seul panneau rendu** (§ 3 non négociable) : un unique
 * `role="tabpanel"` dont le CONTENU change avec l'onglet actif — jamais trois
 * panneaux montés et masqués. `idPanel` et `idTab` viennent d'un seul
 * `useId()`, posé ICI parce que c'est cet écran qui possède à la fois les
 * onglets et le panneau.
 *
 * **Écart assumé au motif WAI-ARIA « Tabs », et il découle du précédent** : les
 * trois `role="tab"` partagent le MÊME `aria-controls`, là où le motif en attend
 * un par onglet, chacun visant son propre `tabpanel`. Il n'y a ici qu'un panneau
 * à viser — les deux autres n'existent tout simplement pas dans le DOM, un seul
 * panneau monté étant ce qui tient CA-NAV-7 sur Rapport et Graphique (la vue
 * Moyennes en a été RETIRÉE le 2026-09-01, décision D1 : c'est une liste, elle
 * relève de CA-NAV-8 et défile — doc de critères l.44 et l.151). Pointer un
 * identifiant absent serait une référence pendante annoncée à la synthèse vocale,
 * strictement pire que ce partage. Le rattrapage est dans l'autre sens : le
 * panneau porte `aria-labelledby={idTab(ongletActif)}`, donc il est toujours
 * nommé par l'onglet réellement sélectionné, et la relation reste vraie dans les
 * deux sens pour l'onglet actif — le seul dont le panneau soit monté.
 *
 * L'onglet Rapport délègue tout à `PanneauRapport` (itération 3,
 * `statistiques-it3.plan.md` § 5 lot 2) : cet écran ne possède plus le filtre
 * de période ni le rapport lui-même — `PanneauRapport` possède `periodeActive`
 * et sa propre lecture via `useRapportPeriode`. L'onglet Graphique délègue de
 * même à `PanneauGraphique` (itération 4, `statistiques-it4.plan.md` § 5 lot 2,
 * successeur de `VueGraphique.tsx`, supprimé) : `EcranStatistiques` ne fait plus
 * que router `seanceService` (et, depuis l'itération 5, `modeleService`) vers
 * le panneau du bon onglet.
 *
 * `modeleService` (itération 5, `statistiques-it5.plan.md` § 5 lot 2) : requis,
 * même motif que les autres écrans qui composent le catalogue
 * (`CompositionEcrans.tsx` l.185-216) -- il ne sert qu'à `VueMoyennes`, seule
 * vue de cet écran à joindre le catalogue aux séances closes.
 *
 * `panneauxParOnglet` est un `Record<IdOnglet, ReactNode>`, jamais une chaîne
 * `if/else if/else` : une entrée manquante refuserait la compilation (TS2741)
 * au lieu de laisser un onglet neuf router vers rien. Construire les trois
 * éléments à chaque rendu ne les MONTE pas pour autant — seul celui indexé par
 * `ongletActif` est réconcilié dans l'arbre rendu ci-dessous, donc un seul
 * panneau reste réellement dans le DOM (CA-NAV-7).
 */

const ONGLETS: readonly OngletStatistiques[] = [
	{ id: 'rapport', libelle: 'Rapport' },
	{ id: 'graphique', libelle: 'Graphique' },
	{ id: 'moyennes', libelle: 'Moyennes' },
]

export type ProprietesEcranStatistiques = {
	readonly ecran: EcranCourant
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
	/**
	 * Itération 6 (`statistiques-it6.plan.md` § 5 lot 2) : requis, même motif
	 * que `modeleService` — il ne sert qu'à `PanneauRapport`, seul onglet à lire
	 * les périodes de vacances pour compter leurs jours de fermeture.
	 */
	readonly vacancesService: VacancesService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
}

export function EcranStatistiques({
	ecran,
	seanceService,
	modeleService,
	vacancesService,
	onSortir,
}: ProprietesEcranStatistiques) {
	const [ongletActif, setOngletActif] = useState<IdOnglet>('rapport')

	const idBase = useId()
	const idPanel = `${idBase}-panel`
	function idTab(id: IdOnglet): string {
		return `${idBase}-tab-${id}`
	}

	const panneauxParOnglet: Record<IdOnglet, ReactNode> = {
		rapport: <PanneauRapport seanceService={seanceService} vacancesService={vacancesService} />,
		graphique: <PanneauGraphique seanceService={seanceService} />,
		moyennes: <VueMoyennes seanceService={seanceService} modeleService={modeleService} />,
	}
	const contenuPanneau = panneauxParOnglet[ongletActif]

	return (
		<CoquilleEcran ecran={ecran} onSortir={onSortir}>
			<div className={styles.ecran}>
				<GroupeOnglets
					onglets={ONGLETS}
					actif={ongletActif}
					onChanger={setOngletActif}
					idTab={idTab}
					idPanel={idPanel}
				/>
				<div
					role="tabpanel"
					id={idPanel}
					aria-labelledby={idTab(ongletActif)}
					tabIndex={0}
					className={styles.panneau}
				>
					{contenuPanneau}
				</div>
			</div>
		</CoquilleEcran>
	)
}
