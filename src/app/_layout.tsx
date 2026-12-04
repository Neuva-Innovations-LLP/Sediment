/**
 * app/_layout.tsx
 *
 * Root navigator. Sets up the dark theme for every screen.
 * Iteration 1: navigation skeleton only. The database provider and
 * notification wiring are added in later iterations (see docs/DEVLOG.md).
 */

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { COLORS } from '@/ui/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: COLORS.background },
          headerTintColor: COLORS.textPrimary,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: COLORS.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="capture" options={{ presentation: 'modal', title: 'Capture' }} />
        <Stack.Screen name="resurface" options={{ title: 'Resurfaced' }} />
        <Stack.Screen name="workbench" options={{ title: 'Workbench' }} />
        <Stack.Screen name="fragment/[fragmentId]" options={{ title: 'Fragment' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </>
  );
}
