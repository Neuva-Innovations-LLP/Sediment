# Sediment

**An offline vault for musicians' unfinished ideas.** Capture a hum or a lyric line in one tap. Ideas sink out of sight so there's no clutter, then resurface weeks or months later, when you can hear them fresh.

- No account, no cloud, no internet permission, no AI touching your lyrics.
- Backups are plain ZIP files (audio + markdown) that you own.

## Run it

```bash
npm install
npx expo start          # open in Expo Go or a development build
npm test                # unit tests
npm run typecheck       # TypeScript
```

Android release build without the INTERNET permission:

```bash
SEDIMENT_RELEASE=1 npx expo prebuild --clean
```

## Branches

- **`main`**: open development. Pull requests go here.
- **`release`**: the version on the Play Store. Only maintainer-tested changes.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/RELEASING.md](docs/RELEASING.md).

## Docs

| Doc | What's in it |
|---|---|
| [docs/DEVLOG.md](docs/DEVLOG.md) | Append-only log of everything built, decision by decision |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is structured |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Naming, units, comments, layer rules |
| [docs/planning/PRODUCT_PLAN.md](docs/planning/PRODUCT_PLAN.md) | Product plan (written under the working name "Undertow") |
| [docs/planning/RECOMMENDATION_ENGINE.md](docs/planning/RECOMMENDATION_ENGINE.md) | On-device personalisation design |

© Neuva Innovations LLP

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). The name "Sediment" and its icon
are not covered by the licence: please use your own if you publish a build.
