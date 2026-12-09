/**
 * services/music-output.ts
 *
 * The music player's sound path, built with react-native-audio-api:
 *
 *   current track (Audio tag) → 5 equaliser filters → volume (fades) → speaker
 *   its stems, when Now Playing plays them (0.1.2) ↗
 *
 * One AudioContext for the whole app, made the first time music plays. The
 * equaliser from Settings is applied here live: changing a slider changes the
 * filter gains on the running graph, so the next moment of music already
 * sounds different. When the equaliser is off every band sits at 0 dB.
 *
 * The phone's audio session (silent switch, background, focus) stays with
 * services/audio-session.ts: this library is told not to manage it, so the
 * two audio libraries never fight over it.
 */

import { AudioContext, AudioManager, type AudioTagHandle, type BiquadFilterNode, type GainNode, type MediaElementAudioSourceNode } from 'react-native-audio-api';

import { DEFAULT_EQUALIZER, EQUALIZER_BANDS, PEAKING_Q, type EqualizerSettings } from '@/engines/equalizer';

/** The graph, once made. */
interface MusicGraph {
  context: AudioContext;
  filters: BiquadFilterNode[];
  volume: GainNode;
}

let graph: MusicGraph | null = null;
/** The track currently feeding the graph. */
let currentSource: MediaElementAudioSourceNode | null = null;
/** The equaliser to apply, kept even before the graph exists. */
let liveEqualizer: EqualizerSettings = DEFAULT_EQUALIZER;

/** Gain of band `bandIndex` under the current settings (0 when off). */
function getBandGainDb(bandIndex: number): number {
  return liveEqualizer.isEnabled ? (liveEqualizer.gainsDb[bandIndex] ?? 0) : 0;
}

let hasHandedOverSession = false;

/**
 * Tells react-native-audio-api to leave the phone's audio session to
 * services/audio-session.ts (see the header). Call before using this library
 * for anything: the music graph, or the tuner's microphone. Safe to call often.
 */
export function handOverAudioSessionManagement(): void {
  if (hasHandedOverSession) return;
  hasHandedOverSession = true;
  try {
    AudioManager.disableSessionManagement();
  } catch (caughtError) {
    console.warn('[music-output] could not hand over session management:', caughtError);
  }
}

/** Makes the graph on first use. */
function getGraph(): MusicGraph {
  if (graph) return graph;
  handOverAudioSessionManagement();
  const context = new AudioContext();
  const filters = EQUALIZER_BANDS.map((band, bandIndex) => {
    const filter = context.createBiquadFilter();
    filter.type = band.type;
    filter.frequency.value = band.frequencyHz;
    filter.Q.value = PEAKING_Q;
    filter.gain.value = getBandGainDb(bandIndex);
    return filter;
  });
  const volume = context.createGain();
  for (let index = 0; index < filters.length - 1; index += 1) filters[index].connect(filters[index + 1]);
  filters[filters.length - 1].connect(volume);
  volume.connect(context.destination);
  graph = { context, filters, volume };
  return graph;
}

/** The AudioContext the music player's Audio tag must use. */
export function getMusicContext(): AudioContext {
  return getGraph().context;
}

/**
 * Sends a freshly loaded track through the equaliser. Call from the Audio
 * tag's onLoad: each load (new track, or the same track ready to replay) is a
 * new native source that has to be connected again.
 */
export function routeTrackThroughEqualizer(handle: AudioTagHandle): void {
  const { context, filters } = getGraph();
  try {
    currentSource?.disconnect();
  } catch {
    // Already gone with its track.
  }
  currentSource = null;
  try {
    currentSource = context.createMediaElementSource(handle);
    currentSource.connect(filters[0]);
  } catch (caughtError) {
    // Plays straight to the speaker instead (the library's default), without the equaliser.
    console.warn('[music-output] equaliser routing failed:', caughtError);
  }
}

/** Stems playing beside the current track, by stem id. */
const extraSources = new Map<string, MediaElementAudioSourceNode>();

/**
 * Sends a stem's freshly loaded Audio tag through the same equaliser and
 * volume as the track, so fades and the EQ apply to the stems too. Call from
 * the stem tag's onLoad, like routeTrackThroughEqualizer.
 */
export function routeStemThroughEqualizer(stemId: string, handle: AudioTagHandle): void {
  const { context, filters } = getGraph();
  disconnectStem(stemId);
  try {
    const source = context.createMediaElementSource(handle);
    source.connect(filters[0]);
    extraSources.set(stemId, source);
  } catch (caughtError) {
    console.warn('[music-output] stem routing failed:', caughtError);
  }
}

/** Disconnects a stem that stopped playing beside the track. Never throws. */
export function disconnectStem(stemId: string): void {
  const source = extraSources.get(stemId);
  extraSources.delete(stemId);
  try {
    source?.disconnect();
  } catch {
    // Already gone with its tag.
  }
}

/** Applies equaliser settings to the music now and from now on. */
export function setLiveEqualizer(settings: EqualizerSettings): void {
  liveEqualizer = settings;
  if (!graph) return;
  graph.filters.forEach((filter, bandIndex) => {
    filter.gain.value = getBandGainDb(bandIndex);
  });
}

/** Music volume (0–1), used by the fades. */
export function getMusicVolume(): number {
  return graph ? graph.volume.gain.value : 1;
}

/** Sets the music volume (0–1). */
export function setMusicVolume(volume: number): void {
  getGraph().volume.gain.value = Math.min(Math.max(volume, 0), 1);
}

/** Wakes the context if the system suspended it (after an interruption). Never rejects. */
export async function resumeMusicContextAsync(): Promise<void> {
  if (!graph || graph.context.state !== 'suspended') return;
  try {
    await graph.context.resume();
  } catch (caughtError) {
    console.warn('[music-output] resume failed:', caughtError);
  }
}
