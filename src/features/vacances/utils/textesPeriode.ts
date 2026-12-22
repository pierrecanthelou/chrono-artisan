import type { PeriodeVacances } from '../../../brain/VacancesService'
import { formaterJourMoisPhrase } from '../../../brain/utils/jourMois'

/**
 * **Propriétaire unique** des textes de la suppression d'une période de vacances,
 * et de la graphie de sa plage de dates — contrat de design
 * `.claude/raffinage/vacances-it3.plan.md` § 3, arbitré au § 8 (désaccords nos 3
 * et 6). Calque littéral de `features/creneaux/utils/textesCreneau.ts`, livré à
 * `creneaux` it3 pour le même geste.
 *
 * Pourquoi un propriétaire séparé plutôt qu'un texte chez chaque déclencheur : la
 * suppression a **deux** chemins — le balayage de la liste et le bouton au pied de
 * la fiche — et ils n'ont pas le même patron. L'un reçoit son corps en prop,
 * l'autre le calcule chez lui. Écrire la phrase des deux côtés donnerait deux
 * phrases qui divergent au premier mot changé, et l’artisane verrait deux dialogues
 * différents pour un même geste. **Aucune chaîne de ce fichier ne se recopie
 * ailleurs** (interdit de lot, plan § 5).
 *
 * **Un seul corps pour les deux chemins**, alors que le canonique en montre deux
 * (`project/Atelier Artisan.dc.html` l.935 pour le balayage, l.973 pour la fiche) :
 * le dialogue décrit **l'action**, jamais le point d'entrée.
 *
 * **Aucune clause « Les graphiques remontreront un creux sur ces jours. »**, que
 * le canonique porte pourtant l.935 : `statistiques` (8) n'est pas livrée, et
 * promettre un graphique que l’artisane n'a pas est une phrase fausse (§ 8 désaccord
 * nº 6, consensus PM · UX · QA — précédent `textesCreneau.ts`). **Aucune clause de
 * non-conséquence** non plus : « la sauvegarde en ligne n'est pas touchée » ne
 * s'écrit pas tant que le worker n'existe pas (`CLAUDE.md`).
 *
 * Rien ici ne lit l'horloge et rien n'y calcule de durée : les deux bornes de la
 * période sont les seules sources, jamais le temps mural (KR-002, CA-TEC-3).
 */

/** Bouton révélé au balayage d'une ligne de vacances — canonique l.470 (l.418 est la ligne de créneau, même libellé). */
export const LIBELLE_BALAYAGE_SUPPRIMER = 'Suppr.'

/** Bouton au pied de la fiche, en édition seulement — canonique l.497. */
export const LIBELLE_BOUTON_FICHE = 'Supprimer cette période'

/** Titre du dialogue de confirmation, commun aux deux chemins — canonique l.935 et l.973. */
export const TITRE_SUPPRESSION_PERIODE = 'Supprimer cette période ?'

/**
 * CTA destructif du dialogue. Son pendant « Annuler » n'est pas ici : il est déjà
 * porté par `DialogueConfirmation`, et le redoubler ferait deux propriétaires du
 * même mot.
 */
export const CTA_SUPPRESSION_PERIODE = 'Supprimer'

/**
 * Tiret **cadratin** (U+2014) entouré d'espaces, entre la plage et le motif —
 * canonique l.935 (`(v.note ? ' — ' + v.note : '')`).
 *
 * À ne pas confondre avec le demi-cadratin (U+2013) de `textesCreneau.ts`, qui
 * sépare deux **heures** : ce sont deux graphies distinctes du canonique, et
 * aligner l'une sur l'autre ferait une correction que rien ne demande.
 */
const SEPARATEUR_MOTIF = ' — '

/**
 * « 10 → 24 août 2026 » — la plage de dates d'une période, telle que la ligne de
 * liste la rend et telle que le dialogue de confirmation la reprend.
 *
 * **Descendue** ici depuis `LignePeriode.tsx`, qui l'importe désormais (§ 8
 * désaccord nº 3) : la prémisse du rejet d'it2 — « abstraction à un seul
 * appelant » — est tombée le jour où le corps du dialogue est devenu un second
 * appelant réel. Précédent livré : `formaterPlageHoraire`, descendue vers
 * `textesCreneau.ts` à `creneaux` it3, iso-comportement sans qu'une assertion
 * bouge.
 *
 * Prend la **période entière**, jamais deux bornes : elles vont toujours ensemble,
 * et un appelant qui les passerait séparément pourrait les **intervertir** sans
 * que rien ne le dise (calque `formaterPlageHoraire`).
 *
 * Calque le **RENDU** du canonique (l.753-757, `rangeLabel`), jamais ses
 * **VALEURS** (KR-013) : jour seul si même mois et même année, jour + mois sinon —
 * toujours suivi de l'année de **fin**. Réutilise `formaterJourMoisPhrase`
 * (`brain/utils/jourMois.ts`), jamais une seconde table de mois.
 */
export function formaterPlage(periode: PeriodeVacances): string {
	const anneeDebut = periode.dateDebut.slice(0, 4)
	const anneeFin = periode.dateFin.slice(0, 4)
	const moisDebut = periode.dateDebut.slice(5, 7)
	const moisFin = periode.dateFin.slice(5, 7)
	const memeMoisEtAnnee = anneeDebut === anneeFin && moisDebut === moisFin
	const debut = memeMoisEtAnnee
		? String(Number(periode.dateDebut.slice(8, 10)))
		: formaterJourMoisPhrase(periode.dateDebut)
	return `${debut} → ${formaterJourMoisPhrase(periode.dateFin)} ${anneeFin}`
}

/**
 * Corps du dialogue de confirmation, figé au caractère près (plan § 3) :
 *
 * `10 → 24 août 2026 — Fermeture de l'atelier.`
 * `28 décembre → 4 janvier 2027.`
 *
 * Gabarit : la plage, puis — **si et seulement si** le motif n'est pas vide — le
 * séparateur cadratin et le motif ; puis le point final.
 *
 * Le prédicat de vacuité est `motif !== ''`, **exactement celui de
 * `LignePeriode`** : `motif` est une chaîne toujours présente, jamais `undefined`
 * (`VacancesService.ts`), et un `!periode.motif` ici ferait un second prédicat qui
 * divergerait du premier le jour où le champ changerait de forme.
 *
 * Le motif entre **tel quel**, sans troncature ni guillemets : il est déjà rogné à
 * l'écriture par le service, et une borne de longueur inventée ici serait une règle
 * métier sortie du code — rien dans la spec consolidée ni dans le doc de critères
 * n'en porte une.
 */
export function corpsSuppressionPeriode(periode: PeriodeVacances): string {
	const motif = periode.motif !== '' ? `${SEPARATEUR_MOTIF}${periode.motif}` : ''
	return `${formaterPlage(periode)}${motif}.`
}
