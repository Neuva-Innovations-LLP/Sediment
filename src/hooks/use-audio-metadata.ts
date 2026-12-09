/**
 * hooks/use-audio-metadata.ts
 *
 * The tags of one recording (artist, album, key, tempo, cover…), read in the
 * background. Returns null while reading and for files without readable tags.
 * Reads again when Sediment rewrites the file's tags.
 */

import { useEffect, useState } from 'react';

import { getAudioMetadataAsync, subscribeToMetadataChanges, type AudioMetadata } from '@/services/audio-metadata';

/** Tags for a relative audio path (or null to read nothing). */
export function useAudioMetadata(audioPath: string | null | undefined): AudioMetadata | null {
  const [loaded, setLoaded] = useState<{ audioPath: string; metadata: AudioMetadata | null } | null>(null);
  const [readCount, setReadCount] = useState(0);

  useEffect(() => {
    if (!audioPath) return;
    return subscribeToMetadataChanges((changedPath) => {
      if (changedPath === audioPath) setReadCount((count) => count + 1);
    });
  }, [audioPath]);

  useEffect(() => {
    if (!audioPath) return;
    let isCurrent = true;
    void getAudioMetadataAsync(audioPath).then((metadata) => {
      if (isCurrent) setLoaded({ audioPath, metadata });
    });
    return () => {
      isCurrent = false;
    };
  }, [audioPath, readCount]);

  // Ignore a result that belongs to the previous path while the new one loads.
  return loaded && loaded.audioPath === audioPath ? loaded.metadata : null;
}
