# NOTAS-IA · MeteoSurf_Cs

Resumen vigente (máx. 80 líneas). El detalle completo de cada tema está en `docs/notas-ia-historico.md`: búscalo con `rg`.

## Datos básicos
- Web: https://joorcs96.github.io/MeteoSurf_Cs/ (GitHub Pages, rama `main`, raíz). Repo público Joorcs96/MeteoSurf_Cs: cero claves.
- Sin build: `index.html`, `css/`, `js/`, `sw.js`, `webcams.json`. Al cambiar js/css, subir la versión de `CACHE` en `sw.js`.
- App móvil en `surfline-mobile/` (Expo 58), reloj en `meteosurf-wearos/`, avisos push en `worker/` (Cloudflare).
- Local: `python -m http.server 8765`. Temporales y capturas en `C:/Users/Jordi/orca/90_TEMPORAL/meteosurf/`.
- `main` recibe commits automáticos cada hora: `git fetch` antes de todo y nunca reescribir su historial.

## Pruebas (CI: `.github/workflows/pruebas.yml`, en cada PR y en `main`)
- Web: `node --test tests/jornada.test.mjs`, `node js/test_notificaciones.mjs`, `node scripts/test_calibracion.mjs`, cada `tools/test_*.js` y `node tools/simulacion-12m/verificar-resultados.mjs` (reescribe fechas en dos JSON: `git restore tools/simulacion-12m`).
- Python: `python -m unittest` con `backend.test_*`, `tests.test_webcam_verifier` y `scripts.test_{realtime,historico_datos,rewind,vigilante,ui_responsive}`. `unittest discover` no sirve.
- Worker: `npm ci && npm test` en `worker/`. Móvil: `npm ci`, `npx tsc --noEmit` y las simulaciones con `tsconfig.pruebas.json`.
- Fuera de la CI porque usan cámaras en directo: `tools/test_directos_y_mapa.mjs` (`--iphone`, `--android`, `--map-only`), `tools/test_tab_buffer_reconnect.mjs`, `tools/test_catalogo_webcams.mjs` y las E2E de la vigía (con ventana). Lanzarlas de una en una: en paralelo Open-Meteo limita y fallan por tiempo.
- Si `tsc` falla en local por la ruta `/spot/...`, es `surfline-mobile/.expo/types/router.d.ts` viejo (generado, fuera de git): se regenera con `expo start`.

## Tareas automáticas (GitHub Actions)
- Todas publican con `scripts/publicar_datos.sh`: rebase y reintento si otra se adelanta; si hay conflicto real, falla sin forzar.
- Open-Meteo devuelve 429 a las IP compartidas de GitHub: `backend/actualizar_prevision.py` y `scripts/rewind.py` esperan y reintentan (rewind con tope total de 210 s).
- GitHub retrasa los cron: el horario de `realtime.yml` se ejecuta en la práctica unas 4 veces al día. Ver DUDAS.
- Los clips Rewind se graban de 8 a 20 h de Madrid y solo con olas suficientes. En local no subir nada a las releases.

## Preferencias de Jordi
- Como Surfline, con los spots de Castellón; móvil primero, profesional, directo, poco texto. Sin emojis ni símbolos tipo check en la web.
- Planetario es el spot por defecto (39.9784738, 0.0265750, junto al dique norte).
- Escala mediterránea: 0,5-0,7 m con poco viento ya es buen baño; periodo 4-6 s es normal.
- Cada cambio verificado en móvil y escritorio se publica en `main`; lo que no esté listo se queda en su rama.
- Cámaras: cero gasto de IA y cero procesos en el portátil.

## Previsión y calidad
- Open-Meteo marine por spot (`seaLat/seaLon`) y GFS-Wave para los días 11-16. ECMWF WAM solo contrasta; no cubre Vinaròs ni Peñíscola.
- Hay dos motores: la web (`js/forecast.js`, `js/physics.js`, v3, 1-7) manda; el backend (`backend/motor_fisica.py`, heredado, 0-5) llena `historico_olas.csv`. No unificarlos sin Jordi (DUDAS 1).
- Techos de nota por altura en rompiente: por debajo de 0,35 m nunca pasa de "Muy malo". Plato real = 0; sin datos = `null`.
- Viento efectivo con rachas; un solo tramo de castigo por viento de mar. Periodo: solo penaliza por debajo de 4 s.
- Nowcast: boya de hace 3 h o menos, razón limitada a [0.7, 1.6], hasta 60 km y decae en 12 h.
- Estudios: `docs/investigacion/` (auditoría de estrellas, física de playas, API y fuentes) y `../meteosurf_research/calculos_v3/`.

## Datos reales
- Puertos del Estado, sin claves: boya de Valencia (2630), mareógrafo de Sagunto (3655; reserva Valencia 3651) y viento REMPOR de Castellón (4660, 4661...).
- La API no está documentada: valores enteros entre `factor`; `averia` y 9999 se descartan. "Propagación de Oleaje" es modelo, no boya.
- Excepción TLS limitada a la ruta de Portus; no ampliarla.
- Histórico deduplicado en `data/historico_observaciones.jsonl` y `.csv`; Excel con `scripts/exportar_excel.py`.

## Cámaras y vigía
- Turisme CV por HLS (sin token), club Surfers Castellón por IPCamLive (`data/streams.json`), Windy de respaldo. Servigroup/Skyline no permite incrustar: solo enlace.
- Una petición lenta debe comprobar `sessions.get(el)` antes de tocar el vídeo: si el usuario cambió de cámara, su resultado se descarta.
- La vigía exige persona y tabla (coco-ssd) además del detector de píxeles. No está medida con surfistas reales.
- `MediaRecorder` sin ventana da 0 bytes: las pruebas de grabación van con ventana.
- Una fuente externa nueva hay que añadirla a la CSP de `index.html`/`votar.html`. Nada de scripts en línea.

## Ramas
- Limpieza del 16/11 en `docs/ramas-limpiadas-2026-11-16.md`; integración y descartes del 24/12 en `PROGRESO.md`.
- `main` fue pisado una vez por fusiones viejas: tras fusionar, pasar siempre `scripts/test_calibracion.mjs`.

## Normas de trabajo
- 3 fallos seguidos de la misma prueba: parar, volver al último commit bueno y anotar en `DUDAS.md`.
- Revisar tildes en los textos visibles antes de publicar.

## Pendiente de Jordi
- Orientaciones medidas con OSM: La Renegà 148°, Voramar 142°, El Palaciet 143°. Permiso del club para su cámara. Probar la app en un iPhone físico. Widgets y multidioma (ver DUDAS 25/12).

## Rediseño v3 (25/12/2026)
- Oscuro por defecto (`#0b1220` + `#34e0c8`), claro opcional; `css/v3.css`, `js/v3-ui.js`, `js/unidades.js`, `ventanas.js`, `equipo.js`, `diario.js`, `ajustes.js`, `mas.js`. `CACHE` en `sw.js`: `meteosurf-cs-v61-rediseno`.
- Ergonomía: 3,31 quejas/1.000 sesiones simuladas (0 bajas, 0 `< 36 px`, 0 `overflowX`). Informe en `docs/INFORME-ERGONOMIA-V3.md`.
- Nota: `node --input-type=module -` deja la ruta en `argv[2]`, no `argv[1]`. En `localhost:8765`, usar Node (no `python -m http.server`) para pruebas Playwright concurrentes.
