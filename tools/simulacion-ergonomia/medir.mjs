// medir.mjs — Mide en un navegador real la ergonomía móvil de cada tarea. [VERIFICADO]
// Uso: node tools/simulacion-ergonomia/medir.mjs [url-base] [salida.json]
// Necesita Playwright (global en %APPDATA%/npm) y Chrome del sistema.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] || 'http://localhost:8765/';
const salida = process.argv[3] || path.join(dir, 'mediciones.json');
const { tareas } = JSON.parse(fs.readFileSync(path.join(dir, 'tareas.json'), 'utf8'));
const pw = await import('playwright').catch(() => import(pathToFileURL(path.join(process.env.APPDATA, 'npm/node_modules/playwright/index.mjs')).href));
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));

export const DISPOSITIVOS = {
  'android-360': { width: 360, height: 780, dpr: 3 },
  'iphone-se-375': { width: 375, height: 667, dpr: 2 },
  'iphone-390': { width: 390, height: 844, dpr: 3 },
  'iphone-max-430': { width: 430, height: 932, dpr: 3 }
};

const browser = await pw.chromium.launch(chrome ? { executablePath: chrome } : {});
const res = { fecha: new Date().toISOString(), base, dispositivos: {}, rutas: {} };

for (const [disp, v] of Object.entries(DISPOSITIVOS)) {
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'es-ES', serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('msc_onboarded', '1'); localStorage.setItem('msc_onboarding_done', '1'); } catch {} });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message.slice(0, 200)));
  res.dispositivos[disp] = {};
  const rutasHechas = new Set();
  for (const t of tareas) {
    const t0 = Date.now();
    await page.goto('about:blank');
    await page.goto(base + t.ruta, { waitUntil: 'domcontentloaded' });
    let m = null;
    if (Array.isArray(t.pasos) && t.pasos.length) {
      for (const paso of t.pasos) {
        try { await page.waitForSelector(paso, { timeout: 6000 }); await page.click(paso); await page.waitForTimeout(250); } catch {}
      }
    }
    for (let i = 0; i < 24 && !m; i++) {
      await page.waitForTimeout(500);
      m = await page.evaluate((sels) => {
        const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
        for (const s of sels) {
          for (const el of document.querySelectorAll(s)) {
            const plegado = el.closest('details:not([open])');
            if (plegado) plegado.open = true;
            if (!visible(el)) { if (plegado) plegado.open = false; continue; }
            window.scrollTo(0, 0);
            const r = el.getBoundingClientRect();
            const tab = document.querySelector('.tabbar');
            const tabH = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().height : 0;
            const util = innerHeight - tabH;
            const necesario = Math.max(0, r.top + Math.min(r.height, 140) - util);
            if (plegado) plegado.open = false;
            return { selector: s, top: Math.round(r.top), alto: Math.round(r.height), scrollPx: Math.round(necesario), plegado: !!plegado, panelOculto: false };
          }
        }
        return null;
      }, t.objetivo);
    }
    res.dispositivos[disp][t.id] = m ? { ...m, ms: Date.now() - t0 } : { noEncontrado: true, ms: Date.now() - t0 };
    if (!rutasHechas.has(t.ruta)) {
      rutasHechas.add(t.ruta);
      const g = await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('details:not([open])'); };
        const inter = [...document.querySelectorAll('a[href], button, select, input, [role="tab"], [tabindex="0"]')].filter(vis);
        const pequenos = inter.filter((el) => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 36 && !el.closest('.leaflet-container'); })
          .map((el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40));
        const textos = [...document.querySelectorAll('body *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2) && vis(el));
        const textoPeq = textos.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 11).length;
        const malos = /\b(undefined|NaN|null)\b/.test(document.body.innerText);
        return { pantallas: +(document.documentElement.scrollHeight / innerHeight).toFixed(2), overflowX: document.documentElement.scrollWidth > innerWidth + 1, pequenos: pequenos.length, ejemplosPequenos: [...new Set(pequenos)].slice(0, 8), textoPequeno: textoPeq, textoMalo: malos };
      });
      (res.rutas[t.ruta] ??= {})[disp] = { ...g, errores: [...new Set(errores)].slice(0, 5) };
      errores.length = 0;
    }
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(salida, JSON.stringify(res, null, 2));
const linea = (r) => Object.entries(res.rutas[r]).map(([d, g]) => `${d}:${g.pantallas}p${g.overflowX ? ' OVERFLOW' : ''}${g.errores.length ? ' ERR' : ''}${g.textoMalo ? ' TEXTO-MALO' : ''} peq${g.pequenos}`).join(' ');
for (const r of Object.keys(res.rutas)) console.log(r.padEnd(20), linea(r));
for (const t of tareas) {
  const v = res.dispositivos['iphone-390'][t.id];
  console.log(t.id.padEnd(22), v.noEncontrado ? 'NO ENCONTRADO' : `scroll ${v.scrollPx}px${v.plegado ? ' (plegado)' : ''} via ${v.selector}`);
}
