const { app, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const SecurityConfig = require('./security/security-config.js');
const dbManager = require('../database/database.js');
const projectionService = require('./services/projection-service.js');
const churchService = require('./services/church-service.js');
const remoteControlService = require('./services/remote-control-service.js');
const windowManager = require('./windows/window-manager.js');
const registerIpcHandlers = require('./ipc/register-ipc-handlers.js');

// 1. Registrar esquemas privilegiados, políticas de autoplay, aceleración GPU y reproducción de video a 60 FPS
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-media-suspend'); // Evita que Chromium congele o baje FPS a videos en segundo plano
app.commandLine.appendSwitch('ignore-gpu-blocklist'); // Habilita aceleración GPU en todas las tarjetas de video
app.commandLine.appendSwitch('enable-gpu-rasterization'); // Renderizado y rasterización directa por GPU
app.commandLine.appendSwitch('enable-zero-copy'); // Transferencia directa de frames de video a VRAM sin sobrecargar CPU
app.commandLine.appendSwitch('enable-accelerated-video-decode'); // Decodificación por hardware nativa (MediaFoundation / D3D11)
app.commandLine.appendSwitch('enable-hardware-overlays', 'single-fullscreen,single-on-top');
app.commandLine.appendSwitch('high-dpi-support', '1'); // Renderizado vectorial nítido en pantallas 4K y TVs gigantes Hisense sin escalado borroso
if (!app.commandLine.hasSwitch('remote-debugging-port')) {
  app.commandLine.appendSwitch('remote-debugging-port', '9222');
}
SecurityConfig.registerSchemes();

// Preservar ruta histórica de datos del usuario (bibleAPI.db, coros, fondos) antes de fijar el nombre visible IMA
const legacyUserDataPath = path.join(app.getPath('appData'), 'bible-church-media-system');
app.setPath('userData', legacyUserDataPath);
app.setName('IMA');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.ixcoy.ima');
}

// 2. Ciclo de vida principal
app.whenReady().then(() => {
  // En Windows: optimizar configuración del sistema para proyección profesional
  // Desactiva la barra de tareas en pantallas secundarias (TVs/Proyectores) exactamente como Holyrics
  if (process.platform === 'win32') {
    try {
      const { exec } = require('child_process');
      exec('reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v MMTaskbarEnabled /t REG_DWORD /d 0 /f', (err) => {
        if (!err) {
          console.log('[Main] Windows 11: MMTaskbarEnabled configurado a 0.');
        }
      });
    } catch (e) {}
  }

  // Configurar menú de edición nativo para que Windows habilite siempre
  // los atajos de teclado (Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+Z, Ctrl+A) en cualquier campo o módulo
  const editMenuTemplate = [
    {
      label: 'Edit',
      submenu: [
        { role: 'undo', label: 'Deshacer' },
        { role: 'redo', label: 'Rehacer' },
        { type: 'separator' },
        { role: 'cut', label: 'Cortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Pegar' },
        { role: 'pasteAndMatchStyle', label: 'Pegar sin formato' },
        { role: 'delete', label: 'Eliminar' },
        { type: 'separator' },
        { role: 'selectAll', label: 'Seleccionar todo' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(editMenuTemplate));
  // Inicializar Base de Datos SQLite (WAL + Migraciones)
  try {
    dbManager.init();
    console.log('[Main] Base de datos SQLite inicializada correctamente.');
  } catch (err) {
    console.error('[Main] Error crítico al inicializar la base de datos:', err);
    app.quit();
    return;
  }

  // Directorio local de archivos multimedia
  const userDataPath = app.getPath('userData');
  console.log('[Main] UserData path:', userDataPath);
  const mediaDirectory = path.join(userDataPath, 'media');
  if (!fs.existsSync(mediaDirectory)) {
    fs.mkdirSync(mediaDirectory, { recursive: true });
  }

  // Aplicar configuraciones de seguridad (CSP, protocolo bible-media://)
  SecurityConfig.apply(mediaDirectory);

  // Registrar manejadores IPC
  registerIpcHandlers();

  // Crear ventanas
  const operatorWindow = windowManager.createOperatorWindow();
  const publicWindow = windowManager.createPublicWindow();

  // Asegurar que el foco permanezca siempre en el panel de control del operador
  if (operatorWindow && !operatorWindow.isDestroyed()) {
    operatorWindow.focus();
  }

  // Conectar ventanas con el servicio central de proyección
  projectionService.setWindows({ operatorWindow, publicWindow });

  // Sincronizar identidad institucional de la iglesia al inicio
  try {
    const churchIdentity = churchService.getIdentity();
    projectionService.setChurchIdentity(churchIdentity);
  } catch (err) {
    console.warn('[Main] No se pudo inicializar identidad de la iglesia:', err);
  }

  // Iniciar servidor local de control remoto (púlpito y multimedia)
  try {
    remoteControlService.init({ operatorWindow, publicWindow });
    remoteControlService.start();
  } catch (err) {
    console.warn('[Main] No se pudo inicializar control remoto:', err);
  }

  // Escuchar conexiones/desconexiones de monitores HDMI
  windowManager.setupDisplayListeners(projectionService);

  console.log('[Main] BIBLE inicializado y listo.');
});

// Salir cuando todas las ventanas se cierran
app.on('window-all-closed', () => {
  try {
    remoteControlService.stop();
  } catch (e) {}
  dbManager.close();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

