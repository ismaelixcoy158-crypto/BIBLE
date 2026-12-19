const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const { dialog, app } = require('electron');
const dbManager = require('../../database/database.js');
const PreachingRepository = require('../../database/repositories/preaching.repository.js');
const PresentationConverter = require('./presentation-converter.js');
const projectionService = require('./projection-service.js');

const VALID_SLIDE_TRANSITIONS = projectionService.VALID_SLIDE_TRANSITIONS || ['fade', 'slide', 'push-up', 'zoom', 'wipe', 'blur', 'flip', 'none'];
const SLIDE_TRANSITION_SETTING_KEY = 'preaching_slide_transition';
const PROJECTION_PREACHING_TRANSITION_KEY = 'slide_transition_preaching';

/**
 * BIBLE — PreachingService
 * Orquestador para presentaciones de predicación, conversión fiel de diapositivas,
 * transiciones animadas configurables, alternancia de modo (Fondo Original vs Fondo del Culto)
 * y reanudación tras consultar la Biblia.
 */
class PreachingService {
  constructor({ db = null, mediaDir = null } = {}) {
    this.db = db;
    this.repo = null;
    this.mediaDir = mediaDir;
    this.slideTransition = 'fade';
    this.slideChangeSeq = 0;
    this.activePresentationState = {
      preachingId: 1,
      slideIndex: 0
    };
  }

  static normalizeSlideTransition(value) {
    if (projectionService.ProjectionService?.normalizeSlideTransition) {
      return projectionService.ProjectionService.normalizeSlideTransition(value);
    }
    const clean = String(value || '').trim().toLowerCase();
    return VALID_SLIDE_TRANSITIONS.includes(clean) ? clean : 'fade';
  }

  init() {
    if (!this.repo) {
      const db = this.db || dbManager.getInstance();
      this.db = db;
      this.repo = new PreachingRepository(db);

      if (!this.mediaDir) {
        const userData = app ? app.getPath('userData') : path.join(process.cwd(), 'userData');
        this.mediaDir = path.join(userData, 'media', 'preachings');
      }
      if (!fs.existsSync(this.mediaDir)) {
        fs.mkdirSync(this.mediaDir, { recursive: true });
      }

      try {
        const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(PROJECTION_PREACHING_TRANSITION_KEY)
          || this.db.prepare('SELECT value FROM settings WHERE key = ?').get(SLIDE_TRANSITION_SETTING_KEY);
        if (row && row.value) {
          this.slideTransition = PreachingService.normalizeSlideTransition(row.value);
        }
      } catch (err) {
        console.warn('[PreachingService] Advertencia leyendo transición guardada:', err.message);
      }

      this.ensureSeedMedia();
    }
  }

  /**
   * Obtiene la animación de transición configurada para cambio de diapositivas
   */
  getSlideTransition() {
    this.init();
    return this.slideTransition;
  }

  /**
   * Actualiza y persiste la animación de transición entre diapositivas
   */
  setSlideTransition(transition) {
    this.init();
    const normalized = PreachingService.normalizeSlideTransition(transition);
    this.slideTransition = normalized;

    try {
      this.db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(SLIDE_TRANSITION_SETTING_KEY, normalized);
      this.db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(PROJECTION_PREACHING_TRANSITION_KEY, normalized);
    } catch (err) {
      console.warn('[PreachingService] Error guardando transición:', err.message);
    }

    if (typeof projectionService.updateSlideTransition === 'function') {
      projectionService.state.moduleTransitions.preaching = normalized;
    }
    const activeContent = projectionService.getState().activeContent;
    if (activeContent && activeContent.module === 'preaching') {
      activeContent.slideTransition = normalized;
    }

    return normalized;
  }

  /**
   * Comprueba el estado de LibreOffice en el equipo
   */
  checkLibreOffice() {
    const loPath = PresentationConverter.findLibreOfficeExecutable();
    return {
      installed: Boolean(loPath),
      path: loPath || null,
      downloadUrl: 'https://www.libreoffice.org/download/download-libreoffice/'
    };
  }

  /**
   * Asegura que los archivos multimedia de la presentación inicial sembrada existan
   */
  ensureSeedMedia() {
    try {
      const pres1Dir = path.join(this.mediaDir, 'pres_1');
      if (!fs.existsSync(pres1Dir)) {
        fs.mkdirSync(pres1Dir, { recursive: true });
      }

      const seedDir = path.join(__dirname, '../../database/seeds/default_preachings/pres_1');
      if (fs.existsSync(seedDir)) {
        const seedFiles = fs.readdirSync(seedDir);
        for (const file of seedFiles) {
          const dest = path.join(pres1Dir, file);
          if (!fs.existsSync(dest)) {
            fs.copyFileSync(path.join(seedDir, file), dest);
          }
        }
      }
    } catch (err) {
      console.warn('[PreachingService] Advertencia al verificar medios iniciales:', err.message);
    }
  }

  getAll() {
    this.init();
    return this.repo.getAll();
  }

  getById(id) {
    this.init();
    const preaching = this.repo.getById(id);
    if (!preaching) return null;

    // Agregar URL absoluta del protocolo bible-media:// a cada diapositiva (incluyendo imagen base sin editar)
    const slidesWithUrls = (preaching.slides || []).map(s => {
      const cleanPath = (s.slide_image_path || '').replace(/^\/+/, '');
      const cleanBasePath = (s.base_image_path || s.slide_image_path || '').replace(/^\/+/, '');
      return {
        ...s,
        image_url: `bible-media://preachings/${cleanPath}`,
        base_image_url: `bible-media://preachings/${cleanBasePath}`
      };
    });

    return {
      ...preaching,
      slides: slidesWithUrls
    };
  }

  /**
   * Abre diálogo nativo para seleccionar un archivo PDF, PowerPoint o imágenes
   */
  async selectAndImportPresentation(parentWindow) {
    this.init();
    const result = await dialog.showOpenDialog(parentWindow, {
      title: 'Importar Presentación de Predicación (PDF, PowerPoint o Imágenes)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Todos los formatos compatibles (*.pdf, *.pptx, *.ppt, *.png, *.jpg, *.jpeg, *.webp, *.bmp, *.gif)', extensions: ['pdf', 'pptx', 'ppt', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'jfif', 'svg', 'avif'] },
        { name: 'Imágenes de diapositivas (*.png, *.jpg, *.jpeg, *.webp, *.bmp, *.gif)', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'jfif', 'svg', 'avif'] },
        { name: 'Documentos PDF (*.pdf)', extensions: ['pdf'] },
        { name: 'Presentaciones PowerPoint (*.pptx, *.ppt)', extensions: ['pptx', 'ppt'] }
      ]
    });

    if (result.canceled || !result.filePaths.length) return null;

    const filePaths = result.filePaths;
    const firstPath = filePaths[0];
    const ext = path.extname(firstPath).toLowerCase();
    const timestamp = Date.now();
    const folderName = `pres_${timestamp}`;
    const targetFolder = path.join(this.mediaDir, folderName);
    fs.mkdirSync(targetFolder, { recursive: true });

    let fileType = 'pdf';
    let title = path.basename(firstPath, ext);
    let originalFilename = path.basename(firstPath);
    let slidesData = [];

    const SUPPORTED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.jfif', '.svg', '.avif', '.tif', '.tiff', '.ico'];
    // Caso A: Se seleccionó una lista de imágenes
    const isImages = filePaths.every(fp => SUPPORTED_IMAGE_EXTS.includes(path.extname(fp).toLowerCase()));
    if (isImages && filePaths.length >= 1) {
      fileType = 'images';
      if (filePaths.length > 1) {
        title = `Presentación (${filePaths.length} diapositivas)`;
        originalFilename = `Lote de ${filePaths.length} imágenes`;
      }
      slidesData = PresentationConverter.importImageFiles(filePaths, targetFolder);
    } else {
      // Caso B: Archivo PDF o PowerPoint
      if (ext === '.pptx' || ext === '.ppt') {
        fileType = 'pptx';
      } else {
        fileType = 'pdf';
      }

      // Guardar copia del archivo original en la carpeta
      const destOriginal = path.join(targetFolder, `original${ext}`);
      fs.copyFileSync(firstPath, destOriginal);

      // Convertir cada diapositiva a PNG y extraer texto
      slidesData = await PresentationConverter.convertToSlides(firstPath, targetFolder);
    }

    // Mapear rutas de imagen con el nombre del directorio relativo
    const formattedSlides = slidesData.map(s => ({
      imagePath: `${folderName}/${s.imagePath}`,
      baseImagePath: `${folderName}/${s.baseImagePath || s.imagePath}`,
      title: s.title || null,
      text: s.text || null,
      notes: s.notes || null
    }));

    const created = this.repo.create({
      title,
      preacher: 'Pastor / Predicador',
      bible_passage: null,
      original_filename: originalFilename,
      file_type: fileType,
      render_mode: 'original', // Por defecto respetar diseño original del predicador
      slides: formattedSlides
    });

    return this.getById(created.id);
  }

  /**
   * Permite crear una nueva predicación / bosquejo manualmente
   */
  async createManualPreaching({ title, preacher = null, bible_passage = null, slides = [] }) {
    this.init();
    const timestamp = Date.now();
    const folderName = `pres_${timestamp}`;
    const targetFolder = path.join(this.mediaDir, folderName);
    fs.mkdirSync(targetFolder, { recursive: true });

    const formattedSlides = [];

    // Generar diapositivas visuales de alta fidelidad para cada punto
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      const filename = `slide-${String(i + 1).padStart(3, '0')}.png`;
      const fullImagePath = path.join(targetFolder, filename);

      const slideTitle = (s.title || `Punto ${i + 1}`).replace(/"/g, '\\"');
      const slideText = (s.text || '').replace(/"/g, '\\"');
      const slideBible = (s.bible || '').replace(/"/g, '\\"');

      // Crear imagen elegante usando ImageMagick convert
      try {
        const bgColors = [
          ['#0f172a', '#1e3a8a', '#fbbf24'],
          ['#450a0a', '#831843', '#f43f5e'],
          ['#064e3b', '#047857', '#10b981'],
          ['#311042', '#4338ca', '#a855f7'],
          ['#172554', '#1d4ed8', '#60a5fa']
        ];
        const [c1, c2, cAccent] = bgColors[i % bgColors.length];

        const cmd = `convert -size 1920x1080 xc:"${c1}" \
          -fill "${c2}" -draw "circle 960,540 960,1100" \
          -stroke "${cAccent}" -strokewidth 4 -fill none -draw "roundrectangle 80,80 1840,1000 24,24" \
          -stroke none -fill "#ffffff" -pointsize 64 -gravity north -annotate +0+160 "${slideTitle}" \
          -fill "#fef08a" -pointsize 38 -gravity center -annotate +0+20 "${slideText}" \
          -fill "${cAccent}" -pointsize 32 -gravity south -annotate +0+150 "${slideBible}" \
          "${fullImagePath}"`;

        execSync(cmd, { stdio: 'pipe' });
      } catch (err) {
        console.warn('[PreachingService] Error generando imagen para diapositiva manual:', err.message);
      }

      formattedSlides.push({
        imagePath: `${folderName}/${filename}`,
        title: s.title || `Punto ${i + 1}`,
        text: s.text || '',
        notes: `${s.title || ''}\n${s.text || ''}\n${s.bible || ''}`.trim()
      });
    }

    const created = this.repo.create({
      title,
      preacher: preacher || 'Pastor de la Iglesia',
      bible_passage: bible_passage || null,
      original_filename: 'Bosquejo Creado en Sistema',
      file_type: 'images',
      render_mode: 'original',
      slides: formattedSlides
    });

    return this.getById(created.id);
  }

  /**
   * Cambia el modo de renderizado ('original' vs 'church_bg')
   */
  updateRenderMode(id, renderMode) {
    this.init();
    const mode = renderMode === 'church_bg' ? 'church_bg' : 'original';
    this.repo.updateRenderMode(id, mode);

    // Si esta predicación es la activa y se está proyectando, actualizar la pantalla en vivo
    if (this.activePresentationState.preachingId === id) {
      this.projectSlide(id, this.activePresentationState.slideIndex, mode);
    }

    return true;
  }

  /**
   * Resuelve de forma segura el directorio físico donde viven las imágenes de una diapositiva
   */
  resolveSlideFolder(preachingId, slide) {
    const rawRel = slide?.base_image_path || slide?.slide_image_path || '';
    const relDir = rawRel.includes('/') ? path.posix.dirname(rawRel.replace(/^\/+/, '')) : `pres_${preachingId}`;
    const safeRelDir = (relDir && relDir !== '.' && !relDir.includes('..')) ? relDir : `pres_${preachingId}`;
    const mediaRoot = path.resolve(this.mediaDir);
    const folderAbs = path.resolve(mediaRoot, safeRelDir);
    if (!folderAbs.startsWith(mediaRoot + path.sep) && folderAbs !== mediaRoot) {
      throw new Error('Ruta de medios de diapositiva inválida.');
    }
    if (!fs.existsSync(folderAbs)) {
      fs.mkdirSync(folderAbs, { recursive: true });
    }
    return { relDir: safeRelDir, folderAbs };
  }

  /**
   * Limpia archivos temporales previos de edición (*-edit-*.png/svg) sin tocar nunca el archivo base original
   */
  cleanupOldEditedVariant(folderAbs, prevRel, keepRel, baseRel) {
    try {
      if (!prevRel || prevRel === baseRel || prevRel === keepRel) return;
      const fileName = path.basename(prevRel);
      if (!/-edit-\d+\.(png|svg|jpe?g|webp)$/i.test(fileName)) return;
      const fullPrev = path.join(folderAbs, fileName);
      if (fs.existsSync(fullPrev)) {
        fs.unlinkSync(fullPrev);
      }
    } catch {}
  }

  /**
   * Obtiene la escena editable real de una diapositiva (objetos PowerPoint reales vía pptxtojson MIT o escena Fabric guardada)
   */
  async getSlideEditorScene(preachingId, slideIndex) {
    this.init();
    const id = Number(preachingId);
    const idx = Number(slideIndex);
    const preaching = this.getById(id);
    if (!preaching) throw new Error('Presentación no encontrada.');
    const slide = preaching.slides?.[idx];
    if (!slide) throw new Error(`Diapositiva #${idx + 1} no encontrada.`);

    const { folderAbs } = this.resolveSlideFolder(id, slide);
    const originalPptxPath = path.join(folderAbs, 'original.pptx');
    const untouchedPptxPath = path.join(folderAbs, 'original.untouched.pptx');
    const hasPptxFile = fs.existsSync(originalPptxPath) || fs.existsSync(untouchedPptxPath);
    const hasLibreOffice = Boolean(PresentationConverter.findLibreOfficeExecutable());

    // 1. Si ya fue editada con el editor vectorial Fabric.js, devolver la escena guardada tal cual
    if (slide.editorScene && slide.editorScene.engine === 'fabric-v1') {
      return {
        mode: 'fabric-saved',
        hasPptxFile,
        hasLibreOffice,
        baseImageUrl: slide.base_image_url || slide.image_url || null,
        imageUrl: slide.image_url || null,
        scene: slide.editorScene
      };
    }

    // 2. Si es una presentación PowerPoint (.pptx), extraer sus objetos reales nativos (sin parches)
    const sceneSourcePptx = fs.existsSync(untouchedPptxPath) ? untouchedPptxPath : originalPptxPath;
    if (fs.existsSync(sceneSourcePptx)) {
      try {
        const pptxSourceIdx = (slide.source_slide_index !== null && slide.source_slide_index !== undefined)
          ? Number(slide.source_slide_index)
          : idx;
        const extracted = await PresentationConverter.extractPptxScene(sceneSourcePptx, pptxSourceIdx);
        if (extracted && extracted.slide) {
          return {
            mode: 'pptx-scene',
            hasPptxFile: true,
            hasLibreOffice,
            baseImageUrl: slide.base_image_url || slide.image_url || null,
            imageUrl: slide.image_url || null,
            scene: {
              engine: 'fabric-v1',
              width: extracted.width,
              height: extracted.height,
              themeColors: extracted.themeColors || [],
              usedFonts: extracted.usedFonts || [],
              fill: extracted.slide.fill,
              objects: extracted.slide.objects || []
            }
          };
        }
      } catch (err) {
        console.warn('[PreachingService] No se pudo extraer escena vectorial pptxtojson, usando imagen base:', err.message);
      }
    }

    // 3. Presentación PDF / imágenes: cargar imagen base limpia + objetos editables libres encima
    return {
      mode: 'image-scene',
      hasPptxFile,
      hasLibreOffice,
      baseImageUrl: slide.base_image_url || slide.image_url || null,
      imageUrl: slide.image_url || null,
      scene: {
        engine: 'fabric-v1',
        width: 1920,
        height: 1080,
        themeColors: ['#FFFFFF', '#FACC15', '#38BDF8', '#2563EB', '#10B981', '#0F172A'],
        fill: { type: 'image-ref', url: slide.base_image_url || slide.image_url || null },
        objects: []
      }
    };
  }

  /**
   * Permite seleccionar una imagen desde el equipo para insertarla libremente dentro del lienzo estilo PowerPoint
   */
  async pickEditorImage() {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Insertar Imagen en Diapositiva',
      properties: ['openFile'],
      filters: [
        { name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'] }
      ]
    });
    if (canceled || !filePaths || !filePaths[0]) return null;
    const fp = filePaths[0];
    const ext = path.extname(fp).toLowerCase();
    const mimeMap = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.bmp': 'image/bmp'
    };
    const mime = mimeMap[ext] || 'image/png';
    const b64 = fs.readFileSync(fp).toString('base64');
    return {
      filename: path.basename(fp),
      dataUrl: `data:${mime};base64,${b64}`
    };
  }

  /**
   * Construye la lista completa de escenas para exportar/sincronizar .pptx sin aplastar
   * diapositivas que aún no hayan sido editadas manualmente.
   */
  async buildExportScenesForPresentation(preaching, folderAbs, overrideSlide = null) {
    const originalPptxPath = path.join(folderAbs, 'original.pptx');
    const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
    const untouchedSource = fs.existsSync(untouchedBackup)
      ? untouchedBackup
      : (fs.existsSync(originalPptxPath) ? originalPptxPath : null);

    let untouchedSlides = null;
    const needsUntouchedParsed = untouchedSource && preaching.slides.some((s, sIdx) => {
      if (overrideSlide && overrideSlide.index === sIdx) return false;
      return !(s.editorScene && s.editorScene.engine === 'fabric-v1');
    });

    if (needsUntouchedParsed) {
      try {
        const parsed = await PresentationConverter.extractPptxScene(untouchedSource);
        untouchedSlides = parsed?.slides || null;
      } catch (err) {
        console.warn('[PreachingService] No se pudieron leer diapositivas base del PPTX:', err.message);
      }
    }

    return preaching.slides.map((s, sIdx) => {
      const baseS = (s.base_image_path || s.slide_image_path || '').replace(/^\/+/, '');
      if (overrideSlide && overrideSlide.index === sIdx && overrideSlide.sceneData) {
        const sc = overrideSlide.sceneData;
        const needsFallbackImg = sc.hasBgImage && sc.fill?.type !== 'image';
        return {
          fill: needsFallbackImg ? null : sc.fill,
          objects: sc.objects || [],
          note: overrideSlide.notes !== undefined ? overrideSlide.notes : (s.notes || ''),
          fallbackImagePath: needsFallbackImg ? path.join(this.mediaDir, baseS) : null
        };
      }

      if (s.editorScene && s.editorScene.engine === 'fabric-v1') {
        const needsFallbackImg = s.editorScene.hasBgImage && s.editorScene.fill?.type !== 'image';
        return {
          fill: needsFallbackImg ? null : s.editorScene.fill,
          objects: s.editorScene.objects || [],
          note: s.notes || '',
          fallbackImagePath: needsFallbackImg ? path.join(this.mediaDir, baseS) : null
        };
      }

      const srcIdx = (s.source_slide_index !== null && s.source_slide_index !== undefined)
        ? Number(s.source_slide_index)
        : sIdx;
      const rawUntouched = untouchedSlides?.[srcIdx];
      if (rawUntouched) {
        return {
          fill: rawUntouched.fill || null,
          objects: rawUntouched.objects || [],
          note: s.notes || rawUntouched.note || '',
          fallbackImagePath: null
        };
      }

      return {
        fill: null,
        objects: [],
        note: s.notes || '',
        fallbackImagePath: path.join(this.mediaDir, (s.slide_image_path || '').replace(/^\/+/, ''))
      };
    });
  }

  /**
   * Abre la presentación en LibreOffice Impress (MPL 2.0) y vigila cambios para recargar automáticamente al guardar
   */
  async openInLibreOfficeImpress(preachingId) {
    this.init();
    const id = Number(preachingId);
    const preaching = this.repo.getById(id);
    if (!preaching || !preaching.slides?.length) {
      throw new Error('Presentación no encontrada.');
    }

    const { relDir, folderAbs } = this.resolveSlideFolder(id, preaching.slides[0]);
    const targetPptxPath = path.join(folderAbs, 'original.pptx');
    const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
    const hasInlineEdits = preaching.slides.some(s => s.editorScene && s.editorScene.engine === 'fabric-v1');

    // Si originalmente era PDF/imágenes o existen ediciones vectoriales en IMA, materializar .pptx actualizado antes de abrir
    if (!fs.existsSync(targetPptxPath) || hasInlineEdits) {
      if (fs.existsSync(targetPptxPath) && !fs.existsSync(untouchedBackup)) {
        fs.copyFileSync(targetPptxPath, untouchedBackup);
      }
      const scenes = await this.buildExportScenesForPresentation(preaching, folderAbs);
      await PresentationConverter.exportScenesToPptx(scenes, targetPptxPath);
    }

    const launchRes = PresentationConverter.launchLibreOfficeImpress(targetPptxPath);
    this.startImpressWatcher(id, targetPptxPath, relDir, folderAbs);
    return launchRes;
  }

  startImpressWatcher(preachingId, pptxPath, relDir, folderAbs) {
    this.stopImpressWatcher();
    let lastMtimeMs = 0;
    try {
      lastMtimeMs = fs.statSync(pptxPath).mtimeMs;
    } catch {}

    const lockFile = path.join(folderAbs, `.~lock.${path.basename(pptxPath)}#`);
    this._impressWatcherState = { preachingId, pptxPath };
    let syncing = false;
    const pollFn = async () => {
      if (syncing || !fs.existsSync(pptxPath)) return;
      try {
        const stat = fs.statSync(pptxPath);
        if (stat.size > 0 && stat.mtimeMs > lastMtimeMs + 300) {
          syncing = true;
          // Esperar brevemente a que LibreOffice termine de escribir y liberar el archivo
          await new Promise(r => setTimeout(r, 550));
          const latestStat = fs.statSync(pptxPath);
          lastMtimeMs = latestStat.mtimeMs;
          const updated = await this.syncFromLibreOfficeImpress(preachingId, { relDir, folderAbs, pptxPath });
          if (projectionService.operatorWindow && !projectionService.operatorWindow.isDestroyed()) {
            projectionService.operatorWindow.webContents.send('preaching:presentation-synced', updated);
          }
          syncing = false;
        }
      } catch {
        if (!fs.existsSync(lockFile)) {
          syncing = false;
        } else {
          syncing = false;
        }
      }
    };

    this._impressPollTimer = setInterval(pollFn, 1300);
  }

  stopImpressWatcher() {
    if (this._impressPollTimer) {
      clearInterval(this._impressPollTimer);
      this._impressPollTimer = null;
    }
    this._impressWatcherState = null;
  }

  async syncFromLibreOfficeImpress(preachingId, ctx = null) {
    this.init();
    const id = Number(preachingId);
    const preaching = this.repo.getById(id);
    if (!preaching) throw new Error('Presentación no encontrada.');

    const resolved = ctx || this.resolveSlideFolder(id, preaching.slides?.[0]);
    const folderAbs = resolved.folderAbs;
    const relDir = resolved.relDir;
    const pptxPath = resolved.pptxPath || path.join(folderAbs, 'original.pptx');
    if (!fs.existsSync(pptxPath)) {
      throw new Error('No hay archivo PowerPoint (.pptx) asociado para sincronizar.');
    }

    // Re-renderizar diapositivas a una subcarpeta limpia temporal o directa con sello de versión
    const tempOut = path.join(folderAbs, `_sync_${Date.now()}`);
    fs.mkdirSync(tempOut, { recursive: true });
    try {
      const slidesData = await PresentationConverter.convertToSlides(pptxPath, tempOut);
      const stamp = Date.now();
      const formattedSlides = slidesData.map((s, idx) => {
        const ext = path.extname(s.imagePath || '.png');
        const newName = `slide-${String(idx + 1).padStart(3, '0')}-sync-${stamp}${ext}`;
        fs.copyFileSync(path.join(tempOut, s.imagePath), path.join(folderAbs, newName));
        return {
          imagePath: `${relDir}/${newName}`,
          baseImagePath: `${relDir}/${newName}`,
          title: s.title || null,
          text: s.text || null,
          notes: s.notes || null
        };
      });

      const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
      if (fs.existsSync(untouchedBackup)) {
        try { fs.unlinkSync(untouchedBackup); } catch {}
      }

      this.repo.replacePresentationSlides(id, formattedSlides);
      const updated = this.getById(id);

      const liveState = projectionService.getState?.();
      if (liveState?.activeContent?.module === 'preaching' && this.activePresentationState?.preachingId === id) {
        const safeIdx = Math.min(this.activePresentationState.slideIndex, Math.max(0, updated.slides.length - 1));
        this.projectSlide(id, safeIdx, null, null, { suppressTransition: true });
      }
      return updated;
    } finally {
      if (fs.existsSync(tempOut)) {
        try { fs.rmSync(tempOut, { recursive: true, force: true }); } catch {}
      }
    }
  }

  /**
   * Edita una diapositiva mediante la escena vectorial Fabric.js estilo PowerPoint (MIT),
   * exporta opcionalmente el .pptx real con PptxGenJS y conserva intacto el original para restaurar.
   */
  async updateSlide(payload = {}) {
    this.init();
    const {
      preachingId,
      slideIndex,
      slideTitle,
      slideText,
      notes,
      sceneData = null,
      compositePngBase64 = null,
      exportToPptx = false
    } = payload;

    const id = Number(preachingId);
    const idx = Number(slideIndex);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(idx) || idx < 0) {
      throw new Error('Identificador de presentación o diapositiva inválido.');
    }

    const preaching = this.repo.getById(id);
    if (!preaching) throw new Error('Presentación no encontrada.');
    const slide = preaching.slides?.[idx];
    if (!slide) throw new Error(`Diapositiva #${idx + 1} no encontrada.`);

    const baseRel = slide.base_image_path || slide.slide_image_path;
    const prevRel = slide.slide_image_path;
    const { relDir, folderAbs } = this.resolveSlideFolder(id, slide);

    const hasFabricScene = Boolean(sceneData && typeof sceneData === 'object' && sceneData.engine === 'fabric-v1');
    let nextImageRel = prevRel;
    const padNum = String(idx + 1).padStart(3, '0');
    const editStamp = Date.now();

    // 1. Render compuesto 1920x1080 desde el editor vectorial Fabric.js
    if (hasFabricScene && compositePngBase64 && typeof compositePngBase64 === 'string') {
      const cleanB64 = compositePngBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '');
      const imgBuf = Buffer.from(cleanB64, 'base64');
      if (imgBuf.length > 64) {
        const editFilename = `slide-${padNum}-edit-${editStamp}.png`;
        fs.writeFileSync(path.join(folderAbs, editFilename), imgBuf);
        nextImageRel = `${relDir}/${editFilename}`;
      }
    } else if (!hasFabricScene) {
      nextImageRel = baseRel;
    }

    // 2. Actualizar/respaldar .pptx exportable con PptxGenJS (MIT) preservando las demás diapositivas
    const originalPptxPath = path.join(folderAbs, 'original.pptx');
    if (exportToPptx && hasFabricScene) {
      const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
      if (fs.existsSync(originalPptxPath) && !fs.existsSync(untouchedBackup)) {
        fs.copyFileSync(originalPptxPath, untouchedBackup);
      }
      const allSlidesForExport = await this.buildExportScenesForPresentation(preaching, folderAbs, {
        index: idx,
        sceneData,
        notes
      });
      await PresentationConverter.exportScenesToPptx(allSlidesForExport, originalPptxPath);
    }

    this.cleanupOldEditedVariant(folderAbs, prevRel, nextImageRel, baseRel);

    const updatedSlide = this.repo.updateSlideContent(id, idx, {
      slideImagePath: nextImageRel,
      baseImagePath: baseRel,
      slideTitle: slideTitle !== undefined ? slideTitle : slide.slide_title,
      slideText: slideText !== undefined ? slideText : slide.slide_text,
      notes: notes !== undefined ? notes : slide.notes,
      editorSceneJson: hasFabricScene ? sceneData : null
    });

    // Actualizar proyección en vivo suavemente sin disparar transición si esta diapositiva está al aire
    const liveState = projectionService.getState?.();
    const isCurrentlyLive = liveState?.activeContent?.module === 'preaching' &&
      this.activePresentationState?.preachingId === id &&
      this.activePresentationState?.slideIndex === idx;

    if (isCurrentlyLive) {
      this.projectSlide(id, idx, null, null, { suppressTransition: true });
    }

    return {
      presentation: this.getById(id),
      slide: updatedSlide
    };
  }

  /**
   * Restaura una diapositiva editada a su diseño e imagen original intactos
   */
  restoreSlideOriginal(preachingId, slideIndex) {
    this.init();
    const id = Number(preachingId);
    const idx = Number(slideIndex);
    const preaching = this.repo.getById(id);
    if (!preaching) throw new Error('Presentación no encontrada.');
    const slide = preaching.slides?.[idx];
    if (!slide) throw new Error(`Diapositiva #${idx + 1} no encontrada.`);

    const baseRel = slide.base_image_path || slide.slide_image_path;
    const prevRel = slide.slide_image_path;
    const { folderAbs } = this.resolveSlideFolder(id, slide);

    let restoredTitle = slide.slide_title;
    let restoredText = slide.slide_text;
    let restoredNotes = slide.notes;

    const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
    if (fs.existsSync(untouchedBackup)) {
      const metaList = PresentationConverter.extractPptxMetadata(untouchedBackup);
      const metaIdx = (slide.source_slide_index !== null && slide.source_slide_index !== undefined)
        ? Number(slide.source_slide_index)
        : idx;
      const meta = metaList[metaIdx];
      if (meta) {
        restoredTitle = meta.title;
        restoredText = meta.text;
        restoredNotes = meta.notes;
      }
    }

    this.cleanupOldEditedVariant(folderAbs, prevRel, baseRel, baseRel);

    const restoredSlide = this.repo.updateSlideContent(id, idx, {
      slideImagePath: baseRel,
      baseImagePath: baseRel,
      slideTitle: restoredTitle,
      slideText: restoredText,
      notes: restoredNotes,
      editorSceneJson: null
    });

    const liveState = projectionService.getState?.();
    const isCurrentlyLive = liveState?.activeContent?.module === 'preaching' &&
      this.activePresentationState?.preachingId === id &&
      this.activePresentationState?.slideIndex === idx;

    if (isCurrentlyLive) {
      this.projectSlide(id, idx, null, null, { suppressTransition: true });
    }

    return {
      presentation: this.getById(id),
      slide: restoredSlide
    };
  }

  /**
   * Duplica una diapositiva completa justo después de su posición actual,
   * conservando su diseño, escena editable y sincronizando el archivo .pptx si existe.
   */
  async duplicateSlide(preachingId, slideIndex) {
    this.init();
    const id = Number(preachingId);
    const idx = Number(slideIndex);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(idx) || idx < 0) {
      throw new Error('Identificador de presentación o diapositiva inválido.');
    }

    const preaching = this.repo.getById(id);
    if (!preaching) throw new Error('Presentación no encontrada.');
    const slide = preaching.slides?.[idx];
    if (!slide) throw new Error(`Diapositiva #${idx + 1} no encontrada.`);

    const insertAt = idx + 1;
    const { relDir, folderAbs } = this.resolveSlideFolder(id, slide);
    const stamp = Date.now();
    const padNum = String(insertAt + 1).padStart(3, '0');

    const copySlideImage = (relPath, tag) => {
      if (!relPath) return relPath;
      const cleanRel = String(relPath).replace(/^\/+/, '');
      const srcAbs = path.join(this.mediaDir, cleanRel);
      if (!fs.existsSync(srcAbs)) return cleanRel;
      const ext = path.extname(cleanRel) || '.png';
      const newFilename = `slide-${padNum}-dup-${tag}-${stamp}${ext}`;
      fs.copyFileSync(srcAbs, path.join(folderAbs, newFilename));
      return `${relDir}/${newFilename}`;
    };

    const srcSlideRel = (slide.slide_image_path || '').replace(/^\/+/, '');
    const srcBaseRel = (slide.base_image_path || slide.slide_image_path || '').replace(/^\/+/, '');
    const dupSlideRel = copySlideImage(srcSlideRel, 'view');
    const dupBaseRel = (srcBaseRel && srcBaseRel !== srcSlideRel)
      ? copySlideImage(srcBaseRel, 'base')
      : dupSlideRel;

    const duplicatedSceneJson = slide.overlays_json || (slide.editorScene ? JSON.stringify(slide.editorScene) : null);
    const sourceSlideIndex = (slide.source_slide_index !== null && slide.source_slide_index !== undefined)
      ? Number(slide.source_slide_index)
      : idx;

    this.repo.duplicateSlideRow(id, idx, {
      slideImagePath: dupSlideRel || srcSlideRel,
      baseImagePath: dupBaseRel || dupSlideRel || srcBaseRel,
      slideTitle: slide.slide_title,
      slideText: slide.slide_text,
      notes: slide.notes,
      overlaysJson: duplicatedSceneJson,
      sourceSlideIndex
    });

    const originalPptxPath = path.join(folderAbs, 'original.pptx');
    const untouchedBackup = path.join(folderAbs, 'original.untouched.pptx');
    if (fs.existsSync(originalPptxPath)) {
      try {
        if (!fs.existsSync(untouchedBackup)) {
          fs.copyFileSync(originalPptxPath, untouchedBackup);
        }
        const updatedPresForExport = this.repo.getById(id);
        const allScenes = await this.buildExportScenesForPresentation(updatedPresForExport, folderAbs);
        await PresentationConverter.exportScenesToPptx(allScenes, originalPptxPath);
      } catch (err) {
        console.warn('[PreachingService] No se pudo sincronizar .pptx al duplicar diapositiva:', err.message);
      }
    }

    if (this.activePresentationState?.preachingId === id && this.activePresentationState.slideIndex > idx) {
      this.activePresentationState.slideIndex += 1;
    }

    const updatedPres = this.getById(id);
    return {
      presentation: updatedPres,
      slideIndex: insertAt,
      slide: updatedPres?.slides?.[insertAt] || null
    };
  }

  /**
   * Proyecta una diapositiva específica y guarda la posición actual
   */
  projectSlide(preachingId, slideIndex, forceRenderMode = null, forceTransition = null, options = {}) {
    this.init();
    const preaching = this.repo.getById(preachingId);
    if (!preaching) throw new Error('Presentación no encontrada');

    const slide = preaching.slides[slideIndex];
    if (!slide) throw new Error(`Diapositiva ${slideIndex} no existe`);

    const renderMode = forceRenderMode || preaching.render_mode || 'original';
    const prevId = this.activePresentationState?.preachingId;
    const prevIdx = this.activePresentationState?.slideIndex ?? -1;
    const transitionDirection = (prevId === preachingId && slideIndex < prevIdx) ? -1 : 1;
    const slideTransition = forceTransition
      ? PreachingService.normalizeSlideTransition(forceTransition)
      : this.slideTransition;

    // Memorizar estado en el servicio y en SQLite para que el cambio a la Biblia no lo pierda
    this.activePresentationState = { preachingId, slideIndex };
    this.repo.updateLastSlideIndex(preachingId, slideIndex);
    this.slideChangeSeq += 1;

    const cleanPath = (slide.slide_image_path || '').replace(/^\/+/, '');
    const slideUrl = `bible-media://preachings/${cleanPath}`;

    // Emitir a la proyección congregacional
    projectionService.project({
      module: 'preaching',
      preachingId,
      slideIndex,
      title: preaching.title,
      preacher: preaching.preacher || '',
      slideTitle: slide.slide_title || slide.title || `Diapositiva ${slideIndex + 1}`,
      text: slide.slide_text || slide.text || slide.notes || `[Diapositiva ${slideIndex + 1}]`,
      reference: preaching.bible_passage || preaching.title,
      slideUrl,
      renderMode, // 'original' (fiel al 100%) o 'church_bg' (con fondo del culto)
      slideTransition,
      suppressTransition: Boolean(options?.suppressTransition),
      transitionDirection,
      slideChangeToken: this.slideChangeSeq,
      currentSlide: slideIndex + 1,
      totalSlides: preaching.slide_count
    });

    return {
      preachingId,
      slideIndex,
      renderMode,
      slideTransition,
      transitionDirection,
      totalSlides: preaching.slide_count
    };
  }

  /**
   * Reanuda la predicación exactamente en la diapositiva en la que quedó tras consultar la Biblia
   */
  resumeActivePreaching() {
    if (!this.activePresentationState.preachingId) return null;
    return this.projectSlide(
      this.activePresentationState.preachingId,
      this.activePresentationState.slideIndex
    );
  }

  /**
   * Avanza a la siguiente diapositiva de la predicación activa
   */
  nextSlide() {
    this.init();
    if (!this.activePresentationState.preachingId) return null;
    const preaching = this.repo.getById(this.activePresentationState.preachingId);
    if (!preaching || !preaching.slides) return null;
    const nextIdx = this.activePresentationState.slideIndex + 1;
    if (nextIdx < preaching.slides.length) {
      return this.projectSlide(this.activePresentationState.preachingId, nextIdx);
    }
    return null;
  }

  /**
   * Retrocede a la diapositiva anterior de la predicación activa
   */
  prevSlide() {
    this.init();
    if (!this.activePresentationState.preachingId) return null;
    const prevIdx = this.activePresentationState.slideIndex - 1;
    if (prevIdx >= 0) {
      return this.projectSlide(this.activePresentationState.preachingId, prevIdx);
    }
    return null;
  }

  delete(id) {
    this.init();
    if (this._impressWatcherState?.preachingId === id) {
      this.stopImpressWatcher();
    }
    // Eliminar carpeta de medios asociada si existe
    try {
      const presDir = path.join(this.mediaDir, `pres_${id}`);
      if (fs.existsSync(presDir)) {
        fs.rmSync(presDir, { recursive: true, force: true });
      }
    } catch (e) {
      console.warn('[PreachingService] No se pudo eliminar directorio de medios:', e.message);
    }
    return this.repo.delete(id);
  }
}

const defaultPreachingService = new PreachingService();
defaultPreachingService.PreachingService = PreachingService;
defaultPreachingService.VALID_SLIDE_TRANSITIONS = VALID_SLIDE_TRANSITIONS;
module.exports = defaultPreachingService;
