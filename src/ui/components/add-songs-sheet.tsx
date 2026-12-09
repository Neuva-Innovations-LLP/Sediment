/**
 * ui/components/add-songs-sheet.tsx
 *
 * "Add songs" in a playlist: every song, untitled recording, take and video
 * already in Sediment, with a search box. Tap rows to tick them, then "Add"
 * puts them at the end of the playlist in the order they were ticked.
 * Opened from the playlist page.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import type { AddableRecording } from '@/engines/playlist-order';
import { addManyToPlaylistAsync, loadAddableRecordingsAsync } from '@/services/playlist-service';
import { AppButton } from '@/ui/components/app-button';
import { CoverArt } from '@/ui/components/cover-art';
import { Icon } from '@/ui/icons';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

interface AddSongsSheetProps {
  isVisible: boolean;
  playlistId: string;
  playlistName: string;
  onClose: () => void;
  /** Called with how many were added. */
  onAdded: (addedCount: number) => void;
}

/** Which recordings the list shows. */
type ListFilter = 'all' | 'songs' | 'recordings';

const FILTER_NAMES: Record<ListFilter, string> = { all: 'All', songs: 'Songs', recordings: 'Other recordings' };

/** The sheet. Its content mounts only while visible, so it loads fresh each time. */
export function AddSongsSheet({ isVisible, playlistId, playlistName, onClose, onAdded }: AddSongsSheetProps) {
  return (
    <Modal visible={isVisible} transparent animationType="slide" onRequestClose={onClose}>
      {isVisible && <SheetContent playlistId={playlistId} playlistName={playlistName} onClose={onClose} onAdded={onAdded} />}
    </Modal>
  );
}

function SheetContent({ playlistId, playlistName, onClose, onAdded }: Omit<AddSongsSheetProps, 'isVisible'>) {
  const database = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [recordings, setRecordings] = useState<AddableRecording[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  /** Ticked keys, in the order they were ticked. */
  const [pickedKeys, setPickedKeys] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void loadAddableRecordingsAsync(database).then((loaded) => {
      if (isCurrent) setRecordings(loaded);
    });
    return () => {
      isCurrent = false;
    };
  }, [database]);

  const normalizedQuery = query.trim().toLowerCase();
  const shown = (recordings ?? []).filter((recording) => {
    if (filter === 'songs' && !recording.isSong) return false;
    if (filter === 'recordings' && recording.isSong) return false;
    if (!normalizedQuery) return true;
    return `${recording.title} ${recording.detail ?? ''}`.toLowerCase().includes(normalizedQuery);
  });

  const togglePicked = (key: string) =>
    setPickedKeys((current) => (current.includes(key) ? current.filter((pickedKey) => pickedKey !== key) : [...current, key]));

  const addAsync = async () => {
    if (isSaving || pickedKeys.length === 0 || !recordings) return;
    setIsSaving(true);
    try {
      const recordingsByKey = new Map(recordings.map((recording) => [recording.key, recording]));
      const picked = pickedKeys.map((key) => recordingsByKey.get(key)).filter((recording): recording is AddableRecording => recording !== undefined);
      await addManyToPlaylistAsync(database, playlistId, picked);
      onAdded(picked.length);
      onClose();
    } catch (caughtError) {
      console.warn('[add-songs] adding failed:', caughtError);
      setIsSaving(false);
    }
  };

  return (
    <KeyboardAvoider style={styles.backdrop}>
      <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Add songs</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              To {playlistName}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <Icon name="close" size={24} />
          </Pressable>
        </View>

        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs and recordings"
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="search"
          accessibilityLabel="Search songs and recordings"
        />
        <View style={styles.filters} accessibilityRole="radiogroup">
          {(Object.keys(FILTER_NAMES) as ListFilter[]).map((filterId) => (
            <Pressable
              key={filterId}
              accessibilityRole="radio"
              accessibilityState={{ checked: filter === filterId }}
              onPress={() => setFilter(filterId)}
              style={[styles.filterChip, filter === filterId && styles.filterChipActive]}
            >
              <Text style={[styles.filterText, filter === filterId && styles.filterTextActive]}>{FILTER_NAMES[filterId]}</Text>
            </Pressable>
          ))}
        </View>

        {recordings === null ? (
          <View style={styles.list} />
        ) : shown.length === 0 ? (
          <Text style={styles.emptyText}>{recordings.length === 0 ? 'Nothing recorded yet. Record or import something first.' : 'Nothing matches.'}</Text>
        ) : (
          <FlatList
            style={styles.list}
            data={shown}
            keyExtractor={(recording) => recording.key}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={14}
            renderItem={({ item: recording }) => (
              <AddableRow recording={recording} isPicked={pickedKeys.includes(recording.key)} onPress={() => togglePicked(recording.key)} />
            )}
          />
        )}

        <AppButton
          label={isSaving ? 'Adding…' : pickedKeys.length === 0 ? 'Choose songs to add' : `Add ${pickedKeys.length} to playlist`}
          variant="primary"
          isDisabled={pickedKeys.length === 0 || isSaving}
          onPress={() => void addAsync()}
        />
      </View>
    </KeyboardAvoider>
  );
}

/** One row: cover, title, take name or key/length, and a tick circle. */
function AddableRow({ recording, isPicked, onPress }: { recording: AddableRecording; isPicked: boolean; onPress: () => void }) {
  const meta = [recording.detail, recording.durationMs !== null ? formatDuration(recording.durationMs) : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isPicked }}
      accessibilityLabel={recording.detail ? `${recording.title}, ${recording.detail}` : recording.title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <CoverArt seed={recording.fragmentId} musicalKey={recording.musicalKey} tempoBpm={recording.tempoBpm} size={40} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {recording.title}
        </Text>
        {meta !== '' && (
          <Text style={styles.rowMeta} numberOfLines={1}>
            {recording.isVideo ? '▶ ' : ''}
            {meta}
          </Text>
        )}
      </View>
      <View style={[styles.tick, isPicked && styles.tickOn]}>{isPicked && <View style={styles.tickMark} />}</View>
    </Pressable>
  );
}

const TICK_SIZE = 24;

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    height: '85%',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  headerText: { flex: 1, gap: 2 },
  title: { ...TYPE.sectionTitle },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  search: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
    marginTop: SPACING.xs,
  },
  filters: { flexDirection: 'row', gap: SPACING.xs },
  filterChip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.pill, backgroundColor: COLORS.background },
  filterChipActive: { backgroundColor: COLORS.accent },
  filterText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontWeight: '600' },
  filterTextActive: { color: COLORS.onAccent },
  list: { flex: 1, borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  emptyText: { flex: 1, color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21, paddingTop: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm, borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  rowMeta: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  tick: {
    width: TICK_SIZE,
    height: TICK_SIZE,
    borderRadius: TICK_SIZE / 2,
    borderWidth: 2,
    borderColor: COLORS.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  // A tick drawn from two borders of a rotated box.
  tickMark: { width: 6, height: 11, borderRightWidth: 2, borderBottomWidth: 2, borderColor: COLORS.onAccent, transform: [{ translateY: -1 }, { rotate: '45deg' }] },
});
