/**
 * app/settings.tsx
 *
 * Settings, in four sections:
 * 1. Daily Tide: on/off and time (30-minute steps).
 * 2. Backup: back up now, choose a backup folder, restore from a backup ZIP.
 * 3. Import: bring in old voice memos (they keep their original dates).
 * 4. Released ideas: restorable for 30 days.
 * Plus a plain-language "privacy receipt".
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { formatRelativeAge } from '@/core/labels';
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
import { syncTideScheduleAsync } from '@/services/tide-notifications';
import { AppButton } from '@/ui/components/app-button';
import { FragmentRow } from '@/ui/components/fragment-row';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Step used by the Tide time − / + buttons. */
const TIDE_TIME_STEP_MINUTES = 30;
const MINUTES_PER_DAY = 24 * 60;

export default function SettingsScreen() {
  const database = useSQLiteContext();
  const nowMs = useNowMs();
  const [busyAction, setBusyAction] = useState<string | null>(null);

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
      const message =
        caughtError instanceof BackupFormatError ? caughtError.message : 'Something went wrong. Please try again.';
      Alert.alert('Sorry', message);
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
        Alert.alert('Notifications are off', 'Allow notifications for Sediment in your phone settings to get the daily Tide.');
      }
    });

  /** Moves the Tide time by a number of minutes, wrapping around midnight. */
  const shiftTideTime = (deltaMinutes: number) => {
    const totalMinutes = (settings.tideHour * 60 + settings.tideMinute + deltaMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    void updateTideAsync({ tideHour: Math.floor(totalMinutes / 60), tideMinute: totalMinutes % 60 });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* 1. Daily Tide */}
      <Section title="Daily Tide">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>One forgotten idea a day</Text>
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
          {settings.lastBackupAt ? `Last backup ${formatRelativeAge(settings.lastBackupAt, nowMs)}.` : 'Never backed up.'} Backups are
          plain ZIP files (audio + text) that you own.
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
            ? `Backups go to your chosen folder: ${describeFolder(settings.backupFolderUri)}`
            : 'Tip: choose a folder that your own sync app (Google Drive, iCloud Drive, Syncthing…) watches. Sediment itself never goes online.'}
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
                  `${restoreResult.addedCount} ideas added. ${restoreResult.skippedCount} were already here and were left as they are.`
                );
              }
            })
          }
        />
      </Section>

      {/* 3. Import */}
      <Section title="Import">
        <Text style={styles.hint}>
          Bring in old voice memos. They keep their original dates, so last year’s ideas go straight to the depths and can
          resurface right away.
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
        <Text style={styles.hint}>Released ideas are deleted for good after 30 days. Tap one to restore it.</Text>
        {releasedFragments.map((fragment) => (
          <FragmentRow
            key={fragment.id}
            fragment={fragment}
            nowMs={nowMs}
            onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: fragment.id } })}
          />
        ))}
      </Section>

      {/* Privacy receipt */}
      <Section title="Privacy receipt">
        <Text style={styles.hint}>
          • Microphone: only while the capture screen is open.{'\n'}• Notifications: one local reminder a day, created on
          this phone.{'\n'}• Files: only the backup folder or files you pick.{'\n'}• Internet: none. No account, no
          analytics, no cloud, no AI.
        </Text>
      </Section>
    </ScrollView>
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
      ? '1 recording sank into the depths.'
      : `${importResult.importedCount} recordings sank into the depths.`,
  ];
  if (importResult.failedFiles.length > 0) {
    lines.push('', 'Not imported:');
    for (const failedFile of importResult.failedFiles) lines.push(`• ${failedFile.fileName}: ${failedFile.reason}`);
  }
  return lines.join('\n');
}

/** 19:00 → "7:00 pm". */
function formatClockTime(hour: number, minute: number): string {
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minute.toString().padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

/** Shortens a folder URI to its last readable segment for display. */
function describeFolder(folderUri: string): string {
  const decodedUri = decodeURIComponent(folderUri);
  const lastSegment = decodedUri.split(/[/:]/).filter(Boolean).pop();
  return lastSegment ?? decodedUri;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  section: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, gap: SPACING.md },
  sectionTitle: { color: COLORS.accent, fontSize: FONT_SIZE.caption, letterSpacing: 1.2, textTransform: 'uppercase' },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  settingLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, flex: 1 },
  tideTime: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontVariant: ['tabular-nums'] },
  stepButton: { width: 64 },
  hint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 22 },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
