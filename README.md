# Sediment

**An offline vault for musicians' song ideas, and a library for the finished songs.**

Record a hum or write a lyric line in one tap. Ideas sink out of sight, so there's no growing list to feel guilty about, then resurface weeks or months later, when you can hear them fresh. Ideas worth working on move to a small Workbench, where they collect lyrics, takes, stems and videos until they become songs.

- Works fully offline. No account, no cloud, no ads, no analytics. Release builds don't even have the internet permission.
- Your recordings and lyrics never leave the phone unless you share them, make a backup, or pick a library folder.
- Backups are plain ZIP files (audio, video, markdown, JSON) that you can open without the app.
- Open source under the Apache License 2.0.

Made by Neuva Innovations LLP, Thrissur, Kerala, India.

## Versions

| Version | What changed | Git tag |
|---|---|---|
| **0.1.2** (current) | Synced lyrics (tap along to time each line, or load a timed .lrc/.srt), stem buttons beside the cover in the player, a player whose first screen is just the cover or video and the controls, one backup ZIP in your folder that replaces itself (with restore on a new phone), real file names when adding audio, and a fix for buttons that stopped answering after updating | `v0.1.2` |
| 0.1.1 | A new app icon and recording screen, fields that stay above the keyboard, text boxes that scroll past a maximum height, add songs to playlists from inside the app, lyrics from a file, Bars and Blocks covers, a support link and occasional support badges, songs in pages, video off by default that fades into the background under the controls, one replacing backup, and fixes for the notification play button and the Android library folder | `v0.1.1` |
| 0.1.0 | The first shared APK | `v0.1.0` |

Each version has its own notes: [0.1.2](docs/releases/v0.1.2.md) · [0.1.1](docs/releases/v0.1.1.md) · [0.1.0](docs/releases/v0.1.0.md). APKs are shared outside git (see [Apks/README.md](Apks/README.md)).

If Sediment helps your music, you can [buy the team a coffee](https://buymeacoffee.com/neuvainnovations). All of it goes to the developers.

## What it does

**Capture and forget**
- **Record** or **Write** from the home screen, one tap away.
- New ideas stay on the Surface for three days, then sink through deeper layers as they age.
- **Import** old voice memos with their original dates, so years of recordings sink into the right place.

**Get ideas back**
- **Dive** brings up three old ideas at once. Keep one, send it back down, combine it into another idea, or release it.
- **Combine** joins an old idea into a Workbench song (or any titled idea): its recordings become takes, its words are added under the lyrics, and the original stays restorable for 30 days.
- A daily **Tide** notification at a time you choose offers one idea to hear.
- What comes back is chosen by age, how often you've seen it and how you decided last time, with some randomness kept in on purpose. Personalisation that learns from your choices on the phone is planned ([design](docs/planning/RECOMMENDATION_ENGINE.md)).

**Work on songs**
- The **Workbench** holds up to five ideas you're actively working on.
- Each idea is a song sheet: title, lyrics and chords, key and tempo, and the main recording. Lyrics can be typed or read from a .txt, .lrc or .srt file (timestamps are removed).
- **Song details**: title, artist, album artist, album, year, genre, composer and comment, filled from the recording file's tags and editable. Saving writes them back into the file (MP3, M4A, FLAC and WAV), along with the lyrics, key and tempo, so other apps show the same details. Imports take every tag, lyrics included.
- **Find key and tempo**: Sediment listens to the recording on the phone and suggests the key, the tempo (with half and double time), how far the tuning is from A = 440, and the level (with a clipping warning).
- **Takes**: record or attach more versions of the same song.
- **Practice tools** on every recording: slow down without changing the key, shift pitch by semitones (tape-style), loop the whole thing or just an A–B section, and play a click at the song's tempo.
- **Save as new song**: keep a slowed-down or transposed version, or cut the A–B section out as its own clip, with fades, evened-out volume and the equaliser if you like. The key and tempo follow the change; the original stays as it is.
- **Stems**: add the separate tracks exported from your DAW (vocals, guitar, drums…). The mixer plays them in sync, with mute and solo on each track.
- **Videos**: keep rehearsal clips or live takes with the song.
- **Share** an idea to another app: the recording if it has one, otherwise the title and text.

**Library: use it as a music player**
- Every idea you give a title becomes a **song** in the Library. Untitled hums stay in the Sink.
- **Add audio files** from the phone straight from the Library.
- **Stations**: Workbench, Last 3 days, and Sink radio (old ideas, one at a time).
- **Playlists** mix songs, takes and videos into a running order: a set list, a demo order, an EP. **Add songs** picks from everything already in the app (songs, untitled recordings, takes, videos), with search.
- A **mini-player** stays above the tabs. **Now Playing** has shuffle, repeat, speed, a sleep timer, lyrics and the queue. A song's attached video can play silently behind it, in time with the music (off until you turn it on; the choice is remembered). From the title down, it fades into the background colour so the controls stay readable. Pull it down for the full-screen video, with just the position bar and play/pause. Playback continues with the screen off, with lock-screen and notification controls (previous, play/pause, next).
- Everything updates live: edit a title, lyrics or a playlist and every open screen, the mini-player and Now Playing change straight away.
- Play, pause, skips and seeks fade briefly instead of cutting, and the sleep timer fades out.
- **Covers**: a file's own artwork is shown when it has one. Otherwise each song gets a generated cover coloured by its key and shaped by its tempo, with one touch of the accent colour: Layers of sediment, Rings, Bars (a waveform) or Blocks (geometric tiles).

**Tools**
- **Tuner**: play or sing a note and the microphone shows how many cents off it is. Reference notes to tune by ear, and concert pitch from 430 to 450 Hz.
- **Metronome** with tap tempo and accented first beat (a sample-accurate loop, so it keeps time), plus delay times for any tempo.
- **Chords & keys**: the seven chords of any key, progressions you can hear at your tempo, and where to put a capo.
- **Transpose**: paste a chord sheet and move it to a key that suits your voice. Lyrics stay as they are.
- **Lyric pad**: syllables per line and the rhyme scheme as you write, then share it or save it as an idea.

**Make it yours**
- Six colour themes (Ember, Paper, Black, Midnight, Forest, Plum) and any accent colour: a swatch, the colour picker, or a hex code.
- Four cover styles: Layers, Rings, Bars and Blocks.
- A five-band **equaliser** with presets, live on the music player and used when you save a new version of a recording.

**Keep it safe**
- **Library folder**: pick a folder in Google Drive, OneDrive, Dropbox, iCloud Drive or Syncthing and Sediment keeps your whole library there (recordings, videos, lyrics, details, playlists), updated by itself after each change. The phone keeps its working copy so everything works offline; the cloud app does the uploading.
- **Backup** as one ZIP to that folder ("Sediment backup.zip", replaced by each new backup) or through the share sheet. Restore from a ZIP or a library folder merges and never overwrites.
- **Release** deletes an idea after 30 days, and you can restore it until then.

Splitting a mixed song into vocals and instruments isn't possible offline without a large AI model, so Sediment plays stems that you export separately instead. Effects such as reverb and pitch shifting that keeps the tempo need a native audio engine, which isn't in the app yet.

## Run it

Requirements: Node 22 and an Android or iOS phone.

```bash
npm install
npx expo start          # then open the app in a development build
```

The app uses native modules that Expo Go doesn't include (background audio, video, SVG, audio decoding). Install a development build, and make a new one whenever a native library is added:

```bash
npx eas-cli@latest build --profile development --platform android
npx expo start --dev-client
```

Checks (CI runs the same ones on every pull request):

```bash
npm run typecheck
npm run lint
npm test
```

Release build without the INTERNET permission:

```bash
SEDIMENT_RELEASE=1 npx expo prebuild --clean
```

## How it's built

Expo SDK 58, React Native, TypeScript (strict), Expo Router, expo-sqlite, expo-audio, expo-video, expo-file-system, react-native-svg, react-native-audio-api (decoding and offline rendering only: key and tempo detection, saving new versions).

```
src/app       screens (Expo Router)
src/ui        theme and components
src/hooks     data loading, consent, the app-wide music player
src/services  files, audio session, backup, import, takes, playlists
src/data      SQLite migrations and repositories
src/engines   pure, tested logic: sink, resurfacing, music queue, practice, stem mix, playlists
src/core      types, constants, helpers
```

Pure logic sits in `src/engines` and `src/core` and is unit-tested. There is no network code anywhere in `src/`. Details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

Pull requests are welcome.

- **`main`**: open development. Send pull requests here.
- **`release`**: the version on the Play Store. Maintainers move changes here after testing them on devices, so there is always a stable version.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start. It covers the ground rules (offline only, no clutter, plain wording) and how to run the checks. Releases follow [docs/RELEASING.md](docs/RELEASING.md).

## Docs

| Doc | What's in it |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is structured, module by module |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Naming, units, comments, layer rules |
| [docs/DEVLOG.md](docs/DEVLOG.md) | Append-only log of everything built, decision by decision |
| [docs/RELEASING.md](docs/RELEASING.md) | Testing and shipping a Play Store release |
| [docs/releases/](docs/releases/) | Notes for each version (0.1.0, 0.1.1, 0.1.2) |
| [docs/planning/PRODUCT_PLAN.md](docs/planning/PRODUCT_PLAN.md) | The original product plan |
| [docs/planning/RECOMMENDATION_ENGINE.md](docs/planning/RECOMMENDATION_ENGINE.md) | On-device personalisation design |
| [docs/legal/](docs/legal/) | Privacy Policy and Terms of Use (generated from `src/legal/legal-documents.ts`) |

## Privacy and contact

Sediment collects nothing. The full [Privacy Policy](docs/legal/privacy-policy.md) and [Terms of Use](docs/legal/terms-of-use.md) are also shown in the app. Questions: official@neuvainnovations.com.

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

The name "Sediment" and its icon identify the official app and aren't covered by the licence. If you publish your own build, use your own name and icon.

© 2026 Neuva Innovations LLP
