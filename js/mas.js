// mas.js — Hoja inferior "Más" del móvil y captura del prompt de instalación PWA.
import { openNotificacionesPanel } from './notificaciones.js';

const MAS_PAGINAS = new Set(['jornada', 'prevision', 'favoritos', 'equipo', 'diario', 'asistente', 'ajustes', 'calendario', 'pro']);

export function initMas() {
  const sheet = document.getElementById('mas-sheet');
  const abridor = document.querySelector('[data-mas]');
  if (!sheet || !abridor) return;

  let ultimoFoco = null;
  const abrir = () => {
    ultimoFoco = document.activeElement;
    if (typeof sheet.showModal === 'function') {
      if (!sheet.open) sheet.showModal();
    } else {
      sheet.setAttribute('open', '');
    }
    sheet.querySelector('[data-mas-cerrar]')?.focus();
  };
  const cerrar = () => {
    if (typeof sheet.close === 'function' && sheet.open) sheet.close();
    else sheet.removeAttribute('open');
  };

  abridor.addEventListener('click', abrir);
  sheet.querySelector('[data-mas-cerrar]')?.addEventListener('click', cerrar);
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) cerrar();
  });
  sheet.addEventListener('close', () => {
    if (ultimoFoco && typeof ultimoFoco.focus === 'function') ultimoFoco.focus();
  });
  sheet.addEventListener('cancel', () => { /* Escape: el navegador cierra el dialog */ });
  sheet.querySelectorAll('a').forEach((a) => a.addEventListener('click', cerrar));
  sheet.querySelector('[data-mas-avisos]')?.addEventListener('click', (e) => {
    cerrar();
    openNotificacionesPanel(abridor);
    e.preventDefault();
  });

  const syncMas = () => {
    const page = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'ahora';
    abridor.classList.toggle('active', MAS_PAGINAS.has(page));
  };
  window.addEventListener('hashchange', syncMas);
  syncMas();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__mscInstallPrompt = e;
  });
  window.addEventListener('appinstalled', () => { window.__mscInstallPrompt = null; });
}

initMas();
