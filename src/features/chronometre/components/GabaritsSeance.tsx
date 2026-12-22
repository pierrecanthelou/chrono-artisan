import { LIBELLES_ETAT, type EtatCarteSeance } from '../../../brain/regles'

import styles from './ActiveSessionCard.module.css'

/**
 * Les trois gabarits d'une carte de séance active, et les helpers qu'ils
 * partagent — sortis d'`ActiveSessionCard.tsx` à l'itération 14
 * (.claude/raffinage/ n'a pas de plan pour cette tranche : demande utilisatrice
 * directe du 2026-08-24). L'hôte avait franchi le signal de découpe de 400
 * lignes en gagnant la croix de clôture, condition de réouverture que la
 * `specification.json` de la feature avait elle-même écrite
 * (`open_questions`, « première modification qui ajoute une ligne à ce
 * fichier »). Patron « branche JSX commentée → sous-composant colocalisé »,
 * KR-019.
 *
 * UN fichier pour les trois, pas trois : `EtatSeanceChronometree`,
 * `nomAccessible`, `libellePille`, `IconePille` et `ProprietesGabaritSeance`
 * n'ont d'appelants QUE ces gabarits-là. Les éclater en trois fichiers aurait
 * promu ces cinq helpers en surface partagée d'un module de plus, exactement
 * ce que le raffinage d'it13 avait refusé de faire — la découpe déplace la
 * masse, elle ne crée pas d'abstraction.
 *
 * Aucun changement de rendu, aucun changement de contrat : ce fichier est un
 * déplacement au caractère près. Le module CSS reste
 * `ActiveSessionCard.module.css` — les gabarits sont les gabarits de CETTE
 * carte, pas un jeu de primitives réutilisable (doctrine it10 : les motifs se
 * recopient entre modules CSS, ils ne se partagent pas).
 *
 * Non exportés hors de `components/` : `index.ts` de la feature n'en dit rien,
 * seul `ActiveSessionCard.tsx` les compose.
 *
 * Itération 15 (demande utilisatrice 2026-08-24) — `CarteCompacte` et
 * `CartePleine` FUSIONNENT en `CarteSeance`. Ce n'est pas un rangement : la
 * demande donne aux deux la même structure (une ligne d'état, le nom en
 * dessous), et les deux composants ne différaient plus que par trois noms de
 * classe. Deux composants pour un seul dessin, c'est une différence qu'il faut
 * ensuite maintenir en double — celle-là se referme au lieu de s'ouvrir. Le
 * gabarit `attenteAutre` reste séparé, lui : c'est un dessin AUTRE (ligne unique,
 * ni mot d'état ni pilule), gelé depuis it13.
 */

/**
 * L'état d'une séance qui se chronomètre — `EtatCarteSeance` privé de
 * `attenteAutre`, dérivé du registre `brain/` : pas de seconde liste à tenir.
 * `Extract` et non `Exclude` — une quatrième valeur ajoutée au registre
 * resterait DEHORS et casserait à la compilation, là où `Exclude` l'aurait
 * avalée en silence.
 *
 * C'est ce que rétrécit, chez l'appelant, la branche `etat === 'attenteAutre'`
 * de son ternaire de sélection : tout ce qui n'est joignable qu'APRÈS elle le
 * prend (`libellePille`, `IconePille`, `ProprietesGabaritSeance`, donc les deux
 * gabarits), qui deviennent incapables de recevoir `attenteAutre`.
 * `nomAccessible` garde le type LARGE — elle traite bien les trois états. Une
 * table état -> composant l'aurait interdit : chaque entrée aurait dû accepter
 * le type le plus large.
 */
type EtatSeanceChronometree = Extract<EtatCarteSeance, 'enCours' | 'enPause'>

// Les deux libellés d'action de CA-CHR-5 (« une action Pause / Reprendre »).
// « Reprendre » sert à DEUX endroits depuis it13 — le libellé visible de la
// pilule, qui a perdu la référence (point 16 *(c)*), et le nom accessible, qui
// la garde : une constante, jamais deux littéraux, sans quoi rien ne garantit
// que les deux restent le même mot. Épinglés côté test par `ActiveSessionCard`
// (T4) ; ils ne sont PAS un registre `brain/` et n'entrent pas à la table dorée.
const LIBELLE_BOUTON_PAUSE = 'Pause'
const LIBELLE_BOUTON_REPRENDRE = 'Reprendre'

function libelleBoutonReprendre(reference: string): string {
	return `${LIBELLE_BOUTON_REPRENDRE} ${reference}`
}

/**
 * Libellé VISIBLE de la pilule d'action : « Pause » à l'état `enCours`,
 * « Reprendre » (sans la référence) à `enPause` — it13 (point 16 *(c)*,
 * demande utilisatrice 2026-08-23) : la référence sort du libellé visible de
 * la pilule, elle reste seule dans `.nomCreation`/`.nomCreationCompact` et
 * dans le nom accessible composé par `nomAccessible` ci-dessous.
 * `attenteAutre` ne rend plus de pilule depuis it10 (gabarit compact, voir
 * `LigneAttenteAutre`), le libellé de reprise ne vit plus que dans le nom
 * accessible.
 */
function libellePille(etat: EtatSeanceChronometree): string {
	return etat === 'enCours' ? LIBELLE_BOUTON_PAUSE : LIBELLE_BOUTON_REPRENDRE
}

/**
 * Nom accessible composé — jamais réduit au seul libellé de la pilule (même
 * arbitrage que HeroEmptyAction, it2) :
 *  · `enCours`      → "Pause · " + reference + ", en cours"
 *  · `enPause`      → "Reprendre " + reference + ", en pause"
 *  · `attenteAutre` → "Reprendre " + reference + ", arrête « Autre »" (it5,
 *    contrat de design §3 — nomme l'effet de bord, pas seulement la reprise).
 *    Inchangé par it10 : le gabarit compact ne change que le RENDU visuel,
 *    jamais le nom accessible déjà arrêté.
 *
 * it15 — la DURÉE de fabrication n'entre PAS dans ce nom, alors qu'elle est
 * désormais affichée sur la carte. Ce nom nomme l'ACTION que le tap déclenche
 * (arbitrage d'it2, reconduit depuis) ; une durée qui court n'est pas une
 * action, et l'y coudre ferait grossir le libellé de chaque carte d'un membre
 * qui change tout seul. Contrepartie assumée et écrite : un lecteur d'écran
 * n'annonce pas cette durée — `aria-label` masque le contenu du bouton. Portée
 * en question ouverte, pas réglée en silence.
 *
 * it12 — suffixe `, {rang} sur {total}` quand la zone porte plus d'un occupant
 * (`total > 1`) : trois séances peuvent porter la même référence, et ce suffixe
 * seul les distingue à l'audio. Jamais ajouté à `attenteAutre` (toujours un seul
 * occupant à cet emplacement, contrat de design it12 §3).
 */
function nomAccessible(
	etat: EtatCarteSeance,
	reference: string,
	rang: number,
	total: number,
): string {
	const base =
		etat === 'enCours'
			? `${LIBELLE_BOUTON_PAUSE} · ${reference}, en cours`
			: etat === 'attenteAutre'
				? `${libelleBoutonReprendre(reference)}, arrête « Autre »`
				: `${libelleBoutonReprendre(reference)}, en pause`
	if (etat === 'attenteAutre' || total <= 1) {
		return base
	}
	return `${base}, ${rang} sur ${total}`
}

function IconePille({ etat }: { readonly etat: EtatSeanceChronometree }) {
	return (
		<svg viewBox="0 0 24 24" width={15} height={15} fill="currentColor" aria-hidden="true">
			<path d={etat === 'enCours' ? 'M8 5h3v14H8zM13 5h3v14h-3z' : 'M6 3l14 9-14 9z'} />
		</svg>
	)
}

/**
 * Ligne compacte de l'état `attenteAutre` — gelée au caractère près depuis
 * it13 (.claude/raffinage/chronometre-it13.plan.md §3/§5) : pastille figée +
 * référence, ni mot d'état ni pilule (les deux redondants avec le nom
 * accessible composé par `nomAccessible`). Isolée dans son propre
 * sous-composant depuis it13 (patron « branche JSX commentée →
 * sous-composant colocalisé ») pour la rendre visible au diff maintenant que
 * la branche `densite === 'compacte'` se redessine à côté d'elle sans la
 * toucher ; passée dans ce fichier à it14 avec ses deux sœurs, son unique
 * appelant restant `ActiveSessionCard`. Registre CSS séparé de
 * `.carteCompacte` (`.carteAttenteAutre`) — leur fusion, envisagée par it12,
 * est rejetée définitivement (désaccord #6 du plan it13).
 */
export function LigneAttenteAutre({
	reference,
	etat,
	rang,
	total,
	enAttente,
	onClick,
}: {
	readonly reference: string
	readonly etat: EtatCarteSeance
	readonly rang: number
	readonly total: number
	readonly enAttente: boolean
	readonly onClick: () => void
}) {
	return (
		<button
			type="button"
			className={`${styles.carte} ${styles.carteAttenteAutre}`}
			aria-label={nomAccessible(etat, reference, rang, total)}
			aria-busy={enAttente ? true : undefined}
			aria-disabled={enAttente ? true : undefined}
			onClick={onClick}
		>
			<span className={styles.pastille} aria-hidden="true" />
			<span className={styles.nomCreationCompact}>{reference}</span>
		</button>
	)
}

/**
 * Propriétés du gabarit d'une séance active — un objet de paramètres plutôt que
 * huit props recopiées. `classePastille` et `surAttenue` sont composées par
 * `ActiveSessionCard`, seul endroit qui décide si la pastille pulse et sur quel
 * fond la carte est posée : le gabarit ne fait que les rendre, et la croix de
 * fermeture lit la MÊME `surAttenue` (une seule vérité pour une teinte, KR-054).
 */
export type ProprietesGabaritSeance = {
	readonly reference: string
	readonly etat: EtatSeanceChronometree
	readonly rang: number
	readonly total: number
	readonly enAttente: boolean
	readonly classePastille: string
	/** Choisit l'échelle du nom et le palier de hauteur — jamais la structure, identique aux deux. */
	readonly densite: 'pleine' | 'compacte'
	readonly surAttenue: boolean
	/**
	 * Temps de fabrication déjà formaté (« 1 h 20 », « 45 min ») — `null` quand il
	 * n'a pas pu être lu. `null` n'affiche RIEN : une durée manquante ne se
	 * dégrade pas en « 0 min », qui serait un chiffre faux sur une séance qui
	 * tourne depuis deux heures (voir `OccupantZone.totalFabricationMs`).
	 */
	readonly duree: string | null
	readonly onClick: () => void
}

/**
 * Le gabarit d'une séance qui se chronomètre — itération 15, demande
 * utilisatrice du 2026-08-24. UNE structure pour les deux densités :
 *
 *  · `.ligneHaut` — la ligne d'état (pastille, mot d'état, durée) à gauche, la
 *    pilule d'action poussée à droite ;
 *  · `.nomCreation` / `.nomCreationCompact` — le nom de la création en dessous,
 *    aligné à gauche sur la pastille, **sur plusieurs lignes** s'il le faut.
 *
 * Ce que la fusion règle : jusqu'à it14, la densité compacte tenait sur UNE
 * rangée et le nom y cédait la place en s'ellipsant. « Le nom est coupé mais
 * c'est pas top » — un nom de création tronqué est précisément ce qu'on
 * cherchait à lire. Il descend donc d'une ligne et se déplie ; c'est la ligne
 * d'état qui garde une hauteur fixe, jamais le nom.
 *
 * `densite` ne change plus que deux choses — l'échelle du nom et le palier de
 * hauteur de la carte — et **jamais la structure** : c'est ce qui autorise un
 * seul composant là où it13 en avait écrit deux.
 */
export function CarteSeance({
	reference,
	etat,
	rang,
	total,
	enAttente,
	classePastille,
	densite,
	surAttenue,
	duree,
	onClick,
}: ProprietesGabaritSeance) {
	const classeCarte = [
		styles.carte,
		densite === 'compacte' ? styles.carteCompacte : undefined,
		surAttenue ? styles.carteCompactePause : undefined,
	]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	return (
		<button
			type="button"
			className={classeCarte}
			aria-label={nomAccessible(etat, reference, rang, total)}
			aria-busy={enAttente ? true : undefined}
			aria-disabled={enAttente ? true : undefined}
			onClick={onClick}
		>
			<span className={styles.ligneHaut}>
				<span className={styles.ligneEtat}>
					<span className={classePastille} aria-hidden="true" />
					<span>{LIBELLES_ETAT[etat]}</span>
					{duree === null ? null : <span className={styles.duree}>{duree}</span>}
				</span>
				<span className={styles.pilule}>
					<IconePille etat={etat} />
					<span className={styles.libellePilule}>{libellePille(etat)}</span>
				</span>
			</span>
			<span
				className={densite === 'compacte' ? styles.nomCreationCompact : styles.nomCreation}
			>
				{reference}
			</span>
		</button>
	)
}
