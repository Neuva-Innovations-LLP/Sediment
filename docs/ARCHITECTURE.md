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
│               welcome · index (Sink) · capture · resurface  │
│               workbench · listen · fragment/[fragmentId]    │
│               stems/[fragmentId] · playlists · settings     │
├─────────────────────────────────────────────────────────────┤
│ src/ui        Theme + reusable components (no data access)  │
│ src/hooks     React glue: load data on focus, run actions   │
├─────────────────────────────────────────────────────────────┤
│ src/services  Device side effects                           │
│               files · audio session · notifications ·       │
│               backup · import · takes · playlists           │
├─────────────────────────────────────────────────────────────┤
│ src/data      SQLite: migrations + repositories             │
├─────────────────────────────────────────────────────────────┤
│ src/engines   Pure logic: sink, resurfacing, listen queue,  │
│               stem mix, playlist order                      │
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
| Labels | `src/core/labels.ts` | Auto titles, relative ages, durations, import titles |
| Ids / random | `src/core/ids.ts`, `src/core/random.ts` | ULIDs; seedable randomness |
| Musical details | `src/core/musical-details.ts` | Key strings, short key labels, tempo clamping, tap tempo |
| Audio files | `src/core/audio-files.ts` | Audio file names, extensions, MIME types |
| Sink engine | `src/engines/sink-engine.ts` | Which layer a fragment is in; layer counts |
| Resurface engine | `src/engines/resurface-engine.ts` | Eligibility, scoring, weighted pick, effect of each decision |
| Listen queue | `src/engines/listen-queue.ts` | Play queues for Listen: Workbench, last 3 days, Sink shuffle (played by a native AudioPlaylist with lock-screen controls) |
| Database | `src/data/database.ts`, `src/data/migrations.ts` | Opens SQLite, runs versioned migrations |
| Repositories | `src/data/*-repository.ts`, `src/data/row-mappers.ts` | All SQL; snake_case rows ⇄ camelCase types |
| Audio storage | `src/services/audio-storage.ts` | Fragment folders and audio files (relative paths) |
| Fragment service | `src/services/fragment-service.ts` | Capture, resurface session, decisions, release/restore, purge |
| Tide notifications | `src/services/tide-notifications.ts` | Daily local notification + tap routing |
| Backup | `src/services/backup-format.ts`, `src/services/backup-service.ts` | Open ZIP format (pure) + export to folder/share sheet + merge restore |
| Import | `src/services/import-service.ts` | Import old recordings with their original dates |
| Share | `src/services/share-service.ts` | Send one idea to another app through the share sheet |
| Takes | `src/services/take-service.ts`, `src/data/take-repository.ts` | Files attached to an idea; `kind` = take (extra recording), stem (one track of a song) or video |
| Audio session | `src/services/audio-session.ts` | The only place that sets the global audio mode; lock-screen claim/release for every player |
| Stem mixer | `src/engines/stem-mix.ts`, `src/app/stems/[fragmentId].tsx` | Mute/solo rules and drift re-sync (pure) + one player per stem, longest is master |
| Playlists | `src/engines/playlist-order.ts`, `src/data/playlist-repository.ts`, `src/services/playlist-service.ts` | User running orders of recordings, takes and videos; resolve to files (pure), reorder, auto-advance |
| Legal | `src/legal/legal-documents.ts`, `src/legal/open-source-licenses.ts` | Privacy Policy and Terms (single source for app and `docs/legal/`); generated licence list |
| Hooks | `src/hooks/use-focus-data.ts`, `src/hooks/use-now.ts` | Reload on focus; clock read once per screen |
| UI | `src/ui/theme.ts`, `src/ui/components/*` | Theme tokens; button, audio player (speed, loop, scrub, autoplay), video player, key/tempo sheet, add-to-playlist sheet, recordings/stems/videos sections, link row, sink column, fragment row |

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
| Android | `plugins/with-no-internet.js` removes `INTERNET` + `ACCESS_NETWORK_STATE` from release manifests (`SEDIMENT_RELEASE=1`); `app.json` blocks overlay and legacy storage permissions; expo-audio background recording is off; background playback (media foreground service) is on for the Listen screen only |
| All | `src/__tests__/no-network.test.ts` fails if network APIs appear in `src/` |
