/**
 * services/audio-analysis-service.ts
 *
 * Finds the key, tempo, tuning and loudness of a stored recording: decodes
 * the file to mono PCM with react-native-audio-api (any format the phone has
 * a decoder for: M4A, MP3, FLAC, Ogg, WAV…), then runs engines/audio-analysis.ts.
 *
 * Runs on the JavaScript thread but hands control back regularly, so the
 * screen stays responsive. Results are kept in memory for the session.
 * Decoding is local; the library's URL support is never used here.
 */

import { decodeAudioData } from 'react-native-audio-api';

import { analyseAudioAsync, ANALYSIS_SAMPLE_RATE, type AudioAnalysis } from '@/engines/audio-analysis';

import { getAudioFileUri } from './audio-storage';

/** Results by relative audio path. */
const analysisByAudioPath = new Map<string, Promise<AudioAnalysis>>();

/** Lets the UI draw between chunks of work. */
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Averages all channels into one. */
function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const mono = new Float32Array(channels[0].length);
  for (const channel of channels) for (let index = 0; index < mono.length; index += 1) mono[index] += channel[index] / channels.length;
  return mono;
}

/** Decodes and analyses a recording. */
async function runAnalysisAsync(audioPath: string): Promise<AudioAnalysis> {
  const fileUri = getAudioFileUri(audioPath);
  let buffer;
  try {
    buffer = await decodeAudioData(fileUri, ANALYSIS_SAMPLE_RATE);
  } catch {
    // Some versions want a plain path rather than a file:// URI.
    buffer = await decodeAudioData(decodeURIComponent(fileUri.replace(/^file:\/\//, '')), ANALYSIS_SAMPLE_RATE);
  }
  await yieldToUi();
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
  return analyseAudioAsync(mixToMono(channels), yieldToUi);
}

/**
 * Key, tempo, tuning and loudness for a stored recording (relative audio path).
 * Rejects if the file can't be decoded; a failed run isn't cached, so it can be retried.
 */
export function analyseRecordingAsync(audioPath: string): Promise<AudioAnalysis> {
  const cached = analysisByAudioPath.get(audioPath);
  if (cached) return cached;
  const running = runAnalysisAsync(audioPath);
  analysisByAudioPath.set(audioPath, running);
  running.catch(() => analysisByAudioPath.delete(audioPath));
  return running;
}
