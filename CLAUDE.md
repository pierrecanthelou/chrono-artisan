# CLAUDE.md — application « Chrono Artisan »

Persistent project context for Claude Code. This file is the always-on rule set.

## Engineering workflow (always-on — read first)

The binding build process — walking-skeleton-first build steps, the review gate, versioning rules, testing patterns, the context budget, and the `specification.json` / `docs/journaux/bug_history.json` / `docs/journaux/features_history.json` schemas — is imported below so it loads every session. Follow it for every change; do not wait to be reminded.

@docs/WORKFLOW.md

**Language: French throughout** (UI copy + domain terms). The user is French and the product is for her. Do not translate the domain to English.

## What this repository is

Two things, and it matters which one you are touching:

- **`project/`** — a **handoff bundle exported from Claude Design** (claude.ai/design): HTML/CSS/JS *prototypes*, not production code. Nothing in there is meant to be shipped. They are the binding reference for the **rendered result**, never for structure and never for numbers. A lot of work was done with Claude Design so stick to layout, CSS, texts...
- **everything else** — the real application, built with the process in `docs/WORKFLOW.md`. The **global walking skeleton** (itération 1 of `chronometre`, shipped 2026-08-07) stood `src/` up together with the whole toolchain — `docs/ROADMAP.md` § 1, which is also where each `MINOR` milestone is defined.

## The product

A French-language mobile app for **an independent artisan** ("l'artisane" throughout the docs) making fabric animals and wood/fabric mobiles. Core business question: *is making this object profitable compared to the French minimum wage (SMIC)?* — plus tracking work time in all its forms.

**Order of authority — the first source that speaks wins:**

1. **`docs/Atelier - critères d'acceptance.md`** — the product source of truth. Testable criteria with stable `CA-XXX-n` ids and a QA method each; reuse those ids in `specification.json` rather than inventing new ones. Read the sections your feature touches before implementing anything.
2. **`project/uploads/specifications-consolidees-app-artisan (1).md`** — subordinate complement, authoritative only where the criteria document is silent: it alone carries the data model (`JournéeTravail`), the profitability formula and the session state machine. On any contradiction the criteria document wins.
3. **`docs/ROADMAP.md`** + the feature's `specification.json` — **once a feature is cadrée they take over for it**: the roadmap holds the build order and the settled decisions, the spec holds that feature's criteria and iterations. The criteria document stays its upstream reference, not its plan.

Settled against the consolidated spec: **no « vendeur »** — the session field and its `liste_vendeurs` setting are dropped, absent from both the criteria document and the canonical design.

## Domain rules (non-negotiable — the spec is explicit about these)

- **Only one timer runs at a time** across all types (session timer and « Autre »). Starting or resuming one auto-pauses the other.
- A **Séance** has no date of its own: its position comes from its **JournéeTravail** entries — pausing or stopping the timer adds the elapsed interval to today's entry, creating it if absent. Fabrication time is manually adjustable per day.
- Session state machine: `nouveau → démarré ⇄ pause → terminé → archivé`, plus `terminé → démarré` (reprendre, CA-LST-8).
- Profitability = `prix_unitaire ÷ (temps_fabrication ÷ quantité)`, expressed as « ce que rapporte 1 objet par heure »; compared against a configurable SMIC reference (default 9,4 €/h). Green at or above, red below.
- Day work time: a marché/boutique slot is an **envelope** — fabrication and « Autre » inside it *ventilate*, never add. An object's fabrication always counts in full. **Vacances excluded** — they only explain gaps.
- Archived sessions count in reports and per-reference averages; hidden from the finished list.
- Every destructive or final action (delete, finish, archive, edit) goes through a confirmation dialog, using the same pattern on every screen.

Target technical architecture per the spec: local-first storage on the phone, silent Cloudflare KV backup, restore on a new device via a unique sync code, delivered as an installable PWA (no App Store).

**Never settle a rule ambiguity from the code or from a prototype** — go back up the order of authority above, correct the source there, then propagate. The prototypes carry hard-coded mock data (`SESSIONS`, `SLOTS`, `VACS`, `REPORTS`, the sine-wave `bars()` generator) that the bundle itself declares non-portable: it looks authoritative and is not.

## Architecture

- Features are **isolated**: a feature talks to the rest **only through `brain/` contracts** (services, events, registries). Never import one feature from another.
- **Single source of truth**: the working data lives in its `brain/` service. Screens, charts and reports are *views* — never a private copy. The running timer is not React state: elapsed time is computed from stored interval boundaries.
- All references (sessions, references, day entries) are **by stable id, never by name**. Surface dangling references; never silently break them.
- Build order = the order of the roadmap. One feature at a time, never two in parallel.

## Cross-cutting engineering rules

- **Persistence only via `PersistenceService` / `persistenceKeys.ts`** — no raw `localStorage`/`sessionStorage` anywhere in `src/`, not just feature code. The sync code is `/* SENSITIVE */`. Wired in ESLint with the other isolation invariants (`eslint.config.js` + `eslint-rules/isolation-modules.js`) — see `code-knowledge.json` KR-004.
- **A literal union is consumed only in a form the compiler can call incomplete** — a `switch` with no `default` whose return type **excludes `undefined`** (TS2366 fires only then — `ReactNode` admits it), a `Record<Union, …>`, or `switch` + `never`. Never a ternary or `===` on the union, and never a `default:` on such a switch: both compile and silently take the fallback. Review heuristic like derived state — probe in `docs/WORKFLOW.md` (Build Steps, step 5).
- **Derived state is computed inline**, not mirrored through `useEffect`. Deliberately not enforceable by lint — review heuristic, procedure in `docs/WORKFLOW.md` (Build Steps, step 5).
- **Empty states**: every empty list, field or chart shows an inviting placeholder (an example value, a write-here prompt, a dashed « + Ajouter… »). Never a blank void.
- **Events to emit/observe**: keep the authoritative list in `AppEvents` in `brain/EventBus.ts`. Fire navigation/events only **after persistence resolves**, in order.
- **Time is injected, never read ambiently** in a unit that computes a duration — otherwise no duration is testable and the "one timer at a time" invariant cannot be asserted.

## Design fidelity rules

The canonical design is **`project/Atelier Artisan.dc.html`** — the file open at handoff, and the only complete one: **12 navigable screens** (counted from its `data-screen-label`s on 2026-08-06 — the same twelve as CA-NAV-4), burger menu, confirmation dialogs, per-day time adjustment. Read it in full.

Unlike a low-fi wireframe, this design is a **finished visual direction: recreate it pixel-perfectly.** Match the rendered result; do not copy the prototype's internal structure — it is an artifact of the design tool, not an architecture.

- Jost only (2026-08-28): semibold 600 for headings and all numbers, 400/500 for interface.
- Lin/olive ground `#ECEBE4`, ink `#494632`, muted `#6B6752`, lime moss primary `#6C7C03` / `#5F6E03`, gold `#EC9F05`, flame `#FF4E00` for destructive and below-SMIC.
- Chart categories use their own separate palette — `#63A375` manual, `#33202A` autre, `#EEBA0B` marché, `#F35B04` boutique, `#EF476F` vacances.
- Frame is 402 × 874 px; every screen fits one screen height **without scrolling**; touch targets ≥ 44 px; flat fills, no illustrations.

**These hex values belong in `src/styles/tokens/*.css` and nowhere else.** Once the token layer exists, a literal colour in a `.ts`/`.tsx` file is a defect — the values above are the source for the tokens, not for the components. Light theme only (structure the token layer for a later `[data-theme="dark"]`).

**Measured on 2026-08-06 — this bundle holds exactly one `.dc.html` file**: `Atelier Artisan.dc.html` (canonical). Earlier descriptions mention alternate directions (`app artisane`, `Sanctuary mobile`, `version Apple/douce/pastel`, `Chrono - walking skeleton`) — **none were unpacked here.** Don't look for them or treat a description as a source; if one turns up, check with the user before treating it as the target.

## Reading a `.dc.html` prototype

These files run on **dc-runtime** (the generated runtime is not published in this repository: read these files, they do not render). Structure of every `.dc.html`:

- `<x-dc>` wraps the template; `<helmet>` carries fonts and page-level `<style>`.
- `<script type="text/x-dc" data-dc-script>` at the bottom holds the logic: mock data constants, helpers, and `class Component extends DCLogic`.
- Logic contract: `state` field + `setState(updater)`, and **`renderVals()` returns a flat object** whose keys are exactly the `{{ names }}` interpolated in the template — including event handlers (`{{ togglePause }}`), computed colors (`{{ primaryBg }}`), and per-item objects inside loops.
- Control flow is custom elements, not JS: `<sc-if value="{{ flag }}">`, `<sc-for list="{{ items }}" as="x">`, `<x-import component-from-global-scope="IOSDevice" from="./ios-frame.jsx">`.
- `hint-placeholder-val`, `hint-placeholder-count` and `hint-size` are **design-tool rendering hints only** — no runtime meaning; ignore them when porting.
- `data-props` declares props surfaced in the design tool (here: `smicRef`, `chartPalette`), read via `this.props`.
- `data-screen-label` names each screen — the index of the 12 screens: Accueil, Nouvelle séance, Production, Terminer la séance, Statistiques, Marché / Boutique, Nouveau créneau, Vacances, Période de vacances, Catalogue, Modèle d'objet, Réglages.

The dates in the mock data are set in 2026; « today » is Tuesday 4 August 2026.

## Where to look

- `docs/WORKFLOW.md` — the binding build process (imported above).
- `docs/Atelier - critères d'acceptance.md` — **the product source of truth**; testable criteria, stable `CA-XXX-n` ids.
- `project/uploads/specifications-consolidees-app-artisan (1).md` — subordinate complement.
- `docs/ROADMAP.md` — build order, feature list, settled decisions. Index only: the detail lives in each `specification.json`.
- `project/Atelier Artisan.dc.html` — the canonical design.
- `src/features/<feature>/specification.json` — per-feature plan, acceptance criteria, iterations, known risks.
- `code-knowledge.json` — cross-feature known risks (KR-NNN), read in full before writing code.
