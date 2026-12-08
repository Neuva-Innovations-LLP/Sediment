/**
 * ui/components/add-to-playlist-sheet.tsx
 *
 * Bottom sheet for adding a recording or video to a playlist: pick one of the
 * user's playlists, or name a new one. Opened from the idea screen.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPlaylistSummariesAsync, type PlaylistSummary } from '@/data/playlist-repository';
import { addToPlaylistAsync, createPlaylistAsync, PLAYLIST_NAME_MAX_LENGTH } from '@/services/playlist-service';
import { AppButton } from '@/ui/components/app-button';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** What is being added: an idea's main recording (takeId null) or one take/video. */
export interface PlaylistTarget {
  fragmentId: string;
  takeId: string | null;
  /** Shown at the top of the sheet. */
  name: string;
}

interface AddToPlaylistSheetProps {
  target: PlaylistTarget | null;
  onClose: () => void;
  /** Called with the playlist's name after adding. */
  onAdded: (playlistName: string) => void;
}

/** The sheet. Visible while `target` is set. */
export function AddToPlaylistSheet({ target, onClose, onAdded }: AddToPlaylistSheetProps) {
  return (
    <Modal visible={target !== null} transparent animationType="slide" onRequestClose={onClose}>
      {target && <SheetContent target={target} onClose={onClose} onAdded={onAdded} />}
    </Modal>
  );
}

function SheetContent({ target, onClose, onAdded }: { target: PlaylistTarget; onClose: () => void; onAdded: (name: string) => void }) {
  const database = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [newName, setNewName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void getPlaylistSummariesAsync(database).then((loadedPlaylists) => {
      if (isCurrent) setPlaylists(loadedPlaylists);
    });
    return () => {
      isCurrent = false;
    };
  }, [database]);

  const addAsync = async (playlistId: string, playlistName: string) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await addToPlaylistAsync(database, playlistId, target.fragmentId, target.takeId);
      onAdded(playlistName);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const createAndAddAsync = async () => {
    if (isSaving || !newName.trim()) return;
    const playlist = await createPlaylistAsync(database, newName);
    await addAsync(playlist.id, playlist.name);
  };

  return (
    <KeyboardAvoider style={styles.backdrop}>
      <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
        <Text style={styles.title}>Add to playlist</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {target.name}
        </Text>

        {playlists && playlists.length > 0 && (
          <ScrollView style={styles.list}>
            {playlists.map((playlist) => (
              <Pressable
                key={playlist.id}
                accessibilityRole="button"
                onPress={() => void addAsync(playlist.id, playlist.name)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={styles.rowName} numberOfLines={1}>
                  {playlist.name}
                </Text>
                <Text style={styles.rowCount}>{playlist.itemCount}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        <View style={styles.newRow}>
          <TextInput
            style={styles.input}
            value={newName}
            onChangeText={setNewName}
            placeholder="New playlist name"
            placeholderTextColor={COLORS.textMuted}
            maxLength={PLAYLIST_NAME_MAX_LENGTH}
            returnKeyType="done"
            onSubmitEditing={() => void createAndAddAsync()}
            accessibilityLabel="New playlist name"
          />
          <AppButton label="Create" onPress={createAndAddAsync} isDisabled={!newName.trim() || isSaving} />
        </View>
      </View>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    maxHeight: '80%',
  },
  title: { ...TYPE.sectionTitle },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border, marginTop: SPACING.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md - 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  pressed: { opacity: 0.6 },
  rowName: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  rowCount: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  newRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center', marginTop: SPACING.sm },
  input: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
  },
});
