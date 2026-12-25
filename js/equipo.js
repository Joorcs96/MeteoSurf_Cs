// equipo.js — Vista "Mi equipo": tablas del usuario y encaje orientativo con la ola.
import { SPOTS } from './spots.js';
import { nowIndex } from './forecast.js';
import { fmtAltura, unidadAltura } from './unidades.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'msc_equipo';

export const TIPOS_EQUIPO = ['Longboard', 'Tablón/Malibú', 'Evolutiva', 'Fish', 'Shortboard', 'Softboard', 'Paddle surf', 'Bodyboard'];

// Rangos orientativos de ola en metros (no es una garantía de seguridad).
// ideal: rango donde la tabla va cómoda; vale/justa se calculan por cercanía (+0,2 / +0,4 m).
// periodoMin: periodo (s) por debajo del cual se rebaja un nivel.
export const TABLA_RANGOS = {
  'Longboard': { ideal: [0.3, 1.0], periodoMin: 4 },
  'Tablón/Malibú': { ideal: [0.4, 1.3], periodoMin: 5 },
  'Evolutiva': { ideal: [0.6, 1.6], periodoMin: 5 },
  'Fish': { ideal: [0.5, 1.5], periodoMin: 5 },
  'Shortboard': { ideal: [0.9, 2.0], periodoMin: 6 },
  'Softboard': { ideal: [0.3, 1.2], periodoMin: 4 },
  'Paddle surf': { ideal: [0.3, 1.0], periodoMin: 4 },
  'Bodyboard': { ideal: [0.5, 1.8], periodoMin: 4 }
};

export const ORDEN_ENCAJE = { no: 0, justa: 1, vale: 2, ideal: 3 };

function fmtNum(x) {
  return Number(x).toFixed(1).replace('.', ',');
}

export function encajeTabla(tipo, olaMid, periodo) {
  const r = TABLA_RANGOS[tipo];
  if (!r) return { nivel: 'no', motivo: 'Tipo de tabla no reconocido' };
  if (olaMid == null || Number.isNaN(Number(olaMid))) return { nivel: 'no', motivo: 'Sin dato de ola' };
  const ola = Number(olaMid);
  const [lo, hi] = r.ideal;
  const rango = `${fmtNum(lo)}–${fmtNum(hi)} m`;
  if (ola < 0.15) return { nivel: 'no', motivo: `Casi plato (${fmtNum(ola)} m): no se mueve ninguna tabla` };
  let nivel;
  let motivo;
  if (ola >= lo && ola <= hi) {
    nivel = 'ideal';
    motivo = `Ola de ${fmtNum(ola)} m, dentro del rango ideal de ${tipo} (${rango})`;
  } else if (ola < lo) {
    const falta = lo - ola;
    if (falta <= 0.2) { nivel = 'vale'; motivo = `Ola de ${fmtNum(ola)} m: algo justa para ${tipo} (${rango})`; }
    else if (falta <= 0.4) { nivel = 'justa'; motivo = `Ola de ${fmtNum(ola)} m: poca para ${tipo} (${rango})`; }
    else { nivel = 'no'; motivo = `Ola de ${fmtNum(ola)} m: demasiado pequeña para ${tipo} (${rango})`; }
  } else {
    const sobra = ola - hi;
    if (sobra <= 0.2) { nivel = 'vale'; motivo = `Ola de ${fmtNum(ola)} m: se queda algo grande para ${tipo} (${rango})`; }
    else if (sobra <= 0.4) { nivel = 'justa'; motivo = `Ola de ${fmtNum(ola)} m: grande para ${tipo} (${rango})`; }
    else { nivel = 'no'; motivo = `Ola de ${fmtNum(ola)} m: demasiado grande para ${tipo} (${rango})`; }
  }
  if (nivel === 'ideal' && periodo != null && !Number.isNaN(Number(periodo)) && Number(periodo) < r.periodoMin) {
    nivel = 'vale';
    motivo = `Ola en rango para ${tipo}, pero periodo corto (${Math.round(Number(periodo))} s): menos empuje`;
  }
  return { nivel, motivo };
}

export function getEquipo() {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((t) => t && t.tipo) : [];
  } catch { return []; }
}

export function setEquipo(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* sin almacenamiento */ }
  try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('equipo-cambiado')); } catch { /* sin ventana */ }
}

function resumen48h(fc, spotId) {
  const f = fc?.spots?.[spotId];
  if (!f?.hours?.length) return null;
  const i = nowIndex(f.hours);
  const hs = f.hours.slice(i, i + 48).filter((h) => h.surf && h.surf.mid != null && !Number.isNaN(Number(h.surf.mid)));
  if (!hs.length) return null;
  const olas = hs.map((h) => Number(h.surf.mid));
  const periodos = hs.map((h) => Number(h.swells?.[0]?.t ?? h.wavePeriod)).filter((x) => !Number.isNaN(x) && x > 0);
  const olaMedia = olas.reduce((a, b) => a + b, 0) / olas.length;
  const olaMax = Math.max(...hs.map((h) => Number(h.surf.max ?? h.surf.mid)));
  const periodoMedio = periodos.length ? periodos.reduce((a, b) => a + b, 0) / periodos.length : null;
  return { olaMedia, olaMax, periodoMedio, horas: hs.length };
}

function bloqueRecomendacion(fc, spotId, equipo) {
  const res = resumen48h(fc, spotId);
  if (!res) return `<section class="v3-card v3-equipo-rec" data-ergo="equipo"><div class="v3-eyebrow">Próximas 48 h</div><p class="v3-empty">Sin dato de previsión para este spot ahora mismo.</p><p class="v3-fine">Orientativo: no es una garantía de seguridad.</p></section>`;
  const candidatas = equipo.length
    ? equipo.map((t) => ({ nombre: t.nombre ? `${t.nombre} (${t.tipo})` : t.tipo, tipo: t.tipo }))
    : TIPOS_EQUIPO.map((t) => ({ nombre: t, tipo: t }));
  const vistas = new Set();
  const evaluadas = [];
  for (const c of candidatas) {
    if (vistas.has(c.tipo)) continue;
    vistas.add(c.tipo);
    evaluadas.push({ ...c, ...encajeTabla(c.tipo, res.olaMedia, res.periodoMedio) });
  }
  evaluadas.sort((a, b) => ORDEN_ENCAJE[b.nivel] - ORDEN_ENCAJE[a.nivel]);
  const top = evaluadas[0];
  const otras = evaluadas.slice(1, 3);
  const nivelTxt = { ideal: 'Ideal', vale: 'Vale', justa: 'Justa', no: 'No encaja' }[top.nivel];
  return `<section class="v3-card v3-equipo-rec" data-ergo="equipo">
    <div class="v3-eyebrow">Próximas 48 h · Orientativo</div>
    <div class="v3-equipo-rec-main">
      <div><span class="v3-encaje v3-encaje-${top.nivel}">${nivelTxt}</span><strong>${esc(top.nombre)}</strong></div>
      <div class="v3-equipo-medidas"><span>Ola media <b class="num">${fmtAltura(res.olaMedia)} ${unidadAltura()}</b></span><span>Máx. <b class="num">${fmtAltura(res.olaMax)} ${unidadAltura()}</b></span><span>Periodo <b class="num">${res.periodoMedio != null ? Math.round(res.periodoMedio) + ' s' : '–'}</b></span></div>
    </div>
    <p class="v3-equipo-motivo">${esc(top.motivo)}.</p>
    ${otras.length ? `<ul class="v3-equipo-otras">${otras.map((o) => `<li><span class="v3-encaje v3-encaje-${o.nivel}">${{ ideal: 'Ideal', vale: 'Vale', justa: 'Justa', no: 'No' }[o.nivel]}</span> ${esc(o.nombre)}</li>`).join('')}</ul>` : ''}
    <p class="v3-fine">${equipo.length ? 'Calculado con tus tablas guardadas.' : 'No has guardado tablas: se valoran todos los tipos.'} Orientativo: no es una garantía de seguridad.</p>
  </section>`;
}

export function renderEquipo(ctx) {
  const { view, state, store } = ctx;
  document.title = 'Mi equipo · MeteoSurf_Cs';
  let spotId = store?.get('equipo_spot', null) || SPOTS.find((s) => s.id === (localStorage.getItem('home_spot') || 'Planetario'))?.id || SPOTS[0].id;
  if (!SPOTS.some((s) => s.id === spotId)) spotId = SPOTS[0].id;

  const pintar = () => {
    if (!location.hash.startsWith('#/equipo')) return;
    const equipo = getEquipo();
    const lista = equipo.length
      ? `<div class="v3-carousel v3-equipo-lista">${equipo.map((t) => `<article class="v3-card v3-equipo-card">
          <div class="v3-eyebrow">${esc(t.tipo)}</div>
          <strong>${esc(t.nombre || t.tipo)}</strong>
          <p>${[t.medida ? `${esc(t.medida)} pies` : '', t.volumen ? `${esc(t.volumen)} L` : ''].filter(Boolean).join(' · ') || 'Sin medidas'}</p>
          <button type="button" class="v3-chip" data-del-equipo="${esc(t.id)}">Quitar</button>
        </article>`).join('')}</div>`
      : '<p class="v3-empty">Todavía no has guardado ninguna tabla.</p>';
    view.innerHTML = `<div class="v3-page v3-equipo">
      <header class="v3-page-head"><div><h1 class="v3-title">Mi equipo</h1><p class="v3-sub">Tus tablas y cuál encaja mejor con la previsión.</p></div></header>
      <div class="v3-toolbar"><label class="v3-select-inline"><span>Spot</span><select id="e-spot">${SPOTS.map((s) => `<option value="${esc(s.id)}"${s.id === spotId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label></div>
      ${bloqueRecomendacion(state.fc, spotId, equipo)}
      <section class="v3-section v3-section-tight"><div class="v3-section-head"><h2>Mis tablas</h2><span class="v3-eyebrow">${equipo.length} guardadas</span></div>${lista}</section>
      <details class="v3-fold">
        <summary>Añadir una tabla</summary>
        <form id="e-form" class="v3-form" novalidate>
          <label class="v3-field"><span>Tipo</span><select name="tipo" required>${TIPOS_EQUIPO.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label>
          <label class="v3-field"><span>Nombre (opcional)</span><input name="nombre" type="text" maxlength="40" placeholder="Mi tabla"></label>
          <div class="v3-field-row">
            <label class="v3-field"><span>Medida (pies)</span><input name="medida" type="number" min="4" max="13" step="0.1" inputmode="decimal" placeholder="9'2"></label>
            <label class="v3-field"><span>Volumen (L)</span><input name="volumen" type="number" min="10" max="200" step="1" inputmode="numeric" placeholder="45"></label>
          </div>
          <button type="submit" class="v3-btn primary">Guardar tabla</button>
        </form>
      </details>
      ${ctx.footer ? ctx.footer() : ''}
    </div>`;
    view.querySelector('#e-spot')?.addEventListener('change', (e) => { spotId = e.target.value; store?.set('equipo_spot', spotId); pintar(); });
    view.querySelector('#e-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const tipo = String(fd.get('tipo') || '').trim();
      if (!TIPOS_EQUIPO.includes(tipo)) return;
      const item = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        tipo,
        nombre: String(fd.get('nombre') || '').trim().slice(0, 40),
        medida: String(fd.get('medida') || '').trim(),
        volumen: String(fd.get('volumen') || '').trim(),
        createdAt: new Date().toISOString()
      };
      setEquipo([...getEquipo(), item]);
      pintar();
    });
    view.querySelectorAll('[data-del-equipo]').forEach((b) => b.addEventListener('click', () => {
      setEquipo(getEquipo().filter((t) => t.id !== b.dataset.delEquipo));
      pintar();
    }));
  };
  pintar();
}
