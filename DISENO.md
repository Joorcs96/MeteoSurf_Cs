# MeteoSurf · Sistema de interfaz

01. Objetivo: leer el mar primero, explorar el detalle después.
02. Referencias revisadas: p0.jpg a p7.jpg y texto.txt de Surfline.
03. Las capturas tienen el aviso de privacidad encima; no se replica.
04. Auditoría inicial: cinco vistas a 390 × 844 en .capturas/antes.
05. La previsión inicial devuelve HTTP 503; se documenta sin inventar datos.
06. Una sola familia: Inter, con alternativa sans-serif del sistema.
07. Texto principal de 15 px y altura de línea 1.5.
08. Titulares de página de 30 px; secciones de 20 px.
09. Altura protagonista de 36 px; valores secundarios de 25 px.
10. Etiquetas de 12 px; información auxiliar de 13 px.
11. Pesos 400, 500, 600 y 700; cifras tabulares sin partir unidades.
12. Fondo blanco, superficie secundaria gris neutro y texto casi negro.
13. Oscuro: fondo carbón, superficies neutras y texto blanco suave.
14. Los tokens de calidad --r-* conservan sus valores anteriores.
15. El color identifica la calidad; navegación y acciones son neutras.
16. Calidad mediante texto y una marca de color; sin estrellas.
17. Espaciado base de 4 px: 8, 12, 16, 24, 32 y 48.
18. Margen lateral móvil de 20 px; cámara a sangre en la ficha.
19. Separación entre secciones de 32 px, con líneas de 1 px.
20. Sin sombras, gradientes, dibujos ni imágenes decorativas.
21. Iconos funcionales SVG de línea con grosor coherente.
22. Logotipo tipográfico MeteoSurf / Cs, sin dibujo.
23. Cabecera compacta con actualización y cambio de apariencia.
24. Barra fija de favoritos sobre navegación inferior de cinco secciones.
25. Controles táctiles de al menos 44 px y foco visible.
26. Portada: lista por zona, Planetario primero, altura y escala humana.
27. Cada fila muestra calidad, viento y una franja de siete días.
28. Ficha: título, cámara, selector de cámara y acciones de clips.
29. Condiciones actuales: calidad, surf, viento, trenes, marea, agua y tiempo.
30. Datos observados conservan procedencia y antigüedad, en detalle plegable.
31. Previsión: selector horizontal de días, barras de surf y gráficas.
32. La tabla horaria queda dentro de un detalle desplegable.
33. Los spots cercanos forman un carrusel horizontal con altura y calidad.
34. Orientación y descripción del spot quedan en una ficha plegable.
35. Cámaras: reproductores sobrios, activados con un botón accesible.
36. Mapa: título y orientación de uso; visor acotado a la pantalla móvil.
37. Asistente: conversación legible y sugerencias horizontales.
38. Favoritos: comparativa en dos columnas de datos, nunca cifras partidas.
39. Rewind: días y horas, reproducción en el mismo contenedor que el directo.
40. Clip activo: hora de Madrid, previsión archivada, descarga y vuelta al directo.
41. Grabación: sólo HLS compatible; cuenta atrás y enlace de guardado.
42. Escritorio: ancho máximo de 1180 px y ficha en dos columnas.
43. Preferencia del sistema y atributo data-theme usan los mismos tokens.
44. Validación: capturas claras/oscuras, desbordamientos, CSP y pruebas existentes.

Revisión 18/10:
- Estilo minimalista tecnológico con carácter atrevido: fondo oscuro profundo (#090b0e), acento verde ácido (#0df59e) y relieve sutil.
- Tarjetas de spot individuales con fondo de superficie, borde 1px, franja lateral del color de calidad y radio de 14 px.
- Tipografía Inter con titulares más pesados y apretados (800) y cifras de altura de ola ampliadas (30-38 px).
- Miniatura de mapa sobria (CARTO Voyager zoom 14, 64x64 px, radio 12 px, centrado exacto con indicador de calidad sin marcos recargados).
- Espaciado en cuadrícula con separación de 12-16 px y mayor contraste en chips y controles táctiles.

## Revisión 25/12/2026 — Rediseño v3 (oscuro por defecto + aguamarina)

- **Identidad propia:** azul marino profundo `#0b1220` + acento aguamarina `#34e0c8` (modo claro opcional `#f3f6fa` + `#0a8f86`). Sin marca ni colores de terceros.
- **Portada y ficha v3 (`css/v3.css`, `js/v3-ui.js`):** héroe con foto o cámara en directo, tres cifras grandes (`OLA`, `VIENTO`, `MAREA`), agua/periodo, insignia numérica `0–7` con etiqueta, pestañas de día con punto de pico, deslizador de 24 barras con scroll interno y bloque «Qué explica la nota».
- **Navegación móvil:** barra inferior de 5 destinos (`Ahora`, `Ventanas`, `Mapa`, `Cámaras`, `Más`). La hoja «Más» da acceso a `Jornada`, `Previsión`, `Mis spots`, `Mi equipo`, `Diario`, `Asistente` y `Ajustes`.
- **Ergonomía verificada:** controles táctiles mínimos `36–44 px`, textos mínimos `11 px`, cero scroll horizontal en 360–1440 px y `3,31` quejas/1.000 sesiones simuladas (0 bajas por molestia). Detalle en `docs/INFORME-ERGONOMIA-V3.md`.
- **Unidades y temas:** preferencia persistida en `localStorage` (`msc_unidades`, `msc_theme`) aplicada en portada, ficha, ventanas, diario, equipo y vistas secundarias.
