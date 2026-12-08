/**
 * ui/motion.ts
 *
 * The app's few animations share these timings and helpers so they feel like
 * one system. The rules:
 * - Short: nothing a user waits on is slower than about a quarter second.
 * - Feedback, not decoration: a press, something appearing, a panel opening.
 * - Native driver only (opacity and transform), so the JavaScript thread
 *   stays free and nothing stutters while music plays.
 * - Off when the phone's "Reduce motion" setting is on.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutAnimation } from 'react-native';

/** Durations in milliseconds. */
export const MOTION_MS = {
  /** Press down / release. */
  press: 90,
  /** Something appearing (mini-player, a banner). */
  enter: 220,
  /** A panel opening or closing in place. */
  layout: 180,
} as const;

/** How far a pressed control shrinks (1 = not at all). */
export const PRESS_SCALE = { button: 0.97, row: 0.985 } as const;

// ── Reduce motion ───────────────────────────────────────────────────

/** Last known "Reduce motion" setting, for code outside React (LayoutAnimation). */
let isReduceMotionOn = false;
const reduceMotionListeners = new Set<() => void>();
let isWatchingReduceMotion = false;

function watchReduceMotion(): void {
  if (isWatchingReduceMotion) return;
  isWatchingReduceMotion = true;
  const update = (isOn: boolean) => {
    isReduceMotionOn = isOn;
    for (const listener of reduceMotionListeners) listener();
  };
  AccessibilityInfo.isReduceMotionEnabled()
    .then(update)
    .catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', update);
}

/** True while the phone asks for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeToReduceMotion, () => isReduceMotionOn);
}

function subscribeToReduceMotion(listener: () => void): () => void {
  watchReduceMotion();
  reduceMotionListeners.add(listener);
  return () => {
    reduceMotionListeners.delete(listener);
  };
}

/**
 * Animates the next layout change (a panel opening, a swatch appearing) with
 * a quick ease. Call it just before the state change. Does nothing when
 * Reduce motion is on.
 */
export function animateNextLayout(): void {
  watchReduceMotion();
  if (isReduceMotionOn) return;
  LayoutAnimation.configureNext(LayoutAnimation.create(MOTION_MS.layout, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
}

// ── Press feedback ──────────────────────────────────────────────────

/**
 * A gentle shrink while a control is held. Spread the handlers onto a
 * Pressable and put `pressStyle` on an Animated.View (or an animated
 * Pressable). `minScale` is how small it gets (PRESS_SCALE).
 */
export function usePressScale(minScale: number) {
  const [pressProgress] = useState(() => new Animated.Value(0));
  const isReduced = useReducedMotion();
  const animateTo = (toValue: number) =>
    Animated.timing(pressProgress, {
      toValue,
      duration: MOTION_MS.press,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  return {
    onPressIn: () => animateTo(1),
    onPressOut: () => animateTo(0),
    pressStyle: isReduced
      ? {
          opacity: pressProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0.7],
          }),
        }
      : {
          opacity: pressProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0.85],
          }),
          transform: [
            {
              scale: pressProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [1, minScale],
              }),
            },
          ],
        },
  };
}

// ── Entrance ────────────────────────────────────────────────────────

/**
 * Fades and lifts a view in once, when it first mounts. Returns a style for
 * an Animated.View. With Reduce motion on it simply appears.
 */
export function useEntrance(liftPx = 8) {
  const [entranceProgress] = useState(() => new Animated.Value(0));
  const isReduced = useReducedMotion();
  useEffect(() => {
    if (isReduced) {
      entranceProgress.setValue(1);
      return;
    }
    Animated.timing(entranceProgress, {
      toValue: 1,
      duration: MOTION_MS.enter,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [entranceProgress, isReduced]);
  return {
    opacity: entranceProgress,
    transform: [
      {
        translateY: entranceProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [liftPx, 0],
        }),
      },
    ],
  };
}
