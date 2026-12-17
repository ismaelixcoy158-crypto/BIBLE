const {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('../../main/services/spanish-text-helper.js');
const {
  CHRISTIAN_VOCABULARY_EXPANDED,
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

    // Elegir la línea con más coincidencias directas o fonéticas
    let bestLine = rawLines[0];
    let bestHits = -1;
    for (const line of rawLines) {
      const lineNorm = normalizeSpanishText(line);
      const linePhons = phoneticSpanish(line).split(' ').filter(Boolean);
      let hits = 0;
      for (const qw of queryWords) {
        if (qw.length >= 2 && lineNorm.includes(qw)) hits += 2;
      }
      for (const qp of queryPhonetics) {
        if (!qp || qp.length < 2) continue;
        if (linePhons.some((lp) => lp === qp || (qp.length >= 4 && (lp.startsWith(qp) || levenshteinDistance(qp, lp, 1) <= 1)))) {
          hits += 1.5;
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
   * Búsqueda en Modo Espontáneo en tiempo real (FTS5 + Tildes + Intuición Ortográfica y Fonética)
   * Acepta { favoritesOnly: true } para buscar únicamente dentro de los coros guardados en Favoritos.
   */
  searchSpontaneous(queryText, limit = 50, options = {}) {
    const favoritesOnly = Boolean(options?.favoritesOnly);
    const clean = (queryText || '').trim();
    if (!clean) {
      return (favoritesOnly ? this.getFavorites() : this.getAll()).slice(0, limit);
    }

    const words = normalizeSpanishText(clean).split(' ').filter(Boolean);
    if (words.length === 0) {
      return (favoritesOnly ? this.getFavorites() : this.getAll()).slice(0, limit);
    }

    const meaningfulWords = words.filter((w) => w.length > 2 || !SPANISH_STOPWORDS.has(w));
    const searchWords = meaningfulWords.length > 0 ? meaningfulWords : words;
    const phraseNorm = words.join(' ');
    const queryPhonetics = searchWords.map((w) => phoneticSpanish(w)).filter(Boolean);
    const favFilterClause = favoritesOnly ? 'AND COALESCE(c.is_favorite, 0) = 1' : '';

    const sqlFTS = `
      SELECT c.id, c.title, c.lyrics, c.category_id, cat.name as category_name, 
             cat.color as category_color, c.background, COALESCE(c.is_favorite, 0) as is_favorite,
             snippet(choruses_fts, 1, '<mark class="search-match">', '</mark>', '...', 12) as match_snippet
      FROM choruses_fts
      JOIN choruses c ON c.id = choruses_fts.rowid
      LEFT JOIN chorus_categories cat ON cat.id = c.category_id
      WHERE choruses_fts MATCH ?
      ${favFilterClause}
      ORDER BY bm25(choruses_fts, 10.0, 1.0) ASC
      LIMIT ?
    `;

    const seenIds = new Set();
    const collected = [];
    const appendRows = (rows) => {
      for (const r of rows || []) {
        if (!seenIds.has(r.id)) {
          seenIds.add(r.id);
          collected.push(r);
          if (collected.length >= limit) break;
        }
      }
    };

    // Estrategia 1: FTS5 exacto/prefijo con prioridad fuerte en título
    try {
      const ftsQuery = words.map((w) => `"${w.replace(/"/g, '')}"*`).join(' ');
      if (ftsQuery) {
        appendRows(this.db.prepare(sqlFTS).all(ftsQuery, limit));
      }
    } catch {}

    // Estrategia 2: Coincidencia exacta por LIKE sin requerir token inicial (substrings internos)
    if (collected.length < limit) {
      const likeConditions = words.map(() => '(c.title LIKE ? OR c.lyrics LIKE ?)').join(' AND ');
      const params = [];
      words.forEach((w) => params.push(`%${w}%`, `%${w}%`));
      const firstWord = `%${words[0]}%`;
      try {
        const likeRows = this.db.prepare(`
          SELECT c.id, c.title, c.lyrics, c.category_id, cat.name as category_name,
                 cat.color as category_color, c.background, COALESCE(c.is_favorite, 0) as is_favorite
          FROM choruses c
          LEFT JOIN chorus_categories cat ON cat.id = c.category_id
          WHERE ${likeConditions}
          ${favFilterClause}
          ORDER BY
            CASE WHEN c.title LIKE ? THEN 1 ELSE 2 END,
            c.title ASC
          LIMIT ?
        `).all(...params, firstWord, limit);
        likeRows.forEach((r) => {
          r.match_snippet = this.buildHighlightedSnippet(r.lyrics, words, queryPhonetics);
        });
        appendRows(likeRows);
      } catch {}
    }

    if (collected.length >= limit) {
      return collected.slice(0, limit);
    }

    // Estrategia 3: Búsqueda intuitiva sin tildes, fonética y tolerante a errores tipográficos
    const { entries, phoneticVocab, vocabWords } = this.ensureSearchIndex();
    const candidateMap = new Map();

    const addCandidate = (idx, qIdx, weight, inTitleBonus = 0) => {
      let rec = candidateMap.get(idx);
      if (!rec) {
        rec = { score: 0, matchedMask: new Set() };
        candidateMap.set(idx, rec);
      }
      if (!rec.matchedMask.has(qIdx)) {
        rec.matchedMask.add(qIdx);
        rec.score += weight + inTitleBonus;
      }
    };

    for (let qIdx = 0; qIdx < queryPhonetics.length; qIdx += 1) {
      const qPhon = queryPhonetics[qIdx];
      if (!qPhon) continue;

      const exactList = phoneticVocab.get(qPhon);
      if (exactList) {
        for (let k = 0; k < exactList.length; k += 1) {
          const entryIdx = exactList[k];
          const inTitle = entries[entryIdx].titleTokenSet.has(qPhon) ? 2.5 : 0;
          addCandidate(entryIdx, qIdx, 3.2, inTitle);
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
                const inTitle = entries[entryIdx].titleTokenSet.has(vw) ? 2.0 : 0;
                addCandidate(entryIdx, qIdx, 2.4, inTitle);
              }
            }
            continue;
          }

          if (maxDist > 0 && Math.abs(vw.length - qPhon.length) <= maxDist) {
            const dist = levenshteinDistance(qPhon, vw, maxDist);
            if (dist <= maxDist) {
              const list = phoneticVocab.get(vw);
              if (list) {
                const baseWeight = dist === 1 ? 1.9 : 1.25;
                for (let k = 0; k < list.length; k += 1) {
                  const entryIdx = list[k];
                  const inTitle = entries[entryIdx].titleTokenSet.has(vw) ? 1.8 : 0;
                  addCandidate(entryIdx, qIdx, baseWeight, inTitle);
                }
              }
            }
          }
        }
      }
    }

    const minTokensMatched = queryPhonetics.length >= 3
      ? Math.max(2, Math.ceil(queryPhonetics.length * 0.6))
      : queryPhonetics.length;

    const rankedFuzzy = [];
    for (const [idx, rec] of candidateMap.entries()) {
      if (seenIds.has(entries[idx].row.id)) continue;
      if (favoritesOnly && !entries[idx].row.is_favorite) continue;
      if (rec.matchedMask.size < minTokensMatched) continue;
      const entry = entries[idx];
      let finalScore = rec.score + rec.matchedMask.size * 2;
      if (entry.normTitle.includes(phraseNorm)) finalScore += 12;
      else if (entry.normLyrics.includes(phraseNorm)) finalScore += 6;
      else if (words.some((w) => w.length >= 3 && entry.normTitle.includes(w))) finalScore += 4;
      rankedFuzzy.push({ entry, finalScore });
    }

    // Si frase larga con varios errores tipográficos no alcanzó el umbral estricto, mostrar coincidencias parciales fuertes
    if (rankedFuzzy.length === 0 && queryPhonetics.length >= 2 && collected.length === 0) {
      for (const [idx, rec] of candidateMap.entries()) {
        if (seenIds.has(entries[idx].row.id)) continue;
        if (favoritesOnly && !entries[idx].row.is_favorite) continue;
        if (rec.score >= 2.5) {
          rankedFuzzy.push({ entry: entries[idx], finalScore: rec.score });
        }
      }
    }

    rankedFuzzy.sort((a, b) => b.finalScore - a.finalScore);
    for (const item of rankedFuzzy) {
      if (collected.length >= limit) break;
      const rowCopy = {
        ...item.entry.row,
        match_snippet: this.buildHighlightedSnippet(item.entry.row.lyrics, words, queryPhonetics)
      };
      appendRows([rowCopy]);
    }

    return collected.slice(0, limit);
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
      .replace(/\([^)]*(?:live|vivo|acoustic|ac[uú]stic|remaster|version|versi[oó]n|feat\.?|ft\.?|video|audio|lyric|letra|karaoke|instrumental)[^)]*\)/gi, '')
      .replace(/\[[^\]]*(?:live|vivo|acoustic|ac[uú]stic|remaster|version|versi[oó]n|feat\.?|ft\.?|video|audio|lyric|letra)[^\]]*\]/gi, '')
      .replace(/\s+[-–—]\s+(?:en vivo|live|ac[uú]stico|acoustic|remastered.*|feat\.?.*)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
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
        entry.normLyrics.split(' ').forEach((w) => recordWord(w, 1));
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
      localTitleTokenSet
    };
    return this._onlineLexiconCache;
  }

  /**
   * Evalúa antes de consultar la red si la búsqueda pertenece al ámbito cristiano
   * (título, artista cristiano, himno o fragmento devocional).
   */
  analyzeOnlineQuery(query) {
    const q = (query || '').trim();
    if (!q) {
      return {
        allowed: false,
        reason: 'empty',
        corrected: '',
        changed: false,
        isExplicitlyChristian: false,
        needsChristianContext: true
      };
    }

    const { localTitleTokenSet } = this.ensureOnlineLexicon();
    const { corrected, changed } = this.suggestCorrectedOnlineQuery(q);
    const analysis = analyzeChristianQuery(q, {
      correctedQuery: changed ? corrected : q,
      localTitleTokenSet
    });

    return {
      ...analysis,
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
          path: res.path || ''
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
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#x27;|&#39;/g, "'")
            .trim())
          .filter(Boolean)
          .join('\n\n')
          .replace(/\[(?:Coro|Estribillo|Verso|Puente|Pre-Coro|Intro|Outro|Chorus|Verse|Bridge)[^\]]*\]\n?/gi, '')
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

  async fetchLetrasFallback(queryText, timeoutMs = 2200, { isExplicitlyChristian = false } = {}) {
    const searchSuffix = isExplicitlyChristian ? ' letra' : ' letra cristiana alabanza coro';
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(queryText + searchSuffix)}`;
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
        targetUrl.includes('lacuerda.net');
      if (isTrustedLyricSite && !targetUrls.includes(targetUrl)) {
        targetUrls.push(targetUrl);
        if (targetUrls.length >= 4) break;
      }
    }
    if (targetUrls.length === 0) return [];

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
        const pMatches = [...lHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)];
        let lyrics = pMatches
          .map(p => p[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim())
          .filter(Boolean)
          .join('\n\n');
        lyrics = lyrics
          .replace(/Paga una vez[\s\S]*$/i, '')
          .replace(/Enviada por[\s\S]*$/i, '')
          .replace(/¿Viste algún error\?[\s\S]*$/i, '')
          .trim();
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

    const scored = items.map((item) => {
      const titleNorm = normalizeSpanishText(item.title);
      const cleanTitleNorm = normalizeSpanishText(ChorusesRepository.cleanTrackTitleForLookup(item.title));
      const artistNorm = normalizeSpanishText(item.artist || '');
      const lyricsNorm = normalizeSpanishText(item.lyrics);
      const titlePhon = phoneticSpanish(item.title);
      const lyricsPhon = phoneticSpanish(item.lyrics);

      let score = Math.max(0, scoreCandidateChristianAffinity({
        title: item.title,
        cleanTitle: cleanTitleNorm,
        artist: item.artist
      }));

      if (titleNorm === rawPhraseNorm || titleNorm === corrPhraseNorm || cleanTitleNorm === corrPhraseNorm) {
        score += 65;
      } else if (
        (rawPhraseNorm && (titleNorm.startsWith(rawPhraseNorm) || cleanTitleNorm.startsWith(rawPhraseNorm))) ||
        (corrPhraseNorm && (titleNorm.startsWith(corrPhraseNorm) || cleanTitleNorm.startsWith(corrPhraseNorm)))
      ) {
        score += 42;
      } else if (
        (rawPhraseNorm.length >= 4 && titleNorm.includes(rawPhraseNorm)) ||
        (corrPhraseNorm.length >= 4 && titleNorm.includes(corrPhraseNorm))
      ) {
        score += 28;
      }

      let titleHits = 0;
      let lyricHits = 0;
      for (let i = 0; i < queryPhonetics.length; i += 1) {
        const qp = queryPhonetics[i];
        const kw = effectiveWords[i] || qp;
        if (titleNorm.includes(kw) || titlePhon.includes(qp)) {
          titleHits += 1;
          score += 9;
        } else if (artistNorm.includes(kw)) {
          score += 5;
        }
        if (lyricsNorm.includes(kw) || lyricsPhon.includes(qp)) {
          lyricHits += 1;
          score += 5;
        }
      }

      if (effectiveWords.length > 0 && titleHits === effectiveWords.length) {
        score += 24;
      }
      if (effectiveWords.length > 0 && lyricHits === effectiveWords.length) {
        score += 18;
      }
      if (
        (rawPhraseNorm.length >= 6 && lyricsNorm.includes(rawPhraseNorm)) ||
        (corrPhraseNorm.length >= 6 && lyricsNorm.includes(corrPhraseNorm))
      ) {
        score += 26;
      }
      if (/[áéíóúñ¡¿]/i.test(item.lyrics) || /\b(dios|senor|señor|jesus|jesús|cristo|espiritu|espíritu|aleluya|hosanna)\b/i.test(lyricsNorm)) {
        score += 6;
      }

      const snippet = this.buildHighlightedSnippet(item.lyrics, effectiveWords, queryPhonetics) ||
        item.lyrics.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' / ');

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
    return scored.slice(0, 18).map(({ _score, ...rest }) => rest);
  }

  /**
   * Búsqueda híbrida ultrarrápida y estrictamente cristiana en Internet:
   * - Si la consulta NO pertenece al ámbito cristiano, retorna [] sin hacer peticiones HTTP.
   * - Corrige ortografía y errores fonéticos en <2ms (títulos, fragmentos o ministerios cristianos).
   * - Amplía consultas ambiguas al espectro cristiano completo y verifica cada letra descargada.
   * - Consulta en paralelo LRCLIB, Genius, iTunes y cancioneros web (Letras.com / LaCuerda.net) con caché en RAM.
   */
  async searchOnline(query) {
    const q = (query || '').trim();
    if (!q) return [];

    // Regla estricta: NO consultar Internet si la consulta no es cristiana
    const analysis = this.analyzeOnlineQuery(q);
    if (!analysis.allowed) {
      return [];
    }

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

      // Fase 1 (Paralela): Búsqueda cristiana amplia en LRCLIB + Genius + iTunes
      const itunesPrimaryQuery = isExplicitlyChristian ? discoveryQuery : `${discoveryQuery} cristiana`;
      const stage1Tasks = [
        this.fetchLrclibSearch(q, 2100),
        changed ? this.fetchLrclibSearch(corrected, 2100) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} dios`, 1850) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} cristiana`, 1850) : Promise.resolve([]),
        needsChristianContext ? this.fetchLrclibSearch(`${discoveryQuery} alabanza`, 1850) : Promise.resolve([]),
        this.fetchGeniusCandidates(discoveryQuery, 2100),
        needsChristianContext ? this.fetchGeniusCandidates(`${discoveryQuery} cristiana`, 1850) : Promise.resolve([]),
        this.fetchItunesCandidates(itunesPrimaryQuery, 1650),
        needsChristianContext ? this.fetchItunesCandidates(`${discoveryQuery} alabanza`, 1650) : Promise.resolve([])
      ];

      const [
        lrcRawRes,
        lrcCorrRes,
        lrcDiosRes,
        lrcChristianRes,
        lrcWorshipRes,
        geniusRes,
        geniusChristianRes,
        itunesRes,
        itunesWorshipRes
      ] = await Promise.allSettled(stage1Tasks);

      if (lrcRawRes.status === 'fulfilled') lrcRawRes.value.forEach(addUnique);
      if (lrcCorrRes.status === 'fulfilled') lrcCorrRes.value.forEach(addUnique);
      if (lrcDiosRes.status === 'fulfilled') lrcDiosRes.value.forEach(addUnique);
      if (lrcChristianRes.status === 'fulfilled') lrcChristianRes.value.forEach(addUnique);
      if (lrcWorshipRes.status === 'fulfilled') lrcWorshipRes.value.forEach(addUnique);

      // Priorizar candidatos por afinidad cristiana antes de hidratar letras
      const candList = [];
      const candSeen = new Set();
      const pushCandidate = (cand) => {
        if (!cand?.cleanTitle) return;
        const cleanT = normalizeSpanishText(cand.cleanTitle);
        const cleanA = normalizeSpanishText(ChorusesRepository.cleanArtistForLookup(cand.artist || ''));
        const k = `${cleanT}::${cleanA}`;
        if (seen.has(k) || candSeen.has(k)) return;
        const christianAffinity = scoreCandidateChristianAffinity(cand);
        if (christianAffinity <= -50) return;
        candSeen.add(k);
        candList.push({ ...cand, _christianAffinity: christianAffinity });
      };

      if (geniusRes.status === 'fulfilled') geniusRes.value.forEach(pushCandidate);
      if (geniusChristianRes.status === 'fulfilled') geniusChristianRes.value.forEach(pushCandidate);
      if (itunesRes.status === 'fulfilled') itunesRes.value.forEach(pushCandidate);
      if (itunesWorshipRes.status === 'fulfilled') itunesWorshipRes.value.forEach(pushCandidate);

      candList.sort((a, b) => b._christianAffinity - a._christianAffinity);

      // Fase 2 (Paralela): Hidratar los mejores 6 candidatos cristianos + fallback de cancioneros cristianos
      const topCandidates = candList.slice(0, 6);
      const shouldRunLetrasNow = collected.length < 4;

      const stage2Promises = [
        ...topCandidates.map((cand) => this.hydrateCandidateTrack(cand, 1650)),
        shouldRunLetrasNow ? this.fetchLetrasFallback(discoveryQuery, 2100, { isExplicitlyChristian }) : Promise.resolve([])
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
