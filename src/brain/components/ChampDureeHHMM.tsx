import styles from './ChampDureeHHMM.module.css'

import { dureeMsVersHHMM, estDureeRepresentableEnHHMM, hhmmVersDureeMs } from '../utils/heures'
import { formaterDureeHeuresMinutes } from '../utils/temps'

/**
 * Primitive `brain/` — champ h:mm d'une durée journalière, extraite de
 * `features/cloture/components/BlocJournees.tsx` (itération 1 de `autre`,
 * plan §5 lot 2) le jour où elle gagne un **second consommateur réel** :
 * l'écran « Temps « Autre » » (lot 3 de la même itération). Rendu **inchangé**
 * pour `cloture` — seul le champ monte, `BlocJournees` garde son libellé de
 * section et son formatage de date de ligne.
 *
 * Trois régimes de rendu, dans cet ordre :
 *
 *  1. `desactive` — motif de refus CA-AUT-6 (« Autre » en cours sur ce jour) :
 *     barème atténué (`--color-attenuated-surface` / `--color-text-attenuated`),
 *     `desactive.message` affiché tel quel, **aucune écriture possible** — pas
 *     de contrôle de saisie du tout dans cette branche. Introduit par ce lot
 *     pour figer la signature une fois pour toutes ; consommé par l'écran du
 *     lot 3.
 *  2. Hors barème (`!estDureeRepresentableEnHHMM`) — repli en TEXTE via
 *     `formaterDureeHeuresMinutes`, jamais un `Math.min` (KR-069) : borner la
 *     valeur la réparerait en silence, exactement ce que ce repli existe pour
 *     éviter. `estDureeRepresentableEnHHMM` est interrogée **avant** tout
 *     rendu de contrôle — jamais après un essai de conversion qui lèverait.
 *  3. Régime normal — `<input type="time">`, pas à la minute (`step=60`),
 *     borné à `23:59`. Un champ vidé ne remonte rien (garde silencieuse,
 *     conservée telle quelle depuis `BlocJournees`) : effacer avant de retaper
 *     est un état transitoire normal, et une durée fausse enregistrée en
 *     silence fausserait le taux horaire. À la **perte de focus**, un champ
 *     resté vide **réaffiche la valeur de référence** — voir `handleQuitter`.
 *
 * **Vidage abandonné (`autre-it2`, lot 1, critère 7)** : effacer le champ puis en
 * sortir laissait un contrôle **vide à l'écran** — un état vide que CLAUDE.md
 * interdit, et le seul du composant. `handleQuitter` le referme sans rien écrire :
 * un renoncement de saisie n'est ni une valeur, ni un retrait. C'est une remise en
 * phase avec le contrôle natif, pas un état de plus — la valeur de référence reste
 * `valeurMs`, et elle seule.
 *
 * **Correctif revue tech-lead (`autre-it1`, mineur nº 5)** : `desactive` et
 * `messageEmpechement` étaient deux props indépendantes, donc `desactive` seul
 * rendait une boîte atténuée **vide** — un état vide que CLAUDE.md interdit.
 * `desactive` est maintenant `{ readonly message: string } | undefined` :
 * l'état « atténué sans message » devient irreprésentable par construction, pas
 * seulement évité par convention. L'`aria-label` de cette branche est retiré :
 * ce `<span>` n'est plus interactif, et le texte visible **est** déjà le
 * message que CA-AUT-6 demande de faire lire — un `aria-label` l'aurait
 * masqué chez les technologies d'assistance qui l'honorent.
 */

/** Pas du contrôle en secondes — la minute, pas de sélecteur de secondes. */
const PAS_SECONDES = 60

/** Borne haute du contrôle : un jour civil ne porte pas plus de 24 h de travail. */
const DUREE_MAX_HHMM = '23:59'

/** Mention du repli hors barème — trois mots, le nombre affiché à côté dit déjà ce qui cloche. */
const MENTION_HORS_BAREME = 'non ajustable'

export type ProprietesChampDureeHHMM = {
	readonly valeurMs: number
	readonly label: string
	/**
	 * `undefined` (régime normal) ou `{ message }` (refus CA-AUT-6) — jamais un
	 * booléen à côté d'un message optionnel séparé : l'état « atténué sans
	 * message » serait un état vide (voir docbloc du fichier, mineur nº 5).
	 */
	readonly desactive?: { readonly message: string } | undefined
	readonly onValider: (dureeMs: number) => void
}

export function ChampDureeHHMM({
	valeurMs,
	label,
	desactive,
	onValider,
}: ProprietesChampDureeHHMM): JSX.Element {
	const handleChanger = (valeur: string): void => {
		if (valeur === '') {
			return
		}
		onValider(hhmmVersDureeMs(valeur))
	}

	/**
	 * Perte de focus sur un champ resté vide : le contrôle natif retrouve la valeur
	 * de référence, **sans aucune écriture** et sans appeler `onValider`.
	 *
	 * Écrit sur le nœud plutôt que dans un état React, et c'est le point : la valeur
	 * de référence est déjà `valeurMs`, un second état la dupliquerait et les deux
	 * pourraient diverger. Un `<input type="time">` vidé — ou laissé sur une saisie
	 * partielle, que le navigateur rend aussi par `value === ''` — garde un état
	 * interne que le re-rendu contrôlé de React ne défait pas toujours : c'est ce
	 * décalage-là, entre le nœud et la valeur de référence, que cette ligne referme.
	 *
	 * La garde `value !== ''` borne la réparation au SEUL état vide. Un nœud qui
	 * affiche quelque chose est déjà en phase — le rendu contrôlé de React s'en
	 * charge à chaque `change` — et le réécrire ferait de ce gestionnaire une
	 * seconde source de vérité de l'affichage, là où il n'en referme qu'un trou.
	 */
	const handleQuitter = (champ: HTMLInputElement): void => {
		if (champ.value !== '') {
			return
		}
		champ.value = dureeMsVersHHMM(valeurMs)
	}

	if (desactive !== undefined) {
		return <span className={styles.champAttenue}>{desactive.message}</span>
	}

	if (!estDureeRepresentableEnHHMM(valeurMs)) {
		return (
			<span className={styles.dureeHorsBareme}>
				{formaterDureeHeuresMinutes(valeurMs)}
				<span className={styles.mentionHorsBareme}>{MENTION_HORS_BAREME}</span>
			</span>
		)
	}

	return (
		<input
			type="time"
			className={styles.champDuree}
			value={dureeMsVersHHMM(valeurMs)}
			max={DUREE_MAX_HHMM}
			step={PAS_SECONDES}
			aria-label={`Temps du ${label}`}
			onChange={(evenement) => handleChanger(evenement.target.value)}
			onBlur={(evenement) => handleQuitter(evenement.currentTarget)}
		/>
	)
}
