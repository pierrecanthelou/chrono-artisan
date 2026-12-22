import { cleVacances, PREFIXE_VACANCES } from '../persistenceKeys'
import {
	creerVacancesService,
	type PeriodeVacances,
	type SaisiePeriodeVacances,
} from '../VacancesService'
import { nombreJoursPeriode } from '../utils/periodeVacances'
import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Tests de **contrat** de `VacancesService` — la forme de ce qui est écrit, le
 * chemin d'écriture, l'ordre livré et les cas d'échec. Pas des tests d'écran :
 * l'ordre lui-même se prouve dans `ordreVacances.test.ts`, l'arithmétique des
 * bornes dans `periodeVacances.test.ts`.
 *
 * L'horloge est **injectée** et pilotée à la main (KR-002, CA-TEC-3) : `creeLe`
 * est assertable à la milliseconde, donc le départage de la liste est vérifiable
 * sans dépendre du temps mural.
 */

const SAISIE_VALIDE: SaisiePeriodeVacances = {
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: "Fermeture de l'atelier",
}

/** Les cinq clés du modèle, et rien d'autre (spec consolidée § 3, l.161-165). */
const CHAMPS_ATTENDUS = ['id', 'dateDebut', 'dateFin', 'motif', 'creeLe'] as const

/** Horloge injectée, avançable à la main — jamais `Date.now()`. */
function horlogePilotee(depart: number) {
	let instant = depart
	const lectures = jest.fn(() => instant)
	return {
		maintenant: lectures,
		lectures,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

function monterService(persistance: PersistanceFactice, depart = 1_000) {
	const horloge = horlogePilotee(depart)
	return {
		service: creerVacancesService({ persistance, maintenant: horloge.maintenant }),
		horloge,
	}
}

/**
 * Rend la main à la boucle d'événements plusieurs fois — de quoi élargir la
 * fenêtre d'entrelacement d'un test de concurrence, sans jamais dépendre du temps
 * mural (calque `CreneauService.test.ts:56`).
 */
async function tourDeBoucle(): Promise<void> {
	await Promise.resolve()
	await Promise.resolve()
	await Promise.resolve()
}

/** Les clés de l'axe `vacances/` dont le DERNIER segment est exactement `id` (KR-012). */
function clesPortant(cles: readonly string[], id: string): readonly string[] {
	return cles.filter((cle) => cle.split('/').at(-1) === id)
}

/**
 * Périodes SEMÉES directement dans la persistance, **jamais par `creer()`**.
 *
 * C'est la condition pour que les non-appels de `modifier` prouvent quelque chose :
 * passer par `creer()` ferait dégénérer `expect(horloge).not.toHaveBeenCalled()` en
 * `toHaveBeenCalledTimes(1)`, où une lecture d'horloge DANS `modifier` se
 * confondrait avec celle de la création. Idem pour `ecrireAtomiquement` et pour
 * `get` : un semis par le service laisse ses propres traces sur tous les espions.
 *
 * `creeLe` est donc écrit à la main, à un instant DIFFÉRENT de celui de l'horloge
 * montée sur le service — c'est ce contraste qui rend « `creeLe` conservé » lisible.
 */
function persistanceSemee(...periodes: readonly PeriodeVacances[]): PersistanceFactice {
	return creerPersistanceFactice({
		donneesInitiales: Object.fromEntries(
			periodes.map((periode) => [cleVacances(periode.id), periode]),
		),
	})
}

/** Instant de création de la période semée — antérieur à toute horloge montée. */
const CREEE_LE_SEME = 1_754_300_000_000

/** Instant de l'horloge montée sur le service : jamais celui de `creeLe`. */
const MAINTENANT_DU_TEST = 1_900_000_000_000

const ID_SEME = 'kq9x2v-a1b2c3d4'

const PERIODE_SEMEE: PeriodeVacances = {
	id: ID_SEME,
	dateDebut: '2026-08-10',
	dateFin: '2026-08-24',
	motif: "Fermeture de l'atelier",
	creeLe: CREEE_LE_SEME,
}

/**
 * La clé de l'axe `vacances/` est éprouvée **ici** et non dans
 * `persistenceKeys.test.ts` : ce fichier-là n'appartient pas au lot contrat de
 * l'itération 1 (plan `vacances-it1` § 5), et une garde de contrat sans test n'est
 * pas une garde. Elle est de toute façon indissociable de ce service, seul
 * appelant de `cleVacances`.
 */
describe('persistenceKeys — cleVacances / PREFIXE_VACANCES (vacances it1, KR-067)', () => {
	it('compose vacances slash id, DEUX segments et pas trois', () => {
		expect(PREFIXE_VACANCES).toBe('vacances/')
		expect(cleVacances('v1')).toBe('vacances/v1')
		// Axe IDENTIFIANT : aucune borne de date n'entre dans la clé. Sous
		// `vacances/<debut>/<id>`, `keys('vacances/2026-12')` omettrait EN SILENCE
		// une période du 20 décembre au 5 janvier, et aucune migration de schéma
		// n'existe dans ce dépôt pour rattraper des clés déjà écrites.
		expect(cleVacances('v1').split('/')).toHaveLength(2)
	})

	it('refuse un identifiant vide a voix haute, jamais silencieusement', () => {
		// Un identifiant vide produirait `vacances/`, c'est-à-dire le préfixe
		// d'énumération lui-même : la période écraserait la requête qui devait
		// l'énumérer. Calque exact de `cleModele`.
		expect(() => cleVacances('')).toThrow(/sans identifiant/)
		expect(() => cleVacances('   ')).toThrow(/sans identifiant/)
		expect(() => cleVacances('	')).toThrow(/sans identifiant/)
	})

	it('un prefixe de clé ne ramasse pas la clé voisine — v1 ne repond pas pour v12', () => {
		// Les identifiants sont un instant en base 36 plus un suffixe aléatoire :
		// rien n'interdit que `v1` soit le préfixe de `v12` (KR-012).
		expect(cleVacances('v1')).not.toBe(cleVacances('v12'))
	})
})

describe('VacancesService.creer', () => {
	it('creer ecrit sous vacances slash id par un seul ecrireAtomiquement', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance, 1_754_300_000_000)

		const periode = await service.creer(SAISIE_VALIDE)

		// UNE transaction, et rien d'autre : un `set` direct ferait de
		// `vacances/<id>` une clé écrite par deux chemins différents, et c'est
		// l'unicité de chemin qui rend l'atomicité vérifiable.
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		const operations = persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]
		expect(operations).toHaveLength(1)
		expect(operations?.[0]?.operation).toBe('set')
		expect(operations?.[0]?.cle).toBe(cleVacances(periode.id))
		// La clé porte l'identifiant et RIEN d'autre : aucune borne de date n'y entre
		// (KR-067). Une clé `vacances/2026-08-10/<id>` ferait qu'une période à cheval
		// sur le mois disparaîtrait d'une lecture par plage, en silence.
		expect(operations?.[0]?.cle).toBe(`${PREFIXE_VACANCES}${periode.id}`)
		expect(operations?.[0]?.cle).not.toContain('2026-08-10')

		// `creeLe` vient de l'HORLOGE INJECTÉE, jamais du temps mural.
		expect(periode.creeLe).toBe(1_754_300_000_000)
	})

	it('creer ne persiste aucun champ de duree', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const periode = await service.creer(SAISIE_VALIDE)

		// Le TYPE ne dit rien d'un objet venu de la persistance : l'assertion porte
		// sur les clés RÉELLES, exactement les cinq du modèle. `nombreJours` est une
		// VUE de ses deux bornes, recalculée à l'affichage — la persister la ferait
		// diverger d'elles à la première correction de date, et deux vérités pour un
		// même nombre en font une fausse.
		expect(Object.keys(periode).sort()).toEqual([...CHAMPS_ATTENDUS].sort())
		expect(periode).not.toHaveProperty('nombreJours')
		expect(periode).not.toHaveProperty('duree')

		// Et la valeur ÉCRITE porte les mêmes cinq clés, pas une de plus : un champ
		// calculé glissé à l'écriture ne se verrait pas dans l'objet rendu.
		const ecrite = persistance.instantane()[cleVacances(periode.id)]
		expect(Object.keys(ecrite as object).sort()).toEqual([...CHAMPS_ATTENDUS].sort())
	})

	it('creer lit l horloge injectee une seule fois', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance, 1_754_300_000_000)

		const periode = await service.creer(SAISIE_VALIDE)

		// UNE lecture, pas deux : `id` et `creeLe` doivent porter le MÊME instant,
		// sinon la ligne se rangerait selon une milliseconde que rien n'explique.
		expect(horloge.lectures).toHaveBeenCalledTimes(1)
		expect(periode.creeLe).toBe(1_754_300_000_000)
		// L'identifiant est bâti sur ce même instant, en base 36 — c'est vérifiable
		// parce que l'horloge est injectée, et seulement pour cette raison (CA-TEC-3).
		expect(periode.id.startsWith(`${(1_754_300_000_000).toString(36)}-`)).toBe(true)
	})

	it('creer accepte un motif vide', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const periode = await service.creer({ ...SAISIE_VALIDE, motif: '' })

		// `''`, jamais `undefined` et jamais absent : un champ facultatif qui
		// disparaît de l'objet oblige chaque écran à choisir son propre repli, et
		// `motif ?? ''` finirait recopié partout (spec consolidée § 3, l.165 —
		// « motif (optionnel) »).
		expect(periode.motif).toBe('')
		expect(Object.keys(periode).sort()).toEqual([...CHAMPS_ATTENDUS].sort())

		const relue = await service.lister()
		expect(relue[0]?.motif).toBe('')
	})

	it('creer rogne le motif — des espaces seuls ne font pas une seconde ligne vide', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const periode = await service.creer({ ...SAISIE_VALIDE, motif: '   ' })
		expect(periode.motif).toBe('')

		const nommee = await service.creer({ ...SAISIE_VALIDE, motif: '  Salon de Lyon  ' })
		expect(nommee.motif).toBe('Salon de Lyon')
	})

	it('creer accepte une fin EGALE au debut — fermeture d un seul jour', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		// Le contraste assumé avec `CreneauService`, qui refuse `09:00 → 09:00`
		// (KR-065). La règle vient de la spec consolidée § 3, l.173, écrite avant le
		// code — jamais l'inverse.
		const periode = await service.creer({
			dateDebut: '2026-08-10',
			dateFin: '2026-08-10',
			motif: '',
		})
		expect(periode.dateDebut).toBe('2026-08-10')
		expect(periode.dateFin).toBe('2026-08-10')
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
	})

	it('creer leve sur une fin anterieure au debut, et n ecrit RIEN', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance)

		await expect(
			service.creer({ dateDebut: '2026-08-24', dateFin: '2026-08-10', motif: '' }),
		).rejects.toThrow(/précède le début/)

		// Aucune écriture d'aucune sorte, et l'horloge n'est même pas lue : la garde
		// tombe AVANT que le moindre identifiant soit consommé.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
	})

	it('creer leve sur une date mal formee ou inexistante, et n ecrit RIEN', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		await expect(
			service.creer({ dateDebut: '', dateFin: '2026-08-24', motif: '' }),
		).rejects.toThrow(/mal formé/)
		await expect(
			service.creer({ dateDebut: '2026-08-10', dateFin: '10/08/2026', motif: '' }),
		).rejects.toThrow(/mal formé/)
		await expect(
			service.creer({ dateDebut: '2026-02-31', dateFin: '2026-08-24', motif: '' }),
		).rejects.toThrow(/inexistant au calendrier/)

		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({})
	})
})

describe('VacancesService.lister', () => {
	it('liste une periode a cheval sur deux mois et deux annees', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance, 1_000)

		const aCheval = await service.creer({
			dateDebut: '2026-12-20',
			dateFin: '2027-01-05',
			motif: 'Fêtes',
		})
		horloge.avancerDe(1_000)
		const aout = await service.creer(SAISIE_VALIDE)
		horloge.avancerDe(1_000)
		const janvierSuivant = await service.creer({
			dateDebut: '2027-02-01',
			dateFin: '2027-02-03',
			motif: '',
		})

		const liste = await service.lister()

		// UNE FOIS ET UNE SEULE (KR-067). Sous une clé `vacances/<debut>/<id>`, une
		// lecture par plage de mois l'aurait omise en silence — elle n'est ni en
		// décembre seul ni en janvier seul — et aucune migration de schéma n'existe
		// dans ce dépôt pour rattraper des clés déjà écrites.
		expect(liste.filter((periode) => periode.id === aCheval.id)).toHaveLength(1)

		// AU BON RANG : antichronologique sur la date de DÉBUT (CA-LST-1).
		expect(liste.map((periode) => periode.id)).toEqual([janvierSuivant.id, aCheval.id, aout.id])

		// Les deux bornes sont dans la VALEUR, ensemble, et ressortent intactes.
		const relue = liste.find((periode) => periode.id === aCheval.id)
		expect(relue?.dateDebut).toBe('2026-12-20')
		expect(relue?.dateFin).toBe('2027-01-05')
		expect(relue?.motif).toBe('Fêtes')
	})

	it('rend la liste vide quand rien n est enregistre, sans lever', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		await expect(service.lister()).resolves.toEqual([])
	})

	it('departage deux periodes de meme debut par la derniere enregistree', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance, 1_000)

		const premiere = await service.creer(SAISIE_VALIDE)
		horloge.avancerDe(5)
		const seconde = await service.creer({ ...SAISIE_VALIDE, motif: 'Corrigée' })

		const liste = await service.lister()
		// CA-FRM-6 : la nouvelle entrée est visible, donc en tête même quand une
		// période commençant le même jour existe déjà.
		expect(liste.map((periode) => periode.id)).toEqual([seconde.id, premiere.id])
	})

	it('ignore une cle dont la valeur a disparu, plutot que de rendre un trou', async () => {
		const persistance = creerPersistanceFactice()
		const { service } = monterService(persistance)

		const gardee = await service.creer(SAISIE_VALIDE)
		const perdue = await service.creer({
			...SAISIE_VALIDE,
			dateDebut: '2026-09-01',
			dateFin: '2026-09-08',
		})
		await persistance.remove(cleVacances(perdue.id))

		const liste = await service.lister()
		// La liste ne peut rien afficher d'un enregistrement qui n'existe plus, et
		// lever ferait échouer l'écran entier sur une course que l'appelant ne peut
		// ni prévoir ni réparer.
		expect(liste.map((periode) => periode.id)).toEqual([gardee.id])
	})

	it('lister n ecrit rien et ne lit aucune horloge', async () => {
		const persistance = creerPersistanceFactice()
		const { service, horloge } = monterService(persistance)

		await service.creer(SAISIE_VALIDE)
		horloge.lectures.mockClear()
		persistance.espions.ecrireAtomiquement.mockClear()

		await service.lister()

		// Lecture PURE : une liste qui écrirait rendrait le simple fait de regarder
		// l'écran modifiant.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()
	})

	it('n emprunte aucune cle des quatre autres categories de temps', async () => {
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				'seance/s1': { id: 's1' },
				'journee/2026-08-10/s1': { dureeCumuleeMs: 1 },
				'autre/2026-08-10/a1': { id: 'a1' },
				'creneau/2026-08-10/c1': { id: 'c1' },
				'modele/m1': { id: 'm1' },
			},
		})
		const { service } = monterService(persistance)

		const periode = await service.creer(SAISIE_VALIDE)
		const liste = await service.lister()

		// Espace de clés strictement séparé : les vacances ne comptent PAS dans le
		// temps de travail (spec consolidée § 1.4, l.68), et une clé logée sous
		// `journee/` compterait comme de la fabrication dans tout balayage.
		expect(liste.map((p) => p.id)).toEqual([periode.id])
		expect(await persistance.keys(PREFIXE_VACANCES)).toEqual([cleVacances(periode.id)])
	})
})

describe('VacancesService.lire (it2)', () => {
	it('lire rend null sur un identifiant inconnu et ne leve jamais', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const espionKeys = jest.spyOn(persistance, 'keys')
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		// NE LÈVE PAS : la référence pendante est EXPOSÉE par le `null`, jamais
		// réparée et jamais absorbée. L'écran d'édition en fait un état
		// « introuvable » et sort vers la liste ; lever ferait tomber l'écran entier
		// sur un identifiant que l'appelant ne peut ni prévoir ni réparer.
		await expect(service.lire('inconnu-42')).resolves.toBeNull()

		// Lecture PURE : aucune écriture, aucune horloge — et aucune ÉNUMÉRATION.
		// La clé est calculable sous l'axe identifiant (KR-067) ; un `keys()` ici
		// ferait croître le coût d'une lecture unitaire avec la taille de la liste.
		expect(espionKeys).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()

		// Sur un identifiant CONNU, elle rend la période, champ à champ : sans cette
		// seconde moitié, un `lire` qui rendrait TOUJOURS `null` passerait au vert.
		await expect(service.lire(ID_SEME)).resolves.toEqual(PERIODE_SEMEE)

		// Valeur DISPARUE entre deux lectures : même traitement, même `null` — les
		// deux cas sont volontairement indiscernables pour l'appelant.
		await persistance.remove(cleVacances(ID_SEME))
		await expect(service.lire(ID_SEME)).resolves.toBeNull()
	})
})

describe('VacancesService.modifier (it2)', () => {
	it('modifier conserve id et creeLe des deux cotes', async () => {
		// Enregistrement semé avec un champ ÉTRANGER au modèle — le cas réel d'un
		// schéma antérieur ou d'une restauration de sauvegarde. C'est lui qui rend la
		// reconstruction CHAMP PAR CHAMP observable : sous un `...existant`, il se
		// réécrirait à chaque correction sans que rien ne le dise, et `nombreJours`
		// est justement celui qui ne doit JAMAIS être persisté (c'est une vue de ses
		// deux bornes). Sans ce grain de sable, un `...existant` passe au vert, mesuré.
		const persistance = creerPersistanceFactice({
			donneesInitiales: { [cleVacances(ID_SEME)]: { ...PERIODE_SEMEE, nombreJours: 15 } },
		})
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		const rendue = await service.modifier(ID_SEME, {
			dateDebut: '2026-08-12',
			dateFin: '2026-08-26',
			// Rogné comme à la création (spec consolidée § 3, l.165 — « motif
			// (optionnel) ») : des espaces seuls feraient une seconde ligne vide sous
			// la plage de dates.
			motif: '  Congés annuels  ',
		})

		// Côté RETOURNÉ, champ à champ. `creeLe` vaut l'instant SEMÉ et non
		// `MAINTENANT_DU_TEST` : c'est ce contraste qui prouve que l'horloge n'a pas
		// écrasé l'horodatage de création (CA-LST-1).
		expect(rendue).toEqual({
			id: ID_SEME,
			dateDebut: '2026-08-12',
			dateFin: '2026-08-26',
			motif: 'Congés annuels',
			creeLe: CREEE_LE_SEME,
		})
		expect(rendue.creeLe).not.toBe(MAINTENANT_DU_TEST)

		// Côté PERSISTÉ : la même valeur, sous la MÊME clé, et exactement les cinq
		// champs du modèle — le champ étranger a DISPARU. Asserter un seul des deux
		// côtés laisserait passer un service qui rendrait juste et écrirait faux, ou
		// l'inverse.
		const ecrite = persistance.instantane()[cleVacances(ID_SEME)]
		expect(ecrite).toEqual(rendue)
		expect(Object.keys(ecrite as object).sort()).toEqual([...CHAMPS_ATTENDUS].sort())
		expect(ecrite).not.toHaveProperty('nombreJours')
		expect(rendue).not.toHaveProperty('nombreJours')

		// La clé n'a pas bougé : la période reste SEULE sous son axe — pas de doublon
		// né d'une écriture sous une clé recomposée.
		expect(Object.keys(persistance.instantane())).toEqual([cleVacances(ID_SEME)])
	})

	it('modifier n appelle jamais l horloge', async () => {
		// Période SEMÉE directement dans la persistance, jamais par `creer()` :
		// autrement l'assertion deviendrait `toHaveBeenCalledTimes(1)` et ne
		// prouverait plus rien — une lecture d'horloge DANS `modifier` se confondrait
		// avec celle de la création.
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		await service.modifier(ID_SEME, { ...SAISIE_VALIDE, dateFin: '2026-08-26' })

		// ZÉRO lecture. Corriger ne date pas la dernière touche : `creeLe` est
		// l'horodatage absolu de CRÉATION, et le réécrire ferait remonter la période
		// en tête de son jour de début (CA-LST-1, CA-TEC-3).
		expect(horloge.lectures).not.toHaveBeenCalled()
	})

	it('modifier ne change pas le rang dans la liste', async () => {
		// TROIS périodes, la corrigée AU MILIEU : sur deux seulement, un tri qui
		// remonterait la corrigée en tête serait indiscernable d'un rang intact une
		// fois sur deux.
		const ancienne: PeriodeVacances = {
			id: 'p-ancienne',
			dateDebut: '2026-06-01',
			dateFin: '2026-06-05',
			motif: 'Juin',
			creeLe: 1_000,
		}
		const milieu: PeriodeVacances = {
			id: 'p-milieu',
			dateDebut: '2026-08-10',
			dateFin: '2026-08-24',
			motif: 'Aout',
			creeLe: 2_000,
		}
		const recente: PeriodeVacances = {
			id: 'p-recente',
			dateDebut: '2026-12-20',
			dateFin: '2027-01-05',
			motif: 'Fetes',
			creeLe: 3_000,
		}
		const persistance = persistanceSemee(ancienne, milieu, recente)
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		const avant = (await service.lister()).map((periode) => periode.id)
		expect(avant).toEqual(['p-recente', 'p-milieu', 'p-ancienne'])

		await service.modifier('p-milieu', {
			dateDebut: '2026-08-10',
			dateFin: '2026-08-31',
			motif: 'Aout, rallonge',
		})

		const apres = (await service.lister()).map((periode) => periode.id)
		// CA-LST-1 : corriger ne fait pas remonter en tête. Date de DÉBUT inchangée et
		// `creeLe` intact — donc même clé de tri, donc même rang, à l'index près.
		expect(apres).toEqual(avant)
		expect(apres.indexOf('p-milieu')).toBe(1)
	})

	it('modifier ecrit une seule operation set', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		await service.modifier(ID_SEME, { ...SAISIE_VALIDE, motif: 'Corrige' })

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		const operations = persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]
		expect(operations).toHaveLength(1)
		expect(operations?.[0]?.operation).toBe('set')
		expect(operations?.[0]?.cle).toBe(cleVacances(ID_SEME))

		// JAMAIS `[remove, set]` — KR-049 est SANS OBJET ici : la clé ne porte que
		// l'identifiant, elle ne se DÉPLACE donc pas à la correction, contrairement à
		// celle d'un créneau, qui porte son jour. Un `remove` sur la MÊME clé serait
		// un chemin d'auto-effacement : interrompue entre les deux opérations, la
		// transaction laisserait la période nulle part.
		expect(operations?.map((operation) => operation.operation)).toEqual(['set'])

		// Et toujours par la transaction, jamais un `set` direct : c'est l'unicité du
		// chemin d'écriture qui rend l'atomicité vérifiable.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
	})

	it('modifier n enumere jamais les cles', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const espionKeys = jest.spyOn(persistance, 'keys')
		const espionGet = jest.spyOn(persistance, 'get')
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		await service.modifier(ID_SEME, { ...SAISIE_VALIDE, motif: 'Corrige' })

		// Aucune énumération : la clé est CALCULÉE (KR-067). Balayer `vacances/` pour
		// retrouver une clé qu'on sait déjà écrire ferait croître le coût d'une
		// correction avec la taille de la liste, pour rien.
		expect(espionKeys).not.toHaveBeenCalled()

		// UNE lecture, la clé EXACTE. « Une » et pas « au moins une » : deux lectures
		// trahiraient un lookup posé devant, ou une relecture de contrôle après
		// l'écriture — deux façons de faire dépendre la correction d'un état que rien
		// ne verrouille. Ce qu'elle NE prouve PAS, mesuré : l'interdit d'appeler
		// `lire()` depuis `modifier` reste un constat de revue (`git diff`), pas une
		// assertion — `lire` n'est qu'un `get`, donc l'emprunter ne changerait ni le
		// compte ni la clé (plan it2 § 8, désaccord 12).
		expect(espionGet).toHaveBeenCalledTimes(1)
		expect(espionGet).toHaveBeenCalledWith(cleVacances(ID_SEME))
	})

	it('modifier sur un identifiant inconnu leve sans rien ecrire', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		await expect(service.modifier('inconnu-42', SAISIE_VALIDE)).rejects.toThrow(
			/modifier appelée sur une période inconnue/,
		)

		// La levée SEULE ne prouve rien : sans cette moitié-ci, un service qui lèverait
		// APRÈS avoir écrit — une résurrection sous une clé neuve — passerait au vert.
		// Rien, d'aucune sorte, et l'horloge n'est même pas lue.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()

		// L'axe ne porte QUE la période semée, intacte : aucune clé neuve n'est
		// apparue à côté.
		expect(persistance.instantane()).toEqual({ [cleVacances(ID_SEME)]: PERIODE_SEMEE })
	})

	it('modifier accepte une fin egale au debut', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		// Spec consolidée § 3, l.173 : « Une période dont la fin est égale au début
		// est valide : c'est une fermeture d'un seul jour, et elle compte 1 jour. »
		// Écrite dans la spec AVANT le code (lot 1 d'it1). Contraste assumé avec
		// `CreneauService`, qui refuse `09:00 → 09:00` (KR-065) — et il vaut sur le
		// chemin `modifier` comme sur le chemin `creer` : deux chemins d'écriture qui
		// liraient la borne différemment feraient accepter à la correction ce que la
		// création refuse.
		const rendue = await service.modifier(ID_SEME, {
			dateDebut: '2026-08-12',
			dateFin: '2026-08-12',
			motif: '',
		})
		expect(rendue.dateDebut).toBe('2026-08-12')
		expect(rendue.dateFin).toBe('2026-08-12')
		expect(nombreJoursPeriode(rendue.dateDebut, rendue.dateFin)).toBe(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)

		// Et la fin qui PRÉCÈDE reste refusée sur ce même chemin, sans écrire : le
		// compteur d'écritures ne bouge pas.
		await expect(
			service.modifier(ID_SEME, {
				dateDebut: '2026-08-24',
				dateFin: '2026-08-10',
				motif: '',
			}),
		).rejects.toThrow(/précède le début/)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
	})
})
/**
 * Suppression (itération 3, plan `.claude/raffinage/vacances-it3.plan.md` § 4, § 6
 * critères nos 6 et 7, § 7) — des tests de **contrat**, pas d'écran : ce qui est
 * réellement émis, ce qui n'est PAS lu, le tour complet côté service, et la
 * sérialisation par `enSerie` dans les deux sens.
 */
describe('VacancesService.supprimer (it3)', () => {
	it('un id inconnu resout sans lever, sans lecture, et emet un seul remove', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const espionGet = jest.spyOn(persistance, 'get')
		const espionKeys = jest.spyOn(persistance, 'keys')
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		// Idempotence : l'état demandé est déjà celui de l'appareil. La liste n'étant
		// jamais démontée (KR-026), une ligne périmée rend ce chemin atteignable par
		// un geste réel — lever ferait tomber l'écran de l’artisane sur un double clic ou
		// sur une ligne effacée ailleurs, alors qu'il n'y a rien à réparer.
		await expect(service.supprimer('inconnu-42')).resolves.toBeUndefined()

		// AUCUNE lecture, d'aucune sorte. C'est ce que l'axe identifiant achète
		// (KR-067) : la clé est CALCULABLE, donc ni lookup, ni relecture de contrôle.
		// Un `get` posé devant l'effacement passerait toutes les autres assertions au
		// vert — c'est le sabotage que ces trois lignes-ci attrapent.
		expect(espionGet).not.toHaveBeenCalled()
		expect(espionKeys).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()

		// UNE transaction, UNE opération, la clé EXACTE — et elle part
		// INCONDITIONNELLEMENT : c'est la contrepartie de « ne rien lire ».
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'remove', cle: 'vacances/inconnu-42' },
		])
		// Toujours par la transaction, jamais un `remove` direct : c'est l'unicité du
		// chemin d'écriture qui rend l'atomicité vérifiable.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()

		// L'appareil est INTACT : effacer une clé absente est un no-op, la période
		// semée est toujours là.
		expect(persistance.instantane()).toEqual({ [cleVacances(ID_SEME)]: PERIODE_SEMEE })
	})

	it('une sous-chaine ne designe personne -- v1 n efface pas v12 (KR-012)', async () => {
		// Les identifiants sont un instant en base 36 plus un suffixe aléatoire : rien
		// n'interdit que `v1` soit le préfixe de `v12`. Sous l'axe identifiant, la clé
		// est COMPOSÉE et non cherchée, ce qui réduit la surface de KR-012 — mais ne la
		// supprime pas, et c'est ce test-ci qui l'épingle.
		const v1: PeriodeVacances = { ...PERIODE_SEMEE, id: 'v1', creeLe: 1_000 }
		const v12: PeriodeVacances = { ...PERIODE_SEMEE, id: 'v12', creeLe: 2_000 }
		const persistance = persistanceSemee(v1, v12)
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		await service.supprimer('v1')

		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'remove', cle: 'vacances/v1' },
		])
		// Le voisin est intact, et lui seul reste.
		expect(await persistance.keys(PREFIXE_VACANCES)).toEqual([cleVacances('v12')])
		expect((await service.lister()).map((periode) => periode.id)).toEqual(['v12'])
	})

	it('un identifiant vide est le seul refus, herite de cleVacances', async () => {
		const persistance = persistanceSemee(PERIODE_SEMEE)
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		// Un identifiant vide produirait `vacances/`, c'est-à-dire le préfixe
		// d'énumération lui-même. Seul cas où `supprimer` refuse à voix haute, et il
		// n'est pas à elle : il vient de `cleVacances`.
		await expect(service.supprimer('')).rejects.toThrow(/sans identifiant/)
		await expect(service.supprimer('   ')).rejects.toThrow(/sans identifiant/)

		// La levée SEULE ne prouve rien : sans cette moitié-ci, un service qui lèverait
		// APRÈS avoir écrit passerait au vert.
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(horloge.lectures).not.toHaveBeenCalled()
		expect(persistance.instantane()).toEqual({ [cleVacances(ID_SEME)]: PERIODE_SEMEE })

		// Et la file n'est pas restée bloquée sur ce rejet : une suppression valide
		// passe derrière. `enSerie` ne garde jamais un état rejeté — sans quoi le
		// premier refus paralyserait tout le service.
		await expect(service.supprimer(ID_SEME)).resolves.toBeUndefined()
		expect(await persistance.keys(PREFIXE_VACANCES)).toEqual([])
	})

	it('supprimer retire la periode de lister()', async () => {
		// Période à cheval sur deux MOIS et deux ANNÉES : sous un axe
		// `vacances/<debut>/<id>`, `keys('vacances/2026-12')` l'aurait omise EN
		// SILENCE (KR-067). Ici la clé est composée sur l'identifiant seul, donc la
		// suppression la vise sans jamais dépendre de ses bornes.
		const aCheval: PeriodeVacances = {
			id: 'p-a-cheval',
			dateDebut: '2026-12-28',
			dateFin: '2027-01-04',
			motif: '',
			creeLe: 3_000,
		}
		const voisine: PeriodeVacances = {
			id: 'p-voisine',
			dateDebut: '2026-08-10',
			dateFin: '2026-08-24',
			motif: "Fermeture de l'atelier",
			creeLe: 1_000,
		}
		const persistance = persistanceSemee(voisine, aCheval)
		const { service, horloge } = monterService(persistance, MAINTENANT_DU_TEST)

		expect((await service.lister()).map((periode) => periode.id)).toEqual([
			aCheval.id,
			voisine.id,
		])

		await service.supprimer(aCheval.id)

		// Le tour complet, côté service : la liste ne la porte plus, `lire` ne la
		// retrouve plus, et la voisine est intacte.
		expect((await service.lister()).map((periode) => periode.id)).toEqual([voisine.id])
		await expect(service.lire(aCheval.id)).resolves.toBeNull()
		await expect(service.lire(voisine.id)).resolves.toEqual(voisine)

		// AUCUNE clé sous `vacances/` ne porte plus cet identifiant.
		expect(clesPortant(await persistance.keys(PREFIXE_VACANCES), aCheval.id)).toEqual([])

		// Supprimer deux fois le même identifiant reste sans effet et sans levée.
		await expect(service.supprimer(aCheval.id)).resolves.toBeUndefined()
		expect(await service.lister()).toHaveLength(1)
		// Et l'horloge n'a toujours pas été lue : supprimer ne date rien.
		expect(horloge.lectures).not.toHaveBeenCalled()
	})

	it('enSerie -- supprimer intercale pendant un modifier en cours ne ressuscite pas la periode', async () => {
		// PORTÉE RÉELLE, à ne pas surinterpréter : jest est mono-thread. Ce test prouve
		// un ORDONNANCEMENT de promesses soumises dans le même tick, jamais une
		// garantie contre une concurrence multi-processus ou multi-onglet.
		const socle = persistanceSemee(PERIODE_SEMEE)

		// L'entrelacement se pilote ICI, par surcharge locale du bouchon. L'écriture
		// DIFFÉRÉE est désignée PAR SA FORME (le `set` de `modifier`), jamais par son
		// rang : hors file, c'est le `remove` de `supprimer` qui part en premier, et un
		// différé « au premier appel » ne différerait alors plus la même écriture — le
		// test cesserait de comparer les deux mondes.
		let debloquer: () => void = () => {}
		const ecritureDeModifierDifferee = new Promise<void>((resoudre) => {
			debloquer = resoudre
		})
		const persistance: PersistanceFactice = {
			...socle,
			ecrireAtomiquement: async (operations) => {
				if (operations[0]?.operation === 'set') {
					await ecritureDeModifierDifferee
				}
				return socle.ecrireAtomiquement(operations)
			},
		}
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		// Les deux partent SANS ATTENDRE — c'est le geste que le critère nº 7 décrit,
		// et celui qu'un écran produit quand l’artisane corrige puis supprime sans laisser
		// le premier appel se résoudre.
		const correction = service.modifier(ID_SEME, { ...SAISIE_VALIDE, motif: 'Corrige' })
		const suppression = service.supprimer(ID_SEME)

		await tourDeBoucle()
		debloquer()
		await Promise.all([correction, suppression])

		// L'ORDRE des transactions dit la sérialisation, pas seulement l'état final :
		// la correction d'abord, l'effacement ensuite. HORS FILE, `modifier` aurait lu
		// la période AVANT le `remove` et son `set` l'aurait RESSUSCITÉE après — une
		// période que l’artisane croit supprimée et qui revient à l'écran suivant.
		expect(socle.espions.ecrireAtomiquement).toHaveBeenCalledTimes(2)
		expect(socle.espions.ecrireAtomiquement.mock.calls[0]?.[0]).toEqual([
			{ operation: 'set', cle: cleVacances(ID_SEME), valeur: expect.anything() },
		])
		expect(socle.espions.ecrireAtomiquement.mock.calls[1]?.[0]).toEqual([
			{ operation: 'remove', cle: cleVacances(ID_SEME) },
		])

		// AUCUNE clé sous `vacances/` ne porte plus cet identifiant, et l'axe est vide.
		expect(clesPortant(await socle.keys(PREFIXE_VACANCES), ID_SEME)).toEqual([])
		expect(await socle.keys(PREFIXE_VACANCES)).toEqual([])
		expect(await service.lister()).toEqual([])
	})

	it('enSerie -- modifier mis en file apres un supprimer resolu rejette et ne recree pas la cle', async () => {
		const socle = persistanceSemee(PERIODE_SEMEE)

		// La transaction rend la main AVANT d'appliquer : c'est ce qui distingue les
		// deux mondes. Hors file, `modifier` lirait la période pendant que le `remove`
		// est encore en vol, la trouverait, et son `set` la RECRÉERAIT.
		const persistance: PersistanceFactice = {
			...socle,
			ecrireAtomiquement: async (operations) => {
				await tourDeBoucle()
				return socle.ecrireAtomiquement(operations)
			},
		}
		const { service } = monterService(persistance, MAINTENANT_DU_TEST)

		const suppression = service.supprimer(ID_SEME)
		const correction = service.modifier(ID_SEME, { ...SAISIE_VALIDE, motif: 'Trop tard' })

		await expect(suppression).resolves.toBeUndefined()
		// Oracle acté au contrat d'it2, jamais réinventé ici : `modifier` LÈVE sur un
		// identifiant inconnu et n'écrit alors rien du tout (§ 8 désaccord nº 10).
		await expect(correction).rejects.toThrow(/modifier appelée sur une période inconnue/)

		// UNE seule transaction en tout : celle du `remove`. La correction n'a rien
		// émis, donc rien n'a été recréé.
		expect(socle.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(socle.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{ operation: 'remove', cle: cleVacances(ID_SEME) },
		])
		expect(clesPortant(await socle.keys(PREFIXE_VACANCES), ID_SEME)).toEqual([])
		expect(socle.instantane()).toEqual({})
	})
})
