import type { HourlyForecast as Hour } from './parsers/forecastParser';

export const score = (h?: Hour) => h ? (h.rating.key === 'flat' ? 0 : h.rating.score) : null;
export const decimal = (n?: number | null) => n != null && Number.isFinite(n) ? n.toFixed(1).replace('.', ',') : '–';
export const clock = (hour: number) => String(hour).padStart(2, '0') + ':00';

export function madridNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (key: string) => parts.find(p => p.type === key)?.value;
  return part('year') + '-' + part('month') + '-' + part('day') + 'T' + part('hour') + ':00';
}

export function week(now: string) {
  return Array.from({length: 7}, (_, i) => {
    const date = new Date(Date.parse(now.slice(0,10)) + i * 86400000);
    return { key: date.toISOString().slice(0,10), label: ['Hoy','Mañana'][i] ??
      date.toLocaleDateString('es-ES', {weekday:'short', day:'numeric', timeZone:'UTC'}) };
  });
}

export function bestWindow(hours: Hour[], now: string) {
  let best: { start: Hour; average: number } | undefined;
  hours.forEach((start, i) => {
    if (start.time < now || !start.daylight) return;
    const block = hours.slice(i, i + 3);
    if (block.length !== 3 || !block.every((h,j) => h.daylight && !h.missing &&
      h.time.startsWith(start.time.slice(0,10)) && h.hour === start.hour + j)) return;
    const average = block.reduce((sum,h) => sum + score(h)!, 0) / 3;
    if (!best || average > best.average) best = { start, average };
  });
  return best;
}
