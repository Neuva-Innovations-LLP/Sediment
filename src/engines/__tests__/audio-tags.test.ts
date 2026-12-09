/**
 * engines/__tests__/audio-tags.test.ts
 *
 * Tag reading on small hand-built files of each format.
 */

import {
  createMemoryReader,
  decodeBase64,
  decodeUtf16,
  decodeUtf8,
  describeAudioFormat,
  readAudioTagsAsync,
} from '@/engines/audio-tags';

const encodeAscii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const encodeUtf8 = (text: string) => Uint8Array.from(unescape(encodeURIComponent(text)), (character) => character.charCodeAt(0));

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
const FAKE_JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const FAKE_PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 9, 9]);

/** An ID3v2.3 frame. */
const id3Frame = (frameId: string, body: Uint8Array) => concat(encodeAscii(frameId), uint32BE(body.length), [0, 0], body);
/** A UTF-8 (v2.4 encoding 3) or Latin-1 text frame body. */
const id3Text = (text: string, encoding = 0) => concat([encoding], encoding === 3 ? encodeUtf8(text) : encodeAscii(text));

function buildId3v2(version: number, frames: Uint8Array[]): Uint8Array {
  const body = concat(...frames, new Uint8Array(16));
  return concat(encodeAscii('ID3'), [version, 0, 0], syncsafe(body.length), body);
}

/** An MP4 atom. */
const atom = (type: string, ...children: Uint8Array[]) => {
  const content = concat(...children);
  return concat(uint32BE(content.length + 8), encodeAscii(type), content);
};
const dataAtom = (dataType: number, value: Uint8Array) => atom('data', Uint8Array.from([0, 0, 0, dataType, 0, 0, 0, 0]), value);

/** A Vorbis comment block. */
function vorbisBlock(comments: string[]): Uint8Array {
  const vendor = encodeAscii('test');
  return concat(uint32LE(vendor.length), vendor, uint32LE(comments.length), ...comments.map((comment) => {
    const bytes = encodeUtf8(comment);
    return concat(uint32LE(bytes.length), bytes);
  }));
}

describe('text decoding', () => {
  it('decodes UTF-8 including accents and emoji', () => {
    expect(decodeUtf8(encodeUtf8('Café ♯ 🎸'))).toBe('Café ♯ 🎸');
  });
  it('decodes UTF-16 with either byte-order mark', () => {
    expect(decodeUtf16(Uint8Array.from([0xff, 0xfe, 0x48, 0, 0x69, 0]))).toBe('Hi');
    expect(decodeUtf16(Uint8Array.from([0xfe, 0xff, 0, 0x48, 0, 0x69]))).toBe('Hi');
  });
  it('decodes base64', () => {
    expect(Array.from(decodeBase64('AQID/w=='))).toEqual([1, 2, 3, 255]);
  });
});

describe('readAudioTagsAsync', () => {
  it('reads ID3v2.3 text, tempo, key, comment and cover from an MP3', async () => {
    const utf16Artist = concat([1, 0xff, 0xfe], Uint8Array.from([0x4e, 0, 0x69, 0, 0x6e, 0, 0x61, 0]));
    const comment = concat([0], encodeAscii('eng'), [0], encodeAscii('Recorded live'));
    const picture = concat([0], encodeAscii('image/jpeg'), [0], [3], encodeAscii('cover'), [0], FAKE_JPEG);
    const file = concat(
      buildId3v2(3, [
        id3Frame('TIT2', id3Text('Low Tide')),
        id3Frame('TPE1', utf16Artist),
        id3Frame('TALB', id3Text('Demos')),
        id3Frame('TYER', id3Text('2021')),
        id3Frame('TCON', id3Text('(17)Rock')),
        id3Frame('TBPM', id3Text('92')),
        id3Frame('TKEY', id3Text('F#m')),
        id3Frame('COMM', comment),
        id3Frame('APIC', picture),
      ]),
      [0xff, 0xfb, 0x90, 0x00],
      new Uint8Array(64)
    );
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags).toMatchObject({
      container: 'mp3',
      title: 'Low Tide',
      artist: 'Nina',
      album: 'Demos',
      year: '2021',
      genre: 'Rock',
      tempoBpm: 92,
      musicalKey: 'F♯ minor',
      comment: 'Recorded live',
    });
    expect(tags.artwork?.mimeType).toBe('image/jpeg');
    expect(Array.from(tags.artwork?.bytes ?? [])).toEqual(Array.from(FAKE_JPEG));
  });

  it('reads ID3v2.4 UTF-8 frames with syncsafe sizes', async () => {
    const frame = (frameId: string, body: Uint8Array) => concat(encodeAscii(frameId), syncsafe(body.length), [0, 0], body);
    const file = concat(buildId3v2(4, [frame('TIT2', id3Text('Señal', 3)), frame('TDRC', id3Text('2024-05-01', 3))]), new Uint8Array(32));
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags.title).toBe('Señal');
    expect(tags.year).toBe('2024-05-01');
  });

  it('falls back to ID3v1 at the end of the file', async () => {
    const tail = new Uint8Array(128);
    tail.set(encodeAscii('TAG'), 0);
    tail.set(encodeAscii('Old Song'), 3);
    tail.set(encodeAscii('Someone'), 33);
    const file = concat([0xff, 0xfb, 0x90, 0x00], new Uint8Array(200), tail);
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags).toMatchObject({ container: 'mp3', title: 'Old Song', artist: 'Someone' });
  });

  it('reads iTunes atoms from an M4A, with moov after the audio', async () => {
    const ilst = atom(
      'ilst',
      atom('\u00a9nam', dataAtom(1, encodeUtf8('Voice Memo 12'))),
      atom('\u00a9ART', dataAtom(1, encodeUtf8('Asha'))),
      atom('\u00a9alb', dataAtom(1, encodeUtf8('Sketches'))),
      atom('tmpo', dataAtom(21, Uint8Array.from([0, 120]))),
      atom('covr', dataAtom(14, FAKE_PNG)),
      atom('----', atom('mean', new Uint8Array(4), encodeAscii('com.apple.iTunes')), atom('name', new Uint8Array(4), encodeAscii('initialkey')), dataAtom(1, encodeAscii('Bbm')))
    );
    const meta = atom('meta', new Uint8Array(4), atom('hdlr', new Uint8Array(25)), ilst);
    const file = concat(atom('ftyp', encodeAscii('M4A '), new Uint8Array(4)), atom('mdat', new Uint8Array(100)), atom('moov', atom('udta', meta)));
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags).toMatchObject({ container: 'mp4', title: 'Voice Memo 12', artist: 'Asha', album: 'Sketches', tempoBpm: 120, musicalKey: 'B♭ minor' });
    expect(tags.artwork?.mimeType).toBe('image/png');
  });

  it('reads FLAC stream info, Vorbis comments and the front-cover picture', async () => {
    const streamInfo = new Uint8Array(34);
    // 44100 Hz, 2 channels, 16 bits: 0x0AC44 << 12 | (1 << 9) | (15 << 4).
    streamInfo.set([0x0a, 0xc4, 0x42, 0xf0], 10);
    const comments = vorbisBlock(['TITLE=Driftwood', 'ARTIST=Ravi', 'BPM=104.6', 'KEY=8A', 'GENRE=Folk']);
    const mime = encodeAscii('image/jpeg');
    const picture = concat(uint32BE(3), uint32BE(mime.length), mime, uint32BE(0), new Uint8Array(16), uint32BE(FAKE_JPEG.length), FAKE_JPEG);
    const block = (type: number, body: Uint8Array, isLast = false) => concat([(isLast ? 0x80 : 0) | type, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff], body);
    const file = concat(encodeAscii('fLaC'), block(0, streamInfo), block(4, comments), block(6, picture, true), new Uint8Array(20));
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags).toMatchObject({
      container: 'flac',
      title: 'Driftwood',
      artist: 'Ravi',
      genre: 'Folk',
      tempoBpm: 105,
      musicalKey: 'A minor',
      sampleRateHz: 44100,
      channelCount: 2,
      bitsPerSample: 16,
    });
    expect(tags.artwork?.mimeType).toBe('image/jpeg');
  });

  it('reads the Vorbis comment packet of an Ogg file', async () => {
    const page = (packet: Uint8Array) => {
      const segments: number[] = [];
      let remaining = packet.length;
      while (remaining >= 255) {
        segments.push(255);
        remaining -= 255;
      }
      segments.push(remaining);
      return concat(encodeAscii('OggS'), new Uint8Array(22), [segments.length], segments, packet);
    };
    const identification = concat([1], encodeAscii('vorbis'), new Uint8Array(23));
    const commentPacket = concat([3], encodeAscii('vorbis'), vorbisBlock(['TITLE=Night Bus', `COMMENT=${'x'.repeat(300)}`]), [1]);
    const tags = await readAudioTagsAsync(createMemoryReader(concat(page(identification), page(commentPacket))));
    expect(tags.container).toBe('ogg');
    expect(tags.title).toBe('Night Bus');
    expect(tags.comment).toHaveLength(300);
  });

  it('reads WAV format and LIST/INFO text', async () => {
    const format = concat([1, 0], [1, 0], uint32LE(48000), uint32LE(96000), [2, 0], [24, 0]);
    const infoEntry = (chunkId: string, text: string) => {
      const value = concat(encodeAscii(text), [0]);
      return concat(encodeAscii(chunkId), uint32LE(value.length), value, value.length % 2 ? [0] : []);
    };
    const list = concat(encodeAscii('INFO'), infoEntry('INAM', 'Room Take'), infoEntry('IART', 'The Band'));
    const chunk = (chunkId: string, body: Uint8Array) => concat(encodeAscii(chunkId), uint32LE(body.length), body, body.length % 2 ? [0] : []);
    const body = concat(encodeAscii('WAVE'), chunk('fmt ', format), chunk('LIST', list), chunk('data', new Uint8Array(10)));
    const file = concat(encodeAscii('RIFF'), uint32LE(body.length), body);
    const tags = await readAudioTagsAsync(createMemoryReader(file));
    expect(tags).toMatchObject({ container: 'wav', title: 'Room Take', artist: 'The Band', sampleRateHz: 48000, channelCount: 1, bitsPerSample: 24 });
  });

  it('returns empty tags for unknown or truncated data instead of throwing', async () => {
    expect((await readAudioTagsAsync(createMemoryReader(new Uint8Array(4)))).container).toBe('unknown');
    const truncated = concat(encodeAscii('ID3'), [3, 0, 0], syncsafe(5000), encodeAscii('TIT2'), uint32BE(900));
    const tags = await readAudioTagsAsync(createMemoryReader(truncated));
    expect(tags.title).toBeNull();
  });
});

describe('describeAudioFormat', () => {
  it('lists only what the file states', () => {
    expect(describeAudioFormat({ container: 'flac', sampleRateHz: 44100, bitsPerSample: 16, channelCount: 2 }, 23.4 * 1024 * 1024)).toBe(
      'FLAC · 44.1 kHz · 16-bit · stereo · 23.4 MB'
    );
    expect(describeAudioFormat({ container: 'mp4', sampleRateHz: null, bitsPerSample: null, channelCount: null }, 300 * 1024)).toBe('M4A · 300 KB');
    expect(describeAudioFormat({ container: 'wav', sampleRateHz: 48000, bitsPerSample: 24, channelCount: 1 }, 0)).toBe('WAV · 48 kHz · 24-bit · mono');
  });
});
