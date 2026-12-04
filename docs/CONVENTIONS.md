# Sediment — Code Conventions

Every file in this repo follows these rules. If a rule needs to change, change it here first and record why in [DEVLOG.md](DEVLOG.md).

## 1. Naming

| Thing | Format | Example |
|---|---|---|
| Files and folders | `kebab-case` | `resurface-engine.ts`, `fragment-repository.ts` |
| Route files (Expo Router) | `kebab-case`, dynamic segments in `[brackets]` | `src/app/fragment/[fragmentId].tsx` |
| Variables, functions, parameters | `camelCase` | `fragmentCount`, `pickResurfaceCandidate()` |
| Booleans | `is` / `has` / `should` / `can` prefix | `isRecording`, `hasBackupFolder` |
| Functions that return a Promise | `Async` suffix (same as Expo's own APIs) | `insertFragmentAsync()` |
| React components | `PascalCase`, one main component per file | `SinkColumn`, `DecisionBar` |
| React hooks | `use` prefix, `camelCase` | `useFragments()` |
| Types and interfaces | `PascalCase`, no `I` prefix | `Fragment`, `ResurfaceDecision` |
| String-union "enum" values | `snake_case` string literals | `'workbench'`, `'let_sink'` |
| Module-level constants | `SCREAMING_SNAKE_CASE` | `WORKBENCH_CAPACITY`, `INTERVAL_LADDER_MS` |
| Database tables and columns | `snake_case` | `fragments.next_surface_at` |
| IDs | `<entity>Id` in code, `id` / `<entity>_id` in SQL | `fragmentId`, `fragment_id` |

## 2. Units and time

- **All timestamps are epoch milliseconds** (`number`). Names end in `At`: `createdAt`, `releasedAt`.
- **All durations are milliseconds.** Names end in `Ms`: `durationMs`, `FIRST_TIDE_DELAY_MS`.
- Code that depends on "now" takes a `nowMs` parameter or a `Clock`, never calls `Date.now()` deep inside logic. This keeps engines deterministic and testable.
- Randomness goes through a `RandomSource` (see `src/core/random.ts`) so tests can use a seeded generator.

## 3. Layers (what may import what)

```
src/app        → screens (Expo Router). May import everything below.
src/ui         → reusable visual components + theme. No database access.
src/hooks      → React hooks that connect screens to services/data.
src/services   → device side effects: audio files, notifications, backup, import.
src/data       → SQLite: migrations + repositories. Maps snake_case rows ⇄ camelCase types.
src/engines    → pure decision logic (sink depth, resurfacing). No React, no Expo, no I/O.
src/core       → shared types, constants, ids, clock, random. No dependencies.
```

Rules:
- `core` and `engines` must stay **pure TypeScript**. That's why they are fully unit-tested.
- Only `data/` writes SQL. Only `services/` touches the file system or OS APIs.
- Screens never write SQL directly; they call repositories or services.

## 4. Comments

- Every file starts with a short header block comment: **what the module is for** and anything non-obvious about it.
- Every exported function, type and constant has a `/** JSDoc */` comment saying what it does (and its units, if any).
- Inside functions, comment the **why**, not the what. Explain business rules (e.g. "ignored cards come back after 7 days, with no penalty").
- Mark known shortcuts with `// TODO(iteration-N): ...` so they can be found later.

## 5. Privacy rule (product promise)

- **No network code in `src/`.** No `fetch`, `XMLHttpRequest`, `WebSocket`, analytics or crash-reporting SDKs. A test (`src/__tests__/no-network.test.ts`) fails the build if any appear.
- Android release builds remove the `INTERNET` permission through `plugins/with-no-internet.js`.

## 6. Documentation

- [DEVLOG.md](DEVLOG.md) is an **append-only log** of everything done. Never delete or rewrite past entries. Corrections are made as new entries that reference the old one.
- Architecture decisions go in [ARCHITECTURE.md](ARCHITECTURE.md).
- Product thinking lives in `docs/planning/`.

## 7. Tooling

- Add Expo packages with `npx expo install <pkg>` (it picks SDK-compatible versions).
- Before finishing any change: `npm run typecheck` and `npm test`.
