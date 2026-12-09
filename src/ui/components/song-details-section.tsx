/**
 * ui/components/song-details-section.tsx
 *
 * "Song details" on the idea page: artist, album artist, album, year, genre,
 * composer and comment. Each value is the one stored on the idea, or else
 * what the recording file's tags say (marked "from the file"). The Edit
 * sheet changes any of them, the title too; saving stores them on the idea
 * and writes them into the recording file's tags (MP3, M4A, FLAC, WAV), so
 * other apps see the same details. The line under the rows says how the last
 * save went.
 *
 * Also shows the file's format line, and offers a key or tempo from the tags
 * when the idea has none.
 */

import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatMusicalDetails } from '@/core/musical-details';
import { canWriteTags } from '@/engines/audio-tag-writer';
import { describeAudioFormat } from '@/engines/audio-tags';
import type { AudioMetadata } from '@/services/audio-metadata';
import { COMMENT_MAX_LENGTH, type SongDetails } from '@/services/fragment-service';
import { AppButton } from '@/ui/components/app-button';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SMALL_TEXT_BOX_MAX_HEIGHT, SPACING, TYPE } from '@/ui/theme';

/** One editable detail and the file tag it falls back to. */
interface DetailField {
  label: string;
  field: keyof SongDetails;
  tag: keyof AudioMetadata;
  placeholder: string;
  isMultiline?: boolean;
}

/** Fields shown in the section, in display order. The title is shown at the top of the page instead. */
const DETAIL_FIELDS: DetailField[] = [
  { label: 'Artist', field: 'artist', tag: 'artist', placeholder: 'Who performs it' },
  { label: 'Album artist', field: 'albumArtist', tag: 'albumArtist', placeholder: 'If different from the artist' },
  { label: 'Album', field: 'album', tag: 'album', placeholder: 'Album, EP or project' },
  { label: 'Year', field: 'releaseYear', tag: 'year', placeholder: 'e.g. 2026' },
  { label: 'Genre', field: 'genre', tag: 'genre', placeholder: 'e.g. Folk' },
  { label: 'Composer', field: 'composer', tag: 'composer', placeholder: 'Who wrote it' },
  { label: 'Comment', field: 'comment', tag: 'comment', placeholder: 'Anything else: where, who played, gear', isMultiline: true },
];

/** Fields in the edit sheet: the title first, then the rest. */
const SHEET_FIELDS: DetailField[] = [{ label: 'Title', field: 'title', tag: 'title', placeholder: 'Song title' }, ...DETAIL_FIELDS];

/** A value shown in the section: stored on the idea, read from the file, or neither. */
function getShownValue(songDetails: SongDetails, metadata: AudioMetadata | null, detail: DetailField) {
  const stored = songDetails[detail.field];
  if (stored) return { text: stored, isFromFile: false };
  const tagged = metadata?.[detail.tag];
  return typeof tagged === 'string' && tagged ? { text: tagged, isFromFile: true } : null;
}

interface SongDetailsSectionProps {
  songDetails: SongDetails;
  metadata: AudioMetadata | null;
  musicalKey: string | null;
  tempoBpm: number | null;
  /** How the last save went with the file ("Written into the audio file."), or null. */
  fileNote: string | null;
  onSaveSongDetails: (songDetails: SongDetails) => void;
  onUseMusicalDetails: (musicalKey: string | null, tempoBpm: number | null) => void;
}

/** The section with its edit sheet. */
export function SongDetailsSection({ songDetails, metadata, musicalKey, tempoBpm, fileNote, onSaveSongDetails, onUseMusicalDetails }: SongDetailsSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const rows = DETAIL_FIELDS.map((detail) => ({ ...detail, value: getShownValue(songDetails, metadata, detail) })).filter((row) => row.value !== null);
  const keyToOffer = !musicalKey && metadata?.musicalKey ? metadata.musicalKey : null;
  const tempoToOffer = tempoBpm === null && metadata?.tempoBpm ? metadata.tempoBpm : null;
  const isFileWritable = metadata !== null && canWriteTags(metadata.container);

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={TYPE.label}>Song details</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit song details" onPress={() => setIsEditing(true)} hitSlop={10}>
          <Text style={styles.editLink}>Edit</Text>
        </Pressable>
      </View>
      {rows.length === 0 && <Text style={styles.empty}>Add the artist, album, composer or a comment.</Text>}
      {rows.map((row) => (
        <View key={row.field} style={styles.row}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          <Text style={styles.rowValue} numberOfLines={row.isMultiline ? 6 : 2} selectable>
            {row.value?.text}
            {row.value?.isFromFile && <Text style={styles.fromFile}>  from the file</Text>}
          </Text>
        </View>
      ))}
      {metadata && metadata.container !== 'unknown' && <Text style={styles.format}>{describeAudioFormat(metadata, metadata.fileSizeBytes)}</Text>}
      {fileNote && <Text style={styles.fileNote}>{fileNote}</Text>}
      {(keyToOffer !== null || tempoToOffer !== null) && (
        <AppButton
          label={`Use ${formatMusicalDetails(keyToOffer, tempoToOffer)} from the file`}
          onPress={() => onUseMusicalDetails(keyToOffer ?? musicalKey, tempoToOffer ?? tempoBpm)}
        />
      )}

      <Modal visible={isEditing} transparent animationType="slide" onRequestClose={() => setIsEditing(false)}>
        {isEditing && (
          <EditSheet
            initialDetails={Object.fromEntries(SHEET_FIELDS.map((detail) => [detail.field, getShownValue(songDetails, metadata, detail)?.text ?? null])) as SongDetails}
            note={
              isFileWritable
                ? 'Saved in Sediment and written into the audio file, so other apps show the same details.'
                : 'Saved in Sediment. This kind of file can’t hold them, so the file isn’t changed.'
            }
            onClose={() => setIsEditing(false)}
            onSave={onSaveSongDetails}
          />
        )}
      </Modal>
    </View>
  );
}

interface EditSheetProps {
  initialDetails: SongDetails;
  note: string;
  onClose: () => void;
  onSave: (songDetails: SongDetails) => void;
}

/** Bottom sheet with one text field per detail. Starts from what's shown, including values from the file. */
function EditSheet({ initialDetails, note, onClose, onSave }: EditSheetProps) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<SongDetails>(initialDetails);
  const save = () => {
    onSave(draft);
    onClose();
  };
  return (
    <KeyboardAvoider style={styles.backdrop}>
      <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
        <Text style={TYPE.sectionTitle}>Song details</Text>
        <ScrollView contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
          {SHEET_FIELDS.map((detail) => (
            <View key={detail.field} style={styles.field}>
              <Text style={styles.fieldLabel}>{detail.label}</Text>
              <TextInput
                style={[styles.input, detail.isMultiline && styles.multilineInput]}
                value={draft[detail.field] ?? ''}
                onChangeText={(text) => setDraft((current) => ({ ...current, [detail.field]: text }))}
                placeholder={detail.placeholder}
                placeholderTextColor={COLORS.textMuted}
                maxLength={detail.isMultiline ? COMMENT_MAX_LENGTH : 200}
                multiline={detail.isMultiline}
                accessibilityLabel={detail.label}
                keyboardType={detail.field === 'releaseYear' ? 'numbers-and-punctuation' : 'default'}
              />
            </View>
          ))}
          <Text style={styles.note}>{note} Lyrics, key and tempo are written too, when you leave the page.</Text>
        </ScrollView>
        <View style={styles.sheetButtons}>
          <AppButton label="Cancel" variant="ghost" onPress={onClose} style={styles.flexButton} />
          <AppButton label="Save" variant="primary" onPress={save} style={styles.flexButton} />
        </View>
      </View>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: HAIRLINE_WIDTH, borderColor: COLORS.border },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editLink: { color: COLORS.accent, fontSize: FONT_SIZE.caption + 1, fontWeight: '600' },
  empty: { color: COLORS.textMuted, fontSize: FONT_SIZE.body },
  row: { flexDirection: 'row', gap: SPACING.md },
  rowLabel: { width: 96, color: COLORS.textMuted, fontSize: FONT_SIZE.caption, paddingTop: 2 },
  rowValue: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  fromFile: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  format: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  fileNote: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    maxHeight: '90%',
    padding: SPACING.lg,
    gap: SPACING.md,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
  },
  fields: { gap: SPACING.md },
  field: { gap: SPACING.xs },
  fieldLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  input: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
  },
  multilineInput: { minHeight: 88, maxHeight: SMALL_TEXT_BOX_MAX_HEIGHT, textAlignVertical: 'top' },
  note: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, lineHeight: 17 },
  sheetButtons: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
