/**
 * BIBLE — CountdownController
 * Arquitectura Orientada a Objetos para el Módulo de Cuenta Regresiva de Entrada.
 *
 * Características:
 * 1. Tiempo Personalizado (Horas, Minutos, Segundos) y Ajustes Rápidos (+1m, +5m, -1m).
 * 2. Preajustes Rápidos Dinámicos cargados desde base de datos.
 * 3. Proyección en Pantalla Pública directa o al iniciar el temporizador.
 * 4. Integración estandarizada con ProjectionToolbarController:
 *    - Selector de Fondo de Proyección (Modal con video en bucle, fotos locales, URLs HTTP, degradados).
 *    - Selector de Color de Letra (Blanco / Negro).
 *    - Selector de Tipografía (Moderna Sans, Clásica Bíblica, Impacto Bold, Condensada).
 *    - Control de Tamaño de Letra (A- / 100% / A+).
 * 5. Tally EN PANTALLA PÚBLICA en tiempo real.
 * 6. Campanilla triunfal opcional al llegar a 00:00:00 con Web Audio API.
 */
import { ProjectionToolbarController } from '../../../shared/js/projection-toolbar.js';

const COUNTDOWN_PREFS_KEY = 'ima_countdown_font_prefs';

function clampFontSize(val, min, max, fallback = 100) {
  const num = parseInt(val, 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function pad2(val) {
  return String(Math.max(0, Math.floor(Number(val) || 0))).padStart(2, '0');
}

export class CountdownController {
  constructor() {
    this.presets = [];
    this.selectedSeconds = 300; // 5 minutos por defecto
    this.pollInterval = null;
    this.wasFinished = false;
    this.audioCtx = null;
    this.isEditingTime = false;
    this.timeInputsDirty = false;
    this.previewEndMode = false;
    this.feedbackTimer = null;

    this.fontPrefs = this.loadFontPrefs();

    this.cacheElements();
    this.init();
  }

  loadFontPrefs() {
    const defaults = { titleFontSize: 100, endFontSize: 100 };
    try {
      const saved = JSON.parse(localStorage.getItem(COUNTDOWN_PREFS_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return defaults;
      return {
        titleFontSize: clampFontSize(saved.titleFontSize, 60, 260, 100),
        endFontSize: clampFontSize(saved.endFontSize, 60, 280, 100)
      };
    } catch (_) {
      return defaults;
    }
  }

  saveFontPrefs() {
    try {
      localStorage.setItem(COUNTDOWN_PREFS_KEY, JSON.stringify(this.fontPrefs));
    } catch (_) {}
  }

  cacheElements() {
    // Header & Tally
    this.btnProjectCountdown = document.getElementById('btnProjectCountdown');
    this.txtBtnProjectCountdown = document.getElementById('txtBtnProjectCountdown');
    this.countdownTallyChip = document.getElementById('countdownTallyChip');
    this.txtCountdownTally = document.getElementById('txtCountdownTally');

    // Escenario y Reloj Digital
    this.stageCard = document.querySelector('.timer-stage-card');
    this.previewSubtitleDisplay = document.getElementById('previewSubtitleDisplay');
    this.clockDisplay = document.getElementById('digitalClockDisplay');

    // Configuración de Tiempo Personalizado
    this.inputCustomHours = document.getElementById('inputCustomHours');
    this.inputCustomMinutes = document.getElementById('inputCustomMinutes');
    this.inputCustomSeconds = document.getElementById('inputCustomSeconds');
    this.btnSetCustomTime = document.getElementById('btnSetCustomTime');
    this.countdownFeedback = document.getElementById('countdownFeedback');

    // Ajustes Rápidos
    this.btnQuickSub15s = document.getElementById('btnQuickSub15s');
    this.btnQuickAdd15s = document.getElementById('btnQuickAdd15s');
    this.btnQuickSub1 = document.getElementById('btnQuickSub1');
    this.btnQuickAdd1 = document.getElementById('btnQuickAdd1');
    this.btnQuickAdd5 = document.getElementById('btnQuickAdd5');

    // Preajustes
    this.presetsContainer = document.getElementById('presetsRow');

    // Controles Maestros
    this.btnStart = document.getElementById('btnStartCountdown');
    this.btnPause = document.getElementById('btnPauseCountdown');
    this.btnResume = document.getElementById('btnResumeCountdown');
    this.btnReset = document.getElementById('btnResetCountdown');

    // Ajustes de Texto y Tamaños
    this.inputSubtitle = document.getElementById('inputSubtitle');
    this.inputEndMessage = document.getElementById('inputEndMessage');
    this.chkEndChime = document.getElementById('chkEndChime');
    this.btnTitleFontDec = document.getElementById('btnTitleFontDec');
    this.btnTitleFontInc = document.getElementById('btnTitleFontInc');
    this.titleFontSizeBadge = document.getElementById('titleFontSizeBadge');
    this.btnEndFontDec = document.getElementById('btnEndFontDec');
    this.btnEndFontInc = document.getElementById('btnEndFontInc');
    this.endFontSizeBadge = document.getElementById('endFontSizeBadge');
    this.btnPreviewEndMessage = document.getElementById('btnPreviewEndMessage');

    // Barra Inferior
    this.countdownLiveStatus = document.getElementById('countdownLiveStatus');
    this.bottomBarContainer = document.querySelector('.countdown-bottom-bar');
  }

  applyFontPrefsUI() {
    if (this.stageCard) {
      this.stageCard.style.setProperty('--countdown-title-scale', String(this.fontPrefs.titleFontSize / 100));
      this.stageCard.style.setProperty('--countdown-end-scale', String(this.fontPrefs.endFontSize / 100));
    }
    if (this.titleFontSizeBadge) {
      this.titleFontSizeBadge.textContent = `${this.fontPrefs.titleFontSize}%`;
    }
    if (this.endFontSizeBadge) {
      this.endFontSizeBadge.textContent = `${this.fontPrefs.endFontSize}%`;
    }
    if (this.previewSubtitleDisplay && this.inputSubtitle) {
      this.previewSubtitleDisplay.textContent = this.inputSubtitle.value.trim() || 'Cuenta Regresiva';
    }
    this.saveFontPrefs();
  }

  async adjustFontPref(type, delta) {
    if (type === 'title') {
      this.fontPrefs.titleFontSize = clampFontSize(this.fontPrefs.titleFontSize + delta, 60, 260, 100);
    } else if (type === 'end') {
      this.fontPrefs.endFontSize = clampFontSize(this.fontPrefs.endFontSize + delta, 60, 280, 100);
    }
    this.applyFontPrefsUI();

    await window.bibleAPI.countdown.updateSettings({
      subtitle: this.inputSubtitle?.value.trim(),
      endMessage: this.inputEndMessage?.value.trim(),
      titleFontSize: this.fontPrefs.titleFontSize,
      endFontSize: this.fontPrefs.endFontSize
    });
    await this.syncState();
  }

  showFeedback(msg) {
    if (!this.countdownFeedback) return;
    this.countdownFeedback.textContent = msg;
    this.countdownFeedback.style.display = 'block';
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => {
      if (this.countdownFeedback) this.countdownFeedback.style.display = 'none';
    }, 3000);
  }

  markTimeInputsDirty(dirty) {
    this.timeInputsDirty = Boolean(dirty);
    if (this.btnSetCustomTime) {
      this.btnSetCustomTime.classList.toggle('needs-apply', this.timeInputsDirty);
    }
  }

  async init() {
    this.initToolbar();
    this.bindEvents();
    this.applyFontPrefsUI();
    await window.bibleAPI.countdown.updateSettings({
      titleFontSize: this.fontPrefs.titleFontSize,
      endFontSize: this.fontPrefs.endFontSize
    });
    await this.loadPresets();
    await this.syncState();

    // Sincronizar estado cada 500ms
    this.pollInterval = setInterval(() => this.syncState(), 500);
  }

  initToolbar() {
    if (!this.bottomBarContainer) return;

    this.toolbar = new ProjectionToolbarController({
      container: this.bottomBarContainer,
      module: 'countdown',
      onBackgroundChange: async (bg) => {
        const state = await window.bibleAPI.countdown.getState();
        const projState = await window.bibleAPI.projection.getState();
        if (projState.activeContent?.module === 'countdown') {
          await window.bibleAPI.countdown.project({ background: bg });
        }
      },
      onTextColorChange: async (color) => {
        const state = await window.bibleAPI.countdown.getState();
        const projState = await window.bibleAPI.projection.getState();
        if (projState.activeContent?.module === 'countdown') {
          await window.bibleAPI.countdown.project({ textColor: color });
        }
      }
    });

    this.toolbar.init();
  }

  async loadPresets() {
    try {
      this.presets = await window.bibleAPI.countdown.getPresets();
      this.renderPresets();
    } catch (err) {
      console.error('[CountdownController] Error al cargar preajustes:', err);
    }
  }

  renderPresets() {
    if (!this.presetsContainer) return;
    this.presetsContainer.innerHTML = '';

    this.presets.forEach(preset => {
      const btn = document.createElement('button');
      const isActive = preset.duration_seconds === this.selectedSeconds;
      btn.className = `preset-chip-btn ${isActive ? 'active' : ''}`;
      btn.textContent = preset.name;
      btn.dataset.seconds = preset.duration_seconds;

      btn.addEventListener('click', async () => {
        this.selectedSeconds = preset.duration_seconds;
        this.previewEndMode = false;
        if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
        this.markTimeInputsDirty(false);
        this.updateCustomInputsFromSeconds(this.selectedSeconds, true);
        this.renderPresets();

        if (preset.end_message && this.inputEndMessage) {
          this.inputEndMessage.value = preset.end_message;
        }

        await window.bibleAPI.countdown.setTime({
          seconds: this.selectedSeconds,
          endMessage: this.inputEndMessage?.value.trim(),
          subtitle: this.inputSubtitle?.value.trim(),
          titleFontSize: this.fontPrefs.titleFontSize,
          endFontSize: this.fontPrefs.endFontSize
        });

        await this.syncState();
      });

      this.presetsContainer.appendChild(btn);
    });
  }

  isEditingTimeInputs() {
    const active = document.activeElement;
    return active === this.inputCustomHours ||
      active === this.inputCustomMinutes ||
      active === this.inputCustomSeconds;
  }

  updateCustomInputsFromSeconds(totalSecs, force = false) {
    if (!force && (this.isEditingTime || this.timeInputsDirty || this.isEditingTimeInputs())) {
      return;
    }
    const s = Math.max(0, Math.floor(totalSecs));
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;

    if (this.inputCustomHours) this.inputCustomHours.value = pad2(hours);
    if (this.inputCustomMinutes) this.inputCustomMinutes.value = pad2(minutes);
    if (this.inputCustomSeconds) this.inputCustomSeconds.value = pad2(seconds);
  }

  getCustomSecondsFromInputs() {
    const h = Math.max(0, Math.min(23, parseInt(this.inputCustomHours?.value, 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(this.inputCustomMinutes?.value, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(this.inputCustomSeconds?.value, 10) || 0));
    return Math.max(0, h * 3600 + m * 60 + s);
  }

  async applyCustomTime() {
    const secs = this.getCustomSecondsFromInputs();
    if (secs <= 0) {
      this.showFeedback('Ingresa al menos 1 segundo (ej. 00h : 00m : 30s).');
      this.inputCustomSeconds?.focus();
      return false;
    }

    this.previewEndMode = false;
    if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
    this.markTimeInputsDirty(false);
    this.selectedSeconds = secs;
    this.updateCustomInputsFromSeconds(secs, true);

    await window.bibleAPI.countdown.setTime({
      seconds: secs,
      endMessage: this.inputEndMessage?.value.trim(),
      subtitle: this.inputSubtitle?.value.trim(),
      titleFontSize: this.fontPrefs.titleFontSize,
      endFontSize: this.fontPrefs.endFontSize
    });
    await this.syncState();
    return true;
  }

  async syncState() {
    // Limpiar temporizador de sondeo si el operador cambió a otro módulo
    if (!this.clockDisplay || !document.body.contains(this.clockDisplay)) {
      this.destroy();
      return;
    }

    try {
      const state = await window.bibleAPI.countdown.getState();
      if (!state) return;

      const projState = await window.bibleAPI.projection.getState();
      const isProjectedNow = projState?.activeContent?.module === 'countdown' && !projState?.isBlackout;

      // 1. Tally y Botón de Proyección
      if (this.countdownTallyChip) {
        if (isProjectedNow) {
          this.countdownTallyChip.className = 'countdown-tally-chip projected';
          if (this.txtCountdownTally) this.txtCountdownTally.textContent = 'EN PANTALLA PÚBLICA';
          if (this.btnProjectCountdown) {
            this.btnProjectCountdown.classList.add('btn-primary');
            this.btnProjectCountdown.classList.remove('btn-secondary');
          }
          if (this.txtBtnProjectCountdown) this.txtBtnProjectCountdown.textContent = 'En Pantalla Pública';
        } else {
          this.countdownTallyChip.className = 'countdown-tally-chip not-projected';
          if (this.txtCountdownTally) this.txtCountdownTally.textContent = 'Temporizador en Espera';
          if (this.btnProjectCountdown) {
            this.btnProjectCountdown.classList.remove('btn-primary');
            this.btnProjectCountdown.classList.add('btn-secondary');
          }
          if (this.txtBtnProjectCountdown) this.txtBtnProjectCountdown.textContent = 'Proyectar en Pantalla';
        }
      }

      if (this.countdownLiveStatus) {
        if (isProjectedNow) {
          this.countdownLiveStatus.textContent = state.isFinished ? 'Culto Iniciado' : 'Cuenta Regresiva';
        } else {
          this.countdownLiveStatus.textContent = 'En espera';
        }
        const livePill = this.countdownLiveStatus.closest('.live-status-pill');
        if (livePill) {
          livePill.classList.toggle('live', Boolean(isProjectedNow));
        }
      }

      if (this.previewSubtitleDisplay) {
        const subText = (this.inputSubtitle?.value ?? state.subtitle ?? '').trim();
        this.previewSubtitleDisplay.textContent = state.isFinished ? '¡Bienvenidos!' : (subText || 'Cuenta Regresiva');
      }

      // 2. Pantalla Digital (o Vista Previa de Mensaje Final)
      if (state.isFinished) {
        this.previewEndMode = false;
        if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
        this.clockDisplay?.classList.add('finished');
        if (this.clockDisplay) {
          this.clockDisplay.textContent = state.endMessage || '¡Bienvenidos!';
        }
        if (this.btnStart) this.btnStart.style.display = 'none';
        if (this.btnPause) this.btnPause.style.display = 'none';
        if (this.btnResume) this.btnResume.style.display = 'none';
        if (this.btnReset) this.btnReset.style.display = 'inline-flex';

        // Reproducir campanilla sonora si acaba de finalizar
        if (!this.wasFinished && this.chkEndChime?.checked) {
          this.playEndChime();
        }
        this.wasFinished = true;
      } else {
        this.wasFinished = false;
        if (this.previewEndMode) {
          this.clockDisplay?.classList.add('finished');
          if (this.clockDisplay) {
            this.clockDisplay.textContent = this.inputEndMessage?.value.trim() || state.endMessage || '¡Bienvenidos!';
          }
        } else {
          this.clockDisplay?.classList.remove('finished');
          if (this.clockDisplay) {
            this.clockDisplay.textContent = state.formattedTime || '05:00';
          }
        }

        // Reflejar el tiempo solo si no está corriendo ni el usuario editando
        if (!state.isRunning && !state.isPaused) {
          this.updateCustomInputsFromSeconds(state.totalSeconds || state.remainingSeconds);
        }

        if (state.isRunning) {
          if (this.btnStart) this.btnStart.style.display = 'none';
          if (this.btnPause) this.btnPause.style.display = 'inline-flex';
          if (this.btnResume) this.btnResume.style.display = 'none';
          if (this.btnReset) this.btnReset.style.display = 'inline-flex';
        } else if (state.isPaused) {
          if (this.btnStart) this.btnStart.style.display = 'none';
          if (this.btnPause) this.btnPause.style.display = 'none';
          if (this.btnResume) this.btnResume.style.display = 'inline-flex';
          if (this.btnReset) this.btnReset.style.display = 'inline-flex';
        } else {
          if (this.btnStart) this.btnStart.style.display = 'inline-flex';
          if (this.btnPause) this.btnPause.style.display = 'none';
          if (this.btnResume) this.btnResume.style.display = 'none';
          if (this.btnReset) this.btnReset.style.display = 'inline-flex';
        }
      }

      // Actualizar estado activo en presets
      if (this.presetsContainer && state.totalSeconds) {
        this.selectedSeconds = state.totalSeconds;
        const chips = this.presetsContainer.querySelectorAll('.preset-chip-btn');
        chips.forEach(chip => {
          const s = parseInt(chip.dataset.seconds, 10);
          chip.classList.toggle('active', s === state.totalSeconds);
        });
      }
    } catch (err) {
      console.error('[CountdownController] Error al sincronizar estado:', err);
    }
  }

  playEndChime() {
    try {
      if (!this.audioCtx) {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      const ctx = this.audioCtx;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 (Acorde Mayor Triunfal)
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;

        const startTime = ctx.currentTime + (index * 0.15);
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.exponentialRampToValueAtTime(0.3, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 1.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 1.2);
      });
    } catch (e) {
      console.warn('[CountdownController] No se pudo reproducir campana sonora:', e);
    }
  }

  bindTimeUnitInput(inputEl, maxVal) {
    if (!inputEl) return;

    inputEl.addEventListener('focus', () => {
      this.isEditingTime = true;
      inputEl.select();
    });

    inputEl.addEventListener('input', () => {
      const cleaned = inputEl.value.replace(/\D/g, '').slice(0, 2);
      if (inputEl.value !== cleaned) inputEl.value = cleaned;
      this.markTimeInputsDirty(true);
    });

    inputEl.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const clamped = Math.max(0, Math.min(maxVal, parseInt(inputEl.value, 10) || 0));
        inputEl.value = pad2(clamped);
        this.isEditingTime = false;
        await this.applyCustomTime();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const current = Math.max(0, Math.min(maxVal, parseInt(inputEl.value, 10) || 0));
        const next = e.key === 'ArrowUp'
          ? (current >= maxVal ? 0 : current + 1)
          : (current <= 0 ? maxVal : current - 1);
        inputEl.value = pad2(next);
        this.markTimeInputsDirty(true);
      }
    });

    inputEl.addEventListener('blur', () => {
      const clamped = Math.max(0, Math.min(maxVal, parseInt(inputEl.value, 10) || 0));
      inputEl.value = pad2(clamped);
      setTimeout(() => {
        if (!this.isEditingTimeInputs()) {
          this.isEditingTime = false;
        }
      }, 40);
    });
  }

  async adjustQuickSeconds(delta) {
    this.previewEndMode = false;
    if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
    this.markTimeInputsDirty(false);
    await window.bibleAPI.countdown.addSeconds(delta);
    const state = await window.bibleAPI.countdown.getState();
    this.updateCustomInputsFromSeconds(state.remainingSeconds, true);
    await this.syncState();
  }

  bindEvents() {
    // Inputs editables de Horas (0-23), Minutos (0-59) y Segundos (0-59) sin interferencias
    this.bindTimeUnitInput(this.inputCustomHours, 23);
    this.bindTimeUnitInput(this.inputCustomMinutes, 59);
    this.bindTimeUnitInput(this.inputCustomSeconds, 59);

    // Controles de Tamaño de Letra del Título y del Mensaje Final
    this.btnTitleFontDec?.addEventListener('click', () => this.adjustFontPref('title', -15));
    this.btnTitleFontInc?.addEventListener('click', () => this.adjustFontPref('title', 15));
    this.btnEndFontDec?.addEventListener('click', () => this.adjustFontPref('end', -15));
    this.btnEndFontInc?.addEventListener('click', () => this.adjustFontPref('end', 15));

    this.btnPreviewEndMessage?.addEventListener('click', async () => {
      this.previewEndMode = !this.previewEndMode;
      this.btnPreviewEndMessage.classList.toggle('btn-preview-active', this.previewEndMode);
      await this.syncState();
    });

    // 1. Proyectar en Pantalla Pública
    this.btnProjectCountdown?.addEventListener('click', async () => {
      if (this.timeInputsDirty) {
        const applied = await this.applyCustomTime();
        if (!applied) return;
      }
      await window.bibleAPI.countdown.project({
        subtitle: this.inputSubtitle?.value.trim(),
        endMessage: this.inputEndMessage?.value.trim(),
        titleFontSize: this.fontPrefs.titleFontSize,
        endFontSize: this.fontPrefs.endFontSize
      });
      await this.syncState();
    });

    // 2. Aplicar Tiempo Personalizado
    this.btnSetCustomTime?.addEventListener('click', async () => {
      this.isEditingTime = false;
      await this.applyCustomTime();
    });

    // 3. Ajustes Rápidos (-15s, +15s, -1 min, +1 min, +5 min)
    this.btnQuickSub15s?.addEventListener('click', () => this.adjustQuickSeconds(-15));
    this.btnQuickAdd15s?.addEventListener('click', () => this.adjustQuickSeconds(15));
    this.btnQuickSub1?.addEventListener('click', () => this.adjustQuickSeconds(-60));
    this.btnQuickAdd1?.addEventListener('click', () => this.adjustQuickSeconds(60));
    this.btnQuickAdd5?.addEventListener('click', () => this.adjustQuickSeconds(300));

    // 4. Iniciar Temporizador
    this.btnStart?.addEventListener('click', async () => {
      this.isEditingTime = false;
      const secs = this.getCustomSecondsFromInputs();
      if (secs <= 0) {
        this.showFeedback('Configura al menos 1 segundo para iniciar.');
        this.inputCustomSeconds?.focus();
        return;
      }

      this.previewEndMode = false;
      if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
      this.markTimeInputsDirty(false);
      this.selectedSeconds = secs;
      this.updateCustomInputsFromSeconds(secs, true);

      await window.bibleAPI.countdown.start({
        seconds: secs,
        endMessage: this.inputEndMessage?.value.trim(),
        subtitle: this.inputSubtitle?.value.trim(),
        titleFontSize: this.fontPrefs.titleFontSize,
        endFontSize: this.fontPrefs.endFontSize
      });
      await this.syncState();
    });

    // 5. Pausar
    this.btnPause?.addEventListener('click', async () => {
      await window.bibleAPI.countdown.pause();
      await this.syncState();
    });

    // 6. Reanudar
    this.btnResume?.addEventListener('click', async () => {
      await window.bibleAPI.countdown.resume();
      await this.syncState();
    });

    // 7. Reiniciar
    this.btnReset?.addEventListener('click', async () => {
      this.previewEndMode = false;
      if (this.btnPreviewEndMessage) this.btnPreviewEndMessage.classList.remove('btn-preview-active');
      this.markTimeInputsDirty(false);
      await window.bibleAPI.countdown.reset();
      await this.syncState();
    });

    // 8. Actualizar títulos y mensajes en tiempo real SIN detener ni reiniciar el conteo
    this.inputSubtitle?.addEventListener('input', () => {
      if (this.previewSubtitleDisplay) {
        this.previewSubtitleDisplay.textContent = this.inputSubtitle.value.trim() || 'Cuenta Regresiva';
      }
    });

    this.inputSubtitle?.addEventListener('change', async () => {
      await window.bibleAPI.countdown.updateSettings({
        subtitle: this.inputSubtitle.value.trim(),
        endMessage: this.inputEndMessage?.value.trim(),
        titleFontSize: this.fontPrefs.titleFontSize,
        endFontSize: this.fontPrefs.endFontSize
      });
    });

    this.inputEndMessage?.addEventListener('input', () => {
      if (this.previewEndMode && this.clockDisplay) {
        this.clockDisplay.textContent = this.inputEndMessage.value.trim() || '¡Bienvenidos!';
      }
    });

    this.inputEndMessage?.addEventListener('change', async () => {
      await window.bibleAPI.countdown.updateSettings({
        subtitle: this.inputSubtitle?.value.trim(),
        endMessage: this.inputEndMessage.value.trim(),
        titleFontSize: this.fontPrefs.titleFontSize,
        endFontSize: this.fontPrefs.endFontSize
      });
    });
  }

  destroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }
}
