# Releasing Sediment

How a change gets from `main` (open development) to the Play Store (`release`).

## 1. Pick what goes out

- Decide which merged pull requests on `main` are ready.
- Usually `release` simply catches up with a tested `main`. To ship only some fixes, cherry-pick them onto `release` instead.

## 2. Test on devices

On at least one Android phone, using a **preview** build (release settings, no internet permission):

```bash
npx eas-cli@latest build --profile preview --platform android
```

Smoke test:
- **Record and capture:** record, write, Save and record, add a take, add a file.
- **Resurface:** Dive and resurface decisions (Rescue, Let it sink, Combine, Release).
- **Playback:** Listen on each tab, with the screen locked; lock-screen next/previous.
- **Backup:** back up, then restore on a second install.
- **First launch:** the agreement screen appears on a fresh install.
- **Upgrade:** install over the previous store version and check existing ideas are intact (migrations).

## 3. Merge into `release`

```bash
git checkout release
git merge --no-ff main        # or: git cherry-pick <commits>
```

- Bump `version` in `app.json` (semver) and add a DEVLOG entry naming the version.
- Push, and wait for CI to pass.

## 4. Build and submit

```bash
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest submit --platform android
```

## 5. Tag

```bash
git tag v0.1.2 && git push origin v0.1.2
```

## 6. Fixes found after release

Fix on `release` (hotfix branch → pull request into `release`). Then merge `release` back into `main` so the fix isn't lost.
