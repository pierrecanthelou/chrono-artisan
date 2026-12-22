import { ChampMontant } from '../../../brain/components'
import { CoquilleEcran } from '../../../brain/components/CoquilleEcran'
import { useSmicReference } from '../../../brain/hooks/useSmicReference'
import type { ReglagesService } from '../../../brain/ReglagesService'
import type { EcranCourant } from '../../../brain/Router'
import { useSaisieSmic } from '../hooks/useSaisieSmic'

import styles from './EcranReglages.module.css'

/**
 * Écran « Réglages » (push, `src/routes.ts`) — un seul bloc, « SMIC horaire de
 * référence » (CA-SET-1, CA-SET-3). Le bloc « Sauvegarde » du même écran
 * canonique appartient à la feature `sauvegarde` (9) et n'est pas porté ici
 * (reglages-it1.plan.md §2/§3) : l'écran reste visiblement dépeuplé, assumé.
 *
 * `EcranReglages` est la PORTE : `useSmicReference` rend `null` tant que la
 * lecture n'a pas résolu — motif `EcranCloture.tsx` l.124-131, un seul retour
 * anticipé. Le corps (`CorpsReglages`, colocalisé, NON exporté) n'est monté
 * qu'une fois la valeur résolue : `useSaisieSmic` a besoin d'un `number` pour
 * son initialiseur paresseux, et on n'appelle pas un hook après un retour
 * anticipé — ce dédoublement de la coquille est donc structurel, pas une
 * invention (plan §5 lot 2).
 *
 * Une différence avec ce précédent, relevée en revue de PR : chez
 * `EcranCloture` les deux branches rendent la coquille depuis le MÊME
 * composant, donc React réutilise le nœud ; ici la seconde est rendue par
 * `CorpsReglages`, donc le type de l'élément racine change et la coquille de
 * chargement est démontée puis remontée à la résolution. Sans conséquence —
 * `CoquilleEcran` est sans état, sans animation et ne gère aucun focus — mais
 * la nuance compte le jour où l'un des trois deviendrait faux.
 *
 * Sortie d'écran : `handleSortir` attend la résolution de tout commit en vol
 * (`attendreCommit`, ne rejette jamais) avant `onSortir` — règle transverse
 * CLAUDE.md « naviguer après résolution de la persistance ». Le blur du champ
 * part avant le clic sur la flèche (`mousedown → focusout → click`), donc le
 * commit est déjà en vol quand `handleSortir` s'exécute.
 */

export type ProprietesEcranReglages = {
	readonly ecran: EcranCourant
	readonly reglagesService: ReglagesService
	readonly onSortir: () => void
}

const LIBELLE_CHAMP_SMIC = 'SMIC horaire de référence'
const SUFFIXE_SMIC = '€/h'
const TEXTE_EXPLICATIF =
	'Seuil de comparaison de la rentabilité. Au-dessus : lime moss. En dessous : orange flamme.'
const ID_CHAMP_SMIC = 'reglages-smic-reference'

export function EcranReglages({ ecran, reglagesService, onSortir }: ProprietesEcranReglages) {
	const smicRefEurParHeure = useSmicReference(reglagesService)

	if (smicRefEurParHeure === null) {
		// Fenêtre transitoire, pas un état vide au sens de CLAUDE.md (contrat de
		// design §3). `onSortir` reste câblé : l’artisane peut quitter pendant la
		// lecture. Aucun repli `?? 9.4` : ce serait décider le défaut à un second
		// endroit, en plus de `smicUtilisable`.
		return (
			<CoquilleEcran ecran={ecran} onSortir={onSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	return (
		<CorpsReglages
			ecran={ecran}
			reglagesService={reglagesService}
			smicInitialEurParHeure={smicRefEurParHeure}
			onSortir={onSortir}
		/>
	)
}

function CorpsReglages({
	ecran,
	reglagesService,
	smicInitialEurParHeure,
	onSortir,
}: {
	readonly ecran: EcranCourant
	readonly reglagesService: ReglagesService
	readonly smicInitialEurParHeure: number
	readonly onSortir: () => void
}) {
	const { saisie, messageErreur, onChangerSaisie, handleValider, attendreCommit } = useSaisieSmic(
		reglagesService,
		smicInitialEurParHeure,
	)

	function handleSortir(): void {
		void attendreCommit().then(onSortir)
	}

	return (
		<CoquilleEcran ecran={ecran} onSortir={handleSortir}>
			<div className={styles.corps}>
				<label htmlFor={ID_CHAMP_SMIC} className={styles.intertitre}>
					{LIBELLE_CHAMP_SMIC}
				</label>
				<div className={styles.blocValeur}>
					<ChampMontant
						id={ID_CHAMP_SMIC}
						suffixe={SUFFIXE_SMIC}
						value={saisie}
						onChange={onChangerSaisie}
						placeholder=""
						messageErreur={messageErreur}
						onValiderEntree={handleValider}
						onValiderSortieChamp={handleValider}
					/>
					<p className={styles.texteExplicatif}>{TEXTE_EXPLICATIF}</p>
				</div>
			</div>
		</CoquilleEcran>
	)
}
