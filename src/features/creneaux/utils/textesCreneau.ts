import type { Creneau } from '../../../brain/CreneauService'
import { dureeCreneauMs } from '../../../brain/utils/heures'
import { formaterJourMoisPhrase } from '../../../brain/utils/jourMois'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'

/**
 * **Propriétaire unique** des textes de la suppression d'un créneau, et de la
 * graphie de sa plage horaire — contrat de design
 * `.claude/raffinage/creneaux-it3.plan.md` § 3, arbitré au § 8 (désaccords nos 3
 * et 5).
 *
 * Pourquoi un troisième propriétaire plutôt qu'un texte chez chaque déclencheur :
 * la suppression a **deux** chemins — le balayage de la liste et le bouton au pied
 * de la fiche — et ils n'ont pas le même patron. L'un reçoit son corps en prop,
 * l'autre le calcule chez lui. Écrire la phrase des deux côtés donnerait deux
 * phrases qui divergent au premier mot changé, et l’artisane verrait deux dialogues
 * différents pour un même geste. Ici, les deux la consomment sans se l'imposer.
 *
 * **Aucune chaîne de ce fichier ne se recopie ailleurs** (interdit de lot, plan
 * § 5) : un écran qui recomposerait « Supprimer ce créneau ? » ferait un texte de
 * plus à maintenir, invisible tant que personne ne les compare.
 *
 * **Aucune clause de non-conséquence** dans le corps, et c'est délibéré : rien
 * n'est rattaché à un créneau (spec consolidée § 1.4, l.65), contrairement à une
 * séance dont le dialogue doit nommer le temps « Autre » qui lui survit —
 * précédent exact `FicheModele.tsx:72`, qui n'en porte aucune non plus. Et « la
 * sauvegarde en ligne n'est pas touchée » ne s'écrit pas : le worker n'existe pas
 * encore, la phrase promettrait une sauvegarde que l’artisane n'a pas (`CLAUDE.md`).
 *
 * Rien ici ne lit l'horloge : la seule durée calculée vient des deux bornes du
 * créneau, jamais du temps mural (KR-002, CA-TEC-3).
 */

/** Bouton révélé au balayage d'une ligne — canonique `Atelier Artisan.dc.html` l.418. */
export const LIBELLE_BALAYAGE_SUPPRIMER = 'Suppr.'

/** Bouton au pied de la fiche, en édition seulement — canonique l.454. */
export const LIBELLE_BOUTON_FICHE = 'Supprimer ce créneau'

/** Titre du dialogue de confirmation, commun aux deux chemins — canonique l.923. */
export const TITRE_SUPPRESSION_CRENEAU = 'Supprimer ce créneau ?'

/**
 * CTA destructif du dialogue. Son pendant « Annuler » n'est pas ici : il est déjà
 * porté par `DialogueConfirmation`, et le redoubler ferait deux propriétaires du
 * même mot.
 */
export const CTA_SUPPRESSION_CRENEAU = 'Supprimer'

/**
 * Tiret demi-cadratin (U+2013) entouré d'espaces — canonique l.912. Descendu ici
 * depuis `LigneCreneau.tsx`, qui l'importe désormais : une même donnée n'a pas
 * deux graphies à un écran d'intervalle (désaccord nº 3, amendé par
 * l'utilisatrice à la porte 2).
 */
const SEPARATEUR_HEURES = ' – '

/** « 09:00 » → « 09 h 00 » — canonique l.912, `start.replace(':', ' h ')`. */
function formaterHeureAffichee(heure: string): string {
	return heure.replace(':', ' h ')
}

/**
 * « 09 h 00 – 19 h 00 » — la plage d'un créneau, telle que la ligne de liste la
 * rend et telle que le dialogue de confirmation la reprend.
 *
 * Prend le **créneau entier**, jamais deux heures : les deux bornes vont toujours
 * ensemble, et un appelant qui les passerait séparément pourrait les intervertir
 * sans que rien ne le dise.
 */
export function formaterPlageHoraire(creneau: Creneau): string {
	return `${formaterHeureAffichee(creneau.heureDebut)}${SEPARATEUR_HEURES}${formaterHeureAffichee(creneau.heureFin)}`
}

/**
 * Corps du dialogue de confirmation, figé au caractère près (plan § 3) :
 *
 * `Marché de Cluny du 4 août, 09 h 00 – 19 h 00 (10 h 00) sera retiré du temps de
 * travail compté.`
 *
 * La date est en **prose** (`formaterJourMoisPhrase`), jamais la graphie de colonne
 * « AOÛ » de `formaterJourMois` — faute de registre au milieu d'une phrase. La
 * plage horaire entre au corps parce que deux créneaux du même lieu et du même jour
 * seraient autrement indistinguables (désaccord nº 2) ; c'est de la donnée déjà
 * persistée, aucune saisie neuve.
 *
 * `dureeCreneauMs` ne peut pas lever ici : `heureDebut` / `heureFin` ont été
 * validées par `CreneauService.creer` (ou `modifier`), qui refuse toute plage dont
 * la fin ne suit pas strictement le début avant d'écrire (CA-FRM-3).
 */
export function corpsSuppressionCreneau(creneau: Creneau): string {
	const duree = formaterDureeHeuresMinutes(dureeCreneauMs(creneau.heureDebut, creneau.heureFin))
	return `${creneau.lieu} du ${formaterJourMoisPhrase(creneau.jour)}, ${formaterPlageHoraire(creneau)} (${duree}) sera retiré du temps de travail compté.`
}
