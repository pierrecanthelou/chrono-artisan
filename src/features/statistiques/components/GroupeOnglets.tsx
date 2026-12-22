import { useRef, type KeyboardEvent } from 'react'

import styles from './GroupeOnglets.module.css'

/**
 * Groupe d'onglets internes de l'écran Statistiques (CA-STA-1) — Rapport /
 * Graphique / Moyennes, jamais trois routes (contrat de design, § « un_ecran_
 * trois_vues »).
 *
 * `role="tablist"` + `role="tab"` + `aria-selected` — **jamais des radios**
 * (docbloc de `ControleSegmente`, `brain/components/ControleSegmente.tsx`) : ce
 * groupe bascule entre des panneaux mutuellement exclusifs, il ne choisit pas une
 * valeur qui filtre un panneau déjà affiché. Deux natures pour la même fonction
 * `seg()` du canonique — plan `statistiques-it2` § 3, désaccord nº 6.
 *
 * **Roving tabindex** : un seul onglet porte `tabIndex={0}` (celui qui est
 * sélectionné), tous les autres `tabIndex={-1}` — c'est ce qui tient le contrat
 * clavier du motif ARIA « tabs » : Tab entre et sort du groupe en un seul arrêt,
 * les flèches s'y déplacent ensuite. ← et → déplacent **sélection et focus**
 * ensemble (jamais l'un sans l'autre, sans quoi le focus visuel et l'état
 * `aria-selected` divergeraient) ; `Home`/`End` vont directement au premier/
 * dernier onglet. Les flèches **bouclent** aux extrémités — motif WAI-ARIA
 * standard des groupes d'onglets.
 *
 * **Colocalisée dans la feature**, jamais dans `brain/components` : nom neutre,
 * un seul appelant à ce jour (`EcranStatistiques`) — la promotion attend un
 * second consommateur réel, comme toute primitive de ce dépôt.
 *
 * `font-family` n'est fixée nulle part ici : elle est héritée du body (Jost).
 * Les trois onglets du canonique portent `Cormorant Garamond` (l.318, 328, 331) —
 * délibérément non repris (désaccord nº 7).
 */

export type IdOnglet = 'rapport' | 'graphique' | 'moyennes'

export type OngletStatistiques = {
	readonly id: IdOnglet
	readonly libelle: string
}

export type ProprietesGroupeOnglets = {
	readonly onglets: readonly OngletStatistiques[]
	readonly actif: IdOnglet
	readonly onChanger: (id: IdOnglet) => void
	/** Identifiant DOM de chaque onglet — `aria-labelledby` du panneau s'y ancre. */
	readonly idTab: (id: IdOnglet) => string
	/** Identifiant DOM du panneau unique, partagé par les trois `aria-controls`. */
	readonly idPanel: string
}

export function GroupeOnglets({
	onglets,
	actif,
	onChanger,
	idTab,
	idPanel,
}: ProprietesGroupeOnglets) {
	const boutonsRef = useRef<Record<string, HTMLButtonElement | null>>({})

	function focaliserEtChoisir(index: number): void {
		const cible = onglets[index]
		if (cible === undefined) {
			return
		}
		onChanger(cible.id)
		boutonsRef.current[cible.id]?.focus()
	}

	function handleKeyDown(evenement: KeyboardEvent<HTMLButtonElement>, index: number): void {
		const dernier = onglets.length - 1
		if (evenement.key === 'ArrowRight') {
			evenement.preventDefault()
			focaliserEtChoisir(index === dernier ? 0 : index + 1)
			return
		}
		if (evenement.key === 'ArrowLeft') {
			evenement.preventDefault()
			focaliserEtChoisir(index === 0 ? dernier : index - 1)
			return
		}
		if (evenement.key === 'Home') {
			evenement.preventDefault()
			focaliserEtChoisir(0)
			return
		}
		if (evenement.key === 'End') {
			evenement.preventDefault()
			focaliserEtChoisir(dernier)
		}
	}

	return (
		<div role="tablist" aria-label="Vues des statistiques" className={styles.tablist}>
			{onglets.map((onglet, index) => {
				const selectionne = onglet.id === actif
				return (
					<button
						key={onglet.id}
						ref={(noeud) => {
							boutonsRef.current[onglet.id] = noeud
						}}
						type="button"
						role="tab"
						id={idTab(onglet.id)}
						aria-selected={selectionne}
						aria-controls={idPanel}
						tabIndex={selectionne ? 0 : -1}
						className={selectionne ? styles.actif : styles.inactif}
						onClick={() => onChanger(onglet.id)}
						onKeyDown={(evenement) => handleKeyDown(evenement, index)}
					>
						{onglet.libelle}
					</button>
				)
			})}
		</div>
	)
}
