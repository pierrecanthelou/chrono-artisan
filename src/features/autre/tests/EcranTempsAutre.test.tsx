import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EcranCourant } from '../../../brain/Router'
import type { JourneeAutre } from '../../../brain/SeanceService'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { EcranTempsAutre } from '../components/EcranTempsAutre'

/**
 * Contrat de `EcranTempsAutre` (CA-AUT-1, CA-AUT-5, CA-AUT-6, CA-LST-1/2/6/7,
 * CA-NAV-4/5/8) — itération 1 de `autre`
 * (`.claude/raffinage/autre-it1.plan.md` §3/§5 lot 3, §7).
 *
 * Étendu it2 lot 2 (`.claude/raffinage/autre-it2.plan.md` §3/§6/§7) : retrait
 * d'un ajustement par le bouton « Retirer » + `DialogueConfirmation` unique de
 * l'écran (CA-AUT-3), annulation par les trois chemins, double clic (KR-009).
 */

const ECRAN: EcranCourant = { id: 'temps-autre', titre: 'Temps « Autre »', presentation: 'push' }

function creerJournee(surcharges: Partial<JourneeAutre> = {}): JourneeAutre {
	return {
		jour: '2026-08-03',
		mesureMs: 20 * 60_000,
		autreImposeMs: null,
		retenuMs: 20 * 60_000,
		autreEnCours: false,
		...surcharges,
	}
}

describe('EcranTempsAutre', () => {
	it('titre porte par la route, une seule sortie par fleche de retour', async () => {
		const onSortir = jest.fn()
		const seanceService = creerSeanceServiceFactice({ listerJourneesAutre: async () => [] })

		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={onSortir} />)

		await waitFor(() =>
			expect(screen.getByRole('heading', { name: 'Temps « Autre »' })).toBeInTheDocument(),
		)
		const utilisateur = userEvent.setup()
		await utilisateur.click(screen.getByRole('button', { name: 'Retour' }))
		expect(onSortir).toHaveBeenCalledTimes(1)
	})

	it('etat vide : une ligne d amorce non desactivee, texte exact du contrat de design', async () => {
		const seanceService = creerSeanceServiceFactice({ listerJourneesAutre: async () => [] })

		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />)

		await waitFor(() =>
			expect(
				screen.getByText(
					'Pas encore de journée enregistrée — elle apparaît dès ta première séance.',
				),
			).toBeInTheDocument(),
		)
		// Non désactivée : aucune trace du libellé de refus CA-AUT-6.
		expect(
			screen.queryByText("Arrête « Autre » avant d'ajuster ce jour."),
		).not.toBeInTheDocument()
	})

	it('liste antichronologique deja triee par le service : rendue dans son ordre, aucun tri local', async () => {
		const journees = [
			creerJournee({ jour: '2026-08-05' }),
			creerJournee({ jour: '2026-08-01' }),
		]
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => journees,
		})

		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />)

		const lignes = await screen.findAllByRole('listitem')
		expect(lignes).toHaveLength(2)
		expect(lignes[0]).toHaveTextContent('mer. 5 août')
		expect(lignes[1]).toHaveTextContent('sam. 1 août')
	})

	it('poser une duree appelle ajusterAutreDuJour puis relit la liste', async () => {
		let journees: readonly JourneeAutre[] = [
			creerJournee({ jour: '2026-08-03', retenuMs: 20 * 60_000 }),
		]
		const ajusterAutreDuJour = jest.fn(async () => {
			journees = [
				creerJournee({
					jour: '2026-08-03',
					retenuMs: 2 * 3_600_000 + 35 * 60_000,
					autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
				}),
			]
			return { ok: true as const }
		})
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => journees,
			ajusterAutreDuJour,
		})

		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />)

		const champ = await screen.findByLabelText('Temps du lun. 3 août')
		fireEvent.change(champ, { target: { value: '02:35' } })

		await waitFor(() =>
			expect(ajusterAutreDuJour).toHaveBeenCalledWith(
				'2026-08-03',
				2 * 3_600_000 + 35 * 60_000,
			),
		)
		await waitFor(() => expect(screen.getByText('Ajusté')).toBeInTheDocument())
	})

	it('affiche le libelle de refus nommant le manque, aucune navigation (CA-AUT-6)', async () => {
		const onSortir = jest.fn()
		const ajusterAutreDuJour = jest.fn()
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => [creerJournee({ autreEnCours: true })],
			ajusterAutreDuJour,
		})

		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={onSortir} />)

		await waitFor(() =>
			expect(
				screen.getByText("Arrête « Autre » avant d'ajuster ce jour."),
			).toBeInTheDocument(),
		)
		// KR-060 : un `<input type="time">` n'a JAMAIS le rôle `textbox`, donc la
		// ligne ci-dessus ne peut pas rougir. C'est celle d'après qui prouve.
		expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
		expect(document.querySelector('input[type="time"]')).not.toBeInTheDocument()
		expect(ajusterAutreDuJour).not.toHaveBeenCalled()
		expect(onSortir).not.toHaveBeenCalled()
	})

	/**
	 * Radix arme l'écouteur de fermeture par pointeur (voile) dans un
	 * `setTimeout(…, 0)` — même précédent que `DialogueConfirmation.test.tsx` /
	 * `EcranCloture.test.tsx` : sans ce vidage, le clic hors du dialogue serait
	 * tiré avant que quiconque écoute. Horloge réelle (aucun `useFakeTimers`
	 * dans ce fichier).
	 */
	async function armerLesEcouteursVoile(): Promise<void> {
		await new Promise((resolve) => {
			setTimeout(resolve, 0)
		})
	}

	it('retirer puis confirmer restitue le temps mesure sur la ligne', async () => {
		let journees: readonly JourneeAutre[] = [
			creerJournee({
				jour: '2026-08-03',
				mesureMs: 20 * 60_000,
				retenuMs: 2 * 3_600_000 + 35 * 60_000,
				autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
			}),
		]
		const ajusterAutreDuJour = jest.fn(async () => {
			journees = [creerJournee({ jour: '2026-08-03', retenuMs: 20 * 60_000 })]
			return { ok: true as const }
		})
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => journees,
			ajusterAutreDuJour,
		})

		const utilisateur = userEvent.setup()
		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />)

		const boutonRetirer = await screen.findByRole('button', { name: "Retirer l'ajustement" })
		await utilisateur.click(boutonRetirer)

		const boutonConfirmer = await screen.findByRole('button', { name: 'Retirer' })
		await utilisateur.click(boutonConfirmer)

		await waitFor(() => expect(ajusterAutreDuJour).toHaveBeenCalledWith('2026-08-03', null))
		await waitFor(() => expect(screen.queryByText('Ajusté')).not.toBeInTheDocument())
	})

	it('annuler le dialogue n ecrit rien et laisse la ligne inchangee', async () => {
		const cas: readonly (() => Promise<void>)[] = [
			async () => {
				await armerLesEcouteursVoile()
				fireEvent.pointerDown(document.body)
				fireEvent.click(document.body)
			},
			async () => {
				fireEvent.keyDown(document, { key: 'Escape' })
			},
			async () => {
				const utilisateur = userEvent.setup()
				await utilisateur.click(screen.getByRole('button', { name: 'Annuler' }))
			},
		]

		for (const fermer of cas) {
			const ajusterAutreDuJour = jest.fn()
			const seanceService = creerSeanceServiceFactice({
				listerJourneesAutre: async () =>
					[
						creerJournee({
							jour: '2026-08-03',
							retenuMs: 2 * 3_600_000 + 35 * 60_000,
							autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
						}),
					] as JourneeAutre[],
				ajusterAutreDuJour,
			})

			const utilisateur = userEvent.setup()
			const { unmount } = render(
				<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />,
			)

			const boutonRetirer = await screen.findByRole('button', {
				name: "Retirer l'ajustement",
			})
			await utilisateur.click(boutonRetirer)
			await screen.findByRole('dialog')

			await fermer()

			await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
			expect(ajusterAutreDuJour).not.toHaveBeenCalled()
			expect(screen.getByText('Ajusté')).toBeInTheDocument()

			unmount()
		}
	})

	it('deux clics avant resolution ne declenchent qu un appel', async () => {
		const resoudreRef: { current: (() => void) | null } = { current: null }
		const ajusterAutreDuJour = jest.fn(
			() =>
				new Promise<{ ok: true }>((resolve) => {
					resoudreRef.current = (): void => resolve({ ok: true })
				}),
		)
		const seanceService = creerSeanceServiceFactice({
			listerJourneesAutre: async () => [
				creerJournee({
					jour: '2026-08-03',
					retenuMs: 2 * 3_600_000 + 35 * 60_000,
					autreImposeMs: 2 * 3_600_000 + 35 * 60_000,
				}),
			],
			ajusterAutreDuJour,
		})

		const utilisateur = userEvent.setup()
		render(<EcranTempsAutre ecran={ECRAN} seanceService={seanceService} onSortir={() => {}} />)

		const boutonRetirer = await screen.findByRole('button', { name: "Retirer l'ajustement" })
		await utilisateur.click(boutonRetirer)

		const boutonConfirmer = await screen.findByRole('button', { name: 'Retirer' })
		await utilisateur.click(boutonConfirmer)
		await utilisateur.click(boutonConfirmer)

		expect(ajusterAutreDuJour).toHaveBeenCalledTimes(1)

		resoudreRef.current?.()
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
	})
})
