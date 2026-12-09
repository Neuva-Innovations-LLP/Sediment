/**
 * engines/combine.ts
 *
 * Combine: the fourth resurfacing decision. An old idea joins another one
 * (usually a Workbench song) instead of being kept or let go on its own:
 * - its recording and takes are copied onto the target as takes, labelled
 *   with where they came from;
 * - its stems and videos go across as stems and videos;
 * - its words are added to the end of the target's lyrics under a short
 *   heading, so nothing is overwritten;
 * - a key or tempo the target lacks is filled from it;
 * - the original is released, so it can still be restored for 30 days.
 * Copying (not moving) keeps that restore complete.
 *
 * Pure: this works out the plan; services/combine-service.ts carries it out.
 */

import type { Fragment, FragmentKind, Take, TakeKind } from '@/core/types';

/** One file to copy onto the target as a take. */
export interface CombineFileCopy {
  /** Relative path of the source file. */
  sourceAudioPath: string;
  kind: TakeKind;
  label: string;
  durationMs: number | null;
}

/** What combining `source` into `target` changes. */
export interface CombinePlan {
  targetPatch: Partial<Fragment>;
  sourcePatch: Partial<Fragment>;
  fileCopies: CombineFileCopy[];
}

/** Takes from one idea are labelled "<label> · from <source name>", trimmed to fit. */
const MAX_LABEL_LENGTH = 60;

/** A short name for the source idea, for labels and the lyric heading. */
export function getSourceName(source: Fragment): string {
  return source.title?.trim() || 'an old idea';
}

/** The target's lyrics with the source's text added under a heading. Unchanged if the source has no text. */
export function mergeLyrics(targetBody: string | null, sourceBody: string | null, sourceName: string): string | null {
  const addedText = sourceBody?.trim();
  if (!addedText) return targetBody;
  const existingText = targetBody?.trimEnd();
  const section = `— from “${sourceName}” —\n${addedText}`;
  return existingText ? `${existingText}\n\n${section}` : section;
}

/** The target's kind once it may have gained audio or text. */
function getCombinedKind(target: Fragment, hasAudio: boolean, hasText: boolean): FragmentKind {
  const willHaveAudio = target.audioPath !== null || hasAudio;
  const willHaveText = Boolean(target.body?.trim()) || hasText;
  if (willHaveAudio && willHaveText) return 'mixed';
  return willHaveAudio ? 'audio' : 'text';
}

/** Builds a take label, keeping it within MAX_LABEL_LENGTH. */
function makeLabel(prefix: string, sourceName: string): string {
  const label = `${prefix} · from ${sourceName}`;
  return label.length <= MAX_LABEL_LENGTH ? label : `${label.slice(0, MAX_LABEL_LENGTH - 1)}…`;
}

/**
 * Plans combining `source` (with its takes, stems and videos) into `target`.
 * @throws Error if source and target are the same idea, or either is released.
 */
export function planCombine(source: Fragment, sourceTakes: readonly Take[], target: Fragment, nowMs: number): CombinePlan {
  if (source.id === target.id) throw new Error('An idea can’t be combined with itself.');
  if (source.state === 'released' || target.state === 'released') throw new Error('Released ideas can’t be combined.');

  const sourceName = getSourceName(source);
  const fileCopies: CombineFileCopy[] = [];
  if (source.audioPath) {
    fileCopies.push({ sourceAudioPath: source.audioPath, kind: 'take', label: makeLabel('Recording', sourceName), durationMs: source.durationMs });
  }
  const orderedTakes = [...sourceTakes].sort((first, second) => first.createdAt - second.createdAt);
  orderedTakes.forEach((take, takeIndex) => {
    const prefix = take.label ?? (take.kind === 'take' ? `Take ${takeIndex + 2}` : take.kind === 'stem' ? 'Stem' : 'Video');
    fileCopies.push({ sourceAudioPath: take.audioPath, kind: take.kind, label: makeLabel(prefix, sourceName), durationMs: take.durationMs });
  });

  const mergedBody = mergeLyrics(target.body, source.body, sourceName);
  const hasNewAudio = fileCopies.some((copy) => copy.kind === 'take');
  const targetPatch: Partial<Fragment> = {
    body: mergedBody,
    kind: getCombinedKind(target, hasNewAudio, Boolean(source.body?.trim())),
    musicalKey: target.musicalKey ?? source.musicalKey,
    tempoBpm: target.tempoBpm ?? source.tempoBpm,
    lastTouchedAt: nowMs,
  };
  return { targetPatch, sourcePatch: { state: 'released', releasedAt: nowMs }, fileCopies };
}

/** Ideas an idea can be combined into: Workbench ideas first (most recent), then others still sinking, never itself or released ones. */
export function getCombineTargets(source: Fragment, candidates: readonly Fragment[]): Fragment[] {
  const eligible = candidates.filter((candidate) => candidate.id !== source.id && candidate.state !== 'released');
  const workbench = eligible.filter((candidate) => candidate.state === 'workbench').sort((first, second) => second.lastTouchedAt - first.lastTouchedAt);
  // Sinking ideas only if titled: an untitled hum is hard to pick from a list.
  const titledSinking = eligible
    .filter((candidate) => candidate.state === 'sinking' && candidate.title?.trim())
    .sort((first, second) => second.lastTouchedAt - first.lastTouchedAt);
  return [...workbench, ...titledSinking];
}
