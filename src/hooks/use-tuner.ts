/**
 * hooks/use-tuner.ts
 *
 * The Tuner's microphone: listens while started, finds the pitch about twelve
 * times a second (engines/pitch-detection.ts) and names the nearest note.
 * The reading is steadied with the median of the last few, and cleared after
 * half a second of silence. Nothing is recorded or kept: each buffer is looked
 * at and dropped.
 *
 * Uses react-native-audio-api's AudioRecorder for raw samples (expo-audio only
 * records to files). The audio session is switched to recording mode while
 * listening and back afterwards, through services/audio-session.ts.
 */

import { requestRecordingPermissionsAsync } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioRecorder } from 'react-native-audio-api';

import { describePitch, detectPitch, getMedian, type NoteReading } from '@/engines/pitch-detection';
import { applyAudioModeAsync } from '@/services/audio-session';
import { handOverAudioSessionManagement } from '@/services/music-output';

/** Samples per reading: two periods of a low E at 48 kHz, about 85 ms. */
const BUFFER_LENGTH = 4096;
/** Readings averaged (median) for the needle. */
const SMOOTHING_COUNT = 5;
/** Silent buffers in a row before the reading clears (about half a second). */
const SILENT_BUFFERS_TO_CLEAR = 6;

/** A reading on screen. */
export interface TunerReading extends NoteReading {
  frequencyHz: number;
}

/** What the Tuner screen uses. */
export interface Tuner {
  isListening: boolean;
  reading: TunerReading | null;
  /** Why listening couldn't start (no microphone permission…), or null. */
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

/** Listens to the microphone with A4 = `concertPitchHz`. Stops when the screen closes. */
export function useTuner(concertPitchHz: number): Tuner {
  const recorderRef = useRef<AudioRecorder | null>(null);
  const recentRef = useRef<number[]>([]);
  const silentCountRef = useRef(0);
  const concertPitchRef = useRef(concertPitchHz);
  const [isListening, setIsListening] = useState(false);
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    concertPitchRef.current = concertPitchHz;
  }, [concertPitchHz]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    recentRef.current = [];
    setIsListening(false);
    setReading(null);
    if (!recorder) return;
    recorder.clearOnAudioReady();
    void recorder
      .stop()
      .catch((caughtError: unknown) => console.warn('[tuner] stop failed:', caughtError))
      .finally(() => void applyAudioModeAsync(false).catch(() => undefined));
  }, []);

  const start = useCallback(async () => {
    if (recorderRef.current) return;
    setError(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError('The tuner needs the microphone. Allow it in your phone’s settings for Sediment.');
        return;
      }
      await applyAudioModeAsync(true);
      handOverAudioSessionManagement();
      const recorder = new AudioRecorder();
      recorder.onAudioReady({ sampleRate: 48000, bufferLength: BUFFER_LENGTH, channelCount: 1 }, (event) => {
        const pitch = detectPitch(event.buffer.getChannelData(0), event.buffer.sampleRate);
        if (!pitch) {
          silentCountRef.current += 1;
          if (silentCountRef.current >= SILENT_BUFFERS_TO_CLEAR) {
            recentRef.current = [];
            setReading(null);
          }
          return;
        }
        silentCountRef.current = 0;
        recentRef.current = [...recentRef.current, pitch.frequencyHz].slice(-SMOOTHING_COUNT);
        const steadyHz = getMedian(recentRef.current) ?? pitch.frequencyHz;
        setReading({ ...describePitch(steadyHz, concertPitchRef.current), frequencyHz: steadyHz });
      });
      const result = await recorder.start();
      if (result.status === 'error') {
        recorder.clearOnAudioReady();
        await applyAudioModeAsync(false);
        setError('The microphone couldn’t start. Close other apps using it and try again.');
        return;
      }
      recorderRef.current = recorder;
      setIsListening(true);
    } catch (caughtError) {
      console.warn('[tuner] start failed:', caughtError);
      setError('The microphone couldn’t start. Try again.');
    }
  }, []);

  useEffect(() => stop, [stop]);

  return { isListening, reading, error, start, stop };
}
