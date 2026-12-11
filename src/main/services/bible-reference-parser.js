const BIBLE_BOOKS = require('../../database/seeds/bible-books-seed.js');

/**
 * BIBLE — BibleReferenceParser
 * Parser tolerante para citas bíblicas completas o parciales (solo libro, libro+capítulo, o cita completa).
 */
class BibleReferenceParser {
  constructor() {
    this.books = BIBLE_BOOKS;
    this.index = this.buildSearchIndex();
  }

  /**
   * Elimina diacríticos (tildes), caracteres no alfanuméricos y estandariza espacios
   */
  normalize(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Construye un mapa en memoria de alias normalizados -> objeto libro
   */
  buildSearchIndex() {
    const map = new Map();

    for (const book of this.books) {
      map.set(this.normalize(book.name), book);
      map.set(this.normalize(book.standard_abbrev), book);
      if (Array.isArray(book.aliases)) {
        for (const alias of book.aliases) {
          map.set(this.normalize(alias), book);
        }
      }
    }

    return map;
  }

  /**
   * Distancia Levenshtein para medir similitud de cadenas cortas
   */
  levenshtein(a, b) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[b.length][a.length];
  }

  /**
   * Busca todos los libros coincidentes para referencias parciales (ej. "hab", "cor", "juan")
   * Prioridad: coincidencia exacta > prefijo de nombre/alias > subcadena en nombre > similitud
   * @param {string} rawBookText
   * @param {number} [limit=10]
   * @returns {Array}
   */
  findBookMatches(rawBookText, limit = 10) {
    const normalized = this.normalize(rawBookText);
    if (!normalized) return [];

    const scored = new Map();
    const addScore = (book, score) => {
      const prev = scored.get(book.id);
      if (!prev || score < prev.score) {
        scored.set(book.id, { book, score });
      }
    };

    for (const book of this.books) {
      const normName = this.normalize(book.name);
      const normAbbrev = this.normalize(book.standard_abbrev);
      const normAliases = Array.isArray(book.aliases)
        ? book.aliases.map(a => this.normalize(a)).filter(Boolean)
        : [];
      const allKeys = [normName, normAbbrev, ...normAliases];

      // 1. Coincidencia exacta
      if (allKeys.includes(normalized)) {
        addScore(book, allKeys[0] === normalized ? 0 : 1);
        continue;
      }

      // 2. Coincidencia por prefijo de nombre, alias o palabra interna (ej. "gen" -> "genesis", "sa" -> "1 Samuel")
      if (normalized.length >= 2) {
        if (normName.startsWith(normalized)) {
          addScore(book, 2);
          continue;
        }
        if (allKeys.some(k => k.startsWith(normalized))) {
          addScore(book, 3);
          continue;
        }
        if (normName.split(' ').some(w => w.length >= 3 && w.startsWith(normalized))) {
          addScore(book, 3.5);
          continue;
        }
      }

      // 3. Prefijo inverso (cuando el usuario escribió completo + extra, ej. "juanes") o subcadena en el nombre
      if (normalized.length >= 3) {
        if (allKeys.some(k => k.length >= 3 && normalized.startsWith(k))) {
          addScore(book, 4);
          continue;
        }
        if (normName.includes(normalized)) {
          addScore(book, 5);
          continue;
        }
      }

      // 4. Tolerancia tipográfica segura únicamente en nombres largos (>= 5 caracteres para no confundir palabras como "amor" con "Amós")
      if (normalized.length >= 5) {
        for (const k of allKeys) {
          if (k.length >= 5 && Math.abs(k.length - normalized.length) <= 1) {
            if (this.levenshtein(normalized, k) <= 1) {
              addScore(book, 6);
              break;
            }
          }
        }
      }
    }

    return Array.from(scored.values())
      .sort((a, b) => a.score - b.score || a.book.id - b.book.id)
      .slice(0, limit)
      .map(entry => entry.book);
  }

  /**
   * Busca el libro más probable por igualdad directa, prefijo o distancia Levenshtein segura
   */
  findBook(rawBookText) {
    const normalized = this.normalize(rawBookText);
    if (!normalized) return null;

    if (this.index.has(normalized)) {
      return this.index.get(normalized);
    }

    const matches = this.findBookMatches(rawBookText, 1);
    return matches.length > 0 ? matches[0] : null;
  }

  /**
   * Analiza una cadena de texto y extrae la referencia bíblica (completa o parcial)
   * @param {string} input Texto ingresado (ej. "Juan 3:16", "Salmos 23", "Juan", "1Co 13:4-8")
   * @param {string} version Versión bíblica (ej. 'RV1909', 'RVG')
   */
  parse(input, version = 'RV1909') {
    if (!input || typeof input !== 'string') {
      return { success: false, error: 'Entrada vacía o inválida' };
    }

    const cleanInput = input.trim();

    // Expresión regular universal para referencias bíblicas en español
    // Soporta también separador colgante mientras escribe (ej. "Juan 3:")
    const regex = /^([1-3I]{0,3}\s*[a-záéíóúñA-ZÁÉÍÓÚÑ]+?)\s*(\d+)(?:(?:\s+|[:.,])(\d+)(?:\s*-\s*(\d+))?)?[:.,\s]*$/i;
    const match = cleanInput.match(regex);

    // Si escribió únicamente el nombre o prefijo de un libro sin capítulo ni versículo
    if (!match) {
      const bookMatches = this.findBookMatches(cleanInput, 6);
      const singleBook = bookMatches[0];
      if (singleBook) {
        return {
          success: true,
          matchType: 'book_only',
          hasChapter: false,
          hasVerse: false,
          bookId: singleBook.id,
          bookName: singleBook.name,
          standardAbbrev: singleBook.standard_abbrev,
          chaptersCount: singleBook.chapters_count,
          chapter: 1,
          startVerse: 1,
          endVerse: null,
          isSingleVerse: true,
          formattedReference: `${singleBook.name} 1:1 (${version})`,
          bookMatches
        };
      }
      return { success: false, error: `Referencia no reconocida: "${cleanInput}"` };
    }

    const [, rawBook, rawChapter, rawStartVerse, rawEndVerse] = match;

    const book = this.findBook(rawBook);
    if (!book) {
      return { success: false, error: `Libro no encontrado: "${rawBook.trim()}"` };
    }

    const chapter = parseInt(rawChapter, 10);
    if (chapter < 1 || chapter > book.chapters_count) {
      return {
        success: false,
        bookId: book.id,
        bookName: book.name,
        chaptersCount: book.chapters_count,
        error: `El libro ${book.name} solo tiene ${book.chapters_count} capítulos (solicitado: ${chapter})`
      };
    }

    const hasVerse = Boolean(rawStartVerse);
    const startVerse = rawStartVerse ? parseInt(rawStartVerse, 10) : 1;
    const endVerse = rawEndVerse ? parseInt(rawEndVerse, 10) : null;

    let formattedReference = `${book.name} ${chapter}`;
    if (rawStartVerse) {
      formattedReference += `:${startVerse}`;
      if (rawEndVerse && rawEndVerse !== rawStartVerse) {
        formattedReference += `-${endVerse}`;
      }
    }
    formattedReference += ` (${version})`;

    return {
      success: true,
      matchType: hasVerse ? 'full_reference' : 'book_chapter',
      hasChapter: true,
      hasVerse,
      bookId: book.id,
      bookName: book.name,
      standardAbbrev: book.standard_abbrev,
      chaptersCount: book.chapters_count,
      chapter,
      startVerse,
      endVerse: endVerse || (rawStartVerse ? startVerse : null),
      isSingleVerse: !endVerse || endVerse === startVerse,
      formattedReference
    };
  }
}

module.exports = BibleReferenceParser;
