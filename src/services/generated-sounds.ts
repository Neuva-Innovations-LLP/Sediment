/**
 * services/generated-sounds.ts
 *
 * Writes the generated metronome and reference-tone WAVs (core/click-track.ts)
 * to the cache folder and returns their URIs. Each file is written once per
 * tempo/note and then reused; the system may clear the cache, and the file is
 * simply written again.
 */

import { File, Paths } from 'expo-file-system';

import { buildClickTrackWav, buildToneWav, clampBpm, getNoteFrequencyHz } from '@/core/click-track';

/** Writes bytes to a cache file unless it's already there, and returns its URI. */
function ensureCacheFile(fileName: string, buildBytes: () => Uint8Array): string {
  const cacheFile = new File(Paths.cache, fileName);
  if (!cacheFile.exists || cacheFile.size === 0) {
    cacheFile.create({ overwrite: true });
    cacheFile.write(buildBytes());
  }
  return cacheFile.uri;
}

/** A one-bar metronome loop. */
export function getClickTrackUri(bpm: number, beatsPerBar: number): string {
  const safeBpm = clampBpm(bpm);
  return ensureCacheFile(`metronome-${safeBpm}-${beatsPerBar}.wav`, () => buildClickTrackWav(safeBpm, beatsPerBar));
}

/** A looping reference tone for a note in octave 4. */
export function getReferenceToneUri(noteIndex: number, concertPitchHz: number = 440): string {
  return ensureCacheFile(`tone-${noteIndex}-${concertPitchHz}.wav`, () => buildToneWav(getNoteFrequencyHz(noteIndex, concertPitchHz)));
}
