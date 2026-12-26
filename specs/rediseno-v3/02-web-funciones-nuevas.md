# Tarea W2 — Web: navegación v3 y funciones nuevas (estilo 4Shor)

Lee antes `specs/rediseno-v3/00-diseno-v3.md` (obligatorio) y `NOTAS-IA.md`.

## OBJETIVO
Añadir a la web las funciones de 4Shor que nos faltan, adaptadas a Castellón y a
nuestros datos, y una navegación v3 que las haga accesibles en móvil y escritorio,
sin perder ningún destino actual.

## CONTEXTO
- Router: `route()` en `js/app.js` (~línea 247). Estado en localStorage con
  `store.get/set` (prefijo `msc_`). Previsión en `state.fc.spots[id]` con
  `hours[]` (`time`, `rating` 0-7, `surf {min,mid,max}`, `swells[0] {h,t,dir}`,
  `windSpeed`, `gust`, `wind {key,txt}`, `tide`, `sst`) y `days[]`.
- Spots y zonas: `js/spots.js` (`SPOTS`, `ZONES`). Notas: `RATINGS` en `js/forecast.js`.
- Sesiones reportadas: `votar.html` + `js/votar.js` guardan en `localStorage['msc_sessions']`.
- Mapa: `renderMap()`, `abrirHojaSpot()` en `js/app.js`, capas y partículas de
  viento en `js/mapa-capas.js` (ya existe animación de viento: consérvala).
- Avisos: `js/notificaciones.js` (panel de avisos ya existente: consérvalo).

## ARCHIVOS
- Nuevo `js/unidades.js`: preferencias de unidades guardadas en `msc_unidades`
  `{altura:'m'|'ft', viento:'kmh'|'kn'|'ms', temp:'c'|'f'}` y formateadores puros
  `fmtAltura(m, dec=1)`, `fmtRango(min,max)`, `fmtViento(kmh)`, `fmtTemp(c)`
  (coma decimal en español; null → "–"). Evento `window` `'unidades-cambiadas'`.
- Nuevo `js/ventanas.js`: vista `#/ventanas` "Mejores ventanas" = recomendaciones.
  Lógica pura `mejoresVentanas(fc, spots, {dias:7, horas:[7..20], largo:3})`: para
  cada spot y día, la franja de 3 h de luz con mejor nota mínima (desempate por ola
  media). Vista: (1) "Lo mejor de los próximos días": ranking de las 10 mejores
  ventanas (tarjeta con foto, día, hora, insignia, ola, viento) y (2) "Calendario":
  rejilla spots × 7 días; cada celda con el color de la mejor nota y su hora; tocar
  → `#/spot/<id>`. Filtros con `.v3-chip`: Zona (todas + ZONES) y Solo favoritos.
- Nuevo `js/equipo.js`: vista `#/equipo` "Mi equipo". El usuario añade tablas
  (tipo: Longboard, Tablón/Malibú, Evolutiva, Fish, Shortboard, Softboard, Paddle
  surf, Bodyboard; medida opcional en pies, volumen opcional en litros; nombre).
  Guardado en `msc_equipo`. Para cada tabla, función pura
  `encajeTabla(tipo, olaMid, periodo)` → `{nivel:'ideal'|'vale'|'justa'|'no', motivo}`
  con rangos orientativos (escribe la tabla de rangos como constante comentada, p. ej.
  Longboard ideal 0,3-1,0 m; Shortboard ideal 0,9-2,0 m...). La vista muestra, para el
  spot elegido y las próximas 48 h, qué tabla conviene y por qué, y en
  `#/ventanas` un selector "Para mi tabla" que reordena el ranking por encaje.
  Rotular siempre "Orientativo": no es una garantía de seguridad.
- Nuevo `js/diario.js`: vista `#/diario` "Diario de sesiones": lista de
  `msc_sessions` (las mismas de `votar.html`, mismo formato, sin romperlo), alta
  rápida (spot, fecha y hora, duración, tabla de `msc_equipo`, nota personal 1-5,
  comentario), estadísticas (sesiones del mes, horas, spot más surfeado) y, para
  cada sesión, las condiciones previstas de esa hora si están en `state.fc`.
  Mantén el botón "Enviar al registro" (URL de GitHub issues) y borrar sesión/todo.
- Nuevo `js/ajustes.js`: vista `#/ajustes` con Unidades, Tema (claro/oscuro),
  Spot por defecto (`home_spot`), Avisos (abre el panel de avisos existente),
  Descargar histórico (Excel existente), enlaces a Mi equipo, Diario, Ventanas,
  créditos de fuentes y fotos (`CREDITOS.md` como texto resumido) y "Instalar app"
  (prompt PWA si existe).
- `js/app.js`: SOLO `route()` (añadir rutas `ventanas`, `equipo`, `diario`,
  `ajustes`, con import dinámico de cada módulo), `renderMap()`/`abrirHojaSpot()`
  para el estilo v3 del mapa, y los formateadores `m()`, `range()`, `kmh()` para
  que usen `js/unidades.js` (misma firma; si no hay preferencia, salida idéntica a
  la actual). NO toques `renderAhora`, `renderSpot` ni sus ayudantes (otro worker).
- `index.html`: navegación. Escritorio (rail): Ahora, Jornada, Previsión, Mapa,
  Cámaras + bloque "Más": Mejores ventanas, Mis spots, Mi equipo, Diario,
  Asistente, Ajustes. Móvil (tabbar de 5): Ahora, Ventanas, Mapa, Cámaras, Más.
  "Más" abre una hoja inferior (`<dialog>` o panel accesible: foco, Escape, clic
  fuera) con: Jornada, Previsión, Mis spots, Mi equipo, Diario, Asistente, Avisos,
  Ajustes, Reportar sesión (`votar.html`). La lógica de la hoja va en `js/mas.js`
  (nada de scripts en línea). Mantén `data-nav`/`data-util`, los botones
  `data-notif`, `data-refresh`, `data-theme` y el enlace de Histórico.
- `css/v3.css`: reglas nuevas al final con prefijo `.v3-`.
- `sw.js`: añadir los JS nuevos a `SHELL` y subir `CACHE` a `meteosurf-cs-v58-funciones`.
- Pruebas nuevas `tests/v3-funciones.test.mjs` (`node:test`): `mejoresVentanas`
  (elige la franja correcta en datos sintéticos, ignora noche, salta huecos sin
  dato), `encajeTabla` (bordes de rango), formateadores de unidades (m→ft, km/h→kn,
  °C→°F, null → "–", coma decimal).
- Mapa v3: marcadores con el color de la nota ya existen; añade leyenda de la escala
  de notas (Plato → Épico), hoja inferior del spot con `badge`, tira de 3 h de hoy,
  ola, viento, marea y agua, y botón "Ver previsión". Conserva capas, 3D, AEMET y partículas.

## PROHIBIDO
Tocar `js/forecast.js`, `js/physics.js`, `js/nowcast.js`, `js/cams.js`, `backend/`,
`renderAhora`, `renderSpot`, `surfline-mobile/`. Cambiar el formato de `msc_sessions`.
Quitar destinos o botones actuales. Inventar datos. Emojis. Acento lima/amarillo.

## PASOS
1. Unidades + pruebas. 2. Ventanas + pruebas. 3. Equipo + pruebas. 4. Diario.
5. Ajustes y navegación "Más". 6. Mapa v3. 7. Pruebas completas de la guía común.
8. Capturas 390 y 1440 px, oscuro y claro, de `#/ventanas`, `#/equipo`, `#/diario`,
   `#/ajustes`, `#/mapa` y la hoja "Más" abierta; sin scroll horizontal ni errores.
9. Commits en tu rama. Termina con `worker_done` con resumen, pruebas y capturas.

## ACEPTACION
- Todas las pruebas (comunes + `tests/v3-funciones.test.mjs`) pasan.
- Todas las rutas antiguas siguen funcionando (`#/ahora`, `#/jornada`, `#/prevision`,
  `#/favoritos`, `#/mapa`, `#/camaras`, `#/asistente`, `#/calendario`, `#/pro`, `#/spot/:id`).
- Sin preferencia de unidades guardada, los textos de altura/viento son idénticos a los de antes.
- Sin "undefined", "NaN" ni "null" visibles. Sin scroll horizontal.
