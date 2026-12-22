import styles from './HeroEmptyAction.module.css'

/**
 * Aplat d'action plein de l'Accueil, réemployé pour deux besoins distincts :
 * sans séance en cours (CA-CHR-2, CA-CHR-3, it2), et « Autre » actif
 * (CA-CHR-6/7/8, `autreActif`, it5) — que l’artisane ait ou non une séance active
 * en pause. Cette dernière extension (une séance active peut désormais céder
 * ce même emplacement à « Autre ») date de l'itération 10 (décision
 * utilisateur 2026-08-17, .claude/raffinage/chronometre-it10.plan.md §3) :
 * `CarteSeanceActive` le réemploie tel quel, `FormulaireCreation` continue de
 * le faire côté branche sans séance — même appel, mêmes props, seul
 * l'appelant change. Nom historique désormais imprécis (ce composant ne sert
 * plus seulement « sans séance en cours ») — renommage reporté
 * (`open_questions`, .claude/raffinage/chronometre-it10.plan.md §2), coût de
 * churn différé, zéro comportement à gagner à le faire maintenant.
 *
 * Signature figée au raffinage (.claude/raffinage/chronometre-it2.plan.md §3,
 * étendue par .claude/raffinage/chronometre-it5.plan.md §3, réemployée sans
 * modification par .claude/raffinage/chronometre-it10.plan.md §5) : ce
 * composant ne connaît ni `reference` ni `trim()` — l'appelant reste seul
 * propriétaire de la saisie, calcule `etat`/`tone`/`icone`/`libelle` en ligne
 * (jamais via `useEffect`) et les passe en props.
 *
 * `tone` fixe fond/texte (`primary` ou `gold-active`) pour les états actifs
 * (`pret`/`enCours`/`autreActif`) — `bloque` reste toujours atténué, quel que
 * soit `tone`. `icone` (`play`/`stop`) permute le glyphe sans jamais réordonner
 * le DOM.
 *
 * `enCours` rend visuellement identique à `pret` : l'état existe pour la garde
 * comportementale (verrou anti-double-soumission, KR-009) et l'annonce
 * `aria-busy`, pas pour une peau distincte. `autreActif` (it5) est un état actif
 * de plus, cliquable comme `pret` — jamais `aria-disabled`, jamais `aria-busy` :
 * arrêter « Autre » n'est pas une écriture longue à protéger visuellement.
 *
 * Jamais `disabled` natif : le bouton reste dans l'ordre de tabulation et
 * annonçable au lecteur d'écran ; c'est `handleClick` qui garde `onDemarrer`
 * derrière la condition `etat === 'pret' || etat === 'autreActif'`.
 *
 * Pastille pulsée (it10, retour utilisateur 2026-08-17) : rendue uniquement à
 * `etat === 'autreActif'` — le seul état qui représente un chronomètre
 * RÉELLEMENT en cours (`bloque`/`pret`/`enCours` ne représentent jamais rien
 * qui tourne, `enCours` n'est qu'une garde de double-soumission). Corrige le
 * même défaut que `ActiveSessionCard` : quand une séance active se replie en
 * ligne compacte pendant qu'Autre tourne, c'est Autre — ici — qui porte
 * l'indicateur vivant, jamais la séance en attente. Motif copié de
 * `ActiveSessionCard.module.css` (`.pastille`, `pulsationStatut`), module CSS
 * à portée locale.
 *
 * Gabarit `autreActif` distinct (retour utilisateur 2026-08-18) : « Autre » et
 * « Création » (`ActiveSessionCard`) doivent se ressembler structurellement,
 * ne différer que par la couleur. Depuis l'itération 11
 * (.claude/raffinage/chronometre-it11.plan.md §3, retour utilisateur
 * 2026-08-16) : `.aplat` porte 2 enfants directs — `.ligneHaut` (ligne d'état
 * pastille + « En cours », puis pilule d'action icône + libellé, côte à
 * côte) suivi de `.nomAutre` (« Autre », taille numérale), ancré en bas par
 * le `justify-content:space-between` déjà en place. `.ligneHaut`/`.ligneEtat`/
 * `.pilule` copiés à l'identique d'`ActiveSessionCard` (jamais partagés, CSS
 * modules à portée locale, plutôt qu'importés) ; `.nomAutre` n'est PAS une
 * copie de `.nomCreation` (pas de `max-width`/`overflow-wrap`, pastille
 * distincte) — seul le triplet ligne-d'état/pilule est réellement jumeau.
 * `accroche`
 * disparaît du rendu ET du nom accessible dans cet état précis (aucun
 * équivalent côté `ActiveSessionCard`, qui n'en a jamais eu) — reste affichée
 * pour les trois autres états (`bloque`/`pret`/`enCours`), signature
 * inchangée. Aucun token nouveau : le fond de la pilule réemploie
 * `--color-pill-on-primary`, vérifié à 4,86:1 composé sur `--color-secondary`
 * avec `--color-text-on-secondary` (`tokens.garde.test.ts`).
 *
 * Second gabarit `compact` (it16, .claude/raffinage/chronometre-it16.plan.md
 * §3.2, désaccord D1) : le bouton Démarrer vit désormais DANS le formulaire de
 * création, toujours affiché, sous les raccourcis — il n'occupe plus la hauteur
 * libre de l'écran. Une ligne unique (icône + libellé), géométrie identique à
 * `SecondaryRowButton`, `accroche` ni rendue ni composée, branche riche
 * `autreActif` jamais empruntée. Extension STRICTEMENT additive : `gabarit` a
 * pour défaut `'plein'`, aucun appelant existant ne change et le rendu plein ne
 * bouge pas. `etat`/`tone` gardent leur sémantique dans les deux gabarits —
 * `bloque` atténué + `aria-disabled`, `enCours` + `aria-busy` (KR-009), jamais
 * `disabled` natif. Aucun token neuf.
 */

export type EtatHeroEmptyAction = 'bloque' | 'pret' | 'enCours' | 'autreActif'
export type ToneHeroEmptyAction = 'primary' | 'gold-active'
export type IconeHeroEmptyAction = 'play' | 'stop'
export type GabaritHeroEmptyAction = 'plein' | 'compact'

export type ProprietesHeroEmptyAction = {
	/**
	 * Optionnelle depuis it16. Absente : le nom accessible est le `libelle`
	 * seul, jamais une phrase composée. Jamais rendue ni composée en gabarit
	 * `compact`, quelle que soit sa valeur.
	 */
	readonly accroche?: string
	readonly libelle: string
	readonly etat: EtatHeroEmptyAction
	readonly tone: ToneHeroEmptyAction
	readonly icone: IconeHeroEmptyAction
	/** Défaut `'plein'` — le gabarit historique, inchangé. */
	readonly gabarit?: GabaritHeroEmptyAction
	/** Appelé SEULEMENT si `etat === 'pret'` ou `etat === 'autreActif'`. */
	readonly onDemarrer: () => void
}

// Textes du gabarit `autreActif` (retour utilisateur 2026-08-18, contrat de
// design : design_contract.textes_exacts.nom_autre/libelle_etat_autre) —
// jamais des props : figés au même titre que le triplet visuel qu'ils
// nomment, aucun appelant n'a de raison d'en connaître un autre.
// `LIBELLE_ETAT_AUTRE` n'est PAS `LIBELLES_ETAT.enCours` (brain/regles.ts) :
// `autreActif` n'est pas un `EtatCarteSeance`, le brancher sur ce registre
// couplerait la carte de séance et le chronomètre Autre pour un seul mot en
// commun (voir brain/regles.ts, doctrine « deux axes, jamais un couplage »).
const NOM_AUTRE = 'Autre'
const LIBELLE_ETAT_AUTRE = 'En cours'

/**
 * Nom accessible du gabarit `plein` : `bloque` compose une phrase ponctuée
 * complète, `pret`/`enCours` composent un intitulé d'action, jamais ponctué
 * comme une phrase. Le libellé visible (span texte) reste affiché sans cette
 * ponctuation ; seul le nom accessible la porte.
 *
 * `autreActif` (it10, retour utilisateur 2026-08-18) compose comme
 * `ActiveSessionCard.nomAccessible` (« Pause · vache, en cours ») plutôt que
 * comme les trois autres états : `accroche` ne fait plus partie du rendu de
 * cet état, elle ne fait donc plus partie de son nom accessible non plus. Sa
 * composition est donc testée AVANT le repli sur le libellé seul : elle n'a
 * jamais lu `accroche`, retirer la prop chez son appelant ne doit rien changer
 * à son nom (la valeur y est morte, elle le reste).
 *
 * Deux replis sur le `libelle` SEUL (it16, plan §3.2/§5) : le gabarit
 * `compact`, qui ne compose jamais de phrase, et l'absence d'`accroche` —
 * seule la composition `accroche + libelle` disparaît alors, jamais le libellé.
 */
function nomAccessible(
	accroche: string | undefined,
	libelle: string,
	etat: EtatHeroEmptyAction,
	gabarit: GabaritHeroEmptyAction,
): string {
	if (gabarit === 'compact') {
		return libelle
	}
	if (etat === 'autreActif') {
		return `${libelle} · ${NOM_AUTRE}, en cours`
	}
	if (accroche === undefined) {
		return libelle
	}
	if (etat === 'bloque') {
		return `${accroche} ${libelle}.`
	}
	return `${accroche} ${libelle}`
}

function IconeAplat({ icone }: { readonly icone: IconeHeroEmptyAction }) {
	return (
		<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
			{icone === 'stop' ? (
				<rect x="5" y="5" width="14" height="14" rx="3" />
			) : (
				<path d="M6 3l14 9-14 9z" />
			)}
		</svg>
	)
}

export function HeroEmptyAction({
	accroche,
	libelle,
	etat,
	tone,
	icone,
	gabarit = 'plein',
	onDemarrer,
}: ProprietesHeroEmptyAction) {
	const inerte = etat === 'bloque' || etat === 'enCours'
	const enCours = etat === 'enCours'
	const compact = gabarit === 'compact'

	function handleClick(): void {
		if (etat === 'pret' || etat === 'autreActif') {
			onDemarrer()
		}
	}

	// `bloque` reste toujours atténué quel que soit `tone` ; les trois états
	// actifs (`pret`/`enCours`/`autreActif`) suivent `tone`. Classes filtrées
	// avant composition (`noUncheckedIndexedAccess`) — même traitement que
	// `ReferenceField.tsx`.
	const classeFond =
		etat === 'bloque'
			? styles.aplatVide
			: tone === 'gold-active'
				? styles.aplatGoldActive
				: styles.aplatActif
	const classe = [styles.aplat, classeFond, compact ? styles.aplatCompact : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')
	const classeLigneLabel = [styles.ligneLabel, compact ? styles.ligneLabelCompact : undefined]
		.filter((valeur): valeur is string => Boolean(valeur))
		.join(' ')

	// Le gabarit `compact` ne rend jamais d'accroche, quelle que soit la valeur
	// reçue (plan §3.2, « jamais d'accroche ») : un appelant qui la passerait
	// encore obtient quand même la ligne unique, jamais une accroche orpheline.
	const accrocheRendue = compact ? undefined : accroche

	return (
		<button
			type="button"
			className={classe}
			aria-label={nomAccessible(accroche, libelle, etat, gabarit)}
			aria-disabled={inerte ? true : undefined}
			aria-busy={enCours ? true : undefined}
			onClick={handleClick}
		>
			{etat === 'autreActif' && !compact ? (
				<>
					<span className={styles.ligneHaut}>
						<span className={styles.ligneEtat}>
							<span className={styles.pastille} aria-hidden="true" />
							<span>{LIBELLE_ETAT_AUTRE}</span>
						</span>
						<span className={styles.pilule}>
							<IconeAplat icone={icone} />
							<span className={styles.libellePilule}>{libelle}</span>
						</span>
					</span>
					<span className={styles.nomAutre}>{NOM_AUTRE}</span>
				</>
			) : (
				<>
					{accrocheRendue !== undefined ? (
						<span className={styles.accroche}>{accrocheRendue}</span>
					) : null}
					<span className={classeLigneLabel}>
						<IconeAplat icone={icone} />
						<span>{libelle}</span>
					</span>
				</>
			)}
		</button>
	)
}
