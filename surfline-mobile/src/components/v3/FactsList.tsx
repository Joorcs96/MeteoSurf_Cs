import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/colors';

export function FactsList({ items }: { items: { label: string; value: string }[] }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.wrap, { borderColor: theme.line }]}>
      {items.map((it) => (
        <View key={it.label} style={[styles.item, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.label, { color: theme.textMuted }]}>{it.label}</Text>
          <Text style={[styles.value, { color: theme.text }]}>{it.value}</Text>
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 1, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  item: { width: '49.5%', padding: 12 },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  value: { fontSize: 14, fontWeight: '600', marginTop: 4 },
});
