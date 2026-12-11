# Registro de Cambios y Versiones (CHANGELOG)

Todos los cambios relevantes de BIBLE se documentan en este archivo por versión y plataforma (**Windows 10/11** y **Linux**).

---

## [0.2.0] — 2026-12-11 (Consolidación Multiplataforma Windows 10/11 y Linux)

### Ventanas, Proyección Multi-Monitor y Televisores Gigantes
- **Proyección independiente sin barra de tareas en Windows 10/11:** `WindowManager` aplica `thickFrame: false`, `roundedCorners: false`, `hasShadow: false`, `setFullScreen(true)`, `setKiosk(true)`, z-order `'screen-saver'` y desactivación automática de barra en pantallas secundarias (`MMTaskbarEnabled = 0`) mediante aislación condicional (`process.platform === 'win32'`).
- **Preservación de Linux Mint / X11:** Se aislaron los hacks específicos de Windows (`kiosk`, `screen-saver`, `thickFrame`) para mantener intacta la estabilidad nativa en Linux Mint.
- **No robo de foco (`showInactive` + `focusOperator`):** Minimizar o restaurar la ventana del operador o reconectar el televisor HDMI ya no roba el foco si el operador está trabajando en otra aplicación (Chrome, YouTube, escritorio).
- **Escalado 4K y Pantallas 100"-150":** Activado `high-dpi-support=1` y ajuste tipográfico responsivo (`clamp` y área segura para televisores Hisense y proyectores de gran formato) en `projection.css` y `projection.js`.

### Videos y Protocolo Multimedia (`bible-media://`)
- **Streaming de Video por Rangos (HTTP 206 Partial Content):** `SecurityConfig.apply()` atiende encabezados `Range` y responde `206 Partial Content` para `.mp4`, `.webm`, `.mkv`, `.avi`, `.mov`, `.m4v`, evitando bloqueos y congelamientos.
- **Aceleración GPU en Chromium:** Añadidos flags `disable-background-media-suspend`, `ignore-gpu-blocklist`, `enable-gpu-rasterization`, `enable-zero-copy`, `enable-accelerated-video-decode` y `enable-hardware-overlays` en `src/main/main.js`.

### Módulo de Predicación (`PresentationConverter`)
- **Conversor PowerPoint en 3 Capas (`src/main/services/presentation-converter.js`):**
  1. PowerPoint COM Automation (en Windows con Office instalado).
  2. LibreOffice Headless (Windows y Linux) con modal de guía/descarga en `preaching.html`.
  3. Motor Nativo Autónomo PPTX (`zlib` + `.NET ZipFile` en Windows / `unzip` en Linux + protección *zip-slip* + renderizador vectorial SVG `1920x1080` y extracción de medios incrustados).
- **PDF Nativo en Windows 10/11:** Uso de `Windows.Data.Pdf.PdfDocument` cuando `pdftoppm` no está disponible en Windows.
- **Soporte ampliado de imágenes:** `.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.gif`, `.jfif`, `.svg`, `.avif`, `.tif`, `.tiff`, `.ico`.

### Sistema de Actualizaciones CLI (Windows 10/11) y Empaquetado
- Nuevos comandos globales CLI en Windows: `bible`, `bible update`, `bible check`, `bible version`, `bible help` (`scripts/bible.cmd`, `scripts/bible.ps1`, `scripts/bible-update.cmd`, `scripts/bible-update.ps1`).
- Verificación criptográfica `SHA-256`, respaldo temporal `.bak` con rollback automático, compatibilidad TLS 1.2 para Windows 10/11 y soporte de flags tanto PowerShell (`-Force`) como CLI (`--force`).
- Generación automática de `src/main/services/downloads/version.json` en `scripts/build-windows-exe-installer.sh` y exclusión de descargas recursivas dentro de `scripts/package-desktop.sh`.
- Servidor independiente de descargas mejorado en `scripts/serve-downloads.js` con soporte `Range` / HTTP 206.

### Calidad y Pruebas
- Agregadas pruebas unitarias en `tests/unit/window-manager.test.js`, `tests/unit/update-system.test.js` y `tests/unit/presentation-converter.test.js`.
- **Suite completa verificada:** **123/123 pruebas unitarias aprobadas**.

---

## [1.0.0] / [0.1.0] — Noviembre 2026 (Base Inicial)
- Arquitectura base Electron + SQLite WAL + 7 módulos operacionales + Control Remoto Wi-Fi / Cloud Relay (`307dbe4`).

