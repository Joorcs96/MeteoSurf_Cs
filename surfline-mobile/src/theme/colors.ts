/**
 * Paleta v3 MeteoSurf Cs (azul marino + aguamarina). Oscuro por defecto.
 * Mantiene nombres de clave existentes para no romper imports.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light' | 'system';

export interface AppTheme {
  mode: 'dark' | 'light';
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  line: string;
  lineSubtle: string;
  brand: string;
  accent: string;
  accentMuted: string;
  danger: string;
  heroOverlay: [string, string, string];
  ratings: {
    flat: string;
    vpoor: string;
    poor: string;
    poorfair: string;
    fair: string;
    fairgood: string;
    good: string;
    epic: string;
  };
  wind: { offshore: string; onshore: string; cross: string; glassy: string };
}

export const THEME_DARK: AppTheme = {
  mode: 'dark',
  bg: '#0b1220',
  surface: '#111a2b',
  surface2: '#172236',
  surface3: '#1f2c44',
  text: '#f3f6fb',
  textSecondary: '#b3bdcc',
  textMuted: '#8592a6',
  textFaint: '#8592a6',
  line: '#233049',
  lineSubtle: '#2e3d5a',
  brand: '#f3f6fb',
  accent: '#34e0c8',
  accentMuted: '#12343a',
  danger: '#ff6b6b',
  heroOverlay: ['rgba(11,18,32,0.15)', 'rgba(11,18,32,0.55)', '#0b1220'],
  ratings: {
    flat: '#56627a',
    vpoor: '#ff5470',
    poor: '#ff8a3d',
    poorfair: '#ffc53d',
    fair: '#c8e04a',
    fairgood: '#5fd97a',
    good: '#22c3a6',
    epic: '#a07cff',
  },
  wind: { offshore: '#3ddc84', onshore: '#ff6b6b', cross: '#ffb547', glassy: '#6fc3ff' },
};

export const THEME_LIGHT: AppTheme = {
  mode: 'light',
  bg: '#f3f6fa',
  surface: '#ffffff',
  surface2: '#eef2f7',
  surface3: '#e3e9f1',
  text: '#0c1424',
  textSecondary: '#46536a',
  textMuted: '#617089',
  textFaint: '#7a879a',
  line: '#dbe2ec',
  lineSubtle: '#c9d3e0',
  brand: '#0c1424',
  accent: '#0a8f86',
  accentMuted: '#dcf4f1',
  danger: '#c0352b',
  heroOverlay: ['rgba(12,20,36,0.05)', 'rgba(12,20,36,0.45)', 'rgba(12,20,36,0.85)'],
  ratings: {
    flat: '#b4bdca',
    vpoor: '#e0334f',
    poor: '#ec7a26',
    poorfair: '#e9b21c',
    fair: '#a6bf22',
    fairgood: '#3fb35f',
    good: '#119c84',
    epic: '#7b5cf0',
  },
  wind: { offshore: '#1f8a4c', onshore: '#c0352b', cross: '#a15c00', glassy: '#1f6fb2' },
};

export const THEME = THEME_DARK;

const RATING_LABELS = ['Plato', 'Muy malo', 'Malo', 'Malo-Regular', 'Regular', 'Regular-Bueno', 'Bueno', 'Épico'] as const;

export function getRatingColor(score: number | null | undefined, theme: AppTheme = THEME): string {
  if (score == null || !Number.isFinite(score)) return theme.line;
  const idx = Math.max(0, Math.min(7, Math.round(score)));
  const palette = [
    theme.ratings.flat,
    theme.ratings.vpoor,
    theme.ratings.poor,
    theme.ratings.poorfair,
    theme.ratings.fair,
    theme.ratings.fairgood,
    theme.ratings.good,
    theme.ratings.epic,
  ];
  return palette[idx] ?? theme.line;
}

export function getRatingLabel(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return 'Sin datos';
  const idx = Math.max(0, Math.min(7, Math.round(score)));
  return RATING_LABELS[idx] ?? 'Sin datos';
}

const THEME_MODE_KEY = 'meteosurf_theme_mode';

interface ThemeCtx {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeCtx>({
  theme: THEME_DARK,
  mode: 'dark',
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    AsyncStorage.getItem(THEME_MODE_KEY).then((v) => {
      if (v === 'light' || v === 'dark' || v === 'system') setModeState(v);
    }).catch(() => {});
  }, []);

  const setMode = (m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(THEME_MODE_KEY, m).catch(() => {});
  };

  const theme = useMemo(() => {
    if (mode === 'system') return system === 'light' ? THEME_LIGHT : THEME_DARK;
    return mode === 'light' ? THEME_LIGHT : THEME_DARK;
  }, [mode, system]);

  return React.createElement(ThemeContext.Provider, { value: { theme, mode, setMode } }, children);
}

export function useTheme() {
  return useContext(ThemeContext);
}
