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
│               lyrics-sync/[fragmentId]                      │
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
| Listen queue | `src/engines/listen-queue.ts` | Play queues for Listen: Workbench, last 3 days, Sink shuffle (played by the music player) |
| Database | `src/data/database.ts`, `src/data/migrations.ts` | Opens SQLite, runs versioned migrations |
| Repositories | `src/data/*-repository.ts`, `src/data/row-mappers.ts` | All SQL; snake_case rows ⇄ camelCase types |
| Audio storage | `src/services/audio-storage.ts` | Fragment folders and audio files (relative paths) |
| Fragment service | `src/services/fragment-service.ts` | Capture, resurface session, decisions, release/restore, purge |
| Tide notifications | `src/services/tide-notifications.ts` | Daily local notification + tap routing |
| Backup | `src/services/backup-format.ts`, `src/services/backup-service.ts`, `src/services/folder-tree.ts`, `src/hooks/use-automatic-backup.ts` | Open ZIP format (pure). Since 0.1.2 there are only two copies of the data: the phone's working copy and ONE `Sediment backup.zip` in the folder the user picked (setting `backupFolderUri`, optional subfolder `backupFolderName`). Each backup replaces that file; it is rewritten a minute after the last change and when the app goes to the background (a `backup-pending.json` marker survives restarts). The ZIP is built with `packBackupInStepsAsync` (fflate streaming `Zip`, recordings stored, read one at a time, 256 KB slices with a yield between) so the JS thread keeps answering taps. After writing, the 0.1.0/0.1.1 leftovers are removed: dated ZIPs, `Sediment backup (n).zip`, and `Sediment library` / `Sediment library (n)` folders that hold `manifest.json` or `fragments/`. Picking a folder that already has a backup offers Restore (merge, then this phone's backups replace it) or Start new (a `Sediment <date>` subfolder). `FolderTree` finds entries by their real display names (`Directory.info().files`, paired with `list()`; else `getNameFromEntryUri`). Restore merges (`mergeBackupContentsAsync`) from a ZIP, a folder's ZIP, or a 0.1.1 library folder |
| Import | `src/services/import-service.ts` | Import old recordings with their original dates |
| Share | `src/services/share-service.ts` | Send one idea to another app through the share sheet |
| Takes | `src/services/take-service.ts`, `src/data/take-repository.ts` | Files attached to an idea; `kind` = take (extra recording), stem (one track of a song) or video |
| Audio session | `src/services/audio-session.ts` | The only place that sets the global audio mode; lock-screen claim/release for every player |
| Stem mixer | `src/engines/stem-mix.ts`, `src/app/stems/[fragmentId].tsx` | Mute/solo rules and drift re-sync (pure) + one player per stem, longest is master |
| Stems in Now Playing | `src/engines/stem-mix.ts` (`toggleStemInMix`, `estimatePositionSeconds`), `StemAudio` in `src/hooks/use-music-player.tsx` | With the video off, a button per stem sits beside the cover (first half left, rest right). The first tap switches the main recording to its stems with that stem off; later taps toggle. The main Audio tag keeps playing muted as the clock; one more hidden Audio tag per stem (same AudioContext, routed through the equaliser by `routeStemThroughEqualizer`) follows its play/pause/seek and is re-seeked past 80 ms drift each second. The mix belongs to one track id and ends with it |
| Synced lyrics | `src/engines/lyric-sync.ts`, `src/app/lyrics-sync/[fragmentId].tsx`, `src/ui/components/lyrics-card.tsx` | LRC text in `fragments.synced_lyrics` (schema v7). Made on the Sync lyrics screen (tap as each line starts; expo-audio player, 150 ms reaction allowance) or taken from a timed .lrc/.srt/.vtt file. Now Playing lights the active line (binary search, 250 ms lead), the full view follows the song (paused 4 s after a manual scroll) and tapping a line seeks |
| Playlists | `src/engines/playlist-order.ts`, `src/data/playlist-repository.ts`, `src/services/playlist-service.ts` | User running orders of recordings, takes and videos; resolve to files (pure), reorder. "Add songs" (`src/ui/components/add-songs-sheet.tsx`, list from `buildAddableRecordings`) picks several recordings already in the app at once |
| Music player | `src/hooks/use-music-player.tsx`, `src/engines/music-queue.ts`, `src/engines/volume-fade.ts`, `src/services/music-library.ts` | One app-wide queue on react-native-audio-api: an invisible Audio tag streams the current file through the live equaliser (`src/services/music-output.ts`: 5 biquads → gain → output), JS advances the queue on end, lock-screen controls via its PlaybackNotificationManager (foreground media service on Android; Android forgets the buttons when the notification is hidden, so previous / play / pause / next / seek are turned on again with each new show). Shuffle (current track kept first), repeat, speed, sleep timer, short equal-power fades on play, pause, skip and seek; song list and stations (pure parts tested). Shown by the mini-player and Now Playing |
| File tags | `src/engines/audio-tags.ts`, `src/services/audio-metadata.ts`, `src/hooks/use-audio-metadata.ts` | Reads artist, album artist, album, year, genre, composer, comment, lyrics, key, tempo and embedded artwork from MP3 (ID3), M4A, FLAC, Ogg and WAV (pure parser, tested). Reads only the tag bytes through a FileHandle; kept in memory, artwork cached as an image file; re-read when Sediment rewrites the file. Fills every detail and the lyrics on import |
| Tag writing | `src/engines/audio-tag-writer.ts`, `src/services/file-tags-service.ts` | Writes song details back into the file (pure, tested): ID3v2 kept at its version (2.3 when new) plus ID3v1; M4A `ilst` rebuilt and `stco`/`co64` chunk offsets moved when moov precedes the audio; FLAC VORBIS_COMMENT; WAV LIST/INFO + `id3 ` chunk. Ogg refused. Only given fields change; artwork and other tags are copied. The service reads the file, rewrites, reads the result back to check it, then replaces the file through a temporary copy; one write per file at a time |
| Practice tools | `src/engines/practice.ts`, `src/ui/components/audio-player-bar.tsx` | Speed (keeps pitch) or tape-style pitch, whole loop, A–B loop, click at the song's tempo |
| Generated sounds | `src/core/click-track.ts`, `src/services/generated-sounds.ts`, `src/hooks/use-looping-sound.ts` | Metronome as one sample-accurate looping bar; seamless reference tones; tap tempo. WAVs written to the cache |
| Cover art | `src/core/cover-art.ts`, `src/ui/components/cover-art.tsx` | The file's own artwork if it has one; otherwise generated SVG strata: colours from the key (circle of fifths, minor darker), layers and ripple from the tempo, variation from the id, one accent line. A second style, Rings (`getRingsCoverDesign`), draws concentric rings round an off-centre drop with one accent ring. Bars (`getBarsCoverDesign`, a waveform, tallest bar in the accent) and Blocks (`getBlocksCoverDesign`, a 3×3 or 4×4 grid of tiles with quarter/half discs, discs and triangles, one in the accent) are plain shape lists (`ShapesCoverDesign`). The style is chosen in Appearance |
| Legal | `src/legal/legal-documents.ts`, `src/legal/open-source-licenses.ts` | Privacy Policy and Terms (single source for app and `docs/legal/`); generated licence list |
| Hooks | `src/hooks/use-focus-data.ts`, `src/hooks/use-now.ts` | Reload on focus and on every database change while focused; clock read once per screen |
| Live updates | `src/data/data-changes.ts` | SQLite's update hook (`enableChangeListener`) shared by every listener and batched over 120 ms. useFocusData reloads screens with it; the music player refreshes the queued tracks' title, lyrics, artist, key and tempo; Now Playing reloads the song's videos |
| Song details | `src/ui/components/song-details-section.tsx`, `saveSongDetailsAsync` in `src/services/fragment-service.ts` | Title, artist, album artist, album, year, genre, composer, comment stored on the idea (schema v5, v6), falling back to the file's tags. Saving writes them into the file; title, lyrics, key and tempo changed on the idea page are written when the page closes (`syncFragmentFileTagsAsync`). Title and lyrics autosave 700 ms after typing stops |
| Background video | `src/engines/video-sync.ts`, `src/ui/components/background-video.tsx`, `src/ui/components/immersive-video.tsx`, `src/hooks/use-fragment-videos.ts` | Now Playing plays the song's first video muted (`mixWithOthers`) behind the controls, following the music's play/pause, speed and position (re-seeked past 1 s drift, shorter clips loop). Pulling the video area down (it holds the scroll lock and scrolls the page by hand when pushed up) or tapping it shows the same video element full screen (`contain`, status bar hidden) with only the position bar and play/pause; swipe or back returns |
| Tools | `src/app/(tabs)/tools.tsx`, `src/app/tool/*` | Tuner (`src/engines/pitch-detection.ts` YIN on react-native-audio-api AudioRecorder buffers, `src/hooks/use-tuner.ts`), Metronome with delay times, Chords & keys and Transpose (`src/engines/chord-theory.ts`: diatonic chords, progressions, capo, chord-sheet transposing, generated chord loops), Lyric pad (`src/engines/lyric-tools.ts`: syllables and rhyme scheme from spelling; `parseLyricsFile` turns .txt/.lrc/.srt/.vtt into plain lyrics for "Add lyrics from a file", read by `src/services/lyrics-file-service.ts`). All pure engines tested |
| Audio analysis | `src/engines/audio-analysis.ts`, `src/services/audio-analysis-service.ts`, `src/ui/components/analysis-panel.tsx` | Decodes a recording with react-native-audio-api (22.05 kHz mono), then pure JS: spectral-flux tempo with half/double alternatives, tuning in cents, Krumhansl–Kessler key from tuning-corrected chroma, peak/RMS level. Tested on generated signals |
| Combine | `src/engines/combine.ts`, `src/services/combine-service.ts`, `src/ui/components/combine-sheet.tsx` | Joins one idea into another: files copied as labelled takes/stems/videos, lyrics appended under a heading, missing key/tempo filled, original released (restorable). One transaction; copied files removed on failure |
| Equaliser | `src/engines/equalizer.ts`, `src/ui/components/equalizer-panel.tsx`, setting `equalizer` in `src/data/settings-repository.ts` | Five bands (low shelf, three peaks, high shelf, ±12 dB) and presets. RBJ biquad maths matching Web Audio's BiquadFilterNode, so the curve drawn is what rendering applies. Applied live to the music player (gains changed on the running graph, also while a slider is dragged) and when saving a new version. Idea-page players stay on expo-audio and have no EQ |
| Save as new song | `src/engines/audio-render.ts`, `src/services/render-service.ts`, `src/ui/components/save-version-sheet.tsx` | Renders the practice changes (speed with key kept, tape-style pitch, A–B section) through react-native-audio-api's OfflineAudioContext (time-stretch via `pitchCorrection`) and the equaliser filters; fades, optional peak normalising and 16-bit WAV encoding in pure JS. Saved as a new idea with key transposed and tempo scaled |
| Scroll lock | `src/ui/components/lockable-scroll-view.tsx` | Screens with sliders use LockableScrollView; sliders (position bar, equaliser, colour picker) lock it while dragged, because Android's scroll view otherwise takes over the touch |
| Audio focus | `src/services/audio-session.ts` | One player at a time: `claimAudioFocus` pauses the previous owner (the music player or an expo-audio player) |
| Themes | `src/core/themes.ts`, `src/core/colors.ts`, `src/services/theme-preference.ts`, `src/ui/components/theme-picker.tsx` | Ember / Paper / Black / Midnight / Forest / Plum themes, the cover style, and a custom accent from swatches, an HSV colour picker (`src/ui/components/color-picker.tsx`) or a hex code (readable text on it worked out by contrast); custom colours can be saved as swatches (kept under their own key, no restart). Stored in expo-sqlite's key-value store and read synchronously when `ui/theme.ts` loads; applying restarts the JS app |
| UI | `src/ui/theme.ts`, `src/ui/icons.tsx`, `src/ui/motion.ts`, `src/ui/components/*` | Theme tokens and type styles; shared motion (press shrink, entrance, layout ease; native driver only, off with Reduce motion); own SVG icon set; button, progress bar, track row, mini-player, option sheet, name prompt, audio/video players, sheets, sections, sink column, fragment row. Shared building blocks so the same control looks and works the same everywhere: `card` (Card, CardHeader), `choice-chips`, `stepper` (StepButton, Stepper), `key-picker` (song key sheet and Chords tool), `tap-tempo-pad` (key/tempo sheet and metronome), `speed-sheet` (Now Playing and the song-page player use `PLAYBACK_SPEEDS` from engines/practice.ts); `hooks/use-text-idea-actions.ts` gives Transpose and the Lyric pad the same Share and Save as idea. Tempo limits and tap tempo exist once, in `core/musical-details.ts` |

| Player preference | `src/services/player-preference.ts` | Remembers whether the song's video plays behind Now Playing (off by default), in the key-value store |
| Support link | `src/core/constants.ts` (`SUPPORT_PAGE_URL`), `src/services/support-link.ts`, `src/ui/components/support-card.tsx` | "Buy us a coffee" in Settings and About: hands buymeacoffee.com/neuvainnovations to the browser with `Linking.openURL`; the app makes no connection itself |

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
