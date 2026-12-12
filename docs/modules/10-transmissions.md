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
     - Negociación SDP con prioridad **H.264 por hardware** (`preferH264Codec`) y parámetro `degradationPreference: 'maintain-resolution'`.
     - Tres perfiles de bitrate seleccionables: `720p · 4 Mbps`, `1080p · 8 Mbps` (predeterminado) y `1080p60 · 10 Mbps` (Estudio 5 GHz).
     - Enfoque continuo (`focusMode: 'continuous'`), control de lente, zoom, flash/linterna, **WakeLock** para evitar suspensión y **candado de pantalla anti-toques** en modo ahorro de batería.
     - Recuperación visual ante micro-cortes Wi-Fi (`captureLastFrameSnapshot` + auto-reconexión ICE automática sin poner la pantalla en negro).
2. **Cámara USB / Capturadora HDMI:**
   - Captura desde `startUsbCamera(deviceId)` reutilizando la misma salida `activeStream` hacia la TV.

### Salida en Vivo a la TV del Templo (Anti-Eco)
- Un puente WebRTC interno (`transmission:tv-signal`) envía la pista de video de la cabina a `publicWindow` (`projection.js` → `#cameraTvLayer`) en `< 20 ms`, **sin volver a abrir el hardware de la cámara**.
- **Protección Anti-Acoplamiento:** `#cameraTvLayer` fuerza estrictamente `muted = true` y `volume = 0` en la TV para evitar feedback con las bocinas del templo.
- Soporta dos modos en TV (`Cámara de Fondo + Versículos / Coros` o `Solo Cámara Limpia`), ajuste de encuadre (`cover` / `contain`), espejo horizontal y botón rápido `#btnQuickCameraToTv` en la barra superior de IMA.

