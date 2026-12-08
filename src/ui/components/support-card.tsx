/**
 * ui/components/support-card.tsx
 *
 * "Support Sediment": a warm card asking people who enjoy the app to buy the
 * team a coffee. Everything given goes to the developers. Tapping it opens
 * the Buy Me a Coffee page in the browser (services/support-link.ts); if no
 * browser opens, the address is shown so it can be copied. Shown in Settings
 * and on the About page.
 */

import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { mixHexColors } from '@/core/colors';
import { SUPPORT_PAGE_URL } from '@/core/constants';
import { openSupportPageAsync } from '@/services/support-link';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** The card's tint: the surface with a little accent in it. */
const CARD_COLOR = mixHexColors(COLORS.surface, COLORS.accent, 0.14);

/** Tap to open the support page. */
export function SupportCard() {
  const openAsync = async () => {
    if (!(await openSupportPageAsync())) Alert.alert('Support Sediment', `Open this page in your browser:\n${SUPPORT_PAGE_URL}`);
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Buy the Sediment team a coffee. Opens Buy Me a Coffee in your browser."
      onPress={() => void openAsync()}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cup}>
        <Text style={styles.cupEmoji}>☕</Text>
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>Buy us a coffee</Text>
        <Text style={styles.body}>Sediment is free, with no ads or tracking. If it helps your music, you can support the team that makes it. All of it goes to the developers.</Text>
        <Text style={styles.address}>buymeacoffee.com/neuvainnovations</Text>
      </View>
      <Icon name="chevron-right" size={18} color={COLORS.textSecondary} />
    </Pressable>
  );
}

const CUP_SIZE = 44;

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: CARD_COLOR },
  pressed: { opacity: 0.8 },
  cup: { width: CUP_SIZE, height: CUP_SIZE, borderRadius: CUP_SIZE / 2, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  cupEmoji: { fontSize: 22 },
  text: { flex: 1, gap: 4 },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '800' },
  body: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  address: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontWeight: '700' },
});
