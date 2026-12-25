import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { SPOTS, Spot } from '../data/spotsData';
import { fetchSpotForecast, SpotForecastResult } from '../core/parsers/forecastParser';
import { madridNow } from '../core/forecastView';
import { getForecastFromCache, saveForecastToCache } from './storage/forecastCache';

async function load(spot: Spot) {
  try {
    const data = await fetchSpotForecast(spot);
    data.hours = data.hours.filter(h => !h.missing);
    if (!data.hours.length) throw Error('Sin previsión');
    saveForecastToCache(data).catch(() => {});
    return data;
  } catch {
    return getForecastFromCache(spot.id);
  }
}

export function useForecasts(spots = SPOTS) {
  const [now, setNow] = useState(() => madridNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(madridNow()), 60000);
    return () => clearInterval(timer);
  }, []);
  const results = useQueries({ queries: spots.map(spot => ({
    queryKey: ['forecast', spot.id], queryFn: () => load(spot), refetchInterval: 1800000,
  })) });
  const forecasts: Record<string, SpotForecastResult> = {};
  for (const {data} of results) if (data) forecasts[data.spotId] = data;
  return { forecasts, now, loading: results.some(r => r.isPending) };
}
