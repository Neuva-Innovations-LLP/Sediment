/**
 * services/combine-service.ts
 *
 * Carries out a Combine (see engines/combine.ts): copies the source idea's
 * files into the target's folder as takes, then in one transaction adds the
 * takes, updates the target, releases the source and (from a resurface card)
 * records the decision. If anything fails, copied files are removed and the
 * database is unchanged.
 */

import { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getAudioFileExtension, getTakeAudioFileName } from '@/core/audio-files';
import { createId } from '@/core/ids';
import type { Fragment, Take } from '@/core/types';
import { getAllFragmentsAsync, updateFragmentAsync } from '@/data/fragment-repository';
import { recordDecisionAsync } from '@/data/impression-repository';
import { getTakesForFragmentAsync, insertTakeAsync } from '@/data/take-repository';
import { getCombineTargets, planCombine } from '@/engines/combine';

import { copyAudioIntoFragmentAsync, deleteAudioFile, doesAudioFileExist, getAudioFileUri } from './audio-storage';

/** What a Combine did. */
export interface CombineResult {
  target: Fragment;
  /** Files copied onto the target. */
  copiedFileCount: number;
  /** Files of the source that were missing on the phone and so not copied. */
  missingFileCount: number;
}

/** Ideas `source` can be combined into, Workbench first. */
export async function getCombineTargetsAsync(database: SQLiteDatabase, source: Fragment): Promise<Fragment[]> {
  return getCombineTargets(source, await getAllFragmentsAsync(database));
}

/**
 * Combines `source` into `target`. Pass `impressionId` when it comes from a
 * resurface card, so the decision is recorded for the Taste Engine.
 */
export async function combineIdeasAsync(database: SQLiteDatabase, source: Fragment, target: Fragment, impressionId?: string): Promise<CombineResult> {
  const nowMs = Date.now();
  const plan = planCombine(source, await getTakesForFragmentAsync(database, source.id), target, nowMs);

  const newTakes: Take[] = [];
  const copiedPaths: string[] = [];
  let missingFileCount = 0;
  try {
    for (const [copyIndex, fileCopy] of plan.fileCopies.entries()) {
      if (!doesAudioFileExist(fileCopy.sourceAudioPath)) {
        missingFileCount += 1;
        continue;
      }
      // Distinct, ordered ids even within the same millisecond.
      const takeId = createId(nowMs + copyIndex);
      const extension = getAudioFileExtension(fileCopy.sourceAudioPath);
      const audioPath = await copyAudioIntoFragmentAsync(
        new File(getAudioFileUri(fileCopy.sourceAudioPath)),
        target.id,
        extension,
        getTakeAudioFileName(takeId, extension)
      );
      copiedPaths.push(audioPath);
      newTakes.push({
        id: takeId,
        fragmentId: target.id,
        audioPath,
        durationMs: fileCopy.durationMs,
        createdAt: nowMs + copyIndex,
        label: fileCopy.label,
        kind: fileCopy.kind,
      });
    }

    await database.withTransactionAsync(async () => {
      for (const take of newTakes) await insertTakeAsync(database, take);
      await updateFragmentAsync(database, target.id, plan.targetPatch);
      await updateFragmentAsync(database, source.id, plan.sourcePatch);
      if (impressionId) await recordDecisionAsync(database, impressionId, 'combine', nowMs);
    });
  } catch (caughtError) {
    for (const audioPath of copiedPaths) deleteAudioFile(audioPath);
    throw caughtError;
  }

  return { target: { ...target, ...plan.targetPatch }, copiedFileCount: newTakes.length, missingFileCount };
}
