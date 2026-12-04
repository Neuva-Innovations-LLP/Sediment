/**
 * app/(tabs)/settings.tsx
 *
 * Settings, in six sections:
 * 0. Appearance: colour theme and accent (applying restarts the app).
 * 1. Daily Tide: on/off and time (30-minute steps).
 * 2. Backup: back up now, choose a backup folder, restore from a backup ZIP.
 * 3. Import: bring in old voice memos (they keep their original dates).
 * 4. Released ideas: restorable for 30 days.
 * 5. About: a short privacy summary and links to the legal documents.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatClockTime, formatRelativeAge } from '@/core/labels';
import { isSameThemePreference, type ThemePreference } from '@/core/themes';
import { getFragmentsByStateAsync } from '@/data/fragment-repository';
import { getSettingsAsync, setSettingAsync, type AppSettings } from '@/data/settings-repository';
import { useFocusData } from '@/hooks/use-focus-data';
import { useNowMs } from '@/hooks/use-now';
import { BackupFormatError } from '@/services/backup-format';
import {
  chooseBackupFolderAsync,
  clearBackupFolderAsync,
  exportBackupAsync,
  restoreBackupAsync,
} from '@/services/backup-service';
import { importAudioFilesAsync, type ImportResult } from '@/services/import-service';
import { applyThemePreferenceAsync } from '@/services/theme-preference';
import { syncTideScheduleAsync } from '@/services/tide-notifications';
import { AppButton } from '@/ui/components/app-button';
import { FragmentRow } from '@/ui/components/fragment-row';
import { LinkRow } from '@/ui/components/link-row';
import { ThemePicker } from '@/ui/components/theme-picker';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING, THEME_PREFERENCE, TYPE } from '@/ui/theme';

/** Step used by the Tide time − / + buttons. */
const TIDE_TIME_STEP_MINUTES = 30;
const MINUTES_PER_DAY = 24 * 60;

export default function SettingsScreen() {
  const database = useSQLiteContext();
  const nowMs = useNowMs();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pendingTheme, setPendingTheme] = useState<ThemePreference>(THEME_PREFERENCE);
  const hasThemeChange = !isSameThemePreference(pendingTheme, THEME_PREFERENCE);

  const loadSettingsAsync = useCallback(async () => {
    const [settings, releasedFragments] = await Promise.all([
      getSettingsAsync(database),
      getFragmentsByStateAsync(database, 'released'),
    ]);
    return { settings, releasedFragments };
  }, [database]);
  const { data: settingsData, reloadAsync } = useFocusData(loadSettingsAsync);

  if (!settingsData) return <View style={styles.screen} />;
  const { settings, releasedFragments } = settingsData;

  /** Runs an action with a busy flag (disables buttons) and reloads afterwards. */
  const runActionAsync = async (actionName: string, actionAsync: () => Promise<void>) => {
    if (busyAction) return;
    setBusyAction(actionName);
    try {
      await actionAsync();
    } catch (caughtError) {
      console.warn(`[settings] ${actionName} failed:`, caughtError);
      const message = caughtError instanceof BackupFormatError ? caughtError.message : 'That didn’t work. Try again.';
      Alert.alert('Couldn’t finish', message);
    } finally {
      setBusyAction(null);
      await reloadAsync();
    }
  };

  /** Saves Tide settings and reschedules the notification to match. */
  const updateTideAsync = (tidePatch: Partial<Pick<AppSettings, 'isTideEnabled' | 'tideHour' | 'tideMinute'>>) =>
    runActionAsync('tide', async () => {
      const nextTideSettings = { ...settings, ...tidePatch };
      if (tidePatch.isTideEnabled !== undefined) await setSettingAsync(database, 'isTideEnabled', nextTideSettings.isTideEnabled);
      if (tidePatch.tideHour !== undefined) await setSettingAsync(database, 'tideHour', nextTideSettings.tideHour);
      if (tidePatch.tideMinute !== undefined) await setSettingAsync(database, 'tideMinute', nextTideSettings.tideMinute);
      const isAllowed = await syncTideScheduleAsync(nextTideSettings);
      if (!isAllowed) {
        Alert.alert('Notifications are off', 'Allow notifications for Sediment in your phone’s settings to get the daily Tide.');
      }
    });

  /** Moves the Tide time by a number of minutes, wrapping around midnight. */
  const shiftTideTime = (deltaMinutes: number) => {
    const totalMinutes = (settings.tideHour * 60 + settings.tideMinute + deltaMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    void updateTideAsync({ tideHour: Math.floor(totalMinutes / 60), tideMinute: totalMinutes % 60 });
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[TYPE.screenTitle, styles.screenTitle]}>Settings</Text>
      {/* 0. Appearance */}
      <Section title="Appearance">
        <ThemePicker value={pendingTheme} onChange={setPendingTheme} />
        {hasThemeChange && (
          <View style={styles.buttonRow}>
            <AppButton label="Cancel" variant="ghost" onPress={() => setPendingTheme(THEME_PREFERENCE)} style={styles.flexButton} />
            <AppButton
              label="Apply"
              variant="primary"
              style={styles.flexButton}
              accessibilityHint="Restarts Sediment with the new colours"
              onPress={() =>
                Alert.alert('Apply colours?', 'Sediment restarts to use them. Anything playing stops.', [
                  { text: 'Not now', style: 'cancel' },
                  { text: 'Restart', onPress: () => void applyThemePreferenceAsync(pendingTheme) },
                ])
              }
            />
          </View>
        )}
      </Section>

      {/* 1. Daily Tide */}
      <Section title="Daily Tide">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Bring back one old idea a day</Text>
          <Switch
            value={settings.isTideEnabled}
            onValueChange={(isEnabled) => void updateTideAsync({ isTideEnabled: isEnabled })}
            trackColor={{ true: COLORS.accent, false: COLORS.surfaceRaised }}
            accessibilityLabel="Daily Tide notification"
          />
        </View>
        {settings.isTideEnabled && (
          <View style={styles.settingRow}>
            <AppButton label="−" onPress={() => shiftTideTime(-TIDE_TIME_STEP_MINUTES)} style={styles.stepButton} accessibilityHint="Earlier" />
            <Text style={styles.tideTime}>{formatClockTime(settings.tideHour, settings.tideMinute)}</Text>
            <AppButton label="+" onPress={() => shiftTideTime(TIDE_TIME_STEP_MINUTES)} style={styles.stepButton} accessibilityHint="Later" />
          </View>
        )}
      </Section>

      {/* 2. Backup */}
      <Section title="Backup">
        <Text style={styles.hint}>
          {settings.lastBackupAt ? `Last backup ${formatRelativeAge(settings.lastBackupAt, nowMs)}.` : 'No backups yet.'} A backup is a
          ZIP of your audio files and text that you can open without Sediment.
        </Text>
        <AppButton
          label={busyAction === 'export' ? 'Backing up…' : 'Back up now'}
          variant="primary"
          isDisabled={busyAction !== null}
          onPress={() =>
            runActionAsync('export', async () => {
              const exportResult = await exportBackupAsync(database);
              if (exportResult.destination === 'folder') Alert.alert('Backed up', `Saved ${exportResult.fileName}.`);
            })
          }
        />
        <Text style={styles.hint}>
          {settings.backupFolderUri
            ? `Saving to ${describeFolder(settings.backupFolderUri)}`
            : 'Pick a folder once and backups go straight there. If Google Drive, iCloud Drive or Syncthing syncs that folder, you get an off-phone copy without Sediment going online.'}
        </Text>
        <View style={styles.buttonRow}>
          <AppButton
            label={settings.backupFolderUri ? 'Change folder' : 'Choose folder'}
            isDisabled={busyAction !== null}
            onPress={() => runActionAsync('folder', async () => void (await chooseBackupFolderAsync(database)))}
            style={styles.flexButton}
          />
          {settings.backupFolderUri && (
            <AppButton
              label="Use share sheet"
              variant="ghost"
              onPress={() => runActionAsync('folder', () => clearBackupFolderAsync(database))}
              style={styles.flexButton}
            />
          )}
        </View>
        <AppButton
          label={busyAction === 'restore' ? 'Restoring…' : 'Restore from a backup'}
          isDisabled={busyAction !== null}
          onPress={() =>
            runActionAsync('restore', async () => {
              const restoreResult = await restoreBackupAsync(database);
              if (restoreResult) {
                Alert.alert(
                  'Restored',
                  `Added ${restoreResult.addedCount} ideas` +
                    (restoreResult.addedTakeCount > 0 ? ` and ${restoreResult.addedTakeCount} extra recordings` : '') +
                    `. Skipped ${restoreResult.skippedCount} already on this phone.`
                );
              }
            })
          }
        />
      </Section>

      {/* 3. Import */}
      <Section title="Import">
        <Text style={styles.hint}>
          Bring in old voice memos. They keep their original dates, so a memo from last year is ready to come back
          straight away.
        </Text>
        <AppButton
          label={busyAction === 'import' ? 'Importing…' : 'Import recordings'}
          isDisabled={busyAction !== null}
          onPress={() =>
            runActionAsync('import', async () => {
              const importResult = await importAudioFilesAsync(database);
              if (importResult) Alert.alert('Import finished', describeImportResult(importResult));
            })
          }
        />
      </Section>

      {/* 4. Released */}
      <Section title={`Released (${releasedFragments.length})`}>
        <Text style={styles.hint}>Deleted permanently 30 days after release. Tap one to restore it.</Text>
        {releasedFragments.map((fragment) => (
          <FragmentRow
            key={fragment.id}
            fragment={fragment}
            nowMs={nowMs}
            onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: fragment.id } })}
          />
        ))}
      </Section>

      {/* About */}
      <Section title="About">
        <Text style={styles.hint}>
          Sediment works offline. No account, no analytics, no ads. The microphone is used only on the recording screen.
        </Text>
        <View style={styles.linkList}>
          <LinkRow label="About Sediment" onPress={() => router.push('/about')} />
          <LinkRow label="Privacy Policy" onPress={() => router.push({ pathname: '/legal/[documentId]', params: { documentId: 'privacy' } })} />
        </View>
      </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

/** A titled settings card. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** Plain-language summary of an import, naming any files that failed and why. */
function describeImportResult(importResult: ImportResult): string {
  const lines = [
    importResult.importedCount === 1
      ? 'Imported 1 recording.'
      : `Imported ${importResult.importedCount} recordings.`,
  ];
  if (importResult.failedFiles.length > 0) {
    lines.push('', 'Not imported:');
    for (const failedFile of importResult.failedFiles) lines.push(`• ${failedFile.fileName}: ${failedFile.reason}`);
  }
  return lines.join('\n');
}

/** Shortens a folder URI to its last readable segment for display. */
function describeFolder(folderUri: string): string {
  const decodedUri = decodeURIComponent(folderUri);
  const lastSegment = decodedUri.split(/[/:]/).filter(Boolean).pop();
  return lastSegment ?? decodedUri;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl },
  screenTitle: { paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  section: { paddingVertical: SPACING.lg, gap: SPACING.md, borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  sectionTitle: { ...TYPE.label, marginBottom: SPACING.xs },
  linkList: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  settingLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, flex: 1 },
  tideTime: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontFamily: FONT_FAMILY.mono },
  stepButton: { width: 64 },
  hint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 22 },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
