/**
 * services/fragment-service.ts
 *
 * Use cases that combine the database, the resurface engine and the file system.
 * Screens call these instead of stitching repositories together themselves.
 *
 * Each function takes the open database (from useSQLiteContext) and reads the
 * clock once at the top, so every write in one action shares the same timestamp.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { DIVE_SIZE } from '@/core/constants';
import { createId } from '@/core/ids';
import { clampTempoBpm } from '@/core/musical-details';
import { defaultRandom, type RandomSource } from '@/core/random';
import type { Fragment, ResurfaceDecision, ResurfaceMode } from '@/core/types';
import type { TagField } from '@/engines/audio-tag-writer';
import {
  applyDecision,
  getExpiredReleasedFragments,
  getRestorePatch,
  getReturnToSinkPatch,
  getShownPatch,
  pickDiveFragments,
  pickTideFragment,
  type ResurfacePick,
} from '@/engines/resurface-engine';
import {
  buildNewFragment,
  countFragmentsByStateAsync,
  deleteFragmentAsync,
  getAllFragmentsAsync,
  getFragmentAsync,
  getFragmentsByStateAsync,
  insertFragmentAsync,
  updateFragmentAsync,
} from '@/data/fragment-repository';
import { countImpressionsAsync, insertImpressionAsync, recordDecisionAsync } from '@/data/impression-repository';

import { deleteFragmentFiles, saveRecordingAsync } from './audio-storage';
import { writeFragmentTagsAsync, type FileTagResult } from './file-tags-service';

/** A fragment shown on a resurface card, plus the impression id to attach the decision to. */
export interface ResurfacedCard {
  fragment: Fragment;
  impressionId: string;
}

/** Result of a decision as the screen needs it. */
export type DecisionResult = { isSaved: true; fragment: Fragment } | { isSaved: false; reason: 'workbench_full' };

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

/**
 * Saves a new recording as a fragment. Moves the file first, then writes the row,
 * so a crash in between leaves at worst an orphan file, never a row without audio.
 */
export async function createAudioFragmentAsync(
  database: SQLiteDatabase,
  temporaryRecordingUri: string,
  durationMs: number,
  noteText: string | null
): Promise<Fragment> {
  const nowMs = Date.now();
  const fragmentId = createId(nowMs);
  const audioPath = await saveRecordingAsync(temporaryRecordingUri, fragmentId);
  const trimmedNote = noteText?.trim() || null;

  const fragment = buildNewFragment(
    { kind: trimmedNote ? 'mixed' : 'audio', audioPath, durationMs, body: trimmedNote },
    nowMs,
    fragmentId
  );
  await insertFragmentAsync(database, fragment);
  return fragment;
}

/** Saves a lyric line / note as a text fragment. */
export async function createTextFragmentAsync(database: SQLiteDatabase, bodyText: string): Promise<Fragment> {
  const fragment = buildNewFragment({ kind: 'text', body: bodyText.trim() }, Date.now());
  await insertFragmentAsync(database, fragment);
  return fragment;
}

// ---------------------------------------------------------------------------
// Resurfacing
// ---------------------------------------------------------------------------

/**
 * Picks fragments for a Tide (1) or a Dive (up to DIVE_SIZE), logs an impression
 * for each, and marks them as shown (so walking away = retry in a week).
 * Returns an empty list when nothing can resurface yet.
 */
export async function startResurfaceSessionAsync(
  database: SQLiteDatabase,
  mode: ResurfaceMode,
  random: RandomSource = defaultRandom
): Promise<ResurfacedCard[]> {
  const nowMs = Date.now();
  const allFragments = await getAllFragmentsAsync(database);
  const isFirstResurface = (await countImpressionsAsync(database)) === 0;
  const context = { nowMs, isFirstResurface };

  let picks: ResurfacePick[];
  if (mode === 'tide') {
    const tidePick = pickTideFragment(allFragments, context, random);
    picks = tidePick ? [tidePick] : [];
  } else {
    picks = pickDiveFragments(allFragments, context, DIVE_SIZE, random);
  }

  const cards: ResurfacedCard[] = [];
  // One transaction so a session is logged completely or not at all.
  await database.withTransactionAsync(async () => {
    for (const pick of picks) {
      const impressionId = createId(nowMs);
      await insertImpressionAsync(database, {
        id: impressionId,
        fragmentId: pick.fragment.id,
        mode,
        shownAt: nowMs,
        score: pick.score,
        propensity: pick.propensity,
        decision: null,
        decidedAt: null,
      });
      const shownPatch = getShownPatch(pick.fragment, nowMs);
      await updateFragmentAsync(database, pick.fragment.id, shownPatch);
      cards.push({ fragment: { ...pick.fragment, ...shownPatch }, impressionId });
    }
  });
  return cards;
}

/** Applies the user's decision on a resurfaced card and records it on the impression. */
export async function decideOnCardAsync(
  database: SQLiteDatabase,
  card: ResurfacedCard,
  decision: ResurfaceDecision
): Promise<DecisionResult> {
  const nowMs = Date.now();
  const workbenchCount = await countFragmentsByStateAsync(database, 'workbench');
  const outcome = applyDecision(card.fragment, decision, nowMs, workbenchCount);
  if (!outcome.isAllowed) {
    return { isSaved: false, reason: outcome.reason };
  }

  await database.withTransactionAsync(async () => {
    await updateFragmentAsync(database, card.fragment.id, outcome.patch);
    await recordDecisionAsync(database, card.impressionId, decision, nowMs);
  });
  return { isSaved: true, fragment: { ...card.fragment, ...outcome.patch } };
}

// ---------------------------------------------------------------------------
// Workbench, editing, release
// ---------------------------------------------------------------------------

/** Moves a Workbench fragment back into the Sink. */
export async function returnToSinkAsync(database: SQLiteDatabase, fragment: Fragment): Promise<void> {
  await updateFragmentAsync(database, fragment.id, getReturnToSinkPatch(fragment, Date.now()));
}

/** Releases a fragment from anywhere (soft delete, restorable for 30 days). */
export async function releaseFragmentAsync(database: SQLiteDatabase, fragment: Fragment): Promise<void> {
  const nowMs = Date.now();
  await updateFragmentAsync(database, fragment.id, { state: 'released', releasedAt: nowMs });
}

/** Restores a released fragment into the Sink. */
export async function restoreFragmentAsync(database: SQLiteDatabase, fragment: Fragment): Promise<void> {
  await updateFragmentAsync(database, fragment.id, getRestorePatch(fragment, Date.now()));
}

/** Saves edits to a fragment's title and text. A note added to a hum makes it 'mixed'. */
export async function saveFragmentTextAsync(
  database: SQLiteDatabase,
  fragment: Fragment,
  titleText: string,
  bodyText: string
): Promise<void> {
  const trimmedBody = bodyText.trim() || null;
  const nextKind = fragment.audioPath === null ? 'text' : trimmedBody ? 'mixed' : 'audio';
  await updateFragmentAsync(database, fragment.id, {
    title: titleText.trim() || fragment.title,
    body: trimmedBody,
    kind: nextKind,
    lastTouchedAt: Date.now(),
  });
}

/** Saves (or with null, removes) an idea's synced lyrics: LRC text from engines/lyric-sync.ts. */
export async function saveSyncedLyricsAsync(database: SQLiteDatabase, fragmentId: string, syncedLyrics: string | null): Promise<void> {
  await updateFragmentAsync(database, fragmentId, { syncedLyrics: syncedLyrics?.trim() || null, lastTouchedAt: Date.now() });
}

/**
 * Saves an idea's key and tempo. Pass null to clear either one.
 * The tempo is clamped to MIN_TEMPO_BPM…MAX_TEMPO_BPM.
 */
export async function saveMusicalDetailsAsync(
  database: SQLiteDatabase,
  fragmentId: string,
  musicalKey: string | null,
  tempoBpm: number | null
): Promise<void> {
  await updateFragmentAsync(database, fragmentId, {
    musicalKey,
    tempoBpm: tempoBpm === null ? null : clampTempoBpm(tempoBpm),
    lastTouchedAt: Date.now(),
  });
}

/** Records that the user opened or played a fragment. */
export async function touchFragmentAsync(database: SQLiteDatabase, fragmentId: string): Promise<void> {
  await updateFragmentAsync(database, fragmentId, { lastTouchedAt: Date.now() });
}

/**
 * Permanently deletes released fragments whose 30-day grace period is over,
 * including their audio. Called when the home screen opens. Returns how many were deleted.
 */
export async function purgeExpiredReleasedAsync(database: SQLiteDatabase): Promise<number> {
  const releasedFragments = await getFragmentsByStateAsync(database, 'released');
  const expiredFragments = getExpiredReleasedFragments(releasedFragments, Date.now());
  for (const fragment of expiredFragments) {
    await deleteFragmentAsync(database, fragment.id);
    deleteFragmentFiles(fragment.id);
  }
  return expiredFragments.length;
}

/** Re-exported for screens that need a single fragment. */
export { getFragmentAsync };

/** The song details a user can edit on the idea page (the same fields as the file's tags). */
export type SongDetails = Pick<Fragment, 'title' | 'artist' | 'albumArtist' | 'album' | 'releaseYear' | 'genre' | 'composer' | 'comment'>;

/** Longest comment kept; other details are cut at 200 characters. */
export const COMMENT_MAX_LENGTH = 2000;

/**
 * Saves song details (blank fields become null; a blank title keeps the old
 * one), then writes them into the recording file's tags. Returns what
 * happened to the file, or null when the idea has no recording.
 */
export async function saveSongDetailsAsync(database: SQLiteDatabase, fragmentId: string, songDetails: SongDetails): Promise<FileTagResult | null> {
  const clean = (text: string | null, maxLength = 200) => (text && text.trim() ? text.trim().slice(0, maxLength) : null);
  const current = await getFragmentAsync(database, fragmentId);
  if (!current) return null;
  await updateFragmentAsync(database, fragmentId, {
    title: clean(songDetails.title) ?? current.title,
    artist: clean(songDetails.artist),
    albumArtist: clean(songDetails.albumArtist),
    album: clean(songDetails.album),
    releaseYear: clean(songDetails.releaseYear),
    genre: clean(songDetails.genre),
    composer: clean(songDetails.composer),
    comment: clean(songDetails.comment, COMMENT_MAX_LENGTH),
    lastTouchedAt: Date.now(),
  });
  const saved = await getFragmentAsync(database, fragmentId);
  return saved ? writeFragmentTagsAsync(saved, SONG_DETAIL_TAG_FIELDS) : null;
}

/** The tag fields the song details sheet edits. */
export const SONG_DETAIL_TAG_FIELDS: readonly TagField[] = ['title', 'artist', 'albumArtist', 'album', 'year', 'genre', 'composer', 'comment'];

/**
 * Writes the given fields of an idea, as stored now, into its recording file.
 * Used when the idea page closes after the title, lyrics, key or tempo
 * changed. Never rejects.
 */
export async function syncFragmentFileTagsAsync(database: SQLiteDatabase, fragmentId: string, fields: readonly TagField[]): Promise<FileTagResult | null> {
  if (fields.length === 0) return null;
  const fragment = await getFragmentAsync(database, fragmentId);
  return fragment ? writeFragmentTagsAsync(fragment, fields) : null;
}
