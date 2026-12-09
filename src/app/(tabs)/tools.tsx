/**
 * app/(tabs)/tools.tsx
 *
 * The toolbox for writing and playing, all on the phone (no internet):
 * - Tuner: the microphone finds the note you play; reference notes to tune by ear.
 * - Metronome: tempo, tap tempo, beats per bar, and delay times for producers.
 * - Chords & keys: the chords of any key, progressions you can hear, capo shapes.
 * - Transpose: move a chord sheet (chords over lyrics) to another key.
 * - Lyric pad: syllables per line and the rhyme scheme while you write.
 * Each opens its own page under app/tool/. Per-song tools (speed, pitch, A–B
 * loop, a click at the song's tempo) stay on each song's page.
 */

import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SupportBadge } from '@/ui/components/support-badge';
import { Icon, type IconName } from '@/ui/icons';
import { COLORS, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** One tool on the list. */
interface ToolEntry {
  title: string;
  description: string;
  icon: IconName;
  href: Href;
}

const TOOLS: ToolEntry[] = [
  { title: 'Tuner', description: 'Play a note and see how close it is. Reference notes to tune by ear.', icon: 'tuner', href: '/tool/tuner' },
  { title: 'Metronome', description: 'Click with tap tempo and accents. Delay times for any tempo.', icon: 'metronome', href: '/tool/metronome' },
  { title: 'Chords & keys', description: 'The chords in any key, progressions to hear, and where to put a capo.', icon: 'chords', href: '/tool/chords' },
  { title: 'Transpose', description: 'Paste a chord sheet and move it to a key that suits your voice.', icon: 'transpose', href: '/tool/transpose' },
  { title: 'Lyric pad', description: 'Write lines and see syllables and rhymes as you go. Save them as an idea.', icon: 'lyrics', href: '/tool/lyrics' },
];

export default function ToolsScreen() {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[TYPE.screenTitle, styles.screenTitle]}>Tools</Text>
        {TOOLS.map((tool) => (
          <Pressable
            key={tool.title}
            accessibilityRole="button"
            accessibilityLabel={`${tool.title}. ${tool.description}`}
            onPress={() => router.push(tool.href)}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
          >
            <View style={styles.iconWrap}>
              <Icon name={tool.icon} size={26} color={COLORS.accent} />
            </View>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>{tool.title}</Text>
              <Text style={styles.toolDescription}>{tool.description}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={COLORS.textMuted} />
          </Pressable>
        ))}
        <SupportBadge place="tools" style={styles.badge} />
        <Text style={styles.footnote}>On each song’s page: speed, pitch, A–B loop, and a click at the song’s tempo.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  screenTitle: { paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  tool: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
  pressed: { opacity: 0.7 },
  iconWrap: { width: 48, height: 48, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  toolText: { flex: 1, gap: 2 },
  toolTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700' },
  toolDescription: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  badge: { marginTop: SPACING.sm },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1, lineHeight: 18, marginTop: SPACING.sm },
});
