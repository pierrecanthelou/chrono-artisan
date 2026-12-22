import styles from './PaireBoutonsPas.module.css'

/**
 * Paire de boutons −/+ partagée — extraite d'`AjusteurPas` (itération 3,
 * cloture-it3.plan.md §3.C) pour corriger un défaut de données (KR-022) :
 * `AjusteurPas.handleDiminuer` refusait le pas si `valeur <= plancher` plutôt
 * que de clamper — inoffensif au pas de 1 (quantité), faux au pas de 5
 * minutes (durée de journée) : `2 min − 5 min` doit rendre `0`, jamais un
 * blocage à 2 min ni une valeur négative.
 *
 * Ne rend QUE les deux boutons, jamais la valeur affichée entre eux — c'est
 * l'appelant qui la porte (`AjusteurPas` dans sa boîte fusionnée, `BlocJournees`
 * dans sa ligne bordée avec la durée avant le stepper). `.boutonMoins`/
 * `.boutonPlus` posent un `order` CSS fixe (1 et 3) : sans effet quand rien ne
 * s'interpose (BlocJournees, où les deux restent adjacents), il permet à
 * `AjusteurPas` de sandwicher sa valeur entre les deux (`order: 2` côté
 * AjusteurPas.module.css) sans changer l'ordre du DOM ni l'ordre de
 * tabulation — celui-ci reste toujours minus puis plus, quel que soit
 * l'ordre visuel.
 *
 * Deux consommateurs, un seul point où le clamp peut être faux, un seul test
 * de clamp (PaireBoutonsPas.test.tsx) — plutôt que deux copies de la même
 * arithmétique qui finiraient par diverger.
 */

export type ProprietesPaireBoutonsPas = {
	readonly valeur: number
	readonly plancher: number
	/** Non utilisé cette itération (ni Objets ni Journées n'ont de plafond) — gardé pour ne pas re-signer plus tard. */
	readonly plafond?: number
	readonly pas: number
	/** Nom de la grandeur ajustée — compose le nom accessible de chaque bouton (« Diminuer ${libelle} »). */
	readonly libelle: string
	readonly onChange: (valeur: number) => void
}

export function PaireBoutonsPas({
	valeur,
	plancher,
	plafond,
	pas,
	libelle,
	onChange,
}: ProprietesPaireBoutonsPas): JSX.Element {
	function handleDiminuer(): void {
		// Clamp POST-calcul, jamais un refus pré-calcul (KR-022) : la valeur
		// resultante ne descend jamais sous le plancher, quel que soit l'ecart
		// entre la valeur courante et le pas.
		const suivante = Math.max(plancher, valeur - pas)
		// Deja au plancher : n'appelle PAS onChange (revue PR tech-lead,
		// cloture-it3). Un appui sans effet visible appellerait quand meme
		// onAjuster(jour, valeurInchangee) cote EcranCloture, qui entrerait dans
		// ajustementsMs comme un jour « modifie » alors qu'il ne l'est pas -- et
		// a terminer(), cet ajustement REMPLACE le flush de l'intervalle en
		// cours (KR-021), gelant silencieusement le temps ecoule depuis
		// l'ouverture de l'ecran.
		if (suivante !== valeur) {
			onChange(suivante)
		}
	}

	function handleAugmenter(): void {
		const suivante = plafond === undefined ? valeur + pas : Math.min(plafond, valeur + pas)
		if (suivante !== valeur) {
			onChange(suivante)
		}
	}

	return (
		<>
			<button
				type="button"
				className={[styles.bouton, styles.boutonMoins].join(' ')}
				aria-label={`Diminuer ${libelle}`}
				onClick={handleDiminuer}
			>
				−
			</button>
			<button
				type="button"
				className={[styles.bouton, styles.boutonPlus].join(' ')}
				aria-label={`Augmenter ${libelle}`}
				onClick={handleAugmenter}
			>
				+
			</button>
		</>
	)
}
