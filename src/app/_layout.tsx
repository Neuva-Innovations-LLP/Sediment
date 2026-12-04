/**
 * app/_layout.tsx
 *
 * Root navigator. Responsibilities:
 * - opens the SQLite database and runs migrations before any screen renders
 * - sets the audio mode so playback works even with the silent switch on (iOS)
 * - applies the dark theme to every screen header
 * - opens the resurface screen when the user taps the daily Tide notification
 */

import { setAudioModeAsync } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { DATABASE_NAME, migrateDatabaseAsync } from '@/data/database';
import { configureNotificationHandler, isTideNotification } from '@/services/tide-notifications';
import { COLORS } from '@/ui/theme';

// Must run before any notification arrives, so it lives at module scope.
configureNotificationHandler();

export default function RootLayout() {
  useTideNotificationRouting();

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
            headerTitleStyle: { fontWeight: '600' },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: COLORS.background },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="capture" options={{ presentation: 'modal', title: '' }} />
          <Stack.Screen name="resurface" options={{ title: '' }} />
          <Stack.Screen name="workbench" options={{ title: 'Workbench' }} />
          <Stack.Screen name="listen" options={{ title: 'Listen' }} />
          <Stack.Screen name="fragment/[fragmentId]" options={{ title: 'Idea' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="about" options={{ title: 'About' }} />
          <Stack.Screen name="legal/[documentId]" options={{ title: '' }} />
          <Stack.Screen name="licenses" options={{ title: 'Open-source licences' }} />
        </Stack>
      </SQLiteProvider>
    </Suspense>
  );
}

/**
 * Opens today's Tide when its notification is tapped, both while the app is
 * running and when the tap launched the app from cold.
 */
function useTideNotificationRouting() {
  useEffect(() => {
    const openTideIfNeeded = (notification: Notifications.Notification) => {
      if (!isTideNotification(notification)) return;
      router.push({ pathname: '/resurface', params: { mode: 'tide' } });
      // Clear it so returning to the app later doesn't open the Tide again.
      Notifications.clearLastNotificationResponse();
    };

    const launchResponse = Notifications.getLastNotificationResponse();
    if (launchResponse) openTideIfNeeded(launchResponse.notification);

    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) =>
      openTideIfNeeded(response.notification)
    );
    return () => responseSubscription.remove();
  }, []);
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
