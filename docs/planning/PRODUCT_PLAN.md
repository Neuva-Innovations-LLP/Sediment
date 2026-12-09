# Sediment — Product Plan

> Product name: **Sediment** (chosen from the working names Undertow, Driftwood, Deepnote and Tidepool). This is the original plan; what has actually been built, and where it differs, is in [../DEVLOG.md](../DEVLOG.md).
> Source idea: r/AppIdeas post, "offline-only idea vault for musicians". This plan builds on it.
> Date: 2026-12-04

---

## 1. One-line pitch

**A private, offline place where your half-finished song ideas sink out of sight and come back months later, when you're ready to hear them fresh.**

Generic voice recorders treat ideas as files to organize. Sediment treats them as things that are still growing. It removes the "junk drawer" guilt and gives you back a surprise you made yourself.

---

## 2. The problem, sharpened

| Pain | Why current tools fail |
|---|---|
| Songwriters record dozens of 10-second hums and lyric lines every week | Voice Memos and Notes are flat lists with meaningless names ("New Recording 147") |
| Looking at the backlog feels overwhelming, so they stop looking | Folders and tags make you organize *at capture time*, which is the worst possible moment |
| Good ideas go stale before they're judged fairly | Right after recording, you're too close to judge it. Months later, you can be objective. |
| Unreleased music feels very private | Cloud and AI apps raise "who's listening / training on this?" worries |

**The insight:** the original post's "anti-organization" is only half the hook. The real value is **distance**. Musicians often say an old idea sounds better than they remember. This product makes that moment happen on purpose.

---

## 3. Target users

| Persona | Description | Main job-to-be-done |
|---|---|---|
| **The Hummer** (primary) | Bedroom songwriter or producer, 18–35, records melodies on the go, can't always name notes | "Catch the idea in 2 seconds, and help me find it again when I sit down to write" |
| **The Lyricist** | Writes lines in notes apps, often doesn't play an instrument | "Pair my words with melodies, and stop me rereading the same lines" |
| **The Gigging Musician** | Plays in a band, has years of riffs in voice memos | "Dig good material out of an archive I've given up on" |
| **The Privacy-First Artist** | Signed or semi-pro, worried about leaks | "My unreleased work never leaves my phone unless I move it" |

Out of scope for v1: full DAW users who want multitrack editing. We point them to export instead.

---

## 4. Improvements over the original idea

The Reddit concept is solid. These changes turn it from a nice utility into a product people keep using.

### 4.1 The Sink becomes a visible place, not just hidden storage
Ideas move through **layers** based on age and how often you've interacted with them:

```
 ┌───────────────────────────┐
 │  SURFACE   (0–3 days)     │  recent captures, still visible, editable
 ├───────────────────────────┤
 │  SHALLOWS  (3 days–3 wks) │  dimmed, count only ("12 ideas drifting")
 ├───────────────────────────┤
 │  DEEP      (3 wks–6 mo)   │  hidden, can only come back by resurfacing
 ├───────────────────────────┤
 │  ABYSS     (6 mo+)        │  the oldest ideas, biggest surprises
 └───────────────────────────┘
```
The home screen shows a calm, animated water column with particles at each depth: you can *feel* the size of your archive without seeing a list. This visual identity is the brand.

### 4.2 Three ways to resurface (instead of one)
1. **Tide** (daily ritual): one fragment a day at a time you choose, sent as a local notification. *"A hum from March 14, 11:52 pm, is back."*
2. **Dive** (on demand): when you sit down to write, pull 1–3 random fragments from a depth you pick. "Dive deep" means only ideas older than 6 months.
3. **Collision** (the standout feature): resurface **two unrelated fragments together**, such as a hum from last spring and a lyric from last month. It's an on-device creative prompt with no AI, only your own material. This directly answers "why not just folders?"

### 4.3 Every resurfacing asks for a decision (the core loop)
When a fragment comes back, there are four big buttons:

| Action | Effect |
|---|---|
| 🛟 **Rescue** | Moves it to the **Workbench** (active ideas, limited to 5 slots to force focus) |
| 🌊 **Let it sink** | Goes back down with a *longer* next interval (3 wk → 2 mo → 6 mo → 1 yr) |
| 🔗 **Combine** | Attach it to another fragment or a Workbench song |
| 🍂 **Release** | Soft-deleted into "Released" for 30 days, then gone. Letting go is OK. |

This is spaced repetition turned upside down: instead of drilling memory, it builds **creative distance**.

### 4.3b Resurfacing that learns you
An on-device **Taste Engine** (a contextual bandit, not generative AI) learns from every Rescue, Release, replay, skip and later edit which forgotten ideas *this* user values, when to send the Tide, and which pairings work. Built-in exploration keeps the surprise. Nothing leaves the phone. Full spec: [RECOMMENDATION_ENGINE.md](RECOMMENDATION_ENGINE.md).

### 4.4 Capture is the first priority (under 1 second to recording)
- Android: home-screen widget, Quick Settings tile, app shortcut, and recording starts as soon as the app opens.
- iOS: Lock Screen and Control Center control (iOS 18+), Action Button shortcut, widget.
- Optional "listening window": the recording keeps the 5 seconds *before* you tap, held in a RAM buffer only while the capture screen is open, never in the background. This is a v1.x feature.
- Capture automatically records **context**: time of day, day of week, duration, and optionally the detected key and tempo. No GPS or network needed.

### 4.5 Musician tools that justify the app over Voice Memos
- **Hum → notes**: on-device pitch detection (YIN/MPM algorithm) shows the melody as note names on a mini piano roll and guesses the key. This solves "I can't remember what I hummed".
- **Labeling keyboard**: a 2-octave touch piano for tapping out and labeling notes and chords over a hum.
- **Overdub**: record one more layer (harmony, lyric, guitar) over a sketch, with latency compensation. Maximum 4 layers. This is a sketchpad, not a DAW.
- **Atmospheric writing mode**: full-screen lyric editor, dark theme, optional looped playback of the paired hum, rhyme helper using an offline rhyme dictionary bundled with the app (CMU Pronouncing Dictionary, public domain).

### 4.6 Answering the trust question: "bring your own sync"
The post asks whether no cloud sync is a dealbreaker. Our approach:
- The app itself has **no internet permission**. That's guaranteed and checkable in the store listing.
- **Automatic scheduled backups** (daily or weekly) to a **folder the user picks**. On Android that uses the Storage Access Framework; on iOS, the Files app. If the user picks a Google Drive, iCloud Drive, Syncthing or Dropbox folder, *their* sync app moves the file. We never touch the network.
- **Open backup format**: the ZIP holds plain `.m4a` audio + `.md` lyrics + `manifest.json`. Users can open their ideas even if the app disappears. This builds trust.
- Gentle in-app nudge: *"Last backup: 23 days ago."*
- Restore with merge or replace. Moving to a new phone is: back up, copy the ZIP, restore.

### 4.7 Privacy as a feature, stated plainly
- No account, no analytics SDKs, no crash reporter, no AI.
- Optional app lock (biometric / PIN) for unreleased material.
- In-app "Privacy receipt" screen that lists exactly which permissions the app holds and why.

---

## 5. Answers to the original "reality check" questions

| Question | Our hypothesis | How we'll test it |
|---|---|---|
| 1. Is anti-organization strong enough, or too niche? | On its own, it's niche. Paired with **Collision + Tide**, it becomes a daily creative habit, and that's the hook. | Measure % of Tide notifications opened and Rescue rate in beta. Goal: >35% opened, >10% rescued. |
| 2. Will musicians trust offline-only with manual ZIP? | Manual-only is a dealbreaker for many. **Automatic backup to a user-chosen synced folder** solves most of the objection. | Interview question + beta opt-in rate for auto-backup. Goal: >60% turn it on. |
| 3. Try once and delete vs. keep on home screen? | Keep it if capture is faster than Voice Memos *and* the first resurfacing arrives before the novelty wears off. | **Seed the first Tide at day 3** (not week 3) using fragments from the first session. Also offer **import of existing voice memos** so the Deep has ideas in it on day one. |

**Key retention move:** *import your old Voice Memos / recordings folder on onboarding.* Users arrive with hundreds of forgotten ideas, so the Abyss is full right away and the first Dive pays off on day one.

---

## 6. Feature scope and roadmap

### Phase 0: Validation (2 weeks, before writing much code)
- 12–15 interviews with songwriters (Reddit r/Songwriting, r/WeAreTheMusicMakers, local open mics).
- Clickable prototype of capture → sink → Tide → decision loop (Figma).
- Simple landing page + waitlist (marketing site only; the app stays offline).
- **Go / no-go criteria:** ≥8 of 15 say they'd replace Voice Memos for song ideas; ≥200 waitlist signups.

### Phase 1: MVP (6–8 weeks) — "Capture, Sink, Resurface"
- [ ] One-tap audio capture + quick text capture
- [ ] Sink layers and the water-column home screen (simple first version)
- [ ] Resurfacing engine: Tide (daily notification) + Dive
- [ ] Log every resurfacing + reaction (features, propensity) on device, so personal learning has data from day one
- [ ] Decision loop: Rescue / Let sink / Release
- [ ] Workbench (5 slots) with fragment detail + playback
- [ ] Manual ZIP backup + restore (open format)
- [ ] Import audio files from device
- [ ] Android first (Android lets you leave out the internet permission entirely), iOS right after

### Phase 2: v1.0 (6 weeks) — "Musician tools"
- [ ] Hum → note detection + key guess
- [ ] Labeling keyboard
- [ ] Collision mode
- [ ] **Taste Engine**: on-device personal learning from rescues, releases, replays and skips; Why-this chips; Surprise ↔ Familiar slider ([spec](RECOMMENDATION_ENGINE.md))
- [ ] Atmospheric writing mode + offline rhyme helper
- [ ] Scheduled auto-backup to a user-picked folder
- [ ] Widgets / Quick Settings tile / iOS Controls
- [ ] App lock

### Phase 3: v1.x — "Depth"
- [ ] Overdub (up to 4 layers) with latency calibration
- [ ] Combine fragments into a "song seed" (ordered sections)
- [ ] Pre-roll buffer capture
- [ ] Apple Watch / Wear OS capture
- [ ] Export stems / mixdown as WAV to share with a DAW
- [ ] Stats: "You resurfaced 40 ideas this year; 6 became songs"

### Explicitly NOT doing
Cloud accounts, social feeds, AI lyric generation, full multitrack DAW editing, tagging systems.

---

## 7. Recommended tech stack

### 7.1 Decision: React Native (Expo, TypeScript) + a small custom native audio module

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **React Native + Expo (TS)** | One codebase, fast UI work, huge library ecosystem, config plugins handle the native setup, TS skills transfer to the marketing site | Low-latency audio needs native code; the JS bridge is not good for real-time DSP | ✅ **Recommended**: UI and logic in TS, audio-critical parts in a native module |
| Flutter | Excellent custom animation (good for the water column), solid audio packages (`record`, `flutter_soloud`) | Dart only, smaller audio-DSP community | Strong second choice. Pick it if the team already knows Dart. |
| Native (Kotlin + Swift) | Best audio latency and OS integrations (widgets, Controls) | Two codebases, roughly 2× the effort | Too costly for a small team at MVP stage |

### 7.2 Stack details

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Expo SDK (latest) + React Native New Architecture**, development builds (not Expo Go) | Turn off `expo-updates` (it needs network); ship updates through the stores only |
| Language | **TypeScript** (strict) | |
| Navigation | **Expo Router** | |
| UI / animation | **React Native Reanimated** + **Skia (`@shopify/react-native-skia`)** | Skia draws the water column, particles and waveforms at 60fps |
| State | **Zustand** (UI state) + database as source of truth | |
| Database | **expo-sqlite + Drizzle ORM** | Typed schema, migrations, works offline |
| Audio capture | **expo-audio** (MVP); custom module later | AAC `.m4a` 44.1kHz mono for memos, roughly 1MB/min |
| Playback, overdub, synth | **`react-native-audio-api`** (Software Mansion, a Web Audio API port) | Mixing layers, keyboard synth voices, gain/offset per take |
| Pitch detection | Native module (Kotlin/Swift, or shared **C++ via JSI**) using the **YIN** algorithm | Runs offline, live or on saved files |
| Files | **expo-file-system** | `fragments/{id}/original.m4a`, `fragments/{id}/takes/*.m4a` |
| ZIP backup | **react-native-zip-archive** (native, streaming) | Better than JS zip libraries for large audio archives |
| Backup destination | Android **SAF** (`StorageAccessFramework` in expo-file-system) / iOS document picker + **expo-sharing** | User picks the folder once; backups run on a schedule |
| Scheduled tasks | **expo-background-task** for auto-backup; **expo-notifications** (local only) for Tide | No push server |
| Security | **expo-local-authentication** (app lock), **expo-secure-store** | |
| Widgets | Android: **react-native-android-widget**; iOS: WidgetKit extension through an Expo config plugin (Swift) | Small native code here is acceptable |
| Testing | **Jest + React Native Testing Library**, **Maestro** for end-to-end flows | Unit-test the resurfacing algorithm heavily |
| CI/CD | **EAS Build + EAS Submit** (builds only, no runtime network) or GitHub Actions + Fastlane | |
| Marketing site | **Astro** (static) on Cloudflare Pages / Vercel | Separate from the app |

### 7.3 Enforcing "no internet"
- **Android:** remove the permission in release builds with a config plugin that adds `<uses-permission android:name="android.permission.INTERNET" tools:node="remove"/>`. Debug builds keep it for Metro.
- **iOS:** there is no network permission to remove, so prove it: no networking SDKs, the App Privacy label says "Data Not Collected", and a CI check fails the build if `fetch` / `XMLHttpRequest` / `WebSocket` appear in app source (lint rule).
- ⚠️ **Verify early:** in-app purchases. Google Play Billing talks to the Play Store app over IPC, not your app's network, but **confirm the Billing library doesn't merge in the INTERNET permission**. If it does, see §9.6 for the fallback options.

---

## 8. Architecture

### 8.1 Component diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                         UI (React Native / TS)                   │
│  Capture  │  Sink (Skia)  │  Resurface card  │  Workbench  │ Write│
└─────┬───────────┬──────────────────┬──────────────┬──────────────┘
      │           │                  │              │
┌─────▼───────────▼──────────────────▼──────────────▼──────────────┐
│                     Domain layer (pure TS, tested)                │
│  FragmentService │ SinkEngine │ ResurfaceEngine │ BackupService   │
└─────┬────────────────┬─────────────────┬──────────────┬──────────┘
      │                │                 │              │
┌─────▼─────┐  ┌───────▼───────┐  ┌──────▼──────┐ ┌─────▼─────────┐
│ SQLite    │  │ File storage  │  │ Audio engine│ │ OS services   │
│ (Drizzle) │  │ (m4a, md)     │  │ capture /   │ │ notifications,│
│           │  │               │  │ playback /  │ │ bg tasks, SAF,│
│           │  │               │  │ pitch (JSI) │ │ widgets, auth │
└───────────┘  └───────────────┘  └─────────────┘ └───────────────┘
              (everything on device, no network layer)
```

### 8.2 Data model

```sql
fragments (
  id              TEXT PRIMARY KEY,      -- ULID (sortable by time)
  kind            TEXT,                  -- 'audio' | 'text' | 'mixed'
  title           TEXT NULL,             -- optional, auto: "Late-night hum, Tue"
  body            TEXT NULL,             -- lyric / note text (markdown)
  audio_path      TEXT NULL,
  duration_ms     INTEGER NULL,
  waveform        BLOB NULL,             -- downsampled peaks for fast drawing
  detected_key    TEXT NULL,             -- e.g. 'A minor'
  detected_bpm    REAL NULL,
  notes_json      TEXT NULL,             -- detected / labeled note sequence
  state           TEXT,                  -- 'sinking' | 'workbench' | 'released'
  created_at      INTEGER,
  last_touched_at INTEGER,
  last_surfaced_at INTEGER NULL,
  next_surface_at INTEGER,               -- when it becomes eligible again
  surface_count   INTEGER DEFAULT 0,
  sink_level      INTEGER DEFAULT 0,     -- 0..4 interval step
  released_at     INTEGER NULL
);

takes (                                   -- overdub layers
  id TEXT PRIMARY KEY, fragment_id TEXT, path TEXT,
  offset_ms INTEGER, gain REAL, muted INTEGER, created_at INTEGER
);

links (                                   -- combine / collision results
  a_id TEXT, b_id TEXT, created_at INTEGER, origin TEXT  -- 'collision' | 'manual'
);

surfacings (                              -- event log, also drives stats
  id TEXT PRIMARY KEY, fragment_id TEXT, mode TEXT,  -- 'tide'|'dive'|'collision'
  shown_at INTEGER, decision TEXT NULL     -- 'rescue'|'sink'|'combine'|'release'
);

settings (key TEXT PRIMARY KEY, value TEXT);
```

### 8.3 Resurfacing algorithm (v1)

> **Personalised version:** these fixed weights are only the cold-start prior. From v1.0 an on-device learning engine adapts them to each user. See [RECOMMENDATION_ENGINE.md](RECOMMENDATION_ENGINE.md).

```
interval ladder: [3 weeks, 2 months, 6 months, 1 year, 2 years]

eligible = fragments where state='sinking' AND next_surface_at <= now

weight(f) =  1.0
           × (surface_count == 0 ? 2.0 : 1.0)          # prefer never-seen ideas
           × log(1 + age_days(f) / 30)                  # older = more surprising
           × (f.kind == 'audio' ? 1.2 : 1.0)            # hums are the core
           × (duration too short < 2s ? 0.3 : 1.0)      # likely accidental taps

pick = weighted_random(eligible, weight)

on decision:
  sink    → sink_level += 1; next_surface_at = now + ladder[sink_level]
  rescue  → state = 'workbench'
  release → state = 'released'; released_at = now   (hard delete after 30d)
  no decision (ignored) → next_surface_at = now + 7d (no penalty)

Collision: pick one audio + one text fragment, created ≥30 days apart.
Onboarding exception: first Tide on day 3 uses that week's captures.
```
Pure TypeScript with an injected clock and RNG, so it's fully unit-testable and deterministic in tests.

### 8.4 Backup format

```
sediment-backup-2026-12-04-0930.zip
├── manifest.json          # schema version, app version, counts, checksums
├── db.json                # all rows (readable, not a SQLite dump)
└── fragments/
    ├── 01HXYZ…/
    │   ├── original.m4a
    │   ├── lyric.md
    │   └── takes/take-1.m4a
    └── …
```
Restore checks the manifest version and runs migrations. Merge mode deduplicates by ULID.

### 8.5 Storage estimates
- Average memo is 20s, about 330KB AAC. 20 memos a week is about 340MB a year. That's fine on device, and backups should stream rather than load into memory.
- Archives with more than 1,000 fragments: paginate lists and keep waveform peaks in the database so drawing never decodes audio.

---

## 9. Monetization: small, recurring, sustainable

**Goal:** steady recurring income slightly above what it costs to keep the app alive. This is not venture scale. Because the app is offline, there are **no servers**, so running costs are close to zero. The main cost is our own maintenance time.

### 9.1 What it costs to keep running

| Cost | Per year | Per month |
|---|---|---|
| Apple Developer Program | $99 | ~$8 |
| Google Play (one-time $25, spread over ~5 yrs) | ~$5 | ~$0.40 |
| Domain for the landing page | ~$15 | ~$1.25 |
| Website hosting (Cloudflare Pages / Vercel free tier) | $0 | $0 |
| Servers / database / cloud | **$0** (none exist) | $0 |
| Builds (local or GitHub Actions / EAS free tier) | $0 | $0 |
| **Hard costs** | **~$120** | **~$10** |
| Maintenance time: OS updates, 2–3 Expo SDK upgrades a year, store policy changes, support email. Roughly 6–10 hrs/month. | — | **set your own hourly value** |

### 9.2 Pricing: one subscription, kept simple

| Tier | Price | What you get |
|---|---|---|
| **Free, forever** | $0 | Unlimited capture, the Sink, Tide, Dive, basic taste learning, playback, **manual backup + export** |
| **Sediment Pro, yearly** (default, highlighted) | **$12.99/yr**; India **₹699/yr** (store regional pricing) | Collision, hum → notes, keyboard, overdub, writing mode + rhyme packs, auto-backup, app lock, widgets, full Taste Engine (Taste screen, best-time Tide, adaptive intervals) |
| **Sediment Pro, monthly** | $1.99/mo; India ₹99/mo | Same as yearly. Exists mainly to make the yearly plan look like good value. |
| **Founding Supporter** (launch only, first 500 people) | **$9.99/yr locked forever** | Pro + name in credits. Brings in early recurring revenue and loyal beta users. |

- **7-day free trial** on the yearly plan, offered **after the first Tide resurfacing** (day 3), at the moment the product has just proved itself.
- **No lifetime tier at launch.** It would eat into recurring revenue. Keep it as a later option only if a one-off cash boost is needed (~$49).

### 9.3 The trust rule: your data is never held hostage
If a subscription lapses:
- Capture, playback, the Sink, Tide, Dive, backup and **export always stay free**.
- Pro *tools* go read-only, not deleted. Overdub layers still play but new ones can't be recorded, and detected notes and lyrics stay visible.
- Learned taste is kept and resumes when the user resubscribes.

Write this in plain words on the paywall. It's the main reason a privacy-first user will agree to a subscription.

### 9.4 How many subscribers is "enough"?

Store fees: Google takes **15% on all subscriptions**; Apple takes 15% under the Small Business Program (< $1M/yr).

| | Net per subscriber / month |
|---|---|
| Yearly $12.99 → $11.04 net | $0.92 |
| Monthly $1.99 → $1.69 net | $1.69 |
| India yearly ₹699 → ~$7.10 net | $0.59 |
| **Blended estimate** (mostly yearly, mixed regions) | **≈ $0.90** |

| Target | Net per month | Paying subscribers needed | Active free users needed (at 3–5% conversion) |
|---|---|---|---|
| **Break-even** (hard costs + buffer) | $25 | ~30 | ~600–1,000 |
| **Sustainable** (costs + ~8 hrs/month of maintenance at ~$30/hr) | $300 | **~350** | ~7,000–12,000 |
| **Comfortable** | $1,000 | ~1,100 | ~22,000–37,000 |

**Churn:** expect about 55–65% of yearly subscribers to renew. To *stay* at 350 subscribers, we need roughly **130–160 new subscribers a year**. That's the real marketing goal.

### 9.5 Small extras (optional, no impact on recurring)
- **Tip jar** (in-app purchases at $1.99 / $4.99 / $9.99) for people who want to give more.
- **Language rhyme packs** (Hindi, Punjabi, Spanish, Portuguese) included in Pro. They're a reason to subscribe, not something sold separately.

### 9.6 Billing without going online
- Use **`expo-iap` / `react-native-iap`** directly with **StoreKit 2** (iOS) and **Play Billing** (Android). The OS store app does the network work.
- **No RevenueCat or receipt server.** They need network calls from the app.
- Verify entitlement **on device** (StoreKit 2 signed transactions; Play purchase state) and cache it, with a 30-day offline grace period.
- ⚠️ Open item: confirm the Play Billing library doesn't add the `INTERNET` permission. If it does, choose between:
  - (a) keep `INTERNET` **only for billing**, disclosed openly ("network used only by the Play Store for purchases"), or
  - (b) sell **yearly "editions"** (e.g. *Sediment 2027*) as paid upgrades. That's recurring in spirit, with no subscription API.

### 9.7 Keeping maintenance time low (to protect the margin)
- No backend means no on-call and no outages.
- One Expo SDK upgrade every ~6 months, not every release.
- An FAQ + a single support email; no live chat.
- Automated end-to-end tests (Maestro) so OS updates are quick to verify.
- Ship features in **one yearly "big update"** that gives Pro its value, plus small fixes between.

---

## 10. Success metrics

| Metric | Target (beta) | Why |
|---|---|---|
| Time from tap to recording | < 1s cold start | The capture promise |
| Captures per active user per week | ≥ 5 | Habit formation |
| Tide notification open rate | ≥ 35% | Is resurfacing valued? |
| Rescue rate on resurfaced items | 10–25% | Is it surfacing *good* stuff? Too high means the sink isn't doing its job |
| D30 retention | ≥ 25% | Beats typical utility apps |
| Auto-backup turned on | ≥ 60% of Pro users | Trust problem solved |
| Free → Pro conversion | ≥ 3–5% | Needed for ~350 subscribers (§9.4) |
| Yearly renewal rate | ≥ 55% | Keeps recurring income stable |

Measurement without analytics: beta users can **voluntarily export** an anonymized stats JSON from Settings, or we run surveys. Nothing is ever sent automatically.

---

## 11. Go-to-market

1. **Build in public** on r/WeAreTheMusicMakers, r/Songwriting, and the original r/AppIdeas thread (credit the original poster's idea).
2. **Short-form video:** "I resurfaced a hum from 8 months ago and finished the song." The format is the marketing.
3. **Privacy angle:** list on privacy-focused directories (F-Droid-friendly build later? F-Droid requires no proprietary SDKs, which is worth considering).
4. **Partner with songwriting teachers and YouTube channels** for "idea-to-song" challenges.
5. **Launch:** Play Store first → iOS 4–6 weeks later → Product Hunt.

---

## 12. Risks and how we handle them

| Risk | Likelihood | Mitigation |
|---|---|---|
| Overdub latency/sync is poor on Android devices | High | Ship overdub last (v1.x); add a loopback latency calibration step; keep it a "sketch" feature |
| Users lose data (no cloud) | Medium | Auto-backup to a synced folder, a backup-age nudge, open format |
| Hiding ideas frustrates people who *want* to search | Medium | Provide an "Emergency search" (full-text + date) behind one extra tap: hidden by default, never impossible |
| iOS background limits stop auto-backup | Medium | Also run the backup on app open if it's overdue |
| Store billing needs network permission | Low–Med | Verify in week 1; fallbacks in §9.6 (billing-only permission, or yearly paid editions) |
| Not enough subscribers to cover maintenance | Medium | Near-zero running costs; break-even is ~30 subscribers; Founding Supporter plan at launch (§9) |
| Niche market size | Medium | Validation phase go/no-go; later expand to writers and poets ("idea vault" works for any creative) |

---

## 13. Team and timeline (lean)

| Role | Allocation |
|---|---|
| 1 RN/TS developer (full-stack mobile) | Full-time |
| 1 developer with native audio experience (Kotlin/Swift/C++) | Part-time from Phase 2 |
| 1 designer (brand + water-column motion) | Part-time, front-loaded |

**Timeline:** Validation 2 wks → MVP 8 wks → closed beta 4 wks → v1.0 public around week 18–20.

---

## 14. Things to revisit as the product grows
- Local-network sync between a user's own devices (phone ↔ desktop) over Wi-Fi with no internet. This needs a careful privacy story.
- A desktop companion (Tauri) for writing sessions.
- Moving the audio engine fully into shared C++ if overdub and effects grow.
- Opening the backup format as a documented spec so other tools can read it.
