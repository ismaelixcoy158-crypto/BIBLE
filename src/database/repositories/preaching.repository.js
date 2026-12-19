/**
 * BIBLE — PreachingRepository
 * Persistencia para presentaciones, diapositivas y conservación de posición de lectura.
 * Soporta modos de fidelidad gráfica: 'original' (mantener diseño original) y 'church_bg' (fondo dinámico del culto).
 */
class PreachingRepository {
  constructor(db) {
    this.db = db;
  }

  /**
   * Obtiene todas las presentaciones registradas
   */
  getAll() {
    return this.db.prepare(`
      SELECT id, title, preacher, bible_passage, original_filename, file_type, slide_count, last_slide_index, render_mode, updated_at
      FROM preachings
      ORDER BY updated_at DESC
    `).all();
  }

  static _safeParseEditorScene(raw) {
    if (!raw) return null;
    if (typeof raw === 'object' && !Array.isArray(raw) && raw.engine) return raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.engine) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  static _enrichSlideRow(s) {
    if (!s) return null;
    const editorScene = PreachingRepository._safeParseEditorScene(s.overlays_json);
    const basePath = s.base_image_path || s.slide_image_path;
    return {
      ...s,
      base_image_path: basePath,
      editorScene,
      isEdited: Boolean(editorScene || (basePath && s.slide_image_path !== basePath))
    };
  }

  getById(id) {
    const preaching = this.db.prepare('SELECT * FROM preachings WHERE id = ?').get(id);
    if (!preaching) return null;

    const rawSlides = this.db.prepare(`
      SELECT slide_index, source_slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json
      FROM preaching_slides 
      WHERE preaching_id = ? 
      ORDER BY slide_index ASC
    `).all(id);

    const slides = rawSlides.map((s) => PreachingRepository._enrichSlideRow(s));

    return {
      ...preaching,
      slides
    };
  }

  getSlide(preachingId, slideIndex) {
    const s = this.db.prepare(`
      SELECT slide_index, source_slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json
      FROM preaching_slides
      WHERE preaching_id = ? AND slide_index = ?
    `).get(preachingId, slideIndex);
    return PreachingRepository._enrichSlideRow(s);
  }

  /**
   * Registra una nueva presentación con sus diapositivas dentro de una transacción
   */
  create({ title, preacher = null, bible_passage = null, original_filename, file_type, render_mode = 'original', slides = [] }) {
    const trimmedTitle = (title || '').trim();
    if (!trimmedTitle) throw new Error('El título de la predicación es obligatorio');

    const insertPreachingStmt = this.db.prepare(`
      INSERT INTO preachings (title, preacher, bible_passage, original_filename, file_type, slide_count, last_slide_index, render_mode)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertSlideStmt = this.db.prepare(`
      INSERT INTO preaching_slides (
        preaching_id, slide_index, source_slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const createTransaction = this.db.transaction(() => {
      const info = insertPreachingStmt.run(
        trimmedTitle,
        preacher ? preacher.trim() : null,
        bible_passage ? bible_passage.trim() : null,
        original_filename || 'presentacion',
        file_type || 'pdf',
        slides.length,
        0,
        render_mode || 'original'
      );

      const preachingId = info.lastInsertRowid;

      slides.forEach((slide, index) => {
        const imgPath = slide.imagePath || slide.slide_image_path || `slide_${index}.jpg`;
        const basePath = slide.baseImagePath || slide.base_image_path || imgPath;
        const rawScene = slide.editorSceneJson !== undefined ? slide.editorSceneJson : slide.editorScene;
        const editorSceneJson = rawScene
          ? (typeof rawScene === 'object' ? JSON.stringify(rawScene) : rawScene)
          : null;
        insertSlideStmt.run(
          preachingId,
          index,
          index,
          imgPath,
          basePath,
          slide.title || slide.slide_title || null,
          slide.text || slide.slide_text || null,
          slide.notes || null,
          editorSceneJson
        );
      });

      return preachingId;
    });

    const newId = createTransaction();
    return this.getById(newId);
  }

  /**
   * Actualiza el modo de proyección ('original' o 'church_bg')
   */
  updateRenderMode(id, renderMode) {
    const mode = renderMode === 'church_bg' ? 'church_bg' : 'original';
    this.db.prepare(`
      UPDATE preachings 
      SET render_mode = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(mode, id);
    return true;
  }

  /**
   * Actualiza y preserva el índice de la última diapositiva proyectada
   */
  updateLastSlideIndex(id, slideIndex) {
    this.db.prepare(`
      UPDATE preachings 
      SET last_slide_index = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(slideIndex, id);

    return true;
  }

  /**
   * Actualiza el contenido editable, imagen compuesta o escena Fabric de una diapositiva específica
   */
  updateSlideContent(preachingId, slideIndex, fields = {}) {
    const existing = this.getSlide(preachingId, slideIndex);
    if (!existing) {
      throw new Error(`Diapositiva #${slideIndex + 1} no encontrada en la presentación ${preachingId}`);
    }

    const slideImagePath = fields.slideImagePath !== undefined ? fields.slideImagePath : existing.slide_image_path;
    const baseImagePath = fields.baseImagePath !== undefined
      ? fields.baseImagePath
      : (existing.base_image_path || existing.slide_image_path);
    const slideTitle = fields.slideTitle !== undefined ? fields.slideTitle : existing.slide_title;
    const slideText = fields.slideText !== undefined ? fields.slideText : existing.slide_text;
    const notes = fields.notes !== undefined ? fields.notes : existing.notes;
    const incomingScene = fields.editorSceneJson !== undefined ? fields.editorSceneJson : fields.overlaysJson;
    const editorSceneJson = incomingScene !== undefined
      ? ((incomingScene && typeof incomingScene === 'object') ? JSON.stringify(incomingScene) : incomingScene)
      : existing.overlays_json;

    const tx = this.db.transaction(() => {
      this.db.prepare(`
        UPDATE preaching_slides
        SET slide_image_path = ?,
            base_image_path = ?,
            slide_title = ?,
            slide_text = ?,
            notes = ?,
            overlays_json = ?
        WHERE preaching_id = ? AND slide_index = ?
      `).run(
        slideImagePath,
        baseImagePath,
        slideTitle,
        slideText,
        notes,
        editorSceneJson || null,
        preachingId,
        slideIndex
      );

      this.db.prepare(`
        UPDATE preachings SET updated_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(preachingId);
    });

    tx();
    return this.getSlide(preachingId, slideIndex);
  }

  /**
   * Reemplaza todas las diapositivas de una presentación tras editar/guardar desde LibreOffice Impress
   */
  duplicateSlideRow(preachingId, sourceIndex, fields = {}) {
    const existing = this.getSlide(preachingId, sourceIndex);
    if (!existing) {
      throw new Error(`Diapositiva #${sourceIndex + 1} no encontrada en la presentación ${preachingId}`);
    }

    const insertAt = sourceIndex + 1;
    const rowsToShift = this.db.prepare(`
      SELECT id, slide_index
      FROM preaching_slides
      WHERE preaching_id = ? AND slide_index > ?
      ORDER BY slide_index DESC
    `).all(preachingId, sourceIndex);

    const shiftStmt = this.db.prepare(`
      UPDATE preaching_slides
      SET slide_index = ?
      WHERE id = ?
    `);

    const insertStmt = this.db.prepare(`
      INSERT INTO preaching_slides (
        preaching_id, slide_index, source_slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const rawScene = fields.overlaysJson !== undefined ? fields.overlaysJson : existing.overlays_json;
    const editorSceneJson = rawScene
      ? (typeof rawScene === 'object' ? JSON.stringify(rawScene) : rawScene)
      : null;

    const tx = this.db.transaction(() => {
      for (const r of rowsToShift) {
        shiftStmt.run(r.slide_index + 1, r.id);
      }

      insertStmt.run(
        preachingId,
        insertAt,
        fields.sourceSlideIndex !== undefined ? fields.sourceSlideIndex : (existing.source_slide_index ?? sourceIndex),
        fields.slideImagePath || existing.slide_image_path,
        fields.baseImagePath || fields.slideImagePath || existing.base_image_path || existing.slide_image_path,
        fields.slideTitle !== undefined ? fields.slideTitle : existing.slide_title,
        fields.slideText !== undefined ? fields.slideText : existing.slide_text,
        fields.notes !== undefined ? fields.notes : existing.notes,
        editorSceneJson
      );

      this.db.prepare(`
        UPDATE preachings
        SET slide_count = (SELECT COUNT(*) FROM preaching_slides WHERE preaching_id = ?),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(preachingId, preachingId);
    });

    tx();
    return this.getSlide(preachingId, insertAt);
  }

  replacePresentationSlides(preachingId, slides = []) {
    const deleteStmt = this.db.prepare('DELETE FROM preaching_slides WHERE preaching_id = ?');
    const insertStmt = this.db.prepare(`
      INSERT INTO preaching_slides (
        preaching_id, slide_index, source_slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      deleteStmt.run(preachingId);
      slides.forEach((slide, index) => {
        const imgPath = slide.imagePath || slide.slide_image_path || `slide_${index}.png`;
        const basePath = slide.baseImagePath || slide.base_image_path || imgPath;
        insertStmt.run(
          preachingId,
          index,
          index,
          imgPath,
          basePath,
          slide.title || slide.slide_title || null,
          slide.text || slide.slide_text || null,
          slide.notes || null,
          null
        );
      });

      this.db.prepare(`
        UPDATE preachings
        SET slide_count = ?,
            last_slide_index = MIN(last_slide_index, ?),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(slides.length, Math.max(0, slides.length - 1), preachingId);
    });

    tx();
    return this.getById(preachingId);
  }

  /**
   * Elimina una presentación y sus registros de diapositivas
   */
  delete(id) {
    this.db.prepare('DELETE FROM preachings WHERE id = ?').run(id);
    return true;
  }
}

module.exports = PreachingRepository;
