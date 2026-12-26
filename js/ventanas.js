// ventanas.js — Vista "Mejores ventanas": ranking de franjas de 3 h y calendario.
import { SPOTS, ZONES } from './spots.js';
import { RATINGS } from './forecast.js';
import { fmtAltura, fmtViento, unidadAltura } from './unidades.js';
import { getEquipo, encajeTabla, ORDEN_ENCAJE } from './equipo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayName = (date, i) => {
  if (i === 0) return 'Hoy';
  if (i === 1) return 'Mañana';
  const d = new Date(date + 'T12:00:00');
  return isNaN(d) ? date : DOW[d.getDay()];
};
const dayShort = (date) => {
  const d = new Date(date + 'T12:00:00');
  return isNaN(d) ? date : `${d.getDate()} ${MON[d.getMonth()]}`;
};
const ratingCls = (r) => (r == null || isNaN(r) ? 'r-na' : `r${r}`);
const ratingLabel = (r) => (r == null || isNaN(r) ? 'Sin datos' : (RATINGS[r]?.label ?? '–'));
const badge = (r) => (r == null || isNaN(r)
  ? '<span class="v3-badge r-na">Sin datos</span>'
  : `<span class="v3-badge ${ratingCls(r)}"><b>${r}</b>${esc(ratingLabel(r))}</span>`);

const valido = (v) => v != null && !Number.isNaN(Number(v));

function horasPermitidas(horas, largo) {
  const arr = Array.isArray(horas) ? horas : [7, 20];
  if (arr.length === 2 && typeof arr[0] === 'number' && typeof arr[1] === 'number') {
    const set = new Set();
    const desde = Math.min(arr[0], arr[1]);
    const hasta = Math.max(arr[0], arr[1]);
    for (let h = desde; h <= hasta; h++) set.add(h);
    return set;
  }
  return new Set(arr.map(Number));
}

function datosVentana(spot, day, date, dayIdx, hs, startIdx, largo) {
  const tramo = hs.slice(startIdx, startIdx + largo);
  const ratings = tramo.map((h) => Number(h.rating));
  const surfs = tramo.map((h) => Number(h.surf.mid));
  const vientos = tramo.map((h) => h.windSpeed).filter(valido).map(Number);
  const periodos = tramo.map((h) => Number(h.swells?.[0]?.t ?? h.wavePeriod)).filter((x) => valido(x) && x > 0);
  const windLabel = tramo[0].wind?.label || tramo[0].wind?.txt || '';
  return {
    spotId: spot.id,
    spotName: spot.name,
    zone: spot.zone,
    zoneName: spot.zoneName || spot.zone,
    photo: spot.photo?.thumb || '',
    date: date || tramo[0]?.date || '',
    dayIdx,
    start: tramo[0].hour,
    end: tramo[tramo.length - 1].hour + 1,
    horas: tramo.map((h) => h.hour),
    ratingMin: Math.min(...ratings),
    surfMid: surfs.reduce((a, b) => a + b, 0) / surfs.length,
    surfMin: Math.min(...tramo.map((h) => Number(h.surf.min))),
    surfMax: Math.max(...tramo.map((h) => Number(h.surf.max))),
    windSpeed: vientos.length ? vientos.reduce((a, b) => a + b, 0) / vientos.length : null,
    windLabel,
    periodo: periodos.length ? Math.max(...periodos) : null
  };
}

export function mejoresVentanas(fc, spots = SPOTS, { dias = 7, horas = [7, 20], largo = 3 } = {}) {
  if (!fc?.spots) return [];
  const permitidas = horasPermitidas(horas, largo);
  const out = [];
  for (const spot of spots) {
    const f = fc.spots[spot.id];
    if (!f?.days?.length) continue;
    const diasF = f.days.slice(0, dias);
    diasF.forEach((day, dayIdx) => {
      const hs = (day.hours || [])
        .filter((h) => permitidas.has(Number(h.hour)))
        .slice()
        .sort((a, b) => Number(a.hour) - Number(b.hour));
      let mejor = null;
      let run = [];
      const cerrarRun = () => {
        for (let i = 0; i + largo <= run.length; i++) {
          const ventana = datosVentana(spot, day, day.date, dayIdx, run, i, Math.max(1, largo));
          if (!mejor
            || ventana.ratingMin > mejor.ratingMin
            || (ventana.ratingMin === mejor.ratingMin && ventana.surfMid > mejor.surfMid)
            || (ventana.ratingMin === mejor.ratingMin && ventana.surfMid === mejor.surfMid && ventana.start < mejor.start)) {
            mejor = ventana;
          }
        }
        run = [];
      };
      for (const h of hs) {
        if (!h.surf || !valido(h.rating) || h.rating === null || !valido(h.surf.mid)) { cerrarRun(); continue; }
        if (run.length && Number(h.hour) !== Number(run[run.length - 1].hour) + 1) cerrarRun();
        run.push(h);
      }
      cerrarRun();
      if (mejor) out.push(mejor);
    });
  }
  return out.sort((a, b) =>
    (b.ratingMin - a.ratingMin)
    || (b.surfMid - a.surfMid)
    || a.date.localeCompare(b.date)
    || (a.start - b.start)
    || a.spotId.localeCompare(b.spotId));
}

let filtroZona = 'all';
let soloFavs = false;
let tablaSel = '';

function encajeDe(w, tabla) {
  if (!tabla) return null;
  return encajeTabla(tabla.tipo, w.surfMid, w.periodo);
}

function tarjetaVentana(w, i, tabla) {
  const enc = encajeDe(w, tabla);
  const img = w.photo ? ` style="background-image:url('${esc(w.photo)}')"` : '';
  const encTxt = enc ? `<span class="v3-encaje v3-encaje-${enc.nivel}" title="${esc(enc.motivo)}">${esc(enc.nivel === 'ideal' ? 'Ideal para tu tabla' : enc.nivel === 'vale' ? 'Vale para tu tabla' : enc.nivel === 'justa' ? 'Justa para tu tabla' : 'No encaja')}</span>` : '';
  return `<a class="v3-spotcard" href="#/spot/${encodeURIComponent(w.spotId)}"${i === 0 ? ' data-ergo="ventanas"' : ''}>
    <div class="ph"${img}>
      <span class="dist">${esc(dayName(w.date, w.dayIdx))} ${dayShort(w.date)} · ${String(w.start).padStart(2, '0')}:00–${String(w.end).padStart(2, '0')}:00</span>
      ${badge(w.ratingMin)}
      <span class="name"><strong>${esc(w.spotName)}</strong><small>${esc(w.zoneName)}</small></span>
    </div>
    <div class="body">
      <div class="v3-ventana-datos"><span><b class="num">${fmtAltura(w.surfMid)} ${unidadAltura()}</b> ola</span><span><b class="num">${fmtViento(w.windSpeed)}</b> ${esc(w.windLabel || '')}</span></div>
      ${encTxt}
    </div>
  </a>`;
}

function mejorHoraDia(day) {
  const hs = (day?.hours || []).filter((h) => Number(h.hour) >= 7 && Number(h.hour) <= 20 && h.rating != null && !isNaN(h.rating));
  if (!hs.length) return null;
  return hs.reduce((a, b) => (b.rating > a.rating || (b.rating === a.rating && (b.surf?.mid ?? 0) > (a.surf?.mid ?? 0)) ? b : a));
}

function rejillaCalendario(spots, fc, dias = 7) {
  const fechas = [];
  const base = spots.map((s) => fc?.spots?.[s.id]?.days || []).find((d) => d.length);
  if (base) base.slice(0, dias).forEach((d, i) => fechas.push({ date: d.date, i }));
  if (!fechas.length) return '<p class="v3-sub">Sin datos para el calendario.</p>';
  const head = fechas.map((f) => `<span>${esc(dayName(f.date, f.i))}<small>${esc(dayShort(f.date))}</small></span>`).join('');
  const filas = spots.map((s) => {
    const days = fc?.spots?.[s.id]?.days || [];
    const celdas = fechas.map((f) => {
      const day = days.find((d) => d.date === f.date) || days[f.i];
      const best = mejorHoraDia(day);
      if (!best) return '<span class="v3-cal-cell r-na"><span class="v3-cal-vacia">–</span></span>';
      return `<a class="v3-cal-cell ${ratingCls(best.rating)}" href="#/spot/${encodeURIComponent(s.id)}" title="${esc(dayName(f.date, f.i))} ${String(best.hour).padStart(2, '0')}:00 · ${esc(ratingLabel(best.rating))}"><b>${best.hour}h</b><small>${esc(ratingLabel(best.rating))}</small></a>`;
    }).join('');
    return `<a class="v3-cal-spot" href="#/spot/${encodeURIComponent(s.id)}">${esc(s.name)}</a>${celdas}`;
  }).join('');
  return `<div class="v3-cal-wrap"><div class="v3-cal"><div class="v3-cal-head"><span>Spot</span>${head}</div>${filas}</div></div>`;
}

export function renderVentanas(ctx) {
  const { view, state, favs } = ctx;
  document.title = 'Mejores ventanas · MeteoSurf_Cs';
  const fc = state.fc;

  const pintar = () => {
    if (location.hash.split('?')[0] !== '#/ventanas') return;
    const spotsFiltrados = SPOTS.filter((s) =>
      (filtroZona === 'all' || s.zone === filtroZona) && (!soloFavs || favs?.has(s.id)));
    const todas = mejoresVentanas(fc, spotsFiltrados, { dias: 7, horas: [7, 20], largo: 3 });
    const equipo = getEquipo();
    if (tablaSel && !equipo.some((t) => t.id === tablaSel)) tablaSel = '';
    const tabla = equipo.find((t) => t.id === tablaSel) || null;
    let ranking = todas.slice();
    if (tabla) {
      ranking = ranking
        .map((w, i) => ({ w, i, enc: encajeDe(w, tabla) }))
        .sort((a, b) => (ORDEN_ENCAJE[b.enc.nivel] - ORDEN_ENCAJE[a.enc.nivel]) || (b.w.ratingMin - a.w.ratingMin) || (b.w.surfMid - a.w.surfMid) || (a.i - b.i))
        .map((x) => x.w);
    }
    const top = ranking.slice(0, 10);
    const opcionesTabla = equipo.length
      ? `<label class="v3-select-inline"><span>Para mi tabla</span><select id="v-tabla"><option value="">Sin tabla</option>${equipo.map((t) => `<option value="${esc(t.id)}"${t.id === tablaSel ? ' selected' : ''}>${esc(t.nombre || t.tipo)} · ${esc(t.tipo)}${t.medida ? ` ${esc(t.medida)}'` : ''}</option>`).join('')}</select></label>`
      : '<a class="v3-link" href="#/equipo">Añade tu tabla en Mi equipo para ordenar a tu medida</a>';

    const chipsZona = `<button type="button" class="v3-chip" data-zona="all" aria-pressed="${filtroZona === 'all'}">Todas</button>` +
      ZONES.map((z) => `<button type="button" class="v3-chip" data-zona="${esc(z.id)}" aria-pressed="${filtroZona === z.id}">${esc(z.name)}</button>`).join('');
    const abierto = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 800px)').matches ? ' open' : '';

    view.innerHTML = `<div class="v3-page v3-ventanas">
      <header class="v3-page-head">
        <div><h1 class="v3-title">Mejores ventanas</h1><p class="v3-sub">Las franjas de 3 h de luz con mejor nota mínima de los próximos 7 días.</p></div>
      </header>
      <div class="v3-chips-row" role="group" aria-label="Filtros">${chipsZona}<button type="button" class="v3-chip" id="v-favs" aria-pressed="${soloFavs}">Solo favoritos</button></div>
      <div class="v3-toolbar">${opcionesTabla}</div>
      <section class="v3-section v3-section-tight" aria-label="Lo mejor de los próximos días">
        <div class="v3-section-head"><h2>Lo mejor de los próximos días</h2><span class="v3-eyebrow">Orientativo</span></div>
        ${fc ? (top.length
          ? `<div class="v3-carousel v3-ranking">${top.map((w, i) => tarjetaVentana(w, i, tabla)).join('')}</div>`
          : '<p class="v3-empty" data-ergo="ventanas">No hay ventanas con datos suficientes con estos filtros.</p>')
          : '<p class="v3-empty">Cargando previsión…</p>'}
      </section>
      <details class="v3-fold"${abierto}>
        <summary>Calendario de 7 días por spot</summary>
        ${fc ? rejillaCalendario(spotsFiltrados, fc, 7) : '<p class="v3-sub">Cargando previsión…</p>'}
      </details>
      ${ctx.footer ? ctx.footer() : ''}
    </div>`;

    view.querySelectorAll('[data-zona]').forEach((b) => b.addEventListener('click', () => { filtroZona = b.dataset.zona; pintar(); }));
    view.querySelector('#v-favs')?.addEventListener('click', () => { soloFavs = !soloFavs; pintar(); });
    view.querySelector('#v-tabla')?.addEventListener('change', (e) => { tablaSel = e.target.value; pintar(); });
  };
  pintar();
}
