import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { RatingPill } from '../../src/components/ui/RatingPill';
import { SPOTS, Spot } from '../../src/data/spotsData';
import { useNearestSpots, haversineDistance } from '../../src/services/sensors/useNearestSpots';
import { getStorage } from '../../src/services/storage/storageAdapter';
import { AppTheme, useTheme, getRatingColor } from '../../src/theme/colors';

const POSTS_STORAGE_KEY = 'meteosurf_community_posts';
const AT_BEACH_KM = 0.5;

interface CommunityPost {
  id: string;
  author: string;
  spot: string;
  spotId: string;
  timeAgo: string;
  description: string;
  rating: number;
  verifiedAtBeach: boolean;
}

const SEED_POSTS: CommunityPost[] = [
  {
    id: 'post_1',
    author: 'Carlos S.',
    spot: 'Planetario',
    spotId: 'Planetario',
    timeAgo: 'Hace 15 min',
    description: 'Olas de medio metro limpias con terral suave.',
    rating: 4,
    verifiedAtBeach: true,
  },
  {
    id: 'post_2',
    author: 'Javi M.',
    spot: 'Voramar',
    spotId: 'Voramar',
    timeAgo: 'Hace 1 hora',
    description: 'Pico en el espigón funcionando con marea subiendo.',
    rating: 6,
    verifiedAtBeach: true,
  },
  {
    id: 'post_3',
    author: 'David R.',
    spot: 'Morro de Gos',
    spotId: 'MorroGos',
    timeAgo: 'Hace 3 horas',
    description: 'Mar cruzado con viento de mar moderado.',
    rating: 2,
    verifiedAtBeach: false,
  },
];

// Escala 0-7 de MeteoSurf Cs
const RATING_OPTIONS = [
  { label: 'Épico', value: 7 },
  { label: 'Bueno', value: 6 },
  { label: 'Regular-Bueno', value: 5 },
  { label: 'Regular', value: 4 },
  { label: 'Malo', value: 2 },
  { label: 'Plato', value: 0 },
];

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');
}

export default function CommunityScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { userLocation } = useNearestSpots();
  const [posts, setPosts] = useState<CommunityPost[]>(SEED_POSTS);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedSpotId, setSelectedSpotId] = useState<string>(SPOTS[0].id);
  const [rating, setRating] = useState<number>(4);
  const [description, setDescription] = useState('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await getStorage().get(POSTS_STORAGE_KEY);
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setPosts(parsed);
      } catch {
        // Si falla la lectura se mantienen las publicaciones de ejemplo
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback((next: CommunityPost[]) => {
    getStorage().set(POSTS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const selectedSpot: Spot = useMemo(
    () => SPOTS.find((s) => s.id === selectedSpotId) || SPOTS[0],
    [selectedSpotId]
  );

  const distanceToSelectedKm = useMemo(() => {
    if (!userLocation) return null;
    return haversineDistance(userLocation.lat, userLocation.lon, selectedSpot.lat, selectedSpot.lon);
  }, [userLocation, selectedSpot]);

  const isAtBeach = distanceToSelectedKm !== null && distanceToSelectedKm <= AT_BEACH_KM;

  const openComposer = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setComposerOpen(true);
  }, []);

  const closeComposer = useCallback(() => {
    setComposerOpen(false);
    setDescription('');
  }, []);

  const publish = useCallback(() => {
    const clean = description.trim();
    if (!clean) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const newPost: CommunityPost = {
      id: `post_${Date.now()}`,
      author: 'Tú',
      spot: selectedSpot.name,
      spotId: selectedSpot.id,
      timeAgo: 'Ahora mismo',
      description: clean,
      rating,
      verifiedAtBeach: isAtBeach,
    };
    setPosts((prev) => {
      const next = [newPost, ...prev];
      persist(next);
      return next;
    });
    setDescription('');
    setComposerOpen(false);
  }, [description, selectedSpot, rating, isAtBeach, persist]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Comunidad</Text>
          <Text style={styles.subtitle}>Sesiones y avisos a pie de playa</Text>
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Avisos recientes</Text>
          <Text style={styles.sectionCount}>{posts.length} publicaciones</Text>
        </View>

        {posts.map((post) => (
          <View key={post.id} style={styles.postCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(post.author)}</Text>
            </View>
            <View style={styles.postBody}>
              <View style={styles.postTop}>
                <Text style={styles.postAuthor}>{post.author}</Text>
                <Text style={styles.postTime}>{post.timeAgo}</Text>
              </View>
              <View style={styles.postSpotRow}>
                <Text style={styles.postSpot}>{post.spot}</Text>
                {post.verifiedAtBeach ? (
                  <View style={styles.verifiedPill}>
                    <Text style={styles.verifiedText}>A pie de playa</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.postDescription}>{post.description}</Text>
              <View style={styles.postBottom}>
                <Text style={styles.postSpotLabel}>Valoración</Text>
                <RatingPill rating={post.rating} />
              </View>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.newPostBtn}
          onPress={openComposer}
          activeOpacity={0.85}
        >
          <Text style={styles.newPostBtnText}>Nueva publicación</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={composerOpen}
        animationType="slide"
        transparent
        onRequestClose={closeComposer}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.composer}>
            <View style={styles.composerHeader}>
              <Text style={styles.composerTitle}>Nuevo aviso de olas</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.composerCloseBtn} onPress={closeComposer} activeOpacity={0.7}>
                <Text style={styles.composerClose}>Cerrar</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>SPOT</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.spotRow}>
              {SPOTS.map((spot) => {
                const active = spot.id === selectedSpot.id;
                return (
                  <TouchableOpacity
                    key={spot.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.spotChip, active && styles.spotChipActive]}
                    onPress={() => setSelectedSpotId(spot.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.spotChipText, active && styles.spotChipTextActive]}>
                      {spot.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.fieldLabel}>CÓMO ESTÁ ROMPIENDO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ratingRow}>
              {RATING_OPTIONS.map((opt) => {
                const active = rating === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.ratingChip, active && styles.ratingChipActive]}
                    onPress={() => setRating(opt.value)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.ratingDot, { backgroundColor: getRatingColor(opt.value, theme) }]} />
                    <Text style={[styles.ratingChipText, active && styles.ratingChipTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.fieldLabel}>COMENTARIO</Text>
            <TextInput
              style={styles.input}
              value={description}
              onChangeText={setDescription}
              placeholder="Cuenta cómo está el agua y el viento"
              placeholderTextColor={theme.textFaint}
              multiline
              maxLength={180}
            />

            <Text style={styles.locationNote}>
              {distanceToSelectedKm === null
                ? 'Ubicación no disponible: el aviso se publicará como remoto'
                : isAtBeach
                  ? `Verificado a pie de playa (${distanceToSelectedKm.toFixed(2).replace('.', ',')} km)`
                  : `A ${distanceToSelectedKm.toFixed(1).replace('.', ',')} km del spot: aviso remoto`}
            </Text>

            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.publishBtn, !description.trim() && styles.publishBtnDisabled]}
              onPress={publish}
              activeOpacity={0.8}
              disabled={!description.trim()}
            >
              <Text style={styles.publishBtnText}>Publicar aviso</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (THEME: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: THEME.bg },
    container: { flex: 1 },
    content: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 },
    header: { paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: THEME.line, marginBottom: 12 },
    title: { color: THEME.brand, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
    subtitle: { color: THEME.textMuted, fontSize: 13, marginTop: 2 },
    bottomBar: { paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: THEME.line, backgroundColor: THEME.bg },
    newPostBtn: { minHeight: 46, backgroundColor: THEME.accent, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    newPostBtnText: { color: THEME.mode === 'dark' ? '#04141a' : '#ffffff', fontWeight: '800', fontSize: 14 },
    sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    sectionTitle: { fontSize: 12, fontWeight: '800', color: THEME.textMuted, letterSpacing: 0.8, textTransform: 'uppercase' },
    sectionCount: { fontSize: 12, color: THEME.textFaint, fontWeight: '600' },
    postCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 14,
      padding: 12,
      marginBottom: 10,
    },
    avatar: {
      width: 38,
      height: 38,
      backgroundColor: THEME.accent,
      borderRadius: 19,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12,
    },
    avatarText: { color: THEME.mode === 'dark' ? '#04141a' : '#ffffff', fontWeight: '800', fontSize: 13 },
    postBody: { flex: 1 },
    postTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
    postAuthor: { fontSize: 14, fontWeight: '700', color: THEME.text },
    postTime: { fontSize: 11, color: THEME.textFaint },
    postSpotRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 },
    postSpot: { fontSize: 12, fontWeight: '700', color: THEME.accent },
    verifiedPill: {
      backgroundColor: THEME.accentMuted,
      borderWidth: 1,
      borderColor: THEME.wind.offshore,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    verifiedText: { fontSize: 10, fontWeight: '700', color: THEME.wind.offshore },
    postDescription: { fontSize: 13, color: THEME.textSecondary, lineHeight: 18, marginBottom: 8 },
    postBottom: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    postSpotLabel: { fontSize: 11, fontWeight: '700', color: THEME.textMuted },
    modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
    composer: {
      backgroundColor: THEME.surface2,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      borderWidth: 1,
      borderColor: THEME.line,
      padding: 18,
      paddingBottom: 28,
    },
    composerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    composerTitle: { fontSize: 18, fontWeight: '800', color: THEME.text },
    composerCloseBtn: { minHeight: 44, minWidth: 56, alignItems: 'flex-end', justifyContent: 'center' },
    composerClose: { fontSize: 13, fontWeight: '700', color: THEME.accent },
    fieldLabel: { fontSize: 10, fontWeight: '800', color: THEME.textFaint, letterSpacing: 0.8, marginBottom: 6, marginTop: 8 },
    spotRow: { marginBottom: 4 },
    spotChip: {
      minHeight: 44,
      backgroundColor: THEME.surface3,
      borderWidth: 1,
      borderColor: THEME.line,
      paddingHorizontal: 12,
      borderRadius: 999,
      marginRight: 8,
      justifyContent: 'center',
    },
    spotChipActive: { backgroundColor: THEME.accentMuted, borderColor: THEME.accent },
    spotChipText: { fontSize: 12, fontWeight: '600', color: THEME.textSecondary },
    spotChipTextActive: { color: THEME.accent, fontWeight: '700' },
    ratingRow: { gap: 8, paddingVertical: 2 },
    ratingChip: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: THEME.surface3,
      borderWidth: 1,
      borderColor: THEME.line,
      paddingHorizontal: 12,
      borderRadius: 999,
    },
    ratingChipActive: { borderColor: THEME.accent, backgroundColor: THEME.accentMuted },
    ratingDot: { width: 8, height: 8, borderRadius: 4 },
    ratingChipText: { fontSize: 12, fontWeight: '600', color: THEME.textSecondary },
    ratingChipTextActive: { color: THEME.text, fontWeight: '700' },
    input: {
      backgroundColor: THEME.surface3,
      borderWidth: 1,
      borderColor: THEME.line,
      borderRadius: 12,
      padding: 12,
      minHeight: 76,
      color: THEME.text,
      fontSize: 14,
      textAlignVertical: 'top',
    },
    locationNote: { fontSize: 11, color: THEME.textFaint, marginTop: 10, marginBottom: 14 },
    publishBtn: {
      minHeight: 46,
      backgroundColor: THEME.accent,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    publishBtnDisabled: { opacity: 0.45 },
    publishBtnText: { color: THEME.mode === 'dark' ? '#04141a' : '#ffffff', fontWeight: '800', fontSize: 14 },
  });
