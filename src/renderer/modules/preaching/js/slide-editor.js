import * as fabric from '../../../vendor/fabric.min.mjs';

const CANVAS_W = 1920;
const CANVAS_H = 1080;

const SELECTION_STYLE = {
  borderColor: '#3B82F6',
  borderScaleFactor: 2.5,
  cornerColor: '#FFFFFF',
  cornerStrokeColor: '#2563EB',
  cornerStyle: 'circle',
  cornerSize: 22,
  transparentCorners: false,
  padding: 6
};

/**
 * BIBLE / IMA — PreachingSlideEditorModal (Motor PowerPoint Profesional MIT)
 * Utiliza Fabric.js (MIT) + escenas extraídas por pptxtojson (MIT) + exportación PptxGenJS (MIT)
 * e integración directa con LibreOffice Impress (MPL 2.0) para editar libremente sin parches.
 */
export class PreachingSlideEditorModal {
  constructor({ onSaved, onExternalSync, onSlideActivated } = {}) {
    this.onSaved = typeof onSaved === 'function' ? onSaved : () => {};
    this.onExternalSync = typeof onExternalSync === 'function' ? onExternalSync : () => {};
    this.onSlideActivated = typeof onSlideActivated === 'function' ? onSlideActivated : () => {};
    this.preaching = null;
    this.slideIndex = 0;
    this.slide = null;
    this.sceneMeta = { mode: 'image-scene', hasPptxFile: false, hasLibreOffice: false, themeColors: [] };
    this.isSaving = false;
    this._historyPaused = false;
    this._undoStack = [];
    this._redoStack = [];
    this._cleanSnapshot = null;
    this._cleanMetaSnapshot = null;
    this._pendingNavIndex = null;
    this._eyedropperActive = false;
    this._lastPickedColor = null;
    this.canvas = null;

    this.modalEl = document.getElementById('slideEditorModal');
    this.backdropEl = document.getElementById('slideEditorBackdrop');
    this.btnClose = document.getElementById('btnCloseSlideEditor');
    this.btnCancel = document.getElementById('btnCancelSlideEditor');
    this.btnSave = document.getElementById('btnSaveSlideEditor');
    this.btnRestore = document.getElementById('btnRestoreSlideOriginal');
    this.chkExportPptx = document.getElementById('chkExportToPptx');
    this.titleLabel = document.getElementById('slideEditorTitleBadge');
    this.btnSlidePrev = document.getElementById('btnEditorSlidePrev');
    this.btnSlideNext = document.getElementById('btnEditorSlideNext');
    this.dirtyBanner = document.getElementById('editorDirtyBanner');
    this.btnDirtySaveGo = document.getElementById('btnEditorDirtySaveGo');
    this.btnDirtyDiscardGo = document.getElementById('btnEditorDirtyDiscardGo');
    this.btnDirtyStay = document.getElementById('btnEditorDirtyStay');
    this.statusLabel = document.getElementById('slideEditorStatusText');

    // Escenario, guías y cuentagotas
    this.stageContainer = document.getElementById('editorStageContainer');
    this.canvasEl = document.getElementById('editorFabricCanvas');
    this.guideVertical = document.getElementById('editorGuideVertical');
    this.guideHorizontal = document.getElementById('editorGuideHorizontal');
    this.eyedropperBadge = document.getElementById('editorEyedropperBadge');
    this.eyedropperDot = document.getElementById('editorEyedropperDot');
    this.eyedropperHex = document.getElementById('editorEyedropperHex');

    // Cinta de herramientas PowerPoint
    this.btnAddText = document.getElementById('btnEditorAddText');
    this.shapeButtons = Array.from(document.querySelectorAll('.editor-add-shape-btn'));
    this.btnAddImage = document.getElementById('btnEditorAddImage');
    this.btnEyedropper = document.getElementById('btnEditorEyedropper');
    this.btnUndo = document.getElementById('btnEditorUndo');
    this.btnRedo = document.getElementById('btnEditorRedo');
    this.btnOpenImpress = document.getElementById('btnEditorOpenImpress');
    this.btnSyncImpress = document.getElementById('btnEditorSyncImpress');

    // Capas e inspector
    this.layerListContainer = document.getElementById('editorLayersList');
    this.overlayEmptyHint = document.getElementById('editorOverlayEmptyHint');
    this.objectPropsCard = document.getElementById('editorObjectPropsCard');
    this.textPropsGroup = document.getElementById('editorTextPropsGroup');
    this.shapePropsGroup = document.getElementById('editorShapePropsGroup');

    // Propiedades de Texto
    this.inputObjText = document.getElementById('inputEditorObjText');
    this.selectFontFamily = document.getElementById('selectEditorFontFamily');
    this.rangeFontSize = document.getElementById('rangeEditorFontSize');
    this.inputFontSizeNum = document.getElementById('inputEditorFontSizeNum');
    this.labelFontSize = document.getElementById('labelEditorFontSize');
    this.inputTextColor = document.getElementById('inputEditorTextColor');
    this.labelTextHex = document.getElementById('labelEditorTextHex');
    this.btnBold = document.getElementById('btnEditorBold');
    this.btnItalic = document.getElementById('btnEditorItalic');
    this.btnUnderline = document.getElementById('btnEditorUnderline');
    this.btnShadow = document.getElementById('btnEditorShadow');
    this.alignButtons = Array.from(document.querySelectorAll('.editor-align-btn'));
    this.inputTextBoxBg = document.getElementById('inputEditorTextBoxBg');
    this.btnClearTextBoxBg = document.getElementById('btnEditorClearTextBoxBg');

    // Propiedades de Forma
    this.inputFillColor = document.getElementById('inputEditorFillColor');
    this.btnClearShapeFill = document.getElementById('btnEditorClearShapeFill');
    this.inputStrokeColor = document.getElementById('inputEditorStrokeColor');
    this.inputStrokeWidth = document.getElementById('rangeEditorStrokeWidth');

    // Comunes
    this.rangeOpacity = document.getElementById('rangeEditorOpacity');
    this.labelOpacity = document.getElementById('labelEditorOpacity');
    this.rangeAngle = document.getElementById('rangeEditorAngle');
    this.labelAngle = document.getElementById('labelEditorAngle');
    this.posButtons = Array.from(document.querySelectorAll('.editor-pos-btn'));
    this.btnStepUp = document.getElementById('btnEditorStepUp');
    this.btnStepDown = document.getElementById('btnEditorStepDown');
    this.btnBringFront = document.getElementById('btnEditorBringFront');
    this.btnSendBack = document.getElementById('btnEditorSendBack');
    this.btnDuplicateObj = document.getElementById('btnEditorDuplicate');
    this.btnDeleteObj = document.getElementById('btnEditorDeleteObj');

    // Fondo de Diapositiva y Tema
    this.inputSlideBgColor = document.getElementById('inputEditorSlideBgColor');
    this.btnSetSlideBgImg = document.getElementById('btnEditorSetSlideBgImg');
    this.btnClearSlideBg = document.getElementById('btnEditorClearSlideBg');
    this.themeColorsWrap = document.getElementById('editorThemeColorsWrap');
    this.themeColorsRow = document.getElementById('editorThemeColorsRow');
    this.swatchButtons = Array.from(document.querySelectorAll('.editor-color-swatch'));

    // Fondo del Culto & Notas
    this.inputSlideTitle = document.getElementById('inputEditorSlideTitle');
    this.inputSlideText = document.getElementById('inputEditorSlideText');
    this.inputSlideNotes = document.getElementById('inputEditorSlideNotes');

    this.initCanvas();
    this.bindEvents();
  }

  initCanvas() {
    if (!this.canvasEl || this.canvas) return;
    this.canvas = new fabric.Canvas(this.canvasEl, {
      width: CANVAS_W,
      height: CANVAS_H,
      backgroundColor: '#0F172A',
      preserveObjectStacking: true,
      selection: true
    });
    this.syncCanvasViewportSize();

    if (typeof ResizeObserver === 'function' && this.stageContainer) {
      this._resizeObserver = new ResizeObserver(() => this.syncCanvasViewportSize());
      this._resizeObserver.observe(this.stageContainer);
    }

    const refreshSelectionUI = () => {
      this.syncInspector();
      this.renderLayerList();
    };

    this.canvas.on('selection:created', refreshSelectionUI);
    this.canvas.on('selection:updated', refreshSelectionUI);
    this.canvas.on('selection:cleared', () => {
      this.hideSnapGuides();
      refreshSelectionUI();
    });

    this.canvas.on('text:changed', () => {
      const obj = this.canvas.getActiveObject();
      if (obj && this.isTextbox(obj) && this.inputObjText) {
        this.inputObjText.value = obj.text || '';
      }
      this.renderLayerList();
    });

    this.canvas.on('text:selection:changed', () => {
      this.syncInspector();
    });

    this.canvas.on('text:editing:exited', () => {
      this.pushHistory();
      refreshSelectionUI();
    });

    this.canvas.on('object:moving', (opt) => {
      const obj = opt.target;
      if (!obj) return;
      const center = obj.getCenterPoint();
      let snappedX = false;
      let snappedY = false;

      if (Math.abs(center.x - CANVAS_W / 2) <= 22) {
        obj.setPositionByOrigin(new fabric.Point(CANVAS_W / 2, center.y), 'center', 'center');
        snappedX = true;
      }
      if (Math.abs(center.y - CANVAS_H / 2) <= 18) {
        const cur = obj.getCenterPoint();
        obj.setPositionByOrigin(new fabric.Point(cur.x, CANVAS_H / 2), 'center', 'center');
        snappedY = true;
      }

      if (this.guideVertical) this.guideVertical.style.display = snappedX ? 'block' : 'none';
      if (this.guideHorizontal) this.guideHorizontal.style.display = snappedY ? 'block' : 'none';
    });

    this.canvas.on('object:modified', (opt) => {
      this.hideSnapGuides();
      const target = opt?.target;
      if (target && this.isTextbox(target) && (target.scaleX !== 1 || target.scaleY !== 1)) {
        this.normalizeTextboxScale(target);
      }
      this.pushHistory();
      refreshSelectionUI();
    });

    this.canvas.on('object:added', () => {
      if (!this._historyPaused) {
        this.pushHistory();
        refreshSelectionUI();
      }
    });

    this.canvas.on('object:removed', () => {
      if (!this._historyPaused) {
        this.pushHistory();
        refreshSelectionUI();
      }
    });

    this.canvas.on('mouse:up', () => {
      this.hideSnapGuides();
    });
  }

  syncCanvasViewportSize() {
    if (!this.canvas) return;
    this.canvas.setDimensions({ width: '100%', height: '100%' }, { cssOnly: true });
    this.canvas.calcOffset();
  }

  normalizeTextboxScale(tb) {
    if (!this.isTextbox(tb)) return;
    const sx = Number(tb.scaleX || 1);
    const sy = Number(tb.scaleY || 1);
    if (sx === 1 && sy === 1) return;

    const nextWidth = Math.max(80, Math.round((tb.width || 400) * sx));
    const nextFontSize = Math.max(12, Math.min(260, Math.round((tb.fontSize || 54) * sy)));

    if (tb.styles && sy !== 1) {
      for (const lineKey of Object.keys(tb.styles)) {
        const lineObj = tb.styles[lineKey];
        if (!lineObj) continue;
        for (const charKey of Object.keys(lineObj)) {
          if (lineObj[charKey]?.fontSize) {
            lineObj[charKey].fontSize = Math.max(12, Math.min(260, Math.round(lineObj[charKey].fontSize * sy)));
          }
        }
      }
    }

    tb.set({
      width: nextWidth,
      fontSize: nextFontSize,
      scaleX: 1,
      scaleY: 1
    });
    if (typeof tb.initDimensions === 'function') tb.initDimensions();
    tb.setCoords();
  }

  isOpen() {
    return Boolean(this.modalEl && this.modalEl.style.display !== 'none');
  }

  isTextbox(obj) {
    return Boolean(obj && (obj.type === 'textbox' || obj.type === 'Textbox' || obj.type === 'i-text' || obj.type === 'IText'));
  }

  isShapeObj(obj) {
    if (!obj || this.isTextbox(obj)) return false;
    const t = String(obj.type || '').toLowerCase();
    return ['rect', 'ellipse', 'circle', 'triangle', 'line', 'path'].includes(t);
  }

  hideSnapGuides() {
    if (this.guideVertical) this.guideVertical.style.display = 'none';
    if (this.guideHorizontal) this.guideHorizontal.style.display = 'none';
  }

  buildFabricGradient(gradDesc, width, height) {
    const colors = Array.isArray(gradDesc?.colors) ? gradDesc.colors : [];
    if (colors.length < 2) return null;
    const angleRad = ((Number(gradDesc.rot || 0)) * Math.PI) / 180;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const cx = width / 2;
    const cy = height / 2;
    const halfLen = Math.max(width, height) / 2;
    return new fabric.Gradient({
      type: gradDesc.path === 'circle' ? 'radial' : 'linear',
      coords: gradDesc.path === 'circle'
        ? { x1: cx, y1: cy, r1: 0, x2: cx, y2: cy, r2: halfLen }
        : {
            x1: cx - cos * halfLen,
            y1: cy - sin * halfLen,
            x2: cx + cos * halfLen,
            y2: cy + sin * halfLen
          },
      colorStops: colors.map((c, i) => ({
        offset: Math.max(0, Math.min(1, Number(c.pos) > 1 ? Number(c.pos) / 100 : (Number.isFinite(Number(c.pos)) ? Number(c.pos) : i / (colors.length - 1)))),
        color: c.color
      }))
    });
  }

  getMetaSnapshot() {
    return JSON.stringify({
      title: this.inputSlideTitle?.value || '',
      text: this.inputSlideText?.value || '',
      notes: this.inputSlideNotes?.value || ''
    });
  }

  isDirty() {
    const currentScene = this._undoStack[this._undoStack.length - 1];
    const sceneChanged = Boolean(this._cleanSnapshot && currentScene && currentScene !== this._cleanSnapshot);
    const metaChanged = Boolean(this._cleanMetaSnapshot && this.getMetaSnapshot() !== this._cleanMetaSnapshot);
    return sceneChanged || metaChanged;
  }

  hideDirtyBanner() {
    this._pendingNavIndex = null;
    if (this.dirtyBanner) this.dirtyBanner.style.display = 'none';
  }

  requestNavigateSlide(targetIdx) {
    if (!this.preaching || !Array.isArray(this.preaching.slides)) return;
    const clamped = Math.max(0, Math.min(this.preaching.slides.length - 1, targetIdx));
    if (clamped === this.slideIndex) return;

    if (!this.isDirty()) {
      this.onSlideActivated(clamped);
      this.open(this.preaching, clamped);
      return;
    }

    this._pendingNavIndex = clamped;
    if (this.dirtyBanner) this.dirtyBanner.style.display = 'flex';
  }

  toggleEyedropper(forceState = null) {
    const next = forceState !== null ? Boolean(forceState) : !this._eyedropperActive;
    this._eyedropperActive = next;
    this.btnEyedropper?.classList.toggle('active', next);
    this.stageContainer?.classList.toggle('eyedropper-active', next);
    if (!next && this.eyedropperBadge) {
      this.eyedropperBadge.style.display = 'none';
    }
    if (this.canvas) {
      this.canvas.selection = !next;
      if (next) this.canvas.discardActiveObject();
      this.canvas.requestRenderAll();
    }
    if (this.statusLabel && next) {
      this.statusLabel.textContent = 'Cuentagotas activo: haz clic sobre cualquier píxel de la diapositiva';
    }
  }

  sampleColorAtClientPoint(clientX, clientY) {
    if (!this.canvas || !this.stageContainer) return null;
    const lower = this.canvas.lowerCanvasEl;
    if (!lower) return null;
    const rect = this.stageContainer.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const normX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const px = Math.min(lower.width - 1, Math.max(0, Math.round(normX * lower.width)));
    const py = Math.min(lower.height - 1, Math.max(0, Math.round(normY * lower.height)));

    try {
      const ctx = lower.getContext('2d', { willReadFrequently: true });
      const data = ctx.getImageData(px, py, 1, 1).data;
      const hex = `#${[data[0], data[1], data[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
      return {
        hex,
        localX: Math.round(clientX - rect.left),
        localY: Math.round(clientY - rect.top)
      };
    } catch {
      return null;
    }
  }

  bindEvents() {
    if (!this.modalEl) return;

    this.btnClose?.addEventListener('click', () => this.close());
    this.btnCancel?.addEventListener('click', () => this.close());
    this.backdropEl?.addEventListener('click', () => this.close());

    // Navegación entre diapositivas dentro del editor
    this.btnSlidePrev?.addEventListener('click', () => this.requestNavigateSlide(this.slideIndex - 1));
    this.btnSlideNext?.addEventListener('click', () => this.requestNavigateSlide(this.slideIndex + 1));
    this.btnDirtySaveGo?.addEventListener('click', async () => {
      const target = this._pendingNavIndex;
      this.hideDirtyBanner();
      const savedOk = await this.save({ closeAfterSave: false });
      if (savedOk && target !== null && this.preaching) {
        this.onSlideActivated(target);
        await this.open(this.preaching, target);
      }
    });
    this.btnDirtyDiscardGo?.addEventListener('click', () => {
      const target = this._pendingNavIndex;
      this.hideDirtyBanner();
      if (target !== null && this.preaching) {
        this.onSlideActivated(target);
        this.open(this.preaching, target);
      }
    });
    this.btnDirtyStay?.addEventListener('click', () => this.hideDirtyBanner());

    // Cuentagotas en lienzo
    this.btnEyedropper?.addEventListener('click', () => this.toggleEyedropper());
    this.stageContainer?.addEventListener('mousemove', (e) => {
      if (!this._eyedropperActive || !this.eyedropperBadge) return;
      const sample = this.sampleColorAtClientPoint(e.clientX, e.clientY);
      if (!sample) return;
      this.eyedropperBadge.style.display = 'inline-flex';
      this.eyedropperBadge.style.left = `${sample.localX}px`;
      this.eyedropperBadge.style.top = `${sample.localY}px`;
      if (this.eyedropperDot) this.eyedropperDot.style.backgroundColor = sample.hex;
      if (this.eyedropperHex) this.eyedropperHex.textContent = sample.hex;
    });
    this.stageContainer?.addEventListener('mouseleave', () => {
      if (this.eyedropperBadge) this.eyedropperBadge.style.display = 'none';
    });
    this.stageContainer?.addEventListener('mousedown', (e) => {
      if (!this._eyedropperActive) return;
      e.preventDefault();
      e.stopPropagation();
      const sample = this.sampleColorAtClientPoint(e.clientX, e.clientY);
      this.toggleEyedropper(false);
      if (!sample) return;
      this._lastPickedColor = sample.hex;
      if (this.inputTextColor) this.inputTextColor.value = sample.hex;
      if (this.inputFillColor) this.inputFillColor.value = sample.hex;
      if (this.inputSlideBgColor) this.inputSlideBgColor.value = sample.hex;
      if (this.labelTextHex) this.labelTextHex.textContent = sample.hex;
      if (this.statusLabel) {
        this.statusLabel.textContent = `Color muestreado: ${sample.hex} (listo para formas, texto o fondo)`;
      }
    }, true);

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen()) return;
      const activeObj = this.canvas?.getActiveObject();
      const isEditingTextOnCanvas = Boolean(activeObj && activeObj.isEditing);
      const isFormFocused = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      if (e.key === 'Escape') {
        e.preventDefault();
        if (this._eyedropperActive) {
          this.toggleEyedropper(false);
        } else if (isEditingTextOnCanvas) {
          activeObj.exitEditing();
          this.canvas.requestRenderAll();
          this.syncInspector();
        } else {
          this.close();
        }
        return;
      }

      if (isEditingTextOnCanvas || isFormFocused) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.duplicateSelected();
        return;
      }

      if (!activeObj) return;

      const step = e.shiftKey ? 24 : 6;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        activeObj.set('left', (activeObj.left || 0) - step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        activeObj.set('left', (activeObj.left || 0) + step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeObj.set('top', (activeObj.top || 0) - step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeObj.set('top', (activeObj.top || 0) + step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        this.deleteSelected();
      }
    });

    // Herramientas de inserción
    this.btnAddText?.addEventListener('click', () => this.addTextboxObject());
    this.shapeButtons.forEach((btn) => {
      btn.addEventListener('click', () => this.addShapeObject(btn.dataset.shape || 'rect'));
    });
    this.btnAddImage?.addEventListener('click', () => this.addImageFromPicker());
    this.btnUndo?.addEventListener('click', () => this.undo());
    this.btnRedo?.addEventListener('click', () => this.redo());

    // LibreOffice Impress directo (MPL 2.0)
    this.btnOpenImpress?.addEventListener('click', () => this.openInImpress());
    this.btnSyncImpress?.addEventListener('click', () => this.syncFromImpress());

    // Propiedades de texto (soporta edición global y selección parcial dentro del Textbox)
    this.inputObjText?.addEventListener('input', () => {
      const obj = this.canvas?.getActiveObject();
      if (!this.isTextbox(obj)) return;
      obj.set('text', this.inputObjText.value);
      obj.setCoords();
      this.canvas.requestRenderAll();
      this.renderLayerList();
    });
    this.inputObjText?.addEventListener('change', () => this.pushHistory());

    this.selectFontFamily?.addEventListener('change', () => {
      this.applyTextFormat({ fontFamily: this.selectFontFamily.value });
    });

    const applyFontSizePx = (rawVal, record = true) => {
      const val = Math.max(12, Math.min(260, Math.round(Number(rawVal) || 54)));
      if (this.rangeFontSize) this.rangeFontSize.value = String(Math.max(14, Math.min(240, val)));
      if (this.inputFontSizeNum) this.inputFontSizeNum.value = String(val);
      if (this.labelFontSize) this.labelFontSize.textContent = `${val}px`;
      this.applyTextFormat({ fontSize: val }, record);
    };

    this.rangeFontSize?.addEventListener('input', () => applyFontSizePx(this.rangeFontSize.value, false));
    this.rangeFontSize?.addEventListener('change', () => applyFontSizePx(this.rangeFontSize.value, true));
    this.inputFontSizeNum?.addEventListener('change', () => applyFontSizePx(this.inputFontSizeNum.value, true));

    const onTextColorChange = () => {
      const hex = String(this.inputTextColor.value || '#FFFFFF').toUpperCase();
      if (this.labelTextHex) this.labelTextHex.textContent = hex;
      this.applyTextFormat({ fill: hex });
      this.syncSwatchHighlights(hex);
    };
    this.inputTextColor?.addEventListener('input', onTextColorChange);
    this.inputTextColor?.addEventListener('change', onTextColorChange);

    this.btnBold?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      const isBold = style.fontWeight === 'bold' || style.fontWeight === '700' || Number(style.fontWeight) >= 600;
      this.applyTextFormat({ fontWeight: isBold ? 'normal' : 'bold' });
    });

    this.btnItalic?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      this.applyTextFormat({ fontStyle: style.fontStyle === 'italic' ? 'normal' : 'italic' });
    });

    this.btnUnderline?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      this.applyTextFormat({ underline: !style.underline });
    });

    this.btnShadow?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      const nextShadow = obj.shadow ? null : new fabric.Shadow({ color: 'rgba(0,0,0,0.82)', blur: 10, offsetX: 0, offsetY: 3 });
      this.applyPropsToActive({ shadow: nextShadow });
    });

    this.alignButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.applyPropsToActive({ textAlign: btn.dataset.align || 'left' });
      });
    });

    const onTextBgChange = () => {
      this.applyPropsToActive({ backgroundColor: this.inputTextBoxBg.value });
    };
    this.inputTextBoxBg?.addEventListener('input', onTextBgChange);
    this.inputTextBoxBg?.addEventListener('change', onTextBgChange);
    this.btnClearTextBoxBg?.addEventListener('click', () => {
      this.applyPropsToActive({ backgroundColor: '' });
    });

    // Propiedades de forma
    const onShapeFillChange = () => this.applyPropsToActive({ fill: this.inputFillColor.value });
    this.inputFillColor?.addEventListener('input', onShapeFillChange);
    this.inputFillColor?.addEventListener('change', onShapeFillChange);
    this.btnClearShapeFill?.addEventListener('click', () => this.applyPropsToActive({ fill: 'transparent' }));

    const onStrokeColorChange = () => {
      const w = Number(this.inputStrokeWidth?.value) || 2;
      this.applyPropsToActive({ stroke: this.inputStrokeColor.value, strokeWidth: w });
    };
    this.inputStrokeColor?.addEventListener('input', onStrokeColorChange);
    this.inputStrokeColor?.addEventListener('change', onStrokeColorChange);
    this.inputStrokeWidth?.addEventListener('input', () => {
      const w = Math.max(0, Number(this.inputStrokeWidth.value) || 0);
      this.applyPropsToActive({ strokeWidth: w });
    });

    // Comunes: opacidad, rotación, posición, z-order
    this.rangeOpacity?.addEventListener('input', () => {
      const pct = Number(this.rangeOpacity.value) || 100;
      if (this.labelOpacity) this.labelOpacity.textContent = `${pct}%`;
      this.applyPropsToActive({ opacity: Math.max(0.05, Math.min(1, pct / 100)) }, false);
    });
    this.rangeOpacity?.addEventListener('change', () => this.pushHistory());

    this.rangeAngle?.addEventListener('input', () => {
      const deg = Number(this.rangeAngle.value) || 0;
      if (this.labelAngle) this.labelAngle.textContent = `${deg}°`;
      const obj = this.canvas?.getActiveObject();
      if (obj) {
        obj.rotate(deg);
        obj.setCoords();
        this.canvas.requestRenderAll();
      }
    });
    this.rangeAngle?.addEventListener('change', () => this.pushHistory());

    this.posButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const obj = this.canvas?.getActiveObject();
        if (!obj) return;
        const center = obj.getCenterPoint();
        if (btn.dataset.pos === 'center-h') {
          obj.setPositionByOrigin(new fabric.Point(CANVAS_W / 2, center.y), 'center', 'center');
        } else if (btn.dataset.pos === 'center-v') {
          obj.setPositionByOrigin(new fabric.Point(center.x, CANVAS_H / 2), 'center', 'center');
        }
        obj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      });
    });

    this.btnStepUp?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj || typeof this.canvas.bringObjectForward !== 'function') return;
      this.canvas.bringObjectForward(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnStepDown?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj || typeof this.canvas.sendObjectBackwards !== 'function') return;
      this.canvas.sendObjectBackwards(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnBringFront?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      this.canvas.bringObjectToFront(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnSendBack?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      this.canvas.sendObjectToBack(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnDuplicateObj?.addEventListener('click', () => this.duplicateSelected());
    this.btnDeleteObj?.addEventListener('click', () => this.deleteSelected());

    // Fondo de diapositiva y swatches rápidos
    const onSlideBgColor = () => {
      this.setSlideBackgroundColor(this.inputSlideBgColor.value);
    };
    this.inputSlideBgColor?.addEventListener('input', onSlideBgColor);
    this.inputSlideBgColor?.addEventListener('change', onSlideBgColor);

    this.btnSetSlideBgImg?.addEventListener('click', () => this.setSlideBackgroundFromPicker());
    this.btnClearSlideBg?.addEventListener('click', () => {
      if (!this.canvas) return;
      this.canvas.backgroundImage = null;
      this.canvas.requestRenderAll();
      this.pushHistory();
    });

    this.swatchButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = String(btn.dataset.color || '#FFFFFF').toUpperCase();
        const target = btn.dataset.target || 'text';
        if (target === 'slideBg') {
          if (this.inputSlideBgColor) this.inputSlideBgColor.value = hex;
          this.setSlideBackgroundColor(hex);
        } else {
          if (this.inputTextColor) this.inputTextColor.value = hex;
          if (this.labelTextHex) this.labelTextHex.textContent = hex;
          this.applyTextFormat({ fill: hex });
          this.syncSwatchHighlights(hex);
        }
      });
    });

    this.btnRestore?.addEventListener('click', () => this.restoreOriginal());
    this.btnSave?.addEventListener('click', () => this.save({ closeAfterSave: true }));
  }

  async open(preaching, slideIndex) {
    if (!this.modalEl || !preaching || !Array.isArray(preaching.slides)) return;
    const total = preaching.slides.length;
    const safeIdx = Math.max(0, Math.min(total - 1, Number(slideIndex) || 0));
    const slide = preaching.slides[safeIdx];
    if (!slide) return;

    this.preaching = preaching;
    this.slideIndex = safeIdx;
    this.slide = slide;
    this._undoStack = [];
    this._redoStack = [];
    this._cleanSnapshot = null;
    this.hideDirtyBanner();
    this.toggleEyedropper(false);
    this.updateHistoryButtons();

    if (this.titleLabel) {
      this.titleLabel.textContent = `Diapositiva #${safeIdx + 1} de ${preaching.slide_count || total}`;
    }
    if (this.btnSlidePrev) this.btnSlidePrev.disabled = safeIdx <= 0;
    if (this.btnSlideNext) this.btnSlideNext.disabled = safeIdx >= total - 1;

    if (this.inputSlideTitle) this.inputSlideTitle.value = slide.slide_title || slide.title || '';
    if (this.inputSlideText) this.inputSlideText.value = slide.slide_text || slide.text || '';
    if (this.inputSlideNotes) this.inputSlideNotes.value = slide.notes || '';
    this._cleanMetaSnapshot = this.getMetaSnapshot();

    this.modalEl.style.display = 'flex';
    this.syncCanvasViewportSize();

    // Pedir escena real PowerPoint (pptxtojson) o imagen al backend
    let sceneRes = null;
    if (window.bibleAPI?.preaching?.getEditorScene) {
      sceneRes = await window.bibleAPI.preaching.getEditorScene(preaching.id, safeIdx);
    }

    this.sceneMeta = {
      mode: sceneRes?.mode || 'image-scene',
      hasPptxFile: Boolean(sceneRes?.hasPptxFile),
      hasLibreOffice: Boolean(sceneRes?.hasLibreOffice),
      themeColors: sceneRes?.scene?.themeColors || []
    };

    if (this.chkExportPptx) {
      this.chkExportPptx.checked = Boolean(this.sceneMeta.hasPptxFile);
    }
    if (this.btnSyncImpress) {
      this.btnSyncImpress.style.display = 'none';
    }
    if (this.statusLabel) {
      if (this.sceneMeta.mode === 'pptx-scene' || this.sceneMeta.mode === 'fabric-saved') {
        this.statusLabel.textContent = 'Objetos vectoriales PowerPoint (edición libre sin parches)';
      } else {
        this.statusLabel.textContent = 'Fondo editable + objetos PowerPoint libres';
      }
    }

    await this.loadSceneIntoCanvas(sceneRes?.scene, sceneRes?.baseImageUrl || slide.base_image_url || slide.image_url);
    this.syncCanvasViewportSize();
    requestAnimationFrame(() => this.syncCanvasViewportSize());
    this.renderThemePalette();
    this.renderLayerList();
    this.syncInspector();
    this.pushHistory(true);
    this._cleanSnapshot = this._undoStack[0] || null;
  }

  close() {
    if (!this.modalEl) return;
    this.hideDirtyBanner();
    this.toggleEyedropper(false);
    this.hideSnapGuides();
    this.canvas?.discardActiveObject();
    this.modalEl.style.display = 'none';
  }

  async handleExternalSync(updatedPres) {
    if (!this.isOpen() || !updatedPres || this.preaching?.id !== updatedPres.id) return;
    this.preaching = updatedPres;
    const total = updatedPres.slides?.length || 1;
    const safeIdx = Math.max(0, Math.min(total - 1, this.slideIndex));
    await this.open(updatedPres, safeIdx);
    if (this.statusLabel) {
      this.statusLabel.textContent = 'Sincronizado automáticamente desde LibreOffice Impress';
    }
  }

  async loadSceneIntoCanvas(scene, fallbackBgUrl) {
    if (!this.canvas) return;
    this._historyPaused = true;
    try {
      this.canvas.clear();
      this.canvas.backgroundColor = '#0F172A';
      this.canvas.backgroundImage = null;

      // 1. Si ya tenemos JSON completo de Fabric guardado, restaurar exactamente todos sus objetos
      if (scene?.fabricJson && typeof scene.fabricJson === 'object') {
        await this.canvas.loadFromJSON(scene.fabricJson);
        this.canvas.getObjects().forEach((o) => {
          o.set(SELECTION_STYLE);
          o.setCoords();
        });
        if (typeof this.canvas.backgroundColor === 'string' && this.inputSlideBgColor) {
          this.inputSlideBgColor.value = this.canvas.backgroundColor.startsWith('#') ? this.canvas.backgroundColor : '#0F172A';
        }
        this.canvas.requestRenderAll();
        return;
      }

      // 2. Aplicar fondo extraído desde PowerPoint o imagen base de diapositiva
      const fill = scene?.fill;
      if (fill?.type === 'color' && fill.color) {
        this.canvas.backgroundColor = fill.color;
        if (this.inputSlideBgColor) this.inputSlideBgColor.value = fill.color;
      } else if (fill?.type === 'gradient' && Array.isArray(fill.colors) && fill.colors.length >= 2) {
        const bgGrad = this.buildFabricGradient(fill, CANVAS_W, CANVAS_H);
        if (bgGrad) this.canvas.backgroundColor = bgGrad;
        if (this.inputSlideBgColor) this.inputSlideBgColor.value = fill.colors[0].color || '#0F172A';
      } else if (fill?.type === 'image' && fill.src) {
        await this.applyBackgroundImageUrl(fill.src, fill.opacity ?? 1);
      } else if ((fill?.type === 'image-ref' && fill.url) || fallbackBgUrl) {
        await this.applyBackgroundImageUrl(fill?.url || fallbackBgUrl, 1);
      }

      // 3. Cargar cada objeto real de PowerPoint (tablas, formas, imágenes y cuadros de texto)
      const objects = Array.isArray(scene?.objects) ? scene.objects : [];
      for (const desc of objects) {
        const fabricObj = await this.createFabricObjectFromDescriptor(desc);
        if (fabricObj) {
          this.canvas.add(fabricObj);
        }
      }

      this.canvas.requestRenderAll();
    } finally {
      this._historyPaused = false;
    }
  }

  async applyBackgroundImageUrl(url, opacity = 1) {
    if (!url || !this.canvas) return;
    try {
      const sep = url.startsWith('data:') ? '' : (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
      const img = await fabric.FabricImage.fromURL(url + sep, { crossOrigin: 'anonymous' });
      const iw = img.width || CANVAS_W;
      const ih = img.height || CANVAS_H;
      const scale = Math.min(CANVAS_W / iw, CANVAS_H / ih);
      img.set({
        originX: 'left',
        originY: 'top',
        left: (CANVAS_W - iw * scale) / 2,
        top: (CANVAS_H - ih * scale) / 2,
        scaleX: scale,
        scaleY: scale,
        opacity: Number(opacity ?? 1),
        selectable: false,
        evented: false
      });
      this.canvas.backgroundImage = img;
      this.canvas.requestRenderAll();
    } catch (err) {
      console.warn('[SlideEditor] No se pudo cargar imagen de fondo:', err.message);
    }
  }

  async createFabricObjectFromDescriptor(desc) {
    if (!desc) return null;
    const common = {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: Number(desc.left || 0),
      top: Number(desc.top || 0),
      angle: Number(desc.angle || 0),
      flipX: Boolean(desc.flipX),
      flipY: Boolean(desc.flipY),
      opacity: desc.opacity !== undefined ? Number(desc.opacity) : 1
    };

    if (desc.kind === 'image' && desc.src) {
      try {
        const img = await fabric.FabricImage.fromURL(desc.src, { crossOrigin: 'anonymous' });
        const iw = img.width || desc.width || 300;
        const ih = img.height || desc.height || 300;
        img.set({
          ...common,
          scaleX: (desc.width || iw) / iw,
          scaleY: (desc.height || ih) / ih,
          stroke: desc.borderColor || undefined,
          strokeWidth: desc.borderWidth || 0
        });
        img._imaMeta = { kind: 'image', name: desc.name || 'Imagen' };
        return img;
      } catch {
        return null;
      }
    }

    if (desc.kind === 'shape') {
      const w = Math.max(4, Number(desc.width || 220));
      const h = Math.max(4, Number(desc.height || 120));

      let fill = 'transparent';
      if (desc.fill?.type === 'gradient' && desc.fill.colors?.length >= 2) {
        fill = this.buildFabricGradient(desc.fill, w, h) || desc.fill.colors[0].color;
      } else if (desc.fill?.type === 'color' && desc.fill.color) {
        fill = desc.fill.color;
      }

      const stroke = desc.borderColor || (desc.strokeOnly || desc.shapType === 'line' ? '#FFFFFF' : undefined);
      const strokeWidth = desc.borderWidth || (desc.strokeOnly || desc.shapType === 'line' ? 3 : 0);
      const strokeDashArray = desc.borderDash === 'dotted' ? [4, 8] : (desc.borderDash === 'dashed' ? [18, 10] : null);

      let shape;
      if (desc.shapType === 'ellipse' || desc.shapType === 'circle') {
        shape = new fabric.Ellipse({ ...common, rx: w / 2, ry: h / 2, fill, stroke, strokeWidth, strokeDashArray });
      } else if (desc.shapType === 'triangle') {
        shape = new fabric.Triangle({ ...common, width: w, height: h, fill, stroke, strokeWidth, strokeDashArray });
      } else if (desc.path && desc.shapType !== 'rect' && desc.shapType !== 'roundRect') {
        const isLine = desc.shapType === 'line';
        shape = new fabric.Path(desc.path, {
          ...common,
          fill: isLine ? 'transparent' : fill,
          stroke,
          strokeWidth: isLine ? Math.max(3, strokeWidth) : strokeWidth,
          strokeDashArray
        });
        const vbW = desc.pathViewBox?.width || shape.width || w;
        const vbH = desc.pathViewBox?.height || shape.height || h;
        shape.set({
          scaleX: vbW > 0 ? (desc.rawWidth ?? w) / vbW : 1,
          scaleY: vbH > 0 ? (desc.rawHeight ?? h) / vbH : 1
        });
      } else if (desc.shapType === 'line') {
        const rw = desc.rawWidth ?? w;
        const rh = desc.rawHeight ?? 0;
        shape = new fabric.Line([0, 0, rw, rh], {
          ...common,
          fill: undefined,
          stroke: stroke || '#FFFFFF',
          strokeWidth: Math.max(4, strokeWidth),
          strokeDashArray
        });
      } else {
        const radius = desc.shapType === 'roundRect' ? Math.min(28, Math.round(Math.min(w, h) * 0.14)) : 0;
        shape = new fabric.Rect({ ...common, width: w, height: h, rx: radius, ry: radius, fill, stroke, strokeWidth, strokeDashArray });
      }
      shape._imaMeta = {
        kind: 'shape',
        shapType: desc.shapType || 'rect',
        name: desc.name || 'Forma',
        borderDash: desc.borderDash || 'solid'
      };
      return shape;
    }

    if (desc.kind === 'textbox') {
      const tb = new fabric.Textbox(String(desc.text || 'Texto'), {
        ...common,
        width: Math.max(80, Number(desc.width || 900)),
        fontSize: Math.max(12, Number(desc.fontSize || 54)),
        fontFamily: desc.fontFamily || 'Segoe UI',
        fontWeight: desc.fontWeight || 'normal',
        fontStyle: desc.fontStyle || 'normal',
        underline: Boolean(desc.underline),
        fill: desc.color || '#FFFFFF',
        textAlign: desc.textAlign || 'left',
        backgroundColor: (desc.backgroundColor && desc.backgroundColor !== 'transparent') ? desc.backgroundColor : '',
        lineHeight: 1.2,
        splitByGrapheme: false
      });
      if (desc.stylesByChar && typeof desc.stylesByChar === 'object') {
        tb.styles = desc.stylesByChar;
      }
      tb._imaMeta = { kind: 'textbox', name: desc.name || 'Texto' };
      return tb;
    }

    return null;
  }

  addTextboxObject(overrides = {}) {
    if (!this.canvas) return null;
    const tb = new fabric.Textbox(overrides.text || 'Nuevo cuadro de texto', {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: overrides.left ?? 360,
      top: overrides.top ?? 460,
      width: overrides.width ?? 1200,
      fontSize: overrides.fontSize ?? 64,
      fontFamily: overrides.fontFamily || 'Segoe UI',
      fontWeight: overrides.fontWeight || 'bold',
      fill: overrides.color || '#FFFFFF',
      textAlign: overrides.textAlign || 'center',
      backgroundColor: '',
      shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.75)', blur: 10, offsetX: 0, offsetY: 3 }),
      lineHeight: 1.2
    });
    tb._imaMeta = { kind: 'textbox', name: 'Cuadro de texto' };
    this.canvas.add(tb);
    this.canvas.setActiveObject(tb);
    this.canvas.requestRenderAll();
    this.syncInspector();
    return tb;
  }

  addShapeObject(shapeType = 'rect') {
    if (!this.canvas) return null;
    const defaultFill = this._lastPickedColor || '#2563EB';
    const defaultStroke = this._lastPickedColor ? 'transparent' : '#FFFFFF';
    const defaultStrokeWidth = this._lastPickedColor ? 0 : 4;
    const common = {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: 710,
      top: 390,
      fill: defaultFill,
      stroke: defaultStroke,
      strokeWidth: defaultStrokeWidth
    };

    let obj;
    if (shapeType === 'ellipse') {
      obj = new fabric.Ellipse({ ...common, rx: 180, ry: 180 });
    } else if (shapeType === 'triangle') {
      obj = new fabric.Triangle({ ...common, width: 360, height: 320 });
    } else if (shapeType === 'line') {
      obj = new fabric.Line([0, 0, 560, 0], {
        ...common,
        left: 680,
        top: 540,
        fill: undefined,
        stroke: this._lastPickedColor || '#FFFFFF',
        strokeWidth: 8
      });
    } else if (shapeType === 'roundRect') {
      obj = new fabric.Rect({ ...common, width: 500, height: 280, rx: 28, ry: 28 });
    } else {
      obj = new fabric.Rect({ ...common, width: 500, height: 280 });
    }

    obj._imaMeta = { kind: 'shape', shapType: shapeType, name: `Forma (${shapeType})` };
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.syncInspector();
    return obj;
  }

  async addImageFromPicker() {
    if (!this.canvas || !window.bibleAPI?.preaching?.pickEditorImage) return null;
    const res = await window.bibleAPI.preaching.pickEditorImage();
    if (!res?.dataUrl) return null;

    const img = await fabric.FabricImage.fromURL(res.dataUrl, { crossOrigin: 'anonymous' });
    const iw = img.width || 600;
    const ih = img.height || 400;
    const maxDim = 760;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    img.set({
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: Math.round((CANVAS_W - iw * scale) / 2),
      top: Math.round((CANVAS_H - ih * scale) / 2),
      scaleX: scale,
      scaleY: scale
    });
    img._imaMeta = { kind: 'image', name: res.filename || 'Imagen' };
    this.canvas.add(img);
    this.canvas.setActiveObject(img);
    this.canvas.requestRenderAll();
    this.syncInspector();
    return img;
  }

  async setSlideBackgroundFromPicker() {
    if (!this.canvas || !window.bibleAPI?.preaching?.pickEditorImage) return;
    const res = await window.bibleAPI.preaching.pickEditorImage();
    if (!res?.dataUrl) return;
    await this.applyBackgroundImageUrl(res.dataUrl, 1);
    this.pushHistory();
  }

  setSlideBackgroundColor(hex) {
    if (!this.canvas) return;
    // Al elegir color sólido explícito, retirar cualquier imagen de fondo previa para que el color sea 100% visible
    this.canvas.backgroundImage = null;
    this.canvas.backgroundColor = hex;
    this.canvas.requestRenderAll();
    this.pushHistory();
  }

  getEffectiveTextSelectionOrObjectStyle() {
    const obj = this.canvas?.getActiveObject();
    if (!this.isTextbox(obj)) return null;
    if (obj.isEditing && typeof obj.selectionStart === 'number' && typeof obj.selectionEnd === 'number' && obj.selectionStart < obj.selectionEnd) {
      const selStyles = typeof obj.getSelectionStyles === 'function' ? obj.getSelectionStyles() : [];
      const first = selStyles[0] || {};
      return {
        fontFamily: first.fontFamily ?? obj.fontFamily ?? 'Segoe UI',
        fontSize: first.fontSize ?? Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
        fontWeight: first.fontWeight ?? obj.fontWeight ?? 'normal',
        fontStyle: first.fontStyle ?? obj.fontStyle ?? 'normal',
        underline: first.underline !== undefined ? first.underline : Boolean(obj.underline),
        fill: first.fill ?? (typeof obj.fill === 'string' ? obj.fill : '#FFFFFF')
      };
    }
    return {
      fontFamily: obj.fontFamily || 'Segoe UI',
      fontSize: Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
      fontWeight: obj.fontWeight || 'normal',
      fontStyle: obj.fontStyle || 'normal',
      underline: Boolean(obj.underline),
      fill: typeof obj.fill === 'string' ? obj.fill : '#FFFFFF'
    };
  }

  applyTextFormat(styleProps = {}, recordHistory = true) {
    const obj = this.canvas?.getActiveObject();
    if (!this.isTextbox(obj)) return;

    // 1. Si está editando inline y tiene texto seleccionado, aplicar SOLO al fragmento seleccionado
    if (obj.isEditing && typeof obj.selectionStart === 'number' && typeof obj.selectionEnd === 'number' && obj.selectionStart < obj.selectionEnd) {
      if (typeof obj.setSelectionStyles === 'function') {
        obj.setSelectionStyles(styleProps);
        if (typeof obj.initDimensions === 'function') obj.initDimensions();
        obj.setCoords();
        this.canvas.requestRenderAll();
        if (recordHistory) this.pushHistory();
        this.syncInspector();
        return;
      }
    }

    // 2. Edición global del cuadro: limpiar overrides previos por carácter para esas claves para que siempre responda
    if (obj.styles) {
      const propKeys = Object.keys(styleProps);
      for (const lineKey of Object.keys(obj.styles)) {
        const lineObj = obj.styles[lineKey];
        if (!lineObj) continue;
        for (const charKey of Object.keys(lineObj)) {
          for (const k of propKeys) {
            if (lineObj[charKey]?.[k] !== undefined) {
              delete lineObj[charKey][k];
            }
          }
          if (Object.keys(lineObj[charKey]).length === 0) {
            delete lineObj[charKey];
          }
        }
        if (Object.keys(lineObj).length === 0) {
          delete obj.styles[lineKey];
        }
      }
    }

    if (styleProps.fontSize !== undefined) {
      obj.set({ ...styleProps, scaleX: 1, scaleY: 1 });
    } else {
      obj.set(styleProps);
    }
    if (typeof obj.initDimensions === 'function') obj.initDimensions();
    obj.setCoords();
    this.canvas.requestRenderAll();
    if (recordHistory) this.pushHistory();
    this.syncInspector();
  }

  applyPropsToActive(props = {}, recordHistory = true) {
    const obj = this.canvas?.getActiveObject();
    if (!obj) return;
    obj.set(props);
    obj.setCoords();
    this.canvas.requestRenderAll();
    if (recordHistory) this.pushHistory();
    this.syncInspector();
  }

  async duplicateSelected() {
    const obj = this.canvas?.getActiveObject();
    if (!obj) return;
    const clone = await obj.clone(['_imaMeta']);
    clone.set({
      ...SELECTION_STYLE,
      left: (obj.left || 0) + 40,
      top: (obj.top || 0) + 40
    });
    clone._imaMeta = obj._imaMeta ? { ...obj._imaMeta } : undefined;
    this.canvas.add(clone);
    this.canvas.setActiveObject(clone);
    this.canvas.requestRenderAll();
  }

  deleteSelected() {
    if (!this.canvas) return;
    const active = this.canvas.getActiveObjects();
    if (!active.length) return;
    this._historyPaused = true;
    active.forEach(o => this.canvas.remove(o));
    this.canvas.discardActiveObject();
    this._historyPaused = false;
    this.canvas.requestRenderAll();
    this.pushHistory();
    this.renderLayerList();
    this.syncInspector();
  }

  pushHistory(reset = false) {
    if (!this.canvas || this._historyPaused) return;
    const snapshot = JSON.stringify(this.canvas.toJSON(['_imaMeta']));
    if (reset) {
      this._undoStack = [snapshot];
      this._redoStack = [];
    } else if (this._undoStack[this._undoStack.length - 1] !== snapshot) {
      this._undoStack.push(snapshot);
      if (this._undoStack.length > 35) this._undoStack.shift();
      this._redoStack = [];
    }
    this.updateHistoryButtons();
  }

  async undo() {
    if (this._undoStack.length <= 1 || !this.canvas) return;
    const current = this._undoStack.pop();
    this._redoStack.push(current);
    const prev = this._undoStack[this._undoStack.length - 1];
    this._historyPaused = true;
    await this.canvas.loadFromJSON(JSON.parse(prev));
    this.canvas.getObjects().forEach(o => {
      o.set(SELECTION_STYLE);
      o.setCoords();
    });
    this.canvas.requestRenderAll();
    this._historyPaused = false;
    this.updateHistoryButtons();
    this.renderLayerList();
    this.syncInspector();
  }

  async redo() {
    if (!this._redoStack.length || !this.canvas) return;
    const next = this._redoStack.pop();
    this._undoStack.push(next);
    this._historyPaused = true;
    await this.canvas.loadFromJSON(JSON.parse(next));
    const objs = this.canvas.getObjects();
    objs.forEach(o => {
      o.set(SELECTION_STYLE);
      o.setCoords();
    });
    if (objs.length > 0) {
      this.canvas.setActiveObject(objs[objs.length - 1]);
    }
    this.canvas.requestRenderAll();
    this._historyPaused = false;
    this.updateHistoryButtons();
    this.renderLayerList();
    this.syncInspector();
  }

  updateHistoryButtons() {
    if (this.btnUndo) this.btnUndo.disabled = this._undoStack.length <= 1;
    if (this.btnRedo) this.btnRedo.disabled = this._redoStack.length === 0;
  }

  renderThemePalette() {
    if (!this.themeColorsWrap || !this.themeColorsRow) return;
    this.themeColorsRow.innerHTML = '';
    const colors = Array.isArray(this.sceneMeta?.themeColors) ? this.sceneMeta.themeColors.filter(Boolean) : [];
    if (!colors.length) {
      this.themeColorsWrap.style.display = 'none';
      return;
    }
    this.themeColorsWrap.style.display = 'flex';
    colors.forEach((hex) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'editor-color-swatch';
      sw.style.background = hex;
      sw.title = `${hex} — Clic: fondo de diapositiva | Alt+clic: color del objeto`;
      sw.addEventListener('click', (e) => {
        if (e.altKey) {
          const obj = this.canvas?.getActiveObject();
          if (this.isTextbox(obj)) this.applyTextFormat({ fill: hex });
          else if (this.isShapeObj(obj)) this.applyPropsToActive({ fill: hex });
        } else {
          if (this.inputSlideBgColor) this.inputSlideBgColor.value = hex;
          this.setSlideBackgroundColor(hex);
        }
      });
      this.themeColorsRow.appendChild(sw);
    });
  }

  renderLayerList() {
    if (!this.layerListContainer || !this.canvas) return;
    this.layerListContainer.innerHTML = '';
    const objs = this.canvas.getObjects();
    const active = this.canvas.getActiveObject();

    if (!objs.length) {
      const empty = document.createElement('div');
      empty.className = 'editor-layers-empty';
      empty.textContent = 'Diapositiva sin objetos sueltos encima. Usa "+ Texto", "Formas", "+ Imagen" o "Cuentagotas" arriba.';
      this.layerListContainer.appendChild(empty);
      return;
    }

    objs.forEach((obj, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `editor-layer-pill ${obj === active ? 'active' : ''}`;
      let label = obj._imaMeta?.name || `Objeto ${idx + 1}`;
      if (this.isTextbox(obj)) {
        const snippet = (obj.text || 'Texto').replace(/\s+/g, ' ').trim().slice(0, 22);
        label = `T: ${snippet}`;
      }
      chip.textContent = label;
      chip.addEventListener('click', () => {
        this.canvas.setActiveObject(obj);
        this.canvas.requestRenderAll();
        this.syncInspector();
        this.renderLayerList();
      });
      this.layerListContainer.appendChild(chip);
    });
  }

  syncSwatchHighlights(activeHex) {
    const target = String(activeHex || '').toUpperCase();
    this.swatchButtons.forEach((btn) => {
      if ((btn.dataset.target || 'text') === 'text') {
        btn.classList.toggle('active', String(btn.dataset.color || '').toUpperCase() === target);
      }
    });
  }

  syncInspector() {
    if (!this.canvas) return;
    const obj = this.canvas.getActiveObject();

    if (!obj) {
      if (this.objectPropsCard) this.objectPropsCard.style.display = 'none';
      if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'block';
      return;
    }

    if (this.objectPropsCard) this.objectPropsCard.style.display = 'flex';
    if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'none';

    const isText = this.isTextbox(obj);
    const isShape = this.isShapeObj(obj);

    if (this.textPropsGroup) this.textPropsGroup.style.display = isText ? 'flex' : 'none';
    if (this.shapePropsGroup) this.shapePropsGroup.style.display = isShape ? 'flex' : 'none';

    if (isText) {
      if (this.inputObjText && document.activeElement !== this.inputObjText) {
        this.inputObjText.value = obj.text || '';
      }
      const eff = this.getEffectiveTextSelectionOrObjectStyle();
      if (this.selectFontFamily && eff) {
        const fam = String(eff.fontFamily || 'Segoe UI').split(',')[0].replace(/['"]/g, '').trim();
        const opt = Array.from(this.selectFontFamily.options).find(o => o.value.toLowerCase() === fam.toLowerCase());
        if (opt) this.selectFontFamily.value = opt.value;
      }
      const effSize = eff ? eff.fontSize : Math.round((obj.fontSize || 54) * (obj.scaleY || 1));
      if (this.rangeFontSize) this.rangeFontSize.value = String(Math.max(14, Math.min(240, effSize)));
      if (this.inputFontSizeNum && document.activeElement !== this.inputFontSizeNum) {
        this.inputFontSizeNum.value = String(Math.max(12, Math.min(260, effSize)));
      }
      if (this.labelFontSize) this.labelFontSize.textContent = `${effSize}px`;

      const hexColor = typeof eff?.fill === 'string' && eff.fill.startsWith('#') ? eff.fill.toUpperCase() : '#FFFFFF';
      if (this.inputTextColor) this.inputTextColor.value = hexColor;
      if (this.labelTextHex) this.labelTextHex.textContent = hexColor;
      this.syncSwatchHighlights(hexColor);

      const isBold = eff && (eff.fontWeight === 'bold' || eff.fontWeight === '700' || Number(eff.fontWeight) >= 600);
      this.btnBold?.classList.toggle('active', Boolean(isBold));
      this.btnItalic?.classList.toggle('active', eff?.fontStyle === 'italic');
      this.btnUnderline?.classList.toggle('active', Boolean(eff?.underline));
      this.btnShadow?.classList.toggle('active', Boolean(obj.shadow));
      this.alignButtons.forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.align || 'left') === (obj.textAlign || 'left'));
      });
      if (this.inputTextBoxBg) {
        const bgVal = typeof obj.backgroundColor === 'string' && obj.backgroundColor.startsWith('#')
          ? obj.backgroundColor
          : '#0F172A';
        this.inputTextBoxBg.value = bgVal;
      }
    }

    if (isShape) {
      const hasGradientFill = Boolean(obj.fill && typeof obj.fill === 'object' && Array.isArray(obj.fill.colorStops));
      const fillHex = hasGradientFill
        ? (obj.fill.colorStops[0]?.color || '#2563EB')
        : (typeof obj.fill === 'string' && obj.fill.startsWith('#') ? obj.fill : '#2563EB');
      const strokeHex = typeof obj.stroke === 'string' && obj.stroke.startsWith('#') ? obj.stroke : '#FFFFFF';
      if (this.inputFillColor) this.inputFillColor.value = fillHex;
      this.btnClearShapeFill?.classList.toggle('active', obj.fill === 'transparent' || !obj.fill);
      if (this.inputStrokeColor) this.inputStrokeColor.value = strokeHex;
      if (this.inputStrokeWidth) this.inputStrokeWidth.value = String(Math.round(obj.strokeWidth || 0));
    }

    const opPct = Math.round((obj.opacity !== undefined ? obj.opacity : 1) * 100);
    if (this.rangeOpacity) this.rangeOpacity.value = String(opPct);
    if (this.labelOpacity) this.labelOpacity.textContent = `${opPct}%`;

    const deg = Math.round(obj.angle || 0);
    if (this.rangeAngle) this.rangeAngle.value = String(Math.max(-180, Math.min(180, deg)));
    if (this.labelAngle) this.labelAngle.textContent = `${deg}°`;
  }

  serializeSceneForBackend() {
    if (!this.canvas) return null;
    const objects = this.canvas.getObjects().map((obj) => {
      const left = Math.round(obj.left || 0);
      const top = Math.round(obj.top || 0);
      const width = Math.round(obj.getScaledWidth ? obj.getScaledWidth() : (obj.width || 120));
      const height = Math.round(obj.getScaledHeight ? obj.getScaledHeight() : (obj.height || 60));
      const angle = Math.round(obj.angle || 0);
      const opacity = obj.opacity !== undefined ? Number(obj.opacity.toFixed(2)) : 1;

      if (this.isTextbox(obj)) {
        return {
          kind: 'textbox',
          left,
          top,
          width,
          height,
          angle,
          opacity,
          text: obj.text || '',
          fontSize: Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
          fontFamily: obj.fontFamily || 'Segoe UI',
          fontWeight: obj.fontWeight || 'normal',
          fontStyle: obj.fontStyle || 'normal',
          underline: Boolean(obj.underline),
          color: typeof obj.fill === 'string' ? obj.fill : '#FFFFFF',
          textAlign: obj.textAlign || 'left',
          backgroundColor: obj.backgroundColor || 'transparent'
        };
      }

      if (String(obj.type || '').toLowerCase() === 'image') {
        const src = typeof obj.getSrc === 'function' ? obj.getSrc() : (obj._element?.src || '');
        return {
          kind: 'image',
          left,
          top,
          width,
          height,
          angle,
          flipX: Boolean(obj.flipX),
          flipY: Boolean(obj.flipY),
          opacity,
          src: src.startsWith('data:') ? src : undefined
        };
      }

      let fill = null;
      if (obj.fill && typeof obj.fill === 'object' && Array.isArray(obj.fill.colorStops)) {
        fill = {
          type: 'gradient',
          colors: obj.fill.colorStops.map(s => ({ pos: s.offset, color: s.color }))
        };
      } else if (typeof obj.fill === 'string' && obj.fill.startsWith('#')) {
        fill = { type: 'color', color: obj.fill };
      }

      return {
        kind: 'shape',
        shapType: obj._imaMeta?.shapType || String(obj.type || 'rect').toLowerCase(),
        left,
        top,
        width,
        height,
        angle,
        flipX: Boolean(obj.flipX),
        flipY: Boolean(obj.flipY),
        opacity,
        fill,
        borderColor: typeof obj.stroke === 'string' && obj.stroke.startsWith('#') ? obj.stroke : null,
        borderWidth: Number(obj.strokeWidth || 0),
        borderDash: obj._imaMeta?.borderDash || 'solid'
      };
    });

    const bgColor = this.canvas.backgroundColor;
    let fill;
    const bgImg = this.canvas.backgroundImage;
    const bgImgSrc = bgImg && typeof bgImg.getSrc === 'function' ? bgImg.getSrc() : '';
    if (bgImgSrc.startsWith('data:')) {
      fill = { type: 'image', src: bgImgSrc };
    } else if (bgColor && typeof bgColor === 'object' && Array.isArray(bgColor.colorStops)) {
      fill = {
        type: 'gradient',
        colors: bgColor.colorStops.map(s => ({ pos: s.offset, color: s.color }))
      };
    } else {
      fill = { type: 'color', color: typeof bgColor === 'string' ? bgColor : '#0F172A' };
    }

    return {
      engine: 'fabric-v1',
      width: CANVAS_W,
      height: CANVAS_H,
      themeColors: this.sceneMeta?.themeColors || [],
      fill,
      hasBgImage: Boolean(bgImg),
      objects,
      fabricJson: this.canvas.toJSON(['_imaMeta'])
    };
  }

  renderCompositePngBase64() {
    if (!this.canvas) return null;
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    return this.canvas.toDataURL({
      format: 'png',
      multiplier: 1
    });
  }

  async openInImpress() {
    if (!this.preaching || !window.bibleAPI?.preaching?.openInImpress) return;
    try {
      if (this.statusLabel) this.statusLabel.textContent = 'Abriendo en LibreOffice Impress...';
      await window.bibleAPI.preaching.openInImpress(this.preaching.id);
      if (this.btnSyncImpress) this.btnSyncImpress.style.display = 'inline-flex';
      if (this.statusLabel) {
        this.statusLabel.textContent = 'Abierto en LibreOffice Impress — guarda con Ctrl+S para sincronizar';
      }
    } catch (err) {
      alert(err.message || 'No se pudo iniciar LibreOffice Impress.');
      if (this.statusLabel) this.statusLabel.textContent = 'LibreOffice Impress no disponible en este equipo';
    }
  }

  async syncFromImpress() {
    if (!this.preaching || !window.bibleAPI?.preaching?.syncFromImpress) return;
    try {
      if (this.btnSyncImpress) this.btnSyncImpress.disabled = true;
      const updated = await window.bibleAPI.preaching.syncFromImpress(this.preaching.id);
      if (updated) {
        this.preaching = updated;
        this.onExternalSync(updated);
        const safeIdx = Math.min(this.slideIndex, Math.max(0, (updated.slides?.length || 1) - 1));
        await this.open(updated, safeIdx);
      }
    } catch (err) {
      alert(`No se pudo sincronizar desde Impress: ${err.message}`);
    } finally {
      if (this.btnSyncImpress) this.btnSyncImpress.disabled = false;
    }
  }

  async save({ closeAfterSave = true } = {}) {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.updateSlide) return false;
    this.isSaving = true;
    if (this.btnSave) {
      this.btnSave.disabled = true;
      this.btnSave.textContent = 'Guardando...';
    }

    try {
      const activeObj = this.canvas?.getActiveObject();
      if (activeObj?.isEditing) {
        activeObj.exitEditing();
      }
      if (activeObj && this.isTextbox(activeObj)) {
        this.normalizeTextboxScale(activeObj);
      }

      const sceneData = this.serializeSceneForBackend();
      const compositePngBase64 = this.renderCompositePngBase64();

      // Sincronizar título/texto para Fondo del Culto si hay cuadros de texto
      const textBoxes = (sceneData?.objects || []).filter(o => o.kind === 'textbox' && o.text?.trim());
      const autoTitle = this.inputSlideTitle?.value.trim() || (textBoxes[0]?.text?.split('\n')[0]?.trim()) || this.slide.slide_title;
      const autoText = this.inputSlideText?.value || textBoxes.slice(1).map(t => t.text).join('\n') || this.slide.slide_text;

      const result = await window.bibleAPI.preaching.updateSlide({
        preachingId: this.preaching.id,
        slideIndex: this.slideIndex,
        slideTitle: autoTitle,
        slideText: autoText,
        notes: this.inputSlideNotes ? this.inputSlideNotes.value : this.slide.notes,
        sceneData,
        compositePngBase64,
        exportToPptx: Boolean(this.chkExportPptx?.checked)
      });

      if (result?.presentation) {
        this.preaching = result.presentation;
      }
      this._cleanSnapshot = this._undoStack[this._undoStack.length - 1] || this._cleanSnapshot;
      this._cleanMetaSnapshot = this.getMetaSnapshot();

      this.onSaved(result);
      if (closeAfterSave) {
        this.close();
      }
      return true;
    } catch (err) {
      console.error('[SlideEditor] Error al guardar cambios de diapositiva:', err);
      alert(`No se pudo guardar la diapositiva: ${err.message}`);
      return false;
    } finally {
      this.isSaving = false;
      if (this.btnSave) {
        this.btnSave.disabled = false;
        this.btnSave.textContent = 'Guardar Cambios';
      }
    }
  }

  async restoreOriginal() {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.restoreSlide) return;
    this.isSaving = true;
    if (this.btnRestore) this.btnRestore.disabled = true;

    try {
      const result = await window.bibleAPI.preaching.restoreSlide(this.preaching.id, this.slideIndex);
      this.close();
      this.onSaved(result);
    } catch (err) {
      console.error('[SlideEditor] Error al restaurar diapositiva original:', err);
      alert(`No se pudo restaurar la diapositiva: ${err.message}`);
    } finally {
      this.isSaving = false;
      if (this.btnRestore) this.btnRestore.disabled = false;
    }
  }
}
