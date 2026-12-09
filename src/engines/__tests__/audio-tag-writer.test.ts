/**
 * engines/__tests__/audio-tag-writer.test.ts
 *
 * Writes tags into small hand-built files of each format, then reads them
 * back with engines/audio-tags.ts and checks that the audio and everything
 * not edited (artwork, other comments) came through unchanged.
 */

import { doTagsMatch, encodeUtf8, TagWriteError, writeAudioTags, type TagValues } from '@/engines/audio-tag-writer';
import { createMemoryReader, readAudioTagsAsync } from '@/engines/audio-tags';

const encodeAscii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const arrays = parts.map((part) => (part instanceof Uint8Array ? part : Uint8Array.from(part)));
  const output = new Uint8Array(arrays.reduce((total, array) => total + array.length, 0));
  let offset = 0;
  for (const array of arrays) {
    output.set(array, offset);
    offset += array.length;
  }
  return output;
}

const uint32BE = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const uint32LE = (value: number) => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const syncsafe = (value: number) => [(value >> 21) & 0x7f, (value >> 14) & 0x7f, (value >> 7) & 0x7f, value & 0x7f];
const readUint32BE = (bytes: Uint8Array, offset: number) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
const readUint32LE = (bytes: Uint8Array, offset: number) => (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;

const FAKE_JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
/** Bytes standing in for encoded audio: a frame sync, then a recognisable pattern. */
const FAKE_AUDIO = concat([0xff, 0xfb, 0x90, 0x00], Array.from({ length: 64 }, (_, index) => index));

const readTags = (bytes: Uint8Array) => readAudioTagsAsync(createMemoryReader(bytes));

/** Index of `needle` inside `haystack`, or −1. */
function indexOfBytes(haystack: Uint8Array, needle: Uint8Array): number {
  outer: for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    for (let index = 0; index < needle.length; index += 1) if (haystack[start + index] !== needle[index]) continue outer;
    return start;
  }
  return -1;
}

const EDIT: TagValues = {
  title: 'Ninth Wave',
  artist: 'Mara Lee',
  albumArtist: 'Mara Lee & band',
  album: 'Low Tide',
  year: '2026',
  genre: 'Folk',
  composer: 'M. Lee',
  comment: 'Recorded in the kitchen',
  lyrics: 'First line\nSecond line',
  tempoBpm: 96,
  musicalKey: 'F♯ minor',
};

/** Checks every edited field came back. */
function expectEdited(tags: Awaited<ReturnType<typeof readTags>>) {
  expect(tags.title).toBe('Ninth Wave');
  expect(tags.artist).toBe('Mara Lee');
  expect(tags.album).toBe('Low Tide');
  expect(tags.year).toBe('2026');
  expect(tags.genre).toBe('Folk');
  expect(tags.composer).toBe('M. Lee');
  expect(tags.comment).toBe('Recorded in the kitchen');
  expect(tags.lyrics).toBe('First line\nSecond line');
}

describe('MP3', () => {
  const id3Frame = (frameId: string, body: Uint8Array) => concat(encodeAscii(frameId), uint32BE(body.length), [0, 0], body);
  const apic = id3Frame('APIC', concat([0], encodeAscii('image/jpeg'), [0, 3, 0], FAKE_JPEG));
  const buildMp3 = () => {
    const body = concat(id3Frame('TIT2', concat([0], encodeAscii('Old title'))), id3Frame('TPE1', concat([0], encodeAscii('Old artist'))), apic, new Uint8Array(32));
    const id3v1 = concat(encodeAscii('TAG'), new Uint8Array(125));
    id3v1.set(encodeAscii('Old title'), 3);
    return concat(encodeAscii('ID3'), [3, 0, 0], syncsafe(body.length), body, FAKE_AUDIO, id3v1);
  };

  it('writes every field, keeps the artwork and the audio', async () => {
    const written = writeAudioTags(buildMp3(), EDIT);
    const tags = await readTags(written);
    expectEdited(tags);
    expect(tags.albumArtist).toBe('Mara Lee & band');
    expect(tags.tempoBpm).toBe(96);
    expect(tags.musicalKey).toBe('F♯ minor');
    expect(tags.artwork?.bytes).toEqual(FAKE_JPEG);
    expect(indexOfBytes(written, FAKE_AUDIO)).toBeGreaterThan(0);
    expect(doTagsMatch(tags, EDIT)).toBe(true);
  });

  it('updates the ID3v1 tag at the end', () => {
    const written = writeAudioTags(buildMp3(), { title: 'Ninth Wave' });
    const tail = written.subarray(written.length - 128);
    expect(String.fromCharCode(...tail.subarray(0, 3))).toBe('TAG');
    expect(String.fromCharCode(...tail.subarray(3, 13))).toBe('Ninth Wave');
  });

  it('leaves fields it was not given, and removes fields set to null', async () => {
    const tags = await readTags(writeAudioTags(buildMp3(), { artist: null, album: 'Low Tide' }));
    expect(tags.title).toBe('Old title');
    expect(tags.artist).toBeNull();
    expect(tags.album).toBe('Low Tide');
  });

  it('adds a tag to a file that had none', async () => {
    const tags = await readTags(writeAudioTags(FAKE_AUDIO, { title: 'Brand new', lyrics: 'La la' }));
    expect(tags.container).toBe('mp3');
    expect(tags.title).toBe('Brand new');
    expect(tags.lyrics).toBe('La la');
  });

  it('keeps an ID3v2.4 tag at version 4 with UTF-8 text', async () => {
    const body = concat(encodeAscii('TIT2'), syncsafe(4), [0, 0], [3], encodeAscii('Old'), new Uint8Array(8));
    const file = concat(encodeAscii('ID3'), [4, 0, 0], syncsafe(body.length), body, FAKE_AUDIO);
    const written = writeAudioTags(file, { title: 'Café ♯', year: '2019-04-12' });
    expect(written[3]).toBe(4);
    const tags = await readTags(written);
    expect(tags.title).toBe('Café ♯');
    expect(tags.year).toBe('2019-04-12');
  });
});

describe('M4A', () => {
  const atom = (type: string, ...children: (Uint8Array | number[])[]) => {
    const content = concat(...children);
    return concat(uint32BE(content.length + 8), encodeAscii(type), content);
  };
  const dataAtom = (dataType: number, value: Uint8Array) => atom('data', [0, 0, 0, dataType, 0, 0, 0, 0], value);

  /** ftyp, then moov with one chunk-offset table, then mdat (or mdat first). */
  function buildM4a(isMoovFirst: boolean) {
    const ftyp = atom('ftyp', encodeAscii('M4A '), [0, 0, 0, 0]);
    const ilst = atom('ilst', atom('©nam', dataAtom(1, encodeUtf8('Old'))), atom('covr', dataAtom(13, FAKE_JPEG)));
    const udta = atom('udta', atom('meta', [0, 0, 0, 0], atom('hdlr', new Uint8Array(25)), ilst));
    const buildMoov = (chunkOffset: number) =>
      atom('moov', atom('mvhd', new Uint8Array(20)), atom('trak', atom('mdia', atom('minf', atom('stbl', atom('stco', [0, 0, 0, 0], uint32BE(1), uint32BE(chunkOffset)))))), udta);
    const mdat = atom('mdat', FAKE_AUDIO);
    if (isMoovFirst) {
      const moovLength = buildMoov(0).length;
      const audioOffset = ftyp.length + moovLength + 8;
      return concat(ftyp, buildMoov(audioOffset), mdat);
    }
    return concat(ftyp, mdat, buildMoov(ftyp.length + 8));
  }

  /** The audio offset stored in the stco table. */
  function readChunkOffset(file: Uint8Array): number {
    const position = indexOfBytes(file, encodeAscii('stco'));
    return readUint32BE(file, position + 12);
  }

  it.each([true, false])('writes the fields and keeps the audio reachable (moov first: %s)', async (isMoovFirst) => {
    const written = writeAudioTags(buildM4a(isMoovFirst), EDIT);
    const tags = await readTags(written);
    expectEdited(tags);
    expect(tags.tempoBpm).toBe(96);
    expect(tags.musicalKey).toBe('F♯ minor');
    expect(tags.artwork?.bytes).toEqual(FAKE_JPEG);
    // The stored offset still points at the first audio byte.
    const offset = readChunkOffset(written);
    expect(written.subarray(offset, offset + FAKE_AUDIO.length)).toEqual(FAKE_AUDIO);
  });

  it('adds udta, meta and ilst when the file has none', async () => {
    const ftyp = atom('ftyp', encodeAscii('M4A '), [0, 0, 0, 0]);
    const file = concat(ftyp, atom('mdat', FAKE_AUDIO), atom('moov', atom('mvhd', new Uint8Array(20))));
    const tags = await readTags(writeAudioTags(file, { title: 'Fresh' }));
    expect(tags.title).toBe('Fresh');
  });
});

describe('FLAC', () => {
  function buildFlac() {
    const vendor = encodeAscii('ref');
    const comments = ['TITLE=Old', 'REPLAYGAIN_TRACK_GAIN=-3.2 dB'].map((comment) => concat(uint32LE(comment.length), encodeAscii(comment)));
    const vorbis = concat(uint32LE(vendor.length), vendor, uint32LE(comments.length), ...comments);
    const streamInfo = new Uint8Array(34);
    return concat(encodeAscii('fLaC'), [0, 0, 0, 34], streamInfo, [0x84, 0, 0, vorbis.length], vorbis, FAKE_AUDIO);
  }

  it('replaces the comment block and keeps other comments and the audio', async () => {
    const written = writeAudioTags(buildFlac(), EDIT);
    const tags = await readTags(written);
    expectEdited(tags);
    expect(tags.tempoBpm).toBe(96);
    expect(indexOfBytes(written, encodeAscii('REPLAYGAIN_TRACK_GAIN'))).toBeGreaterThan(0);
    expect(written.subarray(written.length - FAKE_AUDIO.length)).toEqual(FAKE_AUDIO);
  });
});

describe('WAV', () => {
  function buildWav() {
    const format = concat([1, 0, 1, 0], uint32LE(44100), uint32LE(88200), [2, 0, 16, 0]);
    const body = concat(encodeAscii('WAVE'), encodeAscii('fmt '), uint32LE(16), format, encodeAscii('data'), uint32LE(FAKE_AUDIO.length), FAKE_AUDIO);
    return concat(encodeAscii('RIFF'), uint32LE(body.length), body);
  }

  it('writes INFO and ID3 chunks, keeps the format and the audio', async () => {
    const written = writeAudioTags(buildWav(), EDIT);
    const tags = await readTags(written);
    expectEdited(tags);
    expect(tags.tempoBpm).toBe(96);
    expect(tags.musicalKey).toBe('F♯ minor');
    expect(tags.sampleRateHz).toBe(44100);
    expect(readUint32LE(written, 4)).toBe(written.length - 8);
    expect(written.subarray(written.length - FAKE_AUDIO.length)).toEqual(FAKE_AUDIO);
  });
});

describe('formats that are not written', () => {
  it('refuses Ogg with a TagWriteError', () => {
    const ogg = concat(encodeAscii('OggS'), new Uint8Array(40));
    expect(() => writeAudioTags(ogg, { title: 'x' })).toThrow(TagWriteError);
  });
});
