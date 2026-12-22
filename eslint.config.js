import js from '@eslint/js'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

import couleurColorMix from './eslint-rules/couleur-color-mix.js'
import isolationModules from './eslint-rules/isolation-modules.js'
import { EXCEPTIONS_MAX_LIGNES, LIMITE_LIGNES } from './eslint-rules/registre-max-lines.js'

/**
 * Sept invariants du produit sont câblés ici plutôt que laissés à la revue.
 *
 * 1. CA-TEC-1 — aucune couleur littérale dans un `.ts`/`.tsx`. Les échelles de la
 *    § 9 du doc de critères vivent dans `src/styles/tokens/*.css` et nulle part
 *    ailleurs. Le pendant côté CSS est `src/styles/tokens/tokens.garde.test.ts`.
 *    Le cas `color-mix()` vit à part, en règle locale `local/couleur-color-mix` :
 *    voir sa docstring pour pourquoi un sélecteur regex n'y suffit pas.
 * 2. KR-002 — horloge ambiante. Une durée lue sur `Date.now()` n'est pas testable
 *    et l'invariant « un seul chronomètre à la fois » ne s'asserte plus.
 * 3. Stockage brut — `localStorage`/`sessionStorage` ne s'appellent nulle part : la
 *    persistance passe par `PersistenceService`, les clés par `persistenceKeys.ts`.
 * 4 et 5. Isolation des modules — pas d'import inter-features, pas d'import de
 *    `src/brain/` vers une feature (règle locale `local/isolation-modules`).
 * 6. KR-016 / CA-TEC-2 — Radix n'entre dans le produit que par
 *    `brain/components/DialogueConfirmation.tsx`, point d'audit unique
 *    (`no-restricted-imports`, dérogation d'un seul fichier plus bas).
 * 7. Taille de fichier — `max-lines` à 800 sur tout fichier livré de `src/` (docs/
 *    WORKFLOW.md § Architecture Principles : « 800 lines is wired »). Les tests en sont
 *    exclus (un test long est un dossier, pas un composant). Les fichiers déjà
 *    au-dessus à la pose sont figés à leur taille dans
 *    `eslint-rules/registre-max-lines.js` : ils ne grossissent plus, et le registre ne
 *    peut que rétrécir (`src/tests/max-lines.garde.test.ts`).
 *
 * **Piège de la flat config** : `no-restricted-syntax` ne se fusionne pas d'un bloc
 * de configuration à l'autre — le dernier bloc qui s'applique à un fichier
 * **remplace** la liste entière de sélecteurs au lieu de l'étendre. Un bloc ajouté
 * pour une seule des règles éteindrait donc les autres en silence. D'où les
 * constantes ci-dessous, recomposées explicitement dans chaque bloc qui touche à
 * cette règle. (`no-restricted-globals`, `local/isolation-modules` et
 * `local/couleur-color-mix`, eux, s'héritent normalement : ils n'ont pas à être
 * répétés.)
 */

const REGLES_COULEUR_LITTERALE = [
	{
		selector: 'Literal[value=/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
		message:
			'CA-TEC-1 — couleur hexadécimale littérale interdite hors de src/styles/tokens/*.css. Consomme le token via var(--color-…) dans un module CSS.',
	},
	{
		// Le premier caractère après la parenthèse doit être un chiffre : sinon la
		// règle mordrait sur une phrase qui *parle* de `rgba()` — un libellé de test,
		// un message d'erreur — au lieu d'une couleur écrite en dur. Les notations
		// modernes (oklch, oklab, lab, lch, hwb) partagent cette forme.
		selector: 'Literal[value=/^(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|hwb)\\(\\s*[\\d.]/]',
		message:
			'CA-TEC-1 — couleur littérale rgb()/hsl()/oklch() interdite hors de src/styles/tokens/*.css. Consomme le token via var(--color-…) dans un module CSS.',
	},
	// `color-mix()` n'est PAS ici : un sélecteur regex de `no-restricted-syntax` ne
	// peut pas masquer un `var(...)` imbriqué avant de juger, donc `color-mix(in
	// oklch, var(--a) 50%, var(--b))` (aucune couleur en dur) rougirait au même
	// titre qu'un vrai littéral. Portée en règle dédiée : `local/couleur-color-mix`
	// (comparaison entre projets — logique de masquage d’un projet antérieur),
	// câblée plus bas, hors de cette famille recomposée par bloc.
]

/**
 * Seul l'accès *ambiant* à l'horloge est interdit : `Date.now()`, `performance.now()`
 * et `new Date()`/`Date()` sans argument. `new Date(instant)` reste permis — c'est
 * une conversion pure d'un horodatage déjà injecté (`cleJour` en vit), pas une
 * lecture d'horloge, et elle est parfaitement déterministe en test. `jest.spyOn(Date,
 * 'now')` reste permis aussi : c'est une technique d'assertion, pas une lecture.
 */
const REGLES_HORLOGE_AMBIANTE = [
	{
		selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
		message:
			"KR-002 — `Date.now()` interdit ici. L'horloge est injectée (`maintenant: Horloge`), sans valeur par défaut : voir src/brain/utils/temps.ts. Seul src/main.tsx construit l'horloge réelle.",
	},
	{
		selector: "NewExpression[callee.name='Date'][arguments.length=0]",
		message:
			"KR-002 — `new Date()` sans argument lit l'horloge ambiante. Injecte `maintenant: Horloge` et convertis avec `new Date(instant)`. Seul src/main.tsx construit l'horloge réelle.",
	},
	{
		selector: "CallExpression[callee.name='Date'][arguments.length=0]",
		message:
			"KR-002 — `Date()` appelé sans `new` et sans argument lit l'horloge ambiante. Injecte `maintenant: Horloge`. Seul src/main.tsx construit l'horloge réelle.",
	},
	{
		selector: "CallExpression[callee.object.name='performance'][callee.property.name='now']",
		message:
			"KR-002 — `performance.now()` est une horloge ambiante de plus, et elle ne mesure même pas le même temps que le produit. Injecte `maintenant: Horloge`. Seul src/main.tsx construit l'horloge réelle.",
	},
]

const MESSAGE_STOCKAGE_BRUT =
	'Stockage brut interdit : la persistance passe par PersistenceService et les clés par src/brain/persistenceKeys.ts (une clé sensible y porte son marqueur /* SENSITIVE */). Seul src/brain/persistance/ parle au moteur de stockage.'

/**
 * La forme nue (`localStorage.setItem(…)`) se prend par `no-restricted-globals`, qui
 * ne voit que les identifiants globaux ; la forme qualifiée (`window.localStorage`,
 * `globalThis.sessionStorage`) lui échappe entièrement — d'où ce sélecteur.
 */
const REGLES_STOCKAGE_BRUT = [
	{
		selector:
			'MemberExpression[object.name=/^(window|globalThis|self)$/][property.name=/^(localStorage|sessionStorage)$/]',
		message: MESSAGE_STOCKAGE_BRUT,
	},
]

const GLOBALES_STOCKAGE_BRUT = [
	{ name: 'localStorage', message: MESSAGE_STOCKAGE_BRUT },
	{ name: 'sessionStorage', message: MESSAGE_STOCKAGE_BRUT },
]

/**
 * KR-016 / CA-TEC-2 — Radix Primitives n'est admis que pour le **comportement**
 * du dialogue de confirmation et du contrôle segmenté (docs/ROADMAP.md décision
 * 6, `docs/WORKFLOW.md` § Stack). Un paquet admis pour son comportement se
 * répand par capillarité dès qu'un second fichier l'importe « juste une fois » ;
 * ce sélecteur en fait un point d'audit unique plutôt qu'une intention.
 *
 * Trois motifs et non un : `@radix-ui` seul (paquet parapluie), `@radix-ui/*`
 * (les paquets primitifs), `@radix-ui/**` (leurs sous-chemins) — un `*` ne
 * traverse pas une barre oblique.
 *
 * Le bloc de dérogation plus bas ne déclare **que** `no-restricted-imports` :
 * comme `no-restricted-syntax` (KR-004), cette règle se **remplace** d'un bloc à
 * l'autre au lieu de se compléter, donc y recopier autre chose l'éteindrait.
 */
const IMPORTS_RESERVES = [
	{
		group: ['@radix-ui', '@radix-ui/*', '@radix-ui/**'],
		message:
			"KR-016 / CA-TEC-2 — Radix n'entre dans le produit que par src/brain/components/DialogueConfirmation.tsx, seul fichier exempté. Un second import romprait l'audit de la dépendance : consomme le contrat brain/ existant, ou fais arbitrer une nouvelle exception avant d'en ajouter une.",
	},
]

export default tseslint.config(
	{
		ignores: [
			'dist/**',
			'coverage/**',
			'reports/**',
			'.stryker-tmp/**',
			'stryker-tmp/**',
			'node_modules/**',
			// Bundle de handoff Claude Design : référence de rendu, jamais du code livré.
			'project/**',
			// Le service worker et les scripts servis tels quels ne passent pas par Vite.
			'public/**',
		],
	},

	js.configs.recommended,
	...tseslint.configs.recommended,

	// Fichiers de configuration en CommonJS (jest.config.cjs).
	{
		files: ['**/*.cjs'],
		languageOptions: {
			sourceType: 'commonjs',
			globals: { ...globals.node },
		},
	},

	// Fichiers d'outillage en ESM exécutés par Node. `eslint-rules/**/*.js` est
	// nommé explicitement : en flat config, le motif `*.js` ne traverse pas un `/`,
	// donc les règles locales n'hériteraient sinon d'aucun global Node. Même chose
	// pour les scripts de mesure et le détecteur de commit du hook.
	{
		files: ['*.js', '*.ts', 'eslint-rules/**/*.js', 'scripts/**/*.mjs', '.claude/hooks/*.mjs'],
		languageOptions: {
			globals: { ...globals.node },
		},
	},

	// Tout le code applicatif.
	{
		files: ['src/**/*.{ts,tsx}'],
		languageOptions: {
			ecmaVersion: 2020,
			globals: { ...globals.browser, ...globals.jest },
			parserOptions: {
				ecmaFeatures: { jsx: true },
			},
		},
		plugins: {
			react,
			'react-hooks': reactHooks,
			local: {
				rules: {
					'isolation-modules': isolationModules,
					'couleur-color-mix': couleurColorMix,
				},
			},
		},
		settings: {
			react: { version: 'detect' },
		},
		rules: {
			...react.configs.flat.recommended.rules,
			...reactHooks.configs.recommended.rules,
			// Le runtime JSX automatique rend l'import de React inutile.
			'react/react-in-jsx-scope': 'off',
			'react/prop-types': 'off',
			// Masquer une dépendance manquante masque un bug de closure obsolète.
			'react-hooks/exhaustive-deps': 'error',
			'no-var': 'error',
			'prefer-const': 'error',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
			],
			// Les trois familles de sélecteurs valent partout dans `src/` — un seul
			// bloc en dessous les recompose, et il en retire une seule.
			'no-restricted-syntax': [
				'error',
				...REGLES_COULEUR_LITTERALE,
				...REGLES_HORLOGE_AMBIANTE,
				...REGLES_STOCKAGE_BRUT,
			],
			'no-restricted-globals': ['error', ...GLOBALES_STOCKAGE_BRUT],
			'no-restricted-imports': ['error', { patterns: IMPORTS_RESERVES }],
			'local/isolation-modules': 'error',
			'local/couleur-color-mix': 'error',
		},
	},

	// Invariant 7 — taille de fichier. Lignes brutes (`wc -l`), blancs et
	// commentaires compris : c'est la mesure que les revues emploient déjà.
	{
		files: ['src/**/*.{ts,tsx}'],
		ignores: ['src/**/*.test.{ts,tsx}'],
		rules: {
			'max-lines': [
				'error',
				{ max: LIMITE_LIGNES, skipBlankLines: false, skipComments: false },
			],
		},
	},
	// Exceptions figées à leur taille de pose : chaque fichier du registre garde son
	// propre plafond, jamais plus haut que mesuré. Un bloc par fichier, car
	// `max-lines` se remplace d'un bloc à l'autre comme les autres règles.
	...EXCEPTIONS_MAX_LIGNES.map(({ fichier, plafond }) => ({
		files: [fichier],
		rules: {
			'max-lines': ['error', { max: plafond, skipBlankLines: false, skipComments: false }],
		},
	})),

	// `CoquilleEcran` déclare `children` comme prop requise ; le lot nomme ce test
	// `.ts`, donc pas de JSX, et `React.createElement` ne peut alors transmettre les
	// enfants qu'en propriété — ce que le typage de React exige ici. Exception
	// syntaxique sur un seul fichier de test, aucune incidence sur le code livré.
	{
		files: ['src/brain/tests/Router.test.ts'],
		rules: {
			'react/no-children-prop': 'off',
		},
	},

	// Point d'audit unique de Radix (KR-016) — le seul fichier du dépôt qui a le
	// droit d'importer `@radix-ui/*`, et il n'en importe qu'un : le dialogue.
	// Ce bloc ne déclare QUE `no-restricted-imports` : la règle se remplace d'un
	// bloc à l'autre (même piège de flat config que `no-restricted-syntax`,
	// KR-004), donc y recopier une autre famille l'éteindrait ici en silence.
	// `no-restricted-syntax`, `no-restricted-globals` et `local/isolation-modules`
	// s'héritent du bloc `src/**` et restent donc pleinement actifs sur ce
	// fichier — c'est ce que vérifient les cas `radix-*` de
	// `src/brain/tests/eslint-rules.test.ts`.
	// Ce bloc éteint `no-restricted-imports` dans son ENTIER sur ce fichier, pas
	// seulement sa famille `@radix-ui` : sans conséquence tant qu'elle ne porte
	// que Radix, mais toute famille future ajoutée à cette règle (une autre
	// dépendance réservée à un point d'audit unique) devra être recomposée ici
	// explicitement, comme `no-restricted-syntax` l'est pour `src/main.tsx`.
	{
		files: ['src/brain/components/DialogueConfirmation.tsx'],
		rules: {
			'no-restricted-imports': 'off',
		},
	},

	// Racine de composition — le seul endroit du dépôt qui construit l'horloge
	// réelle, et le seul allègement de `no-restricted-syntax` du dépôt. Couleur et
	// stockage sont recopiés ici **exprès** : les omettre les éteindrait sur ce
	// fichier sans que rien ne le signale.
	{
		files: ['src/main.tsx'],
		rules: {
			'no-restricted-syntax': ['error', ...REGLES_COULEUR_LITTERALE, ...REGLES_STOCKAGE_BRUT],
		},
	},
)
