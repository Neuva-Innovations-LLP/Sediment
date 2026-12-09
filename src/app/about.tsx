/**
 * app/about.tsx
 *
 * About Sediment: version, who makes it, a way to support the team (Buy Me
 * a Coffee), and the legal documents
 * (Privacy Policy, Terms of Use, open-source licences) and where the source code is.
 */

import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { LEGAL_CONTACT_EMAIL, LEGAL_EFFECTIVE_DATE, LEGAL_ENTITY_LOCATION, LEGAL_ENTITY_NAME } from '@/legal/legal-documents';
import { LinkRow } from '@/ui/components/link-row';
import { SupportCard } from '@/ui/components/support-card';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

export default function AboutScreen() {
  const appVersion = Constants.expoConfig?.version ?? 'unknown';
  const copyrightYear = LEGAL_EFFECTIVE_DATE.slice(0, 4);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.appName}>Sediment</Text>
        <Text style={styles.version}>Version {appVersion}</Text>
      </View>
      <Text style={styles.body}>
        A place to leave unfinished song ideas and get them back later. Works offline. Nothing you record leaves
        your phone unless you share or back it up.
      </Text>

      <SupportCard />

      <View style={styles.list}>
        <LinkRow label="Privacy Policy" onPress={() => router.push({ pathname: '/legal/[documentId]', params: { documentId: 'privacy' } })} />
        <LinkRow label="Terms of Use" onPress={() => router.push({ pathname: '/legal/[documentId]', params: { documentId: 'terms' } })} />
        <LinkRow label="Open-source licences" onPress={() => router.push('/licenses')} />
      </View>

      <Text style={styles.body} selectable>
        Sediment is open source under the Apache License 2.0. Source code: github.com/Neuva-Innovations-LLP/Sediment
      </Text>

      {LEGAL_CONTACT_EMAIL && (
        <Text style={styles.body} selectable>
          Contact: {LEGAL_CONTACT_EMAIL}
        </Text>
      )}
      <Text style={styles.footer}>
        © {copyrightYear} {LEGAL_ENTITY_NAME}, {LEGAL_ENTITY_LOCATION}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.lg },
  header: { gap: SPACING.xs },
  appName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '700' },
  version: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  body: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 22 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  footer: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
