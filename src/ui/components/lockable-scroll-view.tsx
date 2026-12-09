/**
 * ui/components/lockable-scroll-view.tsx
 *
 * A ScrollView that a slider inside it can hold still while it is dragged.
 *
 * Why: on Android the native scroll view takes over a touch as soon as the
 * finger moves a few pixels, whatever the JS responder says. So dragging the
 * equaliser, the colour picker or a position bar also scrolled the screen.
 * Sliders call `useScrollLock().lock()` when a drag starts and `unlock()` when
 * it ends; every LockableScrollView above them stops scrolling in between.
 * Outside a LockableScrollView the hook does nothing, so sliders work anywhere.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState, type Ref } from 'react';
import { ScrollView, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

/** What a slider uses. */
export interface ScrollLock {
  lock: () => void;
  unlock: () => void;
}

const NO_LOCK: ScrollLock = { lock: () => undefined, unlock: () => undefined };

const ScrollLockContext = createContext<ScrollLock>(NO_LOCK);

/** Locks the scroll views around the calling component. Call unlock exactly once per lock. */
export function useScrollLock(): ScrollLock {
  return useContext(ScrollLockContext);
}

/** Drop-in ScrollView that stops scrolling while a child slider holds the lock. */
export function LockableScrollView({ scrollEnabled = true, ref, ...props }: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const parentLock = useScrollLock();
  const [lockCount, setLockCount] = useState(0);
  // Kept in a ref too, so a lock and an unlock in the same frame can't cancel out wrongly.
  const lockCountRef = useRef(0);

  const lock = useCallback(() => {
    lockCountRef.current += 1;
    setLockCount(lockCountRef.current);
    parentLock.lock();
  }, [parentLock]);
  const unlock = useCallback(() => {
    if (lockCountRef.current === 0) return;
    lockCountRef.current -= 1;
    setLockCount(lockCountRef.current);
    parentLock.unlock();
  }, [parentLock]);
  const scrollLock = useMemo(() => ({ lock, unlock }), [lock, unlock]);

  return (
    <ScrollLockContext.Provider value={scrollLock}>
      <ScrollView ref={ref} {...props} scrollEnabled={scrollEnabled && lockCount === 0} />
    </ScrollLockContext.Provider>
  );
}

/**
 * For a slider: `begin()` on grant, `end()` on release or terminate. Safe to
 * call end more than once; the lock is released only once per begin.
 */
export function useDragScrollLock(): { begin: () => void; end: () => void } {
  const scrollLock = useScrollLock();
  const isHoldingRef = useRef(false);
  return useMemo(
    () => ({
      begin: () => {
        if (isHoldingRef.current) return;
        isHoldingRef.current = true;
        scrollLock.lock();
      },
      end: () => {
        if (!isHoldingRef.current) return;
        isHoldingRef.current = false;
        scrollLock.unlock();
      },
    }),
    [scrollLock]
  );
}
