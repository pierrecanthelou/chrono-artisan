import type { Modele } from '../../../brain/ModeleService'
import { texteMontant } from '../utils/texteMontant'

import styles from './LigneCatalogue.module.css'

/**
 * Ligne de la liste Catalogue (CA-CAT-2) — contrat de design
 * `catalogue-it1.plan.md` §3 : `min-height:56px` (`--size-row-min`), nom
 * tronqué à gauche (Jost, `white-space:nowrap;overflow:hidden;text-overflow:
 * ellipsis`), prix à droite (`--font-heading` 600, `tabular-nums`),
 * toujours suffixé « € », deux décimales virgule française, espace insécable
 * avant le suffixe (même convention que `ESPACE_INSECABLE` de
 * `cloture/components/FormulaireSeance.tsx`).
 *
 * Formatage partagé avec `FicheModele` depuis l'itération 3 — extrait dans
 * `catalogue/utils/texteMontant.ts` (feature-local, pas `brain/utils/` : deux
 * consommateurs de la même feature, promouvoir serait la dette inverse). Ce
 * n'est pas `formaterMontantSaisi` (l'inverse d'une saisie), c'est une
 * convention de RENDU comme `num(x,2)` du bandeau de taux de `cloture`.
 *
 * **Le bouton Démarrer de la ligne a été RETIRÉ le 2026-08-22**, sur
 * arbitrage de l'utilisatrice : démarrer une séance depuis une ligne de liste
 * ne lui convient pas. Le geste reste disponible depuis la FICHE du modèle
 * (`EcranModele`), qui est la voie qu'elle garde. CA-CAT-8 est amendé en
 * conséquence dans le document de critères ; une sentinelle NÉGATIVE dans
 * `LigneCatalogue.test.tsx` empêche le bouton de revenir sans décision.
 *
 * **Retrait minimal, nettoyage REPORTÉ et assumé** : seul le rendu est
 * supprimé. La prop `onDemarrer`, le `useDemarrageModele` d'`EcranCatalogue`
 * et la classe `.boutonDemarrer` restent en place, inertes — les défaire
 * traverse trois fichiers et leurs tests. Détail et périmètre du nettoyage :
 * `open_questions` de `catalogue/specification.json`.
 *
 * Reste d'it8 encore vrai : la racine est un `<div>` et non un `<button>`,
 * parce qu'elle contenait alors deux boutons frères. Avec un seul bouton
 * restant, elle pourrait redevenir un `<button>` — c'est précisément le
 * nettoyage reporté, pas un oubli.
 *
 * Historique — jusqu'à it3, `disabled` était une exception délibérée à la
 * convention « aria-disabled, jamais disabled natif » du reste du produit
 * (KR-017 et consorts) : cette ligne n'avait alors RIEN à communiquer ni à
 * raconter, aucune action n'existait pour elle dans aucune modalité tant
 * qu'aucun `onOuvrir` n'était câblé. `onOuvrir` change ce fait : `disabled`
 * n'a plus de raison d'être.
 */

export type ProprietesLigneCatalogue = {
	readonly modele: Modele
	/**
	 * Ouvre la fiche de ce modèle (CA-CAT-5) — appelée avec l'id du modèle,
	 * jamais un callback pré-lié par ligne : `EcranCatalogue` transmet le même
	 * `onOuvrir` à toutes les lignes, le modèle visé s'y lit en paramètre (même
	 * patron que `LigneSeance.onOuvrir`, `production`). **Requise**, pas
	 * optionnelle : un défaut no-op ferait d'un câblage oublié une ligne
	 * cliquable qui ne fait rien, silencieusement.
	 */
	readonly onOuvrir: (idModele: string) => void
	/**
	 * **INERTE depuis le 2026-08-22 — plus aucun rendu ne l'appelle.** Le
	 * bouton Démarrer de la LIGNE a été retiré sur arbitrage de l'utilisatrice
	 * (CA-CAT-8 amendé) ; le geste de la FICHE, lui, reste. La prop et son
	 * câblage sont conservés volontairement : les défaire touche
	 * `EcranCatalogue`, `useDemarrageModele` et leurs tests, et ce nettoyage a
	 * été explicitement REPORTÉ — voir `open_questions` de la spec `catalogue`.
	 * Ne la recâble pas sans rouvrir l'arbitrage.
	 */
	readonly onDemarrer: (libelle: string) => void
}

export function LigneCatalogue({ modele, onOuvrir }: ProprietesLigneCatalogue) {
	return (
		<div className={styles.ligne}>
			<button
				type="button"
				className={styles.boutonOuvrir}
				onClick={() => onOuvrir(modele.id)}
			>
				<span className={styles.nom}>{modele.libelle}</span>
				<span className={styles.prix}>{texteMontant(modele.prixUnitaire)}</span>
			</button>
		</div>
	)
}
