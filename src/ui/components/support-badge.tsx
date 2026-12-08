/**
 * ui/components/support-badge.tsx
 *
 * A small "Buy us a coffee" pill that turns up now and then on the Library,
 * Tools and the player (when: engines/support-badge.ts). Tapping it opens
 * the Buy Me a Coffee page in the browser; ✕ hides it. Either way that
 * place stays quiet for some days. The full card lives in Settings and About.
 */

import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { mixHexColors } from '@/core/colors';
import { SUPPORT_PAGE_URL } from '@/core/constants';
import type { SupportBadgePlace } from '@/engines/support-badge';
import { readShouldShowSupportBadgeSync, saveSupportBadgeHidden } from '@/services/support-badge-preference';
import { openSupportPageAsync } from '@/services/support-link';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

const BADGE_COLOR = mixHexColors(COLORS.surface, COLORS.accent, 0.16);

/** Shows the badge only when it's this place's turn; renders nothing otherwise. */
export function SupportBadge({ place, style }: { place: SupportBadgePlace; style?: StyleProp<ViewStyle> }) {
  const [isVisible, setIsVisible] = useState(() => readShouldShowSupportBadgeSync(place));
  if (!isVisible) return null;

  const hide = () => {
    saveSupportBadgeHidden(place);
    setIsVisible(false);
  };
  const openAsync = async () => {
    hide();
    if (!(await openSupportPageAsync())) Alert.alert('Support Sediment', `Open this page in your browser:\n${SUPPORT_PAGE_URL}`);
  };

  return (
    <View style={[styles.badge, style]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Enjoying Sediment? Buy the team a coffee. Opens Buy Me a Coffee in your browser."
        onPress={() => void openAsync()}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <Text style={styles.cup}>☕</Text>
        <Text style={styles.text} numberOfLines={1}>
          Enjoying Sediment? <Text style={styles.link}>Buy us a coffee</Text>
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Hide" onPress={hide} hitSlop={10} style={styles.close}>
        <Icon name="close" size={16} color={COLORS.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    borderRadius: RADIUS.pill,
    backgroundColor: BADGE_COLOR,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  pressed: { opacity: 0.7 },
  cup: { fontSize: 16 },
  text: { flexShrink: 1, color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  link: { color: COLORS.accent, fontWeight: '700' },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
