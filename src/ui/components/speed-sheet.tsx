/**
 * ui/components/speed-sheet.tsx
 *
 * The one speed picker, used by Now Playing and by the player on a song's
 * page, so both offer the same speeds (engines/practice.ts PLAYBACK_SPEEDS)
 * with the same wording. Pitch is kept at every speed.
 */

import { formatSpeed, PLAYBACK_SPEEDS } from '@/engines/practice';
import { OptionSheet } from '@/ui/components/option-sheet';

interface SpeedSheetProps {
  isVisible: boolean;
  speed: number;
  onSelect: (speed: number) => void;
  onClose: () => void;
}

/** Bottom sheet listing the playback speeds. */
export function SpeedSheet({ isVisible, speed, onSelect, onClose }: SpeedSheetProps) {
  return (
    <OptionSheet
      isVisible={isVisible}
      title="Speed"
      note="Pitch stays the same at every speed."
      options={PLAYBACK_SPEEDS.map((option) => ({ label: formatSpeed(option), isSelected: option === speed, onSelect: () => onSelect(option) }))}
      onClose={onClose}
    />
  );
}
