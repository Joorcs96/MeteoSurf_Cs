export type BoardType =
  | 'Longboard'
  | 'Tablón/Malibú'
  | 'Evolutiva'
  | 'Fish'
  | 'Shortboard'
  | 'Softboard'
  | 'Paddle surf'
  | 'Bodyboard';

export type BoardFitLevel = 'ideal' | 'vale' | 'justa' | 'no';

export interface Board {
  id: string;
  type: BoardType;
  label: string;
  length: string;
  volume: string;
}

export interface BoardRange {
  type: BoardType;
  label: string;
  min: number;
  max: number;
  periodoMin: number;
  note: string;
}

// Mismos rangos orientativos de altura de ola (m) y periodo mínimo (s) que la web (js/equipo.js: TABLA_RANGOS).
// ideal: rango donde la tabla va cómoda; vale/justa se calculan por cercanía (+0,2 / +0,4 m).
// periodoMin: periodo (s) por debajo del cual un encaje ideal baja un nivel a vale.
// No es una garantía de seguridad: depende también del nivel, peso y volumen.
export const BOARD_TYPES: BoardRange[] = [
  { type: 'Longboard', label: 'Longboard', min: 0.3, max: 1.0, periodoMin: 4, note: 'Deslizar con poca fuerza' },
  { type: 'Tablón/Malibú', label: 'Tablón/Malibú', min: 0.4, max: 1.3, periodoMin: 5, note: 'Estable en olas pequeñas y medias' },
  { type: 'Evolutiva', label: 'Evolutiva', min: 0.6, max: 1.6, periodoMin: 5, note: 'Polivalente en olas medias' },
  { type: 'Fish', label: 'Fish', min: 0.5, max: 1.5, periodoMin: 5, note: 'Ágil con poca pared' },
  { type: 'Shortboard', label: 'Shortboard', min: 0.9, max: 2.0, periodoMin: 6, note: 'Maniobra con pared y fuerza' },
  { type: 'Softboard', label: 'Softboard', min: 0.3, max: 1.2, periodoMin: 4, note: 'Para empezar y olas pequeñas' },
  { type: 'Paddle surf', label: 'Paddle surf', min: 0.3, max: 1.0, periodoMin: 4, note: 'Remada y olas suaves' },
  { type: 'Bodyboard', label: 'Bodyboard', min: 0.5, max: 1.8, periodoMin: 4, note: 'Ola con recorrido o hueca' },
];

const fmtNum = (x: number) => x.toFixed(1).replace('.', ',');

export function boardFit(
  type: BoardType,
  waveM: number | null | undefined,
  periodS?: number | null
): { nivel: BoardFitLevel; motivo: string } {
  const r = BOARD_TYPES.find((b) => b.type === type);
  if (!r) return { nivel: 'no', motivo: 'Tipo de tabla no reconocido' };
  if (waveM == null || !Number.isFinite(waveM)) return { nivel: 'no', motivo: 'Sin dato de ola' };

  const rango = `${fmtNum(r.min)}–${fmtNum(r.max)} m`;
  if (waveM < 0.15) {
    return { nivel: 'no', motivo: `Casi plato (${fmtNum(waveM)} m): no se mueve ninguna tabla` };
  }

  let nivel: BoardFitLevel;
  let motivo: string;

  if (waveM >= r.min && waveM <= r.max) {
    nivel = 'ideal';
    motivo = `Ola de ${fmtNum(waveM)} m, dentro del rango ideal (${rango})`;
  } else if (waveM < r.min) {
    const falta = r.min - waveM;
    if (falta <= 0.2) {
      nivel = 'vale';
      motivo = `Ola de ${fmtNum(waveM)} m: algo justa (${rango})`;
    } else if (falta <= 0.4) {
      nivel = 'justa';
      motivo = `Ola de ${fmtNum(waveM)} m: poca (${rango})`;
    } else {
      nivel = 'no';
      motivo = `Ola de ${fmtNum(waveM)} m: demasiado pequeña (${rango})`;
    }
  } else {
    const sobra = waveM - r.max;
    if (sobra <= 0.2) {
      nivel = 'vale';
      motivo = `Ola de ${fmtNum(waveM)} m: algo grande (${rango})`;
    } else if (sobra <= 0.4) {
      nivel = 'justa';
      motivo = `Ola de ${fmtNum(waveM)} m: grande (${rango})`;
    } else {
      nivel = 'no';
      motivo = `Ola de ${fmtNum(waveM)} m: demasiado grande (${rango})`;
    }
  }

  if (nivel === 'ideal' && periodS != null && Number.isFinite(periodS) && periodS < r.periodoMin) {
    nivel = 'vale';
    motivo = `Ola en rango, pero periodo corto (${Math.round(periodS)} s): menos empuje`;
  }

  return { nivel, motivo };
}
