/**
 * hooks/use-now.ts
 *
 * Reads the clock once when a screen mounts. Rendering must be pure (React's
 * rules), so screens use this instead of calling Date.now() while rendering.
 * Ages like "3 days ago" don't need to tick live on a screen.
 */

import { useState } from 'react';

/** Epoch ms captured on first render; stable for the life of the component. */
export function useNowMs(): number {
  const [nowMs] = useState(() => Date.now());
  return nowMs;
}
