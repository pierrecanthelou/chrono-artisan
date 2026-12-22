import type { Creneau } from '../CreneauService'
import { creerEventBus } from '../EventBus'
import {
	cleAjustementAutre,
	cleAutre,
	cleChronoIntervalleActif,
	cleCreneau,
	cleJournee,
	cleSeance,
	cleVacances,
	PREFIXE_AJUSTEMENT_AUTRE,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
	PREFIXE_SEANCE,
	PREFIXE_VACANCES,
} from '../persistenceKeys'
import type { TypeCreneau } from '../regles'
import {
	creerSeanceService,
	type EntreeAutre,
	type EntreeJournee,
	type IntervalleActif,
	type Seance,
} from '../SeanceService'
import { cleJour, type JourISO } from '../utils/temps'
import type { PeriodeVacances } from '../VacancesService'

import { creerPersistanceFactice } from './persistanceFactice'

/**
 * `sourcesPeriode` — le **contrat de lecture** d'une période, bout en bout sur la
 * persistance factice (plan `statistiques-it2` § 5, lot 2 ; critère nº 6).
 *
 * Ce qui s'éprouve ici est ce que le service **lit**, ce qu'il ne lit pas, dans
 * quel ordre, et sous quelle forme il le rend. Aucune assertion d'arithmétique :
 * la ventilation et le total vivent dans `rapport.ts` et `temps.ts`, fichiers purs
 * sondés par le score de mutation (KR-071 — une seconde définition du temps d'un
 * jour serait verte dans son propre fichier sans qu'un seul test rougisse).
 *
 * La semaine du scénario est celle du contrat de design : **lundi 24 au dimanche
 * 30 août 2026**, bornes incluses (doc de critères § 7, clause sous la table
 * CA-STA, tranchée avec l'utilisatrice le 2026-08-28). Les deux bornes sont ici
 * des **entrées** de la fonction ; c'est `periodes.test.ts` qui épingle la règle
 * qui les produit.
 */

/** Lundi 24 août 2026 — première borne, incluse. */
const LUNDI = cleJour(new Date(2026, 7, 24).getTime())
/** Mercredi 26 août 2026, 10:00 locales — au milieu de la semaine. */
const MERCREDI_10H = new Date(2026, 7, 26, 10, 0, 0, 0).getTime()
const MERCREDI = cleJour(MERCREDI_10H)
/** Dimanche 30 août 2026 — seconde borne, incluse. Un filtre `< fin` la perdrait. */
const DIMANCHE = cleJour(new Date(2026, 7, 30).getTime())
/** Les deux jours qui encadrent la semaine, à un jour près de chaque côté. */
const DIMANCHE_PRECEDENT = cleJour(new Date(2026, 7, 23).getTime())
const LUNDI_SUIVANT = cleJour(new Date(2026, 7, 31).getTime())

/** Horloge injectée de tous les cas : mercredi 10:00 (KR-002). */
const T0 = MERCREDI_10H

const UNE_HEURE_MS = 3_600_000
const DEUX_HEURES_MS = 7_200_000

function monter(donneesInitiales: Readonly<Record<string, unknown>>) {
	const persistance = creerPersistanceFactice({ donneesInitiales })
	const maintenant = jest.fn(() => T0)
	const service = creerSeanceService({ persistance, bus: creerEventBus(), maintenant })
	return { persistance, maintenant, service }
}

function entreeJournee(jour: JourISO, idSeance: string, dureeCumuleeMs: number): EntreeJournee {
	return { idSeance, jour, dureeCumuleeMs }
}

function entreeAutre(id: string, debut: number, fin: number): EntreeAutre {
	return { id, debut, fin, idSeanceLiee: null }
}

/**
 * La valeur réellement écrite sous `creneau/<jour>/<id>` : le créneau **sans son
 * jour**, qui vit dans la clé et nulle part ailleurs (`persistenceKeys.ts`).
 */
function creneauPersiste(
	id: string,
	type: TypeCreneau,
	heureDebut: string,
	heureFin: string,
): Omit<Creneau, 'jour'> {
	return { id, type, lieu: 'Place du marche', heureDebut, heureFin, creeLe: T0 - 1_000 }
}

describe('SeanceService — sourcesPeriode, le contrat de lecture dune periode', () => {
	it('rend les seuls jours dans les bornes, les deux incluses, du plus ancien au plus recent', async () => {
		const { service } = monter({
			// Hors bornes d'un jour de chaque côté : le rapport de la semaine ne doit
			// rien emprunter à ses voisines, sans quoi deux semaines consécutives
			// partageraient un jour et le total cesserait d'être comparable.
			[cleJournee(DIMANCHE_PRECEDENT, 's-veille')]: entreeJournee(
				DIMANCHE_PRECEDENT,
				's-veille',
				DEUX_HEURES_MS,
			),
			[cleJournee(LUNDI, 's-lundi')]: entreeJournee(LUNDI, 's-lundi', UNE_HEURE_MS),
			[cleCreneau(DIMANCHE, 'c-dimanche')]: creneauPersiste(
				'c-dimanche',
				'marche',
				'09:00',
				'12:00',
			),
			[cleJournee(LUNDI_SUIVANT, 's-lendemain')]: entreeJournee(
				LUNDI_SUIVANT,
				's-lendemain',
				DEUX_HEURES_MS,
			),
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		// Les cinq jours sans aucune source n'apparaissent pas : une semaine ne rend
		// jamais sept journées à zéro. Et le dimanche EST là — c'est la borne que
		// perdrait un filtre strict.
		expect(lecture.jours).toEqual([
			{
				jour: LUNDI,
				cumulesFabricationMs: [UNE_HEURE_MS],
				autresClos: [],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: null,
			},
			{
				jour: DIMANCHE,
				cumulesFabricationMs: [],
				autresClos: [],
				plages: [{ debut: '09:00', fin: '12:00', categorie: 'marche' }],
				autreImposeMs: null,
				intervalleEnCours: null,
			},
		])
	})

	it('compte les seances archivees, sans jamais lire seance/ ni vacances/', async () => {
		const archivee: Seance = {
			id: 's-archivee',
			reference: 'Renard en lin',
			statut: 'archive',
			quantite: 3,
			prixUnitaire: 28,
			creeeLe: T0 - 100_000,
		}
		const vacances: PeriodeVacances = {
			id: 'fermeture-aout',
			dateDebut: LUNDI,
			dateFin: DIMANCHE,
			motif: 'Fermeture annuelle',
			creeLe: T0 - 1_000,
		}
		const { persistance, service } = monter({
			[cleSeance(archivee.id)]: archivee,
			[cleJournee(MERCREDI, archivee.id)]: entreeJournee(
				MERCREDI,
				archivee.id,
				DEUX_HEURES_MS,
			),
			[cleVacances(vacances.id)]: vacances,
		})

		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		// L'archivée compte par CONSTRUCTION : elle n'est pas filtrée, elle n'est
		// même pas lue (spec consolidée § 1.5, l.85). Un filtre de statut serait un
		// endroit où l'oublier.
		expect(lecture.jours).toEqual([
			{
				jour: MERCREDI,
				cumulesFabricationMs: [DEUX_HEURES_MS],
				autresClos: [],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: null,
			},
		])

		const cles = [
			...espionKeys.mock.calls.map(([prefixe]) => prefixe),
			...espionGet.mock.calls.map(([cle]) => cle),
		]
		expect(cles.length).toBeGreaterThan(0)
		expect(cles.filter((cle) => cle.startsWith(PREFIXE_SEANCE))).toEqual([])
		// Les vacances n'entrent dans aucun terme du temps de travail : les lire,
		// même pour rien, installerait l'idée que la période est une catégorie de
		// temps (doc de critères § 14 point 14, cas 7).
		expect(cles.filter((cle) => cle.startsWith(PREFIXE_VACANCES))).toEqual([])
	})

	it('balaie UNE fois chaque espace de cles, lit lintervalle actif en DERNIER, et lhorloge une seule fois', async () => {
		const { persistance, maintenant, service } = monter({
			[cleJournee(MERCREDI, 's-1')]: entreeJournee(MERCREDI, 's-1', UNE_HEURE_MS),
			[cleAutre(MERCREDI, 'a-1')]: entreeAutre(
				'a-1',
				MERCREDI_10H - UNE_HEURE_MS,
				MERCREDI_10H,
			),
			[cleCreneau(MERCREDI, 'c-1')]: creneauPersiste('c-1', 'boutique', '09:00', '19:00'),
		})

		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		// QUATRE énumérations pour toute la période, jamais quatre par jour : sept
		// jours en demanderaient vingt-huit, le N+1 de `listerSeances` à l'échelle
		// d'une semaine (KR-012).
		expect(espionKeys.mock.calls.map(([prefixe]) => prefixe).sort()).toEqual(
			[PREFIXE_AJUSTEMENT_AUTRE, PREFIXE_AUTRE, PREFIXE_CRENEAU, PREFIXE_JOURNEE].sort(),
		)

		// `chrono/intervalle-actif` APRÈS les entrées déjà versées : dans l'ordre
		// inverse, une pause qui résout au milieu ferait compter le même écoulé deux
		// fois — le défaut de KR-003, affiché au lieu d'être écrit.
		expect(espionGet.mock.calls.at(-1)?.[0]).toBe(cleChronoIntervalleActif())

		// UNE lecture d'horloge pour tout l'appel, rendue telle quelle : c'est elle
		// que l'appelant repassera au calcul, et deux lectures pourraient tomber de
		// part et d'autre de minuit (KR-002).
		expect(maintenant).toHaveBeenCalledTimes(1)
		expect(lecture.instant).toBe(T0)
	})

	it('projette le type de creneau en categorie par le registre, sans jamais reecrire la table', async () => {
		const { service } = monter({
			[cleCreneau(MERCREDI, 'c-marche')]: creneauPersiste(
				'c-marche',
				'marche',
				'09:00',
				'12:00',
			),
			[cleCreneau(MERCREDI, 'c-boutique')]: creneauPersiste(
				'c-boutique',
				'boutique',
				'12:00',
				'19:00',
			),
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours).toHaveLength(1)
		// Les deux plages du jour, chacune sous SA catégorie : c'est cette
		// projection-là qui fait exister les lignes « Marché » et « Boutique » du
		// rapport (CATEGORIE_PAR_TYPE_CRENEAU, `regles.ts`, épinglé par la table
		// dorée). Les deux créneaux restent DEUX plages — leur recouvrement se
		// tranche dans le calcul, jamais à la lecture.
		//
		// L'ORDRE des plages d'un jour n'est PAS un contrat, et l'asserter en
		// figerait un qui n'existe pas : il suit l'ordre d'énumération de `keys()`,
		// qui n'en est pas un non plus. `dureesDePlageParCategorie` (`rapport.ts`)
		// n'en dépend pas : depuis le cas 11 il ne trie plus que ses BORNES, et le
		// partage à parts égales ne connaît aucun « premier servi » (BUG-114).
		expect(lecture.jours[0]?.plages).toHaveLength(2)
		expect(lecture.jours[0]?.plages).toEqual(
			expect.arrayContaining([
				{ debut: '09:00', fin: '12:00', categorie: 'marche' },
				{ debut: '12:00', fin: '19:00', categorie: 'boutique' },
			]),
		)
	})

	it('ecarte une plage illisible, un type inconnu et une cle etrangere comme une entree disparue', async () => {
		const { service } = monter({
			[cleCreneau(MERCREDI, 'c-saine')]: creneauPersiste(
				'c-saine',
				'marche',
				'09:00',
				'12:00',
			),
			// Heure de longueur variable : ce n'est pas ce que rend un
			// `<input type="time">`, donc de la donnée corrompue sur l'appareil.
			// `unionPlagesMs` lèverait dessus, et `src/` n'a aucun `ErrorBoundary`
			// (KR-069) : l'écarter sous-évalue le total, lever démonterait l'écran.
			[cleCreneau(MERCREDI, 'c-illisible')]: creneauPersiste(
				'c-illisible',
				'boutique',
				'9:00',
				'17:00',
			),
			// Type absent de TYPES_CRENEAU : laissé passer, il rangerait la plage sous
			// une catégorie inconnue — comptée dans l'enveloppe du jour et absente de
			// la somme des lignes, donc CA-STA-5 faux d'un montant plausible.
			[cleCreneau(MERCREDI, 'c-inconnu')]: creneauPersiste(
				'c-inconnu',
				'brocante' as TypeCreneau,
				'14:00',
				'18:00',
			),
			// Clé qui vit sous `creneau/` sans en avoir la forme : `decomposerCleCreneau`
			// y rend `null`, donc aucun jour ne peut lui être attribué. La référence
			// pendante est EXPOSÉE en n'étant pas comptée — jamais rangée sous un jour
			// inventé pour elle, et jamais une levée qui emporterait tout le balayage.
			[`${PREFIXE_CRENEAU}cle-sans-jour`]: creneauPersiste(
				'cle-sans-jour',
				'marche',
				'08:00',
				'20:00',
			),
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours[0]?.plages).toEqual([
			{ debut: '09:00', fin: '12:00', categorie: 'marche' },
		])
	})

	it('range chaque entree Autre sous le jour de son DEBUT', async () => {
		// Un « Autre » ouvert le dimanche 23:30 et refermé le lundi 00:30 appartient
		// au dimanche, jamais au lundi : même règle que `cleJour`, `cumulerIntervalle`
		// et `fermerAutre`, qui a construit la clé (doc de critères § 14, point
		// ouvert nº 4, tranché).
		const debut = new Date(2026, 7, 30, 23, 30, 0, 0).getTime()
		const fin = new Date(2026, 7, 31, 0, 30, 0, 0).getTime()
		const { service } = monter({
			[cleAutre(cleJour(debut), 'a-minuit')]: entreeAutre('a-minuit', debut, fin),
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours).toEqual([
			{
				jour: DIMANCHE,
				cumulesFabricationMs: [],
				autresClos: [{ debut, fin }],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: null,
			},
		])
	})

	it('livre lintervalle en cours avec sa categorie, sous le jour de son debut, meme sans aucune autre source', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'seance', idSeance: 's-en-cours' },
			debut: MERCREDI_10H - UNE_HEURE_MS,
		}
		const { service } = monter({ [cleChronoIntervalleActif()]: actif })

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		// Une séance démarrée ce matin et jamais mise en pause n'a AUCUNE entrée
		// versée : sans ce jour créé de toutes pièces, son temps disparaîtrait de la
		// semaine. La cible décide de la catégorie — une séance verse en fabrication
		// (spec consolidée § 1.4, l.68).
		expect(lecture.jours).toEqual([
			{
				jour: MERCREDI,
				cumulesFabricationMs: [],
				autresClos: [],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: { debut: actif.debut, categorie: 'production' },
			},
		])
	})

	it('donne la categorie autre a un chronometre qui ne vise pas une seance', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'autre', idSeanceLiee: null },
			debut: MERCREDI_10H - UNE_HEURE_MS,
		}
		const { service } = monter({
			[cleJournee(MERCREDI, 's-1')]: entreeJournee(MERCREDI, 's-1', UNE_HEURE_MS),
			[cleChronoIntervalleActif()]: actif,
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		// Fusionné dans le jour DÉJÀ porteur d'une source, jamais dans un huitième
		// jour à côté.
		expect(lecture.jours).toEqual([
			{
				jour: MERCREDI,
				cumulesFabricationMs: [UNE_HEURE_MS],
				autresClos: [],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: { debut: actif.debut, categorie: 'autre' },
			},
		])
	})

	it('un jour uniquement ajuste apparait dans la periode via keys(PREFIXE_AJUSTEMENT_AUTRE)', async () => {
		// KR-074, et CA-AUT-2 second cas (doc de critères § 3 bis, QA ajoutée le
		// 2026-09-02) : « un jour sans aucune séance, aucun créneau et aucun "Autre"
		// chronométré, portant le seul ajustement, apparaît dans la période agrégée
		// avec cette durée en "Autre" — il ne disparaît pas du rapport ». Sans la
		// quatrième énumération, ce jour ne sort d'AUCUN des trois autres balayages
		// et s'évanouit sans une ligne d'erreur.
		const { service } = monter({
			[cleAjustementAutre(MERCREDI)]: { dureeMs: DEUX_HEURES_MS },
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours).toEqual([
			{
				jour: MERCREDI,
				cumulesFabricationMs: [],
				autresClos: [],
				plages: [],
				autreImposeMs: DEUX_HEURES_MS,
				intervalleEnCours: null,
			},
		])
	})

	it('ecarte un ajustement hors bornes, une cle etrangere et une valeur corrompue', async () => {
		const { service } = monter({
			// Hors de la semaine lue : il ne doit pas y créer un huitième jour.
			[cleAjustementAutre(LUNDI_SUIVANT)]: { dureeMs: UNE_HEURE_MS },
			// Clé étrangère sous le préfixe : `jourDeLaCleAjustementAutre` rend `null`,
			// l'entrée est écartée — la référence pendante est exposée, jamais
			// réparée par un jour deviné.
			[`${PREFIXE_AJUSTEMENT_AUTRE}pas-un-jour`]: { dureeMs: UNE_HEURE_MS },
			// Valeur corrompue sur un jour par ailleurs réel : le jour reste dans la
			// période, sur son temps mesuré, plutôt que d'entrer dans le calcul avec
			// une durée illisible (KR-045). Écartée comme une plage illisible.
			[cleAjustementAutre(MERCREDI)]: { dureeMs: 'deux heures' },
			[cleJournee(MERCREDI, 's-1')]: entreeJournee(MERCREDI, 's-1', UNE_HEURE_MS),
		})

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours).toEqual([
			{
				jour: MERCREDI,
				cumulesFabricationMs: [UNE_HEURE_MS],
				autresClos: [],
				plages: [],
				autreImposeMs: null,
				intervalleEnCours: null,
			},
		])
	})

	it('ecarte un intervalle en cours commence hors des bornes, sans creer son jour', async () => {
		const actif: IntervalleActif = {
			cible: { type: 'seance', idSeance: 's-lundi-suivant' },
			// Chronomètre ouvert le lundi de la semaine SUIVANTE : il n'appartient pas
			// à la période lue, et le compter y ferait apparaître un huitième jour.
			debut: new Date(2026, 7, 31, 9, 0, 0, 0).getTime(),
		}
		const { service } = monter({ [cleChronoIntervalleActif()]: actif })

		const lecture = await service.sourcesPeriode(LUNDI, DIMANCHE)

		expect(lecture.jours).toEqual([])
	})

	it('ne fait pas echouer lecran sur une cle enumeree dont la valeur a disparu', async () => {
		// `keys()` énumère la clé, `get()` ne rend rien : l'écart entre les deux
		// lectures ne condamne pas l'écran — le stockage a le droit de bouger entre
		// deux lectures hors transaction, sur les trois espaces de clés.
		const persistance = creerPersistanceFactice()
		const persistanceTrouee = {
			...persistance,
			keys: async (prefixe: string) => {
				if (prefixe === PREFIXE_JOURNEE) {
					return [cleJournee(MERCREDI, 'disparue')]
				}
				if (prefixe === PREFIXE_AUTRE) {
					return [cleAutre(MERCREDI, 'disparue')]
				}
				return [cleCreneau(MERCREDI, 'disparu')]
			},
		}
		const service = creerSeanceService({
			persistance: persistanceTrouee,
			bus: creerEventBus(),
			maintenant: () => T0,
		})

		await expect(service.sourcesPeriode(LUNDI, DIMANCHE)).resolves.toEqual({
			instant: T0,
			jours: [],
		})
	})

	it('rend une periode vide sans lever, quelle soit sans entree ou de bornes inversees', async () => {
		// Semaine sans une minute travaillée : elle existe (vacances, semaine à
		// venir) et rend un tableau vide, jamais une erreur.
		const { service } = monter({})
		await expect(service.sourcesPeriode(LUNDI, DIMANCHE)).resolves.toEqual({
			instant: T0,
			jours: [],
		})

		// Bornes inversées : une période dont la fin précède le début ne retient
		// aucun jour. Ce n'est pas une entrée corrompue, c'est un intervalle vide —
		// elle ne lève donc pas.
		const { service: serviceGarni } = monter({
			[cleJournee(MERCREDI, 's-1')]: entreeJournee(MERCREDI, 's-1', UNE_HEURE_MS),
		})
		await expect(serviceGarni.sourcesPeriode(DIMANCHE, LUNDI)).resolves.toEqual({
			instant: T0,
			jours: [],
		})
	})
})
