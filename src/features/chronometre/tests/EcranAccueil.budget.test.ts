import fs from 'node:fs'
import path from 'node:path'

/**
 * Budget de hauteur de l'Accueil — itération 16 (.claude/raffinage/chronometre-it16.plan.md
 * §3.5, §7, critère #8, KR-060). Arithmétique sur tokens SEULE, jamais un pixel
 * mesuré : jsdom ne voit ni clip, ni empilement, ni hauteur réelle — la tenue de
 * l'écran reste une porte humaine (§10 du plan), ce test-ci ne la prouve pas.
 *
 * Les deux blocs composites (en-tête du formulaire, rangée de raccourcis) ne se
 * réduisent pas à la somme d'un seul token chacun (ligne + interlignage +
 * `--gap-6`, respectivement mot de capitales + `--size-touch-min`) : leurs
 * valeurs approximées (`≈53`, `≈62`) sont celles posées et signées au plan,
 * reprises ici telles quelles plutôt que recalculées, pour que ce test épingle
 * le même budget que celui que la revue a lu.
 */

const CSS = fs.readFileSync(
	path.resolve(__dirname, '..', '..', '..', 'styles', 'tokens', 'dimensions.css'),
	'utf8',
)

function lireToken(nom: string): number {
	const match = new RegExp(`${nom}:\\s*(\\d+)px`).exec(CSS)
	if (match?.[1] === undefined) {
		throw new Error(`token ${nom} introuvable dans dimensions.css`)
	}
	return Number(match[1])
}

// Approximations composites posées et signées au plan (§3.5) — pas des tokens
// uniques, voir le docblock ci-dessus.
const EN_TETE_FORMULAIRE_APPROX = 53
const RACCOURCIS_APPROX = 62
// Hauteur totale du cadre canonique (project/Atelier Artisan.dc.html), pas un
// budget calculé — c'est le plafond auquel le budget se compare.
const HAUTEUR_CADRE = 874

describe('EcranAccueil — budget de hauteur (§3.5, KR-060)', () => {
	it('la somme des tokens du budget reste <= 874, marge nulle assumee', () => {
		const gap14 = lireToken('--gap-14')
		const gap10 = lireToken('--gap-10')
		const champHero = lireToken('--size-action')
		const boutonCompact = lireToken('--size-secondary-button')
		const zoneOccupants = 372
		const boutonAutre = lireToken('--size-secondary-button')

		expect(gap14).toBe(14)
		expect(gap10).toBe(10)
		expect(champHero).toBe(56)
		expect(boutonCompact).toBe(68)
		expect(boutonAutre).toBe(68)

		const total =
			EN_TETE_FORMULAIRE_APPROX +
			gap14 +
			champHero +
			gap14 +
			RACCOURCIS_APPROX +
			gap14 +
			boutonCompact +
			gap10 +
			zoneOccupants +
			gap10 +
			boutonAutre

		// 741 = 874, marge nulle assumee (§8 D3, porte humaine de ship).
		expect(total).toBe(741)
		expect(total).toBeLessThanOrEqual(HAUTEUR_CADRE)
	})

	it('la zone d occupants (372) garde chaque carte >= 44px a trois occupants (CA-A11Y-2)', () => {
		const gap10 = lireToken('--gap-10')
		const toucheMin = lireToken('--size-touch-min')
		const zoneOccupants = 372

		expect(toucheMin).toBe(44)

		for (const n of [1, 2, 3]) {
			const hauteurParOccupant = (zoneOccupants - (n - 1) * gap10) / n
			expect(hauteurParOccupant).toBeGreaterThanOrEqual(toucheMin)
		}

		// 3 x bouton secondaire (68) < zone (372) : la clause « au moins trois
		// fois le bouton secondaire » du plan tient.
		const boutonSecondaire = lireToken('--size-secondary-button')
		expect(3 * boutonSecondaire).toBeLessThan(zoneOccupants)
	})
})
