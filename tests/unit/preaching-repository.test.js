const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DatabaseManager } = require('../../src/database/database.js');
const PreachingRepository = require('../../src/database/repositories/preaching.repository.js');

test('PreachingRepository - Presentaciones y Preservación de Diapositiva', async (t) => {
  const testDbDir = path.join(__dirname, '../fixtures');
  if (!fs.existsSync(testDbDir)) {
    fs.mkdirSync(testDbDir, { recursive: true });
  }
  const testDbPath = path.join(testDbDir, `test_preaching_${Date.now()}.db`);
  const manager = new DatabaseManager(testDbPath);
  const db = manager.init();
  const repo = new PreachingRepository(db);

  const tmpMediaDir = path.join(testDbDir, `tmp_preach_media_${Date.now()}`);
  t.after(() => {
    manager.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    if (fs.existsSync(`${testDbPath}-wal`)) fs.unlinkSync(`${testDbPath}-wal`);
    if (fs.existsSync(`${testDbPath}-shm`)) fs.unlinkSync(`${testDbPath}-shm`);
    if (fs.existsSync(tmpMediaDir)) fs.rmSync(tmpMediaDir, { recursive: true, force: true });
  });

  await t.test('debe listar la presentación de muestra inicial enriquecida', () => {
    const list = repo.getAll();
    assert.ok(list.length >= 1);
    assert.equal(list[0].title, 'El Poder de la Oración y la Fe');
    assert.equal(list[0].slide_count, 4);
    assert.equal(list[0].render_mode, 'original');
  });

  await t.test('debe obtener presentación con sus diapositivas ordenadas y campos de fidelidad', () => {
    const preaching = repo.getById(1);
    assert.ok(preaching);
    assert.equal(preaching.slides.length, 4);
    assert.equal(preaching.slides[0].slide_index, 0);
    assert.ok(preaching.slides[0].slide_title);
    assert.ok(preaching.slides[0].slide_image_path);
  });

  await t.test('debe crear una nueva presentación con diapositivas en transacción', () => {
    const nueva = repo.create({
      title: 'Serie: Los Frutos del Espíritu',
      preacher: 'Pastor Pablo',
      bible_passage: 'Gálatas 5:22',
      original_filename: 'frutos.pdf',
      file_type: 'pdf',
      render_mode: 'original',
      slides: [
        { imagePath: 'fruto_1.jpg', title: '1. Amor', text: 'El amor de Dios en nosotros', notes: 'Amor' },
        { imagePath: 'fruto_2.jpg', title: '2. Gozo', text: 'El gozo del Señor es nuestra fuerza', notes: 'Gozo' },
        { imagePath: 'fruto_3.jpg', title: '3. Paz', text: 'La paz que sobrepasa todo entendimiento', notes: 'Paz' }
      ]
    });

    assert.ok(nueva.id);
    assert.equal(nueva.title, 'Serie: Los Frutos del Espíritu');
    assert.equal(nueva.preacher, 'Pastor Pablo');
    assert.equal(nueva.bible_passage, 'Gálatas 5:22');
    assert.equal(nueva.slide_count, 3);
    assert.equal(nueva.slides.length, 3);
  });

  await t.test('debe actualizar el modo de renderizado (original vs church_bg)', () => {
    repo.updateRenderMode(1, 'church_bg');
    let preaching = repo.getById(1);
    assert.equal(preaching.render_mode, 'church_bg');

    repo.updateRenderMode(1, 'original');
    preaching = repo.getById(1);
    assert.equal(preaching.render_mode, 'original');
  });

  await t.test('debe actualizar y preservar la diapositiva activa para reanudación', () => {
    // Simulamos que el predicador llegó a la diapositiva 2
    repo.updateLastSlideIndex(1, 2);
    const updated = repo.getById(1);
    assert.equal(updated.last_slide_index, 2, 'Debe haber memorizado la diapositiva 2');
  });

  await t.test('debe eliminar presentación y sus diapositivas en cascada', () => {
    const nueva = repo.create({
      title: 'Temporal para borrar',
      original_filename: 'temp.pdf',
      file_type: 'pdf',
      slides: [{ imagePath: 'temp_1.jpg' }]
    });

    repo.delete(nueva.id);
    const search = repo.getById(nueva.id);
    assert.equal(search, null);
  });

  await t.test('PreachingService debe listar 6 animaciones reales + none, persistir en settings y emitir dirección en projectSlide', () => {
    const preachingServiceSingleton = require('../../src/main/services/preaching-service.js');
    const projectionService = require('../../src/main/services/projection-service.js');
    const { PreachingService, VALID_SLIDE_TRANSITIONS } = preachingServiceSingleton;

    const realAnimations = VALID_SLIDE_TRANSITIONS.filter((tName) => tName !== 'none');
    assert.ok(realAnimations.length >= 5, 'Debe incluir al menos 5 animaciones elegibles');
    for (const anim of ['fade', 'slide', 'zoom', 'push-up', 'blur', 'flip', 'none']) {
      assert.ok(VALID_SLIDE_TRANSITIONS.includes(anim), `Falta animación ${anim}`);
    }

    const svc = new PreachingService({ db, mediaDir: tmpMediaDir });
    assert.equal(svc.getSlideTransition(), 'fade', 'Transición inicial por defecto debe ser fade');

    assert.equal(svc.setSlideTransition('zoom'), 'zoom');
    assert.equal(svc.getSlideTransition(), 'zoom');
    assert.equal(svc.setSlideTransition('animacion-inexistente'), 'fade', 'Debe normalizar opciones inválidas a fade');

    svc.setSlideTransition('slide');
    const svcReloaded = new PreachingService({ db, mediaDir: tmpMediaDir });
    assert.equal(svcReloaded.getSlideTransition(), 'slide', 'Debe persistir la animación elegida en SQLite settings');

    const forwardRes = svcReloaded.projectSlide(1, 2);
    assert.equal(forwardRes.slideTransition, 'slide');
    assert.equal(forwardRes.transitionDirection, 1);

    const activeAfterForward = projectionService.getState().activeContent;
    assert.equal(activeAfterForward.module, 'preaching');
    assert.equal(activeAfterForward.slideTransition, 'slide');
    assert.equal(activeAfterForward.transitionDirection, 1);
    const token1 = activeAfterForward.slideChangeToken;

    const backwardRes = svcReloaded.prevSlide();
    assert.equal(backwardRes.slideIndex, 1);
    assert.equal(backwardRes.transitionDirection, -1, 'Retroceder debe invertir dirección para slide/flip/push-up');
    assert.ok(projectionService.getState().activeContent.slideChangeToken > token1);
  });

  await t.test('PreachingController debe exponer selector de animaciones, sincronizarlo y enviarlo al proyectar', async () => {
    const vm = require('node:vm');
    const rawSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/js/preaching.js'), 'utf8');
    const scriptSource = rawSource
      .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
      .replace(/^export\s+class\s+PreachingController/m, 'class PreachingController');

    const projectCalls = [];
    const setTransitionCalls = [];
    const selectEl = { value: 'fade', addEventListener() {} };
    const cardClasses = new Set(['deck-slide-card', 'active']);
    const fakeCard = {
      classList: {
        add: (...cls) => cls.forEach((c) => cardClasses.add(c)),
        remove: (...cls) => cls.forEach((c) => cardClasses.delete(c)),
        contains: (c) => cardClasses.has(c)
      },
      offsetWidth: 100
    };

    const PreachingController = vm.runInNewContext(`${scriptSource}\nPreachingController;`, {
      document: { getElementById: () => null, querySelector: () => null },
      window: {
        bibleAPI: {
          preaching: {
            getTransition: async () => 'blur',
            setTransition: async (val) => {
              setTransitionCalls.push(val);
              return val;
            },
            projectSlide: async (id, idx, mode, trans) => {
              projectCalls.push({ id, idx, mode, trans });
            }
          }
        }
      },
      localStorage: {
        _s: new Map(),
        getItem(k) { return this._s.has(k) ? this._s.get(k) : null; },
        setItem(k, v) { this._s.set(k, String(v)); }
      },
      console
    });

    const ctrl = Object.create(PreachingController.prototype);
    ctrl.selectTransition = selectEl;
    ctrl.slidesContainer = {
      querySelector: (sel) => (sel === '.deck-slide-card.active' ? fakeCard : null),
      querySelectorAll: () => []
    };
    ctrl.currentPreaching = { id: 1, title: 'Sermón', slide_count: 4, slides: [] };
    ctrl.activeSlideIndex = 1;
    ctrl.currentRenderMode = 'original';
    ctrl.liveStatusRef = {};
    ctrl.liveStatusBadge = { classList: { add() {} } };

    const loaded = await ctrl.loadSavedTransition();
    assert.equal(loaded, 'blur');
    assert.equal(selectEl.value, 'blur');

    await ctrl.updateSlideTransition('flip');
    assert.deepEqual(setTransitionCalls, ['flip']);
    assert.equal(ctrl.slideTransition, 'flip');
    assert.equal(selectEl.value, 'flip');
    assert.equal(cardClasses.has('preview-anim-flip'), true);

    await ctrl.projectCurrentSlide();
    assert.equal(projectCalls.length, 1);
    assert.deepEqual(projectCalls[0], { id: 1, idx: 1, mode: 'original', trans: 'flip' });
  });
});
