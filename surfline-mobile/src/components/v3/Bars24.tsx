import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme, getRatingColor } from '../../theme/colors';

export interface BarHour { label: string; stars: number; }

export function Bars24({ hours, selected, onSelect }: { hours: BarHour[]; selected: number; onSelect: (i: number) => void }) {
  const { theme } = useTheme();
  return (
    <View>
      <View style={styles.bars}>
        {hours.map((h, i) => {
          const active = i === selected;
          const height = 12 + (Math.max(0, Math.min(7, h.stars)) / 7) * 100;
          return (
            <TouchableOpacity key={i} style={styles.barTouch} activeOpacity={0.8}
              accessibilityRole="button" accessibilityLabel={`${h.label} ${Math.round(h.stars)} sobre 7`}
              onPress={() => { Haptics.selectionAsync(); onSelect(i); }}>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { height, backgroundColor: getRatingColor(h.stars), opacity: active ? 1 : 0.75, borderColor: active ? theme.text : 'transparent', borderWidth: active ? 2 : 0 }]} />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.axis}>
        {hours.map((h, i) => (
          <Text key={i} style={[styles.axisText, { color: theme.textFaint }]}>{i % 3 === 0 ? h.label : ''}</Text>
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 120 },
  barTouch: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  barTrack: { flex: 1, justifyContent: 'flex-end' },
  barFill: { borderRadius: 4, minHeight: 4 },
  axis: { flexDirection: 'row', gap: 3, marginTop: 4 },
  axisText: { flex: 1, fontSize: 9, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
