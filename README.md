# Sediment

**An offline vault for musicians' song ideas, and a library for the finished songs.**

Record a hum or write a lyric line in one tap. Ideas sink out of sight, so there's no growing list to feel guilty about, then resurface weeks or months later, when you can hear them fresh. Ideas worth working on move to a small Workbench, where they collect lyrics, takes, stems and videos until they become songs.

- Works fully offline. No account, no cloud, no ads, no analytics. Release builds don't even have the internet permission.
- Your recordings and lyrics never leave the phone unless you share them or make a backup.
- Backups are plain ZIP files (audio, video, markdown, JSON) that you can open without the app.
- Open source under the Apache License 2.0.

Made by Neuva Innovations LLP, Thrissur, Kerala, India.

## What it does

**Capture and forget**
- **Record** or **Write** from the home screen, one tap away.
- New ideas stay on the Surface for three days, then sink through deeper layers as they age.
- **Import** old voice memos with their original dates, so years of recordings sink into the right place.

**Get ideas back**
- **Dive** brings up three old ideas at once. Keep one, send it back down, or release it.
- A daily **Tide** notification at a time you choose offers one idea to hear.
- What comes back is chosen by age, how often you've seen it and how you decided last time, with some randomness kept in on purpose. Personalisation that learns from your choices on the phone is planned ([design](docs/planning/RECOMMENDATION_ENGINE.md)).

**Work on songs**
- The **Workbench** holds up to five ideas you're actively working on.
- Each idea is a song sheet: title, lyrics and chords, key and tempo, and the main recording.
- **File info**: recordings from a DAW or another app show what their tags say (artist, album, year, genre, composer, comment, format). A key or tempo in the tags fills the idea's own, and imports take their title from the tags.
- **Takes**: record or attach more versions of the same song.
- **Practice tools** on every recording: slow down without changing the key, shift pitch by semitones (tape-style), loop the whole thing or just an A–B section, and play a click at the song's tempo.
- **Stems**: add the separate tracks exported from your DAW (vocals, guitar, drums…). The mixer plays them in sync, with mute and solo on each track.
- **Videos**: keep rehearsal clips or live takes with the song.
- **Share** an idea to another app: the recording if it has one, otherwise the title and text.

**Library: use it as a music player**
- Every idea you give a title becomes a **song** in the Library. Untitled hums stay in the Sink.
- **Stations**: Workbench, Last 3 days, and Sink radio (old ideas, one at a time).
- **Playlists** mix songs, takes and videos into a running order: a set list, a demo order, an EP.
- A **mini-player** stays above the tabs. **Now Playing** has shuffle, repeat, speed, a sleep timer, lyrics and the queue. Playback continues with the screen off, with lock-screen controls.
- Play, pause, skips and seeks fade briefly instead of cutting, and the sleep timer fades out.
- **Covers**: a file's own artwork is shown when it has one. Otherwise each song gets generated layers of sediment, coloured by its key and layered by its tempo, with the app's accent line through it.

**Tools**
- **Metronome** with tap tempo and accented first beat. It's a sample-accurate loop, so it keeps time.
- **Reference tone** for any note (A = 440 Hz), to tune or find the key.

**Make it yours**
- Three colour themes (Ember, Paper, Black) and any accent colour, from swatches or a hex code.

**Keep it safe**
- **Backup** to a folder you choose (for example one your Drive or Syncthing app syncs) or through the share sheet. Restore merges and never overwrites.
- **Release** deletes an idea after 30 days, and you can restore it until then.

Splitting a mixed song into vocals and instruments isn't possible offline without a large AI model, so Sediment plays stems that you export separately instead. Effects such as reverb and pitch shifting that keeps the tempo need a native audio engine, which isn't in the app yet. The same engine would let Sediment detect key and tempo from the audio itself; today they come from the file's tags or from you.

## Run it

Requirements: Node 22 and an Android or iOS phone.

```bash
npm install
npx expo start          # then open the app in a development build
```

The app uses native modules that Expo Go doesn't include (background audio, video, SVG). Install a development build, and make a new one whenever a native library is added:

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

Expo SDK 58, React Native, TypeScript (strict), Expo Router, expo-sqlite, expo-audio, expo-video, expo-file-system, react-native-svg.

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
| [docs/planning/PRODUCT_PLAN.md](docs/planning/PRODUCT_PLAN.md) | The original product plan |
| [docs/planning/RECOMMENDATION_ENGINE.md](docs/planning/RECOMMENDATION_ENGINE.md) | On-device personalisation design |
| [docs/legal/](docs/legal/) | Privacy Policy and Terms of Use (generated from `src/legal/legal-documents.ts`) |

## Privacy and contact

Sediment collects nothing. The full [Privacy Policy](docs/legal/privacy-policy.md) and [Terms of Use](docs/legal/terms-of-use.md) are also shown in the app. Questions: official@neuvainnovations.com.

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

The name "Sediment" and its icon identify the official app and aren't covered by the licence. If you publish your own build, use your own name and icon.

© 2026 Neuva Innovations LLP
