/**
 * app/legal/[documentId].tsx
 *
 * Shows one legal document (privacy or terms) from src/legal/legal-documents.ts.
 * Works offline: the text ships inside the app.
 */

import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { isLegalDocumentId, LEGAL_DOCUMENTS } from '@/legal/legal-documents';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/ui/theme';

export default function LegalDocumentScreen() {
  const { documentId } = useLocalSearchParams<{ documentId: string }>();
  if (!isLegalDocumentId(documentId)) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.paragraph}>Document not found.</Text>
      </View>
    );
  }
  const legalDocument = LEGAL_DOCUMENTS[documentId];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: legalDocument.title }} />
      <Text style={styles.effectiveDate}>Effective {legalDocument.effectiveDate}</Text>
      {legalDocument.sections.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text style={styles.heading}>{section.heading}</Text>
          {section.paragraphs.map((paragraph) => (
            <Text key={paragraph} style={styles.paragraph}>
              {paragraph}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  effectiveDate: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  section: { gap: SPACING.sm },
  heading: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  paragraph: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 23 },
});
