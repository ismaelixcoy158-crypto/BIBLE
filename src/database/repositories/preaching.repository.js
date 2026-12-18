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

  /**
   * Obtiene una presentación con todas sus diapositivas
   */
  static _safeParseJsonArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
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
    const overlays = editorScene ? [] : PreachingRepository._safeParseJsonArray(s.overlays_json);
    const pptShapes = PreachingRepository._safeParseJsonArray(s.ppt_shapes_json);
    const basePath = s.base_image_path || s.slide_image_path;
    return {
      ...s,
      base_image_path: basePath,
      editorScene,
      overlays,
      pptShapes,
      isEdited: Boolean(editorScene || overlays.length > 0 || (basePath && s.slide_image_path !== basePath))
    };
  }

  getById(id) {
    const preaching = this.db.prepare('SELECT * FROM preachings WHERE id = ?').get(id);
    if (!preaching) return null;

    const rawSlides = this.db.prepare(`
      SELECT slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json, ppt_shapes_json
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
      SELECT slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json, ppt_shapes_json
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
        preaching_id, slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json, ppt_shapes_json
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
        const overlaysJson = slide.overlaysJson || (Array.isArray(slide.overlays) && slide.overlays.length ? JSON.stringify(slide.overlays) : null);
        const pptShapesJson = slide.pptShapesJson || (Array.isArray(slide.pptShapes) && slide.pptShapes.length ? JSON.stringify(slide.pptShapes) : null);
        insertSlideStmt.run(
          preachingId,
          index,
          imgPath,
          basePath,
          slide.title || slide.slide_title || null,
          slide.text || slide.slide_text || null,
          slide.notes || null,
          overlaysJson,
          pptShapesJson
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
   * Actualiza el contenido editable, imagen compuesta o formas de una diapositiva específica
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
    const overlaysJson = fields.overlaysJson !== undefined
      ? ((fields.overlaysJson && typeof fields.overlaysJson === 'object') ? JSON.stringify(fields.overlaysJson) : fields.overlaysJson)
      : existing.overlays_json;
    const pptShapesJson = fields.pptShapesJson !== undefined
      ? (Array.isArray(fields.pptShapesJson) ? JSON.stringify(fields.pptShapesJson) : fields.pptShapesJson)
      : existing.ppt_shapes_json;

    const tx = this.db.transaction(() => {
      this.db.prepare(`
        UPDATE preaching_slides
        SET slide_image_path = ?,
            base_image_path = ?,
            slide_title = ?,
            slide_text = ?,
            notes = ?,
            overlays_json = ?,
            ppt_shapes_json = ?
        WHERE preaching_id = ? AND slide_index = ?
      `).run(
        slideImagePath,
        baseImagePath,
        slideTitle,
        slideText,
        notes,
        overlaysJson || null,
        pptShapesJson || null,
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
  replacePresentationSlides(preachingId, slides = []) {
    const deleteStmt = this.db.prepare('DELETE FROM preaching_slides WHERE preaching_id = ?');
    const insertStmt = this.db.prepare(`
      INSERT INTO preaching_slides (
        preaching_id, slide_index, slide_image_path, base_image_path, slide_title, slide_text, notes, overlays_json, ppt_shapes_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      deleteStmt.run(preachingId);
      slides.forEach((slide, index) => {
        const imgPath = slide.imagePath || slide.slide_image_path || `slide_${index}.png`;
        const basePath = slide.baseImagePath || slide.base_image_path || imgPath;
        const pptShapesJson = slide.pptShapesJson || (Array.isArray(slide.pptShapes) && slide.pptShapes.length ? JSON.stringify(slide.pptShapes) : null);
        insertStmt.run(
          preachingId,
          index,
          imgPath,
          basePath,
          slide.title || slide.slide_title || null,
          slide.text || slide.slide_text || null,
          slide.notes || null,
          null,
          pptShapesJson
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
