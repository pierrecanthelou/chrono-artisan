import fs from 'node:fs'
import path from 'node:path'

import {
	dureeCreneauMs,
	dureeMsVersHHMM,
	estDureeRepresentableEnHHMM,
	estFinApresDebut,
	hhmmVersDureeMs,
	minutesDepuisMinuit,
} from '../utils/heures'

/**
 * `brain/utils/heures.ts` entre dans le périmètre du score de mutation à
 * l'itération 1 de `creneaux` (KR-050). Les assertions portent donc sur des
 * **valeurs exactes** et sur des **messages précis**, jamais sur « ça lève » :
 *  · une valeur exacte tue les `ArithmeticOperator` (`*` → `/`, `+` → `-`) ;
 *  · un message précis tue les `StringLiteral` (un message vidé n'est plus le
 *    même message) et distingue les mutants de la garde de FORME de ceux de la
 *    garde de BORNES, qui lèvent tous les deux ;
 *  · les deux côtés de chaque frontière tuent les `RelationalOperator`.
 */

describe('minutesDepuisMinuit', () => {
	it('rend les minutes depuis minuit, valeur exacte', () => {
		expect(minutesDepuisMinuit('00:00')).toBe(0)
		expect(minutesDepuisMinuit('00:01')).toBe(1)
		expect(minutesDepuisMinuit('09:00')).toBe(540)
		expect(minutesDepuisMinuit('09:30')).toBe(570)
		expect(minutesDepuisMinuit('19:00')).toBe(1140)
		// Dernière minute représentable du jour : 23 × 60 + 59.
		expect(minutesDepuisMinuit('23:59')).toBe(1439)
	})

	it('refuse une forme hors HH MM et une heure hors bornes', () => {
		// FORME — deux chiffres de chaque côté, un deux-points, rien autour. Les
		// entrées à préfixe et à suffixe sont là exprès : sans ancre `^` ou `$`, la
		// regex accepterait « x09:30 » ou « 09:30x » sans un mot.
		for (const entree of [
			'',
			'   ',
			'9:30',
			'093:30',
			'09:3',
			'09:300',
			'0930',
			'09-30',
			'09:30:00',
			' 09:30',
			'09:30 ',
			'x09:30',
			'ab:cd',
			'09:cd',
			'AB:30',
			'09h30',
		]) {
			expect(() => minutesDepuisMinuit(entree)).toThrow(/mal formée/)
		}

		// BORNES — la forme est bonne, la valeur ne l'est pas. Message DIFFÉRENT :
		// « 24:00 » et « 9:30 » sont deux défauts de saisie distincts, et un message
		// unique rendrait le second indiscernable du premier dans un journal.
		for (const entree of ['24:00', '25:15', '99:00', '23:60', '00:99', '99:99']) {
			expect(() => minutesDepuisMinuit(entree)).toThrow(/hors bornes/)
		}
	})

	it('les deux bornes hautes sont INCLUSES — 23 et 59 passent, 24 et 60 non', () => {
		// La frontière à un caractère (`>` contre `>=`) sur chacune des deux gardes.
		expect(minutesDepuisMinuit('23:00')).toBe(1380)
		expect(minutesDepuisMinuit('00:59')).toBe(59)
		expect(() => minutesDepuisMinuit('24:00')).toThrow(/hors bornes/)
		expect(() => minutesDepuisMinuit('00:60')).toThrow(/hors bornes/)
	})

	it('le message nomme l heure fautive — sinon un journal ne dit pas laquelle', () => {
		expect(() => minutesDepuisMinuit('9:30')).toThrow('9:30')
		expect(() => minutesDepuisMinuit('24:00')).toThrow('24:00')
	})
})

describe('estFinApresDebut', () => {
	it('estFinApresDebut 09 00 et 09 00 rend false', () => {
		// LA frontière stricte de CA-FRM-3 (doc de critères l.134, lu strictement) :
		// `>` contre `>=`, un seul caractère. Un créneau à durée nulle ne représente
		// aucun temps de vente réel et serait indistinguable d'un champ pas encore
		// renseigné. Assertion figée au cadrage (`resolved_decisions`).
		expect(estFinApresDebut('09:00', '09:00')).toBe(false)
		expect(estFinApresDebut('00:00', '00:00')).toBe(false)
		expect(estFinApresDebut('23:59', '23:59')).toBe(false)
	})

	it('rend true quand la fin suit, false quand elle precede', () => {
		expect(estFinApresDebut('09:00', '19:00')).toBe(true)
		// Une seule minute suffit : la frontière est stricte, pas « significative ».
		expect(estFinApresDebut('09:00', '09:01')).toBe(true)
		expect(estFinApresDebut('19:00', '09:00')).toBe(false)
		expect(estFinApresDebut('09:01', '09:00')).toBe(false)
	})

	it('un creneau a cheval sur minuit echoue au garde-fou generique, sans cas dedie', () => {
		// 22:00 → 02:00 n'est pas représentable (une date + des heures de jour), et
		// le produit ne le nomme pas : le message générique dit le vrai. Décision UX
		// de cadrage — nommer un cas non supporté laisserait croire à une promesse.
		expect(estFinApresDebut('22:00', '02:00')).toBe(false)
	})

	it('propage la levee de minutesDepuisMinuit plutot que de rendre false', () => {
		// Rendre `false` sur une heure illisible ferait lire « la fin ne suit pas le
		// début » là où la saisie n'était même pas une heure.
		expect(() => estFinApresDebut('09:00', '9:00')).toThrow(/mal formée/)
		expect(() => estFinApresDebut('24:00', '19:00')).toThrow(/hors bornes/)
	})
})

describe('dureeCreneauMs', () => {
	it('09 00 a 19 00 rend 36000000 ms', () => {
		// 10 h = 600 min = 36 000 000 ms. La conversion vit DANS le fichier sondé :
		// un `× 60 000` de raccord chez l'appelant tomberait hors du score de
		// mutation ET hors de la table dorée (KR-050, déjà vu en KR-043).
		expect(dureeCreneauMs('09:00', '19:00')).toBe(36_000_000)
	})

	it('rend des valeurs exactes sur des plages courtes et longues', () => {
		// Une minute : la plus petite durée représentable, et celle qui distingue
		// une multiplication d'une division.
		expect(dureeCreneauMs('09:00', '09:01')).toBe(60_000)
		expect(dureeCreneauMs('09:30', '10:15')).toBe(2_700_000)
		// La plus longue plage possible : 00:00 → 23:59, soit 1439 minutes.
		expect(dureeCreneauMs('00:00', '23:59')).toBe(86_340_000)
	})

	it('dureeCreneauMs leve quand la fin ne suit pas le debut', () => {
		// Jamais un `0` silencieux, jamais un `null` : un repli inviterait un `?? 0`
		// chez l'appelant, donc « 0 min » affiché là où le contrat de design impose
		// « — » (canonique l.877). Une durée nulle lue comme une durée mesurée est
		// exactement le faux vert que ce fichier existe pour empêcher.
		expect(() => dureeCreneauMs('09:00', '09:00')).toThrow(/ne suit pas le début/)
		expect(() => dureeCreneauMs('19:00', '09:00')).toThrow(/ne suit pas le début/)
		expect(() => dureeCreneauMs('22:00', '02:00')).toThrow(/ne suit pas le début/)
	})

	it('le message nomme les deux bornes fautives', () => {
		expect(() => dureeCreneauMs('19:00', '09:00')).toThrow('09:00')
		expect(() => dureeCreneauMs('19:00', '09:00')).toThrow('19:00')
	})

	it('propage la levee de forme et de bornes, sans la convertir en refus metier', () => {
		expect(() => dureeCreneauMs('09:00', '19h00')).toThrow(/mal formée/)
		expect(() => dureeCreneauMs('09:00', '24:00')).toThrow(/hors bornes/)
	})
})

describe('estDureeRepresentableEnHHMM', () => {
	it('accepte les deux bornes exactes et refuse le pas au-dela de chacune', () => {
		expect(estDureeRepresentableEnHHMM(0)).toBe(true)
		expect(estDureeRepresentableEnHHMM(-1)).toBe(false)
		expect(estDureeRepresentableEnHHMM((23 * 60 + 59) * 60_000)).toBe(true)
		expect(estDureeRepresentableEnHHMM(24 * 60 * 60_000)).toBe(false)
	})

	it('les secondes en trop ne font pas basculer hors bornes -- meme troncature que la conversion', () => {
		// 23:59:59 se tronque a 23:59, donc reste representable. Une garde ecrite
		// sur les millisecondes plutot que sur les minutes le refuserait.
		expect(estDureeRepresentableEnHHMM((23 * 60 + 59) * 60_000 + 59_000)).toBe(true)
		expect(estDureeRepresentableEnHHMM(24 * 60 * 60_000 - 1)).toBe(true)
	})

	it('est vrai EXACTEMENT la ou dureeMsVersHHMM n echoue pas', () => {
		// Sonde anti-derive : les deux fonctions portent la meme frontiere en
		// double, et rien d'autre que ce test ne les empecherait de diverger le
		// jour ou l'une des deux bouge.
		const cas = [
			-60_000,
			-1,
			0,
			1,
			60_000,
			(23 * 60 + 59) * 60_000,
			(23 * 60 + 59) * 60_000 + 59_000,
			24 * 60 * 60_000,
			48 * 60 * 60_000,
		]
		for (const ms of cas) {
			let convertit = true
			try {
				dureeMsVersHHMM(ms)
			} catch {
				convertit = false
			}
			expect(estDureeRepresentableEnHHMM(ms)).toBe(convertit)
		}
	})
})

describe('dureeMsVersHHMM', () => {
	it('rend la duree en HH:MM, valeur exacte, avec le zero de tete', () => {
		expect(dureeMsVersHHMM(0)).toBe('00:00')
		expect(dureeMsVersHHMM(60_000)).toBe('00:01')
		expect(dureeMsVersHHMM(20 * 60_000)).toBe('00:20')
		expect(dureeMsVersHHMM(60 * 60_000)).toBe('01:00')
		expect(dureeMsVersHHMM(155 * 60_000)).toBe('02:35')
		expect(dureeMsVersHHMM(9 * 60 * 60_000 + 5 * 60_000)).toBe('09:05')
	})

	it('tronque les secondes, jamais ne les arrondit -- relire une duree ne la fait pas grandir', () => {
		// 1 min 59 s : un arrondi rendrait '00:02' et ferait grossir une durée
		// que personne n'a modifiée.
		expect(dureeMsVersHHMM(119_000)).toBe('00:01')
		expect(dureeMsVersHHMM(59_000)).toBe('00:00')
	})

	it('accepte la borne haute exacte et refuse le pas d apres', () => {
		expect(dureeMsVersHHMM((23 * 60 + 59) * 60_000)).toBe('23:59')
		expect(() => dureeMsVersHHMM(24 * 60 * 60_000)).toThrow(/hors bornes/)
	})

	it('leve sur une duree negative, message distinct de celui des bornes', () => {
		expect(() => dureeMsVersHHMM(-1)).toThrow(/négative/)
		expect(() => dureeMsVersHHMM(-60_000)).toThrow('-60000')
	})
})

describe('hhmmVersDureeMs', () => {
	it('rend la duree en millisecondes, valeur exacte', () => {
		expect(hhmmVersDureeMs('00:00')).toBe(0)
		expect(hhmmVersDureeMs('00:01')).toBe(60_000)
		expect(hhmmVersDureeMs('02:35')).toBe(155 * 60_000)
		expect(hhmmVersDureeMs('23:59')).toBe((23 * 60 + 59) * 60_000)
	})

	it('est la reciproque exacte de dureeMsVersHHMM a la minute pres', () => {
		for (const ms of [0, 60_000, 20 * 60_000, 155 * 60_000, (23 * 60 + 59) * 60_000]) {
			expect(hhmmVersDureeMs(dureeMsVersHHMM(ms))).toBe(ms)
		}
	})

	it('propage la garde de forme et de bornes, sans en ecrire une seconde', () => {
		expect(() => hhmmVersDureeMs('2:35')).toThrow(/mal formée/)
		expect(() => hhmmVersDureeMs('24:00')).toThrow(/hors bornes/)
	})
})

describe('heures.ts — invariant de fichier (KR-050)', () => {
	it('ne porte aucune ligne import, aucune Date, aucune horloge', () => {
		// Invariant **greppable**, asserté et non supposé : une plage horaire
		// construite via `new Date(jour + 'T' + heure)` importerait le fuseau et
		// l'heure d'été dans un calcul qui n'en a aucun besoin, et rouvrirait
		// KR-002. Le seul instrument qui le voit est celui-ci — la règle ESLint
		// d'horloge ambiante, elle, ne vise que `new Date()` SANS argument.
		const source = fs.readFileSync(path.resolve(__dirname, '..', 'utils', 'heures.ts'), 'utf8')
		const codeNu = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

		expect(codeNu).not.toMatch(/^\s*import\b/m)
		expect(codeNu).not.toMatch(/\bDate\b/)
		expect(codeNu).not.toMatch(/\bperformance\b/)
	})
})
