import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, getRatingColor, getRatingLabel } from '../../theme/colors';

export function RatingBadge({ stars, showLabel = true }: { stars: number | null; showLabel?: boolean }) {
  const { theme } = useTheme();
  const color = getRatingColor(stars, theme);
  const label = getRatingLabel(stars);
  const textOn = stars != null && stars > 0 ? '#06101c' : '#fff';
  return (
    <View style={[styles.badge, { backgroundColor: theme.mode === 'dark' ? 'rgba(8,14,26,0.72)' : 'rgba(12,20,36,0.7)' }]}>
      <View style={[styles.num, { backgroundColor: color }]}>
        <Text style={[styles.numText, { color: textOn }]}>{stars ?? '–'}</Text>
      </View>
      {showLabel ? <Text style={styles.label} numberOfLines={1}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: 999 },
  num: { minWidth: 26, height: 22, paddingHorizontal: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 12, fontWeight: '800' },
  label: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
});
