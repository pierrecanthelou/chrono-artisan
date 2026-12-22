import type { ReactElement } from 'react'

import type { ModeleService } from '../../../brain/ModeleService'
import type { MoyenneReference, SeanceService } from '../../../brain/SeanceService'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import { useMoyennesReferences, type EtatMoyennes } from '../hooks/useMoyennesReferences'

import stylesVide from './VueVide.module.css'
import styles from './VueMoyennes.module.css'

/**
 * Vue « Moyennes » de l'écran Statistiques (§ 1.5 « Moyennes par référence »)
 * — une carte par référence du catalogue, plus les références orphelines
 * (séances closes dont le modèle n'existe plus/pas). Contrat de design
 * `.claude/raffinage/statistiques-it5.plan.md` § 3 -- canonique
 * `project/Atelier Artisan.dc.html` l.373-384 pour le RENDU seulement
 * (KR-051/013 : ni ses nombres ni ses textes n'en viennent).
 *
 * **Aucune arithmétique ici** (KR-043) : `useMoyennesReferences` rend déjà
 * `fusionnerMoyennes(modeles, groupes)` -- ce fichier ne fait que choisir un
 * texte et une classe CSS par valeur déjà calculée.
 *
 * **Aucune légende de catégorie** (CA-STA-4 sans objet, cadrage nº 11) : la
 * jauge est neutre, jamais la palette `CategoriesData.module.css`.
 *
 * Remplace, à cette itération, les deux textes de l'état vide unique posés à
 * `statistiques-it2` -- une référence sans séance close est désormais une
 * carte (« Pas encore de séance terminée »), plus un vide (plan § 8,
 * désaccord nº 1/2).
 */

const TITRE_VIDE = "Aucune référence pour l'instant"
const NOTE_VIDE = 'Crée une référence dans le catalogue pour voir apparaître sa moyenne ici.'

const TITRE_INDISPONIBLE = 'Moyennes indisponibles'
const NOTE_INDISPONIBLE = "Aucune donnée n'a pu être lue."

const NOTE_PIED = 'Calculé sur les séances terminées et archivées de chaque référence.'

/** Tiret cadratin (U+2014) -- rendu d'une moyenne absente (§ 3). */
const TIRET_CADRATIN = '—'

function texteCompte(nombreSeances: number): string {
	if (nombreSeances === 0) {
		return 'Pas encore de séance terminée'
	}
	if (nombreSeances === 1) {
		return '1 séance'
	}
	return `${nombreSeances} séances`
}

/**
 * Une carte de référence -- non interactive (§ 3 : pas de `button`, pas de
 * `tabindex`, pas d'état survolé). Sous-composant colocalisé (docs/WORKFLOW.md,
 * patron « branche JSX commentée ») : la durée porte deux rendus distincts
 * selon `moyenneParUniteMs`, qui avaient besoin d'un commentaire chacun.
 */
function CarteReference({ moyenne }: { readonly moyenne: MoyenneReference }) {
	// Testé EN LIGNE, jamais via un booléen intermédiaire : `dureeConnue` ne
	// rétrécit pas le type, ce qui obligeait à une assertion `as number` — la seule
	// du code produit, et posée exactement sur la frontière null / 0 que tout le
	// contrat s'emploie à tenir.
	const dureeMs = moyenne.moyenneParUniteMs
	return (
		<li className={styles.carte}>
			<div className={styles.ligneHaut}>
				<div className={styles.identite}>
					<p className={styles.nom} title={moyenne.libelle}>
						{moyenne.libelle}
					</p>
					<p className={styles.compte}>{texteCompte(moyenne.nombreSeances)}</p>
				</div>
				<p
					className={
						dureeMs === null ? `${styles.duree} ${styles.dureeVide}` : styles.duree
					}
				>
					{dureeMs === null ? TIRET_CADRATIN : formaterDureeHeuresMinutes(dureeMs)}
				</p>
			</div>
			<div className={styles.piste} aria-hidden="true">
				<div
					className={styles.remplissage}
					style={{ width: `${moyenne.pourcentageJauge}%` }}
				/>
			</div>
		</li>
	)
}

/** État « catalogue et orphelines tous deux vides » (§ 3). */
function MoyennesVide() {
	return (
		<div className={stylesVide.carte}>
			<p className={stylesVide.titre}>{TITRE_VIDE}</p>
			<p className={stylesVide.note}>{NOTE_VIDE}</p>
		</div>
	)
}

/** État « une des deux lectures a échoué » -- distinct de l'état vide (BUG-107). */
function MoyennesIndisponibles() {
	return (
		<div className={stylesVide.carte}>
			<p className={stylesVide.titre}>{TITRE_INDISPONIBLE}</p>
			<p className={stylesVide.note}>{NOTE_INDISPONIBLE}</p>
		</div>
	)
}

function ListeMoyennes({ moyennes }: { readonly moyennes: readonly MoyenneReference[] }) {
	return (
		<div className={styles.vue}>
			<div className={styles.entete}>
				<span>Référence</span>
				<span>Temps moyen par unité</span>
			</div>
			<ul className={styles.liste}>
				{moyennes.map((moyenne) => (
					<CarteReference key={moyenne.cle} moyenne={moyenne} />
				))}
			</ul>
			<p className={styles.notePied}>{NOTE_PIED}</p>
		</div>
	)
}

export type ProprietesVueMoyennes = {
	readonly seanceService: SeanceService
	readonly modeleService: ModeleService
}

/**
 * Union discriminée à trois variantes, `switch` SANS `default`, retour typé
 * `ReactElement` (jamais `ReactNode`, qui admet `undefined` et n'émet pas
 * TS2366 -- CLAUDE.md, même patron que `contenuGraphique` de
 * `PanneauGraphique.tsx`) : une quatrième variante ajoutée demain à
 * `EtatMoyennes` refuse la compilation ici, plutôt que de retomber en
 * silence sur la première branche (sonde manuelle § 7 du plan, BUG-117).
 */
function contenuMoyennes(etat: EtatMoyennes): ReactElement {
	switch (etat.statut) {
		case 'chargement':
			return <></>
		case 'indisponible':
			return <MoyennesIndisponibles />
		case 'pret':
			return etat.moyennes.length === 0 ? (
				<MoyennesVide />
			) : (
				<ListeMoyennes moyennes={etat.moyennes} />
			)
	}
}

export function VueMoyennes({ seanceService, modeleService }: ProprietesVueMoyennes) {
	const etat = useMoyennesReferences(seanceService, modeleService)
	return contenuMoyennes(etat)
}
