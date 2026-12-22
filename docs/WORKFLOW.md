# Claude Code Config — chrono-artisan

CRITICAL: the commit gate is **enforced deterministically** by a `PreToolUse` hook on Bash **and** PowerShell (`.claude/hooks/pre-commit-gate.sh`, wired in `.claude/settings.json`) — it blocks `git [global options] commit` until `tsc --noEmit`, `eslint .` and `jest` pass, and it is **fail-closed**: a missing tool, a crash or a timeout blocks (`onFailure: "block"`). Proven by `src/tests/porte-commit.garde.test.ts`; replayed in CI (`.github/workflows/ci.yml`). Do not treat the gate as optional or try to work around it.

**Commit/review flow (binding):** write code → **`tech-lead` agent PR** review (re-review until `APPROVE`) → **user review** → **commit to `main`**. The user reviews the still-uncommitted slice and must approve before anything is committed; commit directly to `main` (no feature branch). Your remaining responsibilities: keep the gate green, present the slice as step 7 says, and commit only after the user approves. See **Build Steps → The per-feature unit** for the full sequence.

**Review scope is by file type:** if the change touches **only `.md`** files (docs), skip both the tech-lead PR and user review — just commit it directly to `main` once green. If the change touches **any `.ts`/`.tsx`** file (code), apply the full flow above (tech-lead PR → user review → commit), even when the diff also includes `.md` files.

## Stack: React

Default to React with **TypeScript**. All source files use `.ts`/`.tsx`. Explicit types on public interfaces and hook return values; infer elsewhere.

- **HTML**: semantic elements, no divitis; ARIA only where native semantics fall short. **PWA oriented** — the product ships installable, not through an app store.
- **JS/JSX**: ES2020+, React 18+, hooks only. `async/await`, optional chaining, nullish coalescing.
- **Build**: Vite, no other unless asked.
- **No unnecessary dependencies**: prefer React built-ins and native browser APIs before a library. **Exactly two exceptions**, arbitrated 2026-08-06 against § 12 du doc de critères, et pas une de plus sans arbitrage écrit :
  - **Dexie / IndexedDB** is the storage engine — `localStorage` is synchronous and capped. It sits **behind `PersistenceService`**, whose interface is therefore **asynchronous**: `get` / `set` / `remove` / `keys` all return promises, in the code as in the test mocks. No feature ever sees Dexie.
  - **Radix Primitives** is admitted for the **confirmation dialog and the segmented control only** — for their focus trap, keyboard escape and ARIA roles, which § 10 requires. Imported for behaviour, never for style: no stylesheet, no theme, no font from a dependency (CA-TEC-2).
  - **Tailwind is not adopted.** The § 9 scales live in `src/styles/tokens/*.css` + CSS modules, which is what CA-TEC-1 measures here.
- **Tests**: Jest + React Testing Library, coverage > 80 % overall; Playwright for E2E.
- **Linter/Beautifier**: ESLint (`eslint-plugin-react`, `eslint-plugin-react-hooks`) + Prettier.

## Code Style

- Tabs for indentation; single quotes in JS/JSX; no trailing semicolons.
- Components are functions, never classes; one per file, name matching the file (PascalCase).
- Keep components small: extract logic into custom hooks, pure helpers into `utils/`.
- Props: destructure in the function signature. No prop spreading on DOM elements.
- Events: handler names prefixed with `handle` (e.g., `handleSubmit`). Prop names prefixed with `on` (e.g., `onSubmit`).
- No `useEffect` for derived state — compute it inline or with `useMemo`. Legitimate uses: subscriptions, imperative DOM/third-party APIs, syncing with external systems.

## File Organization

```
...                         # config files (vite.config.js, .eslintrc.cjs, .prettierrc, package.json, ...)
docs/journaux/bug_history.json # bugs surfaced during a feature's quality loop (review/test) or after merge, with mitigation
docs/journaux/features_history.json # what was built and how, to inform future work
code-knowledge.json         # cross-feature known risks (KR-NNN), aggregated from every specification.json
docs/                       # WORKFLOW.md (this file) + the product docs
project/                    # the Claude Design handoff bundle — design references, never shipped
src/
    index.html              # Vite entry HTML
    style.css               # global CSS (reset, custom properties, typography)
    main.tsx                # React root: mounts App, wires brain + features
    brain/                  # Core engine: drives navigation (routing), cross-feature communication,
                            # and service wiring. Implements Event Bus, Service Locator, Router,
                            # and DI via React Context. Feature-agnostic — never imports from features/.
    features/               # Independent feature modules. Each owns its components, hooks,
                            # utils, and tests. Communicates with other features only via brain/.
dist/                       # Vite build output (gitignored)
```

Each feature folder:

```
features/[feature_name]/
    specification.json      # plan + implementation record (see schema below)
    index.ts                # public API — only export what other features may need via brain
    components/
    hooks/
    utils/
    tests/
```

## Architecture Principles

Apply SOLID principles and the usual patterns — Observer / Event Bus, Service Locator, Factory, Strategy, Facade. Always propose a plan before implementing. Those are generic; what binds **here** is below.

`brain/` is the core engine of the application. It drives navigation (routing) and exposes contracts that features consume. It must never import from `features/`.

Features are isolated: a feature must not import directly from another feature. Cross-feature communication goes through `brain/` only.

**`brain/utils/` for cross-feature utilities:** Any utility function used by more than one feature belongs in `brain/utils/`, never in a feature's own `utils/`. Importing from a sibling feature's `utils/` is a cross-feature violation.

**`brain/components/` for cross-feature presentational primitives:** Any presentational component consumed by more than one feature belongs in `brain/components/`. A component living in a feature but imported by others is a cross-feature violation — move it to `brain/components/` and re-export from `brain/components/index.ts`.

**Sensitive credentials in storage:** Any storage key holding a user credential, token, or sensitive value (the sync code, API keys) must be registered in `brain/persistenceKeys.ts` with a `/* SENSITIVE */` marker. This creates a single auditable location for all credential storage on this local-first PWA.

**Component size limits:** A component or hook file over 400 lines is a split signal — extract subcomponents or hooks. **800 lines is wired**: `max-lines` in `eslint.config.js` (invariant 7) on every shipped `src/` file, tests excluded; files already above are frozen at their size in `eslint-rules/registre-max-lines.js`, a registry that can only shrink (`src/tests/max-lines.garde.test.ts`).

**When refactoring**, identify bad smells first (dead code, long functions, feature envy, shotgun surgery, duplicated logic, primitive obsession), then propose a refactoring plan before touching code. Common techniques: Extract Function/Method, Move Function, Replace Conditional with Polymorphism, Introduce Parameter Object, Replace Magic Number with Symbolic Constant.

## Dangerous Actions

A **dangerous action** is any user-triggered operation that is destructive (deletes or permanently removes data), irreversible or hard to reverse (no undo available), or high-consequence (wipes a configuration, or causes data to diverge from the cloud backup).

**Rule**: every dangerous action must be guarded by a confirmation dialog before executing. The dialog must:

- Name the action clearly in the title.
- Describe what will happen (and what will _not_ happen, e.g. « la sauvegarde en ligne n'est pas touchée »).
- Offer a labelled cancel path (« Annuler »).
- Use the destructive colour on the confirm button.

The product spec makes this stricter than usual: **delete, finish, archive and edit all go through the same confirmation pattern, on every screen.** Non-dangerous (no dialog needed): navigation, toggling UI state, saving content, read-only operations.

## Testing Patterns

### Mock PersistenceService

Every test mock of `PersistenceService` must include `keys`:

```ts
const persistence = {
 get: jest.fn(async (k: string) => store[k] ?? null),
 set: jest.fn(async (k: string, v: unknown) => {
  store[k] = v
 }),
 remove: jest.fn(async (_k: string) => {}),
 keys: jest.fn(async (_prefix: string) => [] as string[]),
}
```

The interface is async because Dexie is (see § Stack). A mock that returns a bare value passes the type-check by structural luck and then diverges from production the day a caller `await`s it — keep every stub `async`.

When adding a new method to `PersistenceService`, immediately scan all test mocks and add the stub.

### Time and timers in tests

The domain is a stopwatch: **never let a test depend on the real clock.** Every duration assertion runs on injected time (`jest.useFakeTimers()` + an explicit `now()` provider passed into the service), never on `Date.now()` read inside the unit under test. A test that waits is a test that flakes. The same rule makes the "one timer at a time" invariant testable at all: pausing one timer and starting another is an assertion on two intervals, not on elapsed wall-clock.

### Coverage Exclusions

Add to `coveragePathIgnorePatterns` in jest config — do not write artificial tests for barrel `index.ts` re-export files (no logic to test).

### RTL Query Safety

When multiple elements can render the same text (e.g. a date shown on two entries), use `getAllByText(...).length > 0` instead of `getByText` to avoid `getMultipleElementsFoundError`.

Avoid apostrophes in `describe`/`it` label strings — they terminate JS template literals in some configurations. Use ASCII-safe labels.

### Score de mutation — hors porte de commit

Le score de mutation (Stryker) mesure **l'arithmétique métier** : rentabilité, agrégation de temps, bornes de période. Il ne fait **pas** partie de la porte de commit (`tsc`, `eslint`, `jest`). On lance le score **en fin d'itération**, dès qu'une itération a touché l'un des fichiers du périmètre muté.

**Périmètre muté** : les fichiers de **calcul** de `src/brain/` — le rapport unitaire (`prix_unitaire ÷ (temps_fabrication ÷ quantité)`), la comparaison au SMIC de référence, la somme des temps par catégorie et par période, les bornes de journée / semaine / mois. **Exclus** : les types, les registres de données pures, les barils `index`, tout `src/features/**`, tout composant React.

**Liste : `stryker.config.json`, `mutate`** (posée par `/outillage` le 2026-08-07 sur un fichier, 18 le 2026-10-17). Chaque itération qui ajoute un fichier de calcul l'ajoute à `mutate` et remesure — la liste grossit, elle ne se redécide pas ailleurs. **Tenu par `src/tests/mutation.garde.test.ts`** : périmètre plancher, `break` plancher, fichiers existants, `tempDirName`/`cleanTempDir`.

Un test vert sur une arithmétique fausse est le défaut le plus cher de ce produit : toute la promesse tient à un seul nombre — « est-ce que cet objet est rentable, oui ou non » — et un faux vert sur ce nombre-là fait prendre une décision de métier à l'envers. Aucun autre instrument ne le voit : un test qui vérifie « la fiche affiche un montant » passe au vert sur un calcul faux.

**Cliquet du seuil** — `thresholds.break` ne descend jamais.

- La première valeur se pose **sur une mesure**, jamais sur un chiffre rond : `floor(score mesuré / 5) × 5`.
- Toute itération qui touche un fichier du périmètre relève `break` de **+5**, plafond **90**. Jamais desserré.
- Au-delà du plafond, tout survivant restant doit porter un `// Stryker disable next-line <Mutator>: <justification>`. Un survivant non annoté est un défaut de revue, pas un défaut de seuil.

**Garde-fou par fichier** : recopier les scores du reporter `clear-text` **et le nombre de mutants notés** dans la revue d'itération — sur un petit périmètre, un score à 100 % qui ne mesure plus que 3 mutants au lieu de 6 (test supprimé, lien de couverture perdu) ne le dit pas de lui-même. **Aucun fichier ne recule.** Un score global qui monte pendant qu'un fichier descend est un échec, pas un progrès. Pas de script maison pour ça : une abstraction à un seul appelant est une dette. Et le score varie de ±1 mutant d'un run à l'autre dès qu'un test dépend d'une source non injectée — **ne le lis pas à la décimale**, et lis le garde-fou « aucun fichier ne recule » à ±1 mutant près.

**`RuntimeError` : zéro toléré** sur les fichiers de calcul. Stryker les exclut du dénominateur : ils **rétrécissent la base en silence** et le score cesse d'être lisible tant qu'ils sont là. C'est une panne d'instrument, pas un résultat — on la répare, on ne la contourne pas.

**Registres de données : neutraliser par mutateur, jamais un fichier entier.** Un registre (le SMIC de référence par défaut, la palette de catégories, les états de la machine à états d'une séance, la liste des types de temps) ne produit que des mutants de littéraux : ils mesurent une densité de données, pas la qualité des tests. On les sort du dénominateur avec `// Stryker disable StringLiteral,ObjectLiteral,ArrayDeclaration: <motif>` + le `// Stryker restore` correspondant, posé **au plus près** — les `ArithmeticOperator` et `ConditionalExpression` du même fichier doivent continuer d'être générés, et un `restore` posé trop loin neutralise des valeurs de retour de fonction. La contrepartie est **obligatoire et livrée dans le même lot** : une **table dorée** (`src/brain/regles.golden.test.ts`) épingle valeur par valeur tout ce qui est neutralisé, et ce test-là tourne, lui, dans la porte de commit. Neutraliser sans épingler est un relâchement déguisé en durcissement. **Sa conception, ses anti-patrons et sa sonde de vérification obligatoire sont dans la skill `table-doree`** — à charger avant d'en écrire, d'en étendre ou d'en relire une ; ne les réinvente pas ici.

**Sens d'écriture d'une valeur métier : la spec consolidée → la table dorée → le code.** Cette règle est permanente et vaut pour **toute entrée ajoutée ou modifiée** dans un registre couvert par la table dorée. La valeur se lit dans `project/uploads/specifications-consolidees-app-artisan (1).md` (et les critères `CA-XXX-n` du document d'acceptance), qui font foi ; la revue d'itération **cite la section d'où vient la valeur**. Une valeur recopiée depuis le code — ou depuis le `received` qu'affiche un test rouge — rend la table verte et fausse : elle **fige le défaut au lieu de le verrouiller**, seul mode de panne que cet instrument ne peut pas voir, le vert étant ce qu'il produit. Valeur absente de la spec : on corrige la spec, jamais l'inverse.

> **Danger propre à ce dépôt** : les `.dc.html` de `project/` contiennent des **données factices** (`SESSIONS`, `SLOTS`, `VACS`, `REPORTS`, le générateur `bars()`) que la doc du bundle déclare explicitement non portables. Une valeur métier prise dans un prototype a l'air juste et ne l'est pas. Le prototype fait foi sur le **rendu**, jamais sur les **nombres**.

Deux réglages de `stryker.config.json` à ne jamais « corriger » — `tempDirName: "stryker-tmp"` **sans point** et `cleanTempDir: true` — sont tenus par `src/tests/mutation.garde.test.ts`, qui porte le pourquoi.

## Timer Safety in Hooks and Components

Every `setTimeout` (and `setInterval`) that calls `setState` or any other side-effect must be tracked in a `useRef` and cancelled in a `useEffect` cleanup. A timer that fires after unmount will attempt to update state on a dead component — React 18 silently drops it in dev but it is still a logic bug that can cause flicker, memory leaks, or double-firing in tests.

**This section carries more weight here than in most projects**: the product *is* a stopwatch. A leaked interval does not just waste a tick — it corrupts recorded work time, which is the data the user makes money decisions on.

**Rules:**

1. **Track every timer in a ref**: `const myTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)`
2. **Cancel before scheduling**: `if (myTimerRef.current) clearTimeout(myTimerRef.current)`
3. **Cancel on unmount** via a single `useEffect` that returns a cleanup:

   ```ts
   useEffect(() => {
    return () => {
     if (myTimerRef.current) clearTimeout(myTimerRef.current)
    }
   }, [])
   ```

4. **Chained timers** (inner `setTimeout` inside an outer one) count as separate timers. If the inner id overwrites the ref, the outer `useEffect` cleanup still cancels whichever is currently pending. Verify the chain produces no dangling id.
5. **`useEffect`-local timers**: if a `setTimeout` is created inside a `useEffect`, return `() => clearTimeout(id)` from that same effect instead of using a ref.
6. **Fire-and-forget timers that touch no state** (e.g. `scrollIntoView`) are low-risk but must still be cleaned when inside a `useEffect` — use the returned cleanup, not a separate ref.
7. **A running session timer is not UI state.** The elapsed time of record is computed from stored interval boundaries, never accumulated tick by tick in React state — a display that ticks is a *view* of that computation. A tab left in the background, a phone that sleeps, or a re-render must not change the recorded duration.

**Scan rule**: before committing any hook or component that contains `setTimeout` or `setInterval`, search the file for all of them and verify each one is either (a) tracked in a ref with a matching `useEffect` cleanup, or (b) returned directly from a `useEffect`. Untracked timers are bugs.

## Established UI Patterns

### Hover-reveal row actions

Les actions d'une ligne se révèlent au survol **en CSS seul**, jamais par un état `isHovered` : `.hover-action { opacity: 0 }` et `.row:hover .hover-action { opacity: 1 }`, dans le module CSS de la ligne, avec les tokens du design system. Sur cible tactile, prévoir l'équivalent permanent ou au balayage — c'est un produit mobile d'abord.

### Placeholder — atténué, disparaît au focus

`--color-ink-placeholder` + `opacity:1` au repos ; `:focus::placeholder{opacity:0}` — `:focus`, pas `:focus-visible` : la visibilité ne dépend pas de la modalité. Suppose un libellé hors du champ. Doc de critères § 14 point 9.

### Branche JSX commentée → sous-composant colocalisé

Une branche JSX qui a besoin d'un commentaire est un problème de nom : extrais-la en petit composant non exporté au-dessus de son appelant — dans son propre fichier dès que l'hôte franchit 400 lignes (KR-019). Voir `IconeSortie`/`ZoneDebutEnTete`/`ZoneTitre`/`ZoneFinEnTete` (`CoquilleEcran.tsx`, colocalisé, 225 l.) et `CarteSeanceActive`/`FormulaireCreation` (sortis d'`EcranAccueil.tsx`). Un ternaire simple sans commentaire n'en a pas besoin.

### Cross-feature UI action registration

When multiple independent modules need to contribute actions to the same UI surface (a toolbar, a context menu, a sheet), prefer a **registration context** in `brain/` over feature-specific callbacks:

```ts
// brain/SomeSelectionContext.tsx
registerAction(action: { id, label, icon, onTrigger }) => () => void  // returns unregister
actions: Action[]
```

- Context provided by the feature that owns the UI surface.
- Consumers call `registerAction` in a `useEffect`; the return value is the cleanup (stable-ref any callback closing over mutable state).
- The noop default keeps consumers safe when rendered outside the provider.

## What to Avoid

- Class components.
- `var` — use `const` by default, `let` when reassignment is needed.
- Inline styles except for truly dynamic values.
- `dangerouslySetInnerHTML` with untrusted data (XSS risk).
- Prop drilling beyond 2 levels — use Context or brain/ instead.
- Overly generic utilities or abstraction for one-time use.
- Direct cross-feature imports (bypasses brain/ contract).
- `// eslint-disable-next-line react-hooks/exhaustive-deps` — always fix the root cause; this comment masks stale-closure bugs.
- Raw `window.localStorage` calls in feature files — everything goes through `PersistenceService` / `persistenceKeys.ts`.
- Reading a business value out of a `.dc.html` prototype. The prototypes carry mock data by design.

## Accessibility Defaults

WCAG AA and the usual reflexes — keyboard on every control, meaningful `alt`, native form elements before custom ones, `aria-label`/`labelledby` on landmarks. What is **not** generic here: touch targets **≥ 44 px** are a spec requirement, not a preference.

## Performance Defaults

`React.memo` / `useMemo` / `useCallback` only on a measured problem or a stable reference a child needs — never preemptively. `React.lazy` + `Suspense` for routes and heavy components, `loading="lazy"` below the fold; Vite code-splits by route, keep route chunks focused.

## Versioning

`package.json` follows **0.MINOR.PATCH**:

- **PATCH = one feature iteration shipped**, in the order of the roadmap. Each iteration committed to `main` → PATCH +1.
- **MINOR = the app becomes usable end to end at a new depth.** The five milestones and what each one means are fixed in `docs/ROADMAP.md` § 3 — read them there, never re-decide them here.
- Advance features in the documented order (dependencies first); never two features in parallel.
- Bug fixes do not bump the version on their own — they fold into the feature/iteration that introduced them.

Apply the bump immediately after the slice is committed to `main`.

**Session-gate floor**: every session bumps at minimum PATCH +1. If `package.json` hasn't changed since last session, bump PATCH +1 in a `chore(release)` commit so every deployed build carries a distinct version.

## Code Knowledge

`code-knowledge.json` at the project root is the **single source of cross-feature known risks**, aggregated from every `specification.json`. **Read it in full before writing any code** and apply every relevant entry — never re-discover a known risk by trial and error. **After adding a `known_risk` to any spec**, append it there with the next sequential `id` (KR-NNN).

## Budget de contexte

Trois strates de lecture obligatoire, chacune avec son coût :

- **toujours chargé**, chaque session : `CLAUDE.md` + `docs/WORKFLOW.md` ;
- **lu en entier avant d'écrire du code** : `code-knowledge.json` ;
- **lu à l'ouverture d'une itération** : le `specification.json` de la feature, `docs/journaux/bug_history.json`, `docs/journaux/features_history.json`, `docs/ROADMAP.md` — relu par plusieurs rôles à chaque tour de raffinage, donc chargé plus souvent que les autres.

Charger par référence, pas tout, évite le contexte monolithique — KR dans la spec de sa feature, lecture du comité bornée à 3–6 fichiers. Ce dispositif n'a **aucun garde-fou automatique** : ces fichiers n'ont que des écrivains, jamais de compacteur, et le seul moment où l'un d'eux rétrécit est celui où quelqu'un décide de le faire. C'est le seul endroit du dispositif où la discipline peut se relâcher **sans bruit** — d'où un plafond chiffré plutôt qu'une intention.

**Mesure d'abord, plafond ensuite**, même doctrine que le score de mutation. Formule posée avant la mesure : `plafond = ceil(mesure ÷ 5 kio) × 5 kio`, plus **une marche de 5 kio** pour les seuls fichiers dont grossir est le fonctionnement normal (un journal append-only grossit par contrat ; le couple toujours chargé, non — sa croissance est un défaut). Mesure de pose (`wc -c`, 1 kio = 1024 o) :

| Fichier | Croissance | Mesuré | Plafond | Marge |
| --- | --- | ---: | ---: | ---: |
| `CLAUDE.md` + `docs/WORKFLOW.md` (couple) | **défaut**, 2026-08-13 | 51 194 o | **50 kio** (51 200) | ~6 o — plein |
| `docs/ROADMAP.md` | **défaut**, 2026-08-12 | 10 199 o | **10 kio** (10 240) | ~41 o |
| `code-knowledge.json` | normale, plafond serré (ne remonte pas) | 10 240 o | **10 kio** (10 240) | 0 o — plein |
| `docs/journaux/bug_history.json` | normale (marche incluse) | 8 372 o | **15 kio** (15 360) | ~6,8 kio |
| `docs/journaux/features_history.json` | normale | 10 177 o | **10 kio** (10 240) | ~63 o |
| `specification.json`, **par feature** | normale | 59 161 o (`cloture`) | **60 kio** (61 440) | ~2,2 kio |

**Le plafond ne monte jamais** — cliquet inversé de celui du score de mutation. Après une compaction il se **re-dérive vers le bas** ; il ne se desserre jamais pour ça. Le franchir ne bloque pas la livraison : il déclenche une compaction **dans le même lot que la doc** (Build Steps, étape 4). Reporter la compaction au lot suivant, c'est ne jamais la faire.

Relevé — pas de script maison, une abstraction à un seul appelant est une dette :

```
wc -c CLAUDE.md docs/WORKFLOW.md code-knowledge.json docs/journaux/bug_history.json docs/journaux/features_history.json src/features/*/specification.json
```

Compacter ne supprime jamais l'information, il la déplace où elle est lue au bon moment.

- **`code-knowledge.json`** — un KR dont l'invariant est **passé en règle ESLint** renvoie à la règle et à son message, il ne redécrit ni le risque ni la parade. Un invariant câblé est une ligne — le linter le rappellera mieux que le fichier.
- **`specification.json`** — boucle de mémoire de `raffinage-iteration` : une décision livrée se réduit à sa phrase d'arbitrage + le renvoi à `.claude/raffinage/<feature>-it<N>.revue.md`. La revue est le dossier, la spec en est l'index.
- **`docs/journaux/bug_history.json`, `docs/journaux/features_history.json`** — append-only : ils ne se compactent pas, ils **se scindent par temps** (`docs/journaux/bug_history.0.1.json`), seul le fichier courant en lecture obligatoire. Pas avant le plafond.
- **`CLAUDE.md` + `docs/WORKFLOW.md`** — une règle qui entre ici **en remplace une**, ou part dans la spec de sa feature / le prompt de l'agent qui l'applique. Transverse et stable, elle a sa place ; propre à une feature, jamais. Un invariant câblé s'y écrit **en une ligne qui nomme l'outil**, sans re-lister ce que l'outil vérifie.

## Bug Investigation

Before diagnosing any bug or answering "is this a bug?" questions:

1. Read `features/[feature]/specification.json` — check `acceptance_criteria`, `known_risks`, and `implementation.iterations_log` for intended behavior.
2. Read `docs/journaux/bug_history.json` — check for prior related bugs and their root causes.
3. Read `docs/journaux/features_history.json` — check lessons learned.
4. Cross-check the product spec (`project/uploads/specifications-consolidees-app-artisan (1).md`) and the `CA-XXX-n` acceptance criteria — they are authoritative over both the code and the prototypes.
5. Only then read the code.
6. When the bug is visual and the screen has a paired counterpart (a list view and its detail, a day view and its week view), immediately check the other one too — fields added to one are frequently missing from the other.

Do not form a hypothesis from the code alone before cross-referencing the spec. The spec is the source of truth for intended behavior.

**Visual bug fix checklist**: after writing the fix, verify it matches ALL visual properties of structurally similar rows in the same component — padding, radius, hover state, font. A fix that restores the missing element but breaks alignment is not complete.

## Build Steps — one feature iteration at a time

We build the app one feature at a time, in the order of the roadmap. Each feature is scoped with `/cadrer`, then each of its iterations goes `/raffiner` → `/essaim`. **Build exactly one iteration, then STOP** — never chain features in a single run.

### The per-feature unit (one PATCH bump, one stop)

1. **Read first.** The feature's `specification.json` (`acceptance_criteria`, `known_risks`, `implementation` log, iteration statuses), `code-knowledge.json` (in full), `docs/journaux/bug_history.json`, `docs/journaux/features_history.json`, and the relevant sibling specs. If the spec is inconsistent (e.g. iterations without acceptance criteria), propose a fix first. Before coding a **planned** iteration, read the current code — it may already be done; if so mark it `done` and move on (no bump).
2. **Build the slice** — the iteration as signed off by the raffinage committee. Minimal, no decoration. Brain contracts only; consider the whole architecture, side effects and risks.
3. **Gate**: Prettier → `tsc --noEmit` → ESLint → `jest`. (The pre-commit hook enforces tsc+eslint+jest; never bypass it.) Refactor → re-gate.
4. **Docs**: update `specification.json` (implementation log / iteration status), mirror new `known_risks` into `code-knowledge.json`, add a `CHANGELOG.md` line, update `README.md` (`docs/journaux/features_history.json`: step 8). Puis **relève le budget de contexte** (section « Budget de contexte » ci-dessus) : c'est ici que ces fichiers grossissent (`docs/journaux/features_history.json` : étape 8). Un fichier au-dessus de son plafond se compacte **dans ce lot-ci**, pas au suivant. Puis **répercute le statut** de la feature dans le roadmap (`k/n` itérations livrées) : la spec est la source, le roadmap la projection — jamais de saisie en second.
5. **Self review gate** (quick): `Severity | File:line | Principle/KR | Finding | Fix`. Fix ALL findings; log each to `docs/journaux/bug_history.json`. Re-run `tsc` + `jest`.

   **État dérivé — heuristique de revue ; il n'existe volontairement pas de règle ESLint pour ça.** L'AST voit une forme, pas une sémantique : le seul sélecteur plausible (« un `useEffect` dont le corps entier est un unique `setX(...)` ») se tromperait sur des motifs légitimes (`setMounted(true)`, reset au changement de route) — une règle qui se trompe là-dessus est désactivée dans le mois et emporte les autres avec elle. À chaque auto-revue touchant un composant ou un hook :

   1. Repérage : `rg -n -U --multiline-dotall "useEffect\(\(\) => \{[^}]{0,120}\bset[A-Z]\w*\(" src/`
   2. Pour chaque site remonté, **une** question : « la valeur posée par ce `setX` est-elle calculable à partir des props / de l'état déjà présents au rendu ? » Si oui → `useMemo` ou calcul en ligne, l'effet part.
   3. `react-hooks/exhaustive-deps` reste à `'error'`. Toute exception est un `overrides` ciblé sur **un seul fichier**, motivé en commentaire et tracé dans `docs/journaux/bug_history.json` ; `// eslint-disable-next-line react-hooks/exhaustive-deps` reste interdit.

   **Unions de littéraux — même nature, même remède, et le piège n'est pas où on le croit.** Le nombre de sites d'aiguillage n'est PAS le problème (`bornesPeriode` et `intitulePeriode` en ont deux, et une période de plus les fait rougir). Le problème est le site qui ne rougit PAS : `ControleSegmente` accepte une troisième variante sans erreur et la rend comme la première.

   1. Repérage : `rg -n "const \w+ = \w+ === '" src/ --glob '*.ts*'` (9 sites le 2026-08-31).
   2. Une question par site : « si une valeur entre demain dans cette union, ce fichier refuse-t-il de compiler ? » Non → `Record<Union, …>` ou `switch` sans `default`, **à retour excluant `undefined`** : TS2366 n'est émis que dans ce cas, et `ReactNode` admet `undefined` — la forme sans la garantie (mesuré le 2026-08-31). Annoter `ReactElement | null`, puis le prouver : variante bidon, `tsc` doit rougir.
   3. Un `default:` sur un tel `switch` annule la garantie **sans rien changer au rendu** : il ne s'écrit que sur une entrée qui n'est pas une union fermée.
6. **Tech-lead review (the PR) — BEFORE the user sees it.** Stage the slice (`git add -A`, do NOT commit) and invoke the `tech-lead` subagent on the **uncommitted** staged diff against `main` (`git diff --staged`). Fix every must-fix (critical/major) **and** every accepted minor finding, logging each to `docs/journaux/bug_history.json`; re-gate (`tsc` + `jest`) and re-review until the verdict is `APPROVE`. **The user never reviews a diff that still carries an open finding — the tech-lead PR is the pre-screen.**
7. **User review (the commit gate) — STOP.** Present the uncommitted slice in three blocks only: **En une ligne**, **Ce qu'il faut vérifier**, what follows approval. Verdict, criteria and files stay in the review, cited in one line — unless a finding is open or a criterion `NON VÉRIFIÉ`. **Wait for the user to review and approve.** Do not commit before the user approves; address any change the user asks for, then re-gate and re-run the tech-lead PR (step 6) before re-presenting.
8. **Ship (only once the USER approves)**: write `validation_humaine` (date + what was shown) into the feature's `docs/journaux/features_history.json` entry, show the one-line summary and commit the slice **directly to `main`** (no feature branch) → bump `package.json` PATCH +1. Then do not start the next feature until the user gives the go.

## Aucun réseau

L'application ne fait aucun appel réseau : `src/tests/horsLigne.garde.test.ts` le tient. La sauvegarde en ligne (feature `sauvegarde`, non construite) ouvrira la première route ; elle viendra avec son authentification, sa garde de taille et sa **limitation de débit**, le code de synchronisation étant une clé d'accès.

**Le code de synchronisation est une donnée sensible** : il est la seule clé d'accès à la sauvegarde d'un utilisateur. Il vit dans `persistenceKeys.ts` avec son marqueur `/* SENSITIVE */`, ne part jamais dans un journal, et la restauration sur un nouvel appareil est une **action dangereuse** au sens de la section plus haut.

## Failure Paths

- **Test suite fails before commit**: do not commit. Fix failing tests first. If the failure reveals a scope problem, update `specification.json` and re-plan with the user before proceeding.
- **Tech-lead PR review requires significant rework**: keep the slice uncommitted, fix it in place (or `git restore` and redo the affected part), re-gate, and re-run the tech-lead PR from scratch before it reaches the user.
- **E2E regression on a previously passing flow**: log it in `docs/journaux/bug_history.json` immediately, block the commit, and fix before the slice reaches the user.
- **Review gate produces critical/major findings**: the tech-lead PR runs on the uncommitted staged diff, so fix all of them **before the user sees it**. Do not carry known issues into `main`.

## JSON Schemas

### `features/[feature_name]/specification.json`

Two-phase document. `plan` is written when the slice begins. `implementation` is filled after the walking skeleton and updated after each iteration.

```json
{
 "feature": "feature-name",
 "created_at": "YYYY-MM-DD",
 "status": "in-progress",
 "plan": {
  "goal": "One sentence: what user problem this solves.",
  "acceptance_criteria": ["Observable, testable criterion 1", "Observable, testable criterion 2"],
  "brain_contracts": [
   {
    "type": "event",
    "name": "feature:event-name",
    "direction": "emits",
    "payload": { "field": "type" }
   },
   {
    "type": "service",
    "name": "SomeService",
    "direction": "consumes"
   }
  ],
  "walking_skeleton": "Description of the minimal end-to-end slice.",
  "n": 2,
  "iterations": [
   { "id": 1, "goal": "Add X", "status": "planned" },
   { "id": 2, "goal": "Polish Y", "status": "planned" }
  ],
  "known_risks": ["Risk identified from bug_history.json to guard against"]
 },
 "implementation": {
  "iterations_log": [
   {
    "id": 1,
    "label": "walking-skeleton",
    "completed_at": "YYYY-MM-DD",
    "architecture_choices": ["Used Observer pattern for Z because ..."],
    "deviations_from_plan": [],
    "test_coverage": { "unit": "82%", "e2e": "core flows covered" }
   }
  ],
  "resolved_decisions": [],
  "open_questions": []
 }
}
```

**`status` values**: `"planned"` or `"in-progress"` or `"done"`.
**`direction` values**: `"emits"` or `"consumes"`.
**`iterations[].status` values**: `"planned"` or `"done"`.

**`open_questions[]`** (porté de genliv) : `STATUT —`, puis `propriétaire : X —` pour `OUVERT`/`REPORTÉ` seuls (« non assigné » admis, jamais omis) ; `RÉSOLU` n'en porte pas. `OUVERT` = vivante, `REPORTÉ` = différée. Le texte nomme la condition de réouverture, jamais « un jour ».

### `docs/journaux/bug_history.json`

Append-only log. Each entry is one bug surfaced during a quality loop. Shape, ids, dates and enums of both journals are enforced by `src/tests/journaux.garde.test.ts`.

```json
{
 "bugs": [
  {
   "id": "BUG-001",
   "date": "YYYY-MM-DD",
   "feature": "feature-name",
   "discovered_at": "walking-skeleton",
   "symptom": "What the user or test observed.",
   "root_cause": "Why it happened — code path or violated assumption.",
   "fix": "What was changed and where.",
   "mitigation": "Guard or validation added to prevent recurrence.",
   "regression_test": "tests/feature-name/bug-001.test.tsx — describe/it label",
   "severity": "critical"
  }
 ]
}
```

**`severity` values**: `"critical"`, `"major"`, `"minor"`.
**`discovered_at` values**: `"walking-skeleton"`, `"iteration-N"`, `"regression"`.
**Sans test dédié** : jamais muet, `"Aucun (raison) — …"`.

### `docs/journaux/features_history.json`

One entry per completed feature. Written at the end of the build steps.

```json
{
 "features": [
  {
   "feature": "feature-name",
   "completed_at": "YYYY-MM-DD",
   "goal": "One sentence summary.",
   "key_architecture_choices": ["Choice made and why"],
   "brain_contracts_added": [
    { "type": "event", "name": "feature:event-name" },
    { "type": "service", "name": "ServiceName" }
   ],
   "lessons_learned": ["What to do differently next time"],
   "bugs_encountered": ["BUG-001"],
   "validation_humaine": { "date": "YYYY-MM-DD", "objet": "What the user reviewed and approved" }
  }
 ]
}
```

**`validation_humaine`** — the written trace of the user review (Build Steps, step 7). Required on every feature completed from 2026-10-17; an act, never a name.
