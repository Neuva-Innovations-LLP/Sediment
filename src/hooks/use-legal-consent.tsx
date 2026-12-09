/**
 * hooks/use-legal-consent.tsx
 *
 * Whether the user has agreed to the current Privacy Policy and Terms.
 *
 * The root navigator reads `hasAccepted` to decide between the welcome screen
 * and the app (Stack.Protected). The welcome screen calls `acceptAsync`.
 * Agreement is stored per document version (LEGAL_EFFECTIVE_DATE), so changing
 * the documents and bumping that date asks everyone again.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { getSettingsAsync, setSettingAsync } from '@/data/settings-repository';
import { LEGAL_EFFECTIVE_DATE } from '@/legal/legal-documents';

interface LegalConsentValue {
  /** null while loading. */
  hasAccepted: boolean | null;
  /** Records agreement to the current documents. */
  acceptAsync: () => Promise<void>;
}

const LegalConsentContext = createContext<LegalConsentValue | null>(null);

/** Loads the stored agreement and provides it to the app. Must sit inside SQLiteProvider. */
export function LegalConsentProvider({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const [hasAccepted, setHasAccepted] = useState<boolean | null>(null);

  useEffect(() => {
    getSettingsAsync(database)
      .then((settings) => setHasAccepted(settings.acceptedLegalVersion === LEGAL_EFFECTIVE_DATE))
      .catch((caughtError: unknown) => {
        console.warn('[consent] could not read settings:', caughtError);
        setHasAccepted(false);
      });
  }, [database]);

  const acceptAsync = async () => {
    await setSettingAsync(database, 'acceptedLegalVersion', LEGAL_EFFECTIVE_DATE);
    await setSettingAsync(database, 'acceptedLegalAt', Date.now());
    setHasAccepted(true);
  };

  return <LegalConsentContext.Provider value={{ hasAccepted, acceptAsync }}>{children}</LegalConsentContext.Provider>;
}

/** Reads the agreement state. */
export function useLegalConsent(): LegalConsentValue {
  const consentValue = useContext(LegalConsentContext);
  if (!consentValue) throw new Error('useLegalConsent must be used inside LegalConsentProvider');
  return consentValue;
}
