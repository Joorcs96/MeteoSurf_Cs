# Rediseño v3 — guía común para todos los workers (25/12/2026)

Referencia funcional: app y web de 4Shor (https://4shor.app). Copiamos IDEAS y
FUNCIONES, nunca su marca, textos, logos, colores ni imágenes. Nuestra identidad:
MeteoSurf Cs, azul marino profundo + acento aguamarina `#34e0c8` (4Shor usa lima:
prohibido usar lima/amarillo neón como acento).

Capturas de referencia (solo mirar): `C:/Users/Jordi/orca/90_TEMPORAL/meteosurf/4shor-ref/`
(`movil-voramar-full.png`, `escritorio-voramar.png`, `movil-home.png`).

## Lo que define el estilo
1. Oscuro por defecto (`data-theme="dark"`), claro opcional con el botón Tema. Ya hecho en `css/v3.css`.
2. Cifras grandes y gruesas (`.v3-num`), rótulos pequeños en mayúsculas espaciadas (`.v3-eyebrow`).
3. Tarjetas de spot con foto, distancia arriba a la izquierda, insignia de nota arriba
   a la derecha, nombre abajo sobre la foto y una **tira de colores por horas** debajo.
4. Héroe con foto del spot, migas (Costa de Castellón › Zona › Spot), título grande y
   bloque de "Condiciones ahora" en 3 columnas grandes: OLA · VIENTO · MAREA.
5. Pestañas de día (Hoy, Mañana, sáb 27...) con el pico del día (mejor nota y hora).
6. Barras de 24 h por nota: al tocar una barra se actualiza el bloque
   "Qué explica la nota" (ola, viento, marea, periodo, agua, mar de fondo) de esa hora.
7. Mucho aire, bordes 12-18 px, sin emojis ni símbolos tipo check en la web.

## Nota (NO cambia la escala)
La nota es la de siempre: `h.rating` entero 0-7 con `RATINGS[r].label`
(Plato, Muy malo, Malo, Malo-Regular, Regular, Regular-Bueno, Bueno, Épico).
Color: clase `r0`...`r7` (pone `--rc`). Insignia:
`<span class="v3-badge r5"><b>5</b>Regular-Bueno</span>`. Sin dato: `r-na`, texto "Sin datos".
Prohibido convertir a 0-100 ni tocar `js/forecast.js`, `js/physics.js`, `js/nowcast.js`
ni `backend/` (motor calibrado; lo vigila `scripts/test_calibracion.mjs`).

## Componentes CSS ya disponibles en `css/v3.css`
`.v3-card .v3-section .v3-section-head .v3-link .v3-badge .v3-strip .v3-carousel
.v3-spotcard .v3-stats/.v3-stat .v3-hero .v3-crumbs .v3-daytabs/.v3-daytab .v3-bars
.v3-bars-axis .v3-btn(.primary) .v3-chip .v3-facts .v3-faq .v3-num .v3-eyebrow .v3-title .v3-sub`.
Puedes añadir reglas nuevas AL FINAL de `css/v3.css` con prefijo `.v3-`. No borres
reglas de `app.css`/`sistema.css`.

## Reglas del proyecto (obligatorias)
- Español sencillo y con tildes correctas en todo texto visible. Sin emojis.
- Dato ausente = "Sin dato" o "–", nunca 0 ni NaN ni undefined.
- Unidades: altura con coma y 1 decimal (`0,8 m`), periodo `9 s`, viento `15 km/h`.
- Nada de scripts en línea (CSP). Si añades un JS nuevo, añádelo a `SHELL` en `sw.js`.
- Sin dependencias nuevas en la web (no hay build). JS módulos ES nativos.
- Sin scroll horizontal de página en 390 px (solo carruseles/tablas con scroll propio).
- `prefers-reduced-motion` respetado. Foco visible. Botones táctiles >= 44 px.
- No borrar funciones existentes: la lista está en `FUNCIONES.md` y `DISENO.md`.
- Commits pequeños en tu rama. Nunca `push --force`, nunca `reset --hard`, nunca `.bak-*`.

## Pruebas que deben seguir pasando (web)
```
node --test tests/jornada.test.mjs
node js/test_notificaciones.mjs
node scripts/test_calibracion.mjs
for f in tools/test_*.js; do node "$f"; done
node tools/simulacion-12m/verificar-resultados.mjs && git restore tools/simulacion-12m
```
Servidor local: `python -m http.server 8765` en la raíz.
Capturas de comprobación (Chrome del sistema, Playwright global):
`MSYS_NO_PATHCONV=1 node C:/Users/Jordi/orca/90_TEMPORAL/meteosurf/scripts/capturas-web.mjs <carpeta-salida> http://localhost:<puerto>/ '#/ahora' '#/spot/Planetario'`
(imprime `SCROLL-HORIZONTAL` y `ERRORES` si los hay). Guarda capturas SOLO en
`C:/Users/Jordi/orca/90_TEMPORAL/meteosurf/capturas-v3/<tu-tarea>/`.
