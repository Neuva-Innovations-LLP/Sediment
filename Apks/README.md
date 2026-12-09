# Apks

Built Android apps to share, one per version, named like `Sediment-0.1.0.apk`.

The APK files themselves are not committed (they are large binaries; `*.apk` is in `.gitignore`). To share a version publicly, attach its APK to the GitHub release for its tag (`v0.1.0`, `v0.1.1`…).

| Version | Tag | Release notes |
|---|---|---|
| 0.1.0 | `v0.1.0` | [docs/releases/v0.1.0.md](../docs/releases/v0.1.0.md) |
| 0.1.1 | `v0.1.1` | [docs/releases/v0.1.1.md](../docs/releases/v0.1.1.md) |
| 0.1.2 | `v0.1.2` | [docs/releases/v0.1.2.md](../docs/releases/v0.1.2.md) |

Build the APK for the current version:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Each version needs a higher `android.versionCode` in `app.json`, or phones refuse to install it over the previous one.
