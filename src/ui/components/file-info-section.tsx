/**
 * ui/components/file-info-section.tsx
 *
 * "From the file": what the recording's own tags say (artist, album, year,
 * genre, composer, comment) and the format line. Shown only when the file
 * carries something beyond the format, so a plain phone recording stays quiet.
 * If the tags state a key or tempo the idea doesn't have yet, offers to use them.
 */

import { StyleSheet, Text, View } from 'react-native';

import { formatMusicalDetails } from '@/core/musical-details';
import { describeAudioFormat } from '@/engines/audio-tags';
import type { AudioMetadata } from '@/services/audio-metadata';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

interface FileInfoSectionProps {
  metadata: AudioMetadata | null;
  /** The idea's own key and tempo, to decide whether the file's are worth offering. */
  musicalKey: string | null;
  tempoBpm: number | null;
  onUseMusicalDetails: (musicalKey: string | null, tempoBpm: number | null) => void;
}

/** Tag rows in display order. */
const TAG_ROWS: { label: string; field: keyof Pick<AudioMetadata, 'artist' | 'albumArtist' | 'album' | 'year' | 'genre' | 'composer' | 'comment'> }[] = [
  { label: 'Artist', field: 'artist' },
  { label: 'Album artist', field: 'albumArtist' },
  { label: 'Album', field: 'album' },
  { label: 'Year', field: 'year' },
  { label: 'Genre', field: 'genre' },
  { label: 'Composer', field: 'composer' },
  { label: 'Comment', field: 'comment' },
];

/** The section, or nothing for files without tags. */
export function FileInfoSection({ metadata, musicalKey, tempoBpm, onUseMusicalDetails }: FileInfoSectionProps) {
  if (!metadata) return null;
  const rows = TAG_ROWS.filter((row) => metadata[row.field] && !(row.field === 'albumArtist' && metadata.albumArtist === metadata.artist));
  const keyToOffer = !musicalKey && metadata.musicalKey ? metadata.musicalKey : null;
  const tempoToOffer = tempoBpm === null && metadata.tempoBpm !== null ? metadata.tempoBpm : null;
  const hasDetailsToOffer = keyToOffer !== null || tempoToOffer !== null;
  if (rows.length === 0 && !hasDetailsToOffer && !metadata.sampleRateHz) return null;

  return (
    <View style={styles.section}>
      <Text style={TYPE.label}>From the file</Text>
      {rows.map((row) => (
        <View key={row.field} style={styles.row}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          <Text style={styles.rowValue} numberOfLines={row.field === 'comment' ? 4 : 2} selectable>
            {metadata[row.field]}
          </Text>
        </View>
      ))}
      <Text style={styles.format}>{describeAudioFormat(metadata, metadata.fileSizeBytes)}</Text>
      {hasDetailsToOffer && (
        <AppButton
          label={`Use ${formatMusicalDetails(keyToOffer, tempoToOffer)} from the file`}
          onPress={() => onUseMusicalDetails(keyToOffer ?? musicalKey, tempoToOffer ?? tempoBpm)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
  },
  row: { flexDirection: 'row', gap: SPACING.md },
  rowLabel: { width: 96, color: COLORS.textMuted, fontSize: FONT_SIZE.caption, paddingTop: 2 },
  rowValue: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  format: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
});
