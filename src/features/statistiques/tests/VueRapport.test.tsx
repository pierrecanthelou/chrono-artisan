import { render, screen } from '@testing-library/react'

import type { RapportPeriode } from '../../../brain/utils/rapport'
import { VueRapport } from '../components/VueRapport'

/**
 * Contrat de `VueRapport` (CA-STA-3/4/5/6, plan `statistiques-it2` §5 lot 3,
 * §7) : quatre lignes dans l'ordre du registre, libellés lus du registre,
 * total affiché = total rendu, `tabular-nums`. Composant purement
 * présentationnel : le `RapportPeriode` est construit à la main ici, jamais
 * recalculé.
 */

const RAPPORT: RapportPeriode = {
	lignes: [
		{ categorie: 'production', dureeMs: 4 * 60 * 60 * 1000, part: 0.4 },
		{ categorie: 'autre', dureeMs: 60 * 60 * 1000, part: 0.1 },
		{ categorie: 'marche', dureeMs: 90 * 60 * 1000, part: 0.15 },
		{ categorie: 'boutique', dureeMs: 210 * 60 * 1000, part: 0.35 },
	],
	totalMs: 10 * 60 * 60 * 1000,
}

describe('VueRapport', () => {
	it('rend les quatre lignes dans l ordre du registre, avec les libelles de LIBELLES_CATEGORIE', () => {
		render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)

		const lignes = screen.getAllByRole('listitem')
		expect(lignes).toHaveLength(4)
		expect(lignes.map((ligne) => ligne.textContent)).toEqual([
			expect.stringContaining('Production'),
			expect.stringContaining('Autre'),
			expect.stringContaining('Marché'),
			expect.stringContaining('Boutique'),
		])
	})

	it('le total affiche egale le total du rapport, jamais recalcule', () => {
		render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)

		// 10 h exactement -> formaterDureeHeuresMinutes(10 * 3_600_000) = "10 h 00".
		expect(screen.getByText('10 h 00')).toBeInTheDocument()
		expect(screen.getByText('de travail')).toBeInTheDocument()
	})

	it('le total et les durees portent la classe qui pose tabular-nums (jsdom ne resout pas la CSS, KR-060)', () => {
		const { container } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)

		// `VueRapport.module.css` pose `font-variant-numeric: tabular-nums` sur
		// `.valeurTotal` et `.duree` — jsdom ne charge pas la feuille de style
		// (`identity-obj-proxy`), donc l'assertion porte sur la classe posée, pas
		// sur la valeur calculée (KR-060, porte finale humaine sur téléphone).
		expect(container.querySelector('[class*="valeurTotal"]')).not.toBeNull()
		expect(container.querySelectorAll('[class*="duree"]')).toHaveLength(4)
	})

	it('affiche l intitule de periode tel quel, sans aucun controle de filtre', () => {
		render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)

		expect(screen.getByText('Semaine du 24 août au 30 août 2026')).toBeInTheDocument()
		expect(screen.queryByRole('radio')).not.toBeInTheDocument()
		expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
	})

	it('rend un total nul sans division par zero, quatre lignes a 0 min et 0 pourcent', () => {
		const rapportVide: RapportPeriode = {
			lignes: [
				{ categorie: 'production', dureeMs: 0, part: 0 },
				{ categorie: 'autre', dureeMs: 0, part: 0 },
				{ categorie: 'marche', dureeMs: 0, part: 0 },
				{ categorie: 'boutique', dureeMs: 0, part: 0 },
			],
			totalMs: 0,
		}

		render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={rapportVide}
				joursVacances={null}
			/>,
		)

		// « 0 min » apparaît cinq fois (le total et les quatre lignes) -- KR-061,
		// getAllByText plutot que getByText sur un libelle duplique.
		expect(screen.getAllByText('0 min').length).toBeGreaterThan(0)
		expect(screen.getAllByText('0 %')).toHaveLength(4)
	})

	it('la ligne Vacances est hors de la liste et sans piste (critere #4)', () => {
		const { container } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={22}
			/>,
		)

		// Le texte est reparti sur trois elements (pastille/libelle/valeur,
		// contrat de design § 3) -- toHaveTextContent lit le textContent complet
		// du noeud, contrairement a getByText qui ne concatene pas les enfants.
		const ligneVacances = container.querySelector('[class*="ligneVacances"]')
		expect(ligneVacances).not.toBeNull()
		expect(ligneVacances).toHaveTextContent('Vacances 22 j')

		const liste = container.querySelector('ul')
		expect(liste).not.toBeNull()
		expect(liste?.textContent).not.toContain('Vacances')

		// Ni piste ni pourcentage sur la ligne Vacances : la mention n'est pas
		// une part d'un tout (clause CA-STA-3).
		expect(ligneVacances?.querySelector('[class*="piste"]')).toBeNull()
		expect(ligneVacances?.textContent).not.toContain('%')
	})

	it('la ligne Vacances se lit APRES les quatre cartes, sous Boutique', () => {
		const { container } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={22}
			/>,
		)

		// Revue utilisatrice du 2026-09-01 : ouvrir la lecture sur les vacances
		// etait contestable, le temps de travail se lit d'abord. L'ORDRE est un
		// observable -- sans cette assertion, un futur remaniement le remettrait
		// en tete sans qu'aucun test ne rougisse.
		const liste = container.querySelector('ul')
		const ligneVacances = container.querySelector('[class*="ligneVacances"]')
		expect(liste).not.toBeNull()
		expect(ligneVacances).not.toBeNull()

		const fratrie = Array.from(liste?.parentElement?.children ?? [])
		expect(fratrie.indexOf(ligneVacances as Element)).toBeGreaterThan(
			fratrie.indexOf(liste as Element),
		)
	})

	it('joursVacances a zero affiche Pas de vacances, ligne et pastille attenuees', () => {
		const { container } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={0}
			/>,
		)

		// Zero est une MESURE : la ligne est bien rendue, en toutes lettres et sans
		// unite -- jamais « Vacances 0 j » (revue utilisatrice du 2026-09-01).
		const ligne = container.querySelector('[class*="ligneVacances"]')
		expect(ligne).toHaveTextContent('Pas de vacances')
		expect(ligne?.textContent).not.toContain('0 j')

		// La ligne ENTIERE se lit comme desactivee : la teinte bascule sur la ligne
		// (les <span> en heritent) ET la pastille suit par sa prop `attenuee`. Une
		// marque vive a cote d'un texte gris dirait le contraire de la ligne.
		expect(container.querySelector('[class*="ligneVacancesAttenuee"]')).not.toBeNull()
		expect(ligne?.querySelector('[class*="attenuee"]')).not.toBeNull()
	})

	it('joursVacances non nul garde le libelle du registre et n est PAS attenue', () => {
		const { container } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={1}
			/>,
		)

		// Un seul jour reste un COMPTE, pas une absence : libelle du registre,
		// unite collee, et aucun mode attenue. C'est la borne basse du basculement
		// -- sans elle, un `<= 0` passerait au vert sur le cas a zero.
		const ligne = container.querySelector('[class*="ligneVacances"]')
		expect(ligne).toHaveTextContent('Vacances 1 j')
		expect(ligne?.textContent).not.toContain('Pas de vacances')
		expect(container.querySelector('[class*="ligneVacancesAttenuee"]')).toBeNull()
		expect(ligne?.querySelector('[class*="attenuee"]')).toBeNull()
	})

	it('joursVacances null ne rend aucune ligne (critere #5)', () => {
		render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)

		expect(screen.queryByText(/Vacances/)).not.toBeInTheDocument()
		expect(screen.queryByText(/0 j/)).not.toBeInTheDocument()
	})

	it('le total et les quatre lignes ne bougent pas avec des vacances (critere #6, CA-STA-5)', () => {
		const { container: sansVacances } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={null}
			/>,
		)
		const totalSansVacances = sansVacances.querySelector('[class*="valeurTotal"]')?.textContent
		const lignesSansVacances = Array.from(sansVacances.querySelectorAll('li')).map(
			(ligne) => ligne.textContent,
		)

		const { container: avecVacances } = render(
			<VueRapport
				intitule="Semaine du 24 août au 30 août 2026"
				rapport={RAPPORT}
				joursVacances={22}
			/>,
		)
		const totalAvecVacances = avecVacances.querySelector('[class*="valeurTotal"]')?.textContent
		const lignesAvecVacances = Array.from(avecVacances.querySelectorAll('li')).map(
			(ligne) => ligne.textContent,
		)

		expect(totalAvecVacances).toBe(totalSansVacances)
		expect(lignesAvecVacances).toEqual(lignesSansVacances)
	})
})
