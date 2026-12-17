import { drawRouletteWheel } from '../../shared/js/wheel-renderer.js';

/**
 * BIBLE — Projection Renderer Script
 * Gestiona el renderizado de la ventana pública recibido por eventos IPC.
 */
document.addEventListener('DOMContentLoaded', async () => {
  const bgLayer = document.getElementById('bgLayer');
  const textStage = document.getElementById('textStage');
  const contentLayerBack = document.getElementById('contentLayerBack');
  const refTopBack = document.getElementById('refTopBack');
  const mainTextBack = document.getElementById('mainTextBack');
  const refBottomBack = document.getElementById('refBottomBack');
  const contentLayer = document.getElementById('contentLayer');
  const refTop = document.getElementById('refTop');
  const mainText = document.getElementById('mainText');
  const refBottom = document.getElementById('refBottom');
  const logoLayer = document.getElementById('logoLayer');
  const churchLogoImg = document.getElementById('churchLogoImg');
  const churchNameTitle = document.getElementById('churchNameTitle');
  const blackoutLayer = document.getElementById('blackoutLayer');
  const mediaSpotLayer = document.getElementById('mediaSpotLayer');
  const spotVideo = document.getElementById('spotVideo');
  const spotYoutube = document.getElementById('spotYoutube');
  const spotImage = document.getElementById('spotImage');
  const slideLayer = document.getElementById('slideLayer');
  const slideImgBack = document.getElementById('slideImgBack');
  const slideImg = document.getElementById('slideImg');

  const SLIDE_ANIMATION_CLASSES = [
    'slide-enter-fade', 'slide-exit-fade',
    'slide-enter-slide-forward', 'slide-exit-slide-forward',
    'slide-enter-slide-backward', 'slide-exit-slide-backward',
    'slide-enter-zoom', 'slide-exit-zoom',
    'slide-enter-push-up-forward', 'slide-exit-push-up-forward',
    'slide-enter-push-up-backward', 'slide-exit-push-up-backward',
    'slide-enter-wipe-forward', 'slide-exit-wipe-forward',
    'slide-enter-wipe-backward', 'slide-exit-wipe-backward',
    'slide-enter-blur', 'slide-exit-blur',
    'slide-enter-flip-forward', 'slide-exit-flip-forward',
    'slide-enter-flip-backward', 'slide-exit-flip-backward',
    'slide-enter-flip-solo-forward', 'slide-enter-flip-solo-backward'
  ];

  const SLIDE_TRANSITION_MAP = {
    fade: {
      forward: { enter: 'slide-enter-fade', exit: 'slide-exit-fade' },
      backward: { enter: 'slide-enter-fade', exit: 'slide-exit-fade' }
    },
    slide: {
      forward: { enter: 'slide-enter-slide-forward', exit: 'slide-exit-slide-forward' },
      backward: { enter: 'slide-enter-slide-backward', exit: 'slide-exit-slide-backward' }
    },
    zoom: {
      forward: { enter: 'slide-enter-zoom', exit: 'slide-exit-zoom' },
      backward: { enter: 'slide-enter-zoom', exit: 'slide-exit-zoom' }
    },
    'push-up': {
      forward: { enter: 'slide-enter-push-up-forward', exit: 'slide-exit-push-up-forward' },
      backward: { enter: 'slide-enter-push-up-backward', exit: 'slide-exit-push-up-backward' }
    },
    wipe: {
      forward: { enter: 'slide-enter-wipe-forward', exit: 'slide-exit-wipe-forward' },
      backward: { enter: 'slide-enter-wipe-backward', exit: 'slide-exit-wipe-backward' }
    },
    blur: {
      forward: { enter: 'slide-enter-blur', exit: 'slide-exit-blur' },
      backward: { enter: 'slide-enter-blur', exit: 'slide-exit-blur' }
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

  let slideAnimToken = 0;
  let textAnimToken = 0;
  let slideCleanupTimer = null;
  let contentSlideCleanupTimer = null;
  let lastSlideTransitionKey = null;
  let lastOriginalSlideUrl = '';
  let lastWasPreachingOriginalVisible = false;

  function getModuleTransitionDurationMs(moduleName) {
    if (moduleName === 'choruses') return 320;
    if (moduleName === 'bible') return 400;
    if (moduleName === 'preaching') return 460;
    return 400;
  }

  function applyTransitionTimingForModule(moduleName, transitionName) {
    const baseMs = getModuleTransitionDurationMs(moduleName);
    const flipMs = Math.min(1160, Math.max(960, Math.round(baseMs * 2.65)));
    document.documentElement.style.setProperty('--ima-trans-ms', `${baseMs}ms`);
    document.documentElement.style.setProperty('--ima-trans-flip-ms', `${flipMs}ms`);
    return transitionName === 'flip' ? flipMs : baseMs;
  }

  function clearSlideAnimClasses(el) {
    if (!el || !el.classList) return;
    el.classList.remove(...SLIDE_ANIMATION_CLASSES);
  }

  function hideContentLayerBack() {
    if (contentSlideCleanupTimer) {
      clearTimeout(contentSlideCleanupTimer);
      contentSlideCleanupTimer = null;
    }
    clearSlideAnimClasses(contentLayerBack);
    clearSlideAnimClasses(contentLayer);
    if (contentLayerBack) {
      contentLayerBack.style.display = 'none';
    }
    if (mainTextBack) mainTextBack.textContent = '';
    if (refTopBack) refTopBack.textContent = '';
    if (refBottomBack) refBottomBack.textContent = '';
  }

  function resetPreachingSlideTransitionState({ hideLayer = false, resetKey = true } = {}) {
    slideAnimToken += 1;
    if (slideCleanupTimer) {
      clearTimeout(slideCleanupTimer);
      slideCleanupTimer = null;
    }
    clearSlideAnimClasses(slideImg);
    clearSlideAnimClasses(slideImgBack);
    if (slideImg) {
      slideImg.style.opacity = '';
      slideImg.style.visibility = '';
    }
    if (slideImgBack) {
      slideImgBack.style.display = 'none';
      slideImgBack.removeAttribute('src');
    }
    if (hideLayer && slideLayer) {
      slideLayer.style.display = 'none';
    }
    if (resetKey) {
      lastSlideTransitionKey = null;
    }
    lastOriginalSlideUrl = '';
    lastWasPreachingOriginalVisible = false;
  }

  function resetAllContentTransitions() {
    textAnimToken += 1;
    hideContentLayerBack();
    if (textStage) textStage.style.display = 'none';
    if (contentLayer) contentLayer.style.display = 'none';
  }

  function waitForImageReady(img, maxWaitMs = 55) {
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

  async function renderPreachingOriginalSlide(slideUrl, { shouldAnimate, transitionName, direction, durationMs = 460 }) {
    if (!slideLayer || !slideImg) return;
    slideLayer.style.display = 'flex';

    const spec = SLIDE_TRANSITION_MAP[transitionName]?.[direction];
    if (!shouldAnimate || !spec) {
      if (slideCleanupTimer) {
        clearTimeout(slideCleanupTimer);
        slideCleanupTimer = null;
      }
      clearSlideAnimClasses(slideImg);
      clearSlideAnimClasses(slideImgBack);
      slideImg.style.opacity = '';
      if (slideImgBack) {
        slideImgBack.style.display = 'none';
        slideImgBack.removeAttribute('src');
      }
      if (slideImg.src !== slideUrl) {
        slideImg.src = slideUrl;
      }
      lastOriginalSlideUrl = slideUrl;
      lastWasPreachingOriginalVisible = true;
      return;
    }

    const token = ++slideAnimToken;
    if (slideCleanupTimer) {
      clearTimeout(slideCleanupTimer);
      slideCleanupTimer = null;
    }
    clearSlideAnimClasses(slideImg);
    clearSlideAnimClasses(slideImgBack);

    const hasOutgoingSlide = Boolean(
      lastWasPreachingOriginalVisible &&
      lastOriginalSlideUrl &&
      lastOriginalSlideUrl !== slideUrl &&
      slideImgBack
    );

    if (hasOutgoingSlide) {
      if (slideImgBack.src !== lastOriginalSlideUrl) {
        slideImgBack.src = lastOriginalSlideUrl;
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
      if (token !== slideAnimToken) return;
    }

    const enterClass = hasOutgoingSlide ? spec.enter : (spec.enterSolo || spec.enter);
    void slideLayer.offsetWidth;
    slideImg.classList.add(enterClass);
    if (hasOutgoingSlide && slideImgBack) {
      slideImgBack.classList.add(spec.exit);
    }
    slideImg.style.visibility = '';

    lastOriginalSlideUrl = slideUrl;
    lastWasPreachingOriginalVisible = true;

    slideCleanupTimer = setTimeout(() => {
      if (token !== slideAnimToken) return;
      clearSlideAnimClasses(slideImg);
      clearSlideAnimClasses(slideImgBack);
      if (slideImgBack) {
        slideImgBack.style.display = 'none';
        slideImgBack.removeAttribute('src');
      }
      slideCleanupTimer = null;
    }, durationMs + 70);
  }

  function captureContentLayerSnapshot() {
    if (!contentLayer || contentLayer.style.display === 'none' || !mainText) return null;
    const textVal = mainText.textContent || '';
    const refTopVisible = refTop && refTop.style.display !== 'none' && refTop.textContent;
    const refBottomVisible = refBottom && refBottom.style.display !== 'none' && refBottom.textContent;
    if (!textVal.trim() && !refTopVisible && !refBottomVisible) return null;
    return {
      text: textVal,
      textStyle: {
        fontSize: mainText.style.fontSize,
        whiteSpace: mainText.style.whiteSpace,
        letterSpacing: mainText.style.letterSpacing,
        lineHeight: mainText.style.lineHeight,
        fontFamily: mainText.style.fontFamily,
        fontVariantNumeric: mainText.style.fontVariantNumeric,
        color: mainText.style.color
      },
      refTopDisplay: refTop ? refTop.style.display : 'none',
      refTopText: refTop ? refTop.textContent : '',
      refTopFontSize: refTop ? refTop.style.fontSize : '',
      refTopFontFamily: refTop ? refTop.style.fontFamily : '',
      refTopColor: refTop ? refTop.style.color : '',
      refBottomDisplay: refBottom ? refBottom.style.display : 'none',
      refBottomText: refBottom ? refBottom.textContent : '',
      refBottomFontSize: refBottom ? refBottom.style.fontSize : '',
      refBottomFontFamily: refBottom ? refBottom.style.fontFamily : '',
      refBottomColor: refBottom ? refBottom.style.color : '',
      isDarkText: contentLayer.classList.contains('dark-text'),
      isCountdown: contentLayer.classList.contains('module-countdown'),
      isFinished: contentLayer.classList.contains('finished')
    };
  }

  function applyContentSnapshotToBack(snap) {
    if (!snap || !contentLayerBack || !mainTextBack) return false;
    mainTextBack.textContent = snap.text;
    Object.assign(mainTextBack.style, snap.textStyle);

    if (refTopBack) {
      refTopBack.textContent = snap.refTopText;
      refTopBack.style.display = snap.refTopDisplay;
      refTopBack.style.fontSize = snap.refTopFontSize;
      refTopBack.style.fontFamily = snap.refTopFontFamily;
      refTopBack.style.color = snap.refTopColor;
    }
    if (refBottomBack) {
      refBottomBack.textContent = snap.refBottomText;
      refBottomBack.style.display = snap.refBottomDisplay;
      refBottomBack.style.fontSize = snap.refBottomFontSize;
      refBottomBack.style.fontFamily = snap.refBottomFontFamily;
      refBottomBack.style.color = snap.refBottomColor;
    }

    contentLayerBack.classList.toggle('dark-text', snap.isDarkText);
    contentLayerBack.classList.toggle('module-countdown', snap.isCountdown);
    contentLayerBack.classList.toggle('finished', snap.isFinished);
    contentLayerBack.style.display = 'flex';
    return true;
  }

  function runContentTextTransition(outgoingSnapshot, { shouldAnimate, transitionName, direction, durationMs = 400 }) {
    if (!contentLayer) return;
    const token = ++textAnimToken;
    if (contentSlideCleanupTimer) {
      clearTimeout(contentSlideCleanupTimer);
      contentSlideCleanupTimer = null;
    }
    clearSlideAnimClasses(contentLayer);
    clearSlideAnimClasses(contentLayerBack);

    const spec = SLIDE_TRANSITION_MAP[transitionName]?.[direction];
    if (!shouldAnimate || !spec) {
      hideContentLayerBack();
      return;
    }

    const hasBack = applyContentSnapshotToBack(outgoingSnapshot);
    if (!hasBack && contentLayerBack) {
      contentLayerBack.style.display = 'none';
    }

    const enterClass = hasBack ? spec.enter : (spec.enterSolo || spec.enter);
    void (textStage || contentLayer).offsetWidth;
    contentLayer.classList.add(enterClass);
    if (hasBack && contentLayerBack) {
      contentLayerBack.classList.add(spec.exit);
    }

    contentSlideCleanupTimer = setTimeout(() => {
      if (token !== textAnimToken) return;
      hideContentLayerBack();
    }, durationMs + 70);
  }
  const bgAmbientLayer = document.getElementById('bgAmbientLayer');
  const bgVideoLayer = document.getElementById('bgVideoLayer');
  const bgScrim = document.getElementById('bgScrim');
  const rouletteLayer = document.getElementById('rouletteLayer');
  const projRouletteTitle = document.getElementById('projRouletteTitle');
  const projectionRouletteCanvas = document.getElementById('projectionRouletteCanvas');
  const projWinnerBanner = document.getElementById('projWinnerBanner');
  const projWinnerLabel = document.getElementById('projWinnerLabel');
  const projConfettiCanvas = document.getElementById('projConfettiCanvas');

  // Helper para enviar comandos a reproductor de YouTube incrustado (IFrame API)
  function sendYoutubeCommand(command, args = []) {
    if (spotYoutube && spotYoutube.contentWindow) {
      try {
        spotYoutube.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: command,
          args: args
        }), '*');
      } catch (err) {
        console.warn('[YouTube Proyección] Error enviando comando:', err);
      }
    }
  }

  // Motor de Ruleta en Pantalla de Proyección
  let projWheelRotation = 0;
  let projSliceFontScale = 100;
  let projSpinAnimId = null;
  let confettiAnimationId = null;
  let audioCtx = null;

  function getAudioContext() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTickSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.035);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.035);
    } catch (_) { }
  }

  function playFanfareSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + (idx * 0.12);
        const duration = (idx === notes.length - 1) ? 0.9 : 0.22;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.25, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      });
    } catch (_) { }
  }

  function startConfetti() {
    stopConfetti();
    if (!projConfettiCanvas) return;
    const ctx = projConfettiCanvas.getContext('2d');
    const width = projConfettiCanvas.width = window.innerWidth;
    const height = projConfettiCanvas.height = window.innerHeight;
    const colors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#FCD34D'];
    const particles = [];
    for (let i = 0; i < 90; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height - height,
        r: Math.random() * 8 + 4,
        d: Math.random() * 50 + 10,
        color: colors[Math.floor(Math.random() * colors.length)],
        tilt: Math.random() * 10 - 10,
        tiltAngleInc: (Math.random() * 0.07) + 0.05,
        tiltAngle: 0
      });
    }

    let frame = 0;
    function renderConfetti() {
      ctx.clearRect(0, 0, width, height);
      particles.forEach(p => {
        p.tiltAngle += p.tiltAngleInc;
        p.y += (Math.cos(p.d) + 3 + p.r / 2) / 2;
        p.tilt = Math.sin(p.tiltAngle - (frame / 3)) * 15;
        ctx.beginPath();
        ctx.lineWidth = p.r;
        ctx.strokeStyle = p.color;
        ctx.moveTo(p.x + p.tilt + p.r / 4, p.y);
        ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 4);
        ctx.stroke();
      });
      frame++;
      if (frame < 220) {
        confettiAnimationId = requestAnimationFrame(renderConfetti);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    }
    confettiAnimationId = requestAnimationFrame(renderConfetti);
  }

  function stopConfetti() {
    if (confettiAnimationId) {
      cancelAnimationFrame(confettiAnimationId);
      confettiAnimationId = null;
    }
    if (projConfettiCanvas) {
      const ctx = projConfettiCanvas.getContext('2d');
      ctx.clearRect(0, 0, projConfettiCanvas.width, projConfettiCanvas.height);
    }
  }

  function drawProjectionWheel(items, rotation, sliceFontScale = projSliceFontScale) {
    if (!projectionRouletteCanvas) return;
    const ctx = projectionRouletteCanvas.getContext('2d');
    drawRouletteWheel(ctx, projectionRouletteCanvas.width, projectionRouletteCanvas.height, {
      items,
      rotation,
      sliceFontScale,
      emptyMessage: 'Ruleta sin valores'
    });
  }

  function animateProjectionSpin(items, winningIndex, durationMs = 5000, winnerLabel = '', sliceFontScale = projSliceFontScale, winnerColor = null) {
    if (projSpinAnimId) cancelAnimationFrame(projSpinAnimId);
    stopConfetti();
    if (projWinnerBanner) projWinnerBanner.style.display = 'none';

    const numSlices = items.length;
    const sliceAngle = (Math.PI * 2) / numSlices;
    const fullSpins = 6;
    const targetSectorCenter = winningIndex * sliceAngle + sliceAngle / 2;
    const targetAngle = (Math.PI * 1.5) - targetSectorCenter + (fullSpins * Math.PI * 2);

    const startRotation = projWheelRotation % (Math.PI * 2);
    const totalRotationToCover = targetAngle - startRotation;
    const startTime = performance.now();
    let lastTickSector = -1;

    const tick = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const easeOut = 1 - Math.pow(1 - progress, 3);
      projWheelRotation = startRotation + totalRotationToCover * easeOut;

      const currentAngleUnderPointer = (Math.PI * 1.5 - (projWheelRotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const currentSector = Math.floor(currentAngleUnderPointer / sliceAngle);
      if (currentSector !== lastTickSector) {
        lastTickSector = currentSector;
        playTickSound();
      }

      drawProjectionWheel(items, projWheelRotation, sliceFontScale);

      if (progress < 1) {
        projSpinAnimId = requestAnimationFrame(tick);
      } else {
        projWheelRotation = projWheelRotation % (Math.PI * 2);
        drawProjectionWheel(items, projWheelRotation, sliceFontScale);
        projSpinAnimId = null;

        // Celebrar ganador
        if (projWinnerBanner) {
          projWinnerBanner.style.display = 'flex';
          projWinnerBanner.style.borderColor = winnerColor || items[winningIndex]?.color || '#F59E0B';
          if (projWinnerLabel) {
            projWinnerLabel.textContent = winnerLabel || items[winningIndex]?.label || '¡Ganador!';
          }
        }
        playFanfareSound();
        startConfetti();
      }
    };

    projSpinAnimId = requestAnimationFrame(tick);
  }

  /**
   * Actualiza el DOM congregacional a partir del estado emitido
   */
  function renderState(state) {
    if (!state) return;

    // 1. Manejo de Pantalla a Negro (Blackout)
    if (state.isBlackout) {
      blackoutLayer.classList.add('active');
    } else {
      blackoutLayer.classList.remove('active');
    }

    // 2. Manejo de Logotipo Institucional
    if (state.isLogo) {
      logoLayer.classList.add('active');
      if (state.churchIdentity) {
        if (state.churchIdentity.logoUrl) {
          churchLogoImg.src = state.churchIdentity.logoUrl;
          churchLogoImg.style.display = 'block';
        } else {
          churchLogoImg.src = '../shared/assets/ima-logo.png';
          churchLogoImg.style.display = 'block';
        }

        if (state.churchIdentity.name) {
          churchNameTitle.textContent = state.churchIdentity.name;
          churchNameTitle.style.display = 'block';
        } else {
          churchNameTitle.style.display = 'none';
        }
      } else {
        churchLogoImg.src = '../shared/assets/ima-logo.png';
        churchLogoImg.style.display = 'block';
      }
    } else {
      logoLayer.classList.remove('active');
    }

    // 3. Manejo de Borrar Texto (Clear Text)
    if (state.isClearText) {
      contentLayer.classList.add('hidden-text');
      hideContentLayerBack();
    } else {
      contentLayer.classList.remove('hidden-text');
    }

    // 4. Renderizado del contenido activo
    if (state.activeContent) {
      // Manejo específico del módulo de Spots Multimedia (Videos e Imágenes)
      if (state.activeContent.module === 'spots') {
        resetPreachingSlideTransitionState({ hideLayer: true });
        resetAllContentTransitions();
        if (bgScrim) bgScrim.style.opacity = '0';
        mediaSpotLayer.style.display = 'flex';

        if (state.activeContent.isYoutube) {
          spotVideo.pause();
          spotVideo.removeAttribute('src');
          spotVideo.style.display = 'none';
          spotImage.style.display = 'none';
          if (spotYoutube) {
            spotYoutube.style.display = 'block';
            const targetUrl = state.activeContent.mediaUrl;
            if (spotYoutube.src !== targetUrl) {
              spotYoutube.src = targetUrl;
            }
          }
        } else if (state.activeContent.fileType === 'video') {
          if (spotYoutube) {
            spotYoutube.src = 'about:blank';
            spotYoutube.style.display = 'none';
          }
          spotImage.style.display = 'none';
          spotVideo.style.display = 'block';

          const targetUrl = state.activeContent.mediaUrl;
          if (spotVideo.src !== targetUrl) {
            spotVideo.src = targetUrl;
            spotVideo.currentTime = state.activeContent.currentTime || 0;
          }
          spotVideo.loop = Boolean(state.activeContent.loop);
          spotVideo.volume = state.activeContent.volume !== undefined ? state.activeContent.volume : 1.0;
          spotVideo.muted = false;

          if (spotVideo.paused) {
            spotVideo.play().catch(e => {
              console.warn('[Video Proyección] Intento autoplay con audio falló, reintentando silenciado:', e);
              spotVideo.muted = true;
              spotVideo.play().catch(err => console.error('[Video Proyección] Play bloqueado:', err));
            });
          }
        } else {
          spotVideo.pause();
          spotVideo.removeAttribute('src');
          spotVideo.style.display = 'none';
          if (spotYoutube) {
            spotYoutube.src = 'about:blank';
            spotYoutube.style.display = 'none';
          }
          spotImage.style.display = 'block';
          spotImage.src = state.activeContent.mediaUrl;
        }
        return;
      }

      // Detener y ocultar video si cambiamos a otro módulo
      spotVideo.pause();
      spotVideo.removeAttribute('src');
      spotVideo.load();
      if (spotYoutube) {
        spotYoutube.src = 'about:blank';
        spotYoutube.style.display = 'none';
      }
      mediaSpotLayer.style.display = 'none';

      // Manejo específico del módulo de Ruleta Dinámica
      if (state.activeContent.module === 'roulette') {
        resetPreachingSlideTransitionState({ hideLayer: true });
        resetAllContentTransitions();
        if (bgScrim) bgScrim.style.opacity = '0.3';

        const wheelScale = Math.max(70, Math.min(140, Number(state.activeContent.wheelScale) || 100));
        const sliceFontScale = Math.max(70, Math.min(200, Number(state.activeContent.sliceFontScale) || 100));
        const winnerFontScale = Math.max(70, Math.min(200, Number(state.activeContent.winnerFontScale) || 100));
        projSliceFontScale = sliceFontScale;

        if (rouletteLayer) {
          rouletteLayer.style.display = 'flex';
          rouletteLayer.style.setProperty('--proj-wheel-scale', String(wheelScale / 100));
          rouletteLayer.style.setProperty('--proj-winner-font-scale', String(winnerFontScale / 100));
        }

        if (projRouletteTitle) {
          projRouletteTitle.textContent = state.activeContent.title || 'Ruleta Dinámica';
        }

        const items = state.activeContent.items || [];
        const isSpinning = Boolean(state.activeContent.isSpinning);

        if (isSpinning) {
          const winIdx = state.activeContent.winningIndex !== undefined ? state.activeContent.winningIndex : 0;
          animateProjectionSpin(
            items,
            winIdx,
            state.activeContent.durationMs || 5000,
            state.activeContent.winnerLabel || '',
            sliceFontScale,
            items[winIdx]?.color || null
          );
        } else {
          if (projSpinAnimId) cancelAnimationFrame(projSpinAnimId);
          projSpinAnimId = null;

          if (state.activeContent.winnerLabel) {
            if (projWinnerBanner) {
              projWinnerBanner.style.display = 'flex';
              projWinnerBanner.style.borderColor = state.activeContent.customStyles?.color || '#F59E0B';
            }
            if (projWinnerLabel) projWinnerLabel.textContent = state.activeContent.winnerLabel;
            drawProjectionWheel(items, projWheelRotation, sliceFontScale);
          } else {
            if (projWinnerBanner) projWinnerBanner.style.display = 'none';
            stopConfetti();
            drawProjectionWheel(items, projWheelRotation, sliceFontScale);
          }
        }
        return;
      }

      // Si no es ruleta, ocultar capa de ruleta y cancelar efectos
      if (rouletteLayer) rouletteLayer.style.display = 'none';
      if (projSpinAnimId) cancelAnimationFrame(projSpinAnimId);
      stopConfetti();

      // Manejo unificado de transiciones adaptadas por módulo y modo
      const activeMod = state.activeContent.module || 'bible';
      const modTransitionDefault = state.moduleTransitions?.[activeMod] || state.currentSlideTransition || 'fade';
      const transitionName = state.activeContent.slideTransition || modTransitionDefault;
      const direction = state.activeContent.transitionDirection === -1 ? 'backward' : 'forward';
      const durationMs = applyTransitionTimingForModule(activeMod, transitionName);
      const isCountdownTick = activeMod === 'countdown' && !state.activeContent.countdown?.isFinished;
      const changeToken = state.activeContent.slideChangeToken !== undefined
        ? `tok:${state.activeContent.slideChangeToken}`
        : `${activeMod}:${state.activeContent.preachingId || ''}:${state.activeContent.slideIndex ?? ''}:${state.activeContent.slideUrl || state.activeContent.text || ''}:${state.activeContent.reference || ''}:${state.activeContent.renderMode || ''}`;
      const shouldAnimateChange = !isCountdownTick && !state.isClearText && changeToken !== lastSlideTransitionKey;
      if (!isCountdownTick) {
        lastSlideTransitionKey = changeToken;
      }

      if (activeMod === 'preaching') {
        const renderMode = state.activeContent.renderMode || 'original';
        const slideUrl = state.activeContent.slideUrl;

        if (renderMode === 'original' && slideUrl) {
          // MODO MANTENER ORIGINAL: Proyecta la diapositiva literal del predicador con doble buffer 60 FPS
          resetAllContentTransitions();
          if (bgScrim) bgScrim.style.opacity = '0';
          renderPreachingOriginalSlide(slideUrl, {
            shouldAnimate: shouldAnimateChange,
            transitionName,
            direction,
            durationMs
          });
          return;
        }
      }

      // MODO TEXTO ADAPTADO (Biblia, Coritos, Predicación Fondo del Culto y Cuenta Regresiva):
      resetPreachingSlideTransitionState({ hideLayer: true, resetKey: false });
      const outgoingTextSnapshot = shouldAnimateChange ? captureContentLayerSnapshot() : null;
      if (textStage) textStage.style.display = 'grid';
      if (bgScrim) bgScrim.style.opacity = '1';
      contentLayer.style.display = 'flex';

      const { text, reference, refPosition = 'bottom', background, customStyles } = state.activeContent;

      // Texto principal
      mainText.textContent = text || '';

      // Tamaño de letra dinámico (porcentaje 60% - 220%)
      const activeFontSize = state.activeContent.fontSize !== undefined
        ? state.activeContent.fontSize
        : (state.currentFontSize || 100);

      // Tipo de letra / Tipografía
      const activeFontFamily = state.activeContent.fontFamily || state.currentFontFamily || 'sans-serif';
      const fontFamilies = {
        'sans-serif': '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        'serif': 'Georgia, "Times New Roman", Cambria, Garamond, serif',
        'bold': 'Montserrat, "Arial Black", Gadget, Impact, sans-serif',
        'condensed': '"Arial Narrow", "Franklin Gothic Medium", Impact, sans-serif'
      };
      const chosenFont = fontFamilies[activeFontFamily] || fontFamilies['sans-serif'];

      if (state.activeContent.module === 'countdown') {
        contentLayer.classList.add('module-countdown');
        const isFinished = Boolean(state.activeContent.countdown?.isFinished);
        if (isFinished) {
          contentLayer.classList.add('finished');
          const activeEndFontSize = state.activeContent.endFontSize !== undefined
            ? state.activeContent.endFontSize
            : activeFontSize;
          mainText.style.fontSize = `calc(clamp(2.8rem, 6.2vw, 11.5rem) * ${activeEndFontSize / 100})`;
          mainText.style.whiteSpace = 'normal';
          mainText.style.letterSpacing = 'normal';
          mainText.style.lineHeight = '1.2';
          mainText.style.fontFamily = chosenFont;
        } else {
          contentLayer.classList.remove('finished');
          // Si omitimos ceros de la hora (MM:SS, 5 caracteres), podemos mostrar dígitos aún más grandes
          const isShortClock = (text || '').trim().length <= 5;
          mainText.style.fontSize = isShortClock
            ? `min(calc(clamp(4rem, 11.5vw, 18rem) * ${activeFontSize / 100}), 22vw, 44vh)`
            : `min(calc(clamp(3.2rem, 8.2vw, 14rem) * ${activeFontSize / 100}), 17vw, 38vh)`;
          mainText.style.whiteSpace = 'nowrap';
          mainText.style.letterSpacing = 'clamp(2px, 0.4vw, 8px)';
          mainText.style.lineHeight = '1';
          mainText.style.fontFamily = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
          mainText.style.fontVariantNumeric = 'tabular-nums';
        }
      } else {
        contentLayer.classList.remove('module-countdown', 'finished');
        mainText.style.fontSize = `calc(clamp(2.2rem, 5.5vw, 12rem) * ${activeFontSize / 100})`;
        mainText.style.whiteSpace = 'pre-line';
        mainText.style.letterSpacing = 'normal';
        mainText.style.lineHeight = '1.25';
        mainText.style.fontVariantNumeric = 'normal';
        mainText.style.fontFamily = chosenFont;
      }

      const activeRefFontSize = state.activeContent.refFontSize !== undefined
        ? state.activeContent.refFontSize
        : (state.currentRefFontSize || 100);
      const refFontSizeExpr = `calc(clamp(1.5rem, 2.9vw, 5.6rem) * ${activeRefFontSize / 100})`;

      if (refTop) {
        refTop.style.fontFamily = chosenFont;
        refTop.style.fontSize = refFontSizeExpr;
      }
      if (refBottom) {
        refBottom.style.fontFamily = chosenFont;
        refBottom.style.fontSize = refFontSizeExpr;
      }

      // Referencia bíblica / autor
      if (reference) {
        if (refPosition === 'top') {
          refTop.textContent = reference;
          refTop.style.display = 'block';
          refBottom.style.display = 'none';
        } else {
          refBottom.textContent = reference;
          refBottom.style.display = 'block';
          refTop.style.display = 'none';
        }
      } else {
        refTop.style.display = 'none';
        refBottom.style.display = 'none';
      }

      // Fondo dinámico (Video en bucle, Imagen local/HTTP, o Degradado)
      if (background) {
        let bgType = 'image';
        let bgUrl = '';
        let bgGradient = '';
        let bgOpacity = 0.45;
        let bgFit = 'cover';
        let bgScale = 100;
        let bgPosition = 'center';

        if (typeof background === 'object') {
          bgType = background.type || (background.url && background.url.match(/\.(mp4|webm)($|\?)/i) ? 'video' : 'image');
          bgUrl = background.url || '';
          bgGradient = background.value || background.gradient || '';
          if (background.opacity !== undefined) bgOpacity = background.opacity;
          if (background.fit) bgFit = background.fit;
          if (background.scale !== undefined) bgScale = background.scale;
          if (background.position) bgPosition = background.position;
        } else if (typeof background === 'string') {
          if (background.startsWith('linear-gradient') || background.startsWith('radial-gradient')) {
            bgType = 'gradient';
            bgGradient = background;
          } else if (background.startsWith('#') || background.startsWith('rgb')) {
            bgType = 'color';
            bgGradient = background;
          } else if (background.match(/\.(mp4|webm)($|\?)/i)) {
            bgType = 'video';
            bgUrl = background;
          } else {
            bgType = 'image';
            bgUrl = background;
          }
        }

        const isDarkText = Boolean(
          (customStyles && (customStyles.color === '#000000' || customStyles.color === 'black' || customStyles.theme === 'dark')) ||
          (state.activeContent.textColor === 'black')
        );

        if (bgScrim) {
          // Si el texto es negro (fondo claro), usamos un velo blanco suave o sutil para no oscurecer la imagen
          if (isDarkText) {
            bgScrim.style.background = `rgba(255, 255, 255, ${bgOpacity * 0.5})`;
          } else if (bgType === 'gradient' || (!bgUrl && bgGradient)) {
            // Los degradados de estudio están completamente calibrados: cero oscurecimiento adicional para que los colores sean puros sin cortes oscuros
            bgScrim.style.background = 'transparent';
          } else {
            bgScrim.style.background = `rgba(0, 0, 0, ${bgOpacity})`;
          }
        }

        const scaleTransform = `scale(${bgScale / 100})`;
        const positionCss = bgPosition === 'top' ? 'center top' : (bgPosition === 'bottom' ? 'center bottom' : 'center center');

        // Manejo de fondo difuminado ambiental (para imágenes o videos verticales)
        if (bgFit === 'ambient' && bgAmbientLayer) {
          bgAmbientLayer.style.display = 'block';
          if (bgType === 'image' && bgUrl) {
            bgAmbientLayer.style.backgroundImage = `url("${bgUrl}")`;
          } else {
            bgAmbientLayer.style.display = 'none';
          }
        } else if (bgAmbientLayer) {
          bgAmbientLayer.style.display = 'none';
        }

        if (bgType === 'video' && bgUrl) {
          bgLayer.style.display = 'none';
          if (bgVideoLayer) {
            bgVideoLayer.style.display = 'block';
            bgVideoLayer.style.objectFit = (bgFit === 'ambient' ? 'contain' : bgFit);
            bgVideoLayer.style.objectPosition = positionCss;
            bgVideoLayer.style.transform = scaleTransform;
            bgVideoLayer.muted = true;
            bgVideoLayer.defaultMuted = true;
            if (bgVideoLayer.src !== bgUrl) {
              bgVideoLayer.src = bgUrl;
              bgVideoLayer.load();
            }
            if (bgVideoLayer.paused) {
              bgVideoLayer.play().catch(e => console.warn('[BgVideo] Autoplay error:', e));
            }
          }
        } else {
          if (bgVideoLayer) {
            bgVideoLayer.pause();
            bgVideoLayer.style.display = 'none';
          }
          bgLayer.style.display = 'block';
          bgLayer.style.transform = scaleTransform;
          bgLayer.style.backgroundPosition = positionCss;
          if (bgFit === 'fill') {
            bgLayer.style.backgroundSize = '100% 100%';
          } else if (bgFit === 'ambient') {
            bgLayer.style.backgroundSize = 'contain';
          } else {
            bgLayer.style.backgroundSize = bgFit; // 'cover' o 'contain'
          }

          if (bgType === 'image' && bgUrl) {
            bgLayer.style.backgroundImage = `url("${bgUrl}")`;
            bgLayer.style.backgroundColor = '#000000';
          } else if (bgGradient) {
            if (bgGradient.startsWith('#') || bgGradient.startsWith('rgb')) {
              bgLayer.style.backgroundImage = 'none';
              bgLayer.style.backgroundColor = bgGradient;
            } else {
              bgLayer.style.backgroundImage = bgGradient;
              bgLayer.style.backgroundColor = '#000000';
            }
          }
        }
      } else {
        if (bgAmbientLayer) bgAmbientLayer.style.display = 'none';
        if (bgVideoLayer) {
          bgVideoLayer.pause();
          bgVideoLayer.style.display = 'none';
        }
        bgLayer.style.display = 'block';
        bgLayer.style.backgroundImage = 'linear-gradient(145deg, #0a2e5c 0%, #124e8c 35%, #1a6cb8 65%, #0e3b6e 100%)';
        bgLayer.style.backgroundColor = '#0a2e5c';
        bgLayer.style.transform = 'scale(1)';
        if (bgScrim) bgScrim.style.background = 'transparent';
      }

      // 5. Modo de Color de Texto (Blanco para fondos oscuros, Negro para fondos claros)
      const isDarkText = Boolean(
        (customStyles && (customStyles.color === '#000000' || customStyles.color === 'black' || customStyles.theme === 'dark')) ||
        (state.activeContent.textColor === 'black')
      );

      if (isDarkText) {
        contentLayer.classList.add('dark-text');
        mainText.style.color = '#0F172A';
        refTop.style.color = '#1E40AF';
        refBottom.style.color = '#1E40AF';
      } else {
        contentLayer.classList.remove('dark-text');
        mainText.style.color = '#FFFFFF';
        refTop.style.color = '#38BDF8';
        refBottom.style.color = '#38BDF8';
      }

      // Estilos tipográficos adicionales
      if (customStyles) {
        if (customStyles.fontSize) mainText.style.fontSize = customStyles.fontSize;
        if (customStyles.fontFamily) mainText.style.fontFamily = customStyles.fontFamily;
        if (customStyles.refFontSize) {
          if (refTop) refTop.style.fontSize = customStyles.refFontSize;
          if (refBottom) refBottom.style.fontSize = customStyles.refFontSize;
        }
      }

      // Ejecutar transición cruzada de texto sobre el fondo intacto
      runContentTextTransition(outgoingTextSnapshot, {
        shouldAnimate: shouldAnimateChange,
        transitionName,
        direction,
        durationMs
      });
    } else {
      resetPreachingSlideTransitionState({ hideLayer: true });
      resetAllContentTransitions();
    }
  }

  // Eventos de control de reproducción y sincronización de video de Spots
  if (spotVideo) {
    let lastTimeUpdateSent = 0;
    spotVideo.addEventListener('timeupdate', () => {
      const now = performance.now();
      // Limitar a máximo 4 actualizaciones por segundo para no saturar el canal IPC ni generar micro-tirones
      if (now - lastTimeUpdateSent > 250) {
        lastTimeUpdateSent = now;
        if (window.bibleAPI?.spots?.sendTimeUpdate) {
          window.bibleAPI.spots.sendTimeUpdate({
            currentTime: spotVideo.currentTime || 0,
            duration: spotVideo.duration || 0,
            paused: spotVideo.paused,
            ended: spotVideo.ended
          });
        }
      }
    });

    spotVideo.addEventListener('ended', () => {
      if (window.bibleAPI?.spots?.sendTimeUpdate) {
        window.bibleAPI.spots.sendTimeUpdate({
          currentTime: spotVideo.duration || 0,
          duration: spotVideo.duration || 0,
          paused: true,
          ended: true
        });
      }
    });
  }

  // Escuchar comandos de transporte de video (Play, Pause, Seek, Volume, Loop, Stop)
  if (window.bibleAPI?.projection?.onMediaCommand) {
    window.bibleAPI.projection.onMediaCommand((cmd) => {
      if (!cmd) return;
      switch (cmd.action) {
        case 'play':
          if (spotVideo) spotVideo.play().catch(console.warn);
          sendYoutubeCommand('playVideo');
          break;
        case 'pause':
          if (spotVideo) spotVideo.pause();
          sendYoutubeCommand('pauseVideo');
          break;
        case 'seek':
          if (typeof cmd.time === 'number' && !isNaN(cmd.time)) {
            if (spotVideo) spotVideo.currentTime = cmd.time;
            sendYoutubeCommand('seekTo', [cmd.time, true]);
          }
          break;
        case 'volume':
          if (typeof cmd.volume === 'number') {
            if (spotVideo) spotVideo.volume = Math.max(0, Math.min(1, cmd.volume));
            sendYoutubeCommand('setVolume', [Math.round(cmd.volume * 100)]);
          }
          if (typeof cmd.muted === 'boolean') {
            if (spotVideo) spotVideo.muted = cmd.muted;
            sendYoutubeCommand(cmd.muted ? 'mute' : 'unMute');
          }
          break;
        case 'loop':
          if (spotVideo) spotVideo.loop = Boolean(cmd.loop);
          break;
        case 'stop':
          if (spotVideo) {
            spotVideo.pause();
            spotVideo.currentTime = 0;
          }
          sendYoutubeCommand('stopVideo');
          if (spotYoutube) {
            spotYoutube.src = 'about:blank';
            spotYoutube.style.display = 'none';
          }
          if (mediaSpotLayer) mediaSpotLayer.style.display = 'none';
          break;
      }
    });
  }

  // Suscribirse a eventos de actualización emitidos por el Main Process
  if (window.bibleAPI && window.bibleAPI.projection) {
    window.bibleAPI.projection.onStateUpdate((state) => {
      renderState(state);
    });

    // Cargar estado inicial
    try {
      const initialState = await window.bibleAPI.projection.getState();
      renderState(initialState);
    } catch (err) {
      console.error('[ProjectionView] Error al cargar estado inicial:', err);
    }
  }
});
