import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SPOTS, Spot } from '../src/data/spotsData';
import { useForecasts } from '../src/services/useForecasts';
import { useTheme, getRatingColor } from '../src/theme/colors';
import { SectionHeader } from '../src/components/v3/SectionHeader';
import { RatingBadge } from '../src/components/v3/RatingBadge';
import { clock, decimal, score, week } from '../src/core/forecastView';
import type { HourlyForecast } from '../src/core/parsers/forecastParser';

interface WindowEntry {
  key: string;
  spot: Spot;
  dayLabel: string;
  rangeLabel: string;
  avgScore: number;
  minScore: number;
  best: HourlyForecast;
}

const MIN_FILTERS = [
  { label: 'Todas', min: 0 },
  { label: '≥ 3', min: 3 },
  { label: '≥ 4', min: 4 },
  { label: '≥ 5', min: 5 },
] as const;

export default function VentanasScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { forecasts, now, loading } = useForecasts();
  const [minScore, setMinScore] = useState<number>(0);

  const days = useMemo(() => week(now), [now]);

  const windows = useMemo<WindowEntry[]>(() => {
    const out: WindowEntry[] = [];
    for (const spot of SPOTS) {
      const hs = forecasts[spot.id]?.hours ?? [];
      for (const day of days) {
        const dayHours = hs.filter(
          (h) =>
            h.time.startsWith(day.key) &&
            h.time >= now &&
            !h.missing &&
            (h.daylight ?? (h.hour >= 7 && h.hour <= 20))
        );
        for (let i = 0; i + 2 < dayHours.length; i++) {
          const b0 = dayHours[i];
          const b1 = dayHours[i + 1];
          const b2 = dayHours[i + 2];
          if (b1.hour !== b0.hour + 1 || b2.hour !== b0.hour + 2) continue;
          const scores = [score(b0), score(b1), score(b2)];
          if (scores.some((v) => v == null)) continue;
          const validScores = scores as number[];
          const avg = validScores.reduce((a, b) => a + b, 0) / 3;
          const minS = Math.min(...validScores);
          const block = [b0, b1, b2];
          const best = block.reduce((acc, item) =>
            (score(item) ?? -1) > (score(acc) ?? -1) ? item : acc
          );
          out.push({
            key: `${spot.id}_${b0.time}`,
            spot,
            dayLabel: day.label,
            rangeLabel: `${clock(b0.hour)}–${clock(b2.hour + 1)}`,
            avgScore: avg,
            minScore: minS,
            best,
          });
        }
      }
    }
    // Una mejor ventana por spot y día para evitar repetir franjas solapadas
    const bestBySpotDay = new Map<string, WindowEntry>();
    for (const entry of out) {
      const k = `${entry.spot.id}_${entry.dayLabel}`;
      const prev = bestBySpotDay.get(k);
      if (!prev || entry.avgScore > prev.avgScore) {
        bestBySpotDay.set(k, entry);
      }
    }
    return Array.from(bestBySpotDay.values())
      .filter((w) => Math.round(w.avgScore) >= minScore)
      .sort((a, b) => b.avgScore - a.avgScore || b.minScore - a.minScore)
      .slice(0, 20);
  }, [forecasts, days, now, minScore]);

  const calendarRows = useMemo(() => {
    return SPOTS.map((spot) => {
      const hs = forecasts[spot.id]?.hours ?? [];
      const cells = days.map((day) => {
        const dayHours = hs.filter(
          (h) =>
            h.time.startsWith(day.key) &&
            !h.missing &&
            (h.daylight ?? (h.hour >= 7 && h.hour <= 20))
        );
        const best = dayHours.reduce<HourlyForecast | undefined>((acc, item) => {
          if (!acc) return item;
          return (score(item) ?? -1) > (score(acc) ?? -1) ? item : acc;
        }, undefined);
        return score(best);
      });
      return { spot, cells };
    });
  }, [forecasts, days]);

  const onPrimaryText = theme.mode === 'dark' ? '#04141a' : '#ffffff';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]}>Mejores ventanas</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Mejores franjas de 3 h de luz en los próximos 7 días.
        </Text>

        {/* Filtros de nota mínima en fila horizontal */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {MIN_FILTERS.map((f) => {
            const active = minScore === f.min;
            return (
              <TouchableOpacity
                key={f.label}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setMinScore(f.min);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surface2,
                    borderColor: active ? theme.accent : theme.line,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? onPrimaryText : theme.textSecondary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <SectionHeader title={`Ranking (${windows.length})`} />
        {windows.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              {loading ? 'Cargando previsión de los spots…' : 'Sin ventanas que cumplan este filtro.'}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carousel}
          >
            {windows.map((w) => {
              const rounded = Math.round(w.avgScore);
              return (
                <TouchableOpacity
                  key={w.key}
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  style={[
                    styles.winCard,
                    { backgroundColor: theme.surface, borderColor: theme.line },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    router.push({ pathname: '/spot/[id]', params: { id: w.spot.id } });
                  }}
                >
                  <View style={styles.winTop}>
                    <View style={{ flex: 1, paddingRight: 6 }}>
                      <Text style={[styles.winSpot, { color: theme.text }]} numberOfLines={1}>
                        {w.spot.name}
                      </Text>
                      <Text style={[styles.winZone, { color: theme.textMuted }]} numberOfLines={1}>
                        {w.spot.zoneName || w.spot.zone}
                      </Text>
                    </View>
                    <RatingBadge stars={rounded} showLabel={false} />
                  </View>
                  <Text style={[styles.winTime, { color: theme.accent }]}>
                    {w.dayLabel} · {w.rangeLabel}
                  </Text>
                  <Text style={[styles.winMeta, { color: theme.textSecondary }]}>
                    {decimal(w.best.surfHeight.min)}–{decimal(w.best.surfHeight.max)} m ·{' '}
                    {Math.round(w.best.windSpeed)} km/h
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        <SectionHeader title="Calendario spot × día" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View style={styles.calRow}>
              <Text style={[styles.calHead, { width: 120, color: theme.textMuted }]}>Spot</Text>
              {days.map((d) => (
                <Text
                  key={d.key}
                  style={[styles.calHead, { width: 48, textAlign: 'center', color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {d.label.slice(0, 6)}
                </Text>
              ))}
            </View>
            {calendarRows.map((r) => (
              <TouchableOpacity
                key={r.spot.id}
                accessibilityRole="button"
                activeOpacity={0.75}
                style={[styles.calRow, styles.calTouchRow]}
                onPress={() => router.push({ pathname: '/spot/[id]', params: { id: r.spot.id } })}
              >
                <Text style={[styles.calSpot, { width: 120, color: theme.text }]} numberOfLines={1}>
                  {r.spot.name}
                </Text>
                {r.cells.map((v, i) => (
                  <View
                    key={`${r.spot.id}_${i}`}
                    style={[
                      styles.calCell,
                      { backgroundColor: v == null ? theme.surface3 : getRatingColor(v, theme) },
                    ]}
                  >
                    <Text
                      style={[
                        styles.calCellText,
                        { color: v == null ? theme.textMuted : v === 0 ? '#ffffff' : '#06101c' },
                      ]}
                    >
                      {v == null ? '–' : v}
                    </Text>
                  </View>
                ))}
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </ScrollView>

      <View style={[styles.bottomBar, { backgroundColor: theme.bg, borderTopColor: theme.line }]}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.bottomBtn, { backgroundColor: theme.surface2, borderColor: theme.line }]}
        >
          <Text style={[styles.bottomBtnText, { color: theme.text }]}>Volver</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.push('/equipo')}
          style={[styles.bottomBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
        >
          <Text style={[styles.bottomBtnText, { color: onPrimaryText }]}>Mi equipo</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: 13, marginTop: 2, marginBottom: 10 },
  filterRow: { gap: 8, marginBottom: 12 },
  filterChip: {
    minHeight: 44,
    minWidth: 58,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 12 },
  carousel: { gap: 10, paddingBottom: 10 },
  winCard: {
    width: 224,
    minHeight: 96,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  winTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  winSpot: { fontSize: 15, fontWeight: '800' },
  winZone: { fontSize: 11, marginTop: 1 },
  winTime: { fontSize: 13, fontWeight: '700', marginTop: 8, fontVariant: ['tabular-nums'] },
  winMeta: { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  calRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  calTouchRow: { minHeight: 44 },
  calHead: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  calSpot: { fontSize: 13, fontWeight: '700', paddingRight: 8 },
  calCell: {
    width: 42,
    height: 36,
    borderRadius: 8,
    marginHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calCellText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bottomBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  bottomBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBtnText: { fontSize: 13, fontWeight: '700' },
});
