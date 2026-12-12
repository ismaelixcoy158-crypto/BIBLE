/**
 * IMA · Startup IXCOY — Controlador de Intro Minimalista Adaptativa al Tema
 * Muestra el logo protagonista de IMA, "STARTUP IXCOY", la versión y el botón "Iniciar",
 * coordinando la transición animada al ingresar al espacio de trabajo.
 */

export const DEFAULT_INTRO_LOAD_MS = 750;
export const DEFAULT_EXIT_DURATION_MS = 480;

export class StartupIntroController {
  constructor({ loadDurationMs = DEFAULT_INTRO_LOAD_MS, exitDurationMs = DEFAULT_EXIT_DURATION_MS, waitForUserStart = true, onFinish = null } = {}) {
    this.loadDurationMs = loadDurationMs;
    this.exitDurationMs = exitDurationMs;
    this.waitForUserStart = waitForUserStart;
    this.onFinish = onFinish;

    this.overlay = document.getElementById('startupIntroOverlay');
    this.progressTrack = document.getElementById('introProgressTrack');
    this.progressFill = document.getElementById('introProgressFill');
    this.versionBadge = document.getElementById('introVersionBadge');
    this.brandNameEl = document.getElementById('introBrandName');
    this.startBtn = document.getElementById('btnStartBibleIntro');
    this.startBtnLabel = document.getElementById('introStartBtnLabel');

    this._ready = false;
    this._finished = false;
    this._rafId = null;
    this._fallbackReadyTimer = null;
    this._exitTimer = null;
    this._boundKeyDown = null;
    this._boundClickStart = null;
  }

  /**
   * Inicia la carga paralela silenciosa y prepara el botón "Iniciar"
   * @param {Promise<void>} [readyPromise]
   */
  start(readyPromise = Promise.resolve()) {
    if (!this.overlay) {
      if (typeof this.onFinish === 'function') this.onFinish();
      return;
    }

    this._ready = false;
    this._finished = false;
    this._clearTimers();

    this.overlay.hidden = false;
    this.overlay.classList.remove('is-exiting');
    this.overlay.setAttribute('aria-hidden', 'false');
    document.body?.classList?.remove('intro-entering');
    document.body?.classList?.add('intro-active');

    if (this.progressTrack) {
      this.progressTrack.classList.remove('is-complete');
    }
    if (this.progressFill) {
      this.progressFill.style.width = '16%';
    }
    if (this.startBtn) {
      this.startBtn.disabled = true;
      this.startBtn.classList.remove('is-ready');
    }
    if (this.startBtnLabel) {
      this.startBtnLabel.textContent = 'Cargando...';
    }

    this._hydrateMetadata();
    this._bindInteractions();

    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targetDuration = prefersReducedMotion ? Math.min(this.loadDurationMs, 350) : this.loadDurationMs;

    const startTime = performance.now();
    let coreReady = false;
    Promise.resolve(readyPromise).then(() => {
      coreReady = true;
    }).catch(() => {
      coreReady = true;
    });

    const tick = (now) => {
      if (this._finished || this._ready) return;
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / targetDuration);
      const pct = Math.round(16 + (84 * ratio));

      if (this.progressFill) {
        this.progressFill.style.width = `${pct}%`;
      }

      if (ratio >= 1 && coreReady) {
        this.markReady();
        return;
      }

      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);

    this._fallbackReadyTimer = setTimeout(() => {
      if (!this._finished && !this._ready) {
        this.markReady();
      }
    }, Math.max(targetDuration + 900, 1900));
  }

  /**
   * Activa visualmente el botón "Iniciar" según el acento del tema seleccionado
   */
  markReady() {
    if (this._finished || this._ready) return;
    this._ready = true;

    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._fallbackReadyTimer) {
      clearTimeout(this._fallbackReadyTimer);
      this._fallbackReadyTimer = null;
    }

    if (this.progressFill) {
      this.progressFill.style.width = '100%';
    }
    if (this.progressTrack) {
      this.progressTrack.classList.add('is-complete');
    }
    if (this.startBtn) {
      this.startBtn.disabled = false;
      this.startBtn.classList.add('is-ready');
      this.startBtn.focus?.();
    }
    if (this.startBtnLabel) {
      this.startBtnLabel.textContent = 'Iniciar';
    }

    if (!this.waitForUserStart) {
      this.finish();
    }
  }

  async _hydrateMetadata() {
    try {
      if (window.bibleAPI?.system?.getAppInfo) {
        const info = await window.bibleAPI.system.getAppInfo();
        if (info) {
          if (this.versionBadge && info.version) {
            this.versionBadge.textContent = `v${info.version}`;
          }
          if (this.brandNameEl && info.brandFullName) {
            const parts = String(info.brandFullName).trim().toUpperCase().split(/\s+/);
            if (parts.length >= 2 && typeof document.createElement === 'function') {
              this.brandNameEl.textContent = '';
              const firstSpan = document.createElement('span');
              firstSpan.className = 'intro-startup-word';
              firstSpan.textContent = parts.slice(0, -1).join(' ') + ' ';
              const accentSpan = document.createElement('span');
              accentSpan.className = 'intro-phrase-accent';
              accentSpan.textContent = parts[parts.length - 1];
              this.brandNameEl.appendChild(firstSpan);
              this.brandNameEl.appendChild(accentSpan);
            } else {
              this.brandNameEl.textContent = parts.join(' ');
            }
          }
          const sidebarVer = document.getElementById('sidebarVersionBadge');
          if (sidebarVer && info.version) {
            sidebarVer.textContent = `v${info.version}`;
          }
        }
      }
    } catch {}
  }

  _bindInteractions() {
    this._unbindInteractions();

    this._boundClickStart = (e) => {
      if (e) e.stopPropagation();
      if (!this._ready) return;
      this.finish(true);
    };
    this.startBtn?.addEventListener('click', this._boundClickStart);

    this._boundKeyDown = (e) => {
      if (this._finished) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!this._ready && e.key !== 'Escape') return;
        this.finish(true);
      }
    };
    window.addEventListener('keydown', this._boundKeyDown, true);
  }

  _unbindInteractions() {
    if (this._boundClickStart) {
      this.startBtn?.removeEventListener('click', this._boundClickStart);
      this._boundClickStart = null;
    }
    if (this._boundKeyDown) {
      window.removeEventListener('keydown', this._boundKeyDown, true);
      this._boundKeyDown = null;
    }
  }

  _clearTimers() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._fallbackReadyTimer) {
      clearTimeout(this._fallbackReadyTimer);
      this._fallbackReadyTimer = null;
    }
    if (this._exitTimer) {
      clearTimeout(this._exitTimer);
      this._exitTimer = null;
    }
  }

  /**
   * Cierra con suavidad la pantalla de bienvenida
   */
  finish(immediate = false) {
    if (this._finished) return;
    this._finished = true;
    this._ready = true;
    this._clearTimers();
    this._unbindInteractions();

    if (this.progressFill) {
      this.progressFill.style.width = '100%';
    }

    if (!this.overlay) {
      if (typeof this.onFinish === 'function') this.onFinish();
      return;
    }

    this.overlay.classList.add('is-exiting');
    this.overlay.setAttribute('aria-hidden', 'true');
    document.body?.classList?.remove('intro-active');
    document.body?.classList?.add('intro-entering');

    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hideDelay = prefersReducedMotion ? 140 : (immediate ? this.exitDurationMs : Math.max(this.exitDurationMs, 480));
    this._exitTimer = setTimeout(() => {
      if (this.overlay) {
        this.overlay.hidden = true;
        this.overlay.classList.remove('is-exiting');
      }
      document.body?.classList?.remove('intro-entering');
      if (typeof this.onFinish === 'function') {
        const cb = this.onFinish;
        this.onFinish = null;
        cb();
      }
    }, hideDelay);
  }
}
