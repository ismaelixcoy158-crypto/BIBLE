const { BrowserWindow, screen } = require('electron');
const path = require('path');
const SecurityConfig = require('../security/security-config.js');

class WindowManager {
  constructor() {
    this.operatorWindow = null;
    this.publicWindow = null;
  }

  /**
   * Identifica las pantallas disponibles
   * Devuelve { primaryDisplay, secondaryDisplay }
   */
  getDisplays() {
    if (!screen || typeof screen.getAllDisplays !== 'function') {
      const fallbackDisplay = {
        id: 1,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workAreaSize: { width: 1920, height: 1040 }
      };
      return { displays: [fallbackDisplay], primaryDisplay: fallbackDisplay, secondaryDisplay: null };
    }
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    const secondaryDisplay = displays.find(d => d.id !== primaryDisplay.id) || null;

    return { displays, primaryDisplay, secondaryDisplay };
  }

  /**
   * Crea la Ventana del Operador (Panel de Control)
   */
  createOperatorWindow() {
    const { primaryDisplay } = this.getDisplays();

    const appIcon = path.join(__dirname, '../../assets/icons/ima-logo.png');

    this.operatorWindow = new BrowserWindow({
      title: 'IMA — Panel del Operador',
      icon: appIcon,
      width: Math.min(1366, primaryDisplay.workAreaSize.width),
      height: Math.min(820, primaryDisplay.workAreaSize.height),
      minWidth: 1024,
      minHeight: 680,
      backgroundColor: '#0D1117',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, '../../preload/preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    });

    SecurityConfig.secureWindow(this.operatorWindow);

    // Habilitar menú contextual nativo (Clic Derecho) para edición ágil de texto en cualquier campo
    this.operatorWindow.webContents.on('context-menu', (_event, params) => {
      const { isEditable, selectionText } = params;
      const { Menu } = require('electron');
      if (isEditable) {
        const editMenu = Menu.buildFromTemplate([
          { role: 'undo', label: 'Deshacer' },
          { role: 'redo', label: 'Rehacer' },
          { type: 'separator' },
          { role: 'cut', label: 'Cortar' },
          { role: 'copy', label: 'Copiar' },
          { role: 'paste', label: 'Pegar' },
          { type: 'separator' },
          { role: 'selectAll', label: 'Seleccionar todo' }
        ]);
        editMenu.popup({ window: this.operatorWindow });
      } else if (selectionText && selectionText.trim().length > 0) {
        const selectMenu = Menu.buildFromTemplate([
          { role: 'copy', label: 'Copiar' }
        ]);
        selectMenu.popup({ window: this.operatorWindow });
      }
    });

    // Redirigir mensajes de consola del renderer a stdout para diagnósticos claros
    this.operatorWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
      console.log(`[Operator Console] [lvl ${level}] ${message} (${sourceId}:${line})`);
    });

    this.operatorWindow.loadFile(
      path.join(__dirname, '../../renderer/shared/shell.html')
    );

    // Abrir maximizado para que ocupe toda la pantalla del operador
    this.operatorWindow.maximize();

    const isWindows = process.platform === 'win32';

    // Eventos de ciclo de vida del operador: proteger la proyección en pantalla secundaria sin robar el foco
    this.operatorWindow.on('minimize', () => {
      const { secondaryDisplay } = this.getDisplays();
      if (this.publicWindow && !this.publicWindow.isDestroyed() && secondaryDisplay) {
        this.applySecondaryDisplayBounds(secondaryDisplay, { focusOperator: false });
      }
    });

    this.operatorWindow.on('blur', () => {
      if (!isWindows) return;
      const { secondaryDisplay } = this.getDisplays();
      if (this.publicWindow && !this.publicWindow.isDestroyed() && secondaryDisplay) {
        this.publicWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      }
    });

    this.operatorWindow.on('restore', () => {
      const { secondaryDisplay } = this.getDisplays();
      if (this.publicWindow && !this.publicWindow.isDestroyed() && secondaryDisplay) {
        this.applySecondaryDisplayBounds(secondaryDisplay, { focusOperator: false });
      }
    });

    this.operatorWindow.on('closed', () => {
      this.operatorWindow = null;
      // Si se cierra el panel del operador, se cierra la aplicación
      if (this.publicWindow && !this.publicWindow.isDestroyed()) {
        this.publicWindow.close();
      }
    });

    return this.operatorWindow;
  }

  /**
   * Aplica las dimensiones y pantalla completa limpia a la ventana pública
   * En Windows 10/11 oculta 100% la barra de tareas y aprovecha todos los bordes físicos de la TV;
   * en Linux preserva el comportamiento nativo de pantalla completa del gestor de ventanas.
   */
  applySecondaryDisplayBounds(secondaryDisplay, { focusOperator = true } = {}) {
    if (!this.publicWindow || this.publicWindow.isDestroyed() || !secondaryDisplay) return;

    const isWindows = process.platform === 'win32';
    this.publicWindow.setMenuBarVisibility(false);

    if (isWindows) {
      this.publicWindow.setBounds(secondaryDisplay.bounds);
      this.publicWindow.setFullScreen(true);
      this.publicWindow.setKiosk(true);
      this.publicWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    } else {
      this.publicWindow.setFullScreen(false);
      this.publicWindow.setBounds(secondaryDisplay.bounds);
      this.publicWindow.setFullScreen(true);
    }

    if (typeof this.publicWindow.showInactive === 'function') {
      this.publicWindow.showInactive();
    } else {
      this.publicWindow.show();
    }

    if (focusOperator && this.operatorWindow && !this.operatorWindow.isDestroyed() && !this.operatorWindow.isMinimized()) {
      this.operatorWindow.focus();
    }
  }

  /**
   * Crea la Ventana Pública (Salida Congregacional en Proyector / TV)
   */
  createPublicWindow() {
    const { secondaryDisplay, primaryDisplay } = this.getDisplays();
    const targetDisplay = secondaryDisplay || primaryDisplay;
    const isSingleMonitor = !secondaryDisplay;
    const isWindows = process.platform === 'win32';

    const appIcon = path.join(__dirname, '../../assets/icons/ima-logo.png');

    const windowOptions = {
      title: 'IMA — Proyección Pública',
      icon: appIcon,
      x: targetDisplay.bounds.x + (isSingleMonitor ? 100 : 0),
      y: targetDisplay.bounds.y + (isSingleMonitor ? 100 : 0),
      width: isSingleMonitor ? 960 : targetDisplay.bounds.width,
      height: isSingleMonitor ? 540 : targetDisplay.bounds.height,
      frame: isSingleMonitor, // Con marco solo en desarrollo con 1 monitor
      fullscreen: isWindows ? false : !isSingleMonitor, // En Windows se aplica tras fijar bounds; en Linux directo
      fullscreenable: true,
      skipTaskbar: !isSingleMonitor,
      alwaysOnTop: !isSingleMonitor,
      autoHideMenuBar: true,
      resizable: isWindows ? isSingleMonitor : true,
      minWidth: 480,
      minHeight: 270,
      backgroundColor: '#000000',
      ...(isWindows
        ? {
            thickFrame: false, // Desactiva marcos invisibles y bordes de redimensionado en Windows 10/11
            roundedCorners: false, // Desactiva esquinas redondeadas en Windows 11 para proyección 100% rectangular
            kiosk: false,
            minimizable: isSingleMonitor,
            hasShadow: false
          }
        : {}),
      webPreferences: {
        preload: path.join(__dirname, '../../preload/preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    };

    this.publicWindow = new BrowserWindow(windowOptions);

    SecurityConfig.secureWindow(this.publicWindow);

    this.publicWindow.loadFile(
      path.join(__dirname, '../../renderer/projection/projection.html')
    );

    if (!isSingleMonitor && secondaryDisplay) {
      this.applySecondaryDisplayBounds(secondaryDisplay, { focusOperator: true });
    }

    // Asegurar que al estar listo para mostrarse fije la pantalla completa limpia sin bordes ni barra
    this.publicWindow.once('ready-to-show', () => {
      const { secondaryDisplay: secDisp } = this.getDisplays();
      if (secDisp && this.publicWindow && !this.publicWindow.isDestroyed()) {
        this.applySecondaryDisplayBounds(secDisp, { focusOperator: true });
      }
    });

    // Escudo ante pérdida de foco en Windows (blur): mantener nivel screen-saver sobre la barra de tareas
    this.publicWindow.on('blur', () => {
      if (!isWindows) return;
      const { secondaryDisplay: secDisp } = this.getDisplays();
      if (secDisp && this.publicWindow && !this.publicWindow.isDestroyed()) {
        this.publicWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      }
    });

    // Escudo defensivo: si el sistema intenta forzar minimización, restaurar en pantalla completa sin robar foco
    this.publicWindow.on('minimize', () => {
      const { secondaryDisplay: secDisp } = this.getDisplays();
      if (secDisp && this.publicWindow && !this.publicWindow.isDestroyed()) {
        this.publicWindow.restore();
        this.applySecondaryDisplayBounds(secDisp, { focusOperator: false });
      }
    });

    this.publicWindow.on('closed', () => {
      this.publicWindow = null;
    });

    return this.publicWindow;
  }

  /**
   * Alterna la visibilidad de la ventana pública o la re-alinea en pantalla completa en el proyector
   */
  togglePublicWindow() {
    if (!this.publicWindow || this.publicWindow.isDestroyed()) {
      this.createPublicWindow();
      return true;
    }
    const { secondaryDisplay } = this.getDisplays();
    if (secondaryDisplay) {
      this.applySecondaryDisplayBounds(secondaryDisplay);
      return true;
    } else {
      // Modo 1 monitor (laptop sin TV): si está oculta o detrás de la ventana del operador, traerla al frente flotante
      const isFloatingOrFocused = this.publicWindow.isFocused() || (typeof this.publicWindow.isAlwaysOnTop === 'function' && this.publicWindow.isAlwaysOnTop());
      if (this.publicWindow.isVisible() && isFloatingOrFocused) {
        this.publicWindow.setAlwaysOnTop(false);
        this.publicWindow.hide();
        return false;
      } else {
        this.publicWindow.setAlwaysOnTop(true, 'floating');
        this.publicWindow.show();
        this.publicWindow.focus();
        return true;
      }
    }
  }

  /**
   * Escucha eventos de conexión / desconexión HDMI o cambios de pantalla con debounce y reintento
   */
  setupDisplayListeners(projectionService) {
    if (!screen || typeof screen.on !== 'function') return;
    let debounceTimer = null;

    const handleDisplayChange = () => {
      if (debounceTimer) clearTimeout(debounceTimer);

      const reposition = () => {
        const { secondaryDisplay, displays } = this.getDisplays();
        console.log('[WindowManager] Actualización de pantallas:', displays.length, 'detectadas');
        if (this.publicWindow && !this.publicWindow.isDestroyed()) {
          if (secondaryDisplay) {
            console.log('[WindowManager] Proyector secundario activo, ajustando a pantalla completa:', secondaryDisplay.bounds);
            this.applySecondaryDisplayBounds(secondaryDisplay);
          }
          if (projectionService) {
            projectionService.emitState();
          }
        }
      };

      // Ejecución inmediata y reintento retardado para permitir negociación EDID en televisores Hisense
      reposition();
      debounceTimer = setTimeout(reposition, 1200);
    };

    screen.on('display-added', handleDisplayChange);
    screen.on('display-metrics-changed', handleDisplayChange);
    screen.on('display-removed', handleDisplayChange);
  }

  getWindows() {
    return {
      operatorWindow: this.operatorWindow,
      publicWindow: this.publicWindow
    };
  }
}

module.exports = new WindowManager();
