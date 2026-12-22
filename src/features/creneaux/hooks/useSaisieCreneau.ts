import { useRef, useState } from 'react'

import type { Creneau, CreneauService, SaisieCreneau } from '../../../brain/CreneauService'
import {
	HEURE_DEBUT_DEFAUT,
	HEURE_FIN_DEFAUT,
	TYPE_CRENEAU_DEFAUT,
	type TypeCreneau,
} from '../../../brain/regles'
import { dureeCreneauMs, estFinApresDebut } from '../../../brain/utils/heures'
import { formaterDureeHeuresMinutes } from '../../../brain/utils/temps'

/**
 * État et garde-fou du formulaire « Nouveau créneau » / « Modifier le
 * créneau » (CA-FRM-1, CA-FRM-3, CA-FRM-4, CA-FRM-6) — contrat de design
 * `.claude/raffinage/creneaux-it1.plan.md` §3.A/§5 lot 2, étendu
 * `.claude/raffinage/creneaux-it2.plan.md` §3.B/§5 lot 2 (édition).
 *
 * Garde-fou calculé EN LIGNE à chaque rendu (`determinerGardeFou`), jamais par
 * un `useEffect` de dérivation — même patron que `useFormulaireModele`
 * (catalogue) / `useSaisieSmic` (reglages). Ordre exact des quatre messages
 * (canonique l.940-946) :
 *  1. lieu vide (après rognage)      -> « Indique un lieu »
 *  2. sinon date vide                -> « Choisis une date »
 *  3. sinon une heure absente        -> « Renseigne les heures »
 *  4. sinon fin qui ne suit pas le début (canonique l.944, lue STRICTEMENT,
 *     `resolved_decisions` : fin égale au début refusée, durée nulle interdite)
 *     -> « La fin doit suivre le début »
 *  5. sinon -> prêt.
 *
 * `premierManque` porte la CLÉ du champ fautif, jamais le texte : c'est elle
 * qui pilote `champsFautifs`, sans comparaison de chaînes. `'heures'` couvre à
 * la fois l'absence des deux champs ET une plage invalide — les deux cas
 * signalent les DEUX champs d'heure (CA-FRM-1, méthode de CA-FRM-3), mais
 * portent un texte distinct, d'où `messageGardeFou` séparé.
 *
 * `dureeLisible` (KR-050) délègue ENTIÈREMENT à `dureeCreneauMs`
 * (brain/utils/heures, millisecondes) puis `formaterDureeHeuresMinutes`
 * (brain/utils/temps) : aucune arithmétique d'heure, aucun `× 60 000` n'est
 * écrit ici. Vaut `'—'` tant que la plage est incomplète ou invalide
 * (canonique l.877) — jamais « 0 min ».
 *
 * `creneauInitial` (itération 2) amorce les cinq `useState` ci-dessous UNE
 * FOIS, au montage — jamais recopié par un `useEffect` : la donnée arrive
 * déjà résolue (`useCreneauExistant`, monté par le composant PARENT), et ce
 * hook n'appelle lui-même jamais `lire`. Un hook qui irait chercher sa propre
 * donnée n'aurait qu'un moyen de la poser après coup — un `useEffect` de cinq
 * `setX` — et ouvrirait une course réelle : l’artisane tape dans Lieu, `lire`
 * résout ensuite et écrase sa frappe (plan §8 désaccord 3).
 *
 * `soumettre` appelle `creneauService.creer` quand `creneauInitial` est
 * `null`, `creneauService.modifier(creneauInitial.id, …)` sinon — seul
 * décideur de ce choix, l'écran ne relit aucun champ pour le redéterminer.
 *
 * Verrou anti-double-soumission (KR-009) : `useRef<boolean>`, posé
 * SYNCHRONIQUEMENT avant l'`await`, relâché dans le `finally` —
 * `BoutonValidationGuarde` ne le porte pas lui-même (sa doc le dit), et ni
 * `CreneauService.creer` (écrit sur une clé neuve) ni le chemin d'interface de
 * `modifier` (la file `enSerie` du service sérialise, elle ne dédoublonne pas)
 * ne protègent ce geste à la place de ce `useRef`.
 */

const MESSAGE_LIEU = 'Indique un lieu'
const MESSAGE_JOUR = 'Choisis une date'
const MESSAGE_HEURES_ABSENTES = 'Renseigne les heures'
const MESSAGE_ORDRE_HEURES = 'La fin doit suivre le début'

/** État visuel de « Durée comptée » tant qu'aucune valeur n'est calculable (canonique l.877). */
const TIRET_DUREE = '—'

export type CleManqueCreneau = 'lieu' | 'jour' | 'heures'

/**
 * Trois booléens pour les TROIS zones signalées, pas quatre pour quatre champs :
 * Début et Fin se signalent toujours ensemble (CA-FRM-3, « le cas fin antérieure
 * signale LES DEUX champs d'heure ») et `ChampsHoraires` ne prend de toute façon
 * qu'un seul `enErreur` pour ses deux entrées.
 *
 * Deux booléens distincts inviteraient l'écran à n'en lire qu'un et à SUPPOSER
 * l'autre égal — le jour où le hook les distinguerait, ses propres tests
 * resteraient verts pendant que l'écran cesserait de signaler un champ (revue de
 * PR, § Encapsulation).
 */
export type ChampsFautifsCreneau = {
	readonly lieu: boolean
	readonly jour: boolean
	readonly heures: boolean
}

type ResultatGardeFou =
	| { readonly cle: CleManqueCreneau; readonly message: string }
	| { readonly cle: null; readonly message: null }

/**
 * La fin suit-elle le début ? `estFinApresDebut` lève sur une forme HH:MM mal
 * formée (KR-050) — un cas que jsdom peut produire via `fireEvent.change` sur
 * un `<input type="time">` qu'un navigateur réel n'aurait jamais laissé
 * passer. Replié sur `false` : une heure illisible n'est jamais une plage
 * valide.
 */
function finValideApresDebut(heureDebut: string, heureFin: string): boolean {
	try {
		return estFinApresDebut(heureDebut, heureFin)
	} catch {
		return false
	}
}

function determinerGardeFou(
	lieu: string,
	jour: string,
	heureDebut: string,
	heureFin: string,
): ResultatGardeFou {
	if (lieu.trim() === '') {
		return { cle: 'lieu', message: MESSAGE_LIEU }
	}
	if (jour.trim() === '') {
		return { cle: 'jour', message: MESSAGE_JOUR }
	}
	if (heureDebut.trim() === '' || heureFin.trim() === '') {
		return { cle: 'heures', message: MESSAGE_HEURES_ABSENTES }
	}
	if (!finValideApresDebut(heureDebut, heureFin)) {
		return { cle: 'heures', message: MESSAGE_ORDRE_HEURES }
	}
	return { cle: null, message: null }
}

function calculerDureeLisible(heureDebut: string, heureFin: string): string {
	if (heureDebut.trim() === '' || heureFin.trim() === '') {
		return TIRET_DUREE
	}
	try {
		return formaterDureeHeuresMinutes(dureeCreneauMs(heureDebut, heureFin))
	} catch {
		return TIRET_DUREE
	}
}

export type ResultatUseSaisieCreneau = {
	readonly type: TypeCreneau
	readonly setType: (type: TypeCreneau) => void
	readonly lieu: string
	readonly setLieu: (lieu: string) => void
	readonly jour: string
	readonly setJour: (jour: string) => void
	readonly heureDebut: string
	readonly setHeureDebut: (heure: string) => void
	readonly heureFin: string
	readonly setHeureFin: (heure: string) => void
	readonly dureeLisible: string
	/** `null` ⇒ prêt. Sinon le libellé exact à afficher (`BoutonValidationGuarde.manque`). */
	readonly messageGardeFou: string | null
	readonly champsFautifs: ChampsFautifsCreneau
	readonly pret: boolean
	/**
	 * Point d'entrée UNIQUE, câblé à la fois sur `onDeclencher` et
	 * `onTentativeBloquee` de `BoutonValidationGuarde` — c'est lui qui décide,
	 * jamais l'écran (`EcranFormulaireCreneau` ne relit aucun champ pour redécider
	 * l'ordre des messages).
	 */
	readonly soumettre: () => Promise<void>
}

export function useSaisieCreneau(
	creneauService: CreneauService,
	creneauInitial: Creneau | null,
	onEnregistre: () => void,
): ResultatUseSaisieCreneau {
	const [type, setType] = useState<TypeCreneau>(creneauInitial?.type ?? TYPE_CRENEAU_DEFAUT)
	// Jamais pré-rempli EN CRÉATION : CA-FRM-1 exige que l’artisane puisse voir
	// « Choisis une date » se déclencher. Le mock canonique pré-remplit sa
	// date de test (`fm.date || '2026-08-08'`) — ce n'est pas une source
	// (contrat de design §3.D : « le mock ne montre pas la bordure d'erreur
	// sur la Date parce que sa date y est toujours pré-remplie »). EN
	// ÉDITION, `creneauInitial` porte forcément un lieu et un jour valides
	// (un enregistrement existant a passé le garde-fou à sa création).
	const [lieu, setLieu] = useState(creneauInitial?.lieu ?? '')
	const [jour, setJour] = useState(creneauInitial?.jour ?? '')
	const [heureDebut, setHeureDebut] = useState<string>(
		creneauInitial?.heureDebut ?? HEURE_DEBUT_DEFAUT,
	)
	const [heureFin, setHeureFin] = useState<string>(creneauInitial?.heureFin ?? HEURE_FIN_DEFAUT)
	// Posé au premier geste de soumission (bloqué OU prêt), jamais avant — règle
	// des états vides : un champ jamais soumis n'est pas « en erreur ».
	const [tentativeEffectuee, setTentativeEffectuee] = useState(false)
	const soumissionEnCoursRef = useRef(false)

	const { cle: premierManque, message: messageGardeFou } = determinerGardeFou(
		lieu,
		jour,
		heureDebut,
		heureFin,
	)
	const pret = premierManque === null
	const dureeLisible = calculerDureeLisible(heureDebut, heureFin)

	const champsFautifs: ChampsFautifsCreneau = {
		lieu: tentativeEffectuee && premierManque === 'lieu',
		jour: tentativeEffectuee && premierManque === 'jour',
		heures: tentativeEffectuee && premierManque === 'heures',
	}

	async function soumettre(): Promise<void> {
		if (!pret) {
			setTentativeEffectuee(true)
			return
		}
		if (soumissionEnCoursRef.current) {
			return
		}
		soumissionEnCoursRef.current = true
		try {
			const saisie: SaisieCreneau = { type, lieu: lieu.trim(), jour, heureDebut, heureFin }
			if (creneauInitial === null) {
				await creneauService.creer(saisie)
			} else {
				await creneauService.modifier(creneauInitial.id, saisie)
			}
			// Navigation après résolution de la persistance (CLAUDE.md).
			onEnregistre()
		} finally {
			soumissionEnCoursRef.current = false
		}
	}

	return {
		type,
		setType,
		lieu,
		setLieu,
		jour,
		setJour,
		heureDebut,
		setHeureDebut,
		heureFin,
		setHeureFin,
		dureeLisible,
		messageGardeFou,
		champsFautifs,
		pret,
		soumettre,
	}
}
