# Contributing to Sediment

Thanks for helping. Sediment is an offline idea vault for musicians: it records
hums, riffs, lyrics and takes, lets them sink out of sight, and brings them back
later. Changes should keep it small, fast, private and calm.

## Branches

| Branch | What it is | Who merges |
|---|---|---|
| `main` | Open development. All pull requests go here. May contain untested work. | Maintainers, after review and green CI |
| `release` | What is on the Play Store. Only changes that maintainers have tested on real devices. | Maintainers only |

Flow: **your fork → pull request to `main` → review → maintainers test on devices → merged into `release` → store build.**
So `release` is always a version people can rely on, and `main` is where new ideas land.
See [docs/RELEASING.md](docs/RELEASING.md) for the maintainers' side.

## Ground rules

1. **Offline only.** No network code in `src/`. A test (`src/__tests__/no-network.test.ts`) enforces it.
2. **Don't clutter the home screen.** New features go behind something that already exists (the idea screen, Listen, Settings).
3. **Follow [docs/CONVENTIONS.md](docs/CONVENTIONS.md)**: kebab-case files, camelCase variables, `is`/`has` booleans, `Async` suffix on promises, epoch-ms `At` timestamps, `Ms` durations, a header comment in every file, JSDoc on exports.
4. **Layers:** `core` → `engines` → `data` → `services` → `hooks`/`ui` → `app`. Pure logic goes in `core` or `engines`, with tests.
5. **Plain words in the UI.** Short, literal labels. No emoji on buttons.
6. **Log your work.** Add a dated entry at the bottom of [docs/DEVLOG.md](docs/DEVLOG.md). The devlog is append-only: never edit or delete an earlier entry.
7. **Privacy text must stay true.** If your change alters what the app stores, asks for or shows, update `src/legal/legal-documents.ts` and run `npm run legal:generate`.

## Running it

```bash
npm install
npx expo start                 # Expo Go (no background audio)
npx tsc --noEmit && npx expo lint && npx jest
```

Background audio, lock-screen controls and some native features need a development build:

```bash
npx eas-cli@latest build --profile development --platform android
npx expo start --dev-client
```

Add native libraries with `npx expo install <package>`, never `npm install`, so versions match the Expo SDK.
After adding or upgrading a dependency, run `npm run licenses:generate`.

## Name and icon

The code is open source under the [Apache License 2.0](LICENSE). The name "Sediment" and its icon
identify the official app published by Neuva Innovations LLP; the licence doesn't grant rights to them
(section 6, see [NOTICE](NOTICE)). If you publish your own build, use a different name and icon.

By opening a pull request you agree that your contribution is licensed under the Apache License 2.0
(section 5 of the licence).
