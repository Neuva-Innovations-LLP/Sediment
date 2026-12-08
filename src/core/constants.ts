/**
 * core/constants.ts
 *
 * Product rules expressed as numbers. Every tunable value of the Sink and the
 * resurfacing loop lives here so it can be found, tested and changed in one place.
 * All durations are in milliseconds (see docs/CONVENTIONS.md §2).
 */

/** One minute in milliseconds. */
export const MINUTE_MS = 60 * 1000;
/** One hour in milliseconds. */
export const HOUR_MS = 60 * MINUTE_MS;
/** One day in milliseconds. */
export const DAY_MS = 24 * HOUR_MS;
/** One week in milliseconds. */
export const WEEK_MS = 7 * DAY_MS;

/**
 * Upper age bound (exclusive) of each Sink layer, in ms.
 * A fragment older than ABYSS's lower bound lives in the Abyss forever.
 *
 *   Surface  : 0 – 3 days
 *   Shallows : 3 days – 3 weeks
 *   Deep     : 3 weeks – ~6 months
 *   Abyss    : ~6 months +
 */
export const SINK_LAYER_UPPER_BOUND_MS = {
  surface: 3 * DAY_MS,
  shallows: 21 * DAY_MS,
  deep: 180 * DAY_MS,
} as const;

/**
 * How long a fragment stays down before it may resurface again, by sink level.
 * Index = how many times the user has chosen "Let it sink" on it.
 * 3 weeks → 2 months → 6 months → 1 year → 2 years (then stays at 2 years).
 */
export const INTERVAL_LADDER_MS: readonly number[] = [
  21 * DAY_MS,
  60 * DAY_MS,
  180 * DAY_MS,
  365 * DAY_MS,
  730 * DAY_MS,
];

/** A brand-new fragment first becomes eligible to resurface after the first ladder step. */
export const FIRST_SURFACE_DELAY_MS = INTERVAL_LADDER_MS[0];

/**
 * Onboarding exception: until the user has seen their first resurfacing,
 * fragments become eligible after only 3 days. This makes the app prove its
 * value in the first week instead of the fourth.
 */
export const FIRST_TIDE_DELAY_MS = 3 * DAY_MS;

/** A card the user saw but didn't decide on comes back after a week, with no penalty. */
export const IGNORED_RETRY_MS = 7 * DAY_MS;

/** Dive fallback: don't re-show a fragment that was surfaced in the last 7 days. */
export const DIVE_RECENT_COOLDOWN_MS = 7 * DAY_MS;

/** Released fragments are kept this long (restorable), then deleted with their audio. */
export const RELEASE_RETENTION_MS = 30 * DAY_MS;

/** Maximum number of fragments on the Workbench at once. Forces focus. */
export const WORKBENCH_CAPACITY = 5;

/** Recordings shorter than this are probably accidental taps and are down-weighted. */
export const ACCIDENTAL_RECORDING_MS = 2000;

/** Number of fragments a Dive pulls up at once. */
export const DIVE_SIZE = 3;

/** Default daily Tide notification time (24h clock). */
export const DEFAULT_TIDE_HOUR = 19;
/** Default daily Tide notification minute. */
export const DEFAULT_TIDE_MINUTE = 0;

/** Version of the backup ZIP format. Bump when manifest/db.json shape changes. */
export const BACKUP_FORMAT_VERSION = 4; // v2 (Entry 011): adds takes. v3 (Entry 014): take kinds + playlists. v4: recordings named after the song

/* A fragment's audio file is "original.<ext>": see core/audio-files.ts. */
/** File name used for a fragment's text inside backups. */
export const LYRIC_FILE_NAME = 'lyric.md';

/** Where people can support Sediment's development (Buy Me a Coffee). Opened in the phone's browser; the app itself stays offline. */
export const SUPPORT_PAGE_URL = 'https://buymeacoffee.com/neuvainnovations';
