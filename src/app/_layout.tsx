/**
 * app/_layout.tsx
 *
 * Root navigator. Responsibilities:
 * - opens the SQLite database and runs migrations before any screen renders
 * - sets the app-wide audio mode (silent switch ignored, background playback on)
 * - applies the dark theme to every screen header
 * - shows the welcome / agreement screen until the user accepts the Privacy Policy and Terms
 * - holds the app-wide music player, so playback continues across screens
 * - keeps the library folder (Settings) up to date in the background
 * - opens the resurface screen when the user taps the daily Tide notification
 */

import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { DATABASE_NAME, migrateDatabaseAsync } from '@/data/database';
import { LegalConsentProvider, useLegalConsent } from '@/hooks/use-legal-consent';
import { useAutomaticBackup } from '@/hooks/use-automatic-backup';
import { MusicPlayerProvider } from '@/hooks/use-music-player';
import { applyAudioModeAsync } from '@/services/audio-session';
import { configureNotificationHandler, isTideNotification } from '@/services/tide-notifications';
import { COLORS, IS_LIGHT_THEME } from '@/ui/theme';

// Must run before any notification arrives, so it lives at module scope.
configureNotificationHandler();

export default function RootLayout() {
  useTideNotificationRouting();

  useEffect(() => {
    // App-wide audio mode (background playback on). The capture screen turns recording on while it's open.
    void applyAudioModeAsync();
  }, []);

  return (
    <Suspense fallback={<LoadingScreen />}>
      <SQLiteProvider databaseName={DATABASE_NAME} options={{ enableChangeListener: true }} onInit={migrateDatabaseAsync} useSuspense>
        <StatusBar style={IS_LIGHT_THEME ? 'dark' : 'light'} />
        <LegalConsentProvider>
          <MusicPlayerProvider>
            <AppNavigator />
          </MusicPlayerProvider>
        </LegalConsentProvider>
      </SQLiteProvider>
    </Suspense>
  );
}

/**
 * The screen stack. Until the user has agreed to the Privacy Policy and Terms,
 * only the welcome screen and the legal documents can be opened.
 */
function AppNavigator() {
  const { hasAccepted } = useLegalConsent();
  useAutomaticBackup();
  if (hasAccepted === null) return <LoadingScreen />;

  return (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.background },
            headerTintColor: COLORS.textPrimary,
            headerShadowVisible: false,
            headerTitleStyle: { fontWeight: '700' },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: COLORS.background },
          }}
        >
          <Stack.Protected guard={hasAccepted}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="now-playing" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'slide_from_bottom' }} />
            <Stack.Screen name="capture" options={{ presentation: 'modal', title: '' }} />
            <Stack.Screen name="resurface" options={{ title: '' }} />
            <Stack.Screen name="workbench" options={{ title: 'Workbench' }} />
            <Stack.Screen name="fragment/[fragmentId]" options={{ title: 'Idea' }} />
            <Stack.Screen name="stems/[fragmentId]" options={{ title: 'Stems' }} />
            <Stack.Screen name="lyrics-sync/[fragmentId]" options={{ title: 'Sync lyrics' }} />
            <Stack.Screen name="playlists/[playlistId]" options={{ title: '' }} />
            <Stack.Screen name="tool/tuner" options={{ title: 'Tuner' }} />
            <Stack.Screen name="tool/metronome" options={{ title: 'Metronome' }} />
            <Stack.Screen name="tool/chords" options={{ title: 'Chords & keys' }} />
            <Stack.Screen name="tool/transpose" options={{ title: 'Transpose' }} />
            <Stack.Screen name="tool/lyrics" options={{ title: 'Lyric pad' }} />
            <Stack.Screen name="about" options={{ title: 'About' }} />
            <Stack.Screen name="licenses" options={{ title: 'Open-source licences' }} />
          </Stack.Protected>
          <Stack.Protected guard={!hasAccepted}>
            <Stack.Screen name="welcome" options={{ headerShown: false }} />
          </Stack.Protected>
          {/* Readable before agreeing, so people know what they agree to. */}
          <Stack.Screen name="legal/[documentId]" options={{ title: '' }} />
        </Stack>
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
