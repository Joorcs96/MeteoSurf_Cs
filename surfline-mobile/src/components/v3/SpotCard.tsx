import React from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity } from 'react-native';
import { useTheme } from '../../theme/colors';
import { RatingBadge } from './RatingBadge';
import { HourStrip } from './HourStrip';
import type { Spot } from '../../data/spotsData';

export function SpotCard({
  spot, stars, distanceKm, slots, onPress,
}: {
  spot: Spot;
  stars: number | null;
  distanceKm?: number;
  slots: { hourLabel: string; stars: number | null; isNow?: boolean }[];
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${spot.name}, ${stars == null ? 'sin datos' : `${stars} sobre 7`}`}
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <ImageBackground source={spot.photo?.thumb ? { uri: spot.photo.thumb } : undefined} style={[styles.photo, { backgroundColor: theme.surface3 }]} imageStyle={styles.photoImg}>
        <View style={styles.photoOverlay} />
        {distanceKm != null && distanceKm > 0 ? (
          <View style={styles.dist}><Text style={styles.distText}>{distanceKm < 10 ? distanceKm.toFixed(1).replace('.', ',') : Math.round(distanceKm)} km</Text></View>
        ) : null}
        <View style={styles.badgePos}><RatingBadge stars={stars} /></View>
        <View style={styles.nameBox}>
          <Text style={styles.name} numberOfLines={2}>{spot.name}</Text>
          <Text style={styles.zone} numberOfLines={1}>{(spot.zoneName || spot.zone).toUpperCase()}</Text>
        </View>
      </ImageBackground>
      <View style={styles.body}>
        <HourStrip slots={slots} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { width: 248, borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  photo: { height: 132, justifyContent: 'flex-end' },
  photoImg: { resizeMode: 'cover' },
  photoOverlay: { position: 'absolute', top:0,left:0,right:0,bottom:0, backgroundColor: 'rgba(0,0,0,0.32)' },
  dist: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(8,14,26,0.7)', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  distText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  badgePos: { position: 'absolute', top: 8, right: 8 },
  nameBox: { padding: 12 },
  name: { color: '#fff', fontSize: 16, fontWeight: '800' },
  zone: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 2 },
  body: { padding: 10 },
});
