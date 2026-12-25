// diario.js — Vista "Diario de sesiones": alta rápida, lista y estadísticas.
// Lee y escribe en localStorage['msc_sessions'] con el mismo formato que votar.js
// (id, spotId, datetime, calidad, tamano, comentario, createdAt) y añade campos
// opcionales (nota, duracion, tabla) sin romper las sesiones ya guardadas.
import { SPOTS } from './spots.js';
import { fmtAltura, fmtViento, unidadAltura } from './unidades.js';
import { getEquipo } from './equipo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'msc_sessions';
const REPO_ISSUES_URL = 'https://github.com/Joorcs96/MeteoSurf_Cs/issues/new';

const NOTA_CALIDAD = { 1: 'Plato', 2: 'Malo', 3: 'Regular', 4: 'Bueno', 5: 'Épico' };
const CALIDAD_NOTA = { Plato: 1, Malo: 2, Regular: 3, Bueno: 4, 'Épico': 5 };
const CALIDAD_CLASE = { Plato: 'r0', Malo: 'r2', Regular: 'r4', Bueno: 'r6', 'Épico': 'r7' };

function loadSessions() {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function saveSessions(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* sin almacenamiento */ }
}
const spotName = (id) => SPOTS.find((s) => s.id === id)?.name || id || 'Spot';

function fmtDate(iso) {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function pad(n) { return String(n).padStart(2, '0'); }
function ahoraLocal() {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

function issueUrl(entry) {
  const titulo = `Reporte: ${spotName(entry.spotId)} · ${entry.calidad || ''} · ${entry.datetime ? String(entry.datetime).slice(0, 10) : ''}`;
  const cuerpo = [
    `Spot: ${spotName(entry.spotId)}`,
    `Fecha y hora: ${entry.datetime || '-'}`,
    `Calidad percibida: ${entry.calidad || '-'}`,
    entry.tamano ? `Tamaño percibido: ${entry.tamano}` : null,
    entry.duracion ? `Duración: ${entry.duracion} min` : null,
    entry.tabla ? `Tabla: ${entry.tabla}` : null,
    entry.comentario ? `Comentario: ${entry.comentario}` : null,
    '',
    '_Enviado desde el diario de MeteoSurf_Cs._'
  ].filter(Boolean).join('\n');
  return `${REPO_ISSUES_URL}?title=${encodeURIComponent(titulo)}&body=${encodeURIComponent(cuerpo)}`;
}

function horaPrevista(fc, spotId, datetime) {
  if (!fc || !spotId || !datetime) return null;
  const f = fc.spots?.[spotId];
  if (!f?.hours?.length) return null;
  const key = String(datetime).slice(0, 13);
  const h = f.hours.find((x) => String(x.time).slice(0, 13) === key);
  if (!h || h.surf?.mid == null || Number.isNaN(Number(h.surf.mid))) return null;
  return `<span class="v3-diario-prev">Previsto ${fmtAltura(h.surf.mid)} ${unidadAltura()} · ${fmtViento(h.windSpeed)}</span>`;
}

function categoriaTamano(mid) {
  if (mid == null || Number.isNaN(Number(mid))) return '';
  const m = Number(mid);
  if (m < 0.2) return 'Plato (0 m)';
  if (m < 0.5) return 'Rodilla-muslo (0.3-0.5 m)';
  if (m < 0.8) return 'Cintura-pecho (0.5-0.8 m)';
  if (m < 1.2) return 'Pecho-cabeza (0.8-1.2 m)';
  if (m < 1.8) return 'Por encima de la cabeza (1.2-1.8 m)';
  return 'Temporal (>2 m)';
}

function previstaEn(fc, spotId, datetime) {
  if (!fc || !spotId || !datetime) return null;
  const f = fc.spots?.[spotId];
  if (!f?.hours?.length) return null;
  const key = String(datetime).slice(0, 13);
  return f.hours.find((x) => String(x.time).slice(0, 13) === key) || null;
}

function estadisticas(sessions) {
  const ahora = new Date();
  const mes = sessions.filter((s) => {
    const d = new Date(s.datetime || s.createdAt);
    return !isNaN(d) && d.getFullYear() === ahora.getFullYear() && d.getMonth() === ahora.getMonth();
  }).length;
  const conDuracion = sessions.filter((s) => s.duracion != null && !Number.isNaN(Number(s.duracion)));
  const horas = conDuracion.length ? Math.round(conDuracion.reduce((a, s) => a + Number(s.duracion), 0) / 6) / 10 : null;
  const cuenta = new Map();
  sessions.forEach((s) => { if (s.spotId) cuenta.set(s.spotId, (cuenta.get(s.spotId) || 0) + 1); });
  let top = null;
  let max = 0;
  for (const [id, n] of cuenta) if (n > max) { max = n; top = id; }
  return { mes, horas, top };
}

export function renderDiario(ctx) {
  const { view, state, toast } = ctx;
  document.title = 'Diario de sesiones · MeteoSurf_Cs';

  const pintar = () => {
    if (!location.hash.startsWith('#/diario')) return;
    const sessions = loadSessions().slice().sort((a, b) => String(b.createdAt || b.datetime || '').localeCompare(String(a.createdAt || a.datetime || '')));
    const st = estadisticas(sessions);
    const equipo = getEquipo();
    const opcionesTabla = equipo.length
      ? `<option value="">Sin tabla</option>${equipo.map((t) => `<option value="${esc(t.nombre || t.tipo)}">${esc(t.nombre || t.tipo)} (${esc(t.tipo)})</option>`).join('')}`
      : '<option value="">Sin tabla guardada</option>';

    const tarjetas = sessions.length
      ? `<div class="v3-carousel v3-diario-lista">${sessions.map((s) => {
          const calidad = s.calidad || NOTA_CALIDAD[s.nota] || 'Regular';
          const nota = s.nota != null ? Number(s.nota) : CALIDAD_NOTA[calidad];
          const extra = [s.duracion ? `${s.duracion} min` : '', s.tabla || ''].filter(Boolean).join(' · ');
          return `<article class="v3-card v3-diario-card">
            <div class="v3-diario-top"><strong>${esc(spotName(s.spotId))}</strong><span class="rating-pill ${CALIDAD_CLASE[calidad] || 'r0'}">${esc(calidad)}</span></div>
            <div class="v3-diario-fecha">${esc(fmtDate(s.datetime))}${nota ? ` · Nota ${nota}/5` : ''}</div>
            ${extra ? `<div class="v3-diario-extra">${esc(extra)}</div>` : ''}
            ${horaPrevista(state.fc, s.spotId, s.datetime) || ''}
            ${s.comentario ? `<p class="v3-diario-nota">${esc(s.comentario)}</p>` : ''}
            <div class="v3-diario-acciones">
              <a class="v3-chip" href="${issueUrl(s)}" target="_blank" rel="noopener">Enviar al registro</a>
              <button type="button" class="v3-chip" data-del-sesion="${esc(s.id)}">Borrar</button>
            </div>
          </article>`;
        }).join('')}</div>`
      : '<p class="v3-empty">Todavía no has guardado ninguna sesión. Apunta la primera arriba.</p>';

    view.innerHTML = `<div class="v3-page v3-diario">
      <header class="v3-page-head"><div><h1 class="v3-title">Diario de sesiones</h1><p class="v3-sub">Tus sesiones guardadas en este dispositivo.</p></div></header>
      <form id="d-form" class="v3-card v3-form v3-diario-form" data-ergo="diario-nueva" novalidate>
        <div class="v3-field-row">
          <label class="v3-field"><span>Spot</span><select name="spot" required>${SPOTS.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label>
          <label class="v3-field"><span>Duración (min)</span><input name="duracion" type="number" min="5" max="480" step="5" inputmode="numeric" placeholder="90"></label>
        </div>
        <div class="v3-field-row">
          <label class="v3-field"><span>Fecha y hora</span><input name="datetime" type="datetime-local" required value="${ahoraLocal()}"></label>
          <label class="v3-field"><span>Nota (1-5)</span><select name="nota" required>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${n === 3 ? ' selected' : ''}>${n} · ${NOTA_CALIDAD[n]}</option>`).join('')}</select></label>
        </div>
        <div class="v3-field-row">
          <label class="v3-field"><span>Tabla</span><select name="tabla">${opcionesTabla}</select></label>
          <label class="v3-field"><span>Comentario</span><input name="comentario" type="text" maxlength="160" placeholder="Opcional"></label>
        </div>
        <button type="submit" class="v3-btn primary">Guardar sesión</button>
      </form>
      <div class="v3-stats-row">
        <div class="v3-card"><span class="v3-eyebrow">Este mes</span><b class="v3-num">${st.mes}</b><small>sesiones</small></div>
        <div class="v3-card"><span class="v3-eyebrow">Horas</span><b class="v3-num">${st.horas != null ? String(st.horas).replace('.', ',') : '–'}</b><small>con duración</small></div>
        <div class="v3-card"><span class="v3-eyebrow">Spot favorito</span><b class="v3-diario-topspot">${st.top ? esc(spotName(st.top)) : '–'}</b></div>
      </div>
      <section class="v3-section v3-section-tight">
        <div class="v3-section-head"><h2>Sesiones</h2>${sessions.length ? `<button type="button" class="v3-link v3-link-btn" id="d-clear">Borrar todo</button>` : ''}</div>
        ${tarjetas}
      </section>
      ${ctx.footer ? ctx.footer() : ''}
    </div>`;

    view.querySelector('#d-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const spotId = String(fd.get('spot') || '');
      const nota = Number(fd.get('nota')) || 3;
      if (!spotId) return;
      const datetime = String(fd.get('datetime') || ahoraLocal());
      const prev = previstaEn(state.fc, spotId, datetime);
      const mid = prev?.surf?.mid;
      const duracionTxt = String(fd.get('duracion') || '').trim();
      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        spotId,
        datetime,
        calidad: NOTA_CALIDAD[nota] || 'Regular',
        tamano: categoriaTamano(mid),
        comentario: String(fd.get('comentario') || '').trim().slice(0, 160),
        createdAt: new Date().toISOString(),
        nota,
        duracion: duracionTxt ? Number(duracionTxt) : null,
        tabla: String(fd.get('tabla') || '')
      };
      saveSessions([...loadSessions(), entry]);
      pintar();
      toast?.('Sesión guardada');
    });
    view.querySelectorAll('[data-del-sesion]').forEach((b) => b.addEventListener('click', () => {
      saveSessions(loadSessions().filter((s) => s.id !== b.dataset.delSesion));
      pintar();
    }));
    view.querySelector('#d-clear')?.addEventListener('click', () => {
      if (!confirm('¿Borrar todas las sesiones guardadas en este dispositivo?')) return;
      saveSessions([]);
      pintar();
    });
  };
  pintar();
}
