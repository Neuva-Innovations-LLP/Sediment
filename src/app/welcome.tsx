/**
 * app/welcome.tsx
 *
 * First screen on a new install (and again whenever the legal documents
 * change). Says in a few lines what Sediment does and what it does with your
 * data, links to the full Privacy Policy and Terms of Use, and asks the user to
 * agree before continuing. Nothing else in the app opens until they do.
 */

import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLegalConsent } from '@/hooks/use-legal-consent';
import { LEGAL_EFFECTIVE_DATE, LEGAL_ENTITY_NAME } from '@/legal/legal-documents';
import { AppButton } from '@/ui/components/app-button';
import { LinkRow } from '@/ui/components/link-row';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

/** The short version of how Sediment treats your work. Must stay true of the code. */
const PRIVACY_POINTS = [
  'Everything you record or write stays on this phone.',
  'No account, no analytics, no ads.',
  'You own your songs. We never receive a copy.',
  'Backups are files you create and keep yourself.',
];

export default function WelcomeScreen() {
  const { acceptAsync } = useLegalConsent();
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const continueAsync = async () => {
    if (!hasAgreed || isSaving) return;
    setIsSaving(true);
    try {
      // The navigator switches to the app as soon as this is stored.
      await acceptAsync();
    } catch (caughtError) {
      console.warn('[welcome] could not save agreement:', caughtError);
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.appName}>Sediment</Text>
        <Text style={styles.lead}>
          A place to keep song ideas: hums, riffs, lyrics, takes. Leave them to sink, and they come back to you
          weeks or months later, when you can hear them fresh.
        </Text>

        <View style={styles.points}>
          {PRIVACY_POINTS.map((point) => (
            <View key={point} style={styles.pointRow}>
              <View style={styles.pointMark} />
              <Text style={styles.pointText}>{point}</Text>
            </View>
          ))}
        </View>

        <View style={styles.linkList}>
          <LinkRow label="Privacy Policy" onPress={() => router.push({ pathname: '/legal/[documentId]', params: { documentId: 'privacy' } })} />
          <LinkRow label="Terms of Use" onPress={() => router.push({ pathname: '/legal/[documentId]', params: { documentId: 'terms' } })} />
        </View>
        <Text style={styles.meta}>
          {LEGAL_ENTITY_NAME} · effective {LEGAL_EFFECTIVE_DATE}
        </Text>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: hasAgreed }}
          onPress={() => setHasAgreed((wasAgreed) => !wasAgreed)}
          style={styles.checkRow}
          hitSlop={6}
        >
          <View style={[styles.checkbox, hasAgreed && styles.checkboxChecked]}>{hasAgreed && <View style={styles.checkTick} />}</View>
          <Text style={styles.checkLabel}>I have read and agree to the Privacy Policy and Terms of Use.</Text>
        </Pressable>
        <AppButton
          label={isSaving ? 'Saving…' : 'Agree and continue'}
          variant="primary"
          onPress={continueAsync}
          isDisabled={!hasAgreed || isSaving}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingTop: SPACING.xxl, gap: SPACING.lg },
  appName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontWeight: '700' },
  lead: { color: COLORS.textSecondary, fontSize: FONT_SIZE.bodyLarge, lineHeight: 26 },
  points: { gap: SPACING.sm + 2 },
  pointRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md },
  pointMark: { width: 6, height: 6, borderRadius: 1, backgroundColor: COLORS.accent, transform: [{ translateY: -3 }] },
  pointText: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body, lineHeight: 22 },
  linkList: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  meta: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  footer: {
    padding: SPACING.lg,
    gap: SPACING.md,
    borderTopWidth: HAIRLINE_WIDTH,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: RADIUS.sm,
    borderWidth: 1.5,
    borderColor: COLORS.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  // A tick drawn from two borders of a rotated box.
  checkTick: {
    width: 6,
    height: 11,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: COLORS.onAccent,
    transform: [{ rotate: '45deg' }, { translateY: -1 }],
  },
  checkLabel: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body, lineHeight: 21 },
});
