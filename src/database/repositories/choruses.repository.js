const {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('../../main/services/spanish-text-helper.js');
const {
  CHRISTIAN_VOCABULARY_EXPANDED,
  stripConversationalLyricPrefix,
  analyzeChristianQuery,
  scoreCandidateChristianAffinity,
  isVerifiedChristianSong
} = require('../../main/services/christian-music-filter.js');

const ONLINE_CACHE_TTL_MS = 10 * 60 * 1000;
const ONLINE_CACHE_MAX_ENTRIES = 100;

/**
 * BIBLE — ChorusesRepository
 * Repositorio de persistencia y búsqueda FTS5 + intuición fonética/ortográfica para Coritos.
 */
class ChorusesRepository {
  constructor(db) {
    this.db = db;
    this._searchIndexCache = null;
    this._onlineLexiconCache = null;
    this._onlineQueryCache = new Map();
    this._onlineInFlight = new Map();
  }

  /**
   * Divide automáticamente la letra en diapositivas legibles
   * @param {string} lyrics Letra completa
   * @returns {string[]} Arreglo de diapositivas
   */
  static splitIntoSlides(lyrics) {
    if (!lyrics || typeof lyrics !== 'string') return [];
    
    // Normalizar posibles saltos literales escapados
    const normalized = lyrics.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n');

    // División por dobles saltos de línea (párrafos / estrofas)
    const paragraphs = normalized
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(p => p.length > 0);

    const slides = [];

    for (const paragraph of paragraphs) {
      const lines = paragraph.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      // Si el párrafo tiene más de 4 líneas, subdividirlo en bloques de 2-4 líneas
      if (lines.length > 4) {
        for (let i = 0; i < lines.length; i += 4) {
          slides.push(lines.slice(i, i + 4).join('\n'));
        }
      } else {
        slides.push(lines.join('\n'));
      }
    }

    return slides.length > 0 ? slides : [lyrics.trim()];
  }

  /**
   * Obtiene todas las categorías disponibles
   */
  getAllCategories() {
    return this.db.prepare('SELECT * FROM chorus_categories ORDER BY id ASC').all();
  }

  /**
   * Obtiene la biblioteca de coritos con filtro opcional de categoría
   */
  getAll(categoryId = null) {
    let sql = `
      SELECT c.id, c.title, c.lyrics, c.category_id, cat.name as category_name, 
             cat.color as category_color, c.background, c.updated_at,
             COALESCE(c.is_favorite, 0) as is_favorite
      FROM choruses c
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
    `;
    const params = [];

    if (categoryId) {
      sql += ' WHERE c.category_id = ?';
      params.push(categoryId);
    }

    sql += ' ORDER BY c.title COLLATE NOCASE ASC';
    return this.db.prepare(sql).all(...params);
  }

  /**
   * Obtiene únicamente los coros marcados como favoritos
   */
  getFavorites() {
    return this.db.prepare(`
      SELECT c.id, c.title, c.lyrics, c.category_id, cat.name as category_name,
             cat.color as category_color, c.background, c.updated_at,
             COALESCE(c.is_favorite, 0) as is_favorite
      FROM choruses c
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
      WHERE COALESCE(c.is_favorite, 0) = 1
      ORDER BY c.title COLLATE NOCASE ASC
    `).all();
  }

  /**
   * Establece explícitamente si un coro pertenece a Favoritos
   */
  setFavorite(id, isFavorite = true) {
    const chId = parseInt(id, 10);
    if (!Number.isInteger(chId) || chId <= 0) {
      throw new Error('Identificador de coro inválido');
    }
    const current = this.getById(chId);
    if (!current) throw new Error('Corito no encontrado');

    const flag = isFavorite ? 1 : 0;
    this.db.prepare(`
      UPDATE choruses
      SET is_favorite = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(flag, chId);

    if (this._searchIndexCache?.entries) {
      const cached = this._searchIndexCache.entries.find((e) => e?.row?.id === chId);
      if (cached) cached.row.is_favorite = flag;
    }

    return this.getById(chId);
  }

  /**
   * Alterna el estado de favorito de un coro
   */
  toggleFavorite(id) {
    const chId = parseInt(id, 10);
    if (!Number.isInteger(chId) || chId <= 0) {
      throw new Error('Identificador de coro inválido');
    }
    const current = this.getById(chId);
    if (!current) throw new Error('Corito no encontrado');
    return this.setFavorite(chId, !current.is_favorite);
  }

  /**
   * Obtiene un corito por ID junto con sus diapositivas calculadas
   */
  getById(id) {
    const chorus = this.db.prepare(`
      SELECT c.*, COALESCE(c.is_favorite, 0) as is_favorite,
             cat.name as category_name, cat.color as category_color
      FROM choruses c
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
      WHERE c.id = ?
    `).get(id);

    if (!chorus) return null;

    let slides = [];
    if (chorus.custom_slides_json) {
      try {
        slides = JSON.parse(chorus.custom_slides_json);
      } catch {
        slides = ChorusesRepository.splitIntoSlides(chorus.lyrics);
      }
    } else {
      slides = ChorusesRepository.splitIntoSlides(chorus.lyrics);
    }

    return {
      ...chorus,
      is_favorite: chorus.is_favorite ? 1 : 0,
      slides
    };
  }

  /**
   * Construye o retorna el índice fonético en RAM para intuición rápida de faltas ortográficas y tildes
   */
  ensureSearchIndex() {
    if (this._searchIndexCache) {
      return this._searchIndexCache;
    }

    const rows = this.db.prepare(`
      SELECT c.id, c.title, c.lyrics, c.category_id, cat.name as category_name,
             cat.color as category_color, c.background, COALESCE(c.is_favorite, 0) as is_favorite
      FROM choruses c
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
      ORDER BY c.title COLLATE NOCASE ASC
    `).all();

    const phoneticVocab = new Map();
    const entries = new Array(rows.length);

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const normTitle = normalizeSpanishText(row.title);
      const normLyrics = normalizeSpanishText(row.lyrics);
      const phoneticTitle = phoneticSpanish(row.title);
      const phoneticLyrics = phoneticSpanish(row.lyrics);
      const normLines = String(row.lyrics || '')
        .split(/\n+/)
        .map((l) => normalizeSpanishText(l))
        .filter(Boolean);
      const phoneticLines = normLines.map((l) => phoneticSpanish(l)).filter(Boolean);

      const titleTokenSet = new Set(phoneticTitle.split(' ').filter(Boolean));
      const allPhonTokens = new Set([
        ...titleTokenSet,
        ...phoneticLyrics.split(' ').filter(Boolean)
      ]);

      for (const token of allPhonTokens) {
        if (!token) continue;
        let list = phoneticVocab.get(token);
        if (!list) {
          list = [];
          phoneticVocab.set(token, list);
        }
        list.push(i);
      }

      entries[i] = {
        row,
        normTitle,
        normLyrics,
        phoneticTitle,
        phoneticLyrics,
        normLines,
        phoneticLines,
        titleTokenSet
      };
    }

    this._searchIndexCache = {
      entries,
      phoneticVocab,
      vocabWords: Array.from(phoneticVocab.keys())
    };
    return this._searchIndexCache;
  }

  /**
   * Escapa caracteres HTML especiales y resalta términos coincidentes en un fragmento de letra
   */
  buildHighlightedSnippet(lyrics, queryWords, queryPhonetics) {
    const rawLines = String(lyrics || '')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) return '';

    const escapeHtml = (str) => String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const fullPhraseNorm = queryWords.length >= 2 ? queryWords.join(' ') : '';
    const fullPhonPhrase = queryPhonetics.length >= 2 ? queryPhonetics.join(' ') : '';

    // Elegir la línea con coincidencia de frase más fiel o más coincidencias directas/fonéticas
    let bestLine = rawLines[0];
    let bestHits = -1;
    for (const line of rawLines) {
      const lineNorm = normalizeSpanishText(line);
      const linePhonStr = phoneticSpanish(line);
      const linePhons = linePhonStr.split(' ').filter(Boolean);
      let hits = 0;
      if (fullPhraseNorm.length >= 4 && lineNorm.includes(fullPhraseNorm)) {
        hits += 14;
      } else if (fullPhonPhrase.length >= 4 && linePhonStr.includes(fullPhonPhrase)) {
        hits += 10;
      }
      for (const qw of queryWords) {
        if (qw.length >= 2 && lineNorm.includes(qw)) hits += 2.2;
      }
      for (const qp of queryPhonetics) {
        if (!qp || qp.length < 2) continue;
        if (linePhons.some((lp) => lp === qp || (qp.length >= 4 && (lp.startsWith(qp) || levenshteinDistance(qp, lp, 1) <= 1)))) {
          hits += 1.6;
        }
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestLine = line;
      }
    }

    const parts = bestLine.split(/([A-Za-zÁÉÍÓÚÜüÑñáéíóú0-9]+)/g);
    return parts.map((part) => {
      if (!part) return '';
      const escaped = escapeHtml(part);
      if (!/[A-Za-zÁÉÍÓÚÜüÑñáéíóú0-9]/.test(part)) return escaped;

      const normPart = normalizeSpanishText(part);
      const phonPart = phoneticSpanish(part);
      const isDirectHit = queryWords.some((qw) => qw.length >= 2 && normPart.includes(qw));
      const isFuzzyHit = !isDirectHit && queryPhonetics.some((qp) => (
        qp.length >= 3 && phonPart && (
          phonPart === qp ||
          (qp.length >= 4 && phonPart.startsWith(qp)) ||
          (qp.length >= 4 && levenshteinDistance(qp, phonPart, qp.length >= 7 ? 2 : 1) <= (qp.length >= 7 ? 2 : 1))
        )
      ));
      return (isDirectHit || isFuzzyHit)
        ? `<mark class="search-match">${escaped}</mark>`
        : escaped;
    }).join('');
  }

  /**
   * Búsqueda unificada por título o por fragmento de letra en coritos locales ("en escrito"):
   * - Soporta frases conversacionales ("la que dice...", "como se llama...")
   * - Combina FTS5, coincidencia exacta/por línea sin tildes y fonética/Levenshtein
   * - Rankea uniformemente coincidencias de nombre/título y coincidencias por verso/línea
   */
  searchSpontaneous(queryText, limit = 50, options = {}) {
    const favoritesOnly = Boolean(options?.favoritesOnly);
    const cleanRaw = (queryText || '').trim();
    if (!cleanRaw) {
      return (favoritesOnly ? this.getFavorites() : this.getAll()).slice(0, limit);
    }

    const strippedClean = stripConversationalLyricPrefix(cleanRaw);
    const clean = strippedClean || cleanRaw;
    const words = normalizeSpanishText(clean).split(' ').filter(Boolean);
    if (words.length === 0) {
      return (favoritesOnly ? this.getFavorites() : this.getAll()).slice(0, limit);
    }

    const meaningfulWords = words.filter((w) => w.length > 2 || !SPANISH_STOPWORDS.has(w));
    const searchWords = meaningfulWords.length > 0 ? meaningfulWords : words;
    const phraseNorm = words.join(' ');
    const queryPhonPhrase = phoneticSpanish(clean);
    const queryPhonetics = searchWords.map((w) => phoneticSpanish(w)).filter(Boolean);
    const favFilterClause = favoritesOnly ? 'AND COALESCE(c.is_favorite, 0) = 1' : '';

    const sqlFTS = `
      SELECT c.id, bm25(choruses_fts, 10.0, 1.0) as fts_rank
      FROM choruses_fts
      JOIN choruses c ON c.id = choruses_fts.rowid
      WHERE choruses_fts MATCH ?
      ${favFilterClause}
      ORDER BY fts_rank ASC
      LIMIT ?
    `;

    // Hints FTS5 rápidos (sin bloquear mejor orden por título/línea de letra en RAM)
    const ftsBonusById = new Map();
    try {
      const ftsQuery = searchWords.map((w) => `"${w.replace(/"/g, '')}"*`).join(' ');
      if (ftsQuery) {
        const ftsRows = this.db.prepare(sqlFTS).all(ftsQuery, Math.max(limit * 2, 80));
        ftsRows.forEach((r, idx) => {
          ftsBonusById.set(r.id, Math.max(2, 18 - idx * 0.4));
        });
      }
    } catch {}

    const { entries, phoneticVocab, vocabWords } = this.ensureSearchIndex();
    const candidateMap = new Map();

    const addCandidate = (idx, qIdx, weight, inTitleBonus = 0) => {
      let rec = candidateMap.get(idx);
      if (!rec) {
        rec = { score: 0, matchedMask: new Set(), directHit: false };
        candidateMap.set(idx, rec);
      }
      if (qIdx !== null && !rec.matchedMask.has(qIdx)) {
        rec.matchedMask.add(qIdx);
        rec.score += weight + inTitleBonus;
      }
    };

    // Escaneo directo en RAM (<2ms) sobre títulos, líneas de letra y subtítulos sin tildes
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (favoritesOnly && !entry.row.is_favorite) continue;

      const hasFtsHit = ftsBonusById.has(entry.row.id);
      const directTitleHit = entry.normTitle.includes(phraseNorm) ||
        (queryPhonPhrase.length >= 4 && entry.phoneticTitle.includes(queryPhonPhrase));
      const directLyricHit = entry.normLyrics.includes(phraseNorm) ||
        (queryPhonPhrase.length >= 4 && entry.phoneticLyrics.includes(queryPhonPhrase));

      if (hasFtsHit || directTitleHit || directLyricHit) {
        let rec = candidateMap.get(i);
        if (!rec) {
          rec = { score: 0, matchedMask: new Set(), directHit: true };
          candidateMap.set(i, rec);
        } else {
          rec.directHit = true;
        }
        if (directTitleHit || directLyricHit) {
          for (let qIdx = 0; qIdx < queryPhonetics.length; qIdx += 1) {
            rec.matchedMask.add(qIdx);
          }
        }
      }
    }

    // Escaneo fonético y difuso (faltas de ortografía / letras cambiadas / prefijos)
    for (let qIdx = 0; qIdx < queryPhonetics.length; qIdx += 1) {
      const qPhon = queryPhonetics[qIdx];
      if (!qPhon) continue;

      const exactList = phoneticVocab.get(qPhon);
      if (exactList) {
        for (let k = 0; k < exactList.length; k += 1) {
          const entryIdx = exactList[k];
          if (favoritesOnly && !entries[entryIdx].row.is_favorite) continue;
          const inTitle = entries[entryIdx].titleTokenSet.has(qPhon) ? 4.0 : 0;
          addCandidate(entryIdx, qIdx, 3.6, inTitle);
        }
      }

      if (qPhon.length >= 3) {
        const maxDist = qPhon.length >= 7 ? 2 : (qPhon.length >= 4 ? 1 : 0);
        for (let v = 0; v < vocabWords.length; v += 1) {
          const vw = vocabWords[v];
          if (vw === qPhon) continue;

          if (qPhon.length >= 4 && vw.startsWith(qPhon)) {
            const list = phoneticVocab.get(vw);
            if (list) {
              for (let k = 0; k < list.length; k += 1) {
                const entryIdx = list[k];
                if (favoritesOnly && !entries[entryIdx].row.is_favorite) continue;
                const inTitle = entries[entryIdx].titleTokenSet.has(vw) ? 3.0 : 0;
                addCandidate(entryIdx, qIdx, 2.8, inTitle);
              }
            }
            continue;
          }

          if (maxDist > 0 && Math.abs(vw.length - qPhon.length) <= maxDist) {
            const dist = levenshteinDistance(qPhon, vw, maxDist);
            if (dist <= maxDist) {
              const list = phoneticVocab.get(vw);
              if (list) {
                const baseWeight = dist === 1 ? 2.2 : 1.4;
                for (let k = 0; k < list.length; k += 1) {
                  const entryIdx = list[k];
                  if (favoritesOnly && !entries[entryIdx].row.is_favorite) continue;
                  const inTitle = entries[entryIdx].titleTokenSet.has(vw) ? 2.4 : 0;
                  addCandidate(entryIdx, qIdx, baseWeight, inTitle);
                }
              }
            }
          }
        }
      }
    }

    const minTokensMatched = queryPhonetics.length >= 4
      ? Math.max(2, Math.ceil(queryPhonetics.length * 0.55))
      : (queryPhonetics.length >= 2 ? 2 : queryPhonetics.length);

    const bigramPairs = [];
    for (let b = 0; b < searchWords.length - 1; b += 1) {
      if (searchWords[b].length >= 2 && searchWords[b + 1].length >= 2) {
        bigramPairs.push(`${searchWords[b]} ${searchWords[b + 1]}`);
      }
    }

    const computeUnifiedScore = (entry, rec) => {
      let score = rec.score + rec.matchedMask.size * 3.5 + (ftsBonusById.get(entry.row.id) || 0);

      // 1. Coincidencias de Título / Nombre
      if (entry.normTitle === phraseNorm) score += 140;
      else if (queryPhonPhrase.length >= 4 && entry.phoneticTitle === queryPhonPhrase) score += 120;
      else if (entry.normTitle.startsWith(phraseNorm)) score += 95;
      else if (queryPhonPhrase.length >= 4 && entry.phoneticTitle.startsWith(queryPhonPhrase)) score += 82;
      else if (phraseNorm.length >= 3 && entry.normTitle.includes(phraseNorm)) score += 75;
      else if (queryPhonPhrase.length >= 4 && entry.phoneticTitle.includes(queryPhonPhrase)) score += 62;

      let titleWordHits = 0;
      for (let i = 0; i < searchWords.length; i += 1) {
        const w = searchWords[i];
        const qp = queryPhonetics[i];
        if ((w.length >= 2 && entry.normTitle.includes(w)) || (qp && entry.phoneticTitle.includes(qp))) {
          titleWordHits += 1;
          score += 10;
        }
      }
      if (searchWords.length >= 2 && titleWordHits === searchWords.length) {
        score += 36;
      }

      // 2. Coincidencias por Fragmento de Letra (por línea completa o cercanía en la misma estrofa)
      let bestLineScore = 0;
      for (let lIdx = 0; lIdx < entry.normLines.length; lIdx += 1) {
        const lineNorm = entry.normLines[lIdx];
        const linePhon = entry.phoneticLines[lIdx] || '';

        if (phraseNorm.length >= 4 && lineNorm.includes(phraseNorm)) {
          bestLineScore = Math.max(bestLineScore, 88);
          break;
        }
        if (queryPhonPhrase.length >= 4 && linePhon.includes(queryPhonPhrase)) {
          bestLineScore = Math.max(bestLineScore, 72);
          continue;
        }
        if (searchWords.length >= 2) {
          let onLine = 0;
          for (let i = 0; i < searchWords.length; i += 1) {
            const w = searchWords[i];
            const qp = queryPhonetics[i];
            if ((w.length >= 2 && lineNorm.includes(w)) || (qp && linePhon.includes(qp))) {
              onLine += 1;
            }
          }
          if (onLine === searchWords.length) {
            bestLineScore = Math.max(bestLineScore, 62);
          } else if (onLine >= 2) {
            bestLineScore = Math.max(bestLineScore, Math.round((onLine / searchWords.length) * 44));
          }
        }
      }
      score += bestLineScore;

      if (bestLineScore < 62 && phraseNorm.length >= 5 && entry.normLyrics.includes(phraseNorm)) {
        score += 50;
      }

      for (const pair of bigramPairs) {
        if (entry.normLyrics.includes(pair)) score += 16;
      }

      return score;
    };

    const ranked = [];
    for (const [idx, rec] of candidateMap.entries()) {
      const entry = entries[idx];
      if (!rec.directHit && rec.matchedMask.size < minTokensMatched) continue;
      ranked.push({
        entry,
        finalScore: computeUnifiedScore(entry, rec)
      });
    }

    // Fallback si frase larga con varios errores no alcanzó el umbral estricto
    if (ranked.length === 0 && queryPhonetics.length >= 2) {
      for (const [idx, rec] of candidateMap.entries()) {
        const entry = entries[idx];
        if (favoritesOnly && !entry.row.is_favorite) continue;
        if (rec.score >= 2.5 || ftsBonusById.has(entry.row.id)) {
          ranked.push({
            entry,
            finalScore: computeUnifiedScore(entry, rec)
          });
        }
      }
    }

    ranked.sort((a, b) => (
      b.finalScore - a.finalScore ||
      a.entry.row.title.localeCompare(b.entry.row.title, 'es', { sensitivity: 'base' })
    ));

    return ranked.slice(0, limit).map(({ entry }) => ({
      ...entry.row,
      match_snippet: this.buildHighlightedSnippet(entry.row.lyrics, words, queryPhonetics)
    }));
  }

  /**
   * Crea un nuevo corito (opcionalmente reutiliza uno existente por título si returnExisting=true)
   */
  create({ title, lyrics, category_id = 1, background = null, custom_slides = null, is_favorite = 0, returnExisting = false }) {
    const trimmedTitle = (title || '').trim();
    const trimmedLyrics = (lyrics || '').trim();
    const favFlag = is_favorite ? 1 : 0;

    if (!trimmedTitle) throw new Error('El título del corito es obligatorio');
    if (!trimmedLyrics) throw new Error('La letra del corito es obligatoria');

    const existing = this.db.prepare(
      'SELECT id FROM choruses WHERE title = ? COLLATE NOCASE LIMIT 1'
    ).get(trimmedTitle);
    if (existing) {
      if (returnExisting) {
        if (favFlag === 1) {
          return this.setFavorite(existing.id, true);
        }
        return this.getById(existing.id);
      }
      throw new Error(`Ya existe un coro con el título "${trimmedTitle}".`);
    }

    let safeCategoryId = null;
    if (category_id !== null && category_id !== undefined) {
      const catExists = this.db.prepare('SELECT id FROM chorus_categories WHERE id = ?').get(category_id);
      if (catExists) {
        safeCategoryId = catExists.id;
      } else {
        const firstCat = this.db.prepare('SELECT id FROM chorus_categories ORDER BY id ASC LIMIT 1').get();
        safeCategoryId = firstCat ? firstCat.id : null;
      }
    }

    const slidesJson = custom_slides ? JSON.stringify(custom_slides) : null;

    const info = this.db.prepare(`
      INSERT INTO choruses (title, lyrics, category_id, background, custom_slides_json, is_favorite)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(trimmedTitle, trimmedLyrics, safeCategoryId, background, slidesJson, favFlag);

    this._searchIndexCache = null;
    this._onlineLexiconCache = null;
    return this.getById(Number(info.lastInsertRowid));
  }

  /**
   * Actualiza un corito existente
   */
  update(id, { title, lyrics, category_id, background, custom_slides }) {
    const current = this.getById(id);
    if (!current) throw new Error('Corito no encontrado');

    const newTitle = title !== undefined ? title.trim() : current.title;
    const newLyrics = lyrics !== undefined ? lyrics.trim() : current.lyrics;
    const newCategory = category_id !== undefined ? category_id : current.category_id;
    const newBackground = background !== undefined ? background : current.background;
    const newSlidesJson = custom_slides !== undefined ? JSON.stringify(custom_slides) : current.custom_slides_json;

    this.db.prepare(`
      UPDATE choruses 
      SET title = ?, lyrics = ?, category_id = ?, background = ?, custom_slides_json = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newTitle, newLyrics, newCategory, newBackground, newSlidesJson, id);

    this._searchIndexCache = null;
    this._onlineLexiconCache = null;
    return this.getById(id);
  }

  /**
   * Elimina un corito
   */
  delete(id) {
    this.db.prepare('DELETE FROM choruses WHERE id = ?').run(id);
    this._searchIndexCache = null;
    this._onlineLexiconCache = null;
    return true;
  }

  // --- REPERTORIO / LISTAS DE CULTO ---

  getPlaylists() {
    return this.db.prepare(`
      SELECT p.*, COUNT(pi.id) as total_items
      FROM chorus_playlists p
      LEFT JOIN chorus_playlist_items pi ON pi.playlist_id = p.id
      GROUP BY p.id
      ORDER BY p.created_at DESC
    `).all();
  }

  createPlaylist(name, serviceDate = null) {
    const clean = (name || '').trim();
    if (!clean) throw new Error('El nombre del repertorio es obligatorio');
    const info = this.db.prepare(`
      INSERT INTO chorus_playlists (name, service_date) 
      VALUES (?, ?)
    `).run(clean, serviceDate || null);
    return { id: info.lastInsertRowid, name: clean, service_date: serviceDate };
  }

  getPlaylistItems(playlistId) {
    return this.db.prepare(`
      SELECT pi.position, c.id, c.title, c.lyrics, c.background,
             COALESCE(c.is_favorite, 0) as is_favorite,
             cat.name as category_name, cat.color as category_color
      FROM chorus_playlist_items pi
      JOIN choruses c ON c.id = pi.chorus_id
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
      WHERE pi.playlist_id = ?
      ORDER BY pi.position ASC
    `).all(playlistId);
  }

  addChorusToPlaylist(playlistId, chorusId) {
    const plId = parseInt(playlistId, 10);
    const chId = parseInt(chorusId, 10);
    if (!Number.isInteger(plId) || plId <= 0) {
      throw new Error('Selecciona un repertorio válido antes de añadir cantos.');
    }
    if (!Number.isInteger(chId) || chId <= 0) {
      throw new Error('El canto debe guardarse en la biblioteca antes de añadirse al repertorio.');
    }

    // Si ya existe en la lista, no duplicar
    const existing = this.db.prepare(
      'SELECT id FROM chorus_playlist_items WHERE playlist_id = ? AND chorus_id = ?'
    ).get(plId, chId);
    if (existing) {
      return this.getPlaylistItems(plId);
    }

    const maxPos = this.db.prepare(
      'SELECT COALESCE(MAX(position), 0) as max_pos FROM chorus_playlist_items WHERE playlist_id = ?'
    ).get(plId).max_pos;

    this.db.prepare(`
      INSERT INTO chorus_playlist_items (playlist_id, chorus_id, position)
      VALUES (?, ?, ?)
    `).run(plId, chId, maxPos + 1);

    return this.getPlaylistItems(plId);
  }

  removeChorusFromPlaylist(playlistId, chorusId) {
    this.db.prepare(`
      DELETE FROM chorus_playlist_items 
      WHERE playlist_id = ? AND chorus_id = ?
    `).run(playlistId, chorusId);

    // Reordenar posiciones secuenciales sin violar UNIQUE (playlist_id, position)
    const remaining = this.db.prepare(
      'SELECT id FROM chorus_playlist_items WHERE playlist_id = ? ORDER BY position ASC'
    ).all(playlistId);

    const updatePos = this.db.prepare('UPDATE chorus_playlist_items SET position = ? WHERE id = ?');
    const transaction = this.db.transaction((items) => {
      items.forEach((item, index) => {
        updatePos.run(-(index + 1), item.id);
      });
      items.forEach((item, index) => {
        updatePos.run(index + 1, item.id);
      });
    });
    transaction(remaining);

    return this.getPlaylistItems(playlistId);
  }

  updatePlaylist(id, { name, serviceDate }) {
    const current = this.db.prepare('SELECT * FROM chorus_playlists WHERE id = ?').get(id);
    if (!current) throw new Error('Repertorio no encontrado');

    const newName = name !== undefined && name !== null ? name.trim() : current.name;
    const newDate = serviceDate !== undefined ? serviceDate : current.service_date;

    if (!newName) throw new Error('El nombre del repertorio es obligatorio');

    this.db.prepare(`
      UPDATE chorus_playlists
      SET name = ?, service_date = ?
      WHERE id = ?
    `).run(newName, newDate, id);

    return { id, name: newName, service_date: newDate };
  }

  reorderPlaylistItem(playlistId, chorusId, direction) {
    const plId = parseInt(playlistId, 10);
    const chId = parseInt(chorusId, 10);
    const items = this.getPlaylistItems(plId);
    const index = items.findIndex(it => Number(it.id) === chId);
    if (index === -1) return items;

    if (direction === 'up' && index > 0) {
      const temp = items[index];
      items[index] = items[index - 1];
      items[index - 1] = temp;
    } else if (direction === 'down' && index < items.length - 1) {
      const temp = items[index];
      items[index] = items[index + 1];
      items[index + 1] = temp;
    } else {
      return items;
    }

    const updatePos = this.db.prepare('UPDATE chorus_playlist_items SET position = ? WHERE playlist_id = ? AND chorus_id = ?');
    const transaction = this.db.transaction((reordered) => {
      // Fase 1: Desplazar a índices negativos para evitar colisiones UNIQUE
      reordered.forEach((item, idx) => {
        updatePos.run(-(idx + 1), plId, item.id);
      });
      // Fase 2: Asignar índices secuenciales 1..N
      reordered.forEach((item, idx) => {
        updatePos.run(idx + 1, plId, item.id);
      });
    });
    transaction(items);

    return this.getPlaylistItems(plId);
  }

  deletePlaylist(playlistId) {
    this.db.prepare('DELETE FROM chorus_playlist_items WHERE playlist_id = ?').run(playlistId);
    this.db.prepare('DELETE FROM chorus_playlists WHERE id = ?').run(playlistId);
    return true;
  }

  static cleanTrackTitleForLookup(title) {
    return String(title || '')
      .replace(/\([^)]*(?:live|vivo|acoustic|ac[uú]stic|remaster|version|versi[oó]n|feat\.?|ft\.?|video|oficial|official|audio|lyric|letra|karaoke|instrumental)[^)]*\)/gi, '')
      .replace(/\[[^\]]*(?:live|vivo|acoustic|ac[uú]stic|remaster|version|versi[oó]n|feat\.?|ft\.?|video|oficial|official|audio|lyric|letra)[^\]]*\]/gi, '')
      .replace(/\s+[-–—]\s+(?:en vivo|live|ac[uú]stico|acoustic|video oficial|official video|remastered.*|feat\.?.*)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  static buildFocusedFragmentSubquery(queryText) {
    const words = normalizeSpanishText(queryText).split(' ').filter(Boolean);
    if (words.length < 4) return '';
    const fillVerbs = new Set(['como', 'cuando', 'donde', 'porque', 'quiero', 'dice', 'creo', 'tengo', 'estoy', 'esta', 'solo', 'todo', 'para']);
    const core = words.filter((w) => w.length >= 3 && !SPANISH_STOPWORDS.has(w) && !fillVerbs.has(w));
    const chosen = (core.length >= 2 ? core : words.filter((w) => !SPANISH_STOPWORDS.has(w))).slice(0, 4);
    const out = chosen.join(' ').trim();
    return out && out !== normalizeSpanishText(queryText) ? out : '';
  }

  static cleanArtistForLookup(artist) {
    return String(artist || '')
      .split(/\s+(?:feat\.?|ft\.?|con|x|&)\s+|[,/]/i)[0]
      .trim();
  }

  ensureOnlineLexicon() {
    if (this._onlineLexiconCache) {
      return this._onlineLexiconCache;
    }

    const freqMap = new Map();
    const localTitleTokenSet = new Set();
    const localLyricTokenSet = new Set();
    const recordWord = (rawWord, bonus = 1) => {
      const norm = normalizeSpanishText(rawWord);
      if (!norm || norm.includes(' ') || norm.length < 3 || SPANISH_STOPWORDS.has(norm)) return;
      freqMap.set(norm, (freqMap.get(norm) || 0) + bonus);
    };

    try {
      const { entries } = this.ensureSearchIndex();
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        entry.normTitle.split(' ').forEach((w) => {
          recordWord(w, 6);
          if (w.length >= 4 && !SPANISH_STOPWORDS.has(w)) {
            localTitleTokenSet.add(w);
            const wp = phoneticSpanish(w);
            if (wp) localTitleTokenSet.add(wp);
          }
        });
        entry.normLyrics.split(' ').forEach((w) => {
          recordWord(w, 1);
          if (w.length >= 5 && !SPANISH_STOPWORDS.has(w)) {
            localLyricTokenSet.add(w);
            const wp = phoneticSpanish(w);
            if (wp) localLyricTokenSet.add(wp);
          }
        });
      }
    } catch {}

    for (const w of CHRISTIAN_VOCABULARY_EXPANDED) {
      recordWord(w, 8);
    }

    const exactNormSet = new Set(freqMap.keys());
    const phoneticToBestWord = new Map();
    const sortedWords = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);

    for (const [normWord] of sortedWords) {
      const qp = phoneticSpanish(normWord);
      if (qp && !phoneticToBestWord.has(qp)) {
        phoneticToBestWord.set(qp, normWord);
      }
    }

    this._onlineLexiconCache = {
      exactNormSet,
      phoneticToBestWord,
      phoneticKeys: Array.from(phoneticToBestWord.keys()),
      localTitleTokenSet,
      localLyricTokenSet
    };
    return this._onlineLexiconCache;
  }

  /**
   * Evalúa antes de consultar la red si la búsqueda pertenece al ámbito cristiano
   * (título, artista cristiano, himno o fragmento devocional).
   */
  analyzeOnlineQuery(query) {
    const raw = (query || '').trim();
    const q = stripConversationalLyricPrefix(raw) || raw;
    if (!q) {
      return {
        cleanedQuery: '',
        allowed: false,
        reason: 'empty',
        corrected: '',
        changed: false,
        isExplicitlyChristian: false,
        needsChristianContext: true
      };
    }

    const { localTitleTokenSet, localLyricTokenSet } = this.ensureOnlineLexicon();
    const { corrected, changed } = this.suggestCorrectedOnlineQuery(q);
    const analysis = analyzeChristianQuery(q, {
      correctedQuery: changed ? corrected : q,
      localTitleTokenSet,
      localLyricTokenSet
    });

    return {
      ...analysis,
      cleanedQuery: q,
      corrected: changed ? corrected : q,
      changed
    };
  }

  isChristianQuery(query) {
    return this.analyzeOnlineQuery(query);
  }

  /**
   * Corrige instantáneamente errores ortográficos y fonéticos comunes en consultas hacia Internet
   * (ej. "ermoso erres" -> "hermoso eres", "alavansa orasion" -> "alabanza oracion").
   */
  suggestCorrectedOnlineQuery(query) {
    const rawNorm = normalizeSpanishText(query);
    if (!rawNorm) return { corrected: '', changed: false };

    const { exactNormSet, phoneticToBestWord, phoneticKeys } = this.ensureOnlineLexicon();
    const rawTokens = rawNorm.split(' ').filter(Boolean);
    let changed = false;

    const correctedTokens = rawTokens.map((w) => {
      if (w.length < 3 || SPANISH_STOPWORDS.has(w) || exactNormSet.has(w)) {
        return w;
      }

      const qp = phoneticSpanish(w);
      if (!qp) return w;

      const directPhon = phoneticToBestWord.get(qp);
      if (directPhon) {
        if (directPhon !== w) changed = true;
        return directPhon;
      }

      if (qp.length >= 5) {
        const maxDist = 1;
        let bestPhon = null;
        for (let i = 0; i < phoneticKeys.length; i += 1) {
          const pk = phoneticKeys[i];
          if (pk[0] !== qp[0]) continue;
          if (Math.abs(pk.length - qp.length) > maxDist) continue;
          if (levenshteinDistance(qp, pk, maxDist) === 1) {
            bestPhon = pk;
            break;
          }
        }
        if (bestPhon) {
          const mapped = phoneticToBestWord.get(bestPhon);
          if (mapped && mapped !== w) {
            changed = true;
            return mapped;
          }
        }
      }

      return w;
    });

    const corrected = correctedTokens.join(' ').trim();
    return { corrected, changed: changed && corrected !== rawNorm };
  }

  getCachedOnlineResults(cacheKey) {
    const entry = this._onlineQueryCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > ONLINE_CACHE_TTL_MS) {
      this._onlineQueryCache.delete(cacheKey);
      return null;
    }
    return entry.results;
  }

  setCachedOnlineResults(cacheKey, results) {
    if (this._onlineQueryCache.size >= ONLINE_CACHE_MAX_ENTRIES) {
      const oldestKey = this._onlineQueryCache.keys().next().value;
      if (oldestKey !== undefined) {
        this._onlineQueryCache.delete(oldestKey);
      }
    }
    this._onlineQueryCache.set(cacheKey, {
      timestamp: Date.now(),
      results
    });
  }

  async fetchJsonFast(url, timeoutMs = 2200, headers = {}) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async fetchTextFast(url, timeoutMs = 2200, headers = {}) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers
      });
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  }

  async fetchLrclibSearch(queryText, timeoutMs = 2200) {
    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(queryText)}`;
    const data = await this.fetchJsonFast(url, timeoutMs, {
      'User-Agent': 'BIBLE-Church-Media-System/1.0'
    });
    if (!Array.isArray(data)) return [];
    const items = [];
    for (const it of data) {
      if (!it || (!it.plainLyrics && !it.syncedLyrics)) continue;
      const lyrics = (it.plainLyrics || it.syncedLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, '')).trim();
      if (lyrics && it.trackName) {
        items.push({
          title: it.trackName,
          artist: it.artistName || '',
          album: it.albumName || '',
          lyrics
        });
      }
      if (items.length >= 12) break;
    }
    return items;
  }

  async fetchGeniusCandidates(queryText, timeoutMs = 2200) {
    const url = `https://genius.com/api/search/multi?q=${encodeURIComponent(queryText)}`;
    const genData = await this.fetchJsonFast(url, timeoutMs, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
    });
    if (!genData?.response?.sections) return [];
    const candidates = [];
    const seenCand = new Set();
    for (const sec of genData.response.sections) {
      const isLyricSection = sec.type === 'lyric' || sec.type === 'top_hit';
      for (const h of sec.hits || []) {
        const res = h?.result;
        if (!res?.title) continue;
        const cleanTitle = ChorusesRepository.cleanTrackTitleForLookup(res.title) || res.title.trim();
        const artist = res.primary_artist?.name || '';
        const k = `${normalizeSpanishText(cleanTitle)}::${normalizeSpanishText(ChorusesRepository.cleanArtistForLookup(artist))}`;
        if (seenCand.has(k)) continue;
        seenCand.add(k);
        candidates.push({
          title: res.title.trim(),
          cleanTitle,
          artist: artist.trim(),
          path: res.path || '',
          fromLyricHit: isLyricSection
        });
      }
    }
    return candidates;
  }

  async fetchItunesCandidates(queryText, timeoutMs = 1700) {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(queryText)}&entity=song&limit=6&lang=es_mx`;
    const data = await this.fetchJsonFast(url, timeoutMs, {
      'User-Agent': 'BIBLE-Church-Media-System/1.0'
    });
    if (!Array.isArray(data?.results)) return [];
    return data.results
      .filter((r) => r?.trackName)
      .map((r) => ({
        title: String(r.trackName).trim(),
        cleanTitle: ChorusesRepository.cleanTrackTitleForLookup(r.trackName) || String(r.trackName).trim(),
        artist: String(r.artistName || '').trim(),
        path: ''
      }));
  }

  async hydrateCandidateTrack(cand, timeoutMs = 1700) {
    const cleanTitle = cand.cleanTitle || cand.title;
    const cleanArtist = ChorusesRepository.cleanArtistForLookup(cand.artist);

    // Intentar LRCLIB (con título limpio + artista) y lyrics.ovh en paralelo para máxima velocidad
    const trackParams = new URLSearchParams({ track_name: cleanTitle });
    if (cleanArtist) trackParams.set('artist_name', cleanArtist);

    const lrclibPromise = this.fetchJsonFast(
      `https://lrclib.net/api/search?${trackParams.toString()}`,
      timeoutMs,
      { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
    );

    const lyricsOvhPromise = cleanArtist
      ? this.fetchJsonFast(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`,
        timeoutMs,
        { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
      )
      : Promise.resolve(null);

    const lrcTitleOnlyPromise = (cleanArtist && cleanTitle.length >= 4)
      ? this.fetchJsonFast(
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}`,
        timeoutMs,
        { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
      )
      : Promise.resolve(null);

    const [lrcRes, ovhRes, lrcTitleRes] = await Promise.allSettled([
      lrclibPromise,
      lyricsOvhPromise,
      lrcTitleOnlyPromise
    ]);

    const pickFromLrcArray = (arr) => {
      if (!Array.isArray(arr)) return null;
      for (const it of arr) {
        if (!it || (!it.plainLyrics && !it.syncedLyrics)) continue;
        const lyrics = (it.plainLyrics || it.syncedLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, '')).trim();
        if (lyrics) {
          return {
            title: it.trackName || cand.title,
            artist: it.artistName || cand.artist || '',
            album: it.albumName || '',
            lyrics
          };
        }
      }
      return null;
    };

    const hit1 = lrcRes.status === 'fulfilled' ? pickFromLrcArray(lrcRes.value) : null;
    if (hit1) return hit1;

    if (ovhRes.status === 'fulfilled' && ovhRes.value?.lyrics) {
      const ovhLyrics = String(ovhRes.value.lyrics).trim();
      if (ovhLyrics) {
        return {
          title: cand.title,
          artist: cand.artist || '',
          album: '',
          lyrics: ovhLyrics
        };
      }
    }

    const hitTitleOnly = lrcTitleRes.status === 'fulfilled' ? pickFromLrcArray(lrcTitleRes.value) : null;
    if (hitTitleOnly) return hitTitleOnly;

    if (cand.path && String(cand.path).startsWith('/')) {
      const genPage = await this.fetchTextFast(`https://genius.com${cand.path}`, 1800, {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      });
      if (genPage) {
        const blocks = [...genPage.matchAll(/<div[^>]*data-lyrics-container="true"[^>]*>([\s\S]*?)<\/div>/gi)];
        const rawText = blocks
          .map((m) => m[1]
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&quot;/gi, '"')
            .replace(/&#x27;|&#39;|&rsquo;|&lsquo;/gi, "'")
            .replace(/&ldquo;|&rdquo;/gi, '"')
            .replace(/&hellip;/gi, '...')
            .trim())
          .filter(Boolean)
          .join('\n\n')
          .replace(/\[(?:Coro|Estribillo|Verso|Puente|Pre-?Coro|Pre-?Chorus|Pre-?Estribillo|Refr[aá]n|Intro|Outro|Final|Tag|Interludio|Chorus|Verse|Bridge)[^\]]*\]\n?/gi, '')
          .trim();
        if (rawText) {
          return {
            title: cand.title,
            artist: cand.artist || '',
            album: '',
            lyrics: rawText
          };
        }
      }
    }

    return null;
  }

  async fetchLetrasFallback(queryText, timeoutMs = 2200, { isExplicitlyChristian = false, exactPhraseSearch = false } = {}) {
    const cleanQ = String(queryText || '').trim();
    const ddgQuery = exactPhraseSearch
      ? `"${cleanQ}" letra cristiana`
      : (isExplicitlyChristian ? `${cleanQ} letra` : `${cleanQ} letra cristiana alabanza coro`);
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(ddgQuery)}`;
    const html = await this.fetchTextFast(ddgUrl, timeoutMs, {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html',
      'Accept-Language': 'es-ES,es;q=0.9'
    });
    if (!html) return [];

    const urlMatches = [...html.matchAll(/class="result__(?:url|a)"[^>]*href="([^"]+)"/g)];
    const targetUrls = [];
    for (const um of urlMatches) {
      const rawUrl = um[1];
      const uddgMatch = rawUrl.match(/uddg=([^&]+)/);
      const targetUrl = uddgMatch ? decodeURIComponent(uddgMatch[1]) : rawUrl;
      const isTrustedLyricSite = targetUrl.includes('letras.com') ||
        targetUrl.includes('letras.mus.br') ||
        targetUrl.includes('lacuerda.net') ||
        targetUrl.includes('musica.com');
      if (isTrustedLyricSite && !targetUrls.includes(targetUrl)) {
        targetUrls.push(targetUrl);
        if (targetUrls.length >= 4) break;
      }
    }
    if (targetUrls.length === 0) return [];

    const extractLyricsFromHtml = (lHtml) => {
      const containerMatch = lHtml.match(/<div[^>]*class="[^"]*(?:lyric-original|cnt-letra)[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
        lHtml.match(/<div[^>]*id="t_body"[^>]*>([\s\S]*?)<\/div>/i);
      const scopeHtml = containerMatch ? containerMatch[1] : lHtml;
      const pMatches = [...scopeHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
      let rawLyrics = '';
      if (pMatches.length > 0) {
        rawLyrics = pMatches
          .map((p) => p[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim())
          .filter(Boolean)
          .join('\n\n');
      } else if (containerMatch) {
        rawLyrics = containerMatch[1]
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .trim();
      }
      return rawLyrics
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#x27;|&#39;/gi, "'")
        .replace(/Paga una vez[\s\S]*$/i, '')
        .replace(/Enviada por[\s\S]*$/i, '')
        .replace(/¿Viste algún error\?[\s\S]*$/i, '')
        .trim();
    };

    const letrasLookups = await Promise.allSettled(
      targetUrls.map(async (targetUrl) => {
        const lHtml = await this.fetchTextFast(targetUrl, 2000, {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
        });
        if (!lHtml) return null;
        const h1Match = lHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const h2Match = lHtml.match(/<h2[^>]*class="[^"]*(?:subtitle|artist|textStyle-secondary)[^"]*"[^>]*>([\s\S]*?)<\/h2>/i) ||
          lHtml.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
        const title = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').trim() : queryText;
        const parsedArtist = h2Match ? h2Match[1].replace(/<[^>]+>/g, '').trim() : '';
        const artist = parsedArtist && parsedArtist.length <= 60 ? parsedArtist : 'Cancionero Cristiano';
        const lyrics = extractLyricsFromHtml(lHtml);
        return lyrics ? { title, artist, album: 'Música Cristiana', lyrics } : null;
      })
    );

    const out = [];
    for (const outcome of letrasLookups) {
      if (outcome.status === 'fulfilled' && outcome.value) {
        out.push(outcome.value);
      }
    }
    return out;
  }

  scoreAndFormatOnlineResults(items, rawQuery, correctedQuery = '') {
    const baseQuery = correctedQuery || rawQuery;
    const rawWords = normalizeSpanishText(rawQuery).split(' ').filter(Boolean);
    const corrWords = normalizeSpanishText(baseQuery).split(' ').filter(Boolean);
    const combinedWords = Array.from(new Set([...rawWords, ...corrWords])).filter(
      (w) => w.length >= 2 && !SPANISH_STOPWORDS.has(w)
    );
    const effectiveWords = combinedWords.length > 0 ? combinedWords : rawWords;
    const queryPhonetics = effectiveWords.map((w) => phoneticSpanish(w)).filter(Boolean);
    const rawPhraseNorm = normalizeSpanishText(rawQuery);
    const corrPhraseNorm = normalizeSpanishText(baseQuery);
    const rawPhonPhrase = phoneticSpanish(rawQuery);
    const corrPhonPhrase = phoneticSpanish(baseQuery);

    const bigramPairs = [];
    for (let b = 0; b < effectiveWords.length - 1; b += 1) {
      if (effectiveWords[b].length >= 2 && effectiveWords[b + 1].length >= 2) {
        bigramPairs.push(`${effectiveWords[b]} ${effectiveWords[b + 1]}`);
      }
    }

    const scored = items.map((item) => {
      const titleNorm = normalizeSpanishText(item.title);
      const cleanTitleNorm = normalizeSpanishText(ChorusesRepository.cleanTrackTitleForLookup(item.title));
      const artistNorm = normalizeSpanishText(item.artist || '');
      const lyricsNorm = normalizeSpanishText(item.lyrics);
      const titlePhon = phoneticSpanish(item.title);
      const lyricsPhon = phoneticSpanish(item.lyrics);
      const rawLines = String(item.lyrics || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const normLines = rawLines.map((l) => normalizeSpanishText(l));
      const phonLines = normLines.map((l) => phoneticSpanish(l));

      let score = Math.max(0, scoreCandidateChristianAffinity({
        title: item.title,
        cleanTitle: cleanTitleNorm,
        artist: item.artist
      }));

      // 1. Puntuación fuerte por Nombre / Título
      if (titleNorm === rawPhraseNorm || titleNorm === corrPhraseNorm || cleanTitleNorm === corrPhraseNorm) {
        score += 80;
      } else if (
        (rawPhonPhrase.length >= 4 && titlePhon === rawPhonPhrase) ||
        (corrPhonPhrase.length >= 4 && titlePhon === corrPhonPhrase)
      ) {
        score += 72;
      } else if (
        (rawPhraseNorm && (titleNorm.startsWith(rawPhraseNorm) || cleanTitleNorm.startsWith(rawPhraseNorm))) ||
        (corrPhraseNorm && (titleNorm.startsWith(corrPhraseNorm) || cleanTitleNorm.startsWith(corrPhraseNorm)))
      ) {
        score += 52;
      } else if (
        (rawPhraseNorm.length >= 4 && titleNorm.includes(rawPhraseNorm)) ||
        (corrPhraseNorm.length >= 4 && titleNorm.includes(corrPhraseNorm))
      ) {
        score += 34;
      }

      if (artistNorm && ((rawPhraseNorm.length >= 4 && artistNorm.includes(rawPhraseNorm)) || (corrPhraseNorm.length >= 4 && artistNorm.includes(corrPhraseNorm)))) {
        score += 30;
      }

      // 2. Puntuación fuerte por Fragmento de Letra (cuando el usuario no sabe el nombre)
      let bestLineScore = 0;
      for (let lIdx = 0; lIdx < normLines.length; lIdx += 1) {
        const lNorm = normLines[lIdx];
        const lPhon = phonLines[lIdx] || '';
        if (
          (rawPhraseNorm.length >= 4 && lNorm.includes(rawPhraseNorm)) ||
          (corrPhraseNorm.length >= 4 && lNorm.includes(corrPhraseNorm))
        ) {
          bestLineScore = Math.max(bestLineScore, 76);
          break;
        }
        if (
          (rawPhonPhrase.length >= 4 && lPhon.includes(rawPhonPhrase)) ||
          (corrPhonPhrase.length >= 4 && lPhon.includes(corrPhonPhrase))
        ) {
          bestLineScore = Math.max(bestLineScore, 60);
          continue;
        }
        if (effectiveWords.length >= 2) {
          let onLine = 0;
          for (let i = 0; i < effectiveWords.length; i += 1) {
            const kw = effectiveWords[i];
            const qp = queryPhonetics[i];
            if ((kw && lNorm.includes(kw)) || (qp && lPhon.includes(qp))) {
              onLine += 1;
            }
          }
          if (onLine === effectiveWords.length) {
            bestLineScore = Math.max(bestLineScore, 56);
          } else if (onLine >= 2) {
            bestLineScore = Math.max(bestLineScore, Math.round((onLine / effectiveWords.length) * 38));
          }
        }
      }
      score += bestLineScore;

      let titleHits = 0;
      let lyricHits = 0;
      for (let i = 0; i < queryPhonetics.length; i += 1) {
        const qp = queryPhonetics[i];
        const kw = effectiveWords[i] || qp;
        if (titleNorm.includes(kw) || titlePhon.includes(qp)) {
          titleHits += 1;
          score += 10;
        } else if (artistNorm.includes(kw)) {
          score += 5;
        }
        if (lyricsNorm.includes(kw) || lyricsPhon.includes(qp)) {
          lyricHits += 1;
          score += 6;
        }
      }

      if (effectiveWords.length > 0 && titleHits === effectiveWords.length) {
        score += 26;
      }
      if (effectiveWords.length > 0 && lyricHits === effectiveWords.length) {
        score += 20;
      }
      if (
        bestLineScore < 56 &&
        ((rawPhraseNorm.length >= 6 && lyricsNorm.includes(rawPhraseNorm)) ||
         (corrPhraseNorm.length >= 6 && lyricsNorm.includes(corrPhraseNorm)))
      ) {
        score += 28;
      }
      for (const pair of bigramPairs) {
        if (lyricsNorm.includes(pair)) score += 14;
      }
      if (/[áéíóúñ¡¿]/i.test(item.lyrics) || /\b(dios|senor|señor|jesus|jesús|cristo|espiritu|espíritu|aleluya|hosanna)\b/i.test(lyricsNorm)) {
        score += 6;
      }

      const snippet = this.buildHighlightedSnippet(item.lyrics, effectiveWords, queryPhonetics) ||
        rawLines.slice(0, 3).join(' / ');

      return {
        title: item.title.trim(),
        artist: (item.artist || '').trim(),
        album: (item.album || '').trim(),
        lyrics: item.lyrics.trim(),
        slides: ChorusesRepository.splitIntoSlides(item.lyrics),
        match_snippet: snippet,
        isOnline: true,
        _score: score
      };
    });

    scored.sort((a, b) => b._score - a._score);
    return scored.slice(0, 20).map(({ _score, ...rest }) => rest);
  }

  /**
   * Búsqueda híbrida ultrarrápida y estrictamente cristiana en Internet:
   * - Si la consulta NO pertenece al ámbito cristiano, retorna [] sin hacer peticiones HTTP.
   * - Corrige ortografía, limpia muletillas ("la que dice...") y busca tanto por título como por fragmentos.
   * - Amplía consultas ambiguas al espectro cristiano completo y verifica cada letra descargada.
   * - Consulta en paralelo LRCLIB, Genius (títulos + sección lyric), iTunes y cancioneros web con caché en RAM.
   */
  async searchOnline(query) {
    const rawInput = (query || '').trim();
    if (!rawInput) return [];

    // Regla estricta: NO consultar Internet si la consulta no es cristiana
    const analysis = this.analyzeOnlineQuery(rawInput);
    if (!analysis.allowed) {
      return [];
    }

    const q = analysis.cleanedQuery || rawInput;
    const cacheKey = normalizeSpanishText(q) || q.toLowerCase();
    const cached = this.getCachedOnlineResults(cacheKey);
    if (cached) {
      return cached.map((item) => ({ ...item }));
    }

    if (this._onlineInFlight.has(cacheKey)) {
      const shared = await this._onlineInFlight.get(cacheKey);
      return shared.map((item) => ({ ...item }));
    }

    const executeSearch = async () => {
      const { corrected, changed, isExplicitlyChristian, needsChristianContext } = analysis;
      const discoveryQuery = changed ? corrected : q;
      const coreFragmentQuery = ChorusesRepository.buildFocusedFragmentSubquery(discoveryQuery);

      const seen = new Set();
      const collected = [];
      const addUnique = (item) => {
        if (!item?.title || !item?.lyrics) return;
        // Verificación estricta post-descarga: descartar cualquier canción secular
        if (!isVerifiedChristianSong(item)) return;
        const cleanT = normalizeSpanishText(ChorusesRepository.cleanTrackTitleForLookup(item.title) || item.title);
        const cleanA = normalizeSpanishText(ChorusesRepository.cleanArtistForLookup(item.artist || ''));
        const dedupeKey = `${cleanT}::${cleanA}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        collected.push(item);
      };

      // Fase 1 (Paralela): Búsqueda cristiana amplia por título y por fragmento de letra
      const itunesPrimaryQuery = isExplicitlyChristian ? discoveryQuery : `${discoveryQuery} cristiana`;
      const stage1Tasks = [
        this.fetchLrclibSearch(q, 2100),
        changed ? this.fetchLrclibSearch(corrected, 2100) : Promise.resolve([]),
        coreFragmentQuery ? this.fetchLrclibSearch(coreFragmentQuery, 1900) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} dios`, 1850) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} cristiana`, 1850) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} alabanza`, 1850) : Promise.resolve([]),
        this.fetchGeniusCandidates(discoveryQuery, 2100),
        coreFragmentQuery ? this.fetchGeniusCandidates(coreFragmentQuery, 1900) : Promise.resolve([]),
        needsChristianContext ? this.fetchGeniusCandidates(`${discoveryQuery} cristiana`, 1850) : Promise.resolve([]),
        this.fetchItunesCandidates(itunesPrimaryQuery, 1650),
        needsChristianContext ? this.fetchItunesCandidates(`${discoveryQuery} alabanza`, 1650) : Promise.resolve([])
      ];

      const [
        lrcRawRes,
        lrcCorrRes,
        lrcCoreRes,
        lrcDiosRes,
        lrcChristianRes,
        lrcWorshipRes,
        geniusRes,
        geniusCoreRes,
        geniusChristianRes,
        itunesRes,
        itunesWorshipRes
      ] = await Promise.allSettled(stage1Tasks);

      if (lrcRawRes.status === 'fulfilled') lrcRawRes.value.forEach(addUnique);
      if (lrcCorrRes.status === 'fulfilled') lrcCorrRes.value.forEach(addUnique);
      if (lrcCoreRes.status === 'fulfilled') lrcCoreRes.value.forEach(addUnique);
      if (lrcDiosRes.status === 'fulfilled') lrcDiosRes.value.forEach(addUnique);
      if (lrcChristianRes.status === 'fulfilled') lrcChristianRes.value.forEach(addUnique);
      if (lrcWorshipRes.status === 'fulfilled') lrcWorshipRes.value.forEach(addUnique);

      // Priorizar candidatos por afinidad cristiana + coincidencias de letra antes de hidratar
      const candList = [];
      const candSeen = new Set();
      const pushCandidate = (cand) => {
        if (!cand?.cleanTitle) return;
        const cleanT = normalizeSpanishText(cand.cleanTitle);
        const cleanA = normalizeSpanishText(ChorusesRepository.cleanArtistForLookup(cand.artist || ''));
        const k = `${cleanT}::${cleanA}`;
        if (seen.has(k) || candSeen.has(k)) return;
        const christianAffinity = scoreCandidateChristianAffinity(cand) + (cand.fromLyricHit ? 18 : 0);
        if (christianAffinity <= -50) return;
        candSeen.add(k);
        candList.push({ ...cand, _christianAffinity: christianAffinity });
      };

      if (geniusRes.status === 'fulfilled') geniusRes.value.forEach(pushCandidate);
      if (geniusCoreRes.status === 'fulfilled') geniusCoreRes.value.forEach(pushCandidate);
      if (geniusChristianRes.status === 'fulfilled') geniusChristianRes.value.forEach(pushCandidate);
      if (itunesRes.status === 'fulfilled') itunesRes.value.forEach(pushCandidate);
      if (itunesWorshipRes.status === 'fulfilled') itunesWorshipRes.value.forEach(pushCandidate);

      candList.sort((a, b) => b._christianAffinity - a._christianAffinity);

      // Fase 2 (Paralela): Hidratar los mejores 8 candidatos cristianos + respaldo web por frase y cancioneros
      const topCandidates = candList.slice(0, 8);
      const discNorm = normalizeSpanishText(discoveryQuery);
      const hasStrongStage1Match = collected.some((item) => {
        const t = normalizeSpanishText(item.title);
        const l = normalizeSpanishText(item.lyrics);
        return (discNorm.length >= 4 && (t.includes(discNorm) || l.includes(discNorm)));
      });
      const shouldRunLetrasNow = collected.length < 5 || !hasStrongStage1Match;
      const shouldRunExactQuoteLetras = discNorm.split(' ').filter(Boolean).length >= 3;

      const stage2Promises = [
        ...topCandidates.map((cand) => this.hydrateCandidateTrack(cand, 1750)),
        shouldRunLetrasNow ? this.fetchLetrasFallback(discoveryQuery, 2100, { isExplicitlyChristian }) : Promise.resolve([]),
        (shouldRunLetrasNow && shouldRunExactQuoteLetras)
          ? this.fetchLetrasFallback(discoveryQuery, 2100, { isExplicitlyChristian, exactPhraseSearch: true })
          : Promise.resolve([])
      ];

      if (stage2Promises.length > 0) {
        const outcomes = await Promise.allSettled(stage2Promises);
        outcomes.forEach((out) => {
          if (out.status !== 'fulfilled' || !out.value) return;
          if (Array.isArray(out.value)) {
            out.value.forEach(addUnique);
          } else {
            addUnique(out.value);
          }
        });
      }

      if (collected.length === 0 && !shouldRunLetrasNow) {
        const letrasBackup = await this.fetchLetrasFallback(discoveryQuery, 2100, { isExplicitlyChristian });
        letrasBackup.forEach(addUnique);
      }

      const ranked = this.scoreAndFormatOnlineResults(collected, q, changed ? corrected : '');
      if (ranked.length > 0) {
        this.setCachedOnlineResults(cacheKey, ranked);
      }
      return ranked;
    };

    const inFlightPromise = executeSearch().finally(() => {
      this._onlineInFlight.delete(cacheKey);
    });
    this._onlineInFlight.set(cacheKey, inFlightPromise);

    const out = await inFlightPromise;
    return out.map((item) => ({ ...item }));
  }
}

module.exports = ChorusesRepository;
