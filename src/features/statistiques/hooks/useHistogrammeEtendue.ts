import { useEffect, useState } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'
import { intitulePeriode, type BornesPeriode } from '../../../brain/utils/periodes'
import { formaterJourMoisPhrase } from '../../../brain/utils/jourMois'
import {
	agregerSeaux,
	decouperEtendue,
	type DecoupageEtendue,
	type EtendueGraphique,
	type SeauAgrege,
} from '../../../brain/utils/seaux'

/**
 * Lecture + calcul de l'histogramme empilé de l'onglet Graphique (CA-STA-2,
 * moitié « graphique ») — **calqué trait pour trait sur `useRapportPeriode`**
 * (`.claude/raffinage/statistiques-it4.plan.md` § 5 lot 2), même garde `annule`,
 * même `.catch()` sous cette garde, même intitulé calculé UNE seule fois avant la
 * chaîne de promesses, même troisième variante `'indisponible'` distincte de
 * l'échec de lecture (BUG-107 / BUG-115).
 *
 * **UNE lecture, UN `instant`** (veto Tech Lead, désaccord nº 7 du plan) :
 * `sourcesPeriode(decoupage.debut, decoupage.fin)` est appelée **une seule fois**
 * par exécution de l'effet, et `lecture.instant` — le seul instant de cette
 * lecture-là — est l'unique instant passé à `agregerSeaux`. Treize lectures
 * donneraient treize instants, donc un écart d'une seconde entre la somme des
 * barres et le total du rapport, invisible à l'écran et qu'aucun test de forme ne
 * verrait.
 *
 * `etendue` entre dans les dépendances de l'effet : basculer la pilule relit
 * `sourcesPeriode` sur les nouvelles bornes. Un changement d'étendue pendant une
 * lecture en cours laisse l'ancienne promesse résoudre dans le vide — la garde
 * `annule` de CHAQUE exécution de l'effet ferme la sienne au démontage de cette
 * exécution (le nettoyage React tourne avant le prochain effet), donc seule la
 * dernière étendue demandée peut encore écrire l'état (BUG-107).
 */

/**
 * L'étendue et son titre VOYAGENT dans la variante `'pret'`, avec les seaux qu'ils
 * décrivent — même geste qu'`intitule` dans `useRapportPeriode.ts`. Les laisser au
 * composant, qui possède la pilule, en ferait une SECONDE source : entre le clic et
 * la résolution de la lecture, il apparierait l'étendue NEUVE aux seaux PÉRIMÉS —
 * treize colonnes hebdomadaires étiquetées en mois, sous un titre « Année » lu sur
 * des bornes de semaine (BUG-116). Ici l'appariement est impossible à rompre.
 *
 * **`decoupage` n'est PAS porté par l'état**, et c'est délibéré : il est l'ingrédient
 * qui permet de RE-DÉRIVER un titre en aval, donc de rouvrir la seconde source qu'on
 * vient de fermer — et `noUnusedLocals` ne voit pas un membre de type inutilisé.
 * Les seaux portent chacun leurs propres bornes ; personne d'autre n'en a besoin.
 */
export type EtatHistogramme =
	| { readonly statut: 'chargement' }
	| {
			readonly statut: 'pret'
			readonly etendue: EtendueGraphique
			readonly titre: string
			readonly seaux: readonly SeauAgrege[]
	  }
	| { readonly statut: 'indisponible' }

const SEPARATEUR_TITRE = ' · '

/**
 * Le titre exact du graphique pour cette étendue — arbitrage utilisatrice du
 * 2026-08-31 (passage de relais lot 1 → lot 2 § 5, `docs/Atelier - critères
 * d'acceptance.md` § 7, clause « CA-STA-2 — les DEUX étendues du GRAPHIQUE »,
 * point *(c)*), qui remplace la ligne « Titre du graphique » du § 3 du plan.
 *
 * **Exhaustivité au compilateur** : `switch` sans `default`, retour typé — une
 * troisième étendue ferait refuser la compilation plutôt que de rendre le titre
 * de la première sans un mot.
 *
 * **Peut lever** : la branche « Année » demande `intitulePeriode`, qui lève sur
 * des bornes mal formées (BUG-115). C'est le comportement voulu — `titrerSansLever`
 * ci-dessous l'absorbe UNE fois, avant la chaîne de promesses, comme
 * `intitulerSansLever` dans `useRapportPeriode.ts`. Le millésime de la forme
 * « Année » vient d'`intitulePeriode`, jamais d'un millésime écrit à la main.
 *
 * **Privée au module, et c'est la protection** : l'appeler depuis un composant la
 * ferait lever PENDANT LE RENDU, hors de toute garde, et `src/` n'a aucun
 * `ErrorBoundary` (KR-069, BUG-100) — l'arbre entier tomberait. Son seul appelant
 * légitime est `titrerSansLever`, sous `try`.
 */
function titreHistogramme(etendue: EtendueGraphique, decoupage: DecoupageEtendue): string {
	switch (etendue) {
		case 'troisMois':
			return `3 derniers mois${SEPARATEUR_TITRE}par semaine`
		case 'annee': {
			const bornesAnnuelles: BornesPeriode = {
				debut: decoupage.debut,
				fin: decoupage.fin,
				periode: 'annee',
			}
			return `${intitulePeriode(bornesAnnuelles)}${SEPARATEUR_TITRE}par mois`
		}
	}
}

/**
 * Le titre de `decoupage`, ou `null` si les bornes sont illisibles (BUG-115) — même
 * patron que `intitulerSansLever` d'`useRapportPeriode.ts`.
 *
 * **Deux sondes, pas une.** Le titre ne lève que sur l'étendue « Année », sa forme
 * « 3 mois » étant une chaîne fixe ; le libellé d'axe, lui, lève sur les DEUX. Sans
 * la seconde sonde, une horloge illisible laissait « 3 mois » afficher « Pas encore
 * de quoi tracer un graphique » — un message RASSURANT sur une donnée corrompue,
 * exactement ce que l'arbitrage du 2026-08-30 a écarté pour le rapport, et une
 * asymétrie avec `PanneauRapport`, qui dégrade sur ses trois périodes.
 */
function titrerSansLever(etendue: EtendueGraphique, decoupage: DecoupageEtendue): string | null {
	try {
		const titre = titreHistogramme(etendue, decoupage)
		formaterJourMoisPhrase(decoupage.debut)
		return titre
	} catch {
		return null
	}
}

export function useHistogrammeEtendue(
	seanceService: SeanceService,
	etendue: EtendueGraphique,
): EtatHistogramme {
	const [etat, setEtat] = useState<EtatHistogramme>({ statut: 'chargement' })

	useEffect(() => {
		let annule = false
		const instant = seanceService.maintenant()
		const decoupage = decouperEtendue(etendue, instant)

		const titre = titrerSansLever(etendue, decoupage)
		if (titre === null) {
			// Bornes corrompues (BUG-115) : aucune lecture de `sourcesPeriode` ne
			// réparerait un titre illisible, et retenter `titreHistogramme` lèverait de
			// nouveau sur les mêmes bornes. Dégradation immédiate et DISTINCTE de
			// BUG-107 -- voir le docbloc du hook.
			setEtat({ statut: 'indisponible' })
			return
		}

		void seanceService
			.sourcesPeriode(decoupage.debut, decoupage.fin)
			.then((lecture) => {
				if (annule) {
					return
				}
				setEtat({
					statut: 'pret',
					etendue,
					titre,
					seaux: agregerSeaux(decoupage, lecture.jours, lecture.instant),
				})
			})
			.catch(() => {
				if (annule) {
					return
				}
				setEtat({
					statut: 'pret',
					etendue,
					titre,
					seaux: agregerSeaux(decoupage, [], instant),
				})
			})

		return () => {
			annule = true
		}
	}, [seanceService, etendue])

	return etat
}
