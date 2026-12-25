import { SPOTS, Spot } from '../../data/spotsData';
import { calculateSurfFromTrains, SurfHeight } from '../physics/breakerHeight';
import { calculateWindState, WindState } from '../physics/windPenalty';
import { calculateWavePower, SwellEnergy } from '../physics/swellDecomposition';
import { rateWave, SpotRating } from '../physics/waveQuality';

export interface HourlyForecast {
  time: string; // ISO string o '2026-10-27T10:00'
  hour: number;
  seaLevel?: number | null;
  water?: number | null;
  swell?: number | null;
  daylight?: boolean;
  missing?: boolean;
  surfHeight: SurfHeight;
  period: number;
  waveDirection: number;
  windSpeed: number;
  windGust: number;
  windDirection: number;
  windState: WindState;
  energy: SwellEnergy;
  rating: SpotRating;
}

export interface SpotForecastResult {
  spotId: string;
  spotName: string;
  updatedAt: string;
  isOffline: boolean;
  hours: HourlyForecast[];
  summary: {
    bestHour: number;
    maxStars: number;
    maxHeight: number;
    recommended: boolean;
  };
}

/**
 * Procesa la previsión hora a hora para un spot combinando física de rompiente, viento y estrellas.
 */
export function processSpotForecast(
  spot: Spot,
  marineHourly: {
    time: string[];
    sea_level_height_msl?: (number | null)[];
    sea_surface_temperature?: (number | null)[];
    swell_wave_height?: (number | null)[];
    wave_height: (number | null)[];
    wave_period: (number | null)[];
    wave_direction: (number | null)[];
  },
  weatherHourly: {
    time: string[];
    wind_speed_10m: (number | null)[];
    wind_gusts_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
  },
  isOffline = false
): SpotForecastResult {
  const hours: HourlyForecast[] = [];
  const times = marineHourly?.time || [];

  for (let i = 0; i < Math.min(times.length, 168); i++) {
    const timeStr = times[i];
    const h = marineHourly.wave_height?.[i] ?? 0;
    const t = marineHourly.wave_period?.[i] ?? 0;
    const dir = marineHourly.wave_direction?.[i] ?? spot.facing;

    const wSpeed = weatherHourly.wind_speed_10m?.[i] ?? 0;
    const wGust = weatherHourly.wind_gusts_10m?.[i] ?? wSpeed;
    const wDir = weatherHourly.wind_direction_10m?.[i] ?? 0;

    const surfHeight = calculateSurfFromTrains(
      spot.facing,
      spot.swellWindow,
      spot.exposureFactor,
      [{ h, t, dir }]
    );

    const windState = calculateWindState(
      spot.facing,
      wSpeed,
      wDir,
      wGust,
      spot.windShelter
    );

    const energy = calculateWavePower(h, t);

    const rating = rateWave(
      surfHeight,
      t,
      windState,
      wSpeed,
      wGust,
      spot.maxGood,
      spot.abrigoBonus,
      h
    );

    const parsedDate = new Date(timeStr);
    const hour = isNaN(parsedDate.getHours()) ? i % 24 : parsedDate.getHours();

    hours.push({
      time: timeStr,
      seaLevel: marineHourly.sea_level_height_msl?.[i],
      water: marineHourly.sea_surface_temperature?.[i],
      swell: marineHourly.swell_wave_height?.[i],
      missing: ![marineHourly.wave_height?.[i], marineHourly.wave_period?.[i], marineHourly.wave_direction?.[i],
        weatherHourly.wind_speed_10m?.[i], weatherHourly.wind_direction_10m?.[i]].every(Number.isFinite),
      hour,
      surfHeight,
      period: t,
      waveDirection: dir,
      windSpeed: wSpeed,
      windGust: wGust,
      windDirection: wDir,
      windState,
      energy,
      rating,
    });
  }

  // Resumen del spot
  let maxStars = 0;
  let bestHour = 9;
  let maxHeight = 0;

  for (const item of hours) {
    if (item.rating.stars > maxStars) {
      maxStars = item.rating.stars;
      bestHour = item.hour;
    }
    if (item.surfHeight.max > maxHeight) {
      maxHeight = item.surfHeight.max;
    }
  }

  return {
    spotId: spot.id,
    spotName: spot.name,
    updatedAt: new Date().toISOString(),
    isOffline,
    hours,
    summary: {
      bestHour,
      maxStars,
      maxHeight,
      recommended: maxStars >= 3.5,
    },
  };
}

/**
 * Genera previsión sintética/medida para inicialización inmediata o sin conexión.
 */
export function generateOfflineForecast(spot: Spot): SpotForecastResult {
  const times: string[] = [];
  const waveHeights: number[] = [];
  const wavePeriods: number[] = [];
  const waveDirs: number[] = [];
  const windSpeeds: number[] = [];
  const windGusts: number[] = [];
  const windDirs: number[] = [];

  const now = new Date();
  for (let i = 0; i < 72; i++) {
    const d = new Date(now.getTime() + i * 3600 * 1000);
    times.push(d.toISOString());

    // Curva de oleaje mediterráneo típica (0.4m a 0.85m con periodo 5.5s)
    const factor = Math.sin((i / 24) * Math.PI) * 0.3 + 0.55;
    waveHeights.push(Number(factor.toFixed(2)));
    wavePeriods.push(5.8);
    waveDirs.push(spot.facing);

    // Terral por la mañana (9h), brisa de mar por la tarde (16h)
    const h = d.getHours();
    const isMorning = h >= 6 && h <= 11;
    windSpeeds.push(isMorning ? 8 : 16);
    windGusts.push(isMorning ? 12 : 24);
    windDirs.push(isMorning ? (spot.facing + 180) % 360 : spot.facing);
  }

  return processSpotForecast(
    spot,
    {
      time: times,
      wave_height: waveHeights,
      wave_period: wavePeriods,
      wave_direction: waveDirs,
    },
    {
      time: times,
      wind_speed_10m: windSpeeds,
      wind_gusts_10m: windGusts,
      wind_direction_10m: windDirs,
    },
    true
  );
}

const OPEN_METEO_TIMEOUT_MS = 10000;

async function fetchJsonWithTimeout(url: string): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPEN_METEO_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Descarga la previsión real de Open-Meteo (marina en el punto de mar y viento en el spot).
 * Lanza si no hay red o la respuesta no es válida; quien llama decide el respaldo.
 */
export async function fetchSpotForecast(spot: Spot): Promise<SpotForecastResult> {
  const marineUrl =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${spot.seaLat}&longitude=${spot.seaLon}` +
    '&hourly=wave_height,wave_period,wave_direction,sea_level_height_msl,sea_surface_temperature,swell_wave_height' +
    '&forecast_days=7&timezone=Europe%2FMadrid&cell_selection=sea';

  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${spot.lat}&longitude=${spot.lon}` +
    '&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&daily=sunrise,sunset' +
    '&forecast_days=7&timezone=Europe%2FMadrid&wind_speed_unit=kmh';

  const [marine, weather] = await Promise.all([
    fetchJsonWithTimeout(marineUrl),
    fetchJsonWithTimeout(weatherUrl),
  ]);

  if (!marine?.hourly?.time?.length) {
    throw new Error('Respuesta marina sin datos horarios');
  }

  const result = processSpotForecast(spot, marine.hourly, weather?.hourly ?? {}, false);
  for (const h of result.hours) {
    const day = weather?.daily?.time?.indexOf(h.time.slice(0, 10));
    const end = h.time.slice(0, 11) + String(h.hour + 1).padStart(2, '0') + ':00';
    h.daylight = h.time >= weather?.daily?.sunrise?.[day] && end <= weather?.daily?.sunset?.[day];
  }
  return result;
}
