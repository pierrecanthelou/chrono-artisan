import { useState, type ReactElement } from 'react'

import { ControleSegmente, type OptionSegment } from '../../../brain/components/ControleSegmente'
import type { SeanceService } from '../../../brain/SeanceService'
import type { EtendueGraphique } from '../../../brain/utils/seaux'
import { useHistogrammeEtendue, type EtatHistogramme } from '../hooks/useHistogrammeEtendue'

import { Histogramme } from './Histogramme'
import styles from './PanneauGraphique.module.css'
import stylesVide from './VueVide.module.css'

/**
 * Panneau « Graphique » de l'écran Statistiques (CA-STA-2, moitié « graphique »)
 * — possède `etendueActive` et fait suivre l'histogramme empilé de l'étendue
 * choisie. Successeur de `VueGraphique.tsx` (supprimé), dont l'état vide seul
 * habitait cet onglet depuis l'itération 2.
 *
 * Contrat de design `.claude/raffinage/statistiques-it4.plan.md` § 3 : rend, dans
 * cet ordre, `ControleSegmente` (variante `filtre`, **premier enfant**), puis le
 * titre, puis `Histogramme` (qui porte lui-même les pans ET la légende).
 *
 * **BUG-115** : bornes corrompues (`useHistogrammeEtendue` rend `'indisponible'`)
 * rendent le libellé seul, suivi d'une phrase, plus aucune barre — même patron
 * que `PeriodeIndisponible` de `PanneauRapport.tsx` (texte identique, arbitré
 * avec l'utilisatrice le 2026-08-30), colocalisé ici sous son propre nom car
 * `PanneauRapport.tsx` n'est pas dans ce lot et le sous-composant y est privé.
 *
 * **Étendue entièrement vide** : bascule sur le texte d'état vide de
 * `VueVide.module.css` (consommé, jamais modifié) — titre inchangé depuis
 * `VueGraphique.tsx`, note réécrite (« cette semaine » était faux dès l'étendue
 * Année).
 */

const LIBELLES_ETENDUE: Readonly<Record<EtendueGraphique, string>> = {
	troisMois: '3 mois',
	annee: 'Année',
}

/**
 * Les options du filtre d'étendue, **dérivées** de `LIBELLES_ETENDUE` — jamais un
 * tableau écrit à la main : une clé manquante au registre ferait refuser la
 * compilation (TS2741), là où `ControleSegmente<V extends string>` étant
 * générique ne rougirait jamais sur un tableau incomplet.
 */
const OPTIONS_ETENDUE: readonly OptionSegment<EtendueGraphique>[] = (
	Object.keys(LIBELLES_ETENDUE) as readonly EtendueGraphique[]
).map((etendue) => ({ valeur: etendue, libelle: LIBELLES_ETENDUE[etendue] }))

/** Copie validée par l'utilisatrice le 2026-08-30 (BUG-115) — recopiée mot pour mot. */
const INTITULE_INDISPONIBLE = 'Période indisponible'
const PHRASE_INDISPONIBLE = "Aucune donnée n'a pu être lue pour cette période."

/**
 * État « bornes corrompues » — le libellé seul, puis la phrase, sans aucune
 * barre. Sous-composant colocalisé (docs/WORKFLOW.md, patron « branche JSX
 * commentée »).
 */
function PeriodeIndisponible() {
	return (
		<div className={styles.indisponible}>
			<p className={styles.intituleIndisponible}>{INTITULE_INDISPONIBLE}</p>
			<p className={styles.phraseIndisponible}>{PHRASE_INDISPONIBLE}</p>
		</div>
	)
}

const TITRE_VIDE = 'Pas encore de quoi tracer un graphique'
const NOTE_VIDE = 'Termine une séance pour voir ton temps réparti ici.'

/**
 * État « étendue entièrement vide » — carte habitée, jamais un histogramme plat
 * (contrat de design § 3, « États »). Réutilise `VueVide.module.css`, le même
 * habillage que `VueMoyennes`, sans le modifier.
 */
function EtendueVide() {
	return (
		<div className={stylesVide.carte}>
			<p className={stylesVide.titre}>{TITRE_VIDE}</p>
			<p className={stylesVide.note}>{NOTE_VIDE}</p>
		</div>
	)
}

/**
 * Ce que le panneau rend sous le filtre, selon l'état de la lecture.
 *
 * **`switch` sans `default`, retour typé HORS `undefined`** : `EtatHistogramme` est
 * une union de trois littéraux, et une quatrième variante doit faire REFUSER la
 * compilation (TS2366) plutôt que rendre le vide sans un mot — règle permanente de
 * `CLAUDE.md`, « une union de littéraux se consomme sous garantie du compilateur ».
 *
 * **Le type de retour est `ReactElement | null` et surtout PAS `ReactNode`** :
 * TS n'émet TS2366 que si le type déclaré n'admet pas `undefined`, et `ReactNode`
 * l'admet (`@types/react`). Avec `ReactNode`, ce `switch` a la bonne forme et
 * AUCUNE garantie — mesuré : variante ajoutée à l'union, `tsc --noEmit` reste vert.
 * Avec `ReactElement | null`, il rougit. Le `default:` n'est pas le seul piège.
 *
 * Le titre et l'étendue sont lus SUR L'ÉTAT, jamais sur la pilule : ils décrivent
 * les seaux affichés ici, pas ceux qui sont en train d'être lus.
 */
function contenuGraphique(etat: EtatHistogramme): ReactElement | null {
	switch (etat.statut) {
		case 'chargement':
			return null
		case 'indisponible':
			return <PeriodeIndisponible />
		case 'pret': {
			// Barre isolée à zéro : invisible, acceptable (contrat de design § 3) --
			// c'est l'étendue ENTIÈRE vide qui bascule sur le texte d'état vide.
			if (etat.seaux.every((seau) => seau.rapport.totalMs === 0)) {
				return <EtendueVide />
			}
			return (
				<>
					<p className={styles.titre}>{etat.titre}</p>
					<Histogramme etendue={etat.etendue} seaux={etat.seaux} />
				</>
			)
		}
	}
}

export type ProprietesPanneauGraphique = {
	readonly seanceService: SeanceService
}

export function PanneauGraphique({ seanceService }: ProprietesPanneauGraphique) {
	const [etendueActive, setEtendueActive] = useState<EtendueGraphique>('troisMois')
	const etat = useHistogrammeEtendue(seanceService, etendueActive)

	return (
		<div className={styles.panneau}>
			<ControleSegmente
				legende="Étendue"
				variante="filtre"
				options={OPTIONS_ETENDUE}
				valeur={etendueActive}
				onChanger={setEtendueActive}
			/>
			{contenuGraphique(etat)}
		</div>
	)
}
