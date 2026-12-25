export type BoardType = 'soft' | 'short' | 'fish' | 'mid' | 'long';

export interface Board {
  id: string;
  type: BoardType;
  label: string;
  length: string;
  volume: string;
}

export const BOARD_TYPES: { type: BoardType; label: string; min: number; max: number; note: string }[] = [
  // Rangos orientativos de altura de ola (m) por tipo de tabla. Ajustables por el usuario en una futura versión.
  { type: 'soft', label: 'Softboard', min: 0.2, max: 1.2, note: 'Para empezar y olas pequeñas' },
  { type: 'long', label: 'Longboard', min: 0.2, max: 1.2, note: 'Deslizar con poca fuerza' },
  { type: 'mid', label: 'Midlength', min: 0.4, max: 1.6, note: 'Polivalente en olas medias' },
  { type: 'fish', label: 'Fish', min: 0.4, max: 1.5, note: 'Ágil con poca pared' },
  { type: 'short', label: 'Shortboard', min: 0.7, max: 2.5, note: 'Maniobra con pared y fuerza' },
];

export function boardFit(type: BoardType, waveM: number): 'encaja' | 'justo' | 'no' {
  const r = BOARD_TYPES.find((b) => b.type === type);
  if (!r || !Number.isFinite(waveM)) return 'justo';
  if (waveM >= r.min && waveM <= r.max) return 'encaja';
  if (waveM >= r.min - 0.2 && waveM <= r.max + 0.3) return 'justo';
  return 'no';
}
