/**
 * core/types.ts
 *
 * Domain types shared by every layer. These are the camelCase, in-memory shapes.
 * The database uses snake_case columns; repositories in src/data map between them.
 */

/** What a fragment contains. 'mixed' = audio with a lyric/note attached. */
export type FragmentKind = 'audio' | 'text' | 'mixed';

/**
 * Where a fragment is in its life:
 * - 'sinking'   : in the Sink, hidden, waiting to resurface
 * - 'workbench' : rescued, actively being worked on (max WORKBENCH_CAPACITY)
 * - 'released'  : let go; kept for RELEASE_RETENTION_MS, then deleted
 */
export type FragmentState = 'sinking' | 'workbench' | 'released';

/** The four visible depths of the Sink, from newest to oldest. */
export type SinkLayer = 'surface' | 'shallows' | 'deep' | 'abyss';

/** How a fragment was brought back up. */
export type ResurfaceMode = 'tide' | 'dive';

/** The four choices offered on a resurfaced card. */
export type ResurfaceDecision = 'rescue' | 'let_sink' | 'combine' | 'release';

/** A captured idea: a hum, a lyric line, or both. */
export interface Fragment {
  /** ULID, sortable by creation time. */
  id: string;
  kind: FragmentKind;
  /** Optional human title; auto-generated at capture time (e.g. "Late-night hum · Tue"). */
  title: string | null;
  /** Lyric or note text (markdown), if any. */
  body: string | null;
  /** Path of the main recording relative to the app's document directory (e.g. "fragments/<id>/original.m4a"), if any. Relative because iOS changes the absolute container path between app updates. */
  audioPath: string | null;
  /** Recording length in ms, if audio. */
  durationMs: number | null;
  state: FragmentState;
  createdAt: number;
  /** Last time the user opened, played or edited it. */
  lastTouchedAt: number;
  /** Last time it was shown on a resurface card. */
  lastSurfacedAt: number | null;
  /** Earliest time it may resurface again. */
  nextSurfaceAt: number;
  /** How many times it has been shown on a resurface card. */
  surfaceCount: number;
  /** Index into INTERVAL_LADDER_MS: how many times the user chose "Let it sink". */
  sinkLevel: number;
  /** When it was released (null unless state === 'released'). */
  releasedAt: number | null;
  /** True if it came from "import audio" rather than in-app capture. */
  isImported: boolean;
  /** Musical key, e.g. "A minor" or "F♯ major" (see core/musical-details.ts), if the user set one. */
  musicalKey: string | null;
  /** Tempo in beats per minute, if the user set one. */
  tempoBpm: number | null;
  /** Song details the user typed (schema v5). Shown in place of the recording file's own tags. */
  artist: string | null;
  album: string | null;
  /** As typed: "2024" or a full date. */
  releaseYear: string | null;
  genre: string | null;
  composer: string | null;
  /** Schema v6: album artist and a free comment, edited with the song details. */
  albumArtist: string | null;
  comment: string | null;
  /** Schema v7: the lyrics with the time each line starts, as LRC text (engines/lyric-sync.ts); null when not synced. */
  syncedLyrics: string | null;
}

/**
 * What an attached file is:
 * - 'take'  : another full recording of the idea (plays in Listen)
 * - 'stem'  : one part of a multitrack song (vocals, drums…), played together in the stem mixer
 * - 'video' : a video (a performance, a lesson, a rehearsal)
 */
export type TakeKind = 'take' | 'stem' | 'video';

/**
 * An extra recording attached to an idea: another take, a verse sung over the
 * lyrics, a guitar part. The idea's first recording stays in Fragment.audioPath;
 * every later one is a Take. Files live in the idea's folder as
 * "take-<takeId>.<ext>", so releasing or purging the idea removes them too.
 */
export interface Take {
  /** ULID, sortable by creation time. */
  id: string;
  fragmentId: string;
  /** Relative path, like Fragment.audioPath: "fragments/<fragmentId>/take-<takeId>.m4a". */
  audioPath: string;
  durationMs: number | null;
  createdAt: number;
  /** Optional short label, e.g. "Chorus, slower" or "Vocals". */
  label: string | null;
  /** Added in schema v4; older rows are takes. */
  kind: TakeKind;
}

/** A user-made playlist of recordings and videos. */
export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
}

/**
 * One entry in a playlist. Points at an idea's main recording (takeId null)
 * or at one of its takes or videos.
 */
export interface PlaylistItem {
  id: string;
  playlistId: string;
  fragmentId: string;
  takeId: string | null;
  /** 0-based order within the playlist. */
  position: number;
  addedAt: number;
}

/**
 * One time a fragment was shown on a resurface card.
 * Logged from day one so the future on-device Taste Engine
 * (docs/planning/RECOMMENDATION_ENGINE.md) has history to learn from.
 */
export interface Impression {
  id: string;
  fragmentId: string;
  mode: ResurfaceMode;
  shownAt: number;
  /** Score the engine gave this fragment when it was picked. */
  score: number;
  /** Probability this fragment was the one picked (needed for offline evaluation later). */
  propensity: number;
  /** The user's decision, or null if they left without deciding. */
  decision: ResurfaceDecision | null;
  decidedAt: number | null;
}

/** Fields needed to create a new fragment. Everything else gets defaults. */
export interface NewFragmentInput {
  kind: FragmentKind;
  title?: string | null;
  body?: string | null;
  audioPath?: string | null;
  durationMs?: number | null;
  isImported?: boolean;
}

/** Counts shown on the Sink home screen. */
export type SinkLayerCounts = Record<SinkLayer, number>;
