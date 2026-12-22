import { useRef } from 'react'

import type { SeanceService } from '../../../brain/SeanceService'

/**
 * Verrou de démarrage depuis une fiche de modèle du Catalogue (itération 7,
 * `.claude/raffinage/catalogue-it7.plan.md` §5 lot 2, KR-041) — même patron
 * que `BlocReprendreSeance.tsx` l.77-99 (`cloture`), recopié et non réinventé
 * (KR-009) : `useRef<boolean>` posé AVANT l'`await`, relâché dans le
 * `finally`, `.catch()` vide sur le déclencheur pour ne jamais laisser
 * remonter une rejection non gérée.
 *
 * Le LIBELLÉ est un paramètre de la FONCTION RENDUE, pas du hook — décision
 * porteuse d'it8 (plan §5 lot 2) : `EcranCatalogue` y montera une seule
 * instance de ce hook au-dessus de la liste et passera la MÊME fonction à
 * chaque ligne, pour un seul verrou couvrant toute la liste. Si le libellé
 * était un paramètre DU HOOK, chaque ligne monterait sa propre instance — un
 * verrou par ligne — et deux lignes tapées coup sur coup créeraient deux
 * séances au lieu d'une.
 *
 * Aucun état React rendu ici (pas de `enCours`) : `onDemarree` fait suite à
 * `Router.presenter`, qui démonte cette couche juste après — un `setState`
 * posé dans le `finally` tomberait sur un composant déjà démonté.
 *
 * Aucune lecture d'horloge : `seanceService` porte déjà l'instant injecté
 * (CLAUDE.md § Cross-cutting engineering rules).
 */
export function useDemarrageModele(
	seanceService: SeanceService,
	onDemarree: () => void,
): (libelle: string) => void {
	const demarrageEnCoursRef = useRef(false)

	async function demarrer(libelle: string): Promise<void> {
		if (demarrageEnCoursRef.current) {
			return
		}
		demarrageEnCoursRef.current = true
		try {
			await seanceService.creerEtDemarrer(libelle)
			// Navigation après résolution de la persistance (CLAUDE.md) — jamais sur
			// rejet (KR-024) : sur rejet l’artisane reste sur la fiche.
			onDemarree()
		} finally {
			demarrageEnCoursRef.current = false
		}
	}

	return function handleDemarrer(libelle: string): void {
		demarrer(libelle).catch(() => {
			// Écriture atomique (`SeanceService.creerEtDemarrer`) : un rejet ne laisse
			// rien à moitié posé. Aucun état d'erreur dédié (même arbitrage que
			// BlocReprendreSeance.handleReprendre) ; le `.catch()` évite une
			// rejection non gérée.
		})
	}
}
