// app.js — MeteoSurf_Cs: rutas, vistas y renderizado.
import { SPOTS, ZONES } from './spots.js';
import { loadForecast, loadRealtime, antiguedadRealtime, nowIndex, tideExtremes, compass, RATINGS, norm360, windState } from './forecast.js';
import { compassSVG, dirArrow } from './compass.js';
import { loadCams, loadStreams, camsForSpot, playCam, stopCam, playClip, recordClip, estadoStream, iniciarVigiaOla, vigias } from './cams.js';
import { aplicarNowcast } from './nowcast.js';
import { iniciarCapas, motorLeaflet } from './mapa-capas.js';
import { puntosSector, puntoEnRumbo, LARGO_FLECHA } from './orientaciones-mapa.js';
import { createJornadaView } from './jornada.js';
import { initNotificaciones } from './notificaciones.js';
import { badge as v3Badge, spotCard as v3SpotCard, statsBlock as v3StatsBlock, dayTabs as v3DayTabs, bars24 as v3Bars24, driversGrid as v3DriversGrid, factsList as v3FactsList, faqSpot as v3FaqSpot } from './v3-ui.js';
// Onboarding para principiantes: solo se abre desde la ayuda voluntaria
function showOnboarding() {
  const overlay = document.querySelector('.onboard-overlay');
  if (!overlay) return;
  overlay.style.display = 'flex';
  const btn = overlay.querySelector('#onboard-btn') || overlay.querySelector('.onboard-btn') || overlay.querySelector('button');
  if (btn) btn.onclick = () => { overlay.style.display = 'none'; };
  overlay.onclick = (e) => { if (e.target === overlay) overlay.style.display = 'none'; };
}

// Modal y ventajas Pro
export function showProModal(force = false) {
  if (!force && sessionStorage.getItem('pro_shown')) return;
  sessionStorage.setItem('pro_shown', '1');
  const overlay = document.querySelector('#pro-modal');
  if (overlay) overlay.style.display = 'flex';
}

export function hideProModal() {
  const overlay = document.querySelector('#pro-modal');
  if (overlay) overlay.style.display = 'none';
}


const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const state = { fc: null, realtime: null, rewinds: null, zone: 'all', calZone: 'fav', dayIdx: 0, camIdx: 0, spotId: null, rewindMonth: null, rewindDay: null, rewindCalendarOpen: null, rewindStripOpen: false, jornada: null };

// Asistente de previsión (se carga aparte para no retrasar el primer pintado)
let aiMod = null;
const assistant = () => (aiMod ??= import('./assistant.js'));

// ---------- Preferencias ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('msc_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('msc_' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
};
const DEFAULT_FAVS = ['Planetario', 'Voramar', 'MorroGos', 'Palaciet'];
const savedFavs = store.get('favs', null);
// Una sola vez: sin favoritos guardados (o lista vacía antigua) se cargan los 4 de Jordi; luego se respeta lo que elija
const favsInit = !store.get('favsInit', false) && (!Array.isArray(savedFavs) || !savedFavs.length);
const favs = new Set(favsInit ? DEFAULT_FAVS : savedFavs || []);
if (favsInit) store.set('favs', [...favs]);
store.set('favsInit', true);
const toggleFav = (id) => { favs.has(id) ? favs.delete(id) : favs.add(id); store.set('favs', [...favs]); };

// Planetario siempre primero; el resto en el orden de la costa
const DEFAULT_SPOT = 'Planetario';
const ordered = () => [...SPOTS].sort((a, b) => (b.id === DEFAULT_SPOT) - (a.id === DEFAULT_SPOT));
const favoriteSpots = () => [...favs].map((id) => SPOTS.find((s) => s.id === id)).filter(Boolean);

let userPos = null;
function maxRatingWeek(s, fc) {
  const spotFc = fc?.spots[s.id];
  if (!spotFc?.days?.length) return { maxR: -1, maxSurf: 0 };
  const days = spotFc.days.slice(0, 7);
  let maxR = -1;
  let maxSurf = 0;
  for (const d of days) {
    if (d.rating != null && !isNaN(d.rating) && d.rating > maxR) {
      maxR = d.rating;
    }
    const pool = d.hours || [];
    for (const h of pool) {
      if (h.rating != null && !isNaN(h.rating) && h.rating > maxR) {
        maxR = h.rating;
      }
      const surfVal = h.surf?.mid ?? h.surf?.max ?? 0;
      if (surfVal > maxSurf) maxSurf = surfVal;
    }
  }
  return { maxR, maxSurf };
}

function distanceTo(spot, pos) {
  if (!pos || spot.lat == null || spot.lon == null) return Infinity;
  const rad = Math.PI / 180;
  const dLat = (spot.lat - pos.lat) * rad;
  const dLon = (spot.lon - pos.lon) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(pos.lat * rad) * Math.cos(spot.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sortSpots(list, mode, fc, pos) {
  if (mode === 'best_week' && fc) {
    return [...list].sort((a, b) => {
      const ra = maxRatingWeek(a, fc);
      const rb = maxRatingWeek(b, fc);
      if (rb.maxR !== ra.maxR) return rb.maxR - ra.maxR;
      if (rb.maxSurf !== ra.maxSurf) return rb.maxSurf - ra.maxSurf;
      return (b.id === DEFAULT_SPOT) - (a.id === DEFAULT_SPOT);
    });
  }
  if (mode === 'nearest' && pos) {
    return [...list].sort((a, b) => distanceTo(a, pos) - distanceTo(b, pos));
  }
  return list;
}

// ---------- Formato ----------
const m = (x) => (x == null || isNaN(x) ? '–' : x.toFixed(1));
const range = (s) => {
  if (!s || s.min == null || s.max == null || isNaN(s.min) || isNaN(s.max)) return '–';
  const a = Math.max(0, Math.round(s.min * 10) / 10), b = Math.round(s.max * 10) / 10;
  if (b < 0.2) return '0–0.2';
  return a === b ? `${a}` : `${a}–${b}`;
};
const kmh = (x) => (x == null || isNaN(x) ? '–' : Math.round(x) + ' km/h');
const rnd = (x) => (x == null || isNaN(x) ? '–' : Math.round(x));
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayName = (date, i) => {
  const d = new Date(date + 'T12:00:00');
  return i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DOW[d.getDay()];
};
const dayShort = (date) => { const d = new Date(date + 'T12:00:00'); return `${d.getDate()} ${MON[d.getMonth()]}`; };
const ratingCls = (r) => (r == null || isNaN(r) ? 'r-na' : `r${r}`);
const ratingLabel = (r) => (r == null || isNaN(r) ? 'Sin datos' : (RATINGS[r]?.label ?? '–'));
const goodDay = (d) => d?.rating != null && Number(d.rating) >= 5;
const goodLabel = (r) => Number(r) >= 6 ? 'Día muy bueno' : 'Día bueno';
const hClass = (h) => (h == null || isNaN(h) ? 'hc0' : `hc${h < 0.2 ? 0 : h < 0.4 ? 1 : h < 0.6 ? 2 : h < 0.9 ? 3 : h < 1.3 ? 4 : h < 2 ? 5 : 6}`);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = {
  star: '<svg class="icon" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  back: '<svg class="icon" viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M15 18l-6-6 6-6"/></svg>',
  wave: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M2 12c3 0 3-3 6-3s3 3 6 3 3-3 6-3M2 17c3 0 3-3 6-3s3 3 6 3 3-3 6-3"/></svg>',
  wind: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/></svg>',
  cam: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M15 10l5-3v10l-5-3M3 7h12v10H3z"/></svg>',
  rewind: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><polygon points="11 19 2 12 11 5 11 19"/><polygon points="22 19 13 12 22 5 22 19"/></svg>',
  search: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  clock: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  calendar: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  arrowRight: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
  car: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px" aria-hidden="true"><rect x="3" y="11" width="18" height="8" rx="2"/><path d="M5 11l2-5h10l2 5"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/></svg>',
  chat: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  pin: '<svg class="icon" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>'
};

const WIND_SHORT = { glassy: 'Calma', offshore: 'Terral', crossoff: 'T.cruz', cross: 'Cruz', crosson: 'M.cruz', onshore: 'Mar' };

// ---------- Observaciones de Puertos del Estado ----------
const realNumber = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const realValue = (v, unit, decimals = 1, min = 0, max = 100) =>
  realNumber(v, min, max) ? `${v.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} ${unit}` : 'Sin dato';
function realStatus(obs) {
  const age = antiguedadRealtime(obs);
  const stale = age == null || age > 180 || obs?.obsoleto === true;
  const elapsed = age == null ? 'Sin fecha válida' : age < 1 ? 'hace menos de 1 min'
    : age < 60 ? `hace ${Math.floor(age)} min` : `hace ${Math.floor(age / 60)} h${Math.floor(age % 60) ? ` ${Math.floor(age % 60)} min` : ''}`;
  return { stale, label: obs ? `${elapsed}${stale ? ' · dato antiguo o no válido' : ''}` : 'Sin datos disponibles' };
}
function realDirection(obs) {
  return realNumber(obs?.direccion_grados, 0, 360) ? `${compass(obs.direccion_grados)} ${Math.round(obs.direccion_grados)}°` : 'dirección sin dato';
}
function realSource(obs, spot) {
  if (!obs) return '';
  let distance = '';
  if (spot && realNumber(obs.lat, -90, 90) && realNumber(obs.lon, -180, 180)) {
    const rad = Math.PI / 180;
    const a = Math.sin((obs.lat - spot.lat) * rad / 2) ** 2 + Math.cos(spot.lat * rad) * Math.cos(obs.lat * rad) * Math.sin((obs.lon - spot.lon) * rad / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
    distance = ` · a ${Math.max(1, Math.round(km))} km del spot`;
  } else if (realNumber(obs.distancia_km, 0, 20000)) {
    distance = ` · a ${Math.round(obs.distancia_km)} km de Castellón`;
  }
  return esc(`${String(obs.estacion || 'Estación de Puertos del Estado').replace('Mareografo', 'Mareógrafo')}${distance}`);
}
function realComparison(spot, obs) {
  if (realStatus(obs).stale || !realNumber(obs?.altura_m, 0, 20) || state.fc?.stale) return '';
  // Open-Meteo devuelve horas civiles de Madrid, incluso si el visitante está en otra zona.
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(obs.fecha)).map((p) => [p.type, p.value]));
  const key = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}`;
  const matching = state.fc?.spots[spot.id]?.hours.filter((h) => h.time.slice(0, 13) === key) || [];
  // Sin coincidencia (o con hora duplicada por cambio de hora), no inventar comparación.
  if (matching.length !== 1 || !realNumber(matching[0].waveHeight, 0, 20)) return '';
  return `<p class="realtime-compare">${parts.hour}:00 · Previsto ${realValue(matching[0].waveHeight, 'm', 1, 0, 20)}, real ${realValue(obs.altura_m, 'm', 1, 0, 20)}<span>Oleaje mar adentro del spot frente a la boya; son lugares distintos.</span></p>`;
}
function realtimeCard(spot) {
  const wave = state.realtime?.oleaje?.principal;
  const wind = state.realtime?.viento;
  const sea = state.realtime?.nivel_mar;
  const row = (label, obs, valid, values) => {
    const status = realStatus(obs);
    return `<div class="realtime-row${status.stale || !valid ? ' is-stale' : ''}"><div class="realtime-row-top"><b>${label}</b><span>${esc(status.label)}</span></div>
      <div class="realtime-values">${valid ? values : 'Sin datos disponibles'}</div>${obs ? `<div class="realtime-source">${realSource(obs, spot)}</div>` : ''}</div>`;
  };
  return `<section class="card realtime-card" aria-label="Datos reales ahora"><h2>Datos reales ahora</h2>
    <p class="realtime-credit"><a href="https://portus.puertos.es/" target="_blank" rel="noopener">Puertos del Estado</a> · observaciones cercanas</p>
    ${row('Boya', wave, realNumber(wave?.altura_m, 0, 20), `<strong>${realValue(wave?.altura_m, 'm', 1, 0, 20)}</strong> · ${realValue(wave?.periodo_s, 's', 1, 0, 30)} · ${realDirection(wave)}`)}
    ${row('Viento real', wind, realNumber(wind?.velocidad_ms, 0, 75), `<strong>${realValue(wind?.velocidad_ms * 3.6, 'km/h', 0, 0, 270)}</strong> · racha ${realValue(wind?.racha_ms == null ? null : wind.racha_ms * 3.6, 'km/h', 0, 0, 360)} · ${realDirection(wind)}`)}
    ${row('Nivel del mar', sea, realNumber(sea?.nivel_m, -3, 5), `<strong>${realValue(sea?.nivel_m, 'm', 2, -3, 5)}</strong> · referencia del mareógrafo`)}
    ${realComparison(spot, wave)}
  </section>`;
}
function realtimeLine() {
  const wave = state.realtime?.oleaje?.principal;
  const status = realStatus(wave);
  const valid = realNumber(wave?.altura_m, 0, 20);
  return `<p class="realtime-line${status.stale || !valid ? ' is-stale' : ''}"><b>${esc(wave?.estacion || 'Boya')}</b> · ${valid ? `${realValue(wave.altura_m, 'm', 1, 0, 20)} · ${realValue(wave.periodo_s, 's', 1, 0, 30)} · ${realDirection(wave)}` : 'Sin datos disponibles'}<span>${esc(status.label)}${wave ? ` · ${realNumber(wave.distancia_km, 0, 20000) ? `${Math.round(wave.distancia_km)} km de Castellón · ` : ''}Puertos del Estado` : ''}</span></p>`;
}
function updateRealtime() {
  document.querySelectorAll('[data-realtime-spot]').forEach((el) => {
    const spot = SPOTS.find((s) => s.id === el.dataset.realtimeSpot);
    if (spot) el.innerHTML = realtimeCard(spot);
  });
  document.querySelectorAll('[data-realtime-list]').forEach((el) => { el.innerHTML = realtimeLine(); });
}

function toast(t) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = t;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

let jornadaView = null;
function getJornadaView() {
  if (!jornadaView) {
    jornadaView = createJornadaView({
      root: view, state, store, spots: SPOTS, favs, toggleFav, esc,
      ratingCls, ratingLabel, compass, camsForSpot, playCam, stopCam,
      clipsForSpot, toast, realNumber, realValue, realDirection, realSource,
      realStatus, initAemetMapWidget, footer
    });
  }
  return jornadaView;
}

function renderJornada() {
  document.title = 'Jornada · MeteoSurf_Cs';
  getJornadaView().render();
}

// ---------- Rutas ----------
function route() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart] = raw.split('?');
  const [page, arg] = pathPart.split('/');
  const isJornada = page === 'jornada';
  if (!page) {
    history.replaceState(null, '', '#/ahora');
  }
  if (page !== 'spot') state.spotId = null;
  document.body.classList.toggle('vista-mapa', page === 'mapa');
  document.body.classList.toggle('vista-ahora', page === 'ahora');
  document.body.classList.toggle('vista-jornada', isJornada);
  document.body.classList.toggle('vista-prevision', page === 'prevision' || page === 'favoritos');
  document.body.classList.toggle('vista-home', page === 'ahora');
  document.body.classList.toggle('vista-camaras', page === 'camaras');
  document.body.classList.toggle('vista-calendario', page === 'calendario');
  const activeNav = isJornada ? 'jornada'
    : page === 'favoritos' || page === 'calendario' || page === 'spot' ? 'prevision'
    : !page || page === 'ahora' ? 'ahora'
    : page;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === activeNav));
  document.querySelectorAll('[data-util]').forEach((a) => a.classList.toggle('active', a.dataset.util === page));
  renderQuickSpots();
  const savedClip = $('#save-clip');
  if (savedClip?.dataset.url) URL.revokeObjectURL(savedClip.dataset.url);
  if (window._mapaResizeHandler && page !== 'mapa') {
    window.removeEventListener('resize', window._mapaResizeHandler);
    window._mapaResizeHandler = null;
  }
  document.querySelectorAll('.cam, #hero-cam-target').forEach(stopCam);
  if (page === 'spot' && arg) return renderSpot(decodeURIComponent(arg));
  if (page === 'mapa') return renderMap();
  if (page === 'camaras') return renderCams();
  if (page === 'asistente') return renderAssistant();
  if (page === 'calendario') return renderCalendario();
  if (page === 'pro') return renderPro();
  if (page === 'favoritos') { state.zone = 'fav'; return renderPrevision(); }
  if (page === 'prevision') {
    if (state.zone === 'fav') state.zone = 'all';
    return renderPrevision();
  }
  if (page === 'ahora') return renderAhora();
  if (isJornada) return renderJornada();
  return renderAhora();
}

// Datos calculados para la portada Ahora
function getSpotNowData(spot, fc) {
  const spotFc = fc?.spots?.[spot.id];
  const hours = spotFc?.hours || [];
  const idx = nowIndex(hours);
  const h = hours[idx] || null;
  const rating = h?.rating ?? 0;
  const surfMid = h?.surf?.mid ?? (h?.surfMin != null && h?.surfMax != null ? (h.surfMin + h.surfMax) / 2 : 0);
  const surfRange = h?.surf ? range(h.surf) : (surfMid ? `${surfMid.toFixed(1)} m` : '–');
  const sw = h?.swells?.[0];
  const period = sw?.t ? Math.round(sw.t) : (h?.period ? Math.round(h.period) : null);
  const swellDir = sw?.dir != null ? compass(sw.dir) : '';
  const windSpd = h?.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) : 0;
  const windDir = h?.windDirTxt || (h?.wind?.direction != null ? compass(h.wind.direction) : '');
  const windType = h?.wind?.txt || WIND_SHORT[h?.wind?.key] || (h?.wind?.key === 'offshore' ? 'Terral' : h?.wind?.key === 'onshore' ? 'Mar adentro' : h?.wind?.key === 'glassy' ? 'Calma' : '');
  const score = rating * 100 + surfMid;

  let recomendacion = '';
  if (rating >= 6) {
    recomendacion = '¡Momento excelente! Ola muy bien formada y viento idóneo. Sesión recomendada de referencia hoy.';
  } else if (rating >= 4) {
    recomendacion = 'Buenas condiciones para entrar. Olas bien formadas y viento favorable en este punto.';
  } else if (rating >= 3) {
    recomendacion = 'Baño entretenido con tablón o corcho. Rompiente con fuerza suficiente para surfear.';
  } else if (surfMid >= 0.4) {
    recomendacion = 'Ola pequeña o viento algo lateral. Mejor con tabla de volumen o buscando el punto de marea.';
  } else {
    recomendacion = 'Mar prácticamente plato ahora mismo. Conviene esperar un repunte de periodo o terral.';
  }

  const cams = camsForSpot(spot);
  const clips = clipsForSpot(spot);

  return {
    spot,
    h,
    rating,
    ratingLabel: ratingLabel(rating),
    ratingCls: ratingCls(rating),
    surfMid,
    surfRange,
    period,
    swellDir,
    windSpd,
    windDir,
    windType,
    score,
    recomendacion,
    hasCam: cams.length > 0,
    hasRewind: clips.length > 0,
    camId: cams[0]?.id || null
  };
}

function renderHeroNowCard(d, chosen = false) {
  const { spot, ratingLabel, ratingCls, surfRange, period, swellDir, windSpd, windDir, windType, recomendacion, hasCam, hasRewind } = d;
  const isFav = favs.has(spot.id);
  const hours = state.fc?.spots?.[spot.id]?.hours || [];
  const upcoming = hours.slice(nowIndex(hours), nowIndex(hours) + 4);

  return `
    <div class="hero-now-wrap">
      <div class="spot-card2 hero-now-card ${ratingCls}">
        <div class="hero-now-media">
          <div id="hero-cam-target" class="hero-now-cam-box" data-camspot="${esc(spot.id)}"></div>
          <span class="hero-now-badge">${ICON.wave} ${chosen ? 'Tu spot ahora' : 'Mejor opción local ahora'}</span>
          <button class="fav-btn fav sc-fav ${isFav ? 'on' : ''}" data-fav="${esc(spot.id)}" aria-label="Favorito" title="Favorito">${ICON.star}</button>
        </div>

        <a class="hero-now-data-link" href="#/spot/${encodeURIComponent(spot.id)}" aria-label="${esc(spot.name)}: ${surfRange} m, ${ratingLabel}">
          <div class="hero-now-info">
            <div class="hero-now-title-row">
              <h2 class="hero-now-name">${esc(spot.name)}</h2>
              <span class="rating-pill ${ratingCls}">${ratingLabel}</span>
            </div>
            <div class="hero-now-zone">${esc(spot.zoneName)}</div>
            <div class="hero-now-meta">
              <span><strong>${surfRange} m</strong> de ola</span>
              <span class="sep">·</span>
              <span>${period ? `${period} s` : '–'}${swellDir ? ` ${esc(swellDir)}` : ''}</span>
              <span class="sep">·</span>
              <span>${windSpd} km/h ${esc(windDir)}${windType ? ` (${esc(windType)})` : ''}</span>
            </div>
          </div>
          <div class="hero-now-cond-side">
            <span class="sc-h num">${surfRange}<small> m</small></span>
          </div>
        </a>
      </div>

      <div class="hero-now-panel">
        <div class="hero-now-forecast">
          <span class="hero-now-forecast-title">Previsión · próximas horas</span>
          ${upcoming.length ? `<div class="hero-now-forecast-list">${upcoming.map((hour) => `
            <div class="hero-now-forecast-hour">
              <time>${esc(String(hour.hour).padStart(2, '0'))}:00</time>
              <strong>${esc(range(hour.surf))} m</strong>
              <span>${Math.round(hour.windSpeed || 0)} km/h</span>
            </div>`).join('')}</div>` : '<p class="muted">Cargando la previsión del spot…</p>'}
        </div>
        <div class="hero-now-rec">
          <strong>Recomendación:</strong> ${esc(recomendacion)}
        </div>
        <div class="hero-now-actions">
          <a class="chip btn on" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver ficha completa de ${esc(spot.name)}">${ICON.wave} Ver spot</a>
          ${hasCam ? `<a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver cámara en directo de ${esc(spot.name)}">${ICON.cam} Cámara en directo</a>` : ''}
          ${hasRewind ? `<a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver grabaciones Rewind de ${esc(spot.name)}">${ICON.rewind} Rewind</a>` : ''}
          <a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver previsión detallada de ${esc(spot.name)}">${ICON.calendar} Previsión detallada</a>
        </div>
      </div>
    </div>
  `;
}

function renderLocalCardNow(d) {
  const { spot, ratingLabel, ratingCls, surfRange, period, swellDir, windSpd, windDir, recomendacion, hasCam, hasRewind } = d;
  const foto = spot.photo?.thumb ? miniatura(spot.photo.thumb, 500) : '';
  const cam = camsForSpot(spot)[0];
  const isFav = favs.has(spot.id);

  return `
    <div class="spot-card-now-item">
      <div class="spot-card2 ${ratingCls}">
        <a class="sc-link" href="#/spot/${encodeURIComponent(spot.id)}" aria-label="${esc(spot.name)}: ${surfRange} m, ${ratingLabel}">
          ${foto ? `<img class="sc-img" src="${esc(foto)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ''}
          <span class="sc-shade"></span>
          ${cam ? `<span class="sc-cam" title="Cámara en directo">${ICON.cam} Directo</span>` : ''}
          <span class="sc-info">
            <span class="sc-name">${esc(spot.name)}</span>
            <span class="sc-zone">${esc(spot.zoneName)}</span>
            <span class="sc-meta">${surfRange} m · ${period ? `${period} s` : '–'}${swellDir ? ` ${esc(swellDir)}` : ''} · ${windSpd} km/h ${esc(windDir)}</span>
          </span>
          <span class="sc-cond">
            <span class="sc-h num">${surfRange}<small> m</small></span>
            <span class="rating-pill ${ratingCls}">${ratingLabel}</span>
          </span>
        </a>
        <button class="fav-btn fav sc-fav ${isFav ? 'on' : ''}" data-fav="${esc(spot.id)}" aria-label="Favorito">${ICON.star}</button>
      </div>
      <div class="spot-card-now-sub">
        <p class="sc-now-rec">${esc(recomendacion)}</p>
        <div class="sc-now-actions">
          <a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver spot ${esc(spot.name)}">${ICON.wave} Spot</a>
          ${hasCam ? `<a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver cámara de ${esc(spot.name)}">${ICON.cam} Cámara</a>` : ''}
          ${hasRewind ? `<a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver Rewind de ${esc(spot.name)}">${ICON.rewind} Rewind</a>` : ''}
          <a class="chip btn" href="#/spot/${encodeURIComponent(spot.id)}" title="Ver previsión de ${esc(spot.name)}">${ICON.calendar} Previsión</a>
        </div>
      </div>
    </div>
  `;
}

// ---------- Portada Principal: Ahora ----------
function renderAhoraLegacy() {
  document.title = 'MeteoSurf_Cs · ¿Dónde surfear ahora en Castellón?';
  const fc = state.fc;

  // Spots locales de referencia requeridos por el usuario: Planetario, Morro de Gos, Voramar y Palaciet
  const localSpotIds = ['Planetario', 'MorroGos', 'Voramar', 'Palaciet'];
  const localSpots = localSpotIds.map((id) => SPOTS.find((s) => s.id === id)).filter(Boolean);
  const nowLocal = localSpots.map((s) => getSpotNowData(s, fc)).sort((a, b) => b.score - a.score);
  const bestLocal = nowLocal[0];
  const selectedId = localStorage.getItem('home_spot');
  const selectedSpot = selectedId && SPOTS.find((s) => s.id === selectedId);
  const heroSpot = selectedSpot ? getSpotNowData(selectedSpot, fc) : bestLocal;
  const otherLocal = nowLocal.filter((d) => d.spot.id !== heroSpot?.spot.id);

  const farCandidates = SPOTS.filter((s) => !localSpotIds.includes(s.id));
  const nowFar = farCandidates.map((s) => getSpotNowData(s, fc)).sort((a, b) => b.score - a.score);
  const bestFar = nowFar[0];

  const compensaAlejarse = bestFar && bestLocal && (
    bestFar.rating > bestLocal.rating ||
    (bestFar.rating === bestLocal.rating && (bestFar.surfMid >= bestLocal.surfMid + 0.25)) ||
    (bestLocal.surfMid < 0.35 && bestFar.surfMid >= 0.5 && bestFar.rating >= 3)
  );

  const farBetterSpots = nowFar.filter((f) =>
    f.rating > (bestLocal?.rating || 0) ||
    (f.rating === (bestLocal?.rating || 0) && f.surfMid > (bestLocal?.surfMid || 0) + 0.15)
  );

  let alejarseExplicacion = '';
  if (compensaAlejarse && bestFar) {
    alejarseExplicacion = `Hoy sí merece la pena desplazarse: en <strong>${esc(bestFar.spot.name)}</strong> hay mejores condiciones (${bestFar.surfRange} m de ola y viento ${esc(bestFar.windType || bestFar.windDir || '')}) que en la zona local (${bestLocal?.surfRange || '–'} m en ${esc(bestLocal?.spot?.name || '')}).`;
  } else {
    alejarseExplicacion = `Hoy <strong>no compensa alejarse</strong> de la zona de Castellón. Las mejores condiciones de la costa están concentradas en los spots locales (encabezados por <strong>${esc(bestLocal?.spot?.name || 'Castellón')}</strong> con ${bestLocal?.surfRange || '–'} m). En Peñíscola, Vinaròs o el sur no hay oleaje superior que justifique el desplazamiento.`;
  }

  view.innerHTML = `
    ${fc?.stale ? `<div class="banner">Sin conexión con el servicio de previsión. Mostrando la última previsión guardada (${new Date(fc.fetchedAt).toLocaleString('es-ES')}).</div>` : ''}
    <div class="region-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div>
        <h1>¿Dónde entrar ahora?</h1>
        <p class="sub">Costa de Castellón · Condiciones en tiempo real ordenadas por calidad${fc ? ` · Actualizado ${new Date(fc.fetchedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
      </div>
      <label class="now-spot-picker">Tu spot <select id="home-spot-select" aria-label="Spot de la portada">
        <option value="">Mejor opción local</option>
        ${SPOTS.map((s) => `<option value="${esc(s.id)}"${selectedId === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select></label>
    </div>

    <!-- BLOQUE PRINCIPAL: MEJOR SPOT LOCAL CON WEBCAM EN VIVO (HERO) -->
    <section class="now-hero-section" aria-label="Mejor opción local para surfear ahora">
      ${heroSpot ? renderHeroNowCard(heroSpot, !!selectedSpot) : '<p class="muted">Cargando datos de condiciones...</p>'}
    </section>

    <!-- BLOQUE PRINCIPAL: OTRAS OPCIONES LOCALES (COMPACTAS) -->
    <section class="now-local-section" aria-label="Otras opciones locales en Castellón" style="margin-top:28px">
      <div class="section-title">Otras opciones en Castellón <span class="faint">Planetario, Voramar, Morro de Gos y El Palaciet</span></div>
      <div class="spot-grid">
        ${otherLocal.map(renderLocalCardNow).join('')}
      </div>
    </section>

    <!-- BLOQUE SECUNDARIO: SI COMPENSA ALEJARSE -->
    <section class="now-far-section" aria-label="Si compensa alejarse" style="margin-top:32px">
      <div class="section-title">Si compensa alejarse <span class="faint">Peñíscola, Vinaròs y resto de la costa</span></div>
      <div class="banner" style="margin-bottom:16px;line-height:1.5">
        ${alejarseExplicacion}
      </div>
      <div class="spot-grid">
        ${(compensaAlejarse && farBetterSpots.length ? farBetterSpots.slice(0, 3) : nowFar.slice(0, 2)).map(renderLocalCardNow).join('')}
      </div>
    </section>

    <!-- MAPA AEMET: PREDICCIÓN MARÍTIMA LEVANTE -->
    <section class="now-aemet-section" aria-label="Mapa AEMET predicción marítima" style="margin-top:32px">
      <div class="section-title">Mapa AEMET <span class="faint">Predicción marítima · Mar combinada · Levante</span></div>
      <div class="card" style="overflow:hidden">
        <div style="position:relative;background:var(--surface-2);min-height:220px;display:flex;align-items:center;justify-content:center">
          <img id="aemet-map-img" src="" alt="Predicción marítima AEMET para el Levante" loading="eager"
               style="display:none;max-width:100%;height:auto;width:100%;object-fit:contain">
          <div id="aemet-map-skeleton" class="skeleton" style="position:absolute;inset:0;border-radius:0"></div>
          <p id="aemet-map-error" style="display:none;position:relative;z-index:1;padding:24px;text-align:center;font-size:13px;color:var(--text-2)">
            Mapa AEMET no disponible en este momento.<br>
            <a href="https://www.aemet.es/es/eltiempo/prediccion/maritima?opc1=0&opc3=0&area=val1" target="_blank" rel="noopener" style="color:var(--text-2)">Ver en aemet.es →</a>
          </p>
        </div>
        <div style="padding:12px 16px 16px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;min-height:20px">
            <span id="aemet-map-time" style="font-size:13px;color:var(--text-2);font-weight:600"></span>
            <span id="aemet-map-frame" style="font-size:13px;color:var(--text-2)"></span>
          </div>
          <div id="aemet-timeline" style="display:flex;gap:2px;height:4px"></div>
          <div style="display:flex;justify-content:center;align-items:center;gap:6px">
            <button class="chip btn" id="aemet-first" aria-label="Primer fotograma" title="Inicio" style="min-height:36px;padding:6px 10px;font-size:14px">⏮</button>
            <button class="chip btn" id="aemet-prev" aria-label="Anterior" title="Anterior" style="min-height:36px;padding:6px 10px;font-size:14px">⏪</button>
            <button class="chip btn on" id="aemet-play" aria-label="Reproducir" title="Reproducir" style="min-height:40px;padding:8px 18px;font-size:16px">▶</button>
            <button class="chip btn" id="aemet-next" aria-label="Siguiente" title="Siguiente" style="min-height:36px;padding:6px 10px;font-size:14px">⏩</button>
            <button class="chip btn" id="aemet-last" aria-label="Último fotograma" title="Final" style="min-height:36px;padding:6px 10px;font-size:14px">⏭</button>
          </div>
          <p style="font-size:11px;color:var(--text-2);text-align:center;margin:0">
            Modelo WAM · AEMET · Levante ·
            <a href="https://www.aemet.es/es/eltiempo/prediccion/maritima?opc1=0&opc3=0&area=val1" target="_blank" rel="noopener" style="color:var(--text-2)">Ver en aemet.es →</a>
          </p>
        </div>
      </div>
    </section>

    ${footer()}
  `;

  // Montar la webcam en directo en la tarjeta Hero destacada si el spot tiene cámara
  const heroCamTarget = view.querySelector('#hero-cam-target');
  if (heroCamTarget && heroSpot) {
    const cam = camsForSpot(heroSpot.spot)[0];
    const showAemet = () => {
      if (!heroCamTarget.isConnected || heroCamTarget.dataset.fallback) return;
      heroCamTarget.dataset.fallback = 'aemet';
      stopCam(heroCamTarget);
      const section = view.querySelector('.now-aemet-section');
      if (!section) return;
      section.style.marginTop = '0';
      heroCamTarget.appendChild(section);
      heroCamTarget.closest('.hero-now-media')?.classList.add('is-aemet');
      const badge = view.querySelector('.hero-now-badge');
      if (badge) badge.textContent = 'Previsión marítima AEMET';
    };
    if (cam) {
      const observer = new MutationObserver(() => {
        if (heroCamTarget.querySelector('.cam-msg, .cam-badge-sin-senal')) {
          observer.disconnect(); showAemet();
        }
      });
      observer.observe(heroCamTarget, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      playCam(heroCamTarget, cam, { autoplay: true });
    } else showAemet();
  }

  view.querySelector('#home-spot-select')?.addEventListener('change', (event) => {
    const id = event.target.value;
    if (id) localStorage.setItem('home_spot', id);
    else localStorage.removeItem('home_spot');
    route();
  });

  bindFavs();
  initAemetMapWidget();
}

// ---------- Portada v3: Ahora ----------
function v3Rng(s) {
  const t = range(s);
  return t === '-' ? 'Sin dato' : t.replace(/\./g, ',').replace('-', '–') + ' m';
}

function nowRefPos() {
  return userPos || SPOTS.find((s) => s.id === DEFAULT_SPOT) || SPOTS[0];
}

function heroStatsItems(d, hours, idx) {
  const h = d?.h || null;
  const sst = h?.sst != null && !isNaN(h.sst) ? h.sst : null;
  let tideVal = 'Sin dato';
  let tideNote = '';
  if (h?.tide != null && !isNaN(h.tide)) {
    tideVal = `${h.tide >= 0 ? '+' : ''}${h.tide.toFixed(2).replace('.', ',')}`;
    const next = hours?.[idx + 1];
    if (next?.tide != null && !isNaN(next.tide)) {
      const diff = next.tide - h.tide;
      tideNote = diff > 0.005 ? 'subiendo' : diff < -0.005 ? 'bajando' : 'estable';
    }
  }
  return [
    { label: 'OLA', value: h ? v3Rng(h.surf).replace(/ m$/, '') : 'Sin dato', unit: h ? 'm' : '', note: h?.surf?.mid != null ? surfWords(h.surf.mid) : '' },
    { label: 'VIENTO', value: h && h.windSpeed != null && !isNaN(h.windSpeed) ? String(Math.round(h.windSpeed)) : 'Sin dato', unit: h && h.windSpeed != null && !isNaN(h.windSpeed) ? 'km/h' : '', note: h ? [d.windType, d.windDir].filter(Boolean).join(' · ') : '' },
    { label: 'MAREA', value: tideVal, unit: tideVal === 'Sin dato' ? '' : 'm', note: tideNote }
  ];
}

function heroExtraHtml(h) {
  const sst = h?.sst != null && !isNaN(h.sst) ? h.sst : null;
  const sw = h?.swells?.[0];
  const period = sw?.t ? Math.round(sw.t) : (h?.period ? Math.round(h.period) : null);
  const swellDir = sw?.dir != null ? compass(sw.dir) : '';
  return `<div class="v3-hero-extra">
    <span><span class="v3-eyebrow">AGUA</span> <b>${sst != null ? `${Math.round(sst)} °C` : 'Sin dato'}</b></span>
    <span><span class="v3-eyebrow">PERIODO</span> <b>${period ? `${period} s` : 'Sin dato'}</b>${swellDir ? ` · ${esc(swellDir)}` : ''}</span>
  </div>`;
}

function renderHeroNowCardV3(d, chosen = false) {
  const { spot, recomendacion, hasCam, hasRewind } = d;
  const isFav = favs.has(spot.id);
  const hours = state.fc?.spots?.[spot.id]?.hours || [];
  const idx = hours.length ? nowIndex(hours) : -1;
  const h = hours[idx] || null;
  const foto = spot.photo?.thumb ? miniatura(spot.photo.thumb, 900) : '';
  return `
    <article class="v3-hero hero-now-card ${h ? ratingCls(h.rating) : 'r-na'}"${foto ? ` style="background-image:url('${esc(foto)}')"` : ''}>
      <div id="hero-cam-target" class="hero-now-cam-box" data-camspot="${esc(spot.id)}"></div>
      <span class="hero-now-badge v3-chip">${ICON.wave} ${chosen ? 'Tu spot ahora' : 'Mejor opción local ahora'}</span>
      <button class="fav-btn fav sc-fav ${isFav ? 'on' : ''}" data-fav="${esc(spot.id)}" aria-label="Favorito" title="Favorito">${ICON.star}</button>
      <div class="inner">
        <div class="v3-crumbs"><a href="#/ahora">Castellón</a><span>›</span><span>${esc(spot.zoneName)}</span></div>
        <div class="hero-now-title-row">
          <a class="v3-hero-link" href="#/spot/${encodeURIComponent(spot.id)}"><h2 class="v3-title">${esc(spot.name)}</h2></a>
          ${v3Badge(h ? h.rating : null)}
        </div>
        <p class="v3-sub hero-now-rec">${esc(recomendacion)}</p>
      </div>
      ${v3StatsBlock(heroStatsItems(d, hours, idx))}
      ${heroExtraHtml(h)}
      <div class="hero-now-actions">
        <a class="v3-btn primary" href="#/spot/${encodeURIComponent(spot.id)}">Ver spot</a>
        ${hasCam ? `<a class="v3-btn" href="#/spot/${encodeURIComponent(spot.id)}">Cámara en directo</a>` : ''}
        ${hasRewind ? `<a class="v3-btn" href="#/spot/${encodeURIComponent(spot.id)}">Rewind</a>` : ''}
        <a class="v3-btn" href="#/spot/${encodeURIComponent(spot.id)}">Previsión detallada</a>
      </div>
    </article>`;
}

function renderAhora() {
  document.title = 'MeteoSurf_Cs · ¿Dónde surfear ahora en Castellón?';
  const fc = state.fc;
  const localSpotIds = ['Planetario', 'MorroGos', 'Voramar', 'Palaciet'];
  const localSpots = localSpotIds.map((id) => SPOTS.find((s) => s.id === id)).filter(Boolean);
  const nowLocal = localSpots.map((s) => getSpotNowData(s, fc)).sort((a, b) => b.score - a.score);
  const bestLocal = nowLocal[0];
  const selectedId = localStorage.getItem('home_spot');
  const selectedSpot = selectedId && SPOTS.find((s) => s.id === selectedId);
  const heroSpot = selectedSpot ? getSpotNowData(selectedSpot, fc) : bestLocal;
  const otherLocal = nowLocal.filter((d) => d.spot.id !== heroSpot?.spot.id);

  const farCandidates = SPOTS.filter((s) => !localSpotIds.includes(s.id));
  const nowFar = farCandidates.map((s) => getSpotNowData(s, fc)).sort((a, b) => b.score - a.score);
  const bestFar = nowFar[0];
  const compensaAlejarse = bestFar && bestLocal && (
    bestFar.rating > bestLocal.rating ||
    (bestFar.rating === bestLocal.rating && (bestFar.surfMid >= bestLocal.surfMid + 0.25)) ||
    (bestLocal.surfMid < 0.35 && bestFar.surfMid >= 0.5 && bestFar.rating >= 3)
  );
  const farBetterSpots = nowFar.filter((f) =>
    f.rating > (bestLocal?.rating || 0) ||
    (f.rating === (bestLocal?.rating || 0) && f.surfMid > (bestLocal?.surfMid || 0) + 0.15)
  );
  const alejarseExplicacion = compensaAlejarse && bestFar
    ? `Hoy sí merece la pena desplazarse: en <strong>${esc(bestFar.spot.name)}</strong> hay mejores condiciones (${v3Rng(bestFar.h?.surf)} de ola y viento ${esc(bestFar.windType || bestFar.windDir || '')}) que en la zona local (${bestLocal ? v3Rng(bestLocal.h?.surf) : 'Sin dato'} en ${esc(bestLocal?.spot?.name || '')}).`
    : `Hoy <strong>no compensa alejarse</strong> de la zona de Castellón. Las mejores condiciones de la costa están concentradas en los spots locales (encabezados por <strong>${esc(bestLocal?.spot?.name || 'Castellón')}</strong> con ${bestLocal ? v3Rng(bestLocal.h?.surf) : 'Sin dato'}).`;

  const refPos = nowRefPos();
  const distRef = (s) => { const d = distanceTo(s, refPos); return Number.isFinite(d) ? d : null; };
  const sortKey = localStorage.getItem('now_sort') || 'best';
  let sorted = [...SPOTS];
  if (sortKey === 'near') sorted.sort((a, b) => (distRef(a) ?? 1e9) - (distRef(b) ?? 1e9));
  else if (sortKey === 'fav') sorted = sorted.filter((s) => favs.has(s.id)).sort((a, b) => getSpotNowData(b, fc).score - getSpotNowData(a, fc).score);
  else sorted.sort((a, b) => getSpotNowData(b, fc).score - getSpotNowData(a, fc).score);
  const carouselSpots = sorted.slice(0, 8);

  const heroHours = heroSpot ? (fc?.spots?.[heroSpot.spot.id]?.hours || []) : [];
  const heroIdx = heroHours.length ? nowIndex(heroHours) : -1;
  const next24 = heroIdx >= 0 ? heroHours.slice(heroIdx, heroIdx + 24) : [];
  const farList = compensaAlejarse && farBetterSpots.length ? farBetterSpots.slice(0, 3) : nowFar.slice(0, 2);

  view.innerHTML = `
    <div class="v3-ahora">
    ${fc?.stale ? `<div class="banner">Sin conexión con el servicio de previsión. Mostrando la última previsión guardada (${new Date(fc.fetchedAt).toLocaleString('es-ES')}).</div>` : ''}
    <div class="v3-ahora-head">
      <div>
        <h1 class="v3-title v3-page-title">Ahora en Castellón</h1>
        <p class="v3-sub">${fc ? `Actualizado ${new Date(fc.fetchedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ` : ''}Ordenadas por calidad</p>
      </div>
      <label class="now-spot-picker v3-picker">Tu spot
        <select id="home-spot-select" aria-label="Spot de la portada">
          <option value="">Mejor opción local</option>
          ${SPOTS.map((s) => `<option value="${esc(s.id)}"${selectedId === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </label>
    </div>

    <section class="v3-ahora-spots v3-section" aria-label="Mejores spots ahora">
      <div class="v3-section-head">
        <h2 class="v3-eyebrow">Ahora mismo</h2>
        <label class="v3-sort">Ordenar
          <select id="home-sort-select" aria-label="Ordenar spots">
            <option value="best"${sortKey === 'best' ? ' selected' : ''}>Mejor ahora</option>
            <option value="near"${sortKey === 'near' ? ' selected' : ''}>Cerca de mí</option>
            <option value="fav"${sortKey === 'fav' ? ' selected' : ''}>Favoritos</option>
          </select>
        </label>
      </div>
      ${carouselSpots.length ? `<div class="v3-carousel">${carouselSpots.map((s) => v3SpotCard(s, fc?.spots?.[s.id], { distKm: distRef(s) })).join('')}</div>` : '<p class="muted">Marca algún spot como favorito para verlo aquí.</p>'}
    </section>

    <section class="v3-ahora-hero v3-section" aria-label="Mejor opción local para surfear ahora">
      ${heroSpot ? renderHeroNowCardV3(heroSpot, !!selectedSpot) : '<p class="muted">Cargando datos de condiciones...</p>'}
    </section>

    <section class="v3-ahora-hours v3-section" aria-label="Próximas horas">
      <div class="v3-section-head"><h2>Próximas horas</h2><a class="v3-link" href="#/spot/${encodeURIComponent(heroSpot?.spot.id || '')}">Ver previsión completa</a></div>
      <div id="now-bars">${next24.length ? v3Bars24(next24, 0) : '<p class="muted">Cargando la previsión del spot…</p>'}</div>
      <div id="now-drivers">${next24.length ? v3DriversGrid(next24[0]) : ''}</div>
    </section>

    <section class="v3-ahora-others v3-section" aria-label="Otras opciones locales en Castellón">
      <div class="v3-section-head"><h2>Otras opciones en Castellón</h2><span class="faint">Planetario, Voramar, Morro de Gos y El Palaciet</span></div>
      <div class="v3-carousel">${otherLocal.map((d) => v3SpotCard(d.spot, fc?.spots?.[d.spot.id], { distKm: distRef(d.spot) })).join('')}</div>
    </section>

    <details class="v3-ahora-far v3-section v3-details v3-far-details">
      <summary><span>Si compensa alejarse</span><small class="faint">Peñíscola, Vinaròs y resto de la costa</small></summary>
      <div class="v3-card v3-pad v3-note" style="margin-top:10px">${alejarseExplicacion}</div>
      <div class="v3-carousel">${farList.map((d) => v3SpotCard(d.spot, fc?.spots?.[d.spot.id], { distKm: distRef(d.spot) })).join('')}</div>
    </details>

    <details class="v3-section v3-aemet-details">
      <summary>Mapa AEMET · Predicción marítima · Mar combinada · Levante</summary>
      <div class="card" style="overflow:hidden;margin-top:10px">
        <div style="position:relative;background:var(--surface-2);min-height:220px;display:flex;align-items:center;justify-content:center">
          <img id="aemet-map-img" src="" alt="Predicción marítima AEMET para el Levante" loading="lazy" style="display:none;max-width:100%;height:auto;width:100%;object-fit:contain">
          <div id="aemet-map-skeleton" class="skeleton" style="position:absolute;inset:0;border-radius:0"></div>
          <p id="aemet-map-error" style="display:none;position:relative;z-index:1;padding:24px;text-align:center;font-size:13px;color:var(--text-2)">Mapa AEMET no disponible en este momento.<br><a href="https://www.aemet.es/es/eltiempo/prediccion/maritima?opc1=0&opc3=0&area=val1" target="_blank" rel="noopener" style="color:var(--text-2)">Ver en aemet.es ↗</a></p>
        </div>
        <div style="padding:12px 16px 16px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;min-height:20px">
            <span id="aemet-map-time" style="font-size:13px;color:var(--text-2);font-weight:600"></span>
            <span id="aemet-map-frame" style="font-size:13px;color:var(--text-2)"></span>
          </div>
          <div id="aemet-timeline" style="display:flex;gap:2px;height:4px"></div>
          <div class="v3-aemet-controls">
            <button class="v3-btn" id="aemet-first" aria-label="Primer fotograma" title="Inicio">«</button>
            <button class="v3-btn" id="aemet-prev" aria-label="Anterior" title="Anterior">‹</button>
            <button class="v3-btn primary" id="aemet-play" aria-label="Reproducir" title="Reproducir">▷</button>
            <button class="v3-btn" id="aemet-next" aria-label="Siguiente" title="Siguiente">›</button>
            <button class="v3-btn" id="aemet-last" aria-label="Último fotograma" title="Final">»</button>
          </div>
          <p style="font-size:13px;color:var(--text-2);text-align:center;margin:0">Modelo WAM · AEMET · Levante · <a href="https://www.aemet.es/es/eltiempo/prediccion/maritima?opc1=0&opc3=0&area=val1" target="_blank" rel="noopener" style="color:var(--text-2)">Ver en aemet.es ↗</a></p>
        </div>
      </div>
    </details>

    ${heroSpot ? `<details class="v3-section v3-details v3-realtime-details"><summary>Observaciones reales cercanas</summary><div data-realtime-spot="${esc(heroSpot.spot.id)}">${realtimeCard(heroSpot.spot)}</div></details>` : ''}
    ${footer()}
    </div>`;

  const heroCamTarget = view.querySelector('#hero-cam-target');
  if (heroCamTarget && heroSpot) {
    const cam = camsForSpot(heroSpot.spot)[0];
    const showAemetFallback = () => {
      if (!heroCamTarget.isConnected || heroCamTarget.dataset.fallback) return;
      heroCamTarget.dataset.fallback = 'aemet';
      stopCam(heroCamTarget);
      heroCamTarget.style.display = 'none';
      const det = view.querySelector('.v3-aemet-details');
      if (det) det.open = true;
      toast('Cámara no disponible. Muestra el mapa AEMET abajo.');
    };
    if (cam) {
      const observer = new MutationObserver(() => {
        if (heroCamTarget.querySelector('.cam-msg, .cam-badge-sin-senal')) {
          observer.disconnect(); showAemetFallback();
        }
      });
      observer.observe(heroCamTarget, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      playCam(heroCamTarget, cam, { autoplay: true });
    }
  }

  view.querySelector('#home-spot-select')?.addEventListener('change', (event) => {
    const id = event.target.value;
    if (id) localStorage.setItem('home_spot', id);
    else localStorage.removeItem('home_spot');
    route();
  });

  view.querySelector('#home-sort-select')?.addEventListener('change', (event) => {
    const val = event.target.value;
    localStorage.setItem('now_sort', val);
    if (val === 'near' && !userPos && navigator.geolocation) {
      toast('Buscando tu ubicación…');
      navigator.geolocation.getCurrentPosition(
        (pos) => { userPos = { lat: pos.coords.latitude, lon: pos.coords.longitude }; route(); },
        () => { toast('Sin ubicación: distancias desde Planetario.'); route(); },
        { timeout: 8000 }
      );
    } else route();
  });

  let nowSel = 0;
  const paintNowBars = () => {
    if (nowSel < 0 || nowSel >= next24.length) nowSel = 0;
    const barsEl = view.querySelector('#now-bars');
    if (barsEl) barsEl.innerHTML = v3Bars24(next24, nowSel);
    const drv = view.querySelector('#now-drivers');
    if (drv) drv.innerHTML = v3DriversGrid(next24[nowSel]);
    bindNowBars();
  };
  const bindNowBars = () => {
    view.querySelectorAll('#now-bars [data-bar]').forEach((b) => {
      b.addEventListener('click', () => { nowSel = +b.dataset.bar; paintNowBars(); });
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        nowSel = Math.max(0, Math.min(next24.length - 1, nowSel + (e.key === 'ArrowRight' ? 1 : -1)));
        paintNowBars();
        view.querySelector(`#now-bars [data-bar="${nowSel}"]`)?.focus();
      });
    });
  };
  bindNowBars();
  bindFavs();
  initAemetMapWidget();
}

// ---------- Sección Previsión: lista regional ----------
function renderPrevision() {
  document.title = 'MeteoSurf_Cs · Previsión de surf en Castellón';
  const fc = state.fc;
  const zones = [['all', 'Todos'], ['fav', 'Favoritos'], ['cams', 'Con cámara'], ['offshore', 'Terral ahora'], ...ZONES.map((z) => [z.id, z.name])];
  const sortMode = localStorage.getItem('sort_mode') || 'default';
  const baseSpots = state.zone === 'fav' ? favoriteSpots() : ordered();
  const sortedSpots = sortSpots(baseSpots, sortMode, fc, userPos);
  const spots = sortedSpots.filter((s) => {
    if (state.zone === 'all') return true;
    if (state.zone === 'fav') return favs.has(s.id);
    if (state.zone === 'cams') return camsForSpot(s).some((c) => c.embedType !== 'restricted');
    if (state.zone === 'offshore') {
      const sh = fc?.spots[s.id]?.hours[nowIndex(fc.spots[s.id].hours)];
      return sh && (sh.wind.key === 'offshore' || sh.wind.key === 'crossoff' || sh.wind.key === 'glassy');
    }
    return s.zone === state.zone;
  });

  view.innerHTML = `
    ${fc?.stale ? `<div class="banner">Sin conexión con el servicio de previsión. Mostrando la última previsión guardada (${new Date(fc.fetchedAt).toLocaleString('es-ES')}).</div>` : ''}
    <div class="region-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div>
        <h1>Costa de Castellón · Previsión</h1>
        <p>${fc ? `Actualizado ${new Date(fc.fetchedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ` : ''}${SPOTS.length} spots · previsión a 16 días</p>
      </div>
      <a href="#/calendario" class="chip btn" style="text-decoration:none;font-weight:600">${ICON.calendar} Ver semana</a>
    </div>

    ${state.zone === 'fav' ? '' : '<div id="region-report" style="margin-bottom:14px"><div class="skeleton" style="height:64px"></div></div>'}
    <div class="home-toolbar" style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <div class="chips" role="tablist" style="margin:0">${zones.map(([id, n]) => `<button class="chip btn ${state.zone === id ? 'on' : ''}" data-zone="${id}">${n}</button>`).join('')}</div>
      <div class="sort-control" style="display:inline-flex;align-items:center;gap:6px">
        <label for="spot-sort" style="font-size:12px;font-weight:600;color:var(--text-2);white-space:nowrap">Ordenar:</label>
        <select id="spot-sort" class="chip btn" style="font-size:12px;font-weight:600;padding:6px 10px;background:var(--surface-2);color:var(--text);border:1px solid var(--line);border-radius:var(--radius, 4px);cursor:pointer">
          <option value="default" ${sortMode === 'default' ? 'selected' : ''}>Por defecto</option>
          <option value="best_week" ${sortMode === 'best_week' ? 'selected' : ''}>Mejor día esta semana</option>
          <option value="nearest" ${sortMode === 'nearest' ? 'selected' : ''}>Más cerca</option>
        </select>
      </div>
    </div>
    ${state.zone === 'fav' ? '<div class="section-title">Mis spots</div>' : ''}
    ${state.zone === 'fav' ? `<div data-realtime-list>${realtimeLine()}</div>` : ''}
    <div class="spot-grid">${spots.length ? ((sortMode === 'default' && state.zone === 'all') ? [...new Set(spots.map((s) => s.zone))].map((zone) => `<h2 class="zone-heading">${esc(ZONES.find((z) => z.id === zone)?.name || zone)}</h2>${spots.filter((s) => s.zone === zone).map(spotCard).join('')}`).join('') : spots.map(spotCard).join('')) : `<div class="card pad muted">${state.zone === 'fav' ? 'Aún no tienes favoritos. Pulsa el marcador de un spot para añadirlo.' : 'No hay spots en esta zona.'}</div>`}</div>
    ${footer()}`;

  if (state.zone === 'fav') {
    view.querySelector('#region-report')?.remove();
    const heading = view.querySelector('.section-title');
    if (heading) heading.innerHTML = 'Mis spots<span class="spacer"></span><span class="faint" style="text-transform:none;letter-spacing:0;font-weight:600">Ahora + mejor franja de hoy</span>';
  }

  if (state.zone === 'fav' && spots.length) {
    const grid = view.querySelector('.spot-grid');
    if (grid) grid.outerHTML = favoriteComparison(spots);
  }

  $('#spot-sort')?.addEventListener('change', (e) => {
    const val = e.target.value;
    localStorage.setItem('sort_mode', val);
    if (val === 'nearest' && !userPos) {
      if (navigator.geolocation) {
        toast('Obteniendo tu ubicación…');
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            userPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
            renderPrevision();
          },
          () => {
            toast('No se pudo acceder a la ubicación.');
            renderPrevision();
          },
          { timeout: 7000, maximumAge: 60000 }
        );
      } else {
        toast('Geolocalización no disponible.');
      }
    }
    renderPrevision();
  });

  view.querySelectorAll('[data-zone]').forEach((b) => b.addEventListener('click', () => {
    state.zone = b.dataset.zone;
    if (location.hash.startsWith('#/favoritos') && state.zone !== 'fav') history.replaceState(null, '', '#/prevision');
    renderPrevision();
  }));
  bindFavs();
  if (fc && state.zone !== 'fav') assistant().then((ai) => { const el = $('#region-report'); if (el) el.innerHTML = reportBox(ai, SPOTS, ai.regionReport(fc, SPOTS) + '<p style="margin-top:10px"><a class="chip btn" href="#/asistente" style="display:inline-flex;align-items:center;min-height:44px;padding:8px 16px;text-decoration:none;font-weight:600">' + ICON.chat + ' Preguntar al asistente</a></p>'); })
    .catch(() => $('#region-report')?.remove());
  else $('#region-report')?.remove();
}

// Compatibilidad
const renderHome = renderAhora;


// ---------- Vista: Calendario semanal de previsión ----------
function renderCalendario() {
  document.title = 'Semana · MeteoSurf_Cs';
  const fc = state.fc;
  if (!fc) {
    view.innerHTML = `
      <div class="region-head">
        <div>
          <h1>Calendario semanal</h1>
          <p>Previsión de los próximos 7 días</p>
        </div>
      </div>
      <div class="skeleton" style="height:36px;width:60%;margin:8px 0 16px"></div>
      <div class="skeleton" style="height:260px"></div>
    `;
    return;
  }

  const zones = [
    ['fav', 'Mis favoritos'],
    ['all', 'Todos los spots'],
    ...ZONES.map((z) => [z.id, z.name])
  ];
  const currentZone = state.calZone || (favoriteSpots().length ? 'fav' : 'all');
  let calSpots = [];
  if (currentZone === 'fav') {
    calSpots = favoriteSpots().length ? favoriteSpots() : ordered().slice(0, 5);
  } else if (currentZone === 'all') {
    calSpots = ordered();
  } else {
    calSpots = ordered().filter((s) => s.zone === currentZone);
  }
  if (!calSpots.length) calSpots = ordered().slice(0, 5);

  const sampleSpotId = calSpots[0]?.id || DEFAULT_SPOT;
  const sampleDays = fc.spots[sampleSpotId]?.days || [];
  const days = sampleDays.slice(0, 7);

  view.innerHTML = `
    <div class="region-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
      <div>
        <h1>Calendario semanal</h1>
        <p>Mejor momento de cada día (6h–20h) para los próximos 7 días · semáforo de calidad</p>
      </div>
      <a class="chip btn" href="#/prevision" style="text-decoration:none;font-weight:600">${ICON.back} Previsión</a>
    </div>

    <div class="chips" role="tablist">
      ${zones.map(([id, n]) => `<button class="chip btn ${currentZone === id ? 'on' : ''}" data-cal-zone="${id}">${n}</button>`).join('')}
    </div>
    ${currentZone === 'fav' && !favoriteSpots().length ? '<p class="faint" style="margin:4px 0 12px;font-size:12px">Mostrando los 5 spots principales. Pulsa en el marcador de un spot para añadirlo a favoritos.</p>' : ''}

    <div class="cal-grid-wrap">
      <table class="cal-grid" aria-label="Cuadrícula semanal de previsión de surf">
        <thead>
          <tr>
            <th class="cal-corner">Día</th>
            ${calSpots.map((s) => `<th><a href="#/spot/${encodeURIComponent(s.id)}" title="Ver spot ${esc(s.name)}">${esc(s.name)}</a></th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${days.map((d, i) => {
            const dName = dayName(d.date, i);
            const dDate = dayShort(d.date);
            return `<tr>
              <th class="cal-day">
                <span class="dn">${dName}</span>
                <span class="dd">${dDate}</span>
              </th>
              ${calSpots.map((s) => {
                const spotFc = fc.spots[s.id];
                const dayObj = spotFc?.days?.find((x) => x.date === d.date) || spotFc?.days?.[i];
                const dayHours = dayObj?.hours || spotFc?.hours?.filter((h) => h.date === d.date) || [];
                const daylight = dayHours.filter((h) => h.hour >= 6 && h.hour <= 20 && h.rating != null && !isNaN(h.rating));
                const pool = daylight.length ? daylight : dayHours.filter((h) => h.rating != null && !isNaN(h.rating));
                let best = null;
                if (pool.length) {
                  best = pool.reduce((a, b) => (
                    b.rating > a.rating || (b.rating === a.rating && (b.surf?.mid ?? 0) > (a.surf?.mid ?? 0)) ? b : a
                  ));
                }
                const r = best?.rating;
                const cls = ratingCls(r);
                const height = best?.surf?.mid != null ? `${best.surf.mid.toFixed(1)} m` : (range(best?.surf) !== '–' ? `${range(best.surf)} m` : '–');
                const hora = best ? `${best.hour}:00` : '–';
                const label = ratingLabel(r);
                return `<td class="cal-cell ${cls}">
                  <a href="#/spot/${encodeURIComponent(s.id)}" title="${esc(s.name)} · ${dName}: ${label} (${height} a las ${hora})">
                    <span class="cal-hour">${hora}</span>
                    <span class="cal-height">${height}</span>
                    <span class="cal-rating">${label}</span>
                  </a>
                </td>`;
              }).join('')}
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>

    <div class="cal-legend" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:14px;font-size:12px;color:var(--text-2)">
      <span style="font-weight:600">Semáforo:</span>
      <span class="rating-pill r0">Plato</span>
      <span class="rating-pill r2">Malo</span>
      <span class="rating-pill r3">Malo-Reg.</span>
      <span class="rating-pill r4">Regular</span>
      <span class="rating-pill r5">Reg-Bueno</span>
      <span class="rating-pill r6">Bueno</span>
      <span class="rating-pill r7">Épico</span>
    </div>

    ${footer()}`;

  view.querySelectorAll('[data-cal-zone]').forEach((b) => b.addEventListener('click', () => {
    state.calZone = b.dataset.calZone;
    renderCalendario();
  }));
}

// Parte plegable: titular de una línea con la mejor ventana y el texto completo al desplegar
function bestWindowToday(f) {
  const day = f?.days?.[0];
  if (!day?.hours?.length) return null;
  const daylight = day.hours.filter((h) => h.hour >= 7 && h.hour <= 20);
  const pool = (daylight.length ? daylight : day.hours).filter((h) => h.rating != null && !isNaN(h.rating));
  if (!pool.length) return null;
  const bestRating = Math.max(...pool.map((h) => h.rating));
  if (bestRating < 2) return null;
  const best = pool.filter((h) => h.rating === bestRating)
    .reduce((a, b) => ((b.surf?.mid ?? 0) > (a.surf?.mid ?? 0) ? b : a));
  const bestPos = pool.indexOf(best);
  let first = bestPos;
  let last = bestPos;
  while (first > 0 && pool[first - 1].rating === bestRating) first--;
  while (last < pool.length - 1 && pool[last + 1].rating === bestRating) last++;
  return { best, from: pool[first].hour, to: pool[last].hour + 1 };
}

function renderQuickSpots() {
  const nav = $('#quick-spots');
  if (!nav) return;
  const spots = favoriteSpots();
  nav.innerHTML = spots.map((s) => `<a href="#/spot/${encodeURIComponent(s.id)}" class="quick-spot ${state.spotId === s.id ? 'active' : ''}" aria-label="Abrir previsión de ${esc(s.name)}"${state.spotId === s.id ? ' aria-current="page"' : ''}><span>${esc(s.name)}</span></a>`).join('');
  nav.setAttribute('aria-label', spots.length ? 'Mis spots' : 'Spots favoritos');
}

function favoriteComparison(spots) {
  return `<div class="fav-comparison" aria-label="Comparativa de mis spots">${spots.map((s) => {
    const f = state.fc?.spots[s.id];
    const h = f?.hours?.[nowIndex(f.hours)];
    const sw = h?.swells?.[0];
    const win = bestWindowToday(f);
    return `<article class="card fav-row">
      <a class="fav-row-head" href="#/spot/${encodeURIComponent(s.id)}"><strong>${esc(s.name)}</strong><span>${esc(s.zoneName)}</span></a>
      ${h ? `<div class="fav-now" aria-label="Condiciones actuales">
        <div><span>Altura</span><b class="num">${range(h.surf)} m</b></div>
        <div><span>Periodo</span><b class="num">${h.wavePeriod ? Math.round(h.wavePeriod) + ' s' : '–'}</b></div>
        <div><span>Dirección</span><b>${sw ? `${dirArrow(sw.dir)} ${compass(sw.dir)}` : '–'}</b></div>
        <div><span>Viento</span><b>${h.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) + ' km/h' : '–'} <em class="wind-tag wind-${h.wind?.key ?? 'na'}">${esc(h.wind?.label ?? '–')}</em></b></div>
        <div><span>Calidad</span><b class="rating-pill ${ratingCls(h.rating)}">${ratingLabel(h.rating)}</b></div>
      </div>
      <div class="fav-best"><span>Mejor franja de hoy</span><strong>${win ? `${String(win.from).padStart(2, '0')}:00–${String(win.to).padStart(2, '0')}:00 · ${range(win.best.surf)} m · ${esc(win.best.wind.label.toLowerCase())}` : 'Sin datos'}</strong></div>` : '<div class="fav-loading">Cargando previsión…</div>'}
    </article>`;
  }).join('')}</div>`;
}

function reportBox(ai, spots, fullHtml) {
  const fc = state.fc;
  const wins = ai.bestWindows(fc, spots, { days: 4, minRating: 3 });
  let head = '<b>Sin ventana clara en 4 días</b><span>Mar pequeño o viento de mar</span>';
  let pill = '';
  if (wins.length) {
    const top = wins[0].rating;
    const same = wins.filter((w) => w.rating === top)
      .sort((a, b) => (a.date === b.date ? a.from - b.from : a.date < b.date ? -1 : 1));
    const w = same[0];
    const f0 = fc.spots[w.spotId];
    const di = f0.days.findIndex((d) => d.date === w.date);
    const names = [...new Set(same.filter((x) => x.date === w.date && x.from === w.from).map((x) => SPOTS.find((s) => s.id === x.spotId)?.name))];
    const where = spots.length > 1 ? `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` y ${names.length - 2} más` : ''} · ` : '';
    head = `<b>Mejor ventana: ${dayName(w.date, di)} ${w.from}–${w.to} h</b><span>${esc(where)}${range({ min: w.surfMin, max: w.surfMax })} m · ${esc(w.windLabel.toLowerCase())}</span>`;
    pill = `<span class="rating-pill ${ratingCls(top)}">${ratingLabel(top)}</span>`;
  }
  return `<details class="card report-box"><summary><div class="rh">${head}</div>${pill}<svg class="icon chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></summary>
    <div class="report">${fullHtml}</div></details>`;
}

// ---------- Asistente ----------
const chat = [];
async function renderAssistant() {
  document.title = 'Asistente · MeteoSurf_Cs';
  const ctx = { spotId: state.spotId };
  view.innerHTML = `<div class="region-head"><div><h1>Asistente de previsión</h1>
      <p>Pregunta cuándo y dónde surfear. Responde con la previsión actual de los ${SPOTS.length} spots.</p></div></div>
    <div class="pro-banner" id="pro-banner" role="region" aria-label="MeteoSurf Pro">
      <div class="pro-banner-content">
        <span class="pro-badge">PRO</span>
        <div class="pro-banner-text">
          <strong>Acceso completo con Pro</strong>
          <span>Evaluación técnica de funciones avanzadas. Actualmente todas las funciones son 100% gratuitas.</span>
        </div>
      </div>
      <button type="button" class="btn pro-banner-btn" id="pro-banner-btn">Ver ventajas</button>
    </div>
    <div class="chat card" id="chat"></div>
    <div class="chips" id="sugg" style="margin:12px 0"></div>
    <form class="ask" id="ask" autocomplete="off">
      <input id="q" type="text" enterkeyhint="send" placeholder="Ej.: ¿cuándo hay olas esta semana en Gurugú?" aria-label="Pregunta">
      <button type="submit" class="ask-btn" aria-label="Enviar"><svg class="icon" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
    </form>${footer()}`;
  const box = $('#chat');
  let ai;
  try { ai = await assistant(); } catch { box.innerHTML = '<div class="pad muted">El asistente no está disponible.</div>'; return; }
  const draw = () => {
    box.innerHTML = chat.length ? chat.map((m) => `<div class="msg ${m.who}">${m.html}</div>`).join('')
      : `<div class="msg bot">${state.fc ? ai.regionReport(state.fc, SPOTS) : 'Cargando la previsión…'}</div>`;
    box.scrollTop = box.scrollHeight;
  };
  const ask = (q) => {
    if (!q.trim() || !state.fc) return;
    chat.push({ who: 'me', html: esc(q) });
    let html;
    try { html = ai.answer(q, state.fc, SPOTS, ctx); } catch (e) { html = 'No he podido calcular la respuesta.'; }
    chat.push({ who: 'bot', html });
    draw();
  };
  $('#sugg').innerHTML = ai.suggestions(ctx).map((q) => `<button class="chip btn" type="button">${esc(q)}</button>`).join('');
  $('#sugg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => ask(b.textContent)));
  $('#ask').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#q').value; $('#q').value = ''; ask(q); });
  $('#pro-banner-btn')?.addEventListener('click', () => showProModal(true));
  $('#pro-banner')?.addEventListener('click', (e) => {
    if (e.target.id !== 'pro-banner-btn') showProModal(true);
  });
  draw();
}

function renderPro() {
  document.title = 'MeteoSurf Pro · MeteoSurf_Cs';
  view.innerHTML = `
    <div class="region-head">
      <div>
        <span class="pro-badge" style="margin-bottom:8px">PRO</span>
        <h1>MeteoSurf Pro (En evaluación)</h1>
        <p>Actualmente 100% gratuito · Fase de evaluación técnica y lista de espera</p>
      </div>
    </div>
    <div class="card pad" style="max-width:540px;margin:24px auto;text-align:center">
      <h2 style="margin-top:0">¡Gracias por tu interés en MeteoSurf Pro!</h2>
      <p style="color:var(--text-2);margin-bottom:20px">MeteoSurf_Cs es un proyecto independiente 100% gratuito. Evaluamos el interés de funciones avanzadas sin ningún cobro activo.</p>
      <ul class="pro-modal-features" style="max-width:320px;margin:0 auto 24px">
        <li><span class="pro-check">✓</span> Previsión completa 16 días</li>
        <li><span class="pro-check">✓</span> Rewind de cámaras ilimitado</li>
        <li><span class="pro-check">✓</span> Alertas push de condiciones</li>
        <li><span class="pro-check">✓</span> Soporte para más spots</li>
        <li><span class="pro-check">✓</span> Sin publicidad</li>
      </ul>
      <a href="#/prevision" class="btn pro-btn-primary" style="display:inline-flex;align-items:center;justify-content:center;padding:10px 24px;text-decoration:none">Volver a la previsión</a>
    </div>
    ${footer()}
  `;
}

function miniatura(url, w = 250) {
  return typeof url === 'string' ? url.replace(/\/\d+px-/, `/${w}px-`) : '';
}

// Tarjeta del listado: foto de fondo, nombre grande y condiciones actuales grandes.
function spotCard(s) {
  const f = state.fc?.spots[s.id];
  const h = f ? f.hours[nowIndex(f.hours)] : null;
  const cam = camsForSpot(s)[0];
  const sw = h?.swells[0];
  const foto = s.photo?.thumb ? miniatura(s.photo.thumb, 500) : '';
  return `<div class="spot-card2 ${h ? ratingCls(h.rating) : ''}">
    <a class="sc-link" href="#/spot/${encodeURIComponent(s.id)}" aria-label="${esc(s.name)}: ${h ? range(h.surf) + ' m, ' + ratingLabel(h.rating) : 'sin previsión'}">
      ${foto ? `<img class="sc-img" src="${esc(foto)}" alt="Playa y rompiente de ${esc(s.name)}, ${esc(s.zoneName)}" loading="lazy" decoding="async">` : ''}
      <span class="sc-shade"></span>
      ${cam ? `<span class="sc-cam" title="Cámara en directo">${ICON.cam} Directo</span>` : ''}
      <span class="sc-info">
        <span class="sc-name">${esc(s.name)}</span>
        <span class="sc-zone">${esc(s.zoneName)}</span>
        ${h ? `<span class="sc-meta">${m(sw?.h)} m · ${sw?.t ? Math.round(sw.t) + ' s' : '–'} ${compass(sw?.dir)} · ${h.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) + ' km/h' : '–'} ${esc(h.wind?.label ?? '')}</span>` : ''}
      </span>
      <span class="sc-cond">
        ${h ? `<span class="sc-h num">${range(h.surf)}<small> m</small></span><span class="rating-pill ${ratingCls(h.rating)}">${ratingLabel(h.rating)}</span>` : '<span class="sc-meta">Sin previsión</span>'}
      </span>
    </a>
    <button class="fav-btn fav sc-fav ${favs.has(s.id) ? 'on' : ''}" data-fav="${esc(s.id)}" aria-label="Favorito">${ICON.star}</button>
  </div>`;
}

function bindFavs() {
  view.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    toggleFav(b.dataset.fav);
    b.classList.toggle('on', favs.has(b.dataset.fav));
    toast(favs.has(b.dataset.fav) ? 'Añadido a favoritos' : 'Quitado de favoritos');
    if (state.zone === 'fav' && !location.hash.startsWith('#/spot')) renderPrevision();
  }));
}

// Vigía de ola activa, si la hay. Vive fuera de renderSpot porque el botón se
// vuelve a pintar entero al cambiar de día o de sección.
let vigiaActual = null;
let relojVigia = null;

function clipsForSpot(spot) {
  const ids = new Set(camsForSpot(spot).map((c) => c.id));
  const seen = new Set();
  return (state.rewinds?.rewinds || []).filter((c) => {
    if (!ids.has(c.camara) || seen.has(c.url) || !/^https:\/\//.test(c.url) || !Number.isFinite(Date.parse(c.hora))) return false;
    seen.add(c.url); return true;
  }).sort((a, b) => Date.parse(b.hora) - Date.parse(a.hora));
}
const madridDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const clipTime = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(date);
function renderRewindCalendar(clips) {
  if (!clips.length) return '<div id="rewind-strip" class="rewind-strip"><p>Aún no hay vídeos guardados de las cámaras de este spot.</p></div>';
  const days = new Map();
  clips.forEach((c, i) => {
    const key = madridDate(new Date(c.hora));
    if (!days.has(key)) days.set(key, []);
    days.get(key).push({ c, i });
  });
  const sortedDays = [...days.keys()].sort();
  const newest = sortedDays.at(-1);
  if (!state.rewindMonth) { state.rewindDay = newest; state.rewindMonth = newest.slice(0, 7); }
  const [year, month] = state.rewindMonth.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const label = first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const selectedKey = state.rewindDay && days.has(state.rewindDay) ? state.rewindDay : sortedDays.filter((key) => key.startsWith(state.rewindMonth)).at(-1);
  const cells = Array.from({ length: offset + count }, (_, i) => {
    if (i < offset) return '<span class="rewind-cal-empty"></span>';
    const key = `${state.rewindMonth}-${String(i - offset + 1).padStart(2, '0')}`;
    const entries = days.get(key);
    if (!entries) return `<span class="rewind-cal-day muted">${i - offset + 1}</span>`;
    const avg = entries.reduce((sum, e) => sum + Number(e.c.prevision?.altura || 0), 0) / entries.length;
    const quality = avg >= 0.65 ? 'good' : avg >= 0.35 ? 'fair' : 'poor';
    return `<button class="rewind-cal-day ${quality} ${key === selectedKey ? 'on' : ''}" data-rewind-day="${key}" title="${entries.length} vídeo(s) grabados">${i - offset + 1}<small>${entries.length}</small></button>`;
  }).join('');
  const selected = days.get(selectedKey) || [];
  const selectedLabel = selectedKey ? new Date(`${selectedKey}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : 'Sin vídeos este mes';
  const selectedIdx = sortedDays.indexOf(selectedKey);
  const prevDay = selectedIdx > 0 ? sortedDays[selectedIdx - 1] : '';
  const nextDay = selectedIdx >= 0 && selectedIdx < sortedDays.length - 1 ? sortedDays[selectedIdx + 1] : '';
  const dayNav = `<div class="rewind-day-nav"><button type="button" data-rewind-day="${prevDay}" aria-label="Día anterior con vídeos" ${prevDay ? '' : 'disabled'}>‹</button><span>${esc(selectedLabel)}</span><button type="button" data-rewind-day="${nextDay}" aria-label="Día siguiente con vídeos" ${nextDay ? '' : 'disabled'}>›</button></div>`;
  const calendarOpen = state.rewindCalendarOpen ?? window.innerWidth >= 800;
  return `<div id="rewind-strip" class="rewind-strip" ${state.rewindStripOpen ? '' : 'hidden'}><div class="rewind-head"><div class="rewind-intro"><b>Histórico Rewind</b><span>Elige una hora o cambia de día.</span></div><button id="rewind-calendar-toggle" class="rewind-calendar-toggle" type="button" aria-expanded="${calendarOpen}" aria-controls="rewind-calendar-panel">${ICON.calendar}<span>${calendarOpen ? 'Ocultar calendario' : 'Elegir fecha'}</span></button></div><div id="rewind-calendar-panel" ${calendarOpen ? '' : 'hidden'}><div class="rewind-month"><button data-rewind-month="-1" aria-label="Mes anterior">‹</button><b>${esc(label)}</b><button data-rewind-month="1" aria-label="Mes siguiente">›</button></div><div class="rewind-week"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="rewind-calendar">${cells}</div><div class="rewind-legend"><i class="good"></i> bueno <i class="fair"></i> regular <i class="poor"></i> flojo <span>· número = vídeos</span></div></div>${dayNav}<section class="rewind-day"><h3>Horas disponibles</h3><div class="clip-hours">${selected.map(({ c, i }) => `<button data-clip="${i}" title="${esc(c.camaraNombre || c.camaraCorta)}">${clipTime(new Date(c.hora))}</button>`).join('')}</div></section></div>`;
}
function renderRewinds(spot) {
  const clips = clipsForSpot(spot);
  // La prueba de regresión carga esta función sola; en la web usa el calendario.
  if (typeof renderRewindCalendar === 'function') return renderRewindCalendar(clips);
  const today = madridDate(new Date());
  const yesterday = madridDate(new Date(Date.parse(today + 'T12:00:00Z') - 86400000));
  const groups = new Map();
  clips.forEach((c, i) => {
    const day = madridDate(new Date(c.hora));
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push({ c, i });
  });
  // Sin clips la tira nace desplegada: si no, el motivo se queda escondido detrás
  // de un botón que no parece hacer nada.
  return `<div id="rewind-strip" class="rewind-strip" ${clips.length ? 'hidden' : ''}>${clips.length ? [...groups].map(([day, entries]) => `<section class="rewind-day"><h3>${day === today ? 'Hoy' : day === yesterday ? 'Ayer' : new Date(entries[0].c.hora).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' })}</h3><div class="clip-hours">${entries.map(({ c, i }) => `<button data-clip="${i}" title="${esc(c.camaraNombre || c.camaraCorta)}">${clipTime(new Date(c.hora))}</button>`).join('')}</div></section>`).join('') : '<p>Aún no hay clips guardados de las cámaras de este spot. El grabador solo deja clips los días con oleaje suficiente, así que esta lista se llena poco a poco.</p>'}</div>`;
}
function bindClips(spot, camEl, showCam) {
  const clips = clipsForSpot(spot);
  const record = $('#record-clip'), status = $('#record-status'), save = $('#save-clip');
  $('#rewind-toggle').addEventListener('click', (e) => {
    const strip = $('#rewind-strip'); strip.hidden = !strip.hidden;
    state.rewindStripOpen = !strip.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!strip.hidden));
  });
  $('#rewind-calendar-toggle')?.addEventListener('click', (e) => {
    const panel = $('#rewind-calendar-panel');
    panel.hidden = !panel.hidden;
    state.rewindCalendarOpen = !panel.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(state.rewindCalendarOpen));
    e.currentTarget.querySelector('span').textContent = state.rewindCalendarOpen ? 'Ocultar calendario' : 'Elegir fecha';
  });
  view.querySelectorAll('[data-rewind-day]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.rewindDay || b.disabled) return;
    state.rewindDay = b.dataset.rewindDay;
    state.rewindMonth = state.rewindDay.slice(0, 7);
    state.rewindStripOpen = true;
    renderSpot(spot.id);
  }));
  view.querySelectorAll('[data-rewind-month]').forEach((b) => b.addEventListener('click', () => {
    const [y, m] = state.rewindMonth.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + Number(b.dataset.rewindMonth), 1));
    state.rewindMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
    state.rewindDay = null;
    state.rewindStripOpen = true;
    renderSpot(spot.id);
  }));
  $('#live-cam').addEventListener('click', showCam);
  view.querySelectorAll('[data-clip]').forEach((b) => b.addEventListener('click', () => {
    const clip = clips[Number(b.dataset.clip)];
    status.textContent = '';
    playClip(camEl, clip);
    view.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('on', x === b));
    $('#live-cam').hidden = false; record.hidden = true; $('#cam-ext-btn')?.remove();
    const info = $('#clip-info'), p = clip.prevision || {};
    info.hidden = false;
    info.innerHTML = `<b>Rewind · ${esc(new Date(clip.hora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b><p>${esc(clip.camaraNombre || clip.camaraCorta || '')}</p><p>Previsión de ese momento: ${m(p.altura)} m · ${rnd(p.periodo)} s · ${esc(p.direccionTxt || 'Sin dirección')} · viento ${kmh(p.viento)} ${esc(p.vientoDireccionTxt || '')} · rachas ${kmh(p.vientoRacha)}</p><a href="${esc(clip.url)}" target="_blank" rel="noopener" download>Descargar</a>`;
  }));
  view.querySelectorAll('[data-similar-id]').forEach((b) => b.addEventListener('click', () => {
    const clipId = b.dataset.similarId;
    const clip = (state.rewinds?.rewinds || []).find((c) => c.id === clipId);
    if (!clip) {
      // Antes pulsaba y no pasaba nada: se salía en silencio.
      status.textContent = `El clip ${clipId} ya no está en el archivo. Vuelve a cargar la página o prueba con otro día.`;
      return;
    }
    status.textContent = '';
    playClip(camEl, clip);
    view.querySelectorAll('[data-clip]').forEach((x) => x.classList.remove('on'));
    $('#live-cam').hidden = false; record.hidden = true; $('#cam-ext-btn')?.remove();
    const info = $('#clip-info'), p = clip.prevision || {};
    info.hidden = false;
    info.innerHTML = `<b>Rewind histórico similar · ${esc(new Date(clip.hora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b><p>${esc(clip.camaraNombre || clip.camaraCorta || '')}</p><p>Condiciones de ese día: ${m(p.altura)} m · ${rnd(p.periodo)} s · ${esc(p.direccionTxt || 'Sin dirección')} · viento ${kmh(p.viento)} ${esc(p.vientoDireccionTxt || '')}</p><a href="${esc(clip.url)}" target="_blank" rel="noopener" download>Descargar</a>`;
  }));
  const btnSurfeado = $('#btn-surfeado-hoy');
  const btnPlano = $('#btn-mar-plano');
  const evStatus = $('#evidence-status');
  if (btnSurfeado && btnPlano && evStatus) {
    const guardarSesion = (surfeado) => {
      try {
        const ses = JSON.parse(localStorage.getItem('ms_sesiones_usuario') || '[]');
        const ahora = new Date();
        const f = state.fc?.spots[spot.id];
        const h = f?.hours?.[nowIndex(f.hours || [])];
        const nueva = {
          spot: spot.id,
          fecha: ahora.toISOString(),
          surfeado: Boolean(surfeado),
          altura: h?.surf?.mid ?? h?.surfMin ?? null
        };
        ses.push(nueva);
        localStorage.setItem('ms_sesiones_usuario', JSON.stringify(ses));
        btnSurfeado.disabled = true; btnPlano.disabled = true;
        if (surfeado) {
          evStatus.textContent = 'Sesión guardada en local: baño confirmado. Preservado para calibración de olas pequeñas.';
        } else {
          evStatus.textContent = 'Observación guardada: mar plano registrado.';
        }
      } catch (e) {
        evStatus.textContent = 'No se pudo guardar la sesión en el almacenamiento local.';
      }
    };
    btnSurfeado.addEventListener('click', () => guardarSesion(true));
    btnPlano.addEventListener('click', () => guardarSesion(false));
  }
  record.addEventListener('click', async () => {
    record.disabled = true; save.hidden = true;
    try {
      const result = await recordClip(camEl, 20, (left) => { status.textContent = `Grabando · ${left} s`; });
      if (!camEl.isConnected) return;
      const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(/[-:]/g, '').replace(' ', '-');
      const url = URL.createObjectURL(result.blob);
      if (save.dataset.url) URL.revokeObjectURL(save.dataset.url);
      save.dataset.url = url; save.href = url;
      save.download = `MeteoSurf_${spot.id}_${stamp}.${result.extension}`;
      save.hidden = false; save.click(); status.textContent = 'Clip listo para guardar.';
    } catch (e) { if (status.isConnected) status.textContent = e.message; }
    finally { record.disabled = false; }
  });
}
function nearbySpots(spot) {
  return SPOTS.filter((s) => s.id !== spot.id)
    .sort((a, b) => Math.hypot(a.lat - spot.lat, a.lon - spot.lon) - Math.hypot(b.lat - spot.lat, b.lon - spot.lon))
    .slice(0, 5)
    .map((s) => {
      const d = distanceTo(s, spot);
      return v3SpotCard(s, state.fc?.spots[s.id], { distKm: Number.isFinite(d) ? d : null });
    }).join('');
}
function windChart(day) {
  const hours = day.hours, max = Math.max(10, ...hours.map((h) => h.windSpeed || 0));
  const x = (hour) => 24 + hour * 13.6;
  const y = (speed) => 76 - speed / max * 60;
  let path = '', open = false;
  hours.forEach((h) => { if (h.windSpeed == null) { open = false; return; } path += `${open ? 'L' : 'M'}${x(h.hour)} ${y(h.windSpeed)} `; open = true; });
  return `<svg class="chart" viewBox="0 0 360 105" role="img" aria-label="Viento por horas en kilómetros por hora"><path d="${path}" fill="none" stroke="var(--text-2)" stroke-width="1.8"/>${hours.filter((h) => h.hour % 3 === 0).map((h) => `<text x="${x(h.hour)}" y="${h.windSpeed == null ? 60 : y(h.windSpeed) - 7}" text-anchor="middle" font-size="10" fill="var(--text)">${rnd(h.windSpeed)}</text><text x="${x(h.hour)}" y="100" text-anchor="middle" font-size="10" fill="var(--text-2)">${h.hour}h</text>`).join('')}</svg>`;
}

// ---------- Fotos del spot: galería y visor ----------
let fotosExtra = null;
async function fotosDe(spot) {
  if (!fotosExtra) {
    try { fotosExtra = await (await fetch('data/fotos.json')).json(); } catch { fotosExtra = {}; }
  }
  const lista = [];
  // Primero, las últimas fotos de las cámaras propias de este spot (con gente en el agua los días con olas;
  // las caras salen desenfocadas).
  const camaras = new Set(camsForSpot(spot).map((c) => c.id));
  const vistas = new Set();
  (state.rewinds?.rewinds || [])
    .filter((c) => c.foto && /^https:\/\//.test(c.foto) && c.spot === spot.id && camaras.has(c.camara) && Number.isFinite(Date.parse(c.hora)))
    .sort((a, b) => Date.parse(b.hora) - Date.parse(a.hora))
    .forEach((c) => {
      if (vistas.has(c.foto) || vistas.size >= 8) return;
      vistas.add(c.foto);
      const cuando = new Date(c.hora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      lista.push({ title: `Cámara en directo · ${cuando}`, thumb: c.foto, author: c.camaraNombre || 'Cámara del spot', license: 'Foto de cámara propia (caras desenfocadas)', licenseUrl: 'https://joorcs96.github.io/MeteoSurf_Cs/', url: c.foto });
    });
  if (spot.photo?.thumb) lista.push(spot.photo);
  (fotosExtra[spot.id] || []).forEach((p) => { if (p?.thumb && !lista.some((x) => x.thumb === p.thumb)) lista.push(p); });
  return lista;
}

let visor = null;
function cerrarVisor() { visor?.remove(); visor = null; document.removeEventListener('keydown', teclaVisor); }
function teclaVisor(e) {
  if (e.key === 'Escape') cerrarVisor();
  if (e.key === 'ArrowRight') visor?.querySelector('[data-v=sig]')?.click();
  if (e.key === 'ArrowLeft') visor?.querySelector('[data-v=ant]')?.click();
}
function abrirVisor(lista, i) {
  cerrarVisor();
  let k = i;
  const el = document.createElement('div');
  el.className = 'visor';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Fotos del spot');
  const pintar = () => {
    const p = lista[k];
    el.innerHTML = `<button class="visor-x" aria-label="Cerrar">×</button>
      <img src="${esc(miniatura(p.thumb, 960))}" alt="${esc(p.title || '')}">
      ${lista.length > 1 ? '<button class="visor-nav ant" data-v="ant" aria-label="Anterior">‹</button><button class="visor-nav sig" data-v="sig" aria-label="Siguiente">›</button>' : ''}
      <div class="visor-pie"><b>${esc(p.title || '')}</b><span>${k + 1}/${lista.length} · Foto: ${esc(p.author || 'Wikimedia Commons')} · <a href="${esc(p.licenseUrl || 'https://creativecommons.org/licenses/')}" target="_blank" rel="noopener">${esc(p.license || 'CC BY-SA')}</a> · <a href="${esc(p.url || '#')}" target="_blank" rel="noopener">Origen</a></span></div>`;
    el.querySelector('.visor-x').addEventListener('click', cerrarVisor);
    el.querySelector('[data-v=ant]')?.addEventListener('click', () => { k = (k - 1 + lista.length) % lista.length; pintar(); });
    el.querySelector('[data-v=sig]')?.addEventListener('click', () => { k = (k + 1) % lista.length; pintar(); });
  };
  pintar();
  let x0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) el.querySelector(dx < 0 ? '[data-v=sig]' : '[data-v=ant]')?.click();
  }, { passive: true });
  el.addEventListener('click', (e) => { if (e.target === el) cerrarVisor(); });
  document.body.appendChild(el); visor = el;
  document.addEventListener('keydown', teclaVisor);
}

function renderSpotPhoto(spot) {
  const p = spot.photo;
  if (!p || !p.thumb) return '';
  const licUrl = p.licenseUrl || 'https://creativecommons.org/licenses/';
  return `
    <div class="spot-photo-wrap">
      <div class="spot-photo-container">
        <img class="spot-photo-img" src="${esc(p.thumb)}" alt="${esc(p.title || spot.name)}" loading="lazy">
        <div class="spot-photo-overlay">
          <span class="spot-photo-title">${esc(p.title || spot.name)}</span>
          <span class="spot-photo-attribution">Foto: ${esc(p.author || 'Wikimedia Commons')} · <a href="${esc(licUrl)}" target="_blank" rel="noopener">${esc(p.license || 'CC BY-SA')}</a> (<a href="${esc(p.url || p.file)}" target="_blank" rel="noopener">fuente</a>)</span>
        </div>
      </div>
    </div>`;
}

function findSimilarConditions(spot, h) {
  if (!h) return [];
  const currentWave = h.surf?.mid ?? h.surfMin ?? (h.swells?.[0]?.h || 0);
  const currentPeriod = h.swells?.[0]?.t ?? 4.0;
  const currentDir = h.swells?.[0]?.dir ?? spot.facing ?? 90;
  const currentWind = h.windSpeed ?? 10;

  const angDiff = (a, b) => {
    let d = Math.abs((Number(a || 0) - Number(b || 0)) % 360);
    return d > 180 ? 360 - d : d;
  };

  // Solo clips de las cámaras de ESTE spot. Antes, si no había ninguno, se
  // caía a los 100 primeros del índice global y un spot sin cámara (Vinaròs,
  // Burriana) acababa mostrando clips de Orihuela o de Oropesa: la fuga más
  // grave de esta pantalla, porque el usuario los creería de su playa.
  const candidates = clipsForSpot(spot);
  
  const results = [];
  for (const clip of candidates) {
    const p = clip.prevision;
    if (!p || p.altura == null) continue;
    const clipWave = p.altura;
    const clipPeriod = p.periodo || 4.0;
    const clipDir = p.direccion ?? p.direccionDeg ?? currentDir;
    const clipWind = p.viento || 10;

    const dH = Math.abs(currentWave - clipWave) / 0.15;
    const dT = Math.abs(currentPeriod - clipPeriod) / 1.0;
    const dDir = angDiff(currentDir, clipDir) / 30.0;
    const dW = Math.abs(currentWind - clipWind) / 6.0;

    const distance = 0.35 * dH + 0.25 * dT + 0.20 * dDir + 0.20 * dW;
    if (distance <= 2.2) {
      results.push({ clip, distance });
    }
  }

  results.sort((a, b) => a.distance - b.distance);
  return results.slice(0, 3);
}

// La evidencia de surf de un clip se lee de `deteccion`, que es la clave que
// escribe scripts/rewind.py. Antes se leía `evidencia?.posibleOla`, una clave que
// ningún índice ha tenido nunca, así que el distintivo "Posible ola" no se veía nunca.
// Ahora se aceptan las dos y, sobre todo, solo se pinta cuando hay evidencia de
// imagen de verdad: el muestreo por oleaje dice que la imagen no se ha analizado.
function badgeEvidencia(clip) {
  const d = (clip && (clip.deteccion || clip.evidencia)) || null;
  if (!d) return '';
  if (d.imagenAnalizada === false) return '';
  if (d.es_posible_ola || d.esOla || d.posibleOla) {
    return `<span class="similar-badge badge-ola">Ola en el clip · ${Math.round((d.confianza || 0) * 100)} %</span>`;
  }
  if (d.observaciones) return `<span class="similar-badge" title="${esc(d.observaciones)}">${esc(String(d.tipo || 'sin evidence de surf').replace(/_/g, ' '))}</span>`;
  return '';
}

function renderSimilarConditions(spot, h) {
  if (!h) return '';
  if (!state.rewinds) {
    return `
      <div class="similar-conditions-card">
        <div class="similar-head">${ICON.search} Días históricos similares</div>
        <p style="margin:0;font-size:12px;color:var(--text-2)">No se ha podido cargar el archivo de clips (data/rewinds.json). Puede ser la red; el histórico vuelve en un rato.</p>
      </div>`;
  }
  const matches = findSimilarConditions(spot, h);
  if (!matches || !matches.length) {
    const cameras = clipsForSpot(spot);
    const cuando = cameras.length ? ` con las cámaras de este spot hay ${cameras.length} clip(s) entre ${new Date(cameras[cameras.length - 1].hora).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })} y ${new Date(cameras[0].hora).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })}` : ' todavía no hay clips guardados de las cámaras de este spot';
    return `
      <div class="similar-conditions-card">
        <div class="similar-head">${ICON.search} Comparador de condiciones históricas</div>
        <p style="margin:0;font-size:12px;color:var(--text-2)">No hay ningún clip grabado${cuando} con condiciones como las de ahora (${m(h.surf?.mid ?? h.surfMin)} m · ${kmh(h.windSpeed)} de viento). El archivo se va rellenando los días de baño.</p>
      </div>`;
  }
  const items = matches.slice(0, 2).map((item, idx) => {
    const c = item.clip;
    const p = c.prevision || {};
    const dStr = new Date(c.hora).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' });
    const hStr = clipTime(new Date(c.hora));
    return `
      <div class="similar-item">
        <div class="similar-meta">
          <span class="similar-badge ${idx === 0 ? 'best' : ''}">${idx === 0 ? 'Mayor similitud' : 'Parecido'}</span>
          <b>${esc(dStr)} ${esc(hStr)}</b>
          <span>${m(p.altura)} m · ${rnd(p.periodo)} s · viento ${kmh(p.viento)} ${esc(p.vientoDireccionTxt || '')}</span>
          ${badgeEvidencia(c)}
        </div>
        <button class="similar-play-btn" data-similar-id="${esc(c.id)}">${ICON.rewind} Ver cómo rompía</button>
      </div>`;
  }).join('');
  return `
    <div class="similar-conditions-card">
      <div class="similar-head">${ICON.search} Días históricos similares a la previsión actual</div>
      <div class="similar-list">${items}</div>
    </div>`;
}

function renderForecastRewind(spot, day) {
  const best = day?.best || day?.hours?.reduce((a, h) => !a || h.rating > a.rating ? h : a, null);
  if (!best) return '';
  const matches = findSimilarConditions(spot, best).slice(0, 2);
  const target = `${range(best.surf)} m · ${best.swells?.[0]?.t ? Math.round(best.swells[0].t) + ' s' : '–'} · viento ${kmh(best.windSpeed)}`;
  if (!matches.length) return `<div class="forecast-rewind"><b>Rewind para este día</b><span>Previsión: ${target}. Aún no hay vídeo de este spot con unas condiciones suficientemente parecidas.</span></div>`;
  return `<div class="forecast-rewind"><b>Rewind para este día</b><span>Previsión: ${target}. Así rompió un día parecido:</span><div class="forecast-rewind-items">${matches.map(({ clip }) => `<button data-forecast-clip="${esc(clip.id)}">${new Date(clip.hora).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })} · ${clipTime(new Date(clip.hora))} · ver vídeo</button>`).join('')}</div></div>`;
}

function renderSessionEvidence(spot, h) {
  const currentSurf = h?.surf?.mid ?? h?.surfMin ?? 0;
  return `
    <div class="session-evidence-card">
      <div class="evidence-head">
        <b>Registro de baño y observaciones reales</b>
        <span class="evidence-sub">¿Has entrado al agua hoy en este spot? Tu confirmación ayuda a calibrar días de olas pequeñas sin alterar la previsión de golpe.</span>
      </div>
      <div class="evidence-actions">
        <button id="btn-surfeado-hoy" class="btn-evidence">${ICON.wave} He surfeado hoy (${m(currentSurf)} m)</button>
        <button id="btn-mar-plano" class="btn-evidence">Mar plano / Inviable</button>
      </div>
      <div id="evidence-status" class="evidence-status" role="status"></div>
    </div>`;
}

// ---------- Página de spot ----------
function renderSpotLegacy(id) {
  const spot = SPOTS.find((s) => s.id === id);
  if (!spot) { location.hash = '#/prevision'; return; }
  if (state.spotId !== id) { state.dayIdx = 0; state.camIdx = 0; state.spotId = id; state.tab = 'ahora'; state.rewindMonth = null; state.rewindDay = null; state.rewindCalendarOpen = null; state.rewindStripOpen = false; }
  renderQuickSpots();
  document.title = `${spot.name} · MeteoSurf_Cs`;
  const f = state.fc?.spots[id];
  const cams = camsForSpot(spot);
  const ni = f ? nowIndex(f.hours) : 0;
  const h = f?.hours[ni];
  let bestDayIdx = 0;
  if (f) {
    let maxR = -1;
    f.days.forEach((d, i) => { if (d.rating != null && d.rating > maxR) { maxR = d.rating; bestDayIdx = i; } });
  }
  
  const isSwellOpt = h && h.swells[0] && (() => {
    let a = norm360(spot.swellWindow[0]), b = norm360(spot.swellWindow[1]), d = norm360(h.swells[0].dir);
    return a <= b ? (d >= a && d <= b) : (d >= a || d <= b);
  })();
  const isWindOpt = h && (h.wind.key === 'offshore' || h.wind.key === 'crossoff');

  view.innerHTML = `
    <a class="back" href="#/prevision">${ICON.back} Costa de Castellón</a>
    <div class="spot-head">
      ${spot.photo?.thumb ? `<button class="spot-thumb" data-tab="fotos" aria-label="Ver fotos de ${esc(spot.name)}"><img src="${esc(miniatura(spot.photo.thumb, 250))}" alt="Fotografía del spot ${esc(spot.name)}"></button>` : ''}
      <div class="sh-txt"><h1>${esc(spot.name)}</h1><div class="sub">${esc(spot.zoneName)}</div></div>
      ${h ? `<span class="rating-pill ${ratingCls(h.rating)}">${ratingLabel(h.rating)}</span>` : ''}
      <button class="fav-btn ${favs.has(id) ? 'on' : ''}" data-fav="${esc(id)}" style="background:var(--surface-2);color:var(--text-2)" aria-label="Favorito">${ICON.star}</button>
    </div>
    <nav class="subnav tabs" role="tablist" aria-label="Secciones del spot">
      <button role="tab" data-tab="ahora">Ahora</button><button role="tab" data-tab="horas">Horas</button><button role="tab" data-tab="dias">16 días</button><button role="tab" data-tab="fotos">Fotos</button><button role="tab" data-tab="spot">Spot</button>
    </nav>
    <div class="spot-layout">
      <div class="a-cam" data-panel="ahora">
        <div class="cam" id="cam"></div>
        ${cams.length > 1 ? `<div class="cam-switch">${cams.map((c, i) => `<button data-cam="${i}" class="${i === state.camIdx ? 'on' : ''}">${ICON.cam} ${esc(c.short || c.name)}</button>`).join('')}</div>` : ''}
        <div class="cam-source" id="cam-source"></div>
        <div class="cam-actions"><button id="rewind-toggle" aria-expanded="${state.rewindStripOpen}" aria-controls="rewind-strip">Rewind</button><button id="record-clip" hidden>Grabar clip</button><button id="vigia-ola" hidden aria-pressed="false">Vigilar la ola</button><button id="live-cam" hidden>Volver al directo</button></div>
        ${renderRewinds(spot)}<div id="clip-info" class="clip-info" hidden></div><p id="record-status" class="record-status" role="status"></p><a id="save-clip" class="save-clip" hidden>Guardar clip</a>
        <p id="vigia-note" class="vigia-note" hidden></p><a id="save-ola" class="save-clip" hidden>Guardar clip de la ola</a>
      </div>
      <div class="a-now" id="s-ahora" data-panel="ahora">
        ${h ? nowPanel(spot, f, h) : loadingBlock()}
        ${h ? humanSummary(spot, h) : ''}
        ${f && h ? miniHoursStrip(f, h) : ''}
        <details><summary>Observaciones reales cercanas</summary><div data-realtime-spot="${esc(id)}">${realtimeCard(spot)}</div></details>
      </div>
      <div class="a-fc" data-panel="horas">
        ${f ? `
        <div class="section-title" id="s-prevision">Previsión por horas</div>
        <div class="days">${f.days.map((d, i) => `<button class="day ${i === state.dayIdx ? 'on' : ''} ${goodDay(d) ? `good-day ${ratingCls(d.rating)}` : ''}" data-day="${i}">
          ${i === bestDayIdx ? '<span class="day-badge-watch">MEJOR</span>' : ''}
          <div class="dn">${dayName(d.date, i)}</div><div class="dd">${dayShort(d.date)}</div>
          ${goodDay(d) ? `<span class="good-day-label">${goodLabel(d.rating)}</span>` : ''}<div class="dh num">${range({ min: d.surfMin, max: d.surfMax })}<small> m</small></div><span class="rating-pill ${ratingCls(d.rating)}">${ratingLabel(d.rating)}</span>
          <div class="rating-bar ${ratingCls(d.rating)}"></div></button>`).join('')}</div>
        <div class="card pad chart-wrap" style="margin-top:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
            <b id="chart-title"></b><span class="faint" style="font-size:12px">Altura en rompiente (m) · color = calidad · flechas = viento</span></div>
          <div id="chart"></div>
          <div id="forecast-rewind"></div>
        </div>
        <h3>Viento por horas · km/h</h3><div id="wind-chart"></div><h3>Marea · nivel del mar</h3><div class="tide" id="tide"></div>
        <div class="section-title" style="margin-top:24px">Tabla horaria detallada</div>
        <div class="ftable-wrap hourly-table hourly-scroll spot-hours" id="ftable"></div>
` : loadingBlock()}
      </div>
      <div class="a-dias" data-panel="dias">
        ${f ? `<div class="section-title" id="s-tendencia">Tendencia · días 5 a 16<span class="spacer"></span><span class="faint" style="text-transform:none;letter-spacing:0;font-weight:600">fiabilidad decreciente</span></div>
        <div class="card" id="longrange"></div>` : loadingBlock()}
      </div>
      <div class="a-fotos" data-panel="fotos"><div id="galeria" class="galeria"><div class="skeleton" style="height:160px"></div></div></div>
      <div class="a-side" id="s-spot" data-panel="spot">
        <div class="section-title">Ficha del spot</div>
        <div class="card pad">
          <p style="margin:0 0 12px">${esc(spot.desc)}</p>
          <div class="facts">
            <div><div class="k">Fondo</div><div class="v">${esc(spot.bottom)}</div></div>
            <div><div class="k">Nivel</div><div class="v">${esc(spot.level)}</div></div>
            <div><div class="k">Mejor marea</div><div class="v">${esc(spot.bestTide)}</div></div>
            <div><div class="k">Mejor mar</div><div class="v">${esc(spot.bestSwell)}</div></div>
            <div><div class="k">Mejor viento</div><div class="v">${esc(spot.bestWind)}</div></div>
            <div><div class="k">Peligros</div><div class="v">${esc(spot.hazards)}</div></div>
          </div>
          <div style="margin-top:12px;font-size:13px"><a href="https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lon}" target="_blank" rel="noopener">Cómo llegar</a></div>
        </div>
        ${renderSimilarConditions(spot, h)}
        ${renderSessionEvidence(spot, h)}
        <div id="spot-report" style="margin-top:12px"><div class="skeleton" style="height:56px"></div></div>
        <h2>Spots cercanos</h2><div class="nearby">${nearbySpots(spot)}</div><div class="section-title">Orientación y condiciones ideales</div>
        <div class="card pad compass-card">
          ${compassSVG(spot, { swellDir: h?.swells[0]?.dir, windDir: h?.windDir })}
          <div class="legend">
            <div class="match-chips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
              ${isSwellOpt ? '<span class="chip-match on">Mar dentro de ventana</span>' : '<span class="chip-match off">Mar fuera de ventana</span>'}
              ${isWindOpt ? '<span class="chip-match on">Viento terral</span>' : ''}
            </div>
            <div><i style="background:rgba(0,163,196,.6)"></i>Mar útil: ${compass(spot.swellWindow[0])} a ${compass(spot.swellWindow[1])} (${Math.round(norm360(spot.swellWindow[0]))}°–${Math.round(norm360(spot.swellWindow[1]))}°)</div>
            <div><i style="background:rgba(26,214,76,.6)"></i>Terral: ${compass(spot.facing + 135)} a ${compass(spot.facing + 225)}</div>
            <div><i style="background:#00d1ff;border-radius:50%"></i>Centro: punto de datos del oleaje (mar adentro)</div>
            <div><i style="background:#ffd23f;border-radius:50%"></i>Rompiente, mira al ${compass(spot.facing)}</div>
            <div><i style="background:#314ee6"></i>Mar de fondo ahora</div>
            <div><i style="background:#ff8a00"></i>Viento ahora</div>
          </div>
        </div>
      </div>
    </div>
    ${footer()}`;

  // Pestañas: solo se ve una sección a la vez, así casi no hay que hacer scroll.
  const irTab = (t) => {
    state.tab = t;
    view.querySelectorAll('[data-panel]').forEach((el) => el.classList.toggle('en-tab', el.dataset.panel === t));
    view.querySelectorAll('.tabs [data-tab]').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    const curF = f || state.fc?.spots[id];
    if (t === 'horas' && curF) drawDay(spot, curF);
    if (t !== 'ahora') { stopCam($('#cam')); pararVigia?.(); } else if (!$('#cam')?.dataset.cameraType) showCam();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const onForecastReady = () => {
    const curF = state.fc?.spots[id];
    if (curF && state.tab === 'horas') drawDay(spot, curF);
  };
  window.addEventListener('forecast:ready', onForecastReady, { once: true });
  view.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => irTab(b.dataset.tab)));
  view.querySelectorAll('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => irTab(b.dataset.gotoTab)));
  fotosDe(spot).then((lista) => {
    const g = $('#galeria');
    if (!g) return;
    g.innerHTML = lista.length
      ? lista.map((p, i) => `<button type="button" class="galeria-foto" data-foto="${i}"><img src="${esc(miniatura(p.thumb, 330))}" alt="${esc(p.title || spot.name)}" loading="lazy"><span>${esc(p.title || '')}</span></button>`).join('') + '<p class="galeria-nota">Fotos de Wikimedia Commons (licencias abiertas). Toca una para verla en grande.</p>'
      : '<p class="muted">Aún no hay fotos de este spot.</p>';
    g.querySelectorAll('[data-foto]').forEach((b) => b.addEventListener('click', () => abrirVisor(lista, +b.dataset.foto)));
  });
  if (f) {
    $('#longrange').innerHTML = longRange(f);
    assistant().then((ai) => { const el = $('#spot-report'); if (el && ai) el.innerHTML = reportBox(ai, [spot], ai.spotReport(f)); })
      .catch(() => { $('#spot-report')?.remove(); });
  } else $('#spot-report')?.remove();

  const camEl = $('#cam');
  const showCam = () => {
    $('#clip-info').hidden = true;
    $('#record-status').textContent = '';
    $('#live-cam').hidden = true;
    view.querySelectorAll('[data-clip]').forEach((b) => b.classList.remove('on'));
    pararVigia();
    const cam = cams[state.camIdx];
    const enDirecto = () => cam?.embedType === 'hls' && estadoStream(cam).ok;
    // Grabar el directo clásico necesita `captureStream`, que Safari de iOS no
    // tiene; la vigía no, porque codifica con WebCodecs. Por eso se(hidden)por
    // separado: en un iPhone sin `captureStream` sigue habiendo botón de vigía.
    $('#record-clip').hidden = !enDirecto()
      || !HTMLVideoElement.prototype.captureStream || !window.MediaRecorder;
    $('#vigia-ola').hidden = !enDirecto();
    const nota = $('#vigia-note');
    if (cam?.resolver === 'ipcamlive' && !estadoStream(cam).ok) {
      nota.hidden = false;
      nota.textContent = `${esc(estadoStream(cam).motivo)} El reproductor del club sigue disponible.`;
    } else nota.hidden = true;
    playCam(camEl, cam);
    const extBtn = $('#cam-ext-btn');
    if (extBtn) extBtn.remove();
    if (cam?.embedType === 'jpg' && cam.pageUrl) {
      view.querySelector('.cam-actions')?.insertAdjacentHTML('beforeend',
        `<a id="cam-ext-btn" class="chip" href="${esc(cam.pageUrl)}" target="_blank" rel="noopener">Ver emisión oficial</a>`);
    }
    $('#cam-source').innerHTML = cam
      ? `${esc(cam.name)}${cam.credit ? ` · Imagen: <a href="${esc(cam.pageUrl)}" target="_blank" rel="noopener">${esc(cam.credit)}</a>` : ''}${cam.distanceKm ? ` · a ${cam.distanceKm} km del pico` : ''}`
      : '';
  };
  showCam();
  bindClips(spot, camEl, showCam);
  bindVigia(spot, camEl);

  // La vigía se para sola al cambiar de cámara o de spot, para no dejar grabbing
  // en segundo plano ni dejar el vídeo bloqueado por el `captureStream`.
  function pararVigia() {
    if (relojVigia) { clearInterval(relojVigia); relojVigia = null; }
    vigiaActual?.parar();
    vigiaActual = null;
    const b = document.getElementById('vigia-ola');
    if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Vigilar la ola'; }
    const g = document.getElementById('save-ola');
    if (g) g.hidden = true;
  }

  function bindVigia(spotActual, contEl) {
    const btn = $('#vigia-ola');
    if (!btn) return;
    const status = $('#record-status');
    const nota = $('#vigia-note');
    const guardar = $('#save-ola');
    btn.addEventListener('click', async () => {
      if (vigiaActual) { pararVigia(); status.textContent = 'Vigía parada.'; return; }
      const cam = camsForSpot(spotActual)[state.camIdx];
      if (!estadoStream(cam).ok) {
        status.textContent = estadoStream(cam).motivo;
        return;
      }
      status.textContent = 'Preparando la grabación…';
      const vigia = iniciarVigiaOla(contEl, cam, {
        onOla: (clip) => {
          status.textContent = `Ola guardada: ${clip.deteccion.motivos}`;
          if (guardar.dataset.url) URL.revokeObjectURL(guardar.dataset.url);
          const url = URL.createObjectURL(clip.blob);
          guardar.dataset.url = url;
          guardar.href = url;
          guardar.download = `MeteoSurf_${spotActual.id}_ola_${clip.tMs}.${clip.extension}`;
          guardar.hidden = false;
          if (nota) {
            nota.hidden = false;
            const ia = clip.deteccion.evidenciaIA;
            nota.textContent = `Clip de ${clip.segundos} s, con ${clip.segundosPrevio ?? 0} s grabados antes de la detección ` +
              `(${clip.contenedorUnico ? 'un solo archivo' : 'fragmentos'}, ${Math.round((clip.bytes || 0) / 1024)} kB). ` +
              (ia ? `El modelo reconoce persona (${ia.persona} %) y tabla (${ia.tabla} %).` : 'Sin confirmación del modelo.');
          }
        },
        onError: (motivo) => { status.textContent = `No se pudo grabar: ${motivo}`; },
      });
      if (vigia.motivo) {
        status.textContent = vigia.motivo;
        return;
      }
      const listo = await vigia.preparar();
      if (!listo) {
        status.textContent = vigia.motivo || 'No se pudo preparar la grabación.';
        return;
      }
      vigiaActual = vigia;
      vigias.set(contEl, vigia);
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = 'Parar la vigía';
      nota.hidden = false;
      nota.textContent = (vigia.aviso ? `${vigia.aviso} ` : '')
        + 'Mirando la rompiente. Los clips solo se guardan en este dispositivo, en cuanto el detector ve a alguien cogiendo una ola.';
      relojVigia = setInterval(() => {
        if (!vigiaActual) { clearInterval(relojVigia); relojVigia = null; return; }
        const e = vigiaActual.estado();
        const ia = e.evidenciaIA ? ` · modelo ve persona ${e.evidenciaIA.persona} % y tabla ${e.evidenciaIA.tabla} %` : '';
        status.textContent = `Vigía activa (${e.modo}) · ${Math.round(e.segundos || 0)} s de búfer · ${e.eventos} clip(s)${ia}`;
      }, 1000);
    });
  }

  view.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => {
    state.camIdx = +b.dataset.cam;
    view.querySelectorAll('[data-cam]').forEach((x) => x.classList.toggle('on', x === b));
    showCam();
  }));
  view.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
    state.dayIdx = +b.dataset.day;
    view.querySelectorAll('[data-day]').forEach((x) => x.classList.toggle('on', x === b));
    drawDay(spot, f);
  }));
  const spotLayout = $('.spot-layout');
  if (spotLayout) {
    let touchStart = null;
    const isScrollableTarget = (target) => target.closest('a, button, input, select, textarea, .days, .chart-wrap, .ftable-wrap');
    spotLayout.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || isScrollableTarget(e.target)) { touchStart = null; return; }
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    spotLayout.addEventListener('touchend', (e) => {
      if (!touchStart || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStart.x;
      const dy = e.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      const spots = favoriteSpots();
      const current = spots.findIndex((s) => s.id === id);
      if (current < 0 || spots.length < 2) return;
      const next = spots[(current + (dx < 0 ? 1 : -1) + spots.length) % spots.length];
      location.hash = `#/spot/${encodeURIComponent(next.id)}`;
    }, { passive: true });
  }
  bindFavs();
  if (f) drawDay(spot, f);
  irTab(state.tab || 'ahora');
}

// ---------- Ficha v3 del spot ----------
function spotDaySummary(f, dayIdx, selIdx) {
  const day = f?.days?.[dayIdx];
  if (!day) return 'Sin datos para este día.';
  const hours = Array.isArray(day.hours) ? day.hours : [];
  const pool = hours.filter((x) => x && x.rating != null && !isNaN(x.rating));
  let best = day.best || null;
  if (!best && pool.length) best = pool.reduce((a, b) => ((b.surf?.mid ?? 0) > (a.surf?.mid ?? 0) ? b : a));
  const sel = hours[selIdx] || best || null;

  let winTxt = 'Sin dato';
  if (pool.length) {
    const daylight = pool.filter((x) => x.hour >= 7 && x.hour <= 20);
    const dp = daylight.length ? daylight : pool;
    const maxR = Math.max(...dp.map((x) => x.rating));
    const firstBest = dp.find((x) => x.rating === maxR);
    let idx = dp.indexOf(firstBest);
    let first = idx, last = idx;
    while (first > 0 && dp[first - 1].rating === maxR) first--;
    while (last < dp.length - 1 && dp[last + 1].rating === maxR) last++;
    winTxt = `${String(dp[first].hour).padStart(2, '0')}:00–${String(dp[last].hour + 1).padStart(2, '0')}:00`;
  }
  const peakHour = best && best.hour != null ? `${String(best.hour).padStart(2, '0')}:00` : 'Sin dato';
  const peakTxt = best ? `${ratingLabel(best.rating)} (${v3Rng(best.surf)})` : 'Sin dato';
  const wN = sel?.windSpeed != null && !isNaN(sel.windSpeed) ? Math.round(sel.windSpeed) : null;
  const windTxt = wN == null ? 'Sin dato' : `${wN} km/h${sel.wind?.label ? ` ${sel.wind.label.toLowerCase()}` : ''}`;
  const tideTxt = sel?.tide != null && !isNaN(sel.tide) ? `${sel.tide >= 0 ? '+' : ''}${sel.tide.toFixed(2).replace('.', ',')} m` : 'Sin dato';
  const sst = sel?.sst ?? best?.sst;
  const aguaTxt = sst != null && !isNaN(sst) ? `${Math.round(sst)} °C` : 'Sin dato';
  const traje = sst != null && !isNaN(sst) ? wetsuit(sst) : '';
  return `<b>Resumen del día.</b> Pico a las ${peakHour}: ${esc(peakTxt)}. Mejor ventana ${winTxt}, viento ${esc(windTxt)}. Marea ${esc(tideTxt)}; agua ${esc(aguaTxt)}${traje ? ` · ${esc(traje)}` : ''}.`;
}

function spotTideBlock(day, dayIdx) {
  const ex = tideExtremes(Array.isArray(day?.hours) ? day.hours : []);
  if (!ex.length) return '<span class="v3-eyebrow">MAREA</span><strong>Sin dato de marea</strong>';
  const items = ex.slice(0, 4).map((e) => {
    const hora = e.hour != null ? `${String(e.hour).padStart(2, '0')}:00` : 'Sin hora';
    const nivel = e.tide != null && !isNaN(e.tide) ? `${e.tide >= 0 ? '+' : ''}${e.tide.toFixed(2).replace('.', ',')} m` : 'Sin dato';
    return `<span><b>${e.type === 'high' ? 'Pleamar' : 'Bajamar'}</b> ${hora} · ${nivel}</span>`;
  }).join('');
  return `<span class="v3-eyebrow">MAREA · ${esc(day?.date ? dayName(day.date, dayIdx) : 'Hoy')}</span><div class="v3-tide-list">${items}</div>`;
}

function renderSpot(id) {
  const spot = SPOTS.find((s) => s.id === id);
  if (!spot) { location.hash = '#/prevision'; return; }
  if (state.spotId !== id) { state.dayIdx = 0; state.camIdx = 0; state.spotId = id; state.tab = 'ahora'; state.rewindMonth = null; state.rewindDay = null; state.rewindCalendarOpen = null; state.rewindStripOpen = false; }
  renderQuickSpots();
  document.title = `${spot.name} · MeteoSurf_Cs`;
  const f = state.fc?.spots[id];
  if (f?.days?.length && state.dayIdx >= f.days.length) state.dayIdx = 0;
  const cams = camsForSpot(spot);
  const ni = f?.hours?.length ? nowIndex(f.hours) : -1;
  const h = ni >= 0 ? f?.hours?.[ni] : null;
  let bestDayIdx = 0;
  if (f?.days?.length) {
    let maxR = -1;
    f.days.forEach((d, i) => { if (d.rating != null && d.rating > maxR) { maxR = d.rating; bestDayIdx = i; } });
  }
  const isSwellOpt = h && h.swells?.[0] && (() => {
    const a = norm360(spot.swellWindow[0]), b = norm360(spot.swellWindow[1]), d = norm360(h.swells[0].dir);
    return a <= b ? (d >= a && d <= b) : (d >= a || d <= b);
  })();
  const isWindOpt = h && (h.wind?.key === 'offshore' || h.wind?.key === 'crossoff');

  let selIdx = 0;
  const day0 = f?.days?.[state.dayIdx];
  if (day0?.hours?.length) {
    if (f.days[0]?.date === day0.date && h?.hour != null) {
      const k = day0.hours.findIndex((x) => x.hour === h.hour);
      if (k >= 0) selIdx = k;
    } else {
      const b = day0.hours.findIndex((x) => x === day0.best || (day0.best && x.hour === day0.best.hour));
      if (b >= 0) selIdx = b;
    }
  }
  const dia = f?.days?.[state.dayIdx] || null;
  const heroFoto = spot.photo?.thumb ? miniatura(spot.photo.thumb, 900) : '';
  const heroHours = f?.hours || [];
  const heroIdx = heroHours.length ? nowIndex(heroHours) : -1;
  const nowData = { h, windType: WIND_SHORT[h?.wind?.key] || h?.wind?.txt || '', windDir: h?.windDirTxt || '' };

  view.innerHTML = `
    <div class="v3-ficha">
    <a class="back" href="#/prevision">${ICON.back} Costa de Castellón</a>
    <section class="v3-hero v3-spot-hero ${h ? ratingCls(h.rating) : 'r-na'}"${heroFoto ? ` style="background-image:url('${esc(heroFoto)}')"` : ''}>
      <div class="inner">
        <nav class="v3-crumbs" aria-label="Migas"><a href="#/prevision">Castellón</a><span>›</span><span>${esc(spot.zoneName)}</span><span>›</span><span>${esc(spot.name)}</span></nav>
        <div class="hero-now-title-row">
          <h1 class="v3-title">${esc(spot.name)}</h1>
          ${v3Badge(h ? h.rating : null)}
        </div>
        <div class="v3-hero-actions">
          <button class="v3-btn fav-btn ${favs.has(id) ? 'on' : ''}" data-fav="${esc(id)}" aria-label="Favorito" aria-pressed="${favs.has(id)}">${ICON.star} Favorito</button>
          <a class="v3-btn" href="https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}" target="_blank" rel="noopener">${ICON.car} Cómo llegar</a>
          <button class="v3-btn" type="button" id="share-spot">Compartir</button>
        </div>
      </div>
      ${v3StatsBlock(heroStatsItems(nowData, heroHours, heroIdx))}
    </section>
    <nav class="subnav tabs v3-spot-tabs" role="tablist" aria-label="Secciones del spot">
      <button role="tab" data-tab="ahora">Ahora</button><button role="tab" data-tab="horas">Horas</button><button role="tab" data-tab="dias">16 días</button><button role="tab" data-tab="fotos">Fotos</button><button role="tab" data-tab="spot">Spot</button>
    </nav>
    <div class="spot-layout">
      <div class="a-now" id="s-ahora" data-panel="ahora">
        ${f ? `
        <div class="v3-ficha-forecast">
          <div id="spot-daytabs">${v3DayTabs(f.days, state.dayIdx)}</div>
          <div class="v3-card v3-bars-card">
            <div class="v3-section-head"><h2>Previsión del día</h2><span class="faint" id="spot-day-label"></span></div>
            <div id="spot-bars"></div>
            <div id="spot-drivers"></div>
          </div>
          <p class="v3-summary" id="spot-summary"></p>
          <div class="v3-card v3-tide-block" data-ergo="marea" id="spot-tide"></div>
          <details class="v3-details"><summary>Observaciones reales cercanas</summary><div data-realtime-spot="${esc(id)}">${realtimeCard(spot)}</div></details>
          <details class="v3-details"><summary>Más datos de ahora</summary>${h ? nowPanel(spot, f, h) + humanSummary(spot, h) : loadingBlock()}</details>
        </div>` : loadingBlock()}
      </div>
      <div class="a-cam" data-panel="ahora">
        <div class="cam" id="cam"></div>
        ${cams.length > 1 ? `<div class="cam-switch">${cams.map((c, i) => `<button data-cam="${i}" class="${i === state.camIdx ? 'on' : ''}">${ICON.cam} ${esc(c.short || c.name)}</button>`).join('')}</div>` : ''}
        <div class="cam-source" id="cam-source"></div>
        <div class="cam-actions"><button id="record-clip" hidden>Grabar clip</button><button id="vigia-ola" hidden aria-pressed="false">Vigilar la ola</button><button id="live-cam" hidden>Volver al directo</button></div>
        <section class="v3-rewind" data-ergo="rewind">
          <div class="v3-section-head"><h3>Rewind</h3><button id="rewind-toggle" class="v3-chip" type="button" aria-expanded="${state.rewindStripOpen}" aria-controls="rewind-strip">Ver clips</button></div>
          ${renderRewinds(spot)}
        </section>
        <div id="clip-info" class="clip-info" hidden></div><p id="record-status" class="record-status" role="status"></p><a id="save-clip" class="save-clip" hidden>Guardar clip</a>
        <p id="vigia-note" class="vigia-note" hidden></p><a id="save-ola" class="save-clip" hidden>Guardar clip de la ola</a>
      </div>
      <div class="a-fc" data-panel="horas">
        ${f ? `
        <div class="section-title" id="s-prevision">Previsión por horas</div>
        <div class="days v3-days">${f.days.map((d, i) => `<button class="day ${i === state.dayIdx ? 'on' : ''} ${goodDay(d) ? `good-day ${ratingCls(d.rating)}` : ''}" data-day="${i}">
          ${i === bestDayIdx ? '<span class="day-badge-watch">MEJOR</span>' : ''}
          <div class="dn">${dayName(d.date, i)}</div><div class="dd">${dayShort(d.date)}</div>
          ${goodDay(d) ? `<span class="good-day-label">${goodLabel(d.rating)}</span>` : ''}<div class="dh num">${range({ min: d.surfMin, max: d.surfMax })}<small> m</small></div><span class="rating-pill ${ratingCls(d.rating)}">${ratingLabel(d.rating)}</span>
          <div class="rating-bar ${ratingCls(d.rating)}"></div></button>`).join('')}</div>
        <div class="card pad chart-wrap v3-card" style="margin-top:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
            <b id="chart-title"></b><span class="faint" style="font-size:12px">Altura en rompiente (m) · color = calidad · flechas = viento</span></div>
          <div id="chart"></div>
          <div id="forecast-rewind"></div>
        </div>
        <h3>Viento por horas · km/h</h3><div id="wind-chart"></div><h3>Marea · nivel del mar</h3><div class="tide" id="tide"></div>
        <details class="v3-details"><summary>Tabla horaria detallada</summary><div class="ftable-wrap hourly-table hourly-scroll spot-hours" id="ftable"></div></details>
` : loadingBlock()}
      </div>
      <div class="a-dias" data-panel="dias">
        ${f ? `<div class="section-title" id="s-tendencia">Tendencia · días 5 a 16<span class="spacer"></span><span class="faint" style="text-transform:none;letter-spacing:0;font-weight:600">fiabilidad decreciente</span></div>
        <div class="card" id="longrange"></div>` : loadingBlock()}
      </div>
      <div class="a-fotos" data-panel="fotos"><div id="galeria" class="galeria"><div class="skeleton" style="height:160px"></div></div></div>
      <div class="a-side" id="s-spot" data-panel="spot">
        <div class="section-title">Ficha del spot</div>
        <div class="v3-card v3-pad">
          <p style="margin:0 0 12px">${esc(spot.desc)}</p>
          ${v3FactsList(spot)}
          <div style="margin-top:12px;font-size:14px"><a href="https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lon}" target="_blank" rel="noopener">Cómo llegar en Google Maps</a></div>
        </div>
        ${renderSimilarConditions(spot, h)}
        ${renderSessionEvidence(spot, h)}
        <div id="spot-report" style="margin-top:12px"><div class="skeleton" style="height:56px"></div></div>
        <div class="section-title">Spots cercanos</div><div class="v3-carousel v3-nearby">${nearbySpots(spot)}</div>
        <div class="section-title">Preguntas frecuentes</div>
        ${v3FaqSpot(spot, f)}
        <details class="v3-details"><summary>Orientación y condiciones ideales</summary>
          <div class="card pad compass-card">
            ${compassSVG(spot, { swellDir: h?.swells?.[0]?.dir, windDir: h?.windDir })}
            <div class="legend">
              <div class="match-chips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                ${isSwellOpt ? '<span class="chip-match on">Mar dentro de ventana</span>' : '<span class="chip-match off">Mar fuera de ventana</span>'}
                ${isWindOpt ? '<span class="chip-match on">Viento terral</span>' : ''}
              </div>
              <div><i style="background:rgba(0,163,196,.6)"></i>Mar útil: ${compass(spot.swellWindow[0])} a ${compass(spot.swellWindow[1])} (${Math.round(norm360(spot.swellWindow[0]))}°–${Math.round(norm360(spot.swellWindow[1]))}°)</div>
              <div><i style="background:rgba(26,214,76,.6)"></i>Terral: ${compass(spot.facing + 135)} a ${compass(spot.facing + 225)}</div>
              <div><i style="background:#00d1ff;border-radius:50%"></i>Centro: punto de datos del oleaje (mar adentro)</div>
              <div><i style="background:#ffd23f;border-radius:50%"></i>Rompiente, mira al ${compass(spot.facing)}</div>
              <div><i style="background:#314ee6"></i>Mar de fondo ahora</div>
              <div><i style="background:#ff8a00"></i>Viento ahora</div>
            </div>
          </div>
        </details>
      </div>
    </div>
    ${footer()}
    </div>`;

  let spotSel = selIdx;
  const curDay = () => f?.days?.[state.dayIdx] || null;

  const bindSpotBars = () => {
    view.querySelectorAll('#spot-bars [data-bar]').forEach((b) => {
      b.addEventListener('click', () => { spotSel = +b.dataset.bar; paintSpotSelection(); });
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const hours = curDay()?.hours || [];
        spotSel = Math.max(0, Math.min(hours.length - 1, spotSel + (e.key === 'ArrowRight' ? 1 : -1)));
        paintSpotSelection();
        view.querySelector(`#spot-bars [data-bar="${spotSel}"]`)?.focus();
      });
    });
  };

  const paintSpotSelection = () => {
    const day = curDay();
    if (!day) return;
    const hours = Array.isArray(day.hours) ? day.hours : [];
    if (spotSel < 0 || spotSel >= hours.length) spotSel = 0;
    const barsEl = view.querySelector('#spot-bars');
    if (barsEl) barsEl.innerHTML = v3Bars24(hours, spotSel);
    const drv = view.querySelector('#spot-drivers');
    if (drv) drv.innerHTML = v3DriversGrid(hours[spotSel]);
    const label = view.querySelector('#spot-day-label');
    if (label) label.textContent = `${dayName(day.date, state.dayIdx)} ${dayShort(day.date)}`;
    const sum = view.querySelector('#spot-summary');
    if (sum) sum.innerHTML = spotDaySummary(f, state.dayIdx, spotSel);
    const tide = view.querySelector('#spot-tide');
    if (tide) tide.innerHTML = spotTideBlock(day, state.dayIdx);
    view.querySelectorAll('[data-day]').forEach((b) => {
      const on = +b.dataset.day === state.dayIdx;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', String(on));
    });
    bindSpotBars();
  };

  const setSpotDay = (i) => {
    state.dayIdx = i;
    const day = curDay();
    const hours = Array.isArray(day?.hours) ? day.hours : [];
    if (day && f?.days?.[0]?.date === day.date && h?.hour != null) {
      const k = hours.findIndex((x) => x.hour === h.hour);
      spotSel = k >= 0 ? k : 0;
    } else if (day) {
      const b = hours.findIndex((x) => x === day.best || (day.best && x.hour === day.best.hour));
      spotSel = b >= 0 ? b : 0;
    }
    paintSpotSelection();
    if (state.tab === 'horas' && f) drawDay(spot, f);
  };

  const irTab = (t) => {
    state.tab = t;
    view.querySelectorAll('[data-panel]').forEach((el) => el.classList.toggle('en-tab', el.dataset.panel === t));
    view.querySelectorAll('.tabs [data-tab]').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    const curF = f || state.fc?.spots[id];
    if (t === 'horas' && curF) drawDay(spot, curF);
    if (t !== 'ahora') { stopCam($('#cam')); pararVigia?.(); } else if (!$('#cam')?.dataset.cameraType) showCam();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const onForecastReady = () => {
    const curF = state.fc?.spots[id];
    if (curF && state.tab === 'horas') drawDay(spot, curF);
  };
  window.addEventListener('forecast:ready', onForecastReady, { once: true });
  view.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => irTab(b.dataset.tab)));
  view.querySelectorAll('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => irTab(b.dataset.gotoTab)));

  view.querySelector('#share-spot')?.addEventListener('click', async () => {
    const texto = `${spot.name} · ${h ? `${v3Rng(h.surf)}, ${ratingLabel(h.rating)}` : 'Sin datos'} · MeteoSurf_Cs`;
    const url = location.href;
    try {
      if (navigator.share) { await navigator.share({ title: `${spot.name} · MeteoSurf_Cs`, text: texto, url }); return; }
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(`${texto}\n${url}`); toast('Enlace copiado'); return; }
      toast('No se pudo compartir en este navegador.');
    } catch (e) {
      if (e?.name !== 'AbortError') toast('No se pudo compartir.');
    }
  });

  fotosDe(spot).then((lista) => {
    const g = $('#galeria');
    if (!g) return;
    g.innerHTML = lista.length
      ? lista.map((p, i) => `<button type="button" class="galeria-foto" data-foto="${i}"><img src="${esc(miniatura(p.thumb, 330))}" alt="${esc(p.title || spot.name)}" loading="lazy"><span>${esc(p.title || '')}</span></button>`).join('') + '<p class="galeria-nota">Fotos de Wikimedia Commons (licencias abiertas). Toca una para verla en grande.</p>'
      : '<p class="muted">Aún no hay fotos de este spot.</p>';
    g.querySelectorAll('[data-foto]').forEach((b) => b.addEventListener('click', () => abrirVisor(lista, +b.dataset.foto)));
  });
  if (f) {
    $('#longrange').innerHTML = longRange(f);
    assistant().then((ai) => { const el = $('#spot-report'); if (el && ai) el.innerHTML = reportBox(ai, [spot], ai.spotReport(f)); })
      .catch(() => { $('#spot-report')?.remove(); });
  } else $('#spot-report')?.remove();

  const camEl = $('#cam');
  const showCam = () => {
    $('#clip-info').hidden = true;
    $('#record-status').textContent = '';
    $('#live-cam').hidden = true;
    view.querySelectorAll('[data-clip]').forEach((b) => b.classList.remove('on'));
    pararVigia();
    const cam = cams[state.camIdx];
    const enDirecto = () => cam?.embedType === 'hls' && estadoStream(cam).ok;
    $('#record-clip').hidden = !enDirecto() || !HTMLVideoElement.prototype.captureStream || !window.MediaRecorder;
    $('#vigia-ola').hidden = !enDirecto();
    const nota = $('#vigia-note');
    if (cam?.resolver === 'ipcamlive' && !estadoStream(cam).ok) {
      nota.hidden = false;
      nota.textContent = `${esc(estadoStream(cam).motivo)} El reproductor del club sigue disponible.`;
    } else nota.hidden = true;
    playCam(camEl, cam);
    const extBtn = $('#cam-ext-btn');
    if (extBtn) extBtn.remove();
    if (cam?.embedType === 'jpg' && cam.pageUrl) {
      view.querySelector('.cam-actions')?.insertAdjacentHTML('beforeend',
        `<a id="cam-ext-btn" class="chip" href="${esc(cam.pageUrl)}" target="_blank" rel="noopener">Ver emisión oficial</a>`);
    }
    $('#cam-source').innerHTML = cam
      ? `${esc(cam.name)}${cam.credit ? ` · Imagen: <a href="${esc(cam.pageUrl)}" target="_blank" rel="noopener">${esc(cam.credit)}</a>` : ''}${cam.distanceKm ? ` · a ${cam.distanceKm} km del pico` : ''}`
      : '';
  };
  showCam();
  bindClips(spot, camEl, showCam);
  bindVigia(spot, camEl);

  function pararVigia() {
    if (relojVigia) { clearInterval(relojVigia); relojVigia = null; }
    vigiaActual?.parar();
    vigiaActual = null;
    const b = document.getElementById('vigia-ola');
    if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Vigilar la ola'; }
    const g = document.getElementById('save-ola');
    if (g) g.hidden = true;
  }

  function bindVigia(spotActual, contEl) {
    const btn = $('#vigia-ola');
    if (!btn) return;
    const status = $('#record-status');
    const nota = $('#vigia-note');
    const guardar = $('#save-ola');
    btn.addEventListener('click', async () => {
      if (vigiaActual) { pararVigia(); status.textContent = 'Vigía parada.'; return; }
      const cam = camsForSpot(spotActual)[state.camIdx];
      if (!estadoStream(cam).ok) { status.textContent = estadoStream(cam).motivo; return; }
      status.textContent = 'Preparando la grabación…';
      const vigia = iniciarVigiaOla(contEl, cam, {
        onOla: (clip) => {
          status.textContent = `Ola guardada: ${clip.deteccion.motivos}`;
          if (guardar.dataset.url) URL.revokeObjectURL(guardar.dataset.url);
          const url = URL.createObjectURL(clip.blob);
          guardar.dataset.url = url;
          guardar.href = url;
          guardar.download = `MeteoSurf_${spotActual.id}_ola_${clip.tMs}.${clip.extension}`;
          guardar.hidden = false;
          if (nota) {
            nota.hidden = false;
            const ia = clip.deteccion.evidenciaIA;
            nota.textContent = `Clip de ${clip.segundos} s, con ${clip.segundosPrevio ?? 0} s grabados antes de la detección ` +
              `(${clip.contenedorUnico ? 'un solo archivo' : 'fragmentos'}, ${Math.round((clip.bytes || 0) / 1024)} kB). ` +
              (ia ? `El modelo reconoce persona (${ia.persona} %) y tabla (${ia.tabla} %).` : 'Sin confirmación del modelo.');
          }
        },
        onError: (motivo) => { status.textContent = `No se pudo grabar: ${motivo}`; },
      });
      if (vigia.motivo) { status.textContent = vigia.motivo; return; }
      const listo = await vigia.preparar();
      if (!listo) { status.textContent = vigia.motivo || 'No se pudo preparar la grabación.'; return; }
      vigiaActual = vigia;
      vigias.set(contEl, vigia);
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = 'Parar la vigía';
      nota.hidden = false;
      nota.textContent = (vigia.aviso ? `${vigia.aviso} ` : '')
        + 'Mirando la rompiente. Los clips solo se guardan en este dispositivo, en cuanto el detector ve a alguien cogiendo una ola.';
      relojVigia = setInterval(() => {
        if (!vigiaActual) { clearInterval(relojVigia); relojVigia = null; return; }
        const e = vigiaActual.estado();
        const ia = e.evidenciaIA ? ` · modelo ve persona ${e.evidenciaIA.persona} % y tabla ${e.evidenciaIA.tabla} %` : '';
        status.textContent = `Vigía activa (${e.modo}) · ${Math.round(e.segundos || 0)} s de búfer · ${e.eventos} clip(s)${ia}`;
      }, 1000);
    });
  }

  view.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => {
    state.camIdx = +b.dataset.cam;
    view.querySelectorAll('[data-cam]').forEach((x) => x.classList.toggle('on', x === b));
    showCam();
  }));

  view.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => setSpotDay(+b.dataset.day)));

  const spotLayout = $('.spot-layout');
  if (spotLayout) {
    let touchStart = null;
    const isScrollableTarget = (target) => target.closest('a, button, input, select, textarea, .days, .chart-wrap, .ftable-wrap, .v3-carousel, .v3-daytabs, .v3-bars');
    spotLayout.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || isScrollableTarget(e.target)) { touchStart = null; return; }
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    spotLayout.addEventListener('touchend', (e) => {
      if (!touchStart || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStart.x;
      const dy = e.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      const spots = favoriteSpots();
      const current = spots.findIndex((s) => s.id === id);
      if (current < 0 || spots.length < 2) return;
      const next = spots[(current + (dx < 0 ? 1 : -1) + spots.length) % spots.length];
      location.hash = `#/spot/${encodeURIComponent(next.id)}`;
    }, { passive: true });
  }

  paintSpotSelection();
  bindFavs();
  if (f) drawDay(spot, f);
  irTab(state.tab || 'ahora');
}

function loadingBlock() { return '<div class="banner">La previsión todavía no está disponible. Puedes consultar las cámaras y los clips guardados.</div>'; }

function nowPanel(spot, f, h) {
  const today = f.days[0];
  const ex = tideExtremes(f.hours.slice(Math.max(0, nowIndex(f.hours) - 1), nowIndex(f.hours) + 26));
  const next = ex[0];
  return `<div class="now">
    <div><div class="k">Surf · ${h.hour}:00</div><div class="hero-wave num">${range(h.surf)}<small> m</small></div><div class="d">${surfWords(h.surf.mid)}</div>${h.nowcastRatio ? `<div class="d" style="color:var(--brand);font-weight:600;margin-top:4px">Ajustado con boya (x${h.nowcastRatio.toFixed(1)})</div>` : ''}</div>
    <div><div class="k">Viento</div><div class="v-sec num">${kmh(h.windSpeed)}</div><div class="d">${compass(h.windDir)} · ${h.wind.label}</div><div class="d">Rachas ${kmh(h.windGust)}</div></div>
    <div class="wide"><div class="k">Mar de fondo</div>
      ${h.swells.slice(0, 3).map((s, i) => `<div class="swell-line num"><span class="dot s${i + 1}"></span>${m(s.h)} m · ${s.t ? s.t.toFixed(0) : '–'} s · ${compass(s.dir)} ${Math.round(s.dir)}° ${dirArrow(s.dir)} <span class="faint" style="font-weight:500">${s.kind}</span></div>`).join('') || '<div class="muted">Sin mar de fondo</div>'}
    </div>
    <div><div class="k">Marea</div><div class="v-sec num">${h.tide != null ? (h.tide >= 0 ? '+' : '') + h.tide.toFixed(2) : '–'}<small> m</small></div>
      <div class="d">${next ? `${next.type === 'high' ? 'Pleamar' : 'Bajamar'} a las ${next.hour}:00` : ''}</div></div>
    <div><div class="k">Agua</div><div class="v-sec num">${h.sst != null ? Math.round(h.sst) : '–'}<small> °C</small></div>
      <div class="d">${wetsuit(h.sst)}</div></div>
    <div><div class="k">Tiempo</div><div class="v-sec num">${h.temp != null ? Math.round(h.temp) : '–'}<small> °C</small></div>
      <div class="d">Sol ${today.sunrise ?? '–'} – ${today.sunset ?? '–'}</div></div>
  </div>`;
}
function surfWords(h) {
  if (h == null || !Number.isFinite(h)) return 'Sin datos de altura';
  if (h < 0.2) return 'Plato';
  if (h < 0.4) return 'Tobillo a rodilla';
  if (h < 0.6) return 'Rodilla a muslo';
  if (h < 0.8) return 'Muslo a cintura';
  if (h < 1.1) return 'Cintura a pecho';
  if (h < 1.4) return 'Pecho a cabeza';
  if (h < 2) return 'Por encima de la cabeza';
  return 'Doble altura de cabeza';
}
function wetsuit(t) {
  if (t == null) return '';
  if (t >= 24) return 'Bañador o licra';
  if (t >= 21) return 'Neopreno corto de 2 mm';
  if (t >= 18) return 'Neopreno 3/2 mm';
  if (t >= 15) return 'Neopreno 4/3 mm';
  return 'Neopreno 5/4 mm y escarpines';
}

function humanSummary(spot, h) {
  if (!h) return '';
  const r = h.rating ?? 0;
  const windKey = h.wind?.key ?? '';
  let icon = ICON.wave;
  let tag = 'Resumen para todos los públicos';
  let text = '';

  if (r >= 4) {
    icon = ICON.wave;
    tag = 'Sesión épica · Muy buenas condiciones';
    text = `Oleaje consistente de ${range(h.surf)} m con viento favorable (${h.wind?.label || 'limpio'}). Condiciones ideales para surfistas de nivel intermedio y avanzado.`;
  } else if (r >= 2) {
    if (windKey === 'offshore' || windKey === 'crossoff' || windKey === 'glassy') {
      icon = ICON.wave;
      tag = 'Olas limpias y manejables';
      text = `Olas suaves de ${range(h.surf)} m con mar ordenado. Muy disfrutable con tabla evolutiva, tablón (longboard) o twin-fin.`;
    } else {
      icon = ICON.wave;
      tag = 'Mar chopi · revuelto';
      text = `Viento de mar (${h.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) + ' km/h' : ''}) levantando ola revuelta de ${range(h.surf)} m. Mejor con tablas con buen volumen o para pillar espumas.`;
    }
  } else {
    if (h.surf?.mid < 0.25) {
      icon = ICON.wave;
      tag = 'Mar plato';
      text = 'Apenas hay oleaje surfeable en rompiente. Excelente para natación, paddle surf (SUP), kayak o bautismos en la orilla.';
    } else {
      icon = ICON.wind;
      tag = 'Condiciones duras o cruzadas';
      text = `Oleaje de ${range(h.surf)} m desordenado por viento lateral/onshore. Recomendado esperar a la mejor franja horaria o buscar abrigo en espigón.`;
    }
  }

  return `<div class="human-summary-card">
    <div class="hs-tag"><span class="hs-icon" aria-hidden="true">${icon}</span> <span>${tag}</span></div>
    <div>${text}</div>
  </div>`;
}

function miniHoursStrip(f, h) {
  if (!f?.hours?.length) return '';
  const ni = nowIndex(f.hours);
  const upcoming = f.hours.slice(ni, ni + 6);
  if (upcoming.length < 2) return '';

  return `<div class="mini-hours-card spot-hours">
    <div class="mini-hours-head">
      <span class="mini-hours-title">Próximas horas hoy</span>
      <button class="mini-hours-btn" type="button" data-goto-tab="horas">Ver 24h detalladas →</button>
    </div>
    <div class="mini-hours-grid">
      ${upcoming.map((uh) => `
        <div class="mini-hour-item">
          <span class="mini-hour-time">${uh.hour}:00</span>
          <span class="mini-hour-wave">${range(uh.surf)}<small>m</small></span>
          <span class="rating-pill ${ratingCls(uh.rating)}" style="font-size:10px;padding:1px 5px">${ratingLabel(uh.rating)}</span>
          <span class="mini-hour-wind" title="${uh.wind?.label || ''}">${dirArrow(uh.windDir || 0)} ${uh.windSpeed != null && !isNaN(uh.windSpeed) ? Math.round(uh.windSpeed) : ''}</span>
        </div>
      `).join('')}
    </div>
  </div>`;
}

// Gráfica de barras del día + tabla + marea
function drawDay(spot, f) {
  const day = f?.days?.[state.dayIdx];
  if (!day) return;
  $('#chart-title').textContent = `${dayName(day.date, state.dayIdx)} ${dayShort(day.date)} · ${ratingLabel(day.rating)}`;
  $('#chart').innerHTML = barChart($('#chart').clientWidth || 640, day.hours, f.days[0].date === day.date ? nowIndex(f.hours) % 24 : -1, day);
  $('#wind-chart').innerHTML = windChart(day);
  $('#ftable').innerHTML = hourlyTable(f, state.dayIdx);
  const tideEl = $('#tide');
  if (tideEl) tideEl.innerHTML = tideChart(day);
  const rewindEl = $('#forecast-rewind');
  if (rewindEl) {
    rewindEl.innerHTML = renderForecastRewind(spot, day);
    rewindEl.querySelectorAll('[data-forecast-clip]').forEach((b) => b.addEventListener('click', () => {
      const clip = (state.rewinds?.rewinds || []).find((c) => c.id === b.dataset.forecastClip);
      if (!clip) return;
      playClip($('#cam'), clip);
      state.tab = 'ahora';
      view.querySelectorAll('[data-panel]').forEach((el) => el.classList.toggle('en-tab', el.dataset.panel === 'ahora'));
      view.querySelectorAll('.tabs [data-tab]').forEach((tab) => tab.classList.toggle('on', tab.dataset.tab === 'ahora'));
      $('#live-cam').hidden = false;
      const info = $('#clip-info'), p = clip.prevision || {};
      info.hidden = false;
      info.innerHTML = `<b>Rewind histórico similar</b><p>${m(p.altura)} m · ${rnd(p.periodo)} s · viento ${kmh(p.viento)} ${esc(p.vientoDireccionTxt || '')}</p><a href="${esc(clip.url)}" target="_blank" rel="noopener" download>Descargar vídeo</a>`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  }
  // Centrar la columna de la hora actual sin mover la página
  const wrap = $('#ftable'), nowCell = wrap.querySelector('.nowc');
  wrap.scrollLeft = nowCell ? Math.max(0, nowCell.offsetLeft - 120) : 0;
  
  // Scrubbing táctil en la gráfica
  const svg = $('#chart').querySelector('svg');
  if (svg) {
    const tip = document.createElement('div');
    tip.className = 'chart-tip hidden';
    svg.parentNode.style.position = 'relative';
    svg.parentNode.appendChild(tip);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'chart-scrubber hidden');
    line.setAttribute('y1', 0);
    line.setAttribute('y2', svg.getAttribute('viewBox').split(' ')[3]);
    svg.appendChild(line);
    
    const w = parseFloat(svg.getAttribute('viewBox').split(' ')[2]);
    const padL = 28, padR = 4;
    const bw = (w - padL - padR) / day.hours.length;
    
    const onMove = (e) => {
      const rect = svg.getBoundingClientRect();
      let x = e.clientX || (e.touches && e.touches[0].clientX);
      if (x === undefined) return;
      x -= rect.left;
      let i = Math.floor((x - padL) / bw);
      if (i < 0) i = 0;
      if (i >= day.hours.length) i = day.hours.length - 1;
      const h = day.hours[i];
      line.setAttribute('x1', padL + i * bw + bw / 2);
      line.setAttribute('x2', padL + i * bw + bw / 2);
      line.classList.remove('hidden');
      tip.innerHTML = `<b>${h.hour}:00</b><br>${range(h.surf)} m · ${h.swells[0]?.t ? Math.round(h.swells[0].t)+'s' : '–'} · ${kmh(h.windSpeed)} · ${h.tide != null ? h.tide.toFixed(2)+' m' : '–'}${h.nowcastRatio ? `<br><span style="color:var(--brand);font-weight:600">Ajustado con boya (x${h.nowcastRatio.toFixed(1)})</span>` : ''}`;
      tip.classList.remove('hidden');
      tip.style.left = Math.max(70, Math.min(w - 70, padL + i * bw + bw / 2)) + 'px';
    };
    svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture(e.pointerId); onMove(e); });
    svg.addEventListener('pointermove', (e) => { if (svg.hasPointerCapture(e.pointerId)) onMove(e); });
    const hide = () => { line.classList.add('hidden'); tip.classList.add('hidden'); };
    svg.addEventListener('pointerup', (e) => { if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId); setTimeout(hide, 1800); });
    svg.addEventListener('pointercancel', hide);
  }
}

function barChart(W, hours, nowH, day) {
  const H = W < 500 ? 200 : 220, pad = { l: 28, r: 4, t: 10, b: 44 };
  const maxV = Math.max(1, ...hours.map((h) => h.surf.max)) * 1.1;
  const bw = (W - pad.l - pad.r) / hours.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / maxV);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" style="height:${H}px; touch-action: pan-y;" role="img" aria-label="Altura por horas">`;
  // Noche sombreada
  const [sr, ss] = [day.sunrise, day.sunset].map((t) => (t ? +t.slice(0, 2) + +t.slice(3) / 60 : null));
  if (sr != null) {
    s += `<rect x="${pad.l}" y="${pad.t}" width="${sr * bw}" height="${H - pad.t - pad.b}" fill="var(--surface-2)"/>`;
    s += `<rect x="${pad.l + ss * bw}" y="${pad.t}" width="${(24 - ss) * bw}" height="${H - pad.t - pad.b}" fill="var(--surface-2)"/>`;
  }
  for (let v = 0; v <= maxV; v += maxV > 2.5 ? 1 : 0.5) {
    s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/>`;
    s += `<text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--text-3)">${v.toFixed(1)}</text>`;
  }
  // Marea
  const tidePts = hours.filter(h => h.tide != null);
  if (tidePts.length) {
    const minT = Math.min(...tidePts.map(h => h.tide)), maxT = Math.max(...tidePts.map(h => h.tide));
    // Marea en la franja inferior (30 % de alto) para no competir con las barras
    const band = (H - pad.t - pad.b) * 0.3, base = H - pad.b - 4;
    const ty = (v) => base - band * ((v - minT) / (maxT - minT || 1));
    const path = tidePts.map((h, i) => `${i ? 'L' : 'M'}${pad.l + i * bw + bw/2} ${ty(h.tide)}`).join(' ');
    s += `<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="1.5" opacity="0.6"/>`;
  }
  s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${H - 28}" y2="${H - 28}" stroke="var(--line)"/>`;
  hours.forEach((h, i) => {
    const x = pad.l + i * bw + 1.5, w = bw - 3;
    const color = RATINGS[h.rating]?.color ?? 'var(--r-flat)';
    s += `<rect x="${x}" y="${y(h.surf.max)}" width="${w}" height="${Math.max(1, y(0) - y(h.surf.max))}" rx="2" fill="${color}" opacity=".35"/>`;
    s += `<rect x="${x}" y="${y(h.surf.min)}" width="${w}" height="${Math.max(1, y(0) - y(h.surf.min))}" rx="2" fill="${color}"/>`;
    if (i === nowH) s += `<rect x="${x - 1.5}" y="${pad.t}" width="${bw}" height="${H - pad.t - pad.b}" fill="none" stroke="var(--brand)" stroke-width="2"/>`;
    if (i % 3 === 0) {
      s += `<text x="${x + w / 2}" y="${H - 28}" text-anchor="middle" font-size="11" fill="var(--text-3)">${h.hour}h</text>`;
      const wc = { offshore: 'var(--w-offshore)', crossoff: 'var(--w-offshore)', glassy: 'var(--w-glassy)', cross: 'var(--w-cross)' }[h.wind.key] || 'var(--w-onshore)';
      s += `<g transform="translate(${x + w / 2} ${H - 11}) rotate(${h.windDir + 180})"><path d="M0 -8 L5 5 L0 2 L-5 5 Z" fill="${wc}"/></g>`;
    }
  });
  return s + '</svg>';
}

function hourlyTable(f, dayIdx) {
  // Cuatro días desde el elegido, cada 3 h entre 6 y 21 h (como Surf-Forecast)
  const days = f.days.slice(dayIdx, dayIdx + 4);
  const cols = [];
  days.forEach((d, di) => d.hours.filter((h) => h.hour % 3 === 0 && h.hour >= 6 && h.hour <= 21).forEach((h, k) => cols.push({ h, first: k === 0, d, di })));
  const nowTime = f.hours[nowIndex(f.hours)].time;
  const nowCol = cols.findIndex((c) => c.h.time >= nowTime.slice(0, 11) + String(Math.floor(+nowTime.slice(11, 13) / 3) * 3).padStart(2, '0'));
  const td = (c, i, inner, cls = '') => `<td class="${cls}${c.first ? ' daysep' : ''}${i === nowCol && dayIdx === 0 ? ' nowc' : ''}">${inner}</td>`;
  const row = (label, fn, rowCls = '') => `<tr class="${rowCls}"><td class="lbl">${label}</td>${cols.map((c, i) => fn(c, i)).join('')}</tr>`;
  let s = '<table class="ftable num"><thead>';
  s += `<tr class="ftable-summary-head"><th class="lbl" style="font-size:11px;color:var(--text-2);letter-spacing:0.02em;white-space:nowrap" title="Hora | Ola | Calidad | Viento | Dir">Hora | Ola | Calidad | Viento | Dir</th><th colspan="${cols.length}" style="text-align:left;font-size:11px;font-weight:600;color:var(--text-3);padding-left:12px">Previsión detallada cada 3 h</th></tr>`;
  s += `<tr><th class="lbl">Día</th>${days.map((d, i) => `<th colspan="${cols.filter((c) => c.d === d).length}" class="daysep ${goodDay(d) ? `good-day ${ratingCls(d.rating)}` : ''}">${dayName(d.date, dayIdx + i)} ${dayShort(d.date)}</th>`).join('')}</tr>`;
  s += `<tr><th class="lbl">Hora</th>${cols.map((c) => `<th class="${c.first ? 'daysep' : ''}">${c.h.hour}h</th>`).join('')}</tr></thead><tbody>`;
  const kjCls = (e) => e == null ? '' : e < 50 ? 'kj-0' : e < 150 ? 'kj-1' : e < 400 ? 'kj-2' : 'kj-3';
  s += row('Ola (m)', (c, i) => td(c, i, range(c.h.surf), `big hcell ${hClass(c.h.surf.mid)}`));
  s += row('Calidad', (c, i) => td(c, i, `<div class="${ratingCls(c.h.rating)}" title="${ratingLabel(c.h.rating)}">${ratingLabel(c.h.rating)}</div>`, 'cell-r'));
  s += row('Viento', (c, i) => td(c, i,
    `<div style="display:flex;flex-direction:column;align-items:center;gap:1px">
<span>${dirArrow(c.h.windDir)} <b>${kmh(c.h.windSpeed)}</b></span>
        <span class="faint" style="font-size:10px">r.${rnd(c.h.windGust)}</span>
       <span class="wind-tag wind-${c.h.wind.key}" style="font-size:9px;padding:1px 4px">${WIND_SHORT[c.h.wind.key] || c.h.wind.label}</span>
     </div>`,
    `wcell-${c.h.wind.key}`));
  s += row('Dir. mar', (c, i) => td(c, i, `${dirArrow(c.h.swells[0]?.dir ?? c.h.waveDir)}<br>${compass(c.h.swells[0]?.dir ?? c.h.waveDir)}`));
  s += row('Mar total', (c, i) => td(c, i, `${m(c.h.waveHeight)}`));
  s += row('Energía', (c, i) => td(c, i, c.h.energy || '–', kjCls(c.h.energy)));
  s += row('Periodo', (c, i) => td(c, i, c.h.wavePeriod ? c.h.wavePeriod.toFixed(0) : '–'));
  s += row('Marea', (c, i) => td(c, i, c.h.tide != null ? c.h.tide.toFixed(2) : '–'));
  s += row('Aire °C', (c, i) => td(c, i, c.h.temp != null ? Math.round(c.h.temp) : '–'));
  return s + '</tbody></table>';
}

// Tendencia de días 5 a 16: mañana/tarde, tamaño, mar principal, viento y fiabilidad
function longRange(f) {
  const half = (hs) => hs.reduce((a, b) => (b.rating > a.rating ? b : a), hs[0]);
  const rows = f.days.slice(4).map((d, k) => {
    const i = k + 4;
    const am = d.hours.filter((h) => h.hour >= 7 && h.hour < 14);
    const pm = d.hours.filter((h) => h.hour >= 14 && h.hour <= 20);
    if (!am.length || !pm.length) return '';
    const a = half(am), p = half(pm), b = d.best, sw = b.swells[0];
    const winds = d.hours.filter((h) => h.hour >= 7 && h.hour <= 20).map((h) => h.windSpeed).filter((v) => v != null && !isNaN(v));
    const conf = i < 7 ? 'Media' : i < 10 ? 'Baja' : 'Muy baja';
    const bestRating = Math.max(d.rating ?? 0, a.rating, p.rating);
    return `<div class="lr-row ${goodDay({ rating: bestRating }) ? `good-day ${ratingCls(bestRating)}` : ''}">
      <div class="lr-day"><b>${dayName(d.date, i)}</b><span class="faint">${dayShort(d.date)}</span></div>
      <div class="lr-bars" title="Mañana: ${ratingLabel(a.rating)} · Tarde: ${ratingLabel(p.rating)}"><div class="${ratingCls(a.rating)}"></div><div class="${ratingCls(p.rating)}"></div></div><div class="rating-pill ${ratingCls(bestRating)}">${ratingLabel(bestRating)}</div>
      <div class="lr-h num"><b>${range({ min: d.surfMin, max: d.surfMax })}</b> m</div>
      <div class="lr-sw num">${sw ? `${m(sw.h)} m ${sw.t ? Math.round(sw.t) + ' s' : ''} ${dirArrow(sw.dir)} ${compass(sw.dir)}` : '–'}</div>
      <div class="lr-w num">${dirArrow(b.windDir)} ${winds.length ? `${Math.round(Math.min(...winds))}–${Math.round(Math.max(...winds))} km/h` : '–'}</div>
      <div class="lr-c faint">${conf}</div>
    </div>`;
  }).join('');
  return `<div class="lr-head"><span>Día</span><span>Mañ · Tarde</span><span>Calidad</span><span>Surf</span><span>Mar de fondo</span><span>Viento</span><span>Fiab.</span></div>${rows}`;
}

function tideChart(day) {
  const pts = day.hours.filter((h) => h.tide != null);
  if (!pts.length) return '<div class="muted">Sin datos de marea.</div>';
  const W = 400, H = 120, pad = 18;
  const vals = pts.map((p) => p.tide);
  const lo = Math.min(...vals) - 0.03, hi = Math.max(...vals) + 0.03;
  const x = (h) => pad + (W - 2 * pad) * (h / 23);
  const y = (v) => 12 + (H - 34) * (1 - (v - lo) / (hi - lo));
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.hour).toFixed(1)} ${y(p.tide).toFixed(1)}`).join(' ');
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
  s += `<path d="${path} L${x(pts.at(-1).hour)} ${H - 22} L${x(pts[0].hour)} ${H - 22} Z" fill="color-mix(in srgb, var(--accent) 22%, transparent)"/>`;
  s += `<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
  // Extremos separados al menos 4 h para que las etiquetas no se pisen
  const ext = tideExtremes(pts).filter((e, i, a) => i === 0 || e.hour - a[i - 1].hour >= 4);
  ext.forEach((e) => {
    s += `<circle cx="${x(e.hour)}" cy="${y(e.tide)}" r="3.5" fill="var(--accent)"/>`;
    s += `<text x="${x(e.hour)}" y="${y(e.tide) + (e.type === 'high' ? -7 : 15)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text-2)">${e.hour}h ${e.tide.toFixed(2)}</text>`;
  });
  [0, 6, 12, 18, 23].forEach((h) => { s += `<text x="${x(h)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--text-3)">${h}h</text>`; });
  return s + '</svg><div class="faint" style="font-size:12px;margin-top:4px">En el Mediterráneo la marea astronómica es de pocos centímetros; la presión y el viento pueden moverla más.</div>';
}

// ---------- Mapa ----------
let leaflet = null;
let capasMapa = null;
let hojaSpot = null;
let mapa3d = null;
let capas3d = null;

const pinHtml = (s) => {
  const f = state.fc?.spots[s.id];
  const h = f ? f.hours[nowIndex(f.hours)] : null;
  return `<div class="map-pin ${h ? ratingCls(h.rating) : ''}"><span class="dot"></span><span class="lbl"><b>${esc(s.name)}</b>${h ? '<i>' + range(h.surf) + ' m</i>' : ''}</span></div>`;
};

// Alterna entre el mapa plano y el relieve en 3D.
async function alternar3D(btn, { silencioso = false } = {}) {
  const caja = $('.mapa-full');
  if (!caja) return false;
  const btnBase = $('#btn-base');
  if (!mapa3d) {
    btn.disabled = true; btn.textContent = '…';
    try {
      const m = await import('./mapa-3d.js');
      const nuevo = await m.crear3D($('#map3d'), SPOTS, { pinHtml, onSpot: abrirHojaSpot, onBase: (sat) => { const b = $('#btn-base'); if (b) { b.setAttribute('aria-pressed', String(sat)); b.textContent = sat ? 'Mapa' : 'Sat'; } } });
      if (!$('.mapa-full')) { nuevo.destruir(); return false; }
      mapa3d = nuevo;
      btnBase.hidden = false;
      capas3d = iniciarCapas(mapa3d.motor, $('#map-capas-3d'));
    } catch (e) {
      btn.disabled = false; btn.textContent = '3D';
      if (!silencioso) toast('No se ha podido cargar el relieve 3D. Prueba en un rato.');
      return false;
    }
    btn.disabled = false;
  }
  const on = !caja.classList.contains('modo-3d');
  caja.classList.toggle('modo-3d', on);
  btn.setAttribute('aria-pressed', String(on));
  btnBase.hidden = !on;
  btn.textContent = on ? '2D' : '3D';
  cerrarHojaSpot();
  if (on) {
    const c = capasMapa?.capaActual();
    capasMapa?.reiniciar();
    mapa3d.mostrar();
    if (c) capas3d?.elegir(c);
  } else {
    const c = capas3d?.capaActual();
    capas3d?.reiniciar();
    mapa3d.ocultar();
    leaflet?.invalidateSize();
    if (c) capasMapa?.elegir(c);
  }
  return on;
}

// Ventana interactiva del mapa: previsión del spot (día, hora, mar, viento, marea) sin salir del mapa.
function cerrarHojaSpot() {
  hojaSpot?.remove(); hojaSpot = null;
  $('.mapa-full')?.classList.remove('con-hoja');
}
const textoDia = (date, i) => `${dayName(date, i)} ${dayShort(date)}`;
function abrirHojaSpot(spot) {
  const f = state.fc?.spots[spot.id];
  const caja = $('.mapa-full');
  if (!caja) return;
  cerrarHojaSpot();
  const el = document.createElement('section');
  el.className = 'hoja-spot';
  el.setAttribute('aria-label', 'Previsión de ' + spot.name);
  caja.appendChild(el); caja.classList.add('con-hoja');
  hojaSpot = el;
  L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
  if (!f) {
    el.innerHTML = `<header><div><h2>${esc(spot.name)}</h2><p>${esc(spot.zoneName)}</p></div><button type="button" class="hoja-x" aria-label="Cerrar">×</button></header><p class="muted">La previsión de este spot no está disponible ahora mismo.</p>`;
    el.querySelector('.hoja-x').addEventListener('click', cerrarHojaSpot);
    return;
  }
  const dias = f.days.slice(0, 7);
  const ahora = nowIndex(f.hours);
  let di = Math.max(0, dias.findIndex((d) => d.date === f.hours[ahora].date));
  let hi = dias[di].hours.findIndex((h) => h.time === f.hours[ahora].time);
  const pintar = () => {
    const d = dias[di], hs = d.hours;
    if (hi < 0 || hi >= hs.length) hi = Math.max(0, hs.findIndex((x) => x === d.best));
    const h = hs[hi], sw = h.swells[0];
    const tope = Math.max(0.6, ...hs.map((x) => x.surf.max));
    const hora = String(h.hour).padStart(2, '0') + ':00';
    el.innerHTML = `
      <div class="hoja-asa" aria-hidden="true"></div>
      <header>
        <div><h2>${esc(spot.name)}</h2><p>${esc(spot.zoneName)}</p></div>
        <a class="hoja-ficha" href="#/spot/${encodeURIComponent(spot.id)}">Ficha completa</a>
        <button type="button" class="hoja-x" aria-label="Cerrar">×</button>
      </header>
      <nav class="hoja-dias" aria-label="Día">${dias.map((x, i) => `<button type="button" data-d="${i}" class="${i === di ? 'on' : ''} ${ratingCls(x.rating)}"><i></i>${dayName(x.date, i).slice(0, 3)}</button>`).join('')}</nav>
      <div class="hoja-ahora ${ratingCls(h.rating)}">
        <div class="hoja-altura num">${range(h.surf)}<small> m</small></div>
        <div><span class="rating-pill ${ratingCls(h.rating)}">${ratingLabel(h.rating)}</span><div class="hoja-hora">${textoDia(d.date, di)} · ${hora}</div></div>
      </div>
      <div class="hoja-datos">
        <span>${ICON.wave}${m(sw?.h)} m · ${sw?.t ? Math.round(sw.t) + ' s' : '–'} ${dirArrow(sw?.dir)} ${compass(sw?.dir)}</span>
        <span>${ICON.wind}${h.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) + ' km/h' : '–'} ${dirArrow(h.windDir)} <span class="wind-tag wind-${h.wind?.key ?? 'na'}">${esc(h.wind?.label ?? '–')}</span></span>
        ${h.tide != null ? `<span>Marea ${h.tide >= 0 ? '+' : ''}${h.tide.toFixed(2)} m</span>` : ''}
        ${h.sst != null ? `<span>Agua ${Math.round(h.sst)} °C</span>` : ''}
      </div>
      <div class="hoja-horas" role="group" aria-label="Hora del día">
        ${hs.map((x, i) => `<button type="button" data-h="${i}" class="${i === hi ? 'on' : ''} ${ratingCls(x.rating)}" aria-label="${String(x.hour).padStart(2, '0')}:00, ${range(x.surf)} m"><i style="height:${Math.max(6, Math.round((x.surf.mid / tope) * 100))}%"></i>${x.hour % 3 === 0 ? `<em>${x.hour}</em>` : ''}</button>`).join('')}
      </div>`;
    el.querySelector('.hoja-x').addEventListener('click', cerrarHojaSpot);
    el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
      di = Number(b.dataset.d);
      const x = dias[di];
      hi = di === 0 ? x.hours.findIndex((q) => q.time === f.hours[ahora].time) : x.hours.findIndex((q) => q === x.best);
      pintar();
    }));
    el.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => { hi = Number(b.dataset.h); pintar(); }));
  };
  pintar();
  // Deja el spot a la vista por encima de la ventana.
  leaflet?.panInside([spot.lat, spot.lon], { paddingTopLeft: [20, 70], paddingBottomRight: [20, Math.min(window.innerHeight * 0.55, 420)], animate: true });
}

async function renderMap() {
  document.title = 'Mapa · MeteoSurf_Cs';
  view.innerHTML = '<div class="mapa-full"><div id="map"></div><div id="map3d" hidden></div><div id="map-capas" class="mapa-ui"></div><div id="map-capas-3d" class="mapa-ui"></div><button type="button" id="btn-3d" class="mapa-3d" aria-pressed="false" aria-label="Cambiar entre mapa plano y relieve en 3D">3D</button><button type="button" id="btn-base" class="mapa-3d mapa-base" aria-pressed="false" aria-label="Cambiar entre mapa de calles y satélite" hidden>Sat</button></div>';
  if (!window.L) {
    if (!window._cargaLeaflet) {
      window._cargaLeaflet = (async () => {
        const cdns = [
          'vendor/leaflet',
          'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet',
          'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet',
        ];
        for (const base of cdns) {
          try {
            await new Promise((ok, fallo) => {
              const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `${base}.css`; document.head.appendChild(l);
              const s = document.createElement('script'); s.src = `${base}.js`;
              s.onload = () => window.L ? ok() : fallo(new Error('Leaflet no se inició'));
              s.onerror = () => fallo(new Error('CDN no disponible'));
              document.head.appendChild(s);
            });
            break;
          } catch { /* probar el siguiente CDN */ }
        }
      })();
    }
    await window._cargaLeaflet;
    if (!window.L) {
      window._cargaLeaflet = null;
      $('#map').textContent = 'El mapa no se ha podido iniciar. Vuelve a cargar la página.';
      return;
    }
  }
  cerrarHojaSpot();
  capas3d?.destruir(); capas3d = null;
  mapa3d?.destruir(); mapa3d = null;
  capasMapa?.destruir(); capasMapa = null;
  leaflet?.remove();
  leaflet = L.map('map', { zoomControl: false });
  L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(leaflet);
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin' });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imagen © Esri', maxZoom: 19 });
  osm.addTo(leaflet);
  let fallosTeselas = 0;
  osm.on('tileerror', () => {
    fallosTeselas += 1;
    if (fallosTeselas >= 3 && leaflet.hasLayer(osm)) {
      leaflet.removeLayer(osm);
      sat.addTo(leaflet);
      const aviso = document.createElement('div');
      aviso.className = 'mapa-aviso';
      aviso.textContent = 'El mapa de calles no responde. Mostrando satélite.';
      document.querySelector('.mapa-full')?.appendChild(aviso);
    }
  });
  leaflet.attributionControl.setPrefix('Leaflet');
  L.control.layers({ 'Mapa': osm, 'Satélite': sat }, null, { position: 'topright' }).addTo(leaflet);
  leaflet.attributionControl.setPosition('bottomleft');
  const bounds = [];
  SPOTS.forEach((s) => {
    const f = state.fc?.spots[s.id];
    const h = f ? f.hours[nowIndex(f.hours)] : null;
    bounds.push([s.lat, s.lon]);
    const html = pinHtml(s);
    const mk = L.marker([s.lat, s.lon], { icon: L.divIcon({ html, className: '', iconSize: [44, 44], iconAnchor: [22, 22] }), title: s.name }).addTo(leaflet);
    mk.on('click', () => abrirHojaSpot(s));
    // Cuña que indica hacia dónde mira la playa y su ventana de mar
    const sector = puntosSector(s).map((p) => [p.lat, p.lon]);
    const finFlecha = puntoEnRumbo(s.lat, s.lon, s.facing, LARGO_FLECHA);
    L.polygon(sector, { color: '#677680', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(leaflet);
    L.polyline([[s.lat, s.lon], [finFlecha.lat, finFlecha.lon]], { color: '#fff', weight: 2, interactive: false }).addTo(leaflet);
  });
  leaflet.fitBounds(bounds, { padding: [30, 30] });
  const syncLabels = () => document.getElementById('map')?.classList.toggle('show-labels', leaflet.getZoom() >= 10);
  leaflet.on('zoomend', syncLabels); syncLabels();
  capasMapa = iniciarCapas(motorLeaflet(leaflet, L), $('#map-capas'));
  leaflet.on('click', cerrarHojaSpot);
  $('#btn-3d').addEventListener('click', (e) => alternar3D(e.currentTarget));
  $('#btn-base').addEventListener('click', () => mapa3d?.alternarBase());
  // El mapa plano es el predeterminado; el relieve 3D se abre al tocar su botón.
  if (window._mapaResizeHandler) window.removeEventListener('resize', window._mapaResizeHandler);
  window._mapaResizeHandler = () => { leaflet?.invalidateSize(); };
  window.addEventListener('resize', window._mapaResizeHandler);
  requestAnimationFrame(() => leaflet?.invalidateSize());
  setTimeout(() => { leaflet?.invalidateSize(); leaflet?.fitBounds(bounds, { padding: [50, 50] }); }, 80);
}

// ---------- Todas las camaras ----------
let camZone = 'all';
let camVista = 'rejilla';          // 'rejilla' | 'comparar'
let camSel = ['Planetario', 'Voramar'];   // spots para comparar (máx. 2); por defecto Planetario y Voramar
let camObs = null;                 // observador que para las cámaras que salen de pantalla
const camsActivas = [];            // contenedores que están reproduciendo, de más antiguo a más nuevo
const maxCamsA_la_vez = () => {
  const c = navigator.connection;
  if (c?.saveData) return 1;
  return window.matchMedia('(max-width: 800px)').matches ? 3 : 4;
};

function pararCamCard(el) {
  stopCam(el);
  if (el.dataset.ph) { el.innerHTML = el.dataset.ph; delete el.dataset.ph; }
  const i = camsActivas.indexOf(el);
  if (i >= 0) camsActivas.splice(i, 1);
}
function reproducirCamCard(el) {
  const placeholder = el.querySelector('.cam-placeholder');
  if (!placeholder) return; // ya reproduciendo
  // Se pueden ver varias a la vez, pero con tope para no ahogar el móvil: sale la más antigua.
  while (camsActivas.length >= maxCamsA_la_vez()) pararCamCard(camsActivas[0]);
  el.dataset.ph = el.innerHTML;
  placeholder.remove();
  camsActivas.push(el);
  const spot = SPOTS.find((s) => s.id === el.dataset.camspot);
  playCam(el, camsForSpot(spot)[el.dataset.camidx ? +el.dataset.camidx : 0]);
}

function camInfo(s) {
  const f = state.fc?.spots[s.id];
  const h = f ? f.hours[nowIndex(f.hours)] : null;
  return h ? `<span class="cam-card-height num">${range(h.surf)}<small> m</small></span><span class="rating-pill ${ratingCls(h.rating)}" style="font-size:10px">${ratingLabel(h.rating)}</span><span class="cam-card-wind">${h.windSpeed != null && !isNaN(h.windSpeed) ? Math.round(h.windSpeed) + ' km/h ' : ''}${esc(h.wind?.label ?? '')}</span>` : '';
}

// Comparar dos cámaras a la vez, cada una de un spot distinto.
function renderCamsComparar() {
  const disponibles = (s) => camsForSpot(s).filter((c) => c.embedType !== 'restricted');
  const conCam = ordered().filter((s) => disponibles(s).length > 0);
  camSel = [...camSel.filter((id) => conCam.some((s) => s.id === id)), ...conCam.map((s) => s.id).filter((id) => !camSel.includes(id))].slice(0, 2);
  const opciones = (sel) => conCam.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const hueco = (i) => {
    const s = SPOTS.find((x) => x.id === camSel[i]);
    const lista = disponibles(s);
    return `<div class="cmp-slot" data-slot="${i}">
      <div class="cmp-top">
        <select class="cmp-sel" data-sel="${i}" aria-label="Spot ${i + 1}">${opciones(s.id)}</select>
        <span class="cmp-info">${camInfo(s)}</span>
      </div>
      <div class="cam cmp-cam" data-cmpcam="${i}"></div>
      ${lista.length > 1 ? `<div class="cam-switch">${lista.map((c, k) => `<button data-cmpsw="${i}:${k}" class="${k === 0 ? 'on' : ''}">${ICON.cam} ${esc(c.short || c.name)}</button>`).join('')}</div>` : ''}
      <a class="cam-forecast-link" href="#/spot/${encodeURIComponent(s.id)}">Ver previsión de ${esc(s.name)}</a>
    </div>`;
  };
  view.innerHTML = `
    <div class="region-head"><div><h1>Comparar cámaras</h1><p>Elige dos spots y míralos a la vez</p></div></div>
    <div class="cmp-barra"><button class="chip btn" data-camvista="rejilla">← Todas las cámaras</button><button class="chip btn" id="cmp-swap" aria-label="Intercambiar">⇄ Intercambiar</button></div>
    <div class="cmp-grid">${hueco(0)}${hueco(1)}</div>${footer()}`;
  const poner = (i, k = 0) => {
    const el = view.querySelector(`[data-cmpcam="${i}"]`);
    const s = SPOTS.find((x) => x.id === camSel[i]);
    playCam(el, disponibles(s)[k]);
  };
  poner(0); poner(1);
  view.querySelectorAll('[data-sel]').forEach((sel) => sel.addEventListener('change', () => {
    camSel[+sel.dataset.sel] = sel.value; renderCamsComparar();
  }));
  view.querySelectorAll('[data-cmpsw]').forEach((b) => b.addEventListener('click', () => {
    const [i, k] = b.dataset.cmpsw.split(':').map(Number);
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    poner(i, k);
  }));
  view.querySelector('#cmp-swap').addEventListener('click', () => { camSel = [camSel[1], camSel[0]]; renderCamsComparar(); });
  view.querySelector('[data-camvista]').addEventListener('click', () => { camVista = 'rejilla'; renderCams(); });
}

function renderCams() {
  document.title = 'Cámaras · MeteoSurf_Cs';
  camObs?.disconnect(); camObs = null;
  camsActivas.length = 0;
  if (camVista === 'comparar') { renderCamsComparar(); return; }
  const zones = [['all', 'Todas'], ...ZONES.map((z) => [z.id, z.name])];
  const allWithCams = ordered()
    .map((s) => ({ s, cams: camsForSpot(s) }))
    .filter((x) => x.cams.length > 0);
  const liveCount = allWithCams.filter(({ cams }) => cams.some((c) => c.embedType !== 'restricted')).length;
  const filtered = camZone === 'all' ? allWithCams : allWithCams.filter(({ s }) => s.zone === camZone);

  const PLAY_SVG = '<svg class="icon" viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m10 7 7 5-7 5z"/></svg>';

  view.innerHTML = `
    <div class="region-head cams-head"><div><h1>Cámaras en directo</h1>
      <p>${liveCount} spots con cámara disponible · puedes ver varias a la vez</p></div>
      <button class="chip btn on cmp-abrir" data-camvista="comparar">Comparar dos</button></div>
    <div class="chips" role="tablist" style="margin-bottom:14px">
      ${zones.map(([id, n]) => `<button class="chip btn ${camZone === id ? 'on' : ''}" data-camzone="${id}">${n}</button>`).join('')}
    </div>
    <div class="cam-grid">
      ${filtered.length ? filtered.map(({ s, cams }) => {
        const c = cams.find((cam) => cam.embedType !== 'restricted') || cams[0];
        return `<div class="cam-card">
          <div class="cam-card-head">
            <div class="cam-card-spot">
              <div class="cam-card-name">${esc(s.name)}</div>
              <div class="cam-card-zone">${esc(s.zoneName)}</div>
            </div>
            <div class="cam-card-surf">${camInfo(s)}</div>
          </div>
          <div class="cam cam-card-video" data-camspot="${esc(s.id)}" data-camidx="${cams.indexOf(c)}">
            ${c.embedType === 'restricted' ? `<div class="cam-msg"><div><b>Directo no disponible</b>El proveedor aún no permite integrarlo en MeteoSurf.</div></div>` : `<button class="cam-placeholder" aria-label="Reproducir cámara de ${esc(s.name)}">
              <div class="cam-placeholder-overlay">
                <span class="cam-live-badge">CÁMARA</span>
                ${PLAY_SVG}
                <span class="cam-short-name">${esc(c.short || c.name)}</span>
              </div>
            </button>`}
          </div>
          <div class="cam-card-footer">
            <a href="#/spot/${encodeURIComponent(s.id)}" class="cam-forecast-link">Ver previsión</a>
          </div>
        </div>`;
      }).join('') : `<div class="card pad muted">No hay cámaras en esta zona.</div>`}
    </div>
    ${footer()}`;

  view.querySelectorAll('[data-camvista]').forEach((b) => b.addEventListener('click', () => {
    view.querySelectorAll('[data-camspot]').forEach(pararCamCard);
    camVista = b.dataset.camvista; renderCams();
  }));

  // Chips de zona
  view.querySelectorAll('[data-camzone]').forEach((b) => b.addEventListener('click', () => {
    view.querySelectorAll('[data-camspot]').forEach(pararCamCard);
    camZone = b.dataset.camzone;
    renderCams();
  }));

  // Auto-play al entrar en pantalla, pausa al salir. Sin necesidad de tocar.
  if ('IntersectionObserver' in window) {
    const timers = new WeakMap();
    camObs = new IntersectionObserver((entradas) => {
      entradas.forEach(({ target, isIntersecting }) => {
        clearTimeout(timers.get(target));
        if (isIntersecting) {
          delete target.dataset.pausada;
          reproducirCamCard(target); // arranca sola si hay hueco (respeta el tope por dispositivo)
        } else if (!target.querySelector('.cam-placeholder')) {
          timers.set(target, setTimeout(() => { target.dataset.pausada = '1'; pararCamCard(target); }, 4000));
        }
      });
    }, { threshold: 0.25 }); // arranca cuando al menos el 25 % de la tarjeta es visible
    view.querySelectorAll('[data-camspot]').forEach((el) => {
      if (el.querySelector('.cam-placeholder')) camObs.observe(el);
    });
    view.querySelectorAll('.cam-placeholder').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.closest('[data-camspot]');
        if (target) {
          delete target.dataset.pausada;
          reproducirCamCard(target);
        }
      });
    });
  }
}

// ---------- Widget mapa AEMET predicción marítima Levante ----------
function initAemetMapWidget() {
  const img = document.getElementById('aemet-map-img');
  const skeleton = document.getElementById('aemet-map-skeleton');
  const errorEl = document.getElementById('aemet-map-error');
  const timeLabel = document.getElementById('aemet-map-time');
  const frameLabel = document.getElementById('aemet-map-frame');
  const timeline = document.getElementById('aemet-timeline');
  const btnPlay = document.getElementById('aemet-play');
  if (!img || !btnPlay) return;

  const FRAME_START = 6, FRAME_STEP = 3, FRAME_END = 90;
  const N = (FRAME_END - FRAME_START) / FRAME_STEP + 1; // 29 fotogramas

  let runStr = null;
  let curFrame = 0;
  let playing = false;
  let timer = null;

  function frameOffset(i) { return String(FRAME_START + i * FRAME_STEP).padStart(3, '0'); }

  function frameUrl(run, i) {
    return `https://www.aemet.es/imagenes_d/eltiempo/prediccion/mod_maritima/${run}+${frameOffset(i)}_aewam_lev_martot.png`;
  }

  function frameDate(run, i) {
    const dt = new Date(Date.UTC(
      parseInt(run.slice(0, 4)), parseInt(run.slice(4, 6)) - 1,
      parseInt(run.slice(6, 8)), parseInt(run.slice(8, 10))
    ));
    dt.setUTCHours(dt.getUTCHours() + FRAME_START + i * FRAME_STEP);
    return dt;
  }

  function formatDate(dt) {
    return dt.toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  }

  function buildTimeline() {
    if (!timeline) return;
    const now = Date.now();
    timeline.innerHTML = '';
    for (let i = 0; i < N; i++) {
      const dot = document.createElement('div');
      const isCur = i === curFrame;
      const isPast = frameDate(runStr, i).getTime() < now;
      dot.style.cssText = `flex:1;height:4px;border-radius:2px;cursor:pointer;background:${isCur ? 'var(--text)' : isPast ? 'var(--text-2)' : 'var(--line)'};transition:background 0.15s`;
      const idx = i;
      dot.addEventListener('click', () => { stop(); goTo(idx); });
      timeline.appendChild(dot);
    }
  }

  function showFrame() {
    if (!document.getElementById('aemet-map-img')) { clearInterval(timer); return; }
    const url = frameUrl(runStr, curFrame);
    img.src = url;
    if (timeLabel) timeLabel.textContent = formatDate(frameDate(runStr, curFrame));
    if (frameLabel) frameLabel.textContent = `${curFrame + 1} / ${N}`;
    buildTimeline();
  }

  function goTo(i) { curFrame = Math.max(0, Math.min(N - 1, i)); showFrame(); }

  function tick() {
    if (!document.getElementById('aemet-map-img')) { clearInterval(timer); timer = null; return; }
    curFrame = curFrame >= N - 1 ? 0 : curFrame + 1;
    showFrame();
  }

  function play() {
    playing = true;
    if (btnPlay) { btnPlay.textContent = '⏸'; btnPlay.setAttribute('aria-label', 'Pausar'); }
    clearInterval(timer);
    timer = setInterval(() => { if (img.complete && img.naturalWidth) tick(); }, 1800);
  }

  function stop() {
    playing = false;
    if (btnPlay) { btnPlay.textContent = '▶'; btnPlay.setAttribute('aria-label', 'Reproducir'); }
    clearInterval(timer);
    timer = null;
  }

  img.addEventListener('load', () => {
    if (skeleton) skeleton.style.display = 'none';
    if (errorEl) errorEl.style.display = 'none';
    img.style.display = 'block';
  });
  img.addEventListener('error', () => {
    stop();
    if (skeleton) skeleton.style.display = 'none';
    if (errorEl) errorEl.style.display = 'block';
    img.style.display = 'none';
  });

  function checkImg(url) {
    return new Promise((ok) => {
      const t = new Image();
      t.onload = () => ok(true);
      t.onerror = () => ok(false);
      t.src = url;
    });
  }

  async function detectRun() {
    const now = new Date();
    const h = now.getUTCHours();
    const p2 = (n) => String(n).padStart(2, '0');
    const ds = (d) => `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
    const tod = ds(now);
    const yest = ds(new Date(now - 86400000));
    const runs = h >= 17 ? [tod + '12', tod + '00', yest + '12']
      : h >= 5 ? [tod + '00', yest + '12', yest + '00']
      : [yest + '12', yest + '00'];
    for (const run of runs) {
      if (await checkImg(frameUrl(run, 0))) return run;
    }
    return null;
  }

  function seekToNow() {
    const now = Date.now();
    let best = 0, bestDiff = Infinity;
    for (let i = 0; i < N; i++) {
      const diff = Math.abs(frameDate(runStr, i).getTime() - now);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    curFrame = Math.max(0, best - 2);
  }

  document.getElementById('aemet-first')?.addEventListener('click', () => { stop(); goTo(0); });
  document.getElementById('aemet-prev')?.addEventListener('click', () => { stop(); goTo(curFrame - 1); });
  document.getElementById('aemet-next')?.addEventListener('click', () => { stop(); goTo(curFrame + 1); });
  document.getElementById('aemet-last')?.addEventListener('click', () => { stop(); goTo(N - 1); });
  btnPlay.addEventListener('click', () => { if (playing) stop(); else play(); });

  detectRun().then((run) => {
    if (!run) {
      if (skeleton) skeleton.style.display = 'none';
      if (errorEl) errorEl.style.display = 'block';
      return;
    }
    runStr = run;
    seekToNow();
    showFrame();
  });
}

function footer() {
  return `<div class="footer">MeteoSurf_Cs · Datos: Open-Meteo (modelos ECMWF, DWD, Météo-France) · AEMET (mapa marítimo) · Cámaras de sus propietarios
    <br><a href="data/MeteoSurf_Historico_Calibracion.xlsx" download>Descargar histórico de boyas y previsiones (Excel)</a> · <span id="version"></span></div>`;
}

// ---------- Arranque ----------
async function loadRewinds() {
  try {
    const res = await fetch('data/rewinds.json');
    if (res.ok) state.rewinds = await res.json();
  } catch (e) {
    console.warn('No se pudo cargar rewinds:', e);
  }
}

async function refresh(force = false) {
  const realtime = loadRealtime().then((data) => { state.realtime = data; updateRealtime(); });
  try {
    state.fc = await loadForecast({ force });
  } catch (e) {
    view.insertAdjacentHTML('afterbegin', `<div class="banner" id="error-banner" role="alert" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
      <span>No se ha podido descargar la previsión (${esc(e.message)}). Revisa la conexión y vuelve a intentarlo.</span>
      <button type="button" class="btn" id="btn-reintentar" style="min-height:44px;min-width:44px;padding:8px 16px;cursor:pointer">Reintentar</button>
    </div>`);
    document.getElementById('btn-reintentar')?.addEventListener('click', () => {
      document.getElementById('error-banner')?.remove();
      refresh(true);
    });
    return;
  } finally {
    await realtime;
  }
  aplicarNowcast(state.fc, state.realtime);
  window.dispatchEvent(new CustomEvent('forecast:ready', { detail: state.fc }));
  route();
}

function syncThemeMeta() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0b1220' : '#f3f6fa'));
}

async function init() {
  window.addEventListener('hashchange', route);
  const fab = $('#fab-assistant');
  if (fab) {
    const hideFab = () => { fab.style.display = (location.hash.startsWith('#/asistente') || location.hash.startsWith('#/mapa')) ? 'none' : ''; };
    window.addEventListener('hashchange', hideFab);
    hideFab();
    if (store.get('visited_asistente', null)) fab.style.display = 'none';
    fab.addEventListener('click', () => {
      store.set('visited_asistente', '1');
      location.hash = '#/asistente';
    });
  }
  const proModal = $('#pro-modal');
  if (proModal) {
    $('#pro-dismiss-btn')?.addEventListener('click', hideProModal);
    $('#pro-subscribe-btn')?.addEventListener('click', hideProModal);
    proModal.addEventListener('click', (e) => {
      if (e.target === proModal) hideProModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && proModal.style.display !== 'none') hideProModal();
    });
  }
  document.addEventListener('click', (e) => {
    const help = e.target.closest?.('[data-help]');
    if (help) {
      e.preventDefault();
      showOnboarding();
      return;
    }
    const trigger = e.target.closest?.('[data-pro], .pro-feature');
    if (trigger) {
      e.preventDefault();
      showProModal(true);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    hideProModal();
    const onboarding = document.querySelector('.onboard-overlay');
    if (onboarding) onboarding.style.display = 'none';
  });
  window.addEventListener('forecast:ready', () => {
    const sortMode = localStorage.getItem('sort_mode') || 'default';
    if (sortMode !== 'best_week') return;
    if (location.hash.startsWith('#/jornada') || !location.hash || location.hash === '#/') {
      renderJornada();
    } else if (location.hash.startsWith('#/favoritos')) {
      state.zone = 'fav';
      renderPrevision();
    }
  });
  document.querySelectorAll('button[data-refresh]').forEach((btn) => btn.addEventListener('click', () => { toast('Actualizando previsión…'); refresh(true); }));
  document.querySelectorAll('button[data-theme]').forEach((btn) => btn.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('theme', next);
    syncThemeMeta();
  }));
  initNotificaciones().catch(() => {});
  route(); // pinta esqueleto
  // Las emisiones resueltas en el servidor (data/streams.json) se cargan con el
  // resto: sin ellas, la cámara del club no se puede ni ver ni grabar.
  await Promise.all([loadCams(), loadStreams(), loadRewinds()]);
  route();
  await refresh();
  // Refresco automático cada 30 min si la pestaña está visible
  setInterval(() => { if (document.visibilityState === 'visible') refresh(true); }, 30 * 60 * 1000);
  setInterval(() => { if (document.visibilityState === 'visible') updateRealtime(); }, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      document.querySelectorAll('.cam video').forEach((v) => {
        if (!v.paused) {
          v.dataset.pausadaPorTab = '1';
          v.pause();
        }
      });
    } else {
      updateRealtime();
      document.querySelectorAll('.cam video').forEach((v) => {
        if (v.dataset.pausadaPorTab) {
          delete v.dataset.pausadaPorTab;
          v.play?.().catch(() => {});
        }
      });
    }
  });
  if ('serviceWorker' in navigator) {
    // La PWA actualiza su caché en segundo plano. Forzar una recarga aquí
    // interrumpía el vídeo y la selección de Rewind al entrar desde el móvil.
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin SW */ });
  }
}
const savedTheme = store.get('theme', 'dark');
document.documentElement.dataset.theme = savedTheme === 'light' ? 'light' : 'dark';
syncThemeMeta();
init();
