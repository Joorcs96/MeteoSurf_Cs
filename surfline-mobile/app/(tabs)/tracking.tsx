import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSessionStore } from '../../src/store/useSessionStore';
import { useSurfSessionTracker } from '../../src/services/sensors/useSurfSessionTracker';
import { useWatchSessionReceiver } from '../../src/services/watch/useWatchSessionReceiver';
import { SPOTS, Spot } from '../../src/data/spotsData';
import { SurfSession, WaveRide } from '../../src/core/surfTracker/sessionTypes';
import { SurfTrack3DMap } from '../../src/components/map/SurfTrack3DMap';
import { AppTheme, useTheme } from '../../src/theme/colors';
import { Fold } from '../../src/components/v3/Fold';

export default function TrackingScreen() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);

  useSurfSessionTracker();
  useWatchSessionReceiver();

  const isTracking = useSessionStore((state) => state.isTracking);
  const activeSession = useSessionStore((state) => state.activeSession);
  const pastSessions = useSessionStore((state) => state.pastSessions);
  const currentStatus = useSessionStore((state) => state.currentStatus);
  const startSession = useSessionStore((state) => state.startSession);
  const stopSession = useSessionStore((state) => state.stopSession);
  const loadPastSessions = useSessionStore((state) => state.loadPastSessions);

  const { height: screenHeight } = useWindowDimensions();
  const mapHeight = Math.min(screenHeight * 0.34, 280);

  const [selectedSpotId, setSelectedSpotId] = useState<string>(SPOTS[0].id);
  const [selectedSessionDetail, setSelectedSessionDetail] = useState<SurfSession | null>(null);

  useEffect(() => {
    loadPastSessions();
  }, [loadPastSessions]);

  const selectedSpot = SPOTS.find((s: Spot) => s.id === selectedSpotId) || SPOTS[0];

  const formatTimer = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.max(0, seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const prevStats = useMemo(() => {
    let waves = 0;
    let distanceMeters = 0;
    let seconds = 0;
    for (const session of pastSessions) {
      waves += session.totalWaves;
      distanceMeters += session.totalDistanceMeters;
      seconds += session.durationSeconds;
    }
    return { waves, distanceKm: distanceMeters / 1000, seconds };
  }, [pastSessions]);

  const diaryStats = useMemo(() => {
    const now = Date.now();
    const month = pastSessions.filter(
      (s) => now - new Date(s.startTime).getTime() < 30 * 86400000
    );
    const hours = month.reduce((a, s) => a + (s.durationSeconds || 0), 0) / 3600;
    const bySpot: Record<string, number> = {};
    for (const s of pastSessions) bySpot[s.spotName] = (bySpot[s.spotName] || 0) + 1;
    const top = Object.entries(bySpot).sort((a, b) => b[1] - a[1])[0]?.[0] || '–';
    return [
      { v: String(month.length), l: 'SESIONES MES' },
      { v: hours.toFixed(1).replace('.', ','), l: 'HORAS' },
      { v: top, l: 'SPOT FAVORITO' },
    ];
  }, [pastSessions]);

  const getStatusLabel = (): string => {
    switch (currentStatus) {
      case 'riding_wave':
        return 'EN LA OLA';
      case 'paddling':
        return 'REMANDO AL PICO';
      case 'waiting':
        return 'ESPERANDO SERIE';
      default:
        return 'EN REPOSO';
    }
  };

  const getStatusColor = (): string => {
    switch (currentStatus) {
      case 'riding_wave':
        return THEME.ratings.fairgood;
      case 'paddling':
        return THEME.accentMuted;
      case 'waiting':
        return THEME.surface3;
      default:
        return THEME.surface3;
    }
  };

  const heartRate = activeSession?.biometrics.currentHeartRate ?? 0;
  const heartRateColor = heartRate > 160 ? THEME.danger : THEME.textSecondary;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <StatusBar barStyle={THEME.mode === 'dark' ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Diario de sesiones</Text>
          <Text style={styles.headerSubtitle}>Telemetría y Apple Watch</Text>
        </View>

        {!isTracking ? (
          <View style={styles.diaryStatsRow}>
            {diaryStats.map((it) => (
              <View key={it.l} style={styles.diaryStatCard}>
                <Text style={styles.diaryStatVal} numberOfLines={1} adjustsFontSizeToFit>
                  {it.v}
                </Text>
                <Text style={styles.diaryStatLabel} numberOfLines={1}>
                  {it.l}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {isTracking && activeSession ? (
          <View style={styles.activeContainer}>
            <View style={[styles.statusBadge, { backgroundColor: getStatusColor() }]}>
              <View style={styles.pulseDot} />
              <Text style={styles.statusBadgeText}>{getStatusLabel()}</Text>
            </View>

            <Text style={styles.timerDisplay}>{formatTimer(activeSession.durationSeconds)}</Text>
            <Text style={styles.spotActiveLabel}>{activeSession.spotName.toUpperCase()}</Text>

            <View style={styles.watchPanel}>
              <View style={styles.watchCard}>
                <Text style={styles.watchValue}>{heartRate}</Text>
                <Text style={[styles.watchLabel, { color: heartRateColor }]}>PULSACIONES</Text>
              </View>
              <View style={styles.watchCard}>
                <Text style={styles.watchValue}>
                  {activeSession.biometrics.oxygenSaturation ?? '--'}
                </Text>
                <Text style={styles.watchLabel}>SPO2</Text>
              </View>
              <View style={styles.watchCard}>
                <Text style={styles.watchValue}>
                  {Math.round(activeSession.biometrics.activeCalories)}
                </Text>
                <Text style={styles.watchLabel}>CALORÍAS</Text>
              </View>
            </View>

            <View style={styles.metricsGrid}>
              <View style={styles.metricCard}>
                <Text style={styles.metricValue}>
                  {activeSession.gpsTrack.length > 0
                    ? activeSession.gpsTrack[activeSession.gpsTrack.length - 1].speedKmH.toFixed(1).replace('.', ',')
                    : '0,0'}
                </Text>
                <Text style={styles.metricUnit}>KM/H</Text>
                <Text style={styles.metricLabel}>VELOCIDAD</Text>
                <Text style={styles.metricSub}>
                  Máx.: {activeSession.topSpeedKmH.toFixed(1).replace('.', ',')}
                </Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricValue}>{activeSession.totalWaves}</Text>
                <Text style={styles.metricUnit}>OLAS</Text>
                <Text style={styles.metricLabel}>SURFEADAS</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricValue}>
                  {(activeSession.totalDistanceMeters / 1000).toFixed(2).replace('.', ',')}
                </Text>
                <Text style={styles.metricUnit}>KM</Text>
                <Text style={styles.metricLabel}>DISTANCIA</Text>
              </View>
            </View>

            <View style={[styles.mapWrapper, { height: mapHeight }]}>
              <SurfTrack3DMap
                gpsTrack={activeSession.gpsTrack}
                waveRides={activeSession.waveRides}
                spotName={activeSession.spotName}
              />
            </View>
          </View>
        ) : (
          <View>
            <View style={styles.startCard}>
              <Text style={styles.cardSectionTitle}>Nueva sesión en el agua</Text>
              <Text style={styles.cardDesc}>
                Detecta cada ola, velocidad punta, giros, remadas y pulsaciones con tu Apple Watch.
              </Text>

              <Text style={styles.spotSelectLabel}>SELECCIONA PLAYA</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.spotChipsRow}
              >
                {SPOTS.map((spot: Spot) => {
                  const active = selectedSpotId === spot.id;
                  return (
                    <TouchableOpacity
                      key={spot.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[styles.spotChip, active && styles.spotChipActive]}
                      onPress={() => setSelectedSpotId(spot.id)}
                    >
                      <Text style={[styles.spotChipText, active && styles.spotChipTextActive]}>
                        {spot.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.historySection}>
              <Text style={styles.sectionTitle}>Historial</Text>
              {pastSessions.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    Aún no has registrado ninguna sesión. Pulsa iniciar cuando entres al agua.
                  </Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.historyCarousel}
                >
                  {pastSessions.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      accessibilityRole="button"
                      style={styles.sessionHistoryCard}
                      activeOpacity={0.8}
                      onPress={() => setSelectedSessionDetail(s)}
                    >
                      <View style={styles.sessionHeaderRow}>
                        <Text style={styles.sessionSpotName} numberOfLines={1}>
                          {s.spotName}
                        </Text>
                        <Text style={styles.sessionDate}>
                          {new Date(s.startTime).toLocaleDateString('es-ES', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </Text>
                      </View>

                      <View style={styles.sessionMetricsRow}>
                        <View style={styles.sessionMiniMetric}>
                          <Text style={styles.sessionMiniValue}>{s.totalWaves}</Text>
                          <Text style={styles.sessionMiniLabel}>OLAS</Text>
                        </View>
                        <View style={styles.sessionMiniMetric}>
                          <Text style={styles.sessionMiniValue}>
                            {s.topSpeedKmH.toFixed(1).replace('.', ',')}
                          </Text>
                          <Text style={styles.sessionMiniLabel}>KM/H</Text>
                        </View>
                        <View style={styles.sessionMiniMetric}>
                          <Text style={styles.sessionMiniValue}>
                            {Math.round(s.durationSeconds / 60)}
                          </Text>
                          <Text style={styles.sessionMiniLabel}>MIN</Text>
                        </View>
                        <View style={styles.sessionMiniMetric}>
                          <Text style={styles.sessionMiniValue}>
                            {s.biometrics.avgHeartRate > 0 ? s.biometrics.avgHeartRate : '–'}
                          </Text>
                          <Text style={styles.sessionMiniLabel}>BPM</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            <Fold title="Estadísticas acumuladas">
              <View style={styles.statsCard}>
                <View style={styles.statsRow}>
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{prevStats.waves}</Text>
                    <Text style={styles.statLabel}>OLAS</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>
                      {prevStats.distanceKm.toFixed(1).replace('.', ',')}
                    </Text>
                    <Text style={styles.statLabel}>KM</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{formatTimer(prevStats.seconds)}</Text>
                    <Text style={styles.statLabel}>TIEMPO</Text>
                  </View>
                </View>
              </View>
            </Fold>
          </View>
        )}
      </ScrollView>

      {/* Botón principal en la mitad inferior para fácil alcance */}
      <View style={styles.bottomBar}>
        {isTracking && activeSession ? (
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.stopButton}
            activeOpacity={0.8}
            onPress={() => {
              const finished = stopSession();
              if (finished) setSelectedSessionDetail(finished);
            }}
          >
            <Text style={styles.stopButtonText}>Parar sesión</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.startButton}
            activeOpacity={0.8}
            onPress={() => startSession(selectedSpot.id, selectedSpot.name)}
          >
            <Text style={styles.startButtonText}>Iniciar sesión en {selectedSpot.name}</Text>
          </TouchableOpacity>
        )}
      </View>

      <Modal visible={selectedSessionDetail !== null} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {selectedSessionDetail?.spotName.toUpperCase()}
                </Text>
                <Text style={styles.modalSubtitle}>DESGLOSE DE SESIÓN Y OLAS</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.modalCloseButton}
                onPress={() => setSelectedSessionDetail(null)}
              >
                <Text style={styles.modalCloseText}>Cerrar</Text>
              </TouchableOpacity>
            </View>

            {selectedSessionDetail && (
              <View>
                <SurfTrack3DMap
                  gpsTrack={selectedSessionDetail.gpsTrack}
                  waveRides={selectedSessionDetail.waveRides}
                  spotName={selectedSessionDetail.spotName}
                />

                <View style={styles.biometricsBanner}>
                  <View style={styles.bioItem}>
                    <Text style={styles.bioValue}>
                      {selectedSessionDetail.biometrics.avgHeartRate > 0
                        ? `${selectedSessionDetail.biometrics.avgHeartRate} BPM`
                        : '–'}
                    </Text>
                    <Text style={styles.bioLabel}>Ritmo medio</Text>
                  </View>
                  <View style={styles.bioItem}>
                    <Text style={styles.bioValue}>
                      {selectedSessionDetail.biometrics.maxHeartRate > 0
                        ? `${selectedSessionDetail.biometrics.maxHeartRate} BPM`
                        : '–'}
                    </Text>
                    <Text style={styles.bioLabel}>Pico cardíaco</Text>
                  </View>
                  <View style={styles.bioItem}>
                    <Text style={styles.bioValue}>{selectedSessionDetail.paddlingStrokes}</Text>
                    <Text style={styles.bioLabel}>Remadas</Text>
                  </View>
                </View>

                <Text style={styles.wavesSectionTitle}>
                  OLAS SURFEADAS ({selectedSessionDetail.waveRides.length})
                </Text>

                {selectedSessionDetail.waveRides.length === 0 ? (
                  <Text style={styles.emptyWavesText}>
                    No se detectaron olas sostenidas en esta sesión (umbral superior a 11 km/h).
                  </Text>
                ) : (
                  selectedSessionDetail.waveRides.map((w: WaveRide) => (
                    <View key={w.id} style={styles.waveItemCard}>
                      <View style={styles.waveHeader}>
                        <Text style={styles.waveNumberText}>OLA #{w.waveNumber}</Text>
                        <Text style={styles.waveTopSpeedText}>
                          {w.topSpeedKmH.toFixed(1).replace('.', ',')} km/h
                        </Text>
                      </View>

                      <View style={styles.waveMetricsRow}>
                        <Text style={styles.waveMetricText}>
                          Distancia: <Text style={styles.boldText}>{w.distanceMeters} m</Text>
                        </Text>
                        <Text style={styles.waveMetricText}>
                          Duración: <Text style={styles.boldText}>{w.durationSeconds} s</Text>
                        </Text>
                        <Text style={styles.waveMetricText}>
                          Maniobras: <Text style={styles.boldText}>{w.turnsCount} giros</Text>
                        </Text>
                      </View>

                      {w.turns.length > 0 && (
                        <View style={styles.turnsContainer}>
                          {w.turns.map((t, idx) => (
                            <View key={idx} style={styles.turnBadge}>
                              <Text style={styles.turnBadgeText}>
                                {t.type.replace('_', ' ').toUpperCase()} ({t.angleDeg}°)
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (THEME: AppTheme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: THEME.bg },
    scrollContent: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 },
    header: { marginBottom: 12 },
    headerTitle: { fontSize: 28, fontWeight: '800', color: THEME.text, letterSpacing: -0.5 },
    headerSubtitle: { fontSize: 12, fontWeight: '600', color: THEME.accent, marginTop: 2 },
    diaryStatsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    diaryStatCard: {
      flex: 1,
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 10,
      minHeight: 68,
      justifyContent: 'center',
    },
    diaryStatVal: {
      color: THEME.text,
      fontSize: 20,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    diaryStatLabel: {
      color: THEME.textMuted,
      fontSize: 9,
      fontWeight: '700',
      marginTop: 4,
      letterSpacing: 0.6,
    },
    activeContainer: { alignItems: 'center', marginBottom: 16 },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      marginBottom: 12,
    },
    pulseDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: THEME.text,
      marginRight: 8,
    },
    statusBadgeText: { color: THEME.text, fontWeight: '800', fontSize: 12, letterSpacing: 0.8 },
    timerDisplay: {
      fontSize: 52,
      fontWeight: '900',
      color: THEME.text,
      letterSpacing: 1.5,
      marginBottom: 2,
      fontVariant: ['tabular-nums'],
    },
    spotActiveLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: THEME.textSecondary,
      letterSpacing: 1,
      marginBottom: 12,
    },
    watchPanel: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      width: '100%',
      marginBottom: 10,
      gap: 8,
    },
    watchCard: {
      flex: 1,
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 10,
      alignItems: 'center',
    },
    watchValue: { fontSize: 20, fontWeight: '800', color: THEME.text, fontVariant: ['tabular-nums'] },
    watchLabel: { fontSize: 10, fontWeight: '700', color: THEME.textSecondary, marginTop: 3 },
    metricsGrid: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 12,
    },
    metricCard: {
      flex: 1,
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 10,
      alignItems: 'center',
    },
    metricValue: { fontSize: 24, fontWeight: '800', color: THEME.text, fontVariant: ['tabular-nums'] },
    metricUnit: { fontSize: 10, fontWeight: '700', color: THEME.textSecondary },
    metricLabel: { fontSize: 10, fontWeight: '700', color: THEME.textMuted, marginTop: 2 },
    metricSub: { fontSize: 10, color: THEME.textFaint, marginTop: 2 },
    mapWrapper: {
      width: '100%',
      overflow: 'hidden',
      borderRadius: 14,
      borderColor: THEME.line,
      borderWidth: 1,
    },
    startCard: {
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 16,
      padding: 14,
      marginBottom: 14,
    },
    cardSectionTitle: { fontSize: 16, fontWeight: '800', color: THEME.text, marginBottom: 4 },
    cardDesc: { fontSize: 13, color: THEME.textSecondary, lineHeight: 18, marginBottom: 12 },
    spotSelectLabel: {
      fontSize: 10,
      fontWeight: '700',
      color: THEME.textFaint,
      letterSpacing: 0.8,
      marginBottom: 8,
    },
    spotChipsRow: { marginBottom: 2 },
    spotChip: {
      minHeight: 44,
      backgroundColor: THEME.surface2,
      paddingHorizontal: 14,
      borderRadius: 999,
      marginRight: 8,
      borderWidth: 1,
      borderColor: THEME.line,
      justifyContent: 'center',
    },
    spotChipActive: { backgroundColor: THEME.accentMuted, borderColor: THEME.accent },
    spotChipText: { color: THEME.textSecondary, fontSize: 13, fontWeight: '600' },
    spotChipTextActive: { color: THEME.accent, fontWeight: '700' },
    historySection: { marginBottom: 8 },
    sectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: THEME.textMuted,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      marginBottom: 8,
    },
    emptyCard: {
      backgroundColor: THEME.surface,
      borderRadius: 14,
      padding: 16,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: THEME.line,
    },
    emptyText: { color: THEME.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
    historyCarousel: { gap: 10, paddingBottom: 8 },
    sessionHistoryCard: {
      width: 248,
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 12,
    },
    sessionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
      gap: 6,
    },
    sessionSpotName: { flex: 1, fontSize: 15, fontWeight: '800', color: THEME.accent },
    sessionDate: { fontSize: 12, color: THEME.textFaint },
    sessionMetricsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      borderTopColor: THEME.line,
      borderTopWidth: 1,
      paddingTop: 8,
    },
    sessionMiniMetric: { alignItems: 'center' },
    sessionMiniValue: { fontSize: 15, fontWeight: '800', color: THEME.text, fontVariant: ['tabular-nums'] },
    sessionMiniLabel: { fontSize: 9, color: THEME.textFaint, marginTop: 2 },
    statsCard: {
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 14,
      marginBottom: 10,
    },
    statsRow: { flexDirection: 'row', justifyContent: 'space-around', width: '100%' },
    statItem: { alignItems: 'center' },
    statValue: { fontSize: 22, fontWeight: '800', color: THEME.accent, fontVariant: ['tabular-nums'] },
    statLabel: { fontSize: 10, fontWeight: '700', color: THEME.textFaint, marginTop: 4 },
    bottomBar: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: THEME.line,
      backgroundColor: THEME.bg,
    },
    startButton: {
      minHeight: 46,
      backgroundColor: THEME.accent,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    startButtonText: {
      color: THEME.mode === 'dark' ? '#04141a' : '#ffffff',
      fontWeight: '800',
      fontSize: 14,
    },
    stopButton: {
      minHeight: 46,
      backgroundColor: THEME.danger,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stopButtonText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
    modalContainer: { flex: 1, backgroundColor: THEME.bg },
    modalScroll: { padding: 16, paddingBottom: 40 },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
      gap: 8,
    },
    modalTitle: { fontSize: 20, fontWeight: '900', color: THEME.text, letterSpacing: 0.3 },
    modalSubtitle: { fontSize: 11, fontWeight: '700', color: THEME.accent, letterSpacing: 0.8 },
    modalCloseButton: {
      minHeight: 44,
      minWidth: 64,
      backgroundColor: THEME.surface2,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: THEME.line,
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalCloseText: { color: THEME.text, fontWeight: '700', fontSize: 13 },
    biometricsBanner: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 14,
      marginVertical: 14,
    },
    bioItem: { alignItems: 'center' },
    bioValue: { fontSize: 16, fontWeight: '800', color: THEME.text },
    bioLabel: { fontSize: 10, color: THEME.textFaint, marginTop: 2 },
    wavesSectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: THEME.textFaint,
      letterSpacing: 1,
      marginBottom: 10,
    },
    emptyWavesText: { color: THEME.textFaint, fontSize: 13, fontStyle: 'italic' },
    waveItemCard: {
      backgroundColor: THEME.surface,
      borderColor: THEME.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 14,
      marginBottom: 10,
    },
    waveHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    waveNumberText: { fontSize: 14, fontWeight: '800', color: THEME.accent },
    waveTopSpeedText: { fontSize: 15, fontWeight: '900', color: THEME.ratings.fairgood },
    waveMetricsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    waveMetricText: { fontSize: 12, color: THEME.textSecondary },
    boldText: { color: THEME.text, fontWeight: '700' },
    turnsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 6,
      borderTopColor: THEME.line,
      borderTopWidth: 1,
      paddingTop: 8,
    },
    turnBadge: {
      backgroundColor: THEME.surface2,
      borderColor: THEME.accentMuted,
      borderWidth: 1,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      marginRight: 6,
      marginBottom: 4,
    },
    turnBadgeText: { color: THEME.accent, fontSize: 10, fontWeight: '700' },
  });
