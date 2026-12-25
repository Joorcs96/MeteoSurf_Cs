import React, { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity, ImageBackground, Linking } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SPOTS } from "../../src/data/spotsData";
import { getStreamsForSpot } from "../../src/core/parsers/streamParser";
import { SurfCamPlayer } from "../../src/components/video/SurfCamPlayer";
import { fetchSpotForecast, generateOfflineForecast } from "../../src/core/parsers/forecastParser";
import { getForecastFromCache, saveForecastToCache } from "../../src/services/storage/forecastCache";
import { useTheme, getRatingLabel } from "../../src/theme/colors";
import { useSpotStore } from "../../src/store/useSpotStore";
import { useNearestSpots } from "../../src/services/sensors/useNearestSpots";
import { StatsRow } from "../../src/components/v3/StatsRow";
import { DayTabs } from "../../src/components/v3/DayTabs";
import { Bars24 } from "../../src/components/v3/Bars24";
import { DriversGrid } from "../../src/components/v3/DriversGrid";
import { FactsList } from "../../src/components/v3/FactsList";
import { SectionHeader } from "../../src/components/v3/SectionHeader";
import { RatingBadge } from "../../src/components/v3/RatingBadge";
import { SpotCard } from "../../src/components/v3/SpotCard";

function fmtH(m: any) { return m == null || !Number.isFinite(m) ? "–" : m.toFixed(1).replace(".", ","); }
const DAY_NAMES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export default function SpotDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { theme } = useTheme();
  const { favorites, toggleFavorite } = useSpotStore();
  const { spots: nearest } = useNearestSpots();

  const spot = SPOTS.find((s) => s.id === id) || SPOTS[0];
  const streams = getStreamsForSpot(spot.id);
  const [activeStreamId, setActiveStreamId] = useState<string>(streams[0]?.id || "");
  const activeStream = streams.find((s) => s.id === activeStreamId) || streams[0] || null;
  const [forecast, setForecast] = useState<any>(null);
  const [dayKey, setDayKey] = useState("0");
  const [barIndex, setBarIndex] = useState(new Date().getHours());
  const [showCam, setShowCam] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      let cached = null;
      try { cached = await getForecastFromCache(spot.id); } catch {}
      if (cached && mounted) setForecast(cached);
      try {
        const fresh = await fetchSpotForecast(spot);
        if (!mounted) return;
        setForecast(fresh);
        saveForecastToCache(fresh).catch(() => {});
      } catch {
        if (!mounted) return;
        if (!cached) setForecast(generateOfflineForecast(spot));
      }
    })();
    return () => { mounted = false; };
  }, [spot.id]);

  const days = useMemo(() => {
    const out = [];
    const now = new Date();
    for (let d = 0; d < 7; d++) {
      const hs = (forecast?.hours || []).slice(d * 24, (d + 1) * 24);
      const best = hs.reduce((b: any, h: any) => (!b || h.rating.stars > b.rating.stars ? h : b), undefined as any);
      const dt = new Date(now); dt.setDate(now.getDate() + d);
      out.push({ key: String(d), label: d === 0 ? "Hoy" : d === 1 ? "Mañana" : DAY_NAMES[dt.getDay()], stars: best?.rating.stars ?? 0, peak: best ? String(best.hour).padStart(2, "0") + ":00" : "–" });
    }
    return out;
  }, [forecast]);

  const dayOffset = Number(dayKey) || 0;
  const dayHours = (forecast?.hours || []).slice(dayOffset * 24, (dayOffset + 1) * 24);
  const selectedHour = dayHours[Math.min(barIndex, Math.max(0, dayHours.length - 1))] || dayHours[0];
  const nowH = (forecast?.hours || [])[new Date().getHours()] || dayHours[0];
  const bars = dayHours.map((h: any) => ({ label: String(h.hour).padStart(2, "0") + "h", stars: h.rating.stars }));
  const maxToday = dayHours.reduce((m: number, h: any) => Math.max(m, h.rating.stars), 0);
  const streamOptions = streams.map((s) => ({ id: s.id, name: s.short || s.name, type: s.type, streamUrl: s.streamUrl, fallbackUrl: s.fallbackUrl }));
  const nearby = useMemo(() => nearest.filter((s) => s.id !== spot.id).slice(0, 8), [nearest, spot.id]);
  const openMaps = () => Linking.openURL("https://www.google.com/maps/dir/?api=1&destination=" + spot.lat + "," + spot.lon);
  const selHeight = selectedHour ? fmtH(selectedHour.surfHeight.min) + "-" + fmtH(selectedHour.surfHeight.max) + " m" : "Sin dato";

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <ImageBackground source={spot.photo?.thumb ? { uri: spot.photo.thumb } : undefined} style={styles.hero} imageStyle={styles.heroImg}>
          <View style={styles.heroOverlay} />
          <View style={styles.heroInner}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><Text style={styles.backText}>‹ Volver</Text></TouchableOpacity>
            <Text style={styles.crumbs}>COSTA DE CASTELLÓN · {(spot.zoneName || spot.zone).toUpperCase()}</Text>
            <Text style={styles.heroName}>{spot.name}</Text>
            <View style={styles.heroRow}>
              <RatingBadge stars={nowH?.rating.stars ?? 0} />
              <TouchableOpacity onPress={() => toggleFavorite(spot.id)} style={styles.pillBtn}>
                <Text style={styles.pillBtnText}>{favorites.includes(spot.id) ? "Guardado" : "Guardar"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ImageBackground>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}> 
          <Text style={[styles.cardTitle, { color: theme.text }]}>Condiciones ahora</Text>
          <StatsRow stats={[
            { label: "OLA", value: nowH ? fmtH(nowH.surfHeight.min) + "-" + fmtH(nowH.surfHeight.max) : "–", unit: "m", note: nowH?.period ? "periodo " + nowH.period.toFixed(0) + " s" : "Sin dato" },
            { label: "VIENTO", value: nowH ? String(Math.round(nowH.windSpeed)) : "–", unit: "km/h", note: nowH?.windState.label || "–" },
            { label: "MAREA / MAR", value: nowH ? Math.round(nowH.waveDirection) + "°" : "–", unit: "", note: nowH ? nowH.energy.powerKwM.toFixed(1) + " kW/m" : "–" },
          ]} />
        </View>

        <View style={styles.pad}>
          <View style={styles.actionRow}>
            <TouchableOpacity onPress={openMaps} style={[styles.actionBtn, { backgroundColor: theme.accent }]}><Text style={styles.actionBtnPrimary}>Cómo llegar</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setShowCam((v) => !v)} style={[styles.actionBtn, { backgroundColor: theme.surface2, borderColor: theme.line, borderWidth: 1 }]}>
              <Text style={[styles.actionBtnSecondary, { color: theme.text }]}>{showCam ? "Ocultar cámara" : "Ver cámara"}</Text>
            </TouchableOpacity>
          </View>

          <SectionHeader title="Previsión por horas" />
          <DayTabs days={days} selected={dayKey} onSelect={(k) => { setDayKey(k); setBarIndex(9); }} />
          <View style={[styles.block, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.blockHint, { color: theme.textMuted }]}>Mejor nota del día: {maxToday.toFixed(0)}/7. Toca una barra para ver el detalle.</Text>
            {bars.length > 0 ? <Bars24 hours={bars} selected={Math.min(barIndex, bars.length - 1)} onSelect={setBarIndex} /> : <Text style={{ color: theme.textMuted }}>Sin datos.</Text>}
            <Text style={[styles.selTitle, { color: theme.text }]}>{selectedHour ? String(selectedHour.hour).padStart(2, "0") + ":00" : "–"} · {selectedHour ? getRatingLabel(selectedHour.rating.stars) : "Sin dato"}</Text>
            <DriversGrid drivers={[
              { label: "Altura", value: selHeight, note: "rango en rompiente" },
              { label: "Viento", value: selectedHour ? Math.round(selectedHour.windSpeed) + " km/h" : "–", note: selectedHour?.windState.label || "" },
              { label: "Periodo", value: selectedHour?.period ? selectedHour.period.toFixed(1) + " s" : "–", note: selectedHour ? Math.round(selectedHour.waveDirection) + "°" : "" },
              { label: "Energía", value: selectedHour ? selectedHour.energy.powerKwM.toFixed(1) + " kW/m" : "–", note: "potencia del mar" },
              { label: "Agua", value: "–", note: "dato no disponible" },
              { label: "Mar de fondo", value: selectedHour?.period ? selectedHour.period.toFixed(1) + " s" : "–", note: "periodo principal" },
            ]} />
          </View>

          {showCam ? (
            <View style={{ marginBottom: 16 }}>
              <SectionHeader title="Cámara" />
              {activeStream ? (
                <SurfCamPlayer streamUrl={activeStream.streamUrl} fallbackImageUrl={activeStream.fallbackUrl} isImageStream={activeStream.type === "jpg"} isRestricted={activeStream.type === "restricted"} spotName={spot.name} availableStreams={streamOptions} activeStreamId={activeStream.id} onSelectStream={setActiveStreamId} />
              ) : <Text style={{ color: theme.textMuted }}>Sin cámara disponible para este spot.</Text>}
            </View>
          ) : null}

          <SectionHeader title="Ficha del spot" />
          <FactsList items={[
            { label: "Orientación", value: spot.facing + "°" },
            { label: "Fondo", value: spot.bottom || "–" },
            { label: "Nivel", value: spot.level || "–" },
            { label: "Marea ideal", value: spot.bestTide || "–" },
            { label: "Mejor swell", value: spot.bestSwell || "–" },
            { label: "Mejor viento", value: spot.bestWind || "–" },
          ]} />
          {spot.desc ? <Text style={[styles.desc, { color: theme.textSecondary }]}>{spot.desc}</Text> : null}
          {spot.hazards ? <Text style={[styles.haz, { color: theme.textMuted }]}>Aviso: {spot.hazards}</Text> : null}

          <SectionHeader title="Spots cercanos" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            {nearby.map((s) => (
              <SpotCard key={s.id} spot={s} stars={0} distanceKm={s.distanceKm} slots={[0,3,6,9,12,15,18,21].map((h)=>({hourLabel:h+"h", stars:null}))} onPress={() => router.push("/spot/" + s.id)} />
            ))}
          </ScrollView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  hero: { minHeight: 280, maxHeight: 300, justifyContent: "flex-end" },
  heroImg: { resizeMode: "cover" },
  heroOverlay: { position:'absolute' as const, top:0,left:0,right:0,bottom:0, backgroundColor: "rgba(11,18,32,0.45)" },
  heroInner: { padding: 16, paddingTop: 8 },
  backBtn: { alignSelf: "flex-start", minHeight: 44, minWidth: 44, justifyContent: "center" },
  backText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  crumbs: { color: "rgba(255,255,255,0.75)", fontSize: 10, fontWeight: "700", letterSpacing: 1.1, marginTop: 8 },
  heroName: { color: "#fff", fontSize: 40, fontWeight: "800", letterSpacing: -1, marginTop: 4 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" },
  pillBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)" },
  pillBtnText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  card: { marginHorizontal: 16, marginTop: -20, borderRadius: 18, borderWidth: 1, overflow: "hidden" },
  cardTitle: { fontSize: 16, fontWeight: "800", paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6 },
  pad: { padding: 16 },
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  actionBtn: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  actionBtnPrimary: { color: "#04141a", fontSize: 14, fontWeight: "800" },
  actionBtnSecondary: { fontSize: 14, fontWeight: "700" },
  block: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 16 },
  blockHint: { fontSize: 12, marginBottom: 10 },
  selTitle: { fontSize: 16, fontWeight: "800", marginTop: 14, marginBottom: 10 },
  desc: { fontSize: 14, lineHeight: 20, marginTop: 12 },
  haz: { fontSize: 12, lineHeight: 18, marginTop: 8 },
});
