import { act, fireEvent, render, waitFor, within } from '@testing-library/react'
import type { RenderResult } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { creerEventBus } from '../../../brain/EventBus'
import { creerModeleService } from '../../../brain/ModeleService'
import {
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
	cleChronoIntervalleActif,
	cleJournee,
	cleSeanceCourante,
} from '../../../brain/persistenceKeys'
import type { EcranCourant } from '../../../brain/Router'
import {
	creerSeanceService,
	type CumulJour,
	type IntervalleActif,
	type Seance,
} from '../../../brain/SeanceService'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import {
	creerPersistanceFactice,
	type PersistanceFactice,
} from '../../../brain/tests/persistanceFactice'
import { creerSeanceServiceFactice } from '../../../brain/tests/seanceServiceFactice'
import { cleJour, type Horloge } from '../../../brain/utils/temps'
import { EcranAccueil } from '../components/EcranAccueil'
import { formaterDateCourte } from '../utils/dateCourte'

/**
 * Tests de composant de l'écran Accueil.
 *
 * Itération 16 (.claude/raffinage/chronometre-it16.plan.md §3.1/§7, KR-061) :
 * l'écran rend désormais TOUJOURS deux régions, « Nouvelle création » et
 * « Séances en cours ». Toute requête de ce fichier est ancrée par `within()`
 * sur l'une des deux (`ancrerFormulaire`/`ancrerZone` ci-dessous) plutôt que
 * par le `screen` global — plus jamais de risque qu'une proposition et une carte
 * de séance, homonymes, se fassent lire l'une pour l'autre. Le seul import
 * volontairement absent de ce fichier est `screen` : chaque requête porte la
 * preuve de sa région.
 *
 * **2026-08-28, demande utilisatrice** : le bloc « Les créations les plus
 * courantes » est retiré. Les quatre tests qui portaient sur lui seul partent
 * avec — dont celui de l'homonymie pastille/carte (KR-061), qui n'a plus de
 * sujet : la région formulaire ne rend plus qu'un seul bouton. L'ancrage
 * `within()` reste la règle du fichier, il n'est simplement plus éprouvé par ce
 * cas-là.
 */

const NOM_BOUTON_BLOQUE = 'Choisis un nom de création'
const NOM_BOUTON_PRET = 'Démarrer'
const NOM_BOUTON_AUTRE_ACTIF = 'Arrêter « Autre » · Autre, en cours'
const LIBELLE_AUTRE = 'Autre'
const TITRE_SANS_REFERENCE = 'Quelle création ?'
const TEXTE_PLACARD = 'Démarre une création ci-dessus pour la voir ici.'
const REGION_FORMULAIRE = 'Nouvelle création'
const REGION_SEANCES = 'Séances en cours'

const ECRAN_ACCUEIL: EcranCourant = { id: 'accueil', titre: 'Accueil', presentation: 'racine' }

const T0 = 1_785_000_000_000
const DIX_MINUTES_MS = 10 * 60 * 1000

/** Horloge injectée, pilotée à la main — jamais l'horloge ambiante. */
function creerHorlogePilotee(instantInitial: number): {
	maintenant: Horloge
	avancerDe(ms: number): void
} {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

/**
 * `modeleService` par défaut : le bouchon (`suggestionsCatalogue` → `[]`), pas
 * un `ModeleService` réel — la grande majorité des tests de ce fichier ne
 * portent pas sur les propositions. Les quelques tests qui exercent réellement
 * le vivier construisent leur propre `ModeleService` réel.
 */
function monter(persistance: PersistanceFactice = creerPersistanceFactice(), instantInitial = T0) {
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(instantInitial)
	const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	const modeleService = creerModeleServiceFactice()
	return { persistance, bus, horloge, service, modeleService }
}

/**
 * Ancre `within()` sur la région « Nouvelle création » (§3.1 du plan it16,
 * KR-061) : attend son apparition (async — la porte de chargement unique la
 * rend absente tant que les deux lectures n'ont pas résolu), puis rend une
 * portée de requêtes qui ne peut plus lire un nœud de l'autre région.
 */
async function ancrerFormulaire(vue: RenderResult): Promise<ReturnType<typeof within>> {
	return within(await vue.findByRole('region', { name: REGION_FORMULAIRE }))
}

/** Symétrique d'`ancrerFormulaire`, sur « Séances en cours ». */
async function ancrerZone(vue: RenderResult): Promise<ReturnType<typeof within>> {
	return within(await vue.findByRole('region', { name: REGION_SEANCES }))
}

/**
 * Cumul de l'EN-TÊTE, jamais une durée de carte — itération 15.
 *
 * Depuis que chaque carte de séance affiche son propre chrono, un texte de durée
 * peut apparaître deux fois : le cumul du jour et la durée d'une création qui
 * vaut la même chose. Ancré sur `.cumul`, la classe du bloc d'en-tête
 * (`BlocCumulJour.module.css`).
 */
function cumulEnTete(): string | null {
	return document.body.querySelector('.cumul')?.textContent ?? null
}

describe('EcranAccueil', () => {
	it('le bouton ne demarre rien tant que le nom de creation est vide', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const espionCreerEtDemarrer = jest.spyOn(service, 'creerEtDemarrer')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const bouton = await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_BLOQUE })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')

		await utilisateur.click(bouton)
		expect(espionCreerEtDemarrer).not.toHaveBeenCalled()

		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, '   ')
		expect(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_BLOQUE })).toHaveAttribute(
			'aria-disabled',
			'true',
		)

		await utilisateur.keyboard('{Enter}')
		expect(espionCreerEtDemarrer).not.toHaveBeenCalled()
	})

	it('un echec d ecriture ne laisse aucune rejection non geree et garde le formulaire intact', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		persistance.armerPanne(cleChronoIntervalleActif())
		const { service, modeleService } = monter(persistance)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		// Le rejet est rattrapé au bord (EcranAccueil.handleSoumission) : rien n'est
		// jeté sur le test-runner, et le champ garde sa saisie puisque rien n'a été
		// persisté (ecrireAtomiquement est tout ou rien). Le verrou (KR-009) se
		// relâche dans le `finally` même sur rejet.
		const bouton = await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_PRET })
		expect(bouton).not.toHaveAttribute('aria-disabled')
		expect(bouton).not.toHaveAttribute('aria-busy')
		expect(champ).toHaveValue('vache')
		expect(persistance.instantane()).toEqual({})
	})

	it('deux clics rapides sur Demarrer ne creent qu une seule seance', async () => {
		// `fireEvent.click`, jamais `userEvent` : `userEvent` sérialise ses
		// interactions et ne peut donc pas reproduire deux clics dans le même tick.
		const utilisateur = userEvent.setup()
		const { persistance, service, modeleService } = monter()
		const espionCreerEtDemarrer = jest.spyOn(service, 'creerEtDemarrer')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')

		const bouton = zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET })

		fireEvent.click(bouton)
		fireEvent.click(bouton)

		expect(espionCreerEtDemarrer).toHaveBeenCalledTimes(1)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByText('vache')

		expect(espionCreerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(
			Object.keys(persistance.instantane()).filter((cle) => cle.startsWith(PREFIXE_SEANCE)),
		).toHaveLength(1)
	})

	it('deux Entree rapides ne creent qu une seule seance', async () => {
		const utilisateur = userEvent.setup()
		const { persistance, service, modeleService } = monter()
		const espionCreerEtDemarrer = jest.spyOn(service, 'creerEtDemarrer')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')

		fireEvent.keyDown(champ, { key: 'Enter' })
		fireEvent.keyDown(champ, { key: 'Enter' })

		expect(espionCreerEtDemarrer).toHaveBeenCalledTimes(1)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByText('vache')

		expect(espionCreerEtDemarrer).toHaveBeenCalledTimes(1)
		expect(
			Object.keys(persistance.instantane()).filter((cle) => cle.startsWith(PREFIXE_SEANCE)),
		).toHaveLength(1)
	})

	it('tuer puis relancer l app pendant une pause restitue la meme carte, sans intervalle actif', async () => {
		// Horloge et persistance partagées avant/après « redémarrage ».
		const persistance = creerPersistanceFactice()
		const horloge = creerHorlogePilotee(T0)
		const busAvant = creerEventBus()
		const serviceAvant = creerSeanceService({
			persistance,
			bus: busAvant,
			maintenant: horloge.maintenant,
		})
		const modeleService = creerModeleServiceFactice()

		const utilisateur = userEvent.setup()
		const premiereMonte = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={serviceAvant}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaireAvant = await ancrerFormulaire(premiereMonte)
		const champ = zoneFormulaireAvant.getByRole('combobox', {
			name: 'Référence de la création',
		})
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaireAvant.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeancesAvant = await ancrerZone(premiereMonte)
		const boutonCarte = await zoneSeancesAvant.findByRole('button', {
			name: 'Pause · vache, en cours',
		})

		horloge.avancerDe(DIX_MINUTES_MS)

		await utilisateur.click(boutonCarte)
		await zoneSeancesAvant.findByRole('button', { name: 'Reprendre vache, en pause' })

		// « L'app est tuée » : démontage complet des composants.
		premiereMonte.unmount()

		const busApres = creerEventBus()
		const serviceApres = creerSeanceService({
			persistance,
			bus: busApres,
			maintenant: horloge.maintenant,
		})

		const secondeMonte = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={serviceApres}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeancesApres = await ancrerZone(secondeMonte)
		expect(
			await zoneSeancesApres.findByRole('button', { name: 'Reprendre vache, en pause' }),
		).toBeInTheDocument()
		expect(await serviceApres.intervalleActif()).toBeNull()
		expect((await serviceApres.seanceCourante())?.statut).toBe('pause')
	})

	it('la carte bascule vers demarre au clic sur une seance en pause (CA-CHR-5, critere 2)', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		const boutonDemarre = await zoneSeances.findByRole('button', {
			name: 'Pause · vache, en cours',
		})
		horloge.avancerDe(DIX_MINUTES_MS)
		await utilisateur.click(boutonDemarre)

		const boutonPause = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, en pause',
		})
		horloge.avancerDe(DIX_MINUTES_MS)
		await utilisateur.click(boutonPause)

		expect(
			await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		const intervalle = await service.intervalleActif()
		expect(intervalle).not.toBeNull()
		expect(intervalle?.debut).toBe(T0 + DIX_MINUTES_MS + DIX_MINUTES_MS)
		expect((await service.seanceCourante())?.statut).toBe('demarre')
	})

	it('un echec de bascule affiche le message sous la carte et garde l etat intact', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const { service, horloge, modeleService } = monter(persistance)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		const boutonCarte = await zoneSeances.findByRole('button', {
			name: 'Pause · vache, en cours',
		})

		horloge.avancerDe(DIX_MINUTES_MS)
		persistance.armerPanne(cleChronoIntervalleActif())

		await utilisateur.click(boutonCarte)

		expect(await zoneSeances.findByRole('alert')).toHaveTextContent(
			"Échec de l'enregistrement. Réessaie.",
		)

		expect(
			zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		expect(await persistance.keys(PREFIXE_JOURNEE)).toEqual([])

		await utilisateur.click(
			zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' }),
		)

		expect(
			await zoneSeances.findByRole('button', { name: 'Reprendre vache, en pause' }),
		).toBeInTheDocument()
		expect(zoneSeances.queryByRole('alert')).not.toBeInTheDocument()
		const jour = cleJour(T0)
		expect(
			await persistance.get(cleJournee(jour, (await service.seanceCourante())?.id ?? '')),
		).not.toBeNull()
	})

	it('une pause reussie n affiche jamais l echec de bascule quand le cumul echoue', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()
		jest.spyOn(service, 'cumulDuJour').mockRejectedValue(new Error('lecture indisponible'))

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		const boutonCarte = await zoneSeances.findByRole('button', {
			name: 'Pause · vache, en cours',
		})
		horloge.avancerDe(DIX_MINUTES_MS)
		await utilisateur.click(boutonCarte)

		expect(
			await zoneSeances.findByRole('button', { name: 'Reprendre vache, en pause' }),
		).toBeInTheDocument()
		expect(zoneSeances.queryByRole('alert')).not.toBeInTheDocument()
		expect((await service.seanceCourante())?.statut).toBe('pause')
	})

	it('porte de chargement unique : le bloc n apparait jamais apres le premier rendu', async () => {
		let resoudreSeanceCourante: (valeur: Seance | null) => void = () => {}
		const promesseSeanceCourante = new Promise<Seance | null>((resolve) => {
			resoudreSeanceCourante = resolve
		})
		let resoudreIntervalleActif: (valeur: IntervalleActif | null) => void = () => {}
		const promesseIntervalleActif = new Promise<IntervalleActif | null>((resolve) => {
			resoudreIntervalleActif = resolve
		})
		let resoudreVivier: (valeur: readonly string[]) => void = () => {}
		const promesseVivier = new Promise<readonly string[]>((resolve) => {
			resoudreVivier = resolve
		})

		const service = creerSeanceServiceFactice({
			seanceCourante: () => promesseSeanceCourante,
			intervalleActif: () => promesseIntervalleActif,
			cumulDuJour: async () => ({
				jour: cleJour(T0),
				totalMs: 0,
				autreImposeMs: null,
				autreEnCours: false,
			}),
		})
		const modeleService = creerModeleServiceFactice({
			suggestionsCatalogue: () => promesseVivier,
		})

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		// Pas encore de région : aucune requête ancrée n'est possible tant que la
		// porte de chargement n'a pas résolu — requête bornée à CE rendu, jamais
		// au `screen` global.
		expect(vue.queryByText(TITRE_SANS_REFERENCE)).not.toBeInTheDocument()

		await act(async () => {
			resoudreSeanceCourante(null)
			resoudreIntervalleActif(null)
			for (let tour = 0; tour < 20; tour += 1) {
				await Promise.resolve()
			}
		})

		expect(vue.queryByText(TITRE_SANS_REFERENCE)).not.toBeInTheDocument()

		resoudreVivier(['vache'])

		const zoneFormulaire = await ancrerFormulaire(vue)
		expect(await zoneFormulaire.findByText(TITRE_SANS_REFERENCE)).toBeInTheDocument()
		expect(
			zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' }),
		).toBeInTheDocument()
	})

	it('une creation archivee quitte les propositions pendant que l ecran reste monte (KR-028)', async () => {
		const { persistance, service, horloge } = monter()
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: service,
		})

		const seance = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(seance.id)
		await persistance.remove(cleSeanceCourante())
		const creation = await modeleService.creer('vache', 10)
		if (creation.statut !== 'cree') {
			throw new Error('test setup: creation du modele attendue')
		}

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		// Avant archivage, « vache » est bien au vivier : le menu la propose.
		fireEvent.change(champ, { target: { value: 'vach' } })
		const optionsAvant = await vue.findAllByRole('option')
		expect(optionsAvant).toHaveLength(1)
		expect(optionsAvant[0]).toHaveTextContent('vache')
		fireEvent.change(champ, { target: { value: '' } })

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet={false}
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await modeleService.archiver(creation.modele.id)

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		// Le retour sur l'écran (auSommet false -> true) relit le vivier : la
		// création archivée en a disparu, et le menu ne la propose plus.
		fireEvent.change(champ, { target: { value: 'vach' } })
		await waitFor(() => expect(vue.queryAllByRole('option')).toHaveLength(0))
		expect(await zoneFormulaire.findByText(TITRE_SANS_REFERENCE)).toBeInTheDocument()
	})

	/**
	 * Branche « aucune séance active » — CA-CHR-8, KR-009 étendu. Le contrôle
	 * « Autre » vit désormais entièrement dans « Séances en cours » (D4 du plan
	 * it16) : la zone n'a aucun occupant, son 1er emplacement porte donc le
	 * placard tant qu'Autre ne tourne pas.
	 */
	it('aller-retour complet Autre sans seance : demarrer, arreter, redemarrer, sans etat incoherent', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const espionDemarrerAutre = jest.spyOn(service, 'demarrerAutre')
		const espionArreterAutre = jest.spyOn(service, 'arreterAutre')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		expect(
			await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_BLOQUE }),
		).toBeInTheDocument()
		expect(zoneSeances.getByText(TEXTE_PLACARD)).toBeInTheDocument()
		const boutonAutre = zoneSeances.getByRole('button', { name: LIBELLE_AUTRE })

		await utilisateur.click(boutonAutre)
		expect(espionDemarrerAutre).toHaveBeenCalledTimes(1)

		const boutonArreterAutre = await zoneSeances.findByRole('button', {
			name: NOM_BOUTON_AUTRE_ACTIF,
		})
		expect(boutonArreterAutre).toHaveClass('aplat', 'aplatGoldActive')
		expect(boutonArreterAutre).not.toHaveClass('aplatActif', 'aplatVide')
		// Le bouton Démarrer du formulaire est indépendant d'« Autre » depuis
		// cette itération (D14) : référence toujours vide, il reste bloqué —
		// même texte que NOM_BOUTON_BLOQUE, mais c'est bien le même bouton.
		expect(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_BLOQUE })).toBeInTheDocument()
		expect(zoneSeances.queryByRole('button', { name: LIBELLE_AUTRE })).not.toBeInTheDocument()
		// « Autre » en cours et zéro occupant (état neuf, D8) : le 2e emplacement
		// porte le placard plutôt que la carte `attenteAutre`.
		expect(zoneSeances.getByText(TEXTE_PLACARD)).toBeInTheDocument()

		fireEvent.click(boutonArreterAutre)
		fireEvent.click(boutonArreterAutre)
		expect(espionArreterAutre).toHaveBeenCalledTimes(1)

		expect(
			await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_BLOQUE }),
		).toBeInTheDocument()
		const boutonAutreRestaure = await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE })
		expect(boutonAutreRestaure).toHaveClass('toneNeutral')
		expect(
			zoneSeances.queryByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF }),
		).not.toBeInTheDocument()

		await utilisateur.click(boutonAutreRestaure)
		expect(espionDemarrerAutre).toHaveBeenCalledTimes(2)
		expect(
			await zoneSeances.findByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF }),
		).toBeInTheDocument()
	})

	it('depuis une seance active, Autre occupe le hero et la carte se replie en ligne compacte, un tap reprend et arrete Autre', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })
		horloge.avancerDe(DIX_MINUTES_MS)

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))

		const boutonArreterAutre = await zoneSeances.findByRole('button', {
			name: NOM_BOUTON_AUTRE_ACTIF,
		})
		expect(boutonArreterAutre).toHaveClass('aplat', 'aplatGoldActive')
		expect(
			zoneSeances.queryByRole('button', { name: 'Arrêter « Autre »' }),
		).not.toBeInTheDocument()
		expect(boutonArreterAutre.querySelector('.pastille')).not.toBeNull()

		const carteEnAttente = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, arrête « Autre »',
		})
		expect(carteEnAttente).toHaveClass('carte', 'carteAttenteAutre')
		expect(carteEnAttente.querySelector('.pastilleActive')).toBeNull()
		expect(carteEnAttente.querySelector('.pastille')).not.toBeNull()
		expect(carteEnAttente).not.toHaveAttribute('aria-disabled')
		expect(zoneSeances.getByText('vache')).toBeInTheDocument()
		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0 + DIX_MINUTES_MS,
		})
		expect((await service.seanceCourante())?.statut).toBe('pause')

		horloge.avancerDe(DIX_MINUTES_MS)

		await utilisateur.click(carteEnAttente)

		expect(
			await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		expect(await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE })).toBeInTheDocument()
		expect((await service.seanceCourante())?.statut).toBe('demarre')
		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'seance', idSeance: (await service.seanceCourante())?.id },
			debut: T0 + DIX_MINUTES_MS + DIX_MINUTES_MS,
		})
	})

	/**
	 * Test nommé it16 (§7) — CA-CHR-8 : aller-retour complet démarrer/arrêter
	 * Autre depuis une séance active, chaque bascule remet chaque action au bon
	 * rang, jamais un état intermédiaire incohérent (§8 D11 : les DEUX
	 * emplacements de la zone, jamais le Démarrer du formulaire).
	 */
	it('l aller-retour Autre remet chaque action au bon rang', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const espionArreterAutre = jest.spyOn(service, 'arreterAutre')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))
		const boutonArreterAutre = await zoneSeances.findByRole('button', {
			name: NOM_BOUTON_AUTRE_ACTIF,
		})
		const carteEnAttente = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, arrête « Autre »',
		})
		expect(carteEnAttente).toHaveClass('carteAttenteAutre')

		await utilisateur.click(boutonArreterAutre)
		expect(espionArreterAutre).toHaveBeenCalledTimes(1)

		const cartePleine = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, en pause',
		})
		expect(cartePleine).toHaveClass('carte')
		expect(cartePleine).not.toHaveClass('carteAttenteAutre')
		expect(await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE })).toBeInTheDocument()
		expect(
			zoneSeances.queryByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF }),
		).not.toBeInTheDocument()
		expect(await service.intervalleActif()).toBeNull()
		expect((await service.seanceCourante())?.statut).toBe('pause')

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))
		expect(
			await zoneSeances.findByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF }),
		).toBeInTheDocument()
		expect(
			await zoneSeances.findByRole('button', { name: 'Reprendre vache, arrête « Autre »' }),
		).toHaveClass('carteAttenteAutre')
	})

	it('conserve le focus dans la ligne d action apres chaque bascule Autre, jamais sur document.body', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))
		const boutonArreterAutre = await zoneSeances.findByRole('button', {
			name: NOM_BOUTON_AUTRE_ACTIF,
		})
		expect(document.activeElement).not.toBe(document.body)
		expect(boutonArreterAutre).toHaveFocus()

		const carteEnAttente = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, arrête « Autre »',
		})
		await utilisateur.click(carteEnAttente)
		const cartePleineEnCours = await zoneSeances.findByRole('button', {
			name: 'Pause · vache, en cours',
		})
		expect(document.activeElement).not.toBe(document.body)
		expect(cartePleineEnCours).toHaveFocus()

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))
		const boutonArreterAutre2 = await zoneSeances.findByRole('button', {
			name: NOM_BOUTON_AUTRE_ACTIF,
		})
		await utilisateur.click(boutonArreterAutre2)
		const cartePleineEnPause = await zoneSeances.findByRole('button', {
			name: 'Reprendre vache, en pause',
		})
		expect(document.activeElement).not.toBe(document.body)
		expect(cartePleineEnPause).toHaveFocus()
	})

	it('ne force jamais le focus sur la carte au montage, meme avec une seance deja active', async () => {
		const { service, modeleService } = monter()
		await service.creerEtDemarrer('vache')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })
		expect(document.activeElement).toBe(document.body)
	})

	/**
	 * D14 du plan it16 : le sous-bouton « Démarrer {référence} » qui absorbait
	 * Autre depuis le formulaire est retiré — le bouton Démarrer compact, seul
	 * et unique, absorbe désormais Autre lui-même (`SeanceService.creerEtDemarrer`,
	 * inchangé depuis it5), sans distinguer ses deux appelants historiques.
	 */
	it('Autre actif sans seance, une reference saisie : le bouton Demarrer la cree et absorbe Autre', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		await utilisateur.click(await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE }))
		await zoneSeances.findByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF })

		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')

		const boutonDemarrer = await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_PRET })
		expect(boutonDemarrer).not.toHaveAttribute('aria-disabled')

		await utilisateur.click(boutonDemarrer)

		expect(
			await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		expect((await service.seanceCourante())?.statut).toBe('demarre')
		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'seance', idSeance: (await service.seanceCourante())?.id },
			debut: T0,
		})
	})

	it('un echec de demarrerAutre affiche le message sous la carte et garde la seance demarree', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const { service, modeleService } = monter(persistance)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })

		persistance.armerPanne(cleChronoIntervalleActif())

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))

		expect(await zoneSeances.findByRole('alert')).toHaveTextContent(
			"Échec de l'enregistrement. Réessaie.",
		)
		expect(
			zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		expect(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE })).toBeInTheDocument()
		expect((await service.seanceCourante())?.statut).toBe('demarre')
	})

	/**
	 * BUG-013 (revue de PR it5) — comportement revu à l'itération 16 : la zone
	 * « Séances en cours » est désormais TOUJOURS montée (D4 du plan it16), il
	 * n'existe donc plus de branche sans slot pour `messageEchecBascule` — le
	 * message s'affiche immédiatement, plutôt que de rester en mémoire pour se
	 * rendre faussement plus tard. Ce test épingle la partie qui reste vraie du
	 * bug d'origine : une création réussie efface le message d'une bascule
	 * Autre précédente, elle ne le laisse jamais traîner.
	 */
	it('un echec de demarrerAutre en branche A ne laisse aucun message residuel une fois la seance creee', async () => {
		const utilisateur = userEvent.setup()
		const persistance = creerPersistanceFactice()
		const { service, modeleService } = monter(persistance)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		persistance.armerPanne(cleChronoIntervalleActif())

		await utilisateur.click(await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE }))

		expect(await zoneSeances.findByRole('alert')).toHaveTextContent(
			"Échec de l'enregistrement. Réessaie.",
		)
		expect(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE })).toBeInTheDocument()

		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		expect(
			await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()
		expect(zoneSeances.queryByRole('alert')).not.toBeInTheDocument()
	})

	it('journee sans entree rend "0 min"', async () => {
		const { service, modeleService } = monter()

		render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		await waitFor(() => expect(cumulEnTete()).toBe('0 min'))
		expect(cumulEnTete()).not.toBe('0 h 00')
	})

	it('la date et le cumul affiches proviennent du meme jour', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()
		const jour = cleJour(T0)
		const dateAttendue = formaterDateCourte(jour)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		expect(await vue.findByText(dateAttendue)).toBeInTheDocument()
		expect(cumulEnTete()).toBe('0 min')

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })

		horloge.avancerDe(25 * 60 * 1000)

		expect(cumulEnTete()).toBe('0 min')

		await utilisateur.click(
			zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' }),
		)
		await zoneSeances.findByRole('button', { name: 'Reprendre vache, en pause' })

		await waitFor(() => expect(cumulEnTete()).toBe('25 min'))
		expect(vue.getByText(dateAttendue)).toBeInTheDocument()
		expect(vue.queryByText('0 min')).not.toBeInTheDocument()
	})

	it('l en-tete ne porte aucun cumul tant que la lecture est en vol', async () => {
		let resoudreCumul: (valeur: CumulJour) => void = () => {}
		const promesseCumul = new Promise<CumulJour>((resolve) => {
			resoudreCumul = resolve
		})
		const service = creerSeanceServiceFactice({ cumulDuJour: () => promesseCumul })
		const modeleService = creerModeleServiceFactice()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		expect(vue.queryByText('0 min')).not.toBeInTheDocument()
		const entete = vue.getByRole('button', { name: 'Ouvrir le menu' }).closest('header')
		expect(entete?.children).toHaveLength(1)

		resoudreCumul({
			jour: cleJour(T0),
			totalMs: 45 * 60 * 1000,
			autreImposeMs: null,
			autreEnCours: false,
		})

		expect(await vue.findByText('45 min')).toBeInTheDocument()
		expect(vue.getByText(formaterDateCourte(cleJour(T0)))).toBeInTheDocument()
	})

	it('le menu se resserre a la saisie sur une sous chaine', async () => {
		const utilisateur = userEvent.setup()
		const { persistance, service, horloge } = monter()
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: service,
		})

		async function chronometrer(reference: string): Promise<void> {
			const seance = await service.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await service.pauser(seance.id)
			horloge.avancerDe(DIX_MINUTES_MS)
		}

		await chronometrer('vache')
		await chronometrer('lapin')
		await chronometrer('mobile foret')
		await persistance.remove(cleSeanceCourante())
		await modeleService.creer('vache', 10)
		await modeleService.creer('lapin', 10)
		await modeleService.creer('mobile foret', 10)
		await modeleService.creer('Ourson à bascule', 10)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		expect(vue.queryByRole('listbox')).not.toBeInTheDocument()

		await utilisateur.type(champ, 'bascule')

		const options = await vue.findAllByRole('option')
		expect(options).toHaveLength(1)
		expect(options[0]).toHaveTextContent('Ourson à bascule')
	})

	/**
	 * Test nommé it16 (§7, point 22, KR-058) — le plafond du menu resserre à 4
	 * (`LIMITE_PROPOSITIONS`, `FormulaireCreation.tsx`), le bouton Démarrer
	 * compact ayant repris la hauteur cédée par l'ancien menu à 5.
	 */
	it('le nombre d options rendues ne depasse jamais le plafond', async () => {
		const utilisateur = userEvent.setup()
		const { persistance, service, horloge } = monter()
		const modeleService = creerModeleService({
			persistance,
			maintenant: horloge.maintenant,
			seances: service,
		})

		for (let i = 1; i <= 12; i += 1) {
			await modeleService.creer(`cochon ${i}`, 10)
		}

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'cochon')

		const options = await vue.findAllByRole('option')
		expect(options.length).toBeLessThanOrEqual(4)
		expect(options).toHaveLength(4)
	})

	/**
	 * Test nommé it16 (§7, critère #1) — la région « Nouvelle création » est
	 * TOUJOURS affichée, y compris quand la zone porte des séances : plus de
	 * ternaire entre le formulaire et la zone (CA-CHR-2 amendé, D10).
	 */
	it('le formulaire reste affiche quand des seances occupent la zone', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(vache.id)
		await service.creerEtDemarrer('mouton')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		expect(
			await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_BLOQUE }),
		).toBeInTheDocument()
		expect(
			await zoneSeances.findByRole('button', { name: /Pause · mouton, en cours/ }),
		).toBeInTheDocument()
		expect(
			await zoneSeances.findByRole('button', { name: /Reprendre vache, en pause/ }),
		).toBeInTheDocument()
	})

	/**
	 * Test nommé it16 (§7, critère #2) — non-régression du 2026-08-23 : clôturer
	 * la séance mise en avant depuis un autre écran (Cloture) ne fait plus
	 * disparaître les séances qui restent en pause, l'écran ayant cessé de
	 * brancher sur « existe-t-il une séance courante ».
	 */
	it('cloturer la seance en avant ne fait pas disparaitre les seances en pause restantes (regression 2026-08-23)', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: /Pause · mouton, en cours/ })

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet={false}
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		// La séance mise en avant (mouton) est clôturée depuis l'écran de clôture,
		// pas depuis cet écran.
		await service.terminer(mouton.id, { quantite: 1, prixUnitaire: 20 })

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		// Le bouton Démarrer du formulaire ne signale rien (indépendant de la
		// zone) : c'est la disparition de mouton qu'il faut attendre.
		await waitFor(() => expect(zoneSeances.queryByText('mouton')).not.toBeInTheDocument())
		expect(
			zoneSeances.getByRole('button', { name: /Reprendre vache, en pause/ }),
		).toBeInTheDocument()
		expect(vache.id).not.toBe(mouton.id)
	})

	/**
	 * Test nommé it16 (§7, critère #5) — la zone sans occupant porte le placard,
	 * jamais un blanc, dans les deux régimes d'« Autre » (D5, D8).
	 */
	it('la zone sans occupant affiche le placard, jamais un blanc', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)

		// « Autre » à l'arrêt, zéro occupant : placard au 1er emplacement.
		expect(await zoneSeances.findByText(TEXTE_PLACARD)).toBeInTheDocument()
		expect(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE })).toBeInTheDocument()

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))
		await zoneSeances.findByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF })

		// « Autre » en cours, zéro occupant (état neuf D8) : placard au 2e
		// emplacement, jamais la carte `attenteAutre` (aucune séance à montrer).
		expect(zoneSeances.getByText(TEXTE_PLACARD)).toBeInTheDocument()
		expect(zoneSeances.queryByText(/Reprendre .* arrête/)).not.toBeInTheDocument()
	})
})

/**
 * Burger d'en-tête — contrat consommé par la racine de composition
 * (`production` it1, CA-NAV-1). Hors des deux régions nommées (il vit dans le
 * `<header>` de `CoquilleEcran`) : les requêtes restent bornées à CE rendu,
 * jamais au `screen` global.
 */
describe('EcranAccueil — burger d en-tete', () => {
	it('le burger est actif et appelle onOuvrirMenu, sans rien ecrire', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const onOuvrirMenu = jest.fn()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={onOuvrirMenu}
			/>,
		)

		const burger = await vue.findByRole('button', { name: 'Ouvrir le menu' })
		expect(burger).not.toHaveAttribute('aria-disabled')

		await utilisateur.click(burger)

		expect(onOuvrirMenu).toHaveBeenCalledTimes(1)
		expect(await service.seanceCourante()).toBeNull()
	})

	it('le burger appelle onOuvrirMenu aussi en branche B, seance active', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const onOuvrirMenu = jest.fn()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={onOuvrirMenu}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })

		await utilisateur.click(vue.getByRole('button', { name: 'Ouvrir le menu' }))

		expect(onOuvrirMenu).toHaveBeenCalledTimes(1)
		expect((await service.seanceCourante())?.statut).toBe('demarre')
		expect(await service.intervalleActif()).not.toBeNull()
	})
})

/**
 * Croix de clôture par carte — itération 14. Le bouton-rangée unique disparaît ;
 * chaque carte de la zone d'action porte sa propre croix, dans la région
 * « Séances en cours ».
 */
describe('EcranAccueil — croix de cloture par carte', () => {
	function nomCroix(reference: string, rang?: number, total?: number): string {
		const base = `Terminer la séance ${reference}`
		return total === undefined ? base : `${base}, ${rang} sur ${total}`
	}

	it('la croix n existe qu en branche B, dans la carte, et transmet l id de la seance', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const onTerminerSeance = jest.fn()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={onTerminerSeance}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		// Zéro occupant : aucune croix — le placard n'en porte pas.
		await zoneFormulaire.findByRole('button', { name: NOM_BOUTON_BLOQUE })
		expect(
			zoneSeances.queryByRole('button', { name: /^Terminer la séance/ }),
		).not.toBeInTheDocument()

		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))

		const croix = await zoneSeances.findByRole('button', { name: nomCroix('vache') })
		expect(croix).not.toHaveAttribute('aria-disabled')
		const carte = zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' })
		expect(croix.parentElement).toBe(carte.parentElement)
		expect(croix.parentElement).toHaveClass('enveloppe')

		expect(
			zoneSeances.queryByRole('button', { name: 'Terminer la séance' }),
		).not.toBeInTheDocument()
		const boutonAutre = zoneSeances.getByRole('button', { name: LIBELLE_AUTRE })
		expect(carte.compareDocumentPosition(boutonAutre)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

		const courante = await service.seanceCourante()
		expect(courante).not.toBeNull()
		await utilisateur.click(croix)
		expect(onTerminerSeance).toHaveBeenCalledTimes(1)
		expect(onTerminerSeance).toHaveBeenCalledWith(courante?.id)

		expect((await service.seanceCourante())?.statut).toBe('demarre')
		expect(await service.intervalleActif()).not.toBeNull()
	})

	it('chaque croix de la zone divisee vise sa propre seance, jamais la courante', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()
		const onTerminerSeance = jest.fn()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		const cochon = await service.creerEtDemarrer('cochon')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={onTerminerSeance}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · cochon, en cours, 1 sur 3' })
		const attendu = [
			{ reference: 'cochon', rang: 1, id: cochon.id },
			{ reference: 'mouton', rang: 2, id: mouton.id },
			{ reference: 'vache', rang: 3, id: vache.id },
		]

		for (const { reference, rang, id } of attendu) {
			onTerminerSeance.mockClear()
			await utilisateur.click(
				zoneSeances.getByRole('button', { name: nomCroix(reference, rang, 3) }),
			)
			expect(onTerminerSeance).toHaveBeenCalledTimes(1)
			expect(onTerminerSeance).toHaveBeenCalledWith(id)
		}

		expect(new Set(attendu.map((occupant) => occupant.id)).size).toBe(3)
		expect((await service.seanceCourante())?.id).toBe(cochon.id)
	})

	it('la croix reste presente et active pendant que Autre tourne', async () => {
		const utilisateur = userEvent.setup()
		const { service, modeleService } = monter()
		const onTerminerSeance = jest.fn()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={onTerminerSeance}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)

		const champ = zoneFormulaire.getByRole('combobox', { name: 'Référence de la création' })
		await utilisateur.type(champ, 'vache')
		await utilisateur.click(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_PRET }))
		await utilisateur.click(await zoneSeances.findByRole('button', { name: LIBELLE_AUTRE }))

		const croix = await zoneSeances.findByRole('button', { name: nomCroix('vache') })
		expect(croix).not.toHaveAttribute('aria-disabled')

		const carte = zoneSeances.getByRole('button', { name: 'Reprendre vache, arrête « Autre »' })
		expect(croix.parentElement).toBe(carte.parentElement)
		const boutonArreterAutre = zoneSeances.getByRole('button', { name: NOM_BOUTON_AUTRE_ACTIF })
		expect(boutonArreterAutre.compareDocumentPosition(carte)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)

		const courante = await service.seanceCourante()
		await utilisateur.click(croix)
		expect(onTerminerSeance).toHaveBeenCalledWith(courante?.id)
		expect((await service.intervalleActif())?.cible.type).toBe('autre')
	})
})

/**
 * Rafraîchissement au retour — corollaire KR-026 sur `useSeanceCourante`
 * (production-it2.plan.md §6 critère #6, §7, CA-NAV-6).
 */
describe('EcranAccueil — rafraichissement au retour', () => {
	it('retour a l Accueil apres cloture d une seance ouverte depuis Production : la carte disparait sans remontage', async () => {
		const { service, modeleService } = monter()
		const seance = await service.creerEtDemarrer('vache')
		const espionSeanceCourante = jest.spyOn(service, 'seanceCourante')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneFormulaire = await ancrerFormulaire(vue)
		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours' })
		const regionAvant = vue.getByRole('region', { name: 'Accueil' })

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet={false}
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)
		const lecturesAuDepart = espionSeanceCourante.mock.calls.length

		await service.terminer(seance.id, { quantite: 1, prixUnitaire: 20 })

		expect(espionSeanceCourante).toHaveBeenCalledTimes(lecturesAuDepart)
		expect(
			zoneSeances.getByRole('button', { name: 'Pause · vache, en cours' }),
		).toBeInTheDocument()

		vue.rerender(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		// Le bouton Démarrer du formulaire est indépendant de la zone depuis it16
		// (D14) : il n'est plus le signal de refresh. C'est la disparition de la
		// carte, ou l'apparition du placard, qu'il faut attendre.
		await zoneSeances.findByText(TEXTE_PLACARD)
		expect(zoneFormulaire.getByRole('button', { name: NOM_BOUTON_BLOQUE })).toBeInTheDocument()
		expect(espionSeanceCourante.mock.calls.length).toBeGreaterThan(lecturesAuDepart)
		expect(
			zoneSeances.queryByRole('button', { name: 'Pause · vache, en cours' }),
		).not.toBeInTheDocument()
		expect(
			zoneSeances.queryByRole('button', { name: /^Terminer la séance/ }),
		).not.toBeInTheDocument()

		expect(vue.getByRole('region', { name: 'Accueil' })).toBe(regionAvant)
		expect(await service.seanceCourante()).toBeNull()
	})
})

/**
 * Zone d'action divisée — itération 12 (CA-CHR-2 amendé, CA-CHR-9, KR-001,
 * KR-009).
 */
describe('EcranAccueil — zone d action divisee', () => {
	it('reprendre B depuis la zone met A en pause sans perdre son cumul', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()
		const espionPauser = jest.spyOn(service, 'pauser')
		const espionReprendre = jest.spyOn(service, 'reprendre')

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.reprendre(vache.id)
		espionPauser.mockClear()
		espionReprendre.mockClear()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		const carteVache = await zoneSeances.findByRole('button', {
			name: /Pause · vache, en cours(, \d sur \d)?/,
		})
		const carteMouton = await zoneSeances.findByRole('button', {
			name: /Reprendre mouton, en pause(, \d sur \d)?/,
		})
		expect(carteVache).toHaveClass('carteCompacte')
		expect(carteMouton).toHaveClass('carteCompacte')

		horloge.avancerDe(DIX_MINUTES_MS)
		await utilisateur.click(carteMouton)

		expect(espionPauser).not.toHaveBeenCalled()
		expect(espionReprendre).toHaveBeenCalledTimes(1)
		expect(espionReprendre).toHaveBeenCalledWith(mouton.id)

		expect(
			await zoneSeances.findByRole('button', {
				name: /Pause · mouton, en cours(, \d sur \d)?/,
			}),
		).toBeInTheDocument()
		expect(
			await zoneSeances.findByRole('button', {
				name: /Reprendre vache, en pause(, \d sur \d)?/,
			}),
		).toBeInTheDocument()

		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'seance', idSeance: mouton.id },
			debut: T0 + DIX_MINUTES_MS + DIX_MINUTES_MS + DIX_MINUTES_MS,
		})
	})

	it('deux activations rapides au clic sur deux sous-aplats ne lancent qu une ecriture', async () => {
		const { service, horloge, modeleService } = monter()
		const espionReprendre = jest.spyOn(service, 'reprendre')

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.reprendre(vache.id)
		espionReprendre.mockClear()

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		const carteMouton = await zoneSeances.findByRole('button', {
			name: /Reprendre mouton, en pause(, \d sur \d)?/,
		})

		fireEvent.click(carteMouton)
		fireEvent.click(carteMouton)
		expect(espionReprendre).toHaveBeenCalledTimes(1)
		expect(espionReprendre).toHaveBeenCalledWith(mouton.id)
		await zoneSeances.findByRole('button', { name: /Pause · mouton, en cours(, \d sur \d)?/ })

		horloge.avancerDe(DIX_MINUTES_MS)
		const carteVache = zoneSeances.getByRole('button', {
			name: /Reprendre vache, en pause(, \d sur \d)?/,
		})

		espionReprendre.mockClear()
		fireEvent.click(carteVache)
		fireEvent.click(carteVache)
		expect(espionReprendre).toHaveBeenCalledTimes(1)
		expect(espionReprendre).toHaveBeenCalledWith(vache.id)
		await zoneSeances.findByRole('button', { name: /Pause · vache, en cours(, \d sur \d)?/ })
	})

	it('demarrer Autre met en pause la seance qui tourne, quelle qu elle soit', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		const cochon = await service.creerEtDemarrer('cochon')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.reprendre(vache.id)
		horloge.avancerDe(DIX_MINUTES_MS)

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		await zoneSeances.findByRole('button', { name: 'Pause · vache, en cours, 1 sur 3' })
		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'seance', idSeance: vache.id },
			debut: T0 + 3 * DIX_MINUTES_MS,
		})

		await utilisateur.click(zoneSeances.getByRole('button', { name: LIBELLE_AUTRE }))

		await zoneSeances.findByRole('button', { name: 'Reprendre vache, arrête « Autre »' })
		const detailVache = await service.detailSeance(vache.id)
		expect(detailVache?.seance.statut).toBe('pause')
		expect(detailVache?.totalFabricationMs).toBe(2 * DIX_MINUTES_MS)

		for (const { seance, attenduMs } of [
			{ seance: mouton, attenduMs: DIX_MINUTES_MS },
			{ seance: cochon, attenduMs: DIX_MINUTES_MS },
		]) {
			const detail = await service.detailSeance(seance.id)
			expect(detail?.seance.statut).toBe('pause')
			expect(detail?.totalFabricationMs).toBe(attenduMs)
		}

		expect(await service.intervalleActif()).toEqual({
			cible: { type: 'autre', idSeanceLiee: null },
			debut: T0 + 4 * DIX_MINUTES_MS,
		})
	})

	it('une Entree sur un sous-aplat de la zone declenche bien basculer (chemin clavier)', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()
		const espionReprendre = jest.spyOn(service, 'reprendre')

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.creerEtDemarrer('mouton')

		const vue = render(
			<EcranAccueil
				ecran={ECRAN_ACCUEIL}
				auSommet
				seanceService={service}
				modeleService={modeleService}
				onTerminerSeance={() => {}}
				onOuvrirTempsAutre={() => {}}
				onOuvrirMenu={() => {}}
			/>,
		)

		const zoneSeances = await ancrerZone(vue)
		const carteVache = await zoneSeances.findByRole('button', {
			name: /Reprendre vache, en pause(, \d sur \d)?/,
		})
		carteVache.focus()
		expect(carteVache).toHaveFocus()

		await utilisateur.keyboard('{Enter}')

		expect(espionReprendre).toHaveBeenCalledTimes(1)
		expect(espionReprendre).toHaveBeenCalledWith(vache.id)
		expect(
			await zoneSeances.findByRole('button', {
				name: /Pause · vache, en cours(, \d sur \d)?/,
			}),
		).toBeInTheDocument()
		expect(
			await zoneSeances.findByRole('button', {
				name: /Reprendre mouton, en pause(, \d sur \d)?/,
			}),
		).toBeInTheDocument()
	})
})
