import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * LA LIMITE DE 800 LIGNES EST UNE RÈGLE ESLINT, PLUS UNE PHRASE.
 *
 * docs/WORKFLOW.md la disait depuis le premier jour (« a file over 800 lines is a
 * merge blocker ») et un fichier de 815 lignes vivait sur `main` sans qu'aucune
 * porte rougisse. Elle est câblée dans `eslint.config.js` (`max-lines`, invariant 7)
 * avec un registre d'exceptions (`eslint-rules/registre-max-lines.js`) qui fige
 * chaque fichier déjà au-dessus à sa taille de pose.
 *
 * Ce test prouve deux choses que la configuration seule ne prouve pas :
 *   1. la règle MORD là où elle doit (801 lignes dans une feature → erreur) et ne
 *      mord pas là où elle ne doit pas (800 lignes ; un fichier de test) — par la
 *      résolution de configuration réelle, en exécutant ESLint ;
 *   2. le registre NE PEUT QUE RÉTRÉCIR : ses entrées sont un sous-ensemble de la
 *      liste figée ici, aucun plafond n'est au-dessus de celui figé ici, et chaque
 *      fichier exempté existe encore (une exception orpheline est une dette qui ne
 *      dit pas son nom). Ajouter une exception exige d'éditer CE fichier : c'est le
 *      cliquet.
 */

const RACINE = path.resolve(__dirname, '..', '..')
const LIMITE = 800

/**
 * La liste MAXIMALE admise, figée le 2026-10-17 (mesure `wc -l`). On en retire
 * quand un fichier repasse sous 800 ; on n'y ajoute qu'en expliquant pourquoi, ici.
 */
const EXCEPTIONS_FIGEES: Readonly<Record<string, number>> = {
	'src/brain/ModeleService.ts': 815,
}

type Registre = { fichier: string; plafond: number; motif: string }[]

const SCRIPT_FILS = `
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ESLint } from 'eslint'
import { EXCEPTIONS_MAX_LIGNES, LIMITE_LIGNES } from './eslint-rules/registre-max-lines.js'

const cas = JSON.parse(readFileSync(0, 'utf8'))
const eslint = new ESLint({ cwd: process.cwd() })
const releve = {}
for (const unCas of cas) {
	const resultats = await eslint.lintText(unCas.code, {
		filePath: path.join(process.cwd(), unCas.chemin),
		warnIgnored: false,
	})
	releve[unCas.id] = (resultats[0]?.messages ?? [])
		.filter((m) => m.ruleId === 'max-lines')
		.map((m) => m.message)
}
process.stdout.write(JSON.stringify({ releve, registre: EXCEPTIONS_MAX_LIGNES, limite: LIMITE_LIGNES }))
`

/** Un module valide de N lignes (chaque ligne est une déclaration, pas un blanc). */
function moduleDe(lignes: number): string {
	return Array.from({ length: lignes }, (_, i) => `export const l${i} = ${i}`).join('\n') + '\n'
}

/**
 * Cas construits PAR exception : quand la dernière sort du registre (le chemin de
 * succès du cliquet), il n'en reste aucun, et la suite ne casse pas au chargement.
 */
const EXCEPTIONS = Object.entries(EXCEPTIONS_FIGEES)
const CAS_EXCEPTIONS = EXCEPTIONS.flatMap(([chemin, plafond]) => [
	{ id: `exception-au-plafond:${chemin}`, chemin, code: moduleDe(plafond) },
	{ id: `exception-plafond-plus-un:${chemin}`, chemin, code: moduleDe(plafond + 1) },
])

function lignesDe(fichier: string): number {
	const texte = fs.readFileSync(path.join(RACINE, fichier), 'utf8')
	return texte.endsWith('\n') ? texte.split('\n').length - 1 : texte.split('\n').length
}

const CAS = [
	{
		id: 'feature-801',
		chemin: 'src/features/chronometre/utils/faux.ts',
		code: moduleDe(LIMITE + 1),
	},
	{ id: 'feature-800', chemin: 'src/features/chronometre/utils/faux.ts', code: moduleDe(LIMITE) },
	{ id: 'brain-801', chemin: 'src/brain/utils/faux.ts', code: moduleDe(LIMITE + 1) },
	{ id: 'composant-801', chemin: 'src/brain/components/Faux.tsx', code: moduleDe(LIMITE + 1) },
	{ id: 'test-801', chemin: 'src/brain/tests/faux.test.ts', code: moduleDe(LIMITE + 1) },
	...CAS_EXCEPTIONS,
]

let releve: Record<string, string[]> = {}
let registre: Registre = []
let limite = 0

beforeAll(() => {
	const brut = execFileSync(process.execPath, ['--input-type=module', '-e', SCRIPT_FILS], {
		cwd: RACINE,
		// Entrée standard, pas l'environnement : Linux refuse une variable de plus de
		// 128 Kio (E2BIG) et ces modules factices la dépassent.
		input: JSON.stringify(CAS),
		encoding: 'utf8',
		maxBuffer: 8 * 1024 * 1024,
	})
	const sortie = JSON.parse(brut) as {
		releve: Record<string, string[]>
		registre: Registre
		limite: number
	}
	releve = sortie.releve
	registre = sortie.registre
	limite = sortie.limite
}, 120_000)

function messages(id: string): string[] {
	const trouves = releve[id]
	if (trouves === undefined) throw new Error(`cas « ${id} » absent du releve`)
	return trouves
}

describe('max-lines — la regle mord a 801 lignes sur tout fichier livre de src/', () => {
	it('la limite cablee est celle de docs/WORKFLOW.md', () => {
		expect(limite).toBe(LIMITE)
	})

	it('refuse 801 lignes dans une feature, dans brain/utils et dans un composant', () => {
		expect(messages('feature-801')).toHaveLength(1)
		expect(messages('brain-801')).toHaveLength(1)
		expect(messages('composant-801')).toHaveLength(1)
		expect(messages('feature-801')[0]).toMatch(/800/)
	})

	it('accepte 800 lignes exactement', () => {
		expect(messages('feature-800')).toEqual([])
	})

	it('ne compte pas les fichiers de test : un test long est un dossier, pas un composant', () => {
		expect(messages('test-801')).toEqual([])
	})
})

describe('registre des exceptions — fige a la pose, il ne peut que retrecir', () => {
	it('ne contient que des fichiers de la liste figee ici, a un plafond jamais plus haut', () => {
		const horsListe = registre
			.filter(({ fichier, plafond }) => {
				const fige = EXCEPTIONS_FIGEES[fichier]
				return fige === undefined || plafond > fige
			})
			.map(({ fichier, plafond }) => `${fichier} (${plafond})`)
		expect(horsListe).toEqual([])
	})

	it('ne porte que des exceptions utiles : plafond au-dessus de la limite, fichier existant, motif ecrit', () => {
		for (const { fichier, plafond, motif } of registre) {
			expect(plafond).toBeGreaterThan(limite)
			expect(fs.existsSync(path.join(RACINE, fichier))).toBe(true)
			expect(motif.trim().length).toBeGreaterThan(0)
		}
	})

	it('fige chaque fichier exempte a son plafond : une ligne de plus rougit', () => {
		for (const [chemin] of EXCEPTIONS) {
			expect(messages(`exception-au-plafond:${chemin}`)).toEqual([])
			expect(messages(`exception-plafond-plus-un:${chemin}`)).toHaveLength(1)
		}
	})

	it('retire une exception des que le fichier repasse sous la limite', () => {
		const devenusInutiles = registre
			.filter(({ fichier }) => lignesDe(fichier) <= limite)
			.map(({ fichier }) => fichier)
		expect(devenusInutiles).toEqual([])
	})

	it('resserre le plafond quand le fichier raccourcit : la marge liberee ne se reprend pas', () => {
		const ecarts = registre
			.filter(({ fichier, plafond }) => lignesDe(fichier) !== plafond)
			.map(
				({ fichier, plafond }) =>
					`${fichier} : plafond ${plafond}, ${lignesDe(fichier)} lignes`,
			)
		expect(ecarts).toEqual([])
	})
})
