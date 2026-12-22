import { BoutonActionDangereuse } from '../../../brain/components'
import type { ActionModele, Modele, ModeleService } from '../../../brain/ModeleService'
import { texteMontant } from '../utils/texteMontant'

import styles from './FicheModele.module.css'

/**
 * Fiche d'un modèle existant — lecture seule (nom, prix), AUCUN CTA de saisie
 * (catalogue-it3.plan.md §3/§5 lot 2, CA-CAT-5). Composée par `EcranModele`
 * quand `idModele` est fourni ; ne monte jamais `useFormulaireModele`, ni
 * aucun composant de saisie (`ReferenceField`/`ChampMontant`) — seuls leurs
 * TOKENS visuels sont repris ici, en marquage lecture seule.
 *
 * Au plus UN bouton d'action, jamais deux (CA-CAT-5) : `'supprimer'` (jamais
 * fabriqué) ou `'archiver'` (déjà fabriqué), chacun une instance de
 * `brain/components/BoutonActionDangereuse` (promue au lot 1bis de cette
 * itération) — dialogue + verrou anti-double-soumission (KR-009) inclus.
 * `'aucune'` (modèle déjà archivé) ne rend aucun bouton.
 *
 * Icônes fidèles au canonique de l'écran « Modèle d'objet »
 * (`project/Atelier Artisan.dc.html` l.538-545) : le bouton Supprimer n'y
 * porte AUCUNE icône (texte seul), le bouton Archiver porte le tracé « boîte
 * d'archive » — d'où `icone={null}` sur le premier, une icône locale sur le
 * second (jamais importée de `features/cloture/` : une icône d'un autre
 * écran n'est pas un contrat `brain/`, la dupliquer localement est le geste
 * correct, même précédent que `BlocActionsSeance.tsx`).
 *
 * `onConfirmer` avale toute exception de `archiver()`/`supprimer()` plutôt
 * que de la laisser remonter : `ModeleService.supprimer` peut légitimement
 * lever même après un `actionDisponible()` qui rendait `'supprimer'` — une
 * clôture concurrente a pu survenir entre l'ouverture de la fiche et la
 * confirmation (doc `ModeleService.ts`). Ce cas limite n'a pas de système de
 * notification d'erreur ailleurs dans le produit pour ce genre de course ;
 * on ne l'invente pas ici — la fiche se ferme proprement et retourne au
 * Catalogue, exactement comme un identifiant périmé (`onRetire`, comme
 * `useModeleExistant` « introuvable »), plutôt que de laisser planter l'écran.
 */

const LIBELLE_CHAMP_NOM = 'Nom de la création'
const LIBELLE_CHAMP_PRIX = 'Prix unitaire'

const ID_CHAMP_NOM = 'fiche-modele-nom'
const ID_CHAMP_PRIX = 'fiche-modele-prix'

/** `nom_verrouille_texte`, specification.json — inchangé, réutilisé tel quel. */
const TEXTE_VERROU_NOM = 'Cette création a déjà été fabriquée : son nom ne se modifie plus.'

/** `bouton_supprimer`/`texte_sous_supprimer`, specification.json — inchangés. */
const LIBELLE_BOUTON_SUPPRIMER = 'Supprimer ce modèle'
const TEXTE_SOUS_SUPPRIMER =
	"Cette création n'a jamais été fabriquée : rien n'est rattaché à son nom, elle peut disparaître."

/** `bouton_archiver`/`texte_sous_archiver`, specification.json — inchangés. */
const LIBELLE_BOUTON_ARCHIVER = 'Archiver ce modèle'
const TEXTE_SOUS_ARCHIVER =
	"Cette création a déjà été fabriquée : elle ne peut pas être supprimée. L'archiver la retire de la liste et des choix de nom, ses séances restent comptées."

/**
 * `dialogue_supprimer_titre`/`dialogue_archiver_titre`, `dialogue_supprimer_cta`/
 * `dialogue_archiver_cta` — corrigés/ajoutés au raffinage de cette itération
 * (catalogue-it3.plan.md §3) : titre GÉNÉRIQUE (le nom déborde en police de titre
 * 26px au-delà de ~25 signes), le nom se lit dans le corps du dialogue.
 */
const TITRE_SUPPRIMER = 'Supprimer ce modèle ?'
const CTA_SUPPRIMER = 'Supprimer'

const TITRE_ARCHIVER = 'Archiver ce modèle ?'
const CTA_ARCHIVER = 'Archiver'

/** `dialogue_supprimer_corps` (nouveau, catalogue-it3.plan.md §3) — nomme la création entre guillemets français. */
function corpsSupprimer(nom: string): string {
	return `« ${nom} » n'a jamais été fabriquée. Le modèle disparaît de la liste.`
}

/** `dialogue_archiver_corps` (nouveau, catalogue-it3.plan.md §3) — nomme la création entre guillemets français. */
function corpsArchiver(nom: string): string {
	return `« ${nom} » a déjà été fabriquée : elle ne peut pas être supprimée. Elle disparaît de la liste, ses séances restent comptées.`
}

/** Tracé d'une boîte d'archive — canonique `project/Atelier Artisan.dc.html` l.543. */
function IconeArchiver() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
			<rect x="2" y="3" width="20" height="5" />
			<path
				d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path d="M10 12h4" strokeLinecap="round" />
		</svg>
	)
}

export type ProprietesFicheModele = {
	readonly modele: Modele
	readonly action: ActionModele
	readonly modeleService: ModeleService
	/** Appelé APRÈS résolution de l'écriture, avant tout re-rendu (KR-024). */
	readonly onRetire: () => void
}

export function FicheModele({ modele, action, modeleService, onRetire }: ProprietesFicheModele) {
	const boutonSupprimer =
		action === 'supprimer' ? (
			<div>
				<BoutonActionDangereuse
					libelle={LIBELLE_BOUTON_SUPPRIMER}
					icone={null}
					ton="destructif"
					titreDialogue={TITRE_SUPPRIMER}
					corpsDialogue={corpsSupprimer(modele.libelle)}
					libelleConfirmer={CTA_SUPPRIMER}
					onConfirmer={async () => {
						try {
							await modeleService.supprimer(modele.id)
						} catch {
							// Cas concurrent (doc ModeleService.supprimer) : traité comme
							// résolu, pas d'écran cassé — retour au Catalogue via onResolu.
						}
					}}
					onResolu={onRetire}
				/>
				<p className={styles.texteSousBouton}>{TEXTE_SOUS_SUPPRIMER}</p>
			</div>
		) : null

	const boutonArchiver =
		action === 'archiver' ? (
			<div>
				<BoutonActionDangereuse
					libelle={LIBELLE_BOUTON_ARCHIVER}
					icone={<IconeArchiver />}
					ton="primaire"
					titreDialogue={TITRE_ARCHIVER}
					corpsDialogue={corpsArchiver(modele.libelle)}
					libelleConfirmer={CTA_ARCHIVER}
					onConfirmer={async () => {
						try {
							await modeleService.archiver(modele.id)
						} catch {
							// Même motif que Supprimer ci-dessus : cas concurrent absorbé.
						}
					}}
					onResolu={onRetire}
				/>
				<p className={styles.texteSousBouton}>{TEXTE_SOUS_ARCHIVER}</p>
			</div>
		) : null

	return (
		<div className={styles.corps}>
			<div>
				<p className={styles.libelleChampNom}>{LIBELLE_CHAMP_NOM}</p>
				<input
					id={ID_CHAMP_NOM}
					type="text"
					className={styles.champNom}
					value={modele.libelle}
					readOnly
					aria-readonly="true"
					aria-label={LIBELLE_CHAMP_NOM}
				/>
				{action === 'archiver' ? (
					<p className={styles.texteVerrou}>{TEXTE_VERROU_NOM}</p>
				) : null}
			</div>
			<div>
				<label htmlFor={ID_CHAMP_PRIX} className={styles.libelleChampPrix}>
					{LIBELLE_CHAMP_PRIX}
				</label>
				<input
					id={ID_CHAMP_PRIX}
					type="text"
					className={styles.champPrix}
					value={texteMontant(modele.prixUnitaire)}
					readOnly
					aria-readonly="true"
				/>
			</div>
			{boutonSupprimer}
			{boutonArchiver}
		</div>
	)
}
