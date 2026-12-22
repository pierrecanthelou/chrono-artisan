import { creerEventBus } from '../EventBus'
import type { MarqueurAmorcage } from '../modele/amorcage'
import { creerModeleService, type Modele, type ModeleService } from '../ModeleService'
import { cleAmorcageCatalogue, cleModele, cleSeance } from '../persistenceKeys'
import type { StatutSeance } from '../regles'
import type { ReferenceClasseeSeance } from '../seance/referencesClassees'
import { creerSeanceService, type Seance, type SeanceService } from '../SeanceService'

import { creerPersistanceFactice, type PersistanceFactice } from './persistanceFactice'

/**
 * Contrat de l'**amorçage du catalogue** — itération 4 de `catalogue` (KR-032,
 * KR-040, CA-FIN-3).
 *
 * Ce fichier exerce la tranche entière, dans `brain/` et sans un pixel d'écran :
 * historique de séances réel (`SeanceService` sur la même persistance) → sélection
 * (`referencesClassees` + `prixDerniereClose`) → écriture atomique unique
 * (`ModeleService`). Les deux services partagent la persistance comme en
 * production, et **rien n'est déclaré à la main** : bouchonner
 * `referencesClassees` rendrait vertes par construction les deux règles que ce
 * fichier doit justement prouver (dédoublonnage par `cleReference`, filtre
 * statut+prix).
 *
 * L'horloge est **injectée** (KR-002) et volontairement différente des `creeeLe`
 * des séances semées : c'est ce qui rend visible qu'un `creeeLe` de séance ne
 * devient jamais le `prixMajLe` d'un modèle (KR-031).
 *
 * Ce que ce fichier prouve, et que rien d'autre ne prouvera :
 *  · le marqueur est lu **avant** tout balayage, et sa présence suffit — aucune
 *    ligne archivée ou supprimée par l’artisane ne peut renaître d'un redémarrage ;
 *  · l'amorçage **n'écrit jamais** par `creer`/`enregistrerDepuisCloture`, donc ne
 *    réactive jamais un homonyme archivé (KR-040) ;
 *  · une seule transaction pour tout le geste, marqueur compris, **y compris**
 *    quand elle ne crée aucune ligne.
 */

const MARDI_4_AOUT_9H = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
const UNE_HEURE_MS = 60 * 60 * 1000
/** Instant de l'amorçage — distinct de tous les `creeeLe` semés, exprès. */
const INSTANT_AMORCAGE = MARDI_4_AOUT_9H + 5 * UNE_HEURE_MS

/** Une séance de l'historique, semée directement — aucune bascule à jouer ici. */
function seanceSemee(options: {
	readonly id: string
	readonly reference: string
	readonly statut: StatutSeance
	readonly prixUnitaire?: number | null
	readonly creeeLe?: number
}): Seance {
	return {
		id: options.id,
		reference: options.reference,
		statut: options.statut,
		quantite: 3,
		prixUnitaire: options.prixUnitaire ?? null,
		creeeLe: options.creeeLe ?? MARDI_4_AOUT_9H,
	}
}

/** Un modèle déjà présent au catalogue, actif ou archivé selon `archiveLe`. */
function modeleSeme(options: {
	readonly id: string
	readonly libelle: string
	readonly prixUnitaire?: number
	readonly archiveLe?: number | null
}): Modele {
	return {
		id: options.id,
		libelle: options.libelle,
		prixUnitaire: options.prixUnitaire ?? 28,
		prixMajLe: MARDI_4_AOUT_9H,
		creeLe: MARDI_4_AOUT_9H,
		archiveLe: options.archiveLe ?? null,
	}
}

function creerPersistanceSemee(graine?: {
	readonly seances?: readonly Seance[]
	readonly modeles?: readonly Modele[]
	readonly marqueur?: MarqueurAmorcage
}): PersistanceFactice {
	const donneesInitiales: Record<string, unknown> = {}
	for (const seance of graine?.seances ?? []) {
		donneesInitiales[cleSeance(seance.id)] = seance
	}
	for (const modele of graine?.modeles ?? []) {
		donneesInitiales[cleModele(modele.id)] = modele
	}
	if (graine?.marqueur !== undefined) {
		donneesInitiales[cleAmorcageCatalogue()] = graine.marqueur
	}
	return creerPersistanceFactice({ donneesInitiales })
}

type Atelier = {
	readonly service: ModeleService
	readonly seanceService: SeanceService
	/**
	 * Espion du **balayage** de l'historique : c'est lui qui dit si un second
	 * amorçage a relu les séances ou s'est arrêté au marqueur. Il délègue au vrai
	 * `referencesClassees` — jamais un bouchon qui déclarerait le classement.
	 */
	readonly espionClassees: jest.Mock<Promise<readonly ReferenceClasseeSeance[]>, []>
}

/**
 * Monte les deux services sur une persistance donnée, comme `main.tsx` les monte.
 *
 * Appelée **deux fois sur la même persistance**, elle simule un redémarrage de
 * l'application : services neufs (donc mémoïsation d'amorçage vierge), données —
 * marqueur compris — inchangées. C'est le seul moyen d'éprouver l'idempotence
 * entre deux lancements, celle que le marqueur porte.
 */
function creerAtelier(persistance: PersistanceFactice, instant = INSTANT_AMORCAGE): Atelier {
	const maintenant = () => instant
	const seanceService = creerSeanceService({ persistance, bus: creerEventBus(), maintenant })
	const espionClassees = jest.fn(() => seanceService.referencesClassees())
	const service = creerModeleService({
		persistance,
		maintenant,
		seances: {
			detailSeance: (idSeance: string) => seanceService.detailSeance(idSeance),
			referencesClassees: espionClassees,
		},
	})
	return { service, seanceService, espionClassees }
}

/** Le marqueur tel qu'il est réellement sur l'appareil, `null` s'il est absent. */
async function lireMarqueur(persistance: PersistanceFactice): Promise<MarqueurAmorcage | null> {
	return await persistance.get<MarqueurAmorcage>(cleAmorcageCatalogue())
}

describe('amorcageCatalogue — amorcage initial (KR-032)', () => {
	it('historique riche et catalogue vide : une ligne par reference close, marqueur pose', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({
					id: 's-1',
					reference: 'Vache',
					statut: 'termine',
					prixUnitaire: 28,
					creeeLe: MARDI_4_AOUT_9H,
				}),
				seanceSemee({
					id: 's-2',
					reference: 'Mobile forêt',
					statut: 'archive',
					prixUnitaire: 42,
					creeeLe: MARDI_4_AOUT_9H + UNE_HEURE_MS,
				}),
				// En cours : elle n'a encore rien produit, donc rien à cataloguer.
				seanceSemee({
					id: 's-3',
					reference: 'Lapin',
					statut: 'demarre',
					prixUnitaire: 12,
					creeeLe: MARDI_4_AOUT_9H + 2 * UNE_HEURE_MS,
				}),
			],
		})
		const { service } = creerAtelier(persistance)

		const resultat = await service.amorcerDepuisHistorique()

		expect(resultat.statut).toBe('amorce')
		const catalogue = await service.lister()
		expect(catalogue).toHaveLength(2)
		const parLibelle = new Map(catalogue.map((modele) => [modele.libelle, modele]))
		expect(parLibelle.get('Vache')?.prixUnitaire).toBe(28)
		expect(parLibelle.get('Mobile forêt')?.prixUnitaire).toBe(42)
		expect(parLibelle.has('Lapin')).toBe(false)

		for (const modele of catalogue) {
			// UNE seule lecture d'horloge pour tout le geste : `creeLe` et `prixMajLe`
			// valent le même instant injecté sur TOUTES les lignes — et surtout, jamais
			// le `creeeLe` de la séance dont la ligne est née (KR-031).
			expect(modele.creeLe).toBe(INSTANT_AMORCAGE)
			expect(modele.prixMajLe).toBe(INSTANT_AMORCAGE)
			expect(modele.archiveLe).toBeNull()
		}
		expect(catalogue[0]?.id).not.toBe(catalogue[1]?.id)

		expect(await lireMarqueur(persistance)).toEqual({
			faitLe: INSTANT_AMORCAGE,
			modelesCrees: 2,
		})

		// UNE seule transaction pour les deux lignes ET le marqueur : un marqueur posé
		// sans les lignes condamnerait le catalogue à rester vide pour toujours, des
		// lignes posées sans marqueur renaîtraient à chaque lancement.
		expect(persistance.espions.set).not.toHaveBeenCalled()
		expect(persistance.espions.remove).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement.mock.calls[0]?.[0]).toHaveLength(3)
	})

	it('rend les lignes creees, et ce sont exactement celles du catalogue', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			],
		})
		const { service } = creerAtelier(persistance)

		const resultat = await service.amorcerDepuisHistorique()

		// Le résultat porte les lignes nées de CE geste — l'appelant n'a jamais à
		// relire la liste pour savoir ce que l'amorçage a fait.
		expect(resultat).toEqual({ statut: 'amorce', crees: await service.lister() })
	})
})

describe('amorcageCatalogue — idempotence (rejeu)', () => {
	it('second lancement sans nouvelle seance close : deja-amorce, zero ecriture, zero balayage', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			],
		})
		await creerAtelier(persistance).service.amorcerDepuisHistorique()
		const instantaneApresAmorcage = persistance.instantane()
		const ecrituresApresAmorcage = persistance.espions.ecrireAtomiquement.mock.calls.length

		// Redémarrage : services neufs, MÊME persistance — le marqueur a survécu.
		const relance = creerAtelier(persistance)
		const resultat = await relance.service.amorcerDepuisHistorique()

		expect(resultat).toEqual({ statut: 'deja-amorce' })
		// ZÉRO balayage : le marqueur est lu AVANT l'historique, pas après.
		expect(relance.espionClassees).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(ecrituresApresAmorcage)
		expect(persistance.instantane()).toEqual(instantaneApresAmorcage)
	})

	it('un marqueur deja present au tout premier lancement suffit — aucune ligne creee', async () => {
		// Cas d'une sauvegarde restaurée, ou d'un amorçage d'une version précédente :
		// le marqueur, et lui seul, décide. Son contenu n'est jamais relu pour décider.
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			],
			marqueur: { faitLe: MARDI_4_AOUT_9H, modelesCrees: 0 },
		})
		const { service, espionClassees } = creerAtelier(persistance)

		expect(await service.amorcerDepuisHistorique()).toEqual({ statut: 'deja-amorce' })
		expect(espionClassees).not.toHaveBeenCalled()
		expect(persistance.espions.ecrireAtomiquement).not.toHaveBeenCalled()
		expect(await service.lister()).toEqual([])
	})
})

describe('amorcageCatalogue — double declenchement concurrent (StrictMode)', () => {
	it('deux appels sans attendre le premier : une seule promesse, une seule transaction, un seul balayage', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			],
		})
		const { service, espionClassees } = creerAtelier(persistance)

		// La promesse est posée SYNCHRONIQUEMENT, avant tout `await` : le second appel
		// tombe sur la même, il ne rouvre pas un second balayage.
		const premier = service.amorcerDepuisHistorique()
		const second = service.amorcerDepuisHistorique()
		expect(second).toBe(premier)

		const [resultatPremier, resultatSecond] = await Promise.all([premier, second])

		expect(resultatPremier).toBe(resultatSecond)
		expect(espionClassees).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(await service.lister()).toHaveLength(1)
	})
})

describe('amorcageCatalogue — catalogue non vide au premier amorcage (KR-040)', () => {
	it('un homonyme ACTIF est laisse strictement intact, sans doublon, et les autres naissent quand meme', async () => {
		const deja = modeleSeme({ id: 'm-1', libelle: 'Vache', prixUnitaire: 28 })
		const persistance = creerPersistanceSemee({
			modeles: [deja],
			seances: [
				// Même création, graphie différente, prix différent : rien ne doit bouger.
				seanceSemee({
					id: 's-1',
					reference: '  vache ',
					statut: 'termine',
					prixUnitaire: 35,
					creeeLe: MARDI_4_AOUT_9H + UNE_HEURE_MS,
				}),
				// Et une référence que le catalogue ne connaît pas : l'exclusion est PAR
				// référence, jamais « le catalogue n'est pas vide, donc on ne fait rien ».
				seanceSemee({
					id: 's-2',
					reference: 'Mobile',
					statut: 'termine',
					prixUnitaire: 42,
				}),
			],
		})
		const { service } = creerAtelier(persistance)

		const resultat = await service.amorcerDepuisHistorique()

		expect(resultat.statut).toBe('amorce')
		const catalogue = await service.lister()
		expect(catalogue).toHaveLength(2)
		// L'entrée existante, champ pour champ : identifiant, prix, `prixMajLe` et
		// `archiveLe` intacts. Passer par `enregistrerDepuisCloture` aurait réécrit le
		// prix à 35 et fait remonter la ligne en tête — un prix confirmé qu'aucune
		// clôture n'a confirmé.
		expect(await service.modele('m-1')).toEqual(deja)
		expect(catalogue.filter((modele) => modele.libelle === 'Vache')).toEqual([deja])
		expect(catalogue.some((modele) => modele.libelle === 'Mobile')).toBe(true)
	})
})

describe('amorcageCatalogue — n active jamais un archive (KR-040)', () => {
	it('homonyme ARCHIVE et seance close du meme nom : reste archive, archiveLe et prix inchanges', async () => {
		const archive = modeleSeme({
			id: 'm-1',
			libelle: 'Vache',
			prixUnitaire: 28,
			archiveLe: MARDI_4_AOUT_9H,
		})
		const persistance = creerPersistanceSemee({
			modeles: [archive],
			seances: [
				seanceSemee({
					id: 's-1',
					reference: ' VACHE ',
					statut: 'termine',
					prixUnitaire: 35,
				}),
			],
		})
		const { service } = creerAtelier(persistance)

		const resultat = await service.amorcerDepuisHistorique()

		// Preuve que l'amorçage ne passe JAMAIS par `creer()` ni par
		// `enregistrerDepuisCloture()` : ces deux-là réactivent un homonyme archivé
		// (leur contrat depuis l'itération 3), donc `archiveLe` serait `null`, le prix
		// 35 et `prixMajLe` réécrit. Un archivage décidé par l’artisane serait annulé par
		// un simple redémarrage, sans une ligne d'erreur nulle part.
		expect(resultat).toEqual({ statut: 'amorce', crees: [] })
		expect(await service.modele('m-1')).toEqual(archive)
		// Et aucune SECONDE ligne : un seul `cleReference` dans tout le catalogue,
		// archivé ou non (CA-CAT-3/CA-CAT-6).
		expect(await service.lister()).toEqual([])
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledWith([
			{
				operation: 'set',
				cle: cleAmorcageCatalogue(),
				valeur: { faitLe: INSTANT_AMORCAGE, modelesCrees: 0 },
			},
		])
	})
})

describe('amorcageCatalogue — idempotence apres supprimer(), defense en profondeur', () => {
	it('une ligne amorcee puis supprimee ne renait pas au lancement suivant', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
				seanceSemee({
					id: 's-2',
					reference: 'Mobile',
					statut: 'termine',
					prixUnitaire: 42,
				}),
			],
		})
		const premier = creerAtelier(persistance)
		await premier.service.amorcerDepuisHistorique()
		const vache = (await premier.service.lister()).find((modele) => modele.libelle === 'Vache')

		// Le seul chemin qui rend une ligne d'origine amorçage supprimable : la séance
		// qui la fabriquait est elle-même supprimée côté `production` (CA-LST-5). Sans
		// elle, `aDejaEteFabrique()` bloque `supprimer()` — c'est l'autre moitié de la
		// double protection (§ 8 rangée 1), assertée dans `ModeleService.test.ts`.
		await premier.seanceService.supprimer('s-1')
		await premier.service.supprimer(vache?.id ?? '')
		expect((await premier.service.lister()).map((modele) => modele.libelle)).toEqual(['Mobile'])

		// L’artisane refait une vache et la clôture : l'historique porte de nouveau une
		// séance close « Vache ». En production, c'est `enregistrerDepuisCloture` — un
		// AUTRE producteur — qui réinscrirait la ligne, et c'est son droit. Ce qui est
		// interdit ici, c'est que l'AMORÇAGE la ressuscite au redémarrage suivant.
		await persistance.set(
			cleSeance('s-3'),
			seanceSemee({
				id: 's-3',
				reference: 'Vache',
				statut: 'termine',
				prixUnitaire: 35,
				creeeLe: MARDI_4_AOUT_9H + UNE_HEURE_MS,
			}),
		)

		const relance = creerAtelier(persistance)
		const resultat = await relance.service.amorcerDepuisHistorique()

		expect(resultat).toEqual({ statut: 'deja-amorce' })
		expect(relance.espionClassees).not.toHaveBeenCalled()
		expect((await relance.service.lister()).map((modele) => modele.libelle)).toEqual(['Mobile'])
	})
})

describe('amorcageCatalogue — filtre statut et prix (CA-FIN-3)', () => {
	it('seances en cours et closes sans prix exploitable : aucune ligne', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				// En cours : rien n'en est encore sorti, quel que soit le prix saisi.
				seanceSemee({
					id: 's-1',
					reference: 'EnAttente',
					statut: 'nouveau',
					prixUnitaire: 28,
				}),
				seanceSemee({
					id: 's-2',
					reference: 'EnCours',
					statut: 'demarre',
					prixUnitaire: 28,
				}),
				seanceSemee({ id: 's-3', reference: 'EnPause', statut: 'pause', prixUnitaire: 28 }),
				// Closes, mais sans prix exploitable : `terminer` accepte 0 €, le
				// catalogue non (CA-CAT-2). `null` est l'état d'un prix jamais saisi.
				seanceSemee({
					id: 's-4',
					reference: 'Gratuite',
					statut: 'termine',
					prixUnitaire: 0,
				}),
				seanceSemee({
					id: 's-5',
					reference: 'Negative',
					statut: 'termine',
					prixUnitaire: -1,
				}),
				seanceSemee({
					id: 's-6',
					reference: 'SansPrix',
					statut: 'archive',
					prixUnitaire: null,
				}),
				seanceSemee({
					id: 's-7',
					reference: 'NonFinie',
					statut: 'termine',
					prixUnitaire: Number.POSITIVE_INFINITY,
				}),
				seanceSemee({
					id: 's-8',
					reference: 'PasUnNombre',
					statut: 'archive',
					prixUnitaire: Number.NaN,
				}),
				// La seule qui doit engendrer une ligne.
				seanceSemee({ id: 's-9', reference: 'Vache', statut: 'termine', prixUnitaire: 28 }),
			],
		})
		const { service } = creerAtelier(persistance)

		await service.amorcerDepuisHistorique()

		expect((await service.lister()).map((modele) => modele.libelle)).toEqual(['Vache'])
		expect(await lireMarqueur(persistance)).toEqual({
			faitLe: INSTANT_AMORCAGE,
			modelesCrees: 1,
		})
	})
})

describe('amorcageCatalogue — dedoublonnage par cleReference (KR-031)', () => {
	it('deux seances closes du meme nom normalise : une seule ligne, graphie et prix de la plus recente', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({
					id: 's-1',
					reference: 'Vache',
					statut: 'termine',
					prixUnitaire: 28,
					creeeLe: MARDI_4_AOUT_9H,
				}),
				seanceSemee({
					id: 's-2',
					reference: '  VACHE ',
					statut: 'archive',
					prixUnitaire: 35,
					creeeLe: MARDI_4_AOUT_9H + UNE_HEURE_MS,
				}),
			],
		})
		const { service } = creerAtelier(persistance)

		await service.amorcerDepuisHistorique()

		const catalogue = await service.lister()
		expect(catalogue).toHaveLength(1)
		// La graphie est celle de la séance dominante du groupe, rognée — la ligne de
		// catalogue et le raccourci CA-CHR-4 affichent le même nom.
		expect(catalogue[0]?.libelle).toBe('VACHE')
		// Le prix est celui de la clôture la plus récente, jamais de la première lue.
		expect(catalogue[0]?.prixUnitaire).toBe(35)
	})
})

describe('amorcageCatalogue — historique vide', () => {
	it('aucune seance close exploitable : marqueur pose, zero ligne, etat vide intact (CA-CAT-1)', async () => {
		const persistance = creerPersistanceSemee({
			seances: [
				seanceSemee({ id: 's-1', reference: 'Vache', statut: 'demarre', prixUnitaire: 28 }),
			],
		})
		const { service } = creerAtelier(persistance)

		const resultat = await service.amorcerDepuisHistorique()

		expect(resultat).toEqual({ statut: 'amorce', crees: [] })
		expect(await service.lister()).toEqual([])
		// Le marqueur est écrit MÊME à zéro ligne : sans lui, chaque ouverture
		// rebalaierait tout l'historique pour ne rien trouver.
		expect(await lireMarqueur(persistance)).toEqual({
			faitLe: INSTANT_AMORCAGE,
			modelesCrees: 0,
		})
		expect(persistance.espions.ecrireAtomiquement).toHaveBeenCalledTimes(1)
	})

	it('et le lancement suivant ne rebalaye rien — pas de relance', async () => {
		const persistance = creerPersistanceSemee({})
		await creerAtelier(persistance).service.amorcerDepuisHistorique()

		const relance = creerAtelier(persistance)
		expect(await relance.service.amorcerDepuisHistorique()).toEqual({ statut: 'deja-amorce' })
		expect(relance.espionClassees).not.toHaveBeenCalled()
	})
})
