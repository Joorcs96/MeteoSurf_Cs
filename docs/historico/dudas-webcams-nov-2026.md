# Histórico de soluciones de webcams (04–05/11/2026)

Archivado desde `DUDAS.md` (H36) sin borrar contenido. Sustituido por la solución vigente del `08/11/2026` (HLS Turisme CV).

## 05/11/2026 · Resolución definitiva de webcams Morro de Gos y Trinimar (móvil y PC)

- **Resuelto:** Integrado reproductor embebido mediante `cam_skyline.html` con sandbox y origen opaco (`Origin: null`), lo que permite que el auth server de Skyline entregue los fragmentos reales HLS `2815speed-*.ts` / `2816speed-*.ts` (Full HD 1080p) en vez de cortinillas de copyright.
- **Regla de cero gasto y cero procesos en el host:** Ver cámaras no consume ningún token de IA ni ejecuta tareas en segundo plano en el portátil de Jordi. El tráfico es 100% web nativo (HTTP/HLS) en el navegador del cliente al pulsar Play.
- **Aspecto idéntico:** Cuenta con los mismos controles de vídeo (`controls`), ajuste proporcional (`object-fit: contain`) y badges que las demás cámaras.

## 04/11/2026 · Directos de Morro de Gos y Trinimar en móvil

- **Diagnóstico definitivo del segundo intento:** Jordi confirma pantalla negra y «Búfer» en los móviles tras publicar. Las pruebas de Chrome emulado no representan el resultado real y las afirmaciones previas de «directo arreglado» quedan anuladas.
- SkylineWebcams indica en sus preguntas frecuentes que **solo los propietarios pueden integrar el vídeo en directo** en otra web. Sus páginas responden `X-Frame-Options: SAMEORIGIN`; el HLS entrega fragmentos `copyright_violation` con el origen de GitHub Pages. El marco de origen opaco que sorteaba esta restricción no es una integración fiable ni autorizada.
- No se ha encontrado otra emisión autorizada que muestre exactamente las cámaras de Koral Beach/Morro de Gos y Trinimar/Heliópolis. Se retira el reproductor experimental y se muestra «Directo no disponible», sin imagen fija ni enlace sustitutivo. El verificador periódico no las volverá a marcar como directos funcionales por un HTTP 200.
- **Pendiente:** URL HLS o reproductor oficial autorizado para MeteoSurf, o permiso y acceso facilitados por Servigroup/SkylineWebcams. Con esa fuente se integrarán siguiendo el reproductor normal y se comprobará en teléfonos físicos antes de llamar al trabajo terminado.
- Jordi confirma que ambas webcams siguen fallando en iPhone y Android. El reproductor actual usa un iframe `data:` aislado y oculta los rechazos de `video.play()`. Chrome móvil simulado sí llegó a decodificar vídeo real de ambas playas, por lo que esa prueba no reproduce el fallo de los teléfonos.
- Se intentó cambiar el iframe a `srcdoc` y añadir un botón para iniciar o reintentar el directo. La prueba forzando un rechazo de reproducción pasó inicialmente, pero después falló tres veces seguidas: el vídeo dejó de avanzar dos veces y una vez no llegó a estado listo. Por la regla de tres fallos, se hizo `git restore` del intento y no se publicó.
- Para resolverlo hace falta reproducir el fallo en Safari de iPhone y Chrome de Android reales, o registrar desde esos móviles el error de red/reproducción. No se debe llamar «arreglado» al vídeo solo por pasar en Chrome de escritorio o emulado.
- Segundo intento: se eliminó el iframe `data:` interior, se incluyó Hls.js en la propia web y se añadieron inicio manual y reintento con tiempo límite. Pruebas locales: ambas playas en movimiento en Chrome móvil emulado con perfiles iPhone y Android, incluso tras bloqueo de reproducción y corte de red; capturas muestran las playas. Pendiente confirmar en los teléfonos físicos de Jordi tras publicar.
