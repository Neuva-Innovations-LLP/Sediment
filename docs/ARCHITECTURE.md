# Sediment — Architecture

This describes how the app is built today. History of how it got here is in [DEVLOG.md](DEVLOG.md); product reasoning is in [planning/PRODUCT_PLAN.md](planning/PRODUCT_PLAN.md).

## 1. Principles

1. **Offline only.** No servers, no accounts, no network code. All data lives on the device.
2. **Pure core.** Product rules (the Sink, resurfacing) are pure TypeScript functions with injected time and randomness, so they're fully unit-tested.
3. **Database is the source of truth.** Screens read from SQLite when they gain focus. There's no separate global store to keep in sync.
4. **Open data.** Backups are a plain ZIP (audio + markdown + JSON) that people can open without the app.

## 2. Layers

```
┌─────────────────────────────────────────────────────────────┐
│ src/app       Screens (Expo Router)                         │
│               index (Sink) · capture · resurface · workbench │
│               fragment/[fragmentId] · settings              │
├─────────────────────────────────────────────────────────────┤
│ src/ui        Theme + reusable components (no data access)  │
│ src/hooks     React glue: load data on focus, run actions   │
├─────────────────────────────────────────────────────────────┤
│ src/services  Device side effects                           │
│               audio files · notifications · backup · import │
├─────────────────────────────────────────────────────────────┤
│ src/data      SQLite: migrations + repositories             │
├─────────────────────────────────────────────────────────────┤
│ src/engines   Pure logic: sink layers, resurfacing          │
│ src/core      Types, constants, ids, labels, random         │
└─────────────────────────────────────────────────────────────┘
          everything runs on the device; no network layer exists
```

Import rule: a layer may only import from layers **below** it.

## 3. Key modules

| Module | File | Responsibility |
|---|---|---|
| Constants | `src/core/constants.ts` | Every tunable product number (layer ages, interval ladder, workbench size) |
| Types | `src/core/types.ts` | `Fragment`, `Impression`, decisions, states |
| Sink engine | `src/engines/sink-engine.ts` | Which layer a fragment is in; layer counts |
| Resurface engine | `src/engines/resurface-engine.ts` | Eligibility, scoring, weighted pick, effect of each decision |
| Database | `src/data/database.ts` | Opens SQLite, runs migrations |
| Repositories | `src/data/*-repository.ts` | All SQL; snake_case rows ⇄ camelCase types |
| Audio storage | `src/services/audio-storage.ts` | Fragment folders and audio files |
| Tide notifications | `src/services/tide-notifications.ts` | Daily local notification |
| Backup | `src/services/backup-service.ts` | ZIP export/restore |

(The table is updated as modules land; see DEVLOG for when.)

## 4. Storage layout on device

```
<document directory>/
├── SQLite/sediment.db          (managed by expo-sqlite)
└── fragments/
    └── <fragmentId>/
        └── original.m4a
```

## 5. Privacy enforcement

| Platform | Mechanism |
|---|---|
| Android | `plugins/with-no-internet.js` removes `INTERNET` from release manifests (`SEDIMENT_RELEASE=1`) |
| All | `src/__tests__/no-network.test.ts` fails if network APIs appear in `src/` |
