/**
 * engines/audio-tags.ts
 *
 * Reads the details other software writes into audio files: artist, album,
 * year, genre, composer, comment, lyrics, tempo, key and embedded artwork. Covers the
 * formats a musician is likely to bring in:
 * - MP3 (ID3v2.2, 2.3, 2.4, with an ID3v1 fallback)
 * - M4A / MP4 / AAC from phones and DAWs (iTunes-style "ilst" atoms)
 * - FLAC and Ogg (Vorbis comments, including embedded pictures)
 * - WAV (RIFF LIST/INFO and embedded ID3 chunks)
 *
 * Pure: it reads through a ByteReader, so tests run on in-memory bytes and the
 * app reads only the parts of the file it needs (the tag, not the audio).
 * Anything malformed is skipped rather than thrown: a broken tag must never
 * stop a recording from playing.
 */

import { parseTaggedKey } from '@/core/musical-details';

/** Random-access reading of a file's bytes. */
export interface ByteReader {
  /** File size in bytes. */
  size: number;
  /** Reads up to `length` bytes starting at `offset` (fewer at the end of the file). */
  readAsync(offset: number, length: number): Promise<Uint8Array>;
}

/** A picture stored inside the file (usually the album cover). */
export interface EmbeddedArtwork {
  /** e.g. "image/jpeg". */
  mimeType: string;
  bytes: Uint8Array;
}

/** Container formats the reader recognises. */
export type AudioContainer = 'mp3' | 'mp4' | 'flac' | 'ogg' | 'wav' | 'unknown';

/** Everything read from a file. Every field is optional because most files carry only a few. */
export interface AudioTags {
  container: AudioContainer;
  title: string | null;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  /** As written: "2019" or "2019-04-12". */
  year: string | null;
  genre: string | null;
  composer: string | null;
  comment: string | null;
  /** Unsynchronised lyrics (ID3 USLT, MP4 ©lyr, Vorbis LYRICS), line breaks kept. */
  lyrics: string | null;
  /** Rounded beats per minute, if the file states one. */
  tempoBpm: number | null;
  /** In the app's stored form ("A minor"), if the file states a key we understand. */
  musicalKey: string | null;
  artwork: EmbeddedArtwork | null;
  sampleRateHz: number | null;
  channelCount: number | null;
  bitsPerSample: number | null;
}

/** Tags bigger than this are not read (protects memory on a corrupt size field). */
export const MAX_TAG_BYTES = 16 * 1024 * 1024;

/** Ogg comment headers are searched for in this much of the file. */
const OGG_SCAN_BYTES = 2 * 1024 * 1024;

/** An empty result for a container. */
export function createEmptyTags(container: AudioContainer): AudioTags {
  return {
    container,
    title: null,
    artist: null,
    albumArtist: null,
    album: null,
    year: null,
    genre: null,
    composer: null,
    comment: null,
    lyrics: null,
    tempoBpm: null,
    musicalKey: null,
    artwork: null,
    sampleRateHz: null,
    channelCount: null,
    bitsPerSample: null,
  };
}

// ---------------------------------------------------------------------------
// Byte and text helpers
// ---------------------------------------------------------------------------

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

/** ID3's 7-bits-per-byte integer. */
function readSyncsafe(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] & 0x7f) << 21) | ((bytes[offset + 1] & 0x7f) << 14) | ((bytes[offset + 2] & 0x7f) << 7) | (bytes[offset + 3] & 0x7f);
}

/** Four (or three) ASCII characters, e.g. a chunk or frame id. */
function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let text = '';
  for (let index = offset; index < offset + length && index < bytes.length; index += 1) text += String.fromCharCode(bytes[index]);
  return text;
}

/** ISO-8859-1: each byte is one code point. */
export function decodeLatin1(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

/** UTF-8, replacing invalid sequences with U+FFFD. Written by hand so it doesn't depend on TextDecoder. */
export function decodeUtf8(bytes: Uint8Array): string {
  const codePoints: number[] = [];
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index];
    let codePoint = 0xfffd;
    let length = 1;
    if (first < 0x80) {
      codePoint = first;
    } else if (first >= 0xc2 && first < 0xe0 && index + 1 < bytes.length) {
      codePoint = ((first & 0x1f) << 6) | (bytes[index + 1] & 0x3f);
      length = 2;
    } else if (first >= 0xe0 && first < 0xf0 && index + 2 < bytes.length) {
      codePoint = ((first & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f);
      length = 3;
    } else if (first >= 0xf0 && first < 0xf5 && index + 3 < bytes.length) {
      codePoint = ((first & 0x07) << 18) | ((bytes[index + 1] & 0x3f) << 12) | ((bytes[index + 2] & 0x3f) << 6) | (bytes[index + 3] & 0x3f);
      length = 4;
    }
    codePoints.push(codePoint);
    index += length;
  }
  let text = '';
  // Chunked so a long comment doesn't overflow the argument limit.
  for (let start = 0; start < codePoints.length; start += 4096) text += String.fromCodePoint(...codePoints.slice(start, start + 4096));
  return text;
}

/** UTF-16 with an optional byte-order mark (big-endian if none, as ID3 says). */
export function decodeUtf16(bytes: Uint8Array, isBigEndianDefault = false): string {
  let isBigEndian = isBigEndianDefault;
  let start = 0;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    isBigEndian = false;
    start = 2;
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    isBigEndian = true;
    start = 2;
  }
  let text = '';
  for (let index = start; index + 1 < bytes.length; index += 2) {
    text += String.fromCharCode(isBigEndian ? readUint16BE(bytes, index) : readUint16LE(bytes, index));
  }
  return text;
}

/** Trims whitespace and stray NULs; empty → null. */
function cleanText(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  const cleaned = text.replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** "120", "120.5", "120 BPM" → 120. Out-of-range values are ignored. */
function parseTempoText(text: string | null): number | null {
  if (!text) return null;
  const tempo = Number.parseFloat(text.replace(',', '.'));
  if (!Number.isFinite(tempo) || tempo < 20 || tempo > 400) return null;
  return Math.round(tempo);
}

/** ID3 genres may be "(17)", "17" or "(17)Rock"; keep any words, drop bare numbers. */
function cleanGenre(text: string | null): string | null {
  if (!text) return null;
  const withoutCodes = text.replace(/^\(\d+\)/, '').trim();
  if (/^\d+$/.test(withoutCodes) || withoutCodes === '') return null;
  return withoutCodes;
}

/** Guesses an image type from its first bytes, for formats that don't say. */
function sniffImageMimeType(bytes: Uint8Array, fallback = 'image/jpeg'): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  return fallback;
}

/** Fills empty fields of `target` from `source` (used to merge a fallback tag). */
function fillMissing(target: AudioTags, source: Partial<AudioTags>): void {
  for (const [key, value] of Object.entries(source) as [keyof AudioTags, AudioTags[keyof AudioTags]][]) {
    if (value !== null && value !== undefined && target[key] === null) {
      (target as unknown as Record<string, unknown>)[key] = value;
    }
  }
}

// ---------------------------------------------------------------------------
// ID3v2 (MP3, and inside some WAV files)
// ---------------------------------------------------------------------------

/** Text frame ids (v2.3/2.4 and v2.2) and the field each fills. */
const ID3_TEXT_FRAMES: Record<string, keyof AudioTags> = {
  TIT2: 'title', TT2: 'title',
  TPE1: 'artist', TP1: 'artist',
  TPE2: 'albumArtist', TP2: 'albumArtist',
  TALB: 'album', TAL: 'album',
  TDRC: 'year', TYER: 'year', TYE: 'year', TORY: 'year',
  TCON: 'genre', TCO: 'genre',
  TCOM: 'composer', TCM: 'composer',
};

/** Decodes ID3 text by its encoding byte. */
function decodeId3Text(encoding: number, bytes: Uint8Array): string {
  switch (encoding) {
    case 1:
      return decodeUtf16(bytes);
    case 2:
      return decodeUtf16(bytes, true);
    case 3:
      return decodeUtf8(bytes);
    default:
      return decodeLatin1(bytes);
  }
}

/** Index just past a NUL terminator (two NULs for UTF-16) starting at `offset`. */
function findTerminatorEnd(bytes: Uint8Array, offset: number, encoding: number): { textEnd: number; nextOffset: number } {
  const isWide = encoding === 1 || encoding === 2;
  if (isWide) {
    for (let index = offset; index + 1 < bytes.length; index += 2) {
      if (bytes[index] === 0 && bytes[index + 1] === 0) return { textEnd: index, nextOffset: index + 2 };
    }
  } else {
    for (let index = offset; index < bytes.length; index += 1) {
      if (bytes[index] === 0) return { textEnd: index, nextOffset: index + 1 };
    }
  }
  return { textEnd: bytes.length, nextOffset: bytes.length };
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

/**
 * Parses a complete ID3v2 tag (header included) into `tags`.
 * Exported for tests and for WAV files that carry an "id3 " chunk.
 */
export function parseId3v2(tagBytes: Uint8Array, tags: AudioTags): void {
  if (tagBytes.length < 10 || readAscii(tagBytes, 0, 3) !== 'ID3') return;
  const majorVersion = tagBytes[3];
  const flags = tagBytes[5];
  const tagSize = readSyncsafe(tagBytes, 6);
  let body = tagBytes.subarray(10, Math.min(tagBytes.length, 10 + tagSize));
  if (majorVersion < 4 && flags & 0x80) body = removeUnsynchronisation(body);

  let offset = 0;
  if (flags & 0x40) {
    // Extended header: v2.3 size excludes itself, v2.4 is syncsafe and includes itself.
    offset = majorVersion === 3 ? readUint32BE(body, 0) + 4 : readSyncsafe(body, 0);
  }

  const idLength = majorVersion === 2 ? 3 : 4;
  const headerLength = majorVersion === 2 ? 6 : 10;
  while (offset + headerLength <= body.length) {
    const frameId = readAscii(body, offset, idLength);
    if (!/^[A-Z0-9]+$/.test(frameId)) break; // padding or garbage
    let frameSize: number;
    if (majorVersion === 2) frameSize = readUint24BE(body, offset + 3);
    else if (majorVersion === 4) frameSize = readSyncsafe(body, offset + 4);
    else frameSize = readUint32BE(body, offset + 4);
    const frameFlags = majorVersion === 2 ? 0 : body[offset + 9];
    const frameStart = offset + headerLength;
    const frameEnd = frameStart + frameSize;
    if (frameSize <= 0 || frameEnd > body.length) break;
    let frame = body.subarray(frameStart, frameEnd);
    offset = frameEnd;

    if (majorVersion === 4) {
      // Compressed or encrypted frames are skipped; a data-length indicator adds 4 bytes.
      if (frameFlags & 0x0c) continue;
      if (frameFlags & 0x01) frame = frame.subarray(4);
      if (frameFlags & 0x02) frame = removeUnsynchronisation(frame);
    } else if (majorVersion === 3 && frameFlags & 0xc0) {
      continue;
    }
    parseId3Frame(frameId, frame, tags);
  }
}

/** Reads one ID3 frame into `tags`. */
function parseId3Frame(frameId: string, frame: Uint8Array, tags: AudioTags): void {
  if (frame.length < 2) return;
  const encoding = frame[0];

  const textField = ID3_TEXT_FRAMES[frameId];
  if (textField) {
    if (tags[textField] !== null) return;
    const text = cleanText(decodeId3Text(encoding, frame.subarray(1)));
    (tags as unknown as Record<string, unknown>)[textField] = textField === 'genre' ? cleanGenre(text) : text;
    return;
  }

  switch (frameId) {
    case 'TBPM':
    case 'TBP':
      tags.tempoBpm ??= parseTempoText(cleanText(decodeId3Text(encoding, frame.subarray(1))));
      return;
    case 'TKEY':
    case 'TKE':
      tags.musicalKey ??= parseTaggedKey(cleanText(decodeId3Text(encoding, frame.subarray(1))));
      return;
    case 'USLT':
    case 'ULT': {
      if (tags.lyrics !== null || frame.length < 5) return;
      // Same layout as a comment: encoding, language, description, then the text.
      const { nextOffset } = findTerminatorEnd(frame, 4, encoding);
      tags.lyrics = cleanText(decodeId3Text(encoding, frame.subarray(nextOffset)));
      return;
    }
    case 'COMM':
    case 'COM': {
      if (tags.comment !== null || frame.length < 5) return;
      // encoding, 3-letter language, short description, then the comment.
      const { nextOffset } = findTerminatorEnd(frame, 4, encoding);
      const commentText = cleanText(decodeId3Text(encoding, frame.subarray(nextOffset)));
      // iTunes stores machine data (iTunNORM, iTunSMPB) in comments; skip hex blobs.
      if (commentText && !/^[\s0-9A-F]+$/.test(commentText)) tags.comment = commentText;
      return;
    }
    case 'APIC': {
      const { textEnd: mimeEnd, nextOffset: afterMime } = findTerminatorEnd(frame, 1, 0);
      const pictureType = frame[afterMime];
      const { nextOffset: dataStart } = findTerminatorEnd(frame, afterMime + 1, encoding);
      const imageBytes = frame.subarray(dataStart);
      if (imageBytes.length === 0) return;
      // Prefer the front cover (type 3); otherwise keep the first picture.
      if (tags.artwork !== null && pictureType !== 3) return;
      const declaredMime = decodeLatin1(frame.subarray(1, mimeEnd)).toLowerCase();
      const mimeType = declaredMime.startsWith('image/') ? declaredMime : sniffImageMimeType(imageBytes);
      tags.artwork = { mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType, bytes: imageBytes };
      return;
    }
    case 'PIC': {
      // v2.2: encoding, 3-char format, picture type, description, data.
      if (frame.length < 6) return;
      const pictureType = frame[4];
      const { nextOffset: dataStart } = findTerminatorEnd(frame, 5, encoding);
      const imageBytes = frame.subarray(dataStart);
      if (imageBytes.length === 0 || (tags.artwork !== null && pictureType !== 3)) return;
      tags.artwork = { mimeType: sniffImageMimeType(imageBytes), bytes: imageBytes };
      return;
    }
  }
}

/** The 128-byte ID3v1 tag at the end of older MP3s. */
export function parseId3v1(tailBytes: Uint8Array): Partial<AudioTags> {
  if (tailBytes.length < 128 || readAscii(tailBytes, 0, 3) !== 'TAG') return {};
  const field = (start: number, length: number) => cleanText(decodeLatin1(tailBytes.subarray(start, start + length)));
  return { title: field(3, 30), artist: field(33, 30), album: field(63, 30), year: field(93, 4) };
}

/** Reads an ID3v2 tag at the start of the reader (if present) and ID3v1 at the end. */
async function readMp3TagsAsync(reader: ByteReader, tags: AudioTags): Promise<void> {
  const header = await reader.readAsync(0, 10);
  if (readAscii(header, 0, 3) === 'ID3') {
    const tagSize = readSyncsafe(header, 6) + 10;
    if (tagSize <= MAX_TAG_BYTES) parseId3v2(await reader.readAsync(0, tagSize), tags);
  }
  if (reader.size >= 128) fillMissing(tags, parseId3v1(await reader.readAsync(reader.size - 128, 128)));
}

// ---------------------------------------------------------------------------
// MP4 / M4A
// ---------------------------------------------------------------------------

/** iTunes item atoms and the text field each fills. The © sign is byte 0xA9. */
const MP4_TEXT_ATOMS: Record<string, keyof AudioTags> = {
  '©nam': 'title',
  '©ART': 'artist',
  aART: 'albumArtist',
  '©alb': 'album',
  '©day': 'year',
  '©gen': 'genre',
  '©wrt': 'composer',
  '©cmt': 'comment',
  '©lyr': 'lyrics',
};

/** One atom inside a buffer. Exported for the tag writer. */
export interface Mp4Atom {
  type: string;
  /** Start of the atom's header. */
  start: number;
  /** Start of the atom's content (after its header). */
  contentStart: number;
  end: number;
}

/** Lists the child atoms between `start` and `end` of a buffer. Exported for the tag writer. */
export function listMp4Atoms(bytes: Uint8Array, start: number, end: number): Mp4Atom[] {
  const atoms: Mp4Atom[] = [];
  let offset = start;
  while (offset + 8 <= end) {
    let atomSize = readUint32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    let headerLength = 8;
    if (atomSize === 1 && offset + 16 <= end) {
      atomSize = readUint32BE(bytes, offset + 8) * 0x100000000 + readUint32BE(bytes, offset + 12);
      headerLength = 16;
    } else if (atomSize === 0) {
      atomSize = end - offset;
    }
    if (atomSize < headerLength || offset + atomSize > end) break;
    atoms.push({ type, start: offset, contentStart: offset + headerLength, end: offset + atomSize });
    offset += atomSize;
  }
  return atoms;
}

/** Finds a child atom by type. */
function findMp4Atom(bytes: Uint8Array, start: number, end: number, type: string): Mp4Atom | undefined {
  return listMp4Atoms(bytes, start, end).find((atom) => atom.type === type);
}

/** Parses the content of a "moov" atom into `tags`. Exported for tests. */
export function parseMp4Moov(moov: Uint8Array, tags: AudioTags): void {
  const udta = findMp4Atom(moov, 0, moov.length, 'udta');
  if (!udta) return;
  const meta = findMp4Atom(moov, udta.contentStart, udta.end, 'meta');
  if (!meta) return;
  // "meta" is usually a full box (4 bytes of version and flags) but QuickTime writes it without them.
  const childrenStart = readAscii(moov, meta.contentStart + 4, 4) === 'hdlr' ? meta.contentStart : meta.contentStart + 4;
  const ilst = findMp4Atom(moov, childrenStart, meta.end, 'ilst');
  if (!ilst) return;

  for (const item of listMp4Atoms(moov, ilst.contentStart, ilst.end)) {
    const children = listMp4Atoms(moov, item.contentStart, item.end);
    const dataAtom = children.find((child) => child.type === 'data');
    if (!dataAtom || dataAtom.end - dataAtom.contentStart < 8) continue;
    // data: 1 byte version, 3 bytes type (1 = UTF-8, 13 = JPEG, 14 = PNG, 21 = integer), 4 bytes locale.
    const dataType = readUint24BE(moov, dataAtom.contentStart + 1);
    const value = moov.subarray(dataAtom.contentStart + 8, dataAtom.end);

    const textField = MP4_TEXT_ATOMS[item.type];
    if (textField) {
      if (tags[textField] === null) (tags as unknown as Record<string, unknown>)[textField] = cleanText(decodeUtf8(value));
      continue;
    }
    if (item.type === 'tmpo' && value.length >= 2) {
      const tempo = value.length >= 2 ? readUint16BE(value, 0) : 0;
      if (tempo > 0) tags.tempoBpm ??= tempo;
    } else if (item.type === 'covr' && value.length > 0 && tags.artwork === null) {
      tags.artwork = { mimeType: dataType === 14 ? 'image/png' : sniffImageMimeType(value), bytes: value };
    } else if (item.type === '----') {
      // Freeform: mean ("com.apple.iTunes"), name ("initialkey", "BPM"…), data.
      const nameAtom = children.find((child) => child.type === 'name');
      if (!nameAtom) continue;
      const name = decodeUtf8(moov.subarray(nameAtom.contentStart + 4, nameAtom.end)).toLowerCase();
      const text = cleanText(decodeUtf8(value));
      if (name === 'initialkey' || name === 'key') tags.musicalKey ??= parseTaggedKey(text);
      else if (name === 'bpm' || name === 'tempo') tags.tempoBpm ??= parseTempoText(text);
    }
  }
}

/** Walks top-level atoms to "moov" (which may sit at the end of the file) and parses it. */
async function readMp4TagsAsync(reader: ByteReader, tags: AudioTags): Promise<void> {
  let offset = 0;
  while (offset + 8 <= reader.size) {
    const header = await reader.readAsync(offset, 16);
    if (header.length < 8) return;
    let atomSize = readUint32BE(header, 0);
    const type = readAscii(header, 4, 4);
    let headerLength = 8;
    if (atomSize === 1) {
      atomSize = readUint32BE(header, 8) * 0x100000000 + readUint32BE(header, 12);
      headerLength = 16;
    } else if (atomSize === 0) {
      atomSize = reader.size - offset;
    }
    if (atomSize < headerLength) return;
    if (type === 'moov') {
      const contentLength = atomSize - headerLength;
      if (contentLength <= MAX_TAG_BYTES) parseMp4Moov(await reader.readAsync(offset + headerLength, contentLength), tags);
      return;
    }
    offset += atomSize;
  }
}

// ---------------------------------------------------------------------------
// Vorbis comments (FLAC and Ogg) and FLAC pictures
// ---------------------------------------------------------------------------

/** Decodes standard base64 (Vorbis METADATA_BLOCK_PICTURE). Hand-written: no atob in every engine. */
export function decodeBase64(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const cleaned = text.replace(/[^A-Za-z0-9+/]/g, '');
  const output = new Uint8Array(Math.floor((cleaned.length * 3) / 4));
  let outputLength = 0;
  let buffer = 0;
  let bitCount = 0;
  for (const character of cleaned) {
    buffer = (buffer << 6) | alphabet.indexOf(character);
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      output[outputLength] = (buffer >> bitCount) & 0xff;
      outputLength += 1;
    }
  }
  return output.subarray(0, outputLength);
}

/** A FLAC PICTURE block (also used base64-encoded inside Vorbis comments). */
export function parseFlacPicture(block: Uint8Array): { pictureType: number; artwork: EmbeddedArtwork } | null {
  if (block.length < 32) return null;
  const pictureType = readUint32BE(block, 0);
  const mimeLength = readUint32BE(block, 4);
  const mimeType = decodeLatin1(block.subarray(8, 8 + mimeLength)).toLowerCase();
  const descriptionLength = readUint32BE(block, 8 + mimeLength);
  // Then width, height, depth and colour count (4 bytes each), then the data length.
  const dataLengthOffset = 12 + mimeLength + descriptionLength + 16;
  if (dataLengthOffset + 4 > block.length) return null;
  const dataLength = readUint32BE(block, dataLengthOffset);
  const imageBytes = block.subarray(dataLengthOffset + 4, dataLengthOffset + 4 + dataLength);
  if (imageBytes.length === 0) return null;
  return { pictureType, artwork: { mimeType: mimeType.startsWith('image/') ? mimeType : sniffImageMimeType(imageBytes), bytes: imageBytes } };
}

/** Keeps a picture if there's none yet, or if it's the front cover. */
function offerArtwork(tags: AudioTags, picture: { pictureType: number; artwork: EmbeddedArtwork } | null): void {
  if (!picture) return;
  if (tags.artwork === null || picture.pictureType === 3) tags.artwork = picture.artwork;
}

/**
 * Parses a Vorbis comment block (vendor string, then NAME=value pairs, all
 * little-endian lengths) into `tags`. Exported for tests.
 */
export function parseVorbisComments(block: Uint8Array, tags: AudioTags): void {
  if (block.length < 8) return;
  const vendorLength = readUint32LE(block, 0);
  let offset = 4 + vendorLength;
  if (offset + 4 > block.length) return;
  const commentCount = readUint32LE(block, offset);
  offset += 4;
  for (let commentIndex = 0; commentIndex < commentCount && offset + 4 <= block.length; commentIndex += 1) {
    const commentLength = readUint32LE(block, offset);
    offset += 4;
    if (offset + commentLength > block.length) return;
    const comment = decodeUtf8(block.subarray(offset, offset + commentLength));
    offset += commentLength;
    const separatorIndex = comment.indexOf('=');
    if (separatorIndex <= 0) continue;
    const name = comment.slice(0, separatorIndex).toUpperCase();
    const value = cleanText(comment.slice(separatorIndex + 1));
    if (!value) continue;
    switch (name) {
      case 'TITLE': tags.title ??= value; break;
      case 'ARTIST': tags.artist ??= value; break;
      case 'ALBUMARTIST':
      case 'ALBUM ARTIST': tags.albumArtist ??= value; break;
      case 'ALBUM': tags.album ??= value; break;
      case 'DATE':
      case 'YEAR': tags.year ??= value; break;
      case 'GENRE': tags.genre ??= value; break;
      case 'COMPOSER': tags.composer ??= value; break;
      case 'COMMENT':
      case 'DESCRIPTION': tags.comment ??= value; break;
      case 'LYRICS':
      case 'UNSYNCEDLYRICS': tags.lyrics ??= value; break;
      case 'BPM':
      case 'TEMPO': tags.tempoBpm ??= parseTempoText(value); break;
      case 'KEY':
      case 'INITIALKEY': tags.musicalKey ??= parseTaggedKey(value); break;
      case 'METADATA_BLOCK_PICTURE': offerArtwork(tags, parseFlacPicture(decodeBase64(value))); break;
    }
  }
}

/** Walks FLAC metadata blocks: STREAMINFO (0), VORBIS_COMMENT (4), PICTURE (6). */
async function readFlacTagsAsync(reader: ByteReader, tags: AudioTags): Promise<void> {
  let offset = 4;
  for (let blockIndex = 0; blockIndex < 128 && offset + 4 <= reader.size; blockIndex += 1) {
    const header = await reader.readAsync(offset, 4);
    if (header.length < 4) return;
    const isLast = (header[0] & 0x80) !== 0;
    const blockType = header[0] & 0x7f;
    const blockLength = readUint24BE(header, 1);
    const blockStart = offset + 4;
    offset = blockStart + blockLength;
    if (blockType === 0 && blockLength >= 18) {
      const info = await reader.readAsync(blockStart, 18);
      // Bytes 10–13: 20 bits sample rate, 3 bits channels − 1, 5 bits bits-per-sample − 1.
      tags.sampleRateHz = (info[10] << 12) | (info[11] << 4) | (info[12] >> 4);
      tags.channelCount = ((info[12] >> 1) & 0x07) + 1;
      tags.bitsPerSample = (((info[12] & 0x01) << 4) | (info[13] >> 4)) + 1;
    } else if (blockType === 4 && blockLength <= MAX_TAG_BYTES) {
      parseVorbisComments(await reader.readAsync(blockStart, blockLength), tags);
    } else if (blockType === 6 && blockLength <= MAX_TAG_BYTES) {
      offerArtwork(tags, parseFlacPicture(await reader.readAsync(blockStart, blockLength)));
    }
    if (isLast) return;
  }
}

/**
 * Joins Ogg page payloads into packets and returns the second packet (the
 * comment header of Vorbis or Opus). Exported for tests.
 */
export function extractOggCommentPacket(bytes: Uint8Array): Uint8Array | null {
  const packets: number[][] = [[]];
  let offset = 0;
  while (offset + 27 <= bytes.length && readAscii(bytes, offset, 4) === 'OggS') {
    const segmentCount = bytes[offset + 26];
    const segmentTableStart = offset + 27;
    let payloadOffset = segmentTableStart + segmentCount;
    for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
      const segmentLength = bytes[segmentTableStart + segmentIndex];
      if (payloadOffset + segmentLength > bytes.length) return null;
      const currentPacket = packets[packets.length - 1];
      for (let index = payloadOffset; index < payloadOffset + segmentLength; index += 1) currentPacket.push(bytes[index]);
      payloadOffset += segmentLength;
      // A segment shorter than 255 ends the packet.
      if (segmentLength < 255) {
        if (packets.length === 2) return Uint8Array.from(packets[1]);
        packets.push([]);
      }
    }
    offset = payloadOffset;
  }
  return null;
}

/** Reads the comment header near the start of an Ogg file. */
async function readOggTagsAsync(reader: ByteReader, tags: AudioTags): Promise<void> {
  const packet = extractOggCommentPacket(await reader.readAsync(0, Math.min(reader.size, OGG_SCAN_BYTES)));
  if (!packet) return;
  if (readAscii(packet, 1, 6) === 'vorbis' && packet[0] === 3) parseVorbisComments(packet.subarray(7), tags);
  else if (readAscii(packet, 0, 8) === 'OpusTags') parseVorbisComments(packet.subarray(8), tags);
}

// ---------------------------------------------------------------------------
// WAV
// ---------------------------------------------------------------------------

/** RIFF INFO sub-chunks and the field each fills. Exported for the tag writer. */
export const WAV_INFO_FIELDS: Record<string, keyof AudioTags> = {
  INAM: 'title',
  IART: 'artist',
  IPRD: 'album',
  ICRD: 'year',
  IGNR: 'genre',
  ICMT: 'comment',
  IMUS: 'composer',
};

/** Parses the content of a LIST chunk of type INFO. Exported for tests. */
export function parseWavInfoList(list: Uint8Array, tags: AudioTags): void {
  if (readAscii(list, 0, 4) !== 'INFO') return;
  let offset = 4;
  while (offset + 8 <= list.length) {
    const chunkId = readAscii(list, offset, 4);
    const chunkSize = readUint32LE(list, offset + 4);
    const value = list.subarray(offset + 8, Math.min(list.length, offset + 8 + chunkSize));
    const field = WAV_INFO_FIELDS[chunkId];
    if (field && tags[field] === null) {
      // INFO text has no declared encoding; most tools now write UTF-8.
      (tags as unknown as Record<string, unknown>)[field] = cleanText(decodeUtf8(value));
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
}

/** Walks RIFF chunks: "fmt " for the format, "LIST" INFO and "id3 " for tags. */
async function readWavTagsAsync(reader: ByteReader, tags: AudioTags): Promise<void> {
  let offset = 12;
  for (let chunkIndex = 0; chunkIndex < 256 && offset + 8 <= reader.size; chunkIndex += 1) {
    const header = await reader.readAsync(offset, 8);
    if (header.length < 8) return;
    const chunkId = readAscii(header, 0, 4);
    const chunkSize = readUint32LE(header, 4);
    const chunkStart = offset + 8;
    if (chunkId === 'fmt ' && chunkSize >= 16) {
      const format = await reader.readAsync(chunkStart, 16);
      tags.channelCount = readUint16LE(format, 2);
      tags.sampleRateHz = readUint32LE(format, 4);
      tags.bitsPerSample = readUint16LE(format, 14);
    } else if (chunkId === 'LIST' && chunkSize <= MAX_TAG_BYTES) {
      parseWavInfoList(await reader.readAsync(chunkStart, chunkSize), tags);
    } else if ((chunkId === 'id3 ' || chunkId === 'ID3 ') && chunkSize <= MAX_TAG_BYTES) {
      parseId3v2(await reader.readAsync(chunkStart, chunkSize), tags);
    }
    // Chunks are padded to an even length.
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** Works out the container from the first bytes of a file. */
export function detectContainer(header: Uint8Array): AudioContainer {
  if (readAscii(header, 0, 3) === 'ID3') return 'mp3';
  if (readAscii(header, 0, 4) === 'fLaC') return 'flac';
  if (readAscii(header, 0, 4) === 'OggS') return 'ogg';
  if (readAscii(header, 0, 4) === 'RIFF' && readAscii(header, 8, 4) === 'WAVE') return 'wav';
  if (readAscii(header, 4, 4) === 'ftyp') return 'mp4';
  // A bare MPEG audio frame sync (MP3 without an ID3v2 tag).
  if (header[0] === 0xff && (header[1] & 0xe0) === 0xe0) return 'mp3';
  return 'unknown';
}

/** Reads every tag the file carries. Never throws on bad data; returns what it could read. */
export async function readAudioTagsAsync(reader: ByteReader): Promise<AudioTags> {
  if (reader.size < 12) return createEmptyTags('unknown');
  const header = await reader.readAsync(0, 12);
  const container = detectContainer(header);
  const tags = createEmptyTags(container);
  try {
    switch (container) {
      case 'mp3':
        await readMp3TagsAsync(reader, tags);
        break;
      case 'mp4':
        await readMp4TagsAsync(reader, tags);
        break;
      case 'flac':
        await readFlacTagsAsync(reader, tags);
        break;
      case 'ogg':
        await readOggTagsAsync(reader, tags);
        break;
      case 'wav':
        await readWavTagsAsync(reader, tags);
        break;
      case 'unknown':
        break;
    }
  } catch {
    // Malformed tag: keep whatever was read before the problem.
  }
  return tags;
}

/** Creates a ByteReader over bytes already in memory (tests, small files). */
export function createMemoryReader(bytes: Uint8Array): ByteReader {
  return {
    size: bytes.length,
    readAsync: async (offset, length) => bytes.subarray(offset, Math.min(bytes.length, offset + length)),
  };
}

/** Display names for containers. */
const CONTAINER_NAMES: Record<AudioContainer, string> = { mp3: 'MP3', mp4: 'M4A', flac: 'FLAC', ogg: 'Ogg', wav: 'WAV', unknown: 'Audio' };

/**
 * One line about the file itself, e.g. "FLAC · 44.1 kHz · 16-bit · stereo · 23.4 MB".
 * Parts the file doesn't state are left out.
 */
export function describeAudioFormat(tags: Pick<AudioTags, 'container' | 'sampleRateHz' | 'bitsPerSample' | 'channelCount'>, fileSizeBytes: number): string {
  const parts = [CONTAINER_NAMES[tags.container]];
  if (tags.sampleRateHz) parts.push(`${Number((tags.sampleRateHz / 1000).toFixed(1))} kHz`);
  if (tags.bitsPerSample) parts.push(`${tags.bitsPerSample}-bit`);
  if (tags.channelCount) parts.push(tags.channelCount === 1 ? 'mono' : tags.channelCount === 2 ? 'stereo' : `${tags.channelCount} channels`);
  if (fileSizeBytes > 0) {
    parts.push(fileSizeBytes >= 1024 * 1024 ? `${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(fileSizeBytes / 1024))} KB`);
  }
  return parts.join(' · ');
}
