/**
 * hooks/use-looping-sound.ts
 *
 * A player for generated loops (metronome, reference tone). It plays
 * alongside the music player rather than replacing it, so a musician can
 * play a song with a click. It doesn't take the lock screen. useAudioPlayer
 * releases the player, and so stops the sound, when the screen closes.
 */

import { useAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useCallback, useState } from 'react';

/** Native property write, kept out of the component (React's no-mutation rule for hook values). */
function applyLoop(player: AudioPlayer): void {
  player.loop = true;
}

/** Plays one looping file at a time. `playingKey` says which (null when stopped). */
export function useLoopingSound(): { playingKey: string | null; playLoop: (key: string, uri: string) => void; stop: () => void } {
  const player = useAudioPlayer();
  const [playingKey, setPlayingKey] = useState<string | null>(null);

  const playLoop = useCallback(
    (key: string, uri: string) => {
      player.replace({ uri });
      applyLoop(player);
      player.play();
      setPlayingKey(key);
    },
    [player]
  );

  const stop = useCallback(() => {
    player.pause();
    setPlayingKey(null);
  }, [player]);

  return { playingKey, playLoop, stop };
}
