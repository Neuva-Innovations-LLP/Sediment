/**
 * ui/components/color-picker.tsx
 *
 * A visual colour picker for the custom accent: a square for saturation
 * (left → right) and brightness (top → bottom), and a hue bar under it. Drag
 * either; the hex code updates as you go. Drawn with react-native-svg
 * gradients, touch handled with the responder system (no extra library).
 */

import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { hexToHsv, hsvToHex, type HsvColor } from '@/core/colors';
import { useDragScrollLock } from '@/ui/components/lockable-scroll-view';
import { RADIUS, SPACING } from '@/ui/theme';

interface ColorPickerProps {
  /** Starting colour ("#rrggbb"). Read once; the picker then keeps its own hue. */
  initialHex: string;
  onChange: (hexColor: string) => void;
}

/** Height of the saturation/brightness square. */
const SQUARE_HEIGHT = 168;
/** Height of the hue bar. */
const HUE_BAR_HEIGHT = 26;
/** Thumb diameter. */
const THUMB_SIZE = 22;

/** Hue stops for the rainbow bar (every 60°). */
const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360];

/** Square plus hue bar. */
export function ColorPicker({ initialHex, onChange }: ColorPickerProps) {
  // Hue is kept separately so dragging to grey or black doesn't lose it.
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(initialHex));
  const [width, setWidth] = useState(0);
  const dragLock = useDragScrollLock();

  const update = (nextHsv: HsvColor) => {
    setHsv(nextHsv);
    onChange(hsvToHex(nextHsv));
  };

  const ratioFrom = (position: number, size: number) => (size > 0 ? Math.min(Math.max(position / size, 0), 1) : 0);

  const handleSquareTouch = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    update({ hue: hsv.hue, saturation: ratioFrom(locationX, width), value: 1 - ratioFrom(locationY, SQUARE_HEIGHT) });
  };
  const handleHueTouch = (event: GestureResponderEvent) => {
    update({ ...hsv, hue: ratioFrom(event.nativeEvent.locationX, width) * 359.9 });
  };

  const pureHueHex = hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 });
  const currentHex = hsvToHex(hsv);

  return (
    <View style={styles.picker} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
      <View
        style={styles.square}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          dragLock.begin();
          handleSquareTouch(event);
        }}
        onResponderMove={handleSquareTouch}
        onResponderRelease={dragLock.end}
        onResponderTerminate={dragLock.end}
        accessibilityLabel="Saturation and brightness"
        accessibilityRole="adjustable"
      >
        {width > 0 && (
          <Svg width={width} height={SQUARE_HEIGHT} pointerEvents="none">
            <Defs>
              <LinearGradient id="whiteToClear" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#ffffff" stopOpacity="1" />
                <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="clearToBlack" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                <Stop offset="1" stopColor="#000000" stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={width} height={SQUARE_HEIGHT} fill={pureHueHex} />
            <Rect x={0} y={0} width={width} height={SQUARE_HEIGHT} fill="url(#whiteToClear)" />
            <Rect x={0} y={0} width={width} height={SQUARE_HEIGHT} fill="url(#clearToBlack)" />
          </Svg>
        )}
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            { left: hsv.saturation * width - THUMB_SIZE / 2, top: (1 - hsv.value) * SQUARE_HEIGHT - THUMB_SIZE / 2, backgroundColor: currentHex },
          ]}
        />
      </View>

      <View
        style={styles.hueBar}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          dragLock.begin();
          handleHueTouch(event);
        }}
        onResponderMove={handleHueTouch}
        onResponderRelease={dragLock.end}
        onResponderTerminate={dragLock.end}
        accessibilityLabel="Hue"
        accessibilityRole="adjustable"
      >
        {width > 0 && (
          <Svg width={width} height={HUE_BAR_HEIGHT} pointerEvents="none">
            <Defs>
              <LinearGradient id="hues" x1="0" y1="0" x2="1" y2="0">
                {HUE_STOPS.map((hue) => (
                  <Stop key={hue} offset={hue / 360} stopColor={hsvToHex({ hue, saturation: 1, value: 1 })} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={width} height={HUE_BAR_HEIGHT} rx={HUE_BAR_HEIGHT / 2} fill="url(#hues)" />
          </Svg>
        )}
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: (hsv.hue / 360) * width - THUMB_SIZE / 2, top: (HUE_BAR_HEIGHT - THUMB_SIZE) / 2, backgroundColor: pureHueHex }]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: SPACING.md },
  square: { height: SQUARE_HEIGHT, borderRadius: RADIUS.md, overflow: 'hidden' },
  hueBar: { height: HUE_BAR_HEIGHT },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 3,
    borderColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});
