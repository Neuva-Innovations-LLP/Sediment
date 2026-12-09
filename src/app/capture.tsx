/**
 * app/capture.tsx
 *
 * Capture modal. Opened with ?mode=audio (record a hum) or ?mode=text (write a line).
 * With ?attachTo=<fragmentId>, the recording is added to that idea instead of
 * becoming a new one (its main recording if it has none, otherwise a take).
 *
 * Audio flow (one-tap promise): recording starts as soon as the screen opens.
 *   recording (live waveform, pause / resume, a big stop button whose ring
 *   swells with your voice) → stop → review: the whole waveform with
 *   play / pause to hear it back, an optional note → Save (sinks it) or
 *   Discard. The ✕ leaves at any time and throws the recording away.
 * Text flow: keyboard opens immediately → Save.
 */

import { RecordingPresets, requestRecordingPermissionsAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import { getLiveBars, normalizeMeterLevel, summarizeLevels } from '@/engines/recording-waveform';
import { applyAudioModeAsync, claimAudioFocus, releaseAudioFocus } from '@/services/audio-session';
import { discardTemporaryRecording } from '@/services/audio-storage';
import { getSettingsAsync } from '@/data/settings-repository';
import { createAudioFragmentAsync, createTextFragmentAsync, getFragmentAsync } from '@/services/fragment-service';
import { attachRecordingAsync } from '@/services/take-service';
import { syncTideScheduleAsync } from '@/services/tide-notifications';
import { AppButton } from '@/ui/components/app-button';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { Icon } from '@/ui/icons';
import { useReducedMotion } from '@/ui/motion';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SMALL_TEXT_BOX_MAX_HEIGHT, SPACING } from '@/ui/theme';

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

/** How often the recorder's time and level are read while recording. */
const STATUS_POLL_MS = 100;
/** Bars in the live waveform (about 4.5 s of sound) and in the finished recording's waveform. */
const LIVE_BAR_COUNT = 44;
const REVIEW_BAR_COUNT = 56;
const WAVEFORM_HEIGHT = 120;
const STOP_BUTTON_SIZE = 84;

/** Where the audio capture flow is. */
type AudioCapturePhase = 'starting' | 'recording' | 'review' | 'permission_denied' | 'error';

export default function CaptureScreen() {
  const { mode, attachTo } = useLocalSearchParams<{ mode?: string; attachTo?: string }>();
  return mode === 'text' ? <TextCapture /> : <AudioCapture attachToFragmentId={attachTo ?? null} />;
}

// ---------------------------------------------------------------------------
// Audio capture
// ---------------------------------------------------------------------------

function AudioCapture({ attachToFragmentId }: { attachToFragmentId: string | null }) {
  const database = useSQLiteContext();
  const recorder = useAudioRecorder(MEMO_RECORDING_OPTIONS);

  const [capturePhase, setCapturePhase] = useState<AudioCapturePhase>('starting');
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  /** One 0–1 level per reading, for the waveform. */
  const [levels, setLevels] = useState<number[]>([]);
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
        await applyAudioModeAsync(true);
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
      void applyAudioModeAsync();
    };
    // The recorder instance is stable for the life of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While recording, read the time and level about ten times a second.
  useEffect(() => {
    if (capturePhase !== 'recording') return;
    const intervalId = setInterval(() => {
      const status = recorder.getStatus();
      setElapsedMs(status.durationMillis);
      if (status.isRecording) setLevels((current) => [...current, normalizeMeterLevel(status.metering)]);
    }, STATUS_POLL_MS);
    return () => clearInterval(intervalId);
  }, [capturePhase, recorder]);

  const togglePause = () => {
    if (isPaused) recorder.record();
    else recorder.pause();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsPaused(!isPaused);
  };

  const stopRecordingAsync = async () => {
    const durationMs = recorder.getStatus().durationMillis || elapsedMs;
    await recorder.stop();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Switch back to playback mode so the preview plays through the speaker, not the earpiece.
    await applyAudioModeAsync();
    setRecordedDurationMs(durationMs);
    setRecordedUri(recorder.uri);
    recordedUriRef.current = recorder.uri;
    setCapturePhase('review');
  };

  const saveAsync = async () => {
    if (!recordedUri || isSaving) return;
    setIsSaving(true);
    try {
      if (attachToFragmentId) {
        const targetFragment = await getFragmentAsync(database, attachToFragmentId);
        if (!targetFragment) throw new Error(`[capture] idea ${attachToFragmentId} no longer exists`);
        await attachRecordingAsync(database, targetFragment, recordedUri, recordedDurationMs, noteText);
      } else {
        await createAudioFragmentAsync(database, recordedUri, recordedDurationMs, noteText);
        void scheduleTideAfterCaptureAsync(database);
      }
      isSettledRef.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (caughtError) {
      console.warn('[capture] save failed:', caughtError);
      setIsSaving(false);
      setCapturePhase('error');
    }
  };

  const discard = () => {
    if (recordedUri) discardTemporaryRecording(recordedUri);
    isSettledRef.current = true;
    router.back();
  };

  /** Leaves while still recording: stops the microphone and throws the recording away. */
  const cancelRecordingAsync = async () => {
    isSettledRef.current = true;
    try {
      if (capturePhase === 'recording') {
        await recorder.stop();
        if (recorder.uri) discardTemporaryRecording(recorder.uri);
      }
    } catch {
      // Already stopped.
    }
    router.back();
  };

  if (capturePhase === 'permission_denied') {
    return (
      <CenteredMessage
        title="Microphone access is off"
        body="Turn it on for Sediment in your phone’s settings to record. Recordings stay on this phone."
      />
    );
  }
  if (capturePhase === 'error') {
    return <CenteredMessage title="Couldn’t record" body="The microphone didn’t start. Close this and try again." />;
  }

  const kindLabel = attachToFragmentId ? 'New take' : 'New idea';

  if (capturePhase === 'review' && recordedUri) {
    return (
      <SafeAreaView style={styles.recordScreen} edges={['top', 'bottom']}>
        <KeyboardAvoider style={styles.flex}>
          <ScrollView contentContainerStyle={styles.reviewContent} keyboardShouldPersistTaps="handled">
            <View style={styles.topRow}>
              <Text style={styles.kindLabel}>{kindLabel}</Text>
            </View>
            <RecordingPreview uri={recordedUri} durationMs={recordedDurationMs} levels={levels} />
            <TextInput
              style={styles.noteInput}
              placeholder={attachToFragmentId ? 'Label, e.g. “chorus, slower” (optional)' : 'Add a note (optional)'}
              placeholderTextColor={COLORS.textMuted}
              value={noteText}
              onChangeText={setNoteText}
              multiline
            />
            <View style={styles.textButtonRow}>
              <AppButton label="Discard" onPress={discard} style={styles.flexButton} tintColor={COLORS.release} />
              <AppButton label={isSaving ? 'Saving…' : 'Save'} variant="primary" onPress={saveAsync} isDisabled={isSaving} style={styles.flexButton} />
            </View>
            <Text style={styles.footHint}>{attachToFragmentId ? 'Saved as a take on the idea.' : 'Saved ideas sink, and come back when you can hear them fresh.'}</Text>
          </ScrollView>
        </KeyboardAvoider>
      </SafeAreaView>
    );
  }

  // 'starting' or 'recording'
  const isLive = capturePhase === 'recording' && !isPaused;
  const currentLevel = isLive ? (levels[levels.length - 1] ?? 0) : 0;
  return (
    <SafeAreaView style={styles.recordScreen} edges={['top', 'bottom']}>
      <View style={styles.topRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel and throw this recording away" onPress={() => void cancelRecordingAsync()} hitSlop={12} style={styles.topButton}>
          <Icon name="close" size={26} />
        </Pressable>
        <Text style={styles.kindLabel}>{kindLabel}</Text>
        <View style={styles.topButton} />
      </View>

      <View style={styles.recordBody}>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, !isLive && styles.statusDotIdle]} />
          <Text style={[styles.statusText, !isLive && styles.statusTextIdle]}>
            {capturePhase === 'starting' ? 'Starting…' : isPaused ? 'Paused' : 'Recording'}
          </Text>
        </View>
        <Text style={styles.bigTime} accessibilityLiveRegion="polite">
          {formatDuration(elapsedMs)}
        </Text>
        <Waveform bars={getLiveBars(levels, LIVE_BAR_COUNT)} color={isLive ? COLORS.recording : COLORS.textMuted} height={WAVEFORM_HEIGHT} />
        <Text style={styles.hint}>{isPaused ? 'Tap the microphone to carry on.' : 'Hum it, sing it, play it. Stop when you’re done.'}</Text>
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPaused ? 'Resume recording' : 'Pause recording'}
          onPress={togglePause}
          disabled={capturePhase !== 'recording'}
          hitSlop={8}
          style={({ pressed }) => [styles.sideButton, (pressed || capturePhase !== 'recording') && styles.dimmed]}
        >
          {isPaused ? <View style={styles.resumeDot} /> : <Icon name="pause" size={24} />}
          <Text style={styles.sideLabel}>{isPaused ? 'Resume' : 'Pause'}</Text>
        </Pressable>
        <StopButton level={currentLevel} isDisabled={capturePhase !== 'recording'} onPress={() => void stopRecordingAsync()} />
        <View style={styles.sideButton} />
      </View>
    </SafeAreaView>
  );
}

/** The big stop button. A soft ring around it swells with the input level. */
function StopButton({ level, isDisabled, onPress }: { level: number; isDisabled: boolean; onPress: () => void }) {
  const [ringScale] = useState(() => new Animated.Value(1));
  const isReduced = useReducedMotion();
  useEffect(() => {
    if (isReduced) return;
    Animated.timing(ringScale, { toValue: 1 + level * 0.45, duration: STATUS_POLL_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [isReduced, level, ringScale]);
  return (
    <View style={styles.stopWrap}>
      <Animated.View style={[styles.stopRing, { transform: [{ scale: ringScale }] }]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop recording"
        onPress={onPress}
        disabled={isDisabled}
        style={({ pressed }) => [styles.stopButton, (pressed || isDisabled) && styles.dimmed]}
      >
        <View style={styles.stopSquare} />
      </Pressable>
    </View>
  );
}

/** Rounded bars, centred on a line, each 0–1 tall. Bars after `playedFraction` are dimmed. */
function Waveform({ bars, color, height, playedFraction = 1 }: { bars: number[]; color: string; height: number; playedFraction?: number }) {
  return (
    <View style={[styles.waveform, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bars.map((level, barIndex) => (
        <View
          key={barIndex}
          style={[
            styles.waveBar,
            { height: Math.max(4, level * height), backgroundColor: color },
            (barIndex + 0.5) / bars.length > playedFraction && styles.waveBarUnplayed,
          ]}
        />
      ))}
    </View>
  );
}

/** After stopping: the whole recording's waveform, with play/pause to hear it back. */
function RecordingPreview({ uri, durationMs, levels }: { uri: string; durationMs: number; levels: number[] }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const totalSeconds = status.duration > 0 ? status.duration : durationMs / 1000;
  const playedFraction = totalSeconds > 0 ? Math.min(1, status.currentTime / totalSeconds) : 0;
  const hasStarted = status.playing || status.currentTime > 0;

  // The preview takes over from the music player and anything else playing.
  const [focusOwner] = useState(() => ({ pause: () => player.pause() }));
  useEffect(() => () => releaseAudioFocus(focusOwner), [focusOwner]);

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    claimAudioFocus(focusOwner);
    if (status.didJustFinish || (totalSeconds > 0 && status.currentTime >= totalSeconds - 0.05)) void player.seekTo(0);
    player.play();
  };

  return (
    <View style={styles.previewCard}>
      <Text style={styles.previewTime}>{formatDuration(durationMs)}</Text>
      <Waveform bars={summarizeLevels(levels, REVIEW_BAR_COUNT)} color={COLORS.accent} height={WAVEFORM_HEIGHT * 0.75} playedFraction={hasStarted ? playedFraction : 1} />
      <View style={styles.previewRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? 'Pause' : 'Play the recording'}
          onPress={togglePlay}
          hitSlop={8}
          style={({ pressed }) => [styles.previewPlay, pressed && styles.dimmed]}
        >
          <Icon name={status.playing ? 'pause' : 'play'} size={24} color={COLORS.onAccent} />
        </Pressable>
        <Text style={styles.previewPosition}>
          {formatDuration(status.currentTime * 1000)} / {formatDuration(totalSeconds * 1000)}
        </Text>
      </View>
    </View>
  );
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

  /** Saves the text. With `shouldRecordNext`, goes straight on to record a take over it. */
  const saveAsync = async (shouldRecordNext: boolean) => {
    if (!canSave) return;
    setIsSaving(true);
    const savedFragment = await createTextFragmentAsync(database, bodyText);
    void scheduleTideAfterCaptureAsync(database);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (shouldRecordNext) {
      router.replace({ pathname: '/capture', params: { mode: 'audio', attachTo: savedFragment.id } });
    } else {
      router.back();
    }
  };

  return (
    <KeyboardAvoider style={styles.screen}>
      <TextInput
        style={styles.lyricInput}
        placeholder="Write lyrics or a line"
        placeholderTextColor={COLORS.textMuted}
        value={bodyText}
        onChangeText={setBodyText}
        autoFocus
        multiline
      />
      <View style={styles.textButtonRow}>
        <AppButton
          label="Save and record"
          onPress={() => saveAsync(true)}
          isDisabled={!canSave}
          style={styles.flexButton}
          accessibilityHint="Saves the lyrics, then records audio for them"
        />
        <AppButton label="Save" variant="primary" onPress={() => saveAsync(false)} isDisabled={!canSave} style={styles.flexButton} />
      </View>
    </KeyboardAvoider>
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
  flex: { flex: 1 },
  recordScreen: { flex: 1, backgroundColor: COLORS.background },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  kindLabel: { flex: 1, textAlign: 'center', color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  recordBody: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: SPACING.lg, paddingHorizontal: SPACING.lg },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.recording },
  statusDotIdle: { backgroundColor: COLORS.textMuted },
  statusText: { color: COLORS.recording, fontSize: FONT_SIZE.caption + 1, fontWeight: '700' },
  statusTextIdle: { color: COLORS.textSecondary },
  bigTime: { color: COLORS.textPrimary, fontSize: 64, fontFamily: FONT_FAMILY.mono, fontWeight: '300', textAlign: 'center', letterSpacing: -1 },
  waveform: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  waveBar: { width: 4, borderRadius: 2 },
  waveBarUnplayed: { opacity: 0.35 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xl, paddingTop: SPACING.md },
  sideButton: { width: 72, alignItems: 'center', gap: 6 },
  sideLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontWeight: '600' },
  resumeDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.recording },
  dimmed: { opacity: 0.45 },
  stopWrap: { width: STOP_BUTTON_SIZE * 1.6, height: STOP_BUTTON_SIZE * 1.6, alignItems: 'center', justifyContent: 'center' },
  stopRing: { position: 'absolute', width: STOP_BUTTON_SIZE, height: STOP_BUTTON_SIZE, borderRadius: STOP_BUTTON_SIZE / 2, backgroundColor: COLORS.recording, opacity: 0.22 },
  stopButton: { width: STOP_BUTTON_SIZE, height: STOP_BUTTON_SIZE, borderRadius: STOP_BUTTON_SIZE / 2, backgroundColor: COLORS.recording, alignItems: 'center', justifyContent: 'center' },
  stopSquare: { width: 28, height: 28, borderRadius: 6, backgroundColor: '#FFFFFF' },
  reviewContent: { flexGrow: 1, justifyContent: 'center', padding: SPACING.lg, gap: SPACING.md },
  previewCard: { gap: SPACING.md, padding: SPACING.lg, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
  previewTime: { color: COLORS.textPrimary, fontSize: 40, fontFamily: FONT_FAMILY.mono, fontWeight: '300', textAlign: 'center' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  previewPlay: { width: 52, height: 52, borderRadius: 26, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  previewPosition: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  footHint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, textAlign: 'center' },
  hint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, textAlign: 'center' },
  messageTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600', textAlign: 'center' },
  textButtonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  noteInput: {
    minHeight: 80,
    maxHeight: SMALL_TEXT_BOX_MAX_HEIGHT,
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
