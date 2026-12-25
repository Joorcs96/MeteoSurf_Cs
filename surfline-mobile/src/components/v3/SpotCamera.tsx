import React, { useState } from 'react';
import { Alert, Text } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Spot } from '../../data/spotsData';
import { HourlyForecast } from '../../core/parsers/forecastParser';
import { useTheme } from '../../theme/colors';
import { SurfCamPlayer, CamStreamOption } from '../video/SurfCamPlayer';
import { useVigiaStore } from '../../store/useVigiaStore';
import { getStreamsForSpot } from '../../core/parsers/streamParser';
import { circularBufferManager } from '../../services/video/circularBufferManager';
import { checkAndTriggerSwellAlert } from '../../services/notifications/swellAlerts';

export function SpotCamera({spot: currentSpot, hour}: {spot: Spot; hour?: HourlyForecast}) {
  const { theme } = useTheme();
  const { addClip } = useVigiaStore();
  const streams = getStreamsForSpot(currentSpot.id);
  const [activeStreamId,setActiveStreamId] = useState('');
  const activeStream = streams.find(s => s.id === activeStreamId) ?? streams[0];
  const [isCapturing,setIsCapturing] = useState(false);
  if (!activeStream) return null;
  const handleCaptureVigia = async () => {
    if (isCapturing) return;
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setIsCapturing(true);

      const clip = await circularBufferManager.exportLastClip(currentSpot.id);

      addClip({
        id: clip.id,
        spotId: currentSpot.id,
        spotName: currentSpot.name,
        uri: clip.uri,
        capturedAt: clip.capturedAt,
        durationMs: clip.durationMs,
        waveHeight: hour?.surfHeight.mid,
        stars: hour?.rating.stars,
        sizeBytes: clip.sizeBytes,
      });

      if (hour) await checkAndTriggerSwellAlert(currentSpot.id, currentSpot.name,
        hour.rating.stars, hour.windState.label, hour.surfHeight.mid).catch(() => {});

      Alert.alert(
        'Clip Vigía Guardado',
        `Se han grabado los últimos 20 segundos de ${currentSpot.name}. Puedes revisarlo en la pestaña Vigía.`
      );
    } catch {
      Alert.alert('Aviso', 'No se ha podido procesar el clip en este momento.');
    } finally {
      setIsCapturing(false);
    }
  };

  const streamOptions: CamStreamOption[] = streams.map((s) => ({
    id: s.id,
    name: s.short || s.name,
    type: s.type,
    streamUrl: s.streamUrl,
    fallbackUrl: s.fallbackUrl,
  }));

  return (<>
            <SurfCamPlayer
            streamUrl={activeStream.streamUrl}
            fallbackImageUrl={activeStream.fallbackUrl}
            isImageStream={activeStream.type === 'jpg'}
            isRestricted={activeStream.type === 'restricted'}
            spotName={
              activeStream.isZoneFallback
                ? `${currentSpot.name} · ZONA`
                : currentSpot.name
            }
            availableStreams={streamOptions}
            activeStreamId={activeStream.id}
            onSelectStream={(newId) => setActiveStreamId(newId)}
              onCaptureClip={handleCaptureVigia}
            />
            {activeStream.isZoneFallback ? (
            <Text style={{color:theme.textSecondary}}>
              Sin cámara propia en este spot. Vista de zona a{' '}
              {activeStream.zoneDistanceKm} km (referencia del mar cercano).
              </Text>
            ) : null}
  </>);
}
