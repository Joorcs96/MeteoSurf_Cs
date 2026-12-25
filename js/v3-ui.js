// v3-ui.js — Funciones puras que devuelven HTML para el rediseño v3.
// Sin acceso al DOM: se pueden importar y probar en Node.
import { RATINGS, compass, nowIndex } from './forecast.js';
import { getUnidades, hayPreferenciaUnidades, fmtAltura, fmtRango, fmtViento, fmtTemp } from './unidades.js';

export const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const NA = 'Sin dato';

const finiteNum = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const uAlt = () => (getUnidades().altura === 'ft' ? 'ft' : 'm');

const fmt1 = (v) => {
  const n = finiteNum(v);
  if (n == null) return NA;
  return hayPreferenciaUnidades() ? fmtAltura(n, 1) : n.toFixed(1).replace('.', ',');
};

export const fmtRange = (surf) => {
  const a = finiteNum(surf?.min);
  const b = finiteNum(surf?.max);
  if (a == null || b == null) return NA;
  if (hayPreferenciaUnidades()) return fmtRango(a, b);
  const lo = Math.max(0, Math.round(a * 10) / 10);
  const hi = Math.round(b * 10) / 10;
  if (hi < 0.2) return '0,0–0,2';
  const loTxt = lo.toFixed(1).replace('.', ',');
  const hiTxt = hi.toFixed(1).replace('.', ',');
  return lo === hi ? loTxt : `${loTxt}–${hiTxt}`;
};

const ratingInt = (r) => {
  const n = finiteNum(r);
  if (n == null) return null;
  const i = Math.round(n);
  return i >= 0 && i <= 7 ? i : null;
};
const ratingCls = (r) => (r == null ? 'r-na' : `r${r}`);
const ratingLabel = (r) => (r == null ? 'Sin datos' : (RATINGS[r]?.label || 'Sin datos'));

const miniatura = (url, w = 500) => (typeof url === 'string' ? url.replace(/\/\d+px-/, `/${w}px-`) : '');

function safeNowIndex(hours) {
  if (!Array.isArray(hours) || !hours.length) return -1;
  if (typeof hours[0]?.time !== 'string') return 0;
  try { return nowIndex(hours); } catch { return 0; }
}

export function wetsuit(t) {
  if (t == null) return '';
  if (t >= 24) return 'Bañador o licra';
  if (t >= 21) return 'Neopreno corto de 2 mm';
  if (t >= 18) return 'Neopreno 3/2 mm';
  if (t >= 15) return 'Neopreno 4/3 mm';
  return 'Neopreno 5/4 mm y escarpines';
}

function dayParts(date, i) {
  const d = new Date(`${date || ''}T12:00:00`);
  if (isNaN(d.getTime())) return { short: 'Hoy', full: 'Hoy' };
  if (i === 0) return { short: 'Hoy', full: 'Hoy' };
  if (i === 1) return { short: 'Mañana', full: 'Mañana' };
  return { short: `${DOW[d.getDay()]} ${d.getDate()}`, full: `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}` };
}

function pickBest(hours) {
  const list = Array.isArray(hours) ? hours : [];
  const daylight = list.filter((h) => h && h.hour >= 7 && h.hour <= 20);
  const pool = (daylight.length ? daylight : list).filter((h) => ratingInt(h?.rating) != null);
  if (!pool.length) return null;
  return pool.reduce((a, b) => {
    const ra = ratingInt(a.rating), rb = ratingInt(b.rating);
    if (rb !== ra) return rb > ra ? b : a;
    return (finiteNum(b.surf?.mid) ?? 0) > (finiteNum(a.surf?.mid) ?? 0) ? b : a;
  });
}

// Insignia de nota: número 0-7 y etiqueta de la escala de siempre.
export function badge(rating) {
  const r = ratingInt(rating);
  if (r == null) return '<span class="v3-badge r-na">Sin datos</span>';
  return `<span class="v3-badge ${ratingCls(r)}"><b>${r}</b>${escHtml(ratingLabel(r))}</span>`;
}

// Tira de casillas cada `step` horas (por defecto 8 casillas: 00, 03 ... 21).
export function stripHours(hours, { step = 3, nowIdx = null } = {}) {
  const list = Array.isArray(hours) ? hours : [];
  const safeStep = Math.max(1, Math.round(Number(step)) || 3);
  const count = Math.ceil(24 / safeStep);
  const nowN = finiteNum(nowIdx);
  const nowHour = nowN == null ? null : ((Math.floor(nowN) % 24) + 24) % 24;
  let html = '';
  for (let k = 0; k < count; k++) {
    const hour = k * safeStep;
    const h = list.find((x) => x && finiteNum(x.hour) === hour);
    const r = ratingInt(h?.rating);
    const isNow = nowHour != null && hour <= nowHour && nowHour < hour + safeStep;
    const bar = r == null
      ? '<i class="is-na"></i>'
      : `<i class="${ratingCls(r)}${isNow ? ' is-now' : ''}"></i>`;
    html += `<span>${bar}${String(hour).padStart(2, '0')}</span>`;
  }
  return `<div class="v3-strip" style="--n:${count}" role="img" aria-label="Nota por horas cada ${safeStep} h">${html}</div>`;
}

// Tarjeta de spot con foto, distancia, insignia, nombre y tira de hoy.
export function spotCard(spot, f, { distKm } = {}) {
  if (!spot) return '';
  const hours = Array.isArray(f?.hours) ? f.hours : [];
  const ni = safeNowIndex(hours);
  const h = ni >= 0 ? hours[ni] : null;
  const r = ratingInt(h?.rating);
  const today = Array.isArray(f?.days) && f.days[0] ? f.days[0] : null;
  const dayHours = Array.isArray(today?.hours) && today.hours.length
    ? today.hours
    : (h ? hours.filter((x) => x && x.date === h.date) : hours);
  const strip = stripHours(dayHours, { step: 3, nowIdx: today && h ? h.hour : null });
  const img = spot.photo?.thumb ? miniatura(spot.photo.thumb, 500) : '';
  const distN = finiteNum(distKm);
  const dist = distN == null ? '' : `<span class="dist">${distN < 1 ? `${Math.max(0, Math.round(distN * 1000))} m` : `${distN.toFixed(distN < 10 ? 1 : 0).replace('.', ',')} km`}</span>`;
  const name = spot.name || 'Spot';
  const zona = spot.zoneName || '';
  return `<a class="v3-spotcard ${ratingCls(r)}" href="#/spot/${encodeURIComponent(spot.id ?? '')}" aria-label="${escHtml(name)}: ${r == null ? 'sin datos' : escHtml(`${fmtRange(h?.surf)} ${uAlt() === 'ft' ? 'pies' : 'metros'}, ${ratingLabel(r)}`)}">
    <div class="ph">
      ${img ? `<img src="${escHtml(img)}" alt="" loading="lazy" decoding="async">` : ''}
      ${dist}
      ${badge(r)}
      <span class="name"><strong>${escHtml(name)}</strong><small>${escHtml(zona)}</small></span>
    </div>
    <div class="body">${strip}</div>
  </a>`;
}

// Bloque de cifras grandes: OLA · VIENTO · MAREA (o lo que se le pase).
export function statsBlock(items) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const cols = Math.max(1, list.length);
  const html = list.map((it) => {
    const label = it.label == null ? '' : escHtml(it.label);
    const value = it.value == null || it.value === '' ? 'Sin dato' : escHtml(it.value);
    const unit = it.unit ? `<small>${escHtml(it.unit)}</small>` : '';
    const note = it.note ? `<span class="note">${escHtml(it.note)}</span>` : '';
    return `<div class="v3-stat"><span class="v3-eyebrow">${label}</span><span class="v3-num">${value}${unit}</span>${note}</div>`;
  }).join('');
  return `<div class="v3-stats" style="--cols:${cols}">${html}</div>`;
}

// Pestañas de día: Hoy, Mañana y luego sáb 27..., con el pico de cada día.
export function dayTabs(days, sel = 0) {
  const list = Array.isArray(days) ? days : [];
  const selN = finiteNum(sel) ?? 0;
  const html = list.map((d, i) => {
    const parts = dayParts(d?.date, i);
    let best = d?.best || null;
    if (!best && Array.isArray(d?.hours)) best = pickBest(d.hours);
    const br = ratingInt(best?.rating);
    const hourTxt = best && finiteNum(best.hour) != null ? `${String(Math.min(23, Math.max(0, Math.round(Number(best.hour))))).padStart(2, '0')}:00` : '';
    const peak = br == null
      ? `<span class="pk"><i class="r-na"></i>Sin dato</span>`
      : `<span class="pk"><i class="${ratingCls(br)}"></i>${hourTxt ? `${hourTxt} · ` : ''}${br}</span>`;
    return `<button type="button" class="v3-daytab" role="tab" data-day="${i}" aria-selected="${i === selN}" aria-pressed="${i === selN}" title="${escHtml(parts.full)} · ${br == null ? 'Sin datos' : escHtml(ratingLabel(br))}">
      <span class="d">${escHtml(parts.short)}</span>${peak}
    </button>`;
  }).join('');
  return `<div class="v3-daytabs" role="tablist" aria-label="Días de previsión">${html}</div>`;
}

// 24 barras por nota. La hora seleccionada se marca con aria-pressed.
export function bars24(hours, selIdx = -1) {
  const list = Array.isArray(hours) ? hours : [];
  const sel = finiteNum(selIdx) ?? -1;
  let bars = '';
  let axis = '';
  for (let i = 0; i < 24; i++) {
    const h = list[i] || null;
    const r = ratingInt(h?.rating);
    const hourN = finiteNum(h?.hour);
    const hour = hourN == null ? i : Math.min(23, Math.max(0, Math.round(hourN)));
    const label = r == null ? 'Sin datos' : ratingLabel(r);
    const height = r == null ? 10 : Math.round(20 + (r / 7) * 80);
    bars += `<button type="button" data-bar="${i}" aria-pressed="${i === sel}" aria-label="${String(hour).padStart(2, '0')}:00, ${escHtml(label)}"><i class="${ratingCls(r)}" style="height:${height}%"></i></button>`;
    axis += `<span>${String(hour).padStart(2, '0') + 'h'}</span>`;
  }
  return `<div class="v3-hour-scroll"><div class="v3-bars" style="--n:24" role="group" aria-label="Nota por horas">${bars}</div><div class="v3-bars-axis" style="--n:24" aria-hidden="true">${axis}</div></div>`;
}

// Qué explica la nota de una hora concreta.
export function driversGrid(hour) {
  const h = hour && typeof hour === 'object' ? hour : null;
  const surfTxt = h && fmtRange(h.surf) !== NA ? `${fmtRange(h.surf)} ${uAlt()}` : NA;

  const wN = finiteNum(h?.windSpeed);
  const windTxt = wN == null ? NA : (hayPreferenciaUnidades() ? fmtViento(wN) : `${Math.round(wN)} km/h`);
  const windLabel = h?.wind?.label || h?.wind?.txt || '';
  const windDirTxt = h?.windDirTxt || (h?.windDir != null && finiteNum(h.windDir) != null ? compass(h.windDir) : '');
  const windNote = [windLabel, windDirTxt].filter(Boolean).join(' · ');

  const tideN = finiteNum(h?.tide);
  const tideTxt = tideN == null ? NA : `${tideN >= 0 ? '+' : ''}${tideN.toFixed(2).replace('.', ',')} m`;

  const sw = Array.isArray(h?.swells) && h.swells[0] ? h.swells[0] : null;
  const swT = finiteNum(sw?.t);
  const periodN = swT ?? finiteNum(h?.period) ?? finiteNum(h?.wavePeriod);
  const periodTxt = periodN == null ? NA : `${Math.round(periodN)} s`;

  const sstN = finiteNum(h?.sst);
  const aguaTxt = sstN == null ? NA : (hayPreferenciaUnidades() ? fmtTemp(sstN) : `${Math.round(sstN)} °C`);

  let swellTxt = NA;
  if (sw && finiteNum(sw.h) != null) {
    const dir = sw.dir != null && finiteNum(sw.dir) != null ? ` · ${compass(sw.dir)}` : '';
    const t = swT != null ? ` · ${Math.round(swT)} s` : '';
    swellTxt = `${fmt1(sw.h)} ${uAlt()}${t}${dir}`;
  }

  const item = (label, value, note = '') =>
    `<div class="v3-driver"><span class="v3-eyebrow">${escHtml(label)}</span><strong>${escHtml(value)}</strong>${note ? `<span class="note">${escHtml(note)}</span>` : ''}</div>`;

  const time = finiteNum(h?.hour);
  return `<div class="v3-explanation"><b>Qué explica la nota</b><span>${time == null ? NA : String(time).padStart(2, '0') + ':00'}</span>${badge(h?.rating)}</div><div class="v3-drivers" aria-label="Qué explica la nota">
    ${item('Ola', surfTxt)}
    ${item('Viento', windTxt, windNote)}
    ${item('Marea', tideTxt)}
    ${item('Periodo', periodTxt)}
    ${item('Agua', aguaTxt)}
    ${item('Mar de fondo', swellTxt)}
  </div>`;
}

// Ficha técnica con los campos que ya existen en spots.js.
export function factsList(spot) {
  const s = spot && typeof spot === 'object' ? spot : {};
  const txt = (v) => (v == null || v === '' ? NA : String(v));
  const facing = finiteNum(s.facing);
  let ori = NA;
  if (facing != null) {
    const deg = Math.round(((facing % 360) + 360) % 360);
    ori = `Mira al ${compass(facing)} (${deg}°)`;
    if (Array.isArray(s.swellWindow) && finiteNum(s.swellWindow[0]) != null && finiteNum(s.swellWindow[1]) != null) {
      ori += ` · Mar útil ${compass(s.swellWindow[0])} a ${compass(s.swellWindow[1])}`;
    }
  }
  const lat = finiteNum(s.lat), lon = finiteNum(s.lon);
  const coords = lat != null && lon != null ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : NA;
  const rows = [
    ['Orientación', ori],
    ['Fondo', txt(s.bottom)],
    ['Mejor marea', txt(s.bestTide)],
    ['Mejor mar', txt(s.bestSwell)],
    ['Mejor viento', txt(s.bestWind)],
    ['Nivel', txt(s.level)],
    ['Peligros', txt(s.hazards)],
    ['Coordenadas', coords]
  ];
  return `<dl class="v3-facts">${rows.map(([k, v]) => `<div><dt>${escHtml(k)}</dt><dd>${escHtml(v)}</dd></div>`).join('')}</dl>`;
}

// Preguntas frecuentes generadas con datos reales (sin inventar nada).
export function faqSpot(spot, f) {
  const s = spot && typeof spot === 'object' ? spot : {};
  const name = s.name || 'este spot';
  const day = Array.isArray(f?.days) && f.days[0] ? f.days[0] : null;
  const allHours = Array.isArray(f?.hours) ? f.hours : (Array.isArray(day?.hours) ? day.hours : []);
  const ni = safeNowIndex(allHours);
  const h = ni >= 0 ? allHours[ni] : null;
  const shown = h || day?.best || null;

  let como = 'Sin dato';
  if (shown) {
    const r = ratingInt(shown.rating);
    const parts = [];
    if (fmtRange(shown.surf) !== NA) parts.push(`${fmtRange(shown.surf)} ${uAlt()}`);
    if (r != null) parts.push(ratingLabel(r));
    const wN = finiteNum(shown.windSpeed);
    if (wN != null) parts.push(`viento ${hayPreferenciaUnidades() ? fmtViento(wN) : `${Math.round(wN)} km/h`}${shown.wind?.label ? ` (${shown.wind.label})` : ''}`);
    como = parts.length ? parts.join(' · ') : 'Sin dato';
  }

  const best = day?.best?.rating != null ? day.best : pickBest(day?.hours);
  let mejor;
  if (best) {
    const r = ratingInt(best.rating);
    const hh = finiteNum(best.hour);
    const hora = hh == null ? '' : ` a las ${String(Math.round(hh)).padStart(2, '0')}:00`;
    const partes = [];
    if (fmtRange(best.surf) !== NA) partes.push(`${fmtRange(best.surf)} ${uAlt()}`);
    if (r != null) partes.push(ratingLabel(r));
    mejor = partes.length ? `La mejor hora de hoy es${hora || ' la del pico'}, con ${partes.join(' · ')}.` : 'Sin dato';
  } else mejor = 'Sin dato';

  const sstN = finiteNum(shown?.sst);
  const traje = sstN == null ? 'Sin dato de temperatura del agua.' : `${hayPreferenciaUnidades() ? fmtTemp(sstN) : `${Math.round(sstN)} °C`} de agua: ${wetsuit(sstN)}.`;

  const mar = [s.bestSwell ? `mar ${s.bestSwell}` : 'mar sin dato', s.bestWind ? `viento ${s.bestWind}` : 'viento sin dato', s.bestTide ? `mejor marea ${s.bestTide}` : 'marea sin dato'];
  const funciona = `Funciona con ${mar.join(', ')}.`;

  const qa = [
    [`¿Cómo está hoy ${name}?`, como],
    ['¿Cuál es la mejor hora hoy?', mejor],
    ['¿Qué traje me pongo?', traje],
    ['¿Con qué mar y viento funciona?', funciona]
  ];
  return `<div class="v3-faq">${qa.map(([q, a]) => `<details><summary>${escHtml(q)}</summary><p>${escHtml(a)}</p></details>`).join('')}</div>`;
}
