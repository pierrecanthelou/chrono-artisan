import {
	bornesAnnee,
	bornesMois,
	bornesPeriode,
	bornesSemaine,
	intitulePeriode,
	type BornesPeriode,
} from '../utils/periodes'

/**
 * Bornes des trois périodes et intitulés — itération 3 de `statistiques`, qui
 * étend l'itération 2 (la semaine seule).
 *
 * Les règles épinglées ici sont écrites dans `docs/Atelier - critères
 * d'acceptance.md`, § 7 « Statistiques », sous la table CA-STA :
 *
 *  · **la semaine est la semaine CIVILE**, du lundi au dimanche, bornes comprises
 *    (clause tranchée avec l'utilisatrice le 2026-08-28) ;
 *  · **le « mois » et l'« année » sont CIVILS, et l'intitulé élide le mois
 *    répété** (clause tranchée avec l'utilisatrice le 2026-08-29) — points *(a)*
 *    le mois du 1er au dernier jour du mois calendaire, *(b)* l'année du 1er
 *    janvier au 31 décembre, *(c)* les trois intitulés et l'élision.
 *
 * Ce fichier les lit ; il ne les déduit pas. Ce n'est **pas** une entrée de table
 * dorée, et les deux clauses le disent elles-mêmes : ce sont des calculs, pas des
 * registres de littéraux — ils s'épinglent par des bornes exactes et par le score
 * de mutation.
 *
 * Les instants sont construits en **composants locaux** (`new Date(a, m, j, h)`) et
 * jamais en horodatage nu : les fonctions rendent des jours civils locaux, donc un
 * horodatage écrit en dur ferait dépendre les assertions du fuseau de la machine
 * qui exécute les tests. Aucun `Date.now()` nulle part (KR-002) : chaque fonction
 * reçoit son instant.
 */

/** Un instant local, en composants — le mois est indexé à zéro, comme `Date`. */
function instantLocal(
	annee: number,
	moisIndexeZero: number,
	quantieme: number,
	heures = 12,
	minutes = 0,
): number {
	return new Date(annee, moisIndexeZero, quantieme, heures, minutes).getTime()
}

/** La semaine de référence du contrat de design : lundi 24 → dimanche 30 août 2026. */
const SEMAINE_DU_24_AOUT: BornesPeriode = {
	debut: '2026-08-24',
	fin: '2026-08-30',
	periode: 'semaine',
}

/** Le mois de référence du contrat de design : août 2026, 31 jours. */
const MOIS_D_AOUT: BornesPeriode = { debut: '2026-08-01', fin: '2026-08-31', periode: 'mois' }

/** L'année de référence du contrat de design : 2026, du 1er janvier au 31 décembre. */
const ANNEE_2026: BornesPeriode = { debut: '2026-01-01', fin: '2026-12-31', periode: 'annee' }

describe('bornesSemaine', () => {
	it('bornes de semaine inchangees — memes deux jours qu avant, plus periode semaine', () => {
		// Non-régression de l'itération 2 : le champ `periode` s'ajoute, les deux
		// jours ne bougent pas d'un cran. Jeudi 27 août 2026, en pleine semaine.
		expect(bornesSemaine(instantLocal(2026, 7, 27))).toEqual(SEMAINE_DU_24_AOUT)
		expect(bornesSemaine(instantLocal(2026, 7, 27)).periode).toBe('semaine')
	})

	it('un lundi appartient a SA semaine, jamais a la precedente', () => {
		// Borne de début incluse : le lundi ne recule pas d'une semaine. Un décalage
		// d'un jour ici décalerait tout le rapport sans qu'un total cesse d'être
		// plausible.
		expect(bornesSemaine(instantLocal(2026, 7, 24, 0, 0))).toEqual(SEMAINE_DU_24_AOUT)
		expect(bornesSemaine(instantLocal(2026, 7, 24, 23, 59))).toEqual(SEMAINE_DU_24_AOUT)
	})

	it('un dimanche appartient a la semaine qui vient de finir, jamais a la suivante', () => {
		// Borne de fin incluse — c'est le piège de `getDay()`, dont l'origine est le
		// dimanche : sans le décalage, le dimanche ouvrirait une semaine.
		expect(bornesSemaine(instantLocal(2026, 7, 30, 0, 0))).toEqual(SEMAINE_DU_24_AOUT)
		expect(bornesSemaine(instantLocal(2026, 7, 30, 23, 59))).toEqual(SEMAINE_DU_24_AOUT)
	})

	it('couvre les sept jours de la meme semaine, tous vers les memes bornes', () => {
		// Du lundi 24 au dimanche 30 : sept quantièmes, une seule semaine. C'est la
		// propriété que la clause nomme — « une journée n'appartient qu'à une seule
		// semaine ».
		for (let quantieme = 24; quantieme <= 30; quantieme += 1) {
			expect(bornesSemaine(instantLocal(2026, 7, quantieme))).toEqual(SEMAINE_DU_24_AOUT)
		}
	})

	it('deux semaines consecutives ne partagent aucun jour', () => {
		const precedente = bornesSemaine(instantLocal(2026, 7, 20))
		const courante = bornesSemaine(instantLocal(2026, 7, 27))
		const suivante = bornesSemaine(instantLocal(2026, 8, 3))

		expect(precedente).toEqual({
			debut: '2026-08-17',
			fin: '2026-08-23',
			periode: 'semaine',
		})
		expect(courante).toEqual(SEMAINE_DU_24_AOUT)
		expect(suivante).toEqual({ debut: '2026-08-31', fin: '2026-09-06', periode: 'semaine' })

		// La fin d'une semaine est la veille du début de la suivante — jamais le
		// même jour, ce que produirait une borne de fin exclue.
		expect(precedente.fin < courante.debut).toBe(true)
		expect(courante.fin < suivante.debut).toBe(true)
	})

	it('traverse un changement de mois', () => {
		// Lundi 23 février 2026 → dimanche 1er mars 2026.
		expect(bornesSemaine(instantLocal(2026, 1, 23))).toEqual({
			debut: '2026-02-23',
			fin: '2026-03-01',
			periode: 'semaine',
		})
		expect(bornesSemaine(instantLocal(2026, 2, 1))).toEqual({
			debut: '2026-02-23',
			fin: '2026-03-01',
			periode: 'semaine',
		})
	})

	it('traverse un changement d annee', () => {
		// Lundi 28 décembre 2026 → dimanche 3 janvier 2027. Le millésime change au
		// milieu de la période : c'est le cas que l'arithmétique de quantième doit
		// absorber, et qu'une soustraction de millisecondes rendrait fragile.
		expect(bornesSemaine(instantLocal(2026, 11, 31))).toEqual({
			debut: '2026-12-28',
			fin: '2027-01-03',
			periode: 'semaine',
		})
		expect(bornesSemaine(instantLocal(2027, 0, 3, 23, 59))).toEqual({
			debut: '2026-12-28',
			fin: '2027-01-03',
			periode: 'semaine',
		})
	})

	it('traverse un changement d heure sans decaler la semaine', () => {
		// Dimanche 29 mars 2026, 00:30 locales — la nuit où l'heure d'été avance les
		// pendules. Une arithmétique en millisecondes (`− n × 86 400 000`) rendrait
		// ici le samedi 28 au lieu du lundi 23 : le rapport serait décalé d'un jour,
		// deux fois par an, sans qu'un total cesse d'être plausible.
		expect(bornesSemaine(instantLocal(2026, 2, 29, 0, 30))).toEqual({
			debut: '2026-03-23',
			fin: '2026-03-29',
			periode: 'semaine',
		})
	})

	it('ne lit aucune horloge ambiante — seul l instant recu compte', () => {
		// KR-002 : l'horloge est un paramètre. On plante l'horloge système sur une
		// tout autre semaine ; le résultat ne doit pas bouger d'un jour.
		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2027, 5, 15))
			expect(bornesSemaine(instantLocal(2026, 7, 27))).toEqual(SEMAINE_DU_24_AOUT)

			jest.setSystemTime(instantLocal(2020, 0, 1))
			expect(bornesSemaine(instantLocal(2026, 7, 27))).toEqual(SEMAINE_DU_24_AOUT)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('bornesMois', () => {
	it('bornes de mois — du 1er au dernier jour du mois calendaire, bornes incluses', () => {
		// Critère #1 du plan, valeurs exactes de la clause § 7 point (a) : le
		// 12 août 2026 est dans le mois du 1er au 31 août.
		expect(bornesMois(instantLocal(2026, 7, 12))).toEqual(MOIS_D_AOUT)
	})

	it('le 1er du mois appartient a SON mois, le dernier jour aussi', () => {
		// Les deux bornes sont incluses : un mois ne commence pas le 2 et ne finit
		// pas le 30 — c'est exactement ce qu'un décalage d'un cran produirait, et un
		// total resterait plausible.
		expect(bornesMois(instantLocal(2026, 7, 1, 0, 0))).toEqual(MOIS_D_AOUT)
		expect(bornesMois(instantLocal(2026, 7, 31, 23, 59))).toEqual(MOIS_D_AOUT)
	})

	it('ferme un mois de 30 jours au 30, jamais au 31', () => {
		// Septembre 2026. Aucune longueur de mois n'est écrite dans le calcul : le
		// dernier jour est la veille du premier du mois suivant.
		expect(bornesMois(instantLocal(2026, 8, 15))).toEqual({
			debut: '2026-09-01',
			fin: '2026-09-30',
			periode: 'mois',
		})
	})

	it('ferme fevrier au 28 une annee ordinaire et au 29 une annee bissextile', () => {
		// Le cas limite « 31 janvier → mois de février » du plan § 7 : le débordement
		// de quantième est normalisé par `Date`, aucune règle bissextile n'est écrite
		// ici — et une règle écrite à la main s'y tromperait une fois sur 400.
		expect(bornesMois(instantLocal(2026, 1, 10))).toEqual({
			debut: '2026-02-01',
			fin: '2026-02-28',
			periode: 'mois',
		})
		expect(bornesMois(instantLocal(2028, 1, 10))).toEqual({
			debut: '2028-02-01',
			fin: '2028-02-29',
			periode: 'mois',
		})
	})

	it('ferme decembre au 31 sans deborder sur l annee suivante', () => {
		// Le mois de décembre est le seul dont la fin se calcule en passant par
		// janvier de l'année suivante : `new Date(2026, 12, 0)` doit se normaliser
		// en 31 décembre 2026, pas en janvier 2027.
		expect(bornesMois(instantLocal(2026, 11, 24))).toEqual({
			debut: '2026-12-01',
			fin: '2026-12-31',
			periode: 'mois',
		})
	})

	it('ouvre janvier au 1er sans reculer sur l annee precedente', () => {
		expect(bornesMois(instantLocal(2027, 0, 1, 0, 0))).toEqual({
			debut: '2027-01-01',
			fin: '2027-01-31',
			periode: 'mois',
		})
	})

	it('deux mois consecutifs ne partagent aucun jour', () => {
		// « Une journée n'appartient qu'à un seul mois », clause § 7.
		const aout = bornesMois(instantLocal(2026, 7, 12))
		const septembre = bornesMois(instantLocal(2026, 8, 12))
		expect(aout.fin < septembre.debut).toBe(true)
		expect(aout.debut < aout.fin).toBe(true)
	})

	it('ne lit aucune horloge ambiante — seul l instant recu compte', () => {
		// KR-002, même garde que pour la semaine.
		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2027, 5, 15))
			expect(bornesMois(instantLocal(2026, 7, 12))).toEqual(MOIS_D_AOUT)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('bornesAnnee', () => {
	it('bornes d annee — du 1er janvier au 31 decembre, bornes incluses', () => {
		// Critère #2 du plan, valeurs exactes de la clause § 7 point (b).
		expect(bornesAnnee(instantLocal(2026, 7, 12))).toEqual(ANNEE_2026)
	})

	it('le 1er janvier appartient a SON annee, le 31 decembre aussi', () => {
		expect(bornesAnnee(instantLocal(2026, 0, 1, 0, 0))).toEqual(ANNEE_2026)
		expect(bornesAnnee(instantLocal(2026, 11, 31, 23, 59))).toEqual(ANNEE_2026)
	})

	it('ferme une annee bissextile au 31 decembre comme les autres', () => {
		// 2028 compte 366 jours : la borne de fin ne s'en trouve pas décalée, elle ne
		// dépend d'aucun décompte de jours.
		expect(bornesAnnee(instantLocal(2028, 5, 30))).toEqual({
			debut: '2028-01-01',
			fin: '2028-12-31',
			periode: 'annee',
		})
	})

	it('deux annees consecutives ne partagent aucun jour', () => {
		const precedente = bornesAnnee(instantLocal(2026, 7, 12))
		const suivante = bornesAnnee(instantLocal(2027, 7, 12))
		expect(suivante).toEqual({ debut: '2027-01-01', fin: '2027-12-31', periode: 'annee' })
		expect(precedente.fin < suivante.debut).toBe(true)
	})

	it('ne lit aucune horloge ambiante — seul l instant recu compte', () => {
		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2020, 0, 1))
			expect(bornesAnnee(instantLocal(2026, 7, 12))).toEqual(ANNEE_2026)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('bornesPeriode', () => {
	it('aiguille chacun des trois types vers ses propres bornes', () => {
		// La correspondance type → fonction vit ICI et nulle part ailleurs : un
		// second aiguillage chez un appelant divergerait du premier et serait hors
		// du périmètre muté (KR-043).
		const instant = instantLocal(2026, 7, 27)
		expect(bornesPeriode('semaine', instant)).toEqual(SEMAINE_DU_24_AOUT)
		expect(bornesPeriode('mois', instant)).toEqual(MOIS_D_AOUT)
		expect(bornesPeriode('annee', instant)).toEqual(ANNEE_2026)
	})

	it('rend exactement ce que rend la fonction du type demande', () => {
		const instant = instantLocal(2027, 2, 9, 8, 30)
		expect(bornesPeriode('semaine', instant)).toEqual(bornesSemaine(instant))
		expect(bornesPeriode('mois', instant)).toEqual(bornesMois(instant))
		expect(bornesPeriode('annee', instant)).toEqual(bornesAnnee(instant))
	})

	it('ne lit aucune horloge ambiante — seul l instant recu compte', () => {
		jest.useFakeTimers()
		try {
			jest.setSystemTime(instantLocal(2020, 0, 1))
			expect(bornesPeriode('mois', instantLocal(2026, 7, 12))).toEqual(MOIS_D_AOUT)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('intitulePeriode', () => {
	it('intitule des trois periodes — les trois chaines exactes de la clause', () => {
		// Critère #3 du plan, point (c) de la clause § 7 : « Semaine du 24 au
		// 30 août 2026 », « Août 2026 », « Année 2026 ». Le canonique affiche
		// « Juillet 2026 » en donnée factice (KR-013) : il ne fait foi que sur le
		// rendu.
		expect(intitulePeriode(SEMAINE_DU_24_AOUT)).toBe('Semaine du 24 au 30 août 2026')
		expect(intitulePeriode(MOIS_D_AOUT)).toBe('Août 2026')
		expect(intitulePeriode(ANNEE_2026)).toBe('Année 2026')
	})

	it('elide le mois quand les deux bornes de la semaine tombent dedans', () => {
		// L'élision REMPLACE la forme unique de l'itération 2 (désaccord nº 14, amendé
		// le 2026-08-29) : « août » ne s'écrit qu'une fois.
		const intitule = intitulePeriode(SEMAINE_DU_24_AOUT)
		expect(intitule.split('août')).toHaveLength(2)
	})

	it('ecrit les deux mois quand la semaine est a cheval — critere #4', () => {
		// Semaine du 31 août au 6 septembre 2026, exemple littéral de la clause.
		expect(
			intitulePeriode({ debut: '2026-08-31', fin: '2026-09-06', periode: 'semaine' }),
		).toBe('Semaine du 31 août au 6 septembre 2026')
	})

	it('porte le millesime une seule fois, sur la borne de fin', () => {
		const intitule = intitulePeriode(SEMAINE_DU_24_AOUT)
		expect(intitule.split('2026')).toHaveLength(2)
		expect(intitule.endsWith('2026')).toBe(true)
	})

	it('nomme les deux mois d une semaine a cheval sur fevrier et mars', () => {
		expect(
			intitulePeriode({ debut: '2026-02-23', fin: '2026-03-01', periode: 'semaine' }),
		).toBe('Semaine du 23 février au 1 mars 2026')
	})

	it('porte l annee de la borne de fin sur une semaine a cheval sur deux annees', () => {
		// Le millésime vient de la clé du dimanche, jamais d'une horloge : une
		// semaine qui commence en 2026 et finit en 2027 s'intitule « 2027 ».
		expect(
			intitulePeriode({ debut: '2026-12-28', fin: '2027-01-03', periode: 'semaine' }),
		).toBe('Semaine du 28 décembre au 3 janvier 2027')
	})

	it('capitalise le mois et porte son millesime, sur les douze mois', () => {
		// Épinglage des douze intitulés de mois : la capitale initiale est une casse
		// appliquée au registre de `jourMois.ts`, jamais une treizième table.
		const attendu = [
			['2026-01-31', 'Janvier 2026'],
			['2026-02-28', 'Février 2026'],
			['2026-03-31', 'Mars 2026'],
			['2026-04-30', 'Avril 2026'],
			['2026-05-31', 'Mai 2026'],
			['2026-06-30', 'Juin 2026'],
			['2026-07-31', 'Juillet 2026'],
			['2026-08-31', 'Août 2026'],
			['2026-09-30', 'Septembre 2026'],
			['2026-10-31', 'Octobre 2026'],
			['2026-11-30', 'Novembre 2026'],
			['2027-12-31', 'Décembre 2027'],
		] as const
		for (const [fin, intitule] of attendu) {
			expect(intitulePeriode({ debut: '2026-01-01', fin, periode: 'mois' })).toBe(intitule)
		}
	})

	it('intitule l annee par son seul millesime, sans separateur de milliers', () => {
		// « Année 2026 », jamais « Année 2 026 » : un `toLocaleString` glisserait une
		// espace insécable qu'aucune assertion de forme ne verrait.
		expect(intitulePeriode(ANNEE_2026)).toBe('Année 2026')
		expect(intitulePeriode({ debut: '2027-01-01', fin: '2027-12-31', periode: 'annee' })).toBe(
			'Année 2027',
		)
	})

	it('se compose avec bornesPeriode sans aucun recollage de chaine', () => {
		const instant = instantLocal(2026, 7, 27)
		expect(intitulePeriode(bornesPeriode('semaine', instant))).toBe(
			'Semaine du 24 au 30 août 2026',
		)
		expect(intitulePeriode(bornesPeriode('mois', instant))).toBe('Août 2026')
		expect(intitulePeriode(bornesPeriode('annee', instant))).toBe('Année 2026')
	})

	it('leve sur une borne qui n est pas un jour civil, sur les trois formes', () => {
		// La garde des deux premières formes vient de `jourMois.ts` et reste la
		// même ; celle de l'année est locale à `periodes.ts` (désaccord nº 6). Une
		// référence pendante se voit, elle ne s'affiche pas de travers : « Année
		// 24-0 » serait un intitulé faux et muet.
		expect(() =>
			intitulePeriode({ debut: '24-08-2026', fin: '2026-08-30', periode: 'semaine' }),
		).toThrow(/mal form/)
		expect(() =>
			intitulePeriode({ debut: '2026-08-24', fin: '2026-02-31', periode: 'semaine' }),
		).toThrow(/inexistant/)
		expect(() =>
			intitulePeriode({ debut: '2026-08-01', fin: '2026-02-31', periode: 'mois' }),
		).toThrow(/inexistant/)
		expect(() =>
			intitulePeriode({ debut: '2026-01-01', fin: '24-08-2026', periode: 'annee' }),
		).toThrow(/mal form/)
		expect(() =>
			intitulePeriode({ debut: '2026-01-01', fin: '202', periode: 'annee' }),
		).toThrow(/mal form/)
	})
})
