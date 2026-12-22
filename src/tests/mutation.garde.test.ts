import fs from 'node:fs'
import path from 'node:path'

/**
 * LE CLIQUET DU SCORE DE MUTATION SE TIENT PAR UN TEST, PAS PAR UNE PHRASE.
 *
 * docs/WORKFLOW.md § Score de mutation : `thresholds.break` ne descend jamais
 * (+5 par itération, plafond 90), et le périmètre `mutate` grossit sans jamais se
 * redécider ailleurs. Jusqu'ici, baisser `break` ou retirer un fichier de `mutate`
 * laissait toute porte verte — précisément le relâchement que la règle interdit.
 *
 * Ce que ce test NE mesure pas : le nombre de mutants par fichier. Il vit dans
 * `reports/mutation/mutation.json`, qui n'est pas versionné ; le garde-fou « aucun
 * fichier ne recule » reste un relevé de revue (WORKFLOW, même section), et le
 * dépôt refuse explicitement un script maison pour ça.
 */

const RACINE = path.resolve(__dirname, '..', '..')

/** Mesure du 2026-10-17 : `break` est au plafond. Il ne redescend pas. */
const PLANCHER_BREAK = 90

/**
 * Périmètre figé à la pose (18 fichiers). On y AJOUTE quand une itération crée un
 * fichier de calcul ; on n'en retire jamais sans éditer cette liste — et donc sans
 * l'écrire.
 */
const PERIMETRE_PLANCHER = [
	'src/brain/utils/temps.ts',
	'src/brain/utils/rentabilite.ts',
	'src/brain/utils/frequences.ts',
	'src/brain/utils/ordreSeances.ts',
	'src/brain/utils/montant.ts',
	'src/brain/utils/ordreModeles.ts',
	'src/brain/utils/smic.ts',
	'src/brain/utils/heures.ts',
	'src/brain/utils/ordreCreneaux.ts',
	'src/brain/seance/referencesClassees.ts',
	'src/brain/modele/raccourcis.ts',
	'src/brain/utils/periodeVacances.ts',
	'src/brain/utils/ordreVacances.ts',
	'src/brain/utils/rapport.ts',
	'src/brain/utils/periodes.ts',
	'src/brain/utils/seaux.ts',
	'src/brain/utils/moyennes.ts',
	'src/brain/utils/joursVacances.ts',
]

type ConfigStryker = {
	thresholds?: { high?: number; low?: number; break?: number | null }
	mutate?: string[]
	tempDirName?: string
	cleanTempDir?: boolean | string
}

const config = JSON.parse(
	fs.readFileSync(path.join(RACINE, 'stryker.config.json'), 'utf8'),
) as ConfigStryker

describe('stryker.config.json — le cliquet du seuil', () => {
	it('garde thresholds.break au moins au plancher mesure : il ne redescend jamais', () => {
		expect(typeof config.thresholds?.break).toBe('number')
		expect(config.thresholds?.break).toBeGreaterThanOrEqual(PLANCHER_BREAK)
	})

	it('garde high et low coherents avec break (low <= break <= high)', () => {
		const { high, low, break: casse } = config.thresholds ?? {}
		expect(low).toBeLessThanOrEqual(casse as number)
		expect(casse).toBeLessThanOrEqual(high as number)
	})
})

describe('stryker.config.json — le perimetre mute ne retrecit pas', () => {
	it('contient encore chaque fichier du perimetre plancher', () => {
		const mutate = new Set(config.mutate ?? [])
		const retires = PERIMETRE_PLANCHER.filter((f) => !mutate.has(f))
		expect(retires).toEqual([])
	})

	it('ne vise que des fichiers qui existent : un fichier renomme sortirait du perimetre en silence', () => {
		const absents = (config.mutate ?? []).filter((f) => !fs.existsSync(path.join(RACINE, f)))
		expect(absents).toEqual([])
	})

	it('reste dans src/brain/, hors tests et hors composants React (regle de perimetre)', () => {
		const horsRegle = (config.mutate ?? []).filter(
			(f) => !f.startsWith('src/brain/') || /\.test\.tsx?$/.test(f) || f.endsWith('.tsx'),
		)
		expect(horsRegle).toEqual([])
	})
})

/**
 * Les deux réglages à ne jamais « corriger » (le pourquoi vivait dans
 * docs/WORKFLOW.md, il est ici parce que c'est ici qu'il rougit) :
 *  - `tempDirName: "stryker-tmp"` SANS point : avec `.stryker-tmp`, un `testMatch`
 *    ancré sur `<rootDir>/src/**` ne traverse pas un segment commençant par un
 *    point, jest voit zéro test et Stryker sort sur `No tests were executed` ;
 *  - `cleanTempDir: true` : seule protection de `npm run lint` contre le bac à
 *    sable (un répertoire sans point n'est ignoré par rien d'autre).
 */
describe('stryker.config.json — les deux reglages a ne jamais « corriger »', () => {
	it('tempDirName est stryker-tmp, sans point', () => {
		expect(config.tempDirName).toBe('stryker-tmp')
	})

	it('cleanTempDir est true', () => {
		expect(config.cleanTempDir).toBe(true)
	})
})
