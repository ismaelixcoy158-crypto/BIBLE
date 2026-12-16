const {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('../../main/services/spanish-text-helper.js');

/**
 * BIBLE — ChorusesRepository
 * Repositorio de persistencia y búsqueda FTS5 + intuición fonética/ortográfica para Coritos.
 */
class ChorusesRepository {
  constructor(db) {
    this.db = db;
    this._searchIndexCache = null;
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
    return this.getById(id);
  }

  /**
   * Elimina un corito
   */
  delete(id) {
    this.db.prepare('DELETE FROM choruses WHERE id = ?').run(id);
    this._searchIndexCache = null;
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

  /**
   * Búsqueda híbrida en línea de letras de alabanzas y cantos cristianos en internet
   * Funciona tanto por NOMBRE/TÍTULO como por cualquier FRASE DE LA LETRA.
   * Retorna una lista de cantos encontrados con letra completa formateada en diapositivas.
   */
  async searchOnline(query) {
    const q = (query || '').trim();
    if (!q) return [];

    const seen = new Set();
    const results = [];

    const addResult = (item) => {
      if (!item.title || !item.lyrics) return;
      const key = `${item.title.toLowerCase().trim()}::${(item.artist || '').toLowerCase().trim()}`;
      if (seen.has(key)) return;
      seen.add(key);

      const lines = item.lyrics.split('\n').map(l => l.trim()).filter(Boolean);
      const snippet = lines.slice(0, 3).join(' / ');
      const slides = ChorusesRepository.splitIntoSlides(item.lyrics);

      results.push({
        title: item.title.trim(),
        artist: (item.artist || '').trim(),
        album: (item.album || '').trim(),
        lyrics: item.lyrics.trim(),
        slides,
        match_snippet: snippet,
        isOnline: true
      });
    };

    // 1. Búsqueda directa en LRCLIB (ideal para títulos y artistas)
    try {
      const lrcUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
      const lrcRes = await fetch(lrcUrl, {
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
      });
      if (lrcRes.ok) {
        const data = await lrcRes.json();
        if (Array.isArray(data)) {
          for (const it of data) {
            if (!it.plainLyrics && !it.syncedLyrics) continue;
            const lyrics = (it.plainLyrics || it.syncedLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, '')).trim();
            if (lyrics) {
              addResult({
                title: it.trackName,
                artist: it.artistName,
                album: it.albumName,
                lyrics
              });
            }
            if (results.length >= 12) break;
          }
        }
      }
    } catch (err) {
      console.warn('[ChorusesRepository] LRCLIB error:', err.message);
    }

    // 2. Búsqueda por frase de la letra en Genius (identifica el título a partir de versos/estrofas)
    if (results.length < 8) {
      try {
        const geniusUrl = `https://genius.com/api/search/multi?q=${encodeURIComponent(q)}`;
        const genRes = await fetch(geniusUrl, {
          signal: AbortSignal.timeout(4500),
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        });
        if (genRes.ok) {
          const genData = await genRes.json();
          const candidateTracks = [];
          (genData.response?.sections || []).forEach(sec => {
            (sec.hits || []).forEach(h => {
              if (h.result?.title) {
                candidateTracks.push({
                  title: h.result.title,
                  artist: h.result.primary_artist?.name || ''
                });
              }
            });
          });

          // Consultar en paralelo las letras completas en LRCLIB para los títulos descubiertos por la letra
          const trackLookups = await Promise.allSettled(
            candidateTracks.slice(0, 5).map(async (cand) => {
              let lrcTrackUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(cand.title)}`;
              if (cand.artist) {
                lrcTrackUrl += `&artist_name=${encodeURIComponent(cand.artist)}`;
              }
              let trRes = await fetch(lrcTrackUrl, {
                signal: AbortSignal.timeout(3000),
                headers: { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
              });
              let trData = trRes.ok ? await trRes.json() : [];
              if ((!Array.isArray(trData) || trData.length === 0) && cand.artist) {
                const fallbackUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(cand.title)}`;
                const fbRes = await fetch(fallbackUrl, {
                  signal: AbortSignal.timeout(2500),
                  headers: { 'User-Agent': 'BIBLE-Church-Media-System/1.0' }
                });
                if (fbRes.ok) trData = await fbRes.json();
              }
              return trData;
            })
          );

          for (const outcome of trackLookups) {
            if (outcome.status !== 'fulfilled' || !Array.isArray(outcome.value)) continue;
            for (const it of outcome.value) {
              if (!it.plainLyrics && !it.syncedLyrics) continue;
              const lyrics = (it.plainLyrics || it.syncedLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, '')).trim();
              if (lyrics) {
                addResult({
                  title: it.trackName,
                  artist: it.artistName,
                  album: it.albumName,
                  lyrics
                });
                break;
              }
            }
            if (results.length >= 12) break;
          }
        }
      } catch (err) {
        console.warn('[ChorusesRepository] Genius lyric search error:', err.message);
      }
    }

    // 3. Respaldo para coritos tradicionales y pentecostales (Letras.com vía motor público)
    if (results.length === 0) {
      try {
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q + ' letra cristiana')}`;
        const ddgRes = await fetch(ddgUrl, {
          signal: AbortSignal.timeout(4500),
          headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html',
            'Accept-Language': 'es-ES,es;q=0.9'
          }
        });
        if (ddgRes.ok) {
          const html = await ddgRes.text();
          const urlMatches = [...html.matchAll(/class="result__(?:url|a)"[^>]*href="([^"]+)"/g)];
          const targetUrls = [];
          for (const um of urlMatches) {
            const rawUrl = um[1];
            const uddgMatch = rawUrl.match(/uddg=([^&]+)/);
            const targetUrl = uddgMatch ? decodeURIComponent(uddgMatch[1]) : rawUrl;
            if (targetUrl.includes('letras.com') && !targetUrls.includes(targetUrl)) {
              targetUrls.push(targetUrl);
              if (targetUrls.length >= 3) break;
            }
          }

          const letrasLookups = await Promise.allSettled(
            targetUrls.map(async (targetUrl) => {
              const lRes = await fetch(targetUrl, {
                signal: AbortSignal.timeout(3500),
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
              });
              if (!lRes.ok) return null;
              const lHtml = await lRes.text();
              const h1Match = lHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
              const title = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').trim() : q;
              const pMatches = [...lHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)];
              let lyrics = pMatches.map(p => p[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim()).filter(Boolean).join('\n\n');
              lyrics = lyrics
                .replace(/Paga una vez[\s\S]*$/i, '')
                .replace(/Enviada por[\s\S]*$/i, '')
                .replace(/¿Viste algún error\?[\s\S]*$/i, '')
                .trim();
              return lyrics ? { title, artist: 'Letras.com', album: '', lyrics } : null;
            })
          );

          for (const outcome of letrasLookups) {
            if (outcome.status === 'fulfilled' && outcome.value) {
              addResult(outcome.value);
            }
          }
        }
      } catch (err) {
        console.warn('[ChorusesRepository] Fallback search error:', err.message);
      }
    }

    return results;
  }
}

module.exports = ChorusesRepository;
