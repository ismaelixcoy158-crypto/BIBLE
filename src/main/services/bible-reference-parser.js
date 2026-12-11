const BIBLE_BOOKS = require('../../database/seeds/bible-books-seed.js');
const {
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('./spanish-text-helper.js');

/**
 * BIBLE — BibleReferenceParser
 * Parser tolerante e intuitivo para citas bíblicas completas, parciales y con faltas de ortografía.
 */
class BibleReferenceParser {
  constructor() {
    this.books = BIBLE_BOOKS;
    this.bookEntries = this.buildBookEntries();
    this.index = this.buildSearchIndex();
  }

  /**
   * Elimina diacríticos (tildes), artículos/prefijos ordinales comunes y estandariza espacios
   */
  normalize(str) {
    return normalizeSpanishText(str);
  }

  /**
   * Convierte prefijos ordinales en español (ej. "primera de juan", "2da corintios") a "1 ...", "2 ..."
   */
  normalizeBookPrefix(str) {
    let clean = String(str || '').trim();
    clean = clean
      .replace(/^(?:el\s+)?(?:evangelio\s+(?:segun|según|de)\s+|libro\s+(?:de\s+)?|carta\s+(?:de\s+|a\s+(?:los\s+)?)?)/i, '')
      .replace(/^san\s+(?=juan|mateo|marcos|lucas)/i, '')
      .replace(/^(?:primera|primer|1ra|1ro|1er|1a|1o)\s+(?:de\s+)?/i, '1 ')
      .replace(/^(?:segunda|segundo|2da|2do|2a|2o)\s+(?:de\s+)?/i, '2 ')
      .replace(/^(?:tercera|tercer|3ra|3ro|3er|3a|3o)\s+(?:de\s+)?/i, '3 ');
    return clean.trim();
  }

  /**
   * Precalcula llaves normalizadas y fonéticas de los 66 libros una sola vez en memoria
   */
  buildBookEntries() {
    return this.books.map((book) => {
      const normName = this.normalize(book.name);
      const normAbbrev = this.normalize(book.standard_abbrev);
      const normAliases = Array.isArray(book.aliases)
        ? book.aliases.map((a) => this.normalize(a)).filter(Boolean)
        : [];
      const keys = Array.from(new Set([normName, normAbbrev, ...normAliases]));
      const phoneticKeys = Array.from(
        new Set(keys.map((k) => phoneticSpanish(k)).filter(Boolean))
      );

      return {
        book,
        normName,
        nameWords: normName.split(' ').filter((w) => w.length >= 3),
        keys,
        phoneticKeys
      };
    });
  }

  /**
   * Construye un mapa en memoria de alias normalizados -> objeto libro
   */
  buildSearchIndex() {
    const map = new Map();
    for (const entry of this.bookEntries) {
      for (const key of entry.keys) {
        if (!map.has(key)) {
          map.set(key, entry.book);
        }
      }
    }
    return map;
  }

  /**
   * Distancia Levenshtein delegada al helper compartido
   */
  levenshtein(a, b, maxDist = Infinity) {
    return levenshteinDistance(a, b, maxDist);
  }

  /**
   * Busca todos los libros coincidentes para referencias parciales o con faltas de ortografía
   * Prioridad: coincidencia exacta > fonética exacta > prefijo/alias/palabra > fonética prefijo > similitud Levenshtein
   */
  findBookMatches(rawBookText, limit = 10) {
    const preNormalized = this.normalizeBookPrefix(rawBookText);
    const normalized = this.normalize(preNormalized);
    if (!normalized) return [];

    const phoneticQuery = phoneticSpanish(normalized);
    const scored = new Map();
    const addScore = (book, score) => {
      const prev = scored.get(book.id);
      if (!prev || score < prev.score) {
        scored.set(book.id, { book, score });
      }
    };

    for (const entry of this.bookEntries) {
      const { book, normName, nameWords, keys, phoneticKeys } = entry;

      // 1. Coincidencia exacta
      if (keys.includes(normalized)) {
        addScore(book, keys[0] === normalized ? 0 : 1);
        continue;
      }

      // 1.5 Coincidencia fonética exacta (ej. "ebreos"->"Hebreos", "jenesis"->"Génesis", "lebitico"->"Levítico")
      if (phoneticQuery.length >= 4 && phoneticKeys.includes(phoneticQuery)) {
        addScore(book, 1.5);
        continue;
      }

      // 2. Coincidencia por prefijo de nombre, alias, palabra interna o prefijo fonético
      if (normalized.length >= 2) {
        if (normName.startsWith(normalized)) {
          addScore(book, 2);
          continue;
        }
        if (keys.some((k) => k.startsWith(normalized))) {
          addScore(book, 3);
          continue;
        }
        if (nameWords.some((w) => w.startsWith(normalized))) {
          addScore(book, 3.5);
          continue;
        }
      }

      if (phoneticQuery.length >= 4) {
        if (phoneticKeys.some((pk) => pk.length >= 4 && pk.startsWith(phoneticQuery))) {
          addScore(book, 3.8);
          continue;
        }
      }

      // 3. Prefijo inverso (cuando el usuario escribió completo + extra) o subcadena en nombre
      if (normalized.length >= 3) {
        if (keys.some((k) => k.length >= 3 && normalized.startsWith(k))) {
          addScore(book, 4);
          continue;
        }
        if (normName.includes(normalized)) {
          addScore(book, 5);
          continue;
        }
      }

      // 4. Tolerancia tipográfica segura únicamente en nombres largos (>= 5 caracteres para no confundir "amor" con "Amós")
      if (normalized.length >= 5) {
        const maxDist = normalized.length >= 7 ? 2 : 1;
        let matchedFuzzy = false;

        for (const k of keys) {
          if (k.length >= 5 && this.levenshtein(normalized, k, maxDist) <= maxDist) {
            addScore(book, 6);
            matchedFuzzy = true;
            break;
          }
        }

        if (!matchedFuzzy && phoneticQuery.length >= 5) {
          for (const pk of phoneticKeys) {
            if (pk.length >= 5 && this.levenshtein(phoneticQuery, pk, maxDist) <= maxDist) {
              addScore(book, 6.2);
              break;
            }
          }
        }
      }
    }

    return Array.from(scored.values())
      .sort((a, b) => a.score - b.score || a.book.id - b.book.id)
      .slice(0, limit)
      .map((entry) => entry.book);
  }

  /**
   * Busca el libro más probable por igualdad directa, fonética, prefijo o Levenshtein seguro
   */
  findBook(rawBookText) {
    const normalized = this.normalize(this.normalizeBookPrefix(rawBookText));
    if (!normalized) return null;

    if (this.index.has(normalized)) {
      return this.index.get(normalized);
    }

    const matches = this.findBookMatches(rawBookText, 1);
    return matches.length > 0 ? matches[0] : null;
  }

  /**
   * Analiza una cadena de texto y extrae la referencia bíblica (completa o parcial)
   */
  parse(input, version = 'RV1909') {
    if (!input || typeof input !== 'string') {
      return { success: false, error: 'Entrada vacía o inválida' };
    }

    const cleanInput = this.normalizeBookPrefix(input.trim());

    // Expresión regular universal para referencias bíblicas en español (soporta ":" colgante y faltas)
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
