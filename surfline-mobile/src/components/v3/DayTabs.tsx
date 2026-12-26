import React from 'react';
import { ScrollView, TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme, getRatingColor } from '../../theme/colors';

export interface DayTab { key: string; label: string; stars: number | null; peak: string }
export function DayTabs({ days, selected, onSelect }: { days: DayTab[]; selected: string; onSelect: (k: string) => void }) {
  const { theme } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {days.map((d) => {
        const active = d.key === selected;
        return (
          <TouchableOpacity
            key={d.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSelect(d.key);
            }}
            activeOpacity={0.8}
            style={[styles.tab, { backgroundColor: theme.surface, borderColor: active ? theme.accent : theme.line }, active && { shadowColor: theme.accent, shadowOpacity: 0.35, shadowRadius: 8, elevation: 2 }]}
          >
            <Text style={[styles.day, { color: active ? theme.text : theme.textSecondary }]}>{d.label}</Text>
            <View style={styles.pkRow}>
              <View style={[styles.dot, { backgroundColor: getRatingColor(d.stars, theme) }]} />
              <Text style={[styles.pk, { color: theme.textMuted }]}>{d.peak}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  tab: { minHeight: 48, minWidth: 96, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1, justifyContent: 'center' },
  day: { fontSize: 12, fontWeight: '700' },
  pkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pk: { fontSize: 12 },
});
