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
  /** Absolute file URI of the main recording, if any. */
  audioUri: string | null;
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
  audioUri?: string | null;
  durationMs?: number | null;
  isImported?: boolean;
}

/** Counts shown on the Sink home screen. */
export type SinkLayerCounts = Record<SinkLayer, number>;
