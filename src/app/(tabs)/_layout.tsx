/**
 * app/(tabs)/_layout.tsx
 *
 * The four main tabs (Home, Library, Tools, Settings) with Sediment's own
 * tab bar. The mini-player sits on top of the tab bar whenever something is
 * playing, so it's visible from every tab. Switching tabs cross-fades
 * quickly (the navigator's own native-driven fade).
 */

import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/ui/components/mini-player';
import { Icon, type IconName } from '@/ui/icons';
import { COLORS, HAIRLINE_WIDTH, TAB_BAR_HEIGHT } from '@/ui/theme';

/** Tab icons by route name. */
const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  library: 'library',
  tools: 'metronome',
  settings: 'settings',
};

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: COLORS.background }, animation: 'fade' }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="library" options={{ title: 'Library' }} />
      <Tabs.Screen name="tools" options={{ title: 'Tools' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

/** Mini-player plus a row of icon tabs. */
function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <MiniPlayer />
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, routeIndex) => {
          const isFocused = state.index === routeIndex;
          const label = descriptors[route.key].options.title ?? route.name;
          const color = isFocused ? COLORS.textPrimary : COLORS.textMuted;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: isFocused }} accessibilityLabel={label} onPress={onPress} style={styles.tab}>
              <Icon name={TAB_ICONS[route.name] ?? 'home'} size={24} color={color} />
              <Text style={[styles.label, { color }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border, paddingTop: 6 },
  bar: { flexDirection: 'row', height: TAB_BAR_HEIGHT },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 11, fontWeight: '600' },
});
