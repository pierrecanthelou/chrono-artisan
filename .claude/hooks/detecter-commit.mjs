// Décide si un appel d'outil (Bash OU PowerShell) invoque réellement `git commit`.
// Lit sur stdin le JSON que Claude Code passe au hook PreToolUse, écrit `COMMIT`
// ou `SKIP` sur stdout. Toute erreur (JSON illisible, `tool_input.command` absent ou
// non textuel) se traduit par une sortie non nulle : le hook appelant traite ce cas
// en fail-closed. Seuls `COMMIT` et `SKIP` sont des réponses ; le hook bloque le reste.
//
// Précis plutôt que large : chaque segment de commande est analysé par ses
// premiers jetons, après les préfixes inoffensifs (`cd x &&`, `VAR=1`, `sudo -u x`,
// `if ($?) {`, `& `). Les jetons respectent les guillemets (`git -C "a b" commit`).
// L'exécutable est lu sans son chemin (`/usr/bin/git`, `C:\…\git.exe`). Les options
// globales de git sont sautées (`git -C x -c k=v commit` est un commit). Un shell
// enveloppant (`bash -c "…"`, `pwsh -Command "…"`, `cmd /c …`, `Invoke-Expression`)
// voit son argument réanalysé. `echo "git commit"` ou `git log --grep commit` ne
// sont pas des commits : le mot doit être la sous-commande, pas un argument.
//
// Limite assumée : seul `commit` est intercepté. `git merge`, `revert`,
// `cherry-pick` et `am` créent aussi des commits sans passer par ici.
//
// Testé par `src/tests/porte-commit.garde.test.ts` — c'est pour cela qu'il vit
// hors du script shell : un analyseur enfoui dans un `python3 -c` ne se teste pas.

import { readFileSync } from 'node:fs'

/** Caractères séparateurs communs à Bash et PowerShell (chaînage, tubes, blocs, `&`). */
const SEPARATEURS = /[\r\n;|&(){}]/

/** Jetons qui précèdent légitimement la commande sans la changer. */
const PREFIXES = new Set([
	'sudo',
	'env',
	'command',
	'exec',
	'time',
	'nice',
	'nohup',
	'timeout',
	'xargs',
	'if',
	'then',
	'else',
	'elif',
	'do',
	'!',
	'-and',
	'-or',
	'-not',
])

/** Préfixes dont l'option suivante consomme un argument (`sudo -u x`, `nice -n 5`). */
const OPTIONS_PREFIXE_A_ARGUMENT = new Set(['-u', '-g', '-n', '-C'])

/** Shells et évaluateurs dont l'argument est lui-même une commande. */
const ENVELOPPES = new Set([
	'bash',
	'sh',
	'zsh',
	'dash',
	'pwsh',
	'powershell',
	'cmd',
	'eval',
	'iex',
	'invoke-expression',
])

/** Options globales de git qui consomment l'argument suivant. */
const OPTIONS_GIT_A_ARGUMENT = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace'])

function estAffectation(jeton) {
	return jeton.includes('=') && !jeton.startsWith('-') && !jeton.startsWith('$')
}

/** Jetons d'un segment, guillemets respectés puis retirés (`-c user.name="A B"` → un jeton). */
function jetonsDe(segment) {
	const bruts = segment.match(/(?:[^\s"']+|"[^"]*"?|'[^']*'?)+/g) ?? []
	return bruts.map((jeton) => jeton.replace(/["']/g, ''))
}

/** Nom de l'exécutable sans chemin ni extension, en minuscules. */
function nomExecutable(jeton) {
	const base = jeton.split(/[\\/]/).pop() ?? ''
	return base.toLowerCase().replace(/\.exe$/, '')
}

/**
 * Segments de commande, coupés sur les séparateurs HORS guillemets seulement, en une
 * passe : `& "C:\Program Files (x86)\…\git.exe" commit` reste un seul segment.
 */
function segmentsDe(texte) {
	const segments = []
	let courant = ''
	let guillemet = null
	for (const car of texte) {
		if (guillemet) {
			if (car === guillemet) guillemet = null
			courant += car
		} else if (car === '"' || car === "'") {
			guillemet = car
			courant += car
		} else if (SEPARATEURS.test(car)) {
			segments.push(courant)
			courant = ''
		} else courant += car
	}
	segments.push(courant)
	return segments
}

/** Lectures possibles du texte : brut, continuations Bash (`\`⏎), continuations PowerShell (`` ` ``⏎). */
function lectures(commande) {
	return [commande, commande.replace(/\\\r?\n/g, ' '), commande.replace(/`\r?\n/g, ' ')]
}

/**
 * COMMIT si UNE lecture conclut au commit. La règle de continuation dépend du shell,
 * et la deviner à tort crée un faux négatif (`cd C:\x\`⏎`git commit` sous PowerShell) :
 * on les essaie toutes. Le prix est un faux positif, qui ne coûte qu'un passage de porte.
 */
function estUnCommit(commande) {
	return lectures(commande).some(estUnCommitLu)
}

/**
 * Une enveloppe committe si UN suffixe de ses arguments est un commit. Ce suffixe
 * englobe le jeton après `-c`/`-Command`/`/c`, les options combinées (`bash -lc`,
 * `-NoProfile`) et une commande non citée (`powershell git -c k=v commit`) : choisir
 * une seule règle en a toujours oublié une. Union : seulement des faux positifs.
 */
function enveloppeCommitte(jetons, i) {
	const reste = jetons.slice(i + 1)
	return reste.some((_, k) => estUnCommit(reste.slice(k).join(' ')))
}

function estUnCommitLu(texte) {
	// Découpage naïf en plus : une apostrophe isolée (`echo l'eau; git commit`) ouvrirait
	// sinon un guillemet jamais fermé qui avalerait le commit.
	for (const segment of [...segmentsDe(texte), ...texte.split(SEPARATEURS)]) {
		const jetons = jetonsDe(segment.trim())
		let i = 0
		let prefixe = null
		while (i < jetons.length) {
			if (PREFIXES.has(jetons[i]) || estAffectation(jetons[i])) {
				prefixe = PREFIXES.has(jetons[i]) ? jetons[i] : null
				i += 1
			} else if (prefixe && jetons[i].startsWith('-')) {
				i += OPTIONS_PREFIXE_A_ARGUMENT.has(jetons[i]) ? 2 : 1
			} else if (prefixe === 'timeout' && /^\d/.test(jetons[i])) {
				i += 1
			} else break
		}
		const executable = nomExecutable(jetons[i] ?? '')
		if (ENVELOPPES.has(executable)) {
			if (enveloppeCommitte(jetons, i)) return true
			continue
		}
		if (executable !== 'git') continue
		i += 1
		while (i < jetons.length && jetons[i].startsWith('-')) {
			i += OPTIONS_GIT_A_ARGUMENT.has(jetons[i]) ? 2 : 1
		}
		if (jetons[i] === 'commit') return true
	}
	return false
}

function decider(entreeJson) {
	const entree = JSON.parse(entreeJson)
	const commande = entree?.tool_input?.command
	// Un schéma d'outil qui dériverait (champ renommé, objet) ne doit pas valoir SKIP.
	if (typeof commande !== 'string') {
		throw new Error('tool_input.command absent ou non textuel : forme inattendue')
	}
	return estUnCommit(commande) ? 'COMMIT' : 'SKIP'
}

// Toujours exécuté en programme : le hook et le test l'appellent par `node`, stdin
// portant le JSON de l'appel d'outil.
process.stdout.write(decider(readFileSync(0, 'utf8')))
