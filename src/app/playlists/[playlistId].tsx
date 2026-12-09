/**
 * app/playlists/[playlistId].tsx
 *
 * One playlist, laid out like an album page: big cover, name, count and
 * length, Play and Shuffle, then the running order. Audio items play through
 * the shared music player (the mini-player takes over), and video items open
 * full screen. "Add songs" picks from everything already in the app (songs,
 * untitled recordings, takes and videos). "Edit" shows rename, reorder,
 * remove and delete.
 */

import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import { deletePlaylistAsync, deletePlaylistItemAsync, renamePlaylistAsync, setPlaylistOrderAsync } from '@/data/playlist-repository';
import { getTotalDurationMs, isSameRecording } from '@/engines/music-queue';
import { moveItemInOrder, type PlaylistEntry } from '@/engines/playlist-order';
import { useFocusData } from '@/hooks/use-focus-data';
import { useCurrentTrack, useMusicPlayer } from '@/hooks/use-music-player';
import { cleanPlaylistName, loadPlaylistAsync, PLAYLIST_NAME_MAX_LENGTH } from '@/services/playlist-service';
import { AddSongsSheet } from '@/ui/components/add-songs-sheet';
import { AppButton } from '@/ui/components/app-button';
import { CoverArt } from '@/ui/components/cover-art';
import { NamePrompt } from '@/ui/components/name-prompt';
import { TrackRow } from '@/ui/components/track-row';
import { VideoPlayer } from '@/ui/components/video-player';
import { Icon } from '@/ui/icons';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { COLORS, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

const COVER_SIZE = 220;

export default function PlaylistScreen() {
  const database = useSQLiteContext();
  const player = useMusicPlayer();
  const { track: currentTrack } = useCurrentTrack();
  // addSongs=1: just created from the Library, so the song picker opens straight away.
  const { playlistId, addSongs } = useLocalSearchParams<{ playlistId: string; addSongs?: string }>();
  const loadAsync = useCallback(() => loadPlaylistAsync(database, playlistId), [database, playlistId]);
  const { data, isLoading, reloadAsync } = useFocusData(loadAsync);

  const [isEditing, setIsEditing] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [openVideo, setOpenVideo] = useState<PlaylistEntry | null>(null);
  const [isAddingSongs, setIsAddingSongs] = useState(addSongs === '1');

  if (isLoading) return <View style={styles.screen} />;
  if (!data) {
    return (
      <View style={[styles.screen, styles.padded]}>
        <Text style={styles.emptyText}>This playlist has been deleted.</Text>
      </View>
    );
  }

  const { playlist, entries, tracks } = data;
  const contextLabel = `Playlist · ${playlist.name}`;
  const videoCount = entries.filter((entry) => entry.isVideo).length;
  const trackByFragmentId = new Map(tracks.map((track) => [track.fragmentId, track]));
  // Played from this playlist: mark that exact item (the same song can be in it twice).
  // Played from anywhere else: mark the entries with the same recording.
  const isPlayingFromHere = !!currentTrack && entries.some((entry) => entry.itemId === currentTrack.trackId);
  const isEntryCurrent = (entry: PlaylistEntry) =>
    !entry.isVideo &&
    (isPlayingFromHere ? currentTrack?.trackId === entry.itemId : isSameRecording(currentTrack, { fragmentId: entry.fragmentId, audioPath: entry.mediaPath }));
  const metaParts = [`${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`];
  if (videoCount > 0) metaParts.push(`${videoCount} ${videoCount === 1 ? 'video' : 'videos'}`);
  if (getTotalDurationMs(tracks) > 0) metaParts.push(formatDuration(getTotalDurationMs(tracks)));

  const playEntry = (entry: PlaylistEntry) => {
    if (entry.isVideo) {
      player.pause();
      setOpenVideo(entry);
      return;
    }
    player.playTracks(tracks, Math.max(0, tracks.findIndex((track) => track.trackId === entry.itemId)), contextLabel);
  };

  const moveAsync = async (itemId: string, direction: -1 | 1) => {
    await setPlaylistOrderAsync(
      database,
      moveItemInOrder(
        entries.map((entry) => entry.itemId),
        itemId,
        direction
      )
    );
    await reloadAsync();
  };

  const removeAsync = async (itemId: string) => {
    await deletePlaylistItemAsync(database, itemId);
    await reloadAsync();
  };

  const confirmDelete = () => {
    Alert.alert(`Delete “${playlist.name}”?`, 'Only the playlist is deleted. The songs and videos stay in their ideas.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deletePlaylistAsync(database, playlistId).then(() => router.back()) },
    ]);
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={() => setIsEditing((wasEditing) => !wasEditing)} hitSlop={10}>
              <Text style={styles.headerAction}>{isEditing ? 'Done' : 'Edit'}</Text>
            </Pressable>
          ),
        }}
      />
      <LockableScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <CoverArt seed={playlist.id} size={COVER_SIZE} radius={RADIUS.md} />
          <Text style={styles.name} numberOfLines={2}>
            {playlist.name}
          </Text>
          <Text style={styles.meta}>{metaParts.join(' · ')}</Text>
        </View>

        {isEditing ? (
          <View style={styles.actionRow}>
            <AppButton label="Rename" style={styles.flexButton} onPress={() => setIsRenaming(true)} />
            <AppButton label="Delete playlist" tintColor={COLORS.release} style={styles.flexButton} onPress={confirmDelete} />
          </View>
        ) : (
          tracks.length > 0 && (
            <View style={styles.actionRow}>
              <AppButton label="Play" icon="play" variant="primary" style={styles.flexButton} onPress={() => player.playTracks(tracks, 0, contextLabel)} />
              <AppButton label="Shuffle" icon="shuffle" style={styles.flexButton} onPress={() => player.playTracks(tracks, 0, contextLabel, { shuffle: true })} />
            </View>
          )
        )}

        {!isEditing && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsAddingSongs(true)}
            style={({ pressed }) => [styles.addSongs, pressed && styles.dimmed]}
          >
            <View style={styles.addSongsIcon}>
              <Icon name="plus" size={20} color={COLORS.accent} />
            </View>
            <Text style={styles.addSongsText}>Add songs</Text>
          </Pressable>
        )}

        {entries.length === 0 ? (
          <Text style={styles.emptyText}>Empty. Use “Add songs” to pick songs and recordings already in Sediment.</Text>
        ) : (
          <View>
            {entries.map((entry, entryIndex) => (
              <TrackRow
                key={entry.itemId}
                title={entry.title}
                subtitle={entry.detail}
                durationMs={entry.durationMs}
                coverSeed={entry.fragmentId}
                musicalKey={trackByFragmentId.get(entry.fragmentId)?.musicalKey}
                tempoBpm={trackByFragmentId.get(entry.fragmentId)?.tempoBpm}
                isVideo={entry.isVideo}
                isCurrent={isEntryCurrent(entry)}
                onPress={() => (isEditing ? undefined : playEntry(entry))}
                trailing={
                  isEditing ? (
                    <View style={styles.editControls}>
                      <EditButton label="Move up" icon="up" isDisabled={entryIndex === 0} onPress={() => void moveAsync(entry.itemId, -1)} />
                      <EditButton label="Move down" icon="down" isDisabled={entryIndex === entries.length - 1} onPress={() => void moveAsync(entry.itemId, 1)} />
                      <EditButton label="Remove" icon="remove" onPress={() => void removeAsync(entry.itemId)} />
                    </View>
                  ) : undefined
                }
              />
            ))}
          </View>
        )}
      </LockableScrollView>

      <NamePrompt
        isVisible={isRenaming}
        title="Rename playlist"
        initialName={playlist.name}
        confirmLabel="Save"
        maxLength={PLAYLIST_NAME_MAX_LENGTH}
        onConfirm={(name) => void renamePlaylistAsync(database, playlistId, cleanPlaylistName(name)).then(reloadAsync)}
        onClose={() => setIsRenaming(false)}
      />

      <AddSongsSheet
        isVisible={isAddingSongs}
        playlistId={playlistId}
        playlistName={playlist.name}
        onClose={() => setIsAddingSongs(false)}
        onAdded={() => void reloadAsync()}
      />

      <Modal visible={openVideo !== null} animationType="slide" onRequestClose={() => setOpenVideo(null)}>
        <SafeAreaView style={styles.videoScreen}>
          <View style={styles.videoTopBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close video" onPress={() => setOpenVideo(null)} hitSlop={12}>
              <Icon name="close" size={26} />
            </Pressable>
            <Text style={styles.videoTitle} numberOfLines={1}>
              {openVideo ? (openVideo.detail ? `${openVideo.title} · ${openVideo.detail}` : openVideo.title) : ''}
            </Text>
          </View>
          <View style={styles.videoBody}>{openVideo && <VideoPlayer key={openVideo.itemId} videoPath={openVideo.mediaPath} shouldAutoPlay />}</View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

/** Small square edit control: up, down or remove, drawn with Views. */
function EditButton({ label, icon, onPress, isDisabled = false }: { label: string; icon: 'up' | 'down' | 'remove'; onPress: () => void; isDisabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.editButton, (pressed || isDisabled) && styles.dimmed]}
    >
      {icon === 'remove' ? (
        <View style={styles.removeBar} />
      ) : (
        <View style={[styles.chevron, icon === 'down' && styles.chevronDown]} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  padded: { padding: SPACING.lg },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  headerAction: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  hero: { alignItems: 'center', gap: SPACING.xs, paddingTop: SPACING.sm },
  name: { ...TYPE.screenTitle, fontSize: 28, textAlign: 'center', marginTop: SPACING.md },
  meta: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  addSongs: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xs },
  addSongsIcon: { width: 44, height: 44, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  addSongsText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  editControls: { flexDirection: 'row', gap: SPACING.xs },
  editButton: { width: 36, height: 36, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.35 },
  chevron: { width: 10, height: 10, borderLeftWidth: 2, borderTopWidth: 2, borderColor: COLORS.textPrimary, transform: [{ translateY: 2 }, { rotate: '45deg' }] },
  chevronDown: { transform: [{ translateY: -2 }, { rotate: '225deg' }] },
  removeBar: { width: 14, height: 2, borderRadius: 1, backgroundColor: COLORS.release },
  videoScreen: { flex: 1, backgroundColor: '#000' },
  videoTopBar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md },
  videoTitle: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  videoBody: { flex: 1, justifyContent: 'center' },
});
