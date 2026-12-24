# Tarea W1 — Web: portada "Ahora" y ficha de spot al estilo v3

Lee antes `specs/rediseno-v3/00-diseno-v3.md` (obligatorio) y `NOTAS-IA.md`.

## OBJETIVO
Rediseñar la portada `#/ahora` y la ficha `#/spot/:id` con el lenguaje v3
(tarjetas con foto y tira por horas, héroe con condiciones grandes, pestañas de
día con pico, barras de 24 h sincronizadas con "Qué explica la nota"),
conservando TODAS las funciones actuales de ambas vistas.

## CONTEXTO
- `js/app.js`: `renderAhora()` (línea ~447), `getSpotNowData()` (~295),
  `renderHeroNowCard()`, `renderLocalCardNow()`, `renderSpot()` (~1379),
  `nowPanel()`, `humanSummary()`, `miniHoursStrip()`, `drawDay()`, `barChart()`,
  `hourlyTable()`, `tideChart()`, `nearbySpots()`, `renderSpotPhoto()`, `wetsuit()`.
- Datos por hora `f.hours[i]`: `time`, `rating`, `surf {min,mid,max}`, `swells[0] {h,t,dir}`,
  `windSpeed`, `gust`, `wind {key,txt,direction}`, `windDirTxt`, `tide`, `sst`, `period`.
  Días `f.days[i]`: `date`, `rating` y sus horas. `nowIndex(hours)` da la hora actual.
  `tideExtremes(hours)` da pleamares/bajamares. Mira el código para confirmar nombres.
- Spot: `name`, `zoneName`, `lat`, `lon`, `facing`, `bottom`, `bestTide`, `bestSwell`,
  `bestWind`, `level`, `hazards`, `desc`, `photo {thumb,author,license,title}`.
- Distancia: hay `distanceTo(spot, pos)` y `sortSpots()`; la geolocalización solo
  si el usuario la pide (botón "Cerca de mí"); por defecto distancia desde Planetario.

## ARCHIVOS
- Nuevo `js/v3-ui.js`: funciones PURAS que devuelven HTML (sin tocar el DOM):
  `badge(rating)`, `stripHours(hours, {step:3, nowIdx})` (8 casillas 00-21 del día),
  `spotCard(spot, f, {distKm})`, `statsBlock(items)`, `dayTabs(days, sel)`,
  `bars24(hours, selIdx)`, `driversGrid(hour)` (ola, viento, marea, periodo,
  agua, mar de fondo con dirección), `factsList(spot)`, `faqSpot(spot, f)`.
  Exporta también `escHtml`. Debe importarse sin navegador (Node) para las pruebas.
- Nuevo `tests/v3-ui.test.mjs` con `node:test`: badge con null → "Sin datos";
  strip con huecos → casillas `is-na`; driversGrid sin `sst` → "Sin dato";
  ninguna salida contiene "undefined" ni "NaN".
- `js/app.js`: SOLO `renderAhora`, `renderSpot` y sus ayudantes de render de
  esas dos vistas. NO toques `route()`, `init()`, la cabecera, el tabbar ni `index.html`
  (otro worker los toca en paralelo).
- `css/v3.css`: añadir reglas al final si hacen falta.
- `sw.js`: añadir `./js/v3-ui.js` a `SHELL`.

## PROHIBIDO
Tocar `js/forecast.js`, `js/physics.js`, `js/nowcast.js`, `js/cams.js`, `backend/`,
`route()`, `index.html`, `surfline-mobile/`. Quitar funciones existentes. Inventar
datos (p. ej. aparcamientos, socorristas o horarios que no estén en `spots.js`).
Usar lima/amarillo neón como acento. Emojis.

## PASOS
1. Portada `#/ahora`, de arriba abajo:
   a. Fila superior "Spots de Castellón" con selector de orden (Mejor ahora / Cerca
      de mí / Favoritos) y carrusel `.v3-carousel` con TODOS los spots como
      `.v3-spotcard` (foto `spot.photo.thumb` vía `miniatura()`, distancia, insignia de
      nota ahora, nombre, zona y tira de hoy en 3 h). Tocar → `#/spot/<id>`.
   b. Héroe del spot elegido (el selector "Tu spot"/`home_spot` actual se conserva):
      foto o cámara (la cámara en directo y su póster/reproducción actual se
      conservan), título grande, frase resumen (`recomendacion`), bloque `.v3-stats`
      OLA (rango + estado corto) · VIENTO (km/h + Terral/Mar...) · MAREA (nivel + subiendo/bajando
      si se puede calcular con la hora siguiente), y debajo AGUA (sst °C) y PERIODO.
   c. "Próximas horas" con `bars24` de las próximas 24 h y `driversGrid` sincronizado.
   d. Se conservan: "Otras opciones en Castellón", "Si compensa alejarse", botones
      Ver spot / Cámara en directo / Rewind / Previsión detallada, Mapa AEMET con
      reproductor, observaciones reales, favoritos (marcar/desmarcar), aviso de
      antigüedad. Rediséñalos con las clases v3 pero no los quites.
2. Ficha `#/spot/:id`:
   a. Héroe `.v3-hero` con la foto, migas `Castellón › zoneName › name`, nombre en
      `.v3-title`, botón Favorito, botón "Cómo llegar" (enlace a
      `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>` en pestaña nueva)
      y botón Compartir (usa el compartir existente si lo hay; si no, `navigator.share`
      con fallback al portapapeles). Bloque `.v3-stats` OLA · VIENTO · MAREA encima de la foto (abajo).
   b. Debajo: pestañas de día `.v3-daytabs` (Hoy, Mañana, luego `sáb 27`...) con pico
      de cada día (mejor nota + hora). Al elegir día se actualizan barras y tabla.
   c. `bars24` del día elegido + `driversGrid` de la hora tocada (por defecto la hora
      actual si es hoy, si no la del pico). Teclado: flechas izquierda/derecha.
   d. Texto "Resumen del día" generado con datos reales (pico, mejor ventana, viento,
      marea, agua y traje recomendado con `wetsuit()`).
   e. Se conservan TODAS las pestañas y paneles actuales (Ahora, Horas, 16 días,
      Fotos, Spot), la cámara y su selector, Rewind y su calendario, "Condiciones
      similares", tabla horaria, viento por horas, marea con pleamar/bajamar,
      tendencia de 16 días, galería de fotos con visor, ficha del spot, brújula,
      spots cercanos (ahora como `.v3-carousel` de `spotCard`) y el gesto de deslizar
      para volver. Restílalos.
   f. Ficha del spot como `.v3-facts`: Orientación, Fondo, Mejor marea, Mejor mar,
      Mejor viento, Nivel, Peligros, Coordenadas. Solo campos existentes.
   g. Al final `.v3-faq` "Preguntas frecuentes" generadas con datos: ¿Cómo está hoy
      <spot>?, ¿Cuál es la mejor hora hoy?, ¿Qué traje me pongo?, ¿Con qué mar y viento
      funciona? (respuestas desde forecast y spots.js, con "Sin dato" si faltan).
3. Ejecuta las pruebas de la guía común + `node --test tests/v3-ui.test.mjs`.
4. Capturas 390 px y 1440 px de `#/ahora`, `#/spot/Planetario`, `#/spot/Voramar` en
   tema oscuro y claro. Revisa que no haya scroll horizontal ni errores de consola.
5. Commits en tu rama con mensajes en español. Termina con `worker_done` resumiendo
   qué cambiaste, pruebas y rutas de capturas.

## ACEPTACION
- Todas las pruebas pasan; `node --check js/app.js js/v3-ui.js` sin errores.
- Capturas sin scroll horizontal ni errores de consola en móvil y escritorio.
- Ninguna función de la lista de FUNCIONES.md/DISENO.md de estas vistas se ha perdido.
- Ningún texto visible "undefined", "NaN" ni "null".
