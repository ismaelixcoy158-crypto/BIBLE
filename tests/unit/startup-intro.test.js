const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const appInfoService = require('../../src/main/services/app-info-service.js');

describe('StartupIntro — Startup IXCOY Minimalista Adaptativa al Tema', () => {
  const rootDir = path.join(__dirname, '../..');
  const sharedDir = path.join(rootDir, 'src/renderer/shared');

  it('debe exponer metadatos oficiales de Startup IXCOY y versión actual', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    const info = appInfoService.getAppInfo();

    assert.equal(info.name, 'IMA');
    assert.equal(info.brand, 'IXCOY');
    assert.equal(info.brandFullName, 'Startup IXCOY');
    assert.equal(info.tagline, 'Startup IXCOY');
    assert.equal(info.version, pkg.version);
    assert.equal(appInfoService.getPlatformLabel('win32'), 'Windows 10 / 11');
    assert.equal(appInfoService.getPlatformLabel('linux'), 'Linux Escritorio');
  });

  it('debe registrar system:get-app-info en IPC y exponerlo en preload.js', () => {
    const ipcSrc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');

    assert.ok(ipcSrc.includes("ipcMain.handle('system:get-app-info'"), 'IPC debe registrar system:get-app-info');
    assert.ok(preloadSrc.includes('getAppInfo:'), 'preload debe exponer system.getAppInfo');
  });

  it('debe adaptarse dinámicamente al tema del usuario y mostrar únicamente logo, frase oficial, versión y botón Iniciar', () => {
    const shellHtml = fs.readFileSync(path.join(sharedDir, 'shell.html'), 'utf8');
    const projectionHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/projection.html'), 'utf8');
    const introCss = fs.readFileSync(path.join(sharedDir, 'css/intro.css'), 'utf8');
    const themePreloadJs = fs.readFileSync(path.join(sharedDir, 'js/theme-preload.js'), 'utf8');

    assert.ok(shellHtml.includes('js/theme-preload.js'), 'shell.html debe precargar el tema antes de pintar');
    assert.ok(themePreloadJs.includes('bible_app_theme_cache'), 'debe restaurar tema guardado síncronamente');
    assert.ok(themePreloadJs.includes('dark-elegant') && themePreloadJs.includes('warm-cream'), 'debe soportar todos los temas del sistema');

    assert.ok(shellHtml.includes('id="startupIntroOverlay"'), 'shell.html debe montar el overlay de intro');
    assert.ok(shellHtml.includes('STARTUP') && shellHtml.includes('IXCOY'), 'debe mostrar explícitamente STARTUP IXCOY');
    assert.equal(shellHtml.includes('Tecnología que avanza'), false, 'no debe mostrar la frase anterior Tecnología que avanza');
    assert.ok(shellHtml.includes('assets/ima-logo.png'), 'debe mostrar el logo oficial de la app IMA');
    assert.ok(shellHtml.includes('<span class="brand-name">IMA</span>'), 'debe mostrar el nombre oficial IMA');
    assert.ok(fs.existsSync(path.join(sharedDir, 'assets/ima-logo.png')), 'debe existir ima-logo.png');
    assert.ok(fs.existsSync(path.join(sharedDir, 'assets/icon.ico')), 'debe existir icon.ico');
    const logoPng = fs.readFileSync(path.join(sharedDir, 'assets/ima-logo.png'));
    assert.equal(logoPng[25], 6, 'ima-logo.png debe ser RGBA transparente (tipo color 6) sin fondo negro');
    assert.ok(introCss.includes('object-fit: contain'), 'intro-logo-img debe mostrar el logo completo sin recortar');
    assert.ok(shellHtml.includes('id="introVersionBadge"'), 'debe mostrar la versión de la app');
    assert.ok(shellHtml.includes('id="btnStartBibleIntro"'), 'debe incluir botón protagonista Iniciar');

    // Adaptación al tema elegido por variables CSS (sin colores oscuros fijos que ignoren el modo)
    assert.ok(introCss.includes('var(--bg-app)') && introCss.includes('var(--bg-primary)'), 'fondo debe adaptarse al tema activo');
    assert.ok(introCss.includes('var(--accent-primary)') && introCss.includes('var(--text-primary)'), 'acentos y tipografía deben seguir al tema');
    assert.ok(introCss.includes('var(--text-inverse)'), 'el texto del botón Iniciar debe garantizar contraste en modos claros y oscuros');
    assert.ok(introCss.includes('prefers-reduced-motion'), 'intro.css debe respetar accesibilidad de movimiento reducido');

    assert.equal(
      projectionHtml.includes('startupIntroOverlay'),
      false,
      'la salida pública al televisor jamás debe mostrar pantallas promocionales al abrir'
    );
  });

  it('debe persistir y leer la aceptación única de Términos en SQLite (bibleAPI.db) además de localStorage', () => {
    const shellJs = fs.readFileSync(path.join(sharedDir, 'js/shell.js'), 'utf8');

    assert.equal(shellJs.includes('window.electronAPI'), false, 'debe usar window.bibleAPI');
    assert.ok(shellJs.includes('bible_app_theme_cache'), 'shell.js debe sincronizar caché de tema instantáneo');
    assert.ok(
      shellJs.includes("getSetting?.('terms_accepted')") || shellJs.includes("getSetting('terms_accepted')"),
      'debe consultar terms_accepted en SQLite al iniciar'
    );
    assert.ok(
      shellJs.includes("setSetting?.('terms_accepted', true)") || shellJs.includes("setSetting('terms_accepted', true)"),
      'debe persistir terms_accepted en SQLite con firma (key, value)'
    );
  });

  it('debe cargar rápido (<= 1200ms), habilitar botón Iniciar y esperar acción del usuario antes de entrar', async () => {
    const introJs = fs.readFileSync(path.join(sharedDir, 'js/startup-intro.js'), 'utf8');
    const loadMatch = introJs.match(/DEFAULT_INTRO_LOAD_MS\s*=\s*(\d+)/);

    assert.ok(loadMatch, 'debe definir DEFAULT_INTRO_LOAD_MS');
    const loadMs = Number(loadMatch[1]);
    assert.ok(loadMs > 300 && loadMs <= 1200, `la fase de carga debe ser veloz (recibido: ${loadMs}ms)`);

    const overlayEl = {
      hidden: false,
      style: {},
      attributes: {},
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); }
      },
      setAttribute(k, v) { this.attributes[k] = v; }
    };
    const startBtnEl = {
      disabled: true,
      focused: false,
      listeners: {},
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); }
      },
      focus() { this.focused = true; },
      addEventListener(evt, fn) { this.listeners[evt] = fn; },
      removeEventListener(evt, fn) {
        if (this.listeners[evt] === fn) delete this.listeners[evt];
      }
    };
    const startBtnLabelEl = { textContent: '' };

    const elements = {
      startupIntroOverlay: overlayEl,
      introProgressFill: { style: {} },
      btnStartBibleIntro: startBtnEl,
      introStartBtnLabel: startBtnLabelEl
    };

    const windowListeners = new Map();
    const bodyClasses = new Set();
    globalThis.document = {
      getElementById: (id) => elements[id] || null,
      body: {
        classList: {
          add(c) { bodyClasses.add(c); },
          remove(c) { bodyClasses.delete(c); },
          contains(c) { return bodyClasses.has(c); }
        }
      }
    };
    globalThis.window = {
      bibleAPI: {
        system: { getAppInfo: async () => appInfoService.getAppInfo() }
      },
      matchMedia: () => ({ matches: false }),
      addEventListener: (evt, fn) => windowListeners.set(evt, fn),
      removeEventListener: (evt, fn) => {
        if (windowListeners.get(evt) === fn) windowListeners.delete(evt);
      }
    };
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    try {
      const { StartupIntroController } = await import('../../src/renderer/shared/js/startup-intro.js');
      let finishedCalled = false;
      const ctrl = new StartupIntroController({
        loadDurationMs: 600,
        waitForUserStart: true,
        onFinish: () => { finishedCalled = true; }
      });

      ctrl.start(Promise.resolve());
      assert.equal(overlayEl.hidden, false);
      assert.equal(startBtnEl.disabled, true);
      assert.equal(startBtnLabelEl.textContent, 'Cargando...');

      ctrl.markReady();
      assert.equal(startBtnEl.disabled, false);
      assert.equal(startBtnEl.classList.classes.has('is-ready'), true);
      assert.equal(startBtnLabelEl.textContent, 'Iniciar');
      assert.equal(finishedCalled, false, 'debe esperar hasta que el usuario pulse Iniciar');

      startBtnEl.listeners.click({ stopPropagation() {} });
      assert.equal(overlayEl.classList.classes.has('is-exiting'), true);
      assert.equal(bodyClasses.has('intro-active'), false);
      assert.equal(bodyClasses.has('intro-entering'), true);
      assert.equal(windowListeners.has('keydown'), false, 'debe liberar listener de teclado al entrar');

      await new Promise((r) => setTimeout(r, 560));
      assert.equal(overlayEl.hidden, true);
      assert.equal(bodyClasses.has('intro-entering'), false);
      assert.equal(finishedCalled, true);
    } finally {
      delete globalThis.document;
      delete globalThis.window;
      delete globalThis.requestAnimationFrame;
      delete globalThis.cancelAnimationFrame;
    }
  });

  it('debe dar protagonismo amplio al logo IMA con animación cinematográfica de ingreso', () => {
    const introCss = fs.readFileSync(path.join(sharedDir, 'css/intro.css'), 'utf8');
    assert.ok(
      introCss.includes('clamp(235px, 40vmin, 400px)'),
      'intro-logo-pedestal debe mostrar el logotipo en gran formato responsivo (235px a 400px)'
    );
    assert.ok(introCss.includes('drop-shadow('), 'intro-logo-img debe usar drop-shadow que abrace la silueta real del logo');
    assert.ok(introCss.includes('box-shadow: none'), 'el pedestal no debe encerrar el logotipo con borde/sombra cuadrada');
    assert.ok(introCss.includes('intro-glass-ring--outer') && introCss.includes('introLogoBreath'), 'debe animar aros concéntricos y respiración sutil del logo');
    assert.ok(introCss.includes('introBtnSheen') && introCss.includes('body.intro-entering .app-container'), 'debe animar destello en Iniciar y entrada suave al espacio de trabajo');
  });
});
