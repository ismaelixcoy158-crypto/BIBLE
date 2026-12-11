const BibleReferenceParser = require('../../main/services/bible-reference-parser.js');
const {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('../../main/services/spanish-text-helper.js');

/**
 * BIBLE — BibleRepository
 * Gestión de consultas ultrarrápidas sobre los 66 libros y versículos (RV1909, RVG)
 * con índice en RAM para intuición fonética y tolerancia ortográfica sin congelar el hilo principal.
 */
class BibleRepository {
  constructor(db) {
    this.db = db;
    this.parser = new BibleReferenceParser();
    this._searchIndexCache = new Map();
  }

  /**
   * Normaliza texto conservando letras Unicode (tildes, ñ) y eliminando puntuación
   */
  normalizeSearchText(str) {
    return normalizeSpanishText(str);
  }

  /**
   * Construye o retorna el índice en memoria por versión bíblica (toma ~45ms una sola vez)
   */
  ensureVersionIndex(version = 'RV1909') {
    if (this._searchIndexCache.has(version)) {
      return this._searchIndexCache.get(version);
    }

    const rows = this.db.prepare(`
      SELECT v.id, v.version_code, v.book_id, b.name as book_name, v.chapter, v.verse, v.text
      FROM bible_verses v
      JOIN bible_books b ON b.id = v.book_id
      WHERE v.version_code = ?
      ORDER BY v.book_id ASC, v.chapter ASC, v.verse ASC
    `).all(version);

    const phoneticVocab = new Map();
    const entries = new Array(rows.length);

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const normText = normalizeSpanishText(row.text);
      const phoneticStr = phoneticSpanish(row.text);
      const pTokens = phoneticStr ? phoneticStr.split(' ') : [];

      for (let t = 0; t < pTokens.length; t += 1) {
        const pt = pTokens[t];
        if (pt.length >= 2) {
          let list = phoneticVocab.get(pt);
          if (!list) {
            list = [];
            phoneticVocab.set(pt, list);
          }
          if (list[list.length - 1] !== i) {
            list.push(i);
          }
        }
      }

      entries[i] = {
        row,
        normText,
        phoneticStr,
        phoneticTokenSet: new Set(pTokens)
      };
    }

    const built = { entries, phoneticVocab, vocabWords: Array.from(phoneticVocab.keys()) };
    this._searchIndexCache.set(version, built);
    return built;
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
      const phraseNeedle = cleanNormalized.toLowerCase();
      const hasExactPhraseHit = tokens.length > 1 && ftsResults.some(
        (r) => normalizeSpanishText(r.text).includes(phraseNeedle)
      );

      if (ftsResults && (ftsResults.length >= (tokens.length === 1 ? 1 : 3) || hasExactPhraseHit)) {
        if (tokens.length > 1) {
          return ftsResults.sort((a, b) => {
            const aExact = normalizeSpanishText(a.text).includes(phraseNeedle) ? 0 : 1;
            const bExact = normalizeSpanishText(b.text).includes(phraseNeedle) ? 0 : 1;
            return aExact - bExact;
          });
        }
        return ftsResults;
      }
    } catch (err) {
      console.warn('[BibleRepository] Error en consulta FTS5, usando índice inteligente:', err);
    }

    // Tier 2 y 3: Índice en memoria con coincidencia fonética y tolerancia ortográfica (< 5ms)
    return this.searchByIntelligentIndex(cleanNormalized, tokens, safeLimit, version, parsedBookId, hasBookFilter);
  }

  /**
   * Busca usando índice fonético e intuición de faltas de ortografía sobre caché en RAM
   */
  searchByIntelligentIndex(cleanNormalized, tokens, safeLimit, version, parsedBookId, hasBookFilter) {
    const index = this.ensureVersionIndex(version);
    const { entries, phoneticVocab, vocabWords } = index;

    const strongRawTokens = tokens.filter((t) => !SPANISH_STOPWORDS.has(t) && t.length >= 2);
    const activeTokens = strongRawTokens.length > 0 ? strongRawTokens : tokens;
    const queryPhonetics = activeTokens.map((t) => phoneticSpanish(t)).filter(Boolean);
    if (queryPhonetics.length === 0) return [];

    const phrasePhonetic = phoneticSpanish(cleanNormalized);
    const phraseNorm = cleanNormalized.toLowerCase();

    const candidateMap = new Map();
    const addCandidate = (idx, qIdx, weight) => {
      if (hasBookFilter && entries[idx].row.book_id !== parsedBookId) return;
      let rec = candidateMap.get(idx);
      if (!rec) {
        rec = { score: 0, matchedMask: new Set(), exactCount: 0 };
        candidateMap.set(idx, rec);
      }
      if (!rec.matchedMask.has(qIdx)) {
        rec.matchedMask.add(qIdx);
        rec.score += weight;
        if (weight >= 2.5) rec.exactCount += 1;
      }
    };

    for (let qIdx = 0; qIdx < queryPhonetics.length; qIdx += 1) {
      const qPhon = queryPhonetics[qIdx];

      // 1. Coincidencia fonética exacta de palabra (O(1) lookup)
      const exactList = phoneticVocab.get(qPhon);
      if (exactList) {
        for (let k = 0; k < exactList.length; k += 1) {
          addCandidate(exactList[k], qIdx, 3);
        }
      }

      // 2. Prefijos fonéticos / errores ortográficos por similitud Levenshtein
      if (qPhon.length >= 3) {
        const maxDist = qPhon.length >= 7 ? 2 : (qPhon.length >= 4 ? 1 : 0);
        for (let v = 0; v < vocabWords.length; v += 1) {
          const vw = vocabWords[v];
          if (vw === qPhon) continue;

          if (qPhon.length >= 4 && vw.startsWith(qPhon)) {
            const list = phoneticVocab.get(vw);
            if (list) {
              for (let k = 0; k < list.length; k += 1) {
                addCandidate(list[k], qIdx, 2.4);
              }
            }
            continue;
          }

          if (maxDist > 0 && Math.abs(vw.length - qPhon.length) <= maxDist) {
            const dist = levenshteinDistance(qPhon, vw, maxDist);
            if (dist <= maxDist) {
              const list = phoneticVocab.get(vw);
              if (list) {
                const fuzzyWeight = dist === 1 ? 1.8 : 1.2;
                for (let k = 0; k < list.length; k += 1) {
                  addCandidate(list[k], qIdx, fuzzyWeight);
                }
              }
            }
          }
        }
      }
    }

    if (candidateMap.size === 0) return [];

    // Requerir cobertura razonable de palabras clave cuando hay múltiples términos
    const minTokensMatched = queryPhonetics.length >= 3
      ? Math.max(2, Math.ceil(queryPhonetics.length * 0.65))
      : queryPhonetics.length;

    const ranked = [];
    for (const [idx, rec] of candidateMap.entries()) {
      if (rec.matchedMask.size < minTokensMatched) continue;
      const entry = entries[idx];
      let finalScore = rec.score + (rec.matchedMask.size * 2);
      if (queryPhonetics.length > 1) {
        if (entry.normText.includes(phraseNorm)) finalScore += 6;
        else if (entry.phoneticStr.includes(phrasePhonetic)) finalScore += 4;
      }
      ranked.push({ row: entry.row, finalScore });
    }

    // Si el umbral estricto filtró demasiado en frases largas con múltiples errores, relajar a >= 1 coincidencia fuerte
    if (ranked.length === 0 && queryPhonetics.length >= 2) {
      for (const [idx, rec] of candidateMap.entries()) {
        if (rec.matchedMask.size >= Math.min(2, queryPhonetics.length)) {
          ranked.push({ row: entries[idx].row, finalScore: rec.score });
        }
      }
    }

    ranked.sort((a, b) => b.finalScore - a.finalScore || a.row.id - b.row.id);
    return ranked.slice(0, safeLimit).map((item) => item.row);
  }
}

module.exports = BibleRepository;
