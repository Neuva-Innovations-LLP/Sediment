/**
 * services/support-link.ts
 *
 * Opens the page where people can support Sediment's development (Buy Me a
 * Coffee) in the phone's browser. Sediment makes no connection itself: the
 * link is handed to the browser, which does the loading. Sediment has no
 * INTERNET permission in release builds, and doesn't need one for this.
 */

import { Linking } from 'react-native';

import { SUPPORT_PAGE_URL } from '@/core/constants';

/** Opens the support page. Resolves false if no app could open it. */
export async function openSupportPageAsync(): Promise<boolean> {
  try {
    await Linking.openURL(SUPPORT_PAGE_URL);
    return true;
  } catch (caughtError) {
    console.warn('[support-link] could not open the support page:', caughtError);
    return false;
  }
}
