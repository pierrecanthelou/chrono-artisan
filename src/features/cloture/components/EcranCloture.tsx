import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { useSmicReference } from '../../../brain/hooks/useSmicReference'
import { RENOMMABLE_PAR_STATUT } from '../../../brain/regles'
import type { ReglagesService } from '../../../brain/ReglagesService'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import { useDetailSeance } from '../hooks/useDetailSeance'

import { BlocActionsSeance } from './BlocActionsSeance'
import { BlocDemarrageSeance } from './BlocDemarrageSeance'
import { BlocReprendreSeance } from './BlocReprendreSeance'
import { EnTeteSeance } from './EnTeteSeance'
import { FormulaireSeance, type ModeSaisieSeance } from './FormulaireSeance'

/**
 * Écran de clôture / édition — coquille depuis l'itération 4
 * (cloture-it4.plan.md §3/§5, lot `ecran-edition`, désaccord 3) : porte de
 * chargement, dérivation du mode, en-tête, délégation du corps à
 * `FormulaireSeance`.
 *
 * Historique : posé itération 1 (cloture-it1.plan.md §3), garde nommé et
 * confirmation itération 2 (CA-FRM-1/CA-FIN-4, spec §1.7), carte Fabrication
 * + journées ajustables itération 3 (CA-FIN-7). Jusqu'à it3, ce fichier
 * portait aussi tout le corps de saisie — il vit désormais dans
 * `FormulaireSeance.tsx` (extraction qui rattrape la dette de découpe actée
 * it3, KR-019/KR-015), pour un comportement en mode `cloture` INCHANGÉ.
 *
 * Mode DÉRIVÉ, jamais un flag séparé transmis par l'appelant (plan §3/§8
 * désaccord 2) : `detail.seance.statut === 'termine'` distingue les deux
 * seuls chemins atteignables cette itération — une carte active (jamais
 * encore terminée) ouvre en mode `cloture` (« Terminer la séance »), une
 * séance déjà terminée ouvre en mode `edition` (« Éditer la séance »,
 * CA-FRM-2). Le chemin « liste, séance pas encore terminée » (flag `origine`
 * explicite) reste hors périmètre (plan §2, réévaluable au cadrage de
 * `production`).
 *
 * Itération 5 (cloture-it5.plan.md §5 lot `ecran-retrait`) : compose
 * `<BlocActionsSeance>` en `actions` de `FormulaireSeance` **seulement** en
 * mode `edition` — jamais en mode `cloture`, jamais grisé, absent du DOM
 * (CA-FIN-8). `onRetiree` est câblé sur le même callback de sortie que
 * `onSortir`/`onEnregistree` (`App.tsx`) : appelé après résolution
 * d'`archiver()`/`supprimer()`, il navigue hors de cet écran avant tout
 * re-rendu — c'est ce qui ferme le trou de dérivation `archive→cloture`
 * (KR-024), sans nouvelle branche de mode. `useDetailSeance` ne souscrit à
 * aucun événement et ne se rafraîchit jamais tout seul : ce composant
 * n'appelle donc jamais `rafraichir()` après un archivage ou une
 * suppression, seulement `onRetiree()`.
 *
 * Itération 3 de `production` (production-it3.plan.md §3/§5, lot `contrat`) :
 * une séance de statut `nouveau` bascule `corps`/`sousTitre` vers
 * `BlocDemarrageSeance` / « Démarrer la séance » plutôt que vers
 * `FormulaireSeance` (KR-027) — jamais une 3ᵉ valeur de `ModeSaisieSeance`
 * (celui-ci reste dérivé à deux valeurs, ignoré par la branche `nouveau`),
 * jamais la transition `franchir('nouveau', 'terminer')` que le CTA du mode
 * `cloture` aurait fini par tenter, absente du registre.
 *
 * Itération 5 de `production`, corrigée après retour utilisateur (CA-LST-8,
 * CA-LST-9) : `<BlocReprendreSeance>` compose `actions` pour un statut `pause`
 * OU `termine` — calculé sur `detail.seance.statut`, jamais sur `mode` (qui ne
 * distingue pas `pause` de `demarre`, tous deux `cloture`). L'affordance a
 * d'abord été posée sur la ligne de la liste Production (`.claude/raffinage/
 * production-it5.plan.md`), puis déplacée ici avant le commit — la ligne ne
 * fait plus qu'ouvrir la clôture (CA-LST-2, inchangé). `actions` peut porter
 * `<BlocReprendreSeance>` ET `<BlocActionsSeance>` ensemble (une séance
 * `termine` propose les deux) : composés côte à côte, jamais l'un à la place
 * de l'autre.
 *
 * Retour utilisateur (2026-08-16), écart assumé retiré de la fidélité au
 * rendu canonique : `actions` ne se compose plus dans `.corps` de
 * `FormulaireSeance` (fin de liste défilante) mais dans le `piedEcran` de
 * `CoquilleEcran` — un pied fixe, hors du flux, séparé du contenu qui défile
 * par une bordure. Le canonique empilait Archiver/Supprimer à la suite de
 * « Journées de travail » sans séparation ni espacement régulier une fois
 * Reprendre composé à côté (14px entre blocs frères, 6px à l'intérieur d'un
 * bloc) — défaut visuel signalé par l'utilisatrice, pas une lecture erronée
 * du canonique. `FormulaireSeance` ne porte donc plus de prop `actions`.
 */

const SOUS_TITRES_PAR_MODE: Readonly<Record<ModeSaisieSeance, string>> = {
	cloture: 'Terminer la séance',
	edition: 'Éditer la séance',
}

/**
 * Sous-titre du branchement « séance jamais démarrée » — hors de la table
 * ci-dessus, et c'est le point : `démarrage` n'est PAS une valeur de
 * `ModeSaisieSeance` (production-it3.plan.md §2/§8 désaccord 10). L'ajouter à la
 * table obligerait `FormulaireSeance` et `useFormulaireSeance` à connaître un mode
 * qu'ils ne rendent jamais.
 */
const SOUS_TITRE_DEMARRAGE = 'Démarrer la séance'

export type ProprietesEcranCloture = {
	readonly ecran: EcranCourant
	readonly idSeance: string
	readonly seanceService: SeanceService
	/**
	 * Itération 1 de `reglages` — le SMIC de référence est désormais une
	 * préférence de l’artisane, plus une constante du code. Lu au montage
	 * (`useSmicReference`, même motif que `useDetailSeance`), jamais dans
	 * `App.tsx` ni dans `useFormulaireSeance` : `App` ne se remonte pas, la
	 * valeur y serait figée pour la vie de l'application.
	 */
	readonly reglagesService: ReglagesService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Appelé une fois l'écriture résolue — `terminer()` (mode `cloture`) OU
	 * `modifier()` (mode `edition`) — navigation après persistance (CLAUDE.md).
	 * Renommé depuis `onTerminee` à it4 (plan §5/§8 désaccord 11) : le nom
	 * couvre désormais deux verbes métier, pas un seul.
	 */
	readonly onEnregistree: () => void
	/**
	 * Appelé après résolution d'`archiver()`/`supprimer()` (`BlocActionsSeance`,
	 * mode `edition` seul) — navigation après persistance (CLAUDE.md), avant
	 * tout re-rendu de cet écran (KR-024, plan §8 désaccord 4).
	 */
	readonly onRetiree: () => void
}

export function EcranCloture({
	ecran,
	idSeance,
	seanceService,
	reglagesService,
	onSortir,
	onEnregistree,
	onRetiree,
}: ProprietesEcranCloture) {
	const { chargement, detail, rafraichir } = useDetailSeance(seanceService, idSeance)
	// Itération 1 de `reglages` — lecture au montage, comme `useDetailSeance`
	// juste au-dessus. `null` ⇒ non résolu : la porte de chargement l'attend
	// elle aussi, jamais un repli `?? 9.4` qui déciderait le défaut à un second
	// endroit (KR-046).
	const smicRefEurParHeure = useSmicReference(reglagesService)

	// Porte de chargement : même motif que `EcranAccueil` — un seul retour
	// anticipé. `onSortir` reste câblé pour permettre de quitter pendant la
	// lecture. `detail === null` couvre aussi la référence pendante (séance
	// inconnue) : exposée telle quelle, jamais réparée en silence.
	if (chargement || detail === null || smicRefEurParHeure === null) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	// Statut `nouveau`, AVANT tout usage de `mode` (KR-027, production-it3.plan.md
	// §3/§8 désaccord 1) : une séance `nouveau` n'a ni quantité, ni prix, ni
	// journée à ajuster, et la transition `franchir('nouveau', 'terminer')` que le
	// CTA du mode `cloture` finirait par tenter n'existe pas dans le registre —
	// l'écran présentait un cul-de-sac. `estNouvelle` bascule `corps`/`sousTitre`
	// plutôt qu'une 3ᵉ valeur de `ModeSaisieSeance` : rien de ce que porte
	// `FormulaireSeance` n'a de sens ici, et `FormulaireSeance.tsx` comme
	// `useFormulaireSeance.ts` restent intouchés. `mode` reste calculé (inerte
	// dans ce cas, jamais lu) : dériver les deux valeurs à plat, sans grouper
	// `estNouvelle` dans un `if` séparé, garde ce composant à un seul `return`.
	const estNouvelle = detail.seance.statut === 'nouveau'
	const mode: ModeSaisieSeance = detail.seance.statut === 'termine' ? 'edition' : 'cloture'
	const sousTitre = estNouvelle ? SOUS_TITRE_DEMARRAGE : SOUS_TITRES_PAR_MODE[mode]
	// CA-LST-8 (production-it5, corrigé) : `pause` ET `termine` — jamais
	// `demarre` (déjà en cours) ni `nouveau` (branché sur `BlocDemarrageSeance`,
	// qui ne compose jamais `actions`). Calculé sur le STATUT, pas sur `mode` :
	// `mode` vaut `cloture` pour `pause` ET `demarre` confondus, ce qui ne
	// distingue pas les deux.
	const peutReprendre = detail.seance.statut === 'pause' || detail.seance.statut === 'termine'

	// `onEnregistree` est le rappel câblé sur `BlocDemarrageSeance` comme sur
	// `FormulaireSeance` : les deux disent « l'écriture a résolu, sors de cet
	// écran », et leur donner deux rappels distincts ferait diverger deux
	// navigations qui sont la même. `BlocReprendreSeance` le partage pour la
	// même raison (contrat de design production-it5, corrigé).
	const actions =
		peutReprendre || mode === 'edition' ? (
			<>
				{peutReprendre ? (
					<BlocReprendreSeance
						idSeance={detail.seance.id}
						seanceService={seanceService}
						onReprise={onEnregistree}
					/>
				) : null}
				{mode === 'edition' ? (
					<BlocActionsSeance
						idSeance={detail.seance.id}
						reference={detail.seance.reference}
						seanceService={seanceService}
						onRetiree={onRetiree}
					/>
				) : null}
			</>
		) : undefined

	const corps = estNouvelle ? (
		<BlocDemarrageSeance
			idSeance={detail.seance.id}
			seanceService={seanceService}
			onDemarree={onEnregistree}
		/>
	) : (
		<FormulaireSeance
			detail={detail}
			mode={mode}
			seanceService={seanceService}
			onEnregistree={onEnregistree}
			smicRefEurParHeure={smicRefEurParHeure}
		/>
	)

	return (
		<CoquilleEcran
			ecran={ecran}
			onSortir={onSortir}
			enTeteTitre={
				<EnTeteSeance
					reference={detail.seance.reference}
					sousTitre={sousTitre}
					renommage={
						RENOMMABLE_PAR_STATUT[detail.seance.statut]
							? { idSeance: detail.seance.id, seanceService, onRenommee: rafraichir }
							: null
					}
				/>
			}
			piedEcran={actions}
		>
			{corps}
		</CoquilleEcran>
	)
}
