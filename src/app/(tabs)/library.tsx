/**
 * app/(tabs)/library.tsx
 *
 * The Library: Sediment as a music player.
 * - Stations: Workbench, Last 3 days and Sink radio (the old Listen screen).
 * - Playlists: the user's own, as a grid of covers, plus "New playlist"
 *   (which opens the new playlist with its "Add songs" picker, listing every
 *   song and recording already in the app).
 * - Songs: every idea that has a title and a recording, A to Z, with Shuffle,
 *   shown SONGS_PER_PAGE at a time with page buttons under the list (Play and
 *   Shuffle still take every song).
 *   Untitled hums stay in the Sink; giving an idea a title adds it here.
 *   "Add audio files" brings in songs from the phone's storage (the same
 *   import as Settings: tags give the title, key and tempo).
 * Tapping anything starts the shared music player; the mini-player appears
 * above the tabs.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isSameRecording } from '@/engines/music-queue';
import { getPageCount, getPageItems, SONGS_PER_PAGE } from '@/engines/pagination';
import { useFocusData } from '@/hooks/use-focus-data';
import { useCurrentTrack, useMusicPlayer } from '@/hooks/use-music-player';
import { loadLibraryAsync, loadStationTracksAsync, STATIONS, type Station } from '@/services/music-library';
import { importAudioFilesAsync, type ImportResult } from '@/services/import-service';
import { createPlaylistAsync, PLAYLIST_NAME_MAX_LENGTH } from '@/services/playlist-service';
import { AppButton } from '@/ui/components/app-button';
import { CoverArt } from '@/ui/components/cover-art';
import { NamePrompt } from '@/ui/components/name-prompt';
import { SupportBadge } from '@/ui/components/support-badge';
import { TrackRow } from '@/ui/components/track-row';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** Station covers are seeded by name so each always looks the same. */
const STATION_COVER_SIZE = 148;

export default function LibraryScreen() {
  const database = useSQLiteContext();
  const player = useMusicPlayer();
  const { track: currentTrack } = useCurrentTrack();
  const { width: windowWidth } = useWindowDimensions();
  const loadAsync = useCallback(() => loadLibraryAsync(database), [database]);
  const { data: library, reloadAsync } = useFocusData(loadAsync);
  const [isNamingPlaylist, setIsNamingPlaylist] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [songPage, setSongPage] = useState(0);

  const gridCoverSize = (windowWidth - SPACING.lg * 2 - SPACING.md) / 2;

  const playStationAsync = async (station: Station) => {
    const tracks = await loadStationTracksAsync(database, station.source);
    if (tracks.length === 0) {
      Alert.alert(station.name, 'Nothing to play here yet.');
      return;
    }
    player.playTracks(tracks, 0, station.name);
  };

  const createPlaylist = async (name: string) => {
    const playlist = await createPlaylistAsync(database, name);
    await reloadAsync();
    router.push({ pathname: '/playlists/[playlistId]', params: { playlistId: playlist.id, addSongs: '1' } });
  };

  const addAudioFilesAsync = async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      const importResult = await importAudioFilesAsync(database);
      if (importResult) {
        await reloadAsync();
        Alert.alert('Added to your library', describeImport(importResult));
      }
    } catch (caughtError) {
      console.warn('[library] adding files failed:', caughtError);
      Alert.alert('Couldn’t add files', 'That didn’t work. Try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const songs = library?.songs ?? [];
  const playlists = library?.playlists ?? [];
  const pageCount = getPageCount(songs.length, SONGS_PER_PAGE);
  // getPageItems keeps the page inside the list if it shrank while a later page was open.
  const { pageItems: pageSongs, firstIndex: firstSongIndex } = getPageItems(songs, songPage, SONGS_PER_PAGE);
  const shownPage = firstSongIndex / SONGS_PER_PAGE;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={TYPE.screenTitle}>Library</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="New playlist" onPress={() => setIsNamingPlaylist(true)} hitSlop={12} style={styles.headerButton}>
            <Icon name="plus" size={26} />
          </Pressable>
        </View>
        <SupportBadge place="library" style={styles.badge} />

        <Text style={[TYPE.sectionTitle, styles.sectionTitle]}>Stations</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stationRow}>
          {STATIONS.map((station) => (
            <Pressable
              key={station.source}
              accessibilityRole="button"
              accessibilityLabel={`Play ${station.name}. ${station.description}`}
              onPress={() => void playStationAsync(station)}
              style={({ pressed }) => [styles.station, pressed && styles.pressed]}
            >
              <CoverArt seed={`station-${station.source}`} size={STATION_COVER_SIZE} label={station.name} radius={RADIUS.md} />
              <Text style={styles.stationDescription} numberOfLines={2}>
                {station.description}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={[TYPE.sectionTitle, styles.sectionTitle]}>Playlists</Text>
        <View style={styles.grid}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsNamingPlaylist(true)}
            style={({ pressed }) => [styles.gridItem, { width: gridCoverSize }, pressed && styles.pressed]}
          >
            <View style={[styles.newCover, { width: gridCoverSize, height: gridCoverSize }]}>
              <Icon name="plus" size={32} color={COLORS.textSecondary} />
            </View>
            <Text style={styles.gridTitle}>New playlist</Text>
            <Text style={styles.gridMeta}>Set lists, demos, EPs</Text>
          </Pressable>
          {playlists.map((playlist) => (
            <Pressable
              key={playlist.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/playlists/[playlistId]', params: { playlistId: playlist.id } })}
              style={({ pressed }) => [styles.gridItem, { width: gridCoverSize }, pressed && styles.pressed]}
            >
              <CoverArt seed={playlist.id} size={gridCoverSize} radius={RADIUS.md} />
              <Text style={styles.gridTitle} numberOfLines={1}>
                {playlist.name}
              </Text>
              <Text style={styles.gridMeta}>
                {playlist.itemCount} {playlist.itemCount === 1 ? 'item' : 'items'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.songsHeader}>
          <Text style={TYPE.sectionTitle}>Songs</Text>
          {songs.length > 0 && <Text style={styles.count}>{songs.length}</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add audio files from this phone"
            disabled={isImporting}
            onPress={() => void addAudioFilesAsync()}
            hitSlop={8}
            style={({ pressed }) => [styles.addFiles, (pressed || isImporting) && styles.pressed]}
          >
            <Icon name="plus" size={18} color={COLORS.accent} />
            <Text style={styles.addFilesText}>{isImporting ? 'Adding…' : 'Add audio files'}</Text>
          </Pressable>
        </View>
        {songs.length === 0 ? (
          <Text style={styles.emptyText}>
            Give an idea a title and it shows up here as a song, or add audio files from your phone. Untitled hums stay in the
            sink until they come back.
          </Text>
        ) : (
          <>
            <View style={styles.songActions}>
              <AppButton label="Play" icon="play" variant="primary" style={styles.flexButton} onPress={() => player.playTracks(songs, 0, 'Songs')} />
              <AppButton label="Shuffle" icon="shuffle" style={styles.flexButton} onPress={() => player.playTracks(songs, 0, 'Songs', { shuffle: true })} />
            </View>
            <View style={styles.songList}>
              {pageSongs.map((song, pageIndex) => (
                <TrackRow
                  key={song.trackId}
                  title={song.title}
                  subtitle={song.subtitle}
                  durationMs={song.durationMs}
                  coverSeed={song.fragmentId}
                  musicalKey={song.musicalKey}
                  tempoBpm={song.tempoBpm}
                  isCurrent={isSameRecording(currentTrack, song)}
                  onPress={() => player.playTracks(songs, firstSongIndex + pageIndex, 'Songs')}
                  onLongPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: song.fragmentId } })}
                />
              ))}
            </View>
            {pageCount > 1 && (
              <View style={styles.pager} accessibilityLabel={`Page ${shownPage + 1} of ${pageCount}`}>
                <PageButton label="Previous" icon="chevron-left" isDisabled={shownPage === 0} onPress={() => setSongPage(shownPage - 1)} />
                <Text style={styles.pageText}>
                  {firstSongIndex + 1}–{firstSongIndex + pageSongs.length} of {songs.length}
                </Text>
                <PageButton label="Next" icon="chevron-right" isDisabled={shownPage >= pageCount - 1} onPress={() => setSongPage(shownPage + 1)} isTrailing />
              </View>
            )}
            <Text style={styles.footnote}>Long-press a song to open its page.</Text>
          </>
        )}
      </ScrollView>

      <NamePrompt
        isVisible={isNamingPlaylist}
        title="New playlist"
        confirmLabel="Create"
        maxLength={PLAYLIST_NAME_MAX_LENGTH}
        onConfirm={(name) => void createPlaylist(name)}
        onClose={() => setIsNamingPlaylist(false)}
      />
    </SafeAreaView>
  );
}

/** "‹ Previous" / "Next ›" under the song list. */
function PageButton({
  label,
  icon,
  isDisabled,
  onPress,
  isTrailing = false,
}: {
  label: string;
  icon: 'chevron-left' | 'chevron-right';
  isDisabled: boolean;
  onPress: () => void;
  isTrailing?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} page`}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.pageButton, (pressed || isDisabled) && styles.pageButtonDim]}
    >
      {!isTrailing && <Icon name={icon} size={18} color={COLORS.textPrimary} />}
      <Text style={styles.pageButtonText}>{label}</Text>
      {isTrailing && <Icon name={icon} size={18} color={COLORS.textPrimary} />}
    </Pressable>
  );
}

/** "Added 3 songs." plus any files that failed and why. */
function describeImport(importResult: ImportResult): string {
  const lines = [importResult.importedCount === 1 ? 'Added 1 song.' : `Added ${importResult.importedCount} songs.`];
  if (importResult.failedFiles.length > 0) {
    lines.push('', 'Not added:');
    for (const failedFile of importResult.failedFiles) lines.push(`• ${failedFile.fileName}: ${failedFile.reason}`);
  }
  return lines.join('\n');
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { marginTop: SPACING.lg, marginBottom: SPACING.md },
  pressed: { opacity: 0.7 },
  stationRow: { gap: SPACING.md, paddingRight: SPACING.lg },
  station: { width: STATION_COVER_SIZE, gap: SPACING.sm },
  stationDescription: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, lineHeight: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  gridItem: { gap: 4, marginBottom: SPACING.sm },
  newCover: {
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600', marginTop: 4 },
  gridMeta: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  songsHeader: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.sm, marginTop: SPACING.lg, marginBottom: SPACING.md },
  count: { color: COLORS.textMuted, fontSize: FONT_SIZE.body },
  addFiles: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'center' },
  addFilesText: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '600' },
  songActions: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
  flexButton: { flex: 1 },
  songList: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border, paddingTop: SPACING.xs },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginTop: SPACING.md },
  badge: { marginTop: SPACING.xs },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.md },
  pageButton: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface },
  pageButtonDim: { opacity: 0.4 },
  pageButtonText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption + 1, fontWeight: '600' },
  pageText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, fontFamily: FONT_FAMILY.mono },
});
