# Tarea W3 — App móvil (Expo, iPhone y Android): lavado de cara v3

Lee antes `specs/rediseno-v3/00-diseno-v3.md` (obligatorio), `surfline-mobile/AGENTS.md`
y `NOTAS-IA.md` (sección Pruebas, parte Móvil).

## OBJETIVO
Que la app `surfline-mobile/` tenga el mismo lenguaje visual v3 que la web
(oscuro azul marino, acento aguamarina `#34e0c8`, cifras grandes, tarjetas con foto
y tira por horas) y las funciones tipo 4Shor, sin perder ninguna pantalla ni función
actual (Inicio, Previsiones, Tracking/sesiones, Comunidad, Vigía, ficha de spot,
cámaras, avisos de mar, reloj).

## CONTEXTO
- Expo SDK 58, expo-router (rutas en `surfline-mobile/app/`), React Native 0.88,
  zustand, react-query. Datos: `src/core/parsers/forecastParser.ts` (Open-Meteo),
  física en `src/core/physics/*`, spots en `src/data/spotsData.ts`, webcams en
  `src/data/webcamsData.ts`, colores en `src/theme/colors.ts`.
- Expo cambia mucho: antes de usar cualquier API de Expo consulta la documentación
  de la versión 58 (https://docs.expo.dev/versions/v58.0.0/). No añadas
  dependencias nativas nuevas (el APK se compila esta noche con las actuales).
  Si necesitas algo, usa lo que ya está en `package.json`.

## ARCHIVOS
- `src/theme/colors.ts`: nueva paleta v3 (copia los valores de `:root[data-theme="dark"]`
  de `css/v3.css`, incluida la escala de notas `--r-flat`...`--r-epic`) + paleta
  clara; exporta `THEME` con los mismos nombres de clave que hoy (para no romper
  nada) y añade `THEME_LIGHT` y un hook `useTheme()` que siga el modo del teléfono
  con opción manual guardada (AsyncStorage). Oscuro por defecto.
- Nuevos componentes en `src/components/v3/`: `RatingBadge`, `HourStrip` (8 casillas
  de 3 h), `SpotCard` (foto, distancia, insignia, nombre, tira), `StatsRow` (OLA ·
  VIENTO · MAREA en grande), `DayTabs` (día + pico), `Bars24` (barras tocables con
  háptica ligera vía expo-haptics) y `DriversGrid` (ola, viento, marea, periodo,
  agua, mar de fondo), `FactsList`, `SectionHeader`.
- Pantallas:
  - `app/(tabs)/index.tsx` Inicio: carrusel horizontal de `SpotCard` (orden por nota
    ahora o por cercanía con expo-location si hay permiso), héroe del spot favorito o
    del mejor con `StatsRow`, `Bars24` de las próximas 24 h + `DriversGrid`, y lo que
    ya hubiera (no quitar nada: reubicar).
  - `app/spot/[id].tsx` Ficha: héroe con foto, `StatsRow`, `DayTabs`, `Bars24` +
    `DriversGrid`, resumen del día, `FactsList`, botón "Cómo llegar" (abre mapas con
    `Linking` a `https://www.google.com/maps/dir/?api=1&destination=lat,lon`),
    favorito, cámara (`SurfCamPlayer`) si la hay, spots cercanos en carrusel.
  - Nueva `app/ventanas.tsx` "Mejores ventanas": ranking de las mejores franjas de
    3 h de luz de los próximos 7 días para todos los spots + calendario spots × días.
  - Nueva `app/equipo.tsx` "Mi equipo": tablas del usuario (tipo, medida, volumen)
    guardadas en AsyncStorage y encaje orientativo con la ola prevista (mismos rangos
    que la web; deja la tabla de rangos en `src/core/equipo.ts` con comentario).
  - `app/(tabs)/tracking.tsx`: añade cabecera "Diario" con estadísticas (sesiones del
    mes, horas, spot más surfeado) usando el store de sesiones existente; estilo v3.
  - Resto de pestañas (`forecasts`, `community`, `vigia`) y `(tabs)/_layout.tsx`:
    restilar con la paleta y componentes v3; barra de pestañas oscura con acento
    aguamarina. Añade acceso a Ventanas y Mi equipo (pestaña o botones en Inicio).
- `app.json`: `userInterfaceStyle` a `automatic`, colores de splash/fondo a `#0b1220`,
  `android.package` = `com.jordi.meteosurfcs` si no existe (no cambies el de iOS).

## PROHIBIDO
Añadir dependencias nativas nuevas o cambiar versiones de las existentes. Tocar la
web (`js/`, `css/`, `index.html`), `backend/`, `worker/`. Quitar pantallas o funciones.
Cambiar la escala de nota ni la física. Inventar datos. Emojis en la interfaz.
Acento lima/amarillo.

## PASOS
1. `cd surfline-mobile && npm ci` (si falla por red, reintenta una vez).
2. Paleta + `useTheme`. 3. Componentes v3. 4. Inicio. 5. Ficha. 6. Ventanas.
7. Mi equipo. 8. Diario en tracking. 9. Restilar resto + pestañas + `app.json`.
10. Verificación: `npx tsc --noEmit` (si falla solo por `.expo/types/router.d.ts`
    viejo, ejecuta `npx expo customize tsconfig.json` NO; en su lugar borra
    `.expo/types` y vuelve a probar), simulaciones con `tsconfig.pruebas.json` como
    indica NOTAS-IA, y `npx expo export --platform android` para comprobar que el
    paquete JS compila. No dejes `dist/` nuevo en git.
11. Commits en tu rama. Termina con `worker_done` con resumen y resultados.

## ACEPTACION
- `npx tsc --noEmit` sin errores y `npx expo export --platform android` correcto.
- Simulaciones existentes pasan.
- Todas las pantallas anteriores siguen accesibles; Ventanas y Mi equipo nuevas accesibles.
- Oscuro por defecto; claro funciona.
