/**
 * IMA — Motor Unificado de Transiciones 60 FPS
 * Reutilizado por la Ventana Pública (TV) y el Monitor En Vivo del Operador.
 */

export const SLIDE_ANIMATION_CLASSES = [
  'slide-enter-fade', 'slide-exit-fade',
  'slide-enter-slide-forward', 'slide-exit-slide-forward',
  'slide-enter-slide-backward', 'slide-exit-slide-backward',
  'slide-enter-zoom', 'slide-exit-zoom',
  'slide-enter-zoom-forward', 'slide-exit-zoom-forward',
  'slide-enter-zoom-backward', 'slide-exit-zoom-backward',
  'slide-enter-zoom-solo',
  'slide-enter-push-up-forward', 'slide-exit-push-up-forward',
  'slide-enter-push-up-backward', 'slide-exit-push-up-backward',
  'slide-enter-push-up-solo',
  'slide-enter-wipe-forward', 'slide-exit-wipe-forward',
  'slide-enter-wipe-backward', 'slide-exit-wipe-backward',
  'slide-enter-blur', 'slide-enter-blur-solo', 'slide-exit-blur',
  'slide-enter-flip-forward', 'slide-exit-flip-forward',
  'slide-enter-flip-backward', 'slide-exit-flip-backward',
  'slide-enter-flip-solo-forward', 'slide-enter-flip-solo-backward'
];

export const SLIDE_STAGE_ANIMATION_CLASSES = [
  'stage-wipe-forward',
  'stage-wipe-backward'
];

export const SLIDE_TRANSITION_MAP = {
  fade: {
    forward: { enter: 'slide-enter-fade', exit: 'slide-exit-fade' },
    backward: { enter: 'slide-enter-fade', exit: 'slide-exit-fade' }
  },
  slide: {
    forward: { enter: 'slide-enter-slide-forward', exit: 'slide-exit-slide-forward' },
    backward: { enter: 'slide-enter-slide-backward', exit: 'slide-exit-slide-backward' }
  },
  zoom: {
    forward: {
      enter: 'slide-enter-zoom-forward',
      enterSolo: 'slide-enter-zoom-solo',
      exit: 'slide-exit-zoom-forward'
    },
    backward: {
      enter: 'slide-enter-zoom-backward',
      enterSolo: 'slide-enter-zoom-solo',
      exit: 'slide-exit-zoom-backward'
    }
  },
  'push-up': {
    forward: {
      enter: 'slide-enter-push-up-forward',
      enterSolo: 'slide-enter-push-up-solo',
      exit: 'slide-exit-push-up-forward'
    },
    backward: {
      enter: 'slide-enter-push-up-backward',
      enterSolo: 'slide-enter-push-up-solo',
      exit: 'slide-exit-push-up-backward'
    }
  },
  wipe: {
    forward: {
      enter: 'slide-enter-wipe-forward',
      exit: 'slide-exit-wipe-forward',
      stage: 'stage-wipe-forward'
    },
    backward: {
      enter: 'slide-enter-wipe-backward',
      exit: 'slide-exit-wipe-backward',
      stage: 'stage-wipe-backward'
    }
  },
  blur: {
    forward: {
      enter: 'slide-enter-blur',
      enterSolo: 'slide-enter-blur-solo',
      exit: 'slide-exit-blur'
    },
    backward: {
      enter: 'slide-enter-blur',
      enterSolo: 'slide-enter-blur-solo',
      exit: 'slide-exit-blur'
    }
  },
  flip: {
    forward: {
      enter: 'slide-enter-flip-forward',
      enterSolo: 'slide-enter-flip-solo-forward',
      exit: 'slide-exit-flip-forward'
    },
    backward: {
      enter: 'slide-enter-flip-backward',
      enterSolo: 'slide-enter-flip-solo-backward',
      exit: 'slide-exit-flip-backward'
    }
  }
};

export function getModuleTransitionDurationMs(moduleName) {
  if (moduleName === 'choruses') return 320;
  if (moduleName === 'bible') return 400;
  if (moduleName === 'preaching') return 460;
  return 400;
}

export function clearSlideAnimClasses(el) {
  if (!el || !el.classList) return;
  el.classList.remove(...SLIDE_ANIMATION_CLASSES);
}

export function clearStageAnimClasses(stageEl) {
  if (!stageEl || !stageEl.classList) return;
  stageEl.classList.remove(...SLIDE_STAGE_ANIMATION_CLASSES);
}

/**
 * Calcula perspectiva y profundidad Z proporcionales al ancho real del escenario (mini-monitor o TV 4K)
 */
export function syncStagePerspectiveVars(stageEl, fallbackWidth = 1280) {
  if (!stageEl || !stageEl.style) return;
  const rect = typeof stageEl.getBoundingClientRect === 'function' ? stageEl.getBoundingClientRect() : null;
  const width = (rect && rect.width > 40) ? rect.width : fallbackWidth;
  stageEl.style.setProperty('--ima-stage-persp-text', `${Math.round(width * 1.1)}px`);
  stageEl.style.setProperty('--ima-stage-persp-slide', `${Math.round(width * 1.45)}px`);
  stageEl.style.setProperty('--ima-stage-flip-z', `-${Math.round(width * 0.34)}px`);
  stageEl.style.setProperty('--ima-stage-flip-solo-z', `-${Math.round(width * 0.24)}px`);
  const blurPx = Math.max(10, Math.min(40, Math.round(width * 0.025)));
  stageEl.style.setProperty('--ima-stage-blur-px', `${blurPx}px`);
}

export function waitForImageReady(img, maxWaitMs = 180) {
  if (!img) return Promise.resolve();
  if (img.complete && img.naturalWidth > 0) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, maxWaitMs);
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    if (typeof img.decode === 'function') {
      img.decode().then(done).catch(() => {});
    }
  });
}

export class SlideTransitionEngine {
  constructor({ syncRootTiming = false } = {}) {
    this.syncRootTiming = Boolean(syncRootTiming);
    this.slideAnimToken = 0;
    this.textAnimToken = 0;
    this.slideCleanupTimer = null;
    this.contentSlideCleanupTimer = null;
    this.activeSlideStage = null;
    this.activeTextStage = null;
  }

  applyTimingForModule(moduleName, transitionName, stageTargets = [], fallbackWidth = 1280) {
    const baseMs = getModuleTransitionDurationMs(moduleName);
    const pushMs = Math.min(860, Math.max(680, Math.round(baseMs * 1.85)));
    const zoomMs = Math.min(920, Math.max(720, Math.round(baseMs * 2.0)));
    const wipeMs = Math.min(860, Math.max(660, Math.round(baseMs * 1.85)));
    const blurMs = Math.min(1120, Math.max(920, Math.round(baseMs * 2.4)));
    const flipMs = Math.min(1160, Math.max(960, Math.round(baseMs * 2.65)));

    if (this.syncRootTiming && document.documentElement?.style) {
      document.documentElement.style.setProperty('--ima-trans-ms', `${baseMs}ms`);
      document.documentElement.style.setProperty('--ima-trans-push-ms', `${pushMs}ms`);
      document.documentElement.style.setProperty('--ima-trans-zoom-ms', `${zoomMs}ms`);
      document.documentElement.style.setProperty('--ima-trans-wipe-ms', `${wipeMs}ms`);
      document.documentElement.style.setProperty('--ima-trans-blur-ms', `${blurMs}ms`);
      document.documentElement.style.setProperty('--ima-trans-flip-ms', `${flipMs}ms`);
      syncStagePerspectiveVars(document.documentElement, window.innerWidth || fallbackWidth);
    }

    for (const el of stageTargets) {
      if (!el || !el.style) continue;
      el.style.setProperty('--ima-trans-ms', `${baseMs}ms`);
      el.style.setProperty('--ima-trans-push-ms', `${pushMs}ms`);
      el.style.setProperty('--ima-trans-zoom-ms', `${zoomMs}ms`);
      el.style.setProperty('--ima-trans-wipe-ms', `${wipeMs}ms`);
      el.style.setProperty('--ima-trans-blur-ms', `${blurMs}ms`);
      el.style.setProperty('--ima-trans-flip-ms', `${flipMs}ms`);
      syncStagePerspectiveVars(el, fallbackWidth);
    }

    if (transitionName === 'flip') return flipMs;
    if (transitionName === 'blur') return blurMs;
    if (transitionName === 'wipe') return wipeMs;
    if (transitionName === 'zoom') return zoomMs;
    if (transitionName === 'push-up') return pushMs;
    return baseMs;
  }

  cancelSlideTimers() {
    this.slideAnimToken += 1;
    if (this.slideCleanupTimer) {
      clearTimeout(this.slideCleanupTimer);
      this.slideCleanupTimer = null;
    }
    clearStageAnimClasses(this.activeSlideStage);
    this.activeSlideStage = null;
  }

  cancelTextTimers() {
    this.textAnimToken += 1;
    if (this.contentSlideCleanupTimer) {
      clearTimeout(this.contentSlideCleanupTimer);
      this.contentSlideCleanupTimer = null;
    }
    clearStageAnimClasses(this.activeTextStage);
    this.activeTextStage = null;
  }

  async runImageSlideTransition({
    slideLayer,
    slideImg,
    slideImgBack,
    slideUrl,
    prevSlideUrl,
    wasVisible,
    shouldAnimate,
    transitionName,
    direction,
    durationMs = 460,
    onStateUpdated
  }) {
    if (!slideLayer || !slideImg) return;
    slideLayer.style.display = 'flex';
    syncStagePerspectiveVars(slideLayer, slideLayer.clientWidth || 1280);

    const spec = SLIDE_TRANSITION_MAP[transitionName]?.[direction];
    if (!shouldAnimate || !spec) {
      this.cancelSlideTimers();
      clearSlideAnimClasses(slideImg);
      clearSlideAnimClasses(slideImgBack);
      slideImg.style.opacity = '';
      slideImg.style.visibility = '';
      if (slideImgBack) {
        slideImgBack.style.display = 'none';
        slideImgBack.removeAttribute('src');
      }
      if (slideImg.src !== slideUrl) {
        slideImg.src = slideUrl;
      }
      if (typeof onStateUpdated === 'function') onStateUpdated(slideUrl);
      return;
    }

    const token = ++this.slideAnimToken;
    if (this.slideCleanupTimer) {
      clearTimeout(this.slideCleanupTimer);
      this.slideCleanupTimer = null;
    }
    clearSlideAnimClasses(slideImg);
    clearSlideAnimClasses(slideImgBack);
    clearStageAnimClasses(slideLayer);
    this.activeSlideStage = slideLayer;

    const hasOutgoingSlide = Boolean(
      wasVisible &&
      prevSlideUrl &&
      prevSlideUrl !== slideUrl &&
      slideImgBack
    );

    if (hasOutgoingSlide) {
      if (slideImgBack.src !== prevSlideUrl) {
        slideImgBack.src = prevSlideUrl;
      }
      slideImgBack.style.display = 'block';
    } else if (slideImgBack) {
      slideImgBack.style.display = 'none';
    }

    const changingSrc = slideImg.src !== slideUrl;
    if (changingSrc) {
      slideImg.style.visibility = 'hidden';
      slideImg.src = slideUrl;
      await waitForImageReady(slideImg, 180);
      if (token !== this.slideAnimToken) return;
    }

    const enterClass = hasOutgoingSlide ? spec.enter : (spec.enterSolo || spec.enter);
    void slideLayer.offsetWidth;
    if (spec.stage) {
      slideLayer.classList.add(spec.stage);
    }
    slideImg.classList.add(enterClass);
    if (hasOutgoingSlide && slideImgBack) {
      slideImgBack.classList.add(spec.exit);
    }
    slideImg.style.visibility = '';

    if (typeof onStateUpdated === 'function') onStateUpdated(slideUrl);

    this.slideCleanupTimer = setTimeout(() => {
      if (token !== this.slideAnimToken) return;
      clearSlideAnimClasses(slideImg);
      clearSlideAnimClasses(slideImgBack);
      clearStageAnimClasses(slideLayer);
      if (this.activeSlideStage === slideLayer) this.activeSlideStage = null;
      if (slideImgBack) {
        slideImgBack.style.display = 'none';
        slideImgBack.removeAttribute('src');
      }
      this.slideCleanupTimer = null;
    }, durationMs + 70);
  }

  runTextStageTransition({
    textStage,
    frontLayer,
    backLayer,
    hasOutgoing,
    shouldAnimate,
    transitionName,
    direction,
    durationMs = 400,
    onCleanupBack
  }) {
    if (!frontLayer) return;
    const token = ++this.textAnimToken;
    if (this.contentSlideCleanupTimer) {
      clearTimeout(this.contentSlideCleanupTimer);
      this.contentSlideCleanupTimer = null;
    }
    clearSlideAnimClasses(frontLayer);
    clearSlideAnimClasses(backLayer);
    clearStageAnimClasses(textStage);
    this.activeTextStage = textStage || null;

    if (textStage) {
      syncStagePerspectiveVars(textStage, textStage.clientWidth || 1280);
    }

    const spec = SLIDE_TRANSITION_MAP[transitionName]?.[direction];
    if (!shouldAnimate || !spec) {
      if (typeof onCleanupBack === 'function') onCleanupBack();
      return;
    }

    if (!hasOutgoing && backLayer) {
      backLayer.style.display = 'none';
    }

    const enterClass = hasOutgoing ? spec.enter : (spec.enterSolo || spec.enter);
    void (textStage || frontLayer).offsetWidth;
    if (spec.stage && textStage) {
      textStage.classList.add(spec.stage);
    }
    frontLayer.classList.add(enterClass);
    if (hasOutgoing && backLayer) {
      backLayer.classList.add(spec.exit);
    }

    this.contentSlideCleanupTimer = setTimeout(() => {
      if (token !== this.textAnimToken) return;
      clearSlideAnimClasses(frontLayer);
      clearSlideAnimClasses(backLayer);
      clearStageAnimClasses(textStage);
      if (this.activeTextStage === textStage) this.activeTextStage = null;
      if (typeof onCleanupBack === 'function') onCleanupBack();
      this.contentSlideCleanupTimer = null;
    }, durationMs + 70);
  }
}

