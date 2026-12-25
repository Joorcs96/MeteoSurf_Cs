import React, { useState } from 'react';
import { Alert, ImageBackground, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SPOTS, Spot } from '../../data/spotsData';
import { useSpotStore } from '../../store/useSpotStore';
import { useTheme, getRatingLabel } from '../../theme/colors';
import { useForecasts } from '../../services/useForecasts';
import { haversineDistance, SpotWithDistance } from '../../services/sensors/useNearestSpots';
import { clock, decimal, score, week } from '../../core/forecastView';
import type { HourlyForecast } from '../../core/parsers/forecastParser';
import { getStreamsForSpot } from '../../core/parsers/streamParser';
import { SpotCard } from './SpotCard';
import { StatsRow } from './StatsRow';
import { DayTabs } from './DayTabs';
import { Bars24 } from './Bars24';
import { DriversGrid } from './DriversGrid';
import { RatingBadge } from './RatingBadge';
import { FactsList } from './FactsList';
import { Fold } from './Fold';
import { SpotCamera } from './SpotCamera';

interface Props {
  spot: Spot;
  home?: boolean;
  nearest?: SpotWithDistance[];
  pressure?: number | null;
}

export function SpotOverview({ spot, home, nearest, pressure }: Props) {
  const { theme, mode, setMode } = useTheme();
  const router = useRouter();
  const { selectSpot, favorites, toggleFavorite } = useSpotStore();
  const { now, forecasts, loading } = useForecasts();
  const [offset, setOffset] = useState(0);
  const [index, setIndex] = useState(0);
  const [camera, setCamera] = useState(false);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);

  const hours = forecasts[spot.id]?.hours ?? [];
  const current = (id: string) => forecasts[id]?.hours.find((item) => item.time === now);
  const h = current(spot.id);

  const days = week(now).map((d) => {
    const list = hours.filter((item) => item.time.startsWith(d.key));
    const peak = list.reduce<HourlyForecast | undefined>((best, item) => {
      const sBest = score(best) ?? -1;
      const sItem = score(item) ?? -1;
      return !best || sItem > sBest ? item : best;
    }, undefined);
    const peakScore = score(peak);
    return {
      ...d,
      list,
      stars: peakScore,
      peak: peak && peakScore != null ? `${peakScore}/7 · ${clock(peak.hour)}` : 'Sin datos',
    };
  });

  const day = days[offset] ?? days[0];
  const next = (home ? hours : day.list).filter((item) => item.time >= now).slice(0, 24);
  const selected = next[index] ?? next[0];

  const hasLoc = Boolean(nearest?.some((s) => s.distanceKm > 0));
  const ordered = home
    ? [...(nearest ?? SPOTS.map((s) => ({ ...s, distanceKm: 0 })))].sort((a, b) =>
        hasLoc
          ? a.distanceKm - b.distanceKm
          : (score(current(b.id)) ?? -1) - (score(current(a.id)) ?? -1)
      )
    : SPOTS.filter((s) => s.id !== spot.id)
        .map((s) => ({
          ...s,
          distanceKm: haversineDistance(spot.lat, spot.lon, s.lat, s.lon),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, 8);

  const hasCamera = getStreamsForSpot(spot.id).length > 0;
  const onPrimaryText = theme.mode === 'dark' ? '#04141a' : '#ffffff';

  const maps = () =>
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}`).catch(
      () => Alert.alert('Aviso', 'No se pudo abrir el mapa.')
    );

  const button = (label: string, press: () => void, primary = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.8}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        press();
      }}
      style={[
        styles.button,
        {
          backgroundColor: primary ? theme.accent : theme.surface2,
          borderColor: primary ? theme.accent : theme.line,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.buttonText, { color: primary ? onPrimaryText : theme.text }]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  const tabs = (
    <DayTabs
      days={days}
      selected={day.key}
      onSelect={(key) => {
        const nextIdx = days.findIndex((d) => d.key === key);
        setOffset(nextIdx >= 0 ? nextIdx : 0);
        setIndex(0);
      }}
    />
  );

  const selectedScore = score(selected);

  return (
    <SafeAreaView edges={home ? ['top', 'left', 'right'] : undefined} style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        ref={scroll}
        stickyHeaderIndices={home ? [] : [1]}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Bloque 0: Cabecera + Héroe compacto (<= 300 px) con spot, nota y OLA/VIENTO/MAREA */}
        <View>
          {home && (
            <View style={styles.row}>
              <Text style={[styles.brand, { color: theme.text }]}>
                MeteoSurf <Text style={{ color: theme.accent }}>Cs</Text>
              </Text>
              {pressure != null && (
                <Text style={[styles.pressure, { color: theme.textMuted }]}>{pressure} hPa</Text>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cambiar tema"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setMode(mode === 'dark' ? 'light' : mode === 'light' ? 'system' : 'dark');
                }}
                style={[styles.themeBtn, { backgroundColor: theme.surface2, borderColor: theme.line }]}
              >
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                  {{ dark: 'Oscuro', light: 'Claro', system: 'Sistema' }[mode]}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={[styles.heroCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <ImageBackground
              source={spot.photo?.thumb ? { uri: spot.photo.thumb } : undefined}
              imageStyle={styles.heroImg}
              style={{ backgroundColor: theme.surface3 }}
            >
              <View style={styles.heroOverlay}>
                <Text style={styles.crumbs} numberOfLines={1}>
                  Costa de Castellón › {spot.zoneName || spot.zone}
                </Text>
                <View style={styles.heroTitleRow}>
                  <Text numberOfLines={2} adjustsFontSizeToFit style={styles.name}>
                    {spot.name}
                  </Text>
                  <RatingBadge stars={score(h)} />
                </View>
              </View>
            </ImageBackground>
            <StatsRow
              stats={[
                { label: 'OLA', value: decimal(h?.surfHeight.mid), unit: 'm', note: h ? `${Math.round(h.period)} s` : 'Sin dato' },
                { label: 'VIENTO', value: h ? String(Math.round(h.windSpeed)) : '–', unit: 'km/h', note: h?.windState.label ?? 'Sin dato' },
                { label: 'MAREA', value: decimal(h?.seaLevel), unit: 'm', note: h?.seaLevel == null ? 'Sin dato' : 'Nivel del mar' },
              ]}
            />
          </View>
        </View>

        {/* Bloque 1: Pestañas de día pegajosas en Ficha */}
        <View style={{ backgroundColor: theme.bg, paddingVertical: home ? 0 : 4 }}>
          {!home && tabs}
        </View>

        {/* Bloque 2: Próximas horas, explicación plegable, cámara, carrusel y ficha plegable */}
        <View>
          <Text style={[styles.heading, { color: theme.text }]}>
            {!home && offset ? day.label : 'Próximas horas'}
          </Text>
          {next.length > 0 ? (
            <Bars24
              key={day.key}
              hours={next.map((item) => ({ label: clock(item.hour), stars: score(item) ?? 0 }))}
              selected={index}
              onSelect={setIndex}
            />
          ) : (
            <Text style={{ color: theme.textMuted, paddingVertical: 8 }}>
              {loading ? 'Cargando previsión…' : 'Sin datos disponibles'}
            </Text>
          )}
          {selected && (
            <Text style={[styles.selSummary, { color: theme.textSecondary }]}>
              {`${clock(selected.hour)} · ${selectedScore ?? '–'}/7 · ${getRatingLabel(selectedScore)} · ${decimal(selected.surfHeight.mid)} m · ${Math.round(selected.windSpeed)} km/h`}
            </Text>
          )}

          <Fold title="Qué explica la nota">
            {selected ? (
              <View style={{ marginBottom: 10 }}>
                <DriversGrid
                  drivers={[
                    { label: 'Ola', value: `${decimal(selected.surfHeight.min)}–${decimal(selected.surfHeight.max)} m`, note: `${decimal(selected.energy.powerKwM)} kW/m` },
                    { label: 'Viento', value: `${Math.round(selected.windSpeed)} km/h`, note: selected.windState.label },
                    { label: 'Marea', value: selected.seaLevel == null ? 'Sin dato' : `${decimal(selected.seaLevel)} m` },
                    { label: 'Periodo', value: `${Math.round(selected.period)} s` },
                    { label: 'Agua', value: selected.water == null ? 'Sin dato' : `${decimal(selected.water)} °C` },
                    { label: 'Mar de fondo', value: selected.swell == null ? 'Sin dato' : `${decimal(selected.swell)} m`, note: `Dirección · ${Math.round(selected.waveDirection)}°` },
                  ]}
                />
              </View>
            ) : (
              <Text style={{ color: theme.textMuted, paddingVertical: 8 }}>Sin datos</Text>
            )}
          </Fold>

          {hasCamera && (
            <View style={{ marginVertical: 6 }}>
              {button(camera ? 'Ocultar cámara' : 'Ver cámara en directo', () => setCamera(!camera))}
              {camera && (
                <View style={{ marginTop: 8 }}>
                  <SpotCamera spot={spot} hour={h} />
                </View>
              )}
            </View>
          )}

          <Text style={[styles.heading, { color: theme.text }]}>
            {home ? 'Playas y rompientes' : 'Spots cercanos'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 10 }}>
            {ordered.map((s) => (
              <SpotCard
                key={s.id}
                spot={s}
                stars={score(current(s.id))}
                distanceKm={s.distanceKm}
                slots={Array.from({ length: 8 }, (_, i) => {
                  const item = forecasts[s.id]?.hours.find(
                    (x) => x.time.startsWith(now.slice(0, 10)) && x.hour === i * 3
                  );
                  return {
                    hourLabel: `${i * 3}h`,
                    stars: score(item),
                    isNow: Math.floor(Number(now.slice(11, 13)) / 3) === i,
                  };
                })}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  if (!home) {
                    router.push({ pathname: '/spot/[id]', params: { id: s.id } });
                    return;
                  }
                  selectSpot(s.id);
                  setOffset(0);
                  setIndex(0);
                  setCamera(false);
                  scroll.current?.scrollTo({ y: 0, animated: false });
                }}
              />
            ))}
          </ScrollView>

          <Fold title={home ? 'Previsión semanal' : 'Resumen del día'}>
            {home && tabs}
            <Text style={{ color: theme.textSecondary, paddingVertical: 10 }}>
              {`${day.label} · ${day.peak}`}
              {day.list.length > 0 &&
                ` · ${decimal(Math.min(...day.list.map((x) => x.surfHeight.min)))}–${decimal(
                  Math.max(...day.list.map((x) => x.surfHeight.max))
                )} m`}
            </Text>
          </Fold>

          <Fold title="Ficha del spot">
            <FactsList
              items={[
                { label: 'Orientación', value: `${spot.facing}°` },
                { label: 'Fondo', value: spot.bottom || '–' },
                { label: 'Nivel', value: spot.level || '–' },
                { label: 'Marea ideal', value: spot.bestTide || '–' },
                { label: 'Mejor oleaje', value: spot.bestSwell || '–' },
                { label: 'Mejor viento', value: spot.bestWind || '–' },
              ]}
            />
            {!!spot.desc && <Text style={[styles.desc, { color: theme.textSecondary }]}>{spot.desc}</Text>}
            {!!spot.hazards && (
              <View style={[styles.hazardBox, { borderColor: theme.danger, backgroundColor: theme.surface }]}>
                <Text style={[styles.hazardText, { color: theme.danger }]}>Aviso · {spot.hazards}</Text>
              </View>
            )}
          </Fold>
        </View>
      </ScrollView>

      {/* Barra fija inferior: botones importantes en la mitad inferior, >= 44 px */}
      <View style={[styles.bottomBar, { backgroundColor: theme.bg, borderTopColor: theme.line }]}>
        {home ? (
          <>
            {button('Ventanas', () => router.push('/ventanas'))}
            {button('Equipo', () => router.push('/equipo'))}
            {button(favorites.includes(spot.id) ? 'Guardado' : 'Guardar', () => toggleFavorite(spot.id))}
            {button('Ficha', () => router.push({ pathname: '/spot/[id]', params: { id: spot.id } }), true)}
          </>
        ) : (
          <>
            {button('Volver', () => router.back())}
            {button(favorites.includes(spot.id) ? 'Guardado' : 'Guardar', () => toggleFavorite(spot.id))}
            {button('Cómo llegar', maps, true)}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6 },
  brand: { flex: 1, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  pressure: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  themeBtn: { minHeight: 44, minWidth: 64, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  heroCard: { borderRadius: 16, overflow: 'hidden', borderWidth: 1 },
  heroImg: { resizeMode: 'cover' },
  heroOverlay: { height: 112, justifyContent: 'flex-end', padding: 12, backgroundColor: 'rgba(5,14,30,0.48)' },
  heroTitleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 2 },
  name: { flex: 1, color: '#fff', fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  crumbs: { fontSize: 11, color: 'rgba(255,255,255,0.9)', fontWeight: '600' },
  heading: { fontSize: 16, fontWeight: '800', marginTop: 8, marginBottom: 4 },
  selSummary: { fontSize: 12, fontWeight: '600', marginTop: 4, marginBottom: 8, fontVariant: ['tabular-nums'] },
  desc: { fontSize: 13, lineHeight: 18, marginVertical: 10 },
  hazardBox: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 10 },
  hazardText: { fontSize: 12, fontWeight: '600' },
  bottomBar: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1 },
  button: { flex: 1, minHeight: 44, minWidth: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1 },
  buttonText: { fontWeight: '700', fontSize: 13 },
});
