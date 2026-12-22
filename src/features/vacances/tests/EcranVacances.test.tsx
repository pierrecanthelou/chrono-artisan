import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EcranCourant } from '../../../brain/Router'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerVacancesService } from '../../../brain/VacancesService'
import type { PeriodeVacances, VacancesService } from '../../../brain/VacancesService'
import { EcranPeriodeVacances } from '../components/EcranPeriodeVacances'
import { EcranVacances } from '../components/EcranVacances'

/**
 * Contrat de `EcranVacances` (CA-LST-1, CA-LST-5, CA-LST-6) -- `.claude/
 * raffinage/vacances-it1.plan.md` §5 lot 2, §7.
 *
 * Bouchon LOCAL de `VacancesService` : le contrat n'a que `creer`/`lister`
 * à ce lot (lot 1, contrat), et aucun `brain/tests/vacancesServiceFactice.ts`
 * n'existe -- hors périmètre du lot 2 (`src/brain/tests/**` appartient au lot
 * contrat). Une fabrique locale, jamais un littéral recopié dans chaque test.
 */
function creerVacancesServiceFactice(surcharges?: Partial<VacancesService>): VacancesService {
	return {
		creer: async () => {
			throw new Error('vacancesServiceFactice -- creer non prevue par ce bouchon')
		},
		lister: async () => [],
		lire: async () => {
			throw new Error('vacancesServiceFactice -- lire non prevue par ce bouchon')
		},
		modifier: async () => {
			throw new Error('vacancesServiceFactice -- modifier non prevue par ce bouchon')
		},
		supprimer: async () => {
			throw new Error('vacancesServiceFactice -- supprimer non prevue par ce bouchon')
		},
		...surcharges,
	}
}

const ECRAN_VACANCES: EcranCourant = {
	id: 'vacances',
	titre: 'Vacances',
	presentation: 'push',
}

function creerPeriode(id: string, motif = ''): PeriodeVacances {
	return {
		id,
		dateDebut: '2026-08-10',
		dateFin: '2026-08-24',
		motif,
		creeLe: 0,
	}
}

/** Abscisse de départ des gestes -- n'importe laquelle, seul le delta compte. */
const ORIGINE_X = 300
/** Au-delà du seuil interne de `LigneBalayable` (30 px) -- franchit. */
const DELTA_FRANCHI = -60

/** Balayage complet `pointerdown → pointermove → pointerup` sur `cible`. */
function balayer(cible: HTMLElement, deltaX: number, pointerId = 1): void {
	fireEvent.pointerDown(cible, { pointerId, clientX: ORIGINE_X })
	fireEvent.pointerMove(cible, { pointerId, clientX: ORIGINE_X + deltaX })
	fireEvent.pointerUp(cible, { pointerId, clientX: ORIGINE_X + deltaX })
}

describe('EcranVacances', () => {
	it('liste vide : phrase permanente puis etat vide, dans cet ordre (CA-LST-6)', async () => {
		const service = creerVacancesServiceFactice()
		const onCreerPeriode = jest.fn()

		render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={onCreerPeriode}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		const region = await screen.findByRole('region', { name: 'Vacances' })
		const phrase = await within(region).findByText(
			'Les vacances ne sont pas du temps de travail : elles servent à ce que les graphiques ne montrent pas de vide.',
		)
		const titreVide = within(region).getByText("Aucune période enregistrée pour l'instant.")

		// Phrase permanente PUIS état vide, jamais fusionnés ni à la place l'un
		// de l'autre (registre des désaccords #4) : ordre DOM vérifié par
		// position relative dans le document.
		expect(
			phrase.compareDocumentPosition(titreVide) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()

		const boutonEnTete = screen.getByRole('button', { name: 'Créer une période' })
		const boutonEtatVide = screen.getByRole('button', {
			name: '+ Ajouter une période de vacances',
		})

		const utilisateur = userEvent.setup()
		await utilisateur.click(boutonEnTete)
		await utilisateur.click(boutonEtatVide)

		// Un seul chemin, deux affordances (CA-LST-5/CA-LST-6).
		expect(onCreerPeriode).toHaveBeenCalledTimes(2)
	})

	it('la ligne ouvre la periode qu on a touchee', async () => {
		const utilisateur = userEvent.setup()
		const onOuvrirPeriode = jest.fn()
		const service = creerVacancesServiceFactice({
			lister: async () => [creerPeriode('p1', 'Fermeture aout')],
		})

		render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={onOuvrirPeriode}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		await utilisateur.click(ligne)

		expect(onOuvrirPeriode).toHaveBeenCalledWith('p1')
	})

	it('corrige une periode et la retrouve corrigee au service, visible dans la liste', async () => {
		// La démo (§6 critère #1, CA-FRM-6) : service RÉEL sur une persistance
		// bouchon (calque `App.test.tsx` : seule la persistance est un bouchon,
		// jamais l'horloge ambiante, KR-002) -- pas de fabrique locale ici, la
		// correction traverse vraiment `VacancesService.modifier`.
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const service = creerVacancesService({ persistance, maintenant: () => 0 })
		await service.creer({
			dateDebut: '2026-08-10',
			dateFin: '2026-08-24',
			motif: 'Fermeture aout',
		})
		const [periode] = await service.lister()
		if (periode === undefined) {
			throw new Error('periode absente apres creer')
		}

		const { rerender } = render(
			<EcranPeriodeVacances
				ecran={{
					id: 'modifier-periode',
					titre: 'Modifier la période',
					presentation: 'modale',
				}}
				vacancesService={service}
				idPeriode={periode.id}
				onSortir={jest.fn()}
				onEcritureResolue={jest.fn()}
			/>,
		)

		await screen.findByDisplayValue('Fermeture aout')
		fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-09-01' } })
		await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer la période' }))

		// (a) la structure -- jamais un texte formate -- porte la correction.
		expect((await service.lire(periode.id))?.dateFin).toBe('2026-09-01')

		rerender(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		// (b) exactement une ligne pour cet id, dans la region ancree.
		const region = await screen.findByRole('region', { name: 'Vacances' })
		await within(region).findByRole('button', { name: /Fermeture aout/ })
		const lignesPourCettePeriode = within(region).getAllByRole('button', {
			name: /Fermeture aout/,
		})
		expect(lignesPourCettePeriode).toHaveLength(1)
	})
})

describe('EcranVacances -- balayage et suppression (CA-LST-3, CA-LST-4)', () => {
	it('(i) suppression : le noeud de la ligne disparait apres rafraichissement', async () => {
		const utilisateur = userEvent.setup()
		const p1 = creerPeriode('p1', 'Fermeture aout')
		const p2 = creerPeriode('p2', 'Fermeture decembre')
		// Compteur d'appels, jamais une fermeture sur un tableau muté (BUG-070) :
		// une implémentation qui relirait la même référence de tableau resterait
		// verte sur un test qui ne prouve rien.
		let appels = 0
		const supprimerMock = jest.fn(async () => {})
		const service = creerVacancesServiceFactice({
			lister: async () => (appels++ === 0 ? [p1, p2] : [p2]),
			supprimer: supprimerMock,
		})

		render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		balayer(ligne, DELTA_FRANCHI)

		// Deux periodes, donc deux boutons « Suppr. » dans le DOM (`LigneBalayable`
		// les rend tous, révélés ou non -- seul le CSS les cache) : scope sur la
		// ligne effectivement balayée.
		const elementLigne = ligne.closest('li')
		if (elementLigne === null) {
			throw new Error('ligne introuvable')
		}
		const boutonSupprimerLigne = within(elementLigne).getByRole('button', {
			name: 'Suppr.',
		})
		await utilisateur.click(boutonSupprimerLigne)

		const dialogue = await screen.findByRole('dialog')
		expect(within(dialogue).getByText('Supprimer cette période ?')).toBeInTheDocument()
		const boutonConfirmer = within(dialogue).getByRole('button', { name: 'Supprimer' })
		await utilisateur.click(boutonConfirmer)

		await waitFor(() => expect(supprimerMock).toHaveBeenCalledWith('p1'))
		await waitFor(() => expect(screen.queryByText(/Fermeture aout/)).not.toBeInTheDocument())
		expect(appels).toBe(2)
	})

	it('(ii) focus : le focus n est jamais laisse au body, restitue apres rafraichissement', async () => {
		const utilisateur = userEvent.setup()
		const p1 = creerPeriode('p1', 'Fermeture aout')
		let appels = 0
		let resoudreRafraichissement: (valeur: readonly PeriodeVacances[]) => void = () => {}
		const service = creerVacancesServiceFactice({
			lister: () => {
				appels += 1
				if (appels === 1) {
					return Promise.resolve([p1])
				}
				return new Promise<readonly PeriodeVacances[]>((resolve) => {
					resoudreRafraichissement = resolve
				})
			},
			supprimer: jest.fn(async () => {}),
		})

		const { container } = render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		balayer(ligne, DELTA_FRANCHI)
		await utilisateur.click(screen.getByRole('button', { name: 'Suppr.' }))

		const dialogue = await screen.findByRole('dialog')
		await utilisateur.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))

		// Le dialogue s'est fermé, `charger()` est en vol (bloqué) : la ligne
		// (et son bouton « Suppr. » qui a déclenché le dialogue) est donc encore
		// montée -- exactement la fenêtre où Radix restitue le focus au
		// déclencheur d'origine, avant que l'ordre 3 -> 4 n'ait eu la moindre
		// chance de s'exécuter.
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(screen.getByText(/Fermeture aout/)).toBeInTheDocument()
		expect(container.querySelector('.contenuRevele')).not.toBeNull()
		expect(document.activeElement).not.toBe(document.body)

		// Laisse le rafraîchissement résoudre : la ligne disparaît, et le focus
		// perdu (le bouton « Suppr. » démonté) retombe sur la sortie
		// accessible -- jamais sur <body>.
		resoudreRafraichissement([])
		await waitFor(() => expect(screen.queryByText(/Fermeture aout/)).not.toBeInTheDocument())
		await waitFor(() => expect(document.activeElement).not.toBe(document.body))
		expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus()
	})

	it('(iii) geste retour : referme une ligne revelee sans naviguer ; un clic simple ouvre la periode', async () => {
		const utilisateur = userEvent.setup()
		const onSortir = jest.fn()
		const onOuvrirPeriode = jest.fn()
		const service = creerVacancesServiceFactice({
			lister: async () => [creerPeriode('p1', 'Fermeture aout')],
		})
		const { container } = render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={onSortir}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={onOuvrirPeriode}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		balayer(ligne, DELTA_FRANCHI)
		expect(container.querySelector('.contenuRevele')).not.toBeNull()

		const boutonRetour = screen.getByRole('button', { name: 'Retour' })

		fireEvent.click(boutonRetour)
		// Refermée, jamais naviguée : le premier déclenchement du geste retour
		// appartient à la fermeture de la révélation (CA-LST-4).
		expect(container.querySelector('.contenuRevele')).toBeNull()
		expect(onSortir).not.toHaveBeenCalled()

		fireEvent.click(boutonRetour)
		expect(onSortir).toHaveBeenCalledTimes(1)

		// Puis un clic simple sur la ligne (fermée) ouvre bien la periode.
		await utilisateur.click(ligne)
		expect(onOuvrirPeriode).toHaveBeenCalledTimes(1)
		expect(onOuvrirPeriode).toHaveBeenCalledWith('p1')
	})

	it('balayer puis relacher ne supprime rien (CA-LST-3)', async () => {
		const supprimerMock = jest.fn(async () => {})
		const service = creerVacancesServiceFactice({
			lister: async () => [creerPeriode('p1', 'Fermeture aout')],
			supprimer: supprimerMock,
		})

		render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		balayer(ligne, DELTA_FRANCHI)

		expect(await screen.findByRole('button', { name: 'Suppr.' })).toBeInTheDocument()
		expect(supprimerMock).not.toHaveBeenCalled()
	})

	it('une revelation portant sur une periode disparue n avale pas le geste retour (KR-039 nº 1)', async () => {
		const onSortir = jest.fn()
		let periodes: readonly PeriodeVacances[] = [creerPeriode('p1', 'Fermeture aout')]
		const service = creerVacancesServiceFactice({
			lister: async () => periodes,
		})

		const { rerender } = render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={onSortir}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet={false}
			/>,
		)

		const ligne = await screen.findByRole('button', { name: /Fermeture aout/ })
		balayer(ligne, DELTA_FRANCHI)
		expect(await screen.findByRole('button', { name: 'Suppr.' })).toBeInTheDocument()

		// La periode revelee disparait AILLEURS (rafraichissement au retour au
		// sommet), sans passer par le dialogue de suppression de cet ecran.
		periodes = []
		rerender(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={onSortir}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		await screen.findByText("Aucune période enregistrée pour l'instant.")

		const boutonRetour = screen.getByRole('button', { name: 'Retour' })
		fireEvent.click(boutonRetour)
		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('un retour au sommet avec le focus sur le body rend l ancre de sortie', async () => {
		const service = creerVacancesServiceFactice({
			lister: async () => [creerPeriode('p1', 'Fermeture aout')],
		})

		const { rerender } = render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByRole('button', { name: /Fermeture aout/ })

		// Rendu initial `auSommet=true` ne focalise rien -- vérifié en amont par
		// les autres tests de ce fichier (aucun ne bascule le focus sans geste).
		;(document.activeElement as HTMLElement | null)?.blur()
		expect(document.activeElement).toBe(document.body)

		rerender(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		await waitFor(() => expect(document.activeElement).not.toBe(document.body))
		expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus()
	})

	it('un retour au sommet ne vole pas un focus deja pose ailleurs qu au body', async () => {
		let appelsListe = 0
		const service = creerVacancesServiceFactice({
			lister: async () => {
				appelsListe += 1
				return [creerPeriode('p1', 'Fermeture aout')]
			},
		})

		const { rerender } = render(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet={false}
			/>,
		)

		await screen.findByRole('button', { name: /Fermeture aout/ })
		expect(appelsListe).toBe(1)

		// Focus deliberement pose ailleurs qu au body -- la garde
		// `activeElement === document.body` doit empecher l effet de le voler.
		const boutonCreer = screen.getByRole('button', { name: 'Créer une période' })
		boutonCreer.focus()
		expect(document.activeElement).toBe(boutonCreer)

		rerender(
			<EcranVacances
				ecran={ECRAN_VACANCES}
				vacancesService={service}
				onSortir={jest.fn()}
				onCreerPeriode={jest.fn()}
				onOuvrirPeriode={jest.fn()}
				auSommet
			/>,
		)

		// Attend que le rafraichissement declenche par `useRafraichirAuRetour`
		// (KR-053) ait bien resolu -- donc que l effet de restitution ait eu sa
		// chance de s executer -- avant de verifier que le focus n a pas bouge.
		await waitFor(() => expect(appelsListe).toBe(2))
		expect(document.activeElement).toBe(boutonCreer)
	})
})
