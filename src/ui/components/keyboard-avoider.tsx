/**
 * ui/components/keyboard-avoider.tsx
 *
 * Keeps what you are typing in view when the keyboard opens, on Android and
 * iOS, for screens and for bottom sheets inside a Modal.
 *
 * Why not React Native's KeyboardAvoidingView: the app draws edge to edge,
 * so on Android the window no longer shrinks for the keyboard, and the
 * built-in view was only turned on for iOS. Its maths also uses the view's
 * position inside its parent, which is wrong under a header or in a sheet.
 *
 * How: when the keyboard shows, this view measures where its bottom edge is
 * in the window and pads its bottom by however much of it the keyboard
 * covers. A scroll view inside then shrinks, and Android scrolls the focused
 * field back into view by itself (a scroll view keeps its focused child on
 * screen when it changes size). If the window did shrink for the keyboard
 * after all, nothing is covered and no padding is added.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, LayoutAnimation, Platform, View, type KeyboardEvent, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';

interface KeyboardAvoiderProps {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** A View that pads its bottom by the part of it the keyboard covers. */
export function KeyboardAvoider({ style, children }: KeyboardAvoiderProps) {
  const viewRef = useRef<ViewInstance>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);

  useEffect(() => {
    const animate = (event: KeyboardEvent | null) => {
      if (Platform.OS === 'ios' && event && event.duration > 10) {
        LayoutAnimation.configureNext(LayoutAnimation.create(event.duration, LayoutAnimation.Types.keyboard, LayoutAnimation.Properties.scaleY));
      }
    };
    const onShow = (event: KeyboardEvent) => {
      const keyboardHeight = event.endCoordinates.height;
      viewRef.current?.measureInWindow((_x, y, _width, height) => {
        // Space between this view's bottom and the bottom of the window (the keyboard rises from there).
        const gapBelow = Math.max(0, Dimensions.get('window').height - (y + height));
        animate(event);
        setKeyboardInset(Math.max(0, keyboardHeight - gapBelow));
      });
    };
    const onHide = (event: KeyboardEvent) => {
      animate(event);
      setKeyboardInset(0);
    };
    const subscriptions = [
      Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  return (
    <View ref={viewRef} style={[style, keyboardInset > 0 && { paddingBottom: keyboardInset }]}>
      {children}
    </View>
  );
}
