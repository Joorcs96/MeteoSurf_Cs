import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escHtml, badge, stripHours, spotCard, statsBlock, dayTabs,
  bars24, driversGrid, factsList, faqSpot
} from '../js/v3-ui.js';

test('escHtml escapa caracteres peligrosos', () => {
  assert.equal(escHtml(`<b class="x">'&`), '&lt;b class=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(escHtml(null), '');
});

test('badge con null o sin dato muestra Sin datos', () => {
  assert.match(badge(null), /Sin datos/);
  assert.match(badge(undefined), /Sin datos/);
  assert.match(badge('x'), /Sin datos/);
  assert.doesNotMatch(badge(null), /undefined|NaN|null/);
});

test('badge con nota usa la escala 0-7', () => {
  const html = badge(5);
  assert.match(html, /class="v3-badge r5"/);
  assert.match(html, /<b>5<\/b>Regular-Bueno/);
});

test('stripHours con huecos marca casillas is-na y salen 8 casillas', () => {
  const hours = [
    { hour: 0, rating: 3 },
    { hour: 3, rating: null },
    { hour: 6, rating: 5 },
    { hour: 9, rating: 0 }
  ];
  const html = stripHours(hours, { step: 3, nowIdx: 6 });
  assert.equal((html.match(/<span>/g) || []).length, 8);
  assert.match(html, /is-na/);
  assert.match(html, /is-now/);
  assert.doesNotMatch(html, /undefined|NaN|null/);
});

test('driversGrid sin sst muestra Sin dato y nunca undefined/NaN', () => {
  const hour = {
    surf: { min: 0.4, max: 0.7, mid: 0.55 },
    windSpeed: 12, wind: { label: 'Terral' }, windDir: 270,
    tide: 0.12, swells: [{ h: 0.6, t: 8, dir: 90 }]
  };
  const html = driversGrid(hour);
  assert.match(html, /Sin dato/);
  assert.match(html, /0,4–0,7 m/);
  assert.doesNotMatch(html, /undefined|NaN|null/);
  assert.match(driversGrid(null), /Sin dato/);
});

test('resto de helpers no generan undefined, NaN ni null', () => {
  const spot = { id: 'Planetario', name: 'Planetario', zoneName: 'Grao', facing: 102, swellWindow: [45, 150], lat: 39.978, lon: 0.026, bottom: 'Arena', bestTide: 'Media', bestSwell: 'NE a E', bestWind: 'O y NO', level: 'Intermedio', hazards: 'Ninguno destacable' };
  const f = {
    hours: [{ hour: 9, rating: 4, surf: { min: 0.5, max: 0.9, mid: 0.7 }, windSpeed: 8, wind: { label: 'Calma' }, sst: null, tide: null, swells: [{ h: 0.6, t: 7, dir: 90 }] }],
    days: [{ date: '2026-12-25', hours: [{ hour: 9, rating: 4, surf: { min: 0.5, max: 0.9, mid: 0.7 } }], rating: 4, best: { hour: 9, rating: 4, surf: { min: 0.5, max: 0.9, mid: 0.7 } } }]
  };
  const outs = [
    spotCard(spot, f, { distKm: 3.2 }),
    spotCard(null, null, {}),
    statsBlock([{ label: 'OLA', value: '0,5–0,9', unit: 'm', note: 'Rodilla a muslo' }, { label: 'X', value: null }]),
    dayTabs(f.days, 0),
    bars24(f.days[0].hours, 0),
    factsList(spot),
    factsList({}),
    faqSpot(spot, f),
    faqSpot({}, null)
  ];
  for (const html of outs) {
    assert.doesNotMatch(String(html), /undefined|NaN|null/);
  }
  assert.match(spotCard(spot, f, { distKm: 3.2 }), /v3-spotcard/);
  assert.equal((bars24(f.days[0].hours, 0).match(/data-bar=/g) || []).length, 24);
});

test('la hora elegida conserva la nota cero y el tramo de tres horas', () => {
  const hour = { hour: 10, rating: 0 };
  assert.match(stripHours([{ hour: 9, rating: 0 }], { nowIdx: 10 }), /r0 is-now/);
  assert.match(driversGrid(hour), /10:00.*r0.*Plato/);
  assert.match(bars24([hour], 0), /aria-pressed="true" aria-label="10:00, Plato"/);
  assert.doesNotMatch(driversGrid({ hour: 0, rating: null }), /Plato|undefined|NaN/);
});
