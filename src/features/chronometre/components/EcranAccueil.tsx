import { useRef, useState } from 'react'

import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { useRafraichirAuRetour } from '../../../brain/hooks/useRafraichirAuRetour'
import type { ModeleService } from '../../../brain/ModeleService'
import type { StatutSeance } from '../../../brain/regles'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import { dureeFabricationVueMs, formaterDureeHeuresMinutes } from '../../../brain/utils/temps'
import { useBasculesSeance } from '../hooks/useBasculesSeance'
import { useHorlogeCourante } from '../hooks/useHorlogeCourante'
import { useRafraichirPeriodiquement } from '../hooks/useRafraichirPeriodiquement'
import { useVivierCatalogue } from '../hooks/useVivierCatalogue'
import { useSeanceCourante } from '../hooks/useSeanceCourante'
import { useVisibilitePage } from '../hooks/useVisibilitePage'

import { BlocCumulJour } from './BlocCumulJour'
import { CarteSeanceActive } from './CarteSeanceActive'
import styles from './EcranAccueil.module.css'
import { FormulaireCreation } from './FormulaireCreation'

/**
 * Écran Accueil — itération 16 (.claude/raffinage/chronometre-it16.plan.md §3).
 *
 * Deux régions **toujours affichées** l'une sous l'autre, jamais un ternaire
 * entre elles : « Nouvelle création » (`FormulaireCreation`) puis « Séances en
 * cours » (`CarteSeanceActive`, 0 à 3 occupants). L'écran a cessé de brancher
 * sur « existe-t-il une séance courante » — ce qui referme sans correctif
 * propre le défaut du 2026-08-23 (clôturer la séance mise en avant faisait
 * disparaître celles qui restaient en pause, critère #2). Les deux noms de
 * région sont **figés** au raffinage (§3.1, KR-061) : ce sont les ancres
 * `within()` des tests, aucun autre nom n'est inventé ici.
 *
 * L'en-tête porte la date du jour et le cumul travaillé (CA-CHR-1) : `BlocCumulJour`
 * passé à `CoquilleEcran.debutEnTete`, alimenté par le `cumul` du même chargement
 * que la séance courante — un seul `Promise.all`, jamais de compteur seconde par
 * seconde. `rafraichir()` est aussi rappelé tout seul toutes les 5 minutes par
 * `useRafraichirPeriodiquement(ecranActif, …)` tant que cet écran reste
 * `ecranActif` (it7) — `ecranActif` compose `auSommet && useVisibilitePage()`
 * (it9, CA-CHR-10), calculé en ligne à chaque rendu, jamais via un `useEffect`.
 *
 * Les deux sous-composants (KR-019 : sortis dans leur propre fichier —
 * `CarteSeanceActive.tsx`/`FormulaireCreation.tsx`) restent purement
 * présentationnels : tout l'état, les effets et les écritures `seanceService`
 * restent ici, qui leur passe des callbacks déjà câblés.
 *
 * `autreEnCours` (`useSeanceCourante`, it5) fait permuter le CONTENU des deux
 * emplacements de la zone — jamais leur position DOM (CA-CHR-8) : `courante`
 * devient nullable depuis cette itération (D8 du plan), `CarteSeanceActive`
 * porte les gardes.
 *
 * `nonTerminees` (it12, CA-CHR-2 amendé) — 0 à 3 séances `demarre`/`pause`
 * (`useSeanceCourante`), passées telles quelles à `CarteSeanceActive` : cet
 * écran ne fait aucune sélection, aucun tri, aucune promotion. `onBasculerSeance`
 * route sur `id`/`statut` de n'importe quel occupant de la zone, jamais
 * seulement `courante`.
 */

// `LIMITE_RACCOURCIS` (3) a disparu d'ici le 2026-08-28 avec la rangée de
// pastilles qu'elle plafonnait (demande utilisatrice). Le plafond du menu
// d'autocomplétion, lui, vit dans `FormulaireCreation.tsx`
// (`LIMITE_PROPOSITIONS`) et n'a jamais eu de rapport avec celui-ci.

// CA-CHR-1 amendé (it7) : le cumul se relit tout seul toutes les 5 minutes tant
// que l'écran reste au sommet de la pile — jamais seconde par seconde. Constante
// locale, pas un registre partagé : un seul appelant à ce jour
// (.claude/raffinage/chronometre-it7.plan.md §5 lot 1).
const PERIODE_RAFRAICHISSEMENT_MS = 5 * 60 * 1000

/**
 * Période du tic d'horloge qui fait avancer le chrono de chaque création (it15,
 * demande utilisatrice du 2026-08-24). **Sans rapport avec
 * `PERIODE_RAFRAICHISSEMENT_MS`** : celui-là relit la persistance, celui-ci ne
 * fait que bouger l'aiguille (`useHorlogeCourante`, aucune lecture).
 *
 * 15 secondes pour un affichage à la MINUTE, et ce n'est pas une contradiction :
 * la durée affichée vaut `total + (maintenant − instantLecture)`, elle ne
 * franchit donc pas ses minutes sur les minutes rondes de l'horloge mais à un
 * décalage propre à chaque séance. Un tic à la minute pile afficherait le bon
 * nombre avec jusqu'à 59 secondes de retard, et pas le même retard sur deux
 * cartes. 15 s borne ce retard à un quart de minute sans jamais montrer de
 * secondes. Constante locale, un seul appelant
 * (même patron que `PERIODE_RAFRAICHISSEMENT_MS`).
 */
const PERIODE_HORLOGE_MS = 15 * 1000

/**
 * Aucune horloge : `maintenant` a quitté cette signature à l'itération 6. Le seul
 * calcul de durée de l'écran (le cumul du jour) se fait dans `SeanceService`, qui
 * a déjà son horloge injectée — deux horloges pour un même écran, c'était deux
 * façons de désaccorder la date et le nombre. KR-002 redevient vrai sans exception
 * dans cette feature.
 */
export type ProprietesEcranAccueil = {
	readonly ecran: EcranCourant
	readonly seanceService: SeanceService
	/**
	 * Source du menu d'autocomplétion du champ « Quelle création ? » :
	 * `suggestionsCatalogue` rend l'union ordonnée du catalogue actif et du
	 * classement de fréquence, sans plafond — c'est `FormulaireCreation` qui la
	 * resserre à la frappe. **Requise**, pas optionnelle, exactement comme
	 * `onTerminerSeance`/`onOuvrirMenu`/`auSommet` : un défaut silencieux ferait
	 * un champ sans aucune proposition, sans rien pour le signaler.
	 */
	readonly modeleService: ModeleService
	/**
	 * Demande d'ouverture de l'écran de clôture pour la séance active (CA-FIN-1,
	 * moitié carte). **Requis**, pas optionnel : un défaut no-op ferait d'un
	 * câblage oublié un bouton qui ne fait rien — silencieusement, et sur le geste
	 * qui clôt le travail de la journée.
	 *
	 * `chronometre` ne connaît ni la route ni l'écran de destination : il rend un
	 * identifiant de séance, et la racine de composition décide où ça mène. Importer
	 * `cloture` d'ici serait un couplage inter-features.
	 */
	readonly onTerminerSeance: (idSeance: string) => void
	/**
	 * Demande d'ouverture du menu principal, câblée sur le burger de l'en-tête
	 * (CA-NAV-1, `production` it1). **Requise**, pas optionnelle, exactement comme
	 * `onTerminerSeance` et pour la même raison : un défaut no-op ferait d'un
	 * câblage oublié un burger qui ne fait rien — silencieusement, et sur la seule
	 * porte de sortie de l'écran de fond.
	 *
	 * `chronometre` ne connaît ni le menu, ni ses six destinations : il rend le
	 * geste, la racine de composition décide ce qu'il ouvre. Le composant
	 * `MenuPrincipal` vit dans `brain/`, jamais importé d'ici.
	 */
	readonly onOuvrirMenu: () => void
	/**
	 * Demande d'ouverture de l'écran « Temps « Autre » » (itération 1 de `autre`,
	 * plan §3/§5 lot 3, CA-AUT-5) — câblée sur le bloc cumul de l'en-tête
	 * (`BlocCumulJour.onOuvrir`). **Requise**, pas optionnelle, même motif que
	 * `onTerminerSeance`/`onOuvrirMenu` : un défaut no-op ferait d'un câblage
	 * oublié un bouton qui ne fait rien, silencieusement.
	 *
	 * `chronometre` ne connaît ni la route ni l'écran de destination : il rend le
	 * geste, la racine de composition décide ce qu'il ouvre. Importer `autre`
	 * d'ici serait un couplage inter-features.
	 */
	readonly onOuvrirTempsAutre: () => void
	/**
	 * `true` quand cet écran est le **sommet** de la pile de navigation ; `false`
	 * quand il reste monté, masqué, sous une couche poussée par-dessus
	 * (production-it2 §3.B). L'écran ne s'en sert pas pour se masquer — c'est `App`
	 * qui rend les couches — mais pour savoir qu'il **redevient visible**, et relire
	 * la persistance à cet instant-là (KR-026).
	 *
	 * **Requise**, pas optionnelle, exactement comme `onTerminerSeance` et
	 * `onOuvrirMenu` : un défaut à `true` ferait passer un câblage oublié pour un
	 * écran toujours au sommet, et la carte d'une séance clôturée depuis Production
	 * resterait affichée — silencieusement, sans rien pour le signaler.
	 */
	readonly auSommet: boolean
}

export function EcranAccueil({
	ecran,
	seanceService,
	modeleService,
	onTerminerSeance,
	onOuvrirMenu,
	onOuvrirTempsAutre,
	auSommet,
}: ProprietesEcranAccueil) {
	const {
		chargement: chargementSeance,
		courante,
		nonTerminees,
		autreEnCours,
		cumul,
		instantLecture,
		rafraichir,
	} = useSeanceCourante(seanceService)
	// Arrière-plan OS (it9, CA-CHR-10) : `pageVisible` reflète
	// `document.visibilityState === 'visible'` (useSyncExternalStore, jamais un
	// useEffect) ; `ecranActif` compose ce booléen avec `auSommet`, calculé en
	// ligne à chaque rendu — un écran masqué sous un autre écran (auSommet faux)
	// OU masqué par le système (téléphone verrouillé, pageVisible faux) n'arme
	// ni ne relit rien.
	const pageVisible = useVisibilitePage()
	const ecranActif = auSommet && pageVisible
	// Rafraîchissement de retour (KR-026) : depuis `production` it2, cet écran n'est
	// plus démonté quand la clôture s'ouvre par-dessus — sa carte de séance active
	// survivrait donc à la clôture de cette même séance, faite depuis Production.
	// `rafraichir` est celui de `useSeanceCourante`, inchangé : le hook `brain/` ne
	// fait que choisir l'INSTANT de la relecture, jamais ce qui est relu. Rien au
	// montage (le hook de données charge déjà), rien tant que l'écran reste
	// `ecranActif` — y compris le retour de visibilité système depuis it9.
	useRafraichirAuRetour(ecranActif, rafraichir)
	// Rafraîchissement périodique (it7, CA-CHR-1 amendé) : même `rafraichir`,
	// même instant de déclenchement choisi par `actif = ecranActif` — un écran
	// masqué sous un autre (Catalogue, Production…) OU masqué par le système
	// (it9) ne relit rien tant qu'il n'est pas revenu `ecranActif` (là,
	// `useRafraichirAuRetour` ci-dessus s'en charge).
	useRafraichirPeriodiquement(ecranActif, PERIODE_RAFRAICHISSEMENT_MS, rafraichir)
	// Chrono des créations (it15) : l'aiguille n'avance que si quelque chose peut
	// bouger. `nonTerminees.some(enCours)` plutôt qu'`autreEnCours === false` ou
	// que la seule présence d'une séance — une zone entièrement en pause affiche
	// des durées FIGÉES, et un minuteur qui tournerait quand même serait un tic
	// gratuit toutes les 15 secondes, indéfiniment, sur l'écran que l’artisane laisse
	// ouvert. Calculé en ligne, jamais un `useEffect`.
	const chronoEnMarche = nonTerminees.some((occupant) => occupant.enCours)
	const instant = useHorlogeCourante(
		ecranActif && chronoEnMarche,
		PERIODE_HORLOGE_MS,
		seanceService.maintenant,
	)
	const {
		chargement: chargementFrequences,
		vivier,
		rafraichir: rafraichirVivier,
	} = useVivierCatalogue(modeleService)
	// Second appel indépendant du même hook `brain/` (KR-028, itération 5 de
	// `catalogue`) : un modèle archivé depuis le Catalogue doit disparaître des
	// propositions au retour sur l'Accueil, sans remontage de l'écran. Même
	// instant de déclenchement que `rafraichir` ci-dessus (passage `ecranActif`
	// false → true, sommet comme visibilité système confondus depuis it9), une
	// source de données différente.
	useRafraichirAuRetour(ecranActif, rafraichirVivier)
	// Bascules pause/reprendre + Autre — extraites dans leur propre hook
	// (KR-019, comportement nul, .claude/raffinage/autocompletion-reference-it1.plan.md
	// §5 lot B geste 1) : mêmes états, mêmes ordres d'appel, mêmes `catch` qu'avant
	// l'extraction. Déclaré AVANT `soumettre` (revue tech-lead, minor m7) :
	// `soumettre` appelle `effacerEchec()`, une déstructuration qui devait rester
	// en amont de son unique appelant, pas 32 lignes en aval.
	const { enAttenteBascule, messageEchecBascule, effacerEchec, basculer, basculerAutre } =
		useBasculesSeance(seanceService, autreEnCours, rafraichir)
	const [reference, setReference] = useState('')

	const referenceVide = reference.trim() === ''

	// Verrou anti-double-soumission (KR-009) — `useRef`, jamais `useState` : un
	// `useState` dépend de l'ordonnanceur React et ne protège pas contre un
	// second clic survenant dans le même tick, avant le prochain rendu. Posé
	// avant l'`await`, relâché dans le `finally`, quel que soit le sort de
	// l'écriture (résolution ou rejet).
	const soumissionEnCoursRef = useRef(false)
	// État local, purement pour dériver `etat === 'enCours'` côté rendu
	// (aria-busy) : la garde comportementale elle-même repose entièrement sur
	// le ref ci-dessus, jamais sur cet état.
	const [enSoumission, setEnSoumission] = useState(false)

	async function soumettre(): Promise<void> {
		if (referenceVide || soumissionEnCoursRef.current) {
			// Gestionnaire no-op du contrat UX : le clic ou l'Entrée ne fait rien tant
			// que la référence est vide — jamais `creerEtDemarrer` appelé sur du vide —
			// et un second déclenchement pendant qu'une écriture est en vol sort
			// immédiatement sans y toucher (KR-009).
			return
		}
		// Efface un message d'échec de bascule laissé par la branche B (carte,
		// bouton Autre) : sans ce reset, un échec de `demarrerAutre` en branche A
		// (aucun slot d'erreur, BUG-013) reste en mémoire et se rend faussement dès
		// que `creerEtDemarrer` réussit et fait basculer l'écran vers la carte.
		effacerEchec()
		soumissionEnCoursRef.current = true
		setEnSoumission(true)
		try {
			// Absorbe un « Autre » autonome en cours s'il y en a un, côté service
			// (SeanceService.creerEtDemarrer, it5) : rien à faire ici, ce chemin est
			// exactement celui d'une création sans Autre actif.
			await seanceService.creerEtDemarrer(reference)
			// Relit la persistance plutôt que de reconstruire la séance localement :
			// SeanceService reste la seule source de vérité.
			await rafraichir()
			setReference('')
		} finally {
			soumissionEnCoursRef.current = false
			setEnSoumission(false)
		}
	}

	function handleSoumission(): void {
		soumettre().catch(() => {
			// L'écriture est atomique (SeanceService.creerEtDemarrer) : un rejet ne
			// laisse aucune donnée à moitié posée, et la référence reste dans le
			// champ — rien n'est perdu. Aucun état d'erreur dédié à la création
			// n'est construit à cette itération (hors périmètre it3, réservé dans
			// specification.json → design_contract.textes_exacts.echec_creation).
		})
	}

	// Cible n'est plus forcément `courante` (it12, zone d'action divisée) :
	// `CarteSeanceActive` peut demander la reprise de n'importe quel occupant de
	// la zone — `useBasculesSeance.basculer` route déjà sur `id`/`statut` seuls.
	function handleBasculerSeance(idSeance: string, statut: StatutSeance): void {
		basculer({ id: idSeance, statut })
	}

	function handleBasculerAutre(): void {
		basculerAutre()
	}

	// La clôture n'a plus de gestionnaire local depuis it14 : `onTerminerSeance`
	// est passé TEL QUEL à `CarteSeanceActive`, qui lui donne l'identifiant de la
	// carte tapée. L'ancien `handleTerminerSeance` fermait sur `courante` et
	// portait une garde `null` de typage — les deux tombent avec le bouton unique
	// (point 16 *(b)*). Navigation pure : aucun appel de service, aucune écriture,
	// donc toujours aucun verrou anti-double-soumission (KR-009) — pousser deux
	// fois le même écran est le problème du routeur, pas une donnée dupliquée.

	// Durées de fabrication de la zone, recalculées EN LIGNE à chaque rendu — donc
	// à chaque tic d'horloge — jamais recopiées dans un état par un `useEffect` :
	// `instantLecture`, `instant` et les totaux sont tous déjà là. Le calcul
	// lui-même vit dans `brain/utils/temps.ts` (fonction pure, périmètre du score
	// de mutation) : une arithmétique de temps de travail née dans un composant
	// serait hors mutation ET hors table dorée (KR-043).
	//
	// `instantLecture === null` (aucune lecture aboutie) rend `null` pour tout le
	// monde : la carte n'affiche alors aucune durée, jamais « 0 min ».
	const dureesParSeance = Object.fromEntries(
		nonTerminees.map((occupant) => [
			occupant.id,
			occupant.totalFabricationMs === null || instantLecture === null
				? null
				: formaterDureeHeuresMinutes(
						dureeFabricationVueMs(
							occupant.totalFabricationMs,
							instantLecture,
							instant,
							occupant.enCours,
						),
					),
		]),
	)

	// Contenu de début d'en-tête, calculé en ligne à chaque rendu — jamais recopié
	// dans un état par un `useEffect` : `cumul` est déjà là, le bloc n'en est qu'une
	// vue. `undefined` tant que la lecture n'a rien rendu (chargement, ou lecture en
	// échec) : `CoquilleEcran` ne rend alors aucun logement, et le burger reste à
	// droite (contrat de design §3).
	const debutEnTete =
		cumul === null ? undefined : (
			<BlocCumulJour
				jour={cumul.jour}
				totalMs={cumul.totalMs}
				autreImposeMs={cumul.autreImposeMs}
				onOuvrir={onOuvrirTempsAutre}
			/>
		)

	// Porte de chargement unique (chronometre-it4.plan.md §3) : un seul retour
	// anticipé pour les deux lectures indépendantes (séance courante, vivier du
	// catalogue) — le champ n'est donc jamais rendu avant de savoir quoi
	// proposer, aucun décalage de mise en page.
	if (chargementSeance || chargementFrequences) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={onOuvrirMenu}>
				{null}
			</CoquilleEcran>
		)
	}

	// Deux régions toujours rendues, jamais un ternaire entre elles (§3.1) :
	// `courante` (nullable, D8) est passée telle quelle à `CarteSeanceActive`,
	// qui porte désormais ses propres gardes.
	return (
		<CoquilleEcran ecran={ecran} debutEnTete={debutEnTete} onSortir={onOuvrirMenu}>
			<div className={styles.corps}>
				<section aria-label="Nouvelle création" className={styles.sectionFormulaire}>
					<FormulaireCreation
						reference={reference}
						onChangeReference={setReference}
						referenceVide={referenceVide}
						enSoumission={enSoumission}
						vivier={vivier}
						onSoumettre={handleSoumission}
					/>
				</section>
				<section aria-label="Séances en cours" className={styles.sectionZone}>
					<CarteSeanceActive
						courante={courante}
						nonTerminees={nonTerminees}
						dureesParSeance={dureesParSeance}
						autreEnCours={autreEnCours}
						enAttenteBascule={enAttenteBascule}
						messageEchecBascule={messageEchecBascule}
						onBasculerSeance={handleBasculerSeance}
						onTerminerSeance={onTerminerSeance}
						onBasculerAutre={handleBasculerAutre}
					/>
				</section>
			</div>
		</CoquilleEcran>
	)
}
