/**
 * ui/components/videos-section.tsx
 *
 * The "Videos" part of the idea screen: rehearsal clips, live takes, a friend
 * showing the chord shapes. Each is one line until tapped, then it opens into
 * a player, so a page with several videos stays readable.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatRelativeAge } from '@/core/labels';
import type { Fragment, Take } from '@/core/types';
import { attachVideosAsync, removeTakeAsync } from '@/services/take-service';
import type { PlaylistTarget } from '@/ui/components/add-to-playlist-sheet';
import { AppButton } from '@/ui/components/app-button';
import { reportFailedFiles } from '@/ui/components/stems-section';
import { VideoPlayer } from '@/ui/components/video-player';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

interface VideosSectionProps {
  fragment: Fragment;
  /** The idea's takes of kind 'video', oldest first. */
  videos: Take[];
  nowMs: number;
  onChangedAsync: () => Promise<void>;
  /** Opens the add-to-playlist sheet for a video. */
  onAddToPlaylist: (target: PlaylistTarget) => void;
}

/** Video list and add button. */
export function VideosSection({ fragment, videos, nowMs, onChangedAsync, onAddToPlaylist }: VideosSectionProps) {
  const database = useSQLiteContext();
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);

  const addVideosAsync = async () => {
    if (isAttaching) return;
    setIsAttaching(true);
    try {
      const attachResult = await attachVideosAsync(database, fragment);
      if (attachResult) reportFailedFiles(attachResult, 'videos');
      await onChangedAsync();
    } finally {
      setIsAttaching(false);
    }
  };

  const confirmRemove = (video: Take, videoName: string) => {
    Alert.alert(`Delete “${videoName}”?`, 'The video is deleted from this phone. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeTakeAsync(database, video).then(onChangedAsync) },
    ]);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Videos</Text>
      {videos.length > 0 && (
        <View style={styles.list}>
          {videos.map((video, videoIndex) => {
            const videoName = video.label ?? `Video ${videoIndex + 1}`;
            const isExpanded = expandedVideoId === video.id;
            return (
              <View key={video.id} style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => setExpandedVideoId(isExpanded ? null : video.id)}
                  style={({ pressed }) => [styles.rowHeader, pressed && styles.pressed]}
                >
                  <Text style={styles.marker}>{isExpanded ? '▾' : '▸'}</Text>
                  <Text style={styles.name} numberOfLines={1}>
                    {videoName}
                  </Text>
                  <Text style={styles.age}>{formatRelativeAge(video.createdAt, nowMs)}</Text>
                </Pressable>
                {isExpanded && (
                  <View style={styles.body}>
                    <VideoPlayer videoPath={video.audioPath} shouldAutoPlay />
                    <View style={styles.actions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => onAddToPlaylist({ fragmentId: fragment.id, takeId: video.id, name: videoName })}
                        hitSlop={8}
                      >
                        <Text style={styles.actionLabel}>Add to playlist</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" onPress={() => confirmRemove(video, videoName)} hitSlop={8}>
                        <Text style={styles.removeLabel}>Delete this video</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
      <AppButton
        label={isAttaching ? 'Adding…' : 'Add video'}
        onPress={addVideosAsync}
        isDisabled={isAttaching}
        accessibilityHint="Adds one or more videos from your phone to this idea"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, marginTop: SPACING.md },
  heading: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  row: { borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  rowHeader: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md, paddingVertical: SPACING.md - 2 },
  pressed: { opacity: 0.6 },
  marker: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 12 },
  name: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  age: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  body: { gap: SPACING.md, paddingBottom: SPACING.md },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  actionLabel: { color: COLORS.accent, fontSize: FONT_SIZE.caption },
  removeLabel: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
