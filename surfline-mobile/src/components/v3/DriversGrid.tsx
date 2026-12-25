import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/colors';

export interface Driver { label: string; value: string; note?: string }
export function DriversGrid({ drivers }: { drivers: Driver[] }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.grid, { borderColor: theme.line }]}>
      {drivers.map((d) => (
        <View key={d.label} style={[styles.cell, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.label, { color: theme.textMuted }]}>{d.label}</Text>
          <Text style={[styles.value, { color: theme.text }]}>{d.value}</Text>
          {d.note ? <Text style={[styles.note, { color: theme.textSecondary }]}>{d.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 1, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  cell: { width: '49.5%', padding: 12, borderWidth: 0 },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  value: { fontSize: 16, fontWeight: '700', marginTop: 4, fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, marginTop: 2 },
});
