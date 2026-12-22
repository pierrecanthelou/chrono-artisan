import { useCallback, useEffect, useRef, useState } from 'react'

import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { useRafraichirAuRetour } from '../../../brain/hooks/useRafraichirAuRetour'
import type { Modele, ModeleService } from '../../../brain/ModeleService'
import type { EcranCourant } from '../../../brain/Router'
import type { SeanceService } from '../../../brain/SeanceService'
import { useDemarrageModele } from '../hooks/useDemarrageModele'

import { BoutonAjouterModele } from './BoutonAjouterModele'
import styles from './EcranCatalogue.module.css'
import { LigneCatalogue } from './LigneCatalogue'

/**
 * Écran Catalogue (CA-CAT-1, CA-CAT-2, CA-CAT-7) — liste des modèles, la
 * dernière mise à jour de prix en tête. Contrat de design
 * `.claude/raffinage/catalogue-it1.plan.md` §3.
 *
 * `CoquilleEcran` presentation `'push'` (`src/routes.ts`) : `onSortir` reçu
 * tel quel de `App.tsx` (`router.retour`). `finEnTete` = `BoutonAjouterModele`
 * (CA-CAT-2), rendu sur les deux branches non-chargement (liste et état
 * vide), jamais pendant la porte de chargement — même patron que
 * `EcranProduction`.
 *
 * Deux états après chargement : liste vide → texte d'invite unique
 * (CA-CAT-1), aucune ligne, aucune donnée d'exemple ; liste non vide → `<ul>`
 * défilante de `LigneCatalogue`, **déjà** dans l'ordre rendu par
 * `ModeleService.lister()` (prixMajLe décroissant, `brain/utils/
 * ordreModeles.ts`) — jamais un re-tri côté écran.
 *
 * Chargement et rafraîchissement inlinés ici (pas de hook séparé — hors
 * liste du lot 2) : même patron que `useListeSeances`
 * (`features/production/hooks/`) — porte de chargement au montage,
 * `useRafraichirAuRetour(auSommet, charger)` (KR-026) au retour depuis la
 * modale « Modèle d'objet » gardée montée par-dessus (`App.tsx` ne démonte
 * plus un écran quand il en pousse un autre). État dérivé calculé en ligne à
 * chaque rendu, jamais un `useEffect` de dérivation — seul le chargement
 * initial et le rafraîchissement au retour sont des effets légitimes
 * (souscription à un système externe : la persistance).
 *
 * **Itération 8** (`catalogue-it8.plan.md` §3/§5, CA-CAT-8, KR-041) : UNE
 * seule instance de `useDemarrageModele` est montée ICI, EN TÊTE du
 * composant, AVANT le retour anticipé de la porte de chargement (règle des
 * hooks) — jamais dans `LigneCatalogue`, qui monterait alors un verrou par
 * ligne et rouvrirait KR-041 (deux lignes tapées coup sur coup créeraient
 * deux séances).
 *
 * **2026-08-22 — ce hook est devenu INERTE.** Le bouton Démarrer de la LIGNE
 * a été retiré sur arbitrage de l'utilisatrice ; `LigneCatalogue` ne lit plus
 * `onDemarrer`, donc **aucune ligne ne peut plus déclencher ce verrou**, et
 * `onDemarree` n'est plus jamais appelé depuis cet écran. Le geste reste sur
 * la FICHE (`EcranModele`), qui monte sa propre instance. Le hook, sa prop et
 * `onDemarree` sont conservés volontairement : leur retrait traverse trois
 * fichiers et leurs tests, et ce nettoyage est REPORTÉ — périmètre exact dans
 * `open_questions` de `catalogue/specification.json`.
 *
 * **Le piège, à lire avant de nettoyer** : ce hook porte le verrou de KR-041.
 * Le retirer n'est sans danger QUE parce qu'aucune ligne ne peut plus
 * démarrer. Toute surface de liste qui redemanderait un démarrage doit le
 * faire revenir AVEC — une instance en tête d'écran, jamais une par ligne.
 */

const TEXTE_ETAT_VIDE =
	"Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste."

export type ProprietesEcranCatalogue = {
	readonly ecran: EcranCourant
	readonly modeleService: ModeleService
	/**
	 * Itération 8 (`catalogue-it8.plan.md` §5 lot 1, KR-041) — consommé
	 * uniquement par `useDemarrageModele`. **Requis**, même motif que les
	 * autres services injectés du produit.
	 */
	readonly seanceService: SeanceService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Ouvre l'écran « Modèle d'objet » (modale) — câblée sur le bouton « + »
	 * de l'en-tête (CA-CAT-2). **Requise**, pas optionnelle, même motif que les
	 * autres callbacks de navigation du produit : un défaut no-op ferait d'un
	 * câblage oublié un bouton qui ne fait rien, silencieusement.
	 */
	readonly onOuvrirCreation: () => void
	/**
	 * Ouvre la fiche d'un modèle existant (CA-CAT-5, catalogue-it3.plan.md
	 * §3/§5 lot 2) — câblée sur `LigneCatalogue.onOuvrir`, transmise telle
	 * quelle à toutes les lignes. **Requise**, même motif que les autres
	 * callbacks de navigation du produit.
	 */
	readonly onOuvrirModele: (idModele: string) => void
	/**
	 * Itération 8 (`catalogue-it8.plan.md` §5 lot 1, KR-042) — appelé après
	 * résolution de `SeanceService.creerEtDemarrer` (jamais sur rejet,
	 * KR-024), via `useDemarrageModele`. **Requis**, même motif que les
	 * autres callbacks de navigation du produit.
	 *
	 * **INERTE depuis le 2026-08-22** : cet écran ne démarre plus rien (voir
	 * l'en-tête du fichier). Conservé avec le hook, nettoyage reporté.
	 */
	readonly onDemarree: () => void
	/**
	 * `true` quand cet écran est le **sommet** de la pile de navigation ;
	 * `false` quand il reste monté, masqué, sous « Modèle d'objet » poussé
	 * par-dessus (KR-026). Déclenche le rafraîchissement de la liste au retour
	 * — un modèle créé depuis la modale doit apparaître sans que cet écran
	 * n'ait été démonté puis remonté. **Requise**, pas optionnelle : un défaut
	 * à `true` ferait passer un câblage oublié pour un écran toujours au
	 * sommet, et une création resterait invisible, silencieusement.
	 */
	readonly auSommet: boolean
}

export function EcranCatalogue({
	ecran,
	modeleService,
	seanceService,
	onSortir,
	onOuvrirCreation,
	onOuvrirModele,
	onDemarree,
	auSommet,
}: ProprietesEcranCatalogue) {
	const [chargement, setChargement] = useState(true)
	const [modeles, setModeles] = useState<readonly Modele[]>([])
	const monteRef = useRef(false)
	// UNE seule instance pour toute la liste (KR-041, plan §5 lot 1) — EN TÊTE
	// du composant, AVANT le retour anticipé ci-dessous (règle des hooks).
	// INERTE depuis le 2026-08-22 : plus aucune ligne ne l'appelle. Conservé,
	// nettoyage reporté — voir l'en-tête du fichier pour le piège KR-041.
	const demarrer = useDemarrageModele(seanceService, onDemarree)

	const charger = useCallback(async (): Promise<void> => {
		const liste = await modeleService.lister()
		if (!monteRef.current) {
			return
		}
		setModeles(liste)
		setChargement(false)
	}, [modeleService])

	useEffect(() => {
		monteRef.current = true
		// `.catch()` — sans lui, un rejet de `lister()` laisserait `chargement`
		// bloqué à `true` pour de bon. Retombe sur une liste vide plutôt que de
		// propager : l'écran sait déjà se dégrader vers l'état vide.
		void charger().catch(() => {
			if (!monteRef.current) {
				return
			}
			setChargement(false)
		})
		return () => {
			monteRef.current = false
		}
	}, [charger])

	useRafraichirAuRetour(auSommet, charger)

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	const boutonAjouter = <BoutonAjouterModele onDeclencher={onOuvrirCreation} />

	const corps =
		modeles.length === 0 ? (
			<p className={styles.etatVide}>{TEXTE_ETAT_VIDE}</p>
		) : (
			<ul className={styles.liste}>
				{modeles.map((modele) => (
					<li key={modele.id} className={styles.element}>
						<LigneCatalogue
							modele={modele}
							onOuvrir={onOuvrirModele}
							onDemarrer={demarrer}
						/>
					</li>
				))}
			</ul>
		)

	return (
		<CoquilleEcran ecran={ecran} onSortir={onSortir} finEnTete={boutonAjouter}>
			{corps}
		</CoquilleEcran>
	)
}
