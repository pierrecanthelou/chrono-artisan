import { PastilleCategorie } from '../../../brain/components'
import { LIBELLES_CATEGORIE } from '../../../brain/regles'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import type { LigneRapport, RapportPeriode } from '../../../brain/utils/rapport'

import styles from './VueRapport.module.css'

/**
 * Vue « Rapport » — intitulé de la période, total de la période, quatre lignes
 * de catégorie (CA-STA-1, CA-STA-3, CA-STA-4, CA-STA-5, CA-STA-6 ; contrat de
 * design § 3). Composant purement présentationnel : `rapport` arrive déjà
 * calculé par `useRapportPeriode` (`agregerPeriode`), rien n'est recalculé ici.
 *
 * **Aucun contrôle de filtre ICI** : depuis l'itération 3 la rangée de pilules
 * existe, mais elle appartient à `PanneauRapport`, qui possède `periodeActive`
 * et n'en passe que le résultat — `intitule`. Cette vue ne sait toujours pas
 * quelle période elle affiche, et c'est ce qui la garde présentationnelle.
 *
 * `rapport.lignes` est déjà dans l'ordre de `CATEGORIES_RAPPORT` (garanti par
 * `agregerPeriode`) : cette vue ne trie, ne filtre ni ne complète rien — quatre
 * lignes, toujours les quatre mêmes, même à zéro.
 *
 * Libellés lus dans `LIBELLES_CATEGORIE` (`brain/regles.ts`), jamais réécrits —
 * c'est ce qui tient CA-STA-4 par construction. La pastille est
 * `brain/components/PastilleCategorie`, importée par le baril, jamais par son
 * chemin de fichier, et ne reçoit qu'une catégorie, jamais une teinte.
 *
 * Le pourcentage affiché (« NN % ») est un arrondi d'AFFICHAGE d'une fraction
 * déjà calculée (`ligne.part`, 0 à 1) — pas un second calcul métier : la seule
 * arithmétique de ce fichier est `Math.round(part * 100)`, jamais une division.
 * Elle est écrite **une seule fois par ligne**, et sa valeur sert aux deux usages
 * — le texte « NN % » et la largeur de la barre. Écrite deux fois, les deux
 * pouvaient diverger à la première retouche, et une barre qui ne mesurerait pas
 * le nombre écrit juste au-dessus est un défaut qu'aucun test de forme ne voit.
 *
 * Itération 6 (`statistiques-it6.plan.md` § 3 / § 5 lot 2) : `joursVacances`
 * rejoint `intitule`/`rapport` en prop SŒUR, jamais dans `rapport.lignes` ni
 * dans `rapport.totalMs` -- c'est ce qui tient CA-STA-5 PAR LE TYPE (§ 2 hors
 * périmètre du plan). La cinquième catégorie du registre, `vacances`, n'a donc
 * AUCUNE ligne dans la liste ni d'entrée dans le total : elle se lit à part,
 * dans `LigneVacances`, entre le total et le `<ul>` des quatre cartes -- jamais
 * comme une cinquième carte.
 */

const SUFFIXE_TOTAL = 'de travail'
/*
 * Zéro jour se dit en toutes lettres, jamais « Vacances 0 j » (revue
 * utilisatrice du 2026-09-01). C'est une MESURE, pas un état vide : la période a
 * bien été lue et elle ne contient aucune fermeture. À ne pas confondre avec
 * `joursVacances === null`, la lecture ÉCHOUÉE, qui ne rend aucune ligne du tout
 * -- les deux se distinguent au type, jamais à la valeur (doctrine BUG-115).
 *
 * Phrase de l'interface et non entrée de registre : `LIBELLES_CATEGORIE` nomme
 * une catégorie, il ne conjugue pas son absence. CA-STA-4 reste tenu par la
 * branche qui affiche bien, elle, le libellé du registre.
 */
const MENTION_SANS_VACANCES = 'Pas de vacances'
const NOTE_BAS_DE_BLOC =
	'Séances archivées incluses. Les vacances ne comptent pas comme du temps de travail.'

function LigneDeRapport({ ligne }: { readonly ligne: LigneRapport }) {
	// Arrondi d'affichage calculé UNE fois : le texte « NN % » et la largeur de la
	// barre sont deux vues du même entier, jamais deux arrondis.
	const pourcentage = Math.round(ligne.part * 100)

	return (
		<li className={styles.carte}>
			<div className={styles.enTeteLigne}>
				<PastilleCategorie categorie={ligne.categorie} />
				<span className={styles.libelle}>{LIBELLES_CATEGORIE[ligne.categorie]}</span>
			</div>
			<div className={styles.mesures}>
				<span className={styles.duree}>{formaterDureeHeuresMinutes(ligne.dureeMs)}</span>
				<span className={styles.pourcentage}>{pourcentage} %</span>
			</div>
			<div className={styles.piste}>
				<div
					className={`${styles.remplissage} ${styles[ligne.categorie]}`}
					style={{ width: `${pourcentage}%` }}
				/>
			</div>
		</li>
	)
}

/**
 * Mention « ● Vacances 22 j » -- sous-composant colocalisé non exporté (patron
 * « branche JSX commentée », docs/WORKFLOW.md) : un seul appelant, `VueRapport`,
 * jamais un fichier `MentionJoursVacances.tsx` (arbitrage nº 4 du plan d'it6,
 * un composant à un seul appelant est une dette).
 *
 * Une LIGNE, pas une carte : ni piste, ni pourcentage (la mention n'est pas une
 * part d'un tout, clause CA-STA-3). Le libellé vient de `LIBELLES_CATEGORIE`,
 * jamais réécrit en dur -- c'est ce qui tient CA-STA-4 par construction. L'unité
 * est toujours collée à la valeur : un nombre nu se lirait en heures.
 *
 * **Rendue APRÈS le `<ul>`, sous la dernière carte (« Boutique »)** -- revue
 * utilisatrice du 2026-09-01, qui amende le § 3 du plan d'it6 (il la plaçait
 * entre le total et la liste) : ouvrir la lecture sur les vacances était
 * contestable, le temps de travail se lit d'abord. Toujours HORS du `<ul>`,
 * l'arbitrage nº 4 restant entier -- ce qu'il rejetait était un rendu frère du
 * `Record` exhaustif de `PanneauRapport`, pas une position dans cette vue-ci.
 * L'ordre est un observable, épinglé par `VueRapport.test.tsx`.
 *
 * Rendue uniquement quand `joursVacances !== null` (choix fait par l'appelant,
 * jamais ici) : `0` est une MESURE et s'affiche « Vacances 0 j », sans
 * placeholder ; `null` (lecture des vacances échouée) ne rend aucune ligne,
 * jamais « 0 j » -- un chiffre inventé (doctrine BUG-115).
 */
function LigneVacances({ joursVacances }: { readonly joursVacances: number }) {
	const aucuneVacance = joursVacances === 0
	const classes = aucuneVacance
		? `${styles.ligneVacances} ${styles.ligneVacancesAttenuee}`
		: styles.ligneVacances

	return (
		<p className={classes}>
			<PastilleCategorie categorie="vacances" attenuee={aucuneVacance} />
			{aucuneVacance ? (
				<span className={styles.libelleVacances}>{MENTION_SANS_VACANCES}</span>
			) : (
				<>
					<span className={styles.libelleVacances}>{LIBELLES_CATEGORIE.vacances}</span>{' '}
					<span className={styles.valeurVacances}>{joursVacances} j</span>
				</>
			)}
		</p>
	)
}

export type ProprietesVueRapport = {
	readonly intitule: string
	readonly rapport: RapportPeriode
	/**
	 * Nombre de jours de fermeture distincts recouvrant la période, ou `null` si
	 * la lecture des vacances a échoué -- itération 6. Prop SOEUR de `rapport` :
	 * n'entre ni dans `rapport.totalMs` ni dans `rapport.lignes` (CA-STA-5).
	 */
	readonly joursVacances: number | null
}

export function VueRapport({ intitule, rapport, joursVacances }: ProprietesVueRapport) {
	return (
		<div className={styles.vue}>
			<p className={styles.intitule}>{intitule}</p>
			<p className={styles.total}>
				<span className={styles.valeurTotal}>
					{formaterDureeHeuresMinutes(rapport.totalMs)}
				</span>{' '}
				<span className={styles.suffixeTotal}>{SUFFIXE_TOTAL}</span>
			</p>
			<ul className={styles.liste}>
				{rapport.lignes.map((ligne) => (
					<LigneDeRapport key={ligne.categorie} ligne={ligne} />
				))}
			</ul>
			{joursVacances !== null && <LigneVacances joursVacances={joursVacances} />}
			<p className={styles.note}>{NOTE_BAS_DE_BLOC}</p>
		</div>
	)
}
