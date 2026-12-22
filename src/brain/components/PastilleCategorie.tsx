import type { CategorieRapport } from '../regles'

import styles from './PastilleCategorie.module.css'

/**
 * Pastille ronde de catégorie — la marque de couleur qui précède un libellé de
 * catégorie, sur la ligne de la liste « Vacances » comme sur une ligne du rapport
 * de période (CA-STA-3, CA-STA-4 ; canonique `project/Atelier Artisan.dc.html`
 * l.472 et l.330).
 *
 * **Promue depuis `features/vacances/components/`** à l'itération 2 de
 * `statistiques`, sur la condition que son docbloc d'origine annonçait mot pour
 * mot : un **second consommateur réel**, jamais une promotion posée d'avance. Le
 * rendu n'a pas changé d'un caractère — un `<span aria-hidden>` et rien d'autre.
 *
 * **Sans prop de couleur** — l'arbitrage nº 6 de `vacances-it1` (`REJETÉ`) tient,
 * et la généralisation ne le rouvre pas : la prop ajoutée est une **catégorie**,
 * pas une teinte. Aucun littéral de token ne voyage en `.tsx` (frontière du
 * garde-couleurs, CA-TEC-1) ; la classe est résolue par `styles[categorie]` et
 * c'est le module CSS, et lui seul, qui sait quelle teinte porte chaque catégorie.
 *
 * Le type de la prop est `CategorieRapport` (`brain/regles.ts`), registre épinglé
 * valeur par valeur par la table dorée : les cinq classes du module CSS et les
 * cinq entrées du registre se répondent, et une catégorie inventée ne compile pas.
 *
 * `aria-hidden="true"` : la pastille **redouble** un libellé toujours présent à
 * côté d'elle. Annoncée, elle ferait entendre deux fois la même information ; la
 * couleur seule ne porte donc jamais de sens (CA-STA-3, § 10).
 *
 * Diamètre `var(--size-dot-categorie)` (9 px, `dimensions.css`) — **jamais**
 * `--size-status-dot` (7 px), qui code un statut sur la carte de séance active,
 * pas une catégorie (KR-054, KR-013 : une teinte ou une dimension qui semble coder
 * une catégorie code souvent un état ailleurs).
 */

export type ProprietesPastilleCategorie = {
	readonly categorie: CategorieRapport
	/**
	 * Rend la pastille en **mode atténué** — la teinte de catégorie cède la place
	 * à `--color-attenuated-surface`, le ton « désactivé » déjà employé par le
	 * garde-fou de saisie (`EcranNouvelleSeance`), **jamais une opacité**.
	 *
	 * Additive et à `false` par défaut : aucun consommateur existant ne change.
	 * C'est un **état**, pas une teinte — l'arbitrage nº 6 de `vacances-it1`
	 * reste tenu, la couleur restant résolue par le seul module CSS.
	 *
	 * Posée à l'itération 6 de `statistiques` (revue utilisatrice du 2026-09-01)
	 * pour la ligne « Pas de vacances » : à zéro jour, la ligne entière se lit
	 * comme désactivée, pastille comprise — une pastille vive à côté d'un texte
	 * gris dirait le contraire de ce que la ligne annonce.
	 */
	readonly attenuee?: boolean
}

export function PastilleCategorie({ categorie, attenuee = false }: ProprietesPastilleCategorie) {
	const teinte = attenuee ? styles.attenuee : styles[categorie]

	return <span className={`${styles.pastille} ${teinte}`} aria-hidden="true" />
}
