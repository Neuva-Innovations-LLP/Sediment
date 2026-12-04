/**
 * app/playlists.tsx
 *
 * The user's playlists: running orders that mix recordings, takes and videos
 * from any idea (a set list, a demo order). Create one here, or from an
 * idea's page with "Add to playlist".
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getPlaylistSummariesAsync } from '@/data/playlist-repository';
import { useFocusData } from '@/hooks/use-focus-data';
import { createPlaylistAsync, PLAYLIST_NAME_MAX_LENGTH } from '@/services/playlist-service';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

export default function PlaylistsScreen() {
  const database = useSQLiteContext();
  const loadAsync = useCallback(() => getPlaylistSummariesAsync(database), [database]);
  const { data: playlists, reloadAsync } = useFocusData(loadAsync);
  const [newName, setNewName] = useState('');

  const createAsync = async () => {
    if (!newName.trim()) return;
    const playlist = await createPlaylistAsync(database, newName);
    setNewName('');
    await reloadAsync();
    router.push({ pathname: '/playlists/[playlistId]', params: { playlistId: playlist.id } });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.newRow}>
        <TextInput
          style={styles.input}
          value={newName}
          onChangeText={setNewName}
          placeholder="New playlist name"
          placeholderTextColor={COLORS.textMuted}
          maxLength={PLAYLIST_NAME_MAX_LENGTH}
          returnKeyType="done"
          onSubmitEditing={() => void createAsync()}
          accessibilityLabel="New playlist name"
        />
        <AppButton label="Create" onPress={createAsync} isDisabled={!newName.trim()} />
      </View>

      {playlists && playlists.length === 0 && (
        <Text style={styles.emptyText}>
          No playlists yet. Make one here, then add songs, takes and videos from an idea’s page.
        </Text>
      )}

      {playlists && playlists.length > 0 && (
        <View style={styles.list}>
          {playlists.map((playlist) => (
            <Pressable
              key={playlist.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/playlists/[playlistId]', params: { playlistId: playlist.id } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={styles.rowName} numberOfLines={1}>
                {playlist.name}
              </Text>
              <Text style={styles.rowCount}>
                {playlist.itemCount} {playlist.itemCount === 1 ? 'item' : 'items'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.lg },
  newRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  input: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
  },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  pressed: { opacity: 0.6 },
  rowName: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge },
  rowCount: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
});
