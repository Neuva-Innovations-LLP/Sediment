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
│               (tabs): Home · Library · Tools · Settings     │
│               now-playing · welcome · capture · resurface   │
│               workbench · fragment/[fragmentId]             │
│               stems/[fragmentId] · playlists/[playlistId]   │
├─────────────────────────────────────────────────────────────┤
│ src/ui        Theme + reusable components (no data access)  │
│ src/hooks     React glue: load on focus, consent, the       │
│               app-wide music player, looping sounds         │
├─────────────────────────────────────────────────────────────┤
│ src/services  Device side effects                           │
│               files · audio session · notifications ·       │
│               backup · import · takes · playlists           │
├─────────────────────────────────────────────────────────────┤
│ src/data      SQLite: migrations + repositories             │
├─────────────────────────────────────────────────────────────┤
│ src/engines   Pure logic: sink, resurfacing, listen queue,  │
│               music queue, practice, stem mix, playlists    │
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
| Playlists | `src/engines/playlist-order.ts`, `src/data/playlist-repository.ts`, `src/services/playlist-service.ts` | User running orders of recordings, takes and videos; resolve to files (pure), reorder |
| Music player | `src/hooks/use-music-player.tsx`, `src/engines/music-queue.ts`, `src/engines/volume-fade.ts`, `src/services/music-library.ts` | One app-wide queue on expo-audio's native AudioPlaylist: shuffle (current track kept first), repeat, speed, sleep timer, short equal-power fades on play, pause, skip and seek; song list and stations (pure parts tested). Shown by the mini-player and Now Playing |
| File tags | `src/engines/audio-tags.ts`, `src/services/audio-metadata.ts`, `src/hooks/use-audio-metadata.ts` | Reads artist, album, year, genre, composer, comment, key, tempo and embedded artwork from MP3 (ID3), M4A, FLAC, Ogg and WAV (pure parser, tested). Reads only the tag bytes through a FileHandle; kept in memory, artwork cached as an image file. Fills key, tempo and title on import |
| Practice tools | `src/engines/practice.ts`, `src/ui/components/audio-player-bar.tsx` | Speed (keeps pitch) or tape-style pitch, whole loop, A–B loop, click at the song's tempo |
| Generated sounds | `src/core/click-track.ts`, `src/services/generated-sounds.ts`, `src/hooks/use-looping-sound.ts` | Metronome as one sample-accurate looping bar; seamless reference tones; tap tempo. WAVs written to the cache |
| Cover art | `src/core/cover-art.ts`, `src/ui/components/cover-art.tsx` | The file's own artwork if it has one; otherwise generated SVG strata: colours from the key (circle of fifths, minor darker), layers and ripple from the tempo, variation from the id, one accent line |
| Legal | `src/legal/legal-documents.ts`, `src/legal/open-source-licenses.ts` | Privacy Policy and Terms (single source for app and `docs/legal/`); generated licence list |
| Hooks | `src/hooks/use-focus-data.ts`, `src/hooks/use-now.ts` | Reload on focus; clock read once per screen |
| Themes | `src/core/themes.ts`, `src/core/colors.ts`, `src/services/theme-preference.ts`, `src/ui/components/theme-picker.tsx` | Ember / Paper / Black themes and a custom accent (readable text on it worked out by contrast). Stored in expo-sqlite's key-value store and read synchronously when `ui/theme.ts` loads; applying restarts the JS app |
| UI | `src/ui/theme.ts`, `src/ui/icons.tsx`, `src/ui/components/*` | Theme tokens and type styles; own SVG icon set; button, progress bar, track row, mini-player, option sheet, name prompt, audio/video players, sheets, sections, sink column, fragment row |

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
