/**
 * engines/audio-tag-writer.ts
 *
 * Writes song details back into an audio file's own tags, so other players,
 * DAWs and file managers see what the user typed in Sediment. The reverse of
 * engines/audio-tags.ts, for the same fields:
 * - MP3: the ID3v2 tag at the start (kept at its version, 2.3 when new) and
 *   the old ID3v1 tag at the end, if there is one.
 * - M4A / MP4: the iTunes "ilst" list inside moov/udta/meta. When the moov
 *   atom sits before the audio, every chunk offset is moved by the change in
 *   size, so the audio still plays.
 * - FLAC: the VORBIS_COMMENT block.
 * - WAV: the LIST/INFO chunk and an "id3 " chunk (INFO has no lyrics, key,
 *   tempo or album artist).
 * Ogg is not written: its pages would need re-numbering and new checksums.
 *
 * Only the fields given are changed: undefined leaves a field as it is in the
 * file, null removes it, text replaces it. Everything else in the file
 * (artwork, ReplayGain, chapters, the audio itself) is copied unchanged.
 *
 * Pure: bytes in, bytes out. Throws TagWriteError when a file can't be
 * written safely; the caller then leaves the file untouched.
 */

import { formatTaggedKey } from '@/core/musical-details';

import { detectContainer, listMp4Atoms, WAV_INFO_FIELDS, type AudioContainer, type AudioTags, type Mp4Atom } from './audio-tags';

/** Fields that can be written. undefined = leave as is, null = remove. */
export interface TagValues {
  title?: string | null;
  artist?: string | null;
  albumArtist?: string | null;
  album?: string | null;
  /** "2019" or a full date. */
  year?: string | null;
  genre?: string | null;
  composer?: string | null;
  comment?: string | null;
  lyrics?: string | null;
  tempoBpm?: number | null;
  /** Stored form, e.g. "A minor"; written as "Am". */
  musicalKey?: string | null;
}

/** Field names, in a fixed order. */
const TAG_FIELDS = ['title', 'artist', 'albumArtist', 'album', 'year', 'genre', 'composer', 'comment', 'lyrics', 'tempoBpm', 'musicalKey'] as const;

/** One writable field. */
export type TagField = (typeof TAG_FIELDS)[number];

/** Why a file couldn't be written. */
export class TagWriteError extends Error {}

/** Containers this writer can change. */
export function canWriteTags(container: AudioContainer): boolean {
  return container === 'mp3' || container === 'mp4' || container === 'flac' || container === 'wav';
}

/** Fields that were given (as text, a number or null). */
function getGivenFields(values: TagValues): TagField[] {
  return TAG_FIELDS.filter((field) => values[field] !== undefined);
}

/** A field's value as the text written into the file, or null to remove it. */
function getText(values: TagValues, field: TagField): string | null {
  const value = values[field];
  if (value === undefined || value === null) return null;
  if (field === 'musicalKey') return formatTaggedKey(value as string);
  if (field === 'tempoBpm') return Number.isFinite(value) && (value as number) > 0 ? String(Math.round(value as number)) : null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

// ---------------------------------------------------------------------------
// Byte helpers
// ---------------------------------------------------------------------------

/** UTF-8 bytes of a string. Hand-written so it doesn't depend on TextEncoder. */
export function encodeUtf8(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0xfffd;
    if (codePoint < 0x80) bytes.push(codePoint);
    else if (codePoint < 0x800) bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    else if (codePoint < 0x10000) bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    else bytes.push(0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3f), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
  }
  return Uint8Array.from(bytes);
}

/** UTF-16 little-endian with a byte-order mark (ID3v2.3 encoding 1). */
function encodeUtf16WithBom(text: string): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    bytes[2 + index * 2] = unit & 0xff;
    bytes[3 + index * 2] = unit >> 8;
  }
  return bytes;
}

/** One byte per character, for ASCII ids and ISO-8859-1 text (unknown characters become "?"). */
function encodeLatin1(text: string): Uint8Array {
  return Uint8Array.from(Array.from(text, (character) => {
    const code = character.charCodeAt(0);
    return code < 256 ? code : 0x3f;
  }));
}

/** Joins byte arrays. */
export function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function uint32BE(value: number): Uint8Array {
  return Uint8Array.of((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function uint32LE(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

function syncsafe(value: number): Uint8Array {
  return Uint8Array.of((value >> 21) & 0x7f, (value >> 14) & 0x7f, (value >> 7) & 0x7f, value & 0x7f);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readSyncsafe(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] & 0x7f) << 21) | ((bytes[offset + 1] & 0x7f) << 14) | ((bytes[offset + 2] & 0x7f) << 7) | (bytes[offset + 3] & 0x7f);
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let text = '';
  for (let index = offset; index < offset + length && index < bytes.length; index += 1) text += String.fromCharCode(bytes[index]);
  return text;
}

/** Removes ID3 unsynchronisation (0xFF 0x00 → 0xFF). */
function removeUnsynchronisation(bytes: Uint8Array): Uint8Array {
  const output = new Uint8Array(bytes.length);
  let outputLength = 0;
  for (let index = 0; index < bytes.length; index += 1) {
    output[outputLength] = bytes[index];
    outputLength += 1;
    if (bytes[index] === 0xff && bytes[index + 1] === 0x00) index += 1;
  }
  return output.subarray(0, outputLength);
}

// ---------------------------------------------------------------------------
// ID3v2 (MP3, and the "id3 " chunk of WAV)
// ---------------------------------------------------------------------------

/** Frames each field owns, for v2.3/2.4. All of them are removed before the new one is added. */
const ID3_FIELD_FRAMES: Record<TagField, readonly string[]> = {
  title: ['TIT2'],
  artist: ['TPE1'],
  albumArtist: ['TPE2'],
  album: ['TALB'],
  year: ['TYER', 'TDRC', 'TORY', 'TDOR', 'TDAT'],
  genre: ['TCON'],
  composer: ['TCOM'],
  comment: ['COMM'],
  lyrics: ['USLT'],
  tempoBpm: ['TBPM'],
  musicalKey: ['TKEY'],
};

/** The text frame written for each field (year depends on the version). */
const ID3_TEXT_FRAME_IDS: Partial<Record<TagField, string>> = {
  title: 'TIT2',
  artist: 'TPE1',
  albumArtist: 'TPE2',
  album: 'TALB',
  genre: 'TCON',
  composer: 'TCOM',
  tempoBpm: 'TBPM',
  musicalKey: 'TKEY',
};

/** Padding left after the frames, so small later edits fit. */
const ID3_PADDING_BYTES = 512;

/** One frame copied from an existing tag. */
interface RawId3Frame {
  id: string;
  /** Header and content, exactly as they were. */
  bytes: Uint8Array;
  /** Content only (for checking a COMM description). */
  content: Uint8Array;
}

/** An existing tag, split up. */
interface ParsedId3 {
  majorVersion: number;
  frames: RawId3Frame[];
  /** Total bytes the tag took in the file (header, body and any footer). */
  totalLength: number;
}

/** Splits an ID3v2 tag into frames. Null if `bytes` doesn't start with one. */
function parseId3Frames(bytes: Uint8Array): ParsedId3 | null {
  if (bytes.length < 10 || readAscii(bytes, 0, 3) !== 'ID3') return null;
  const majorVersion = bytes[3];
  const flags = bytes[5];
  const tagSize = readSyncsafe(bytes, 6);
  const totalLength = 10 + tagSize + (majorVersion === 4 && flags & 0x10 ? 10 : 0);
  if (totalLength > bytes.length) throw new TagWriteError('The file’s tag is damaged.');
  // v2.2 frames are a different shape; they are dropped and a fresh v2.3 tag is written.
  if (majorVersion < 3 || majorVersion > 4) return { majorVersion: 3, frames: [], totalLength };

  let body = bytes.subarray(10, 10 + tagSize);
  if (majorVersion === 3 && flags & 0x80) body = removeUnsynchronisation(body);
  let offset = 0;
  if (flags & 0x40) offset = majorVersion === 3 ? readUint32BE(body, 0) + 4 : readSyncsafe(body, 0);

  const frames: RawId3Frame[] = [];
  while (offset + 10 <= body.length) {
    const id = readAscii(body, offset, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const frameSize = majorVersion === 4 ? readSyncsafe(body, offset + 4) : readUint32BE(body, offset + 4);
    const frameEnd = offset + 10 + frameSize;
    if (frameSize <= 0 || frameEnd > body.length) break;
    frames.push({ id, bytes: body.slice(offset, frameEnd), content: body.subarray(offset + 10, frameEnd) });
    offset = frameEnd;
  }
  return { majorVersion, frames, totalLength };
}

/** A COMM frame other software uses for machine data (iTunNORM, iTunSMPB…), which must be kept. */
function isMachineComment(frame: RawId3Frame): boolean {
  if (frame.content.length < 5) return false;
  const description = readAscii(frame.content, 4, 16).replace(/[\u0000þÿ]/g, '');
  return description.startsWith('iTun');
}

/** A complete frame: id, size, two flag bytes, content. */
function buildId3Frame(id: string, content: Uint8Array, majorVersion: number): Uint8Array {
  return concatBytes([encodeLatin1(id), majorVersion === 4 ? syncsafe(content.length) : uint32BE(content.length), Uint8Array.of(0, 0), content]);
}

/** Encoding byte and text: UTF-8 in v2.4, UTF-16 in v2.3 (which has no UTF-8). */
function encodeId3Text(text: string, majorVersion: number): { encoding: number; bytes: Uint8Array; terminator: Uint8Array } {
  return majorVersion === 4
    ? { encoding: 3, bytes: encodeUtf8(text), terminator: Uint8Array.of(0) }
    : { encoding: 1, bytes: encodeUtf16WithBom(text), terminator: Uint8Array.of(0xff, 0xfe, 0, 0) };
}

/** A text frame (TIT2, TPE1…). */
function buildId3TextFrame(id: string, text: string, majorVersion: number): Uint8Array {
  const { encoding, bytes } = encodeId3Text(text, majorVersion);
  return buildId3Frame(id, concatBytes([Uint8Array.of(encoding), bytes]), majorVersion);
}

/** COMM or USLT: encoding, language, empty description, text. */
function buildId3LanguageFrame(id: 'COMM' | 'USLT', text: string, majorVersion: number): Uint8Array {
  const { encoding, bytes, terminator } = encodeId3Text(text, majorVersion);
  return buildId3Frame(id, concatBytes([Uint8Array.of(encoding), encodeLatin1('eng'), terminator, bytes]), majorVersion);
}

/** The new frames for the given fields. */
function buildId3FramesForValues(values: TagValues, majorVersion: number): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (const field of getGivenFields(values)) {
    const text = getText(values, field);
    if (text === null) continue;
    if (field === 'comment') frames.push(buildId3LanguageFrame('COMM', text, majorVersion));
    else if (field === 'lyrics') frames.push(buildId3LanguageFrame('USLT', text, majorVersion));
    else if (field === 'year') {
      if (majorVersion === 4) frames.push(buildId3TextFrame('TDRC', text, majorVersion));
      else frames.push(buildId3TextFrame('TYER', /^\d{4}/.exec(text)?.[0] ?? text, majorVersion));
    } else {
      const id = ID3_TEXT_FRAME_IDS[field];
      if (id) frames.push(buildId3TextFrame(id, text, majorVersion));
    }
  }
  return frames;
}

/**
 * A whole new ID3v2 tag: the new frames first, then every frame of the old
 * tag that isn't replaced. Null when there would be no frames at all.
 */
export function buildId3Tag(existing: ParsedId3 | null, values: TagValues): Uint8Array | null {
  const majorVersion = existing?.majorVersion ?? 3;
  const replacedIds = new Set(getGivenFields(values).flatMap((field) => ID3_FIELD_FRAMES[field]));
  const kept = (existing?.frames ?? []).filter((frame) => !replacedIds.has(frame.id) || (frame.id === 'COMM' && isMachineComment(frame)));
  const frames = [...buildId3FramesForValues(values, majorVersion), ...kept.map((frame) => frame.bytes)];
  if (frames.length === 0) return null;
  const body = concatBytes([...frames, new Uint8Array(ID3_PADDING_BYTES)]);
  return concatBytes([encodeLatin1('ID3'), Uint8Array.of(majorVersion, 0, 0), syncsafe(body.length), body]);
}

/** Rewrites the 128-byte ID3v1 tag with the given fields (title, artist, album, year, comment). */
function updateId3v1(tail: Uint8Array, values: TagValues): Uint8Array {
  const updated = tail.slice();
  const setField = (field: TagField, start: number, length: number) => {
    if (values[field] === undefined) return;
    const text = getText(values, field) ?? '';
    updated.fill(0, start, start + length);
    updated.set(encodeLatin1(text).subarray(0, length), start);
  };
  setField('title', 3, 30);
  setField('artist', 33, 30);
  setField('album', 63, 30);
  setField('year', 93, 4);
  // ID3v1.1 keeps a track number in the last two bytes of the comment.
  setField('comment', 97, updated[125] === 0 && updated[126] !== 0 ? 28 : 30);
  return updated;
}

/** MP3: new ID3v2 tag, the audio unchanged, ID3v1 updated if present. */
function writeMp3Tags(file: Uint8Array, values: TagValues): Uint8Array {
  const existing = parseId3Frames(file);
  const audioStart = existing?.totalLength ?? 0;
  const hasId3v1 = file.length - audioStart >= 128 && readAscii(file, file.length - 128, 3) === 'TAG';
  const audioEnd = hasId3v1 ? file.length - 128 : file.length;
  const tag = buildId3Tag(existing, values);
  const parts = [tag ?? new Uint8Array(0), file.subarray(audioStart, audioEnd)];
  if (hasId3v1) parts.push(updateId3v1(file.subarray(audioEnd), values));
  return concatBytes(parts);
}

// ---------------------------------------------------------------------------
// MP4 / M4A
// ---------------------------------------------------------------------------

/** Item atoms each field owns. The © sign is the single byte 0xA9. */
const MP4_FIELD_ATOMS: Record<TagField, readonly string[]> = {
  title: ['©nam'],
  artist: ['©ART'],
  albumArtist: ['aART'],
  album: ['©alb'],
  year: ['©day'],
  genre: ['©gen', 'gnre'],
  composer: ['©wrt'],
  comment: ['©cmt'],
  lyrics: ['©lyr'],
  tempoBpm: ['tmpo'],
  musicalKey: [],
};

/** Freeform ("----") names each field owns. */
const MP4_FIELD_FREEFORM_NAMES: Partial<Record<TagField, readonly string[]>> = {
  tempoBpm: ['bpm', 'tempo'],
  musicalKey: ['initialkey', 'key'],
};

/** An atom with a 32-bit size. */
function buildAtom(type: string, ...children: Uint8Array[]): Uint8Array {
  const content = concatBytes(children);
  return concatBytes([uint32BE(content.length + 8), encodeLatin1(type), content]);
}

/** A "data" atom: version 0, the type code, a zero locale, the value. */
function buildDataAtom(typeCode: number, value: Uint8Array): Uint8Array {
  return buildAtom('data', uint32BE(typeCode), uint32BE(0), value);
}

/** The new items for the given fields. */
function buildIlstItems(values: TagValues): Uint8Array[] {
  const items: Uint8Array[] = [];
  for (const field of getGivenFields(values)) {
    const text = getText(values, field);
    if (text === null) continue;
    if (field === 'tempoBpm') {
      const tempo = Math.min(Number(text), 0xffff);
      items.push(buildAtom('tmpo', buildDataAtom(21, Uint8Array.of(tempo >> 8, tempo & 0xff))));
    } else if (field === 'musicalKey') {
      items.push(
        buildAtom(
          '----',
          buildAtom('mean', uint32BE(0), encodeLatin1('com.apple.iTunes')),
          buildAtom('name', uint32BE(0), encodeLatin1('initialkey')),
          buildDataAtom(1, encodeUtf8(text))
        )
      );
    } else {
      items.push(buildAtom(MP4_FIELD_ATOMS[field][0], buildDataAtom(1, encodeUtf8(text))));
    }
  }
  return items;
}

/** Whether an existing ilst item is owned by one of the given fields. */
function isReplacedIlstItem(bytes: Uint8Array, item: Mp4Atom, fields: readonly TagField[]): boolean {
  if (fields.some((field) => MP4_FIELD_ATOMS[field].includes(item.type))) return true;
  if (item.type !== '----') return false;
  const nameAtom = listMp4Atoms(bytes, item.contentStart, item.end).find((child) => child.type === 'name');
  if (!nameAtom) return false;
  const name = readAscii(bytes, nameAtom.contentStart + 4, nameAtom.end - nameAtom.contentStart - 4).toLowerCase();
  return fields.some((field) => MP4_FIELD_FREEFORM_NAMES[field]?.includes(name));
}

/** The 33-byte handler atom an iTunes metadata box needs. */
function buildMetadataHandler(): Uint8Array {
  return buildAtom('hdlr', uint32BE(0), uint32BE(0), encodeLatin1('mdir'), encodeLatin1('appl'), new Uint8Array(9));
}

/** Builds a new moov content with the ilst changed. */
function rebuildMoovContent(moov: Uint8Array, values: TagValues): Uint8Array {
  const fields = getGivenFields(values);
  const newItems = buildIlstItems(values);
  const moovChildren = listMp4Atoms(moov, 0, moov.length);
  const udta = moovChildren.find((atom) => atom.type === 'udta');

  const buildIlst = (oldIlst: Mp4Atom | undefined) => {
    const keptItems = oldIlst
      ? listMp4Atoms(moov, oldIlst.contentStart, oldIlst.end)
          .filter((item) => !isReplacedIlstItem(moov, item, fields))
          .map((item) => moov.subarray(item.start, item.end))
      : [];
    return buildAtom('ilst', ...newItems, ...keptItems);
  };

  const buildMeta = (oldMeta: Mp4Atom | undefined) => {
    if (!oldMeta) return buildAtom('meta', uint32BE(0), buildMetadataHandler(), buildIlst(undefined));
    const isFullBox = readAscii(moov, oldMeta.contentStart + 4, 4) !== 'hdlr';
    const childrenStart = isFullBox ? oldMeta.contentStart + 4 : oldMeta.contentStart;
    const children = listMp4Atoms(moov, childrenStart, oldMeta.end);
    const oldIlst = children.find((child) => child.type === 'ilst');
    const hasHandler = children.some((child) => child.type === 'hdlr');
    const rebuilt = children.map((child) => (child.type === 'ilst' ? buildIlst(child) : moov.subarray(child.start, child.end)));
    if (!oldIlst) rebuilt.push(buildIlst(undefined));
    if (!hasHandler) rebuilt.unshift(buildMetadataHandler());
    return buildAtom('meta', ...(isFullBox ? [moov.subarray(oldMeta.contentStart, childrenStart)] : []), ...rebuilt);
  };

  const buildUdta = (oldUdta: Mp4Atom | undefined) => {
    if (!oldUdta) return buildAtom('udta', buildMeta(undefined));
    const children = listMp4Atoms(moov, oldUdta.contentStart, oldUdta.end);
    const oldMeta = children.find((child) => child.type === 'meta');
    const rebuilt = children.map((child) => (child.type === 'meta' ? buildMeta(child) : moov.subarray(child.start, child.end)));
    if (!oldMeta) rebuilt.push(buildMeta(undefined));
    return buildAtom('udta', ...rebuilt);
  };

  const rebuiltChildren = moovChildren.map((child) => (child.type === 'udta' ? buildUdta(child) : moov.subarray(child.start, child.end)));
  if (!udta) rebuiltChildren.push(buildUdta(undefined));
  return concatBytes(rebuiltChildren);
}

/** Containers that lead to the chunk-offset tables. */
const SAMPLE_TABLE_PATH = new Set(['trak', 'mdia', 'minf', 'stbl']);

/** Adds `delta` to every chunk offset at or after `threshold` (stco and co64), in place. */
function shiftChunkOffsets(bytes: Uint8Array, start: number, end: number, threshold: number, delta: number): void {
  for (const atom of listMp4Atoms(bytes, start, end)) {
    if (SAMPLE_TABLE_PATH.has(atom.type)) {
      shiftChunkOffsets(bytes, atom.contentStart, atom.end, threshold, delta);
    } else if (atom.type === 'stco') {
      const count = readUint32BE(bytes, atom.contentStart + 4);
      for (let entry = 0; entry < count; entry += 1) {
        const position = atom.contentStart + 8 + entry * 4;
        if (position + 4 > atom.end) break;
        const offset = readUint32BE(bytes, position);
        if (offset < threshold) continue;
        const shifted = offset + delta;
        if (shifted < 0 || shifted > 0xffffffff) throw new TagWriteError('The file is too large to change.');
        bytes.set(uint32BE(shifted), position);
      }
    } else if (atom.type === 'co64') {
      const count = readUint32BE(bytes, atom.contentStart + 4);
      for (let entry = 0; entry < count; entry += 1) {
        const position = atom.contentStart + 8 + entry * 8;
        if (position + 8 > atom.end) break;
        const offset = readUint32BE(bytes, position) * 0x100000000 + readUint32BE(bytes, position + 4);
        if (offset < threshold) continue;
        const shifted = offset + delta;
        bytes.set(uint32BE(Math.floor(shifted / 0x100000000)), position);
        bytes.set(uint32BE(shifted % 0x100000000), position + 4);
      }
    }
  }
}

/** M4A: rebuilds moov with the new ilst; moves chunk offsets when moov comes before the audio. */
function writeMp4Tags(file: Uint8Array, values: TagValues): Uint8Array {
  const topAtoms = listMp4Atoms(file, 0, file.length);
  const moovAtom = topAtoms.find((atom) => atom.type === 'moov');
  if (!moovAtom) throw new TagWriteError('The file has no metadata box.');
  const moovStart = moovAtom.start;
  const moovContent = file.subarray(moovAtom.contentStart, moovAtom.end);
  const newMoov = buildAtom('moov', rebuildMoovContent(moovContent, values));
  const delta = newMoov.length - (moovAtom.end - moovStart);

  if (delta !== 0) {
    const mediaAfterMoov = topAtoms.some((atom) => atom.type === 'mdat' && atom.contentStart > moovAtom.end);
    if (mediaAfterMoov && topAtoms.some((atom) => atom.type === 'moof')) {
      throw new TagWriteError('Streaming-style (fragmented) M4A files can’t be changed.');
    }
    if (mediaAfterMoov) shiftChunkOffsets(newMoov, 8, newMoov.length, moovAtom.end, delta);
  }
  return concatBytes([file.subarray(0, moovStart), newMoov, file.subarray(moovAtom.end)]);
}

// ---------------------------------------------------------------------------
// FLAC (Vorbis comments)
// ---------------------------------------------------------------------------

/** Vorbis comment names each field owns (upper case). */
const VORBIS_FIELD_NAMES: Record<TagField, readonly string[]> = {
  title: ['TITLE'],
  artist: ['ARTIST'],
  albumArtist: ['ALBUMARTIST', 'ALBUM ARTIST'],
  album: ['ALBUM'],
  year: ['DATE', 'YEAR'],
  genre: ['GENRE'],
  composer: ['COMPOSER'],
  comment: ['COMMENT', 'DESCRIPTION'],
  lyrics: ['LYRICS', 'UNSYNCEDLYRICS'],
  tempoBpm: ['BPM', 'TEMPO'],
  musicalKey: ['INITIALKEY', 'KEY'],
};

/** The name written for each field. */
const VORBIS_WRITE_NAMES: Record<TagField, string> = {
  title: 'TITLE',
  artist: 'ARTIST',
  albumArtist: 'ALBUMARTIST',
  album: 'ALBUM',
  year: 'DATE',
  genre: 'GENRE',
  composer: 'COMPOSER',
  comment: 'COMMENT',
  lyrics: 'LYRICS',
  tempoBpm: 'BPM',
  musicalKey: 'INITIALKEY',
};

/** A new Vorbis comment block: the old vendor and unchanged comments, plus the new ones. */
export function buildVorbisCommentBlock(oldBlock: Uint8Array | null, values: TagValues): Uint8Array {
  const fields = getGivenFields(values);
  const replacedNames = new Set(fields.flatMap((field) => VORBIS_FIELD_NAMES[field]));
  let vendor = encodeUtf8('Sediment');
  const keptComments: Uint8Array[] = [];
  if (oldBlock && oldBlock.length >= 8) {
    const vendorLength = readUint32LE(oldBlock, 0);
    vendor = oldBlock.slice(4, 4 + vendorLength);
    let offset = 4 + vendorLength;
    const count = offset + 4 <= oldBlock.length ? readUint32LE(oldBlock, offset) : 0;
    offset += 4;
    for (let index = 0; index < count && offset + 4 <= oldBlock.length; index += 1) {
      const length = readUint32LE(oldBlock, offset);
      offset += 4;
      if (offset + length > oldBlock.length) break;
      const comment = oldBlock.subarray(offset, offset + length);
      offset += length;
      const separator = comment.indexOf(0x3d); // "="
      const name = separator > 0 ? readAscii(comment, 0, separator).toUpperCase() : '';
      if (!replacedNames.has(name)) keptComments.push(comment);
    }
  }
  const newComments = fields.flatMap((field) => {
    const text = getText(values, field);
    return text === null ? [] : [encodeUtf8(`${VORBIS_WRITE_NAMES[field]}=${text}`)];
  });
  const comments = [...newComments, ...keptComments];
  return concatBytes([uint32LE(vendor.length), vendor, uint32LE(comments.length), ...comments.flatMap((comment) => [uint32LE(comment.length), comment])]);
}

/** FLAC: replaces (or adds) the VORBIS_COMMENT block; every other block and the audio are copied. */
function writeFlacTags(file: Uint8Array, values: TagValues): Uint8Array {
  const blocks: { type: number; content: Uint8Array }[] = [];
  let offset = 4;
  for (;;) {
    if (offset + 4 > file.length) throw new TagWriteError('The FLAC file is damaged.');
    const isLast = (file[offset] & 0x80) !== 0;
    const type = file[offset] & 0x7f;
    const length = (file[offset + 1] << 16) | (file[offset + 2] << 8) | file[offset + 3];
    const contentEnd = offset + 4 + length;
    if (contentEnd > file.length) throw new TagWriteError('The FLAC file is damaged.');
    blocks.push({ type, content: file.subarray(offset + 4, contentEnd) });
    offset = contentEnd;
    if (isLast || blocks.length > 1024) break;
  }
  const audio = file.subarray(offset);

  const commentIndex = blocks.findIndex((block) => block.type === 4);
  const newComment = { type: 4, content: buildVorbisCommentBlock(commentIndex >= 0 ? blocks[commentIndex].content : null, values) };
  if (newComment.content.length > 0xffffff) throw new TagWriteError('The details are too long for a FLAC file.');
  if (commentIndex >= 0) blocks[commentIndex] = newComment;
  else blocks.splice(1, 0, newComment); // straight after STREAMINFO

  const encodedBlocks = blocks.map((block, index) => {
    const header = Uint8Array.of((index === blocks.length - 1 ? 0x80 : 0) | block.type, (block.content.length >> 16) & 0xff, (block.content.length >> 8) & 0xff, block.content.length & 0xff);
    return concatBytes([header, block.content]);
  });
  return concatBytes([file.subarray(0, 4), ...encodedBlocks, audio]);
}

// ---------------------------------------------------------------------------
// WAV
// ---------------------------------------------------------------------------

/** The INFO id written for each field INFO can hold. */
const WAV_INFO_IDS: Partial<Record<TagField, string>> = Object.fromEntries(
  Object.entries(WAV_INFO_FIELDS).map(([infoId, field]) => [field, infoId])
) as Partial<Record<TagField, string>>;

/** A RIFF chunk, padded to an even length. */
function buildRiffChunk(id: string, content: Uint8Array): Uint8Array {
  return concatBytes([encodeLatin1(id), uint32LE(content.length), content, content.length % 2 === 1 ? Uint8Array.of(0) : new Uint8Array(0)]);
}

/** A new LIST/INFO content: unchanged entries kept, the given fields replaced. */
function buildWavInfoList(oldList: Uint8Array | null, values: TagValues): Uint8Array {
  const fields = getGivenFields(values);
  const replacedIds = new Set(fields.map((field) => WAV_INFO_IDS[field]).filter((id): id is string => Boolean(id)));
  const kept: Uint8Array[] = [];
  if (oldList) {
    let offset = 4;
    while (offset + 8 <= oldList.length) {
      const id = readAscii(oldList, offset, 4);
      const size = readUint32LE(oldList, offset + 4);
      const end = Math.min(oldList.length, offset + 8 + size + (size % 2));
      if (!replacedIds.has(id)) kept.push(oldList.subarray(offset, end));
      offset = end;
    }
  }
  const added = fields.flatMap((field) => {
    const id = WAV_INFO_IDS[field];
    const text = getText(values, field);
    return id && text !== null ? [buildRiffChunk(id, concatBytes([encodeUtf8(text), Uint8Array.of(0)]))] : [];
  });
  return concatBytes([encodeLatin1('INFO'), ...added, ...kept]);
}

/** WAV: new LIST/INFO and "id3 " chunks just before the audio data; every other chunk copied. */
function writeWavTags(file: Uint8Array, values: TagValues): Uint8Array {
  const chunks: { id: string; bytes: Uint8Array; content: Uint8Array }[] = [];
  let offset = 12;
  while (offset + 8 <= file.length) {
    const id = readAscii(file, offset, 4);
    const size = readUint32LE(file, offset + 4);
    // A data chunk whose size runs past the end (a recording cut short) takes the rest of the file.
    const end = Math.min(file.length, offset + 8 + size + (size % 2));
    chunks.push({ id, bytes: file.subarray(offset, end), content: file.subarray(offset + 8, Math.min(file.length, offset + 8 + size)) });
    offset = end;
  }
  if (!chunks.some((chunk) => chunk.id === 'data')) throw new TagWriteError('The WAV file has no audio.');

  const oldInfo = chunks.find((chunk) => chunk.id === 'LIST' && readAscii(chunk.content, 0, 4) === 'INFO');
  const oldId3 = chunks.find((chunk) => chunk.id === 'id3 ' || chunk.id === 'ID3 ');
  const infoList = buildWavInfoList(oldInfo?.content ?? null, values);
  const id3Tag = buildId3Tag(oldId3 ? parseId3Frames(oldId3.content) : null, values);

  const output: Uint8Array[] = [];
  for (const chunk of chunks) {
    if (chunk === oldInfo || chunk === oldId3) continue;
    if (chunk.id === 'data') {
      if (infoList.length > 4) output.push(buildRiffChunk('LIST', infoList));
      if (id3Tag) output.push(buildRiffChunk('id3 ', id3Tag));
    }
    output.push(chunk.bytes);
  }
  const body = concatBytes(output);
  if (body.length + 4 > 0xffffffff) throw new TagWriteError('The file is too large to change.');
  return concatBytes([encodeLatin1('RIFF'), uint32LE(body.length + 4), encodeLatin1('WAVE'), body]);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Returns the file with the given fields written into its tags. Throws
 * TagWriteError for a format it can't write (Ogg, unknown) or a damaged file.
 */
export function writeAudioTags(file: Uint8Array, values: TagValues): Uint8Array {
  const container = detectContainer(file.subarray(0, 12));
  switch (container) {
    case 'mp3':
      return writeMp3Tags(file, values);
    case 'mp4':
      return writeMp4Tags(file, values);
    case 'flac':
      return writeFlacTags(file, values);
    case 'wav':
      return writeWavTags(file, values);
    case 'ogg':
      throw new TagWriteError('Ogg files can’t be changed yet. The details are saved in Sediment.');
    default:
      throw new TagWriteError('This kind of file can’t be changed. The details are saved in Sediment.');
  }
}

/** Fields compared after writing: plain text every format stores as given. */
const VERIFIED_FIELDS = ['title', 'artist', 'album', 'composer'] as const;

/**
 * Checks that `tags`, read back from the written file, carry the plain text
 * fields that were asked for. Used before the new file replaces the old one,
 * so a writer bug can never leave the user with a file that lost its details.
 */
export function doTagsMatch(tags: AudioTags, values: TagValues): boolean {
  return VERIFIED_FIELDS.every((field) => {
    if (values[field] === undefined) return true;
    const wanted = getText(values, field);
    const actual = tags[field];
    if (wanted === null) return actual === null;
    return typeof actual === 'string' && actual === wanted.replace(/ /g, ' / ');
  });
}
