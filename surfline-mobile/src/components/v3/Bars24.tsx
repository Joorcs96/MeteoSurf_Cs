import React from 'react';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme, getRatingColor } from '../../theme/colors';

export interface BarHour { label: string; stars: number; }

export function Bars24({ hours, selected, onSelect }: { hours: BarHour[]; selected: number; onSelect: (i: number) => void }) {
  const { theme } = useTheme();
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bars}>
        {hours.map((h, i) => {
          const active = i === selected;
          const height = 12 + (Math.max(0, Math.min(7, h.stars)) / 7) * 54;
          return (
            <TouchableOpacity key={i} style={styles.barTouch} activeOpacity={0.8}
              accessibilityState={{selected: active}} accessibilityRole="button" accessibilityLabel={`${h.label} ${Math.round(h.stars)} sobre 7`}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onSelect(i); }}>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { height, backgroundColor: getRatingColor(h.stars, theme), opacity: active ? 1 : 0.75, borderColor: active ? theme.text : 'transparent', borderWidth: active ? 2 : 0 }]} />
              </View>
            <Text style={[styles.axisText, {color: active ? theme.accent : theme.textSecondary}]}>{h.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 92 },
  barTouch: { width: 44, paddingHorizontal: 4, height: 92, justifyContent: 'flex-end' },
  barTrack: { flex: 1, justifyContent: 'flex-end' },
  barFill: { borderRadius: 4, minHeight: 4 },
  axisText: { marginTop: 4, fontSize: 12, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
