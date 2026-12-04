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
