import {
	formaterIntervalleJoursPhrase,
	formaterJourAbrege,
	formaterJourMois,
	formaterJourMoisAnneePhrase,
	formaterJourMoisNumerique,
	formaterJourMoisPhrase,
	formaterMoisAnneeCapitalise,
	formaterMoisAnneeNumerique,
} from '../utils/jourMois'

/**
 * Déplacé depuis `features/production/tests/jourMois.test.ts` à l'itération 1 de
 * `creneaux`, avec la fonction promue en `brain/utils/` : un contrat de `brain/`
 * s'éprouve du côté qui le publie (même précédent que `LigneBalayable.test.tsx`).
 *
 * **Aucune assertion n'a changé au passage** — seul le chemin importé suit le
 * déplacement. C'est la moitié de la preuve d'iso-comportement de la promotion ;
 * l'autre moitié est `features/production/tests/LigneSeance.test.tsx`, resté vert
 * sans qu'une assertion bouge.
 */

describe('formaterJourMois', () => {
	it('rend le quantieme sans zero initial et le mois abrege en majuscules', () => {
		expect(formaterJourMois('2026-08-04')).toEqual({ jour: '4', mois: 'AOÛ' })
	})

	it('rend le quantieme a deux chiffres tel quel, sans zero initial le precedant', () => {
		expect(formaterJourMois('2026-01-21')).toEqual({ jour: '21', mois: 'JAN' })
	})

	it('couvre les douze mois, trois lettres majuscules chacun', () => {
		const attendu = [
			['2026-01-01', 'JAN'],
			['2026-02-01', 'FÉV'],
			['2026-03-01', 'MAR'],
			['2026-04-01', 'AVR'],
			['2026-05-01', 'MAI'],
			['2026-06-01', 'JUI'],
			['2026-07-01', 'JUI'],
			['2026-08-01', 'AOÛ'],
			['2026-09-01', 'SEP'],
			['2026-10-01', 'OCT'],
			['2026-11-01', 'NOV'],
			['2026-12-01', 'DÉC'],
		] as const
		for (const [jourIso, mois] of attendu) {
			expect(formaterJourMois(jourIso).mois).toBe(mois)
		}
	})

	it('leve sur une forme qui n est pas AAAA-MM-JJ', () => {
		expect(() => formaterJourMois('04-08-2026')).toThrow(/mal form/)
		expect(() => formaterJourMois('2026-8-4')).toThrow(/mal form/)
	})

	it('leve sur un jour inexistant au calendrier', () => {
		expect(() => formaterJourMois('2026-02-31')).toThrow(/inexistant/)
	})
})

/**
 * Seconde sortie du même registre, ajoutée à l'itération 3 de `creneaux`
 * (`.claude/raffinage/creneaux-it3.plan.md` § 4, désaccord nº 4) : la date **en
 * prose**, pour le corps du dialogue de suppression d'un créneau.
 *
 * Ces tests sont le SEUL dispositif qui épingle `MOIS_EN_TOUTES_LETTRES` — § 4 bis
 * du plan : registre de libellés, donc ni `Stryker disable`, ni entrée de table
 * dorée. D'où le passage mois par mois plus bas, et non le seul mois d'exemple.
 */
describe('formaterJourMoisPhrase', () => {
	it('rend 4 aout en bas de casse', () => {
		// La chaîne exacte que le corps du dialogue interpole (plan § 3) : le mois
		// en toutes lettres, en bas de casse, une seule espace, aucun zéro initial.
		expect(formaterJourMoisPhrase('2026-08-04')).toBe('4 août')
		// La graphie de colonne n'a rien à faire dans une phrase.
		expect(formaterJourMoisPhrase('2026-08-04')).not.toContain('AOÛ')
	})

	it('rend le quantieme a deux chiffres tel quel, sans zero initial le precedant', () => {
		expect(formaterJourMoisPhrase('2026-01-21')).toBe('21 janvier')
	})

	it('juin et juillet ne partagent pas leur libelle de prose', () => {
		// La collision « JUI » de `MOIS_ABREGES` est assumée pour une colonne de
		// 34 px ; en prose elle rendrait deux mois indistinguables. Preuve que la
		// table de prose est PROPRE, jamais dérivée de celle des abrégés.
		expect(formaterJourMoisPhrase('2026-06-01')).toBe('1 juin')
		expect(formaterJourMoisPhrase('2026-07-01')).toBe('1 juillet')
		expect(formaterJourMoisPhrase('2026-06-01')).not.toBe(formaterJourMoisPhrase('2026-07-01'))
		expect(formaterJourMois('2026-06-01').mois).toBe(formaterJourMois('2026-07-01').mois)
	})

	it('couvre les douze mois en toutes lettres et bas de casse', () => {
		// Épinglage valeur par valeur du registre : ce test est son seul instrument.
		const attendu = [
			['2026-01-01', '1 janvier'],
			['2026-02-01', '1 février'],
			['2026-03-01', '1 mars'],
			['2026-04-01', '1 avril'],
			['2026-05-01', '1 mai'],
			['2026-06-01', '1 juin'],
			['2026-07-01', '1 juillet'],
			['2026-08-01', '1 août'],
			['2026-09-01', '1 septembre'],
			['2026-10-01', '1 octobre'],
			['2026-11-01', '1 novembre'],
			['2026-12-01', '1 décembre'],
		] as const
		for (const [jourIso, phrase] of attendu) {
			expect(formaterJourMoisPhrase(jourIso)).toBe(phrase)
		}
	})

	it('leve sur 2026-02-31', () => {
		// Même garde que `formaterJourMois`, et c'est LA MÊME fonction interne : un
		// 31 février se replierait sur le 3 mars, et le dialogue nommerait une date
		// que l’artisane n'a jamais saisie.
		expect(() => formaterJourMoisPhrase('2026-02-31')).toThrow(/inexistant/)
		expect(() => formaterJourMoisPhrase('2026-02-31')).toThrow(/formaterJourMoisPhrase/)
		expect(() => formaterJourMoisPhrase('04-08-2026')).toThrow(/mal form/)
	})
})

/**
 * Troisième sortie du même registre, ajoutée à l'itération 2 de `statistiques`
 * (`.claude/raffinage/statistiques-it2.plan.md` § 4, désaccord nº 14) : la date en
 * prose **millésimée**, pour la borne de fin de l'intitulé de période.
 *
 * Elle partage la table `MOIS_EN_TOUTES_LETTRES` de `formaterJourMoisPhrase` — les
 * tests ci-dessous le vérifient mois par mois plutôt que de le supposer : deux
 * tables de mois cohabitant divergeraient au premier correctif, et c'est exactement
 * ce que le désaccord nº 14 refuse.
 */
describe('formaterJourMoisAnneePhrase', () => {
	it('rend 30 aout 2026 — quantieme, mois en toutes lettres, millesime', () => {
		// La borne de fin de « Semaine du 24 août au 30 août 2026 » (plan § 3).
		expect(formaterJourMoisAnneePhrase('2026-08-30')).toBe('30 août 2026')
	})

	it('rend le quantieme sans zero initial, comme les deux autres sorties', () => {
		expect(formaterJourMoisAnneePhrase('2027-01-03')).toBe('3 janvier 2027')
	})

	it('rend le millesime tel qu il est ecrit dans la cle, sans separateur de milliers', () => {
		// « 2026 », jamais « 2 026 » : un `toLocaleString` glisserait une espace
		// insécable au milieu de l'intitulé sans qu'une assertion de forme le voie.
		expect(formaterJourMoisAnneePhrase('2026-12-28')).toBe('28 décembre 2026')
		// L'annee suit une espace ORDINAIRE : un `toLocaleString` y glisserait une
		// espace fine insecable, invisible en revue et fausse a l'ecran.
		expect(formaterJourMoisAnneePhrase('2026-12-28').endsWith(' 2026')).toBe(true)
	})

	it('est la meme prose que formaterJourMoisPhrase, millesime en plus', () => {
		// Preuve que la table de mois est PARTAGÉE et non recopiée : la sortie
		// millésimée est la sortie de prose suivie de l'année. Le vérifier ici évite
		// qu'un second registre de mois s'installe sans que rien ne le dise.
		const attendu = [
			['2026-01-01', '1 janvier 2026'],
			['2026-02-01', '1 février 2026'],
			['2026-03-01', '1 mars 2026'],
			['2026-04-01', '1 avril 2026'],
			['2026-05-01', '1 mai 2026'],
			['2026-06-01', '1 juin 2026'],
			['2026-07-01', '1 juillet 2026'],
			['2026-08-01', '1 août 2026'],
			['2026-09-01', '1 septembre 2026'],
			['2026-10-01', '1 octobre 2026'],
			['2026-11-01', '1 novembre 2026'],
			['2026-12-01', '1 décembre 2026'],
		] as const
		for (const [jourIso, phrase] of attendu) {
			expect(formaterJourMoisAnneePhrase(jourIso)).toBe(phrase)
			expect(formaterJourMoisAnneePhrase(jourIso)).toBe(
				`${formaterJourMoisPhrase(jourIso)} 2026`,
			)
		}
	})

	it('leve avec la meme garde, et nomme SA fonction', () => {
		// Même fonction interne, même message — et l'appelante nommée est bien
		// celle-ci : une levée qui pointerait `formaterJourMoisPhrase` enverrait
		// chercher le défaut dans la mauvaise fonction.
		expect(() => formaterJourMoisAnneePhrase('2026-02-31')).toThrow(/inexistant/)
		expect(() => formaterJourMoisAnneePhrase('2026-02-31')).toThrow(
			/formaterJourMoisAnneePhrase/,
		)
		expect(() => formaterJourMoisAnneePhrase('30-08-2026')).toThrow(/mal form/)
	})
})

/**
 * Quatrième sortie du même registre, ajoutée à l'itération 3 de `statistiques` :
 * l'intitulé d'un mois civil, « Août 2026 ».
 *
 * La forme vient de `docs/Atelier - critères d'acceptance.md` § 7, clause
 * « CA-STA-2 — le "mois" et l'"année" sont CIVILS, et l'intitulé élide le mois
 * répété », point *(c)*, tranchée avec l'utilisatrice le 2026-08-29. Le canonique
 * affiche « Juillet 2026 » en donnée factice (KR-013) : il fait foi sur le rendu,
 * jamais sur la valeur.
 *
 * Les douze mois sont repassés ici parce que la **capitale initiale** est une
 * transformation de casse appliquée à `MOIS_EN_TOUTES_LETTRES`, pas une table de
 * plus : sans ce passage, rien ne dirait qu'aucun treizième registre ne s'est
 * installé.
 */
describe('formaterMoisAnneeCapitalise', () => {
	it('rend Aout 2026 — mois capitalise, millesime, une seule espace', () => {
		expect(formaterMoisAnneeCapitalise('2026-08-15')).toBe('Août 2026')
	})

	it('ne depend pas du quantieme de la borne recue', () => {
		// Un mois s'intitule pareil qu'on l'atteigne par son premier ou son dernier
		// jour : c'est ce qui autorise `intitulePeriode` à lire la borne de fin.
		expect(formaterMoisAnneeCapitalise('2026-08-01')).toBe('Août 2026')
		expect(formaterMoisAnneeCapitalise('2026-08-31')).toBe('Août 2026')
	})

	it('capitalise les douze mois sans en deriver un registre de plus', () => {
		const attendu = [
			['2026-01-01', 'Janvier 2026'],
			['2026-02-01', 'Février 2026'],
			['2026-03-01', 'Mars 2026'],
			['2026-04-01', 'Avril 2026'],
			['2026-05-01', 'Mai 2026'],
			['2026-06-01', 'Juin 2026'],
			['2026-07-01', 'Juillet 2026'],
			['2026-08-01', 'Août 2026'],
			['2026-09-01', 'Septembre 2026'],
			['2026-10-01', 'Octobre 2026'],
			['2026-11-01', 'Novembre 2026'],
			['2026-12-01', 'Décembre 2026'],
		] as const
		for (const [jourIso, intitule] of attendu) {
			expect(formaterMoisAnneeCapitalise(jourIso)).toBe(intitule)
			// La casse est la SEULE différence avec la sortie de prose : deux
			// registres de mois divergeraient au premier correctif. Chaque clé vise
			// le 1er du mois, donc la prose est ce même libellé précédé de « 1 ».
			expect(`1 ${intitule.toLocaleLowerCase()}`).toBe(
				`${formaterJourMoisPhrase(jourIso)} 2026`,
			)
		}
	})

	it('rend le millesime tel qu il est ecrit dans la cle, sans separateur de milliers', () => {
		// « Août 2026 », jamais « Août 2 026 ».
		expect(formaterMoisAnneeCapitalise('2027-01-09')).toBe('Janvier 2027')
		expect(formaterMoisAnneeCapitalise('2027-01-09').endsWith(' 2027')).toBe(true)
	})

	it('leve avec la meme garde, et nomme SA fonction', () => {
		expect(() => formaterMoisAnneeCapitalise('2026-02-31')).toThrow(/inexistant/)
		expect(() => formaterMoisAnneeCapitalise('2026-02-31')).toThrow(
			/formaterMoisAnneeCapitalise/,
		)
		expect(() => formaterMoisAnneeCapitalise('08-2026')).toThrow(/mal form/)
	})
})

/**
 * Cinquième sortie du même registre, ajoutée à l'itération 3 de `statistiques` :
 * l'intervalle de deux jours en une phrase, **mois élidé** quand les deux bornes
 * tombent dans le même mois civil.
 *
 * Règle : `docs/Atelier - critères d'acceptance.md` § 7, même clause, point *(c)*
 * — « le mois s'élide quand les deux bornes de la semaine tombent dedans et
 * s'écrit deux fois sinon ». Elle **remplace** la forme unique de l'itération 2,
 * dont l'élision était explicitement reportée ici (désaccord nº 14).
 */
describe('formaterIntervalleJoursPhrase', () => {
	it('elision du mois repete — meme mois une occurrence, mois differents deux', () => {
		// Les deux exemples littéraux de la clause.
		const memeMois = formaterIntervalleJoursPhrase('2026-08-24', '2026-08-30')
		expect(memeMois).toBe('24 au 30 août 2026')
		expect(memeMois.split('août')).toHaveLength(2)

		const deuxMois = formaterIntervalleJoursPhrase('2026-08-31', '2026-09-06')
		expect(deuxMois).toBe('31 août au 6 septembre 2026')
		expect(deuxMois).toContain('août')
		expect(deuxMois).toContain('septembre')
	})

	it('elide sur le couple mois ET annee, jamais sur le seul rang de mois', () => {
		// « du 24 août 2025 au 30 août 2026 » se lirait « 24 au 30 août 2026 » si la
		// comparaison ne portait que sur le rang : une période fausse et plausible.
		expect(formaterIntervalleJoursPhrase('2025-08-24', '2026-08-30')).toBe(
			'24 août au 30 août 2026',
		)
	})

	it('porte le millesime une seule fois, sur la borne de fin', () => {
		const aCheval = formaterIntervalleJoursPhrase('2026-12-28', '2027-01-03')
		expect(aCheval).toBe('28 décembre au 3 janvier 2027')
		expect(aCheval.split('2027')).toHaveLength(2)
		expect(aCheval).not.toContain('2026')
	})

	it('rend les quantiemes sans zero initial, des deux cotes', () => {
		expect(formaterIntervalleJoursPhrase('2026-08-01', '2026-08-09')).toBe('1 au 9 août 2026')
		expect(formaterIntervalleJoursPhrase('2026-01-05', '2026-02-03')).toBe(
			'5 janvier au 3 février 2026',
		)
	})

	it('rend le meme jour des deux cotes sans le dedoubler en mois', () => {
		// Bornes confondues : un seul mois, un seul millésime, deux quantièmes
		// identiques — la forme reste lisible plutôt que de basculer sur un cas
		// spécial que rien dans la clause ne demande.
		expect(formaterIntervalleJoursPhrase('2026-08-24', '2026-08-24')).toBe('24 au 24 août 2026')
	})

	it('leve avec la meme garde sur l une ou l autre borne, et nomme SA fonction', () => {
		expect(() => formaterIntervalleJoursPhrase('24-08-2026', '2026-08-30')).toThrow(/mal form/)
		expect(() => formaterIntervalleJoursPhrase('24-08-2026', '2026-08-30')).toThrow(
			/formaterIntervalleJoursPhrase/,
		)
		expect(() => formaterIntervalleJoursPhrase('2026-08-24', '2026-02-31')).toThrow(
			/inexistant/,
		)
		expect(() => formaterIntervalleJoursPhrase('2026-08-24', '2026-02-31')).toThrow(
			/formaterIntervalleJoursPhrase/,
		)
	})
})

/*
 * Les deux libellés d'axe du graphique, entièrement chiffrés : doc de critères
 * § 7, clause « CA-STA-2 — les DEUX étendues du GRAPHIQUE », point (d), tranché
 * avec l'utilisatrice le 2026-08-31 sur un chevauchement CONSTATE A L USAGE.
 * Les valeurs sont épinglées ici parce que jsdom ne verra jamais le
 * chevauchement qui les motive (KR-060) : ce qui est testable, c'est la FORME.
 */

describe('formaterJourMoisNumerique', () => {
	it('rend JJ/MM, zero devant sur les deux', () => {
		expect(formaterJourMoisNumerique('2026-06-15')).toBe('15/06')
		expect(formaterJourMoisNumerique('2026-01-01')).toBe('01/01')
		expect(formaterJourMoisNumerique('2026-12-31')).toBe('31/12')
	})

	it('ne rend JAMAIS le millesime : c est le titre qui le porte', () => {
		expect(formaterJourMoisNumerique('2026-06-15')).toBe(
			formaterJourMoisNumerique('2027-06-15'),
		)
	})

	it('tient sur CINQ signes, la contrainte qui a motive le format', () => {
		// 25,1 px par colonne sur treize barres : au-dela de cinq signes en Jost
		// 10 px, les libelles se chevauchent -- c est le defaut qu on repare.
		for (const jour of ['2026-01-01', '2026-06-15', '2026-12-31']) {
			expect(formaterJourMoisNumerique(jour)).toHaveLength(5)
		}
	})

	it('leve sur un jour mal forme ou inexistant, en nommant SA fonction', () => {
		expect(() => formaterJourMoisNumerique('15-06-2026')).toThrow(/mal form/)
		expect(() => formaterJourMoisNumerique('15-06-2026')).toThrow(/formaterJourMoisNumerique/)
		expect(() => formaterJourMoisNumerique('2026-02-31')).toThrow(/inexistant/)
	})
})

describe('formaterMoisAnneeNumerique', () => {
	it('rend MM/AA, millesime sur DEUX chiffres', () => {
		expect(formaterMoisAnneeNumerique('2026-06-01')).toBe('06/26')
		expect(formaterMoisAnneeNumerique('2026-01-01')).toBe('01/26')
		expect(formaterMoisAnneeNumerique('2026-12-01')).toBe('12/26')
	})

	it('garde le zero de tete des annees en 0x', () => {
		expect(formaterMoisAnneeNumerique('2005-03-01')).toBe('03/05')
		expect(formaterMoisAnneeNumerique('2000-11-01')).toBe('11/00')
	})

	it('ignore le quantieme : une barre de cette etendue est un MOIS entier', () => {
		expect(formaterMoisAnneeNumerique('2026-06-01')).toBe(
			formaterMoisAnneeNumerique('2026-06-30'),
		)
	})

	it('leve sur un jour mal forme ou inexistant, en nommant SA fonction', () => {
		expect(() => formaterMoisAnneeNumerique('06-2026')).toThrow(/mal form/)
		expect(() => formaterMoisAnneeNumerique('06-2026')).toThrow(/formaterMoisAnneeNumerique/)
		expect(() => formaterMoisAnneeNumerique('2026-02-31')).toThrow(/inexistant/)
	})
})

/**
 * Sixième sortie du registre (revue tech-lead `autre-it1`, majeur nº 2) :
 * promue depuis une quatrième rédaction verbatim dans `EcranTempsAutre.tsx`
 * (feature `autre`) et `BlocJournees.tsx` (feature `cloture`). Les assertions
 * reprennent celles des deux copies retirées, mot pour mot.
 */
describe('formaterJourAbrege', () => {
	it('rend jour de semaine abrege, quantieme sans zero initial, mois abrege pointe', () => {
		// 4 aout 2026 est un mardi (CLAUDE.md) -> le 3 aout est un lundi.
		expect(formaterJourAbrege('2026-08-03')).toBe('lun. 3 août')
	})

	it('couvre les sept jours de semaine', () => {
		const attendu = [
			['2026-08-02', 'dim.'],
			['2026-08-03', 'lun.'],
			['2026-08-04', 'mar.'],
			['2026-08-05', 'mer.'],
			['2026-08-06', 'jeu.'],
			['2026-08-07', 'ven.'],
			['2026-08-08', 'sam.'],
		] as const
		for (const [jourIso, attenduNomJour] of attendu) {
			expect(formaterJourAbrege(jourIso)).toBe(
				`${attenduNomJour} ${Number(jourIso.slice(8))} août`,
			)
		}
	})

	it('couvre les douze mois, abreges bas de casse avec point sauf les mois courts', () => {
		const attendu = [
			['2026-01-05', 'janv.'],
			['2026-02-05', 'févr.'],
			['2026-03-05', 'mars'],
			['2026-04-05', 'avr.'],
			['2026-05-05', 'mai'],
			['2026-06-05', 'juin'],
			['2026-07-05', 'juil.'],
			['2026-08-05', 'août'],
			['2026-09-05', 'sept.'],
			['2026-10-05', 'oct.'],
			['2026-11-05', 'nov.'],
			['2026-12-05', 'déc.'],
		] as const
		for (const [jourIso, nomMois] of attendu) {
			expect(formaterJourAbrege(jourIso)).toContain(nomMois)
		}
	})

	it('leve sur une forme qui n est pas AAAA-MM-JJ', () => {
		expect(() => formaterJourAbrege('04-08-2026')).toThrow(/mal form/)
	})

	it('leve sur un jour inexistant au calendrier', () => {
		expect(() => formaterJourAbrege('2026-02-31')).toThrow(/inexistant/)
	})
})
