import type { BornesPeriode } from './periodes'
import { nombreJoursPeriode } from './periodeVacances'
import type { JourISO } from './temps'

/**
 * Nombre de jours de fermeture **distincts** que recouvre une période de
 * statistiques — la cinquième catégorie, celle qui se compte en **jours**.
 *
 * **Source de la règle** : `docs/Atelier - critères d'acceptance.md` l.160, clause
 * « CA-STA-3 — la cinquième catégorie, Vacances, se compte en JOURS », tranchée
 * avec l'utilisatrice le 2026-08-29. La bande Vacances porte un « nombre de jours
 * de fermeture », jamais une durée de travail convertie : convertir exigerait une
 * journée de référence que rien dans ce produit ne définit, et le total resterait
 * **plausible** tout en étant inventé. Conséquence directe, et c'est la raison
 * d'être de la règle : cette valeur n'entre **ni** dans le total de la période
 * **ni** dans la somme de CA-STA-5 — elle se lit à côté, comme ce qui explique un
 * creux. Rien ici ne convertit donc un jour en heure, et le fichier ne contient
 * aucun des nombres qui le permettraient (critère de sortie du lot, plan d'it6
 * § 5).
 *
 * **Jours DISTINCTS, jamais une somme** : un jour recouvert par deux périodes
 * compte **une fois**. Ce n'est pas une règle neuve — c'est la lecture nécessaire
 * de « jour de fermeture » : un jour est fermé ou il ne l'est pas. Appui : une
 * période de vacances est un **marqueur**, pas une enveloppe (doc de critères,
 * § 14 point 14, cas 7, l.397) ; elle n'interdit rien, elle explique les creux.
 * L'écriture est donc une **union d'intervalles**, et c'est cette union-là que le
 * score de mutation vient sonder — une somme naïve rendrait un nombre plus grand
 * que la période elle-même sans qu'aucun test de forme ne s'en aperçoive.
 *
 * **Ne lève jamais** (contrat de comportement du plan d'it6 § 4, point 4). Une
 * période dont une borne est illisible — forme qui n'est pas `AAAA-MM-JJ`, ou jour
 * inexistant au calendrier — est **ignorée**, et les autres restent comptées. Le
 * motif n'est pas la clémence : cette fonction est appelée dans le `.then` du hook
 * de rapport, où une levée serait rattrapée par le `.catch()` terminal et
 * **dégraderait tout le rapport** en rapport vide pour un seul enregistrement
 * abîmé. `nombreJoursPeriode`, elle, lève — et c'est bien ce qu'elle doit faire à
 * l'écriture d'une période ; c'est ici, en **lecture**, que le refus à voix haute
 * n'a plus d'appelant capable d'en faire quoi que ce soit.
 *
 * Fichier **pur** : aucune horloge, aucun stockage, aucune clé de persistance
 * (KR-002, règle ESLint `REGLES_HORLOGE_AMBIANTE`). C'est ce qui le met dans
 * `mutate` (`stryker.config.json`, **au même commit**, KR-043) plutôt que dans un
 * hook d'écran, où il serait à la fois hors du score de mutation et hors de toute
 * table dorée.
 *
 * Il n'importe **pas** `VacancesService` : `IntervalleJours` est un type
 * **structurel**, et une `PeriodeVacances` s'y coule sans conversion. Un utilitaire
 * pur ne dépend pas d'un service — et celui-ci se teste sans bouchon.
 *
 * Il ne porte **aucun registre de données** : pas de `Stryker disable`, pas
 * d'entrée de table dorée. Tous ses mutateurs restent générés.
 */

/**
 * Le compte d'une période sans aucun jour de fermeture. Une **mesure**, jamais un
 * état vide : « 0 j » se lit, et il est vrai.
 */
const AUCUN_JOUR = 0

/** Un jour de plus dans un rang — les comptes sont inclusifs des deux côtés. */
const UN_JOUR = 1

/**
 * Rang du dernier jour déjà couvert, **avant** le premier tour de fusion.
 *
 * `nombreJoursPeriode(bornes.debut, bornes.debut)` vaut `1` : les rangs utiles
 * commencent donc à 1, et `0` est le seul rang dont aucun jour des bornes ne peut
 * être le successeur immédiat par erreur. C'est aussi ce qui **borne la fusion par
 * le bas** : le premier jour neuf du premier intervalle vaut au moins le successeur
 * de ce rang-ci, ce qui rogne d'un coup tout ce qui déborde avant `bornes.debut`.
 */
const AVANT_LE_PREMIER_RANG = 0

/**
 * Un intervalle de jours civils, **bornes comprises** — la forme minimale qu'une
 * période de vacances présente à ce calcul.
 *
 * Type **structurel** et non `PeriodeVacances` : ce module n'a besoin ni de l'`id`,
 * ni du `motif`, ni du `creeLe`, et les demander ferait dépendre un utilitaire pur
 * du contrat d'un service. Une `PeriodeVacances` s'y assigne telle quelle.
 */
export type IntervalleJours = {
	readonly dateDebut: JourISO
	readonly dateFin: JourISO
}

/**
 * Le même intervalle une fois projeté en **rangs entiers** relatifs à
 * `bornes.debut`, dont le rang vaut `1`.
 *
 * Passer par des entiers plutôt que de comparer des jours civils est ce qui évite
 * de redupliquer un calendrier ici : `nombreJoursPeriode` sait déjà lire un jour,
 * et un rang entier se fusionne sans regarder ni mois ni année bissextile.
 */
type IntervalleEntier = {
	readonly debut: number
	readonly fin: number
}

/**
 * L'intervalle entier d'une période, **rogné en haut** par la fin des bornes — ou
 * `null` si l'une des trois dates lues est illisible.
 *
 * `null` ne signifie **que** « illisible » : une période hors des bornes, ou dont
 * la fin précède le début, rend bien un intervalle, simplement vide une fois rogné
 * — c'est la fusion qui l'écarte, et une seconde garde ici serait un mutant
 * increvable, puisque aucune entrée ne pourrait distinguer les deux écritures.
 *
 * Le rognage **du bas** n'est pas écrit non plus, et pour la même raison : la
 * fusion démarre au successeur d'`AVANT_LE_PREMIER_RANG`, elle rogne donc déjà tout
 * ce qui commence avant `bornes.debut`.
 *
 * **Trois lectures dans un seul `try`**, dont celle des bornes, recalculée à chaque
 * période au lieu d'être hissée hors de la boucle. C'est délibéré : hisser
 * imposerait de dénouer un `number | null` **avant** la boucle, donc une branche
 * de plus dont **aucune entrée ne peut distinguer l'effet** — des bornes illisibles
 * font de toute façon échouer la projection de chaque période, et le résultat est
 * nul des deux côtés. Une branche sans observable est exactement le survivant
 * increvable qu'un fichier sondé par le score de mutation ne doit pas porter (même
 * arbitrage que la garde de calendrier de `periodeVacances.ts`).
 */
function intervalleEntier(
	periode: IntervalleJours,
	bornes: BornesPeriode,
): IntervalleEntier | null {
	try {
		return {
			debut: nombreJoursPeriode(bornes.debut, periode.dateDebut),
			fin: Math.min(
				nombreJoursPeriode(bornes.debut, periode.dateFin),
				nombreJoursPeriode(bornes.debut, bornes.fin),
			),
		}
	} catch {
		// Contrat § 4, point 4 : la période abîmée est ignorée, les autres restent
		// comptées. Le message levé par `nombreJoursPeriode` distingue la forme du
		// calendrier ; ici, aucun appelant ne pourrait en faire quoi que ce soit —
		// le hook de rapport rendrait un rapport entièrement vide pour une seule
		// ligne illisible.
		return null
	}
}

/**
 * Nombre de jours civils **distincts** couverts à la fois par l'une des périodes
 * et par `bornes`, **bornes incluses des deux côtés**.
 *
 * Vaut `AUCUN_JOUR` quand rien n'intersecte, sur liste vide, et sur des bornes
 * illisibles. Ne rend **jamais** de valeur négative, et jamais plus que
 * `nombreJoursPeriode(bornes.debut, bornes.fin)` : chaque intervalle est rogné par
 * la fin des bornes avant la fusion, et par leur début pendant.
 *
 * Un jour recouvert par **plusieurs** périodes compte **une fois** — la boucle
 * n'ajoute que les jours strictement postérieurs au dernier jour déjà couvert, ce
 * qui n'est possible qu'une fois les intervalles **triés par début croissant**.
 */
export function joursVacancesDansBornes(
	periodes: readonly IntervalleJours[],
	bornes: BornesPeriode,
): number {
	const intervalles = periodes
		.map((periode) => intervalleEntier(periode, bornes))
		.filter((intervalle): intervalle is IntervalleEntier => intervalle !== null)
		.sort((premier, second) => premier.debut - second.debut)

	let joursComptes = AUCUN_JOUR
	let dernierJourCouvert = AVANT_LE_PREMIER_RANG

	for (const intervalle of intervalles) {
		// Le premier jour que CET intervalle apporte : jamais un jour déjà couvert
		// par un précédent, jamais un jour d'avant les bornes. C'est là, et là
		// seulement, qu'un chevauchement cesse d'être une somme.
		const premierJourNeuf = Math.max(intervalle.debut, dernierJourCouvert + UN_JOUR)

		if (premierJourNeuf <= intervalle.fin) {
			joursComptes += intervalle.fin - premierJourNeuf + UN_JOUR
			dernierJourCouvert = intervalle.fin
		}
	}

	return joursComptes
}
