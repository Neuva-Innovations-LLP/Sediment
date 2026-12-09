# Sediment — On-Device Personal Recommendation Engine ("Taste Engine")

> Companion to [PRODUCT_PLAN.md](PRODUCT_PLAN.md). Replaces the fixed weights in §8.3 with a model that learns each user's taste.
> Hard constraint: **everything runs and stays on the phone.** No server, no shared model, no data leaves the device.
> Date: 2026-12-04

---

## 1. Goal

Learn **from each person's own behaviour** which forgotten fragments are worth resurfacing, *when* to bring them back, and which pairings spark ideas. It should improve with every Rescue, Release, replay and skip.

There's one catch specific to this product: **we must not optimise away the surprise.** A plain recommender would show only "safe" ideas similar to past rescues. Sediment's value is serendipity, so the engine balances *what you'll probably like* with *what you'd never pick yourself*.

> This is a small statistical ranking model, **not generative AI**. It never writes, rewrites or listens to lyrics "for" anyone. It only decides *which of your own ideas to show next*. That keeps the "no AI rewriting your lyrics" promise.

---

## 2. Why a contextual bandit (and not a neural network)

| Approach | Data needed | Runs on phone | Explainable | Verdict |
|---|---|---|---|---|
| Fixed hand-tuned weights | None | ✅ | ✅ | Cold-start only |
| **Contextual bandit: Linear Thompson Sampling** | Learns from roughly 20–30 decisions | ✅ microseconds | ✅ per-feature weights | ✅ **Core engine** |
| Gradient-boosted trees / small neural net | Thousands of labelled events | ✅ but heavy | ❌ | Too little data per user |
| Collaborative filtering (learning from many users) | Needs many users' data | ❌ needs a server | — | Breaks the privacy promise |

A single user produces perhaps **5–30 decisions a week**. A Bayesian linear bandit is the right size:
- It learns from few examples because it starts from sensible **priors** (the hand-tuned weights).
- It **explores automatically**: Thompson sampling tries uncertain options in proportion to how uncertain they are. That *is* the serendipity mechanism.
- Each update is a rank-1 matrix update, **O(d²)**. With d ≈ 40 features that's about 1,600 operations, which is instant.
- Weights are human-readable, so we can explain choices ("Why this?").

---

## 3. What the engine learns from (signals)

Every resurfacing creates an **impression**. Everything the user does afterward becomes a **reward** between −1 and +1.

### 3.1 Explicit decisions (strong signals)

| User action | Reward | Notes |
|---|---|---|
| 🛟 Rescue | **+1.0** | The clearest "yes" |
| 🔗 Combine | **+0.8** | Valuable as part of something else |
| 🌊 Let it sink | **+0.1** | "Not now", not "no". Slightly positive because it was kept. |
| 🍂 Release | **−1.0** | The clearest "no" |
| "Show me fewer like this" (long-press) | **−0.7** + feature penalty | Optional explicit control |
| "More like this" | **+0.7** + feature boost | |

### 3.2 Implicit behaviour (weak signals, added to the reward)

| Behaviour | Adjustment |
|---|---|
| Listened to ≥ 80% of the audio | +0.15 |
| Replayed 2+ times | +0.2 |
| Skipped within 2 seconds | −0.2 |
| Spent > 20s on the card (reading or editing a lyric) | +0.1 |
| Tide notification opened | +0.05 (and feeds the timing model, §6) |
| Tide notification ignored for 24h | 0 for the fragment (*not its fault*), −signal for that **time slot** |

### 3.3 Delayed rewards (the strongest proof)
A Rescue is a promise. What happens next shows whether the idea was really good.

| Within 30 days of a rescue… | Extra reward credited to the original impression |
|---|---|
| Fragment edited / lyric written | +0.3 |
| Overdub layer recorded | +0.4 |
| Combined into a song seed | +0.4 |
| Exported (stem / mixdown) | +0.5 |
| Rescued then released from the Workbench unused | −0.4 |

Delayed rewards are applied as an extra model update using the **feature snapshot saved at impression time**, so the model learns from the real context of the decision.

Final reward = clamp(explicit + implicit + delayed, −1, +1)

---

## 4. Features (what the model knows about each fragment)

Each candidate is a feature vector **x** (about 40 numbers, normalised to roughly −1…1).

### 4.1 Metadata features (free, available immediately)
| Feature | Example encoding |
|---|---|
| Age | log(1 + days/30) |
| Kind | one-hot: audio / text / mixed |
| Duration | log seconds, plus a "very short (<2s)" flag |
| Capture time of day | sin/cos of hour (so 23:00 is close to 01:00) |
| Capture day type | weekday / weekend |
| Times surfaced before | surface_count, capped |
| Previous decisions on this fragment | last decision one-hot (sank before? combined before?) |
| Has lyric text / text length | flag + log length |
| Imported vs captured in-app | flag |
| User labelled notes on it | flag |

### 4.2 Audio content features (computed on device, once, after capture)
These are computed in the native DSP module (the same one used for pitch detection) as a background job:

| Feature | What it captures |
|---|---|
| Detected key (circle-of-fifths position as sin/cos) + major/minor | Harmonic colour |
| Tempo (BPM, log) + "has steady beat" confidence | Groove |
| Pitch range (semitones) and median pitch | Hum vs riff vs melody |
| Voiced ratio (how much of it is pitched sound) | Singing vs talking/noise |
| Spectral centroid mean | Bright vs dark tone |
| 12-bin chroma mean (compressed to 4 dims via fixed PCA) | Harmonic "fingerprint" |
| Loudness / dynamic range | Energetic vs quiet sketch |

### 4.3 Text features (for lyric fragments)
- Hashed bag of words + rhyme sounds (CMU dict) → 64-d sparse vector, used **only** for similarity (§4.4), not fed directly to the model.
- Line count, average syllables per line, sentiment from a small offline word list (positive/negative/neutral).

### 4.4 "Taste similarity" features (personal and dynamic)
The engine keeps two running centroids in feature space:
- **Rescue centroid**: average of fragments the user rescued or combined.
- **Release centroid**: average of fragments the user released.

Two features come from these: `cos_sim(x, rescue_centroid)` and `cos_sim(x, release_centroid)`. This gives "more like what I keep, less like what I drop" without needing a heavy embedding model.

### 4.5 Context features (about *now*, not the fragment)
| Feature | Why |
|---|---|
| Mode: Tide / Dive / Collision | Users may want different things from a morning notification than from a writing session |
| Current hour (sin/cos), weekday/weekend | "Late-night me likes late-night hums" |
| Workbench key / tempo (if a song is open) | Dive can suggest fragments that **fit the song you're working on** |
| Days since last session | After a long break, show safer bets to win them back |

Interaction terms (e.g. *mode × kind*, *current hour × capture hour*) are added explicitly. That's how a linear model learns patterns like "during Dive this user wants hums, during Tide they want lyrics".

---

## 5. The algorithm

### 5.1 Model: Bayesian linear regression with Thompson sampling

```
State (per user, stored on device):
  A  : d×d precision matrix      (starts as λ·I)
  b  : d-vector                  (starts as λ·w_prior)
  A⁻¹ kept up to date with the Sherman–Morrison formula (no full inversions)

Prior: w_prior = the hand-tuned weights from PRODUCT_PLAN §8.3
       (prefer unseen, older, audio, penalise <2s), so day one already behaves well.
```

**Choosing a fragment (Tide / Dive):**
```
1. candidates = fragments where state='sinking' AND next_surface_at <= now
2. pre-filter to the top 200 by a cheap heuristic score (keeps it fast for huge archives)
3. sample w̃ ~ Normal(μ = A⁻¹b, Σ = v² · A⁻¹)        # one sample per selection
4. score(f) = w̃ · x(f, context)
5. apply the serendipity and diversity rules (§5.3)
6. show the best; log impression {fragment, x snapshot, score, propensity, mode, time}
```

**Learning from a reward r:**
```
A  ← γ·A + x xᵀ          # γ = forgetting factor (see §5.2)
b  ← γ·b + r x
A⁻¹ updated by Sherman–Morrison (O(d²))
update rescue/release centroids if the decision was rescue/combine/release
```

The cost per update is about 1,600 multiply-adds. Even 10,000 events replay in well under a second on a phone.

### 5.2 Following changing taste
- **Forgetting factor γ = 0.995 per update.** An event from about 140 updates ago counts half as much. A songwriter's taste in 2027 shouldn't be ruled by their 2025 self.
- **Floor on uncertainty:** prevent `A` from becoming so confident that exploration stops (cap its eigenvalues / re-add small noise every 100 updates).

### 5.3 Protecting serendipity (the anti-filter-bubble rules)

| Rule | Default |
|---|---|
| **Exploration slot:** a share of resurfacings ignores the model and picks weighted-random from the *least-shown* depth | 20% |
| **Surprise ↔ Familiar slider** in Settings changes the exploration share and Thompson variance v² | 5% … 40% |
| **Diversity:** within a Dive of 3, no two fragments with cos_sim > 0.85 | on |
| **Fairness to old ideas:** every fragment must surface at least once within 18 months of capture, whatever its score | on |
| **No death spiral:** a fragment's score can't fall below a minimum floor until it has been *seen* at least once | on |

### 5.4 Learning the sink intervals per user
The fixed ladder [3 wk, 2 mo, 6 mo, 1 yr, 2 yr] becomes adaptive:
- Track rescue rate by "time since last seen" in buckets.
- If this user rescues far more at about 4 months than at about 3 weeks, stretch early intervals (×1.2 each step, bounded to 0.5×–2× the defaults).
- Uses simple per-bucket **Beta(α, β)** counters, with very little code.

### 5.5 Collision pairing model
A second, smaller linear Thompson bandit scores **pairs** (a, b) using pair features:
- key compatibility (same / relative / fifth apart / clash), tempo ratio, age gap, kind combo (hum+lyric, hum+hum, lyric+lyric), mood match.
- Reward: Combine = +1, both rescued = +0.6, dismissed = −0.3.
- Candidate generation: sample 50 random pairs from the eligible pool, then score them. This avoids an O(n²) blow-up.

---

## 6. Timing model: when to send the Tide

- 24 hourly slots, grouped into **8 three-hour windows × weekday/weekend = 16 arms**.
- Each arm keeps a **Beta(opens + 1, ignores + 1)**. Every day, Thompson-sample to choose tomorrow's window, always within the user's allowed quiet hours.
- The user's chosen time is the strong prior. The engine only moves the notification within ±2 hours unless they opt into "Best time for me".

---

## 7. Transparency and control (part of trust)

- **"Why this?"** chip on each resurfaced card shows the top 2 positive contributions of `w · x`, written in plain words:
  *"You often keep late-night hums" · "It's in A minor, like your open song"*.
  For exploration picks: *"A wildcard from the Abyss."*
- **Taste screen** in Settings: a few readable bars ("Prefers: hums over lyrics, slow tempos, ideas older than 6 months").
- **Controls:** Surprise ↔ Familiar slider · "More/Fewer like this" · **Reset my taste** (back to priors) · **Pause learning**.
- **Model state is included in the backup ZIP** (`taste.json`), so taste moves to a new phone. It's readable JSON and deletable.

---

## 8. Data model additions

```sql
fragment_features (
  fragment_id    TEXT PRIMARY KEY,
  version        INTEGER,          -- feature-extractor version, to recompute after upgrades
  meta_vec       BLOB,             -- Float32Array, metadata features
  audio_vec      BLOB NULL,        -- Float32Array, DSP features (filled in by background job)
  text_hash_vec  BLOB NULL,        -- sparse/hashed text vector for similarity
  computed_at    INTEGER
);

impressions (                      -- replaces/extends `surfacings`
  id             TEXT PRIMARY KEY,
  fragment_id    TEXT,
  pair_with_id   TEXT NULL,        -- collision partner
  mode           TEXT,             -- 'tide'|'dive'|'collision'
  shown_at       INTEGER,
  x_snapshot     BLOB,             -- exact feature vector used (needed for delayed rewards + replay)
  score          REAL,
  propensity     REAL,             -- probability this item was chosen (for offline evaluation)
  explore        INTEGER,          -- 1 if picked by exploration slot
  decision       TEXT NULL,
  reward_total   REAL DEFAULT 0
);

reward_events (                    -- every implicit/explicit/delayed signal, append-only
  id TEXT PRIMARY KEY, impression_id TEXT, kind TEXT, value REAL, at INTEGER
);

model_state (                      -- one row per model
  name     TEXT PRIMARY KEY,       -- 'resurface' | 'collision' | 'timing' | 'intervals'
  version  INTEGER,
  payload  TEXT,                   -- JSON: A_inv, b, centroids, Beta counters, γ, v²
  updated_at INTEGER
);
```

Storage: an impression is about 200 bytes. Ten years of daily use is under 1MB.

---

## 9. Implementation in the stack

| Piece | Where it lives | Tech |
|---|---|---|
| `TasteEngine` (feature assembly, Thompson sampling, updates, rules) | Domain layer, **pure TypeScript** | `Float64Array` math, injected clock + RNG, no dependencies |
| Audio feature extraction | Native DSP module (same as pitch detection) | C++ via JSI (YIN, chroma, onset/tempo), run after capture through a background job |
| Text features | TypeScript | Hashing trick + bundled CMU rhyme dictionary |
| Persistence | expo-sqlite + Drizzle | Tables above |
| Delayed reward crediting | Domain layer, triggered by Workbench events (edit, overdub, export, release) | Looks up the rescue impression, applies an update with its `x_snapshot` |
| Model health job | On app open, at most daily | Re-check eigenvalue floors, compute recent features, prune old raw events after 2 years (keep the model) |

No ML runtime (LiteRT / Core ML / ExecuTorch) is needed for v1. That keeps the app small and the logic auditable.

**Optional future upgrade:** a tiny on-device audio embedding model (e.g. a quantised model of a few MB running on LiteRT / Core ML) to replace the hand-made audio features for similarity. It would still be local and still not generative. Only do this if the evaluation in §10 shows similarity is the weak point.

---

## 10. Testing and evaluation (without collecting anyone's data)

1. **Unit tests:** deterministic RNG, so exact selections and updates can be checked. Property tests: rewards always move scores in the right direction, exploration share stays within ±2% of the target, and every fragment surfaces within 18 months.
2. **Simulated users:** synthetic personas ("loves slow minor hums, hates short clips", "taste flips after 6 months") run for 2 simulated years. Measure:
   - how many decisions until rescue rate beats the fixed-weight baseline (goal: < 30)
   - how fast it adapts after a taste flip (goal: < 60 decisions)
   - catalogue coverage (goal: > 90% of fragments seen within 18 months)
3. **On-device offline evaluation:** because each impression logs its `propensity`, the app can estimate locally with **inverse propensity scoring** how a new model version *would have* done on the user's own history, before switching to it. Nothing is uploaded.
4. **Beta feedback:** testers can voluntarily export an anonymised metrics file (rescue rate over time, exploration share, coverage). It never contains audio or text.

**Product success metric:** personalised rescue rate is ≥ 1.5× the fixed-weight baseline after 60 decisions, *while* coverage stays above 90%. If coverage falls, the engine is becoming a filter bubble and we raise exploration.

---

## 11. Rollout

| Phase | What ships |
|---|---|
| **MVP** | Fixed-weight scorer (PRODUCT_PLAN §8.3) **but impressions and rewards are already logged** with features + propensity, so learning starts from day-one data |
| **v1.0** | Linear Thompson engine on metadata features, Why-this chips, Surprise slider, reset, timing model |
| **v1.x** | Audio + text content features, taste centroids, collision bandit, adaptive intervals, delayed rewards |
| **Later** | Optional on-device audio embedding model |

Logging from the MVP onward is the key decision: by the time the engine ships, every user already has weeks of their own history to learn from.
