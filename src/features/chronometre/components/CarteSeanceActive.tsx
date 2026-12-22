import { useEffect, useRef, useState } from 'react'

import type { StatutSeance } from '../../../brain/regles'
import type { OccupantZone, SeanceCourante } from '../hooks/useSeanceCourante'

import { ActiveSessionCard } from './ActiveSessionCard'
import styles from './EcranAccueil.module.css'
import { HeroEmptyAction } from './HeroEmptyAction'
import { SecondaryRowButton } from './SecondaryRowButton'

/**
 * Contenu de la région « Séances en cours » (it16, .claude/raffinage/chronometre-it16.plan.md
 * §3.1/§3.4) — rendue quel que soit le nombre d'occupants, de zéro à trois.
 * Retourne un Fragment : la mise en page (flex, `flex:1`) vit sur la
 * `<section>` qui l'enveloppe (`EcranAccueil.tsx`, `.sectionZone`).
 *
 * Propriétaire UNIQUE du contrôle « Autre » (veto tech-lead D4) : plus aucun
 * appelant ne le rend depuis le formulaire. `courante` devient nullable — état
 * neuf (D8) atteignable quand « Autre » tourne sans aucune séance ouverte, où
 * le 2e emplacement porte le placard plutôt que la carte `attenteAutre`.
 *
 * Deux emplacements mobiles, contenu permuté par `autreEnCours` (jamais
 * réordonné, CA-CHR-8) :
 *  · 1er — `zoneOccupants` (1-3 `ActiveSessionCard`) ou le placard à l'arrêt ;
 *    l'aplat gold « Arrêter « Autre » » (gabarit `plein`, inchangé) sinon ;
 *  · 2e — le bouton « Autre » à l'arrêt ; la carte `attenteAutre` de `courante`
 *    si elle existe, sinon le placard, quand Autre tourne.
 *
 * `conteneurRef` reste posé sur `.ligneAction`, jamais remonté (veto D7) :
 * `querySelector('button')` sur un conteneur plus large attraperait le
 * Démarrer du formulaire voisin.
 *
 * Restitution de focus, fondu enchaîné de la zone (`phaseFondu`, deux têtes
 * non nulles seulement — D4 du plan précédent) : mécanique héritée des
 * itérations 10/12/14, inchangée par ce lot au-delà de la nullabilité de
 * `courante` dans les dépendances de l'effet.
 */

// Partagé avec `FormulaireCreation` — dupliqué plutôt qu'importé d'un fichier à
// l'autre (même patron que d'autres petites constantes de texte).
const LIBELLE_AUTRE = 'Autre'
const LIBELLE_ARRETER_AUTRE = 'Arrêter « Autre »'
// Texte exact du placard (§3.3 du plan, au mot près) — occupe l'emplacement
// d'une carte, jamais celui d'« Autre » (D5).
const TEXTE_PLACARD = 'Démarre une création ci-dessus pour la voir ici.'

function Placard() {
	return <p className={styles.placard}>{TEXTE_PLACARD}</p>
}

export type ProprietesCarteSeanceActive = {
	/** Nullable depuis it16 (D8) : aucune séance active, éventuellement pendant qu'« Autre » tourne. */
	readonly courante: SeanceCourante | null
	/** Zone d'action (it12) — 0 à 3 séances `demarre`/`pause`. */
	readonly nonTerminees: readonly OccupantZone[]
	/**
	 * Temps de fabrication de chaque occupant, déjà formaté, indexé par
	 * identifiant de séance (it15). Une table et non un champ de plus sur
	 * `OccupantZone` : cette valeur-ci change à chaque tic d'horloge, là où
	 * l'occupant, lui, ne change qu'à une relecture.
	 */
	readonly dureesParSeance: Readonly<Record<string, string | null>>
	readonly autreEnCours: boolean
	readonly enAttenteBascule: boolean
	readonly messageEchecBascule: string | null
	readonly onBasculerSeance: (idSeance: string, statut: StatutSeance) => void
	/** Clôture (it14) — l'identifiant vient de la carte tapée, jamais de `courante`. */
	readonly onTerminerSeance: (idSeance: string) => void
	readonly onBasculerAutre: () => void
}

export function CarteSeanceActive({
	courante,
	nonTerminees,
	dureesParSeance,
	autreEnCours,
	enAttenteBascule,
	messageEchecBascule,
	onBasculerSeance,
	onTerminerSeance,
	onBasculerAutre,
}: ProprietesCarteSeanceActive) {
	// Densité (contrat de design it12 §3) : un seul occupant OU « Autre » en
	// cours garde le gabarit plein ; 2 ou 3 occupants divisent la hauteur.
	const densite: 'pleine' | 'compacte' =
		nonTerminees.length === 1 || autreEnCours ? 'pleine' : 'compacte'

	// Premier occupant de la zone — `null` quand « Autre » tourne (la zone n'est
	// pas rendue) : revenir d'« Autre » relance donc le fondu, ce qui est voulu.
	const idTeteZone = autreEnCours ? null : (nonTerminees[0]?.id ?? null)
	// `phase` 0 = aucun fondu joué (premier rendu) ; 1 et 2 alternent ensuite.
	const [fondu, setFondu] = useState<{ idTete: string | null; phase: 0 | 1 | 2 }>({
		idTete: idTeteZone,
		phase: 0,
	})
	if (fondu.idTete !== idTeteZone) {
		setFondu({ idTete: idTeteZone, phase: fondu.phase === 1 ? 2 : 1 })
	}
	const classeZone = [
		styles.zoneOccupants,
		fondu.phase === 1 ? styles.fonduA : fondu.phase === 2 ? styles.fonduB : undefined,
	]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	const conteneurRef = useRef<HTMLDivElement>(null)
	const gesteEnCoursRef = useRef(false)

	function handleBasculerSeance(idSeance: string, statut: StatutSeance): void {
		gesteEnCoursRef.current = true
		onBasculerSeance(idSeance, statut)
	}

	function handleBasculerAutre(): void {
		gesteEnCoursRef.current = true
		onBasculerAutre()
	}

	// Restitution de focus : ne s'exécute que si un geste sur CE conteneur a
	// armé `gesteEnCoursRef` — jamais au montage, jamais sur un changement de
	// props d'origine externe. `courante?.id`/`courante?.statut` (nullable
	// depuis it16) : le mécanisme lui-même est inchangé, seule sa dépendance
	// tolère `courante === null`.
	useEffect(() => {
		if (!gesteEnCoursRef.current) {
			return
		}
		gesteEnCoursRef.current = false
		if (document.activeElement === document.body) {
			conteneurRef.current?.querySelector('button')?.focus()
		}
	}, [autreEnCours, courante?.id, courante?.statut])

	return (
		<>
			<div className={styles.ligneAction} ref={conteneurRef}>
				{autreEnCours ? (
					<HeroEmptyAction
						libelle={LIBELLE_ARRETER_AUTRE}
						etat="autreActif"
						tone="gold-active"
						icone="stop"
						onDemarrer={handleBasculerAutre}
					/>
				) : nonTerminees.length > 0 ? (
					<div className={classeZone}>
						{nonTerminees.map((occupant, index) => (
							<ActiveSessionCard
								key={occupant.id}
								reference={occupant.reference}
								etat={occupant.statut === 'demarre' ? 'enCours' : 'enPause'}
								enAttente={enAttenteBascule}
								densite={densite}
								rang={index + 1}
								total={nonTerminees.length}
								duree={dureesParSeance[occupant.id] ?? null}
								onBasculer={() =>
									handleBasculerSeance(occupant.id, occupant.statut)
								}
								onTerminer={() => onTerminerSeance(occupant.id)}
							/>
						))}
					</div>
				) : (
					<Placard />
				)}
				{autreEnCours ? (
					courante !== null ? (
						<ActiveSessionCard
							reference={courante.reference}
							etat="attenteAutre"
							enAttente={enAttenteBascule}
							densite={densite}
							rang={1}
							total={1}
							// `attenteAutre` ne rend ni mot d'état ni durée : son gabarit est
							// gelé depuis it13 et n'a pas de ligne où la poser.
							duree={null}
							onBasculer={() => handleBasculerSeance(courante.id, courante.statut)}
							onTerminer={() => onTerminerSeance(courante.id)}
						/>
					) : (
						<Placard />
					)
				) : (
					<SecondaryRowButton
						libelle={LIBELLE_AUTRE}
						icone="horloge"
						inerte={false}
						onDeclencher={handleBasculerAutre}
					/>
				)}
			</div>
			{messageEchecBascule !== null ? (
				<p role="alert" className={styles.messageEchec}>
					{messageEchecBascule}
				</p>
			) : null}
		</>
	)
}
