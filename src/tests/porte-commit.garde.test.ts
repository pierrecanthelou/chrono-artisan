import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * LA PORTE DE COMMIT SE PROUVE, ELLE NE SE DÉCRIT PAS.
 *
 * Le hook `.claude/hooks/pre-commit-gate.sh` est la seule chose qui rende la règle
 * « tsc + eslint + jest avant tout commit » déterministe. Trois trous y ont existé
 * sans qu'aucun test rougisse : un commit lancé par l'outil PowerShell passait à
 * côté (matcher `Bash` seul), un `python3` absent laissait passer en silence, et
 * `node_modules` absent faisait « skip » — une porte qui produit son propre vert.
 *
 * Ce test exécute réellement le détecteur (Node) et le hook (bash) sur des entrées
 * simulées de Claude Code. Il ne rejoue PAS la porte complète sur un vrai commit :
 * jest dans jest serait une boucle. Le cas « commit réel » s'arrête sur le premier
 * garde-fou (racine sans node_modules) et doit sortir en 2, pas en 0.
 */

const RACINE = path.resolve(__dirname, '..', '..')
const DETECTEUR = path.join(RACINE, '.claude', 'hooks', 'detecter-commit.mjs')
const HOOK = path.join(RACINE, '.claude', 'hooks', 'pre-commit-gate.sh')
const SETTINGS = path.join(RACINE, '.claude', 'settings.json')

type CrochetCommande = {
	command?: string
	onFailure?: string
	async?: boolean
	asyncRewake?: boolean
}

function entree(outil: 'Bash' | 'PowerShell', commande: string): string {
	return JSON.stringify({ tool_name: outil, tool_input: { command: commande } })
}

function decision(outil: 'Bash' | 'PowerShell', commande: string): string {
	return execFileSync(process.execPath, [DETECTEUR], {
		input: entree(outil, commande),
		encoding: 'utf8',
	}).trim()
}

const COMMITS: readonly [('Bash' | 'PowerShell')[], string][] = [
	[['Bash', 'PowerShell'], 'git commit -m "x"'],
	[['Bash'], 'cd src && git commit -am ok'],
	[['Bash'], 'npx jest; git commit -m "x"'],
	[['Bash'], 'FOO=1 git commit'],
	[['Bash'], 'git -C /tmp -c user.name=x commit'],
	[['PowerShell'], 'git add .; if ($?) { git commit -m "x" }'],
	[['PowerShell'], '& git commit -m "x"'],
	[['PowerShell'], "git commit -m @'\nTitre\n\nCorps\n'@"],
	[['PowerShell'], 'git.exe commit -m "x"'],
	[['Bash'], 'git commit -m "$(cat <<\'EOF\'\nTitre\n\nCorps\nEOF\n)"'],
	[['Bash', 'PowerShell'], 'git -C "dossier avec espace" commit -m x'],
	[['Bash', 'PowerShell'], 'git -c user.name="A B" commit -m x'],
	[['Bash', 'PowerShell'], 'git "commit" -m x'],
	[['Bash'], '/usr/bin/git commit -m x'],
	[['PowerShell'], '& "C:\\Program Files\\Git\\cmd\\git.exe" commit -m x'],
	[['PowerShell'], 'Git commit -m x'],
	[['Bash'], 'bash -c "git commit -m x"'],
	[['Bash'], "sh -c 'cd src && git commit -m x'"],
	[['PowerShell'], 'pwsh -Command "git commit -m x"'],
	[['PowerShell'], 'cmd /c git commit -m x'],
	[['PowerShell'], 'Invoke-Expression "git commit -m x"'],
	[['Bash'], 'npx jest & git commit -m x'],
	[['Bash'], 'env -i git commit -m x'],
	[['Bash'], 'sudo -u moi git commit -m x'],
	[['Bash'], 'git \\\ncommit -m x'],
	[['PowerShell'], 'cd C:\\x\\\ngit commit -m x'],
	[['Bash'], 'x=`git rev-parse HEAD`\ngit commit -m x'],
	[['PowerShell'], 'git `\ncommit -m x'],
	[['PowerShell'], '& "C:\\Program Files (x86)\\Git\\cmd\\git.exe" commit -m x'],
	[['Bash', 'PowerShell'], 'git -C "x (2)" commit -m x'],
	[['PowerShell'], 'powershell -ExecutionPolicy Bypass -Command "git commit -m x"'],
	[['Bash'], 'bash -c "/usr/bin/git commit -m x"'],
	[['Bash'], 'eval "git commit -m x"'],
	[['Bash'], 'nohup git commit -m x'],
	[['Bash'], 'timeout 60 git commit -m x'],
	[['Bash'], "echo l'eau; git commit -m x"],
	[['Bash'], 'bash -lc "git commit -m x"'],
	[['PowerShell'], 'powershell -NoProfile "git commit -m x"'],
	[['PowerShell'], 'powershell -NoProfile git -c user.name=x commit -m x'],
]

const NON_COMMITS: readonly string[] = [
	'git status',
	'git log --grep commit',
	'echo "git commit"',
	'npx jest',
	'git diff --staged',
	'git commit-tree HEAD^{tree}',
	'bash -c "git status"',
	'git log --oneline 2>&1',
	'',
]

describe('detecter-commit — reconnait un git commit, Bash comme PowerShell', () => {
	for (const [outils, commande] of COMMITS) {
		for (const outil of outils) {
			it(`COMMIT (${outil}) : ${JSON.stringify(commande).slice(0, 60)}`, () => {
				expect(decision(outil, commande)).toBe('COMMIT')
			})
		}
	}

	for (const commande of NON_COMMITS) {
		it(`SKIP : ${JSON.stringify(commande)}`, () => {
			expect(decision('Bash', commande)).toBe('SKIP')
			expect(decision('PowerShell', commande)).toBe('SKIP')
		})
	}

	it('echoue bruyamment sur une entree illisible plutot que de repondre SKIP', () => {
		const resultat = spawnSync(process.execPath, [DETECTEUR], {
			input: 'pas du json',
			encoding: 'utf8',
		})
		expect(resultat.status).not.toBe(0)
		expect(resultat.stdout).not.toContain('SKIP')
	})

	it('echoue plutot que de repondre SKIP quand tool_input.command nest pas une chaine', () => {
		for (const tool_input of [{}, { command: ['git', 'commit'] }, { cmd: 'git commit' }]) {
			const resultat = spawnSync(process.execPath, [DETECTEUR], {
				input: JSON.stringify({ tool_name: 'PowerShell', tool_input }),
				encoding: 'utf8',
			})
			expect(resultat.status).not.toBe(0)
			expect(resultat.stdout).not.toContain('SKIP')
		}
	})
})

describe('settings.json — le hook est branche sur les deux outils qui peuvent committer', () => {
	const settings = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) as {
		hooks?: { PreToolUse?: { matcher?: string; hooks?: CrochetCommande[] }[] }
	}
	const entrees = settings.hooks?.PreToolUse ?? []
	const estLaPorte = (h: CrochetCommande) => (h.command ?? '').includes('pre-commit-gate.sh')
	const porte = entrees.find((e) => (e.hooks ?? []).some(estLaPorte))
	const crochet = porte?.hooks?.find(estLaPorte)

	it('declare la porte en PreToolUse', () => {
		expect(porte).toBeDefined()
	})

	it('couvre Bash ET PowerShell : un commit PowerShell ne contourne pas la porte', () => {
		const matcher = new RegExp(`^(?:${porte?.matcher ?? ''})$`)
		expect(matcher.test('Bash')).toBe(true)
		expect(matcher.test('PowerShell')).toBe(true)
	})

	/**
	 * Le fail-closed du script ne couvre pas ce qui se passe AUTOUR de lui. Sur
	 * PreToolUse, un hook qui dépasse son délai, ne démarre pas ou sort avec un code
	 * autre que 0/2 laisse passer l'appel (code.claude.com/docs/en/hooks, « don't count
	 * on a stalled hook to act as a gate »). `onFailure: "block"` (Claude Code
	 * ≥ 2.1.295) fait de tout échec un blocage ; `async` l'annulerait.
	 */
	it('bloque aussi quand le hook lui-meme echoue ou expire (onFailure block, pas async)', () => {
		expect(crochet?.onFailure).toBe('block')
		expect(crochet?.async).toBeUndefined()
		expect(crochet?.asyncRewake).toBeUndefined()
	})
})

describe('pre-commit-gate.sh — fail-closed, et la porte lance bien les trois outils', () => {
	const script = fs.readFileSync(HOOK, 'utf8')

	it('ne contient plus aucun « skip » : un outil manquant bloque au lieu de laisser passer', () => {
		expect(script).not.toMatch(/skipping|self-skips/i)
	})

	/**
	 * Exécution réelle du hook. `bash` est celui que Claude Code emploie pour le
	 * hook ; s'il manque ici, le hook ne tourne pas non plus — le test rougit, il ne
	 * se saute pas.
	 */
	function lancerHook(json: string, racineProjet: string, env: NodeJS.ProcessEnv = {}) {
		return spawnSync('bash', [HOOK], {
			input: json,
			encoding: 'utf8',
			env: { ...process.env, CLAUDE_PROJECT_DIR: racineProjet, ...env },
		})
	}

	it('ne laisse pas une majuscule contourner la garde rapide (PowerShell : Git commit)', () => {
		const racineVide = fs.mkdtempSync(path.join(os.tmpdir(), 'porte-casse-'))
		try {
			const resultat = lancerHook(entree('PowerShell', 'Git commit -m x'), racineVide)
			expect(resultat.status).toBe(2)
			expect(resultat.stderr).toMatch(/node_modules absent/)
		} finally {
			fs.rmSync(racineVide, { recursive: true, force: true })
		}
	})

	it('laisse passer sans rien lancer une commande qui ne committe pas', () => {
		const resultat = lancerHook(entree('Bash', 'git status'), RACINE)
		expect(resultat.status).toBe(0)
		expect(resultat.stderr).toBe('')
	})

	it('bloque (exit 2) un commit quand node_modules manque, au lieu de le laisser passer', () => {
		const racineVide = fs.mkdtempSync(path.join(os.tmpdir(), 'porte-commit-'))
		try {
			for (const outil of ['Bash', 'PowerShell'] as const) {
				const resultat = lancerHook(entree(outil, 'git commit -m "x"'), racineVide)
				expect(resultat.status).toBe(2)
				expect(resultat.stderr).toMatch(/node_modules absent/)
			}
		} finally {
			fs.rmSync(racineVide, { recursive: true, force: true })
		}
	})

	/**
	 * Porte réelle, sans jest dans jest : une racine factice porte un `node_modules/`
	 * vide, et un faux `npx` placé en tête du PATH journalise ses arguments puis
	 * échoue si son outil est nommé par ECHEC_OUTIL. On prouve ainsi l'ordre EXÉCUTÉ
	 * (pas l'ordre écrit : une ligne commentée laisserait un test textuel au vert) et
	 * l'exit 2 de chaque outil.
	 */
	function racineFactice() {
		const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'porte-reelle-'))
		fs.mkdirSync(path.join(racine, 'node_modules'))
		const bin = path.join(racine, 'bin')
		fs.mkdirSync(bin)
		const journal = path.join(racine, 'journal.txt')
		fs.writeFileSync(
			path.join(bin, 'npx'),
			'#!/usr/bin/env bash\necho "$*" >> "$JOURNAL_NPX"\n[ "$2" = "${ECHEC_OUTIL:-}" ] && exit 1\nexit 0\n',
			{ mode: 0o755 },
		)
		const env = {
			PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}`,
			JOURNAL_NPX: journal,
		}
		const lireJournal = () =>
			fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8').trim().split(/\r?\n/) : []
		return { racine, env, lireJournal }
	}

	it('lance reellement tsc, eslint puis jest, sans telechargement (npx --no)', () => {
		const { racine, env, lireJournal } = racineFactice()
		try {
			const resultat = lancerHook(entree('Bash', 'git commit -m "x"'), racine, env)
			expect(resultat.status).toBe(0)
			expect(lireJournal()).toEqual(['--no tsc --noEmit', '--no eslint .', '--no jest'])
		} finally {
			fs.rmSync(racine, { recursive: true, force: true })
		}
	})

	for (const [outil, attendu] of [
		['tsc', ['--no tsc --noEmit']],
		['eslint', ['--no tsc --noEmit', '--no eslint .']],
		['jest', ['--no tsc --noEmit', '--no eslint .', '--no jest']],
	] as const) {
		it(`bloque (exit 2) quand ${outil} echoue, et ne lance rien apres`, () => {
			const { racine, env, lireJournal } = racineFactice()
			try {
				const resultat = lancerHook(entree('PowerShell', 'git commit -m "x"'), racine, {
					...env,
					ECHEC_OUTIL: outil,
				})
				expect(resultat.status).toBe(2)
				expect(lireJournal()).toEqual(attendu)
			} finally {
				fs.rmSync(racine, { recursive: true, force: true })
			}
		})
	}

	it('verifie quand meme si node ecrit un avertissement sur stderr', () => {
		const { racine, env, lireJournal } = racineFactice()
		const bavard = path.join(racine, 'bavard.cjs')
		fs.writeFileSync(bavard, "process.stderr.write('(node) Warning: bruit\\n')\n")
		try {
			const resultat = lancerHook(entree('Bash', 'git commit -m "x"'), racine, {
				...env,
				NODE_OPTIONS: `--require ${JSON.stringify(bavard)}`,
			})
			expect(resultat.status).toBe(0)
			expect(lireJournal()).toHaveLength(3)
		} finally {
			fs.rmSync(racine, { recursive: true, force: true })
		}
	})
})
