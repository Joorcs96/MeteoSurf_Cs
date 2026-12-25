import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useVigiaStore, VigiaClip } from '../../src/store/useVigiaStore';
import { SurfCamPlayer } from '../../src/components/video/SurfCamPlayer';
import { saveClipToGallery, shareClip } from '../../src/services/video/clipExporter';
import { RatingPill } from '../../src/components/ui/RatingPill';
import { AppTheme, useTheme } from '../../src/theme/colors';
import { decimal } from '../../src/core/forecastView';

export default function VigiaScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { clips, removeClip, loadClips } = useVigiaStore();
  const [selectedClip, setSelectedClip] = useState<VigiaClip | null>(null);

  useEffect(() => {
    loadClips();
  }, [loadClips]);

  const activeClip = selectedClip && clips.some((c) => c.id === selectedClip.id) ? selectedClip : clips[0] ?? null;

  const handleSaveGallery = useCallback(async (clip: VigiaClip) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const success = await saveClipToGallery(clip.uri);
    if (success) {
      Alert.alert('Guardado en Fotos', 'El clip de ola está ahora disponible en tu carrete.');
    } else {
      Alert.alert(
        'Aviso de permisos',
        'No se ha podido guardar el clip. Comprueba los permisos de Fotos en Ajustes.'
      );
    }
  }, []);

  const handleShare = useCallback(async (clip: VigiaClip) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await shareClip(clip.uri, `Serie de olas en ${clip.spotName}`);
  }, []);

  const handleDelete = useCallback(
    (id: string) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      removeClip(id);
      setSelectedClip(null);
    },
    [removeClip]
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Vigía</Text>
          <Text style={styles.subtitle}>Clips de olas capturados</Text>
        </View>

        {!activeClip ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Sin capturas todavía</Text>
            <Text style={styles.emptyDesc}>Captura clips desde la cámara de cualquier spot.</Text>
          </View>
        ) : (
          <>
            <View style={styles.playerWrapper}>
              <SurfCamPlayer streamUrl={activeClip.uri} spotName={activeClip.spotName} />
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Historial de repeticiones</Text>
              <Text style={styles.sectionCount}>{clips.length} clips</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carousel}
            >
              {clips.map((item) => {
                const isActive = activeClip.id === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    style={[styles.clipCard, isActive && styles.clipCardActive]}
                    onPress={() => setSelectedClip(item)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.clipThumb}>
                      <View style={styles.clipPlay} />
                      <Text style={styles.clipDuration}>{Math.round(item.durationMs / 1000)} s</Text>
                    </View>
                    <View style={styles.clipInfo}>
                      <View style={styles.clipTitleRow}>
                        <Text style={styles.clipSpotName} numberOfLines={1}>
                          {item.spotName}
                        </Text>
                        <RatingPill rating={item.stars ?? 3} showLabel={false} />
                      </View>
                      <Text style={styles.clipMeta}>
                        {new Date(item.capturedAt).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {item.waveHeight == null ? '–' : `${decimal(item.waveHeight)} m`}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}
      </ScrollView>

      {activeClip && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.actionBtn}
            onPress={() => handleSaveGallery(activeClip)}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnText}>Guardar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.actionBtnOutline}
            onPress={() => handleShare(activeClip)}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnOutlineText}>Compartir</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.actionBtnDanger}
            onPress={() => handleDelete(activeClip.id)}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnDangerText}>Borrar</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (THEME: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: THEME.bg },
    container: { flex: 1 },
    content: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 },
    header: { paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: THEME.line, marginBottom: 14 },
    title: { color: THEME.brand, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
    subtitle: { color: THEME.textMuted, fontSize: 13, marginTop: 2 },
    playerWrapper: { marginBottom: 14 },
    bottomBar: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: THEME.line,
      backgroundColor: THEME.bg,
    },
    actionBtn: {
      flex: 1,
      minHeight: 44,
      backgroundColor: THEME.accent,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionBtnText: {
      color: THEME.mode === 'dark' ? '#04141a' : '#ffffff',
      fontWeight: '800',
      fontSize: 13,
    },
    actionBtnOutline: {
      flex: 1,
      minHeight: 44,
      backgroundColor: THEME.surface2,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionBtnOutlineText: { color: THEME.text, fontWeight: '700', fontSize: 13 },
    actionBtnDanger: {
      minHeight: 44,
      minWidth: 72,
      backgroundColor: THEME.surface2,
      borderWidth: 1,
      borderColor: THEME.danger,
      paddingHorizontal: 12,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionBtnDangerText: { color: THEME.danger, fontWeight: '700', fontSize: 13 },
    emptyBox: {
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 26,
      alignItems: 'center',
      marginTop: 8,
    },
    emptyTitle: { color: THEME.text, fontSize: 15, fontWeight: '800', marginBottom: 6 },
    emptyDesc: { color: THEME.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
    sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    sectionTitle: { fontSize: 12, fontWeight: '800', color: THEME.textMuted, letterSpacing: 0.8, textTransform: 'uppercase' },
    sectionCount: { fontSize: 12, color: THEME.textFaint, fontWeight: '600' },
    carousel: { gap: 10, paddingBottom: 8 },
    clipCard: {
      width: 228,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 10,
    },
    clipCardActive: { borderColor: THEME.accent, backgroundColor: THEME.surface2 },
    clipThumb: {
      width: 56,
      height: 44,
      backgroundColor: THEME.surface3,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'center',
      position: 'relative',
    },
    clipPlay: {
      width: 0,
      height: 0,
      borderLeftWidth: 10,
      borderTopWidth: 6,
      borderBottomWidth: 6,
      borderLeftColor: THEME.text,
      borderTopColor: 'transparent',
      borderBottomColor: 'transparent',
    },
    clipDuration: { position: 'absolute', bottom: 2, right: 4, fontSize: 9, color: THEME.textMuted, fontWeight: '700' },
    clipInfo: { flex: 1, marginLeft: 10 },
    clipTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
    clipSpotName: { flex: 1, fontSize: 14, fontWeight: '700', color: THEME.text },
    clipMeta: { fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  });
