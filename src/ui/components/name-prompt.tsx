/**
 * ui/components/name-prompt.tsx
 *
 * A small centred dialog with one text field, for naming or renaming a
 * playlist. (React Native's Alert.prompt is iOS-only.)
 */

import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

interface NamePromptProps {
  isVisible: boolean;
  title: string;
  initialName?: string;
  confirmLabel: string;
  maxLength: number;
  onConfirm: (name: string) => void;
  onClose: () => void;
}

/** One-field naming dialog. Remounts its text each time it opens. */
export function NamePrompt(props: NamePromptProps) {
  return (
    <Modal visible={props.isVisible} transparent animationType="fade" onRequestClose={props.onClose}>
      {props.isVisible && <PromptBody {...props} />}
    </Modal>
  );
}

function PromptBody({ title, initialName = '', confirmLabel, maxLength, onConfirm, onClose }: NamePromptProps) {
  const [name, setName] = useState(initialName);
  const canConfirm = name.trim().length > 0;
  const confirm = () => {
    if (!canConfirm) return;
    onConfirm(name.trim());
    onClose();
  };
  return (
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.dialog}>
        <Text style={TYPE.sectionTitle}>{title}</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          autoFocus
          maxLength={maxLength}
          placeholder="Name"
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="done"
          onSubmitEditing={confirm}
          accessibilityLabel={title}
        />
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canConfirm }} onPress={confirm} hitSlop={8} disabled={!canConfirm}>
            <Text style={[styles.confirm, !canConfirm && styles.disabled]}>{confirmLabel}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: SPACING.lg, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  dialog: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.md },
  input: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.lg },
  cancel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  confirm: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  disabled: { opacity: 0.4 },
});
