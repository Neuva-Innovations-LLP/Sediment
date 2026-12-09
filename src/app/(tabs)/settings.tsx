/**
 * app/(tabs)/settings.tsx
 *
 * Settings, in these sections:
 * 0. Appearance: colour theme, accent and cover style (applying restarts the app).
 * 0b. Equaliser: five bands and presets, used when saving a new version of a recording.
 * 1. Daily Tide: on/off and time (30-minute steps).
 * 2. Backup: pick a folder (e.g. in Google Drive) that holds one
 *    "Sediment backup.zip", replaced by every backup and kept current by
 *    itself; back up now; restore from a ZIP or from a folder. Picking a
 *    folder that already has a backup (a new phone) offers to restore it.
 * 3. Import: bring in old voice memos (they keep their original dates).
 * 4. Released ideas: restorable for 30 days.
 * 5. Support Sediment: buy the team a coffee (opens in the browser).
 * 6. About: a short privacy summary and links to the legal documents.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatClockTime, formatRelativeAge } from '@/core/labels';
import { addSavedAccent, isSameThemePreference, removeSavedAccent, type ThemePreference } from '@/core/themes';
import { getFragmentsByStateAsync } from '@/data/fragment-repository';
import { getSettingsAsync, setSettingAsync, type AppSettings } from '@/data/settings-repository';
import { useFocusData } from '@/hooks/use-focus-data';
import { useNowMs } from '@/hooks/use-now';
import { BackupFormatError } from '@/services/backup-format';
import {
  clearBackupFolderAsync,
  connectBackupFolderAsync,
  exportBackupAsync,
  pickBackupFolderAsync,
  restoreBackupAsync,
  restoreFromFolderAsync,
  type ExportResult,
  type FolderChoice,
  type RestoreResult,
} from '@/services/backup-service';
import { importAudioFilesAsync, type ImportResult } from '@/services/import-service';
import { setLiveEqualizer } from '@/services/music-output';
import { applyThemePreferenceAsync, readSavedAccentsSync, saveSavedAccentsAsync } from '@/services/theme-preference';
import { syncTideScheduleAsync } from '@/services/tide-notifications';
import { AppButton } from '@/ui/components/app-button';
import { FragmentRow } from '@/ui/components/fragment-row';
import { LinkRow } from '@/ui/components/link-row';
import { EqualizerPanel } from '@/ui/components/equalizer-panel';
import { SupportCard } from '@/ui/components/support-card';
import { ThemePicker } from '@/ui/components/theme-picker';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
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
  // A custom accent applied before colours could be saved shows up as a saved one too.
  const [savedAccents, setSavedAccents] = useState<string[]>(() => addSavedAccent(readSavedAccentsSync(), THEME_PREFERENCE.accentHex));

  /** Changes the saved custom accents and stores them (no restart needed). */
  const updateSavedAccents = (change: (current: string[]) => string[]) => {
    const next = change(savedAccents);
    if (next === savedAccents) return;
    setSavedAccents(next);
    saveSavedAccentsAsync(next).catch((caughtError: unknown) => console.warn('[settings] saving colours failed:', caughtError));
  };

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
      <KeyboardAvoider style={styles.screen}>
      <LockableScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[TYPE.screenTitle, styles.screenTitle]}>Settings</Text>
      {/* 0. Appearance */}
      <Section title="Appearance">
        <ThemePicker
          value={pendingTheme}
          onChange={setPendingTheme}
          savedAccents={savedAccents}
          onSaveAccent={(hex) => updateSavedAccents((current) => addSavedAccent(current, hex))}
          onRemoveAccent={(hex) => updateSavedAccents((current) => removeSavedAccent(current, hex))}
        />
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

      {/* 0b. Equaliser */}
      <Section title="Equaliser">
        <Text style={styles.hint}>
          Shapes the music player as you listen (Library, playlists, stations), and new versions you save with Save as new song.
          Your files are never changed.
        </Text>
        <EqualizerPanel
          value={settings.equalizer}
          onLiveChange={setLiveEqualizer}
          onChange={(equalizer) =>
            void (async () => {
              setLiveEqualizer(equalizer);
              await setSettingAsync(database, 'equalizer', equalizer);
              await reloadAsync();
            })()
          }
        />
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
        {settings.backupFolderUri ? (
          <Text style={styles.hint}>
            Your songs, recordings, videos, lyrics, playlists and details are backed up to one file, “Sediment backup.zip”, in{' '}
            {describeFolder(settings.backupFolderUri)}
            {settings.backupFolderName ? ` › ${settings.backupFolderName}` : ''}
            {settings.lastBackupAt ? `, last saved ${formatRelativeAge(settings.lastBackupAt, nowMs)}` : ''}. It is replaced each time, a minute
            after you change something and when you leave the app, so the folder never fills up with copies.
          </Text>
        ) : (
          <Text style={styles.hint}>
            Pick a folder, for example in Google Drive, OneDrive, Dropbox or iCloud Drive, and Sediment keeps one backup there, “Sediment
            backup.zip”, updated by itself. On a new phone, pick the same folder to bring everything back.
          </Text>
        )}
        <View style={styles.buttonRow}>
          <AppButton
            label={busyAction === 'folder' ? 'Saving…' : settings.backupFolderUri ? 'Change folder' : 'Choose folder'}
            variant={settings.backupFolderUri ? 'secondary' : 'primary'}
            isDisabled={busyAction !== null}
            onPress={() =>
              runActionAsync('folder', async () => {
                const choice = await pickBackupFolderAsync();
                if (choice.status === 'cancelled') return;
                const shouldRestore = choice.foundBackup ? await askToRestoreFoundBackupAsync(choice) : false;
                if (shouldRestore === null) return;
                const { restoreResult, backupResult } = await connectBackupFolderAsync(database, choice, shouldRestore);
                if (restoreResult) showRestoreResult(restoreResult);
                else showBackupResult(backupResult);
              })
            }
            style={styles.flexButton}
          />
          <AppButton
            label={busyAction === 'export' ? 'Backing up…' : 'Back up now'}
            isDisabled={busyAction !== null}
            onPress={() => runActionAsync('export', async () => showBackupResult(await exportBackupAsync(database)))}
            style={styles.flexButton}
          />
        </View>
        {settings.backupFolderUri && (
          <AppButton
            label="Stop using this folder"
            variant="ghost"
            isDisabled={busyAction !== null}
            onPress={() => runActionAsync('folder', () => clearBackupFolderAsync(database))}
          />
        )}
        <Text style={styles.hint}>
          {settings.backupFolderUri
            ? 'Sediment keeps its working copy on this phone, so everything plays and records offline. The app that owns the folder does the uploading; Sediment never goes online.'
            : `${settings.lastBackupAt ? `Last backup ${formatRelativeAge(settings.lastBackupAt, nowMs)}. ` : ''}Without a folder, “Back up now” makes a ZIP to save or send wherever you like.`}
        </Text>
        <View style={styles.buttonRow}>
          <AppButton
            label={busyAction === 'restore' ? 'Restoring…' : 'Restore from ZIP'}
            isDisabled={busyAction !== null}
            onPress={() => runActionAsync('restore', async () => showRestoreResult(await restoreBackupAsync(database)))}
            style={styles.flexButton}
          />
          <AppButton
            label={busyAction === 'restore-folder' ? 'Restoring…' : 'Restore from folder'}
            isDisabled={busyAction !== null}
            onPress={() => runActionAsync('restore-folder', async () => showRestoreResult(await restoreFromFolderAsync(database)))}
            style={styles.flexButton}
          />
        </View>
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

      {/* Support */}
      <Section title="Support Sediment">
        <SupportCard />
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
      </LockableScrollView>
      </KeyboardAvoider>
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

/** Tells the user where a backup went. Nothing for the share sheet (it speaks for itself). */
function showBackupResult(backupResult: ExportResult | null): void {
  if (!backupResult || backupResult.destination !== 'folder') return;
  const lines = [`Saved “${backupResult.fileName}”. It replaces the previous backup.`];
  if (backupResult.missingCount > 0) lines.push(`${backupResult.missingCount} recordings are missing on this phone and couldn’t be included.`);
  Alert.alert('Backed up', lines.join('\n'));
}

/**
 * The picked folder already has a Sediment backup (another phone, or before
 * a reinstall): restore it, or keep it and back this phone up beside it.
 * Resolves null when the user cancels.
 */
function askToRestoreFoundBackupAsync(choice: Extract<FolderChoice, { status: 'picked' }>): Promise<boolean | null> {
  const manifest = choice.foundBackup?.manifest;
  const details = manifest
    ? ` It has ${manifest.fragmentCount} ideas${manifest.exportedAt ? `, saved ${new Date(manifest.exportedAt).toLocaleDateString()}` : ''}.`
    : '';
  return new Promise((resolve) => {
    Alert.alert(
      'Sediment backup found',
      `This folder already has a Sediment backup.${details} Restore it to this phone? Ideas already here are kept.\n\nIf you choose “Start new”, this phone gets its own folder inside it and that backup is left alone.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Start new', onPress: () => resolve(false) },
        { text: 'Restore', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
}

/** Tells the user what a restore added. Nothing for a cancelled picker. */
function showRestoreResult(restoreResult: RestoreResult | null): void {
  if (!restoreResult) return;
  Alert.alert(
    'Restored',
    `Added ${restoreResult.addedCount} ideas` +
      (restoreResult.addedTakeCount > 0 ? ` and ${restoreResult.addedTakeCount} extra recordings` : '') +
      `. Skipped ${restoreResult.skippedCount} already on this phone.`
  );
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
