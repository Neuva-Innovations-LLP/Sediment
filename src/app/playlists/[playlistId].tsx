/**
 * app/playlists/[playlistId].tsx
 *
 * One playlist: a player for the current item (audio or video) with previous,
 * next and loop, then the running order. Tap a row to play it. "Edit" shows
 * rename, reorder, remove and delete.
 *
 * Items play one after another: an audio item reports its end, a video item
 * reports playToEnd, and the screen moves to the next. Audio keeps going with
 * the screen off; video pauses when the app is in the background.
 */

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { deletePlaylistAsync, deletePlaylistItemAsync, renamePlaylistAsync, setPlaylistOrderAsync } from '@/data/playlist-repository';
import { getNextEntryIndex, moveItemInOrder, type PlaylistEntry } from '@/engines/playlist-order';
import { useFocusData } from '@/hooks/use-focus-data';
import { cleanPlaylistName, loadPlaylistAsync, PLAYLIST_NAME_MAX_LENGTH } from '@/services/playlist-service';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { VideoPlayer } from '@/ui/components/video-player';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

/** "Title · Take name", or just the title for a main recording. */
function getEntryName(entry: PlaylistEntry): string {
  return entry.detail ? `${entry.title} · ${entry.detail}` : entry.title;
}

export default function PlaylistScreen() {
  const database = useSQLiteContext();
  const { playlistId } = useLocalSearchParams<{ playlistId: string }>();
  const loadAsync = useCallback(() => loadPlaylistAsync(database, playlistId), [database, playlistId]);
  const { data, isLoading, reloadAsync } = useFocusData(loadAsync);

  const [currentItemId, setCurrentItemId] = useState<string | null>(null);
  const [isLooping, setIsLooping] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState<string | null>(null);
  // Bumped on every start so the same item can play again (a one-item loop).
  const [playCount, setPlayCount] = useState(0);

  const entries = useMemo(() => data?.entries ?? [], [data]);
  const currentIndex = entries.findIndex((entry) => entry.itemId === currentItemId);
  const currentEntry = currentIndex >= 0 ? entries[currentIndex] : null;

  // Stable so the audio player's end effect doesn't re-fire on every render.
  const playNext = useCallback(() => {
    const nextIndex = getNextEntryIndex(currentIndex, entries.length, isLooping);
    setCurrentItemId(nextIndex === null ? null : entries[nextIndex].itemId);
    setPlayCount((count) => count + 1);
  }, [currentIndex, entries, isLooping]);

  const playItem = (itemId: string) => {
    setCurrentItemId(itemId);
    setPlayCount((count) => count + 1);
  };

  if (isLoading) return <View style={styles.screen} />;
  if (!data) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.emptyText}>This playlist has been deleted.</Text>
      </View>
    );
  }

  const playPrevious = () => {
    if (currentIndex > 0) playItem(entries[currentIndex - 1].itemId);
  };

  const finishEditingAsync = async () => {
    if (draftName !== null) await renamePlaylistAsync(database, playlistId, cleanPlaylistName(draftName));
    setDraftName(null);
    setIsEditing(false);
    await reloadAsync();
  };

  const moveAsync = async (itemId: string, direction: -1 | 1) => {
    const orderedIds = moveItemInOrder(
      entries.map((entry) => entry.itemId),
      itemId,
      direction
    );
    await setPlaylistOrderAsync(database, orderedIds);
    await reloadAsync();
  };

  const removeAsync = async (itemId: string) => {
    if (itemId === currentItemId) setCurrentItemId(null);
    await deletePlaylistItemAsync(database, itemId);
    await reloadAsync();
  };

  const confirmDeletePlaylist = () => {
    Alert.alert(`Delete “${data.playlist.name}”?`, 'Only the playlist is deleted. The recordings and videos stay in their ideas.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void deletePlaylistAsync(database, playlistId).then(() => router.back()),
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: data.playlist.name,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              onPress={() => (isEditing ? void finishEditingAsync() : setIsEditing(true))}
              hitSlop={10}
            >
              <Text style={styles.headerAction}>{isEditing ? 'Done' : 'Edit'}</Text>
            </Pressable>
          ),
        }}
      />

      {currentEntry && !isEditing && (
        <View style={styles.playerPanel}>
          <Text style={styles.nowPlaying} numberOfLines={1}>
            {getEntryName(currentEntry)}
          </Text>
          {currentEntry.isVideo ? (
            <VideoPlayer key={`${currentEntry.itemId}-${playCount}`} videoPath={currentEntry.mediaPath} shouldAutoPlay onEnded={playNext} />
          ) : (
            <AudioPlayerBar
              key={`${currentEntry.itemId}-${playCount}`}
              audioPath={currentEntry.mediaPath}
              knownDurationMs={currentEntry.durationMs}
              lockScreenTitle={getEntryName(currentEntry)}
              shouldAutoPlay
              onEnded={playNext}
            />
          )}
          <View style={styles.transportRow}>
            <SmallButton label="Previous" onPress={playPrevious} isDisabled={currentIndex <= 0} />
            <SmallButton label="Next" onPress={playNext} isDisabled={currentIndex >= entries.length - 1 && !isLooping} />
            <SmallButton label="Loop" onPress={() => setIsLooping((wasLooping) => !wasLooping)} isActive={isLooping} />
          </View>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isEditing && (
          <TextInput
            style={styles.nameInput}
            value={draftName ?? data.playlist.name}
            onChangeText={setDraftName}
            maxLength={PLAYLIST_NAME_MAX_LENGTH}
            accessibilityLabel="Playlist name"
          />
        )}

        {entries.length === 0 ? (
          <Text style={styles.emptyText}>
            Empty. Open an idea and use “Add to playlist” under a recording or video.
          </Text>
        ) : (
          <>
            {!currentEntry && !isEditing && (
              <AppButton label="Play" variant="primary" onPress={() => playItem(entries[0].itemId)} />
            )}
            <View style={styles.list}>
              {entries.map((entry, entryIndex) => {
                const isCurrent = entry.itemId === currentItemId;
                return (
                  <View key={entry.itemId} style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isEditing}
                      onPress={() => playItem(entry.itemId)}
                      style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                    >
                      <Text style={[styles.rowIndex, isCurrent && styles.rowIndexCurrent]}>{String(entryIndex + 1).padStart(2, '0')}</Text>
                      <View style={styles.rowText}>
                        <Text style={[styles.rowTitle, isCurrent && styles.rowTitleCurrent]} numberOfLines={1}>
                          {entry.title}
                        </Text>
                        {entry.detail && (
                          <Text style={styles.rowDetail} numberOfLines={1}>
                            {entry.detail}
                          </Text>
                        )}
                      </View>
                      <Text style={styles.rowMeta}>
                        {entry.isVideo ? 'video' : entry.durationMs !== null ? formatDuration(entry.durationMs) : ''}
                      </Text>
                    </Pressable>
                    {isEditing && (
                      <View style={styles.editControls}>
                        <SmallButton label="Up" onPress={() => void moveAsync(entry.itemId, -1)} isDisabled={entryIndex === 0} />
                        <SmallButton
                          label="Down"
                          onPress={() => void moveAsync(entry.itemId, 1)}
                          isDisabled={entryIndex === entries.length - 1}
                        />
                        <SmallButton label="Remove" onPress={() => void removeAsync(entry.itemId)} tintColor={COLORS.release} />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {isEditing && (
          <Pressable accessibilityRole="button" onPress={confirmDeletePlaylist} hitSlop={8} style={styles.deleteLink}>
            <Text style={styles.deleteLabel}>Delete playlist</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

/** Compact outlined button for transport and edit controls. */
function SmallButton({
  label,
  onPress,
  isDisabled = false,
  isActive = false,
  tintColor,
}: {
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  isActive?: boolean;
  tintColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, selected: isActive }}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.smallButton,
        isActive && styles.smallButtonActive,
        pressed && styles.pressed,
        isDisabled && styles.disabled,
      ]}
    >
      <Text style={[styles.smallButtonLabel, isActive && styles.smallButtonLabelActive, tintColor ? { color: tintColor } : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  headerAction: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '600' },
  playerPanel: {
    padding: SPACING.lg,
    gap: SPACING.md,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  nowPlaying: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  transportRow: { flexDirection: 'row', gap: SPACING.sm },
  nameInput: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge,
  },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  row: { borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border, paddingVertical: SPACING.sm, gap: SPACING.sm },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.35 },
  rowIndex: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 20 },
  rowIndexCurrent: { color: COLORS.accent },
  rowText: { flex: 1 },
  rowTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  rowTitleCurrent: { color: COLORS.accent, fontWeight: '600' },
  rowDetail: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  rowMeta: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  editControls: { flexDirection: 'row', gap: SPACING.sm, paddingLeft: 20 + SPACING.md },
  smallButton: {
    paddingVertical: 6,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  smallButtonActive: { borderColor: COLORS.accent, backgroundColor: COLORS.surfaceRaised },
  smallButtonLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  smallButtonLabelActive: { color: COLORS.accent },
  deleteLink: { marginTop: SPACING.md },
  deleteLabel: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
