# Informe de ergonomía v3 (móvil primero)

Fecha: 2026-12-25 · Rama: `feature/rediseno-v3`

> Las mediciones en navegador real (Playwright + Chromium) llevan la etiqueta `[VERIFICADO]`.
> La simulación de 1.000 usuarios sintéticos durante 3 años (156 semanas, semilla fija `20261225`) lleva la etiqueta `[SIMULADO]`: **no son usuarios reales**, sino un modelo repetible alimentado por las mediciones reales.

## 1. Evolución por rondas `[SIMULADO]` + `[VERIFICADO]`

| Métrica | Ronda 1 (antes del cierre `}` en `v3.css`) | Ronda 2 (llave `}` + límites + `11 px`) | Ronda 3 (pulido `#/jornada`) | Objetivo |
| --- | ---: | ---: | ---: | ---: |
| Sesiones simuladas (3 años) | 58.484 | 188.052 | 196.843 | — |
| Quejas / 1.000 sesiones | 593,58 | 22,10 | **3,31** | < 5 |
| Bajas por molestia | 873 | 0 | **0** | 0 |
| Usuarios activos al final | 19 | 616 | **656** | — |
| Tareas «no encuentra» (de 18) | 0 | 0 | **0** | 0 |
| Scroll horizontal (`overflowX`) | Sí en `#/ahora` y `#/spot` | No (14/14 vistas `ok`) | **No** | 0 |
| Errores JS / `undefined` / `NaN` | 0 | 0 | **0** | 0 |
| Controles `< 36 px` (9 rutas × 4 móviles) | Hasta 39 (`#/ahora`), 28 (`#/spot`) | 8 en `#/jornada`, 0 en el resto | **0 en todas** | 0 |

## 2. Causas raíz encontradas y corregidas `[VERIFICADO]`

1. **Llave `}` sin cerrar en `css/v3.css` (línea 336):** `@media (prefers-reduced-motion: reduce)` dejaba sin efecto las últimas ~250 líneas de estilos v3 de portada y ficha en navegadores normales. Al cerrarla:
   - Se reactivaron el scroll horizontal interno de las 24 barras (`.v3-hour-scroll`) y el ancho táctil de 44 px por hora.
   - Se reactivaron el orden móvil de la portada (`ahora-head` → héroe → próximas horas → carrusel), la rejilla de `.v3-drivers`, los bloques de marea y los botones de 44 px.
   - Desapareció el desbordamiento horizontal en `#/ahora` y `#/spot/Planetario`.
2. **Límites de ancho (`max-width: 100%; min-width: 0`)** en `.v3-carousel`, `.v3-daytabs`, `.v3-bars-card` y `.v3-hour-scroll`, evitando que un hijo desplazable ensanche la página.
3. **Textos `< 11 px` y controles `< 36 px`:**
   - Subidos a mínimo `11 px`: eje de barras (`.v3-bars-axis`), etiquetas de calendario (`.v3-cal-cell small`), badges (`live-badge`, `cam-live-badge`, `jr-window-badge`, `jr-kicker`, `jr-cell-label`, `jr-cell small`), `.footer` (`12 px`) y cuatro estilos en línea de `js/app.js`.
   - Subidos a mínimo `36–40 px`: enlaces del pie, `.v3-page .v3-link`, `.jr-row-more` y el selector radial de comparación en `#/jornada` (`input[type="radio"]` de 36 × 36 px).
4. **Fondo oscuro de `.cam`:** añadido `background: var(--surface-3)` para evitar el destello blanco antes de cargar el directo.
5. **Unidades coherentes (`m`/`ft`, `km/h`/`kn`/`m/s`, `°C`/`°F`):** añadido `unidadAltura()` en `js/unidades.js` y eliminados los sufijos fijos en `js/app.js`, `js/v3-ui.js`, `js/ventanas.js`, `js/diario.js` y `js/equipo.js`.

## 3. Mediciones finales en navegador real `[VERIFICADO]`

### Alturas y controles por ruta (Ronda 3)

| Ruta | android-360 | iphone-se-375 | iphone-390 | iphone-max-430 | `peq` | `overflowX` | `textoMalo` |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `#/ahora` | 2,15 p | 2,52 p | 1,99 p | 1,79 p | 0 | false | false |
| `#/spot/Planetario` | 2,02 p | 2,34 p | 1,86 p | 1,70 p | 0 | false | false |
| `#/ventanas` | 1,06 p | 1,24 p | 1,00 p | 1,00 p | 0 | false | false |
| `#/mapa` | 1,00 p | 1,00 p | 1,00 p | 1,00 p | 0 | false | false |
| `#/camaras` | 6,03 p | 7,20 p | 5,81 p | 5,53 p | 0 | false | false |
| `#/jornada` | 2,46 p | 2,87 p | 2,25 p | 1,98 p | 0 | false | false |
| `#/diario` | 1,15 p | 1,34 p | 1,06 p | 1,00 p | 0 | false | false |
| `#/equipo` | 1,06 p | 1,24 p | 1,00 p | 1,00 p | 0 | false | false |
| `#/ajustes` | 1,60 p | 1,87 p | 1,46 p | 1,23 p | 0 | false | false |

### Scroll necesario por tarea en iPhone 390 × 844

- **0 px de scroll:** `ahora-condiciones`, `ahora-proximas-horas`, `ahora-camara`, `spot-condiciones`, `spot-mejor-hora`, `spot-manana`, `ventanas-mejor`, `mapa-notas`, `camaras-lista`, `diario-apuntar`, `equipo-encaje`, `ajustes-unidades`, `favorito`.
- **Scroll mínimo:** `jornada-comparar` (25 px), `spot-marea` (121 px), `ahora-otro-spot` (278 px), `spot-rewind` (579 px), `spot-tabla` (769 px, desplegable).

### Fricciones residuales `[SIMULADO]`

1. `ahora-otro-spot`: 2,05 quejas / 1.000 sesiones (`0,5` pantallas, debajo del bloque de próximas horas).
2. `spot-rewind`: 1,25 quejas / 1.000 sesiones (`1,1` pantallas, debajo de la cámara en móvil).

## 4. Cómo reproducir

```bash
# Servidor estático concurrente en http://127.0.0.1:8765/
node tools/simulacion-ergonomia/medir.mjs http://127.0.0.1:8765/ tools/simulacion-ergonomia/mediciones.json
node tools/simulacion-ergonomia/simular.mjs tools/simulacion-ergonomia/mediciones.json
```

Datos brutos guardados en `tools/simulacion-ergonomia/mediciones.json` y `tools/simulacion-ergonomia/resultados.json`.
