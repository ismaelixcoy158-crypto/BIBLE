const BibleReferenceParser = require('../../main/services/bible-reference-parser.js');

/**
 * BIBLE — BibleRepository
 * Gestión de consultas sobre los 66 libros y versículos bíblicos (RV1909, RVG) en SQLite.
 */
class BibleRepository {
  constructor(db) {
    this.db = db;
    this.parser = new BibleReferenceParser();
  }

  /**
   * Normaliza texto conservando letras Unicode (tildes, ñ) y eliminando puntuación
   */
  normalizeSearchText(str) {
    return (str || '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Obtiene la lista de versiones bíblicas instaladas
   */
  getAllVersions() {
    try {
      return this.db.prepare(`
        SELECT code, name, short_name, is_default 
        FROM bible_versions 
        ORDER BY is_default DESC, name ASC
      `).all();
    } catch {
      return [
        { code: 'RV1909', name: 'Reina-Valera 1909 (Clásica)', short_name: 'RV1909', is_default: 1 },
        { code: 'RVG', name: 'Reina Valera Gómez (Moderna)', short_name: 'RVG', is_default: 0 }
      ];
    }
  }

  /**
   * Obtiene la lista completa de los 66 libros ordenados canónicamente
   */
  getAllBooks() {
    return this.db.prepare(`
      SELECT id, testament, name, standard_abbrev, chapters_count 
      FROM bible_books 
      ORDER BY id ASC
    `).all();
  }

  /**
   * Obtiene la información de un libro por su ID (1-66)
   */
  getBookById(id) {
    return this.db.prepare('SELECT * FROM bible_books WHERE id = ?').get(id);
  }

  /**
   * Obtiene todos los versículos de un capítulo específico para la versión dada
   */
  getVersesByChapter(bookId, chapter, version = 'RV1909') {
    return this.db.prepare(`
      SELECT id, version_code, book_id, chapter, verse, text 
      FROM bible_verses 
      WHERE book_id = ? AND chapter = ? AND version_code = ?
      ORDER BY verse ASC
    `).all(bookId, chapter, version);
  }

  /**
   * Obtiene un versículo individual para la versión dada
   */
  getVerse(bookId, chapter, verse, version = 'RV1909') {
    return this.db.prepare(`
      SELECT id, version_code, book_id, chapter, verse, text 
      FROM bible_verses 
      WHERE book_id = ? AND chapter = ? AND verse = ? AND version_code = ?
    `).get(bookId, chapter, verse, version);
  }

  /**
   * Obtiene un rango de versículos para la versión dada
   */
  getVerseRange(bookId, chapter, startVerse, endVerse, version = 'RV1909') {
    return this.db.prepare(`
      SELECT id, version_code, book_id, chapter, verse, text 
      FROM bible_verses 
      WHERE book_id = ? AND chapter = ? AND verse BETWEEN ? AND ? AND version_code = ?
      ORDER BY verse ASC
    `).all(bookId, chapter, startVerse, endVerse, version);
  }

  /**
   * Busca libros coincidentes cuando el usuario recuerda solo parte del nombre del libro
   */
  findBookMatches(query, limit = 8) {
    return this.parser.findBookMatches(query, limit);
  }

  /**
   * Busca por referencia de texto libre (completa o parcial sin capítulo/versículo)
   * @param {string} rawReference Ej: "Juan 3:16", "jn 3.16-18", "Salmos 23", "Juan"
   * @param {string} version Código de versión bíblica (ej. 'RV1909', 'RVG')
   */
  searchReference(rawReference, version = 'RV1909') {
    const parseResult = this.parser.parse(rawReference, version);
    if (!parseResult.success) {
      return {
        success: false,
        error: parseResult.error,
        parseInfo: parseResult.bookId ? {
          bookId: parseResult.bookId,
          bookName: parseResult.bookName,
          chaptersCount: parseResult.chaptersCount
        } : undefined
      };
    }

    let verses = [];
    if (!parseResult.hasVerse) {
      verses = this.getVersesByChapter(
        parseResult.bookId,
        parseResult.chapter,
        version
      );
    } else if (parseResult.endVerse) {
      verses = this.getVerseRange(
        parseResult.bookId,
        parseResult.chapter,
        parseResult.startVerse,
        parseResult.endVerse,
        version
      );
    } else {
      const single = this.getVerse(
        parseResult.bookId,
        parseResult.chapter,
        parseResult.startVerse,
        version
      );
      if (single) verses = [single];
    }

    return {
      success: true,
      parseInfo: parseResult,
      verses
    };
  }

  /**
   * Búsqueda por palabras o frases que el operador recuerda (Concordancia FTS5 Unicode + prefijos + ranking)
   * Conserva tildes/ñ correctamente y admite filtro opcional por libro.
   */
  searchByText(keyword, limit = 60, version = 'RV1909', options = {}) {
    const cleanNormalized = this.normalizeSearchText(keyword);
    if (!cleanNormalized) return [];

    const tokens = cleanNormalized.split(' ').filter(t => t.length > 0);
    if (!tokens.length) return [];

    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 60, 1), 200);
    const normalizedOpts = (typeof options === 'number' || typeof options === 'string')
      ? { bookId: options }
      : (options || {});
    const parsedBookId = normalizedOpts.bookId ? parseInt(normalizedOpts.bookId, 10) : null;
    const hasBookFilter = Number.isInteger(parsedBookId) && parsedBookId > 0;

    // Construir expresión FTS5 por tokens con prefijo (ej: "jehova* es* mi* pastor*")
    const ftsQuery = tokens.map(t => `${t}*`).join(' ');

    const bookCondition = hasBookFilter ? 'AND v.book_id = ?' : '';
    const params = [ftsQuery, version];
    if (hasBookFilter) params.push(parsedBookId);
    params.push(safeLimit);

    const ftsSql = `
      SELECT v.id, v.version_code, v.book_id, b.name as book_name, v.chapter, v.verse, v.text
      FROM bible_verses_fts fts
      JOIN bible_verses v ON v.id = fts.rowid
      JOIN bible_books b ON b.id = v.book_id
      WHERE bible_verses_fts MATCH ? AND v.version_code = ? ${bookCondition}
      ORDER BY bm25(bible_verses_fts), v.book_id ASC, v.chapter ASC, v.verse ASC
      LIMIT ?
    `;

    try {
      const ftsResults = this.db.prepare(ftsSql).all(...params);
      if (ftsResults && ftsResults.length > 0) {
        // Priorizar coincidencias donde la frase completa aparezca junta (insensible a tildes)
        if (tokens.length > 1) {
          const phraseNeedle = cleanNormalized.toLowerCase();
          return ftsResults.sort((a, b) => {
            const aExact = this.normalizeSearchText(a.text).toLowerCase().includes(phraseNeedle) ? 0 : 1;
            const bExact = this.normalizeSearchText(b.text).toLowerCase().includes(phraseNeedle) ? 0 : 1;
            return aExact - bExact;
          });
        }
        return ftsResults;
      }
    } catch (err) {
      console.warn('[BibleRepository] Error en consulta FTS5, usando fallback LIKE:', err);
    }

    // Fallback seguro: buscar versículos en la versión/libro que contengan todos los tokens normalizados
    const fallbackSql = hasBookFilter
      ? `SELECT v.id, v.version_code, v.book_id, b.name as book_name, v.chapter, v.verse, v.text
         FROM bible_verses v
         JOIN bible_books b ON b.id = v.book_id
         WHERE v.version_code = ? AND v.book_id = ?
         ORDER BY v.book_id ASC, v.chapter ASC, v.verse ASC`
      : `SELECT v.id, v.version_code, v.book_id, b.name as book_name, v.chapter, v.verse, v.text
         FROM bible_verses v
         JOIN bible_books b ON b.id = v.book_id
         WHERE v.version_code = ?
         ORDER BY v.book_id ASC, v.chapter ASC, v.verse ASC`;

    const candidates = hasBookFilter
      ? this.db.prepare(fallbackSql).all(version, parsedBookId)
      : this.db.prepare(fallbackSql).all(version);

    const lowerTokens = tokens.map(t => t.toLowerCase());
    const phraseNeedle = cleanNormalized.toLowerCase();

    const matched = [];
    for (const row of candidates) {
      const normRow = this.normalizeSearchText(row.text).toLowerCase();
      if (lowerTokens.every(tok => normRow.includes(tok))) {
        matched.push({
          row,
          exact: lowerTokens.length > 1 && normRow.includes(phraseNeedle) ? 0 : 1
        });
      }
    }

    if (lowerTokens.length > 1) {
      matched.sort((a, b) => a.exact - b.exact);
    }

    return matched.slice(0, safeLimit).map(m => m.row);
  }
}

module.exports = BibleRepository;
