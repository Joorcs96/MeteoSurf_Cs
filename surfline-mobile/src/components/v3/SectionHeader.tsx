import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/colors';

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { theme } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      {action && onAction ? (
        <TouchableOpacity onPress={onAction} style={styles.actionBtn} accessibilityRole="button">
          <Text style={[styles.link, { color: theme.accent }]}>{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, marginTop: 4 },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  actionBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 4 },
  link: { fontSize: 14, fontWeight: '700' },
});
