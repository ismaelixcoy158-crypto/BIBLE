/**
 * BIBLE · IXCOYDEV — Controlador de Intro y Bienvenida de Marca
 * Presenta la marca Ixcoydev al abrir BIBLE sin bloquear ni retrasar la operación del culto.
 */

export const DEFAULT_INTRO_DURATION_MS = 2100;

export class StartupIntroController {
  constructor({ durationMs = DEFAULT_INTRO_DURATION_MS, onFinish = null } = {}) {
    this.durationMs = durationMs;
    this.onFinish = onFinish;
    this.overlay = document.getElementById('startupIntroOverlay');
    this.progressFill = document.getElementById('introProgressFill');
    this.statusText = document.getElementById('introStatusText');
    this.churchWelcome = document.getElementById('introChurchWelcome');
    this.versionBadge = document.getElementById('introVersionBadge');
    this.platformBadge = document.getElementById('introPlatformBadge');
    this.brandNameEl = document.getElementById('introBrandName');
    this.brandMissionEl = document.getElementById('introBrandMission');
    this.skipBtn = document.getElementById('btnSkipStartupIntro');

    this._finished = false;
    this._rafId = null;
    this._finishTimer = null;
    this._exitTimer = null;
    this._boundKeyDown = null;
    this._boundClickSkip = null;
  }

  /**
   * Inicia la bienvenida de marca en paralelo con la carga real del sistema
   * @param {Promise<void>} [readyPromise] Promesa opcional que indica carga de módulos lista
   */
  start(readyPromise = Promise.resolve()) {
    if (!this.overlay) {
      if (typeof this.onFinish === 'function') this.onFinish();
      return;
    }

    this._finished = false;
    this._clearTimers();

    this.overlay.hidden = false;
    this.overlay.classList.remove('is-exiting');
    this.overlay.setAttribute('aria-hidden', 'false');

    if (this.progressFill) {
      this.progressFill.style.width = '12%';
    }
    if (this.statusText) {
      this.statusText.textContent = 'Inicializando sistema de proyección...';
    }

    this._hydratingMetadata();
    this._bindInteractions();

    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targetDuration = prefersReducedMotion ? Math.min(this.durationMs, 1100) : this.durationMs;

    const startTime = performance.now();
    let coreReady = false;
    Promise.resolve(readyPromise).then(() => {
      coreReady = true;
    }).catch(() => {
      coreReady = true;
    });

    const tick = (now) => {
      if (this._finished) return;
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / targetDuration);
      const pct = Math.round(12 + (88 * ratio));

      if (this.progressFill) {
        this.progressFill.style.width = `${pct}%`;
      }

      if (this.statusText) {
        if (ratio < 0.4) {
          this.statusText.textContent = 'Inicializando motor de proyección...';
        } else if (ratio < 0.8) {
          this.statusText.textContent = 'Cargando Biblia, coritos y multimedia...';
        } else {
          this.statusText.textContent = coreReady ? '¡Listo para el servicio!' : 'Finalizando preparación...';
        }
      }

      if (ratio >= 1 && coreReady) {
        this.finish();
        return;
      }

      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);

    // Salvaguarda para nunca quedarse bloqueado si readyPromise demorase
    this._finishTimer = setTimeout(() => {
      if (!this._finished) {
        this.finish();
      }
    }, Math.max(targetDuration + 900, 3200));
  }

  async _hydratingMetadata() {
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

    this._boundClickSkip = (e) => {
      if (e) e.stopPropagation();
      this.finish(true);
    };
    this.skipBtn?.addEventListener('click', this._boundClickSkip);

    this._boundKeyDown = (e) => {
      if (this._finished) return;
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        this.finish(true);
      }
    };
    window.addEventListener('keydown', this._boundKeyDown, true);
  }

  _unbindInteractions() {
    if (this._boundClickSkip) {
      this.skipBtn?.removeEventListener('click', this._boundClickSkip);
      this._boundClickSkip = null;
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
    if (this._finishTimer) {
      clearTimeout(this._finishTimer);
      this._finishTimer = null;
    }
    if (this._exitTimer) {
      clearTimeout(this._exitTimer);
      this._exitTimer = null;
    }
  }

  /**
   * Cierra con transición suave el intro y notifica al shell principal
   */
  finish(immediate = false) {
    if (this._finished) return;
    this._finished = true;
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

    const hideDelay = immediate ? 140 : 280;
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

