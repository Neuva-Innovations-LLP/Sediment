/**
 * app/capture.tsx
 *
 * Capture modal. Opened with ?mode=audio (record a hum) or ?mode=text (write a line).
 *
 * Audio flow (one-tap promise): recording starts as soon as the screen opens.
 *   recording → stop → preview + optional note → Save (sinks it) or Discard.
 * Text flow: keyboard opens immediately → Save.
 */

import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { discardTemporaryRecording } from '@/services/audio-storage';
import { getSettingsAsync } from '@/data/settings-repository';
import { createAudioFragmentAsync, createTextFragmentAsync } from '@/services/fragment-service';
import { syncTideScheduleAsync } from '@/services/tide-notifications';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/**
 * Voice-memo quality: mono AAC at 64 kbps ≈ 0.5 MB per minute.
 * Plenty for a hum, and it keeps years of ideas small. Metering powers the level meter.
 */
const MEMO_RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
};

/** Where the audio capture flow is. */
type AudioCapturePhase = 'starting' | 'recording' | 'review' | 'permission_denied' | 'error';

export default function CaptureScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return mode === 'text' ? <TextCapture /> : <AudioCapture />;
}

// ---------------------------------------------------------------------------
// Audio capture
// ---------------------------------------------------------------------------

function AudioCapture() {
  const database = useSQLiteContext();
  const recorder = useAudioRecorder(MEMO_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);

  const [capturePhase, setCapturePhase] = useState<AudioCapturePhase>('starting');
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [noteText, setNoteText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // True once the recording has been saved or discarded, so unmount cleanup doesn't delete a saved file.
  const isSettledRef = useRef(false);
  const recordedUriRef = useRef<string | null>(null);

  // Start recording immediately when the screen opens.
  useEffect(() => {
    let isCancelled = false;
    (async () => {
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          if (!isCancelled) setCapturePhase('permission_denied');
          return;
        }
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
        await recorder.prepareToRecordAsync();
        if (isCancelled) return;
        recorder.record();
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setCapturePhase('recording');
      } catch {
        if (!isCancelled) setCapturePhase('error');
      }
    })();

    return () => {
      isCancelled = true;
      // Leaving the screen any other way (swipe down, back) discards an unsaved take.
      if (!isSettledRef.current && recordedUriRef.current) discardTemporaryRecording(recordedUriRef.current);
      void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    };
    // The recorder instance is stable for the life of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopRecordingAsync = async () => {
    const durationMs = recorderState.durationMillis;
    await recorder.stop();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Switch back to playback mode so the preview plays through the speaker, not the earpiece.
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    setRecordedDurationMs(durationMs);
    setRecordedUri(recorder.uri);
    recordedUriRef.current = recorder.uri;
    setCapturePhase('review');
  };

  const saveAsync = async () => {
    if (!recordedUri || isSaving) return;
    setIsSaving(true);
    try {
      await createAudioFragmentAsync(database, recordedUri, recordedDurationMs, noteText);
      isSettledRef.current = true;
      void scheduleTideAfterCaptureAsync(database);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch {
      setIsSaving(false);
      setCapturePhase('error');
    }
  };

  const discard = () => {
    if (recordedUri) discardTemporaryRecording(recordedUri);
    isSettledRef.current = true;
    router.back();
  };

  if (capturePhase === 'permission_denied') {
    return (
      <CenteredMessage
        title="Microphone is off"
        body="Sediment needs the microphone to catch your hums. You can turn it on in your phone's Settings. Recordings never leave your device."
      />
    );
  }
  if (capturePhase === 'error') {
    return <CenteredMessage title="Couldn't record" body="Something went wrong with the microphone. Please try again." />;
  }

  if (capturePhase === 'review' && recordedUri) {
    return (
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Text style={styles.bigTime}>{formatDuration(recordedDurationMs)}</Text>
        <Text style={styles.hint}>Caught it. Add a word or a lyric line if you like.</Text>
        <TextInput
          style={styles.noteInput}
          placeholder="Optional note…"
          placeholderTextColor={COLORS.textMuted}
          value={noteText}
          onChangeText={setNoteText}
          multiline
        />
        <AppButton label="Let it sink" variant="primary" onPress={saveAsync} isDisabled={isSaving} />
        <AppButton label="Discard" variant="ghost" onPress={discard} />
      </KeyboardAvoidingView>
    );
  }

  // 'starting' or 'recording'
  const meterLevel = normalizeMeterLevel(recorderState.metering);
  return (
    <View style={styles.screen}>
      <Text style={styles.recordingLabel}>{capturePhase === 'recording' ? '● Recording' : 'Getting ready…'}</Text>
      <Text style={styles.bigTime}>{formatDuration(recorderState.durationMillis)}</Text>
      <View style={styles.meterTrack}>
        <View style={[styles.meterFill, { width: `${meterLevel * 100}%` }]} />
      </View>
      <AppButton
        label="Stop"
        variant="primary"
        onPress={stopRecordingAsync}
        isDisabled={capturePhase !== 'recording'}
        style={styles.stopButton}
      />
    </View>
  );
}

/**
 * Converts recorder metering (dBFS, about -160 silent … 0 loudest) into 0–1 for the level bar.
 * Anything quieter than -60 dB shows as empty.
 */
function normalizeMeterLevel(meteringDb: number | undefined): number {
  if (meteringDb === undefined) return 0;
  return Math.min(1, Math.max(0, (meteringDb + 60) / 60));
}

/**
 * After a capture is the natural moment to (re)arm the daily Tide: the user now has
 * something that can resurface, so the notification-permission prompt makes sense.
 * Failures are ignored: capture must never fail because of notifications.
 */
async function scheduleTideAfterCaptureAsync(database: SQLiteDatabase): Promise<void> {
  try {
    await syncTideScheduleAsync(await getSettingsAsync(database));
  } catch {
    // Notifications are optional; the idea is already saved.
  }
}

// ---------------------------------------------------------------------------
// Text capture
// ---------------------------------------------------------------------------

function TextCapture() {
  const database = useSQLiteContext();
  const [bodyText, setBodyText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const canSave = bodyText.trim().length > 0 && !isSaving;

  const saveAsync = async () => {
    if (!canSave) return;
    setIsSaving(true);
    await createTextFragmentAsync(database, bodyText);
    void scheduleTideAfterCaptureAsync(database);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <TextInput
        style={styles.lyricInput}
        placeholder="A line, a title, a feeling…"
        placeholderTextColor={COLORS.textMuted}
        value={bodyText}
        onChangeText={setBodyText}
        autoFocus
        multiline
      />
      <AppButton label="Let it sink" variant="primary" onPress={saveAsync} isDisabled={!canSave} />
    </KeyboardAvoidingView>
  );
}

// ---------------------------------------------------------------------------

/** Full-screen message with a close button. */
function CenteredMessage({ title, body }: { title: string; body: string }) {
  return (
    <View style={[styles.screen, styles.centered]}>
      <Text style={styles.messageTitle}>{title}</Text>
      <Text style={styles.hint}>{body}</Text>
      <AppButton label="Close" onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: SPACING.lg, gap: SPACING.md, backgroundColor: COLORS.background, justifyContent: 'center' },
  centered: { alignItems: 'stretch' },
  recordingLabel: { color: COLORS.recording, fontSize: FONT_SIZE.body, fontWeight: '600', textAlign: 'center' },
  bigTime: { color: COLORS.textPrimary, fontSize: 56, fontWeight: '200', textAlign: 'center', fontVariant: ['tabular-nums'] },
  meterTrack: { height: 6, borderRadius: 3, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden', marginVertical: SPACING.lg },
  meterFill: { height: 6, backgroundColor: COLORS.accent },
  stopButton: { marginTop: SPACING.lg },
  hint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, textAlign: 'center' },
  messageTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600', textAlign: 'center' },
  noteInput: {
    minHeight: 80,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
    textAlignVertical: 'top',
  },
  lyricInput: {
    flex: 1,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.title,
    lineHeight: 32,
    textAlignVertical: 'top',
  },
});
