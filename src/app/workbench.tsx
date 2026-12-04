/**
 * app/workbench.tsx
 *
 * The Workbench: the few rescued ideas the user is actively working on.
 * Limited to WORKBENCH_CAPACITY so it never becomes another junk drawer.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { WORKBENCH_CAPACITY } from '@/core/constants';
import { getFragmentsByStateAsync } from '@/data/fragment-repository';
import { useFocusData } from '@/hooks/use-focus-data';
import { useNowMs } from '@/hooks/use-now';
import { FragmentRow } from '@/ui/components/fragment-row';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

export default function WorkbenchScreen() {
  const database = useSQLiteContext();
  const loadWorkbenchAsync = useCallback(() => getFragmentsByStateAsync(database, 'workbench'), [database]);
  const { data: workbenchFragments } = useFocusData(loadWorkbenchAsync);
  const nowMs = useNowMs();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.capacity}>
        {workbenchFragments?.length ?? 0} of {WORKBENCH_CAPACITY}
      </Text>
      {workbenchFragments && workbenchFragments.length === 0 && (
        <Text style={styles.emptyText}>
          Empty. When an old idea comes back and you still like it, tap Rescue and it waits here.
        </Text>
      )}
      <View style={styles.list}>
        {workbenchFragments?.map((fragment) => (
          <FragmentRow
            key={fragment.id}
            fragment={fragment}
            nowMs={nowMs}
            onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: fragment.id } })}
          />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  capacity: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 22 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
});
