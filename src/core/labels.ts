/**
 * core/labels.ts
 *
 * Human-friendly text derived from data: automatic fragment titles,
 * relative ages ("8 months ago") and durations ("0:14").
 * Kept pure so it can be tested and reused by notifications and screens.
 */

import { DAY_MS, HOUR_MS, MINUTE_MS } from './constants';
import type { FragmentKind } from './types';

const WEEKDAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Names a part of the day from an hour (0–23). */
export function getTimeOfDayName(hour: number): string {
  if (hour < 5) return 'Late-night';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  if (hour < 21) return 'Evening';
  return 'Late-night';
}

/**
 * Builds the automatic title shown for a new fragment, so nothing is ever
 * called "New Recording 147". Example: "Late-night hum · Tue".
 */
export function createAutoTitle(kind: FragmentKind, createdAt: number): string {
  const createdDate = new Date(createdAt);
  const timeOfDayName = getTimeOfDayName(createdDate.getHours());
  const kindName = kind === 'text' ? 'line' : 'hum';
  return `${timeOfDayName} ${kindName} · ${WEEKDAY_SHORT_NAMES[createdDate.getDay()]}`;
}

/** Formats how long ago something happened, e.g. "just now", "3 days ago", "8 months ago". */
export function formatRelativeAge(thenMs: number, nowMs: number): string {
  const ageMs = Math.max(0, nowMs - thenMs);
  if (ageMs < MINUTE_MS) return 'just now';
  if (ageMs < HOUR_MS) return pluralize(Math.floor(ageMs / MINUTE_MS), 'minute') + ' ago';
  if (ageMs < DAY_MS) return pluralize(Math.floor(ageMs / HOUR_MS), 'hour') + ' ago';
  if (ageMs < 30 * DAY_MS) return pluralize(Math.floor(ageMs / DAY_MS), 'day') + ' ago';
  if (ageMs < 365 * DAY_MS) return pluralize(Math.floor(ageMs / (30 * DAY_MS)), 'month') + ' ago';
  return pluralize(Math.floor(ageMs / (365 * DAY_MS)), 'year') + ' ago';
}

/** Formats how far away a future moment is, e.g. "in 3 weeks", "in 2 months", "in 1 year". */
export function formatTimeUntil(futureMs: number, nowMs: number): string {
  const remainingMs = Math.max(0, futureMs - nowMs);
  if (remainingMs < DAY_MS) return 'within a day';
  if (remainingMs < 14 * DAY_MS) return 'in ' + pluralize(Math.round(remainingMs / DAY_MS), 'day');
  if (remainingMs < 60 * DAY_MS) return 'in ' + pluralize(Math.round(remainingMs / (7 * DAY_MS)), 'week');
  if (remainingMs < 365 * DAY_MS) return 'in ' + pluralize(Math.round(remainingMs / (30 * DAY_MS)), 'month');
  return 'in ' + pluralize(Math.round(remainingMs / (365 * DAY_MS)), 'year');
}

/** Formats a duration in ms as m:ss, e.g. 14200 → "0:14". */
export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** Formats an absolute date like "Mar 14, 11:52 pm" for resurface cards. */
export function formatCaptureMoment(timestampMs: number): string {
  const date = new Date(timestampMs);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hour12 = date.getHours() % 12 === 0 ? 12 : date.getHours() % 12;
  const meridiem = date.getHours() < 12 ? 'am' : 'pm';
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${monthNames[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${hour12}:${minutes} ${meridiem}`;
}

/** Title for an imported recording from its file name: "Riff idea 3.m4a" → "Riff idea 3". */
export function getTitleFromFileName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '');
  return withoutExtension.trim() || 'Imported recording';
}

/** "1 day" / "3 days". */
function pluralize(count: number, unitName: string): string {
  return `${count} ${unitName}${count === 1 ? '' : 's'}`;
}

/** 24-hour clock time → "7:00 pm". */
export function formatClockTime(hour: number, minute: number): string {
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minute.toString().padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}
