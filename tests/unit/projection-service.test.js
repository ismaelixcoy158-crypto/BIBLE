const test = require('node:test');
const assert = require('node:assert/strict');
const { ProjectionService } = require('../../src/main/services/projection-service.js');

test('ProjectionService - Máquina de Estados de Emisión', async (t) => {
  let mockPublicSent = null;
  let mockOperatorSent = null;

  const mockPublicWindow = {
    isDestroyed: () => false,
    webContents: {
      send: (channel, data) => { mockPublicSent = { channel, data }; }
    }
  };

  const mockOperatorWindow = {
    isDestroyed: () => false,
    webContents: {
      send: (channel, data) => { mockOperatorSent = { channel, data }; }
    }
  };

  const service = new ProjectionService();
  service.setWindows({ operatorWindow: mockOperatorWindow, publicWindow: mockPublicWindow });

  await t.test('debe inicializarse en estado inactivo limpio', () => {
    const state = service.getState();
    assert.equal(state.isBlackout, false);
    assert.equal(state.isLogo, false);
    assert.equal(state.isClearText, false);
    assert.equal(state.isFrozen, false);
    assert.equal(state.activeContent, null);
  });

  await t.test('debe proyectar contenido nuevo y emitir a ambas ventanas', () => {
    const payload = {
      module: 'bible',
      title: 'Juan 3:16',
      text: 'Porque de tal manera amó Dios al mundo...',
      reference: 'Juan 3:16 (RV1909)',
      background: 'bg-default-1.jpg'
    };

    const newState = service.project(payload);
    assert.equal(newState.activeContent.title, 'Juan 3:16');
    assert.equal(newState.isBlackout, false);

    assert.ok(mockPublicSent);
    assert.equal(mockPublicSent.channel, 'projection:update');
    assert.equal(mockPublicSent.data.activeContent.title, 'Juan 3:16');

    assert.ok(mockOperatorSent);
    assert.equal(mockOperatorSent.channel, 'projection:preview-update');
    assert.equal(mockOperatorSent.data.activeContent.title, 'Juan 3:16');
  });

  await t.test('debe alternar el modo NEGRO (Blackout)', () => {
    service.toggleBlackout(true);
    assert.equal(service.getState().isBlackout, true);
    assert.equal(mockPublicSent.data.isBlackout, true);

    service.toggleBlackout(false);
    assert.equal(service.getState().isBlackout, false);
  });

  await t.test('debe alternar el modo LOGO', () => {
    service.toggleLogo(true);
    assert.equal(service.getState().isLogo, true);

    service.toggleLogo(false);
    assert.equal(service.getState().isLogo, false);
  });

  await t.test('debe permitir congelar y descongelar con toggleFreeze', () => {
    service.toggleFreeze(true);
    assert.equal(service.getState().isFrozen, true);

    service.toggleFreeze(false);
    assert.equal(service.getState().isFrozen, false);
  });

  await t.test('debe preservar el fondo global activo al cambiar de módulo sin fondo explícito', () => {
    // 1. En Biblia se proyecta con fondo 'Océano Profundo'
    service.project({
      module: 'bible',
      title: 'Salmos 23:1',
      text: 'Jehová es mi pastor...',
      background: { id: 'preset_ocean', name: 'Océano Profundo', value: 'linear-gradient(...)' }
    });
    assert.equal(service.getState().currentBackground.name, 'Océano Profundo');
    assert.equal(service.getState().activeContent.background.name, 'Océano Profundo');

    // 2. Al cambiar a Coritos y proyectar una diapositiva sin fondo explícito, debe conservar 'Océano Profundo'
    const chorusesState = service.project({
      module: 'choruses',
      title: 'Alabaré a mi Señor',
      text: 'Alabaré, alabaré, alabaré a mi Señor'
      // background omitido intencionalmente
    });
    assert.ok(chorusesState.activeContent.background);
    assert.equal(chorusesState.activeContent.background.name, 'Océano Profundo');
    assert.equal(chorusesState.currentBackground.name, 'Océano Profundo');

    // 3. Al cambiar a Predicación, también preserva el fondo activo
    const preachState = service.project({
      module: 'preaching',
      title: 'Sermón de la Gracia',
      text: 'Punto 1: La justificación'
    });
    assert.ok(preachState.activeContent.background);
    assert.equal(preachState.activeContent.background.name, 'Océano Profundo');
  });

  await t.test('debe actualizar el fondo global y notificar en tiempo real con updateBackground', () => {
    service.updateBackground({ id: 'preset_obsidian', name: 'Obsidiana Noche', value: '#0f172a' });
    const state = service.getState();
    assert.equal(state.currentBackground.name, 'Obsidiana Noche');
    assert.equal(state.activeContent.background.name, 'Obsidiana Noche');
    assert.equal(mockPublicSent.data.currentBackground.name, 'Obsidiana Noche');
  });

  await t.test('debe actualizar el color de letra global con updateTextColor', () => {
    service.updateTextColor('black');
    const state = service.getState();
    assert.equal(state.currentTextColor, 'black');
    assert.equal(state.activeContent.textColor, 'black');
    assert.equal(mockPublicSent.data.currentTextColor, 'black');
  });

  await t.test('debe actualizar el tamaño de letra global con updateFontSize', () => {
    service.updateFontSize(130);
    const state = service.getState();
    assert.equal(state.currentFontSize, 130);
    assert.equal(state.activeContent.fontSize, 130);
    assert.equal(mockPublicSent.data.currentFontSize, 130);

    // Clampeo inferior y superior
    service.updateFontSize(40);
    assert.equal(service.getState().currentFontSize, 60);

    service.updateFontSize(300);
    assert.equal(service.getState().currentFontSize, 220);
  });

  await t.test('debe actualizar la tipografía global con updateFontFamily', () => {
    service.updateFontFamily('serif');
    const state = service.getState();
    assert.equal(state.currentFontFamily, 'serif');
    assert.equal(state.activeContent.fontFamily, 'serif');
    assert.equal(mockPublicSent.data.currentFontFamily, 'serif');
  });

  await t.test('debe preservar tamaño de letra, tamaño de cita/título y tipografía en proyecciones subsiguientes', () => {
    service.updateFontSize(140);
    service.updateRefFontSize(180);
    service.updateFontFamily('serif');

    const newState = service.project({
      module: 'choruses',
      title: 'Grande es Tu Fidelidad',
      text: 'Oh Dios eterno, tu misericordia...'
    });
    assert.equal(newState.currentFontSize, 140);
    assert.equal(newState.currentRefFontSize, 180);
    assert.equal(newState.currentFontFamily, 'serif');
    assert.equal(newState.activeContent.fontSize, 140);
    assert.equal(newState.activeContent.refFontSize, 180);
    assert.equal(newState.activeContent.fontFamily, 'serif');
  });

  await t.test('debe actualizar y clampear el tamaño de la cita/título (updateRefFontSize 60%-260%)', () => {
    service.updateRefFontSize(170);
    const state = service.getState();
    assert.equal(state.currentRefFontSize, 170);
    assert.equal(state.activeContent.refFontSize, 170);
    assert.equal(mockPublicSent.data.currentRefFontSize, 170);
    assert.equal(mockOperatorSent.data.currentRefFontSize, 170);

    service.updateRefFontSize(30);
    assert.equal(service.getState().currentRefFontSize, 60);

    service.updateRefFontSize(400);
    assert.equal(service.getState().currentRefFontSize, 260);
  });

  await t.test('IPC, Preload, Proyección, Mini-Monitor y Toolbars soportan agrandar la cita/título', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '../..');

    const ipc = fs.readFileSync(path.join(root, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(root, 'src/preload/preload.js'), 'utf8');
    const projJs = fs.readFileSync(path.join(root, 'src/renderer/projection/js/projection.js'), 'utf8');
    const shellJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/shell.js'), 'utf8');
    const toolbarJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/projection-toolbar.js'), 'utf8');
    const bibleHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/bible/bible.html'), 'utf8');
    const chorusesHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/choruses/choruses.html'), 'utf8');
    const preachingHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/preaching.html'), 'utf8');

    assert.match(ipc, /projection:update-ref-font-size/);
    assert.match(preload, /updateRefFontSize/);
    assert.match(projJs, /activeRefFontSize/);
    assert.match(projJs, /refTop\.style\.fontSize = refFontSizeExpr/);
    assert.match(projJs, /refBottom\.style\.fontSize = refFontSizeExpr/);
    assert.match(shellJs, /previewTitle\.style\.fontSize/);
    assert.match(toolbarJs, /increaseRefFontSize\(/);
    assert.match(toolbarJs, /decreaseRefFontSize\(/);
    assert.match(bibleHtml, /id="btnRefFontInc"/);
    assert.match(bibleHtml, /id="refFontSizeBadge"/);
    assert.match(chorusesHtml, /id="btnChorusRefFontInc"/);
    assert.match(preachingHtml, /id="btnPreachingRefFontInc"/);
  });

  await t.test('Predicación soporta al menos 5 animaciones configurables en IPC, Preload, UI y doble buffer en Proyección', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '../..');

    const ipc = fs.readFileSync(path.join(root, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(root, 'src/preload/preload.js'), 'utf8');
    const projHtml = fs.readFileSync(path.join(root, 'src/renderer/projection/projection.html'), 'utf8');
    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const engineJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js'), 'utf8');
    const projJs = fs.readFileSync(path.join(root, 'src/renderer/projection/js/projection.js'), 'utf8');
    const preachingHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/preaching.html'), 'utf8');

    assert.match(ipc, /preaching:get-transition/);
    assert.match(ipc, /preaching:set-transition/);
    assert.match(preload, /getTransition/);
    assert.match(preload, /setTransition/);
    assert.match(projHtml, /id="slideImgBack"/);
    assert.match(projHtml, /slide-transitions\.css/);
    assert.match(projJs, /SlideTransitionEngine/);
    assert.match(preachingHtml, /id="selectPreachingTransition"/);

    for (const anim of ['fade', 'slide', 'push-up', 'zoom', 'wipe', 'blur', 'flip']) {
      assert.match(preachingHtml, new RegExp(`value="${anim}"`));
      assert.match(transCss, new RegExp(`slide-enter-${anim}`));
      assert.match(engineJs, new RegExp(`['"]?${anim}['"]?:`));
    }
  });

  await t.test('Transiciones se reciclan en Biblia, Coritos y Predicación y se adaptan por módulo y tema', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '../..');
    const { DatabaseManager } = require('../../src/database/database.js');

    const toolbarJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/projection-toolbar.js'), 'utf8');
    const componentsCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/components.css'), 'utf8');
    const variablesCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/variables.css'), 'utf8');
    const bibleHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/bible/bible.html'), 'utf8');
    const chorusesHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/choruses/choruses.html'), 'utf8');
    const preachingHtml = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/preaching.html'), 'utf8');
    const projHtml = fs.readFileSync(path.join(root, 'src/renderer/projection/projection.html'), 'utf8');
    const projJs = fs.readFileSync(path.join(root, 'src/renderer/projection/js/projection.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(root, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(root, 'src/preload/preload.js'), 'utf8');

    assert.match(ipc, /projection:update-slide-transition/);
    assert.match(preload, /updateSlideTransition/);
    assert.match(toolbarJs, /setSlideTransition/);
    assert.match(toolbarJs, /config-select-transition/);
    assert.match(componentsCss, /\.slide-transition-picker/);
    assert.match(componentsCss, /\.config-select option/);
    assert.match(variablesCss, /color-scheme:\s*dark/);
    assert.match(bibleHtml, /id="selectBibleTransition"/);
    assert.match(chorusesHtml, /id="selectChorusTransition"/);
    assert.match(preachingHtml, /id="selectPreachingTransition"/);
    assert.match(projHtml, /id="contentLayerBack"/);
    assert.match(projJs, /captureContentLayerSnapshot/);
    assert.match(projJs, /getModuleTransitionDurationMs/);

    // Verificar persistencia independiente por módulo y dirección en ProjectionService
    const tmpDbPath = path.join(root, `tests/fixtures/tmp_proj_trans_${Date.now()}.db`);
    const mgr = new DatabaseManager(tmpDbPath);
    const db = mgr.init();
    try {
      const s1 = new ProjectionService();
      s1.setDatabase(db);
      s1.updateSlideTransition('push-up', 'bible');
      s1.updateSlideTransition('wipe', 'choruses');
      s1.updateSlideTransition('zoom', 'preaching');

      const s2 = new ProjectionService();
      s2.setDatabase(db);
      assert.equal(s2.getSlideTransition('bible'), 'push-up');
      assert.equal(s2.getSlideTransition('choruses'), 'wipe');
      assert.equal(s2.getSlideTransition('preaching'), 'zoom');

      const v1 = s2.project({ module: 'bible', title: 'Juan 3:16', reference: 'Juan 3:16', text: 'V16', bookId: 43, chapter: 3, verseNumber: 16 });
      const v2 = s2.project({ module: 'bible', title: 'Juan 3:17', reference: 'Juan 3:17', text: 'V17', bookId: 43, chapter: 3, verseNumber: 17 });
      const vBack = s2.project({ module: 'bible', title: 'Juan 3:15', reference: 'Juan 3:15', text: 'V15', bookId: 43, chapter: 3, verseNumber: 15 });
      assert.equal(v1.activeContent.slideTransition, 'push-up');
      assert.equal(v2.activeContent.transitionDirection, 1);
      assert.equal(vBack.activeContent.transitionDirection, -1);

      const tokBeforeStyle = vBack.activeContent.slideChangeToken;
      const styled = s2.updateFontSize(140);
      assert.equal(styled.activeContent.slideChangeToken, tokBeforeStyle, 'Cambiar tamaño de letra no debe re-disparar animación');

      const ch1 = s2.project({ module: 'choruses', title: 'Alabaré', reference: 'Alabaré', text: 'E1', slideIndex: 0 });
      const ch2 = s2.project({ module: 'choruses', title: 'Alabaré', reference: 'Alabaré', text: 'E2', slideIndex: 1 });
      const chBack = s2.project({ module: 'choruses', title: 'Alabaré', reference: 'Alabaré', text: 'E1', slideIndex: 0 });
      assert.equal(ch1.activeContent.slideTransition, 'wipe');
      assert.equal(ch2.activeContent.transitionDirection, 1);
      assert.equal(chBack.activeContent.transitionDirection, -1);
    } finally {
      mgr.close();
      if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
      if (fs.existsSync(`${tmpDbPath}-wal`)) fs.unlinkSync(`${tmpDbPath}-wal`);
      if (fs.existsSync(`${tmpDbPath}-shm`)) fs.unlinkSync(`${tmpDbPath}-shm`);
    }
  });

  await t.test('Giro 3D compartido en Ventana Pública y Monitor En Vivo usa GPU puro (>=960ms) sin filter ni doble emisión por clic', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '../..');
    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const engineJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js'), 'utf8');
    const shellHtml = fs.readFileSync(path.join(root, 'src/renderer/shared/shell.html'), 'utf8');
    const shellJs = fs.readFileSync(path.join(root, 'src/renderer/shared/js/shell.js'), 'utf8');
    const preachingJs = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/js/preaching.js'), 'utf8');
    const chorusesJs = fs.readFileSync(path.join(root, 'src/renderer/modules/choruses/js/choruses.js'), 'utf8');
    const bibleJs = fs.readFileSync(path.join(root, 'src/renderer/modules/bible/js/bible.js'), 'utf8');

    assert.match(transCss, /imaFlipLeftOutTransform/);
    assert.match(transCss, /imaFlipRightInTransform/);
    assert.doesNotMatch(transCss.slice(transCss.indexOf('/* 7. Giro 3D')), /filter:\s*brightness/);
    assert.match(engineJs, /Math\.max\(960,/);
    assert.match(engineJs, /syncStagePerspectiveVars/);
    assert.match(shellHtml, /id="previewTextStage"/);
    assert.match(shellHtml, /id="previewSlideLayer"/);
    assert.match(shellJs, /previewTransitionEngine/);
    assert.match(preachingJs, /if\s*\(!wasProjecting\)/);
    assert.match(chorusesJs, /if\s*\(!wasProjecting\)/);
    assert.match(bibleJs, /if\s*\(!wasProjecting\)/);
  });

  await t.test('Difuminado óptico compartido escala desenfoque y duración proporcional entre preview y TV', async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const root = path.join(__dirname, '../..');

    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const shellCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/shell.css'), 'utf8');
    const preachingCss = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/css/preaching.css'), 'utf8');
    const engineMod = await import(pathToFileURL(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js')).href);

    assert.match(transCss, /\.slide-enter-blur-solo/);
    assert.match(transCss, /@keyframes\s+imaSlideBlurIn[\s\S]*var\(--ima-stage-blur-px/);
    assert.match(transCss, /@keyframes\s+imaSlideBlurSoloIn[\s\S]*var\(--ima-stage-blur-px/);
    assert.match(transCss, /@keyframes\s+imaSlideBlurOut[\s\S]*var\(--ima-stage-blur-px/);
    assert.match(shellCss, /\.preview-content[\s\S]*will-change:\s*transform,\s*opacity,\s*filter/);
    assert.match(shellCss, /\.preview-slide-img[\s\S]*will-change:\s*transform,\s*opacity,\s*filter/);
    assert.match(preachingCss, /\.deck-slide-card\.preview-anim-blur[\s\S]*880ms/);
    assert.match(preachingCss, /@keyframes\s+prePreviewBlur[\s\S]*blur\(14px\)/);

    const engine = new engineMod.SlideTransitionEngine({ syncRootTiming: false });
    const vars = {};
    const mockEl = {
      style: {
        setProperty: (k, v) => { vars[k] = v; }
      },
      getBoundingClientRect: () => ({ width: 1920, height: 1080 })
    };

    const durPreach = engine.applyTimingForModule('preaching', 'blur', [mockEl], 1920);
    assert.ok(durPreach >= 920 && durPreach <= 1120, `Duración de difuminado debe estar entre 920-1120ms, fue ${durPreach}`);
    assert.equal(vars['--ima-trans-blur-ms'], `${durPreach}ms`);
    assert.equal(vars['--ima-stage-blur-px'], '40px');

    const durChorus = engine.applyTimingForModule('choruses', 'blur', [{
      style: { setProperty: (k, v) => { vars[k] = v; } },
      getBoundingClientRect: () => ({ width: 320, height: 180 })
    }], 320);
    assert.equal(durChorus, 920);
    assert.equal(vars['--ima-stage-blur-px'], '10px');
  });

  await t.test('Cortina de Luz (wipe) sincroniza máscara suave, haz luminoso y limpieza de escenario entre preview y TV', async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const root = path.join(__dirname, '../..');

    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const projCss = fs.readFileSync(path.join(root, 'src/renderer/projection/css/projection.css'), 'utf8');
    const shellCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/shell.css'), 'utf8');
    const preachingCss = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/css/preaching.css'), 'utf8');
    const engineMod = await import(pathToFileURL(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js')).href);

    assert.match(transCss, /\.slide-enter-wipe-forward[\s\S]*mask-size:\s*208%\s*100%/);
    assert.match(transCss, /\.slide-exit-wipe-forward[\s\S]*mask-size:\s*208%\s*100%/);
    assert.match(transCss, /\.slide-enter-wipe-backward[\s\S]*mask-size:\s*208%\s*100%/);
    assert.match(transCss, /\.slide-exit-wipe-backward[\s\S]*mask-size:\s*208%\s*100%/);
    assert.match(transCss, /\.projection-slide-img\.slide-exit-wipe-forward[\s\S]*imaWipeImgBackHold/);
    assert.match(transCss, /\.projection-text-stage\.stage-wipe-forward::after[\s\S]*imaWipeBeamForward/);
    assert.match(transCss, /\.projection-slide-layer\.stage-wipe-backward::after[\s\S]*imaWipeBeamBackward/);
    assert.match(transCss, /@keyframes\s+imaWipeImgBackHold[\s\S]*translate3d\(0,\s*0,\s*0\)/);
    assert.match(projCss, /\.projection-content[\s\S]*width:\s*100%[\s\S]*clip-path/);
    assert.match(shellCss, /\.preview-content[\s\S]*width:\s*100%[\s\S]*clip-path/);
    assert.match(preachingCss, /\.deck-slide-card\.preview-anim-wipe[\s\S]*680ms/);
    assert.match(preachingCss, /@keyframes\s+prePreviewWipeBeam/);

    assert.equal(engineMod.SLIDE_TRANSITION_MAP.wipe.forward.stage, 'stage-wipe-forward');
    assert.equal(engineMod.SLIDE_TRANSITION_MAP.wipe.backward.stage, 'stage-wipe-backward');

    const engine = new engineMod.SlideTransitionEngine({ syncRootTiming: false });
    const vars = {};
    const stageClasses = new Set(['stage-wipe-forward']);
    const mockStage = {
      style: { setProperty: (k, v) => { vars[k] = v; } },
      getBoundingClientRect: () => ({ width: 1280, height: 720 }),
      classList: {
        add: (...cls) => cls.forEach(c => stageClasses.add(c)),
        remove: (...cls) => cls.forEach(c => stageClasses.delete(c))
      }
    };

    const durChorus = engine.applyTimingForModule('choruses', 'wipe', [mockStage], 1280);
    const durBible = engine.applyTimingForModule('bible', 'wipe', [mockStage], 1280);
    const durPreach = engine.applyTimingForModule('preaching', 'wipe', [mockStage], 1280);

    assert.equal(durChorus, 660);
    assert.equal(durBible, 740);
    assert.equal(durPreach, 851);
    assert.equal(vars['--ima-trans-wipe-ms'], '851ms');

    engine.activeSlideStage = mockStage;
    engine.activeTextStage = mockStage;
    engine.cancelSlideTimers();
    assert.equal(stageClasses.has('stage-wipe-forward'), false);
    stageClasses.add('stage-wipe-backward');
    engine.cancelTextTimers();
    assert.equal(stageClasses.has('stage-wipe-backward'), false);
  });

  await t.test('Zoom Suave cinematográfico escala duración, dirección bidireccional y cross-zoom sin bordes en diapositivas', async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const root = path.join(__dirname, '../..');

    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const preachingCss = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/css/preaching.css'), 'utf8');
    const engineMod = await import(pathToFileURL(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js')).href);

    assert.match(transCss, /\.slide-enter-zoom-forward[\s\S]*var\(--ima-trans-zoom-ms/);
    assert.match(transCss, /\.slide-exit-zoom-forward[\s\S]*imaSlideZoomForwardOut/);
    assert.match(transCss, /\.slide-enter-zoom-backward[\s\S]*imaSlideZoomBackwardIn/);
    assert.match(transCss, /\.slide-exit-zoom-backward[\s\S]*imaSlideZoomBackwardOut/);
    assert.match(transCss, /\.slide-enter-zoom-solo[\s\S]*imaSlideZoomSoloIn/);
    assert.match(transCss, /\.projection-slide-img\.slide-enter-zoom-forward[\s\S]*imaSlideImgZoomForwardIn/);
    assert.match(transCss, /\.projection-slide-img\.slide-exit-zoom-backward[\s\S]*imaSlideImgZoomBackwardOut/);
    assert.match(preachingCss, /\.deck-slide-card\.preview-anim-zoom[\s\S]*720ms/);
    assert.match(preachingCss, /@keyframes\s+prePreviewZoom[\s\S]*scale\(0\.84\)/);

    assert.equal(engineMod.SLIDE_TRANSITION_MAP.zoom.forward.enter, 'slide-enter-zoom-forward');
    assert.equal(engineMod.SLIDE_TRANSITION_MAP.zoom.forward.enterSolo, 'slide-enter-zoom-solo');
    assert.equal(engineMod.SLIDE_TRANSITION_MAP.zoom.backward.exit, 'slide-exit-zoom-backward');

    const engine = new engineMod.SlideTransitionEngine({ syncRootTiming: false });
    const vars = {};
    const mockEl = {
      style: { setProperty: (k, v) => { vars[k] = v; } },
      getBoundingClientRect: () => ({ width: 1280, height: 720 })
    };

    assert.equal(engine.applyTimingForModule('choruses', 'zoom', [mockEl], 1280), 720);
    assert.equal(engine.applyTimingForModule('bible', 'zoom', [mockEl], 1280), 800);
    const durPreach = engine.applyTimingForModule('preaching', 'zoom', [mockEl], 1280);
    assert.equal(durPreach, 920);
    assert.equal(vars['--ima-trans-zoom-ms'], '920ms');
  });

  await t.test('Subir Suave (push-up) usa elevación secuencial, parallax continuo en diapositivas y tiempos proporcionales', async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const root = path.join(__dirname, '../..');

    const transCss = fs.readFileSync(path.join(root, 'src/renderer/shared/css/slide-transitions.css'), 'utf8');
    const preachingCss = fs.readFileSync(path.join(root, 'src/renderer/modules/preaching/css/preaching.css'), 'utf8');
    const engineMod = await import(pathToFileURL(path.join(root, 'src/renderer/shared/js/slide-transition-engine.js')).href);

    assert.match(transCss, /\.slide-enter-push-up-solo[\s\S]*imaSlideUpSoloIn/);
    assert.match(transCss, /\.slide-enter-push-up-forward[\s\S]*var\(--ima-trans-push-ms/);
    assert.match(transCss, /\.slide-exit-push-up-forward[\s\S]*imaSlideUpOut/);
    assert.match(transCss, /\.slide-enter-push-up-backward[\s\S]*imaSlideDownIn/);
    assert.match(transCss, /\.slide-exit-push-up-backward[\s\S]*imaSlideDownOut/);
    assert.match(transCss, /\.projection-slide-img\.slide-enter-push-up-forward[\s\S]*imaSlideImgPushUpIn/);
    assert.match(transCss, /\.projection-slide-img\.slide-exit-push-up-backward[\s\S]*imaSlideImgPushDownOut/);
    assert.match(preachingCss, /\.deck-slide-card\.preview-anim-push-up[\s\S]*680ms/);
    assert.match(preachingCss, /@keyframes\s+prePreviewUp[\s\S]*22px/);

    assert.equal(engineMod.SLIDE_TRANSITION_MAP['push-up'].forward.enter, 'slide-enter-push-up-forward');
    assert.equal(engineMod.SLIDE_TRANSITION_MAP['push-up'].forward.enterSolo, 'slide-enter-push-up-solo');
    assert.equal(engineMod.SLIDE_TRANSITION_MAP['push-up'].backward.exit, 'slide-exit-push-up-backward');

    const engine = new engineMod.SlideTransitionEngine({ syncRootTiming: false });
    const vars = {};
    const mockEl = {
      style: { setProperty: (k, v) => { vars[k] = v; } },
      getBoundingClientRect: () => ({ width: 1280, height: 720 })
    };

    assert.equal(engine.applyTimingForModule('choruses', 'push-up', [mockEl], 1280), 680);
    assert.equal(engine.applyTimingForModule('bible', 'push-up', [mockEl], 1280), 740);
    const durPreach = engine.applyTimingForModule('preaching', 'push-up', [mockEl], 1280);
    assert.equal(durPreach, 851);
    assert.equal(vars['--ima-trans-push-ms'], '851ms');
  });
});

