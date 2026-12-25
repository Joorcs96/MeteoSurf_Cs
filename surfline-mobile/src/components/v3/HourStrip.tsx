import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, getRatingColor } from '../../theme/colors';

interface Slot { hourLabel: string; stars: number | null; isNow?: boolean }

export function HourStrip({ slots }: { slots: Slot[] }) {
  const { theme } = useTheme();
  return (
    <View>
      <View style={styles.row}>
        {slots.map((s, i) => (
          <View key={i} style={styles.cell}>
            <View
              style={[
                styles.bar,
                { backgroundColor: s.stars == null ? theme.surface3 : getRatingColor(s.stars, theme) },
                s.isNow ? { borderWidth: 2, borderColor: theme.text } : null,
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.row}>
        {slots.map((s, i) => (
          <Text key={i} style={[styles.label, { color: theme.textFaint }]}>{s.hourLabel}</Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3 },
  cell: { flex: 1 },
  bar: { height: 14, borderRadius: 3 },
  label: { flex: 1, fontSize: 10, textAlign: 'center', marginTop: 4, fontVariant: ['tabular-nums'] },
});
