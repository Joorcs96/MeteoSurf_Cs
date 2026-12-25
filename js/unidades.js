// unidades.js — Preferencias de unidades (msc_unidades) y formateadores.
// Preferencia: { altura: 'm' | 'ft', viento: 'kmh' | 'kn' | 'ms', temp: 'c' | 'f' }.
const KEY = 'msc_unidades';
const DEFECTO = { altura: 'm', viento: 'kmh', temp: 'c' };

function leer() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(KEY);
    if (raw == null) return null;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch { return null; }
}

export function getUnidades() {
  const v = leer() || {};
  return {
    altura: v.altura === 'ft' ? 'ft' : 'm',
    viento: ['kn', 'ms'].includes(v.viento) ? v.viento : 'kmh',
    temp: v.temp === 'f' ? 'f' : 'c'
  };
}

export const unidadAltura = () => getUnidades().altura;

// Devuelve true si el usuario guardó alguna preferencia (aunque sea la de por defecto).
export function hayPreferenciaUnidades() {
  return leer() != null;
}

export function setUnidades(cambios = {}) {
  const next = { ...getUnidades(), ...cambios };
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* sin almacenamiento */ }
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('unidades-cambiadas', { detail: next }));
  } catch { /* sin ventana */ }
  return next;
}

const vacio = (v) => v == null || Number.isNaN(Number(v));
const coma = (n, dec) => Number(n).toFixed(dec).replace('.', ',');

// Altura en metros (o pies si está elegido). Devuelve solo el número, con coma.
export function fmtAltura(m, dec = 1) {
  if (vacio(m)) return '–';
  const valor = getUnidades().altura === 'ft' ? Number(m) * 3.28084 : Number(m);
  return coma(valor, dec);
}

export function fmtRango(min, max) {
  if (vacio(min) || vacio(max)) return '–';
  const a = Math.max(0, Math.round(Number(min) * 10) / 10);
  const b = Math.round(Number(max) * 10) / 10;
  if (b < 0.2) return `0–${fmtAltura(0.2)}`;
  if (a === b) return fmtAltura(a);
  return `${fmtAltura(a)}–${fmtAltura(b)}`;
}

export function fmtViento(kmh) {
  if (vacio(kmh)) return '–';
  const u = getUnidades().viento;
  const x = Number(kmh);
  if (u === 'kn') return `${Math.round(x / 1.852)} kn`;
  if (u === 'ms') return `${coma(x / 3.6, 1)} m/s`;
  return `${Math.round(x)} km/h`;
}

export function fmtTemp(c) {
  if (vacio(c)) return '–';
  const x = Number(c);
  if (getUnidades().temp === 'f') return `${Math.round(x * 9 / 5 + 32)} °F`;
  return `${Math.round(x)} °C`;
}
