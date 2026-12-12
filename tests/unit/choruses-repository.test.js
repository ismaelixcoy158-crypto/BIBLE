const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { DatabaseManager } = require('../../src/database/database.js');
const ChorusesRepository = require('../../src/database/repositories/choruses.repository.js');

test('ChorusesRepository - CRUD, Búsqueda Espontánea y Repertorios', async (t) => {
  const testDbDir = path.join(__dirname, '../fixtures');
  if (!fs.existsSync(testDbDir)) {
    fs.mkdirSync(testDbDir, { recursive: true });
  }
  const testDbPath = path.join(testDbDir, `test_choruses_${Date.now()}.db`);
  const manager = new DatabaseManager(testDbPath);
  const db = manager.init();
  const repo = new ChorusesRepository(db);

  t.after(() => {
    manager.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    if (fs.existsSync(`${testDbPath}-wal`)) fs.unlinkSync(`${testDbPath}-wal`);
    if (fs.existsSync(`${testDbPath}-shm`)) fs.unlinkSync(`${testDbPath}-shm`);
  });

  await t.test('debe cargar las categorías predeterminadas', () => {
    const categories = repo.getAllCategories();
    assert.ok(categories.length >= 2);
    assert.equal(categories[0].name, 'Coritos Pentecostales');
    assert.equal(categories[1].name, 'Coros de Adoración');
  });

  await t.test('debe listar los coritos iniciales sembrados', () => {
    const list = repo.getAll();
    assert.ok(list.length >= 5);
    const alabare = list.find(c => c.title.includes('Alabaré'));
    assert.ok(alabare, 'Debe existir Alabaré a mi Señor');
  });

  await t.test('debe dividir automáticamente la letra en diapositivas lógicas', () => {
    const chorus = repo.getById(1); // Alabaré
    assert.ok(chorus.slides.length >= 2, 'Debe tener al menos 2 diapositivas');
    assert.ok(chorus.slides[0].includes('Alabaré'));
  });

  await t.test('debe encontrar coritos en el Modo Espontáneo por título o letra', () => {
    // Búsqueda por fragmento de letra
    const resLetra = repo.searchSpontaneous('redimidos');
    assert.ok(resLetra.length >= 1);
    assert.ok(resLetra.some(c => c.title === 'Alabaré a mi Señor'), 'Debe encontrar Alabaré a mi Señor');

    // Búsqueda por inicio de título
    const resTitulo = repo.searchSpontaneous('Como el ciervo');
    assert.ok(resTitulo.length >= 1);
    assert.equal(resTitulo[0].title, 'Como el ciervo brama');
  });

  await t.test('debe permitir crear, actualizar y eliminar un corito', () => {
    // Crear
    const nuevo = repo.create({
      title: 'Fuego, fuego la iglesia pide fuego',
      lyrics: 'Fuego, fuego la iglesia pide fuego\nFuego, fuego fuego celestial',
      category_id: 1
    });
    assert.ok(nuevo.id);
    assert.equal(nuevo.title, 'Fuego, fuego la iglesia pide fuego');

    // Actualizar
    const actualizado = repo.update(nuevo.id, { title: 'Fuego Celestial' });
    assert.equal(actualizado.title, 'Fuego Celestial');

    // Eliminar
    repo.delete(nuevo.id);
    const busqueda = repo.getById(nuevo.id);
    assert.equal(busqueda, null);
  });

  await t.test('debe gestionar listas de repertorio de culto', () => {
    const playlist = repo.createPlaylist('Culto de Jóvenes', '2026-11-24');
    assert.ok(playlist.id);
    assert.equal(playlist.service_date, '2026-11-24');

    // Agregar corito 1 y 2
    repo.addChorusToPlaylist(playlist.id, 1);
    const items = repo.addChorusToPlaylist(playlist.id, 2);
    assert.equal(items.length, 2);
    assert.equal(items[0].position, 1);
    assert.equal(items[1].position, 2);

    // No debe duplicar si ya existe
    const itemsRep = repo.addChorusToPlaylist(playlist.id, 1);
    assert.equal(itemsRep.length, 2);

    // Quitar un corito y reordenar posiciones
    const itemsAfterRemove = repo.removeChorusFromPlaylist(playlist.id, 1);
    assert.equal(itemsAfterRemove.length, 1);
    assert.equal(itemsAfterRemove[0].position, 1);
    assert.equal(itemsAfterRemove[0].id, 2);

    // Limpieza
    repo.deletePlaylist(playlist.id);
    const playlists = repo.getPlaylists();
    assert.ok(!playlists.some(p => p.id === playlist.id));
  });

  await t.test('debe soportar búsqueda en línea de alabanzas tanto por título como por frase de la letra (searchOnline)', async () => {
    // Por frase de la letra:
    const byLyric = await repo.searchOnline('Dios no rechaza oracion');
    assert.ok(Array.isArray(byLyric));
    if (byLyric.length > 0) {
      assert.ok(byLyric[0].title);
      assert.ok(byLyric[0].lyrics);
      assert.ok(Array.isArray(byLyric[0].slides));
      assert.equal(byLyric[0].isOnline, true);
    }

    // Por título:
    const byTitle = await repo.searchOnline('Way Maker');
    assert.ok(Array.isArray(byTitle));
    if (byTitle.length > 0) {
      assert.ok(byTitle[0].title);
      assert.ok(byTitle[0].lyrics);
    }
  });

  await t.test('debe intuir tildes, errores fonéticos y faltas tipográficas en searchSpontaneous', () => {
    const nuevo = repo.create({
      title: 'Cántico Celestial de Gratitud',
      lyrics: 'Jesucristo es mi Pastor y mi fortaleza eterna',
      category_id: 2
    });

    try {
      // Sin tilde + error fonético b/v y s/c
      const resAccent = repo.searchSpontaneous('cantico selestial');
      assert.ok(resAccent.some((c) => c.id === nuevo.id), 'Debe encontrar Cántico Celestial sin tilde y con error c/s');

      // Error fonético en frase ("cierbo" -> "Como el ciervo brama")
      const resCierbo = repo.searchSpontaneous('como el cierbo');
      assert.ok(resCierbo.some((c) => c.title === 'Como el ciervo brama'), 'Debe intuir cierbo -> ciervo');

      // Error tipográfico en letra + snippet resaltado
      const resTypoLyric = repo.searchSpontaneous('jesucisto fortalesa');
      const matched = resTypoLyric.find((c) => c.id === nuevo.id);
      assert.ok(matched, 'Debe encontrar corito pese a faltas tipográficas en letra');
      assert.ok(matched.match_snippet && matched.match_snippet.includes('<mark class="search-match">'), 'Debe resaltar coincidencia en snippet');
    } finally {
      repo.delete(nuevo.id);
    }
  });

  await t.test('ChorusesController soporta borrado inteligente (char/word/Delete), flechas y búsqueda automática en Internet sin botones', async () => {
    const rawSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/choruses/js/choruses.js'), 'utf8');
    const htmlSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/choruses/choruses.html'), 'utf8');
    assert.match(htmlSource, /hud-pill-del/);
    assert.equal(htmlSource.includes('cardSearchInternetPrompt'), false, 'No debe existir tarjeta emergente obstruyendo la lista');
    assert.equal(htmlSource.includes('pickModalInternetPrompt'), false, 'No debe existir tarjeta emergente en selector de repertorio');
    assert.equal(htmlSource.includes('btnSearchInternetSidebar'), false, 'No debe existir botón manual de Internet obstruyendo el buscador');
    assert.match(rawSource, /smartDeleteChorusSearch\(/);
    assert.match(rawSource, /scheduleChorusSearch\(/);
    assert.match(rawSource, /fetchAndAppendOnlineResults\(/);

    const scriptSource = rawSource
      .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
      .replace(/^export\s+class\s+ChorusesController/m, 'class ChorusesController');

    const makeEl = (tag = 'div') => ({
      tagName: tag.toUpperCase(),
      style: { display: 'none' },
      dataset: {},
      value: '',
      textContent: '',
      innerHTML: '',
      _children: [],
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      appendChild(child) { this._children.push(child); return child; },
      remove() {},
      querySelectorAll: () => [],
      querySelector: (sel) => (sel && sel.includes('btn') ? makeEl('button') : null),
      addEventListener() {},
      focus() {},
      blur() {},
      scrollIntoView() {}
    });

    const mockResults = [
      { id: 1, title: 'Alabaré a mi Señor', lyrics: 'Alabaré' },
      { id: 2, title: 'Como el ciervo brama', lyrics: 'Como el ciervo' }
    ];
    const mockOnlineResults = [
      {
        title: 'Way Maker',
        artist: 'Sinach',
        lyrics: 'Aquí estás te vemos mover',
        slides: ['Aquí estás te vemos mover'],
        match_snippet: 'Aquí estás te vemos mover',
        isOnline: true
      }
    ];

    let reloadCalls = 0;
    let onlineCalls = 0;
    let lastOnlineQuery = '';
    const context = {
      ProjectionToolbarController: class {},
      BackgroundPickerController: class {},
      document: {
        getElementById: () => makeEl(),
        createElement: (t) => makeEl(t),
        querySelector: () => null,
        querySelectorAll: () => [],
        activeElement: null
      },
      window: {
        addEventListener() {},
        bibleAPI: {
          choruses: {
            searchSpontaneous: async (q) => (q === 'way maker' ? [] : mockResults),
            searchOnline: async (q) => {
              onlineCalls += 1;
              lastOnlineQuery = q;
              return q === 'way maker' ? mockOnlineResults : [];
            },
            getAll: async () => mockResults
          }
        }
      },
      console,
      setTimeout,
      clearTimeout
    };

    const ChorusesController = vm.runInNewContext(`${scriptSource}\nChorusesController;`, context);
    const ctrl = Object.create(ChorusesController.prototype);
    ctrl.hudElement = makeEl();
    ctrl.hudRawBuffer = makeEl('span');
    ctrl.hudMatchTitle = makeEl('span');
    ctrl.searchInput = makeEl('input');
    ctrl.btnClearSearch = makeEl('button');
    ctrl.hudEnterPill = makeEl('span');
    ctrl.chorusesList = makeEl('div');
    ctrl.chorusCountHeader = makeEl('span');
    ctrl.detailTitle = makeEl('h3');
    ctrl.detailCategory = makeEl('span');
    ctrl.slidesContainer = makeEl('div');
    ctrl.currentCategoryFilter = '';
    ctrl.isOnlineSearching = false;
    ctrl.searchRequestSeq = 0;
    ctrl.searchResultsItems = [];
    ctrl.activeSearchIndex = 0;
    ctrl.loadChoruses = async () => { reloadCalls += 1; };

    // Simular escritura libre con HUD
    ctrl.quickBuffer = 'alabar a dios';
    ctrl.searchInput.value = 'alabar a dios';
    ctrl.hudElement.style.display = 'block';

    // Backspace ('char')
    assert.equal(await ctrl.smartDeleteChorusSearch('char'), true);
    assert.equal(ctrl.quickBuffer, 'alabar a dio');
    assert.equal(ctrl.searchInput.value, 'alabar a dio');

    // Ctrl+Backspace ('word')
    assert.equal(await ctrl.smartDeleteChorusSearch('word'), true);
    assert.equal(ctrl.quickBuffer, 'alabar a');

    // Delete / Supr ('all')
    assert.equal(await ctrl.smartDeleteChorusSearch('all'), true);
    assert.equal(ctrl.quickBuffer, '');
    assert.equal(ctrl.searchInput.value, '');
    assert.equal(ctrl.hudElement.style.display, 'none');
    assert.equal(ctrl.btnClearSearch.style.display, 'none');
    assert.ok(reloadCalls >= 1, 'Debe restaurar la biblioteca al limpiar búsqueda');

    // Navegación con flechas sobre resultados buscados
    const fakeCards = [makeEl('div'), makeEl('div')];
    ctrl.chorusesList.querySelectorAll = () => fakeCards;
    ctrl.searchResultsItems = mockResults;
    ctrl.updateSearchKeyboardSelection(1);
    assert.equal(ctrl.activeSearchIndex, 1);
    assert.equal(ctrl.lastMatchChorus.id, 2);
    assert.equal(fakeCards[1].classList.contains('keyboard-selected'), true);
    assert.equal(fakeCards[0].classList.contains('keyboard-selected'), false);

    // Búsqueda automática y directa en Internet sin pulsar botón manual
    ctrl.renderSlides = () => {};
    ctrl.chorusesList.querySelectorAll = () => [];
    const reqId = ++ctrl.searchRequestSeq;
    await ctrl.executeChorusSearch('way maker', reqId, { immediateOnline: true });
    assert.equal(onlineCalls, 1, 'Debe consultar Internet automáticamente');
    assert.equal(lastOnlineQuery, 'way maker');
    assert.equal(ctrl.searchResultsItems.length, 1);
    assert.equal(ctrl.searchResultsItems[0].isOnline, true);
    assert.equal(ctrl.currentChorus.isOnline, true);
    assert.equal(ctrl.currentChorus.title, 'Way Maker (Sinach)');
  });
});

