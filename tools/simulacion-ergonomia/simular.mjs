// simular.mjs — 1000 usuarios sintéticos durante 3 años usando las mediciones reales. [SIMULADO]
// No son usuarios reales: personas sintéticas con semilla fija. Las fricciones salen de
// mediciones.json (navegador real) y de umbrales de tolerancia explícitos por perfil.
// Uso: node tools/simulacion-ergonomia/simular.mjs [mediciones.json] [usuarios=1000] [semanas=156]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const med = JSON.parse(fs.readFileSync(process.argv[2] || path.join(dir, 'mediciones.json'), 'utf8'));
const N = +(process.argv[3] || 1000), SEMANAS = +(process.argv[4] || 156);
const { tareas } = JSON.parse(fs.readFileSync(path.join(dir, 'tareas.json'), 'utf8'));

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261225);
const pick = (pesos) => { const tot = Object.values(pesos).reduce((a, b) => a + b, 0); let x = R() * tot; for (const [k, w] of Object.entries(pesos)) { if ((x -= w) <= 0) return k; } return Object.keys(pesos)[0]; };

// Estacionalidad mediterránea (ene..dic): más mar de oct a abr, más turistas en verano.
const OLEAJE = [1.3, 1.25, 1.2, 1.05, 0.8, 0.55, 0.45, 0.5, 0.85, 1.2, 1.35, 1.35];
const TURISMO = [0.5, 0.5, 0.7, 0.9, 1.0, 1.4, 1.8, 1.9, 1.2, 0.8, 0.5, 0.6];

// Perfiles: peso, sesiones/semana, tolerancia (pantallas de scroll y toques extra antes de
// quejarse), sensibilidad a botones pequeños y a texto pequeño, mezcla de tareas.
const PERFILES = {
  principiante: { peso: 25, ses: 1.2, tolScroll: 0.8, tolToques: 1, peq: 0.5, texto: 0.4, mezcla: { 'ahora-condiciones': 5, 'ahora-proximas-horas': 3, 'spot-mejor-hora': 3, 'ahora-camara': 3, 'equipo-encaje': 1.5, 'spot-manana': 2, favorito: 0.5, 'ajustes-unidades': 0.2 } },
  local: { peso: 25, ses: 3, tolScroll: 1.2, tolToques: 2, peq: 0.3, texto: 0.3, mezcla: { 'ahora-condiciones': 6, 'ahora-camara': 4, 'ahora-otro-spot': 3, 'spot-mejor-hora': 3, 'spot-manana': 3, 'ventanas-mejor': 2, 'spot-rewind': 1.5, 'diario-apuntar': 1.2, 'mapa-notas': 1 } },
  experto: { peso: 12, ses: 3.5, tolScroll: 2, tolToques: 3, peq: 0.2, texto: 0.2, mezcla: { 'spot-tabla': 4, 'spot-marea': 2, 'ventanas-mejor': 3, 'spot-mejor-hora': 3, 'mapa-notas': 2, 'diario-apuntar': 2, 'spot-condiciones': 3, 'jornada-comparar': 1 } },
  escuela: { peso: 10, ses: 4, tolScroll: 1.5, tolToques: 2, peq: 0.3, texto: 0.3, mezcla: { 'jornada-comparar': 5, 'ventanas-mejor': 4, 'spot-mejor-hora': 3, 'spot-manana': 3, 'spot-condiciones': 2, 'camaras-lista': 2 } },
  kite: { peso: 8, ses: 2, tolScroll: 1.2, tolToques: 2, peq: 0.3, texto: 0.3, mezcla: { 'spot-condiciones': 4, 'mapa-notas': 3, 'spot-mejor-hora': 3, 'spot-manana': 2, 'ajustes-unidades': 0.5 } },
  turista: { peso: 12, ses: 1, tolScroll: 0.6, tolToques: 1, peq: 0.5, texto: 0.5, mezcla: { 'ahora-condiciones': 5, 'ahora-otro-spot': 4, 'mapa-notas': 3, 'ahora-camara': 3, 'camaras-lista': 1 } },
  mayor: { peso: 8, ses: 1.5, tolScroll: 1, tolToques: 1, peq: 1, texto: 1, mezcla: { 'ahora-condiciones': 5, 'ahora-camara': 4, 'spot-manana': 2, 'spot-condiciones': 2, favorito: 0.5 } }
};
const DISPS = { 'android-360': 0.38, 'iphone-se-375': 0.12, 'iphone-390': 0.35, 'iphone-max-430': 0.15 };

const rutaDe = Object.fromEntries(tareas.map((t) => [t.id, t]));
const quejas = {}; const porCat = {}; const porDisp = {};
let sesiones = 0, tareasHechas = 0;
const anotar = (tarea, cat, disp, detalle) => {
  const k = `${tarea} · ${cat}`;
  (quejas[k] ??= { tarea, cat, n: 0, disp: {}, detalle }).n++;
  quejas[k].disp[disp] = (quejas[k].disp[disp] || 0) + 1;
  porCat[cat] = (porCat[cat] || 0) + 1; porDisp[disp] = (porDisp[disp] || 0) + 1;
};

const usuarios = Array.from({ length: N }, (_, i) => {
  const perfil = pick(Object.fromEntries(Object.entries(PERFILES).map(([k, v]) => [k, v.peso])));
  return { id: i, perfil, disp: pick(DISPS), alta: Math.floor(R() * SEMANAS * 0.6), molestia: 0, activo: true, baja: null, quejasVistas: new Set() };
});

for (let sem = 0; sem < SEMANAS; sem++) {
  const mes = Math.floor((sem % 52) / 52 * 12);
  for (const u of usuarios) {
    if (!u.activo || sem < u.alta) continue;
    const P = PERFILES[u.perfil];
    const estac = u.perfil === 'turista' ? TURISMO[mes] : OLEAJE[mes];
    let nses = P.ses * estac; nses = Math.floor(nses) + (R() < nses % 1 ? 1 : 0);
    for (let s = 0; s < nses; s++) {
      sesiones++;
      const ntar = 1 + (R() < 0.45 ? 1 : 0) + (R() < 0.15 ? 1 : 0);
      for (let k = 0; k < ntar; k++) {
        const tid = pick(P.mezcla); const t = rutaDe[tid]; tareasHechas++;
        const m = med.dispositivos[u.disp]?.[tid];
        const g = med.rutas[t.ruta]?.[u.disp] || {};
        const alto = { 'android-360': 780, 'iphone-se-375': 667, 'iphone-390': 844, 'iphone-max-430': 932 }[u.disp];
        let friccion = 0;
        if (!m || m.noEncontrado) { anotar(tid, 'no encuentra la función', u.disp, t.ruta); friccion += 3; }
        else {
          const pantallas = m.scrollPx / alto;
          const tol = P.tolScroll * (0.75 + R() * 0.5);
          if (t.debeVerSin && m.scrollPx > 0) { anotar(tid, 'lo principal no se ve sin desplazar', u.disp, `${m.scrollPx}px`); friccion += 1.5; }
          else if (pantallas > tol) { anotar(tid, 'demasiado scroll', u.disp, `${(pantallas).toFixed(1)} pantallas`); friccion += pantallas - tol; }
          const toques = (t.toquesBase || 0) + (m.plegado ? 1 : 0);
          if (toques > P.tolToques + 1) { anotar(tid, 'demasiados toques', u.disp, `${toques} toques`); friccion += 0.5; }
          if (m.ms > 7000 && R() < 0.5) { anotar(tid, 'tarda en cargar', u.disp, `${(m.ms / 1000).toFixed(1)} s`); friccion += 0.5; }
        }
        if (g.overflowX) { anotar(tid, 'la página se mueve de lado', u.disp, t.ruta); friccion += 1; }
        if (g.textoMalo) { anotar(tid, 'aparece undefined/NaN', u.disp, t.ruta); friccion += 1; }
        if (g.errores?.length && R() < 0.3) { anotar(tid, 'error de la página', u.disp, g.errores[0]); friccion += 1; }
        if (g.pequenos > 3 && R() < P.peq * Math.min(1, g.pequenos / 15)) { anotar(tid, 'botones pequeños', u.disp, (g.ejemplosPequenos || []).slice(0, 3).join(' | ')); friccion += 0.4; }
        if (g.textoPequeno > 10 && R() < P.texto * Math.min(1, g.textoPequeno / 60)) { anotar(tid, 'texto pequeño', u.disp, `${g.textoPequeno} textos < 11 px`); friccion += 0.3; }
        u.molestia = u.molestia * 0.97 + friccion;
      }
    }
    // Baja: probabilidad base (vida normal) + por molestia acumulada.
    const pBaja = 0.004 + Math.min(0.2, u.molestia * 0.01);
    if (R() < pBaja) { u.activo = false; u.baja = sem; }
  }
}

const activos = usuarios.filter((u) => u.activo).length;
const bajasMolestia = usuarios.filter((u) => !u.activo && u.molestia > 2).length;
const lista = Object.values(quejas).sort((a, b) => b.n - a.n);
const porMil = (n) => +(n / sesiones * 1000).toFixed(2);
const out = { aviso: '[SIMULADO] Usuarios sintéticos; fricciones basadas en mediciones [VERIFICADO] de ' + med.fecha, usuarios: N, semanas: SEMANAS, sesiones, tareas: tareasHechas,
  quejasTotales: lista.reduce((a, q) => a + q.n, 0), quejasPorMilSesiones: porMil(lista.reduce((a, q) => a + q.n, 0)), activosAlFinal: activos, bajasPorMolestia: bajasMolestia,
  porCategoria: porCat, porDispositivo: porDisp, top: lista.slice(0, 25).map((q) => ({ ...q, porMil: porMil(q.n) })) };
fs.writeFileSync(path.join(dir, 'resultados.json'), JSON.stringify(out, null, 2));
console.log(`[SIMULADO] ${N} usuarios · ${SEMANAS} semanas · ${sesiones} sesiones · quejas/1000 sesiones: ${out.quejasPorMilSesiones} · activos al final: ${activos} · bajas por molestia: ${bajasMolestia}`);
for (const q of out.top.slice(0, 15)) console.log(String(q.porMil).padStart(7), q.tarea.padEnd(22), q.cat.padEnd(36), q.detalle || '');
