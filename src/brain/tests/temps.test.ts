import {
	autreDuJourMs,
	dureeFabricationVueMs,
	appliquerAjustementsJournees,
	cleJour,
	cumulerIntervalle,
	dureeEcoulee,
	formaterDureeHeuresMinutes,
	totaliserFabricationSeanceMs,
	totaliserJourMs,
	unionPlagesMs,
	type FluxJournee,
	type PlageJour,
	type SourcesJour,
} from '../utils/temps'

/**
 * Tests de contrat des primitives de temps.
 *
 * Fichier à part, et pas un `describe` de plus dans `SeanceService.test.ts` :
 * `src/brain/utils/temps.ts` est le périmètre du score de mutation (`stryker.config.json`,
 * docs/WORKFLOW.md § Score de mutation) et `enableFindRelatedTests` ne retrouve les
 * tests d'un mutant que par le graphe d'imports. Un fichier de test dédié garde le
 * lien direct entre le fichier muté et les assertions qui le tiennent.
 *
 * Les assertions portent sur des **valeurs exactes** — la différence en millisecondes,
 * la chaîne de jour civil au caractère près — jamais sur le déroulé : c'est cette
 * arithmétique-là que le score de mutation va sonder.
 */

const T0 = 1_785_000_000_000

describe('utils/temps — arithmetique de duree et bornes de journee', () => {
	it('dureeEcoulee est la difference exacte des deux bornes', () => {
		expect(dureeEcoulee(T0, T0)).toBe(0)
		expect(dureeEcoulee(T0, T0 + 1)).toBe(1)
		expect(dureeEcoulee(T0, T0 + 600_000)).toBe(600_000)
		expect(dureeEcoulee(T0, T0 + 3_600_000)).toBe(3_600_000)
		// 2 h 37 min 5 s = 9 425 000 ms — valeur posée, pas « un nombre ».
		expect(dureeEcoulee(T0, T0 + 9_425_000)).toBe(9_425_000)
	})

	it('dureeEcoulee rend une valeur negative si l horloge recule, sans la masquer', () => {
		// Décision produit absente de la spec : on ne l'invente pas ici. Un
		// Math.max(0, …) transformerait une horloge régressive en silence.
		expect(dureeEcoulee(T0, T0 - 1_000)).toBe(-1_000)
	})

	it('cleJour rend le jour civil local, aux bornes exactes de la journee', () => {
		// Construction en heure locale des deux côtés : l'assertion ne dépend
		// d'aucun fuseau particulier.
		const finDe4Aout = new Date(2026, 7, 4, 23, 59, 59, 999).getTime()
		const debutDe5Aout = new Date(2026, 7, 5, 0, 0, 0, 0).getTime()

		expect(cleJour(finDe4Aout)).toBe('2026-08-04')
		expect(cleJour(debutDe5Aout)).toBe('2026-08-05')
		// Une milliseconde sépare les deux : la borne est nette, pas approchée.
		expect(debutDe5Aout - finDe4Aout).toBe(1)
	})

	it('cleJour complete mois et jour sur deux chiffres', () => {
		expect(cleJour(new Date(2026, 0, 5, 12, 0, 0, 0).getTime())).toBe('2026-01-05')
		expect(cleJour(new Date(2026, 8, 30, 12, 0, 0, 0).getTime())).toBe('2026-09-30')
		expect(cleJour(new Date(2026, 11, 31, 12, 0, 0, 0).getTime())).toBe('2026-12-31')
	})

	it('cumulerIntervalle additionne l ecoule au cumule et derive le jour du debut', () => {
		// 9 h 30 → 11 h 00 = 1 h 30 = 5 400 000 ms. Valeurs posées, jamais « un
		// nombre » : c'est cette addition-là que le score de mutation va sonder.
		const debut = new Date(2026, 7, 4, 9, 30, 0, 0).getTime()
		const fin = new Date(2026, 7, 4, 11, 0, 0, 0).getTime()
		expect(dureeEcoulee(debut, fin)).toBe(5_400_000)

		// Journée sans entrée : le cumul part de zéro et vaut exactement l'écoulé.
		expect(cumulerIntervalle(debut, fin, 0)).toEqual({
			jour: '2026-08-04',
			dureeCumuleeMs: 5_400_000,
		})

		// Journée déjà commencée : 45 min déjà posées + 1 h 30 = 2 h 15 = 8 100 000 ms.
		// Une soustraction rendrait 2 700 000 − 5 400 000 = −2 700 000, jamais ça.
		expect(cumulerIntervalle(debut, fin, 2_700_000)).toEqual({
			jour: '2026-08-04',
			dureeCumuleeMs: 8_100_000,
		})

		// Le total est bien `cumulé + écoulé`, pas un des deux : les trois nombres
		// sont distincts deux à deux, aucune coïncidence ne peut faire passer.
		expect(cumulerIntervalle(debut, fin, 2_700_000).dureeCumuleeMs).toBe(
			2_700_000 + dureeEcoulee(debut, fin),
		)
		expect(cumulerIntervalle(debut, fin, 0).jour).toBe(cleJour(debut))
	})

	it('cumulerIntervalle rattache l intervalle au jour du DEBUT, a cheval sur minuit', () => {
		// 23 h 45 le 4 août → 00 h 15 le 5 : 30 min, comptées au 4. Le jour de la fin
		// donnerait « 2026-08-05 » — c'est la seule assertion qui les distingue.
		const debut = new Date(2026, 7, 4, 23, 45, 0, 0).getTime()
		const fin = new Date(2026, 7, 5, 0, 15, 0, 0).getTime()

		expect(cumulerIntervalle(debut, fin, 0)).toEqual({
			jour: '2026-08-04',
			dureeCumuleeMs: 1_800_000,
		})
		expect(cleJour(fin)).toBe('2026-08-05')
	})

	it('cumulerIntervalle rend une entree complete, jamais un objet ampute', () => {
		// L'entrée de JournéeTravail se persiste telle quelle : un champ manquant
		// écrirait une journée sans jour ou sans durée, et la clé de persistance se
		// construit sur `jour`.
		const debut = new Date(2026, 7, 4, 14, 0, 0, 0).getTime()
		const flux = cumulerIntervalle(debut, debut + 600_000, 1_000)

		expect(Object.keys(flux).sort()).toEqual(['dureeCumuleeMs', 'jour'])
		expect(flux.jour).toBe('2026-08-04')
		expect(flux.dureeCumuleeMs).toBe(601_000)
	})

	it('cleJour complete l annee sur quatre chiffres', () => {
		// Seul témoin du `padStart(4, '0')` de l'année : sur une année à quatre
		// chiffres, le remplissage ne change rien et n'est donc pas éprouvé. Le score
		// de mutation l'a montré — mutant `StringLiteral` survivant `padStart(4, "")`,
		// vert sur toutes les autres assertions de ce fichier. Une année à trois
		// chiffres est le plus petit cas qui discrimine `0999` de `999`, et la clé de
		// `JournéeTravail` doit rester triable par ordre lexicographique.
		expect(cleJour(new Date(999, 0, 5, 12, 0, 0, 0).getTime())).toBe('0999-01-05')
	})
})

/**
 * Horloge pilotée à la main — jamais l'horloge ambiante, jamais `Date.now()`.
 * `totaliserJourMs` la reçoit en paramètre : c'est ce qui rend le cumul du jour
 * assertable à la milliseconde sans attendre une seconde de temps mural.
 */
function creerHorlogePilotee(instantInitial: number): {
	maintenant: () => number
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

const JOUR_4_AOUT = '2026-08-04'
const MIDI_4_AOUT = new Date(2026, 7, 4, 12, 0, 0, 0).getTime()
const DIX_MINUTES_MS = 10 * 60 * 1000

/**
 * Sources vides du 4 août : chaque test ne pose que le terme qu'il éprouve.
 *
 * `plages: []` n'est pas un remplissage de confort — le champ est **requis**, et
 * une journée sans créneau est exactement le cas 1 / cas 2 de la table des cas de
 * cumul (doc de critères § 14 point 14) : sans plage, le total reste la somme
 * fabrication + « Autre », valeur inchangée par l'enveloppe.
 */
const SOURCES_VIDES: SourcesJour = {
	jour: JOUR_4_AOUT,
	cumulesFabricationMs: [],
	autresClos: [],
	plages: [],
	autreImposeMs: null,
	intervalleEnCours: null,
}

/** Une heure de la journée du 4 août, en ms absolues — pour les « Autre » clos. */
function le4AoutA(heures: number, minutes: number): number {
	return new Date(2026, 7, 4, heures, minutes, 0, 0).getTime()
}

describe('utils/temps — totaliserJourMs, cumul du jour (CA-CHR-1)', () => {
	it('totaliserJourMs additionne journee et autre sans intervalle actif', () => {
		// Trois valeurs distinctes deux à deux, aucune multiple d'une autre : ni une
		// soustraction, ni un maximum, ni « le premier terme » ne peut passer.
		// 1 h 30 (5 400 000) + 25 min (1 500 000) de fabrication, plus un « Autre »
		// de 20 min (1 200 000) et un autre de 7 min (420 000) = 8 520 000 ms.
		const debutAutre = new Date(2026, 7, 4, 9, 0, 0, 0).getTime()
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [5_400_000, 1_500_000],
			autresClos: [
				{ debut: debutAutre, fin: debutAutre + 1_200_000 },
				{ debut: debutAutre + 2_000_000, fin: debutAutre + 2_000_000 + 420_000 },
			],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(8_520_000)

		// Fabrication seule et « Autre » seul, chacun à sa valeur exacte : c'est ce
		// qui prouve que le total ci-dessus est bien la somme des DEUX espaces de
		// clés, et pas deux fois le même.
		expect(
			totaliserJourMs(
				{ ...SOURCES_VIDES, cumulesFabricationMs: [5_400_000, 1_500_000] },
				MIDI_4_AOUT,
			),
		).toBe(6_900_000)
		expect(
			totaliserJourMs({ ...SOURCES_VIDES, autresClos: sources.autresClos }, MIDI_4_AOUT),
		).toBe(1_620_000)
	})

	it('totaliserJourMs rend exactement zero sur une journee sans aucune entree', () => {
		// Le neutre des deux réductions : sans lui, une somme partant de 1 ou du
		// premier élément passerait inaperçue sur toutes les autres assertions.
		expect(totaliserJourMs(SOURCES_VIDES, MIDI_4_AOUT)).toBe(0)
		// Et une entrée à zéro milliseconde reste une entrée, pas un total non nul.
		expect(totaliserJourMs({ ...SOURCES_VIDES, cumulesFabricationMs: [0] }, MIDI_4_AOUT)).toBe(
			0,
		)
		expect(totaliserJourMs({ ...SOURCES_VIDES, cumulesFabricationMs: [1] }, MIDI_4_AOUT)).toBe(
			1,
		)
	})

	it('totaliserJourMs inclut l ecoule de l intervalle actif via horloge fake', () => {
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		const debut = MIDI_4_AOUT - DIX_MINUTES_MS
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			// 45 min déjà versées dans la journée.
			cumulesFabricationMs: [2_700_000],
			intervalleEnCours: { debut, categorie: 'production' },
		}

		// 45 min posées + 10 min en cours = 55 min = 3 300 000 ms, à la milliseconde.
		expect(totaliserJourMs(sources, horloge.maintenant())).toBe(3_300_000)

		// L'intervalle actif seul vaut exactement son écoulé — le terme est bien
		// ajouté, pas substitué au cumul.
		expect(
			totaliserJourMs(
				{ ...SOURCES_VIDES, intervalleEnCours: { debut, categorie: 'production' } },
				horloge.maintenant(),
			),
		).toBe(DIX_MINUTES_MS)
	})

	it('totaliserJourMs exclut un intervalle ouvert la veille et toujours actif', () => {
		// Ouvert le 3 août à 23 h 45, toujours actif à midi le 4 : il appartient au
		// jour de son DÉBUT (doc de critères § 14, point ouvert nº 4, tranché).
		const debutHier = new Date(2026, 7, 3, 23, 45, 0, 0).getTime()
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [1_800_000],
			intervalleEnCours: { debut: debutHier, categorie: 'production' },
		}

		expect(cleJour(debutHier)).toBe('2026-08-03')
		// 30 min versées, et rien d'autre : les 12 h 15 de l'intervalle de la veille
		// n'entrent pas dans le total d'aujourd'hui.
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(1_800_000)

		// Le MÊME intervalle, compté dans le total du 3 août : la règle exclut par
		// rattachement, elle ne jette rien. 23 h 45 → 12 h 00 le lendemain = 12 h 15
		// = 44 100 000 ms, valeur posée et non recalculée dans l'assertion.
		expect(
			totaliserJourMs(
				{ ...sources, jour: '2026-08-03', cumulesFabricationMs: [] },
				MIDI_4_AOUT,
			),
		).toBe(44_100_000)
	})

	it('totaliserJourMs avance d exactement 10 min apres une horloge fake avancee de 10 min, intervalleEnCours inchange', () => {
		// Méthode QA de CA-TEC-3, reprise mot pour mot : la durée est RECALCULÉE
		// depuis la borne stockée, jamais accumulée. Les sources ne bougent pas d'un
		// octet entre les deux mesures — seule l'horloge avance.
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			intervalleEnCours: { debut: MIDI_4_AOUT, categorie: 'production' },
		}

		const avant = totaliserJourMs(sources, horloge.maintenant())
		expect(avant).toBe(0)

		horloge.avancerDe(DIX_MINUTES_MS)
		const apres = totaliserJourMs(sources, horloge.maintenant())

		expect(apres).toBe(DIX_MINUTES_MS)
		expect(apres - avant).toBe(DIX_MINUTES_MS)
		expect(sources.intervalleEnCours).toEqual({ debut: MIDI_4_AOUT, categorie: 'production' })
	})
})

/**
 * `unionPlagesMs` et la règle de l'**enveloppe** — doc de critères § 14 point 14,
 * table des cas de cumul, relue et validée avec l’artisane le 2026-08-28.
 *
 * Chaque valeur attendue de ce bloc se trace jusqu'à une ligne de cette table, et
 * le numéro de cas est cité en commentaire. Aucune ne vient du code, d'un
 * prototype `.dc.html` (données factices par construction) ni du `received:` d'un
 * jest rouge : le vert est ce que cet instrument produit, il ne peut donc pas voir
 * qu'on lui a recopié le défaut.
 *
 * Ce qui n'est **pas** vérifiable ici, et qu'aucun instrument du dépôt ne peut
 * voir (KR-070/KR-072) : l'exactitude *terrain* du total. `EntreeJournee` ne porte
 * que `dureeCumuleeMs`, aucune borne — l'intersection réelle entre une séance et
 * une plage n'est pas calculable. Les assertions portent donc sur la **formule**,
 * jamais sur « le temps réellement travaillé ».
 */
/**
 * `autreDuJourMs` et le **gel borné** du temps « Autre » ajusté — doc de critères
 * § 3 bis, CA-AUT-1 et CA-AUT-4, écrits le 2026-09-02.
 *
 * Chaque valeur attendue se trace jusqu'à la QA de son critère : « poser 02:35 sur
 * un jour mesuré à 20 min l'y met à 2 h 35, jamais à 2 h 55 » (CA-AUT-1) et
 * « horloge injectée +5 min : […] la part fabrication continue de se réactualiser ;
 * seule la part "Autre" reste gelée » (CA-AUT-4). Aucune ne vient du code, ni du
 * `received` d'un jest rouge, ni d'un prototype `.dc.html` (données factices par
 * construction, KR-013).
 */

/** 2 h 35 en millisecondes — la valeur que CA-AUT-1 fait poser sur le jour. */
const DEUX_H_35_MS = (2 * 60 + 35) * 60_000
/** 2 h 55 — la somme que CA-AUT-1 interdit : 20 min mesurées PLUS 2 h 35. */
const DEUX_H_55_MS = (2 * 60 + 55) * 60_000
/** 20 min — l'« Autre » déjà mesuré du jour dans la QA de CA-AUT-1. */
const VINGT_MINUTES_MS = 20 * 60_000
const CINQ_MINUTES_MS = 5 * 60_000

/** L'« Autre » de 20 min du 4 août : 09:00 → 09:20, bornes absolues. */
const AUTRE_CLOS_20_MIN = { debut: le4AoutA(9, 0), fin: le4AoutA(9, 20) }

describe('utils/temps — autreDuJourMs, substitution absolue (CA-AUT-1, KR-076)', () => {
	it('rend la somme mesuree quand aucun ajustement n est pose', () => {
		// Deux intervalles clos distincts, dont aucun n'est multiple de l'autre : ni
		// « le premier », ni un maximum, ni une soustraction ne peut passer.
		// 20 min (1 200 000) + 7 min (420 000) = 1 620 000 ms.
		const sept = { debut: le4AoutA(14, 0), fin: le4AoutA(14, 7) }
		expect(
			autreDuJourMs({ ...SOURCES_VIDES, autresClos: [AUTRE_CLOS_20_MIN, sept] }, MIDI_4_AOUT),
		).toBe(1_620_000)

		// Une journée sans aucune entrée vaut exactement zéro : le neutre de la
		// réduction, sans lequel une somme partant du premier élément passerait
		// inaperçue partout ailleurs.
		expect(autreDuJourMs(SOURCES_VIDES, MIDI_4_AOUT)).toBe(0)
	})

	it('remplace la mesure par la valeur imposee, jamais ne l y ajoute', () => {
		// CA-AUT-1, mot pour mot : « poser 02:35 sur un jour mesuré à 20 min l'y met
		// à 2 h 35, jamais à 2 h 55 ». C'est KR-021 étendu au-delà de la fabrication.
		const jourMesure: SourcesJour = { ...SOURCES_VIDES, autresClos: [AUTRE_CLOS_20_MIN] }
		expect(autreDuJourMs(jourMesure, MIDI_4_AOUT)).toBe(VINGT_MINUTES_MS)

		const jourAjuste: SourcesJour = { ...jourMesure, autreImposeMs: DEUX_H_35_MS }
		expect(autreDuJourMs(jourAjuste, MIDI_4_AOUT)).toBe(DEUX_H_35_MS)
		expect(autreDuJourMs(jourAjuste, MIDI_4_AOUT)).not.toBe(DEUX_H_55_MS)

		// « L'ajouter là où il n'existait pas est le même geste » : un jour sans
		// aucun « Autre » mesuré vaut la même valeur imposée, à la milliseconde.
		expect(autreDuJourMs({ ...SOURCES_VIDES, autreImposeMs: DEUX_H_35_MS }, MIDI_4_AOUT)).toBe(
			DEUX_H_35_MS,
		)

		// Un ajustement à ZÉRO reste un ajustement, jamais une absence : sans cette
		// assertion, un `autreImposeMs || mesure` passerait au vert et rendrait les
		// 20 min mesurées à la place du zéro que l’artisane a posé.
		expect(autreDuJourMs({ ...jourMesure, autreImposeMs: 0 }, MIDI_4_AOUT)).toBe(0)
	})

	it('compte l intervalle Autre en cours quand aucun ajustement n est pose', () => {
		// Première branche de KR-076. L'« Autre » a démarré à 11:50, il est midi :
		// 10 min en cours, plus les 20 min closes = 30 min.
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [AUTRE_CLOS_20_MIN],
			intervalleEnCours: { debut: MIDI_4_AOUT - DIX_MINUTES_MS, categorie: 'autre' },
		}
		expect(autreDuJourMs(sources, MIDI_4_AOUT)).toBe(VINGT_MINUTES_MS + DIX_MINUTES_MS)
	})

	it('ignore l intervalle Autre en cours quand un ajustement est pose', () => {
		// Seconde branche de KR-076, et c'est celle qui coûte cher si elle tombe :
		// une implémentation qui ADDITIONNERAIT ferait retomber le jour de 2 h 45 à
		// 2 h 35 au `fermerAutre`, du temps mesuré avalé en silence.
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [AUTRE_CLOS_20_MIN],
			autreImposeMs: DEUX_H_35_MS,
			intervalleEnCours: { debut: MIDI_4_AOUT - DIX_MINUTES_MS, categorie: 'autre' },
		}
		expect(autreDuJourMs(sources, MIDI_4_AOUT)).toBe(DEUX_H_35_MS)
		expect(autreDuJourMs(sources, MIDI_4_AOUT)).not.toBe(DEUX_H_35_MS + DIX_MINUTES_MS)
	})

	it('ne compte jamais un intervalle de fabrication, ni un Autre commence la veille', () => {
		// La catégorie décide : un chronomètre de séance ne verse rien dans le terme
		// « Autre » — c'est `totaliserJourMs` qui l'ajoute à part (CA-AUT-4).
		expect(
			autreDuJourMs(
				{
					...SOURCES_VIDES,
					intervalleEnCours: {
						debut: MIDI_4_AOUT - DIX_MINUTES_MS,
						categorie: 'production',
					},
				},
				MIDI_4_AOUT,
			),
		).toBe(0)

		// Et le jour de rattachement décide aussi : un « Autre » ouvert le 3 août à
		// 23:45 et toujours actif appartient au 3 (§ 14, point ouvert nº 4).
		const debutHier = new Date(2026, 7, 3, 23, 45, 0, 0).getTime()
		expect(
			autreDuJourMs(
				{ ...SOURCES_VIDES, intervalleEnCours: { debut: debutHier, categorie: 'autre' } },
				MIDI_4_AOUT,
			),
		).toBe(0)
	})
})

describe('utils/temps — cumulDuJour sous ajustement (CA-AUT-4)', () => {
	it('sans seance en cours, +5min horloge ne change pas le cumul', () => {
		// QA de CA-AUT-4, premier cas : « Horloge injectée +5 min, aucun chronomètre
		// de séance en cours : cumul du jour inchangé ». L'« Autre » du jour tourne
		// DEPUIS 11:50 — c'est bien lui que l'ajustement gèle, et pas l'absence de
		// chronomètre qui rend le test vrai.
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [AUTRE_CLOS_20_MIN],
			autreImposeMs: DEUX_H_35_MS,
			intervalleEnCours: { debut: MIDI_4_AOUT - DIX_MINUTES_MS, categorie: 'autre' },
		}

		const avant = totaliserJourMs(sources, horloge.maintenant())
		expect(avant).toBe(DEUX_H_35_MS)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const apres = totaliserJourMs(sources, horloge.maintenant())

		expect(apres).toBe(DEUX_H_35_MS)
		expect(apres - avant).toBe(0)
	})

	it('avec seance en cours, +5min horloge fait avancer la part fabrication', () => {
		// QA de CA-AUT-4, second cas : « la part fabrication continue de se
		// réactualiser (CA-CHR-1) ; seule la part "Autre" reste gelée à sa valeur
		// ajustée ». Lue au pied de la lettre, la QA d'origine gelait le cumul
		// ENTIER et contredisait CA-CHR-1 — désaccord nº 2 du plan d'itération.
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [AUTRE_CLOS_20_MIN],
			autreImposeMs: DEUX_H_35_MS,
			// La séance a démarré à midi pile : son écoulé vaut zéro à la première
			// mesure, puis exactement l'avance de l'horloge.
			intervalleEnCours: { debut: MIDI_4_AOUT, categorie: 'production' },
		}

		const avant = totaliserJourMs(sources, horloge.maintenant())
		expect(avant).toBe(DEUX_H_35_MS)

		horloge.avancerDe(CINQ_MINUTES_MS)
		const apres = totaliserJourMs(sources, horloge.maintenant())

		// 2 h 35 gelées + 5 min de fabrication = 2 h 40, à la milliseconde.
		expect(apres).toBe(DEUX_H_35_MS + CINQ_MINUTES_MS)
		expect(apres - avant).toBe(CINQ_MINUTES_MS)
	})

	it('le retrait rend le cumul mesure, a la minute', () => {
		// CA-AUT-3 : « le retrait rend la valeur mesurée, à la minute ». Les mêmes
		// sources, `autreImposeMs` en moins, valent leurs 20 min mesurées — et
		// l'intervalle « Autre » en cours redevient comptable.
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [AUTRE_CLOS_20_MIN],
			autreImposeMs: DEUX_H_35_MS,
			intervalleEnCours: { debut: MIDI_4_AOUT - DIX_MINUTES_MS, categorie: 'autre' },
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(DEUX_H_35_MS)
		expect(totaliserJourMs({ ...sources, autreImposeMs: null }, MIDI_4_AOUT)).toBe(
			VINGT_MINUTES_MS + DIX_MINUTES_MS,
		)
	})

	it('un ajustement ne perce pas l enveloppe d un creneau', () => {
		// CA-AUT-2, la même journée que la QA du critère mais vue du total : boutique
		// 9 h–19 h (dix heures d'enveloppe) et un ajustement « Autre » de 3 h. Le
		// total du jour reste DIX heures — l'« Autre » ventile l'enveloppe, il ne s'y
		// ajoute pas (§ 14 point 14). Treize heures serait la somme, et c'est
		// exactement ce que la règle refuse.
		const troisHeuresMs = 3 * 3_600_000
		const dixHeuresMs = 10 * 3_600_000
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			plages: [{ debut: '09:00', fin: '19:00' }],
			autreImposeMs: troisHeuresMs,
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(dixHeuresMs)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(dixHeuresMs + troisHeuresMs)

		// L'enveloppe s'étire quand même : un ajustement de douze heures dans une
		// plage de dix en compte douze (cas 9), le `max` ne plafonne pas.
		expect(totaliserJourMs({ ...sources, autreImposeMs: 12 * 3_600_000 }, MIDI_4_AOUT)).toBe(
			12 * 3_600_000,
		)
	})
})

describe('utils/temps — unionPlagesMs, union des plages de creneaux (CA-CHR-1)', () => {
	it('unionPlagesMs rend exactement zero sans aucune plage', () => {
		// Le neutre : sans lui, une somme partant du premier élément passerait
		// inaperçue sur toutes les autres assertions. C'est aussi ce que reçoit
		// `totaliserJourMs` sur une journée sans créneau (cas 1 et 2).
		expect(unionPlagesMs([])).toBe(0)
	})

	it('unionPlagesMs rend la plage elle-meme sur un creneau seul', () => {
		// cas 3 — un créneau seul vaut la plage du créneau. 09:00 → 12:00 = 180 min
		// = 10 800 000 ms.
		expect(unionPlagesMs([{ debut: '09:00', fin: '12:00' }])).toBe(10_800_000)
	})

	it('unionPlagesMs additionne deux plages disjointes', () => {
		// cas 8 — « marché 9h–12h puis boutique 12h–19h […] donne bien dix heures ».
		// Valeur écrite dans le doc de critères § 14 point 14, commentaire du cas 8.
		// 10 h = 36 000 000 ms.
		expect(
			unionPlagesMs([
				{ debut: '09:00', fin: '12:00' },
				{ debut: '12:00', fin: '19:00' },
			]),
		).toBe(36_000_000)
	})

	it('unionPlagesMs ne compte le recouvrement de deux plages qu une seule fois', () => {
		// cas 8 — « deux créneaux 9h–14h et 12h–19h donnent dix heures, pas douze ».
		// Les deux valeurs sont dans le doc de critères § 14 point 14, commentaire du
		// cas 8 : 10 h = 36 000 000 ms, et surtout PAS 12 h = 43 200 000 ms.
		const chevauchantes: readonly PlageJour[] = [
			{ debut: '09:00', fin: '14:00' },
			{ debut: '12:00', fin: '19:00' },
		]

		expect(unionPlagesMs(chevauchantes)).toBe(36_000_000)
		expect(unionPlagesMs(chevauchantes)).not.toBe(43_200_000)
	})

	it('unionPlagesMs rend 240 min sur 09:00-11:00 et 10:00-13:00, pas 300', () => {
		// cas 8 — 120 min + 180 min avec 60 min de recouvrement : l'union vaut
		// 240 min = 14 400 000 ms, la somme naïve vaudrait 300 min = 18 000 000 ms.
		const plages: readonly PlageJour[] = [
			{ debut: '09:00', fin: '11:00' },
			{ debut: '10:00', fin: '13:00' },
		]

		expect(unionPlagesMs(plages)).toBe(14_400_000)
		expect(unionPlagesMs(plages)).not.toBe(18_000_000)
	})

	it('unionPlagesMs ne depend pas de l ordre d entree des plages', () => {
		// L'ordre vient de `keys()`, dont l'énumération n'est PAS un contrat, et rien
		// n'ordonne les créneaux d'un même jour. Les deux sens sont assertés, jamais
		// un seul : sur le seul sens déjà trié, un tri absent rendrait la bonne
		// valeur — et sur le seul sens inverse, un comparateur qui inverse tout la
		// rendrait aussi.
		const croissant: readonly PlageJour[] = [
			{ debut: '09:00', fin: '11:00' },
			{ debut: '10:00', fin: '13:00' },
		]
		const decroissant: readonly PlageJour[] = [
			{ debut: '10:00', fin: '13:00' },
			{ debut: '09:00', fin: '11:00' },
		]

		expect(unionPlagesMs(croissant)).toBe(14_400_000)
		expect(unionPlagesMs(decroissant)).toBe(14_400_000)
	})

	it('unionPlagesMs absorbe une plage entierement contenue dans une autre', () => {
		// 09:00 → 18:00 = 540 min = 32 400 000 ms. La plage intérieure n'ajoute rien
		// ET ne raccourcit pas l'enveloppe : c'est le cas limite du recouvrement du
		// cas 8, poussé jusqu'à l'inclusion.
		expect(
			unionPlagesMs([
				{ debut: '09:00', fin: '18:00' },
				{ debut: '10:00', fin: '11:00' },
			]),
		).toBe(32_400_000)
		expect(
			unionPlagesMs([
				{ debut: '10:00', fin: '11:00' },
				{ debut: '09:00', fin: '18:00' },
			]),
		).toBe(32_400_000)
	})

	it('unionPlagesMs plancher une plage degeneree a zero, sans jamais rendre une duree negative', () => {
		// `CreneauService.creer` refuse déjà `fin <= debut` (CA-FRM-3 lu
		// strictement) : une plage dégénérée ne peut venir que d'une donnée
		// corrompue. Comportement épinglé plutôt que découvert en production —
		// elle compte pour zéro, et surtout elle ne SOUSTRAIT rien.
		expect(unionPlagesMs([{ debut: '11:00', fin: '09:00' }])).toBe(0)
		expect(unionPlagesMs([{ debut: '09:00', fin: '09:00' }])).toBe(0)

		// Et elle n'emporte pas les plages saines avec elle : 09:00 → 10:00 = 60 min
		// = 3 600 000 ms, ni 0 ni −7 200 000.
		expect(
			unionPlagesMs([
				{ debut: '11:00', fin: '09:00' },
				{ debut: '09:00', fin: '10:00' },
			]),
		).toBe(3_600_000)
		expect(
			unionPlagesMs([
				{ debut: '09:00', fin: '10:00' },
				{ debut: '13:00', fin: '09:00' },
			]),
		).toBe(3_600_000)
	})

	it('unionPlagesMs leve sur une heure mal formee, elle ne la lit pas comme minuit', () => {
		// La garde est celle de `minutesDepuisMinuit` (`heures.ts`), et une seule :
		// une seconde garde écrite ici divergerait de la première au premier
		// changement. Assertion PAR MESSAGE, jamais `toThrow()` nu — même discipline
		// que `heures.test.ts`.
		expect(() => unionPlagesMs([{ debut: '9:00', fin: '12:00' }])).toThrow(/mal formée/)
		expect(() => unionPlagesMs([{ debut: '09:00', fin: '24:00' }])).toThrow(/hors bornes/)
	})
})

describe('utils/temps — totaliserJourMs sous la regle de l enveloppe (CA-CHR-1)', () => {
	it('totaliserJourMs rend la plage seule quand une seance la ventile', () => {
		// cas 4 — « Créneau + fabrication → la plage seule, la séance la ventile ».
		// Plage 09:00 → 13:00 = 240 min = 14 400 000 ms, fabrication 90 min
		// = 5 400 000 ms. Le total N'EST PAS 330 min (19 800 000) : la minute
		// travaillée en boutique ne compte pas deux fois.
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [5_400_000],
			plages: [{ debut: '09:00', fin: '13:00' }],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(14_400_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(19_800_000)
	})

	it('totaliserJourMs rend la plage seule quand un Autre la ventile', () => {
		// cas 5 — « Créneau + « Autre » → la plage seule, l'« Autre » la ventile ».
		// Même plage de 240 min, 60 min d'« Autre » clos (3 600 000 ms) : 14 400 000,
		// jamais 18 000 000.
		const debutAutre = le4AoutA(10, 0)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			autresClos: [{ debut: debutAutre, fin: debutAutre + 3_600_000 }],
			plages: [{ debut: '09:00', fin: '13:00' }],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(14_400_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(18_000_000)
	})

	it('totaliserJourMs rend la plage seule quand fabrication ET Autre la ventilent', () => {
		// cas 6 — « Créneau + fabrication + « Autre » → la plage seule ». Plage de
		// 240 min, 90 min de fabrication et 60 min d'« Autre » : 14 400 000 ms. La
		// somme des trois (390 min = 23 400 000) est exactement ce que l'enveloppe
		// existe pour ne plus compter.
		const debutAutre = le4AoutA(10, 0)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [5_400_000],
			autresClos: [{ debut: debutAutre, fin: debutAutre + 3_600_000 }],
			plages: [{ debut: '09:00', fin: '13:00' }],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(14_400_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(23_400_000)
	})

	it('totaliserJourMs laisse l enveloppe s etirer quand le travail deborde la plage', () => {
		// cas 9 — « max(plage, fabrication + « Autre ») — l'enveloppe s'étire ».
		// Plage 09:00 → 12:00 = 180 min ; 60 min de fabrication + 150 min d'« Autre »
		// = 210 min = 12 600 000 ms. Le total suit le travail, il ne plafonne pas à
		// 180 min (10 800 000) : plafonner ferait DISPARAÎTRE 30 min réellement
		// travaillées, et le total resterait plausible.
		const debutAutre = le4AoutA(12, 0)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [3_600_000],
			autresClos: [{ debut: debutAutre, fin: debutAutre + 9_000_000 }],
			plages: [{ debut: '09:00', fin: '12:00' }],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(12_600_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(10_800_000)
	})

	it('totaliserJourMs compte l intervalle en cours DANS le terme compare a la plage', () => {
		// Corollaire du cas 9 : l'écoulé en cours est un terme de la somme
		// `fabrication + Autre + en cours`, pas un ajout par-dessus l'enveloppe.
		// Plage 09:00 → 12:00 = 180 min. À 30 min d'intervalle, la plage domine
		// (10 800 000) ; à 200 min, c'est le travail qui domine (12 000 000).
		const plages: readonly PlageJour[] = [{ debut: '09:00', fin: '12:00' }]
		const trenteMinutes = 30 * 60 * 1000
		const deuxCentsMinutes = 200 * 60 * 1000

		expect(
			totaliserJourMs(
				{
					...SOURCES_VIDES,
					plages,
					intervalleEnCours: { debut: MIDI_4_AOUT, categorie: 'production' },
				},
				MIDI_4_AOUT + trenteMinutes,
			),
		).toBe(10_800_000)
		expect(
			totaliserJourMs(
				{
					...SOURCES_VIDES,
					plages,
					intervalleEnCours: { debut: MIDI_4_AOUT, categorie: 'production' },
				},
				MIDI_4_AOUT + deuxCentsMinutes,
			),
		).toBe(12_000_000)
	})

	it('totaliserJourMs fait l union des plages AVANT le maximum, jamais l inverse', () => {
		// cas 8 × cas 9 — deux plages 09:00–11:00 (120 min) et 10:30–13:00 (150 min),
		// donc 30 min de recouvrement et une union de 240 min ; le travail du jour
		// pèse 170 min de fabrication + 90 min d'« Autre » = 260 min = 15 600 000 ms.
		//
		// Trois valeurs fausses que cette seule fixture écarte, et aucune autre ne le
		// fait : 270 min (16 200 000) si les plages sont sommées au lieu d'être
		// unies, 240 min (14 400 000) si le maximum est pris à l'envers, et
		// 520 min (31 200 000) si le maximum est appliqué créneau par créneau au lieu
		// de l'être après l'union.
		const debutAutre = le4AoutA(15, 0)
		const sources: SourcesJour = {
			...SOURCES_VIDES,
			cumulesFabricationMs: [7_200_000, 3_000_000],
			autresClos: [{ debut: debutAutre, fin: debutAutre + 5_400_000 }],
			plages: [
				{ debut: '09:00', fin: '11:00' },
				{ debut: '10:30', fin: '13:00' },
			],
		}

		expect(totaliserJourMs(sources, MIDI_4_AOUT)).toBe(15_600_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(16_200_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(14_400_000)
		expect(totaliserJourMs(sources, MIDI_4_AOUT)).not.toBe(31_200_000)
	})

	it('totaliserJourMs sans aucune plage rend la somme fabrication + Autre, valeur d avant l enveloppe', () => {
		// cas 1 et cas 2 — non-régression. Sans créneau, `unionPlagesMs([])` vaut 0 et
		// le maximum rend la somme : 90 min de fabrication seule = 5 400 000 ms,
		// 60 min d'« Autre » seul = 3 600 000 ms, les deux ensemble = 9 000 000 ms.
		// Ce sont les valeurs que le produit affichait avant cette itération, à la
		// milliseconde.
		const debutAutre = le4AoutA(14, 0)
		const autresClos = [{ debut: debutAutre, fin: debutAutre + 3_600_000 }]

		expect(
			totaliserJourMs({ ...SOURCES_VIDES, cumulesFabricationMs: [5_400_000] }, MIDI_4_AOUT),
		).toBe(5_400_000)
		expect(totaliserJourMs({ ...SOURCES_VIDES, autresClos }, MIDI_4_AOUT)).toBe(3_600_000)
		expect(
			totaliserJourMs(
				{ ...SOURCES_VIDES, cumulesFabricationMs: [5_400_000], autresClos },
				MIDI_4_AOUT,
			),
		).toBe(9_000_000)
	})
})

describe('utils/temps — totaliserFabricationSeanceMs, temps de fabrication d une seance (CA-FIN-5)', () => {
	it('totaliserFabricationSeanceMs somme cumuls et intervalle en cours filtre', () => {
		// Spec consolidée § 1.5, l.73 : « Temps de fabrication = somme des durées des
		// journées de travail de la séance ». Trois journées distinctes deux à deux,
		// aucune multiple d'une autre : 1 h 30 (5 400 000) + 25 min (1 500 000) +
		// 2 h 07 (7 620 000) = 14 520 000 ms. Ni un maximum, ni « la première », ni
		// une soustraction ne peut passer.
		expect(
			totaliserFabricationSeanceMs([5_400_000, 1_500_000, 7_620_000], null, MIDI_4_AOUT),
		).toBe(14_520_000)

		// Neutre des deux termes : une séance tout juste créée, aucune journée versée,
		// aucun intervalle. Sans cette assertion, une somme partant de 1 ou du premier
		// élément resterait verte partout ailleurs.
		expect(totaliserFabricationSeanceMs([], null, MIDI_4_AOUT)).toBe(0)
		// Et une journée à zéro milliseconde reste une journée, pas un total non nul.
		expect(totaliserFabricationSeanceMs([0], null, MIDI_4_AOUT)).toBe(0)
		expect(totaliserFabricationSeanceMs([1], null, MIDI_4_AOUT)).toBe(1)

		// L'intervalle en cours S'AJOUTE aux cumuls, il ne les remplace pas :
		// 45 min versées + 10 min en cours = 55 min = 3 300 000 ms.
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		expect(
			totaliserFabricationSeanceMs(
				[2_700_000],
				{ debut: MIDI_4_AOUT - DIX_MINUTES_MS },
				horloge.maintenant(),
			),
		).toBe(3_300_000)
		// Seul, l'intervalle vaut exactement son écoulé.
		expect(
			totaliserFabricationSeanceMs(
				[],
				{ debut: MIDI_4_AOUT - DIX_MINUTES_MS },
				horloge.maintenant(),
			),
		).toBe(DIX_MINUTES_MS)
	})

	it('totaliserFabricationSeanceMs ne filtre AUCUN jour, contrairement a totaliserJourMs', () => {
		// Une séance n'a pas de date propre (spec consolidée § 1.2) : son temps est la
		// somme de TOUTES ses journées, et l'intervalle en cours y entre même s'il a
		// commencé la veille. C'est la seule assertion qui distingue cette fonction de
		// `totaliserJourMs`, dont elle partage le patron.
		const debutHier = new Date(2026, 7, 3, 23, 45, 0, 0).getTime()
		expect(cleJour(debutHier)).toBe('2026-08-03')

		// 23 h 45 la veille → midi le lendemain = 12 h 15 = 44 100 000 ms, plus
		// 30 min déjà versées = 45 900 000 ms. `totaliserJourMs` exclurait
		// l'intervalle ; ici il compte.
		expect(totaliserFabricationSeanceMs([1_800_000], { debut: debutHier }, MIDI_4_AOUT)).toBe(
			45_900_000,
		)
		expect(
			totaliserJourMs(
				{
					...SOURCES_VIDES,
					cumulesFabricationMs: [1_800_000],
					intervalleEnCours: { debut: debutHier, categorie: 'production' },
				},
				MIDI_4_AOUT,
			),
		).toBe(1_800_000)
	})

	it('totaliserFabricationSeanceMs avance avec l horloge injectee, cumuls inchanges', () => {
		// Méthode QA de CA-TEC-3 : la durée est RECALCULÉE depuis la borne stockée,
		// jamais accumulée. Les cumuls ne bougent pas d'un octet entre les deux
		// mesures — seule l'horloge avance.
		const horloge = creerHorlogePilotee(MIDI_4_AOUT)
		const cumules: readonly number[] = [2_700_000]
		const enCours = { debut: MIDI_4_AOUT }

		const avant = totaliserFabricationSeanceMs(cumules, enCours, horloge.maintenant())
		expect(avant).toBe(2_700_000)

		horloge.avancerDe(DIX_MINUTES_MS)
		const apres = totaliserFabricationSeanceMs(cumules, enCours, horloge.maintenant())

		expect(apres).toBe(3_300_000)
		expect(apres - avant).toBe(DIX_MINUTES_MS)
		expect(cumules).toEqual([2_700_000])
		expect(enCours).toEqual({ debut: MIDI_4_AOUT })
	})
})

/**
 * Quatre jours consécutifs, écrits tels que `cleJour` les rend. Les jours des
 * ajustements encadrent délibérément ceux des journées existantes : un tri qui ne
 * ferait qu'ajouter en fin de liste passerait sur un cas « le jour créé est le
 * dernier », et c'est justement le cas le plus fréquent en production.
 */
const JOUR_3_AOUT = '2026-08-03'
const JOUR_5_AOUT = '2026-08-05'
const JOUR_6_AOUT = '2026-08-06'

describe('utils/temps — appliquerAjustementsJournees, corrections manuelles (CA-FIN-7)', () => {
	it('un ajustement REMPLACE le cumul de son jour, il ne s y additionne jamais', () => {
		// KR-021, le cœur de l'itération : le jour du flush de l'intervalle en cours
		// porte DÉJÀ l'écoulé que l’artisane lit à l'écran. 35 min affichées (2 100 000),
		// corrigées à 30 min (1 800 000).
		const resultat = appliquerAjustementsJournees(
			[{ jour: JOUR_4_AOUT, dureeCumuleeMs: 2_100_000 }],
			[{ jour: JOUR_4_AOUT, dureeCumuleeMs: 1_800_000 }],
		)

		expect(resultat.journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 1_800_000 },
		])
		expect(resultat.totalMs).toBe(1_800_000)
		// Ni la somme (3 900 000 — le double comptage de KR-021), ni la différence
		// (300 000), ni le cumul d'origine laissé intact.
		expect(resultat.totalMs).not.toBe(2_100_000 + 1_800_000)
		expect(resultat.totalMs).not.toBe(2_100_000 - 1_800_000)
		expect(resultat.totalMs).not.toBe(2_100_000)
	})

	it('un ajustement a zero garde sa journee, il ne la supprime pas', () => {
		// Une journée remise à zéro est une valeur mesurée, pas une journée absente :
		// la faire disparaître de la liste ferait remonter l'entrée suivante à sa
		// place et ferait mentir la fiche.
		const resultat = appliquerAjustementsJournees(
			[{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 }],
			[{ jour: JOUR_4_AOUT, dureeCumuleeMs: 0 }],
		)

		expect(resultat.journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 0 },
		])
		expect(resultat.totalMs).toBe(0)
	})

	it('un ajustement sur un jour sans entree cree cette entree, triee a sa place', () => {
		// Entrées volontairement dans le désordre, jours créés de part et d'autre des
		// jours existants : ni l'ordre d'insertion ([06, 04, 03, 05]) ni son inverse
		// ([05, 03, 04, 06]) ne peut passer pour l'ordre chronologique.
		const resultat = appliquerAjustementsJournees(
			[
				{ jour: JOUR_6_AOUT, dureeCumuleeMs: 7_620_000 },
				{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
			],
			[
				{ jour: JOUR_3_AOUT, dureeCumuleeMs: 900_000 },
				{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
			],
		)

		expect(resultat.journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_3_AOUT, dureeCumuleeMs: 900_000 },
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
			{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
			{ jour: JOUR_6_AOUT, dureeCumuleeMs: 7_620_000 },
		])
		// 15 min + 1 h 30 + 25 min + 2 h 07 = 15 420 000 ms. Quatre valeurs distinctes
		// deux à deux, aucune multiple d'une autre.
		expect(resultat.totalMs).toBe(15_420_000)
	})

	it('sans aucun ajustement, la sortie reproduit l entree triee, sans la modifier', () => {
		// Comportement des itérations 1 et 2, préservé à l'octet près : `terminer`
		// sans `ajustementsMs` doit écrire exactement ce qu'il écrivait avant.
		const journees: readonly FluxJournee[] = [
			{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
		]
		const resultat = appliquerAjustementsJournees(journees, [])

		expect(resultat.journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
			{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
		])
		expect(resultat.totalMs).toBe(6_900_000)

		// Fonction pure : la liste de l'appelant n'est pas triée sur place, ni
		// modifiée d'aucune façon — l'ordre d'origine est toujours là.
		expect(journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
		])
	})

	it('seule la journee visee bouge, les autres gardent leur cumul exact', () => {
		const resultat = appliquerAjustementsJournees(
			[
				{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
				{ jour: JOUR_5_AOUT, dureeCumuleeMs: 1_500_000 },
			],
			[{ jour: JOUR_5_AOUT, dureeCumuleeMs: 300_000 }],
		)

		// Le 4 août garde ses 1 h 30 intactes, le 5 tombe à 5 min : 5 700 000 ms.
		expect(resultat.journees).toEqual<readonly FluxJournee[]>([
			{ jour: JOUR_4_AOUT, dureeCumuleeMs: 5_400_000 },
			{ jour: JOUR_5_AOUT, dureeCumuleeMs: 300_000 },
		])
		expect(resultat.totalMs).toBe(5_700_000)
	})

	it('rend une liste vide et un total nul quand il n y a rien a composer', () => {
		// Le neutre des deux termes : une séance close sans journée ni ajustement
		// n'écrit rien. Sans cette assertion, un total partant de 1 ou du premier
		// élément resterait vert partout ailleurs.
		expect(appliquerAjustementsJournees([], [])).toEqual({ journees: [], totalMs: 0 })
		// Une journée à zéro milliseconde reste une journée, pas un total non nul.
		expect(
			appliquerAjustementsJournees([{ jour: JOUR_4_AOUT, dureeCumuleeMs: 0 }], []),
		).toEqual({ journees: [{ jour: JOUR_4_AOUT, dureeCumuleeMs: 0 }], totalMs: 0 })
		expect(
			appliquerAjustementsJournees([], [{ jour: JOUR_4_AOUT, dureeCumuleeMs: 1 }]),
		).toEqual({ journees: [{ jour: JOUR_4_AOUT, dureeCumuleeMs: 1 }], totalMs: 1 })
	})
})

/**
 * `dureeFabricationVueMs` — itération 15 de `chronometre`, demande utilisatrice
 * du 2026-08-24 : le chrono d'une création avance en direct sur sa carte.
 *
 * La fonction ne « compte » pas le temps : elle rejoue une soustraction entre
 * deux instants absolus. C'est ce qui rend les deux cas limites ci-dessous
 * intéressants — un onglet qui a dormi et une horloge qui recule donnent le même
 * résultat que si personne n'avait regardé.
 */
describe('utils/temps — dureeFabricationVueMs, le chrono d une creation (it15)', () => {
	const T0 = 1_785_000_000_000
	const MINUTE = 60 * 1000

	it('en pause, la duree ne bouge pas — quel que soit l instant', () => {
		// « en pause on voit le temps arrêté » : l'instant n'entre pas dans le
		// calcul, et c'est `enCours` seul qui le décide.
		expect(dureeFabricationVueMs(42 * MINUTE, T0, T0, false)).toBe(42 * MINUTE)
		expect(dureeFabricationVueMs(42 * MINUTE, T0, T0 + 3 * MINUTE, false)).toBe(42 * MINUTE)
		expect(dureeFabricationVueMs(42 * MINUTE, T0, T0 + 99 * MINUTE, false)).toBe(42 * MINUTE)
	})

	it('en cours, la duree avance de ce qui s est ecoule DEPUIS la lecture', () => {
		// `totalALaLectureMs` compte déjà l'écoulé jusqu'à `instantLecture`
		// (contrat de `ResumeSeance`) : ce qui s'ajoute ici est le seul delta
		// depuis, jamais l'écoulé complet — l'y remettre le compterait deux fois.
		expect(dureeFabricationVueMs(42 * MINUTE, T0, T0, true)).toBe(42 * MINUTE)
		expect(dureeFabricationVueMs(42 * MINUTE, T0, T0 + MINUTE, true)).toBe(43 * MINUTE)
		expect(dureeFabricationVueMs(0, T0, T0 + 7 * MINUTE, true)).toBe(7 * MINUTE)
	})

	it('un onglet qui a dormi une heure rend la bonne duree sans avoir tique', () => {
		// Le point de tout le dispositif (CLAUDE.md § Timer Safety, point 7) : la
		// valeur ne dépend PAS du nombre de re-rendus. Un seul appel après une
		// heure vaut exactement soixante appels espacés d'une minute.
		const enUnSeulAppel = dureeFabricationVueMs(0, T0, T0 + 60 * MINUTE, true)
		let parTics = 0
		for (let minute = 1; minute <= 60; minute += 1) {
			parTics = dureeFabricationVueMs(0, T0, T0 + minute * MINUTE, true)
		}
		expect(enUnSeulAppel).toBe(60 * MINUTE)
		expect(parTics).toBe(enUnSeulAppel)
	})

	it('une horloge qui recule rend moins que le total lu, sans garde', () => {
		// Même arbitrage que `dureeEcoulee`, dont elle se sert : pas de
		// `Math.max(0, …)`, qui masquerait le symptôme au lieu de le montrer.
		expect(dureeFabricationVueMs(10 * MINUTE, T0, T0 - 3 * MINUTE, true)).toBe(7 * MINUTE)
	})
})

describe('utils/temps — formaterDureeHeuresMinutes, format « 2 h 17 » (CA-CHR-1)', () => {
	it('formaterDureeHeuresMinutes rend "X h YY" au-dessus d une heure, "Y min" en dessous, jamais "0 h 00"', () => {
		// Format relu dans docs/Atelier - critères d'acceptance.md, CA-CHR-1 : « le
		// cumul de la journée au format « 2 h 17 » ». Chaînes verbatim, jamais « une
		// chaîne non vide ».
		expect(formaterDureeHeuresMinutes(2 * 3_600_000 + 17 * 60_000)).toBe('2 h 17')
		// Minutes toujours sur deux chiffres — sans le remplissage : « 2 h 5 ».
		expect(formaterDureeHeuresMinutes(2 * 3_600_000 + 5 * 60_000)).toBe('2 h 05')
		// …et remplies à GAUCHE : un remplissage à droite rendrait « 2 h 50 ».
		expect(formaterDureeHeuresMinutes(2 * 3_600_000 + 5 * 60_000)).not.toBe('2 h 50')
		// Heure pile : les minutes s'écrivent quand même, jamais « 1 h ».
		expect(formaterDureeHeuresMinutes(3_600_000)).toBe('1 h 00')
		// Jamais de zéro devant les heures, jamais de pluriel sur « h ».
		expect(formaterDureeHeuresMinutes(9 * 3_600_000 + 59 * 60_000)).toBe('9 h 59')
		expect(formaterDureeHeuresMinutes(12 * 3_600_000 + 30 * 60_000)).toBe('12 h 30')

		// Sous l'heure : minutes seules, sans remplissage, avec l'unité « min ».
		expect(formaterDureeHeuresMinutes(45 * 60_000)).toBe('45 min')
		expect(formaterDureeHeuresMinutes(7 * 60_000)).toBe('7 min')
		expect(formaterDureeHeuresMinutes(59 * 60_000)).toBe('59 min')

		// Cumul nul : « 0 min », jamais « 0 h 00 » (contrat de design §3).
		expect(formaterDureeHeuresMinutes(0)).toBe('0 min')
		expect(formaterDureeHeuresMinutes(0)).not.toBe('0 h 00')

		// Troncature à la minute, jamais d'arrondi ni de secondes affichées : 59 999
		// ms restent 0 min, et 2 h 17 min 59 s restent « 2 h 17 ».
		expect(formaterDureeHeuresMinutes(59_999)).toBe('0 min')
		expect(formaterDureeHeuresMinutes(60_000)).toBe('1 min')
		expect(formaterDureeHeuresMinutes(2 * 3_600_000 + 17 * 60_000 + 59_999)).toBe('2 h 17')
	})

	it('formaterDureeHeuresMinutes sur une duree negative ne clippe jamais a zero', () => {
		// Même invariant que `dureeEcoulee` : une horloge régressive (correction NTP,
		// changement d'heure système) laisse un symptôme visible. Un `Math.max(0, …)`
		// le masquerait, et la décision produit n'est pas prise ici.
		expect(formaterDureeHeuresMinutes(-60_000)).toBe('-1 min')
		expect(formaterDureeHeuresMinutes(-45 * 60_000)).toBe('-45 min')
		// Le signe est porté par les heures, jamais répété sur les minutes.
		expect(formaterDureeHeuresMinutes(-(3_600_000 + 30 * 60_000))).toBe('-1 h 30')
		expect(formaterDureeHeuresMinutes(-(2 * 3_600_000 + 5 * 60_000))).toBe('-2 h 05')

		// Aucune de ces valeurs ne se replie sur le zéro affiché.
		expect(formaterDureeHeuresMinutes(-60_000)).not.toBe('0 min')
	})
})
