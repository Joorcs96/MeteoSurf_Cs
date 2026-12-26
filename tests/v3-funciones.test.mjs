import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getUnidades, setUnidades, hayPreferenciaUnidades,
  fmtAltura, fmtRango, fmtViento, fmtTemp
} from '../js/unidades.js';
import { encajeTabla, TIPOS_EQUIPO, TABLA_RANGOS } from '../js/equipo.js';
import { mejoresVentanas } from '../js/ventanas.js';

function mockStorage(inicial = {}) {
  const datos = { ...inicial };
  globalThis.localStorage = {
    getItem: (k) => (k in datos ? datos[k] : null),
    setItem: (k, v) => { datos[k] = String(v); },
    removeItem: (k) => { delete datos[k]; },
    clear: () => { for (const k of Object.keys(datos)) delete datos[k]; }
  };
  return datos;
}

test('unidades: sin preferencia usa salida histórica', () => {
  mockStorage();
  assert.equal(hayPreferenciaUnidades(), false);
  assert.equal(fmtAltura(1.5), '1,5');
  assert.equal(fmtAltura(null), '–');
  assert.equal(fmtTemp(20), '20 °C');
  assert.equal(fmtViento(18), '18 km/h');
});

test('unidades: convierte a pies, nudos y Fahrenheit una sola vez', () => {
  mockStorage();
  setUnidades({ altura: 'ft', viento: 'kn', temp: 'f' });
  assert.equal(hayPreferenciaUnidades(), true);
  assert.deepEqual(getUnidades(), { altura: 'ft', viento: 'kn', temp: 'f' });
  assert.equal(fmtAltura(2), '6,6');
  assert.equal(fmtRango(1, 2), '3,3–6,6');
  assert.equal(fmtViento(18.52), '10 kn');
  assert.equal(fmtTemp(20), '68 °F');
  assert.equal(fmtViento(null), '–');
});

test('unidades: preferencia corrupta cae a valores por defecto', () => {
  mockStorage({ msc_unidades: '{no-json' });
  assert.equal(hayPreferenciaUnidades(), false);
  assert.deepEqual(getUnidades(), { altura: 'm', viento: 'kmh', temp: 'c' });
  setUnidades({ viento: 'ms' });
  assert.equal(fmtViento(36), '10,0 m/s');
});

test('encaje de tabla: ideal, justa, corta de periodo y casi plato', () => {
  mockStorage();
  assert.equal(encajeTabla('Longboard', 0.7, 8).nivel, 'ideal');
  assert.equal(encajeTabla('Longboard', 0.25, 8).nivel, 'vale');
  assert.equal(encajeTabla('Longboard', 1.6, 8).nivel, 'no');
  assert.equal(encajeTabla('Longboard', 0.7, 3).nivel, 'vale');
  assert.equal(encajeTabla('Shortboard', 0.1, 10).nivel, 'no');
  assert.equal(encajeTabla('Longboard', null, 8).nivel, 'no');
  assert.equal(encajeTabla('NoExiste', 1, 8).nivel, 'no');
  for (const t of TIPOS_EQUIPO) assert.ok(TABLA_RANGOS[t], `falta rango de ${t}`);
});

function hora(hour, rating, mid = 1) {
  return { hour, date: '2026-12-25', rating, surf: { min: mid - 0.1, max: mid + 0.1, mid }, windSpeed: 18, wind: { label: 'Flojo' }, swells: [{ t: 8 }] };
}

test('mejores ventanas: franja de 3 h contiguas dentro de luz y sin huecos', () => {
  const horas = [];
  for (let h = 0; h < 24; h++) {
    if (h < 7 || h > 20) horas.push(hora(h, 3, 2));
    else if (h === 10) horas.push(hora(h, null, 1));
    else if (h >= 12 && h <= 14) horas.push(hora(h, 4, 1.5));
    else horas.push(hora(h, 2, 1));
  }
  const spots = [{ id: 'p1', name: 'Playa Uno', zone: 'norte', zoneName: 'Norte' }];
  const fc = { spots: { p1: { days: [{ date: '2026-12-25', hours: horas }] } } };
  const res = mejoresVentanas(fc, spots, { dias: 7, horas: [7, 20], largo: 3 });
  assert.equal(res.length, 1);
  assert.equal(res[0].start, 12);
  assert.equal(res[0].end, 15);
  assert.equal(res[0].ratingMin, 4);
  assert.deepEqual(res[0].horas, [12, 13, 14]);
});

test('mejores ventanas: ignora horas nocturnas y agrupa por día', () => {
  const horas = [];
  for (let h = 0; h < 24; h++) horas.push(hora(h, h === 2 ? 5 : 1, 1));
  const spots = [{ id: 'p1', name: 'Playa Uno', zone: 'norte', zoneName: 'Norte' }];
  const fc = { spots: { p1: { days: [
    { date: '2026-12-25', hours: horas },
    { date: '2026-12-26', hours: horas }
  ] } } };
  const res = mejoresVentanas(fc, spots, { dias: 7, horas: [7, 20], largo: 3 });
  assert.equal(res.length, 2);
  assert.equal(res[0].ratingMin, 1);
  assert.ok(res.every((w) => w.start >= 7 && w.end <= 21));
  assert.equal(mejoresVentanas(null, spots).length, 0);
});
