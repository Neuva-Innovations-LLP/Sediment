/**
 * engines/folder-mirror.ts
 *
 * Decides what to change in the library folder so it matches the phone,
 * without reading the folder's files back. Every file written there is
 * remembered with a fingerprint (text: a hash of its content; recordings:
 * size and last-changed time on the phone). Next time, only files whose
 * fingerprint changed are written again, and files no longer wanted are
 * deleted. Pure, so it's unit-tested.
 *
 * Since 0.1.2 the folder holds one backup ZIP instead of a mirrored library
 * (services/backup-service.ts), so the mirror plan is no longer used. The
 * entry-name helpers (pairEntryNames, getNameFromEntryUri) still are, by
 * services/folder-tree.ts.
 * TODO(0.1.3): remove planMirror and the fingerprints with their tests.
 */

/** A file the folder should hold, with its current fingerprint. */
export interface MirrorFile {
  /** Path inside the library folder, e.g. "fragments/<id>/original.m4a". */
  path: string;
  fingerprint: string;
}

/** What was last written: fingerprint by path. */
export type MirrorRecord = Record<string, string>;

/** The changes to make. */
export interface MirrorPlan {
  /** Paths to (re)write, in the order given. */
  toWrite: string[];
  /** Paths to delete. */
  toDelete: string[];
}

/** Compares what the folder should hold with what was last written there. */
export function planMirror(desiredFiles: readonly MirrorFile[], record: Readonly<MirrorRecord>): MirrorPlan {
  const desiredPaths = new Set<string>();
  const toWrite: string[] = [];
  for (const file of desiredFiles) {
    desiredPaths.add(file.path);
    if (record[file.path] !== file.fingerprint) toWrite.push(file.path);
  }
  const toDelete = Object.keys(record).filter((path) => !desiredPaths.has(path));
  return { toWrite, toDelete };
}

/**
 * Fingerprint of a text file: length plus a 32-bit FNV-1a hash of its UTF-16
 * code units. Not for security; only to notice that the text changed.
 */
export function fingerprintText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `t${text.length}-${hash.toString(16)}`;
}

/** Fingerprint of a stored recording: its size and when it last changed on the phone. */
export function fingerprintStoredFile(sizeBytes: number, modifiedAtMs: number | null): string {
  return `f${sizeBytes}-${modifiedAtMs ?? 0}`;
}

/**
 * Drops remembered files under folders that are gone from the library folder
 * (someone deleted them there), so they are written again.
 * `existingTopFolders` are the names found under "fragments/".
 */
export function forgetMissingFolders(record: Readonly<MirrorRecord>, existingTopFolders: ReadonlySet<string>): MirrorRecord {
  const keptRecord: MirrorRecord = {};
  for (const [path, fingerprint] of Object.entries(record)) {
    const parts = path.split('/');
    if (parts.length === 3 && parts[0] === 'fragments' && !existingTopFolders.has(parts[1])) continue;
    keptRecord[path] = fingerprint;
  }
  return keptRecord;
}

/**
 * The name of a file or folder, read from its URI. Plain file:// URIs end in
 * the name. Android document URIs end in an encoded document id that usually
 * holds the whole path ("primary%3AMusic%2FSediment%20library" →
 * "Sediment library"); the last part after "/" (or after ":" for a top-level
 * folder) is the name. Some providers (Google Drive) use opaque ids instead,
 * which is why the folder code prefers the display names the system reports
 * and uses this only when those aren't available.
 */
export function getNameFromEntryUri(uri: string): string {
  const lastSegment = uri.replace(/\/+$/, '').split('/').pop() ?? '';
  let decoded = lastSegment;
  try {
    decoded = decodeURIComponent(lastSegment);
  } catch {
    // Not valid percent-encoding: use it as it is.
  }
  const afterSlash = decoded.split('/').pop() ?? decoded;
  return afterSlash.includes(':') && !decoded.includes('/') ? (afterSlash.split(':').pop() ?? afterSlash) : afterSlash;
}

/**
 * Pairs a folder's entries with the display names the system lists for it,
 * when both lists line up (same length); otherwise reads each name from its
 * URI. Returns one name per entry, in order.
 */
export function pairEntryNames(entryUris: readonly string[], displayNames: readonly string[] | null): string[] {
  if (displayNames && displayNames.length === entryUris.length) return [...displayNames];
  return entryUris.map(getNameFromEntryUri);
}
