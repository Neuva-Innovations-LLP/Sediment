/**
 * ui/components/audio-player-bar.tsx
 *
 * Play/pause and a scrubbable position bar for one recording (an idea's main
 * recording, a take, a resurface card). Uses expo-audio's useAudioPlayer,
 * which releases the player when the component unmounts.
 *
 * With `hasPracticeControls`, a row of practice tools follows
 * (engines/practice.ts has the rules):
 * - Speed: the same speeds as Now Playing (0.5× to 1.5×), pitch kept so the
 *   key stays right.
 * - Pitch: −3 to +3 semitones, tape-style (speed changes with it).
 * - Loop the whole recording, or A–B to repeat one section.
 * - Click: a metronome at the song's tempo, when the song has one.
 * - Save as new: with `onSaveAsNew`, once speed, pitch or an A–B section is
 *   set, hands those changes to the parent, which renders a new song.
 *
 * On play it takes over the lock-screen / notification controls, which keeps
 * it playing in the background and pauses the music player.
 *
 * It never fails silently: a missing file or a decode error shows a short
 * message instead of a dead play button.
 */

import { useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { RenderChanges } from '@/engines/audio-render';
import {
  advanceLoopPoints,
  formatSemitones,
  getLoopButtonLabel,
  getPracticeRate,
  NO_LOOP,
  PRACTICE_SEMITONES,
  shouldJumpToLoopStart,
} from '@/engines/practice';
import { useLoopingSound } from '@/hooks/use-looping-sound';
import { claimLockScreen, releaseLockScreen } from '@/services/audio-session';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { getClickTrackUri } from '@/services/generated-sounds';
import { OptionSheet } from '@/ui/components/option-sheet';
import { ProgressBar } from '@/ui/components/progress-bar';
import { SpeedSheet } from '@/ui/components/speed-sheet';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Status updates per second while practising, so A–B jumps land close to B. */
const PRACTICE_UPDATE_INTERVAL_MS = 100;

interface AudioPlayerBarProps {
  /** Relative audio path as stored in the database. */
  audioPath: string;
  /** Known duration in ms, shown before the player has loaded (optional). */
  knownDurationMs?: number | null;
  /** Called the first time playback starts (to mark the fragment as touched). */
  onFirstPlay?: () => void;
  /** Shows the practice tools. Off on resurface cards, where the decision matters more. */
  hasPracticeControls?: boolean;
  /** Title shown on the lock screen while this recording plays. */
  lockScreenTitle?: string;
  /** The song's tempo; enables the Click tool. */
  tempoBpm?: number | null;
  /** Shows "Save as new" in the practice row; called with what is set now. */
  onSaveAsNew?: (changes: RenderChanges) => void;
}

/** Compact audio player for a recording. */
export function AudioPlayerBar(props: AudioPlayerBarProps) {
  // Checked once per path: a missing file can't be fixed by re-rendering.
  const [isFileMissing] = useState(() => !doesAudioFileExist(props.audioPath));
  if (isFileMissing) {
    return <PlayerMessage text="The recording file is missing." />;
  }
  return <LoadedPlayer {...props} />;
}

/** The actual player; only mounted when the file exists. */
function LoadedPlayer({
  audioPath,
  knownDurationMs,
  onFirstPlay,
  hasPracticeControls = false,
  lockScreenTitle,
  tempoBpm = null,
  onSaveAsNew,
}: AudioPlayerBarProps) {
  const player = useAudioPlayer({ uri: getAudioFileUri(audioPath) }, { updateInterval: hasPracticeControls ? PRACTICE_UPDATE_INTERVAL_MS : 500 });
  const playerStatus = useAudioPlayerStatus(player);
  const click = useLoopingSound();
  const [hasPlayed, setHasPlayed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [semitones, setSemitones] = useState(0);
  const [isLooping, setIsLooping] = useState(false);
  const [loopPoints, setLoopPoints] = useState(NO_LOOP);
  const [openSheet, setOpenSheet] = useState<'speed' | 'pitch' | null>(null);

  // Give the lock screen back when this player goes away.
  useEffect(() => () => releaseLockScreen(player), [player]);

  // Surface decode errors in the dev terminal too, so bug reports have the real reason.
  useEffect(() => {
    if (playerStatus.error) console.warn(`[player] ${audioPath}: ${playerStatus.error}`);
  }, [audioPath, playerStatus.error]);

  // A–B loop: past B, jump back to A.
  const currentSeconds = playerStatus.currentTime;
  useEffect(() => {
    if (shouldJumpToLoopStart(loopPoints, currentSeconds) && loopPoints.startSeconds !== null) {
      void player.seekTo(loopPoints.startSeconds);
    }
  }, [currentSeconds, loopPoints, player]);

  if (playerStatus.error) {
    return <PlayerMessage text="This phone can’t play this recording." />;
  }

  const durationSeconds = playerStatus.duration || (knownDurationMs ? knownDurationMs / 1000 : 0);

  const togglePlayback = () => {
    if (playerStatus.playing) {
      player.pause();
      return;
    }
    // At the end of the clip, start again from the beginning (or from A).
    if (playerStatus.didJustFinish || (durationSeconds > 0 && playerStatus.currentTime >= durationSeconds - 0.05)) {
      void player.seekTo(loopPoints.startSeconds ?? 0);
    }
    if (!hasPlayed) {
      setHasPlayed(true);
      onFirstPlay?.();
    }
    // Every play re-claims the controls, in case another player took them meanwhile.
    claimLockScreen(player, { title: lockScreenTitle ?? 'Recording', artist: 'Sediment' });
    player.play();
  };

  const chooseSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    setSemitones(0);
    applyPracticeRate(player, nextSpeed, 0);
  };

  const choosePitch = (nextSemitones: number) => {
    setSemitones(nextSemitones);
    setSpeed(1);
    applyPracticeRate(player, 1, nextSemitones);
  };

  const toggleLoop = () => {
    setIsLooping(!isLooping);
    applyLooping(player, !isLooping);
  };

  const section =
    loopPoints.startSeconds !== null && loopPoints.endSeconds !== null ? { startSeconds: loopPoints.startSeconds, endSeconds: loopPoints.endSeconds } : null;
  const hasChanges = speed !== 1 || semitones !== 0 || section !== null;

  const toggleClick = () => {
    if (!tempoBpm) return;
    if (click.playingKey) click.stop();
    else click.playLoop(String(tempoBpm), getClickTrackUri(tempoBpm, 4));
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.mainRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
          onPress={togglePlayback}
          disabled={!playerStatus.isLoaded}
          hitSlop={8}
          style={({ pressed }) => [styles.playButton, pressed && styles.pressed, !playerStatus.isLoaded && styles.loading]}
        >
          <Icon name={playerStatus.playing ? 'pause' : 'play'} size={22} color={COLORS.onAccent} />
        </Pressable>
        <View style={styles.progress}>
          <ProgressBar
            currentSeconds={playerStatus.currentTime}
            durationSeconds={durationSeconds}
            onSeek={(seconds) => void player.seekTo(seconds)}
            loopStartSeconds={loopPoints.startSeconds}
            loopEndSeconds={loopPoints.endSeconds}
          />
        </View>
      </View>

      {hasPracticeControls && (
        <View style={styles.practiceRow}>
          <ToolChip
            label={speed === 1 ? 'Speed' : `${speed}×`}
            isActive={speed !== 1}
            onPress={() => setOpenSheet('speed')}
            accessibilityLabel="Speed"
            accessibilityHint="Changes speed without changing pitch"
          />
          <ToolChip
            label={semitones === 0 ? 'Pitch' : `${formatSemitones(semitones)} st`}
            isActive={semitones !== 0}
            onPress={() => setOpenSheet('pitch')}
            accessibilityLabel="Pitch"
            accessibilityHint="Moves the recording up or down in semitones"
          />
          <ToolChip label="Loop" isActive={isLooping} onPress={toggleLoop} accessibilityHint="Repeats the whole recording" />
          <ToolChip
            label={getLoopButtonLabel(loopPoints)}
            isActive={loopPoints.startSeconds !== null}
            onPress={() => setLoopPoints(advanceLoopPoints(loopPoints, playerStatus.currentTime))}
            accessibilityHint="First tap sets the start, second the end, third clears"
          />
          {tempoBpm ? (
            <ToolChip
              label={`Click ${tempoBpm}`}
              isActive={click.playingKey !== null}
              onPress={toggleClick}
              accessibilityHint="Plays a metronome at the song's tempo"
            />
          ) : null}
          {onSaveAsNew && hasChanges && (
            <ToolChip
              label="Save as new"
              isActive={false}
              onPress={() => {
                if (playerStatus.playing) player.pause();
                onSaveAsNew({ speed, semitones, section });
              }}
              accessibilityHint="Saves this speed, pitch or A–B section as a new song. The original stays as it is."
            />
          )}
        </View>
      )}

      <SpeedSheet isVisible={openSheet === 'speed'} speed={speed} onSelect={chooseSpeed} onClose={() => setOpenSheet(null)} />
      <OptionSheet
        isVisible={openSheet === 'pitch'}
        title="Pitch"
        note="Moves the recording up or down like a tape machine, so it also gets faster or slower. For a slower part in the same key, use speed instead."
        options={PRACTICE_SEMITONES.map((shift) => ({
          label: shift === 0 ? 'Original' : `${formatSemitones(shift)} semitone${Math.abs(shift) === 1 ? '' : 's'}`,
          isSelected: shift === semitones,
          onSelect: () => choosePitch(shift),
        }))}
        onClose={() => setOpenSheet(null)}
      />
    </View>
  );
}

/**
 * expo-audio exposes speed, pitch correction and looping as writable
 * properties on the native player object. These writes live outside the
 * component so React's rules (no mutating hook results during render) are
 * clearly respected: they only ever run from a tap handler.
 */
function applyPracticeRate(player: AudioPlayer, speed: number, semitones: number): void {
  const { rate, keepsPitch } = getPracticeRate(speed, semitones);
  player.shouldCorrectPitch = keepsPitch;
  player.setPlaybackRate(rate, 'high');
}

/** Turns looping on or off. See applyPracticeRate. */
function applyLooping(player: AudioPlayer, isLooping: boolean): void {
  player.loop = isLooping;
}

/** A small on/off control in the practice row. */
function ToolChip({
  label,
  isActive,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  label: string;
  isActive: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: isActive }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, isActive && styles.chipActive, pressed && styles.pressed]}
    >
      <Text style={[styles.chipLabel, isActive && styles.chipLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A one-line notice shown in place of the player. */
function PlayerMessage({ text }: { text: string }) {
  return (
    <View style={styles.messageBox}>
      <Text style={styles.messageText}>{text}</Text>
    </View>
  );
}

const PLAY_BUTTON_SIZE = 48;

const styles = StyleSheet.create({
  wrapper: { gap: SPACING.xs },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: PLAY_BUTTON_SIZE / 2,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18, // lines the button up with the bar, above the time labels
  },
  progress: { flex: 1 },
  pressed: { opacity: 0.7 },
  loading: { opacity: 0.4 },
  practiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceRaised,
  },
  chipActive: { backgroundColor: COLORS.textPrimary },
  chipLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, fontWeight: '700' },
  chipLabelActive: { color: COLORS.background },
  messageBox: { padding: SPACING.sm, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised },
  messageText: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
