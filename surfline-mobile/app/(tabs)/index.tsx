import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, SafeAreaView, ImageBackground } from 'react-native';
import { useRouter } from 'expo-router';
import { SPOTS, Spot } from '../../src/data/spotsData';
import { useSpotStore } from '../../src/store/useSpotStore';
import { useNearestSpots } from '../../src/services/sensors/useNearestSpots';
import { fetchSpotForecast, generateOfflineForecast, SpotForecastResult, HourlyForecast } from '../../src/core/parsers/forecastParser';
import { getForecastFromCache, saveForecastToCache } from '../../src/services/storage/forecastCache';
import { useTheme, getRatingColor, getRatingLabel } from '../../src/theme/colors';
import { SpotCard } from '../../src/components/v3/SpotCard';
import { StatsRow } from '../../src/components/v3/StatsRow';
import { Bars24 } from '../../src/components/v3/Bars24';
import { DriversGrid } from '../../src/components/v3/DriversGrid';
import { SectionHeader } from '../../src/components/v3/SectionHeader';
import { RatingBadge } from '../../src/components/v3/RatingBadge';

function fmtH(m?: number | null) { return m == null || !Number.isFinite(m) ? '–' : m.toFixed(1).replace('.', ','); }
function windNote(speed?: number) {
  if (speed == null) return '–';
  if (speed < 10) return 'flojo';
  if (speed < 20) return 'moderado';
  return 'fuerte';
}

export default function SpotsScreen() {
  const { selectedSpotId, selectSpot, favorites, toggleFavorite } = useSpotStore();
  const { spots: nearestSpots, pressureHpa } = useNearestSpots();
  const router = useRouter();
  const { theme, mode, setMode } = useTheme();

  const [forecasts, setForecasts] = useState<Record<string, SpotForecastResult>>({});
  const [barIndex, setBarIndex] = useState(0);

  const currentSpot: Spot = SPOTS.find((s) => s.id === selectedSpotId) || SPOTS[0];

  useEffect(() => {
    let mounted = true;
    const load = async (spot: Spot) => {
      try {
        const cached = await getForecastFromCache(spot.id);
        if (cached && mounted) setForecasts((p) => ({ ...p, [spot.id]: cached }));
        const fresh = await fetchSpotForecast(spot);
        if (!mounted) return;
        setForecasts((p) => ({ ...p, [spot.id]: fresh }));
        saveForecastToCache(fresh).catch(() => {});
      } catch {
        if (!mounted) return;
        setForecasts((p) => (p[spot.id] ? p : { ...p, [spot.id]: generateOfflineForecast(spot) }));
      }
    };
    load(currentSpot);
    // cargar el resto en segundo plano para carrusel/ventanas
    SPOTS.forEach((s) => { if (s.id !== currentSpot.id) load(s); });
    return () => { mounted = false; };
  }, [currentSpot.id]);

  const forecast = forecasts[currentSpot.id] || null;
  const today: HourlyForecast[] = (forecast?.hours || []).slice(0, 24);
  const nowHour = new Date().getHours();
  const nowH = today[nowHour] || today[0];
  const bestToday = today.reduce<HourlyForecast | undefined>((b, h) => (!b || h.rating.stars > b.rating.stars ? h : b), undefined);

  const carouselSpots = useMemo(() => {
    const withScore = SPOTS.map((s) => {
      const h = (forecasts[s.id]?.hours || []).slice(0, 24);
      const now = h[nowHour] || h[0];
      const dist = nearestSpots.find((n) => n.id === s.id)?.distanceKm;
      return { spot: s, stars: now?.rating.stars ?? 0, dist };
    });
    const hasDist = withScore.some((x) => x.dist != null && x.dist > 0);
    return withScore.sort((a, b) => hasDist && a.dist != null && b.dist != null
      ? (b.stars - a.stars) || (a.dist - b.dist)
      : (b.stars - a.stars));
  }, [forecasts, nearestSpots, nowHour]);

  const slotsFor = (spotId: string) => {
    const hs = (forecasts[spotId]?.hours || []).slice(0, 24);
    return [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({
      hourLabel: `${h}h`,
      stars: hs[h]?.rating?.stars ?? null,
      isNow: h === Math.floor(nowHour / 3) * 3,
    }));
  };

  const bars = today.slice(0, 24).map((h) => ({ label: `${String(h.hour).padStart(2, '0')}h`, stars: h.rating.stars }));
  const sel = today[Math.min(barIndex, Math.max(0, today.length - 1))] || nowH;
  const selHeight = sel ? `${fmtH(sel.surfHeight.min)}-${fmtH(sel.surfHeight.max)} m` : 'Sin dato';

  const onSelectSpot = (id: string) => { selectSpot(id); setBarIndex(Math.max(0, nowHour)); };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topbar}>
          <View>
            <Text style={[styles.logo, { color: theme.text }]}>MeteoSurf <Text style={{ color: theme.accent }}>Cs</Text></Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>Costa de Castellón</Text>
          </View>
          <TouchableOpacity onPress={() => setMode(mode === 'dark' ? 'light' : 'dark')} style={[styles.modeBtn, { borderColor: theme.line, backgroundColor: theme.surface2 }]}>
            <Text style={[styles.modeBtnText, { color: theme.textSecondary }]}>{mode === 'dark' ? 'Claro' : 'Oscuro'}</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.hero, { backgroundColor: theme.surface, borderColor: theme.line }]}> 
          <ImageBackground source={currentSpot.photo?.thumb ? { uri: currentSpot.photo.thumb } : undefined} style={styles.heroPhoto} imageStyle={{ borderTopLeftRadius: 18, borderTopRightRadius: 18 }}>
            <View style={styles.heroOverlay} />
            <View style={styles.heroInner}>
              <Text style={styles.crumbs}>COSTA DE CASTELLÓN · {(currentSpot.zoneName || currentSpot.zone).toUpperCase()}</Text>
              <View style={{flexDirection:'row', justifyContent:'space-between', alignItems:'flex-end', gap:8}}>
                <Text style={styles.heroName}>{currentSpot.name}</Text>
                <RatingBadge stars={nowH?.rating.stars ?? 0} />
              </View>
              <View style={styles.heroRow}>
                <TouchableOpacity onPress={() => router.push(`/spot/${currentSpot.id}`)} style={styles.openBtn}>
                  <Text style={styles.openBtnText}>Abrir ficha</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => toggleFavorite(currentSpot.id)} style={styles.favBtn}>
                  <Text style={styles.favText}>{favorites.includes(currentSpot.id) ? 'Guardado' : 'Guardar'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ImageBackground>
          <StatsRow stats={[
            { label: 'OLA', value: nowH ? fmtH(nowH.surfHeight.min)+'-'+fmtH(nowH.surfHeight.max) : '–', unit: 'm', note: nowH ? 'periodo ' + (nowH.period?.toFixed(0) ?? '–') + ' s' : 'Sin dato' },
            { label: 'VIENTO', value: nowH ? String(Math.round(nowH.windSpeed)) : '–', unit: 'km/h', note: nowH ? nowH.windState.label : '–' },
            { label: 'MAR', value: nowH ? Math.round(nowH.waveDirection)+'°' : '–', unit: '', note: nowH ? nowH.energy.powerKwM.toFixed(1) + ' kW/m' : '–' },
          ]} />
          <View style={{paddingHorizontal:14, paddingTop:10, paddingBottom:12}}>
            <Text style={[styles.blockHint, { color: theme.textMuted, marginBottom:8 }]}>Próximas horas · toca una barra</Text>
            {bars.length > 0 ? <Bars24 hours={bars.slice(0,24)} selected={Math.min(barIndex, 23)} onSelect={setBarIndex} /> : <Text style={{ color: theme.textMuted }}>Sin datos de previsión.</Text>}
            <Text style={[styles.selTitle, { color: theme.text, marginTop:10, marginBottom:0 }]}>
              {(today[Math.min(barIndex, Math.max(0,today.length-1))] ? String(today[Math.min(barIndex, Math.max(0,today.length-1))].hour).padStart(2,'0')+':00' : '–') + ' · ' + (today[Math.min(barIndex, Math.max(0,today.length-1))] ? getRatingLabel(today[Math.min(barIndex, Math.max(0,today.length-1))].rating.stars) : 'Sin dato')}
            </Text>
          </View>
        </View>

        <SectionHeader title="Más spots" action="Ver previsión" onAction={() => router.push('/(tabs)/forecasts')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
          {carouselSpots.slice(0, 10).map(({ spot, stars, dist }) => (
            <SpotCard key={spot.id} spot={spot} stars={stars} distanceKm={dist} slots={slotsFor(spot.id)} onPress={() => onSelectSpot(spot.id)} />
          ))}
        </ScrollView>

        <SectionHeader title="Accesos rápidos" />
        <View style={styles.quickRow}>
          <TouchableOpacity style={[styles.quickBtn, { backgroundColor: theme.surface2, borderColor: theme.line }]} onPress={() => router.push('/ventanas')}>
            <Text style={[styles.quickTitle, { color: theme.text }]}>Mejores ventanas</Text>
            <Text style={[styles.quickSub, { color: theme.textMuted }]}>Cuándo y dónde entrar</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.quickBtn, { backgroundColor: theme.surface2, borderColor: theme.line }]} onPress={() => router.push('/equipo')}>
            <Text style={[styles.quickTitle, { color: theme.text }]}>Mi equipo</Text>
            <Text style={[styles.quickSub, { color: theme.textMuted }]}>Tablas y encaje</Text>
          </TouchableOpacity>
        </View>

        {pressureHpa ? <Text style={[styles.pressure, { color: theme.textFaint }]}>Presión local {pressureHpa} hPa</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  topbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  logo: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: 12, marginTop: 2 },
  modeBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  modeBtnText: { fontSize: 12, fontWeight: '700' },
  hero: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', marginBottom: 16 },
  heroPhoto: { minHeight: 200, justifyContent: 'flex-end' },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,18,32,0.45)' },
  heroInner: { padding: 16 },
  crumbs: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  heroName: { color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: -1, marginTop: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  favBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' },
  favText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  openBtn: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, backgroundColor: '#34e0c8' },
  openBtnText: { color: '#04141a', fontSize: 12, fontWeight: '800' },
  block: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 16 },
  blockHint: { fontSize: 12, marginBottom: 10 },
  selTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtn: { flex: 1, padding: 14, borderRadius: 14, borderWidth: 1, minHeight: 72, justifyContent: 'center' },
  quickTitle: { fontSize: 15, fontWeight: '800' },
  quickSub: { fontSize: 12, marginTop: 4 },
  pressure: { marginTop: 16, fontSize: 11, textAlign: 'center' },
});
