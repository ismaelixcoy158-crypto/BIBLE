const dbManager = require('../../database/database.js');
const CountdownRepository = require('../../database/repositories/countdown.repository.js');
const projectionService = require('./projection-service.js');

/**
 * BIBLE — CountdownService
 * Motor de tiempo de alta precisión (sin desfase) para cuentas regresivas de culto.
 */
class CountdownService {
  constructor() {
    this.repo = null;
    this.timerInterval = null;
    this.state = {
      totalSeconds: 300,
      remainingSeconds: 300,
      isRunning: false,
      isPaused: false,
      isFinished: false,
      formattedTime: '05:00',
      endMessage: '¡Bienvenidos a la Casa de Dios! El culto ha comenzado',
      subtitle: 'El culto comenzará en breve',
      background: null,
      textColor: null,
      fontSize: null,
      titleFontSize: 100,
      endFontSize: 100,
      fontFamily: null
    };
    this.targetEndTime = null;
    this.isProjected = false;
  }

  clampFontScale(value, min = 60, max = 280, fallback = 100) {
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  }

  project(options = {}) {
    if (options.background) {
      this.state.background = options.background;
      projectionService.updateBackground(options.background);
    }
    if (options.textColor) {
      this.state.textColor = options.textColor;
      projectionService.updateTextColor(options.textColor);
    }
    if (options.fontSize !== undefined && options.fontSize !== null) {
      this.state.fontSize = options.fontSize;
      projectionService.updateFontSize(options.fontSize);
    }
    if (options.fontFamily) {
      this.state.fontFamily = options.fontFamily;
      projectionService.updateFontFamily(options.fontFamily);
    }
    if (options.subtitle !== undefined && options.subtitle !== null) {
      this.state.subtitle = options.subtitle;
    }
    if (options.endMessage !== undefined && options.endMessage !== null) {
      this.state.endMessage = options.endMessage;
    }
    if (options.titleFontSize !== undefined && options.titleFontSize !== null) {
      this.state.titleFontSize = this.clampFontScale(options.titleFontSize, 60, 260, 100);
    }
    if (options.endFontSize !== undefined && options.endFontSize !== null) {
      this.state.endFontSize = this.clampFontScale(options.endFontSize, 60, 280, 100);
    }
    this.isProjected = true;
    this.emitSync(true);
    return this.getState();
  }

  init() {
    if (!this.repo) {
      const db = dbManager.getInstance();
      this.repo = new CountdownRepository(db);
    }
  }

  getPresets() {
    this.init();
    return this.repo.getAllPresets();
  }

  getState() {
    return {
      ...this.state,
      fontSize: projectionService.state.currentFontSize || this.state.fontSize || 100,
      titleFontSize: this.state.titleFontSize || projectionService.state.currentRefFontSize || 100,
      endFontSize: this.state.endFontSize || 100,
      fontFamily: projectionService.state.currentFontFamily || this.state.fontFamily || 'sans-serif',
      textColor: projectionService.state.currentTextColor || this.state.textColor || 'white',
      background: this.state.background || projectionService.state.currentBackground
    };
  }

  formatTime(totalSecs) {
    const s = Math.max(0, Math.floor(totalSecs));
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;

    const pad = (n) => String(n).padStart(2, '0');
    if (hours > 0) {
      return `${hours}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  }

  /**
   * Actualiza títulos, mensaje final y tamaños sin detener ni reiniciar el conteo activo
   */
  updateSettings({ subtitle, endMessage, titleFontSize, endFontSize } = {}) {
    if (subtitle !== undefined && subtitle !== null) {
      this.state.subtitle = subtitle;
    }
    if (endMessage !== undefined && endMessage !== null) {
      this.state.endMessage = endMessage;
    }
    if (titleFontSize !== undefined && titleFontSize !== null) {
      this.state.titleFontSize = this.clampFontScale(titleFontSize, 60, 260, 100);
    }
    if (endFontSize !== undefined && endFontSize !== null) {
      this.state.endFontSize = this.clampFontScale(endFontSize, 60, 280, 100);
    }
    this.emitSync();
    return this.getState();
  }

  setTime(seconds = 300, endMessage = null, background = null, subtitle = null, extra = {}) {
    this.stopInterval();
    const safeSecs = Math.max(0, Math.floor(seconds));
    this.state.totalSeconds = safeSecs;
    this.state.remainingSeconds = safeSecs;
    this.state.formattedTime = this.formatTime(safeSecs);
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.state.isFinished = false;
    if (endMessage !== null && endMessage !== undefined) this.state.endMessage = endMessage;
    if (background !== null && background !== undefined) this.state.background = background;
    if (subtitle !== null && subtitle !== undefined) this.state.subtitle = subtitle;
    if (extra?.titleFontSize !== undefined) {
      this.state.titleFontSize = this.clampFontScale(extra.titleFontSize, 60, 260, 100);
    }
    if (extra?.endFontSize !== undefined) {
      this.state.endFontSize = this.clampFontScale(extra.endFontSize, 60, 280, 100);
    }

    this.emitSync();
    return this.getState();
  }

  addSeconds(delta = 60) {
    if (this.state.isFinished) {
      return this.setTime(Math.max(0, delta));
    }
    const newRemaining = Math.max(0, this.state.remainingSeconds + delta);
    this.state.remainingSeconds = newRemaining;
    if (newRemaining > this.state.totalSeconds) {
      this.state.totalSeconds = newRemaining;
    }
    this.state.formattedTime = this.formatTime(newRemaining);
    if (this.state.isRunning) {
      this.targetEndTime = Date.now() + newRemaining * 1000;
    }
    this.emitSync();
    return this.getState();
  }

  startInterval() {
    this.timerInterval = setInterval(() => {
      const now = Date.now();
      const diffSecs = (this.targetEndTime - now) / 1000;

      if (diffSecs <= 0) {
        this.finish();
      } else {
        const remaining = Math.ceil(diffSecs);
        if (remaining !== this.state.remainingSeconds) {
          this.state.remainingSeconds = remaining;
          this.state.formattedTime = this.formatTime(this.state.remainingSeconds);
          this.emitSync();
        }
      }
    }, 250);
  }

  start(seconds = null, endMessage = null, background = null, subtitle = null, extra = {}) {
    this.stopInterval();

    if (seconds !== null && seconds !== undefined) {
      const safeSecs = Math.max(0, Math.floor(seconds));
      this.state.totalSeconds = safeSecs;
      this.state.remainingSeconds = safeSecs;
    }

    if (this.state.remainingSeconds <= 0) {
      this.state.remainingSeconds = this.state.totalSeconds || 300;
    }

    this.state.isRunning = true;
    this.state.isPaused = false;
    this.state.isFinished = false;
    this.state.formattedTime = this.formatTime(this.state.remainingSeconds);
    if (endMessage !== null && endMessage !== undefined) this.state.endMessage = endMessage;
    if (background !== null && background !== undefined) this.state.background = background;
    if (subtitle !== null && subtitle !== undefined) this.state.subtitle = subtitle;
    if (extra?.titleFontSize !== undefined) {
      this.state.titleFontSize = this.clampFontScale(extra.titleFontSize, 60, 260, 100);
    }
    if (extra?.endFontSize !== undefined) {
      this.state.endFontSize = this.clampFontScale(extra.endFontSize, 60, 280, 100);
    }

    this.targetEndTime = Date.now() + this.state.remainingSeconds * 1000;
    this.isProjected = true;
    this.emitSync(true);
    this.startInterval();

    return this.getState();
  }

  pause() {
    if (!this.state.isRunning || this.state.isPaused) return this.getState();

    this.stopInterval();
    this.state.isRunning = false;
    this.state.isPaused = true;
    this.emitSync();
    return this.getState();
  }

  resume() {
    if (!this.state.isPaused) return this.getState();

    this.state.isRunning = true;
    this.state.isPaused = false;
    this.targetEndTime = Date.now() + this.state.remainingSeconds * 1000;
    this.startInterval();

    this.emitSync();
    return this.getState();
  }

  reset() {
    this.stopInterval();
    this.state.remainingSeconds = this.state.totalSeconds;
    this.state.formattedTime = this.formatTime(this.state.totalSeconds);
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.state.isFinished = false;

    this.emitSync();
    return this.getState();
  }

  finish() {
    this.stopInterval();
    this.state.remainingSeconds = 0;
    this.state.formattedTime = this.formatTime(0);
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.state.isFinished = true;

    this.emitSync();
  }

  stopInterval() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  emitSync(force = false) {
    const isCountdownActive = force || this.isProjected || projectionService.state.activeContent?.module === 'countdown';
    if (!isCountdownActive) {
      return;
    }
    this.isProjected = true;
    const isFinished = Boolean(this.state.isFinished);
    const activeFontSize = projectionService.state.currentFontSize || this.state.fontSize || 100;
    const activeTitleFontSize = this.state.titleFontSize || projectionService.state.currentRefFontSize || 100;
    const activeEndFontSize = this.state.endFontSize || 100;
    const activeFontFamily = projectionService.state.currentFontFamily || this.state.fontFamily || 'sans-serif';
    const activeTextColor = projectionService.state.currentTextColor || this.state.textColor || 'white';
    const activeBackground = this.state.background || projectionService.state.currentBackground;

    projectionService.project({
      module: 'countdown',
      title: isFinished ? (this.state.subtitle || 'Culto Iniciado') : (this.state.subtitle || 'Cuenta Regresiva'),
      text: isFinished ? this.state.endMessage : this.state.formattedTime,
      reference: isFinished ? '¡Bienvenidos!' : (this.state.subtitle || 'Inicio de Culto'),
      refPosition: 'top',
      background: activeBackground,
      textColor: activeTextColor,
      fontSize: activeFontSize,
      refFontSize: activeTitleFontSize,
      endFontSize: activeEndFontSize,
      fontFamily: activeFontFamily,
      countdown: { ...this.state }
    });
  }
}

module.exports = new CountdownService();

