/**
 * BIBLE · IXCOYDEV — Controlador de Intro y Bienvenida de Marca
 * Carga el sistema en paralelo, muestra progreso real, habilita el botón "Iniciar"
 * al instante y mantiene visible la bienvenida de marca hasta que el usuario pulsa Iniciar.
 */

export const DEFAULT_INTRO_LOAD_MS = 850;

export class StartupIntroController {
  constructor({ loadDurationMs = DEFAULT_INTRO_LOAD_MS, waitForUserStart = true, onFinish = null } = {}) {
    this.loadDurationMs = loadDurationMs;
    this.waitForUserStart = waitForUserStart;
    this.onFinish = onFinish;

    this.overlay = document.getElementById('startupIntroOverlay');
    this.progressFill = document.getElementById('introProgressFill');
    this.statusText = document.getElementById('introStatusText');
    this.churchWelcome = document.getElementById('introChurchWelcome');
    this.versionBadge = document.getElementById('introVersionBadge');
    this.platformBadge = document.getElementById('introPlatformBadge');
    this.brandNameEl = document.getElementById('introBrandName');
    this.brandMissionEl = document.getElementById('introBrandMission');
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
   * Inicia la barra de carga en paralelo con el arranque del shell y habilita el botón "Iniciar"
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

    if (this.progressFill) {
      this.progressFill.style.width = '15%';
    }
    if (this.statusText) {
      this.statusText.textContent = 'Cargando motor de proyección...';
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
    const targetDuration = prefersReducedMotion ? Math.min(this.loadDurationMs, 400) : this.loadDurationMs;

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
      const pct = Math.round(15 + (85 * ratio));

      if (this.progressFill) {
        this.progressFill.style.width = `${pct}%`;
      }

      if (this.statusText) {
        if (ratio < 0.5) {
          this.statusText.textContent = 'Cargando motor gráfico y multi-pantalla...';
        } else {
          this.statusText.textContent = 'Preparando Biblia, coritos y multimedia...';
        }
      }

      if (ratio >= 1 && coreReady) {
        this.markReady();
        return;
      }

      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);

    // Salvaguarda para habilitar el botón "Iniciar" incluso si algún módulo demora
    this._fallbackReadyTimer = setTimeout(() => {
      if (!this._finished && !this._ready) {
        this.markReady();
      }
    }, Math.max(targetDuration + 1200, 2200));
  }

  /**
   * Activa visualmente el botón "Iniciar" y espera la confirmación del usuario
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
    if (this.statusText) {
      this.statusText.textContent = '¡Sistema listo! Presiona Iniciar para comenzar.';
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
          if (this.platformBadge && info.platformLabel) {
            this.platformBadge.textContent = info.platformLabel;
          }
          if (this.brandNameEl && info.brand) {
            this.brandNameEl.textContent = info.brand;
          }
          if (this.brandMissionEl && info.mission) {
            this.brandMissionEl.textContent = info.mission;
          }
          const sidebarVer = document.getElementById('sidebarVersionBadge');
          if (sidebarVer && info.version) {
            sidebarVer.textContent = `v${info.version}`;
          }
        }
      }
    } catch {}

    try {
      if (window.bibleAPI?.church?.getIdentity) {
        const identity = await window.bibleAPI.church.getIdentity();
        if (identity?.name && identity.name !== 'Mi Iglesia' && this.churchWelcome) {
          this.churchWelcome.textContent = identity.name;
          this.churchWelcome.style.display = 'inline';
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
   * Cierra suavemente la pantalla de bienvenida e inicia la interfaz del operador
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
    if (this.statusText) {
      this.statusText.textContent = '¡Bienvenido!';
    }

    if (!this.overlay) {
      if (typeof this.onFinish === 'function') this.onFinish();
      return;
    }

    this.overlay.classList.add('is-exiting');
    this.overlay.setAttribute('aria-hidden', 'true');

    const hideDelay = immediate ? 180 : 280;
    this._exitTimer = setTimeout(() => {
      if (this.overlay) {
        this.overlay.hidden = true;
        this.overlay.classList.remove('is-exiting');
      }
      if (typeof this.onFinish === 'function') {
        const cb = this.onFinish;
        this.onFinish = null;
        cb();
      }
    }, hideDelay);
  }
}
