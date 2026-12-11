const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { DatabaseManager } = require('../../src/database/database.js');
const BibleReferenceParser = require('../../src/main/services/bible-reference-parser.js');
const BibleRepository = require('../../src/database/repositories/bible.repository.js');

const ROOT = path.resolve(__dirname, '../..');

test('Bible Dual Search — Referencia parcial/completa y Búsqueda por Frase', async (t) => {
  await t.test('BibleReferenceParser reconoce libro solo, libro+capítulo, cita completa y findBookMatches sin falsos positivos', () => {
    const parser = new BibleReferenceParser();

    const bookOnly = parser.parse('Juan');
    assert.equal(bookOnly.success, true);
    assert.equal(bookOnly.bookId, 43);
    assert.equal(bookOnly.matchType, 'book_only');
    assert.equal(bookOnly.hasChapter, false);
    assert.equal(bookOnly.hasVerse, false);
    assert.equal(bookOnly.chapter, 1);
    assert.equal(bookOnly.startVerse, 1);

    const prefixOnly = parser.parse('hab');
    assert.equal(prefixOnly.success, true);
    assert.equal(prefixOnly.bookId, 35);
    assert.equal(prefixOnly.matchType, 'book_only');

    const chapterOnly = parser.parse('Salmos 23');
    assert.equal(chapterOnly.success, true);
    assert.equal(chapterOnly.bookId, 19);
    assert.equal(chapterOnly.matchType, 'book_chapter');
    assert.equal(chapterOnly.hasChapter, true);
    assert.equal(chapterOnly.hasVerse, false);
    assert.equal(chapterOnly.chapter, 23);
    assert.equal(chapterOnly.startVerse, 1);

    const typingColon = parser.parse('Juan 3:');
    assert.equal(typingColon.success, true);
    assert.equal(typingColon.bookId, 43);
    assert.equal(typingColon.matchType, 'book_chapter');
    assert.equal(typingColon.chapter, 3);
    assert.equal(typingColon.hasVerse, false);

    const fullRef = parser.parse('Juan 3:16');
    assert.equal(fullRef.success, true);
    assert.equal(fullRef.bookId, 43);
    assert.equal(fullRef.matchType, 'full_reference');
    assert.equal(fullRef.hasChapter, true);
    assert.equal(fullRef.hasVerse, true);
    assert.equal(fullRef.chapter, 3);
    assert.equal(fullRef.startVerse, 16);

    const outOfRange = parser.parse('Juan 99');
    assert.equal(outOfRange.success, false);
    assert.equal(outOfRange.bookId, 43);

    const juanMatches = parser.findBookMatches('juan', 8);
    const juanIds = juanMatches.map((b) => b.id);
    assert.ok(juanIds.includes(43), 'Debe incluir San Juan (43)');
    assert.ok(juanIds.includes(62), 'Debe incluir 1 Juan (62)');
    assert.ok(juanIds.includes(63), 'Debe incluir 2 Juan (63)');

    // Evitar falsos positivos de palabras cortas en español contra libros cortos (ej. amor -> Amós)
    assert.equal(parser.findBookMatches('amor', 8).length, 0);
    assert.equal(parser.findBookMatches('pan', 8).length, 0);
    assert.equal(parser.parse('amor').success, false);

    // Errores tipográficos en nombres de 5+ caracteres siguen soportándose
    const typoRef = parser.parse('genesiss 1:1');
    assert.equal(typoRef.success, true);
    assert.equal(typoRef.bookId, 1);
  });

  await t.test('BibleRepository resuelve referencias parciales, acentos españoles, frases completas y filtro por libro', () => {
    const fixturesDir = path.join(__dirname, '../fixtures');
    fs.mkdirSync(fixturesDir, { recursive: true });
    const testDbPath = path.join(fixturesDir, `test_bible_dual_${Date.now()}.db`);
    const manager = new DatabaseManager(testDbPath);
    const db = manager.init();
    const repo = new BibleRepository(db);

    try {
      // Referencia solo libro (sin capítulo ni versículo)
      const bookRes = repo.searchReference('Juan', 'RV1909');
      assert.equal(bookRes.success, true);
      assert.equal(bookRes.parseInfo.bookId, 43);
      assert.equal(bookRes.parseInfo.matchType, 'book_only');
      assert.equal(bookRes.parseInfo.hasChapter, false);
      assert.equal(bookRes.parseInfo.hasVerse, false);
      assert.ok(bookRes.verses.length > 10, 'Debe cargar los versículos iniciales del capítulo 1');

      // Referencia libro + capítulo (sin versículo)
      const chapterRes = repo.searchReference('Salmos 23', 'RV1909');
      assert.equal(chapterRes.success, true);
      assert.equal(chapterRes.parseInfo.bookId, 19);
      assert.equal(chapterRes.parseInfo.matchType, 'book_chapter');
      assert.equal(chapterRes.parseInfo.hasChapter, true);
      assert.equal(chapterRes.parseInfo.hasVerse, false);
      assert.equal(chapterRes.verses.length, 6);

      // Referencia fuera de rango conserva bookId para sugerencia en UI
      const oobRes = repo.searchReference('Juan 99', 'RV1909');
      assert.equal(oobRes.success, false);
      assert.equal(oobRes.parseInfo.bookId, 43);

      // Lista de libros coincidentes desde SQLite
      const saBooks = repo.findBookMatches('sa', 8);
      const saNames = saBooks.map((b) => b.name);
      assert.ok(saNames.some((n) => n.includes('Salmos')));
      assert.ok(saNames.some((n) => n.includes('Samuel')));
      assert.ok(saNames.some((n) => n.includes('Santiago')));

      // Búsqueda por palabras con tildes y sin tildes
      const conTilde = repo.searchByText('Jehová', 20, 'RV1909');
      const sinTilde = repo.searchByText('jehova', 20, 'RV1909');
      assert.ok(conTilde.length >= 10, 'Debe encontrar múltiples versículos con Jehová');
      assert.ok(sinTilde.length >= 10, 'Debe tolerar búsqueda sin tildes (jehova)');

      // Frase conocida que el usuario recuerda
      const frase = repo.searchByText('tal manera amo Dios al mundo', 10, 'RV1909');
      assert.ok(frase.length >= 1);
      assert.equal(frase[0].book_id, 43);
      assert.equal(frase[0].chapter, 3);
      assert.equal(frase[0].verse, 16);

      // Filtro opcional por libro específico ({ bookId } y número directo)
      const scopedObj = repo.searchByText('Espíritu', 25, 'RV1909', { bookId: 43 });
      assert.ok(scopedObj.length >= 1);
      assert.ok(scopedObj.every((v) => v.book_id === 43), 'Todos los resultados deben pertenecer al libro filtrado');

      const scopedNum = repo.searchByText('Espíritu', 25, 'RV1909', 43);
      assert.equal(scopedNum.length, scopedObj.length);
    } finally {
      manager.close();
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
      if (fs.existsSync(`${testDbPath}-wal`)) fs.unlinkSync(`${testDbPath}-wal`);
      if (fs.existsSync(`${testDbPath}-shm`)) fs.unlinkSync(`${testDbPath}-shm`);
    }
  });

  await t.test('UI, CSS, IPC y Preload exponen ambos modos de búsqueda con contraste adaptativo', () => {
    const html = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/bible/bible.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/bible/css/bible.css'), 'utf8');
    const js = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/bible/js/bible.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(ROOT, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(ROOT, 'src/preload/preload.js'), 'utf8');

    assert.match(html, /id="bibleSearchHeader"/);
    assert.match(html, /id="btnModeReference"[\s\S]*Por Referencia/);
    assert.match(html, /id="btnModePhrase"[\s\S]*Por Frase/);
    assert.match(html, /id="bibleSearchInput"/);
    assert.match(html, /id="selectSearchBookScope"/);
    assert.match(html, /id="ftsSearchResults"/);

    assert.match(css, /\.bible-workspace \.bible-search-header/);
    assert.match(css, /\.bible-workspace \.search-mode-btn\.active/);
    assert.match(css, /\.bible-workspace \.fts-result-row\.kb-active/);
    assert.match(css, /\.fts-book-name\s*\{[\s\S]*?color:\s*var\(--text-primary\)/);
    assert.doesNotMatch(css, /\.fts-book-name\s*\{[^}]*#FFFFFF/i);

    assert.match(ipc, /bible:find-books/);
    assert.match(ipc, /searchByText\(keyword,\s*limit,\s*version\s*\|\|\s*'RV1909',\s*\{\s*bookId\s*\}\)/);
    assert.match(preload, /findBooks:\s*\(query,\s*limit = 8\)/);
    assert.match(preload, /searchText:\s*\(keyword,\s*limit = 60,\s*version,\s*bookId = null\)/);

    assert.match(js, /buildReferenceSearchItems\(/);
    assert.match(js, /runPhraseSearchForDropdown\(/);
    assert.match(js, /buildAccentInsensitiveRegex\(/);
    assert.match(js, /setSearchMode\(/);
  });

  await t.test('BibleController buildAccentInsensitiveRegex resalta acentos y buildReferenceSearchItems no auto-proyecta libros sueltos', () => {
    const rawSource = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/bible/js/bible.js'), 'utf8');
    const scriptSource = rawSource
      .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
      .replace(/^export\s+class\s+BibleController/m, 'class BibleController');

    const createFakeElement = (tag = 'div') => ({
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) this._set.delete(c); else this._set.add(c);
          } else if (force) {
            this._set.add(c);
          } else {
            this._set.delete(c);
          }
        },
        contains(c) { return this._set.has(c); }
      },
      attributes: {},
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener() {},
      appendChild() {},
      focus() {},
      blur() {},
      select() {},
      innerHTML: '',
      value: '',
      textContent: ''
    });

    const context = {
      ProjectionToolbarController: class {},
      BackgroundPickerController: class {},
      document: {
        getElementById: () => createFakeElement('div'),
        createElement: (tag) => createFakeElement(tag),
        createTextNode: (text) => ({ nodeType: 3, textContent: text }),
        addEventListener() {},
        querySelector: () => null,
        activeElement: null
      },
      window: {
        addEventListener() {},
        bibleAPI: { bible: {} }
      },
      localStorage: {
        getItem: () => null,
        setItem() {}
      },
      console,
      setTimeout,
      clearTimeout
    };

    const BibleController = vm.runInNewContext(`${scriptSource}\nBibleController;`, context);
    const ctrl = Object.create(BibleController.prototype);
    ctrl.currentVersion = 'RV1909';
    ctrl.books = [
      { id: 19, name: 'Salmos', standard_abbrev: 'Sal', chapters_count: 150 },
      { id: 43, name: 'San Juan', standard_abbrev: 'Jn', chapters_count: 21 },
      { id: 62, name: '1 Juan', standard_abbrev: '1 Jn', chapters_count: 5 }
    ];

    const regex = ctrl.buildAccentInsensitiveRegex('jehova espiritu');
    assert.equal(Object.prototype.toString.call(regex), '[object RegExp]');
    assert.equal('Porque Jehová da el Espíritu'.match(regex)?.length, 2);

    const bookItems = ctrl.buildReferenceSearchItems(
      {
        success: true,
        parseInfo: {
          bookId: 43,
          bookName: 'San Juan',
          chaptersCount: 21,
          chapter: 1,
          startVerse: 1,
          matchType: 'book_only',
          hasChapter: false,
          hasVerse: false
        },
        verses: [{ verse: 1, text: 'En el principio era el Verbo' }]
      },
      [
        { id: 43, name: 'San Juan', standard_abbrev: 'Jn', chapters_count: 21 },
        { id: 62, name: '1 Juan', standard_abbrev: '1 Jn', chapters_count: 5 }
      ]
    );
    assert.equal(bookItems.length, 2);
    assert.equal(bookItems[0].kind, 'book');
    assert.equal(bookItems[0].canProject, false);
    assert.equal(bookItems[1].title, '1 Juan');

    const chapterItems = ctrl.buildReferenceSearchItems(
      {
        success: true,
        parseInfo: {
          bookId: 19,
          bookName: 'Salmos',
          chapter: 23,
          startVerse: 1,
          matchType: 'book_chapter',
          hasChapter: true,
          hasVerse: false
        },
        verses: [
          { verse: 1, text: 'Jehová es mi pastor; nada me faltará.' },
          { verse: 2, text: 'En lugares de delicados pastos me hará yacer.' }
        ]
      },
      []
    );
    assert.equal(chapterItems[0].kind, 'chapter');
    assert.equal(chapterItems[0].canProject, false);
    assert.equal(chapterItems[1].kind, 'verse');
    assert.equal(chapterItems[1].canProject, true);
  });
});
