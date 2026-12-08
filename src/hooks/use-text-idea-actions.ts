/**
 * hooks/use-text-idea-actions.ts
 *
 * The two things every text tool offers for what you wrote (Transpose, the
 * Lyric pad): share it as plain text, or keep it in Sediment as a new idea
 * and open that idea. One place, so both tools behave the same way.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, Share } from 'react-native';

import { createTextFragmentAsync } from '@/services/fragment-service';

/** Share and save-as-idea for a piece of text. */
export function useTextIdeaActions(logTag: string) {
  const database = useSQLiteContext();

  /** Opens the system share sheet with the text. */
  const shareTextAsync = async (text: string): Promise<void> => {
    try {
      await Share.share({ message: text });
    } catch (caughtError) {
      console.warn(`[${logTag}] share failed:`, caughtError);
    }
  };

  /** Saves the text as a new idea and opens it. Returns true when saved. */
  const saveTextAsIdeaAsync = async (text: string): Promise<boolean> => {
    try {
      const fragment = await createTextFragmentAsync(database, text);
      router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: fragment.id } });
      return true;
    } catch (caughtError) {
      console.warn(`[${logTag}] save failed:`, caughtError);
      Alert.alert('Didn’t save', 'Your text is still here. Try again.');
      return false;
    }
  };

  return { shareTextAsync, saveTextAsIdeaAsync };
}
