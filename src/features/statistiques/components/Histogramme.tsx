import { CATEGORIES_RAPPORT, LIBELLES_CATEGORIE, type CategorieTemps } from '../../../brain/regles'
import {
	formaterJourMoisNumerique,
	formaterMoisAnneeNumerique,
} from '../../../brain/utils/jourMois'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import type { EtendueGraphique, SeauAgrege } from '../../../brain/utils/seaux'

import styles from './Histogramme.module.css'

/**
 * Histogramme empilé de l'onglet Graphique (CA-STA-2, moitié « graphique »,
 * CA-STA-4) — une barre par seau, un pan par catégorie, une légende dessous.
 *
 * **Composant purement présentationnel** : `seaux` arrive déjà calculé
 * (`useHistogrammeEtendue` → `agregerSeaux`), rien n'est resommé ici, et
 * `hauteurRelative`/`segments[].pourcentage` sont consommés tels quels — ce
 * fichier **ne calcule aucun pourcentage** (contrat de design § 3).
 *
 * La légende additionne les `dureeMs` déjà agrégés de chaque seau pour obtenir un
 * total par catégorie sur toute l'étendue : une addition simple de nombres déjà
 * calculés par `agregerPeriode` (une par seau), pas une formule métier — à la
 * différence de `seaux.ts`, ce fichier n'entre donc pas dans le périmètre muté
 * (`docs/WORKFLOW.md` § Score de mutation).
 *
 * **Les classes de couleur de catégorie sont PARTAGÉES entre un pan de barre et
 * sa carte de légende** (`styles[categorie]`, `Histogramme.module.css`, qui
 * `composes` depuis `CategoriesData.module.css`, même base que
 * `VueRapport.module.css`) : c'est ce qui tient CA-STA-4 par construction, et ce
 * que le test « légende » du plan asserte (jsdom ne voit pas la teinte, KR-060 —
 * on assère la classe, donc le token source).
 *
 * La carte de légende est un sous-composant NON EXPORTÉ, jamais une primitive
 * `brain/` (désaccord nº 4 du plan `statistiques-it4`, `REJETÉ`) : ses deux
 * consommateurs (segment, légende) vivent tous deux dans ce fichier.
 */

/** Les quatre catégories de temps, dans l'ordre du registre. */
const CATEGORIES_DE_TRAVAIL: readonly CategorieTemps[] = CATEGORIES_RAPPORT.filter(
	(categorie): categorie is CategorieTemps => categorie !== 'vacances',
)

/**
 * Libellé d'axe d'un seau — **entièrement chiffré**, « 15/06 » sur « 3 mois » et
 * « 06/26 » sur « Année » : `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — les DEUX étendues du GRAPHIQUE », point *(d)*, tranchée avec
 * l'utilisatrice le 2026-08-31 sur un **chevauchement constaté à l'usage** — treize
 * colonnes n'ont que 25,1 px chacune, là où « 15 juin » en demande ~33.
 *
 * Dérivé au compilateur (`switch` sans `default`, retour `string`) : une troisième
 * étendue ferait refuser la compilation plutôt que de rendre le libellé de la
 * première sans un mot.
 */
function libelleAxe(etendue: EtendueGraphique, seau: SeauAgrege): string {
	switch (etendue) {
		case 'troisMois':
			return formaterJourMoisNumerique(seau.bornes.debut)
		case 'annee':
			return formaterMoisAnneeNumerique(seau.bornes.debut)
	}
}

/** Une colonne : la barre empilée, puis son libellé d'axe. */
function ColonneDeBarre({
	etendue,
	seau,
}: {
	readonly etendue: EtendueGraphique
	readonly seau: SeauAgrege
}) {
	const pansPeuples = seau.segments.filter((segment) => segment.pourcentage > 0)

	return (
		<div className={styles.colonne}>
			<div className={styles.pisteBarre}>
				<div className={styles.barre} style={{ height: `${seau.hauteurRelative * 100}%` }}>
					{pansPeuples.map((segment) => (
						<div
							key={segment.categorie}
							className={`${styles.segment} ${styles[segment.categorie]}`}
							style={{ height: `${segment.pourcentage}%` }}
						/>
					))}
				</div>
			</div>
			<span className={styles.libelleAxe}>{libelleAxe(etendue, seau)}</span>
		</div>
	)
}

/** Le total, sur toute l'étendue, d'une catégorie — somme des seaux déjà agrégés. */
function totalParCategorie(seaux: readonly SeauAgrege[], categorie: CategorieTemps): number {
	return seaux.reduce((somme, seau) => {
		const ligne = seau.rapport.lignes.find((ligne) => ligne.categorie === categorie)
		return somme + (ligne?.dureeMs ?? 0)
	}, 0)
}

/** Une carte de légende : pastille, libellé, durée — même format que `VueRapport`. */
function CarteLegendeCategorie({
	categorie,
	dureeMs,
}: {
	readonly categorie: CategorieTemps
	readonly dureeMs: number
}) {
	return (
		<li className={styles.carteLegende}>
			<span className={`${styles.pastilleLegende} ${styles[categorie]}`} aria-hidden="true" />
			<span className={styles.libelleLegende}>{LIBELLES_CATEGORIE[categorie]}</span>
			<span className={styles.dureeLegende}>{formaterDureeHeuresMinutes(dureeMs)}</span>
		</li>
	)
}

export type ProprietesHistogramme = {
	readonly etendue: EtendueGraphique
	readonly seaux: readonly SeauAgrege[]
}

export function Histogramme({ etendue, seaux }: ProprietesHistogramme) {
	return (
		<div className={styles.histogramme}>
			<div className={styles.barres}>
				{seaux.map((seau) => (
					<ColonneDeBarre key={seau.bornes.debut} etendue={etendue} seau={seau} />
				))}
			</div>
			<ul className={styles.legende}>
				{CATEGORIES_DE_TRAVAIL.map((categorie) => (
					<CarteLegendeCategorie
						key={categorie}
						categorie={categorie}
						dureeMs={totalParCategorie(seaux, categorie)}
					/>
				))}
			</ul>
		</div>
	)
}
