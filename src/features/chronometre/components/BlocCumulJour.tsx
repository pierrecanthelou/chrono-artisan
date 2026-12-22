import { useId } from 'react'

import type { JourISO } from '../../../brain/utils/temps'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import { LIBELLE_ETAT_AJUSTE } from '../../../brain/regles'
import { formaterDateCourte } from '../utils/dateCourte'

import styles from './BlocCumulJour.module.css'

/**
 * Date du jour et cumul de travail déjà accumulé, en tête de l'Accueil (CA-CHR-1).
 *
 * **Présentation pure** : les valeurs viennent en props, aucun service, aucune
 * horloge, aucun état. Le jour vient de la même lecture d'horloge que le total
 * (`SeanceService.cumulDuJour`), donc la date et le nombre ne peuvent pas se
 * désaccorder — un montage à cheval sur minuit ne montre jamais le cumul d'hier
 * sous la date d'aujourd'hui.
 *
 * Toujours pas de compteur seconde par seconde : le nombre est une **vue**
 * recalculée aux rafraîchissements d'`EcranAccueil` — les gestes de l’artisane, et
 * depuis l'it7 un tic automatique toutes les 5 minutes tant que l'écran reste au
 * sommet de la pile (CA-CHR-1 amendé, `useRafraichirPeriodiquement`) — jamais un
 * compteur qui avance seul entre deux lectures.
 *
 * Itération 1 de `autre` (plan §3/§5 lot 3) : le `<div>` non interactif devient un
 * `<button type="button">`, mêmes enfants et même padding — aucun ajout de chrome,
 * l'Accueil restant à marge de hauteur nulle. `aria-label` = « Temps « Autre » par
 * jour » (contrat de design), ouverture au clic comme au clavier (le `<button>`
 * natif porte les deux). État pressé : anneau **interne**
 * (`outline-offset: -2px`, `BlocCumulJour.module.css`) pour ne pas agrandir la
 * boîte.
 *
 * `autreImposeMs !== null` pose la pastille `LIBELLE_ETAT_AJUSTE` (`brain/regles`,
 * jamais un texte recopié) à côté du total (CA-AUT-5) — une valeur imposée ne
 * s'affiche jamais nue, indiscernable d'une mesure.
 *
 * **Correctif revue tech-lead (`autre-it1`, majeur nº 1)** : `role=button` est
 * *children presentational* (WCAG SC 2.5.3) — un `aria-label` sur un `<button>`
 * qui ENVELOPPE du texte remplace le nom accessible calculé, donc fait sortir ce
 * texte de l'arbre d'accessibilité. Le libellé `LIBELLE_OUVRIR` du contrat de
 * design (§3) ne bouge pas, mais il ne peut plus être le seul porteur du contenu
 * : `aria-describedby` référence la date et la ligne de cumul par `id`, qui
 * restent donc lisibles par les technologies d'assistance en plus du nom.
 * Précédent maison : `LigneCreneau.tsx` (bouton de données, volontairement
 * **sans** `aria-label`, exactement pour cette raison).
 */

export type ProprietesBlocCumulJour = {
	readonly jour: JourISO
	readonly totalMs: number
	/** `null` quand l’artisane n'a rien posé sur ce jour — voir `CumulJour.autreImposeMs`. */
	readonly autreImposeMs: number | null
	/**
	 * Ouvre l'écran « Temps « Autre » » (CA-AUT-5, plan §3). **Requise**, pas
	 * optionnelle, même motif que les autres callbacks de navigation
	 * d'`EcranAccueil` : un défaut no-op ferait d'un câblage oublié un bouton qui
	 * ne fait rien, silencieusement.
	 */
	readonly onOuvrir: () => void
}

const LIBELLE_OUVRIR = 'Temps « Autre » par jour'

export function BlocCumulJour({
	jour,
	totalMs,
	autreImposeMs,
	onOuvrir,
}: ProprietesBlocCumulJour): JSX.Element {
	/*
	 * Identifiants par INSTANCE et non par écran (KR-052) : `CompositionEcrans`
	 * garde toutes les couches montées, masquées par `visibility`, donc l'espace
	 * des `id` est celui de la pile entière. Deux Accueils empilés poseraient
	 * deux fois le même `id` et `aria-describedby` en désignerait un au hasard.
	 */
	const idBase = useId()
	const idDate = `${idBase}-date`
	const idLigneCumul = `${idBase}-cumul`

	return (
		<button
			type="button"
			className={styles.bloc}
			aria-label={LIBELLE_OUVRIR}
			aria-describedby={`${idDate} ${idLigneCumul}`}
			onClick={onOuvrir}
		>
			<span id={idDate} className={styles.date}>
				{formaterDateCourte(jour)}
			</span>
			<span id={idLigneCumul} className={styles.ligneCumul}>
				<span className={styles.cumul}>{formaterDureeHeuresMinutes(totalMs)}</span>
				{autreImposeMs !== null ? (
					<span className={styles.pastilleAjuste}>{LIBELLE_ETAT_AJUSTE}</span>
				) : null}
			</span>
		</button>
	)
}
