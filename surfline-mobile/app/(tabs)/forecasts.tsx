import React, { useMemo, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { SPOTS, Spot } from '../../src/data/spotsData';
import { useSpotStore } from '../../src/store/useSpotStore';
import {
  fetchSpotForecast,
  SpotForecastResult,
  HourlyForecast,
} from '../../src/core/parsers/forecastParser';
import {
  getForecastFromCache,
  saveForecastToCache,
} from '../../src/services/storage/forecastCache';
import { RatingPill } from '../../src/components/ui/RatingPill';
import { AppTheme, useTheme, getRatingColor } from '../../src/theme/colors';
import { clock, decimal, madridNow, score, week } from '../../src/core/forecastView';

interface WeekDayForecast {
  key: string;
  offset: number;
  label: string;
  rating: number | null;
  color: string;
}

export default function ForecastsScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedSpotId, selectSpot } = useSpotStore();
  const currentSpot: Spot = SPOTS.find((s) => s.id === selectedSpotId) || SPOTS[0];

  const [forecast, setForecast] = useState<SpotForecastResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [selectedDayOffset, setSelectedDayOffset] = useState(0);

  const now = madridNow();
  const daysMeta = useMemo(() => week(now), [now]);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    (async () => {
      let cached: SpotForecastResult | null = null;
      try {
        cached = await getForecastFromCache(currentSpot.id);
      } catch {
        cached = null;
      }
      if (cached && isMounted) {
        setForecast(cached);
        setLoading(false);
      }

      if (isOfflineMode) {
        if (isMounted) {
          setForecast(cached);
          setLoading(false);
        }
        return;
      }

      try {
        const fresh = await fetchSpotForecast(currentSpot);
        const validHours = fresh.hours.filter((h) => !h.missing);
        const clean = { ...fresh, hours: validHours };
        if (!isMounted) return;
        setForecast(clean);
        setLoading(false);
        saveForecastToCache(clean).catch(() => {});
      } catch {
        if (!isMounted) return;
        setForecast(cached);
        setLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [currentSpot, isOfflineMode]);

  const toggleOffline = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsOfflineMode((v) => !v);
  };

  const selectedDayKey = daysMeta[selectedDayOffset]?.key ?? daysMeta[0].key;
  const hoursForSelectedDay: HourlyForecast[] = (forecast?.hours || []).filter((h) =>
    h.time.startsWith(selectedDayKey)
  );

  const bestHourData: HourlyForecast | undefined = hoursForSelectedDay.reduce<
    HourlyForecast | undefined
  >((best, h) => {
    if (!best) return h;
    return (score(h) ?? -1) > (score(best) ?? -1) ? h : best;
  }, undefined);

  const dayMaxScore = score(bestHourData);

  const weekDays: WeekDayForecast[] = daysMeta.map((d, offset) => {
    const dayHours = (forecast?.hours || []).filter((h) => h.time.startsWith(d.key));
    const dayBest = dayHours.reduce<HourlyForecast | undefined>((best, h) => {
      if (!best) return h;
      return (score(h) ?? -1) > (score(best) ?? -1) ? h : best;
    }, undefined);
    const maxScore = score(dayBest);
    return {
      key: d.key,
      offset,
      label: offset === 0 ? 'HOY' : d.label.slice(0, 6).toUpperCase(),
      rating: maxScore,
      color: getRatingColor(maxScore, theme),
    };
  });

  const windColorFor = (key?: string): string => {
    switch (key) {
      case 'offshore':
      case 'crossoff':
        return theme.wind.offshore;
      case 'onshore':
        return theme.wind.onshore;
      case 'cross':
      case 'crosson':
        return theme.wind.cross;
      case 'glassy':
        return theme.wind.glassy;
      default:
        return theme.textMuted;
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={theme.accent} />
          <Text style={styles.loadingText}>Calculando física de rompiente…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.headerSpot}>
              <Text style={styles.headerSpotName} numberOfLines={1}>
                {currentSpot.name}
              </Text>
              <Text style={styles.headerSpotZone}>{currentSpot.zoneName || currentSpot.zone}</Text>
            </View>
            {dayMaxScore != null ? (
              <RatingPill rating={dayMaxScore} style={styles.bigRatingPill} />
            ) : (
              <Text style={styles.noDataPill}>Sin datos</Text>
            )}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.spotsRow}
          >
            {SPOTS.map((s) => {
              const active = s.id === currentSpot.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    selectSpot(s.id);
                    setSelectedDayOffset(0);
                  }}
                  style={[styles.spotChip, active && styles.spotChipActive]}
                >
                  <Text style={[styles.spotChipText, active && styles.spotChipTextActive]}>
                    {s.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.daysScroll}
          contentContainerStyle={styles.daysContent}
        >
          {weekDays.map((d) => {
            const active = d.offset === selectedDayOffset;
            return (
              <TouchableOpacity
                key={d.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.dayPill, active && styles.dayPillActive]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setSelectedDayOffset(d.offset);
                }}
                activeOpacity={0.75}
              >
                <Text style={[styles.dayPillLabel, active && styles.dayPillLabelActive]}>
                  {d.label}
                </Text>
                <View style={styles.dayPillValue}>
                  <View style={[styles.dayPillDot, { backgroundColor: d.color }]} />
                  <Text style={[styles.dayPillScore, { color: d.color }]}>
                    {d.rating == null ? '–' : d.rating}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroHeightBox}>
              <Text style={styles.heroHeight}>
                {bestHourData ? decimal(bestHourData.surfHeight.mid) : '–'}
                <Text style={styles.heroHeightUnit}> m</Text>
              </Text>
              <Text style={styles.heroSub}>Mejor hora del día</Text>
            </View>
            <View style={styles.heroMeta}>
              <View style={styles.heroMetaRow}>
                <Text style={styles.heroMetaKey}>PERIODO</Text>
                <Text style={styles.heroMetaVal}>
                  {bestHourData ? `${Math.round(bestHourData.period)} s` : 'Sin dato'}
                </Text>
              </View>
              <View style={styles.heroMetaRow}>
                <Text style={styles.heroMetaKey}>SWELL</Text>
                <Text style={styles.heroMetaVal}>
                  {bestHourData ? `${Math.round(bestHourData.waveDirection)}°` : 'Sin dato'}
                </Text>
              </View>
              <View style={styles.heroMetaRow}>
                <Text style={styles.heroMetaKey}>ENERGÍA</Text>
                <Text style={styles.heroMetaVal}>
                  {bestHourData ? `${decimal(bestHourData.energy.powerKwM)} kW/m` : 'Sin dato'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.tableCard}>
          <View style={styles.tableHeader}>
            <Text style={[styles.colHeader, { width: 46 }]}>HORA</Text>
            <Text style={[styles.colHeader, { width: 58 }]}>ALTURA</Text>
            <Text style={[styles.colHeader, { width: 42 }]}>NOTA</Text>
            <Text style={[styles.colHeader, { width: 42 }]}>PER.</Text>
            <Text style={[styles.colHeader, { flex: 1 }]}>VIENTO</Text>
          </View>

          {hoursForSelectedDay.length === 0 ? (
            <View style={styles.emptyTable}>
              <Text style={styles.loadingText}>
                {isOfflineMode
                  ? 'Sin previsión guardada en caché para este spot.'
                  : 'Sin datos horarios disponibles.'}
              </Text>
            </View>
          ) : (
            hoursForSelectedDay.map((h, i) => {
              const s = score(h);
              const rowBackground = i % 2 === 1 ? theme.surface2 : theme.surface;
              return (
                <View key={h.time} style={[styles.tableRow, { backgroundColor: rowBackground }]}>
                  <Text style={styles.colTime}>{clock(h.hour)}</Text>
                  <Text style={styles.colHeight}>{`${decimal(h.surfHeight.mid)} m`}</Text>
                  <View style={styles.colStars}>
                    {s != null ? <RatingPill rating={s} showLabel={false} /> : <Text style={styles.colPeriod}>–</Text>}
                  </View>
                  <Text style={styles.colPeriod}>{`${Math.round(h.period)} s`}</Text>
                  <Text style={[styles.colWind, { color: windColorFor(h.windState.key) }]} numberOfLines={1}>
                    {`${Math.round(h.windSpeed)} km/h ${h.windState.label}`}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.offlineBtn, isOfflineMode && styles.offlineBtnActive]}
          onPress={toggleOffline}
          activeOpacity={0.8}
        >
          <Text style={[styles.offlineBtnText, isOfflineMode && styles.offlineBtnTextActive]}>
            {isOfflineMode ? 'Modo playa activo (caché)' : 'Activar modo playa'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (THEME: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: THEME.bg },
    container: { flex: 1 },
    content: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 },
    header: {
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 12,
      marginBottom: 10,
    },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    headerSpot: { flex: 1, paddingRight: 10 },
    headerSpotName: { fontSize: 22, fontWeight: '800', color: THEME.text, letterSpacing: -0.4 },
    headerSpotZone: { fontSize: 12, color: THEME.textMuted, marginTop: 2 },
    bigRatingPill: { paddingHorizontal: 12, paddingVertical: 8 },
    noDataPill: { fontSize: 12, color: THEME.textMuted, fontWeight: '700' },
    spotsRow: { gap: 6, marginTop: 10 },
    spotChip: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: THEME.line,
      backgroundColor: THEME.surface2,
      justifyContent: 'center',
    },
    spotChipActive: { backgroundColor: THEME.accentMuted, borderColor: THEME.accent },
    spotChipText: { fontSize: 12, fontWeight: '700', color: THEME.textSecondary },
    spotChipTextActive: { color: THEME.accent },
    daysScroll: { marginBottom: 10 },
    daysContent: { gap: 8 },
    dayPill: {
      minHeight: 52,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: THEME.surface2,
      borderWidth: 1,
      borderColor: THEME.line,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 70,
    },
    dayPillActive: { backgroundColor: THEME.surface, borderColor: THEME.accent },
    dayPillLabel: { fontSize: 10, fontWeight: '800', color: THEME.textSecondary, letterSpacing: 0.4 },
    dayPillLabelActive: { color: THEME.text },
    dayPillValue: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
    dayPillDot: { width: 8, height: 8, borderRadius: 4 },
    dayPillScore: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
    heroCard: {
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 14,
      marginBottom: 10,
    },
    heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroHeightBox: { flex: 1 },
    heroHeight: {
      fontSize: 40,
      fontWeight: '800',
      color: THEME.text,
      letterSpacing: -1,
      fontVariant: ['tabular-nums'],
    },
    heroHeightUnit: { fontSize: 18, fontWeight: '600', color: THEME.textSecondary },
    heroSub: { fontSize: 11, color: THEME.textMuted, marginTop: 2 },
    heroMeta: { flex: 1, marginLeft: 12 },
    heroMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
    heroMetaKey: { fontSize: 10, fontWeight: '800', color: THEME.textMuted, letterSpacing: 0.6 },
    heroMetaVal: { fontSize: 13, fontWeight: '700', color: THEME.text, fontVariant: ['tabular-nums'] },
    tableCard: {
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      overflow: 'hidden',
    },
    tableHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 10,
      backgroundColor: THEME.surface2,
      borderBottomWidth: 1,
      borderBottomColor: THEME.line,
    },
    colHeader: { fontSize: 10, fontWeight: '800', color: THEME.textMuted, letterSpacing: 0.4 },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderBottomWidth: 1,
      borderBottomColor: THEME.lineSubtle,
    },
    emptyTable: { padding: 20, alignItems: 'center' },
    colTime: { width: 46, fontSize: 12, fontWeight: '700', color: THEME.text, fontVariant: ['tabular-nums'] },
    colHeight: { width: 58, fontSize: 12, fontWeight: '700', color: THEME.text, fontVariant: ['tabular-nums'] },
    colStars: { width: 42, alignItems: 'center' },
    colPeriod: { width: 42, fontSize: 11, fontWeight: '700', color: THEME.textSecondary, fontVariant: ['tabular-nums'] },
    colWind: { flex: 1, fontSize: 11, fontWeight: '700' },
    loadingBox: { flex: 1, paddingVertical: 60, alignItems: 'center', justifyContent: 'center' },
    loadingText: { color: THEME.textMuted, fontSize: 13, marginTop: 10, textAlign: 'center' },
    bottomBar: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: THEME.line,
      backgroundColor: THEME.bg,
    },
    offlineBtn: {
      minHeight: 44,
      backgroundColor: THEME.surface2,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    offlineBtnActive: { backgroundColor: THEME.accent, borderColor: THEME.accent },
    offlineBtnText: { color: THEME.text, fontSize: 13, fontWeight: '700' },
    offlineBtnTextActive: { color: THEME.mode === 'dark' ? '#04141a' : '#ffffff' },
  });
