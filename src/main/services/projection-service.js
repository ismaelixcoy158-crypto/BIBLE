const VALID_SLIDE_TRANSITIONS = ['fade', 'slide', 'push-up', 'zoom', 'wipe', 'blur', 'flip', 'none'];
const VALID_TRANSITION_MODULES = ['bible', 'choruses', 'preaching'];

/**
 * BIBLE — ProjectionService
 * Máquina de estados centralizada e independiente para la proyección pública.
 * Administra el contenido activo, transiciones animadas adaptadas por módulo, modos de pánico y congelamiento.
 */
class ProjectionService {
  constructor() {
    this.db = null;
    this.operatorWindow = null;
    this.publicWindow = null;
    this._slideChangeSeq = 0;

    this.state = {
      activeContent: null,      // { module, title, text, reference, background, customStyles, meta }
      currentBackground: null,  // Fondo activo general del culto (compartido entre todos los módulos)
      currentTextColor: 'white',// Color de letra general del culto (Blanco / Negro)
      currentFontSize: 100,     // Escala de tamaño de letra principal en porcentaje (60% - 220%)
      currentRefFontSize: 100,  // Escala de tamaño de cita o título en porcentaje (60% - 260%)
      currentFontFamily: 'sans-serif', // Tipografía ('sans-serif', 'serif', 'bold', 'condensed')
      currentSlideTransition: 'fade',
      moduleTransitions: {
        bible: 'fade',
        choruses: 'fade',
        preaching: 'fade'
      },
      isBlackout: false,        // Pantalla a negro
      isLogo: false,            // Logotipo de la iglesia / fondo institucional
      churchIdentity: null,     // { name, logoUrl }
      isClearText: false,       // Oculta el texto pero mantiene el fondo activo
      isFrozen: false,          // Congela la emisión actual
      lastUpdated: Date.now()
    };
  }

  static normalizeSlideTransition(value) {
    const clean = String(value || '').trim().toLowerCase();
    return VALID_SLIDE_TRANSITIONS.includes(clean) ? clean : 'fade';
  }

  /**
   * Conecta SQLite opcionalmente para persistir transiciones por módulo
   */
  setDatabase(db) {
    if (!db || typeof db.prepare !== 'function') return;
    this.db = db;

    for (const mod of VALID_TRANSITION_MODULES) {
      try {
        const key = `slide_transition_${mod}`;
        let row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
        if (!row && mod === 'preaching') {
          row = this.db.prepare("SELECT value FROM settings WHERE key = 'preaching_slide_transition'").get();
        }
        if (row && row.value) {
          this.state.moduleTransitions[mod] = ProjectionService.normalizeSlideTransition(row.value);
        }
      } catch (err) {
        console.warn(`[ProjectionService] Error cargando transición para ${mod}:`, err.message);
      }
    }
    const activeMod = this.state.activeContent?.module;
    if (activeMod && this.state.moduleTransitions[activeMod]) {
      this.state.currentSlideTransition = this.state.moduleTransitions[activeMod];
    }
  }

  getSlideTransition(moduleName = null) {
    if (moduleName && VALID_TRANSITION_MODULES.includes(moduleName)) {
      return this.state.moduleTransitions[moduleName] || 'fade';
    }
    return this.state.currentSlideTransition || 'fade';
  }

  updateSlideTransition(transition, moduleName = null) {
    const normalized = ProjectionService.normalizeSlideTransition(transition);
    const targetMod = moduleName && VALID_TRANSITION_MODULES.includes(moduleName) ? moduleName : null;

    if (targetMod) {
      this.state.moduleTransitions = {
        ...this.state.moduleTransitions,
        [targetMod]: normalized
      };
      if (this.db && typeof this.db.prepare === 'function') {
        try {
          this.db.prepare(`
            INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
          `).run(`slide_transition_${targetMod}`, normalized);
          if (targetMod === 'preaching') {
            this.db.prepare(`
              INSERT INTO settings (key, value) VALUES ('preaching_slide_transition', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value
            `).run(normalized);
          }
        } catch (err) {
          console.warn('[ProjectionService] Error guardando transición en SQLite:', err.message);
        }
      }
    }

    if (!targetMod || this.state.activeContent?.module === targetMod) {
      this.state.currentSlideTransition = normalized;
      if (this.state.activeContent && (!targetMod || this.state.activeContent.module === targetMod)) {
        this.state.activeContent.slideTransition = normalized;
      }
    }

    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  getState() {
    return {
      ...this.state,
      moduleTransitions: { ...this.state.moduleTransitions }
    };
  }

  computeTransitionDirection(prevContent, payload) {
    if (payload.transitionDirection === 1 || payload.transitionDirection === -1) {
      return payload.transitionDirection;
    }
    if (!prevContent || prevContent.module !== payload.module) {
      return 1;
    }
    const mod = payload.module;
    if (mod === 'preaching') {
      if (
        prevContent.preachingId !== undefined &&
        prevContent.preachingId === payload.preachingId &&
        typeof payload.slideIndex === 'number' &&
        typeof prevContent.slideIndex === 'number' &&
        payload.slideIndex < prevContent.slideIndex
      ) {
        return -1;
      }
      return 1;
    }
    if (mod === 'choruses') {
      if (
        prevContent.title === payload.title &&
        typeof payload.slideIndex === 'number' &&
        typeof prevContent.slideIndex === 'number' &&
        payload.slideIndex < prevContent.slideIndex
      ) {
        return -1;
      }
      return 1;
    }
    if (mod === 'bible') {
      if (prevContent.bookId && payload.bookId && prevContent.bookId === payload.bookId) {
        const prevChap = Number(prevContent.chapter || 0);
        const nextChap = Number(payload.chapter || 0);
        if (nextChap < prevChap) return -1;
        if (nextChap === prevChap) {
          const prevV = Number(prevContent.verseNumber || 0);
          const nextV = Number(payload.verseNumber || 0);
          if (nextV > 0 && prevV > 0 && nextV < prevV) return -1;
        }
      }
      return 1;
    }
    return 1;
  }

  /**
   * Vincula las referencias de las ventanas creadas
   */
  setWindows({ operatorWindow, publicWindow }) {
    this.operatorWindow = operatorWindow;
    this.publicWindow = publicWindow;
  }

  /**
   * Retorna una copia inmutable del estado actual
   */
  getState() {
    return { ...this.state };
  }

  /**
   * Actualiza los datos de la identidad institucional disponibles para proyección
   */
  setChurchIdentity(identity) {
    this.state.churchIdentity = identity;
    if (this.state.isLogo) {
      this.emitState();
    }
  }

  /**
   * Proyecta un nuevo contenido aprobado por el operador
   * @param {Object} payload Contenido a proyectar
   */
  project(payload) {
    const prevContent = this.state.activeContent;

    // Si el payload trae un fondo explícito, actualizamos el fondo global del servicio
    if (payload.background) {
      this.state.currentBackground = payload.background;
    } else if (this.state.currentBackground) {
      // Si el contenido proyectado no trae fondo explícito, preservamos el fondo global activo
      payload.background = this.state.currentBackground;
    } else if (this.state.activeContent?.background) {
      payload.background = this.state.activeContent.background;
      this.state.currentBackground = this.state.activeContent.background;
    }

    // Preservar o actualizar el color de letra general
    if (payload.textColor) {
      this.state.currentTextColor = payload.textColor;
    } else if (this.state.currentTextColor && !payload.textColor) {
      payload.textColor = this.state.currentTextColor;
    }

    // Preservar o actualizar el tamaño de letra general
    if (payload.fontSize !== undefined) {
      this.state.currentFontSize = payload.fontSize;
    } else if (this.state.currentFontSize && payload.fontSize === undefined) {
      payload.fontSize = this.state.currentFontSize;
    }

    // Preservar o actualizar el tamaño de la cita / título en pantalla
    if (payload.refFontSize !== undefined) {
      this.state.currentRefFontSize = Math.max(60, Math.min(260, parseInt(payload.refFontSize, 10) || 100));
      payload.refFontSize = this.state.currentRefFontSize;
    } else if (this.state.currentRefFontSize && payload.refFontSize === undefined) {
      payload.refFontSize = this.state.currentRefFontSize;
    }

    // Preservar o actualizar la tipografía general
    if (payload.fontFamily) {
      this.state.currentFontFamily = payload.fontFamily;
    } else if (this.state.currentFontFamily && !payload.fontFamily) {
      payload.fontFamily = this.state.currentFontFamily;
    }

    // Transición adaptativa por módulo (Biblia, Coritos, Predicación) y dirección automática
    const mod = payload.module || 'bible';
    const suppressTransition = Boolean(payload.suppressTransition);
    const configuredTransition = payload.slideTransition
      ? ProjectionService.normalizeSlideTransition(payload.slideTransition)
      : this.getSlideTransition(mod);
    const resolvedTransition = suppressTransition ? 'none' : configuredTransition;
    if (VALID_TRANSITION_MODULES.includes(mod) && !suppressTransition) {
      if (payload.slideTransition) {
        this.state.moduleTransitions[mod] = configuredTransition;
      }
      this.state.currentSlideTransition = configuredTransition;
    }
    const transitionDirection = this.computeTransitionDirection(prevContent, payload);

    let slideChangeToken = payload.slideChangeToken;
    if (slideChangeToken === undefined) {
      const changedSlide = !prevContent ||
        prevContent.module !== mod ||
        prevContent.slideUrl !== payload.slideUrl ||
        prevContent.renderMode !== payload.renderMode ||
        prevContent.slideIndex !== payload.slideIndex ||
        prevContent.text !== payload.text ||
        prevContent.reference !== payload.reference ||
        prevContent.title !== payload.title;
      if (changedSlide) {
        this._slideChangeSeq += 1;
      }
      slideChangeToken = this._slideChangeSeq;
    } else if (typeof slideChangeToken === 'number' && slideChangeToken > this._slideChangeSeq) {
      this._slideChangeSeq = slideChangeToken;
    }

    // Al proyectar nuevo contenido aprobado por el operador, desactivamos automáticamente
    // cualquier modo de pánico previo (blackout, logo, clearText) y descongelamos la emisión
    this.state.activeContent = {
      ...payload,
      slideTransition: resolvedTransition,
      transitionDirection,
      slideChangeToken
    };
    this.state.isBlackout = false;
    this.state.isLogo = false;
    this.state.isClearText = false;
    this.state.isFrozen = false;
    this.state.lastUpdated = Date.now();

    this.emitState();
    return this.getState();
  }

  /**
   * Activa o desactiva la pantalla a negro
   */
  toggleBlackout(forceState = null) {
    this.state.isBlackout = forceState !== null ? forceState : !this.state.isBlackout;
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Activa o desactiva la pantalla de Logotipo
   */
  toggleLogo(forceState = null) {
    this.state.isLogo = forceState !== null ? forceState : !this.state.isLogo;
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Oculta o muestra el texto sobre el fondo
   */
  toggleClearText(forceState = null) {
    this.state.isClearText = forceState !== null ? forceState : !this.state.isClearText;
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Actualiza el fondo de la emisión activa en tiempo real y lo memoriza globalmente
   */
  updateBackground(background) {
    this.state.currentBackground = background;
    if (this.state.activeContent) {
      this.state.activeContent.background = background;
    }
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Actualiza el color de letra (blanco / negro) en tiempo real y lo memoriza globalmente
   */
  updateTextColor(textColor) {
    this.state.currentTextColor = textColor;
    if (this.state.activeContent) {
      this.state.activeContent.textColor = textColor;
    }
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Actualiza el tamaño de letra en tiempo real (porcentaje 60% - 220%)
   */
  updateFontSize(fontSize) {
    const clamped = Math.max(60, Math.min(220, parseInt(fontSize, 10) || 100));
    this.state.currentFontSize = clamped;
    if (this.state.activeContent) {
      this.state.activeContent.fontSize = clamped;
    }
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Actualiza el tamaño de la cita o título en tiempo real (porcentaje 60% - 260%)
   */
  updateRefFontSize(refFontSize) {
    const clamped = Math.max(60, Math.min(260, parseInt(refFontSize, 10) || 100));
    this.state.currentRefFontSize = clamped;
    if (this.state.activeContent) {
      this.state.activeContent.refFontSize = clamped;
    }
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Actualiza la tipografía / tipo de letra en tiempo real
   */
  updateFontFamily(fontFamily) {
    this.state.currentFontFamily = fontFamily || 'sans-serif';
    if (this.state.activeContent) {
      this.state.activeContent.fontFamily = this.state.currentFontFamily;
    }
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Congela o descongela la emisión
   */
  toggleFreeze(forceState = null) {
    this.state.isFrozen = forceState !== null ? forceState : !this.state.isFrozen;
    this.state.lastUpdated = Date.now();
    this.emitState();
    return this.getState();
  }

  /**
   * Envía un comando de control de reproducción multimedia (Play, Pause, Seek, Volume, Loop, Stop)
   */
  sendMediaCommand(commandData) {
    if (this.publicWindow && !this.publicWindow.isDestroyed()) {
      this.publicWindow.webContents.send('projection:media-command', commandData);
    }
    if (this.operatorWindow && !this.operatorWindow.isDestroyed()) {
      this.operatorWindow.webContents.send('projection:media-command', commandData);
    }
  }

  /**
   * Notifica el tiempo transcurrido del video desde la pantalla pública al monitor del operador
   */
  notifyMediaTimeUpdate(timeData) {
    if (this.operatorWindow && !this.operatorWindow.isDestroyed()) {
      this.operatorWindow.webContents.send('projection:media-time-update', timeData);
    }
  }

  /**
   * Emite el estado a la ventana pública y al monitor del operador
   */
  emitState() {
    const currentState = this.getState();

    // 1. Notificar a la pantalla pública congregacional
    if (this.publicWindow && !this.publicWindow.isDestroyed()) {
      this.publicWindow.webContents.send('projection:update', currentState);
    }

    // 2. Notificar al panel del operador (para la vista previa 16:9 y botones de estado)
    if (this.operatorWindow && !this.operatorWindow.isDestroyed()) {
      this.operatorWindow.webContents.send('projection:preview-update', currentState);
    }
  }
}

const defaultProjectionService = new ProjectionService();
module.exports = defaultProjectionService;
module.exports.ProjectionService = ProjectionService;
module.exports.VALID_SLIDE_TRANSITIONS = VALID_SLIDE_TRANSITIONS;
module.exports.VALID_TRANSITION_MODULES = VALID_TRANSITION_MODULES;
