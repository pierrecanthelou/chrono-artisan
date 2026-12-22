import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Les six invariants câblés en lint sont vérifiés en **exécutant ESLint**, pas en
 * relisant le texte de sa configuration. Une configuration qui contient la bonne
 * chaîne mais ne s'applique pas au bon chemin serait verte et fausse ; ici chaque
 * cas passe par la résolution de configuration réelle du fichier visé, `overrides`
 * compris.
 *
 * Pourquoi un processus fils : ESLint 9 charge sa configuration à plat par
 * `import()` dynamique, que la machine virtuelle CommonJS de jest refuse sans
 * `--experimental-vm-modules`. Un seul fils traite tous les cas — pas un par cas.
 *
 * Les cas de non-régression ne sont pas de la décoration : `no-restricted-syntax`
 * (et `no-restricted-globals`, et `no-restricted-imports`) **remplacent** leur liste
 * de sélecteurs d'un bloc de configuration à l'autre au lieu de la compléter. Ce
 * sont eux — `now-feature`, `hex-feature`, `hex-main`, `stockage-qualifie-main`,
 * `stockage-nu-main`, `radix-dialogue-horloge`, `radix-dialogue-couleur` — qui
 * attraperaient une règle éteinte en silence par l'ajout d'un bloc.
 */

const RACINE = path.resolve(__dirname, '..', '..', '..')

/** Seuls ces cinq identifiants portent les invariants du lot. */
const REGLES_SURVEILLEES = [
	'no-restricted-syntax',
	'no-restricted-globals',
	'no-restricted-imports',
	'local/isolation-modules',
	'local/couleur-color-mix',
]

/**
 * Chemin du seul fichier du dépôt autorisé à importer Radix (KR-016). Écrit une
 * fois : le cas d'exemption et le cas de non-régression doivent viser exactement
 * le même chemin, sinon l'un des deux prouverait autre chose que ce qu'il dit.
 */
const CHEMIN_DIALOGUE = 'src/brain/components/DialogueConfirmation.tsx'

/** Import Radix réellement écrit par le composant — pas un import inventé. */
const IMPORT_RADIX = "import * as Dialog from '@radix-ui/react-dialog'\nexport const D = Dialog\n"

type CasLint = {
	readonly id: string
	readonly code: string
	readonly chemin: string
}

/**
 * Balayage des features réellement présentes sur le disque. Écrit générique et non
 * pour le seul dossier d'aujourd'hui : une feature ajoutée demain est couverte sans
 * qu'on y pense, et le test échoue si la liste est vide — un balayage qui ne trouve
 * rien passerait au vert en ne mesurant rien.
 */
const FEATURES: readonly string[] = fs
	.readdirSync(path.join(RACINE, 'src', 'features'), { withFileTypes: true })
	.filter((entree) => entree.isDirectory())
	.map((entree) => entree.name)
	.sort()

const CAS_BALAYAGE: readonly CasLint[] = FEATURES.flatMap((nom) => [
	{
		id: `balayage-stockage-${nom}`,
		code: "export const x = localStorage.getItem('a')\n",
		chemin: `src/features/${nom}/faux.ts`,
	},
	{
		id: `balayage-isolation-${nom}`,
		// Voisine délibérément fictive : la règle juge le chemin résolu, pas
		// l'existence du fichier — donc le balayage ne dépend pas d'avoir deux
		// features livrées.
		code: "import { x } from '../voisine-fictive/index'\nexport const y = x\n",
		chemin: `src/features/${nom}/faux.ts`,
	},
	{
		// KR-016 : une feature n'importe jamais Radix, elle consomme le contrat
		// `brain/`. Balayé plutôt que nommé : une feature ajoutée demain est
		// couverte sans qu'on y pense.
		id: `balayage-radix-${nom}`,
		code: IMPORT_RADIX,
		chemin: `src/features/${nom}/faux.tsx`,
	},
])

const CAS: readonly CasLint[] = [
	// --- horloge ambiante (KR-002) -----------------------------------------
	{ id: 'now-brain', code: 'export const x = Date.now()\n', chemin: 'src/brain/faux.ts' },
	{
		id: 'now-feature',
		code: 'export const x = Date.now()\n',
		chemin: 'src/features/chronometre/faux.ts',
	},
	{ id: 'new-date-nu', code: 'export const d = new Date()\n', chemin: 'src/brain/faux.ts' },
	{
		id: 'new-date-argument',
		code: 'export function f(i: number) { return new Date(i).getFullYear() }\n',
		chemin: 'src/brain/utils/faux.ts',
	},
	{ id: 'date-sans-new', code: 'export const d = Date()\n', chemin: 'src/brain/faux.ts' },
	{
		id: 'performance-now',
		code: 'export const t = () => performance.now()\n',
		chemin: 'src/brain/faux.ts',
	},
	{
		id: 'date-now-espionne',
		code: "export const espion = () => jest.spyOn(Date, 'now')\n",
		chemin: 'src/brain/tests/faux.ts',
	},
	{ id: 'now-main', code: 'export const h = () => Date.now()\n', chemin: 'src/main.tsx' },
	{
		id: 'now-voisin-de-main',
		code: 'export const h = () => Date.now()\n',
		chemin: 'src/App.tsx',
	},
	{ id: 'now-routes', code: 'export const h = () => Date.now()\n', chemin: 'src/routes.ts' },
	{
		id: 'now-brain-main',
		code: 'export const h = () => Date.now()\n',
		chemin: 'src/brain/main.tsx',
	},
	// --- couleur littérale (CA-TEC-1) --------------------------------------
	{ id: 'hex6', code: "export const c = '#6C7C03'\n", chemin: 'src/brain/faux.ts' },
	{ id: 'hex3', code: "export const c = '#fff'\n", chemin: 'src/brain/faux.ts' },
	{
		id: 'rgba',
		code: "export const c = 'rgba(73, 70, 50, 0.22)'\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		id: 'oklch',
		code: "export const c = 'oklch(0.72 0.12 128)'\n",
		chemin: 'src/brain/faux.ts',
	},
	{ id: 'lab', code: "export const c = 'lab(52% 40 60)'\n", chemin: 'src/brain/faux.ts' },
	{
		// Deux jetons de token, aucune couleur en dur : la règle dédiée
		// (`local/couleur-color-mix`) masque les deux `var(...)` avant de juger et
		// ne trouve rien derrière — comparaison entre projets.
		// L'ancien sélecteur regex de `no-restricted-syntax` refusait ce cas à
		// tort (il ne voyait que le préfixe « color-mix(in »), voir BUG-049.
		id: 'color-mix-tokens',
		code: "export const c = 'color-mix(in oklch, var(--a) 50%, var(--b))'\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Une vraie couleur littérale mêlée à un token : masquer le `var(...)`
		// laisse `#fff` derrière, donc la règle dédiée refuse toujours ce cas.
		id: 'color-mix-hex',
		code: "export const c = 'color-mix(in oklch, var(--a) 50%, #fff)'\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Couleur nommée plutôt qu'hexadécimale — capacité ajoutée par le port de
		// la logique d’un projet antérieur (comparaison entre projets : « attrape les couleurs
		// nommées »), absente de l'ancien sélecteur regex.
		id: 'color-mix-nommee',
		code: "export const c = 'color-mix(in oklch, var(--a) 50%, white)'\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Gabarit sans expression : un seul quasi, meme logique de masquage. Sans ce
		// cas, le visiteur TemplateLiteral (borne a color-mix()) pourrait disparaitre
		// sans rougir -- et c'est exactement le chemin de BUG-027 (genliv,
		// comparaison entre projets : "ne detecte qu'en tete de template literal").
		id: 'color-mix-gabarit',
		code: 'export const c = `color-mix(in oklch, var(--a) 50%, #fff)`\n',
		chemin: 'src/brain/faux.ts',
	},
	{
		// Jumelle du cas precedent, entierement tokenisee : doit rester permise
		// au meme titre que color-mix-tokens, mais via TemplateLiteral cette fois.
		id: 'color-mix-gabarit-tokens',
		code: 'export const c = `color-mix(in oklch, var(--a) 50%, var(--b))`\n',
		chemin: 'src/brain/faux.ts',
	},
	{
		// local/couleur-color-mix s'herite normalement (pas dans no-restricted-syntax,
		// donc pas soumise au piege de la flat config KR-004) -- mais rien avant ce cas
		// ne le prouvait sur src/main.tsx precisement.
		id: 'color-mix-hex-main',
		code: "export const c = 'color-mix(in oklch, var(--a) 50%, #fff)'\n",
		chemin: 'src/main.tsx',
	},
	{
		// Jumelle sur le point d'audit unique de Radix : la derogation Radix
		// n'eteint que no-restricted-imports, la regle color-mix reste active ici
		// aussi.
		id: 'color-mix-hex-dialogue',
		code: "export const c = 'color-mix(in oklch, var(--a) 50%, #fff)'\n",
		chemin: CHEMIN_DIALOGUE,
	},
	{ id: 'hex-main', code: "export const c = '#EC9F05'\n", chemin: 'src/main.tsx' },
	{
		id: 'hex-feature',
		code: "export const c = '#EC9F05'\n",
		chemin: 'src/features/chronometre/faux.tsx',
	},
	{
		id: 'var-token',
		code: "export const c = 'var(--color-primary)'\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Sonde de faux positif du chiffre exigé après la parenthèse (`rgba\(`
		// suivi d'un chiffre) : une phrase qui *parle* de la notation, sans en
		// écrire une valeur, ne doit pas mordre.
		id: 'rgba-prose',
		code: "export const m = 'rgba() est une notation de couleur'\n",
		chemin: 'src/brain/faux.ts',
	},
	// --- stockage brut ------------------------------------------------------
	{
		id: 'stockage-nu-feature',
		code: "export const x = localStorage.getItem('a')\n",
		chemin: 'src/features/chronometre/faux.ts',
	},
	{
		id: 'stockage-nu-brain',
		code: "export const x = sessionStorage.getItem('a')\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		id: 'stockage-qualifie-feature',
		code: "export const x = window.localStorage.getItem('a')\n",
		chemin: 'src/features/chronometre/faux.ts',
	},
	{
		id: 'stockage-qualifie-brain',
		code: "export function f(v: string) { globalThis.sessionStorage.setItem('a', v) }\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		id: 'stockage-qualifie-main',
		code: "export const x = window.localStorage.getItem('a')\n",
		chemin: 'src/main.tsx',
	},
	{
		// Non-régression jumelle de la précédente, côté `no-restricted-globals` :
		// rien ne prouvait encore que le bloc `src/main.tsx` ne le redéfinit pas
		// vide en ne recomposant que `no-restricted-syntax`.
		id: 'stockage-nu-main',
		code: "export const x = localStorage.getItem('a')\n",
		chemin: 'src/main.tsx',
	},
	{
		// Sonde de faux positif : le moteur Dexie, avec le mot `localStorage` en
		// commentaire — exactement ce que porte `src/brain/PersistenceService.ts`.
		id: 'stockage-moteur-dexie',
		code:
			"import Dexie from 'dexie'\n" +
			'// Aucun appel direct a localStorage ni a sessionStorage ici : le moteur est Dexie.\n' +
			"export const base = new Dexie('chrono')\n" +
			"export const lire = (cle: string) => base.table('entrees').get(cle)\n",
		chemin: 'src/brain/persistance/faux.ts',
	},
	// --- isolation des modules ---------------------------------------------
	{
		id: 'isolation-croise',
		code: "import { x } from '../chronometre/index'\nexport const y = x\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-croise-profond',
		code: "import { x } from '../../../chronometre/utils/aide'\nexport const y = x\n",
		chemin: 'src/features/production/components/Bloc/faux.ts',
	},
	{
		id: 'isolation-croise-reexport',
		code: "export { x } from '../chronometre/index'\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-croise-reexport-total',
		code: "export * from '../chronometre/index'\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-croise-dynamique',
		code: "export const charger = () => import('../chronometre/index')\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-croise-type',
		code: "export type B = import('../chronometre/index').X\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-croise-dossier-nu',
		code: "import { x } from '../chronometre'\nexport const y = x\n",
		chemin: 'src/features/production/faux.ts',
	},
	{
		id: 'isolation-interne',
		code: "import { x } from '../hooks/aide'\nexport const y = x\n",
		chemin: 'src/features/chronometre/components/faux.ts',
	},
	{
		id: 'isolation-vers-brain',
		code: "import { x } from '../../brain/utils/temps'\nexport const y = x\n",
		chemin: 'src/features/chronometre/faux.ts',
	},
	{
		id: 'isolation-import-nu',
		code: "import { useState } from 'react'\nexport const y = useState\n",
		chemin: 'src/features/chronometre/faux.ts',
	},
	{
		id: 'isolation-coeur-vers-feature',
		code: "import { x } from '../features/chronometre'\nexport const y = x\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		id: 'isolation-coeur-interne',
		code: "import { x } from './utils/temps'\nexport const y = x\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// La racine de composition câble le cœur et les features : c'est son rôle.
		id: 'isolation-racine-de-composition',
		code: "import { x } from './features/chronometre'\nexport const y = x\n",
		chemin: 'src/main.tsx',
	},
	// --- point d'audit unique de Radix (KR-016, CA-TEC-2) --------------------
	{
		// Le seul fichier exempté du dépôt — et il l'est par son chemin complet.
		id: 'radix-dialogue',
		code: IMPORT_RADIX,
		chemin: CHEMIN_DIALOGUE,
	},
	{
		// Non-régression du piège de la flat config, côté `no-restricted-syntax` :
		// le bloc de dérogation ne déclare QUE `no-restricted-imports`, donc
		// l'horloge ambiante reste interdite sur ce fichier-là aussi.
		id: 'radix-dialogue-horloge',
		code: 'export const h = () => Date.now()\n',
		chemin: CHEMIN_DIALOGUE,
	},
	{
		// Jumelle de la précédente, côté couleur littérale : la dérogation Radix
		// n'ouvre pas la porte à une teinte en dur dans le seul composant du
		// dépôt qui en manipule autant.
		id: 'radix-dialogue-couleur',
		code: "export const c = '#FF4E00'\n",
		chemin: CHEMIN_DIALOGUE,
	},
	{
		// Le voisin immédiat, dans le même dossier de `brain/components/`.
		id: 'radix-brain-voisin',
		code: IMPORT_RADIX,
		chemin: 'src/brain/components/CoquilleEcran.tsx',
	},
	{
		// Même nom de fichier, autre dossier : la dérogation porte sur un chemin,
		// jamais sur un nom — sinon il suffirait de recopier le nom pour sortir
		// du point d'audit.
		id: 'radix-homonyme-ailleurs',
		code: IMPORT_RADIX,
		chemin: 'src/features/cloture/components/DialogueConfirmation.tsx',
	},
	{
		// La racine de composition n'est PAS exemptée : son allègement ne porte
		// que sur `no-restricted-syntax`.
		id: 'radix-main',
		code: IMPORT_RADIX,
		chemin: 'src/main.tsx',
	},
	{
		// Un sous-chemin du paquet : `*` ne traverse pas une barre oblique, d'où
		// le motif `@radix-ui/**` en plus.
		id: 'radix-sous-chemin',
		code: "import { Root } from '@radix-ui/react-dialog/dist/index.mjs'\nexport const R = Root\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Un autre primitif du même éditeur — le contrôle segmenté sera admis un
		// jour, mais il passera par son propre arbitrage et son propre point
		// d'audit, pas par un import de plus.
		id: 'radix-autre-primitif',
		code: "import * as Toggle from '@radix-ui/react-toggle-group'\nexport const T = Toggle\n",
		chemin: 'src/brain/faux.ts',
	},
	{
		// Sonde de faux positif : un paquet dont le nom contient « radix » sans
		// être l'organisation Radix. La règle porte sur `@radix-ui/…`, pas sur
		// une sous-chaîne.
		id: 'radix-faux-positif',
		code: "import { trier } from 'radix-sort'\nexport const t = trier\n",
		chemin: 'src/brain/faux.ts',
	},
	...CAS_BALAYAGE,
]

const SCRIPT_FILS = `
import path from 'node:path'
import { ESLint } from 'eslint'

const cas = JSON.parse(process.env.CAS_LINT ?? '[]')
const surveillees = JSON.parse(process.env.REGLES_SURVEILLEES ?? '[]')
const eslint = new ESLint({ cwd: process.cwd() })
const sortie = {}
for (const unCas of cas) {
	const resultats = await eslint.lintText(unCas.code, {
		filePath: path.join(process.cwd(), unCas.chemin),
		warnIgnored: false,
	})
	sortie[unCas.id] = (resultats[0]?.messages ?? [])
		.filter((message) => surveillees.includes(message.ruleId))
		.map((message) => message.message)
}
process.stdout.write(JSON.stringify(sortie))
`

let releve: Record<string, string[]> = {}

beforeAll(() => {
	const brut = execFileSync(process.execPath, ['--input-type=module', '-e', SCRIPT_FILS], {
		cwd: RACINE,
		env: {
			...process.env,
			CAS_LINT: JSON.stringify(CAS),
			REGLES_SURVEILLEES: JSON.stringify(REGLES_SURVEILLEES),
		},
		encoding: 'utf8',
		maxBuffer: 8 * 1024 * 1024,
	})
	releve = JSON.parse(brut) as Record<string, string[]>
}, 120_000)

function messages(id: string): string[] {
	const trouves = releve[id]
	if (trouves === undefined) {
		throw new Error(`cas de lint « ${id} » absent du releve`)
	}
	return trouves
}

describe('eslint — interdit toute lecture ambiante de l horloge dans src/', () => {
	it('Date.now() est refuse dans src/brain', () => {
		expect(messages('now-brain')).toHaveLength(1)
		expect(messages('now-brain')[0]).toMatch(/KR-002/)
	})

	it('Date.now() est refuse dans src/features', () => {
		expect(messages('now-feature')).toHaveLength(1)
		expect(messages('now-feature')[0]).toMatch(/KR-002/)
	})

	it('new Date() sans argument est refuse — c est la forme ambiante', () => {
		expect(messages('new-date-nu')).toHaveLength(1)
		expect(messages('new-date-nu')[0]).toMatch(/sans argument/)
	})

	it('Date() appele sans new est refuse', () => {
		expect(messages('date-sans-new')).toHaveLength(1)
		expect(messages('date-sans-new')[0]).toMatch(/KR-002/)
	})

	it('performance.now() est refuse — c est une horloge ambiante de plus', () => {
		expect(messages('performance-now')).toHaveLength(1)
		expect(messages('performance-now')[0]).toMatch(/KR-002/)
	})

	it('new Date(instant) reste permis — conversion pure d un horodatage injecte', () => {
		expect(messages('new-date-argument')).toEqual([])
	})

	it('jest.spyOn(Date, now) reste permis — c est une assertion, pas une lecture', () => {
		expect(messages('date-now-espionne')).toEqual([])
	})

	it('la levee porte sur src/main.tsx, et sur lui seul', () => {
		expect(messages('now-main')).toEqual([])
		// La règle porte sur tout `src/` : un voisin de la racine de composition et
		// un fichier de la racine sont couverts, eux, sans levee.
		expect(messages('now-voisin-de-main')).toHaveLength(1)
		expect(messages('now-routes')).toHaveLength(1)
		// …et dans brain/, un fichier homonyme reste interdit.
		expect(messages('now-brain-main')).toHaveLength(1)
	})
})

describe('eslint — CA-TEC-1, aucune couleur litterale dans un .ts/.tsx', () => {
	it('un hexadecimal a 6 chiffres est refuse', () => {
		expect(messages('hex6')).toHaveLength(1)
		expect(messages('hex6')[0]).toMatch(/CA-TEC-1/)
	})

	it('un hexadecimal a 3 chiffres est refuse', () => {
		expect(messages('hex3')).toHaveLength(1)
	})

	it('rgba() est refuse', () => {
		expect(messages('rgba')).toHaveLength(1)
		expect(messages('rgba')[0]).toMatch(/CA-TEC-1/)
	})

	it('les notations modernes oklch() et lab() sont refusees aussi', () => {
		expect(messages('oklch')).toHaveLength(1)
		expect(messages('oklch')[0]).toMatch(/CA-TEC-1/)
		expect(messages('lab')).toHaveLength(1)
	})

	it('la regle vaut aussi dans src/main.tsx et dans src/features', () => {
		expect(messages('hex-main')).toHaveLength(1)
		expect(messages('hex-feature')).toHaveLength(1)
	})

	it('un var(--token) reste permis — c est la forme attendue', () => {
		expect(messages('var-token')).toEqual([])
	})

	it('color-mix() avec seulement des var(--token) reste permis — aucune couleur en dur (BUG-049)', () => {
		// L'ancien selecteur regex de no-restricted-syntax refusait aussi ce cas :
		// il ne lisait que le prefixe "color-mix(in ", jamais le contenu. La regle
		// dediee (local/couleur-color-mix) masque les deux var(...) avant de juger.
		expect(messages('color-mix-tokens')).toEqual([])
	})

	it('color-mix() avec une vraie couleur litterale melee a un token reste refuse', () => {
		expect(messages('color-mix-hex')).toHaveLength(1)
		expect(messages('color-mix-hex')[0]).toMatch(/CA-TEC-1/)
	})

	it('color-mix() avec une couleur nommee (pas seulement hex/fonction) est refuse aussi', () => {
		expect(messages('color-mix-nommee')).toHaveLength(1)
		expect(messages('color-mix-nommee')[0]).toMatch(/CA-TEC-1/)
	})

	it('le visiteur TemplateLiteral juge aussi un gabarit color-mix() sans expression', () => {
		// Sans ce test, le visiteur TemplateLiteral de couleur-color-mix.js pourrait
		// disparaitre sans faire rougir un seul test -- c'est le chemin exact de
		// BUG-027 (genliv) : une detection qui ne mord qu'en tete de template literal.
		expect(messages('color-mix-gabarit')).toHaveLength(1)
		expect(messages('color-mix-gabarit')[0]).toMatch(/CA-TEC-1/)
		expect(messages('color-mix-gabarit-tokens')).toEqual([])
	})

	it('local/couleur-color-mix vaut aussi dans src/main.tsx et sur le dialogue Radix', () => {
		// N'est pas dans no-restricted-syntax : s'herite normalement, sans etre
		// recomposee dans ces deux blocs -- non-regression jumelle de hex-main et
		// radix-dialogue-couleur, cote piege de flat config (KR-004).
		expect(messages('color-mix-hex-main')).toHaveLength(1)
		expect(messages('color-mix-hex-dialogue')).toHaveLength(1)
	})

	it('une phrase qui parle de rgba() sans en ecrire reste permise', () => {
		expect(messages('rgba-prose')).toEqual([])
	})
})

describe('eslint — stockage brut interdit dans tout src/', () => {
	it('la forme nue est refusee dans une feature comme dans brain', () => {
		expect(messages('stockage-nu-feature')).toHaveLength(1)
		expect(messages('stockage-nu-feature')[0]).toMatch(/Stockage brut interdit/)
		expect(messages('stockage-nu-brain')).toHaveLength(1)
		expect(messages('stockage-nu-brain')[0]).toMatch(/PersistenceService/)
	})

	it('la forme qualifiee window./globalThis. est refusee elle aussi', () => {
		expect(messages('stockage-qualifie-feature')).toHaveLength(1)
		expect(messages('stockage-qualifie-feature')[0]).toMatch(/Stockage brut interdit/)
		expect(messages('stockage-qualifie-brain')).toHaveLength(1)
	})

	it('la levee horloge de src/main.tsx ne desactive pas le stockage', () => {
		// Non-régression du piège de la flat config : le bloc `src/main.tsx`
		// recompose `no-restricted-syntax`, il ne le remplace pas par la seule
		// couleur.
		expect(messages('stockage-qualifie-main')).toHaveLength(1)
		// Meme non-regression cote `no-restricted-globals` : rien ne fusionne non
		// plus pour lui d'un bloc a l'autre.
		expect(messages('stockage-nu-main')).toHaveLength(1)
	})

	it('le moteur Dexie reste vert — la regle ne mord pas sur la prose', () => {
		expect(messages('stockage-moteur-dexie')).toEqual([])
	})
})

describe('eslint — isolation des modules', () => {
	it('un import inter-features est refuse, en nommant les deux cotes', () => {
		expect(messages('isolation-croise')).toHaveLength(1)
		const message = messages('isolation-croise')[0] ?? ''
		expect(message).toMatch(/src\/features\/production\/faux\.ts/)
		expect(message).toMatch(/src\/features\/chronometre\/index/)
	})

	it('il est refuse en profondeur, en reexport et en import dynamique', () => {
		expect(messages('isolation-croise-profond')).toHaveLength(1)
		expect(messages('isolation-croise-profond')[0]).toMatch(
			/src\/features\/chronometre\/utils\/aide/,
		)
		expect(messages('isolation-croise-reexport')).toHaveLength(1)
		expect(messages('isolation-croise-reexport-total')).toHaveLength(1)
		expect(messages('isolation-croise-dynamique')).toHaveLength(1)
	})

	it('un import de type import(...) est refuse — un import de type est un import', () => {
		expect(messages('isolation-croise-type')).toHaveLength(1)
		expect(messages('isolation-croise-type')[0]).toMatch(/src\/features\/chronometre\/index/)
	})

	it('un import du dossier nu de la feature voisine est refuse aussi', () => {
		// `'../chronometre'` sans suite : le cas que rate un motif exigeant une
		// barre oblique apres le nom de la feature.
		expect(messages('isolation-croise-dossier-nu')).toHaveLength(1)
	})

	it('src/brain ne peut pas importer une feature', () => {
		expect(messages('isolation-coeur-vers-feature')).toHaveLength(1)
		expect(messages('isolation-coeur-vers-feature')[0]).toMatch(/agnostique des features/)
	})

	it('interne a la feature, vers brain, ou import nu : tout reste vert', () => {
		expect(messages('isolation-interne')).toEqual([])
		expect(messages('isolation-vers-brain')).toEqual([])
		expect(messages('isolation-import-nu')).toEqual([])
		expect(messages('isolation-coeur-interne')).toEqual([])
	})

	it('src/main.tsx cable le coeur et les features — c est son role', () => {
		expect(messages('isolation-racine-de-composition')).toEqual([])
	})
})

describe('eslint — Radix, point d audit unique (KR-016, CA-TEC-2)', () => {
	it('src/brain/components/DialogueConfirmation.tsx est le seul fichier exempte', () => {
		expect(messages('radix-dialogue')).toEqual([])
	})

	it('tout autre fichier qui importe Radix echoue, en nommant le point d audit', () => {
		for (const id of ['radix-brain-voisin', 'radix-homonyme-ailleurs', 'radix-main']) {
			expect(messages(id)).toHaveLength(1)
			expect(messages(id)[0]).toMatch(/KR-016/)
			expect(messages(id)[0]).toMatch(/DialogueConfirmation\.tsx/)
		}
	})

	it('la derogation porte sur un chemin, pas sur un nom de fichier', () => {
		// Même nom de base, autre dossier : refusé. Sans cette assertion, une
		// dérogation écrite en glob (`**/DialogueConfirmation.tsx`) passerait
		// pour un point d'audit alors qu'il suffirait d'en recopier le nom.
		expect(messages('radix-homonyme-ailleurs')).toHaveLength(1)
	})

	it('un sous-chemin du paquet et un autre primitif Radix sont refuses aussi', () => {
		// `@radix-ui/*` ne traverse pas la barre oblique : sans le motif `**`,
		// `@radix-ui/react-dialog/dist/…` passerait.
		expect(messages('radix-sous-chemin')).toHaveLength(1)
		expect(messages('radix-autre-primitif')).toHaveLength(1)
	})

	it('un paquet tiers dont le nom contient radix reste permis', () => {
		expect(messages('radix-faux-positif')).toEqual([])
	})

	it('la derogation Radix n eteint aucune des autres regles sur ce fichier', () => {
		// Non-régression du piège de la flat config (KR-004) : le bloc de
		// dérogation ne déclare QUE `no-restricted-imports`. S'il recopiait autre
		// chose — ou si quelqu'un y ajoutait un `no-restricted-syntax` partiel —
		// ces deux lignes rougiraient.
		expect(messages('radix-dialogue-horloge')).toHaveLength(1)
		expect(messages('radix-dialogue-horloge')[0]).toMatch(/KR-002/)
		expect(messages('radix-dialogue-couleur')).toHaveLength(1)
		expect(messages('radix-dialogue-couleur')[0]).toMatch(/CA-TEC-1/)
	})
})

describe('eslint — balayage des dossiers de src/features', () => {
	it('le balayage trouve au moins un dossier de feature', () => {
		// Sans cette assertion, les cas ci-dessous passeraient au vert sur une liste
		// vide — c'est-à-dire sans rien mesurer.
		expect(FEATURES.length).toBeGreaterThan(0)
	})

	for (const nom of FEATURES) {
		it(`${nom} — le stockage brut y est refuse`, () => {
			expect(messages(`balayage-stockage-${nom}`)).toHaveLength(1)
			expect(messages(`balayage-stockage-${nom}`)[0]).toMatch(/Stockage brut interdit/)
		})

		it(`${nom} — un import vers une feature voisine y est refuse`, () => {
			expect(messages(`balayage-isolation-${nom}`)).toHaveLength(1)
			expect(messages(`balayage-isolation-${nom}`)[0]).toMatch(
				/src\/features\/voisine-fictive\/index/,
			)
		})

		it(`${nom} — un import de Radix y est refuse`, () => {
			expect(messages(`balayage-radix-${nom}`)).toHaveLength(1)
			expect(messages(`balayage-radix-${nom}`)[0]).toMatch(/KR-016/)
		})
	}
})
