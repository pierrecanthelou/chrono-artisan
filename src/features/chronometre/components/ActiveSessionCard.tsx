import type { EtatCarteSeance } from '../../../brain/regles'

import styles from './ActiveSessionCard.module.css'
import { CarteSeance, LigneAttenteAutre } from './GabaritsSeance'

/**
 * Carte de séance active de l'Accueil — une enveloppe positionnée portant le
 * gabarit choisi PUIS sa croix de clôture (it14). Les trois gabarits eux-mêmes
 * vivent dans `GabaritsSeance.tsx` depuis it14 (KR-019, signal de découpe
 * franchi) ; ce fichier ne fait que choisir lequel, d'après `etat` et
 * `densite` :
 *
 *  · `enCours`/`enPause`, `densite === 'pleine'` (CA-CHR-5, it3) : bouton
 *    unique plein cadre (`--size-hero-min`, 196px). Depuis l'itération 11
 *    (.claude/raffinage/chronometre-it11.plan.md §3, retour utilisateur
 *    2026-08-16), la pilule d'action remonte de bas de carte vers
 *    `.ligneHaut`, à droite de `.ligneEtat` — `.carte` garde 2 enfants
 *    directs (`.ligneHaut` puis `.nomCreation`) au lieu de 3, même conteneur
 *    colonne `space-between`.
 *  · `enCours`/`enPause`, `densite === 'compacte'` (it13, zone d'action
 *    divisée à 2-3 occupants, .claude/raffinage/chronometre-it13.plan.md §3,
 *    demande utilisatrice 2026-08-23) : une rangée unique — pastille + mot
 *    d'état (`.ligneEtat`), référence (`.nomCreationCompact`, seul bloc qui
 *    cède la place), pilule d'action sans la référence. Registre CSS séparé
 *    de `.carteAttenteAutre` (désaccord #6 du plan it13 : leur fusion,
 *    annoncée « pour it13 » par it12, est rejetée définitivement).
 *  · `attenteAutre` (CA-CHR-6/7/8) : depuis l'itération 10 (décision
 *    utilisateur 2026-08-17, .claude/raffinage/chronometre-it10.plan.md §3),
 *    gabarit COMPACT (`--size-secondary-button`, 68px), ligne unique portant
 *    la pastille active + la référence de la séance — remplace le gabarit
 *    plein tenu jusqu'à it9 (atténuation + recolorage seuls). Gelé au
 *    caractère près depuis it13 (§3 du plan), isolé dans `LigneAttenteAutre`
 *    (`GabaritsSeance.tsx`). Se déprécie lui-même via son propre module CSS
 *    (`.carteAttenteAutre`), jamais via une prop entrante :
 *    `EcranAccueil`/`CarteSeanceActive` ne savent que placer ce composant au
 *    bon emplacement du DOM (voir `CarteSeanceActive.tsx`), jamais comment il
 *    se dessine. Écart assumé au rendu littéral du canonique — voir
 *    .claude/raffinage/chronometre-it10/tour2-arbitrage-utilisateur.md.
 *
 * Source : .claude/raffinage/chronometre-it3.plan.md §3,
 * .claude/raffinage/chronometre-it5.plan.md §3,
 * .claude/raffinage/chronometre-it10.plan.md §3,
 * .claude/raffinage/chronometre-it11.plan.md §3 et
 * .claude/raffinage/chronometre-it13.plan.md §3. `etat` porte le registre
 * brain `EtatCarteSeance` (`'enCours'|'enPause'|'attenteAutre'`), tel quel,
 * jamais recalculé ici — `EcranAccueil` seul le dérive de `courante.statut` et
 * `autreEnCours`. `attenteAutre` n'est **pas** un statut de séance : la
 * séance reste `pause` pendant qu'« Autre » tourne (voir `regles.ts`).
 *
 * `enAttente` reste une prop séparée, PAS un membre d'`etat` : pauser()/
 * reprendre()/arreterAutre() peuvent suivre n'importe lequel des trois états
 * affichés, donc un `etat` fusionné perdrait l'information de quel libellé
 * garder affiché pendant l'écriture. Elle existe pour donner un retour visuel
 * immédiat et éviter un second appel réseau inutile — pas pour éviter un
 * doublon de données, déjà garanti par la file sérialisante interne de
 * `SeanceService` (même motif que `HeroEmptyAction.handleClick`).
 *
 * Aucune durée affichée, aucune lecture d'horloge : le cumul textuel arrive à
 * l'itération 6 (CA-CHR-1). Pas d'état vide : ce composant ne rend que si une
 * séance est active, le vide est déjà couvert par `HeroEmptyAction`/`noActiveSession`.
 *
 * Croix de fermeture (it14, demande utilisatrice 2026-08-24, point 16 *(b)* du
 * doc de critères) : le bouton-rangée unique « Terminer la séance » de
 * `CarteSeanceActive` disparaît, et la clôture devient une croix posée sur
 * CHAQUE carte — un second contrôle, donc jamais un enfant du `<button>` de la
 * carte : `ActiveSessionCard` rend désormais une `.enveloppe` positionnée
 * portant la carte PUIS la croix (voir `ActiveSessionCard.module.css`). Le
 * geste lui-même est inchangé : navigation pure vers l'écran de clôture, qui
 * porte déjà le dialogue de confirmation (§ 10 / CA-FIN-1) — aucune écriture
 * n'est déclenchée ici, et `enAttente` ne la bloque pas, exactement comme
 * l'ancien bouton-rangée qui était câblé `inerte={false}` en dur.
 *
 * `densite`/`rang`/`total` (it12, zone d'action divisée, CA-CHR-2 amendé) :
 * posés par le seul parent qui connaît le nombre d'occupants de la zone
 * (`CarteSeanceActive`) — aucune règle de compte ici, ce composant ne fait que
 * mapper `densite` vers sa classe. `etat === 'attenteAutre'` force le gabarit
 * `LigneAttenteAutre` en interne, comme avant it12 : c'est une règle d'état,
 * pas de compte. `rang`/`total` alimentent le suffixe du nom accessible
 * (`, {rang} sur {total}`) qui distingue deux occupants homonymes pour un
 * lecteur d'écran — `key={id}` ne règle que React, jamais l'audio
 * (.claude/raffinage/chronometre-it12.plan.md §3).
 */

export type ProprietesActiveSessionCard = {
	readonly reference: string
	readonly etat: EtatCarteSeance
	/** Écriture pauser()/reprendre()/arreterAutre() en vol — `onBasculer` n'est pas appelé tant que vrai. */
	readonly enAttente: boolean
	/** Gabarit posé par le parent — ignoré en interne quand `etat === 'attenteAutre'`. */
	readonly densite: 'pleine' | 'compacte'
	/** Position (1-indexée) et nombre total d'occupants de la zone — suffixent le nom accessible au-delà d'un seul occupant. */
	readonly rang: number
	readonly total: number
	/**
	 * Temps de fabrication déjà formaté (it15), `null` quand il n'a pas pu être
	 * lu. Formaté par l'appelant et jamais ici : ce composant ne connaît ni
	 * horloge ni règle de calcul — la durée traverse comme un texte, exactement
	 * comme `reference`.
	 */
	readonly duree: string | null
	readonly onBasculer: () => void
	/**
	 * Clôture de CETTE séance (it14) — navigation pure vers l'écran de clôture,
	 * jamais une écriture. **Requise**, pas optionnelle : un défaut no-op ferait
	 * d'un câblage oublié une croix qui ne ferme rien, silencieusement, sur le
	 * seul chemin de clôture que l'Accueil porte encore.
	 */
	readonly onTerminer: () => void
}

// Libellé de la clôture (it14) — le MÊME mot que le titre de la route `cloture`
// (`src/routes.ts`) et que l'ancien bouton-rangée qu'il remplace : la
// destination et son appel se nomment pareil. La croix n'affiche aucun texte,
// ce libellé ne vit donc que dans son nom accessible.
const LIBELLE_TERMINER_SEANCE = 'Terminer la séance'
// Tracé de la croix — identique à `MenuPrincipal`/`CoquilleEcran` (motif de
// fermeture déjà établi dans le produit), recopié plutôt qu'importé : un
// composant `brain/` n'exporte pas ses tracés, et une feature n'en importe pas.
const TRACE_CROIX = 'M6 6l12 12M18 6L6 18'

/**
 * Nom accessible de la croix — « Terminer la séance {référence} », suffixé
 * `, {rang} sur {total}` au-delà d'un occupant, exactement comme
 * `nomAccessible` (`GabaritsSeance.tsx`) et pour la même raison : trois séances peuvent
 * porter la même référence, et deux croix homonymes seraient indiscernables à
 * l'audio. La croix, elle, n'a même pas de texte visible pour trancher.
 */
function nomAccessibleFermeture(reference: string, rang: number, total: number): string {
	const base = `${LIBELLE_TERMINER_SEANCE} ${reference}`
	return total <= 1 ? base : `${base}, ${rang} sur ${total}`
}

/**
 * Croix de fermeture (it14) — sœur de la carte dans `.enveloppe`, jamais son
 * enfant : un `<button>` dans un `<button>` n'est ni du HTML valide ni un
 * contrôle annonçable. Icône seule, donc `aria-label` obligatoire ; le `<svg>`
 * reste décoratif (`aria-hidden`), même patron que `IconePille` et
 * `SecondaryRowButton`.
 *
 * Rendue APRÈS le gabarit, et cet ordre est porteur (revue de PR tech-lead) :
 * il ne décide pas de la superposition (c'est `position:absolute` qui la
 * décide, voir le module CSS) mais de la restitution de focus. Celle de
 * `CarteSeanceActive` refocalise `querySelector('button')` du conteneur, donc
 * le PREMIER bouton — la carte du 1er occupant. Intervertir les deux frères
 * ferait retomber le focus sur une croix de fermeture après chaque bascule,
 * sans qu'aucun rendu ne change. Épinglé côté test (`verifierStructure`).
 *
 * Coin supérieur droit sur les trois gabarits, une seule classe : « comme
 * n'importe quelle icône de fermeture » (décision utilisatrice 2026-08-24) —
 * ce placement ne se dérive d'aucune prop, il ne varie pas.
 *
 * Aucune garde `enAttente` : ce geste n'écrit rien — il ouvre l'écran de
 * clôture, qui porte le dialogue de confirmation (§ 10). C'est le comportement
 * exact de l'ancien bouton-rangée « Terminer la séance », câblé `inerte={false}`
 * en dur quel que soit l'état de la bascule.
 */
function CroixFermeture({
	nom,
	onDeclencher,
}: {
	readonly nom: string
	readonly onDeclencher: () => void
}) {
	return (
		<button
			type="button"
			className={styles.croixFermeture}
			aria-label={nom}
			onClick={onDeclencher}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				aria-hidden="true"
			>
				<path d={TRACE_CROIX} />
			</svg>
		</button>
	)
}

export function ActiveSessionCard({
	reference,
	etat,
	enAttente,
	densite,
	rang,
	total,
	duree,
	onBasculer,
	onTerminer,
}: ProprietesActiveSessionCard) {
	// Pastille active (pulsée) : « quelque chose tourne en ce moment » — vrai
	// seulement en `enCours` (cette séance tourne). `attenteAutre` (it10, retour
	// utilisateur 2026-08-17) : c'est Autre qui tourne, pas la séance — la
	// pastille pulsée vit désormais sur `HeroEmptyAction` (qui occupe le 1er
	// emplacement pendant qu'Autre tourne, voir son docblock), celle de cette
	// ligne compacte reste figée, comme en `enPause`. Avant it10, `attenteAutre`
	// pulsait ici même (désaccord #8 du plan it5) : correct tant que la carte
	// gardait le gabarit plein, faux depuis qu'elle se replie en ligne
	// compacte au 2e emplacement.
	const pastilleActive = etat === 'enCours'

	function handleClick(): void {
		if (enAttente) {
			return
		}
		onBasculer()
	}

	// `styles.pastilleActive` est `string | undefined` sous
	// `noUncheckedIndexedAccess` : filtrer avant de composer, même traitement
	// que HeroEmptyAction/ReferenceField.
	const classePastille = [styles.pastille, pastilleActive ? styles.pastilleActive : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	// `surAttenue` — la carte est-elle posée sur la surface atténuée ? Calculé EN
	// LIGNE (jamais un `useEffect` : `etat` et `densite` sont déjà là au rendu).
	// C'est la seule forme que la croix ait besoin de connaître du gabarit
	// choisi : son PLACEMENT, lui, ne varie pas — coin supérieur droit sur les
	// trois gabarits (décision utilisatrice 2026-08-24). La condition est celle
	// qui pose `.carteCompactePause`, d'où le passage à `CarteSeance` plutôt
	// qu'un second calcul là-bas. `attenteAutre` passe AVANT `densite` : c'est
	// une règle d'ÉTAT, pas de compte — son gabarit gelé s'applique quelle que
	// soit la densité posée par le parent (comme avant it12).
	const surAttenue = etat === 'attenteAutre' || (densite === 'compacte' && etat === 'enPause')

	const classeEnveloppe = [
		styles.enveloppe,
		etat === 'attenteAutre'
			? styles.enveloppeAttenteAutre
			: densite === 'compacte'
				? styles.enveloppeCompacte
				: undefined,
		surAttenue ? styles.enveloppeSurAttenue : undefined,
	]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	// Ternaire et non retours anticipés (it14) : la croix est commune aux deux
	// gabarits et se rend une seule fois, après. Le narrowing d'`etat` vers
	// `EtatSeanceChronometree` tient dans les branches du ternaire, exactement
	// comme il tenait après la garde `if` qu'il remplace. Depuis it15 il n'y a
	// plus que DEUX branches : `CarteCompacte` et `CartePleine` ont fusionné en
	// `CarteSeance`, `densite` n'étant plus qu'une prop parmi d'autres.
	const gabarit =
		etat === 'attenteAutre' ? (
			<LigneAttenteAutre
				reference={reference}
				etat={etat}
				rang={rang}
				total={total}
				enAttente={enAttente}
				onClick={handleClick}
			/>
		) : (
			<CarteSeance
				reference={reference}
				etat={etat}
				rang={rang}
				total={total}
				enAttente={enAttente}
				classePastille={classePastille}
				densite={densite}
				surAttenue={surAttenue}
				duree={duree}
				onClick={handleClick}
			/>
		)

	return (
		<div className={classeEnveloppe}>
			{gabarit}
			<CroixFermeture
				nom={nomAccessibleFermeture(reference, rang, total)}
				onDeclencher={onTerminer}
			/>
		</div>
	)
}
