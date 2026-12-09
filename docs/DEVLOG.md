# Sediment — Development Log

> **Append-only.** Every piece of work gets a new dated entry at the bottom.
> Never delete or rewrite earlier entries. If something earlier was wrong, add a new entry that says so and links back.

---

## 2026-12-04 · Entry 001 · Planning (before code)

**What was done**
- Wrote the product plan and the on-device recommendation ("Taste Engine") spec, starting from an r/AppIdeas post about an offline "idea vault" for musicians.
  - `docs/planning/PRODUCT_PLAN.md`
  - `docs/planning/RECOMMENDATION_ENGINE.md`
- Chose the stack: Expo (React Native, TypeScript), SQLite on device, no network.
- Chose monetization: Free + Pro subscription with a "never hold data hostage" rule (plan §9).

**Decisions**
- Product name changed from the working name "Undertow" to **Sediment**. The planning docs still say "Undertow"; they are kept as written for history.

---

## 2026-12-04 · Entry 002 · Iteration 1: Project skeleton

**What was done**
- Created the app with `create-expo-app` (blank TypeScript template), **Expo SDK 58**, React Native 0.88, React 19.3, TypeScript 6.
- Moved the scaffold to the repo root and moved planning docs into `docs/planning/`.
- Installed SDK-matched modules with `npx expo install`: expo-router, expo-audio, expo-sqlite, expo-file-system, expo-notifications, expo-haptics, expo-sharing, expo-document-picker, safe-area-context, screens, linking, constants, status-bar, react-dom (needed only to satisfy a peer dependency of expo-router's web parts).
- Installed `fflate` (pure-JS ZIP) for backups. It runs in Expo Go, so no custom native module is needed yet.
- Installed test tooling: jest 30 + jest-expo preset. Moved them to devDependencies.
- `package.json`: renamed to `sediment` 0.1.0, entry point `expo-router/entry`, scripts `test`, `typecheck`, `lint`, jest `@/` path mapping.
- `app.json`: name/slug/scheme `sediment`, dark UI, bundle id / package `com.neuvainnovations.sediment`, microphone permission text, plugins (router, audio, sqlite, notifications, sharing, status bar, our no-internet plugin), typed routes.
- `tsconfig.json`: strict mode + `@/*` → `src/*` path alias.
- Removed template files `App.tsx`, `index.ts` (replaced by Expo Router) and the template `LICENSE` (it carried Expo's copyright, which doesn't apply to this product; licence still to be decided by Neuva).
- Added `plugins/with-no-internet.js`: config plugin that strips `INTERNET` and `ACCESS_NETWORK_STATE` from the Android manifest when `SEDIMENT_RELEASE=1`. Dev builds keep the network so Metro works.
- Added folder structure following the layer rules:
  `src/app` (routes), `src/ui`, `src/hooks`, `src/services`, `src/data`, `src/engines`, `src/core`.
- Added `src/ui/theme.ts` (deep-water palette + sand accent, spacing, radii, font sizes).
- Added navigation skeleton (`src/app/_layout.tsx`) with stub screens: Sink (home), Capture (modal), Resurface, Workbench, Fragment detail, Settings. Each uses `PlaceholderScreen` for now.
- Added `docs/CONVENTIONS.md` (naming, units, layers, comments, privacy rule), this DEVLOG, `docs/ARCHITECTURE.md`, `CLAUDE.md` (project rules for AI assistants; it imports the Expo-generated `AGENTS.md`).

**Decisions**
- **No Drizzle ORM for now.** The plan suggested Drizzle; for the MVP, plain `expo-sqlite` with a tiny migration runner and hand-written repositories is simpler, has no Babel plugin, and keeps every query visible and commented. Revisit if the schema grows a lot.
- **No Zustand for now.** The database is the source of truth; screens reload from it when they gain focus.
- **Built-in React Native `Animated`** instead of Reanimated/Skia for the first Sink visuals. Fewer native deps; Skia can come with the polished water column.

**Checks**
- `npx tsc --noEmit` passes.

**Next**
- Iteration 2: core module (types, constants, ids, labels, random) + pure engines (sink layers, resurfacing) with unit tests.

---

## 2026-12-04 · Entry 003 · Iteration 2: Core module + pure engines

**What was done**
- `src/core/`
  - `constants.ts`: every tunable product number (Sink layer ages, interval ladder 3wk → 2mo → 6mo → 1yr → 2yr, onboarding delay 3 days, ignored-card retry 7 days, release retention 30 days, workbench capacity 5, accidental-tap threshold 2s, default Tide time 19:00, backup format version).
  - `types.ts`: `Fragment`, `Impression`, `FragmentKind`, `FragmentState`, `SinkLayer`, `ResurfaceMode`, `ResurfaceDecision`, `NewFragmentInput`, `SinkLayerCounts`.
  - `ids.ts`: ULID-style ids (time-sortable, Crockford base32).
  - `random.ts`: `RandomSource` type + seeded Mulberry32 generator for repeatable tests.
  - `labels.ts`: auto titles ("Evening hum · Tue"), relative ages, m:ss durations, capture moment text.
- `src/engines/sink-engine.ts`: layer for an age, layer counts (sinking only), visible Surface list.
- `src/engines/resurface-engine.ts`:
  - Tide eligibility (due, or the onboarding exception before the first resurfacing).
  - Dive pool with a fallback (not shown in 7 days, older than 3 days).
  - Fixed-weight score: ×2 unseen, ×log(1+age/30d), ×1.2 audio, ×0.3 under 2 s; floor 0.05.
  - Weighted random pick that returns **score + propensity** (logged for the future Taste Engine).
  - Patches for: card shown (retry in 7 days), rescue/combine (refused when workbench full), let sink (next ladder step), release (soft delete), return-to-sink, restore, release expiry.
- `src/test-utils/fragment-factory.ts`: `makeFragment()` for tests.
- Tests: `core.test.ts`, `sink-engine.test.ts`, `resurface-engine.test.ts`, and `src/__tests__/no-network.test.ts` (privacy guard scanning `src/` for fetch/XHR/WebSocket/upload/download APIs).
- Tooling fix: TypeScript 6 no longer picks up global type packages automatically, so `tsconfig.json` now lists `"types": ["jest", "node"]`; added `@types/node` (dev).

**Decisions**
- 'combine' behaves like 'rescue' until the linking UI exists (`TODO(iteration-6)` in the engine).
- Showing a card immediately sets next_surface_at = now + 7 days; a decision then overwrites it. So leaving the screen without deciding is safe and has no penalty.

**Checks**
- `npx tsc --noEmit` passes.
- `npx jest`: 4 suites, 45 tests passing.

**Next**
- Iteration 3: data layer: SQLite migrations, fragment / impression / settings repositories.

---

## 2026-12-04 · Entry 004 · Iteration 3: Data layer (SQLite)

**What was done**
- `src/data/migrations.ts`: versioned migrations tracked with `PRAGMA user_version`; each runs in a transaction. Migration 1 creates:
  - `fragments` (CHECK constraints on `kind` and `state`, index on `(state, next_surface_at)`)
  - `impressions` (FK to fragments with `ON DELETE CASCADE`, index on `fragment_id`)
  - `settings` (key/value)
  - Turns on WAL journal mode and foreign keys at every launch.
- `src/data/row-mappers.ts`: pure row ⇄ domain mapping (snake_case ⇄ camelCase, 0/1 ⇄ boolean) and `buildFragmentUpdate()`, which turns a partial Fragment into a safe `SET` clause (column names only come from a fixed map).
- `src/data/fragment-repository.ts`: `buildNewFragment` (auto title, first surface time), insert (with optional `OR IGNORE` for restore-merge), update, delete, get one, get all, get by state, count by state.
- `src/data/impression-repository.ts`: insert, record decision, count (drives the onboarding exception), get all (backup).
- `src/data/settings-repository.ts`: typed `AppSettings` (Tide time, Tide on/off, backup folder, last backup time) stored as JSON values with defaults; corrupted values fall back to the default instead of crashing.
- `src/data/database.ts`: `DATABASE_NAME = 'sediment.db'` + re-export of the migrator for `<SQLiteProvider onInit>`.
- Tests: `src/data/__tests__/row-mappers.test.ts` (round trips, update builder, new-fragment defaults, migration numbering).

**Decisions**
- Repositories take the database as their first parameter instead of importing a global. This keeps them usable from screens (`useSQLiteContext()`), from services (backup) and later from background tasks.
- SQLite itself isn't exercised in Jest (it's a native module). The pure mapping is tested; real queries are checked by running the app.

**Checks**
- `npx tsc --noEmit` passes.
- `npx jest`: 5 suites, 53 tests passing.

**Next**
- Iteration 4: services (audio storage, capture, playback) and the real screens: Sink home, Capture, Resurface, Workbench, Fragment detail.

---

## 2026-12-04 · Entry 005 · Iteration 4: Services, components and the real screens

**What was done**
- **Schema change before first release:** `audio_uri` → `audio_path` (`audioUri` → `audioPath` in code). The database now stores the audio location *relative to the document directory* (`fragments/<id>/original.m4a`). Reason: iOS changes the app's absolute container path between updates, so absolute URIs would break playback after an update. Migration 1 was edited directly because it had never shipped; from now on migrations are append-only.
- `src/services/audio-storage.ts` (expo-file-system `File` / `Directory` / `Paths` API, SDK 58): save a finished recording into its fragment folder, copy an imported file, write/read raw bytes (for backups), delete a fragment folder, discard a temp recording, resolve a relative path into a playable URI.
- `src/services/fragment-service.ts`: use cases that combine repository + engine + files:
  - capture: `createAudioFragmentAsync` (file moved first, then row inserted), `createTextFragmentAsync`
  - resurfacing: `startResurfaceSessionAsync` (pick → log impression with score/propensity → mark shown, in one transaction), `decideOnCardAsync` (applies the engine's decision patch + records the decision; reports "workbench full")
  - `returnToSinkAsync`, `releaseFragmentAsync`, `restoreFragmentAsync`, `saveFragmentTextAsync` (adding a note to a hum makes it 'mixed'), `touchFragmentAsync`, `purgeExpiredReleasedAsync` (deletes rows + audio after 30 days)
- `src/hooks/use-focus-data.ts`: reload-on-focus data hook (ignores stale results).
- `src/hooks/use-now.ts`: `useNowMs()` reads the clock once per screen (React render must be pure).
- UI components: `AppButton` (primary / secondary / ghost, tint colour, 48dp touch target), `AudioPlayerBar` (expo-audio player with progress and time), `SinkColumn` (four depth bands with counts and slowly sinking particles, built-in Animated API), `FragmentRow`.
- Screens:
  - `index` (the Sink): water column, Dive button, Workbench n/5 button, Surface list (last 3 days only), bottom capture bar (big record button + "Line"). Purges expired released ideas on open.
  - `capture`: **recording starts as soon as the screen opens** (one-tap promise), live timer + level meter, Stop → optional note → "Let it sink" / Discard. Mono AAC 64 kbps (~0.5 MB/min). Swiping the modal away discards an unsaved take. Text mode opens the keyboard straight away.
  - `resurface`: one card at a time ("Back from the Abyss · 8 months ago · date/time"), player, text, four decisions (Rescue / Let it sink / Combine / Release), "workbench full" alert, empty and finished states.
  - `workbench`: rescued ideas with "n of 5 slots used".
  - `fragment/[fragmentId]`: edit title and text (saved on blur), play, and Sink it / Release / Restore depending on state; shows the deletion countdown for released ideas.
  - Root layout: `<SQLiteProvider>` with Suspense runs migrations before any screen; default audio mode = playback, silent-switch friendly.
- Linting: added `eslint` + `eslint-config-expo` (flat config in `eslint.config.js`). Fixed what it found: typographic apostrophes in JSX text, no `Date.now()` during render (now `useNowMs`), no ref reads during render in `SinkColumn` (animated value kept in `useState`), and the fragment editor is a child component keyed by id instead of copying props into state inside an effect.

**Decisions**
- The capture review step has no playback preview yet (the player resolves stored relative paths; the temp take is an absolute URI). Small follow-up.
- 'Combine' saves the idea to the Workbench for now; the linking UI is a later iteration.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 5 suites / 53 tests passing.
- Not yet run on a device or emulator.

**Next**
- Iteration 5: Settings screen, daily Tide notification, ZIP backup/restore, audio import, released-ideas list.

---

## 2026-12-04 · Entry 006 · Iteration 5: Tide notifications, backup/restore, import, settings

**What was done**
- `src/services/tide-notifications.ts`: daily **local** notification (expo-notifications `DAILY` trigger, fixed identifier so rescheduling replaces it, Android channel "Daily Tide"). Notification handler shows a banner without sound. `syncTideScheduleAsync(settings)` makes the schedule match the settings. The fragment is picked when the user taps, not when the notification is scheduled.
- Root layout: tapping the Tide notification opens `/resurface?mode=tide`, both while running and from a cold start (`getLastNotificationResponse`, then cleared so it doesn't re-open).
- The Tide is first armed **after the first capture** (a meaningful moment to ask for notification permission). Failures never block saving an idea.
- `src/services/backup-format.ts` (pure, tested): open ZIP format: `manifest.json` (format id, version, counts), `db.json` (snake_case rows), `fragments/<id>/original.m4a` (stored uncompressed, already AAC) and `fragments/<id>/lyric.md` (human-readable). Validation with clear messages: not a ZIP / not a Sediment backup / newer format / damaged.
- `src/services/backup-service.ts`: export to the user's chosen folder (`Directory.pickDirectoryAsync`, i.e. Android SAF / iOS Files) or to the share sheet when no folder is chosen; records `lastBackupAt`. Restore **merges**: existing ideas (same id) are left untouched, only missing ones are added; audio paths are re-derived on this phone; impressions without a fragment are skipped.
- `src/services/import-service.ts`: import one or more audio files; each keeps its original creation/modification date, so old memos land in the Abyss and can resurface on day one. The file name becomes the title.
- `src/app/settings.tsx`: Daily Tide switch + time (−/+ 30 min), backup now / choose folder / use share sheet / restore, import recordings, Released list (tap to restore), and a plain-language **privacy receipt**.
- Moved `getTitleFromFileName` to `core/labels.ts` (pure, tested).
- Tests: `src/services/__tests__/backup-format.test.ts` (round trip, rejections, markdown, file names) + import-title test.
- **Android permissions tightened** (found by inspecting the generated manifest with `npx expo config --type introspect`):
  - expo-audio `enableBackgroundPlayback: false`, `enableBackgroundRecording: false` (drops FOREGROUND_SERVICE* and the background services; the mic is only used while the capture screen is open).
  - `android.blockedPermissions`: SYSTEM_ALERT_WINDOW, READ/WRITE_EXTERNAL_STORAGE (file access goes through system pickers).
  - Verified `SEDIMENT_RELEASE=1` marks INTERNET and ACCESS_NETWORK_STATE with `tools:node="remove"`.
- Removed the iteration-1 `PlaceholderScreen` (no longer used).
- `docs/ARCHITECTURE.md` module table brought up to date.

**Decisions**
- Lint: `import/namespace` falsely reported `Notifications.AndroidImportance` as missing (it exists at runtime). Used a named import instead of disabling the rule.
- Backups are built in memory (MVP limit, documented in the service header).

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 6 suites / 60 tests passing.
- `npx expo export --platform android` bundles successfully (2.9 MB Hermes bytecode), so every import resolves.
- **Not yet run on a phone or emulator.** Recording, playback, notifications, folder backup and restore need a hands-on test (development build recommended, since folder picking and notifications behave differently in Expo Go).

**Next (iteration 6 ideas)**
- Hands-on device test pass; fix what it finds.
- Playback preview on the capture review step.
- Read real durations for imported files.
- Combine/linking UI; "Emergency search" behind one tap; scheduled auto-backup.
- Then v1.0 features from the plan: hum → notes, labelling keyboard, Collision, Taste Engine v1.

---

## 2026-12-04 · Entry 007 · Correction to Entry 006

- Entry 006 said the `PlaceholderScreen` component was removed. It wasn't: the check used to confirm nothing imported it also matched the file's own header comment, so the delete step was skipped. It is removed in this commit. Nothing imported it, so behaviour is unchanged.

**Checks**
- `npx tsc --noEmit`, `npx expo lint`, `npx jest` re-run after removal (results in the commit for this entry).

---

## 2026-12-04 · Entry 008 · Fix: imported recordings won't play; "Let it sink" seems to do nothing

**Reported (first device test, Android, Expo Go)**
- Imported recordings land in the Abyss, show up in a Dive, but can't be played.
- Tapping "Let it sink" appears to do nothing.
- The Metro terminal showed no JavaScript errors.

**Diagnosis** (from code reading; no device logs were available, so several plausible causes were fixed together, and every failure path now shows a message instead of failing silently)
1. **Every import was renamed to `original.m4a`**, whatever its real format (mp3, ogg/opus, amr, wav…). Players use the extension to pick a decoder (iOS AVPlayer strictly; Android less so), so a renamed file can be unplayable.
2. **No check that the copy worked.** A provider that hands back an unreadable or empty file (e.g. a cloud file not downloaded yet) produced an idea with an empty recording.
3. **The player failed silently.** If the file was missing or undecodable, the play button simply did nothing.
4. **Possible wrong dates:** some Android providers report file times in *seconds*. Read as milliseconds that's January 1970, which would send even a brand-new memo to the Abyss.
5. **"Let it sink" feedback was too weak.** In a Dive of 3, the next card looks almost the same as the previous one ("Back from the Abyss…"), and the confirmation was a small caption, so a successful decision looked like nothing happened. Any error in the decision was also unhandled (no alert).

**What changed**
- `src/core/audio-files.ts` (new, pure, tested): `getAudioFileExtension` (real extension → MIME type → `m4a`), `original.<ext>` naming helpers, and `normalizeFileTimestamp` (seconds → ms, implausible pre-2000 or missing dates → now, future dates clamped).
- `src/services/audio-storage.ts`: files are `original.<ext>`; imports keep their extension; copies and moves are verified non-empty (`AudioFileError`); new `doesAudioFileExist`.
- `src/services/audio-probe.ts` (new): opens a file with a silent, short-lived player to check it decodes and read its **real duration** (resolves the old `TODO(iteration-6)` about import durations). Slow loads (over 8 s) are not treated as failures.
- `src/services/import-service.ts`: copy → verify → probe → save. Undecodable or unreadable files are cleaned up and returned in `failedFiles` with a reason; Settings now lists them by name after an import.
- `src/ui/components/audio-player-bar.tsx`: shows "recording file missing" or "can't be played on this phone" instead of a dead button; logs the player's error to the dev terminal; the button is disabled while loading ("Loading…"); shows the known duration before load.
- `src/app/resurface.tsx`: a prominent animated **banner** after each decision; "Let it sink" now says when the idea will be back ("🌊 Sinking again. Back in 2 months"); each new card slides in; "Idea 2 of 3" made more visible; decision errors and session-start errors show an alert or error screen and are logged.
- `src/core/labels.ts`: `formatTimeUntil` ("in 3 weeks", "in 2 months"), tested.
- Backup format: audio entries are `fragments/<id>/original.<ext>`, so imported formats survive a backup and restore (format version unchanged: older backups only contain `original.m4a`, which is still read).
- Removed the now-unused `ORIGINAL_AUDIO_FILE_NAME` constant.

**Note for testers**
- Ideas imported **before** this fix may still be broken (wrong extension or a 1970 date). Release them, then import the files again.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 7 suites / 71 tests passing · `npx expo export --platform android` bundles.
- **Not yet re-tested on the device.** Needed: import the same files again; confirm they play, show a duration and land at the right depth; confirm the banner after "Let it sink".

---

## 2026-12-04 · Entry 009 · Device re-test blocked: "Cannot find native module"

**What happened**
- While re-testing Entry 008 in Expo Go, the app showed a red screen: `Cannot find native module 'ExpoApplication'` (pulled in by expo-notifications from `src/app/_layout.tsx`) and `Cannot find native module 'ExpoSQLite'` (from `src/app/capture.tsx`). Every route then reported "missing the required default export" because its module failed to load.
- An earlier tunnel session with the same code bundled and ran in Expo Go with only the expected notification warnings. Both modules ship inside Expo Go, so the JS bundle ran in a client that lacks SDK 58's native modules. The likely causes are an outdated or cached Expo Go, or a dev-build client. This is not a code bug in Entry 008.

**What changed**
- `npx expo-doctor` flagged a real gap: `expo-asset` is a required peer of `expo-audio` and was not installed. Installed with `npx expo install expo-asset`, which also added its config plugin to `app.json`. Without it, a development or release build could crash.

**Checks**
- `npx expo-doctor` 20/20 · `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 7 suites / 71 tests passing.

**Next**
- Re-test on the phone. First force-stop and update Expo Go, then restart Metro with a cleared cache. If Expo Go still can't load native modules, make an EAS development build. Then finish the Entry 008 re-test and push.

---

## 2026-12-04 · Entry 010 · Iteration 6: musician tools, legal pages, visual and copy pass

**Context**
- The user confirmed the Entry 008 fix works on the phone. Commits 629dd02 and 195cd96 were pushed to GitHub.
- The user asked for three things: more features musicians would like, without cluttering the app; a polished UI that doesn't look AI-generated, with plain wording; and proper legal information.

**Musician features** (each sits behind something that already exists, so no new home-screen buttons)
- **Key and tempo per idea.** Schema migration v2 adds `musical_key TEXT` and `tempo_bpm INTEGER` to `fragments`. The idea screen has one Key/Tempo row; tapping it opens a bottom sheet with a 12-note grid, a major/minor switch, tempo −/+ and a **tap-tempo** pad. Pure logic lives in `src/core/musical-details.ts` and is tested. Key and tempo appear on list rows ("Am · 92 bpm") and on resurfaced cards.
- **Practice playback.** The idea-screen player can slow down (1× → 0.75× → 0.5×, pitch preserved, so the key stays right) and loop. Tapping the progress bar jumps to that point. Resurface cards keep the plain player, so the decision stays the focus.
- **Share one idea** (Share in the idea screen header). Ideas with audio share the file with the correct MIME type through the share sheet; text-only ideas share title, key/tempo and text. Sediment still makes no network calls: the app the user picks does the sending.
- Backups carry the new columns automatically. Older backups without them restore with key and tempo empty (tested). The backup format version stays 1 because the change only adds optional fields.

**Legal**
- `src/legal/legal-documents.ts` is the single source for the Privacy Policy and Terms of Use. In the app they open from Settings → About. `node scripts/generate-legal-docs.js` (`npm run legal:generate`) writes `docs/legal/privacy-policy.md` and `docs/legal/terms-of-use.md` for the store listing. A test fails if the Markdown drifts from the in-app text.
- The policy describes only what the code does: on-device storage, no collection, the release build's missing internet permission, what each permission is used for, backups, sharing and deletion.
- **Open-source licences** screen, generated by `scripts/generate-licenses.js` (`npm run licenses:generate`) from the runtime dependencies, with full licence texts. A test fails if a dependency is added without regenerating.
- **About** screen: version, publisher (Neuva Innovations LLP), legal links and copyright.
- **Still open, needs the user:** `LEGAL_CONTACT_EMAIL` is null. Until it's set, the documents point to the store listing's contact details. There is no governing-law clause, because the jurisdiction hasn't been confirmed. Both documents should get a legal review before public release.

**Visual and copy pass**
- Direction: a studio notebook. Corner radii are smaller (4/8/12). Hairline-divided lists replace boxed cards. Times, counts, keys and tempos use monospace. Emoji on buttons and glyph icons are gone (⚙ ✎ 〰 🛟 🌊 🔗 🍂); play, pause and the chevron are drawn with views, so no icon font is needed. Uppercase letter-spaced section labels became plain headings.
- The home screen tagline became a status line ("14 ideas · Tide at 7:00 pm"). The capture button reads "Save" instead of "Let it sink", which now means only the resurface decision. Messages, empty states, alerts and the notification text were rewritten to be short and literal.
- `formatClockTime` moved from the Settings screen to `core/labels.ts` because the home screen needs it too.
- Lint (React compiler rule) forbids assigning to properties of a hook's result. expo-audio's `loop` and `shouldCorrectPitch` are writable properties, so the writes live in two small module-level helpers called only from tap handlers.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 10 suites / 89 tests passing · `npx expo export --platform android` bundles.
- **Not yet checked on the device.**

**Next**
- Device test: set key/tempo, try tap tempo, slow and loop playback, share audio and text, open each legal page. Check the migration on the existing install: ideas from before the update should open with an empty Key/Tempo row.
- From the user: support email and governing-law jurisdiction for the legal text.

---

## 2026-12-04 · Entry 011 · Iteration 7: lyrics with recordings, Listen player, Indian legal details

**Context**
- The user gave the legal contact (official@neuvainnovations.com) and said the company is Indian, based in Thrissur, Kerala. They asked for two things: store song lyrics with any audio connected to them, and use the app as a music player.

**Legal**
- `LEGAL_CONTACT_EMAIL` is set. The new `LEGAL_ENTITY_LOCATION` reads "Thrissur, Kerala, India".
- The Terms gain a governing-law section: Indian law, with courts in Thrissur, Kerala, having jurisdiction. Consumer-law rights to bring a claim where the user lives are kept.
- The Privacy Policy now ends with a contact for privacy questions or complaints, with a 30-day reply target, and says that lyrics are stored.
- The About screen shows the contact address and location. `docs/legal/` was regenerated.
- Still recommended: a review by an Indian lawyer (IT Act 2000, DPDP Act 2023, Consumer Protection Act 2019) before public release.

**Lyrics with recordings ("takes")**
- An idea can now hold any number of recordings. The first recording stays in `fragments.audio_path`, so the engines, resurface cards and imports are unchanged. Each later one is a **take**: schema migration v3 adds a `takes` table (id, fragment_id, audio_path, duration_ms, created_at, label) with `ON DELETE CASCADE`. Take files sit in the idea's folder as `take-<takeId>.<ext>`, so releasing or purging an idea still removes everything.
- The idea screen reads like a song sheet: title, main recording, key/tempo, **Lyrics**, then **Recordings**. Each take is one collapsed line that expands into a player with speed and loop, plus a delete action (confirmed, permanent). **Record** and **Add file** attach more audio.
- A lyric-only idea gets its first attached recording as its main recording, so it can resurface with sound.
- The capture screen takes `?attachTo=<fragmentId>`. In that mode the note field becomes an optional take label.
- The Write screen gains **Save and record**: it saves the lyrics, then goes straight to recording over them.
- Attached files are probed like imports; an unplayable format is rejected with a reason instead of being attached.
- **Backup format v2** carries `takes` in db.json and `fragments/<id>/take-<takeId>.<ext>` files. A take is restored only if db.json lists it for that idea. v1 backups still restore (no takes). An older app refuses a v2 backup with its "newer version" message. The restore summary counts the extra recordings it added.

**Listen (music player)**
- New `src/app/listen.tsx`, opened from the home screen ("Listen", next to Dive). Workbench moved to a row below them.
- Three sources, built by the pure, tested `engines/listen-queue.ts`:
  - **Workbench**: all recordings, main recording then takes.
  - **Last 3 days**: recent captures.
  - **Shuffle**: up to 30 random ideas from the sink, one recording each.
- Design decision: there is no "play everything" list. Shuffle plays old ideas one at a time and never shows the full list or the upcoming tracks, so the sink's resurfacing surprise survives. The other sources show "Up next".
- Player controls:
  - The queue plays back to back.
  - Previous restarts the current track after 3 seconds, as most players do.
  - Next, plus tap-to-seek on the progress bar.
  - The lyrics of the current idea stay on screen, selectable, so you can sing along.
  - "Open idea" goes to the idea screen.
- One expo-audio player is reused via `replace()`. Track ends are caught with a `playbackStatusUpdate` listener that reads the current index from a ref. Missing files are filtered out when the queue is built.
- Limitation: playback stops when the app leaves the screen or goes to the background. `enableBackgroundPlayback` is still false in app.json. Background playback with lock-screen controls needs that flag, an Android foreground-service notification, and a development build.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 11 suites / 97 tests passing · `npx expo export --platform android` bundles.
- **Not yet checked on the device.**

**Next**
- Device test:
  - Write lyrics → Save and record. Record a second take from the idea screen. Add a file.
  - Listen on each tab.
  - Back up and restore with takes.
- Decide on background playback (lock-screen controls), which needs a development build.

---

## 2026-12-04 · Entry 012 · Background playback and lock-screen controls for Listen

**Context**
- The user asked for Listen to keep playing with the screen off. Expo Go can't fully test this, so it ships with a development build setup.

**What changed**
- `app.json`: the expo-audio plugin now sets `enableBackgroundPlayback: true`. Android gets `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MEDIA_PLAYBACK` and expo-audio's `AudioControlsService`. iOS gets the `audio` background mode. Background *recording* stays off. Checked with `npx expo config --type introspect`. With `SEDIMENT_RELEASE=1`, `INTERNET` is still removed.
- Listen now plays through expo-audio's native **AudioPlaylist** (`useAudioPlaylist`), replacing the single player that JavaScript swapped tracks into.
  - Why: the playlist advances natively, so the queue keeps going while JavaScript is paused in the background.
  - Lock-screen and notification next/previous drive the playlist directly.
  - The current index now comes from the playlist status. The JS track-end listener and index ref are gone.
- Lock-screen controls: the first Play claims them with `setActiveForLockScreen` (title · take name, "Sediment", source tab as album; next/previous shown, seek buttons hidden). The title follows the current track via `updateLockScreenMetadata`, and leaving the screen clears it. All three calls are wrapped, because Expo Go lacks parts of the media session: there it plays without lock-screen controls.
- Audio mode: Listen sets `shouldPlayInBackground: true` and `interruptionMode: 'doNotMix'` (which lock-screen controls require) while open. On leaving, it restores foreground-only `mixWithOthers`. Background audio is never on anywhere else in the app.
- Privacy Policy: the Permissions section now describes background audio and the playback notification. `docs/legal/` regenerated.
- Builds: added `expo-dev-client` (licence list regenerated, now 20 packages) and `eas.json`. The profiles are `development` (dev client, internal APK), `preview` (release APK with `SEDIMENT_RELEASE=1`) and `production` (`SEDIMENT_RELEASE=1`).

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 11 suites / 97 tests passing · `npx expo-doctor` 20/20 · `npx expo export --platform android` bundles.
- **Not yet run on a device.** Background playback can only be verified in a development or preview build.

**Next**
- The user builds with `npx eas-cli@latest build --profile development --platform android`, installs the APK, then runs `npx expo start --dev-client`. Check:
  - playback continues with the screen locked and moves to the next track
  - lock-screen next/previous work
  - leaving Listen stops playback and removes the notification
- First run of `eas build` will link the project to an Expo account (adds `extra.eas.projectId` to app.json); commit that change.

---

## 2026-12-04 · Entry 013 · Fix: background playback paused on Home; first-launch agreement screen

**Background playback bug (reported on the development build)**
- Symptom: audio paused as soon as the app went to the Home screen.
- Cause: expo-audio's audio mode is a single global setting, and each `setAudioModeAsync` call replaces all of it. Android pauses every player when the app is backgrounded if `shouldPlayInBackground` is false; see `OnActivityEntersBackground` in expo-audio's `AudioModule.kt`. Only the Listen screen turned it on, and only while it was mounted. The root layout and the capture screen set the mode without the flag, which turns it off. So any playback outside Listen, and Listen after another screen had reset the mode, paused on Home.
- Fix: new `src/services/audio-session.ts` is the only place that sets the audio mode. The mode is always background playback with `doNotMix`; only `allowsRecording` changes while capturing. Root layout, capture and Listen all call `applyAudioModeAsync`.
- Every player now claims the lock-screen / notification controls when it starts playing: the idea player, take players, resurface cards and Listen. Android needs that to keep a background player alive past about 3 minutes. Each player gives the controls back when it unmounts. Lock-screen titles are passed in (idea title, take name).
- Needs re-testing on the development build: reload the JS with `r` in Metro; no new native build is needed.

**First-launch agreement**
- New `src/app/welcome.tsx`. It explains the app in two sentences and gives four plain privacy points that match the code. It links the full Privacy Policy and Terms, then asks for a checkbox ("I have read and agree…") and **Agree and continue**.
- `src/hooks/use-legal-consent.tsx` loads and stores agreement. The root layout now uses `Stack.Protected`: every app screen sits behind `hasAccepted`, the welcome screen behind `!hasAccepted`, and the legal documents stay open to both, so people can read before agreeing.
- Agreement is stored per document version: new settings `acceptedLegalVersion` (= `LEGAL_EFFECTIVE_DATE`) and `acceptedLegalAt`. Changing the documents and bumping the date asks everyone again. Nothing leaves the phone.

**Other**
- `app.json` now carries the EAS project id and the expo-audio permissions that `eas build` wrote during the first development build.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 97 tests passing.

---

## 2026-12-04 · Entry 014 · Stems mixer, videos, playlists

**Why:** the user wants Sediment to work as a library for finished songs as well as ideas: play the instruments and vocals of a song separately, keep videos with a song, and make playlists.

**Stems (separate tracks)**
- Separating a mixed WAV into vocals and instruments isn't possible offline on a phone without a large ML model, and that would break the small, offline-only design. Instead, the musician adds the tracks they exported from their DAW (vocals.wav, drums.wav…) as **stems**.
- "Stems" section on the idea page: **Add tracks** (multi-select; each file is probed and labelled from its file name), a list (long-press to delete), and **Open mixer**.
- Mixer screen `src/app/stems/[fragmentId].tsx`: one expo-audio player per stem, one transport (play/pause, tap-to-seek), and **M**ute and **S**olo on each track, using mixing-desk rules: any solo means only soloed tracks are heard. The longest track is the master. Every second, any track more than 80 ms from the master is seeked back into line. Plays in the background with lock-screen controls on the master.
- Rules live in `src/engines/stem-mix.ts` (pure, 8 tests).

**Videos**
- expo-video added (`npx expo install expo-video`, plugin in app.json). **This needs a new development build.**
- "Videos" section on the idea page: **Add video** (multi-select, copied into the idea's folder as `take-<id>.<ext>`), each row opens into a player with native controls and fullscreen. Videos aren't probed; the player reports a file it can't open.
- `src/ui/components/video-player.tsx` is shared with playlists.

**Playlists**
- Schema v4 (written earlier in this iteration): `takes.kind` ('take' | 'stem' | 'video'), plus `playlists` and `playlist_items`. An item points at an idea (main recording) or one take/video, and cascades away when that is deleted.
- Home → **Playlists** lists them and creates new ones. The playlist screen plays items in order, with previous, next and loop. Audio items report their end (new `shouldAutoPlay` / `onEnded` props on `AudioPlayerBar`); video items report `playToEnd`. **Edit** gives rename, move up/down, remove and delete.
- **Add to playlist** appears under the main recording, each take and each video. A bottom sheet offers the user's playlists or a new one.
- Ordering and resolving items to files live in `src/engines/playlist-order.ts` (pure, 5 tests). Items whose target is gone or released are skipped.

**Other changes**
- Recordings section and Listen queues use only `kind = 'take'`, so stems and videos don't show up as takes or play in Listen.
- Backup format **v3**: take rows carry `kind`; db.json adds `playlists` and `playlistItems`. Stem and video files go in the ZIP like takes. Restore merges playlists and keeps only items whose idea and take exist. v1 and v2 backups still restore. Test added.
- Play/pause glyphs moved to `src/ui/components/transport-icons.tsx`.
- Privacy Policy: lists stems, videos and playlists as stored data. Background audio now covers any player, and videos pause in the background. The docs were regenerated. Effective date unchanged (same day, not yet released).
- Licence list regenerated for expo-video.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 112 tests passing · `npx expo export --platform android` bundles.

**Next**
- New development build for expo-video: `npx eas-cli@latest build --profile development --platform android`. Then check:
  - background audio on Home (Entry 013 fix)
  - the mixer staying in sync on a 3–4 minute song
  - playlist auto-advance with the screen off
- Open source: the repository is private and has no licence. Choose a licence and make the repo public, then revise the Terms' "don't redistribute" line to match.
- The playlist player recreates the audio player per item. If gaps between items bother users, move to expo-audio's native playlist for audio-only runs.

## 2026-12-04 · Entry 015 · Open source under Apache 2.0

**Why:** the user chose the Apache License 2.0 and made the GitHub repository public. `main` is open for contributions; `release` stays the maintainer-tested Play Store branch (Entry 013 and CONTRIBUTING.md).

**Changes**
- `LICENSE`: the official Apache 2.0 text, downloaded from apache.org (sha256 `cfc7749b…3d30`).
- `NOTICE`: copyright Neuva Innovations LLP. It says the name "Sediment" and the icon are not licensed (Apache §6) and points to the third-party licence list.
- `package.json`: `"license": "Apache-2.0"`. `private: true` stays, so it is never published to npm by accident.
- Terms of Use, "Using the app": the "don't copy, resell or redistribute" clause is replaced. The code is Apache 2.0; the name and icon aren't covered; the Terms govern the store app and the licence governs the code. Docs regenerated. Effective date unchanged: same day, not yet released.
- About screen: a line saying the app is open source, with the repository address as selectable text. It is plain text, not a link, so `src/` still has no network code.
- `README.md`: a Licence section. `CONTRIBUTING.md`: the licence, the name and icon rule, and that contributions are under Apache 2.0 (§5).

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 112 tests passing.

**Next**
- Optional: protect `release` on GitHub (require a PR and passing CI) so only maintainers can merge into it.
- Bring `release` up to date from `main` after device testing (docs/RELEASING.md).

## 2026-12-04 · Entry 016 · Docs refresh: README rewrite, name in planning docs

**Why:** the repository is now public, so the README is the front page for both musicians and contributors. The planning docs still used the old working name.

**Changes**
- `README.md` rewritten:
  - what Sediment is
  - features grouped as Capture, Get ideas back, Work on songs, Listen, Keep it safe
  - why stems are exported separately rather than split
  - how to run it, including the development build, which Expo Go can't replace
  - the stack and layers, contributing and the branches, a docs table, privacy and contact, and the licence and name rule
  - It only claims what the code does. Resurfacing uses fixed weights today, and the learning Taste Engine is described as planned. Sharing sends the recording, or the text when there's no recording.
- `docs/planning/PRODUCT_PLAN.md` and `RECOMMENDATION_ENGINE.md`: "Undertow" → "Sediment" everywhere, including "Sediment Pro" and the backup file name, which now matches the real format `sediment-backup-YYYY-MM-DD-HHMM.zip`. The plan's header now says it's the original plan and points to this log for what was built.
- `docs/ARCHITECTURE.md`: the layer diagram lists the current screens (welcome, listen, stems, playlists), services and engines.
- `CLAUDE.md`: the name note now says only older DEVLOG entries use "Undertow". Those entries stay as written, since this log is append-only.

**Checks**
- Docs only; `npx jest` still passes, including the legal-docs and licence tests.

**Next**
- Device testing of Entries 013–014 on a new development build, then merge `main` into `release` (docs/RELEASING.md).

## 2026-12-04 · Entry 017 · Music player, music tools, new look

**Why:** the user wants Listen and playlists to work like a real music player (Spotify or Apple Music style), a few music tools (metronome, pitch and similar), and a UI overhaul that looks modern and hand-made, not generic.

**App-wide music player** (`src/hooks/use-music-player.tsx`)
- One queue for the whole app, kept in a provider at the root, so playback continues while the user moves between screens. Built on expo-audio's native `AudioPlaylist`, as Listen was, so tracks advance natively with the screen off.
- Shuffle reorders in JS with the current track kept first, reloads the playlist and returns to the same position. Repeat off/all/one maps to the playlist's loop mode. Speed uses the playlist's rate, which keeps pitch. Sleep timer: 15/30/45/60 minutes or end of track.
- `claimLockScreen` now pauses the previous owner. Starting a take on an idea's page pauses the music player, and the other way round, so two things never play over each other.
- Pure parts in `src/engines/music-queue.ts`: track conversion, song list, shuffle, repeat, total duration. Tested.

**Navigation and screens**
- Bottom tabs, `src/app/(tabs)/`: **Home**, **Library**, **Tools**, **Settings**, with a custom tab bar. The **mini-player** sits on top of it whenever something is queued.
- **Library** replaces the Listen screen and the playlists list:
  - Stations: Workbench, Last 3 days, Sink radio.
  - A playlist grid with New playlist.
  - **Songs**: every idea with a title and a recording, A to Z, with Play and Shuffle. Untitled hums stay in the Sink, so the Sink keeps its surprises; giving an idea a title is what makes it a song.
- **Now Playing** (`now-playing.tsx`, full-screen modal): big cover, scrubbable bar, the five transport controls, tool chips (speed, timer, lyrics, up next), and a "Practice this song" link to its page.
- **Playlist page**: album layout with a big cover, count and length, Play and Shuffle. Audio plays through the shared player; videos open full screen. Edit mode has rename (a new name dialog, since `Alert.prompt` is iOS-only), move up/down, remove and delete.
- **Home**: Record and Write as two big tiles at the top, the sink card with Dive, a Workbench row, then the last three days. The old floating capture bar would have collided with the tab bar.
- Removed: `src/app/listen.tsx` and `src/app/playlists.tsx`, both folded into Library.

**Music tools**
- **Practice panel** on every recording (`audio-player-bar.tsx`, rules in `src/engines/practice.ts`, tested):
  - Speed 1 / 0.75 / 0.5× (keeps pitch)
  - Pitch −3 to +3 semitones
  - whole-recording Loop
  - **A–B loop**: tap for A, tap for B, tap to clear, shown on the progress bar; status updates every 100 ms while practising, so jumps land close to B
  - **Click** at the song's tempo
- About pitch: expo-audio can keep pitch while changing speed, but it can't change pitch while keeping speed. ExoPlayer can do it natively, but expo-audio doesn't expose it. So pitch is tape-style (varispeed), the sheet says so, and speed and pitch are one or the other, never both.
- **Tools tab**:
  - **Metronome**: BPM with −5/−1/+1/+5, the Italian tempo marking, beats per bar 1–7, tap tempo, Start/Stop.
  - **Reference tone**: 12 notes, A = 440 Hz.
- The generated sounds (`src/core/click-track.ts`) are pure and tested:
  - The metronome is one bar of clicks as a WAV, with a whole number of samples per beat, looped by the player. That keeps time sample-accurately where a JS timer would drift. The first beat is higher.
  - The tone is a sine cut to whole cycles, so it loops without a click.
  - Files are written once to the cache (`src/services/generated-sounds.ts`) and played by `use-looping-sound.ts`, alongside the music player.
- **Not done: reverb.** expo-audio has no effects. Reverb, EQ and pitch-shift-without-tempo-change need a native audio graph such as `react-native-audio-api`. That is a big native dependency and a product decision, so it's left for the user to choose.

**New look** (`src/ui/theme.ts`)
- Warm near-black instead of deep blue, warm-white text, one **signal-orange** accent, and no gradients, glows or emoji.
- Shared type styles (`TYPE`): big tight bold screen titles, 20 pt section titles, small uppercase labels. Monospace stays for times, tempos and keys.
- Pill buttons with optional icons. A filled white play button on Now Playing. Chips and sheets with a drag handle.
- **Own icon set** (`src/ui/icons.tsx`), drawn for the app with `react-native-svg`: 24 px, 1.8 stroke, filled transport glyphs.
- **Generated cover art** (`src/core/cover-art.ts`, tested): each idea, playlist and station gets layered "strata" bands of earth colours derived from its id. Covers are recognisable and on-brand, with no images stored.
- Rows across the app (songs, ideas, queue) now lead with the cover.

**Other**
- Privacy Policy, background audio paragraph: the music player continues across screens; the metronome and tone are generated on the phone. Docs regenerated.
- Licence list regenerated for react-native-svg.
- ARCHITECTURE and README updated.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 137 tests passing · `npx expo export --platform android` bundles.
- Not checked on a device. react-native-svg is a native module, so **a new development build is needed**.

**Next**
- On a device, check:
  - the tab bar and mini-player with the safe area
  - shuffle and repeat with the screen off
  - sleep timer
  - A–B loop accuracy
  - metronome steadiness over several minutes
- Decide on effects (reverb, EQ, true pitch shift) via a native audio engine.

## 2026-12-04 · Entry 018 · Player fixes, file tags, key-coloured covers, themes, fades

Asked for: fix the glitching position bar; show more about a recording from its metadata (artist and so on); find key and tempo faster; colour themes with a custom colour; smoother audio changes; covers that follow the audio and the brand; lyrics that follow the audio. Evaluate what's possible.

**Position bar glitch**
- Causes: the thumb jumped back to the old position for a moment after a seek, status came only every 500 ms, and the old track's time showed briefly after a track change.
- Fixes:
  - `usePlaybackProgress()` in `use-music-player.tsx` gives one clamped time and duration to every screen (it falls back to the stored duration while the native one is 0).
  - Status updates every 250 ms.
  - `ProgressBar` holds the seek target until the player arrives (within 1.5 s) or for at most 2 s.
  - Now Playing keys the bar by track, so a held seek never carries over.

**File tags** (`src/engines/audio-tags.ts`, tested on hand-built files)
- Pure parser for ID3v2.2/2.3/2.4 with an ID3v1 fallback, MP4/M4A `ilst` atoms (including freeform `initialkey`), FLAC and Ogg Vorbis comments and pictures, and WAV `LIST/INFO` and `id3 ` chunks. It also reads sample rate, bit depth and channels where the format states them.
- It reads through a `ByteReader`. In the app that is an expo-file-system `FileHandle`, so only the tag bytes are read. An M4A's `moov` at the end of the file is reached by skipping atoms.
- Text decoders (Latin-1, UTF-8, UTF-16) and base64 are hand-written, to avoid depending on TextDecoder support in Hermes.
- `parseTaggedKey` (in `core/musical-details.ts`) reads "Am", "F#", "Bbmin" and Camelot codes ("8A") into the stored form.
- `services/audio-metadata.ts` keeps results in memory for the session and writes embedded artwork once to `cache/artwork/`. Nothing goes in the database: files never change after they are attached, so there is no schema change.
- Where tags are used:
  - The idea page has a **From the file** section (artist, album artist, album, year, genre, composer, comment, format line). If the tags state a key or tempo the idea doesn't have, a button offers to use them.
  - Import uses the tag title, key and tempo; attaching a main recording fills a missing key and tempo.
  - Now Playing and the mini-player show the file's artist and its artwork.

**Covers** (`src/core/cover-art.ts`, tested; drawn with react-native-svg)
- Waved strata on a 100 × 100 canvas:
  - Colours come from the key: keys go round the circle of fifths in 30° hue steps, with C at the brand's warm clay. A minor key shares its relative major's hue and sits darker.
  - Tempo sets the layers: 3 to 6 of them, rippling more as the songs get faster.
  - The id varies thickness and phase.
  - One accent-coloured line through every cover is the brand mark.
- Ideas without a key use muted earth hues. Playlists and stations keep the generated style. Embedded artwork replaces the generated cover where the screen reads tags (Now Playing, mini-player). Lists don't read tags for every row.
- `MusicTrack` now carries `musicalKey`. `COVER_PALETTE` is removed.

**Themes** (`src/core/themes.ts`, `src/core/colors.ts`, tested)
- **Ember** (the existing dark theme, default), **Paper** (light) and **Black** (OLED).
- Accent: six swatches plus the theme default, or any hex code. `onAccent` is near-black or white, whichever has more contrast. Tests check every swatch reaches at least 4.5:1, and body text on every theme 7:1.
- Every stylesheet is created when its module loads. So `ui/theme.ts` reads the stored choice synchronously from expo-sqlite's key-value store (`services/theme-preference.ts`) and builds `COLORS` once.
- Settings has an Appearance section with a live preview. **Apply** saves the choice and restarts the JS app (`reloadAppAsync`), after a confirmation, because playback stops.
- Rejected: making every style reactive. That means touching every file, for a setting changed once.
- The status bar follows the theme.
- This is the one place `ui/` reads from a service, at import time; noted in the file.

**Smoother changes** (`src/engines/volume-fade.ts`, tested)
- Equal-power fades: play 220 ms in, pause 160 ms out, manual skip 120 ms out and 200 ms in, seek 70/140 ms, sleep timer 4 s out (started early, so it has finished at the chosen time).
- A second tap during a pause fade fades back up. After a fade-out pause, the volume resets to 1, so lock-screen Play isn't silent.
- Not done: a true crossfade between tracks. That needs two players overlapping. The native playlist moves to the next track on its own (which is what keeps playback going with the screen off), so automatic transitions stay back to back.

**Evaluated, not built**
- **Key and tempo from the audio itself.** Tags give them instantly when present (most DAW and DJ exports; rarely phone memos).
  - Detecting them needs decoded samples. expo-audio doesn't expose PCM, and decoding M4A/MP3 in JS is too slow.
  - Possible paths:
    - (a) WAV-only detection in JS: onset autocorrelation for tempo, chroma with Krumhansl–Schmuckler profiles for key, on the first ~60 s.
    - (b) A native decoder (`react-native-audio-api`) for every format. The same dependency would bring reverb, EQ and true pitch shift.
- **Lyrics that follow the audio.** Automatic alignment needs a speech model, which is too big to ship offline. What fits:
  - tap-along timing (play the song and tap as each line starts);
  - importing `.lrc` files;
  - in Now Playing, the current line highlighted and the lyrics scrolled with it.
  - This needs a small schema addition (line times per idea).

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 169 tests passing · `npx expo export --platform android` bundles.
- Not checked on a device. react-native-svg (added in 017) still needs a development build if one hasn't been made since.

**Next**
- On a device, check:
  - seek and skip feel
  - fades on Bluetooth (latency)
  - tags from real files: a phone M4A, an MP3 with cover, a FLAC
  - all three themes on every screen, especially Paper, the first light theme
- Decide between lyric sync (tap-along and `.lrc`) and audio analysis (WAV-only now, or the native engine).

## 2026-12-04 · Entry 019 · Song details, colour picker, key and tempo detection, Combine

Asked for: commit and push entry 018; make metadata editable; a colour picker for the custom colour; find key, tempo and other details from the audio if possible; and one more feature for the core of the app. (Lyric sync, started just before, was set aside by this request; nothing of it was written.)

Entry 018 was committed and pushed to `main` as 39ef068.

**Song details** (schema v5)
- New nullable columns on `fragments`: `artist`, `album`, `release_year`, `genre`, `composer`. Row mappers treat them as optional, so older backups still restore.
- The idea page's "From the file" section became **Song details**:
  - each value is the user's own, or else the file tag's, marked "from the file";
  - **Edit** opens a sheet prefilled with what's shown.
- Typed details are stored on the idea. The recording file is never rewritten: writing ID3/MP4 tags back means rewriting the whole file, which risks the only copy of a recording.
- `MusicTrack.artist` carries the typed artist. Now Playing, the mini-player and the lock screen prefer it to the file's artist.

**Colour picker** (`src/ui/components/color-picker.tsx`)
- A saturation/brightness square and a hue bar, drawn with react-native-svg gradients. Dragging uses the responder system; no new library.
- The picker keeps its own hue, so dragging to grey doesn't lose it.
- In Appearance, a dashed **+** swatch opens the picker and the hex field, kept in step both ways.
- `hsvToHex` and `hexToHsv` are in `core/colors.ts`, tested (every swatch round-trips).

**Key, tempo, tuning and level from the audio**
- Checked first: expo-audio's sample listener. On Android it is the platform Visualizer: about 10 snapshots a second of 8-bit audio, with gaps between them, and it needs RECORD_AUDIO. That's too coarse and discontinuous to measure tempo or key reliably.
- So decoding uses **react-native-audio-api**'s standalone `decodeAudioData(path, 22050)`. It covers every common format.
  - Its config plugin is set to add no permissions, no foreground service and no iOS background mode. expo-audio still owns playback.
  - Its URL loading is never used. Release builds still have no INTERNET permission.
- `engines/audio-analysis.ts` (pure, tested on synthetic click tracks and chord progressions):
  - **Tempo**: spectral flux (FFT 1024, hop 256) on the middle 30 s, with its local mean removed. Autocorrelation over 50–220 BPM, weighted log-normally around 120 BPM, with parabolic peak refinement. Half and double time are offered as choices.
  - **Tuning**: the weighted circular mean of spectral peaks' offsets from equal temperament, in cents.
  - **Key**: tuning-corrected chroma from spectral peaks (FFT 8192), each frame normalised, correlated with the Krumhansl–Kessler profiles. The runner-up (often the relative key) is shown too.
  - **Level**: peak and RMS in dBFS. A peak at or above −0.3 dB is flagged as possible clipping.
  - Confidence is reported as "clear", "likely" or "a guess".
- Speed: 60 s of audio took about 1.5 s in Node after optimising (it was 4.6 s with 90 s, overlapped chroma frames and `Math.hypot`). Expect several times that in Hermes. The service yields to the UI between chunks and caches results for the session.
- On the idea page, **Find key and tempo** shows the results. **Use** copies the key and the chosen tempo.

**Combine** (the extra feature)
- It was the one unbuilt decision of the core loop. Until now it only moved the idea to the Workbench.
- `engines/combine.ts` (tested) plans it:
  - the source's recording, takes, stems and videos are copied onto the target, labelled "… · from <name>";
  - its words are appended under "— from “name” —";
  - a missing key or tempo is filled from it;
  - the source is released.
- Copies rather than moves, so restoring the original from Released brings back everything.
- `services/combine-service.ts` copies the files, then makes one transaction: insert the takes, update both ideas, and record the `combine` decision on the impression when it comes from a resurface card. If anything fails, the copied files are deleted.
- `applyDecision('combine')` now returns the release patch. It is no longer limited by a full Workbench, because the idea joins an existing one.
- Where it appears:
  - On a resurface card, **Combine** opens a picker: Workbench ideas first, then titled sinking ideas.
  - On the idea page, **Combine into another idea** does the same, then opens the target.
- New icons: `wave` and `merge`.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 194 tests passing · `npx expo export --platform android` bundles · `npx expo-doctor` 20/20.
- Licence list regenerated (react-native-audio-api, MIT).
- Not checked on a device. **A new development build is required** (react-native-audio-api is native).

**Next**
- On a device, check:
  - analysis time and accuracy on real songs and hums
  - decoding of phone M4A recordings (the `file://` versus plain-path fallback)
  - the colour picker's drag feel
  - Combine from a resurface card, then restoring the original
- Lyric sync (tap-along timing, `.lrc` import, highlighted lines in Now Playing) is still open.

## 2026-12-04 · Entry 020 · Fix duplicate React key on the idea page

First run on the new development build: Metro logged an error on every render of the idea page, pointing at `<AnalysisPanel>`. The player and the analysis panel are siblings, and both used `fragment.audioPath` as their `key`. React reports duplicate sibling keys. The panel's key is now `analysis:<path>`, so it still resets when the recording changes. Tests can't catch this because none render screens.

Also seen, not changed: an Expo Router warning that `fragment/[fragmentId]` has no `presentation` option and is shown as a modal when opened above a modal screen.

Checks: `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` passes.

## 2026-12-04 · Entry 021 · Add files from the Library, three themes, Rings covers, equaliser, Save as new song

Asked for: upload local audio from the Library page; three more themes; a different cover art style; an equaliser in Settings; saving pitch or speed changes as a new song; and one new feature alongside that.

**Library: Add audio files**
- An "Add audio files" link sits by the Songs heading. It uses the same import as Settings: original dates are kept, and the title, key and tempo come from the tags. A summary names any file that failed. Imported files have titles, so they appear under Songs straight away.

**Themes**
- Added Midnight (blue-grey, sky accent), Forest (green-grey, moss accent) and Plum (wine, rose accent). The existing test checks contrast on every theme: body text at least 7:1, secondary text at least 4.5:1.
- The theme options now wrap three to a row.

**Cover style: Rings**
- `getRingsCoverDesign` uses the same colour rules (key on the circle of fifths, minor darker, no key gives earth tones).
- It draws concentric rings round an off-centre point, like ripples from a drop:
  - ring count follows the tempo (5–8), with steadier spacing for faster songs;
  - light at the centre, darker outwards;
  - one ring in the accent colour.
- The style is stored with the theme preference (`coverStyle`) and applied the same way, with a restart. Appearance shows both styles side by side.
- Tests: the cover is stable, there are more rings when faster, the rings are ordered, the outer ring covers every corner, and colours follow the key.

**Equaliser** (`engines/equalizer.ts`, Settings → Equaliser)
- Five bands: Bass 80 Hz low shelf, peaks at 250 Hz, 1 kHz and 3.5 kHz (Q 0.9), Air 10 kHz high shelf, each ±12 dB.
- Six presets: Flat, More bass, Vocals, Bright, Warm, Small speaker.
- The panel has vertical sliders (responder system; accessible increment/decrement) and a live response curve. The curve uses the same RBJ cookbook formulas as Web Audio's BiquadFilterNode, so what's drawn is what's applied.
- Stored as the `equalizer` setting. It is normalised on read, so bad JSON can't reach the audio code.
- **Limitation:** it applies when saving a new version, not to live playback. All playback runs on expo-audio, which has no EQ or audio-graph hook. Live EQ would mean moving the music player (background playback, lock screen, fades) onto react-native-audio-api's own player. That's a larger change, left for a separate decision.

**Save as new song** (`engines/audio-render.ts`, `services/render-service.ts`)
- A "Save as new" chip appears in the practice row once speed, pitch or an A–B section is set.
- The sheet shows the new title, e.g. "Harbour Lights (−2 st)" or "(75%, 0:42–1:10)", and what changes.
- Rendering:
  - decode at 44.1 kHz;
  - render with `OfflineAudioContext` through a buffer source at the player's exact rate: `pitchCorrection` (the library's WSOLA time-stretch) when the key is kept, tape-style otherwise, matching `getPracticeRate`;
  - optional equaliser biquads;
  - in JS: fades, optional peak normalising to −1 dBFS, 16-bit WAV;
  - saved as a new idea that keeps the words and song details, with the key transposed (`transposeMusicalKey`) and the tempo scaled.
- The original is never touched. Written files are removed if saving fails.
- Recordings are limited to 20 minutes, because of memory while rendering.

**The extra feature: clips**
- With an A–B section set, the same sheet saves just that section as its own song: a riff, a chorus, a take to send to the band.
- Fading in and out is on by default for clips (600 ms; whole songs get 15 ms against clicks). "Even out the volume" is optional.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 214 tests passing (new: equaliser, render rules, rings covers, cover-style parsing) · `npx expo export --platform android` bundles.
- No new native dependency, so the current development build works.
- Not checked on a device: the OfflineAudioContext render (rate, time-stretch, filters), the time it takes for long songs, and how the slider drag feels.

**Next**
- Check rendering on the phone, with a short clip and a full song at 0.75× and at −2 semitones.
- Decide whether live EQ is worth moving the music player onto react-native-audio-api.
- Lyric sync is still open.

## 2026-12-04 · Entry 022 · Live equaliser (music player moved to react-native-audio-api), sliders no longer scroll the screen

Asked for: make the equaliser live, and fix sliders moving the screen up and down or sideways while dragged.

**Sliders and scrolling**
- Cause: on Android the native ScrollView takes over a touch once the finger moves a few pixels, whatever the JS responder asks. The position bar also let go when asked (it had no `onResponderTerminationRequest`).
- Fix: `LockableScrollView` (a drop-in ScrollView) plus `useDragScrollLock()`. A slider locks every lockable scroll view above it when a drag starts and unlocks on release or terminate. The scroll views turn `scrollEnabled` off in between. Nested locks are counted.
- Used by the position bar, the equaliser sliders and both parts of the colour picker. The screens that hold them (Settings, idea page, Now Playing, stems, resurface, playlist) now use LockableScrollView.

**Live equaliser**
- expo-audio has no way into its audio path, so the music player (Library, playlists, stations, Now Playing, mini-player) now runs on react-native-audio-api:
  - `services/music-output.ts` builds one AudioContext: the current track goes through 5 BiquadFilterNodes (the Settings bands), then a GainNode for fades, then the speaker. `setLiveEqualizer` changes filter gains on the running graph; off means every band at 0 dB.
  - Settings calls it on every slider step (`onLiveChange`) and on save. The provider loads the saved equaliser at start.
  - The provider renders one invisible `<Audio>` tag (the library's streaming file player) with the current track as its source. Each `onLoad` (new track, or the same file reloaded after it ends) is routed through the equaliser with `createMediaElementSource`, then started if playback is wanted.
  - The queue is advanced in JS on `onEnded`. Repeat one uses the tag's native loop. The end-of-track sleep timer stops there.
  - Fades now drive the GainNode instead of the player volume.
  - Status (index, time, playing) lives in a small store read with `useMusicStatus()` (useSyncExternalStore) and replaces `useAudioPlaylistStatus`. Position updates are throttled to 4 a second. The track length shown is the known duration of the idea.
  - Lock screen and notification use the library's `PlaybackNotificationManager`: play, pause, next, previous, seek, stop and dismiss.
- Config: the plugin now has `iosBackgroundMode: true`, `androidForegroundService: true`, `androidFSTypes: ["mediaPlayback"]`. The FOREGROUND_SERVICE permissions were already declared for expo-audio. Introspecting the config confirms the media service and the iOS `audio` background mode. **A new development build is required.**
- One owner of the audio session: the library is told `disableSessionManagement()`, so services/audio-session.ts (expo-audio's mode) still decides silent switch, background and recording. The new `claimAudioFocus` makes the music player and the expo-audio players (idea page, takes, stems) pause each other. When the music player takes over, it also removes the expo-audio lock-screen controls.
- Unchanged: idea-page players, takes, stems and the metronome stay on expo-audio and have no equaliser.
- Risk: this replaces the player that was tested on a device with one that hasn't been. The old version is in git (39ef068 and earlier) if it has to come back.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 214 tests passing · `npx expo export --platform android` bundles · `npx expo-doctor` 20/20.

**Next (on the phone)**
- Library playback: play, pause, skip, seek, shuffle, repeat one and all, speed, sleep timer.
- With the screen off: tracks keep advancing, and the lock-screen buttons work.
- Moving the equaliser while music plays.
- Starting a take on an idea page pauses the music, and the other way round.
- Dragging sliders on Settings, Now Playing and the idea page no longer scrolls.

## 2026-12-08 · Entry 023 · Live updates, playlist counts, tags written into files, background video, new Tools

Asked for:
- Removing three songs left a playlist showing 3 songs in the Library but 0 inside.
- The equaliser sliders moved while it was switched off.
- Edited song details, all of them including the comment, should go into the audio file.
- A song's video should play behind the music player (silent, the song's audio only).
- Lyrics that were added didn't show up.
- The app wasn't updating in real time.
- The Tools tab needed tools that are actually useful.

**Playlist counts**
- Cause: the songs were *released* (kept 30 days for restoring), so their playlist rows still existed. The Library counted rows; the playlist page skips released ideas.
- Fix: `getPlaylistSummariesAsync` counts with the same rule as `engines/playlist-order.ts`: not released, take still there, or a main recording present.

**Live updates**
- `data/data-changes.ts` wraps SQLite's update hook (`enableChangeListener` on the SQLiteProvider). One native subscription; writes are batched over 120 ms.
- `useFocusData` now also reloads on any database change while the screen is focused, so every screen using it updates live.
- The music player refreshes the queued tracks' title, subtitle, artist, lyrics, key and tempo when `fragments` changes (`refreshQueueDetails`, pure, returns the same array when nothing changed). `MusicTrack` gained `detail` (the take name) to rebuild subtitles.

**Lyrics not showing**
- Causes:
  - Now Playing showed lyrics copied into the queue when playback started.
  - The idea page saved lyrics only on blur, so leaving straight after typing could lose them.
  - Lyrics stored in imported files were never read.
- Fixes:
  - The live queue refresh above.
  - Title and lyrics autosave 700 ms after typing stops, and when the page closes.
  - The tag reader now reads lyrics (ID3 USLT, MP4 ©lyr, Vorbis LYRICS/UNSYNCEDLYRICS). Now Playing falls back to them, the idea page offers "Use the lyrics from the file", and imports copy them into the idea.

**Equaliser off = locked**
- While the switch is off, the band sliders ignore touches and accessibility actions. A preset still turns the equaliser on.

**Tags written into files**
- `engines/audio-tag-writer.ts` (pure, tested on hand-built files, read back with the reader):
  - MP3: the ID3v2 tag is kept at its version (UTF-8 in 2.4, UTF-16 in 2.3; 2.3 when there was none). Frames for other things (artwork, iTunes machine comments) are copied. ID3v1 is updated if present.
  - M4A: `moov/udta/meta/ilst` is rebuilt (created when missing; key as the `----:com.apple.iTunes:initialkey` freeform item). When moov sits before the audio, every `stco`/`co64` offset is moved by the size change. Fragmented files are refused.
  - FLAC: the VORBIS_COMMENT block is replaced or added; the vendor and other comments are kept.
  - WAV: LIST/INFO and an `id3 ` chunk (for lyrics, key, tempo, album artist) are placed before `data`, and the RIFF size is updated.
  - Ogg is refused (pages would need renumbering and new CRCs).
  - Only the fields given change; null removes a field.
- `services/file-tags-service.ts`: reads the file, rewrites it, reads the result back and checks the plain text fields, then replaces the file through a `.saving` temporary copy (moved over the original). Writes to one file are serialised. Files over 300 MB are skipped.
- When it happens:
  - Saving the Song details sheet writes the sheet's fields.
  - Closing the idea page writes any of title, lyrics, key and tempo that changed on that visit.
  - "Save as new" WAVs get the song's details too.
- Schema v6 adds `album_artist` and `comment` to fragments. The sheet now edits title, artist, album artist, album, year, genre, composer and comment (multi-line, up to 2000 characters). Imports copy every tag into the idea.
- Cached tags are dropped after a write and `useAudioMetadata` reads them again.
- Fixed along the way: `writeAudioBytes` (backup restore, Save as new) didn't wait for the asynchronous `File.write`. It is now `writeAudioBytesAsync` and checks the file isn't empty. `generated-sounds` uses `writeSync` so the player never opens a half-written file.

**Background video on Now Playing**
- The song's first video plays muted (`audioMixingMode: 'mixWithOthers'`, no notification) full screen behind the controls, under a gradient. It replaces the cover.
- It follows the music: play/pause, speed, and position. It is re-seeked when more than 1 s off, and shorter clips loop (`engines/video-sync.ts`, tested).
- A "Video" chip turns it off. `useFragmentVideos` keeps the list live.

**Tools tab, rebuilt**
- The tab is now a list; each tool has its own page under `app/tool/`:
  - **Tuner**: `engines/pitch-detection.ts` (YIN, with the rate halved above 30 kHz) on 4096-sample buffers from react-native-audio-api's AudioRecorder (`hooks/use-tuner.ts`). The needle shows the median of the last 5 readings and clears after half a second of silence. Pauses the music player; nothing is recorded. Reference notes and A4 = 430–450 Hz moved here.
  - **Metronome**: unchanged, plus a delay-time table (straight, dotted, triplet; `getNoteDurations`).
  - **Chords & keys**: `engines/chord-theory.ts`. Diatonic triads with numerals and notes, progressions (pop, doo-wop, ii–V–I, canon, minor ones), capo positions with easy shapes, and the relative key. Chords and progressions play as generated loops (`getChordLoopUri`), one bar per chord at a chosen tempo.
  - **Transpose**: chord lines (every word a chord) and [bracketed] chords are moved, keeping columns over the lyrics. Sharps, flats or usual spelling. Key guess with old → new key and a capo tip. Share, or save as an idea.
  - **Lyric pad**: syllables per line and the rhyme scheme (letters and colours) from spelling rules (`engines/lyric-tools.ts`). Save as an idea.
- Microphone wording updated for the tuner: the privacy policy (date now 2026-12-08, so the consent screen appears once more) and the iOS/Android permission text in app.json.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 277 tests passing (new: tag writer, pitch detection, chord theory, lyric tools, video sync, tagged key, note durations) · `npx expo export --platform android` bundles · `npx expo-doctor` 20/20.
- The permission text change needs a new development build (the build from entry 022 is needed anyway).
- Not checked on a device:
  - Tag writing on real recordings: an in-app M4A, an imported MP3 with artwork, a FLAC, and opening them in another player afterwards.
  - The tuner with a real instrument.
  - The background video's sync.
  - Live updates.

**Next**
- Test the list above on the phone after the new build.
- Lyric sync (timed lines) is still open; the lyrics now reach the player live, which is the base for it.

## 2026-12-08 · Entry 024 · Full-screen video, shared controls, library kept in the chosen folder

**What was asked**
- When a video plays in Now Playing, scrolling down should open a full-screen view with only the position bar and play/pause.
- Optimise the app: reuse elements, and make the same feature work the same way everywhere.
- When a Drive or cloud folder is picked, songs and app data should be saved there, not only on the phone.

**Full-screen video (Now Playing)**
- `ui/components/immersive-video.tsx`:
  - `VideoPullArea` replaces the cover's spacer while a video plays. Pulling it down past 70 px, or tapping it, opens full screen. A small "Pull down for full screen" pill follows the finger.
  - Why it drives the scroll itself: Android's native scroll view takes every vertical drag, so a pull past the top can't be seen from JS. The area takes the touch, holds the scroll lock (as sliders do) and scrolls the page by hand when pushed up, with a short glide on a quick push.
  - On iOS, pulling the whole page past the top also opens it (`onScrollEndDrag` below −70 px).
  - `ImmersiveVideoControls`: only play/pause and the position bar, plus a small down-arrow to go back. The status bar is hidden. Tapping the video hides or shows the controls. A swipe up or down, or the back button, returns to the player. A hint says how to go back for 3 s.
  - The gestures use plain responder props (`useDragResponder`), not PanResponder, so the handlers always see the latest props (the lint rule `react-hooks/refs` refused refs read inside `PanResponder.create`).
- `BackgroundVideo` takes `isFullScreen`: the whole picture (`contain`, black bars), with only the bottom darkened. Now Playing renders the same element in both views, so the video doesn't restart.
- `LockableScrollView` now passes a `ref` through (React 19 ref-as-prop) so the page can be scrolled by hand.

**Same feature, same controls**
- New shared components in `ui/components`:
  - `card`: Card, CardHeader.
  - `choice-chips`: single-choice tiles.
  - `stepper`: StepButton and the − value + Stepper.
  - `key-picker`: major/minor plus the 12 roots.
  - `tap-tempo-pad`: same rules, haptic tap and tap count.
  - `speed-sheet`.
- Where they are used:
  - Tuner, Metronome, Chords & keys, Transpose and the Lyric pad use Card and CardHeader; the Home "sink" card uses Card.
  - Tempo, concert pitch and transposing use Stepper. The tuner's buttons now stop at 430 and 450 Hz.
  - Beats per bar, spelling and key quality use ChoiceChips.
- The song's key/tempo sheet and the Chords tool share `KeyPicker`. The sheet and the metronome share `TapTempoPad`, so the metronome now has haptics and a tap count.
- One speed list for every player: `PLAYBACK_SPEEDS` (0.5–1.5×) and `formatSpeed` in `engines/practice.ts`.
  - Now Playing and the song-page player both open `SpeedSheet`.
  - Before, the song page only cycled 1 → 0.75 → 0.5.
- Tempo rules exist once: `clampBpm` and `getTapTempoBpm` were removed from `core/click-track.ts` in favour of `clampTempoBpm`, `addTempoTap` and `calculateTapTempoBpm` in `core/musical-details.ts`. Before, the metronome and the key/tempo sheet averaged taps differently. `NOTE_NAMES` is now `KEY_ROOTS`.
- `hooks/use-text-idea-actions.ts`: Transpose and the Lyric pad share Share and "Save as idea". The Lyric pad gained Share, and both now open the saved idea the same way.

**Library kept in the chosen folder**
- The folder picked in Settings (the existing `backupFolderUri` setting) now holds `Sediment library/`, kept up to date automatically. The layout is the backup format, unzipped: `manifest.json`, `db.json`, and `fragments/<id>/original.<ext>`, `take-<id>.<ext>` and `lyric.md`.
- `backup-format.ts` refactor:
  - `getBackupTextEntries` and `getBackupAudioEntries` describe the files; `packBackup` uses them.
  - `readBackupEntries` reads files from either a ZIP or a folder.
  - `mergeBackupContentsAsync` (backup-service) is the one merge, used by ZIP and folder restores.
- `engines/folder-mirror.ts` (pure, tested):
  - `planMirror` compares wanted files with what was last written.
  - Text is fingerprinted with an FNV-1a hash, recordings with size and modified time.
  - `forgetMissingFolders` rewrites idea folders that someone deleted from the cloud folder.
- `services/library-folder-service.ts`:
  - One sync at a time, with a re-run if asked during a sync.
  - Writes only changed files, removes files and folders of deleted ideas, and records what was written in `library-folder-state.json` (app documents), saved every 6 files.
  - The manifest is only rewritten when `db.json` changes.
  - When it runs: 4 s after start, 8 s after the last database change (changes to `settings` alone are ignored, because the sync writes its own time there) and straight away when the app goes to the background.
  - `useLibraryFolderSync` mounts it in the root layout.
- "Restore a folder" merges a library folder (the picked folder or the `Sediment library` folder itself), for moving to a new phone.
- Settings section is now "Library folder & backup":
  - Choose or change the folder; the first copy runs straight away and reports how many files were written.
  - Update now, Stop using this folder, Back up now (ZIP), Restore a backup, Restore a folder.
  - It shows when the folder was last updated.
- What stays on the phone: the working copy (database and recordings). SQLite and playback need fast local files that work offline, and cloud folders only accept whole-file writes through the system document provider. The text says so plainly. Sediment still has no network code; the cloud app uploads the folder.
- Fixed along the way: backup export didn't wait for the asynchronous `File.write` (folder and share-sheet copies).
- Privacy policy and terms updated for the library folder (same effective date as entry 023, not released yet); `docs/legal` regenerated.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 282 tests passing (new: folder mirror, folder layout read-back, playback speeds) · `npx expo export --platform android` bundles.
- No new native modules, so the development build from entry 023's list still applies.
- Not checked on a device:
  - Pull-down and full-screen video on Android and iOS.
  - The library folder on a real Google Drive / OneDrive folder picked through the system picker: first copy, an edit, a deleted idea, and "Restore a folder" on a clean install.
  - Large libraries: the first copy reads each recording into memory one at a time.

**Next**
- Device test of the list above.
- Lyric sync (timed lines) is still open.

## 2026-12-08 · Entry 025 · Saved accent colours, playing indicator everywhere, song-named files, light motion, fewer re-renders

Entry 024's work was committed first (`b84bc5c`) so this entry stands on its own.

**Saved custom accents**
- The colour picker now only opens from the "+" swatch. "Save colour" adds the colour as a swatch beside the presets and selects it; "Cancel" puts the previous accent back. Long-press a saved colour to remove it.
- `core/themes.ts`: `addSavedAccent` (normalises, skips presets and duplicates, keeps the newest 12), `removeSavedAccent`, `parseSavedAccents`, `isPresetAccent`. Tested.
- Stored apart from the theme under `sediment.savedAccents` (`services/theme-preference.ts`), so saving a colour needs no restart. A custom accent applied before this existed shows up as a saved swatch.

**Playing indicator across lists**
- Track ids differ by list (the Library uses the idea id, a playlist uses its item id), so a song started in one list showed nothing in the other.
- `isSameRecording` (`engines/music-queue.ts`) compares idea and file. The Library uses it. A playlist marks the exact item when it's playing from that playlist (a song can be in it twice), and otherwise every entry with the same recording.

**Library folder: files named after the song**
- `fragments/<id>/Harbour Lights.m4a` instead of `original.m4a`; takes are `Harbour Lights - <take name>.<ext>` (or `- Take` / `- Stem` / `- Video` if unnamed). Untitled ideas keep `original.<ext>`. Names are cleaned for any file system (`toSafeFileBaseName`), kept unique per folder ignoring case with " (2)", and takes are ordered by date so names stay put. Folders are still named by id, so a rename only renames the files on the next sync (the mirror writes the new name and deletes the old).
- The ZIP backup uses the same layout. Backup format is now v4; an older app refuses a v4 backup with its "update the app" message rather than restoring without audio.
- Restore finds v4 files through db.json (the same naming again) and still reads v1 to v3 names. Restored files keep their phone names (`original.<ext>`, `take-<id>.<ext>`).

**Motion** (`ui/motion.ts`)
- Short and native-driver only; all of it switches off with the phone's Reduce motion setting.
- Buttons and track rows shrink slightly while held. The mini-player eases in when music starts. Tabs cross-fade. The custom-colour panel opens and closes with a quick layout ease.
- The playing meter in track rows bounces while music plays and settles when paused.

**Lighter**
- `useCurrentTrack` and the player provider only follow the track index and play state (`useMusicStatusValue`). Before, the Library and playlist screens re-rendered their whole list 4 times a second while music played. The mini-player's progress line is now its own component.
- `CoverArt` and `TrackRow` are memoised. Now Playing's "Up next" list is a memoised component, so the queue's SVG covers no longer redraw with every position tick.
- `useFocusData` no longer runs loads side by side: a change during a load asks for one more load after it. A burst of writes (import, folder sync) is a couple of loads instead of one per write.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 287 tests passing (new: saved accents, song-named backup entries, reading old-name folders).
- Not checked on a device: the motion feel and Reduce motion, the playing indicator across Library and playlists, and a real library folder going from old names to song names (the old files should be deleted after the first sync).

**Next**
- Device test of the list above.
- Lyric sync (timed lines) is still open.

## 2026-12-08 · Entry 026 · Now Playing: livelier transport and a next-track peek

- The big play/pause button gives a little under the thumb (`usePressScale` from `ui/motion.ts`, slightly deeper than other buttons).
- Previous, play/pause and next give a light haptic tick (`expo-haptics`, already installed; failures are ignored).
- A "Next · <title>" line sits under the controls (the first track when repeating the whole queue). Tapping it opens the Up next panel. It's hidden while that panel is open or when nothing comes next.
- Checks: `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` passing. Not checked on a device: how the haptics and the press feel.

## 2026-12-08 · Entry 027 · Now Playing: compact and full lyrics, "About this song"

**Lyrics** (`ui/components/lyrics-card.tsx`). Modelled on music-player lyrics cards; the fades follow Apple Music.
- Compact: an accent-tinted card (`mixHexColors` in `core/colors.ts`, tested) with the first 6 lines in large bold type. It fades out at the bottom and has an "Expand" pill. Tapping it opens the full view.
- Full: a full-screen view in the same tint, which fades in as it opens.
  - Lines fade and rise in one after another (45 ms apart; past the 14th line they come in together).
  - The top and bottom edges fade into the background, so lines drift in and out as you scroll. Blank lines become stanza gaps. Chevron or back closes it.
  - Native-driver animation only. With Reduce motion on, the lines just appear.
- Lyrics aren't timed, so nothing follows the playback position yet (timed lyrics are still on the list).

**About this song** (`ui/components/track-details-card.tsx`)
- A credits-style card under the panels: artist, album, album artist, year, genre, composer, key, tempo, length, version (take name), file format and "Playing from".
- Details stored on the idea win over the file's tags. Empty rows are hidden. Memoised, so it doesn't redraw with the position.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 288 passing.
- Not checked on a device: the tint and text contrast on each theme, and the line fade-in.

## 2026-12-08 · Entry 028 · Fix: duplicate key warning in Now Playing

- "Encountered two children with the same key" showed in Now Playing (and stayed in the dev error log on the idea page afterwards). Entry 027 keyed the lyrics card by the track id, and the progress bar beside it in the same scroll view already used that key.
- Both keys now have a prefix (`progress:` and `lyrics:`). They still reset their component when the track changes.
- Checks: `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` passing.

## 2026-12-08 · Entry 029 · Version 0.2.0: playlists, lyrics files, new covers, support link, and folder and notification fixes

0.1.0 (commit `1d0e59a`) is the first version shared as an APK, tagged `v0.1.0`. This entry is 0.2.0: `version` 0.2.0 in `app.json` and `package.json`, and `android.versionCode` 2, so it installs over 0.1.0. Each version now has its own notes in `docs/releases/` (v0.1.0.md, v0.2.0.md), the README has a Versions table, and `Apks/README.md` explains where APKs go. APK files aren't committed (`*.apk`, `*.aab` in `.gitignore`); attach them to the GitHub release for the tag.

**Player**
- The background video is off by default. Its on/off is remembered in the key-value store (`services/player-preference.ts`). Before, it was component state that started on, so it came back every time Now Playing opened.
- Opening and closing the full-screen video fades through black (200 ms out, 320 ms in, native driver). The black layer also hides the video settling into its new size. Reduce motion switches straight away.
- Notification: the play/pause button was missing. The Android side of react-native-audio-api starts with no buttons, and `hide()` resets them all. Sediment enabled previous/next once at start and never play or pause. Now `showNotification` turns all of them on after every fresh show (`areNotificationControlsOn`, reset by `hideNotification`).

**Library folder and backups**
- Cause of "not working" and the duplicate libraries: on Android, expo-file-system's `name` is the end of the URI, an encoded document id ("primary%3AMusic%2FSediment%20library"). Comparing it with "Sediment library" never matched. Each sync therefore created a new "Sediment library (n)" folder, rewrote everything, and `replaceFile` never found the file it meant to replace.
- `services/folder-tree.ts` (moved out of the library folder service, now shared with backups) names entries by the display names from `Directory.info().files`, paired with `list()`. When the lists don't line up it reads the name from the URI (`getNameFromEntryUri`, `pairEntryNames` in `engines/folder-mirror.ts`, tested).
- The sync record moved to `library-folder-state-v2.json`. The old record described the wrong folders, so the first sync after updating writes everything once into the real "Sediment library". The old file is deleted.
- Backups to the folder are one file, "Sediment backup.zip", replaced by each backup. Dated ZIPs from 0.1.0 (`isDatedBackupFileName`, tested) are deleted only after the new backup is written. Share-sheet backups keep dated names.
- Extra "Sediment library (n)" folders made by 0.1.0 are left alone; the release notes tell people to delete them.

**Playlists: Add songs**
- Every playlist has "Add songs" (`ui/components/add-songs-sheet.tsx`). It lists every song, untitled recording, take, stem and video in the app (`buildAddableRecordings` in `engines/playlist-order.ts`, tested): songs A to Z, then untitled ideas newest first, each followed by its takes.
- Search, filters (All / Songs / Other recordings) and multi-select; items are added in the order ticked, in one transaction (`addManyToPlaylistAsync`).
- "New playlist" in the Library opens the new playlist with the picker already open (`addSongs=1`).

**Lyrics from a file**
- "Add lyrics from a file" on the song page reads .txt/.md/.lrc/.srt/.vtt (`services/lyrics-file-service.ts`). It rejects files over 512 KB or containing NUL characters.
- `parseLyricsFile` (in `engines/lyric-tools.ts`, tested) removes LRC headers and line and word time tags, subtitle numbers, timings and cue gaps, and folds blank lines.
- When the song has lyrics already, the user chooses Replace or Add below. The text autosaves and is written into the file's tags like typed lyrics.

**Covers**
- Two styles that don't use the sediment look, with the same key colours and tempo rules (`core/cover-art.ts`, tested):
  - Bars: a waveform of rounded bars on a dark ground, more and busier for faster songs; the tallest bar is the accent.
  - Blocks: a 3×3 grid (4×4 from 110 bpm) of tiles with quarter discs, half discs, discs and triangles; one figure is the accent.
- Shared `ShapesCoverDesign`. The Appearance picker wraps to two per row for the four styles.

**Support**
- "Buy us a coffee" card (`ui/components/support-card.tsx`) in Settings and on About. It hands `SUPPORT_PAGE_URL` (buymeacoffee.com/neuvainnovations) to the browser with `Linking.openURL`. That isn't network code (the no-network test still passes), and release builds still have no INTERNET permission. If nothing opens, the address is shown.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` all passing (new: entry names, dated backup names, addable recordings, lyrics files, Bars and Blocks).
- Not checked on a device:
  - the notification buttons after stop/dismiss and the fade-to-black;
  - a real Google Drive / SD-card folder (that `info().files` lines up with `list()` on each provider);
  - the support link opening the browser in a release build;
  - how the new covers look on every theme.

**Next**
- Build the 0.2.0 APK with the `preview` profile and device-test the list above.
- Tag `v0.2.0` once it's confirmed on a phone, if it wasn't tagged with the commit.

## 2026-12-08 · Entry 030 · Version is 0.1.1; keyboard-friendly typing, capped text boxes, new recording screen and app icon

**Correction to Entry 029:** the version after 0.1.0 is **0.1.1**, not 0.2.0 (the owner wants small steps). `version` is 0.1.1 in `app.json`, `package.json` and `package-lock.json`; `android.versionCode` stays 2. `docs/releases/v0.2.0.md` is now `v0.1.1.md`, and the README, `Apks/README.md`, `docs/ARCHITECTURE.md`, `docs/RELEASING.md` and the `library-folder-service.ts` comments say 0.1.1. The local `v0.2.0` tag (never pushed) is deleted; this commit is tagged `v0.1.1`. Entry 029's "0.2.0" means 0.1.1.

**Done**
- **Keyboard.** New `src/ui/components/keyboard-avoider.tsx`. The app draws edge to edge, so on Android the window no longer shrinks for the keyboard, and React Native's `KeyboardAvoidingView` was only on for iOS. `KeyboardAvoider` measures its bottom edge in the window when the keyboard shows and pads its bottom by the part the keyboard covers. A scroll view inside then shrinks, and Android scrolls the focused field back into view. It replaces `KeyboardAvoidingView` in capture, the idea page, the lyrics pad, the transpose tool, the name prompt and song details. The add-to-playlist and add-songs sheets and Settings are wrapped too (Settings also gets `keyboardShouldPersistTaps="handled"`).
- **Capped text boxes.** `TEXT_BOX_MAX_HEIGHT` (330) and `SMALL_TEXT_BOX_MAX_HEIGHT` (150) in `ui/theme.ts`. The idea body, lyrics pad and transpose input use the first; comments and capture notes use the second. Past that height, a box scrolls inside itself. The owner wrote "scroll horizontally"; text wraps, so the box scrolls vertically, which shows every line.
- **Recording screen** (`src/app/capture.tsx`, audio flow).
  - Recording: a status pill, a 64 px mono timer, and a live waveform of the last ~4.5 s from the recorder's metering, polled every 100 ms with `recorder.getStatus()`. There is Pause/Resume, and a big red stop button whose ring scales with the level (still with Reduce motion on). An ✕ stops and discards.
  - Review: the whole recording's waveform with played/unplayed shading, play/pause through `useAudioPlayer` (claims audio focus), a note, and Discard/Save.
  - New pure helpers in `src/engines/recording-waveform.ts` (`normalizeMeterLevel`, `getLiveBars`, `summarizeLevels`) with tests.
- **App icon.** The placeholder "A" without a crossbar is replaced: an ember dot (the idea) above four waved sediment layers, the top one edged with the ember accent line, on #07131A. It follows the cover-art brand mark. `scripts/generate-icon.js` renders every asset (icon, favicon, Android adaptive foreground/background/monochrome, splash) with pngjs; the adaptive layers keep the mark inside the centre safe zone.

**Not verified on a phone yet**
- The keyboard padding on Android (in sheets especially) and on iOS.
- Metering levels on a real microphone (the waveform shape depends on them).
- The icon under different launcher masks.

**Next**
- Build the 0.1.1 APK with the `preview` profile and device-test the list above and Entry 029's list.

## 2026-12-08 · Entry 031 · 0.1.1 fixes: video names, the player's gradient, support badges, songs in pages

Still version 0.1.1 (the owner asked for these in the same version).

**Done**
- **"msf:1000454829" names.** On Android some pickers return a document id instead of the file's name, and `attachVideosAsync` used it as the video's label, so "Add songs" listed videos as "▶ msf:1000454829". New `isDocumentIdName` in `core/audio-files.ts` (an `msf:`/`video:`/`document:`… id, or six or more digits). `getLabelFromFileName` returns null for one, and `rowToTake` drops such stored labels, so existing videos show their default name "Video" everywhere without a migration.
- **The player's gradient.** Correction to Entry 029: the owner meant a gradient over the background video, not a fade to black on the full-screen switch. The blackout animation is removed (the switch is immediate again). `BackgroundVideo` takes `scrimTop`, the title's measured window position. The scrim is a light shade at the top for the top bar, clear down to 40 px above the title, then fades to the theme's background colour, 85% at 120 px below the title and solid from 230 px. Full screen still only darkens the bottom.
  - The "lyrics" seen behind the controls in the owner's screenshot were text inside the video itself; the gradient now covers them.
- **Support badges.** `ui/components/support-badge.tsx`: a small "Enjoying Sediment? Buy us a coffee" pill with ✕, under the Library title, above the Tools footnote and at the end of the player. `engines/support-badge.ts` decides when: never on the first day, then after being closed or tapped a place stays quiet for 5 (Library), 7 (Tools) or 9 (player) days. The places differ so it doesn't appear everywhere at once. Times are kept in the kv-store (`services/support-badge-preference.ts`).
- **Songs in pages.** `engines/pagination.ts` (`SONGS_PER_PAGE` 25, `getPageCount`, `clampPage`, `getPageItems`). The Library shows one page with Previous / "26–50 of 80" / Next under it. Play and Shuffle and tapping a song still queue every song (the index is offset by the page start). A `chevron-left` icon was added.
- Tests for the pagination, the badge timing and the document-id names (317 passing).

**Not verified on a phone yet**
- How the gradient sits on different screen sizes, and on light themes.
- That the badge's first-day delay starts on the first launch after updating.

**Next**
- Build the 0.1.1 APK and device-test this and Entry 030's list.

## 2026-12-09 · Entry 032 · Version 0.1.2: synced lyrics, stems in the player, one backup ZIP, picker names, the after-update freeze

`version` 0.1.2 in `app.json`, `package.json` and `package-lock.json`; `android.versionCode` 3 (it was still 2 in 0.1.1, so 0.1.2 must be higher to install over it). Notes in `docs/releases/v0.1.2.md`; README, `Apks/README.md`, `docs/RELEASING.md` and `docs/ARCHITECTURE.md` updated.

**Buttons stop working after updating (fix)**
- Cause found in the code, not on a device: 0.1.1 renamed the folder-sync record to `library-folder-state-v2.json`, so the first sync after an update rewrote the whole library into the folder. Each file meant synchronous document-provider calls (`list`, `info`, `delete`, `createFile`) on the JS thread, plus reading every recording. On a fresh install there is no folder, hence no freeze. Taps queued behind that work looked like "random" dead buttons.
- The folder sync is gone (below). The backup ZIP is built by `packBackupInStepsAsync` (`services/backup-format.ts`): fflate's streaming `Zip`, recordings stored as-is, read one at a time and pushed in 256 KB slices with `setTimeout(0)` between, so the UI gets a turn.

**Backup: one ZIP, replaced (`services/backup-service.ts`, rewritten)**
- Only two copies: the phone's working copy and `Sediment backup.zip` in the picked folder. "Back up now" and the automatic backup write that same file (`writeFolderBackupAsync`, one at a time). Automatic: 60 s after the last data change and when the app goes to the background; a `backup-pending.json` marker in documents survives restarts (caught up 20 s after opening).
- After a successful write: dated ZIPs, `Sediment backup (n).zip` and `Sediment library` / `Sediment library (n)` folders that contain `manifest.json` or `fragments/` are deleted; the old state files too. Other folders are never touched.
- Choosing a folder (`pickBackupFolderAsync`) looks for a backup ZIP, or a 0.1.1 library folder, and reads its manifest. Settings asks Restore / Start new / Cancel. Restore merges, then this phone's ZIP replaces the old one. Start new sets the new `backupFolderName` setting to "Sediment <date time>", a subfolder for this phone.
- Restore from ZIP uses the new picker; Restore from folder takes a folder holding the ZIP or an old library folder.
- Removed `services/library-folder-service.ts` and `hooks/use-library-folder-sync.ts`; `hooks/use-automatic-backup.ts` replaces the hook. The mirror planner in `engines/folder-mirror.ts` is unused now (TODO to remove); its entry-name helpers are still used by `FolderTree`. Settings' section is now "Backup".
- Backup format version stays 4: `synced_lyrics` is an optional row field.

**Real file names when adding audio (fix)**
- New `services/file-picker.ts` (`pickFilesAsync`, `releasePickedFiles`) on expo-document-picker, which asks the provider for the display name. `File.pickFileAsync`'s `name` was the URI's end, often "msf:1000…". Used by import, attach audio/take, stems, videos and restore from ZIP. `choosePickedFileName` (`core/audio-files.ts`, tested) skips document ids and decodes URI names. Import dates now come from the picker's last-modified time (the cached copy's own dates are new).
- Titles already stored as "msf:…" are left; the release notes say to rename them.

**Synced lyrics**
- Schema v7: `fragments.synced_lyrics` (LRC text). Carried through `Fragment`, rows, the backup and `MusicTrack.syncedLyrics` (refreshed while playing).
- `engines/lyric-sync.ts` (tested): LRC parse (several tags per line, offset, word tags dropped) and format, SRT/VTT cues, active line by binary search, and the sync screen's rules (saved times kept for unchanged lines, a re-tap clears later times that would run backwards).
- `app/lyrics-sync/[fragmentId].tsx`: plays the main recording with expo-audio (takes audio focus), a big tap button showing the next line, line list (tap to redo from a line, jumps 2 s before it), back 5 s, back a line, start over, save, remove timing. Taps take 150 ms off for reaction time.
- Entry points: "Sync lyrics to the recording" on the song page (needs audio and lyrics), and a "Sync" pill on the player's lyrics card. Adding a timed .lrc/.srt/.vtt file sets the timing too, when its words replace the song's.
- `LyricsCard`: with timings, the compact card shows the lines around the active one; the full view lights the active line, follows the song (paused 4 s after a manual scroll), and tapping a line seeks. Only for the main recording (a take has its own timing).

**Stems in the player**
- Now Playing, video off, main recording with stems: a column of stem buttons each side of the cover (`splitStemsForSides`), short labels (`getStemButtonLabel`). Lit = audible. First tap switches to stems with that one off (`toggleStemInMix`); "Stems · Full mix" on the cover returns to the file.
- `use-music-player.tsx`: the main Audio tag keeps playing `muted` (volume is applied on the file source node, before the graph) as the clock; a hidden `StemAudio` tag per stem on the same AudioContext, routed through the equaliser (`routeStemThroughEqualizer` in `services/music-output.ts`), follows play/pause and seeks, and is re-seeked past 80 ms drift each second from an estimate of the main tag's position (`estimatePositionSeconds`, tested). A stem shorter than the song stops at its end and restarts when the song goes back into it. The mix belongs to one track id.

**Player layout**
- The first screen is the cover/video area plus the controls block (title, position, transport, next line, chips): the scroll view's height and the controls' height are measured, and the cover/video area takes the rest (cover at least 160 px). Lyrics, the queue, details and Practice are below the fold. The Lyrics and Up next chips (and the Next line) also scroll to the panel. The Next line now always keeps its space so the layout doesn't jump.

**Checks**
- `npx tsc --noEmit` passes · `npx expo lint` clean · `npx jest` 33 suites, all passing (new: picker names, step packer and leftovers, stem toggles, lyric sync).
- The local `.expo/types/router.d.ts` (generated, git-ignored) was extended by hand for the new route; `expo start` regenerates it.

**Not verified on a phone yet**
- That expo-document-picker returns display names on the Android providers that gave "msf:" ids (Downloads, Recent, Drive).
- The ZIP write/replace and the leftover clean-up on Google Drive and SD-card folders; the Restore / Start new prompt on a second phone.
- That a muted main Audio tag plus stem tags stay in time on a real device, and how the drift re-seeks sound.
- The first-screen sizing on short and tall screens, with and without stems and video.
- Whether the after-update freeze is fully gone (the cause above is the likely one, found by reading the code).

**Next**
- Build the 0.1.2 APK with the `preview` profile, device-test the list above, tag `v0.1.2`.
- Remove the unused mirror planner from `engines/folder-mirror.ts`.
