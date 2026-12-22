import { SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE } from '../regles'
import { smicUtilisable } from '../utils/smic'

/**
 * Garde de LECTURE du SMIC horaire de référence (`brain/utils/smic.ts`) — KR-043,
 * KR-045, KR-044.
 *
 * Ce fichier est le seul instrument qui exerce la fonction **directement**, et c'est
 * ce qui lui donne son rôle : `smic.ts` entre dans `stryker.config.json → mutate` à
 * cette itération, et un fichier sondé sans test propre ne mesure rien.
 *
 * Ce qui est en jeu, en une phrase : un SMIC de référence à `0`, négatif ou non fini
 * rendrait `pourcentageDuSmic` muet (0 %) ET `atteintLeSmic` vrai sur TOUTES les
 * séances — bandeau vert universel, sans une ligne d'erreur nulle part.
 *
 * La **valeur** 9,4 €/h n'est épinglée nulle part ici : elle l'est une seule fois,
 * dans `src/brain/regles.golden.test.ts`, contre la spec consolidée § 1.5 l.76. La
 * recopier ici en ferait un second épinglage, qui divergerait du premier — et rien ne
 * dirait lequel fait foi. Ce fichier n'asserte que le **comportement** de la garde.
 */

/** Défaut injecté DIFFÉRENT du défaut produit : sans lui, un repli en dur passerait au vert. */
const DEFAUT_TEMOIN = 12.5

describe('smicUtilisable — la valeur lue quand elle est exploitable', () => {
	it('rend un nombre fini et strictement positif tel quel', () => {
		expect(smicUtilisable(20, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(20)
		expect(smicUtilisable(9.5, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(9.5)
		// La valeur lue prime sur le défaut, y compris quand elle lui est inférieure :
		// c'est une préférence, pas un plancher.
		expect(smicUtilisable(1.2, DEFAUT_TEMOIN)).toBe(1.2)
	})
})

describe('smicUtilisable — le defaut sur une valeur inexploitable (KR-045)', () => {
	it('rend le defaut sur 0, sur une valeur negative et sur une valeur non finie', () => {
		// Les trois cas qui rendraient le diviseur du rapport unitaire inutilisable. La
		// borne n'est pas réécrite ici : elle est déléguée à `estMontantExploitable`
		// (« fini ET strictement positif », CA-FIN-3), déjà sondée par le score de
		// mutation — aucun `> 0` ne vit dans `smic.ts`.
		expect(smicUtilisable(0, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(
			SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
		)
		expect(smicUtilisable(-3, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(
			SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
		)
		expect(smicUtilisable(Number.NaN, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(
			SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
		)
		expect(smicUtilisable(Number.POSITIVE_INFINITY, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(
			SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
		)
	})

	it('rend le defaut sur ce qui n est pas un nombre — la valeur vient de la persistance', () => {
		// `unknown` et jamais `number` au contrat : la valeur vient de l'appareil, pas
		// du compilateur. Un `get<number>` serait une assertion non vérifiée, et le jour
		// où l'enregistrement est corrompu (mise à jour interrompue, restauration d'une
		// sauvegarde d'une autre version) le type n'aurait rien tenu du tout.
		for (const valeurLue of [null, undefined, 'abc', '20', {}, [], true]) {
			expect(smicUtilisable(valeurLue, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(
				SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
			)
		}
	})

	it('rend le DEFAUT INJECTE, jamais une valeur en dur', () => {
		// Le défaut est un PARAMÈTRE : ce fichier ne connaît aucune valeur métier, et la
		// table dorée reste l'unique épinglage de 9,4 €/h. Sans cette assertion, un
		// repli codé en dur dans `smic.ts` passerait au vert partout ailleurs.
		expect(smicUtilisable(0, DEFAUT_TEMOIN)).toBe(DEFAUT_TEMOIN)
		expect(smicUtilisable(null, DEFAUT_TEMOIN)).toBe(DEFAUT_TEMOIN)
		expect(DEFAUT_TEMOIN).not.toBe(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)
	})
})

describe('smicUtilisable — aucune borne haute ni basse (KR-044)', () => {
	it('rend 0,01 et 5000 tels quels, jamais ramenes a un plancher ou a un plafond', () => {
		// Le `data-props` du design canonique (l.666 : min 8, max 20, step 0.1) a l'air
		// d'une source de bornes et n'en est pas une : ce sont des props d'OUTIL DE
		// DESIGN, et la spec consolidée comme le doc de critères § 8 sont MUETS. Une
		// saisie de 0,01 ou de 5000 €/h est donc légale, et c'est assumé
		// (open_questions, propriétaire pm-produit). Poser une borne ici serait rejouer
		// KR-044 à l'envers : on corrigerait la spec d'abord.
		expect(smicUtilisable(0.01, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(0.01)
		expect(smicUtilisable(5000, SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(5000)
	})
})
