// ajustes.js — Vista "Ajustes": unidades, tema, spot por defecto, avisos,
// histórico, enlaces, créditos e instalar app.
import { SPOTS } from './spots.js';
import { getUnidades, setUnidades } from './unidades.js';
import { openNotificacionesPanel } from './notificaciones.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function syncThemeMeta() {
  const oscuro = document.documentElement.dataset.theme === 'dark';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', oscuro ? '#0b1220' : '#f3f6fa'));
}

function temaActual() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
function guardarTema(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('msc_theme', JSON.stringify(t)); } catch { /* sin almacenamiento */ }
  syncThemeMeta();
}

function homeSpot() {
  try { return localStorage.getItem('home_spot') || ''; } catch { return ''; }
}
function guardarHomeSpot(id) {
  try {
    if (id) localStorage.setItem('home_spot', id);
    else localStorage.removeItem('home_spot');
  } catch { /* sin almacenamiento */ }
}

function creditos() {
  return `<details class="v3-fold"><summary>Créditos, fuentes y fotos</summary>
    <div class="v3-creditos">
      <p><b>Datos:</b> Open-Meteo (modelos ECMWF, DWD y Météo-France), AEMET (mapa marítimo) y Puertos del Estado (boyas y mareógrafos).</p>
      <p><b>Mapa:</b> teselas de CARTO y datos de OpenStreetMap (CC BY 4.0 / ODbL).</p>
      <p><b>Iconos:</b> Lucide Icons (MIT). <b>Tipografía:</b> Outfit (SIL Open Font License).</p>
      <p><b>Fotos de los spots:</b> Wikimedia Commons, con autor y licencia indicados en la ficha de cada spot (CC BY-SA / CC BY).</p>
      <p><b>Cámaras:</b> enlaces a los streams públicos de sus propietarios (Turisme Comunitat Valenciana y club Surfers Castellón).</p>
      <p>MeteoSurf_Cs es un proyecto abierto y gratuito, sin ánimo de lucro. Las previsiones son orientativas.</p>
    </div>
  </details>`;
}

export function renderAjustes(ctx) {
  const { view } = ctx;
  document.title = 'Ajustes · MeteoSurf_Cs';

  const pintar = () => {
    if (!location.hash.startsWith('#/ajustes')) return;
    const u = getUnidades();
    const tema = temaActual();
    const home = homeSpot();
    view.innerHTML = `<div class="v3-page v3-ajustes">
      <header class="v3-page-head"><div><h1 class="v3-title">Ajustes</h1><p class="v3-sub">Tus preferencias en este dispositivo.</p></div></header>

      <section class="v3-card v3-ajustes-block" data-ergo="unidades" aria-label="Unidades">
        <div class="v3-eyebrow">Unidades</div>
        <div class="v3-ajustes-grid">
          <label class="v3-field"><span>Altura de ola</span><select data-unidad="altura"><option value="m"${u.altura === 'm' ? ' selected' : ''}>Metros (m)</option><option value="ft"${u.altura === 'ft' ? ' selected' : ''}>Pies (ft)</option></select></label>
          <label class="v3-field"><span>Viento</span><select data-unidad="viento"><option value="kmh"${u.viento === 'kmh' ? ' selected' : ''}>km/h</option><option value="kn"${u.viento === 'kn' ? ' selected' : ''}>Nudos (kn)</option><option value="ms"${u.viento === 'ms' ? ' selected' : ''}>m/s</option></select></label>
          <label class="v3-field"><span>Temperatura</span><select data-unidad="temp"><option value="c"${u.temp === 'c' ? ' selected' : ''}>Celsius (°C)</option><option value="f"${u.temp === 'f' ? ' selected' : ''}>Fahrenheit (°F)</option></select></label>
        </div>
      </section>

      <section class="v3-card v3-ajustes-block" aria-label="Tema y spot por defecto">
        <div class="v3-ajustes-row">
          <div><b>Tema</b><span class="v3-fine">Oscuro por defecto; claro opcional.</span></div>
          <button type="button" class="v3-btn" id="a-tema">${tema === 'dark' ? 'Oscuro · cambiar a claro' : 'Claro · cambiar a oscuro'}</button>
        </div>
        <div class="v3-ajustes-row">
          <div><b>Spot por defecto</b><span class="v3-fine">Se usa al abrir la portada.</span></div>
          <label class="v3-select-inline"><select id="a-home"><option value="">Automático (Planetario)</option>${SPOTS.map((s) => `<option value="${esc(s.id)}"${s.id === home ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
        </div>
      </section>

      <section class="v3-ajustes-links" aria-label="Accesos">
        <button type="button" class="v3-card v3-ajustes-link" id="a-avisos"><b>Avisos</b><span>Abrir el panel de notificaciones</span></button>
        <a class="v3-card v3-ajustes-link" href="data/MeteoSurf_Historico_Calibracion.xlsx" download><b>Descargar histórico</b><span>Boyas y previsiones (Excel)</span></a>
        <button type="button" class="v3-card v3-ajustes-link" id="a-instalar"><b>Instalar app</b><span>${typeof window !== 'undefined' && window.__mscInstallPrompt ? 'Añádela a tu dispositivo' : 'Usa el menú del navegador: Añadir a la pantalla de inicio'}</span></button>
      </section>

      <nav class="v3-ajustes-links" aria-label="Más secciones">
        <a class="v3-card v3-ajustes-link" href="#/equipo"><b>Mi equipo</b><span>Tus tablas</span></a>
        <a class="v3-card v3-ajustes-link" href="#/diario"><b>Diario</b><span>Tus sesiones</span></a>
        <a class="v3-card v3-ajustes-link" href="#/ventanas"><b>Mejores ventanas</b><span>Próximos 7 días</span></a>
        <a class="v3-card v3-ajustes-link" href="votar.html"><b>Reportar sesión</b><span>Formulario completo</span></a>
      </nav>

      ${creditos()}
      ${ctx.footer ? ctx.footer() : ''}
    </div>`;

    view.querySelectorAll('[data-unidad]').forEach((sel) => sel.addEventListener('change', () => {
      setUnidades({ [sel.dataset.unidad]: sel.value });
    }));
    view.querySelector('#a-tema')?.addEventListener('click', () => {
      guardarTema(temaActual() === 'dark' ? 'light' : 'dark');
      pintar();
    });
    view.querySelector('#a-home')?.addEventListener('change', (e) => { guardarHomeSpot(e.target.value); });
    view.querySelector('#a-avisos')?.addEventListener('click', (e) => { openNotificacionesPanel(e.currentTarget); });
    view.querySelector('#a-instalar')?.addEventListener('click', async (e) => {
      const prompt = window.__mscInstallPrompt;
      if (!prompt) return;
      try {
        prompt.prompt();
        await prompt.userChoice;
      } catch { /* el navegador no lo permite */ }
      window.__mscInstallPrompt = null;
      if (e.currentTarget) e.currentTarget.querySelector('span').textContent = 'Usa el menú del navegador: Añadir a la pantalla de inicio';
    });
  };
  pintar();
}
