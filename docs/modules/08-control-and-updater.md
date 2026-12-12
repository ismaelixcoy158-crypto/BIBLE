# Módulo 8: Control Remoto, Proyección Multi-Monitor y Actualizaciones

## 1. Sitio Web IMA — Monitor de Púlpito en Vivo (`RemoteControlService` + `CloudRemoteRelay`)
Permite al predicador ver en tiempo real desde su teléfono exactamente lo que se proyecta en la pantalla pública (diapositivas PowerPoint/PDF, versículos bíblicos, coros, cuentas regresivas, ruleta o videos) y avanzar/retroceder diapositivas sin voltear hacia el televisor.

### Características Técnicas (`src/main/services/remote-control-service.js` y `scripts/generate-web-remote.js`)
- **Interfaz Única `IMA` (Solo Predicador):** Eliminada la antigua pestaña de Multimedia y el nombre *BIBLE Control*; la web conserva el enlace por Código de Sala (`BIB-XXXX`) + PIN sincronizado con conexión Cloud MQTT WSS (`EMQX` / `HiveMQ`) y Wi-Fi Local HTTP (`:4545`).
- **Pantalla Monitor 16:9 en Vivo (`getLiveStatus` + `captureLiveScreenFrame`):** Captura comprimida en JPEG (`capturePage()`) de la ventana pública más respaldo instantáneo (`buildProjectionSummary`, miniaturas de diapositivas/logos y fondo/texto) tanto por red Wi-Fi local como por nube, con vista ampliada a pantalla completa en el celular.
- **Relé Cloud (`bible-remote-ixcoy.web.app`):** Mediante cliente MQTT (`paho-mqtt`) y Firebase Hosting (`docs/` y `docs/remote/` con `manifest.json` e `icon.png`), sincroniza el estado completo y el monitor en vivo.
- **Centro de Descargas Integrado (`GET /download`):** Distribuye en red local el instalador para Windows (`BIBLE-Instalador-Windows.exe`), versión portable Windows (`BIBLE-Windows-Portable.zip`), versión Linux (`bible-desktop-linux.tar.gz`), APK Android (`bible-control.apk`) y el manifiesto `version.json`.

---

## 2. Salida Multi-Monitor (Windows 10/11 y Linux)
Gestionada por `WindowManager` (`src/main/windows/window-manager.js`) y aceleración gráfica configurada en `src/main/main.js`:
- **Ventana del Operador:** Se abre maximizada en la pantalla principal con menú contextual de edición nativo (Deshacer, Rehacer, Cortar, Copiar, Pegar, Seleccionar todo) y barra de estado de pantallas (`F5` / botón *Pantalla Pública* para re-sincronizar).
- **Ventana Pública Independiente:**
  - Detecta automáticamente el televisor o proyector secundario por HDMI y reacciona ante conexiones/desconexiones (`display-added`, `display-metrics-changed`, `display-removed` con estabilización EDID).
  - En **Windows 10/11**, suprime bordes (`thickFrame: false`, `roundedCorners: false`), barra de tareas secundaria (`MMTaskbarEnabled = 0`) y mantiene la capa `'screen-saver'` con `setKiosk(true)` para que el operador pueda minimizar la ventana principal o usar Chrome/YouTube sin interrumpir ni revelar el escritorio en el televisor.
  - En **Linux**, mantiene el comportamiento nativo de pantalla completa del gestor de ventanas sin alteraciones intrusivas.
- **Video a 60 FPS y Pantallas Gigantes (100"-150" / 4K):** Flags Chromium de GPU (`enable-gpu-rasterization`, `enable-zero-copy`, `enable-accelerated-video-decode`, `disable-background-media-suspend`, `high-dpi-support=1`) y streaming HTTP 206.

---

## 3. Sistema de Actualizaciones (Un Clic en App y CLI)

### Actualización Directa Dentro de IMA (`src/main/services/app-updater-service.js`)
Desde **Identidad de la Iglesia -> Actualizaciones del Sistema IMA** (`#appUpdaterSection`), cualquier operador en **Windows 10/11** o **Linux** puede actualizar con un clic sin usar terminal, sin `npm` y sin descargar instaladores manualmente:
- Consulta la versión viva en la rama `main` del repositorio oficial (`package.json`) comparando SemVer.
- Descarga el paquete oficial (`.tar.gz`), lo extrae en Node puro (compatible con rutas UTF-8 PAX sin depender de herramientas externas), respalda temporalmente los archivos actuales (`_createBackup`) con rollback automático si ocurre cualquier fallo, e instala únicamente código/scripts (`src/`, `package.json`, `scripts/` y `cli/` si existe) manteniendo **100% intactos** `userData`, `bible.db`, logotipos y `node_modules`.
- Ofrece barra de progreso en tiempo real vía `system:update-progress` y botón **Reiniciar IMA Ahora** (`app.relaunch()`).

### Windows 10/11 CLI (`scripts/bible.cmd`, `scripts/bible.ps1`, `scripts/bible-update.ps1`)
Los instaladores y paquetes portables registran comandos globales en `%LOCALAPPDATA%\Microsoft\WindowsApps` y en el `PATH` del usuario:
- `bible`: Inicia BIBLE (y refuerza `MMTaskbarEnabled = 0`).
- `bible check`: Consulta si hay nueva versión en servidor local o GitHub Releases (usando TLS 1.2).
- `bible update`: Descarga la nueva versión portable, verifica tamaño mínimo y firma criptográfica `SHA-256`, cierra procesos activos de BIBLE, realiza respaldo temporal para rollback automático si ocurre un error, actualiza los binarios manteniendo **intacta** la base de datos y archivos personales en `%APPDATA%\bible-church-media-system`, y relanza la aplicación.
- `bible version`: Muestra la versión instalada en `resources/app/package.json`.

### Linux (`scripts/instalar-en-este-equipo-linux.sh` / `scripts/package-desktop.sh`)
- `instalar-en-este-equipo-linux.sh`: Instala los comandos locales `bible` y `start bible` en `~/.local/bin` y el lanzador `.desktop` en Escritorio y Menú de Aplicaciones.
- `package-desktop.sh`: Empaqueta `bible-desktop-linux.tar.gz` con el runtime de Electron precompilado y `better-sqlite3` listo para equipos Linux sin Node.js.

