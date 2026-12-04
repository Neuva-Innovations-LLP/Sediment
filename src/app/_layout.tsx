/**
 * app/_layout.tsx
 *
 * Root navigator. Responsibilities:
 * - opens the SQLite database and runs migrations before any screen renders
 * - sets the audio mode so playback works even with the silent switch on (iOS)
 * - applies the dark theme to every screen header
 */

import { setAudioModeAsync } from 'expo-audio';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { DATABASE_NAME, migrateDatabaseAsync } from '@/data/database';
import { COLORS } from '@/ui/theme';

export default function RootLayout() {
  useEffect(() => {
    // Playback-only mode by default; the capture screen turns recording on while it's open.
    void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  }, []);

  return (
    <Suspense fallback={<LoadingScreen />}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabaseAsync} useSuspense>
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
          <Stack.Screen name="fragment/[fragmentId]" options={{ title: 'Idea' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      </SQLiteProvider>
    </Suspense>
  );
}

/** Shown for the split second while the database opens. */
function LoadingScreen() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={COLORS.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.background },
});
