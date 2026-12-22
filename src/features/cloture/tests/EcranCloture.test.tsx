import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { LIBELLE_ANNULER } from '../../../brain/components/DialogueConfirmation'
import type { StatutSeance } from '../../../brain/regles'
import type { EcranCourant } from '../../../brain/Router'
import type { DetailSeance, SaisieCloture, Seance } from '../../../brain/SeanceService'
import { creerReglagesServiceFactice } from '../../../brain/tests/reglagesServiceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EcranCloture } from '../components/EcranCloture'

/**
 * Tests de composant de l'écran de clôture, itération 1 (cloture-it1.plan.md
 * §7) puis itération 2 (cloture-it2.plan.md §7 — garde nommé CA-FRM-1/CA-FIN-4,
 * confirmation avant écriture, spec §1.7), puis itération 3
 * (cloture-it3.plan.md §7 — carte Fabrication, journées ajustables, CA-FIN-7),
 * puis itération 4 (cloture-it4.plan.md §7, lot `ecran-edition` — coquille +
 * `FormulaireSeance`, dérivation du mode, mode `edition`).
 *
 * Tous les tests hérités d'it1/it2/it3 couvrent la NON-RÉGRESSION du chemin
 * `cloture` (statut ≠ `termine`) — ils passent inchangés à travers la coquille
 * + `FormulaireSeance` sans qu'aucune assertion n'ait bougé, seul le nom de la
 * prop `onTerminee` → `onEnregistree` a changé (plan §5/§8 désaccord 11). Le
 * détail du mode `edition` (préremplissage, textes, verbe de service,
 * double-soumission, garde) vit dans `FormulaireSeance.test.tsx` (plan §7,
 * désaccord 7) : ce fichier-ci ne couvre que ce que la COQUILLE possède —
 * chargement, référence pendante, dérivation du mode.
 *
 * Le service est un bouchon (`creerSeanceServiceFactice`) plutôt que le
 * service réel + une fausse persistance : ces tests portent sur le contrat de
 * l'ÉCRAN (saisie, garde, bandeau, dialogue), pas sur celui de
 * `SeanceService`, déjà couvert par `src/brain/tests/SeanceService.test.ts`
 * (lot `contrat`). Le bout-en-bout réel (App → Accueil → clôture → dialogue →
 * Accueil, service réel) vit dans `src/tests/App.test.tsx`.
 *
 * KR-017 : un bouton `aria-disabled` reste un élément DOM cliquable — chaque
 * test de garde clique réellement et vérifie l'absence de déclenchement.
 * KR-009 : `SeanceService.terminer` n'est PAS idempotent, le verrou anti-
 * double-soumission est donc prouvé sur un vrai risque de rejet visible —
 * relocalisé it2 sur le CTA du dialogue de confirmation (plan §8 désaccord 9).
 */

const ECRAN_CLOTURE: EcranCourant = {
	id: 'cloture',
	titre: 'Terminer la séance',
	presentation: 'push',
}

const SEANCE: Seance = {
	id: 'seance-1',
	reference: 'vache',
	statut: 'demarre',
	quantite: null,
	prixUnitaire: null,
	creeeLe: 1_785_000_000_000,
}

const TRENTE_MINUTES_MS = 30 * 60 * 1000

/**
 * Itération 1 de `reglages` — `reglagesService` REQUIS depuis ce lot
 * (`EcranCloture` lit le SMIC de référence via `useSmicReference`). Une seule
 * instance, réutilisée par tous les montages de ce fichier : le bouchon rend
 * `SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE` (9,4 €/h), donc AUCUNE assertion
 * héritée (bandeau, pourcentage) ne bouge — c'est la garantie transposée de
 * `catalogue` it1 (reglages-it1.plan.md §5 lot 2).
 */
const REGLAGES_SERVICE_FACTICE = creerReglagesServiceFactice()

const LIBELLE_VALIDER = 'Enregistrer et terminer'
const GARDE_PRIX_VIDE = 'Renseigne un prix de vente'
const GARDE_PRIX_INVALIDE = 'Le prix doit être supérieur à 0'
const TITRE_DIALOGUE = 'Terminer la séance ?'
const CTA_DIALOGUE = 'Terminer'

/** Statut par défaut = celui de `SEANCE` (`demarre`, mode `cloture`) — inchangé pour les tests hérités. */
function creerDetail(
	totalFabricationMs: number,
	statut: StatutSeance = SEANCE.statut,
): DetailSeance {
	return {
		seance: { ...SEANCE, statut },
		journees: [{ idSeance: SEANCE.id, jour: '2026-08-08', dureeCumuleeMs: totalFabricationMs }],
		totalFabricationMs,
	}
}

/**
 * Variante multi-journées (it3) — chaque jour distinct pour que les libellés
 * de durée ne se recouvrent jamais entre la carte Fabrication (le total) et
 * les lignes de `BlocJournees` (chaque jour) dans les mêmes assertions (règle
 * « RTL Query Safety », docs/WORKFLOW.md).
 */
function creerDetailAvecJournees(
	journees: readonly { readonly jour: string; readonly dureeCumuleeMs: number }[],
): DetailSeance {
	const totalFabricationMs = journees.reduce((somme, j) => somme + j.dureeCumuleeMs, 0)
	return {
		seance: SEANCE,
		journees: journees.map((j) => ({ idSeance: SEANCE.id, ...j })),
		totalFabricationMs,
	}
}

/**
 * Radix arme l'écouteur de fermeture par pointeur (voile) dans un
 * `setTimeout(…, 0)` — même précédent que `DialogueConfirmation.test.tsx`,
 * mais ici avec l'HORLOGE RÉELLE (jamais `jest.useFakeTimers()` dans ce
 * fichier : les chargements async de `useDetailSeance`/`userEvent` en
 * dépendent). Un `setTimeout(…, 0)` réel se résout en un tick, sans jamais
 * dépendre d'une durée métier.
 */
async function armerLesEcouteursVoile(): Promise<void> {
	await act(async () => {
		await new Promise((resolve) => {
			setTimeout(resolve, 0)
		})
	})
}

describe('EcranCloture', () => {
	it('titre compose = reference de la seance, sous-titre Terminer la seance', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		expect(await screen.findByText('vache')).toBeInTheDocument()
		expect(screen.getByText('Terminer la séance')).toBeInTheDocument()
	})

	it('ne declenche jamais terminer ni de navigation au clic quand le prix est vide, 0, negatif ou non numerique, le bouton nomme precisement le manque (CA-FIN-3, CA-FIN-4, CA-FRM-1)', async () => {
		const cas: readonly { readonly saisie: string; readonly manqueAttendu: string }[] = [
			{ saisie: '', manqueAttendu: GARDE_PRIX_VIDE },
			{ saisie: '0', manqueAttendu: GARDE_PRIX_INVALIDE },
			{ saisie: '-5', manqueAttendu: GARDE_PRIX_INVALIDE },
			{ saisie: 'abc', manqueAttendu: GARDE_PRIX_INVALIDE },
		]

		for (const { saisie, manqueAttendu } of cas) {
			const utilisateur = userEvent.setup()
			const terminerMock = jest.fn()
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
				terminer: terminerMock,
			})

			const { unmount } = render(
				<EcranCloture
					ecran={ECRAN_CLOTURE}
					idSeance={SEANCE.id}
					seanceService={service}
					reglagesService={REGLAGES_SERVICE_FACTICE}
					onSortir={() => {}}
					onEnregistree={() => {}}
					onRetiree={() => {}}
				/>,
			)

			const champPrix = await screen.findByLabelText('Prix / objet')
			if (saisie !== '') {
				await utilisateur.type(champPrix, saisie)
			}

			const bouton = screen.getByRole('button', { name: manqueAttendu })
			expect(bouton).toHaveAttribute('aria-disabled', 'true')

			fireEvent.click(bouton)
			expect(terminerMock).not.toHaveBeenCalled()
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

			unmount()
		}
	})

	it('avec une virgule decimale, la saisie est acceptee et debloque le bouton (CA-FIN-3)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '12,50')

		const bouton = screen.getByRole('button', { name: LIBELLE_VALIDER })
		expect(bouton).not.toHaveAttribute('aria-disabled')
	})

	it('dix appuis sur diminuer depuis 1 laissent la quantite a 1 (CA-FIN-2)', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const boutonMoins = await screen.findByRole('button', { name: 'Diminuer Objets' })
		for (let i = 0; i < 10; i += 1) {
			fireEvent.click(boutonMoins)
		}
		expect(screen.getByLabelText('Objets')).toHaveValue('1')
	})

	it('bandeau affiche un tiret quand le calcul est impossible, prix pas encore saisi (CA-FIN-5)', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		// Le chiffre et l'unité sont deux éléments distincts (tailles de police
		// différentes, contrat de design §3) — assertions séparées plutôt qu'un
		// texte composé, que le matcher par défaut de RTL ne recompose pas à
		// travers plusieurs éléments.
		expect(await screen.findByText('—')).toBeInTheDocument()
		expect(screen.getByText('€/h')).toBeInTheDocument()
		expect(screen.getByText('— % du SMIC')).toBeInTheDocument()
	})

	it('recalcule le taux a chaque frappe et bascule le bandeau au-dessus du SMIC (CA-FIN-5, CA-FIN-6)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		// 30 minutes de fabrication, 1 objet, 20€ : 20 / 0,5h = 40 €/h — largement
		// au-dessus du SMIC de référence (9,4 €/h, brain/regles.ts).
		await utilisateur.type(champPrix, '20')

		expect(await screen.findByText('40,00')).toBeInTheDocument()
		expect(screen.getByText('€/h')).toBeInTheDocument()
		expect(screen.getByText('426 % du SMIC')).toBeInTheDocument()
		const bandeau = screen.getByText('Ce que rapporte 1 objet par heure').closest('div')
		expect(bandeau?.className).toMatch(/bandeauAuDessus/)
	})

	it('bascule le bandeau au-dessus du SMIC exactement a parite, jamais l alerte a la borne (CA-FIN-6)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		// 30 minutes de fabrication, 1 objet, 4,70 € : 4,70 / 0,5h = 9,4 €/h —
		// exactement le SMIC de référence (brain/regles.ts). « Au niveau »
		// bascule au vert, jamais au rouge (revue PR it1, atteintLeSmic).
		await utilisateur.type(champPrix, '4,70')

		expect(await screen.findByText('9,40')).toBeInTheDocument()
		const bandeau = screen.getByText('Ce que rapporte 1 objet par heure').closest('div')
		expect(bandeau?.className).toMatch(/bandeauAuDessus/)
	})

	it('bascule le bandeau en dessous du SMIC pour un taux insuffisant (CA-FIN-6)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		// 1€ / 0,5h = 2 €/h, sous le SMIC de référence (9,4 €/h).
		await utilisateur.type(champPrix, '1')

		expect(await screen.findByText('2,00')).toBeInTheDocument()
		expect(screen.getByText('€/h')).toBeInTheDocument()
		const bandeau = screen.getByText('Ce que rapporte 1 objet par heure').closest('div')
		expect(bandeau?.className).toMatch(/bandeauEnDessous/)
	})
})

describe('EcranCloture — motifBlocage, les deux branches et le passage a pret (CA-FRM-1, CA-FIN-3 non-regression)', () => {
	it('vide -> Renseigne un prix de vente, 0 -> Le prix doit etre superieur a 0, valide -> libellePret', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')

		expect(screen.getByRole('button', { name: GARDE_PRIX_VIDE })).toBeInTheDocument()

		await utilisateur.type(champPrix, '0')
		expect(screen.getByRole('button', { name: GARDE_PRIX_INVALIDE })).toBeInTheDocument()

		await utilisateur.clear(champPrix)
		await utilisateur.type(champPrix, '12,50')
		expect(screen.getByRole('button', { name: LIBELLE_VALIDER })).toBeInTheDocument()
	})
})

describe('EcranCloture — champ fautif signale apres une premiere tentative (CA-FRM-1)', () => {
	it('aria-invalid/aria-describedby absents avant tentative, presents apres un clic sur le bouton bloque', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		expect(champPrix).not.toHaveAttribute('aria-invalid')
		expect(champPrix).not.toHaveAttribute('aria-describedby')
		expect(screen.queryByText(GARDE_PRIX_VIDE, { selector: 'p' })).not.toBeInTheDocument()

		const bouton = screen.getByRole('button', { name: GARDE_PRIX_VIDE })
		fireEvent.click(bouton)

		expect(champPrix).toHaveAttribute('aria-invalid', 'true')
		const idDescription = champPrix.getAttribute('aria-describedby')
		expect(idDescription).not.toBeNull()
		expect(document.getElementById(idDescription ?? '')).toHaveTextContent(GARDE_PRIX_VIDE)
	})
})

describe('EcranCloture — ouverture du dialogue de confirmation (spec sec1.7)', () => {
	it('saisie valide + clic sur le bouton pret ouvre le dialogue, terminer pas encore appele', async () => {
		const utilisateur = userEvent.setup()
		const terminerMock = jest.fn()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
			terminer: terminerMock,
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '12,50')

		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_VALIDER }))

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName(TITRE_DIALOGUE)
		expect(terminerMock).not.toHaveBeenCalled()
	})
})

describe('EcranCloture — confirmation du dialogue (remplace le cas KR-009 existant)', () => {
	it('double-clic rapide sur le CTA du dialogue n appelle terminer qu une seule fois (KR-009 relocalise)', async () => {
		const utilisateur = userEvent.setup()
		let resoudre: (() => void) | undefined
		const terminerMock = jest.fn(
			() =>
				new Promise<Seance>((resolve) => {
					resoudre = () =>
						resolve({ ...SEANCE, statut: 'termine', quantite: 1, prixUnitaire: 12 })
				}),
		)
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
			terminer: terminerMock,
		})
		const onEnregistree = jest.fn()

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={onEnregistree}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '12')

		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_VALIDER }))
		const boutonConfirmer = await screen.findByRole('button', { name: CTA_DIALOGUE })

		// Deux clics synchrones, sans `await` entre les deux : le second survient
		// avant que la première écriture n'ait eu la moindre chance de résoudre
		// (même technique que EcranAccueil.test.tsx, KR-009).
		fireEvent.click(boutonConfirmer)
		fireEvent.click(boutonConfirmer)

		expect(terminerMock).toHaveBeenCalledTimes(1)

		resoudre?.()
		await waitFor(() => expect(onEnregistree).toHaveBeenCalledTimes(1))
		expect(terminerMock).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})

describe('EcranCloture — annulation du dialogue, les trois gestes (spec sec1.7)', () => {
	async function ouvrirDialogueAvecPrixValide(terminerMock: jest.Mock) {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
			terminer: terminerMock,
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '12,50')
		const bouton = screen.getByRole('button', { name: LIBELLE_VALIDER })
		await utilisateur.click(bouton)
		await screen.findByRole('dialog')

		return { utilisateur, champPrix, bouton }
	}

	// Le retour de focus au bouton qui a ouvert le dialogue est une garantie du
	// contrat `brain/components/DialogueConfirmation` (§3.A), prouvée à ce
	// niveau dans `DialogueConfirmation.test.tsx` -- rien de son mécanisme
	// (Radix, timing) n'a sa place ici. Les trois assertions ci-dessous ne
	// vérifient que le résultat observable côté écran, avec un `waitFor` :
	// la restauration arrive une macrotâche après la fermeture.

	it('Echap ferme le dialogue, terminer jamais appele, saisie intacte, focus revient au bouton', async () => {
		const terminerMock = jest.fn()
		const { champPrix, bouton } = await ouvrirDialogueAvecPrixValide(terminerMock)

		fireEvent.keyDown(document, { key: 'Escape' })

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(terminerMock).not.toHaveBeenCalled()
		expect(champPrix).toHaveValue('12,50')
		await waitFor(() => expect(bouton).toHaveFocus())
	})

	it('un clic sur le voile ferme le dialogue, terminer jamais appele, saisie intacte, focus revient au bouton', async () => {
		const terminerMock = jest.fn()
		const { champPrix, bouton } = await ouvrirDialogueAvecPrixValide(terminerMock)

		// Radix arme l'écouteur de fermeture par pointeur dans un setTimeout(…,0)
		// -- sans ce vidage, le clic hors du dialogue serait tiré avant que
		// quiconque écoute (même précédent que DialogueConfirmation.test.tsx).
		// Cible `document.body`, jamais `.voile` : ce nom de classe appartient au
		// module CSS de `DialogueConfirmation` (brain/), une feature n'a pas à le
		// connaître -- n'importe quel point hors du contenu du dialogue déclenche
		// le même `DismissableLayer`.
		await armerLesEcouteursVoile()

		// Les DEUX événements, et pas seulement le `pointerdown` : Radix monte le
		// dialogue avec `deferPointerDownOutside`, donc un appui du bouton principal
		// ne ferme rien tant que le `click` qui l'achève n'est pas arrivé (détail
		// prouvé dans `DialogueConfirmation.test.tsx`, où le motif est documenté).
		fireEvent.pointerDown(document.body)
		fireEvent.click(document.body)

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(terminerMock).not.toHaveBeenCalled()
		expect(champPrix).toHaveValue('12,50')
		await waitFor(() => expect(bouton).toHaveFocus())
	})

	it('le bouton Annuler ferme le dialogue, terminer jamais appele, saisie intacte, focus revient au bouton', async () => {
		const terminerMock = jest.fn()
		const { utilisateur, champPrix, bouton } = await ouvrirDialogueAvecPrixValide(terminerMock)

		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_ANNULER }))

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(terminerMock).not.toHaveBeenCalled()
		expect(champPrix).toHaveValue('12,50')
		await waitFor(() => expect(bouton).toHaveFocus())
	})
})

describe('EcranCloture -- carte Fabrication et journees ajustables (CA-FIN-7, cloture-it3.plan.md §7)', () => {
	it('la carte Fabrication affiche la duree totale, jamais vide', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		expect(await screen.findByText('Fabrication')).toBeInTheDocument()
		// Depuis le 2026-08-28 la ligne de journee porte un `<input type="time">`
		// et non plus un texte : seule la carte Fabrication rend « 30 min ».
		// `getAllByText` est conserve — la regle « RTL Query Safety »
		// (docs/WORKFLOW.md) vaut de toute facon, et un futur doublon ne ferait
		// pas rougir ce test pour une mauvaise raison.
		expect(screen.getAllByText('30 min').length).toBeGreaterThan(0)
	})

	it('un ajustement de journee recalcule la carte Fabrication et le bandeau de taux (#5)', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () =>
				creerDetailAvecJournees([
					{ jour: '2026-08-07', dureeCumuleeMs: 20 * 60_000 },
					{ jour: '2026-08-08', dureeCumuleeMs: 10 * 60_000 },
				]),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '20')

		// 30 min totales (20+10), 1 objet, 20 € : 20 / 0,5h = 40,00 €/h.
		expect(await screen.findByText('40,00')).toBeInTheDocument()
		expect(screen.getByText('30 min')).toBeInTheDocument()

		// Depuis le 2026-08-28 l'ajustement est ABSOLU : l’artisane pose la duree
		// totale du jour (00:25), elle n'ajoute pas un pas de 5 minutes.
		fireEvent.change(screen.getByLabelText('Temps du ven. 7 août'), {
			target: { value: '00:25' },
		})

		// Le 7 aout a 25 min, le 8 aout inchange (10) : 35 min totales
		// -> 20 / (35/60 h) = 34,2857... -> « 34,29 » (CA-FIN-5).
		expect(await screen.findByText('35 min')).toBeInTheDocument()
		expect(screen.getByLabelText('Temps du ven. 7 août')).toHaveValue('00:25')
		expect(screen.getByLabelText('Temps du sam. 8 août')).toHaveValue('00:10')
		expect(await screen.findByText('34,29')).toBeInTheDocument()
	})

	it('une journee hors barreme ne fait pas tomber l ecran, le reste reste ajustable', async () => {
		// Preuve au niveau ECRAN, pas seulement au composant : sans la parade, la
		// levee de `dureeMsVersHHMM` tombait en plein rendu et, faute
		// d'ErrorBoundary dans ce depot, emportait tout l'arbre -- y compris
		// l'ecran d'ou l’artisane aurait corrige la valeur (revue tech-lead
		// 2026-08-28). Le depot tient deja ce contrat ailleurs : « reference
		// pendante : la coquille reste a corps vide, jamais un ecran casse ».
		const service = creerSeanceServiceFactice({
			detailSeance: async () =>
				creerDetailAvecJournees([
					{ jour: '2026-08-07', dureeCumuleeMs: 66 * 60 * 60_000 },
					{ jour: '2026-08-10', dureeCumuleeMs: 20 * 60_000 },
				]),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		// L'ecran se rend en entier : le formulaire est la, pas une coquille vide.
		expect(await screen.findByLabelText('Prix / objet')).toBeInTheDocument()
		// La journee hors bareme est LISIBLE et non editable...
		expect(screen.getByText('66 h 00')).toBeInTheDocument()
		expect(screen.queryByLabelText('Temps du ven. 7 août')).not.toBeInTheDocument()
		// ...tandis que la journee normale de la MEME seance reste ajustable.
		expect(screen.getByLabelText('Temps du lun. 10 août')).toHaveValue('00:20')
	})

	it('ajustementsMs transmis a terminer ne porte que les jours reellement modifies (#6)', async () => {
		const utilisateur = userEvent.setup()
		const terminerMock = jest.fn(async (_id: string, _saisie: SaisieCloture) => ({
			...SEANCE,
			statut: 'termine' as const,
			quantite: 1,
			prixUnitaire: 10,
		}))
		const service = creerSeanceServiceFactice({
			detailSeance: async () =>
				creerDetailAvecJournees([
					{ jour: '2026-08-07', dureeCumuleeMs: 10 * 60_000 },
					{ jour: '2026-08-08', dureeCumuleeMs: 20 * 60_000 },
					{ jour: '2026-08-09', dureeCumuleeMs: 30 * 60_000 },
				]),
			terminer: terminerMock,
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		await utilisateur.type(champPrix, '10')

		// Un jour allonge (10 -> 15), un jour raccourci (30 -> 25) : le temps
		// s'ajoute comme il se retire, par la meme roulette.
		fireEvent.change(screen.getByLabelText('Temps du ven. 7 août'), {
			target: { value: '00:15' },
		})
		fireEvent.change(screen.getByLabelText('Temps du dim. 9 août'), {
			target: { value: '00:25' },
		})

		await utilisateur.click(screen.getByRole('button', { name: LIBELLE_VALIDER }))
		await utilisateur.click(await screen.findByRole('button', { name: CTA_DIALOGUE }))

		expect(terminerMock).toHaveBeenCalledTimes(1)
		const saisie = terminerMock.mock.calls[0]?.[1]
		expect(saisie?.ajustementsMs).toHaveLength(2)
		expect(saisie?.ajustementsMs).toEqual(
			expect.arrayContaining([
				{ jour: '2026-08-07', dureeCumuleeMs: 15 * 60_000 },
				{ jour: '2026-08-09', dureeCumuleeMs: 25 * 60_000 },
			]),
		)
	})

	it('Par unite et le bloc Temps Autre sont absents du DOM (#7, hors perimetre it3)', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		await screen.findByText('Fabrication')
		expect(screen.queryByText('Par unité')).not.toBeInTheDocument()
		expect(screen.queryByText('Temps « Autre »')).not.toBeInTheDocument()
	})
})

describe('EcranCloture -- porte de chargement et reference pendante (it4, cloture-it4.plan.md §7)', () => {
	it('affiche la coquille a corps vide pendant le chargement, avant resolution de detailSeance', async () => {
		let resoudre: ((detail: DetailSeance | null) => void) | undefined
		const service = creerSeanceServiceFactice({
			detailSeance: () =>
				new Promise<DetailSeance | null>((resolve) => {
					resoudre = resolve
				}),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		expect(screen.queryByText('vache')).not.toBeInTheDocument()
		expect(screen.queryByLabelText('Prix / objet')).not.toBeInTheDocument()

		await act(async () => {
			resoudre?.(creerDetail(TRENTE_MINUTES_MS))
		})

		expect(await screen.findByText('vache')).toBeInTheDocument()
	})

	it('reference pendante (detailSeance rend null) : la coquille reste a corps vide, jamais un ecran casse', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => null,
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance="seance-inconnue"
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		await waitFor(() => expect(screen.queryByLabelText('Prix / objet')).not.toBeInTheDocument())
		expect(screen.queryByText('vache')).not.toBeInTheDocument()
	})
})

describe('EcranCloture -- derivation du mode depuis le statut (CA-FRM-2, cloture-it4.plan.md §7)', () => {
	it('statut termine -> mode edition : sous-titre Editer la seance, CTA Enregistrer', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'termine'),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		// `SEANCE` porte quantite/prixUnitaire a `null` (precondition du contrat
		// de design en mode `cloture`, non pertinente en `edition` reelle — voir
		// FormulaireSeance.test.tsx pour le prerempli) : le champ prix demarre
		// donc vide ici aussi, d'ou la saisie avant de lire le libelle du CTA.
		const champPrix = await screen.findByLabelText('Prix / objet')
		expect(screen.getByText('Éditer la séance')).toBeInTheDocument()
		expect(screen.queryByText('Terminer la séance')).not.toBeInTheDocument()

		await utilisateur.type(champPrix, '12,50')
		expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
	})

	it.each(['demarre', 'pause', 'archive'] as const)(
		'statut %s -> mode cloture : sous-titre Terminer la seance, CTA Enregistrer et terminer',
		async (statut) => {
			const utilisateur = userEvent.setup()
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			render(
				<EcranCloture
					ecran={ECRAN_CLOTURE}
					idSeance={SEANCE.id}
					seanceService={service}
					reglagesService={REGLAGES_SERVICE_FACTICE}
					onSortir={() => {}}
					onEnregistree={() => {}}
					onRetiree={() => {}}
				/>,
			)

			// Ancre sur un marqueur qui n'existe QU'une fois `detail` chargé (le champ
			// prix, absent pendant la porte de chargement) avant de lire le
			// sous-titre : `ecran.titre` (« Terminer la séance ») vaut la MÊME
			// chaîne que le sous-titre du mode `cloture` (contrat de design §3),
			// donc `findByText` sur ce texte seul risquerait de résoudre sur le
			// `<h1>` transitoire de la porte de chargement, démonté juste après.
			const champPrix = await screen.findByLabelText('Prix / objet')
			expect(screen.getByText('Terminer la séance')).toBeInTheDocument()
			expect(screen.queryByText('Éditer la séance')).not.toBeInTheDocument()

			await utilisateur.type(champPrix, '12,50')
			expect(screen.getByRole('button', { name: LIBELLE_VALIDER })).toBeInTheDocument()
		},
	)
})

describe('EcranCloture -- BlocReprendreSeance compose sur pause/termine seuls (CA-LST-8, production-it5 corrige)', () => {
	it.each(['pause', 'termine'] as const)(
		'statut %s -> le bouton Reprendre cette seance est present, le formulaire reste rendu',
		async (statut) => {
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			render(
				<EcranCloture
					ecran={ECRAN_CLOTURE}
					idSeance={SEANCE.id}
					seanceService={service}
					reglagesService={REGLAGES_SERVICE_FACTICE}
					onSortir={() => {}}
					onEnregistree={() => {}}
					onRetiree={() => {}}
				/>,
			)

			// Non-regression : la presence de Reprendre ne remplace jamais le
			// formulaire (quantite/prix/journees restent la, contrairement au
			// branchement BlocDemarrageSeance qui, lui, remplace tout le corps).
			expect(await screen.findByLabelText('Prix / objet')).toBeInTheDocument()
			expect(
				screen.getByRole('button', { name: 'Reprendre cette séance' }),
			).toBeInTheDocument()
		},
	)

	it.each(['nouveau', 'demarre', 'archive'] as const)(
		'statut %s -> le bouton Reprendre cette seance est ABSENT',
		async (statut) => {
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			render(
				<EcranCloture
					ecran={ECRAN_CLOTURE}
					idSeance={SEANCE.id}
					seanceService={service}
					reglagesService={REGLAGES_SERVICE_FACTICE}
					onSortir={() => {}}
					onEnregistree={() => {}}
					onRetiree={() => {}}
				/>,
			)

			// Ancre sur la reference de la seance (`enTeteTitre`, present sur les
			// trois statuts une fois `detail` charge -- `nouveau` bascule vers
			// BlocDemarrageSeance, sans champ prix, mais garde le meme en-tete).
			await screen.findByText(SEANCE.reference)
			expect(
				screen.queryByRole('button', { name: 'Reprendre cette séance' }),
			).not.toBeInTheDocument()
		},
	)

	it('statut termine -> Reprendre ET Archiver/Supprimer coexistent, cote a cote', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'termine'),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		expect(await screen.findByLabelText('Prix / objet')).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Reprendre cette séance' })).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Archiver' })).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()

		// Pas seulement presents : dans le pied fixe de CoquilleEcran, pas dans le
		// corps defilant de FormulaireSeance (retour utilisateur 2026-08-16) --
		// un retour au cablage precedent (prop actions de FormulaireSeance)
		// laisserait ces trois assertions vertes sans ce test-la.
		expect(screen.getByRole('button', { name: 'Archiver' }).closest('footer')).not.toBeNull()
	})

	it('taper Reprendre appelle seanceService.reprendre et onEnregistree -- meme rappel que le formulaire', async () => {
		const utilisateur = userEvent.setup()
		const reprendreMock = jest.fn(async (id: string) => ({
			...SEANCE,
			id,
			statut: 'demarre' as const,
		}))
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'pause'),
			reprendre: reprendreMock,
		})
		const onEnregistree = jest.fn()

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={onEnregistree}
				onRetiree={() => {}}
			/>,
		)

		const bouton = await screen.findByRole('button', { name: 'Reprendre cette séance' })
		await utilisateur.click(bouton)

		expect(reprendreMock).toHaveBeenCalledWith(SEANCE.id)
		await waitFor(() => expect(onEnregistree).toHaveBeenCalledTimes(1))
	})
})

describe('EcranCloture -- branchement demarrage pour une seance nouveau (KR-027, production-it3.plan.md §7)', () => {
	it('une seance nouveau ouvre le mode demarrage, jamais le mode cloture', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(0, 'nouveau'),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		// Le corps de démarrage, et l'en-tête composé qui va avec.
		expect(
			await screen.findByRole('button', { name: 'Enregistrer et démarrer' }),
		).toBeInTheDocument()
		expect(screen.getByText('vache')).toBeInTheDocument()
		expect(screen.getByText('Démarrer la séance')).toBeInTheDocument()

		// `FormulaireSeance` est ABSENT du DOM, pas seulement inerte : c'est la
		// régression que ce test tient. Avec lui viendrait le CTA
		// « Enregistrer et terminer », dont la confirmation appelle
		// `terminer()` -> `franchir('nouveau', 'terminer')`, une transition que le
		// registre ne porte pas — l'écran levait au lieu d'aboutir (KR-027).
		expect(screen.queryByLabelText('Prix / objet')).not.toBeInTheDocument()
		expect(screen.queryByText('Fabrication')).not.toBeInTheDocument()
		expect(screen.queryByText(GARDE_PRIX_VIDE)).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: LIBELLE_VALIDER })).not.toBeInTheDocument()
		expect(screen.queryByText('Terminer la séance')).not.toBeInTheDocument()
		expect(screen.queryByText('Éditer la séance')).not.toBeInTheDocument()

		// Ni Archiver ni Supprimer : ce sont des gestes du mode `edition` (CA-FIN-8).
		expect(screen.queryByRole('button', { name: 'Archiver' })).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
	})

	it('Enregistrer et demarrer appelle demarrer() puis sort de l ecran par onEnregistree', async () => {
		const utilisateur = userEvent.setup()
		const demarrerMock = jest.fn(async (_id: string) => ({
			...SEANCE,
			statut: 'demarre' as const,
		}))
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(0, 'nouveau'),
			demarrer: demarrerMock,
		})
		const onEnregistree = jest.fn()

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={onEnregistree}
				onRetiree={() => {}}
			/>,
		)

		// Aucun dialogue de confirmation sur ce geste (production-it3.plan.md §2) :
		// démarrer une séance n'est ni destructif, ni irréversible.
		await utilisateur.click(
			await screen.findByRole('button', { name: 'Enregistrer et démarrer' }),
		)

		await waitFor(() => expect(onEnregistree).toHaveBeenCalledTimes(1))
		expect(demarrerMock).toHaveBeenCalledWith(SEANCE.id)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})

describe('EcranCloture -- Archiver/Supprimer visibles seulement en mode edition (CA-FIN-8, cloture-it5.plan.md §6 critere 1)', () => {
	it('mode edition (statut termine) : les boutons Archiver et Supprimer sont visibles', async () => {
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'termine'),
		})

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		expect(await screen.findByRole('button', { name: 'Archiver' })).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
	})

	it.each(['demarre', 'pause', 'archive'] as const)(
		'mode cloture (statut %s) : les boutons Archiver et Supprimer sont absents du DOM',
		async (statut) => {
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			render(
				<EcranCloture
					ecran={ECRAN_CLOTURE}
					idSeance={SEANCE.id}
					seanceService={service}
					reglagesService={REGLAGES_SERVICE_FACTICE}
					onSortir={() => {}}
					onEnregistree={() => {}}
					onRetiree={() => {}}
				/>,
			)

			await screen.findByLabelText('Prix / objet')
			expect(screen.queryByRole('button', { name: 'Archiver' })).not.toBeInTheDocument()
			expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
		},
	)
})

describe('EcranCloture -- archiver() resolu quitte l ecran (KR-024, cloture-it5.plan.md §8 desaccord 4)', () => {
	it('archiver() resolu appelle onRetiree, aucun CTA de cloture ne reste monte', async () => {
		const utilisateur = userEvent.setup()
		const archiverMock = jest.fn(
			async (_id: string) =>
				({
					...SEANCE,
					statut: 'archive' as const,
					quantite: 3,
					prixUnitaire: 12,
				}) as Seance,
		)
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'termine'),
			archiver: archiverMock,
		})
		const onRetiree = jest.fn()

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={REGLAGES_SERVICE_FACTICE}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={onRetiree}
			/>,
		)

		await utilisateur.click(await screen.findByRole('button', { name: 'Archiver' }))
		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Archiver' }))

		await waitFor(() => expect(onRetiree).toHaveBeenCalledTimes(1))
		expect(archiverMock).toHaveBeenCalledWith(SEANCE.id)
		// Le trou de dérivation (statut archive relu -> mode cloture -> CTA
		// « Enregistrer et terminer ») ne peut se manifester QUE si l'écran se
		// rafraîchit après coup -- `useDetailSeance` ne le fait jamais tout seul,
		// et ce composant n'appelle jamais `rafraichir()` après archiver()/
		// supprimer() (seulement `onRetiree()`) : aucun CTA de clôture perimé.
		expect(
			screen.queryByRole('button', { name: 'Enregistrer et terminer' }),
		).not.toBeInTheDocument()
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	})
})

describe('EcranCloture -- smic de reference, le pourcentage suit la valeur reglee (CA-SET-1, reglages-it1.plan.md paragraphe 7)', () => {
	it('une reference reglee a 20 change le pourcentage AFFICHE et le cote du bandeau, pas seulement le cablage', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
		})
		// Surcharge LOCALE a ce describe -- REGLAGES_SERVICE_FACTICE (defaut 9,4)
		// reste inchange pour tous les autres tests de ce fichier.
		const reglagesA20 = creerReglagesServiceFactice({ smicReference: async () => 20 })

		render(
			<EcranCloture
				ecran={ECRAN_CLOTURE}
				idSeance={SEANCE.id}
				seanceService={service}
				reglagesService={reglagesA20}
				onSortir={() => {}}
				onEnregistree={() => {}}
				onRetiree={() => {}}
			/>,
		)

		const champPrix = await screen.findByLabelText('Prix / objet')
		// 30 min de fabrication, 1 objet, 6 € : 6 / 0,5h = 12,00 €/h. Valeur
		// choisie pour etre DISCRIMINANTE : contre le DEFAUT du produit (9,4 €/h,
		// brain/regles.ts) ce taux vaudrait 128 % et resterait au-dessus (12 >=
		// 9,4, bandeauAuDessus) ; contre la valeur REGLEE ici (20 €/h) il vaut
		// 60 % et bascule en dessous (12 < 20, bandeauEnDessous). Un cablage
		// debranche (App qui relirait 9,4 malgre la reference) ferait rougir
		// aussi bien le pourcentage que la couleur du bandeau.
		await utilisateur.type(champPrix, '6')

		expect(await screen.findByText('12,00')).toBeInTheDocument()
		expect(screen.getByText('60 % du SMIC')).toBeInTheDocument()
		expect(screen.queryByText('128 % du SMIC')).not.toBeInTheDocument()
		const bandeau = screen.getByText('Ce que rapporte 1 objet par heure').closest('div')
		expect(bandeau?.className).toMatch(/bandeauEnDessous/)
		expect(bandeau?.className).not.toMatch(/bandeauAuDessus/)
	})
})

/** En-tête de l'écran : ancre des assertions (KR-061), jamais `screen` nu. */
function enTeteDe(texte: string): HTMLElement {
	const enTete = screen.getByText(texte).closest('header')
	if (enTete === null) {
		throw new Error('en-tete introuvable')
	}
	return enTete
}

/** En-tête pendant l'édition : le sous-titre est remplacé par le champ, on s'ancre sur lui. */
function enTeteEnEdition(): HTMLElement {
	const enTete = screen.getByLabelText('Nom de la création').closest('header')
	if (enTete === null) {
		throw new Error('en-tete introuvable')
	}
	return enTete
}

function monterEcran(service: ReturnType<typeof creerSeanceServiceFactice>, onRetour = () => {}) {
	return render(
		<EcranCloture
			ecran={ECRAN_CLOTURE}
			idSeance={SEANCE.id}
			seanceService={service}
			reglagesService={REGLAGES_SERVICE_FACTICE}
			onSortir={onRetour}
			onEnregistree={() => {}}
			onRetiree={() => {}}
		/>,
	)
}

describe('EcranCloture -- crayon de renommage selon le statut (CA-FIN-10, KR-024, KR-061, cloture-it6 T12)', () => {
	it.each(['nouveau', 'demarre', 'pause'] as const)(
		'statut %s : le crayon est present dans l en-tete',
		async (statut) => {
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			monterEcran(service)

			await screen.findByText('vache')
			expect(
				within(enTeteDe('vache')).getByRole('button', { name: 'Renommer la séance' }),
			).toBeInTheDocument()
		},
	)

	it.each(['termine', 'archive'] as const)(
		'statut %s : aucun crayon dans l en-tete, une seule sortie (CA-NAV-4)',
		async (statut) => {
			const service = creerSeanceServiceFactice({
				detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			})

			monterEcran(service)

			await screen.findByText('vache')
			const enTete = enTeteDe('vache')
			expect(
				within(enTete).queryByRole('button', { name: 'Renommer la séance' }),
			).not.toBeInTheDocument()
			expect(within(enTete).getAllByRole('button')).toHaveLength(1)
		},
	)

	it('pause -> termine pendant l edition : au re-rendu le crayon, le champ et le dialogue disparaissent', async () => {
		const utilisateur = userEvent.setup()
		let statut: StatutSeance = 'pause'
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, statut),
			renommer: async () => {
				// La seance passe a `termine` entre l'ouverture et la validation.
				statut = 'termine'
			},
		})

		monterEcran(service)

		await utilisateur.click(await screen.findByRole('button', { name: 'Renommer la séance' }))
		const champ = screen.getByLabelText('Nom de la création')
		await utilisateur.clear(champ)
		await utilisateur.type(champ, 'mobile forêt')
		await utilisateur.click(
			within(enTeteEnEdition()).getByRole('button', {
				name: 'Renommer',
			}),
		)
		await utilisateur.click(
			within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renommer' }),
		)

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.queryByLabelText('Nom de la création')).not.toBeInTheDocument()
		const enTete = enTeteDe('Éditer la séance')
		expect(
			within(enTete).queryByRole('button', { name: 'Renommer la séance' }),
		).not.toBeInTheDocument()
	})

	it('la quantite saisie est conservee apres un renommage', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS),
			renommer: async () => {},
		})

		monterEcran(service)

		await utilisateur.click(await screen.findByRole('button', { name: 'Augmenter Objets' }))
		expect(screen.getByLabelText('Objets')).toHaveValue('2')

		await utilisateur.click(screen.getByRole('button', { name: 'Renommer la séance' }))
		const champ = screen.getByLabelText('Nom de la création')
		await utilisateur.clear(champ)
		await utilisateur.type(champ, 'mobile forêt')
		await utilisateur.click(
			within(enTeteEnEdition()).getByRole('button', {
				name: 'Renommer',
			}),
		)
		await utilisateur.click(
			within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renommer' }),
		)

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.getByLabelText('Objets')).toHaveValue('2')
	})
})

describe('EcranCloture -- titre relu depuis reference apres rafraichir (CA-FIN-10, KR-061, cloture-it6 T13)', () => {
	it('rafraichir appele une fois apres resolution : nouveau nom dans l en-tete, ancien absent', async () => {
		const utilisateur = userEvent.setup()
		let reference = 'vache'
		const detailSeance = jest.fn(async () => ({
			...creerDetail(TRENTE_MINUTES_MS),
			seance: { ...SEANCE, reference },
		}))
		const renommer = jest.fn(async (_id: string, nom: string) => {
			reference = nom
		})
		const service = creerSeanceServiceFactice({ detailSeance, renommer })

		monterEcran(service)

		await utilisateur.click(await screen.findByRole('button', { name: 'Renommer la séance' }))
		expect(detailSeance).toHaveBeenCalledTimes(1)
		const champ = screen.getByLabelText('Nom de la création')
		await utilisateur.clear(champ)
		await utilisateur.type(champ, 'mobile forêt')
		await utilisateur.click(
			within(enTeteEnEdition()).getByRole('button', {
				name: 'Renommer',
			}),
		)
		await utilisateur.click(
			within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renommer' }),
		)

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(renommer).toHaveBeenCalledWith(SEANCE.id, 'mobile forêt')
		expect(detailSeance).toHaveBeenCalledTimes(2)
		const enTete = enTeteDe('mobile forêt')
		expect(within(enTete).getByText('mobile forêt')).toBeInTheDocument()
		expect(within(enTete).queryByText('vache')).not.toBeInTheDocument()
		expect(within(enTete).getByRole('button', { name: 'Renommer la séance' })).toHaveFocus()
	})

	it('mode edition : aucun crayon, le dialogue Modifier la seance est inchange', async () => {
		const utilisateur = userEvent.setup()
		const service = creerSeanceServiceFactice({
			detailSeance: async () => creerDetail(TRENTE_MINUTES_MS, 'termine'),
		})

		monterEcran(service)

		const champPrix = await screen.findByLabelText('Prix / objet')
		expect(screen.queryByRole('button', { name: 'Renommer la séance' })).not.toBeInTheDocument()
		await utilisateur.type(champPrix, '12,50')
		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }))

		const dialogue = await screen.findByRole('dialog')
		expect(dialogue).toHaveAccessibleName('Modifier la séance ?')
		expect(within(dialogue).getByRole('button', { name: 'Modifier' })).toBeInTheDocument()
	})
})
