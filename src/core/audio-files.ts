/**
 * core/audio-files.ts
 *
 * Pure helpers for audio file names. Imported recordings keep their real
 * format (mp3, ogg, opus, wav, amr, m4a…) because players, especially iOS
 * AVPlayer, use the file extension to decide how to decode a local file.
 * Renaming an mp3 to .m4a can make it unplayable.
 */

/** Base name of every fragment's main audio file: "original.<ext>". */
export const ORIGINAL_AUDIO_BASE_NAME = 'original';

/** Extension used for in-app recordings, and as the fallback for unknown files. */
export const DEFAULT_AUDIO_EXTENSION = 'm4a';

/** Common audio MIME types → extension, for files whose name has no extension (some Android providers). */
const AUDIO_MIME_EXTENSIONS: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/amr': 'amr',
  'audio/3gpp': '3gp',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
};

/** Extension → MIME type, for handing a file to the share sheet. */
const AUDIO_EXTENSION_MIME_TYPES: Record<string, string> = {
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  amr: 'audio/amr',
  '3gp': 'audio/3gpp',
  flac: 'audio/flac',
  webm: 'audio/webm',
};

/** MIME type for an audio file name, e.g. "original.mp3" → "audio/mpeg". Falls back to "audio/*". */
export function getAudioMimeType(fileName: string): string {
  const extension = /\.([A-Za-z0-9]{1,5})$/.exec(fileName)?.[1]?.toLowerCase();
  return (extension && AUDIO_EXTENSION_MIME_TYPES[extension]) ?? 'audio/*';
}

/**
 * Chooses a safe extension for an imported audio file.
 * Uses the file name's extension when it looks valid (1–5 letters/digits), else the
 * MIME type, else "m4a". Always lowercase, never contains path characters.
 */
export function getAudioFileExtension(fileName: string, mimeType?: string | null): string {
  const nameMatch = /\.([A-Za-z0-9]{1,5})$/.exec(fileName.trim());
  if (nameMatch) return nameMatch[1].toLowerCase();
  const mimeExtension = mimeType ? AUDIO_MIME_EXTENSIONS[mimeType.toLowerCase().split(';')[0].trim()] : undefined;
  return mimeExtension ?? DEFAULT_AUDIO_EXTENSION;
}

/** "original.<ext>". */
export function getOriginalAudioFileName(extension: string = DEFAULT_AUDIO_EXTENSION): string {
  return `${ORIGINAL_AUDIO_BASE_NAME}.${extension}`;
}

/** The last segment of a relative path: "fragments/ABC/original.mp3" → "original.mp3". */
export function getFileNameFromPath(relativePath: string): string {
  const segments = relativePath.split('/');
  return segments[segments.length - 1];
}

/** True if a file name is a fragment's main audio file ("original.<ext>"). */
export function isOriginalAudioFileName(fileName: string): boolean {
  return /^original\.[a-z0-9]{1,5}$/.test(fileName);
}

/** Longest name part kept by toSafeFileBaseName (cloud providers and SD cards cap whole paths). */
const SAFE_FILE_BASE_NAME_MAX_LENGTH = 80;

/**
 * Text made safe to use as a file name on any folder (Windows, Android
 * document providers, cloud drives): drops \ / : * ? " < > | and control
 * characters, squeezes spaces, trims dots and spaces from the ends, and
 * shortens it. Null when nothing usable is left.
 * "Harbour Lights: v2?" → "Harbour Lights v2".
 */
export function toSafeFileBaseName(text: string | null | undefined): string | null {
  if (!text) return null;
  const safeName = text
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SAFE_FILE_BASE_NAME_MAX_LENGTH)
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return safeName || null;
}

/** Common video MIME types → extension. */
const VIDEO_MIME_EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/x-matroska': 'mkv',
};

/** Safe extension for a video file: the name's extension if valid, else the MIME type's, else "mp4". */
export function getVideoFileExtension(fileName: string, mimeType?: string | null): string {
  const nameMatch = /\.([A-Za-z0-9]{1,5})$/.exec(fileName.trim());
  if (nameMatch) return nameMatch[1].toLowerCase();
  return (mimeType && VIDEO_MIME_EXTENSIONS[mimeType.toLowerCase()]) ?? 'mp4';
}

/**
 * True for a "name" that is really an Android document id, such as
 * "msf:1000454829", "video:42", "primary:Movies" or "1000454829" (six or more digits). Some
 * pickers hand these back instead of the file's name; they mean nothing to
 * a person, so they are never shown as a label.
 */
export function isDocumentIdName(name: string): boolean {
  const trimmed = name.trim();
  return /^\d{6,}$/.test(trimmed) || /^(msf|document|video|audio|image|raw|primary|media|content):\S*$/i.test(trimmed);
}

/**
 * The best name for a picked file: the provider's display name, unless it is
 * missing or a document id, then the name from the URI (decoded) if that is
 * a real name, else "Audio file". Path parts are dropped.
 * ("msf:123", "Demo.mp3") → "Demo.mp3"; ("Demo.mp3", "msf:123") → "Demo.mp3".
 */
export function choosePickedFileName(displayName: string | null | undefined, uriName: string | null | undefined): string {
  for (const candidate of [displayName, uriName]) {
    if (!candidate) continue;
    let decoded = candidate;
    try {
      decoded = decodeURIComponent(candidate);
    } catch {
      // Not URI-encoded; use as is.
    }
    const lastPart = decoded.split(/[/\\]/).pop()?.trim() ?? '';
    if (lastPart && !isDocumentIdName(lastPart)) return lastPart;
    // "primary:Demo.mp3" (a volume, then the name) → "Demo.mp3"; "msf:123" has no name in it.
    const afterColon = lastPart.slice(lastPart.lastIndexOf(':') + 1).trim();
    if (afterColon.includes('.') && !isDocumentIdName(afterColon)) return afterColon;
  }
  return 'Audio file';
}

/** File name without its extension, trimmed to a label length: "Vocals FINAL.wav" → "Vocals FINAL". Null for a document id ("msf:123"). */
export function getLabelFromFileName(fileName: string, maxLength: number = 60): string | null {
  if (isDocumentIdName(fileName)) return null;
  const label = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, maxLength);
  return label || null;
}

/** Prefix of a take's file name: "take-<takeId>.<ext>". */
export const TAKE_AUDIO_FILE_PREFIX = 'take-';

/** File name for an extra take, e.g. ("01J…", "m4a") → "take-01J….m4a". */
export function getTakeAudioFileName(takeId: string, extension: string = DEFAULT_AUDIO_EXTENSION): string {
  return `${TAKE_AUDIO_FILE_PREFIX}${takeId}.${extension}`;
}

/** The take id inside a take file name, or null if it isn't one ("take-01J….mp3" → "01J…"). */
export function getTakeIdFromFileName(fileName: string): string | null {
  const takeMatch = /^take-([0-9A-Za-z]{1,40})\.[a-z0-9]{1,5}$/.exec(fileName);
  return takeMatch ? takeMatch[1] : null;
}

/** Timestamps before this (1 Jan 2000) can't be the real recording date of a memo. */
const EARLIEST_PLAUSIBLE_RECORDING_MS = Date.UTC(2000, 0, 1);

/**
 * Turns a file date reported by the system into a trustworthy epoch-ms timestamp.
 * - Some Android providers report SECONDS, not milliseconds: anything that only makes
 *   sense as seconds (≥ 2000 as seconds, < 2000 as ms) is multiplied by 1000.
 * - Missing, zero, or implausible (before 2000) dates fall back to `nowMs`.
 * - Future dates (wrong phone clock) are clamped to `nowMs`.
 */
export function normalizeFileTimestamp(rawTimestamp: number | null | undefined, nowMs: number): number {
  if (typeof rawTimestamp !== 'number' || !Number.isFinite(rawTimestamp) || rawTimestamp <= 0) return nowMs;
  let timestampMs = rawTimestamp;
  if (timestampMs < EARLIEST_PLAUSIBLE_RECORDING_MS && timestampMs * 1000 >= EARLIEST_PLAUSIBLE_RECORDING_MS) {
    timestampMs *= 1000;
  }
  if (timestampMs < EARLIEST_PLAUSIBLE_RECORDING_MS) return nowMs;
  return Math.min(timestampMs, nowMs);
}
