/**
 * services/generated-sounds.ts
 *
 * Writes the generated metronome, reference-tone and chord WAVs
 * (core/click-track.ts, engines/chord-theory.ts) to the cache folder and
 * returns their URIs. Each file is written once per
 * tempo/note and then reused; the system may clear the cache, and the file is
 * simply written again.
 */

import { File, Paths } from 'expo-file-system';

import { buildClickTrackWav, buildToneWav, getNoteFrequencyHz } from '@/core/click-track';
import { clampTempoBpm } from '@/core/musical-details';
import { encodeWav16 } from '@/engines/audio-render';
import { buildProgressionSamples, CHORD_SAMPLE_RATE, type ChordQuality } from '@/engines/chord-theory';

/** Writes bytes to a cache file unless it's already there, and returns its URI. */
function ensureCacheFile(fileName: string, buildBytes: () => Uint8Array): string {
  const cacheFile = new File(Paths.cache, fileName);
  if (!cacheFile.exists || cacheFile.size === 0) {
    cacheFile.create({ overwrite: true });
    // Synchronous, so the file is complete before the player opens it.
    cacheFile.writeSync(buildBytes());
  }
  return cacheFile.uri;
}

/** A one-bar metronome loop. */
export function getClickTrackUri(bpm: number, beatsPerBar: number): string {
  const safeBpm = clampTempoBpm(bpm);
  return ensureCacheFile(`metronome-${safeBpm}-${beatsPerBar}.wav`, () => buildClickTrackWav(safeBpm, beatsPerBar));
}

/** A looping reference tone for a note in octave 4. */
export function getReferenceToneUri(noteIndex: number, concertPitchHz: number = 440): string {
  return ensureCacheFile(`tone-${noteIndex}-${concertPitchHz}.wav`, () => buildToneWav(getNoteFrequencyHz(noteIndex, concertPitchHz)));
}

/**
 * A loop of chords, one bar each at `bpm`, struck like a soft electric piano.
 * One chord gives a chord that rings and repeats every bar.
 */
export function getChordLoopUri(chords: readonly { rootIndex: number; quality: ChordQuality }[], bpm: number): string {
  const safeBpm = clampTempoBpm(bpm);
  const name = chords.map((chord) => `${chord.rootIndex}${chord.quality[0]}`).join('-');
  return ensureCacheFile(`chords-${name}-${safeBpm}.wav`, () => encodeWav16([buildProgressionSamples(chords, safeBpm)], CHORD_SAMPLE_RATE));
}
