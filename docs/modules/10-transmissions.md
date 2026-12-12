# Módulo 10: Transmisiones y Cámara Inalámbrica en Vivo (`Transmissions`)

## 1. Arquitectura Reutilizable por Fases
El módulo **Transmisiones** (`src/renderer/modules/transmissions/`) está diseñado con un motor persistente compartido ([transmission-engine.js](../../src/renderer/shared/js/transmission-engine.js)) montado en el shell principal ([shell.js](../../src/renderer/shared/js/shell.js)) y un coordinador de estado en el proceso principal ([transmission-service.js](../../src/main/services/transmission-service.js)).
Esto permite navegar libremente por **Biblia**, **Coros** o **Predicaciones** sin interrumpir la cámara ni la salida hacia la TV, y prepara una base única sobre la que se acoplarán en fases posteriores las salidas RTMP simultáneas y plecas en vivo.

---

## 2. Fase 1 Implementada: Cámara Inalámbrica del Teléfono → IMA → TV del Templo

### Entradas de Video
1. **Teléfono por Código QR (Sin Cables y en Máxima Calidad):**
   - Reutiliza `QRCode.generateSVG()` y el código de Sala/PIN de `RemoteControlService`, junto con el canal de señalización MQTT seguro (`CloudRemoteRelay` en temas `cam-from-phone` y `cam-to-phone`).
   - El camarógrafo abre [docs/camara.html](../../docs/camara.html) (`https://bible-remote-ixcoy.web.app/camara`, HTTPS seguro requerido por Android Chrome e iOS Safari para capturar cámara trasera HD).
   - **Calidad y Estabilidad a Distancia:**
     - Negociación SDP con prioridad **H.264 por hardware** (`preferH264Codec`), ajuste dinámico `degradationPreference: 'balanced'` y **Prioridad Dual Inteligente**: cuando ambos teléfonos están conectados (`dualActive`), la cámara **Al Aire** recibe el bitrate completo (`3.0 / 5.0 / 6.5 Mbps` según perfil) y la cámara **En Espera** reduce automáticamente su envío en red a vista previa ligera (`scaleResolutionDownBy: 2.0`, `15 fps`, `0.9 Mbps`), evitando congestión Wi-Fi y pixelado y restaurando HD al instante al cambiar de cámara.
     - Enfoque continuo (`focusMode: 'continuous'`), control de lente, zoom, flash/linterna, **WakeLock** para evitar suspensión y **candado de pantalla anti-toques** en modo ahorro de batería.
     - Recuperación visual ante micro-cortes Wi-Fi (`captureSlotFrame` únicamente ante desconexión para evitar bloqueos GPU/Canvas durante el streaming fluido).
2. **Cámara USB / Capturadora HDMI:**
   - Captura desde `startUsbCamera(deviceId)` reutilizando la misma salida `activeStream` hacia la TV.
3. **Producción Multicámara (Hasta 2 Teléfonos Simultáneos `cam1` y `cam2`):**
   - Dos tarjetas independientes de vista previa en vivo (`#previewSlotCam1` y `#previewSlotCam2`) permiten que **Cámara 1** salga al aire mientras **Cámara 2** busca un mejor ángulo en vivo.
   - Conmutación instantánea sin parpadeos en la TV mediante `RTCRtpSender.replaceTrack()` sobre el mismo túnel WebRTC (`transmission:tv-signal`).
   - Indicador **Tally móvil (`cam-tally`)** en cada teléfono: muestra **`🔴 AL AIRE`** al camarógrafo activo y **`🟢 EN ESPERA · Busca tu ángulo`** al otro teléfono.
   - Opción de **rotación automática** configurable (`10–60 s`) que alterna únicamente cuando ambas cámaras están sanas y conectadas.

### Salida en Vivo a la TV del Templo (Anti-Eco)
- Un puente WebRTC interno (`transmission:tv-signal`) envía la pista de video de la cabina a `publicWindow` (`projection.js` → `#cameraTvLayer`) en `< 20 ms`, **sin volver a abrir el hardware de la cámara**.
- **Protección Anti-Acoplamiento:** `#cameraTvLayer` fuerza estrictamente `muted = true` y `volume = 0` en la TV para evitar feedback con las bocinas del templo.
- Soporta dos modos en TV (`Cámara de Fondo + Versículos / Coros` o `Solo Cámara Limpia`), ajuste de encuadre (`cover` / `contain`), espejo horizontal y botón rápido `#btnQuickCameraToTv` en la barra superior de IMA.

