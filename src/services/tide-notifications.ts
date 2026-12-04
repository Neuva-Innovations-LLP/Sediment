/**
 * services/tide-notifications.ts
 *
 * The daily "Tide": one LOCAL notification a day inviting the user to hear an
 * idea that has resurfaced. Scheduled on the device by expo-notifications;
 * no push server, no network.
 *
 * The notification only opens the app; the fragment is picked when the user
 * taps it (so the pick reflects the latest state of the Sink).
 */

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { AppSettings } from '@/data/settings-repository';

/** Fixed id so rescheduling replaces the old daily notification instead of adding another. */
const DAILY_TIDE_IDENTIFIER = 'sediment-daily-tide';
/** Android notification channel for the Tide. */
const TIDE_CHANNEL_ID = 'tide';
/** Marker stored in the notification's data so a tap can be recognised as a Tide. */
const TIDE_NOTIFICATION_KIND = 'tide';

/**
 * How notifications behave while the app is open: show a banner, no sound, no badge.
 * Call once at startup (module scope of the root layout).
 */
export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/** Asks for notification permission if needed. Returns true when allowed. */
export async function ensureNotificationPermissionAsync(): Promise<boolean> {
  const currentPermission = await Notifications.getPermissionsAsync();
  if (currentPermission.granted) return true;
  const requestedPermission = await Notifications.requestPermissionsAsync();
  return requestedPermission.granted;
}

/**
 * (Re)schedules the daily Tide at hour:minute local time.
 * Returns false if the user refused notification permission.
 */
export async function scheduleDailyTideAsync(hour: number, minute: number): Promise<boolean> {
  const isAllowed = await ensureNotificationPermissionAsync();
  if (!isAllowed) return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(TIDE_CHANNEL_ID, {
      name: 'Daily Tide',
      description: 'One forgotten idea a day',
      importance: AndroidImportance.DEFAULT,
    });
  }

  await cancelDailyTideAsync();
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_TIDE_IDENTIFIER,
    content: {
      title: 'Something surfaced from the depths',
      body: 'An old idea of yours is back. Want to hear it?',
      data: { kind: TIDE_NOTIFICATION_KIND },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: TIDE_CHANNEL_ID,
    },
  });
  return true;
}

/** Turns the daily Tide off. Safe to call when nothing is scheduled. */
export async function cancelDailyTideAsync(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(DAILY_TIDE_IDENTIFIER);
}

/** True if a tapped notification is the daily Tide (so the app should open the resurface screen). */
export function isTideNotification(notification: Notifications.Notification): boolean {
  return notification.request.content.data?.kind === TIDE_NOTIFICATION_KIND;
}

/**
 * Makes the scheduled Tide match the saved settings: scheduled at the chosen
 * time when enabled, cancelled when disabled. Returns false if permission was refused.
 * Called after the first capture (a meaningful moment to ask for permission)
 * and whenever the Tide settings change.
 */
export async function syncTideScheduleAsync(settings: Pick<AppSettings, 'isTideEnabled' | 'tideHour' | 'tideMinute'>): Promise<boolean> {
  if (!settings.isTideEnabled) {
    await cancelDailyTideAsync();
    return true;
  }
  return scheduleDailyTideAsync(settings.tideHour, settings.tideMinute);
}
