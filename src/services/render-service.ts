/**
 * services/render-service.ts
 *
 * "Save as new song": renders a recording the way the practice tools play it
 * (slower, or shifted in pitch, optionally only the A–B section, optionally
 * through the Settings equaliser) into a new WAV file, and saves it as a new
 * idea with the same words and details, its key transposed and tempo scaled.
 * The original is never touched.
 *
 * Steps: decode the file (react-native-audio-api) → render it offline through
 * a buffer source at the player's rate (with the library's time-stretch when
 * the key is kept) and the equaliser filters → fades and optional volume
 * evening in JS → 16-bit WAV → new fragment. engines/audio-render.ts has the
 * rules. Everything runs on the phone; nothing is fetched.
 */

import { decodeAudioData, OfflineAudioContext, type AudioBuffer, type AudioNode } from 'react-native-audio-api';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getOriginalAudioFileName } from '@/core/audio-files';
import { createId } from '@/core/ids';
import type { Fragment } from '@/core/types';
import { buildNewFragment, insertFragmentAsync } from '@/data/fragment-repository';
import {
  applyEdgeFades,
  CLIP_FADE_MS,
  encodeWav16,
  getRenderPlan,
  getVersionMusicalDetails,
  getVersionTitle,
  MAX_RENDER_SOURCE_SECONDS,
  normalizePeak,
  RENDER_FADE_MS,
  type RenderChanges,
} from '@/engines/audio-render';
import { EQUALIZER_BANDS, isFlatEqualizer, PEAKING_Q, type EqualizerSettings } from '@/engines/equalizer';

import { deleteFragmentFiles, getAudioFileUri, writeAudioBytesAsync } from './audio-storage';
import { writeFragmentTagsAsync } from './file-tags-service';

/** Sample rate of saved versions (CD quality). */
const RENDER_SAMPLE_RATE = 44100;

/** Thrown with a message that can be shown to the user as it is. */
export class RenderError extends Error {}

/** Choices in the save sheet. */
export interface RenderOptions {
  /** Longer fades at both ends (for clips cut from the middle). */
  shouldFadeEdges: boolean;
  /** Raise or lower the whole thing so its loudest moment sits just under full scale. */
  shouldEvenOutVolume: boolean;
  /** The Settings equaliser, or null to leave the sound as it is. */
  equalizer: EqualizerSettings | null;
}

/** Lets the UI draw between steps. */
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Decodes a stored recording at the render rate (tries a plain path if the file:// URI is refused). */
async function decodeForRenderAsync(audioPath: string): Promise<AudioBuffer> {
  const fileUri = getAudioFileUri(audioPath);
  try {
    return await decodeAudioData(fileUri, RENDER_SAMPLE_RATE);
  } catch {
    return decodeAudioData(decodeURIComponent(fileUri.replace(/^file:\/\//, '')), RENDER_SAMPLE_RATE);
  }
}

/** Renders `source` with the plan and equaliser; returns the rendered channels. */
async function renderAsync(source: AudioBuffer, changes: RenderChanges, equalizer: EqualizerSettings | null): Promise<Float32Array[]> {
  const plan = getRenderPlan(changes, source.duration);
  const frameCount = Math.max(1, Math.ceil(plan.outputSeconds * RENDER_SAMPLE_RATE));
  const channelCount = Math.min(2, Math.max(1, source.numberOfChannels));
  const context = new OfflineAudioContext({ numberOfChannels: channelCount, length: frameCount, sampleRate: RENDER_SAMPLE_RATE });

  const sourceNode = context.createBufferSource({ pitchCorrection: plan.keepsPitch });
  sourceNode.buffer = source;
  sourceNode.playbackRate.value = plan.rate;

  // Source → equaliser bands (skipped when off or flat) → output.
  let lastNode: AudioNode = sourceNode;
  if (equalizer?.isEnabled && !isFlatEqualizer(equalizer.gainsDb)) {
    EQUALIZER_BANDS.forEach((band, bandIndex) => {
      const gainDb = equalizer.gainsDb[bandIndex] ?? 0;
      if (gainDb === 0) return;
      const filter = context.createBiquadFilter();
      filter.type = band.type;
      filter.frequency.value = band.frequencyHz;
      filter.gain.value = gainDb;
      filter.Q.value = PEAKING_Q;
      lastNode.connect(filter);
      lastNode = filter;
    });
  }
  lastNode.connect(context.destination);

  sourceNode.start(0, plan.offsetSeconds, plan.sourceSeconds);
  const rendered = await context.startRendering();
  return Array.from({ length: rendered.numberOfChannels }, (_, channelIndex) => rendered.getChannelData(channelIndex));
}

/**
 * Saves a new idea made from `fragment`'s main recording with `changes`.
 * Returns the new idea. Throws RenderError with a readable message when it can't.
 */
export async function saveAsNewSongAsync(
  database: SQLiteDatabase,
  fragment: Fragment,
  changes: RenderChanges,
  options: RenderOptions
): Promise<Fragment> {
  if (!fragment.audioPath) throw new RenderError('This idea has no recording.');

  let source: AudioBuffer;
  try {
    source = await decodeForRenderAsync(fragment.audioPath);
  } catch (caughtError) {
    console.warn('[render] decoding failed:', caughtError);
    throw new RenderError('Couldn’t read this recording.');
  }
  if (source.duration > MAX_RENDER_SOURCE_SECONDS) throw new RenderError('Recordings longer than 20 minutes can’t be saved this way yet.');
  await yieldToUi();

  const channels = await renderAsync(source, changes, options.equalizer);
  await yieldToUi();
  applyEdgeFades(channels, RENDER_SAMPLE_RATE, options.shouldFadeEdges ? CLIP_FADE_MS : RENDER_FADE_MS);
  if (options.shouldEvenOutVolume) normalizePeak(channels);
  await yieldToUi();
  const wavBytes = encodeWav16(channels, RENDER_SAMPLE_RATE);
  await yieldToUi();

  const nowMs = Date.now();
  const newFragmentId = createId(nowMs);
  try {
    const audioPath = await writeAudioBytesAsync(wavBytes, newFragmentId, getOriginalAudioFileName('wav'));
    const { musicalKey, tempoBpm } = getVersionMusicalDetails(fragment.musicalKey, fragment.tempoBpm, changes);
    const newFragment: Fragment = {
      ...buildNewFragment(
        {
          kind: 'audio',
          title: getVersionTitle(fragment.title ?? '', changes),
          body: fragment.body,
          audioPath,
          durationMs: Math.round((channels[0].length / RENDER_SAMPLE_RATE) * 1000),
        },
        nowMs,
        newFragmentId
      ),
      musicalKey,
      tempoBpm,
      artist: fragment.artist,
      album: fragment.album,
      releaseYear: fragment.releaseYear,
      genre: fragment.genre,
      composer: fragment.composer,
      albumArtist: fragment.albumArtist,
      comment: fragment.comment,
    };
    await insertFragmentAsync(database, newFragment);
    // The new WAV carries the song's details too, like any other song's file.
    const tagResult = await writeFragmentTagsAsync(newFragment);
    if (tagResult && tagResult.status !== 'written') console.warn('[render] details not written into the file:', tagResult.message);
    return newFragment;
  } catch (caughtError) {
    deleteFragmentFiles(newFragmentId);
    throw caughtError;
  }
}
