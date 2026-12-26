import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../src/theme/colors';
import { SectionHeader } from '../src/components/v3/SectionHeader';
import { Fold } from '../src/components/v3/Fold';
import { getStorage } from '../src/services/storage/storageAdapter';
import { BOARD_TYPES, Board, BoardFitLevel, BoardType, boardFit } from '../src/core/equipo';
import { SPOTS } from '../src/data/spotsData';
import { useSpotStore } from '../src/store/useSpotStore';
import { useForecasts } from '../src/services/useForecasts';
import { decimal } from '../src/core/forecastView';

const KEY = 'meteosurf_equipo_v1';

const FIT_LABELS: Record<BoardFitLevel, string> = {
  ideal: 'Ideal',
  vale: 'Vale',
  justa: 'Justa',
  no: 'No encaja',
};

export default function EquipoScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { selectedSpotId } = useSpotStore();
  const spot = SPOTS.find((s) => s.id === selectedSpotId) ?? SPOTS[0];
  const { forecasts, now } = useForecasts([spot]);

  const currentHour = forecasts[spot.id]?.hours.find((h) => h.time === now);
  const nowWave = currentHour ? currentHour.surfHeight.mid : null;
  const nowPeriod = currentHour ? currentHour.period : null;

  const [boards, setBoards] = useState<Board[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [type, setType] = useState<BoardType>('Evolutiva');
  const [length, setLength] = useState('');
  const [volume, setVolume] = useState('');

  useEffect(() => {
    getStorage()
      .get(KEY)
      .then((v) => {
        if (!v) return;
        const parsed = JSON.parse(v);
        if (Array.isArray(parsed)) setBoards(parsed as Board[]);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const save = (next: Board[]) => {
    setBoards(next);
    getStorage().set(KEY, JSON.stringify(next)).catch(() => {});
  };

  const add = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const meta = BOARD_TYPES.find((b) => b.type === type);
    const b: Board = {
      id: String(Date.now()),
      type,
      label: meta?.label ?? type,
      length: length.trim() || '–',
      volume: volume.trim() || '–',
    };
    save([b, ...boards]);
    setLength('');
    setVolume('');
  };

  const remove = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    save(boards.filter((b) => b.id !== id));
  };

  const fitColor = (nivel: BoardFitLevel) => {
    if (nivel === 'ideal') return theme.wind.offshore;
    if (nivel === 'vale') return theme.accent;
    if (nivel === 'justa') return theme.wind.cross;
    return theme.danger;
  };

  const onPrimaryText = theme.mode === 'dark' ? '#04141a' : '#ffffff';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]}>Mi equipo</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          {spot.name}: {nowWave == null ? 'sin dato de ola ahora' : `${decimal(nowWave)} m · ${Math.round(nowPeriod ?? 0)} s`}
        </Text>

        <SectionHeader title={`Tus tablas (${boards.length})`} />
        {boards.length === 0 ? (
          <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              Aún no has guardado ninguna tabla. Añade una abajo para ver si encaja con la ola de hoy.
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.boardsCarousel}
          >
            {boards.map((b) => {
              const fit = boardFit(b.type, nowWave, nowPeriod);
              const badgeColor = nowWave == null ? theme.textMuted : fitColor(fit.nivel);
              return (
                <View
                  key={b.id}
                  style={[styles.boardCard, { backgroundColor: theme.surface, borderColor: theme.line }]}
                >
                  <View style={styles.boardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={1}>
                        {b.label}
                      </Text>
                      <Text style={[styles.rowMeta, { color: theme.textSecondary }]}>
                        {b.length} · {b.volume === '–' ? 'sin vol.' : `${b.volume} L`}
                      </Text>
                    </View>
                    <View style={[styles.fitPill, { borderColor: badgeColor }]}>
                      <Text style={[styles.fitText, { color: badgeColor }]}>
                        {nowWave == null ? 'Sin dato' : FIT_LABELS[fit.nivel]}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.fitNote, { color: theme.textMuted }]} numberOfLines={2}>
                    {fit.motivo}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => remove(b.id)}
                    style={[styles.del, { borderTopColor: theme.line }]}
                  >
                    <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 13 }}>
                      Quitar tabla
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>
        )}

        {loaded && (
          <Fold title="Añadir tabla" defaultOpen={boards.length === 0}>
            <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <Text style={[styles.label, { color: theme.textMuted }]}>TIPO</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, marginBottom: 12 }}
              >
                {BOARD_TYPES.map((bt) => {
                  const active = type === bt.type;
                  return (
                    <TouchableOpacity
                      key={bt.type}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => setType(bt.type)}
                      style={[
                        styles.chip,
                        {
                          borderColor: active ? theme.accent : theme.line,
                          backgroundColor: active ? theme.accentMuted : theme.surface2,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? theme.accent : theme.textSecondary,
                          fontWeight: '700',
                          fontSize: 12,
                        }}
                      >
                        {bt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <Text style={[styles.label, { color: theme.textMuted }]}>MEDIDA (ej. 6'2")</Text>
              <TextInput
                value={length}
                onChangeText={setLength}
                placeholder={'6\'2"'}
                placeholderTextColor={theme.textFaint}
                style={[
                  styles.input,
                  { color: theme.text, borderColor: theme.line, backgroundColor: theme.surface2 },
                ]}
              />
              <Text style={[styles.label, { color: theme.textMuted }]}>VOLUMEN (litros, opcional)</Text>
              <TextInput
                value={volume}
                onChangeText={setVolume}
                placeholder="32"
                placeholderTextColor={theme.textFaint}
                keyboardType="numeric"
                style={[
                  styles.input,
                  { color: theme.text, borderColor: theme.line, backgroundColor: theme.surface2 },
                ]}
              />
              <TouchableOpacity
                accessibilityRole="button"
                onPress={add}
                style={[styles.addBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.addBtnText, { color: onPrimaryText }]}>Guardar tabla</Text>
              </TouchableOpacity>
            </View>
          </Fold>
        )}

        <Fold title="Guía orientativa">
          <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            {BOARD_TYPES.map((bt) => (
              <View key={bt.type} style={styles.guideRow}>
                <Text style={[styles.guideName, { color: theme.text }]}>{bt.label}</Text>
                <Text style={[styles.guideMeta, { color: theme.textMuted }]}>
                  {decimal(bt.min)}–{decimal(bt.max)} m · mín. {bt.periodoMin} s · {bt.note}
                </Text>
              </View>
            ))}
            <Text style={[styles.note, { color: theme.textFaint }]}>
              Mismos rangos orientativos que la web. La tabla ideal depende también de tu nivel, peso y volumen.
            </Text>
          </View>
        </Fold>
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
          onPress={() => router.push('/ventanas')}
          style={[styles.bottomBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
        >
          <Text style={[styles.bottomBtnText, { color: onPrimaryText }]}>Ventanas</Text>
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
  boardsCarousel: { gap: 10, paddingBottom: 12 },
  boardCard: { width: 248, borderRadius: 14, borderWidth: 1, padding: 12 },
  boardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  fitPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  fitText: { fontSize: 11, fontWeight: '800' },
  fitNote: { fontSize: 12, marginTop: 8, lineHeight: 16 },
  box: { padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 10 },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 6, marginTop: 4 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15, marginBottom: 8 },
  addBtn: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  addBtnText: { fontWeight: '800', fontSize: 14 },
  rowName: { fontSize: 16, fontWeight: '800' },
  rowMeta: { fontSize: 12, marginTop: 2 },
  del: { minHeight: 44, marginTop: 10, borderTopWidth: 1, justifyContent: 'center', alignItems: 'center' },
  guideRow: { paddingVertical: 7 },
  guideName: { fontSize: 14, fontWeight: '700' },
  guideMeta: { fontSize: 12, marginTop: 2 },
  note: { fontSize: 11, marginTop: 10, lineHeight: 16 },
  bottomBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1 },
  bottomBtn: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bottomBtnText: { fontSize: 13, fontWeight: '700' },
});
