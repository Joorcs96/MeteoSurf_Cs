import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/colors';

interface Stat { label: string; value: string; unit?: string; note?: string }
export function StatsRow({ stats }: { stats: Stat[] }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.row, { borderTopColor: theme.line }]}>
      {stats.map((s, i) => (
        <View key={s.label} style={[styles.stat, { borderRightColor: theme.line }, i === stats.length - 1 ? { borderRightWidth: 0 } : null]}>
          <Text style={[styles.eyebrow, { color: theme.textMuted }]}>{s.label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: theme.text }]}>
            {s.value}{s.unit ? <Text style={[styles.unit, { color: theme.textSecondary }]}> {s.unit}</Text> : null}
          </Text>
          {s.note ? <Text style={[styles.note, { color: theme.textSecondary }]} numberOfLines={1}>{s.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderTopWidth: 1 },
  stat: { flex: 1, paddingVertical: 9, paddingHorizontal: 7, borderRightWidth: 1, minWidth: 0 },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: 6 },
  value: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, fontWeight: '700', letterSpacing: 0 },
  note: { fontSize: 12, marginTop: 4 },
});
