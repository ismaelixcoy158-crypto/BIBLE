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

    // Debe rechazar ID nulo/inválido con mensaje claro sin fallo crudo de constraint NOT NULL
    assert.throws(
      () => repo.addChorusToPlaylist(playlist.id, null),
      /guardarse en la biblioteca/i
    );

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

  const createMockChorusesController = ({ searchSpontaneous, searchOnline, isChristianQuery, projectSlide, chorusesApiOverrides } = {}) => {
    const rawSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/choruses/js/choruses.js'), 'utf8');
    const scriptSource = rawSource
      .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
      .replace(/^export\s+class\s+ChorusesController/m, 'class ChorusesController');

    const makeEl = (tag = 'div') => {
      const classSet = new Set();
      let _innerHtml = '';
      const el = {
        tagName: tag.toUpperCase(),
        style: { display: 'none' },
        dataset: {},
        value: '',
        textContent: '',
        scrollTop: 0,
        disabled: false,
        _children: [],
        _listeners: {},
        get innerHTML() {
          return _innerHtml;
        },
        set innerHTML(val) {
          _innerHtml = String(val || '');
          this._children.length = 0;
        },
        get className() {
          return Array.from(classSet).join(' ');
        },
        set className(val) {
          classSet.clear();
          String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
        },
        classList: {
          _set: classSet,
          add(c) { classSet.add(c); },
          remove(c) { classSet.delete(c); },
          toggle(c, f) {
            if (f === undefined) {
              if (classSet.has(c)) classSet.delete(c);
              else classSet.add(c);
            } else if (f) {
              classSet.add(c);
            } else {
              classSet.delete(c);
            }
          },
          contains(c) { return classSet.has(c); }
        },
        appendChild(child) {
          if (child?.tagName === 'FRAGMENT' && Array.isArray(child._children)) {
            child._children.forEach((c) => { if (c) c._parent = this; });
            this._children.push(...child._children);
            return child;
          }
          if (child) child._parent = this;
          this._children.push(child);
          return child;
        },
        prepend(child) {
          if (child) child._parent = this;
          this._children.unshift(child);
          return child;
        },
        remove() {
          if (this._parent && Array.isArray(this._parent._children)) {
            const idx = this._parent._children.indexOf(this);
            if (idx >= 0) this._parent._children.splice(idx, 1);
            this._parent = null;
          }
        },
        setAttribute(k, v) {
          this._attrs = this._attrs || {};
          this._attrs[k] = String(v);
        },
        addEventListener(type, fn) { this._listeners[type] = fn; },
        click() { return this._listeners.click?.({ stopPropagation() { }, preventDefault() { } }); },
        closest: () => null,
        focus() { },
        blur() { },
        scrollIntoView() { }
      };
      const collectByClass = (root, cls, acc = []) => {
        for (const ch of root._children || []) {
          if (ch.classList?.contains(cls)) acc.push(ch);
          collectByClass(ch, cls, acc);
        }
        return acc;
      };
      el.querySelectorAll = (sel) => {
        if (sel === '.chorus-item-card') return collectByClass(el, 'chorus-item-card');
        if (sel === '.slide-card') return collectByClass(el, 'slide-card');
        if (sel === '.category-tab-btn') return collectByClass(el, 'category-tab-btn');
        if (sel === '.pick-chorus-item') return collectByClass(el, 'pick-chorus-item');
        if (sel === '.btn-chorus-favorite') return collectByClass(el, 'btn-chorus-favorite');
        if (sel === '.online-loading-status') return collectByClass(el, 'online-loading-status');
        if (sel === '.online-results-header') return collectByClass(el, 'online-results-header');
        if (sel === '.online-section-divider') return collectByClass(el, 'online-section-divider');
        if (sel === '.local-section-header') return collectByClass(el, 'local-section-header');
        if (sel === '.online-item-card') return collectByClass(el, 'online-item-card');
        return [];
      };
      el.querySelector = (sel) => {
        if (!sel) return null;
        if (sel === '#favoritesCountPill') return el._pill || (el._pill = makeEl('span'));
        if (sel === '.chorus-card-header') {
          let hdr = collectByClass(el, 'chorus-card-header')[0];
          if (!hdr) {
            hdr = makeEl('div');
            hdr.className = 'chorus-card-header';
            el._children.push(hdr);
          }
          return hdr;
        }
        if (sel === '.chorus-card-actions' || sel === '.playlist-search-card-actions' || sel === '.repertoire-card-actions') {
          const cls = sel.slice(1);
          let box = collectByClass(el, cls)[0];
          if (!box) {
            box = makeEl('div');
            box.className = cls;
            if (el.innerHTML.includes('btn-save-online')) {
              const btnSave = makeEl('button');
              btnSave.className = 'btn btn-sm btn-primary btn-save-online';
              btnSave.textContent = el.innerHTML.includes('+ Añadir y Guardar') ? '+ Añadir y Guardar' : 'Guardar';
              box._children.push(btnSave);
            }
            if (el.innerHTML.includes('btn-quick-add-rep')) {
              const btnRep = makeEl('button');
              btnRep.className = 'btn btn-sm btn-quick-add-rep';
              box._children.push(btnRep);
            }
            if (el.innerHTML.includes('btn-reorder-up')) {
              const btnUp = makeEl('button');
              btnUp.className = 'btn-reorder-up';
              box._children.push(btnUp);
            }
            el._children.push(box);
          }
          box.insertBefore = (newNode, refNode) => {
            const idx = box._children.indexOf(refNode);
            if (idx >= 0) box._children.splice(idx, 0, newNode);
            else box._children.push(newNode);
            return newNode;
          };
          return box;
        }
        if (sel === '.btn-chorus-favorite') {
          return collectByClass(el, 'btn-chorus-favorite')[0] || null;
        }
        if (sel === '.btn-save-online') {
          return collectByClass(el, 'btn-save-online')[0] || null;
        }
        if (sel === '.btn-quick-add-rep') {
          return collectByClass(el, 'btn-quick-add-rep')[0] || null;
        }
        if (sel === '.btn-reorder-up') {
          return collectByClass(el, 'btn-reorder-up')[0] || null;
        }
        if (sel === '.btn-add-pick, .btn-remove-pick') {
          const existing = collectByClass(el, 'btn-add-pick')[0] || collectByClass(el, 'btn-remove-pick')[0];
          if (existing) return existing;
          if (el.innerHTML.includes('btn-add-pick') || el.innerHTML.includes('btn-remove-pick')) {
            const btn = makeEl('button');
            btn.className = el.innerHTML.includes('btn-remove-pick') ? 'btn-remove-pick' : 'btn-add-pick';
            el._children.push(btn);
            return btn;
          }
          return null;
        }
        if (sel.includes('.online-item-card') && sel.includes('.btn-add-pick')) {
          const onlineCards = collectByClass(el, 'online-item-card');
          for (const card of onlineCards) {
            const btn = collectByClass(card, 'btn-add-pick').find((b) => !b.disabled);
            if (btn) return btn;
          }
          return null;
        }
        if (sel.includes('.btn-remove-pick')) {
          return collectByClass(el, 'btn-remove-pick')[0] || null;
        }
        if (sel.includes('.btn-add-pick')) {
          const existing = collectByClass(el, 'btn-add-pick').find((b) => !sel.includes(':not(:disabled)') || !b.disabled);
          if (existing) return existing;
          if (el.innerHTML.includes('btn-add-pick')) {
            const btn = makeEl('button');
            btn.className = 'btn-add-pick';
            el._children.push(btn);
            return btn;
          }
          return null;
        }
        if (sel.includes('.online-item-card')) return collectByClass(el, 'online-item-card')[0] || null;
        if (sel.includes('.chorus-item-card')) return collectByClass(el, 'chorus-item-card')[0] || null;
        if (sel.includes('btn')) return makeEl('button');
        return null;
      };
      return el;
    };

    const mockResults = [
      { id: 1, title: 'Alabaré a mi Señor', lyrics: 'Alabaré, alabaré a mi Señor' },
      { id: 2, title: 'Como el ciervo brama', lyrics: 'Como el ciervo brama por las aguas' }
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
    let getAllCalls = 0;
    let getCategoriesCalls = 0;
    let lastOnlineQuery = '';
    const projectedPayloads = [];
    const playlistAdds = [];
    const createdChoruses = [];
    const searchOptionsSeen = [];
    const favoriteCalls = [];

    const context = {
      ProjectionToolbarController: class { },
      BackgroundPickerController: class { },
      document: {
        getElementById: () => makeEl(),
        createElement: (t) => makeEl(t),
        createDocumentFragment: () => makeEl('fragment'),
        querySelector: () => null,
        querySelectorAll: () => [],
        activeElement: null
      },
      window: {
        addEventListener() { },
        bibleAPI: {
          choruses: {
            searchSpontaneous: (q, lim, opts) => {
              searchOptionsSeen.push({ q, lim, opts });
              if (searchSpontaneous) return searchSpontaneous(q, lim, opts);
              if (opts?.favoritesOnly) {
                return mockResults.filter((r) => r.is_favorite && (
                  !q || r.title.toLowerCase().includes(q.toLowerCase()) || r.lyrics.toLowerCase().includes(q.toLowerCase())
                ));
              }
              return q === 'way maker' ? [] : mockResults;
            },
            searchOnline: async (q) => {
              onlineCalls += 1;
              lastOnlineQuery = q;
              if (searchOnline) return searchOnline(q, onlineCalls);
              return q === 'way maker' ? mockOnlineResults : [];
            },
            getCategories: async () => {
              getCategoriesCalls += 1;
              return [];
            },
            getAll: async () => {
              getAllCalls += 1;
              return mockResults;
            },
            getFavorites: async () => mockResults.filter((r) => Boolean(r.is_favorite)),
            setFavorite: async (id, fav) => {
              favoriteCalls.push({ id, isFavorite: fav });
              const found = mockResults.find((r) => r.id === id) || createdChoruses.find((r) => r.id === id);
              if (found) found.is_favorite = fav ? 1 : 0;
              return found ? { ...found, slides: [found.lyrics] } : null;
            },
            toggleFavorite: async (id) => {
              const found = mockResults.find((r) => r.id === id) || createdChoruses.find((r) => r.id === id);
              const nextFav = found ? !found.is_favorite : true;
              favoriteCalls.push({ id, isFavorite: nextFav });
              if (found) found.is_favorite = nextFav ? 1 : 0;
              return found ? { ...found, slides: [found.lyrics] } : null;
            },
            getById: async (id) => {
              const found = mockResults.find((r) => r.id === id) || createdChoruses.find((r) => r.id === id);
              return found ? { ...found, slides: [found.lyrics] } : null;
            },
            projectSlide: async (payload) => {
              projectedPayloads.push(payload);
              if (projectSlide) return projectSlide(payload);
            },
            create: async (item) => {
              const created = { id: 900 + createdChoruses.length, is_favorite: item.is_favorite ? 1 : 0, ...item };
              createdChoruses.push(created);
              return created;
            },
            addToPlaylist: async (plId, chId) => {
              playlistAdds.push({ plId, chId });
              return [];
            },
            getPlaylistItems: async () => playlistAdds.map((p, idx) => ({ id: p.chId, position: idx + 1 })),
            getPlaylists: async () => [{ id: 10, name: 'Culto Domingo' }],
            ...(isChristianQuery ? { isChristianQuery } : {}),
            ...(chorusesApiOverrides || {})
          }
        }
      },
      console,
      alert: () => {},
      confirm: () => true,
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
    ctrl.btnAlwaysShowOnline = makeEl('button');
    ctrl.alwaysShowOnline = true;
    ctrl.chorusesList = makeEl('div');
    ctrl.chorusCountHeader = makeEl('span');
    ctrl.detailTitle = makeEl('h3');
    ctrl.detailCategory = makeEl('span');
    ctrl.slidesContainer = makeEl('div');
    ctrl.inputPickChorusSearch = makeEl('input');
    ctrl.btnClearPickChorusSearch = makeEl('button');
    ctrl.pickChorusListContainer = makeEl('div');
    ctrl.pickChorusSubtitle = makeEl('span');
    ctrl.modalPickChorus = makeEl('div');
    ctrl.btnDeletePlaylistFromPick = makeEl('button');
    ctrl.btnRemoveFromActivePlaylist = makeEl('button');
    ctrl.modalAddToPlaylist = makeEl('div');
    ctrl.addToPlaylistChorusTitle = makeEl('div');
    ctrl.selectTargetPlaylist = makeEl('select');
    ctrl.selectCurrentPlaylist = makeEl('select');
    ctrl.currentCategoryFilter = '';
    ctrl.activePlaylistId = 10;
    ctrl.playlistItems = [];
    ctrl.playlists = [{ id: 10, name: 'Culto Domingo' }];
    ctrl.isOnlineSearching = false;
    ctrl.searchRequestSeq = 0;
    ctrl.pickSearchSeq = 0;
    ctrl.searchResultsItems = [];
    ctrl.activeSearchIndex = 0;
    ctrl.selectedSlideIndex = 0;
    ctrl.activeSearchQuery = '';
    ctrl.lastLocalSearchResults = [];
    ctrl.pendingOnlineSearch = null;
    ctrl.completedOnlineQuery = null;
    ctrl.pickDebounceTimer = null;
    ctrl.pendingPickOnlineSearch = null;
    ctrl.pickCompletedOnlineQuery = null;
    ctrl.pickLastQuery = null;
    ctrl.pickLastLocalList = [];
    ctrl.categoryTabsContainer = makeEl('div');
    ctrl.favoritesCountPill = makeEl('span');
    ctrl.btnToggleFavoriteCurrent = makeEl('button');
    ctrl.labelFavoriteCurrent = makeEl('span');
    ctrl.favoriteChoruses = [];
    ctrl.favoritesLoaded = false;
    ctrl.chorusesLoaded = false;
    ctrl.renderListSeq = 0;
    ctrl.renderRafId = null;
    ctrl.editingChorusCategoryId = 1;
    ctrl.loadChoruses = async () => {
      reloadCalls += 1;
      ctrl.renderChorusesList(mockResults);
    };

    return {
      ChorusesController,
      ctrl,
      makeEl,
      mockResults,
      mockOnlineResults,
      getStats: () => ({
        reloadCalls,
        onlineCalls,
        getAllCalls,
        getCategoriesCalls,
        lastOnlineQuery,
        projectedPayloads,
        playlistAdds,
        createdChoruses,
        searchOptionsSeen,
        favoriteCalls
      })
    };
  };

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

    const { ctrl, makeEl, mockResults, getStats } = createMockChorusesController();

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
    assert.ok(getStats().reloadCalls >= 1, 'Debe restaurar la biblioteca al limpiar búsqueda');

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
    const reqId = ++ctrl.searchRequestSeq;
    await ctrl.executeChorusSearch('way maker', reqId, { immediateOnline: true });
    assert.equal(getStats().onlineCalls, 1, 'Debe consultar Internet automáticamente');
    assert.equal(getStats().lastOnlineQuery, 'way maker');
    assert.equal(ctrl.searchResultsItems.length, 1);
    assert.equal(ctrl.searchResultsItems[0].isOnline, true);
    assert.equal(ctrl.currentChorus.isOnline, true);
    assert.equal(ctrl.currentChorus.title, 'Way Maker (Sinach)');
  });

  await t.test('ChorusesController al pulsar Enter ejecuta o espera búsqueda en Internet, conserva resultados y añade en modal', async () => {
    // 1. Primer Enter sin resultados previos carga Internet sin borrar la lista; segundo Enter proyecta sin limpiar resultados web
    const first = createMockChorusesController();
    first.ctrl.searchInput.value = 'way maker';
    first.ctrl.quickBuffer = 'way maker';

    await first.ctrl.handleSearchEnterAction('way maker', { fromHud: false });
    assert.equal(first.getStats().onlineCalls, 1, 'Enter debe disparar búsqueda online inmediata');
    assert.equal(first.ctrl.searchResultsItems.length, 1);
    assert.equal(first.ctrl.searchResultsItems[0].isOnline, true);
    assert.equal(first.ctrl.currentChorus.title, 'Way Maker (Sinach)');
    assert.equal(first.getStats().reloadCalls, 0, 'Primer Enter NO debe borrar los resultados encontrados en Internet');
    assert.equal(first.getStats().projectedPayloads.length, 0, 'Primer Enter abre vista previa para elegir versión en Internet');

    await first.ctrl.handleSearchEnterAction('way maker', { fromHud: false });
    assert.equal(first.getStats().onlineCalls, 1, 'Segundo Enter no debe repetir consulta online ya completada');
    assert.equal(first.getStats().projectedPayloads.length, 1, 'Segundo Enter debe proyectar el canto seleccionado');
    assert.equal(first.getStats().reloadCalls, 0, 'Debe conservar la lista de resultados web tras proyectar');

    // 2. Coincidencia difusa parcial local (sin todas las palabras) NO debe ocultar Internet al pulsar Enter
    let resolveInFlight;
    const fuzzyCtrl = createMockChorusesController({
      searchSpontaneous: async () => [{ id: 616, title: 'Eres mi bendición', lyrics: 'Bendición en mi vida' }],
      searchOnline: () => new Promise((resolve) => {
        resolveInFlight = () => resolve([
          {
            title: 'Hermoso Eres',
            artist: 'Marcos Witt',
            lyrics: 'En mi corazón hay una canción',
            slides: ['En mi corazón hay una canción'],
            match_snippet: 'En mi corazón',
            isOnline: true
          }
        ]);
      })
    });

    await fuzzyCtrl.ctrl.executeChorusSearch('hermoso eres', ++fuzzyCtrl.ctrl.searchRequestSeq, { immediateOnline: false });
    assert.equal(fuzzyCtrl.ctrl.searchResultsItems.length, 1, 'Inicialmente solo hay coincidencia parcial local');
    // Simular que la búsqueda en línea ya arrancó y está en vuelo cuando el usuario pulsa Enter
    const pendingPromise = fuzzyCtrl.ctrl.fetchAndAppendOnlineResults('hermoso eres', fuzzyCtrl.ctrl.searchRequestSeq, fuzzyCtrl.ctrl.lastLocalSearchResults, false, { prioritizeOnline: true });
    const enterPromise = fuzzyCtrl.ctrl.handleSearchEnterAction('hermoso eres', { fromHud: false });
    resolveInFlight();
    await Promise.all([pendingPromise, enterPromise]);
    assert.equal(fuzzyCtrl.getStats().onlineCalls, 1, 'Debe esperar la consulta online en vuelo sin duplicar');
    assert.equal(fuzzyCtrl.ctrl.searchResultsItems.length, 2);
    assert.equal(fuzzyCtrl.ctrl.searchResultsItems[0].isOnline, true, 'El resultado exacto de Internet debe colocarse arriba cuando solo hay coincidencias locales difusas');
    assert.equal(fuzzyCtrl.ctrl.activeSearchIndex, 0, 'Debe priorizar y enfocar el resultado exacto de Internet al inicio sobre el parcial difuso');
    assert.equal(fuzzyCtrl.ctrl.currentChorus.title, 'Hermoso Eres (Marcos Witt)');

    // 3. Coincidencia local fuerte (todas las palabras) + Enter debe proyectar al instante sin bloquearse en red
    const localCtrl = createMockChorusesController();
    await localCtrl.ctrl.handleSearchEnterAction('alabare', { fromHud: false });
    assert.equal(localCtrl.getStats().onlineCalls, 0, 'Coincidencia local sólida no debe bloquear Enter esperando Internet');
    assert.equal(localCtrl.getStats().projectedPayloads.length, 1);
    assert.equal(localCtrl.getStats().projectedPayloads[0].title, 'Alabaré a mi Señor');
    assert.equal(localCtrl.getStats().reloadCalls, 1, 'Coincidencia local proyectada limpia búsqueda rápida');

    // 4. Modal Repertorio (Añadir Cantos): primer Enter carga resultados web pendientes; segundo Enter guarda y añade
    const modalCtrl = createMockChorusesController();
    modalCtrl.ctrl.inputPickChorusSearch.value = 'way maker';
    await modalCtrl.ctrl.handlePickModalEnterAction();
    assert.equal(modalCtrl.getStats().onlineCalls, 1, 'Enter en modal sin coincidencias locales debe cargar Internet inmediatamente');
    assert.ok(modalCtrl.ctrl.pickChorusListContainer.querySelector('.online-item-card'), 'Debe mostrar tarjetas online en el modal');
    assert.equal(modalCtrl.getStats().playlistAdds.length, 0, 'Primer Enter muestra las opciones web antes de guardar');

    await modalCtrl.ctrl.handlePickModalEnterAction();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(modalCtrl.getStats().createdChoruses.length, 1, 'Segundo Enter debe guardar el canto web en la biblioteca');
    assert.equal(modalCtrl.getStats().playlistAdds.length, 1, 'Segundo Enter debe añadir el canto al repertorio');
  });

  await t.test('ChorusesController organiza secciones en Coros, Favoritos y Repertorio y optimiza caché/renderizado', async () => {
    const htmlSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/choruses/choruses.html'), 'utf8');
    assert.equal(htmlSource.includes('editChorusCategorySelect'), false, 'Modal de coros no debe mostrar selector de categoría/secciones');
    assert.match(htmlSource, /id="tabCatAll"[\s\S]*?>[\s\S]*?<span>Coros<\/span>/);
    assert.match(htmlSource, /id="tabCatFavorites"[\s\S]*?>[\s\S]*?<span>Favoritos<\/span>/);
    assert.match(htmlSource, /id="tabCatPlaylists"[\s\S]*?>[\s\S]*?<span>Repertorio<\/span>/);
    assert.match(htmlSource, /id="btnToggleFavoriteCurrentChorus"/);

    const opt = createMockChorusesController();
    opt.ctrl.loadCategories();
    const tabs = opt.ctrl.categoryTabsContainer.querySelectorAll('.category-tab-btn');
    assert.equal(tabs.length, 3, 'Deben existir las 3 pestañas: Coros, Favoritos y Repertorio');
    assert.equal(tabs[0].dataset.cat, '');
    assert.equal(tabs[1].dataset.cat, 'favorites');
    assert.equal(tabs[2].dataset.cat, 'playlist');
    assert.equal(opt.getStats().getCategoriesCalls, 0, 'No debe consultar categorías por IPC al iniciar');

    // Caché en memoria en loadChoruses() para no reconsultar SQLite entre cambios de vista
    opt.ctrl.loadChoruses = opt.ChorusesController.prototype.loadChoruses.bind(opt.ctrl);
    await opt.ctrl.loadChoruses(null);
    await opt.ctrl.loadChoruses(null);
    assert.equal(opt.getStats().getAllCalls, 1, 'Debe reutilizar la caché local tras cargar coros');
    await opt.ctrl.loadChoruses(null, { forceRefresh: true });
    assert.equal(opt.getStats().getAllCalls, 2, 'forceRefresh debe refrescar desde SQLite cuando hay cambios');

    // Tarjetas ligeras sin etiqueta de sección redundante y carga correcta con DocumentFragment
    const renderedCards = opt.ctrl.chorusesList.querySelectorAll('.chorus-item-card');
    assert.equal(renderedCards.length, 2);
    assert.equal(renderedCards[0].innerHTML.includes('chorus-card-tag'), false, 'No debe renderizar etiquetas de categoría en cada tarjeta');
  });

  await t.test('ChorusesController guarda automáticamente un canto de Internet antes de añadirlo al repertorio', async () => {
    // 1. Con repertorio activo seleccionado (1 clic en + Repertorio)
    const directRep = createMockChorusesController();
    await directRep.ctrl.executeChorusSearch('way maker', ++directRep.ctrl.searchRequestSeq, { immediateOnline: true });
    assert.equal(directRep.ctrl.currentChorus.id, null);

    await directRep.ctrl.openAddToPlaylistModal();
    assert.equal(directRep.getStats().createdChoruses.length, 1, 'Debe guardar primero el canto web en la biblioteca');
    assert.equal(directRep.getStats().playlistAdds.length, 1, 'Debe añadir el canto recién guardado al repertorio');
    assert.equal(directRep.getStats().playlistAdds[0].plId, 10);
    assert.equal(directRep.getStats().playlistAdds[0].chId, 900);
    assert.equal(directRep.ctrl.currentChorus.id, 900, 'currentChorus debe actualizarse con el ID persistido');

    // Al volver a pulsar + Repertorio no debe duplicar create()
    await directRep.ctrl.openAddToPlaylistModal();
    assert.equal(directRep.getStats().createdChoruses.length, 1, 'No debe duplicar el canto si ya quedó guardado');

    // 2. Sin activePlaylistId (confirmando desde el modal selector de repertorio)
    const modalRep = createMockChorusesController();
    modalRep.ctrl.activePlaylistId = null;
    await modalRep.ctrl.executeChorusSearch('way maker', ++modalRep.ctrl.searchRequestSeq, { immediateOnline: true });
    modalRep.ctrl.selectTargetPlaylist.value = '10';
    await modalRep.ctrl.confirmAddToPlaylist();
    assert.equal(modalRep.getStats().createdChoruses.length, 1);
    assert.equal(modalRep.getStats().playlistAdds.length, 1);
    assert.equal(modalRep.getStats().playlistAdds[0].chId, 900);

    // 3. Flujo real conectado a SQLite (DatabaseManager + ChorusesRepository):
    //    - Crea automáticamente el repertorio del día cuando no hay ninguno creado
    //    - Reutiliza el canto si ya existía con igual título (sin choque UNIQUE idx_choruses_title_unique)
    //    - Tolera category_id inexistente por FK
    const realFlow = createMockChorusesController({
      chorusesApiOverrides: {
        getAll: async (catId) => repo.getAll(catId || null),
        getById: async (id) => repo.getById(id),
        searchSpontaneous: async (q, lim) => repo.searchSpontaneous(q, lim),
        create: async (data) => repo.create(data),
        getPlaylists: async () => repo.getPlaylists(),
        createPlaylist: async (p) => repo.createPlaylist(p.name || p, p.serviceDate || null),
        getPlaylistItems: async (id) => repo.getPlaylistItems(id),
        addToPlaylist: async (plId, chId) => repo.addChorusToPlaylist(plId, chId)
      }
    });
    realFlow.ctrl.playlists = [];
    realFlow.ctrl.activePlaylistId = null;
    await realFlow.ctrl.executeChorusSearch('way maker', ++realFlow.ctrl.searchRequestSeq, { immediateOnline: true });
    await realFlow.ctrl.openAddToPlaylistModal();

    const realPlaylists = repo.getPlaylists();
    assert.equal(realPlaylists.length, 1, 'Debe crear automáticamente el repertorio del día si no existía ninguno');
    const itemsFirst = repo.getPlaylistItems(realPlaylists[0].id);
    assert.equal(itemsFirst.length, 1);
    assert.equal(itemsFirst[0].title, 'Way Maker (Sinach)');

    // Simular segunda búsqueda web del mismo canto con distinta capitalización + segundo repertorio
    const secondPl = repo.createPlaylist('Culto Especial', '2026-12-12');
    realFlow.ctrl.activePlaylistId = secondPl.id;
    realFlow.ctrl.selectOnlineChorus({
      title: 'way maker',
      artist: 'SINACH',
      lyrics: 'You are here',
      slides: ['You are here'],
      isOnline: true
    });
    // Pasar categoría inexistente no debe romper FK en create()
    const createdFkSafe = repo.create({
      title: 'Canto Prueba FK Segura',
      lyrics: 'Letra segura',
      category_id: 999999
    });
    assert.ok(createdFkSafe.id > 0);
    repo.delete(createdFkSafe.id);

    await realFlow.ctrl.openAddToPlaylistModal();
    const itemsSecond = repo.getPlaylistItems(secondPl.id);
    assert.equal(itemsSecond.length, 1);
    assert.equal(itemsSecond[0].id, itemsFirst[0].id, 'Debe reutilizar el ID existente en SQLite sin UNIQUE constraint error');

    repo.deletePlaylist(realPlaylists[0].id);
    repo.deletePlaylist(secondPl.id);
    repo.delete(itemsFirst[0].id);
  });

  await t.test('ChorusesController permite quitar un coro individual del repertorio y eliminar el repertorio completo', async () => {
    const htmlSource = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/choruses/choruses.html'), 'utf8');
    assert.match(htmlSource, /id="btnDeleteCurrentPlaylist"/);
    assert.match(htmlSource, /id="btnRemoveFromActivePlaylist"/);
    assert.match(htmlSource, /id="btnDeletePlaylistFromPick"/);

    let removedCount = 0;
    const realPick = createMockChorusesController({
      chorusesApiOverrides: {
        getAll: async (catId) => repo.getAll(catId || null),
        getById: async (id) => repo.getById(id),
        searchSpontaneous: async (q, lim) => repo.searchSpontaneous(q, lim),
        create: async (data) => repo.create(data),
        getPlaylists: async () => repo.getPlaylists(),
        createPlaylist: async (p) => repo.createPlaylist(p.name || p, p.serviceDate || null),
        getPlaylistItems: async (id) => repo.getPlaylistItems(id),
        addToPlaylist: async (plId, chId) => repo.addChorusToPlaylist(plId, chId),
        removeFromPlaylist: async (plId, chId) => {
          removedCount += 1;
          return repo.removeChorusFromPlaylist(plId, chId);
        },
        deletePlaylist: async (plId) => repo.deletePlaylist(plId)
      }
    });

    const pl = repo.createPlaylist('Culto Prueba Quitar y Borrar', '2026-12-13');
    realPick.ctrl.activePlaylistId = pl.id;
    realPick.ctrl.playlists = repo.getPlaylists();
    realPick.ctrl.currentCategoryFilter = 'playlist';
    realPick.ctrl.modalPickChorus.style.display = 'flex';

    // 1. Dentro de #pickChorusModal: agregar "Way Maker" y quitarlo con el mismo botón sin borrar el canto de la biblioteca
    await realPick.ctrl.searchAndRenderPickChoruses('way maker', ++realPick.ctrl.pickSearchSeq, { immediateOnline: true });
    const addBtn = realPick.ctrl.pickChorusListContainer.querySelector('.online-item-card .btn-add-pick');
    assert.ok(addBtn, 'Debe renderizar botón + Añadir y Guardar en modal');
    addBtn.click();
    await new Promise((r) => setTimeout(r, 25));

    assert.equal(repo.getPlaylistItems(pl.id).length, 1, 'Debe haber añadido 1 canto al repertorio');
    const savedId = repo.getPlaylistItems(pl.id)[0].id;

    const removeBtnInPick = realPick.ctrl.pickChorusListContainer.querySelector('.btn-remove-pick');
    assert.ok(removeBtnInPick, 'Una vez añadido en el modal, debe cambiar a botón reversible Quitar');
    removeBtnInPick.click();
    await new Promise((r) => setTimeout(r, 25));

    assert.equal(removedCount, 1);
    assert.equal(repo.getPlaylistItems(pl.id).length, 0, 'Debe quitar ese coro específico del repertorio');
    assert.ok(repo.getById(savedId), 'Quitar del repertorio debe conservar el coro guardado en la biblioteca general');

    // 2. Quitar desde el botón de acción de detalle (removeChorusFromActivePlaylist)
    repo.addChorusToPlaylist(pl.id, 1);
    repo.addChorusToPlaylist(pl.id, savedId);
    await realPick.ctrl.loadPlaylistItems(pl.id);
    assert.equal(realPick.ctrl.currentChorus.id, 1);
    await realPick.ctrl.removeChorusFromActivePlaylist(1, 'Alabaré a mi Señor');
    const afterSingleRemove = repo.getPlaylistItems(pl.id);
    assert.equal(afterSingleRemove.length, 1);
    assert.equal(afterSingleRemove[0].id, savedId, 'Solo debe haberse quitado el coro seleccionado');

    // 3. Eliminar el repertorio completo desde el modal (deleteCurrentPlaylist({ closePickModal: true }))
    realPick.ctrl.playlists = repo.getPlaylists();
    realPick.ctrl.activePlaylistId = pl.id;
    await realPick.ctrl.deleteCurrentPlaylist({ closePickModal: true });
    assert.equal(realPick.ctrl.modalPickChorus.style.display, 'none', 'Debe cerrar el modal al borrar el repertorio completo');
    assert.ok(!repo.getPlaylists().some((p) => p.id === pl.id), 'El repertorio completo debe quedar eliminado');
    assert.ok(repo.getById(savedId), 'Los coros deben seguir intactos en la biblioteca tras borrar el repertorio');

    repo.delete(savedId);
  });

  await t.test('ChorusesRepository y ChorusesController gestionan Coros Favoritos con corazón ♥ y búsqueda filtrada dentro de Favoritos', async () => {
    const ipcSource = fs.readFileSync(path.join(__dirname, '../../src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preloadSource = fs.readFileSync(path.join(__dirname, '../../src/preload/preload.js'), 'utf8');
    assert.ok(ipcSource.includes("'choruses:get-favorites'") && ipcSource.includes("'choruses:toggle-favorite'"));
    assert.ok(preloadSource.includes('getFavorites:') && preloadSource.includes('toggleFavorite:'));

    // 1. Nivel SQLite/Repository: marcar, alternar, buscar solo en Favoritos (FTS5 + LIKE + fonética) y crear directo como favorito
    const customFav = repo.create({
      title: 'Sublime Gracia Eterna',
      lyrics: 'Sublime gracia del Señor que a un pecador salvó',
      category_id: 2,
      is_favorite: 1
    });
    const nonFav = repo.create({
      title: 'Sublime Poder Celestial',
      lyrics: 'Gracia infinita en el altar',
      category_id: 1
    });

    try {
      assert.equal(customFav.is_favorite, 1);
      assert.equal(nonFav.is_favorite, 0);

      // Marcar coro 1 ("Alabaré a mi Señor") con toggleFavorite
      const toggledOn = repo.toggleFavorite(1);
      assert.equal(toggledOn.is_favorite, 1);

      const allFavs = repo.getFavorites();
      assert.ok(allFavs.some((c) => c.id === 1), 'Coro 1 debe aparecer en getFavorites()');
      assert.ok(allFavs.some((c) => c.id === customFav.id), 'Coro creado como favorito debe aparecer en getFavorites()');
      assert.equal(allFavs.some((c) => c.id === nonFav.id), false, 'Coro sin marcar no debe entrar en getFavorites()');

      // Búsqueda dentro de Favoritos: "sublime" solo retorna customFav y excluye nonFav
      const favSearchExact = repo.searchSpontaneous('sublime', 20, { favoritesOnly: true });
      assert.ok(favSearchExact.some((c) => c.id === customFav.id));
      assert.equal(favSearchExact.some((c) => c.id === nonFav.id), false, 'favoritesOnly no debe filtrar coros no favoritos');

      // Búsqueda fonética/tipográfica dentro de Favoritos: "suvlyme etrna" -> customFav
      const favSearchFuzzy = repo.searchSpontaneous('suvlyme etrna', 20, { favoritesOnly: true });
      assert.ok(favSearchFuzzy.some((c) => c.id === customFav.id), 'Debe tolerar errores tipográficos buscando dentro de Favoritos');
      assert.equal(favSearchFuzzy.some((c) => c.id === nonFav.id), false);

      // Quitar de favoritos conserva el coro intacto en la biblioteca
      const toggledOff = repo.toggleFavorite(1);
      assert.equal(toggledOff.is_favorite, 0);
      assert.ok(repo.getById(1), 'Quitar de favoritos no debe borrar el coro de la biblioteca');
    } finally {
      repo.setFavorite(1, false);
      repo.delete(customFav.id);
      repo.delete(nonFav.id);
    }

    // 2. Nivel UI/Controller: corazón en tarjetas locales/web, guardado automático desde Internet y sección Favoritos buscable
    const favCtrl = createMockChorusesController({
      chorusesApiOverrides: {
        getAll: async () => repo.getAll(null),
        getById: async (id) => repo.getById(id),
        getFavorites: async () => repo.getFavorites(),
        setFavorite: async (id, fav) => repo.setFavorite(id, fav),
        toggleFavorite: async (id) => repo.toggleFavorite(id),
        searchSpontaneous: async (q, lim, opts) => repo.searchSpontaneous(q, lim, opts),
        create: async (data) => repo.create(data)
      }
    });
    const realFavsLoad = favCtrl.ChorusesController.prototype.loadFavoriteChoruses.bind(favCtrl.ctrl);
    const realSwitchTab = favCtrl.ChorusesController.prototype.switchChorusCategoryTab.bind(favCtrl.ctrl);
    favCtrl.ctrl.loadChoruses = favCtrl.ChorusesController.prototype.loadChoruses.bind(favCtrl.ctrl);
    favCtrl.ctrl.loadFavoriteChoruses = realFavsLoad;
    favCtrl.ctrl.switchChorusCategoryTab = realSwitchTab;
    favCtrl.ctrl.loadCategories();

    // Buscar "way maker" -> corazón en tarjeta web la guarda directamente en SQLite como favorito
    await favCtrl.ctrl.executeChorusSearch('way maker', ++favCtrl.ctrl.searchRequestSeq, { immediateOnline: true });
    const onlineCard = favCtrl.ctrl.chorusesList.querySelector('.online-item-card');
    const onlineHeartBtn = onlineCard?.querySelector('.btn-chorus-favorite');
    assert.ok(onlineHeartBtn, 'La tarjeta de búsqueda en Internet debe incluir botón de corazón');

    await onlineHeartBtn.click();
    await new Promise((r) => setTimeout(r, 20));

    const persistedOnline = repo.getAll().find((c) => c.title === 'Way Maker (Sinach)');
    assert.ok(persistedOnline, 'Pulsar corazón sobre resultado web debe guardarlo en SQLite');
    assert.equal(persistedOnline.is_favorite, 1, 'Resultado web guardado por corazón debe quedar marcado como favorito');
    assert.equal(onlineHeartBtn.classList.contains('is-favorite'), true);

    try {
      // Marcar también el coro local #1 ("Alabaré a mi Señor") con botón de corazón de tarjeta local
      await favCtrl.ctrl.switchChorusCategoryTab('');
      const localCards = favCtrl.ctrl.chorusesList.querySelectorAll('.chorus-item-card');
      const card1 = localCards.find((el) => Number(el.dataset.id) === 1);
      const localHeart1 = card1?.querySelector('.btn-chorus-favorite');
      assert.ok(localHeart1, 'Tarjeta local debe incluir botón corazón');
      await localHeart1.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(repo.getById(1).is_favorite, 1);

      // Entrar a la sección "Favoritos"
      await favCtrl.ctrl.switchChorusCategoryTab('favorites');
      const favCardsAll = favCtrl.ctrl.chorusesList.querySelectorAll('.chorus-item-card');
      assert.equal(favCardsAll.length, 2, 'La sección Favoritos debe mostrar únicamente los 2 coros guardados');

      // Buscar dentro de la sección Favoritos: "sinach" encuentra Way Maker sin consultar Internet
      const onlineCallsBeforeFavSearch = favCtrl.getStats().onlineCalls;
      await favCtrl.ctrl.executeChorusSearch('sinach', ++favCtrl.ctrl.searchRequestSeq, { immediateOnline: true });
      assert.equal(favCtrl.getStats().onlineCalls, onlineCallsBeforeFavSearch, 'Buscar dentro de Favoritos NO debe consultar Internet');
      const favFilteredCards = favCtrl.ctrl.chorusesList.querySelectorAll('.chorus-item-card');
      assert.equal(favFilteredCards.length, 1);
      assert.equal(Number(favFilteredCards[0].dataset.id), persistedOnline.id);

      // Al limpiar búsqueda (Esc / Supr) estando en Favoritos, permanece en Favoritos mostrando los 2
      await favCtrl.ctrl.resetChorusSearchView({ preserveSelection: true });
      assert.equal(favCtrl.ctrl.currentCategoryFilter, 'favorites');
      assert.equal(favCtrl.ctrl.chorusesList.querySelectorAll('.chorus-item-card').length, 2);

      // Quitar un favorito estando dentro de Favoritos lo retira de esa vista pero conserva el coro en la biblioteca
      const heartInFav = favCtrl.ctrl.chorusesList.querySelector('.btn-chorus-favorite');
      await heartInFav.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(favCtrl.ctrl.chorusesList.querySelectorAll('.chorus-item-card').length, 1);
      assert.ok(repo.getById(1), 'Quitar de Favoritos debe mantener el coro disponible en Coros');
    } finally {
      repo.setFavorite(1, false);
      if (persistedOnline?.id) repo.delete(persistedOnline.id);
    }
  });

  await t.test('ChorusesRepository.searchOnline corrige faltas ortográficas, busca fragmentos en paralelo y cachea resultados', async () => {
    // 1. Corrección fonética instantánea en español (< 2ms offline)
    const typo1 = repo.suggestCorrectedOnlineQuery('ermoso erres');
    assert.equal(typo1.changed, true);
    assert.equal(typo1.corrected, 'hermoso eres');

    const typo2 = repo.suggestCorrectedOnlineQuery('alavansa corason');
    assert.equal(typo2.changed, true);
    assert.equal(typo2.corrected, 'alabanza corazon');

    // 2. Búsqueda paralela con mock de fetch: título con falta de ortografía + fragmento sin título + caché
    const originalFetch = globalThis.fetch;
    const requestedUrls = [];
    const makeJsonRes = (data) => ({
      ok: true,
      json: async () => data,
      text: async () => JSON.stringify(data)
    });

    globalThis.fetch = async (url) => {
      const s = String(url);
      requestedUrls.push(s);

      if (s.includes('lrclib.net/api/search?q=')) {
        if (s.includes(encodeURIComponent('hermoso eres'))) {
          return makeJsonRes([
            {
              trackName: 'Hermoso Eres',
              artistName: 'Marcos Witt',
              albumName: 'Adoremos',
              plainLyrics: 'Hermoso eres, mi Señor\nEn mi corazón hay una canción\nPara mi Rey y mi Señor'
            }
          ]);
        }
        return makeJsonRes([]);
      }

      if (s.includes('genius.com/api/search/multi')) {
        if (s.includes(encodeURIComponent('algo esta cayendo')) || s.includes('demuestra%20mi%20pasion')) {
          return makeJsonRes({
            response: {
              sections: [
                {
                  type: 'lyric',
                  hits: [
                    {
                      result: {
                        title: 'Algo Está Cayendo Aquí (En Vivo)',
                        primary_artist: { name: 'José Luis Reyes' },
                        path: ''
                      }
                    }
                  ]
                }
              ]
            }
          });
        }
        return makeJsonRes({ response: { sections: [] } });
      }

      if (s.includes('itunes.apple.com/search')) {
        return makeJsonRes({ results: [] });
      }

      if (s.includes('lrclib.net/api/search?track_name=') && s.includes(encodeURIComponent('Algo Está Cayendo Aquí'))) {
        // Verifica que limpió el ruido "(En Vivo)" antes de consultar LRCLIB
        assert.equal(s.includes('En%20Vivo'), false, 'Debe limpiar sufijos (En Vivo) al hidratar letras');
        return makeJsonRes([
          {
            trackName: 'Algo Está Cayendo Aquí (En Vivo)',
            artistName: 'José Luis Reyes',
            plainLyrics: 'Algo está cayendo aquí\nQue demuestra mi pasión\nMis manos levantaré'
          }
        ]);
      }

      return { ok: false, json: async () => null, text: async () => '' };
    };

    try {
      // A) Consulta con faltas de ortografía ("ermoso erres") encuentra "Hermoso Eres" y resalta coincidencia
      const resTypo = await repo.searchOnline('ermoso erres');
      assert.ok(resTypo.length >= 1, 'Debe hallar resultado web pese a errores ortográficos ("ermoso erres")');
      assert.equal(resTypo[0].title, 'Hermoso Eres');
      assert.ok(resTypo[0].match_snippet.includes('<mark class="search-match">'), 'Debe resaltar fragmento coincidente');

      // B) Repetición de misma consulta retorna instantáneo desde caché RAM sin nuevas llamadas HTTP
      const countAfterFirst = requestedUrls.length;
      const resCached = await repo.searchOnline('ermoso erres');
      assert.equal(requestedUrls.length, countAfterFirst, 'Consulta repetida debe salir de caché sin llamadas HTTP');
      assert.equal(resCached[0].title, 'Hermoso Eres');

      // C) Búsqueda únicamente por fragmento de la letra sin saber el título
      const resFragment = await repo.searchOnline('demuestra mi pasion');
      assert.ok(resFragment.some((r) => r.title.includes('Algo Está Cayendo Aquí')), 'Debe resolver el título real a partir del fragmento en Genius');
      assert.ok(resFragment[0].match_snippet.includes('<mark class="search-match">'), 'Debe saltar y resaltar el fragmento en el snippet');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('ChorusesController mantiene sugerencias web visibles sin parpadear mientras el usuario sigue escribiendo', async () => {
    // 1. Caso sin resultados locales (búsqueda web pura)
    const liveNoLocal = createMockChorusesController({
      searchSpontaneous: async () => [],
      searchOnline: async (q) => ([
        {
          title: q === 'way maker' ? 'Way Maker Exact' : 'Way Maker Draft',
          artist: 'Sinach',
          lyrics: 'Aquí estás te vemos mover',
          slides: ['Aquí estás te vemos mover'],
          match_snippet: 'Aquí estás',
          isOnline: true
        }
      ])
    });

    await liveNoLocal.ctrl.executeChorusSearch('way mak', ++liveNoLocal.ctrl.searchRequestSeq, { immediateOnline: true });
    assert.equal(liveNoLocal.ctrl.chorusesList.querySelectorAll('.online-item-card').length, 1);

    await liveNoLocal.ctrl.executeChorusSearch('way make', ++liveNoLocal.ctrl.searchRequestSeq, { immediateOnline: false });
    assert.equal(liveNoLocal.ctrl.chorusesList.querySelectorAll('.online-item-card').length, 1, 'Debe conservar tarjeta web previa sin pantalla en blanco');
    assert.ok(liveNoLocal.ctrl.chorusesList.querySelectorAll('.online-loading-status').length >= 1, 'Debe mostrar barra discreta de actualización');

    // 2. Caso mixto con coincidencias parciales locales + resultados web previos mientras sigue tecleando
    const liveMixed = createMockChorusesController({
      searchOnline: async () => ([
        {
          title: 'Way Maker Mix',
          artist: 'Sinach',
          lyrics: 'Aquí estás',
          slides: ['Aquí estás'],
          match_snippet: 'Aquí estás',
          isOnline: true
        }
      ])
    });

    await liveMixed.ctrl.executeChorusSearch('algo esta', ++liveMixed.ctrl.searchRequestSeq, { immediateOnline: true });
    assert.equal(liveMixed.ctrl.chorusesList.querySelectorAll('.online-item-card').length, 1);
    await liveMixed.ctrl.executeChorusSearch('algo esta c', ++liveMixed.ctrl.searchRequestSeq, { immediateOnline: false });
    assert.equal(liveMixed.ctrl.chorusesList.querySelectorAll('.online-item-card').length, 1, 'Debe preservar opciones web debajo al actualizar coincidencias locales');
  });

  await t.test('ChorusesRepository.searchOnline filtra estrictamente a música cristiana (0 peticiones HTTP si no es cristiano y sin resultados seculares)', async () => {
    const {
      analyzeChristianQuery,
      isVerifiedChristianSong
    } = require('../../src/main/services/christian-music-filter');

    // 1. Consultas seculares / no cristianas deben bloquearse antes de tocar la red
    for (const badQ of [
      'bad bunny', 'shakira', 'maluma', 'peso pluma', 'karol g',
      'reggaeton', 'cumbia', 'despacito', 'metallica', 'receta de tacos',
      'partido de futbol', 'toyota corolla'
    ]) {
      const check = repo.isChristianQuery(badQ);
      assert.equal(check.allowed, false, `La consulta no cristiana "${badQ}" debe bloquearse`);
    }

    // 2. Cobertura amplia en el término cristiano (coritos, himnos, ministerios, géneros cristianos, fragmentos)
    for (const goodQ of [
      'dios de lo imposible', 'miel san marcos', 'ron kenoly', 'hillsong worship',
      'himno santo', 'coritos pentecostales', 'cumbia cristiana', 'rap cristiano',
      'ermoso erres', 'demuestra mi pasion', 'way maker', 'tu fidelidad es grande'
    ]) {
      const check = repo.isChristianQuery(goodQ);
      assert.equal(check.allowed, true, `La consulta cristiana "${goodQ}" debe permitirse (${check.reason})`);
    }

    assert.equal(analyzeChristianQuery('solo amigos').allowed, false, 'Frase ambigua no cristiana debe quedar bloqueada');

    // 3. Mock de fetch: verifica 0 HTTP calls para consultas no cristianas y descarte de homónimos seculares
    const originalFetch = globalThis.fetch;
    const requestedUrls = [];
    const makeJsonRes = (data) => ({
      ok: true,
      json: async () => data,
      text: async () => JSON.stringify(data)
    });

    globalThis.fetch = async (url) => {
      const s = String(url);
      requestedUrls.push(s);

      if (s.includes('lrclib.net/api/search?q=')) {
        return makeJsonRes([
          {
            trackName: 'Fuego',
            artistName: 'Eleni Foureira',
            plainLyrics: 'Yeah ah, fuego en la discoteca, baila conmigo tequila toda la noche'
          },
          {
            trackName: 'Fuego de Dios',
            artistName: 'Miel San Marcos',
            albumName: 'Avivamiento',
            plainLyrics: 'Fuego de Dios desciende hoy en este lugar\nEspíritu Santo llena mi corazón'
          }
        ]);
      }

      if (s.includes('itunes.apple.com/search')) {
        return makeJsonRes({
          results: [
            { trackName: 'Fuego', artistName: 'Pitbull' },
            { trackName: 'Fuego En El Altar', artistName: 'Barak' }
          ]
        });
      }

      if (s.includes('lrclib.net/api/search?track_name=') && s.includes(encodeURIComponent('Fuego En El Altar'))) {
        return makeJsonRes([
          {
            trackName: 'Fuego En El Altar',
            artistName: 'Barak',
            plainLyrics: 'Hay fuego en el altar de Dios\nAdoramos tu santo nombre Jesús'
          }
        ]);
      }

      if (s.includes('genius.com/api/search/multi')) {
        return makeJsonRes({ response: { sections: [] } });
      }

      return { ok: false, json: async () => null, text: async () => '' };
    };

    try {
      // A) Consulta secular -> exactamente 0 llamadas HTTP
      const callsBeforeSecular = requestedUrls.length;
      const blockedRes = await repo.searchOnline('bad bunny');
      assert.deepEqual(blockedRes, []);
      assert.equal(requestedUrls.length, callsBeforeSecular, 'No debe hacer NINGUNA consulta HTTP si no es cristiano');

      const blockedGeneric = await repo.searchOnline('receta de tacos');
      assert.deepEqual(blockedGeneric, []);
      assert.equal(requestedUrls.length, callsBeforeSecular, 'Consultas ajenas a lo cristiano no deben tocar Internet');

      // B) Término amplio cristiano ("fuego") -> descarta canción secular de discoteca y retorna únicamente cantos cristianos
      const fuegoRes = await repo.searchOnline('fuego');
      assert.ok(fuegoRes.length >= 2, 'Debe encontrar resultados cristianos amplios para "fuego"');
      assert.equal(fuegoRes.some((r) => /foureira|pitbull/i.test(r.artist)), false, 'Debe filtrar todo artista secular');
      assert.ok(fuegoRes.some((r) => r.title.includes('Fuego de Dios')));
      assert.ok(fuegoRes.some((r) => r.title.includes('Fuego En El Altar')));
      assert.equal(isVerifiedChristianSong({
        title: 'Corazón',
        artist: 'Maluma',
        lyrics: 'Me partiste el corazón en mil pedazos en la discoteca'
      }), false);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // 4. UI (ChorusesController) omite la consulta web cuando isChristianQuery indica término no cristiano
    const uiGate = createMockChorusesController({
      searchSpontaneous: async () => [],
      isChristianQuery: async (q) => repo.isChristianQuery(q),
      searchOnline: async () => [{ title: 'No debe llamarse', isOnline: true, lyrics: 'x' }]
    });

    await uiGate.ctrl.executeChorusSearch('bad bunny', ++uiGate.ctrl.searchRequestSeq, { immediateOnline: true });
    assert.equal(uiGate.getStats().onlineCalls, 0, 'La UI no debe llamar a searchOnline si la consulta no es cristiana');
    assert.match(uiGate.ctrl.chorusesList.innerHTML, /música cristiana/i);
  });

  await t.test('Búsqueda ampliada por título/nombre y por fragmento de letra tanto en coros locales ("en escrito") como en Internet', async () => {
    const { isVerifiedChristianSong } = require('../../src/main/services/christian-music-filter');
    const scattered = repo.create({
      title: 'Canto Disperso',
      lyrics: 'En el altar adoraré.\n\nOtros versos muy distintos...\n\nMi corazón vivirá por fe hoy.',
      category_id: 1
    });
    const targetByLyric = repo.create({
      title: 'Santuario Celestial',
      lyrics: 'Venimos ante ti\nEn tu altar rindo mi corazón hoy\nTu misericordia alcanza los cielos',
      category_id: 1
    });

    try {
      // 1. Local: búsqueda por nombre con y sin tildes / prefijo
      const byTitle = repo.searchSpontaneous('santuario celes', 10);
      assert.equal(byTitle[0]?.id, targetByLyric.id, 'Debe priorizar coincidencia directa por nombre/título');

      // 2. Local: búsqueda por línea de letra (aunque falten palabras) vence a coincidencias dispersas entre versos
      const byLine = repo.searchSpontaneous('altar corazon hoy', 10);
      assert.equal(byLine[0]?.id, targetByLyric.id, 'La línea de letra conjunta debe rankear arriba de palabras dispersas');
      assert.match(byLine[0]?.match_snippet || '', /altar.*coraz[oó]n/i);

      // 3. Local: muletilla conversacional + falta de ortografía en fragmento de letra
      const byConv = repo.searchSpontaneous('la que dice alcanza los sielos', 10);
      assert.equal(byConv[0]?.id, targetByLyric.id, 'Debe limpiar "la que dice..." y resolver fonéticamente "los sielos"');

      // 4. Elegibilidad ampliada para fragmentos devocionales sin la palabra literal "Dios"
      for (const fragmentQ of [
        'no hay lugar mas alto',
        'al estar aqui',
        'tu estas aqui',
        'que seria de mi',
        'razon de vivir',
        'no puedo parar de alabarte',
        'te vemos mover',
        'me dice que me ama'
      ]) {
        const res = repo.isChristianQuery(fragmentQ);
        assert.equal(res.allowed, true, `Fragmento devocional "${fragmentQ}" debe estar permitido para buscar en línea`);
      }

      // 5. Post-verificación estricta: rechaza canción secular aunque comparta título genérico como "tal como soy"
      assert.equal(isVerifiedChristianSong({
        title: 'Tal Como Soy',
        artist: 'Banda Pop',
        lyrics: 'Ámame tal como soy en la fiesta de hoy toda la noche'
      }), false);

      // 6. Internet: limpieza de prefijo conversacional + extracción HTML de cancioneros web (Letras.com)
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url) => {
        const s = String(url);
        if (s.includes('duckduckgo.com/html') && s.includes('no%20hay%20lugar')) {
          return {
            ok: true,
            text: async () => `<a class="result__a" href="https://duckduckgo.com/l/?uddg=${encodeURIComponent('https://www.letras.com/miel-san-marcos/no-hay-lugar-mas-alto/')}">No Hay Lugar Más Alto</a>`
          };
        }
        if (s.includes('letras.com/miel-san-marcos/no-hay-lugar-mas-alto')) {
          return {
            ok: true,
            text: async () => '<h1>No Hay Lugar Más Alto</h1><h2>Miel San Marcos</h2><div class="lyric-original"><p>A tus pies arde mi corazón<br/>A tus pies entrego lo que soy</p><p>No hay lugar más alto, más grande<br/>Que estar a tus pies</p></div>'
          };
        }
        if (s.includes('lrclib.net')) return { ok: true, json: async () => [] };
        if (s.includes('genius.com')) return { ok: true, json: async () => ({ response: { sections: [] } }) };
        if (s.includes('itunes.apple.com')) return { ok: true, json: async () => ({ results: [] }) };
        return { ok: false, json: async () => null, text: async () => '' };
      };

      try {
        const webFragRes = await repo.searchOnline('como se llama el coro que dice no hay lugar mas alto');
        assert.ok(webFragRes.length >= 1, 'Debe hallar el coro por fragmento desde cancionero web');
        assert.equal(webFragRes[0].title, 'No Hay Lugar Más Alto');
        assert.match(webFragRes[0].match_snippet, /<mark class="search-match">lugar<\/mark>/i);
      } finally {
        globalThis.fetch = originalFetch;
      }

      // 7. Búsqueda de fragmento con error tipográfico ("por que me amaste tanto si yo no lo mresco") vía Letras Solr + reemplazo de intro hablada
      const typoAnalysis = repo.isChristianQuery('por que me amaste tanto si yo no lo mresco');
      assert.equal(typoAnalysis.allowed, true);
      assert.equal(typoAnalysis.corrected, 'por que me amaste tanto si yo no lo merezco');

      globalThis.fetch = async (url) => {
        const s = String(url);
        if (s.includes('solr.sscdn.co/letras/m1') && (s.includes('amaste%20tanto%20merezco') || s.includes('me%20amaste%20tanto'))) {
          return {
            ok: true,
            text: async () => 'LetrasSug(' + JSON.stringify({
              response: {
                numFound: 1,
                docs: [{
                  txt: 'Me Elegiste',
                  art: 'John Eli',
                  dns: 'john-eli',
                  url: 'me-elegiste',
                  g: 'Gospel/Religioso',
                  t: '2'
                }]
              }
            }) + ')'
          };
        }
        if (s.includes('letras.com/john-eli/me-elegiste')) {
          return {
            ok: true,
            text: async () => '<h1>Me Elegiste</h1><h2>LETRAS.COM - Letras de canciones</h2><div class="lyric-original"><p>Me elegiste, me amaste<br/>Con cuerdas de amor a ti me ataste</p><p>¿Por qué me amaste tanto?<br/>Si yo no lo merezco</p></div>'
          };
        }
        if (s.includes('lrclib.net/api/search')) {
          return {
            ok: true,
            json: async () => [{
              trackName: 'Me Elegiste',
              artistName: 'John Eli',
              plainLyrics: 'En el año 1996 Dios intervino en mi vida'
            }]
          };
        }
        return { ok: false, json: async () => null, text: async () => '' };
      };

      try {
        const solrRes = await repo.searchOnline('por que me amaste tanto si yo no lo mresco');
        assert.equal(solrRes.length, 1, 'Debe fusionar LRCLIB y Letras.com sin duplicar por artista');
        assert.equal(solrRes[0].title, 'Me Elegiste');
        assert.equal(solrRes[0].artist, 'John Eli', 'No debe sobrescribir el artista real con LETRAS.COM');
        assert.match(solrRes[0].lyrics, /Si yo no lo merezco/i, 'Debe preferir la letra completa que coincide con la consulta');
      } finally {
        globalThis.fetch = originalFetch;
      }
    } finally {
      repo.delete(scattered.id);
      repo.delete(targetByLyric.id);
    }
  });

  await t.test('ChorusesRepository.searchOnline filtra estrictamente alabanzas cristianas en español (rechaza inglés, portugués y otros idiomas)', async () => {
    const { isSpanishWorshipText } = require('../../src/main/services/christian-music-filter');

    assert.equal(isSpanishWorshipText({
      title: 'No Hay Lugar Más Alto',
      lyrics: 'A tus pies arde mi corazón, no hay lugar más alto que estar a tus pies'
    }), true);
    assert.equal(isSpanishWorshipText({
      title: 'Way Maker',
      lyrics: 'Aquí estás te vemos mover te adoraré, milagroso abres camino'
    }), true, 'Debe aceptar títulos internacionales si la letra está en español');

    assert.equal(isSpanishWorshipText({
      title: 'Way Maker',
      lyrics: 'You are here moving in our midst I worship You, miracle worker promise keeper'
    }), false, 'Debe rechazar alabanzas con letra en inglés');
    assert.equal(isSpanishWorshipText({
      title: 'Não Há Lugar Mais Alto',
      lyrics: 'Aos teus pés queima o meu coração, não há lugar mais alto meu Senhor'
    }), false, 'Debe rechazar canciones en portugués');
    assert.equal(isSpanishWorshipText({
      title: 'Seigneur Tu Es Bon',
      lyrics: 'Dieu tout puissant toujours je te loue avec mon coeur'
    }), false, 'Debe rechazar francés');
    assert.equal(isSpanishWorshipText({
      title: 'Herr Du Bist Gut',
      lyrics: 'Gott ich danke dir und preise deinen Namen immer'
    }), false, 'Debe rechazar alemán');
    assert.equal(isSpanishWorshipText({
      title: 'Свят Господь',
      lyrics: 'Свят Господь Бог Всемогущий'
    }), false, 'Debe rechazar alfabetos no latinos');

    const originalFetch = globalThis.fetch;
    const requestedUrls = [];
    globalThis.fetch = async (url) => {
      const s = String(url);
      requestedUrls.push(s);
      if (s.includes('lrclib.net/api/search')) {
        return {
          ok: true,
          json: async () => [
            {
              trackName: 'Way Maker',
              artistName: 'Leeland',
              plainLyrics: 'You are here moving in our midst, I worship You, You are Way Maker Miracle Worker'
            },
            {
              trackName: 'Não Há Lugar Mais Alto',
              artistName: 'Gabriela Rocha',
              plainLyrics: 'Aos teus pés queima o meu coração, não há outro Senhor'
            },
            {
              trackName: 'Way Maker (Aquí Estás)',
              artistName: 'Priscilla Bueno',
              plainLyrics: 'Aquí estás, te vemos mover, te adoraré Señor Jesús'
            }
          ]
        };
      }
      if (s.includes('solr.sscdn.co/letras/m1')) {
        return {
          ok: true,
          text: async () => 'LetrasSug(' + JSON.stringify({
            response: {
              docs: [
                { txt: 'Não Há Lugar Mais Alto', art: 'Fernandinho', dns: 'fernandinho', url: 'nao-ha-lugar', g: 'Gospel/Religioso', t: '2' }
              ]
            }
          }) + ')'
        };
      }
      return { ok: false, json: async () => null, text: async () => '' };
    };

    try {
      const langRes = await repo.searchOnline('way maker');
      assert.equal(langRes.length, 1, 'Solo debe conservar la versión con letra en español');
      assert.equal(langRes[0].title, 'Way Maker (Aquí Estás)');
      assert.ok(
        requestedUrls.some((u) => u.includes('way%20maker%20espa%C3%B1ol')),
        'Debe reforzar búsquedas sin términos españoles añadiendo español'
      );
      assert.ok(
        !requestedUrls.some((u) => u.includes('fernandinho/nao-ha-lugar')),
        'No debe hidratar candidatos en portugués detectados desde Solr'
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('ChorusesController mantiene opción Web siempre visible al inicio o tras top 3 referencias y permite alternarla', async () => {
    const manyLocal = Array.from({ length: 6 }, (_, i) => ({
      id: 100 + i,
      title: `Amor Eterno ${i + 1}`,
      lyrics: `Tu amor me sostiene cada día (${i + 1})`
    }));

    const { ctrl, getStats } = createMockChorusesController({
      searchSpontaneous: async () => manyLocal,
      searchOnline: async () => ([
        {
          title: 'Por Siempre Amor',
          artist: 'Marco Barrientos',
          lyrics: 'Por siempre tu amor cantaré Señor',
          slides: ['Por siempre tu amor cantaré Señor'],
          match_snippet: 'Por siempre tu amor',
          isOnline: true
        }
      ])
    });

    ctrl.searchInput.value = 'amor eterno';
    await ctrl.executeChorusSearch('amor eterno', ++ctrl.searchRequestSeq, { immediateOnline: true, awaitStrongLocalOnline: true });
    assert.equal(ctrl.searchResultsItems.length, 7);
    assert.equal(ctrl.searchResultsItems[0].id, 100, 'Con coincidencia local fuerte conserva el top 3 local arriba');
    assert.equal(ctrl.searchResultsItems[3].isOnline, true, 'Con >3 referencias locales debe insertar Internet visible justo después de las primeras 3');

    const domCards = ctrl.chorusesList.querySelectorAll('.chorus-item-card');
    assert.equal(domCards.length, 7);
    assert.equal(domCards[3].classList.contains('online-item-card'), true, 'Orden del DOM debe coincidir 1:1 con searchResultsItems');

    // Al desactivar opción 🌐 Web teniendo resultados locales, deja solo las referencias locales
    await ctrl.setAlwaysShowOnline(false);
    assert.equal(ctrl.alwaysShowOnline, false);
    assert.equal(ctrl.chorusesList.querySelectorAll('.online-item-card').length, 0);
    assert.equal(getStats().onlineCalls, 1, 'No debe volver a consultar Internet con Web desactivado cuando hay locales');

    // Al reactivar 🌐 Web, vuelve a mostrar resultados de Internet visibles sin requerir borrar el texto
    await ctrl.setAlwaysShowOnline(true);
    assert.equal(ctrl.alwaysShowOnline, true);
    assert.equal(ctrl.chorusesList.querySelectorAll('.online-item-card').length, 1);
  });
});

