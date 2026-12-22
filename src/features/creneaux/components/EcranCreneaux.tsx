import { useEffect, useRef, useState } from 'react'

import { LigneBalayable } from '../../../brain/components'
import { CoquilleEcran, focaliserSortieAccessible } from '../../../brain/components/CoquilleEcran'
import type { Creneau, CreneauService } from '../../../brain/CreneauService'
import { useRafraichirAuRetour } from '../../../brain/hooks/useRafraichirAuRetour'
import type { EcranCourant } from '../../../brain/Router'
import { useListeCreneaux } from '../hooks/useListeCreneaux'
import { LIBELLE_BALAYAGE_SUPPRIMER } from '../utils/textesCreneau'

import { BoutonCreerCreneau } from './BoutonCreerCreneau'
import { DialogueSuppressionCreneau } from './DialogueSuppressionCreneau'
import styles from './EcranCreneaux.module.css'
import { EtatVideCreneaux } from './EtatVideCreneaux'
import { LigneCreneau } from './LigneCreneau'

/**
 * Écran « Marchés / Boutiques » (CA-LST-1, CA-LST-2, CA-LST-5, CA-LST-6) —
 * liste des créneaux de vente, la plus récemment créée en tête
 * (KR-049/CA-FRM-6). Contrat de design
 * `.claude/raffinage/creneaux-it1.plan.md` §3.A/§3.D/§3.F, étendu
 * `.claude/raffinage/creneaux-it2.plan.md` §3.D/§5 lot 2 (CA-LST-2, la ligne
 * s'ouvre) et `.claude/raffinage/creneaux-it3.plan.md` §5 lot 2 (CA-LST-3,
 * CA-LST-4, balayage et suppression).
 *
 * `useRafraichirAuRetour(auSommet, rafraichir)` (KR-053, patron qui a fermé
 * KR-028) : le formulaire de création/édition n'est jamais démonté sous cette
 * liste (`App.tsx` empile sans démonter) — une entrée créée, corrigée ou
 * supprimée n'apparaîtrait pas à jour sans ce rafraîchissement.
 *
 * **Balayage et suppression** (KR-039, BUG-070, calque d'`EcranProduction.tsx`
 * -- mécanique imposée au plan § 5 lot 2) : `idLigneRevelee` est l'UNIQUE état
 * de révélation, partagé par toutes les lignes -- en révéler une écrase la
 * valeur, donc toute AUTRE ligne repasse `revele=false` d'elle-même (« une
 * seule ligne ouverte à la fois » découle de cet état unique, jamais d'une
 * garde explicite). `idRevele` est une vue DÉRIVÉE, calculée EN LIGNE à chaque
 * rendu (jamais un `useEffect`) : elle ne vaut que tant que sa ligne existe
 * encore dans `creneaux`, sans quoi une révélation portant sur un créneau déjà
 * supprimé avalerait indéfiniment le geste retour (CA-LST-4) -- même défaut que
 * celui fermé par `EcranProduction` en it4.
 *
 * `handleSortir` referme une ligne révélée au lieu de naviguer (CA-LST-4) : un
 * second déclenchement, une fois refermée, navigue normalement.
 *
 * `creneauASupprimer` porte le créneau visé par le dialogue de confirmation --
 * `null` quand aucun n'est en attente. `DialogueSuppressionCreneau` reste monté
 * en permanence (patron `DialogueConfirmation` : l'ouverture appartient à
 * l'appelant), ses props retombent sur des valeurs vides quand `ouvert` est
 * `false`, jamais lues par l'utilisatrice.
 *
 * **Ordre exact après résolution de `creneauService.supprimer`** (parade
 * KR-039 nº 2, plan § 5) : 1) fermeture du dialogue (`handleCreneauSupprime`),
 * 2) `idLigneRevelee = null`, 3) `rafraichir()`, 4)
 * `focaliserSortieAccessible(ecran.presentation)` SEULEMENT si le focus est
 * tombé sur `<body>`. Le pas 4 vit dans un `useEffect` réagissant à `creneaux`
 * -- et non dans la continuation directe de `rafraichir()` -- car c'est le
 * SEUL point où React garantit que le commit qui retire la ligne (et donc son
 * bouton « Suppr. » qui a déclenché le dialogue, où Radix restitue son focus)
 * a bien eu lieu : un contrôle de focus posé juste après un `await` sur une
 * promesse résolue manuellement (comme le fait le test « focus », § 7) peut
 * s'exécuter avant que React n'ait commité le retrait de la ligne -- exactement
 * le défaut que ce `useEffect` ferme, calque littéral de
 * `EcranProduction.handleSeanceSupprimee` / son effet associé.
 *
 * `LigneCreneau` reste `children` de `LigneBalayable` (`brain/components`),
 * inchangée -- seul le geste et le rendu du bouton révélé lui sont ajoutés par
 * enveloppe.
 *
 * Aucun `enTeteTitre` (contrat de design §3.A) : `ecran.titre` (« Marchés /
 * Boutiques », `src/routes.ts`) suffit, contrairement au formulaire qui pose
 * le sien dès it1.
 */

export type ProprietesEcranCreneaux = {
	readonly ecran: EcranCourant
	readonly creneauService: CreneauService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Ouvre le formulaire de création — câblée à la fois sur le « + » de
	 * l'en-tête (CA-LST-5) et sur le CTA de l'état vide (CA-LST-6), un seul
	 * chemin pour les deux affordances. **Requise**, pas optionnelle : un
	 * défaut no-op ferait d'un câblage oublié un bouton qui ne fait rien,
	 * silencieusement.
	 */
	readonly onCreerCreneau: () => void
	/**
	 * Ouvre un créneau existant en édition (itération 2, CA-LST-2) — transmise
	 * telle quelle à `LigneCreneau.onOuvrir`. **Requise**, pas optionnelle,
	 * même motif que `onCreerCreneau` : un défaut no-op ferait d'une ligne qui
	 * ne s'ouvre pas un bug silencieux.
	 */
	readonly onOuvrirCreneau: (idCreneau: string) => void
	/**
	 * `true` quand cet écran est le sommet de la pile de navigation — pilote le
	 * rafraîchissement au retour (KR-053). **Requise**, jamais optionnelle : un
	 * défaut à `true` ferait passer un câblage oublié pour un écran correct,
	 * silencieusement.
	 */
	readonly auSommet: boolean
}

export function EcranCreneaux({
	ecran,
	creneauService,
	onSortir,
	onCreerCreneau,
	onOuvrirCreneau,
	auSommet,
}: ProprietesEcranCreneaux) {
	const { chargement, creneaux, rafraichir } = useListeCreneaux(creneauService)
	useRafraichirAuRetour(auSommet, rafraichir)

	// Balayage (CA-LST-3, CA-LST-4) : id de la seule ligne révélée, ou `null`. Un
	// état, pas une dérivée -- c'est l'appelant qui possède la révélation
	// (`brain/components/LigneBalayable` est entièrement contrôlé).
	const [idLigneRevelee, setIdLigneRevelee] = useState<string | null>(null)
	// Créneau visé par le dialogue de suppression, ou `null` quand aucun n'est
	// en attente -- `DialogueSuppressionCreneau` reste monté, `ouvert` en dérive.
	const [creneauASupprimer, setCreneauASupprimer] = useState<Creneau | null>(null)
	// Id du dernier créneau supprimé, en attente que `creneaux` la retire -- voir
	// l'effet de restitution de focus plus bas.
	const idCreneauSupprimeRef = useRef<string | null>(null)

	// Vue dérivée d'`idLigneRevelee`, calculée EN LIGNE (jamais un `useEffect`,
	// parade KR-039 nº 1) : une révélation ne vaut que tant que sa ligne existe
	// encore dans `creneaux`.
	const idRevele = creneaux.some((creneau) => creneau.id === idLigneRevelee)
		? idLigneRevelee
		: null

	// Restitution de focus après suppression (parade KR-039 nº 2, plan § 5) : la
	// ligne visée disparaît de `creneaux` une fois `rafraichir()` résolu,
	// potentiellement après que Radix a déjà rendu le focus au bouton « Suppr. »
	// qui a ouvert le dialogue (`DialogueConfirmation.handleCloseAutoFocus`) --
	// ce bouton se démonte alors avec le focus dessus, et le navigateur le fait
	// retomber sur `<body>`. Jamais posé DANS `handleCreneauSupprime` : c'est
	// CE rendu, déclenché par le commit qui retire la ligne, qui garantit que le
	// retrait a bien eu lieu -- un contrôle synchrone juste après un `await` ne
	// le garantit pas (voir la doc en tête de fichier).
	useEffect(() => {
		const idCible = idCreneauSupprimeRef.current
		if (idCible === null || creneaux.some((creneau) => creneau.id === idCible)) {
			return
		}
		idCreneauSupprimeRef.current = null
		if (document.activeElement === document.body) {
			focaliserSortieAccessible(ecran.presentation)
		}
	}, [creneaux, ecran.presentation])

	function handleSortir(): void {
		if (idRevele !== null) {
			// Geste retour intercepté (CA-LST-4) : referme la révélation au lieu de
			// naviguer. Un second déclenchement, une fois refermée, retrouve
			// `idRevele === null` et navigue normalement.
			setIdLigneRevelee(null)
			return
		}
		onSortir()
	}

	function handleDemanderSuppression(creneau: Creneau): void {
		setCreneauASupprimer(creneau)
	}

	function handleFermerSuppression(): void {
		setCreneauASupprimer(null)
	}

	function handleCreneauSupprime(): void {
		idCreneauSupprimeRef.current = creneauASupprimer?.id ?? null
		setCreneauASupprimer(null)
		setIdLigneRevelee(null)
		// Rejet ignoré, même patron que `useRafraichirAuRetour` : une lecture
		// ratée laisse la liste affichée telle quelle plutôt que de casser
		// l'écran.
		void rafraichir().catch(() => {})
	}

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={handleSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	// Un seul élément JSX, une seule instance -- partagée par les deux branches
	// ci-dessous plutôt que recopiée (même patron que `boutonCreerCreneau` dans
	// `EcranProduction`).
	const boutonCreerCreneau = <BoutonCreerCreneau onDeclencher={onCreerCreneau} />

	const corps =
		creneaux.length === 0 ? (
			<EtatVideCreneaux onCreerCreneau={onCreerCreneau} />
		) : (
			<ul className={styles.liste}>
				{creneaux.map((creneau) => (
					<li key={creneau.id} className={styles.element}>
						<LigneBalayable
							revele={idRevele === creneau.id}
							onRevelerChange={(revele) =>
								setIdLigneRevelee(revele ? creneau.id : null)
							}
							libelleAction={LIBELLE_BALAYAGE_SUPPRIMER}
							onDeclencherAction={() => handleDemanderSuppression(creneau)}
						>
							<LigneCreneau creneau={creneau} onOuvrir={onOuvrirCreneau} />
						</LigneBalayable>
					</li>
				))}
			</ul>
		)

	return (
		<CoquilleEcran ecran={ecran} onSortir={handleSortir} finEnTete={boutonCreerCreneau}>
			{corps}
			<DialogueSuppressionCreneau
				creneau={creneauASupprimer}
				ouvert={creneauASupprimer !== null}
				creneauService={creneauService}
				onFermer={handleFermerSuppression}
				onSupprime={handleCreneauSupprime}
			/>
		</CoquilleEcran>
	)
}
