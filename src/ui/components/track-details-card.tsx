/**
 * ui/components/track-details-card.tsx
 *
 * "About this song" in Now Playing, like the credits card in music players:
 * artist, album, year, genre, composer, key, tempo, length and the file's
 * format. Details typed on the idea win; otherwise the recording's own tags
 * are used. Rows with nothing to say are left out. Read-only: details are
 * edited on the song's page.
 */

import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { formatTaggedKey } from '@/core/musical-details';
import { describeAudioFormat } from '@/engines/audio-tags';
import type { MusicTrack } from '@/engines/music-queue';
import type { AudioMetadata } from '@/services/audio-metadata';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

interface TrackDetailsCardProps {
  track: MusicTrack;
  fileMetadata: AudioMetadata | null;
  contextLabel: string | null;
}

/** Credits-style details of the playing song. Memoised: it doesn't follow the position. */
export const TrackDetailsCard = memo(function TrackDetailsCard({ track, fileMetadata, contextLabel }: TrackDetailsCardProps) {
  const musicalKey = track.musicalKey ?? fileMetadata?.musicalKey ?? null;
  const tempoBpm = track.tempoBpm ?? fileMetadata?.tempoBpm ?? null;
  const rows: [label: string, value: string | null | undefined][] = [
    ['Artist', track.artist ?? fileMetadata?.artist],
    ['Album', fileMetadata?.album],
    ['Album artist', fileMetadata?.albumArtist],
    ['Year', fileMetadata?.year?.slice(0, 4)],
    ['Genre', fileMetadata?.genre],
    ['Composer', fileMetadata?.composer],
    ['Key', formatTaggedKey(musicalKey)],
    ['Tempo', tempoBpm ? `${tempoBpm} bpm` : null],
    ['Length', track.durationMs ? formatDuration(track.durationMs) : null],
    ['Version', track.detail],
    ['Format', fileMetadata ? describeAudioFormat(fileMetadata, fileMetadata.fileSizeBytes) : null],
    ['Playing from', contextLabel],
  ];
  const shownRows = rows.filter((row): row is [string, string] => typeof row[1] === 'string' && row[1].trim() !== '');

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>About this song</Text>
      {shownRows.map(([label, value], rowIndex) => (
        <View key={label} style={[styles.row, rowIndex > 0 && styles.rowDivider]}>
          <Text style={styles.label}>{label}</Text>
          <Text style={[styles.value, label === 'Format' && styles.valueMono]} numberOfLines={2}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  heading: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '800', paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md, paddingVertical: SPACING.sm + 2 },
  rowDivider: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  label: { width: 104, color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1 },
  value: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600', textAlign: 'right' },
  valueMono: { fontFamily: FONT_FAMILY.mono, fontSize: FONT_SIZE.caption + 1, fontWeight: '400' },
});
