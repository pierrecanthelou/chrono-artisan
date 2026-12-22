#!/usr/bin/env bash
# PreToolUse(Bash|PowerShell) gate — porte de commit déterministe (docs/WORKFLOW.md) :
# avant tout `git commit`, `tsc --noEmit`, `eslint .` et `jest` doivent passer, sinon le
# commit est bloqué (exit 2 renvoie l'échec à Claude). Les commandes sans commit
# passent sans rien lancer.
#
# FAIL-CLOSED, délibérément : un outil manquant ne « saute » plus la porte. Une porte
# qui se saute elle-même produit son propre vert (le vert n'est alors qu'une absence
# de rouge) ; ici, l'incapacité à vérifier bloque le commit et le dit. Le coût d'un
# faux blocage est un `npm install` ; le coût d'un faux vert est un commit non vérifié.
# L'humain garde sa propre sortie : son terminal n'est pas soumis à ce hook.
#
# Limites assumées : la porte vérifie l'ARBRE DE TRAVAIL de $CLAUDE_PROJECT_DIR — pas
# l'index, ni un autre dépôt visé par `git -C`, ni le worktree d'un ouvrier d'essaim
# (l'intégrateur rejoue la porte sur la branche fusionnée). `npx --no` : un outil
# absent de node_modules échoue au lieu d'être téléchargé.
set -uo pipefail

input=$(cat)

# Garde bon marché : ce hook se déclenche sur CHAQUE appel Bash/PowerShell. Si le
# JSON ne contient même pas « git » suivi plus loin de « commit », aucun segment ne
# peut être un commit — on sort sans lancer de processus. Un faux positif (les deux
# mots dans une chaîne quelconque) ne coûte que l'analyse fine ci-dessous.
# Insensible à la casse : PowerShell résout `Git commit` comme `git commit`.
shopt -s nocasematch
case "$input" in
	*git*commit*) : ;;
	*) exit 0 ;;
esac
shopt -u nocasematch

ici=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
racine="${CLAUDE_PROJECT_DIR:-$ici/../..}"

if ! command -v node >/dev/null 2>&1; then
	echo "pre-commit gate: node introuvable — impossible d'analyser la commande ni de vérifier le code : commit bloqué (fail-closed)." >&2
	exit 2
fi

# L'analyse de la commande (Bash ou PowerShell : segments, préfixes, options
# globales de git) vit dans detecter-commit.mjs, testé par
# src/tests/porte-commit.garde.test.ts. Si elle échoue, on ne devine pas : bloqué.
# stdout seul est la réponse : un avertissement de node sur stderr ne doit jamais
# la déformer. Seuls `COMMIT` et `SKIP` sont des réponses ; tout le reste bloque.
erreurs=$(mktemp)
trap 'rm -f "$erreurs"' EXIT
if ! decision=$(printf '%s' "$input" | node "$ici/detecter-commit.mjs" 2>"$erreurs"); then
	echo "pre-commit gate: analyse de la commande impossible — commit bloqué (fail-closed)." >&2
	tail -5 "$erreurs" >&2
	exit 2
fi

case "$decision" in
	SKIP) exit 0 ;;
	COMMIT) : ;;
	*)
		echo "pre-commit gate: réponse inattendue du détecteur ($decision) — commit bloqué (fail-closed)." >&2
		exit 2
		;;
esac

cd "$racine" || {
	echo "pre-commit gate: racine du projet introuvable ($racine) — commit bloqué." >&2
	exit 2
}
command -v npx >/dev/null 2>&1 || {
	echo "pre-commit gate: npx introuvable — commit bloqué (fail-closed)." >&2
	exit 2
}
[ -d node_modules ] || {
	echo "pre-commit gate: node_modules absent — commit bloqué. Lance \`npm install\` puis recommence." >&2
	exit 2
}

# Dans l'ordre de la porte de docs/WORKFLOW.md (Prettier reste hors hook : il
# reformate, il ne juge pas ; `npm run format:check` le tient en CI).
if ! out=$(npx --no tsc --noEmit 2>&1); then
	echo "Commit blocked by pre-commit gate: tsc --noEmit failed." >&2
	printf '%s\n' "$out" | tail -20 >&2
	exit 2
fi

if ! out=$(npx --no eslint . 2>&1); then
	echo "Commit blocked by pre-commit gate: eslint failed." >&2
	printf '%s\n' "$out" | tail -30 >&2
	exit 2
fi

if ! out=$(npx --no jest 2>&1); then
	echo "Commit blocked by pre-commit gate: jest failed." >&2
	printf '%s\n' "$out" | tail -30 >&2
	exit 2
fi

exit 0
